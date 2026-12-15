# @ziyingzhishang/dsh-super-mode

「超级智能体模式」DSH 插件：两个 agent preset（模式 / 执行器）+ 4 个治理工具 + 一份工作手册。

> 只保留 preset 面。**没有 UI 面板，也不注册宿主路由**（原 `/api/sam/*` 数据源与页面已于 2026-11-22 删除，v1.0 补齐清理）。

## 装了什么

| 部件 | 说明 |
|---|---|
| preset `superagent-mode` | 「超级智能体模式」，手动选择。persona + 工具面 + `core` 子插件 |
| preset `superagent-worker` | 「超级智能体执行器」，派工给子代理用，不供手动选择 |
| `superagent-mode-core` | 挂在两个 preset 作用域内：注册 4 个工具 + 注入《工作手册》system prompt 段 |
| 工具 `rules_check` | 准入判定：explicit 放行 / 命中规则 record-only（待批）/ 未命中或规则库损坏 deny |
| 工具 `workitem` | 工单状态机 `open→assigned→working→blocked→done|failed`（终态不可回退）；状态迁移必须带 `expectedRevision`；`done` 必须交结构化证据，`fail` 必须带 `reason` |
| 工具 `attention` | 待人关注项：登记 / 带必填回执销账 / 列表（去重、老化；不会自动归档） |
| 工具 `mode_status` | 一屏健康度摘要：工单计数与焦点、质量缺口、关注项计数、规则库状态、事件链 verify 状态 |

## 安装

桌面 profile 的 `~/.dsh/profiles/desktop/package.json`：

```jsonc
{
  "dependencies": { "@ziyingzhishang/dsh-super-mode": "link:/Users/xudong/Documents/dsh-super-mode" },
  "dsh": { "profile": { "bundles": ["@ziyingzhishang/dsh-super-mode"] } }
}
```

然后 `pnpm install` 并重启 DSH（Cmd+Q → 重开）。`dsh.bundle.patch` 指向 `cordis.patch.yml`，只插入两个 preset 行。

## 状态库

默认目录 `$DSH_HOME/superagent-mode`，否则 `~/.dsh/superagent-mode`：

| 文件 | 内容 |
|---|---|
| `workitems.json` | 工单（seq 单调） |
| `attention.json` | 待关注项 |
| `rules.json` | **可选**，用户书面规则库（缺省用内置 5 条） |
| `events.jsonl` | **追加式哈希链事件**（baseline / workitem.* / attention.*）；只记状态迁移，不记读取 |
| `.state.lock/` | 写入时短暂存在的目录锁；进程崩溃残留的锁超过 30s 视为 stale 并清理 |
| `archive/workitems-YYYY-MM.json` | 终态工单按月归档（可回查） |
| `archive/attention-YYYY-MM.json` | 显式归档的 attention（可回查） |

## attention 生命周期

- **去重**：同 `kind` + 同 `question` + 同 `workitemId` 的未销账项，重复登记返回原条目，不占新号。
- **老化**：> **72h** 未销账 → 仍在默认列表里，`aging:true` / `mode_status` 单列 `stale` 计数（`includeStale:false` 仅供显式过滤）。
- **自动归档已停用**：v1.0.2 Phase0 起，`snapshot()` / `attention list` / 读路径都不会自动归档；>72h 的项继续保留。`archiveStaleAttention()` 是 store 里保留的显式管理 API，当前没有工具入口。
- **销账回执**：`attention clear` 必须带 `outcome`（decided / approved / rejected / verified / answered / obsolete）、`note`、`by`，`at` 缺省取当前时间；`source` 缺省 `agent-report`，`user-message` / `host-confirm` 必须带非空 `quote`。`resolution` 固定标 `verification:"recorded_by_agent"`（记录 agent 声称，不等同于用户本人确认）。旧的无完整回执销账在视图中为 `legacy-unverified`，不补写磁盘。
- **列表文本**：`attention list` 先给一行「关注 N 条：活跃 A / 老化 S（最老 D 天）」，再给条目 JSON。
- **展示上限**：`mode_status` / `attention list` 的 `visible` 最多 **8** 条。
- 常量：`lib/store.js` 的 `ATTENTION_POLICY = { staleHours: 72, autoArchiveDays: false, manualArchiveDays: 7, maxVisible: 8 }`。

## 规则库

- `rules.json` 存在且能解析 → 以用户文件为准（`source: "file"`）。
- 缺失 → 回退**内置最小规则库**（5 条只读/沉淀类：排查取证、跑测试、写文档、清理残留、记录发现；`source: "bundled"`）。
- **命中规则仍是 record-only**（不自动放行），必须开单 `authorization=规则号` 并等人批准。
- 损坏 → `deny`，理由写明 fail-closed。
- 内置规则见 `lib/rules.default.js`。

## 事件链与写一致性（v1.0.2 Phase1）

- **events.jsonl**：每次状态写入追加一行 `{schema, seq, at, actor:{sessionId,cwd}, activity, target, before, after, prevHash, hash}`；`seq` 从 1 起连续，`hash = sha256(prevHash + canonicalJson(去掉 hash 的事件))`（canonical = 对象键排序、数组保序）。只记写入，不记读取。
- **verify**：检查 JSON/schema、连续 seq、prevHash 衔接与 hash。报第一条损坏的**物理行号**；坏链时后续写全部拒绝（fail-closed），需人工看 `verify` 输出修复。
- **写锁**：`seq` 分配、`expectedRevision` 校验、状态写入、事件追加都在 `.state.lock` 内完成，跨进程串行。锁等待有超时；崩溃残留锁只在 mtime 超过 30s 后视为 stale。
- **revision / expectedRevision**：工单新字段 `revision` 从 1 起，每次状态迁移 +1。`workitem` 的 assign / progress / done / fail **必须带** `expectedRevision`（取返回值或 list 中的 `revision`）；不匹配会拒绝且不改数据。旧工单无 `revision` 时按 0 处理，第一次成功迁移后为 1。
- **baseline**：升级到 1.0.2 后先用 `npm run bootstrap` 把现有 `workitems.json` / `attention.json` 的 SHA-256、seq、count 存成第一条 `baseline.import` 事件；已有事件时幂等不重复写。**不补造历史**，详见 [HISTORY-GAPS.md](./HISTORY-GAPS.md)。
- **命令**：`npm run verify -- [stateDir]`（只读，正常退出 0；缺文件/坏链退出 1）、`npm run bootstrap -- [stateDir]`。默认 stateDir 同上。`--json` 输出完整结果。
- **mode_status** 会显示 `verify ok / verify fail（第 N 行）/ missing`。
- **验证边界**：没有外部锚点时，持写权限的人可重算整条链；它只能发现非恶意改写或未重算哈希的改写。它也不证明 actor 身份或执行结果。不要把它称为「防篡改」。

## 写入合同（v1.0.2 Phase2）

- **done = 已提交，不是已验收**。`result` 必须是对象：非空 `summary`，且至少一个 `artifacts[]`（文件/URL/commit/command 引用；文件引用会核对存在性，带 sha256 时比对）、`checks[]`（`command`、`exitCode`、`evidence`）或 `references[]`。空 result / 空证据直接报错，不改数据。
- **cwd / assignee**：`assign` 必须带 `assignee`；`done` 必须能从入参或 exec scope 得到 `cwd`。拿不到就应先登记 blocked / help，不要编造。
- **fail**：必须带非空 `reason`，写入独立 `reason` 字段，`result` 保持 `null`；不能借 done 的字段写失败。
- **verification**：新 done 保存 `version:2`、`acceptance:null`、证据核对结果与 `checkedAt`，视图 `verification.state:"unverified"`。旧字符串 result 或缺 version 的 done 只显示 `legacy-unverified`（不补造、不自动 accepted）。
- **acceptance 分离**：store 的 `recordAcceptance()` 接受 `{verdict: accepted|rejected, byType: user|host, by, at, basedOnRevision, note}`，按 revision 绑定；revision 变化后视图显示 `stale-acceptance`。该 API **未注册为 agent 工具**，当前没有宿主确认通路；`byType` 只是调用方标注，不是身份认证。因此通过 agent 工具走完的 done 不会显示 accepted。
- **quality**：`listWorkitems()` 返回的数组带 `quality`（cwd / assignee 覆盖率、unverified / legacy / accepted / stale 计数、未验收 done 数）；`mode_status` 输出一行质量摘要。旧数据不会被补字段。

### 已知限制

- **状态文件与事件文件不是同一事务**：每次写先 `write(workitems.json/attention.json)` 再 `appendFileSync(events.jsonl)`。进程在两步之间崩溃、磁盘满或 IO 报错时可能已有状态变更而无对应事件；`verify` 只校验日志自身，不会对账状态文件。恢复需人工比对最后一条 `after` 与当前文件后再决定修复。
- 事件只记录状态迁移的 before/after 快照，不记录规则库改写、读操作和宿主行为；旧状态没有事件级 before/after。
- 锁是单机本地文件系统锁，不提供跨机器互斥；`actor.sessionId` 来自入参/宿主上下文，是记录不是身份认证。
- 这是单用户工具的写冲突保护，不是多租户授权；没有 GUI 面板。
- `recordAcceptance()` 目前没有可信宿主入口：没有用户端确认界面、messageId 或宿主签名，不能仅凭调用方自填 `byType` 宣称「用户已验收」。本版实际状态保持 `unverified`。

## 边界（v1.0 去重）

SAM 的 patch **不再配置** `tool-result-pruner` 的 `thresholdChars / headChars / tailChars` —— 上下文治理阈值归 Resido 所有，SAM 只管模式/工单/关注项。

## 开发

```bash
node test/smoke.mjs   # 自包含，无依赖，不碰真实状态库
npm run verify -- <stateDir>   # 只读校验事件链
npm run bootstrap -- <stateDir> # 首次迁移：给旧状态写 baseline
```
