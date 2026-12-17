# ADR-0002: 锁租约与 fail-closed 语义 — 消除文件锁 TOCTOU 与 finally 误删

**状态:** 提议（Proposed）
**日期:** 2026-12-17
**决策者:** arch（架构 ADR 与几何适配重构）
**关联发现:** S-14（P2）、S-32（P3）· 走查基线 `791109c9eaff0514d2598c91fdfba7863f7bfed4`

## 背景

`lib/eventlog.js` 的 `withFileLock` 用 `.state.lock` 目录实现跨进程互斥（`mkdirSync` 原子抢锁），但存在三处一致性缺陷：

1. **陈旧抢占 TOCTOU**（`client` 侧等价代码在 `lib/eventlog.js:120-124`）：抢锁失败后 `statSync(lockPath)` 判断 `mtime > staleMs`，再 `rmSync(lockPath, { recursive, force })` 抢占。`stat → rm` 是 check-then-act，非原子：两个竞争者同时判定陈旧、同时删除、同时 `mkdir`，可能出现双写者或误删新锁。
2. **finally 误删后继者锁**（`lib/eventlog.js:139`）：慢写者持锁期间被抢占，其后继者已新建锁；慢写者退出时 `finally` 无条件 `rmSync(lockPath, { recursive, force })`，把后继者的锁一并删除，第三个写者趁虚而入 → 并发写数据一致性风险（核心持久化状态）。
3. **无所有者身份**：锁内不记录 PID/token，无法判断「我是否仍是锁主」，陈旧判定只依赖 mtime（无存活校验），也无法在被抢占后 fencing 住慢写者。

`recoverTransaction`（`lib/store.js:333`）在抢锁成功后回滚「被抢占写者的未决事务」，进一步放大后果：一旦锁被误删，回滚会作用到错误的事务镜像上。

## 决策

我们将把 `.state.lock` 从「裸目录」升级为「**带 owner token 的租约**」：锁目录内写 owner 文件记录唯一 token/持有者；**释放只删自己的锁**（token 校验）；**陈旧回收用原子 rename 认领**；**过期持有者在写入前复核租约（fencing）**。若某文件系统上无法证明回收的原子性，则**按 fail-closed：过期锁不抢占、显式报错**，绝不冒险抢占。

## 接口契约（草案）

保持 `withFileLock` 同步（现有两个调用点 `lib/eventlog.js:176` 与 `lib/store.js:332` 均为同步路径，Node 的 `mkdirSync/renameSync/readFileSync/rmSync` 全部同步可用）：

```js
// owner 文件：stateDir/.state.lock/owner.json
// { "token": "<uuid>", "pid": <number>, "hostname": "<str>",
//   "createdAt": "<ISO8601>", "leaseMs": <number> }

const LOCK_OWNER_FILE = "owner.json";

// 原子抢锁：mkdirSync(lockPath) 成功即持有；随后写 owner.json（token=randomUUID()）。
// 抢锁失败读 owner.json 判定陈旧；陈旧则 renameSync(lockPath, lockPath+".reaping."+token) 原子认领，
// 再 rmSync(renamed) 清理（只删自己的 renamed 路径，绝不 rm 原路径）。
// 返回 { token, lockPath }。
function acquireLock(stateDir, { timeoutMs = 15000, staleMs = 30000 } = {}) -> { token, lockPath }

// fencing：重新读 owner.json，token === 我的 token 才继续；否则抛 StaleLockError。
// 由 withStateLock 在 commitTransaction 前调用，保证「写入前复核租约」。
function assertLease(token) -> void

// 释放：读 owner.json，token === 我的 token 才 rmSync(lockPath)；否则 NO-OP（已被认领，不得触碰）。
function releaseLock(token) -> void

// 组合语义，fn 签名从 () => ... 扩为 (lease) => ...，lease 提供 assert() 供写入前 fencing。
export function withFileLock(stateDir, fn, opts = {}) {
  // fn(lease) 内：lease = { token, assert: () => assertLease(token) }
  // finally 中只调用 releaseLock(token)，绝不无条件 rm。
}
```

`withStateLock` 相应变为：

```js
return withFileLock(stateDir, (lease) => {
  recoverTransaction(stateDir);
  verifyEventLog(stateDir); verifyState(stateDir);
  beginTransaction(stateDir);
  const result = fn();
  lease.assert();            // ← fencing：被抢占则抛 StaleLockError，不 commit
  commitTransaction(stateDir);
  return result;
});
```

### 失败关闭语义（fail-closed）

- **无法证明回收原子性**（例如目标文件系统 `rename` 跨设备、或无法保证同目录原子重命名）：`acquireLock` 遇到陈旧锁时**不抢占**，抛 `StaleLockError`，提示「锁 `.state.lock` 存在且陈旧，请人工确认并移除后再试」。
- **被 fencing 命中**：`lease.assert()` 失败即抛错、`rollbackTransaction` 回滚本事务，绝不提交半写状态。
- **坏链/校验失败**：维持现状，`verifyEventLog` / `verifyState` 失败即拒绝写入（fail-closed）。

## 考虑的替代方案

### 方案 A：维持现状，仅加 PID 存活校验（最小改动）
- **描述:** 陈旧判定加入 `process.kill(pid, 0)` 判断持有者进程是否存活。
- **优点:** 改动最小。
- **缺点:** PID 复用使存活校验不可靠；无法解决 `stat→rm` 非原子与 finally 误删后继者锁两个根本缺陷；无 fencing。
- **拒绝原因:** 不满足 S-14 验收（「慢写者被回收后不能误删新锁」「非当前锁主无法释放」）。

### 方案 B：改用专用锁库 / 依赖外部锁服务（如 `proper-lockfile`、Redis 锁）
- **描述:** 引入第三方锁实现或外部服务。
- **优点:** 成熟实现、边界情况已覆盖。
- **缺点:** 新增运行时依赖，与本插件「依赖最小、无构建」的目标冲突；外部服务引入网络与可用性成本。
- **拒绝原因:** 本插件以 Node 内建 fs 同步原语即可表达租约语义，不引入新依赖。

### 方案 C：owner token 租约 + 原子 rename 认领 + fencing（采纳）
- **描述:** 如上「决策」。
- **优点:** 同步、无新依赖；原子 rename 认领消除 TOCTOU；token 校验消除 finally 误删；fencing 消除被抢占慢写者的幽灵写；无法证明原子性时可退化为 fail-closed。
- **缺点:** 多一层 owner 文件读写；需改造两个调用点（`withFileLock` 的 fn 签名）。
- **选择原因:** 在「同步、无新依赖」约束下唯一同时满足原子回收、所有权校验、fencing 三项验收的方案。

## 后果

### 积极方面
- 陈旧抢占从 check-then-act 变为原子 rename，消除双写者窗口。
- finally 只删自己 token 对应的锁，慢写者被回收后不再误删新锁主。
- fencing 保证过期持有者在提交前被拦截，事件链始终可验证。
- 锁目录内 owner 文件为审计/排障提供了「谁在何时持锁」的可见性。

### 消极方面（已知权衡）
- 每次抢锁/释放多一次 owner.json 读写与一次 token 比较，热路径上可忽略（锁粒度是「每次写操作」而非每次事件）。
- `withFileLock` 的 fn 签名从 `() => ...` 扩为 `(lease) => ...`，需同步改造 `eventlog.js:176` 与 `store.js:332` 两处。

### 风险
- **rename 原子性假设**：跨设备/某些网络文件系统上 rename 语义不同。缓解：默认 fail-closed，仅在同设备、可证明原子的前提下启用回收；回收前 `assertLease` 复核。
- **崩溃窗口**：`mkdirSync` 成功但写 owner.json 前崩溃 → 锁目录无 owner，被判为陈旧孤儿，可被原子认领；这是安全的（无未决事务可回滚）。
- **时钟偏斜**：mtime 与 `createdAt` 依赖系统时钟，多主机共享 stateDir 时偏斜会误判陈旧。缓解：owner 记录 `createdAt`（挂钟）仅作粗筛，回收仍走原子 rename + fencing，最终一致性由 token 保证。

## 迁移步骤

1. `lib/eventlog.js`：新增 `acquireLock / assertLease / releaseLock` 与 `LOCK_OWNER_FILE`，重写 `withFileLock` 内部为「原子抢锁 + owner 写 + lease 回调 + token 校验释放」。
2. 默认 `fail-closed`：先实现「不抢占、陈旧即报错」的最小语义，跑通 S-32 复现脚本确认不再误删。
3. 引入原子 rename 认领：在可证明原子性的同目录场景启用回收；`assertLease` 在 `store.js` 的 `commitTransaction` 前调用。
4. `lib/store.js`：`withStateLock` 的 fn 改用 `(lease) => { ...; lease.assert(); commitTransaction(...); }`。
5. 把 `tools/repro-lock-race.mjs`（S-32 复现脚本）收编为正式回归测试，100 轮无 flaky 后纳入 `npm test`。

## 与 S-32 的对应（必须测试的场景）

| S-32 场景 | ADR 对应机制 | 断言 |
| --- | --- | --- |
| 两进程同时抢锁，只有一个成功 | `mkdirSync` 原子抢锁 | 恰好一个写者进入临界区 |
| 慢写者被回收后不得释放/删除新锁主的锁 | `releaseLock` token 校验 | 慢写者 finally 不删新锁 |
| 过期持有者写入前被拦截 | `lease.assert()` fencing | 被回收后 commit 抛 `StaleLockError`，无半写 |
| 非当前锁主无法释放 | `releaseLock` 只删 token 匹配的锁 | 第三方释放 NO-OP |
| 事件链始终可验证 | 每次写后 `verifyEventLog` | 全程 `events.jsonl` 哈希链完整 |

## 验收/测试计划

- `tools/repro-lock-race.mjs` 转正式断言，重复 100 轮无 flaky、无「误删新锁/双写者」。
- 慢写者被回收后不能误删新锁；非当前锁主无法释放；过期持有者 fencing 生效（抛错且回滚）。
- 事件日志全程通过 `verifyEventLog` 完整性校验。
- 陈旧锁在「无法证明回收原子性」的路径上按 fail-closed 报错，不抢占。

## 相关决策

- S-32（锁/事务层无并发测试）——本 ADR 的复现脚本 `tools/repro-lock-race.mjs` 是其正式断言的来源。
- S-28/S-29（数据归档语义）——归档路径若写事件日志，须复用本租约/fencing，排在本 ADR 稳定之后。
- 与 S-02/S-09 无关（几何层），本 ADR 只覆盖 `lib/*` 持久化锁/事务层。
