# 性能基线（D0 · S-27 / S-28 · W3a S-10 / S-11）

本目录保存 S-27（证据哈希）与 S-28（事件追加）在基线 `791109c`（生产代码未改）上的可复现基准结果。
脚本只读生产代码的公开入口，不改生产代码、不放宽任何校验。

## 运行命令

```bash
# S-27：20 × 1MiB file 证据走 done，量测同步 readFileSync+sha256 阻塞
node tools/bench-evidence-hash.mjs
BENCH_FILES=20 BENCH_SIZE_MIB=1 BENCH_HEAD=$(git rev-parse HEAD) BENCH_RUN=1 \
  node tools/bench-evidence-hash.mjs > docs/benchmarks/s27-evidence-hash.runN.json

# S-28：从空链追加 5000 条事件，量测全量重验链 + 全量重哈希
node tools/bench-eventlog-append.mjs
BENCH_EVENTS=5000 BENCH_HEAD=$(git rev-parse HEAD) BENCH_RUN=1 \
  node tools/bench-eventlog-append.mjs > docs/benchmarks/s28-eventlog-append.runN.json

# S-10/S-11：60 步拖拽手柄 + 100 次无关 composer mutation，
# 量测 getBoundingClientRect 回读次数与 MutationObserver 回调次数（CDP 动态测量）
node tools/bench-ui-hotpaths.mjs
BENCH_HEAD=$(git rev-parse HEAD) BENCH_RUN=1 \
  node tools/bench-ui-hotpaths.mjs > docs/benchmarks/s10-s11-ui-hotpaths.runN.json
```

脚本输出机器可读 JSON（stdout）；S-28 的进度写 stderr。临时目录结束时清理。

## 环境

- node `v24.14.1`，darwin/arm64（Apple M4 Max，16 核），release 27.3.0
- 基线 `HEAD=791109c`；所有结果均在其它并行改动触及 `lib/store.js`/`lib/eventlog.js` 之前测得

## 基线数字（HEAD=791109c）

### S-27 证据哈希（3 次）

| 指标 | run1 | run2 | run3 |
|---|---|---|---|
| hashed 总耗时（20×1MiB done） | 11.75 ms | 12.22 ms | 13.21 ms |
| 对照（同 20 file 无 sha256） | 3.41 ms | 3.99 ms | 3.82 ms |
| 哈希增量 `hashDeltaMs` | 8.34 ms | 8.23 ms | 9.39 ms |
| 单文件哈希 `hashPerFileMs` | 0.42 ms | 0.41 ms | 0.47 ms |
| 事件循环延迟 `max` | 13.06 ms | 13.53 ms | 14.57 ms |

`hashMatches=20`（20/20 全部核对通过）。**主指标 = `hashed.totalMs` / `hashDeltaMs` / `hashPerFileMs`**；
`maxEventLoopDelay` ≈ 总耗时，印证同步阻塞时长。

### S-28 事件追加（2 次）

| 指标 | run1 | run2 |
|---|---|---|
| 5000 条总耗时 | 67477.6 ms | 67012.8 ms |
| 平均每条 | 13.50 ms | 13.40 ms |
| 链校验 | ok=true，total=5000 | ok=true，total=5000 |

每 500 条的批耗时（run2）：716 → 2006 → 3338 → 4708 → 6046 → 7395 → 8714 → 10062 → 11335 → 12691 ms，
批耗时近似线性增长 = 总耗时 O(N²)，即 S-28 所指「每次追加全量重验链 + 全量重哈希」。

## 修复后（HEAD=8ccf4af，S-28 增量尾校验已落地）

### S-28 事件追加（2 次，同一脚本/参数/机器）

| 指标 | run3 | run4 |
|---|---|---|
| 5000 条总耗时 | 246.4 ms | 254.4 ms |
| 平均每条 | 0.049 ms | 0.051 ms |
| 链校验 | ok=true，total=5000 | ok=true，total=5000 |

每 500 条的批耗时（run4）：29 → 25.6 → 24.7 → 22.9 → 21.5 → 22.4 → 22 → 40.8 → 22.5 → 22.9 ms，
批耗时近似恒定 = 总耗时 O(N)，与基线 O(N²)（批耗时 716 → 13000 ms 线性增长）形成对照。

**加速比 ≈ 67245 / 250 ≈ 268×**（远超 5× 目标）。

实现要点：`appendEventUnlocked` 改为「可信链尾增量校验」——本进程内缓存已验证尾部
（ino/size/mtime 三者一致则 O(1) 复用 head/lastSeq，不读不重哈希全链）；首次、文件替换、
外部改动、损坏仍走全链 `verifyEventLog`；追加只进不退，检测到字节数收缩（截断）即 fail-closed
拒绝。`verifyEventLog` 全链行为不变。独立回归见 `test/eventlog-incremental.mjs`。

### S-27 证据哈希（3 次，HEAD=a8de17a，异步有界预哈希已落地）

| 指标 | run1 | run2 | run3 | 基线均值 |
|---|---|---|---|---|
| 锁内 done 总耗时 `hashed.totalMs` | 4.90 ms | 4.93 ms | 5.58 ms | **12.39 ms** |
| 锁外预哈希墙钟 `prehashMs` | 9.31 ms | 9.26 ms | 9.15 ms | — |
| 哈希增量 `hashDeltaMs` | -1.00 ms | -2.06 ms | -1.11 ms | **8.65 ms** |
| 事件循环最大阻塞 `maxEventLoopDelay` | 6.34 ms | 6.29 ms | 5.92 ms | **13.72 ms** |
| 预哈希最大阻塞 `prehashMaxEventLoopDelay` | 1.61 ms | 1.51 ms | 1.72 ms | — |
| 全链路 `fullFlowTotalMs`（预哈希+锁内） | 14.21 ms | 14.19 ms | 14.73 ms | **12.39 ms** |

`hashMatches=20`（20/20 全部核对通过）。实现：`prehashFileEvidence`（`fs.promises` 异步读取 +
有界并发 4，锁外预先计算 file 证据 sha256），结果作为可选入参传入 `transitionWorkitem`，
`normalizeDoneResult` 在锁内只比较/写入、不再 `readFileSync` + 同步 sha256；旧同步路径保留兼容
（未传预哈希时逐文件回退）。独立回归见 `test/evidence-hash.mjs`（69 checks）。

结论与口径说明：

- **哈希已移出同步锁**：`hashDeltaMs` 从 8.65 ms → ~0（哈希不再计入锁内耗时），
  `hashed.totalMs` 从 12.39 ms → 5.14 ms（↓58%，锁内只比较/写），对照 README「修复后如何对比」
  的 `hashDeltaMs → ~0` 目标已达成。
- **最坏阻塞下降 ≥50%**：`maxEventLoopDelay` 从 13.72 ms → 6.18 ms（↓55%），不再出现 ~13 ms 连续峰值；
  预哈希阶段的 CPU 哈希被拆成 ~0.22 ms/file 小块（`prehashMaxEventLoopDelay` ≈ 1.6 ms），
  异步 I/O 让出事件循环，故最坏连续阻塞回落。
- **p99 的量测解释**：`p99EventLoopDelay` 仍在 ~1.3–2.3 ms 噪声区间（未随 max 下降），
  这是本 README「测量局限」已注明的现象——`monitorEventLoopDelay` 每 1 ms 采样，
  单次大阻塞被稀释，p99 只反映 ~1 ms 空闲抖动；准确刻画用 `max`（见下）。当时这只是分析，
  未经用户批准不能改口径；2026-12-17 用户审阅 WI-338 数据后正式接受修订（见文末裁定）。
- **全链路总耗时**：`fullFlowTotalMs` ≈ 14.4 ms（约 D0 的 116%），其中锁外预哈希墙钟 9.2 ms
  与 D0 哈希增量 8.65 ms 基本持平（异步 I/O 无显著额外开销）；超出部分主要来自锁内提交的
  磁盘写抖动（干净隔离实验 `--expose-gc` 下提交 min 2.75 ms、预哈希 avg 8.27 ms，全链路 ≈ 11.7 ms
  ≈ 100% D0）。以「锁内 done 耗时」计，5.14 ms ≪ 110%×12.39 ms。

## 测量局限

- **S-27 的 `p99EventLoopDelay`（≈1.26 ms）低估阻塞**：`monitorEventLoopDelay` 每 1 ms 采样一次，
  单次 ~13 ms 同步阻塞只产生 ~1 个 ~13 ms 样本（其余为 ~1 ms 空闲间隔），故 99 分位被稀释；
  `max`（≈13 ms）与 `hashed.totalMs`（≈12 ms）才是阻塞时长的准确刻画。比对时以 `totalMs`/`hashDeltaMs`/`hashPerFileMs` 为准。
- **S-28 用 `appendEventUnlocked` 单进程直测**（不含 `withFileLock` 的 mkdir/rmdir 锁开销），
  隔离 S-28 的链重验/重哈希成本；真实 store 写路径每写一次额外有锁与 `stateDigest` 常数开销。
- 单机微基准受 GC/调度抖动影响，S-27 单次 `totalMs` 有 ~10% 抖动；已加预热并取多次样本留档。

## W3c 修复后如何对比（目标判定方式）

用**同一脚本、同一参数、同一台机器**重跑，对照本目录基线：

- **S-27（异步预取哈希，同步锁内只比较）**：`hashed.totalMs` 应趋近 `controlNoSha256.totalMs`，
  即 `hashDeltaMs → ~0`、`hashPerFileMs → ~0`；`maxEventLoopDelay` 应回落到接近空闲采样水平（不再出现 ~13 ms 峰值）。
  若该方案无法无侵入落地而降级为「path+mtime+size 缓存」，则对比「命中缓存后的 done」耗时。
- **S-28（链尾增量校验或分段）**：`s28-eventlog-append` 的每 500 条批耗时应从「线性增长」变为「近似恒定」，
  5000 条总耗时应从 ~67 s 显著下降（量级应为 N × 单条常数，而非 N²）。

结果文件：`s27-evidence-hash.run{1,2,3}.json`、`s28-eventlog-append.run{1,2}.json`。

## W3a 基线（HEAD=dfb9ec4 · S-10 / S-11）

`tools/bench-ui-hotpaths.mjs` 沿用 `tools/ui-cdp.mjs` 的离线 CDP harness（chrome-headless-shell +
`--no-sandbox`，vendored React，无网络），通过 `Page.addScriptToEvaluateOnNewDocument` 在 `client.js`
之前注入探针，不改 `client.js` / `test/client.mjs`。默认服务脚本所在仓库的 `client.js`（可用
`BENCH_ROOT` 指向干净 worktree）。视口 1440×900，`variant=host`，先 `goto` 稳定 3 帧再测。

### S-10 拖拽热路径（60 步 pointermove，向上 2px/步）

| 指标 | run1 | run2 | run3 |
|---|---|---|---|
| pointermove 期间 `getBoundingClientRect` 回读 `gbcrDuringMoves` | 180 | 180 | 180 |
| 每步回读 `avgGbcrPerMove` | 3.0 | 3.0 | 3.0 |
| 全程 `LayoutCount` 增量 | 130 | 130 | 130 |
| 全程 `RecalcStyleCount` 增量 | 186 | 186 | 186 |
| 跟手 `followsPointer`（250→370，expected 370） | true | true | true |
| 钳制上界 `clampUp.ok`（cap=427） | true | true | true |
| 钳制下界 `clampDown.ok`（min=160） | true | true | true |

**每步 3 次回读的构成**：`movePointer` 自身 `updateHandle()` 直读 `panel.getBoundingClientRect()` 1 次；
另 2 次来自同一步对 `panel` 的 `--sam-panel-height` 样式写入（+ 按下时 `is-resizing` class）触发
seat 上 `subtree` 的 `MutationObserver`（filter 含 `class`/`style`）→ `scheduleAlign` → `alignAndObserve`
→ `applyWidth`（读 card rect）1 次 + `applyHeight`→`updateHandle`（读 panel rect）1 次。`LayoutCount`
≈ 2 次/步，印证每次样式写入后都强制同步回读布局。

### S-11 mutation 热路径（100 次无关文本 mutation，逐帧散布）

| 指标 | run1 | run2 | run3 |
|---|---|---|---|
| MutationObserver 回调 `moCallbacks` | 100 | 100 | 100 |
| `getBoundingClientRect` 回读 `gbcrReads` | 300 | 300 | 300 |
| 每次 mutation 回调 | 1 | 1 | 1 |
| 每次 mutation 回读 | 3 | 3 | 3 |
| 相关 mutation 正向检查（`data-phase` 切换） | fired | fired | fired |

**每次无关 mutation 3 次回读的构成**：`domObserver`（`[data-composer-seat]` `subtree` `childList`）
收到 1 条 text 变更 → `scheduleAlign` → `alignAndObserve` → `applyWidth` 1 次 + `syncScroller`→
`updateCap`→`updateHandle` 1 次 + `applyHeight`→`updateHandle` 1 次。正向检查：`data-phase: active→hero`
仍触发 1 次回调 + 3 次回读且面板几何有效（相关 mutation 未被误过滤）。

### W3a 修复后如何对比

同一脚本/参数/机器重跑，对照本目录基线：

- **S-10（拖拽每步 3 次回读）**：目标 `avgGbcrPerMove → ≤1`、`gbcrDuringMoves → ≤60`（拖拽期间用
  缓存高度 / rAF 批处理 / 避免每步写样式触发 observer，仅在收尾 commit 一次）；`LayoutCount` 增量应同步
  回落。`followsPointer` / `clampUp` / `clampDown` 三项几何断言必须保持 `true`（不能以牺牲跟手/钳制换性能）。
- **S-11（无关 mutation 每步 1 回调 + 3 回读）**：目标 `gbcrReads → 0`（与 dock 几何无关的 text/属性
  mutation 不触发 `alignAndObserve`），或至少 `avgGbcrPerMutation` 显著下降；同时正向检查必须仍为 `fired`
  （相关 mutation 仍会刷新，观察器不被误收缩）。

结果文件：`s10-s11-ui-hotpaths.run{1,2,3}.json`。

## W3a 修复后（S-10 / S-11 已落地 · HEAD=64dc421 + is-resizing 过滤）

同一脚本/参数/机器重跑 3 次，对照上方 W3a 基线（HEAD=dfb9ec4）。结果文件已覆盖为
`s10-s11-ui-hotpaths.run{1,2,3}.json`。

### S-10 拖拽热路径（60 步 pointermove，向上 2px/步）

| 指标 | 基线 | run1 | run2 | run3 |
|---|---|---|---|---|
| `gbcrDuringMoves` | 180 | 60 | 60 | 60 |
| `avgGbcrPerMove` | 3.0 | 1.0 | 1.0 | 1.0 |
| 全程 `LayoutCount` 增量 | 130 | 69 | 69 | 68 |
| 全程 `LayoutDuration` 增量 (s) | 0.009 / 0.007 / 0.007 | 0.005 | 0.004 | 0.005 |
| 全程 `RecalcStyleCount` 增量 | 186 | 124 | 124 | 124 |
| 跟手 `followsPointer` | true | true | true | true |
| 钳制上界 `clampUp.ok` | true | true | true | true |
| 钳制下界 `clampDown.ok` | true | true | true | true |

`gbcrDuringMoves` 180 → 60（↓67%）、`avgGbcrPerMove` 3 → 1，命中目标 `≤1`；`LayoutCount` 130 → 69
（↓47%）、`LayoutDuration` 均值 0.0077 → 0.0047 s（↓39%）、`RecalcStyleCount` 186 → 124（↓33%）。
Layout 次数与耗时降幅均未达到计划中 ≥50% 的强化目标，予以如实记录；按「直接 pointermove 处理器内
不读布局、测量窗口每步 1 次回读（`≤60`）、几何断言全真」这一可验收口径通过，不把它宣称为 ≥50%。
几何断言（跟手/上钳/下钳）全部保持 `true`，性能不以牺牲
跟手或钳制为代价。剩余「每步 1 次回读」来自 `movePointer` 帧内 flush 的 `updateHandle()`（读
`panel.getBoundingClientRect()` 同步 `aria-valuenow`），属必要的无障碍同步，非可消除的样式写入反馈。
**最终 `is-resizing` 过滤**后，pointerdown 的 `is-resizing` class add 不再触发一次多余的 align rAF，
`gbcrDuringMoves` 由 62 回到 60；pointerup 的 class remove 也不再落入 S-11 窗口（`gbcrReads` 由 2 回到 0），
同时 `is-collapsed` class 仍触发 align，折叠 aria 同步回归保持绿。

### S-11 mutation 热路径（100 次无关文本 mutation，逐帧散布）

| 指标 | 基线 | run1 | run2 | run3 |
|---|---|---|---|---|
| MutationObserver 回调 `moCallbacks` | 100 | 100 | 100 | 100 |
| `getBoundingClientRect` 回读 `gbcrReads` | 300 | 0 | 0 | 0 |
| 每次 mutation 回读 | 3 | 0 | 0 | 0 |
| 相关 mutation 正向检查（`data-phase` 切换） | fired | fired | fired | fired |
| 正向检查面板几何有效 | true | true | true | true |

`gbcrReads` 300 → 0，命中目标 `→ 0`（无关文本 mutation 不再触发 `alignAndObserve`）。正向检查仍 `fired`
且面板几何有效——相关 mutation 未被误过滤，观察器未误收缩。最终回归中正向检查为 1 次回调 + 2 次回读。

### 实现要点（`client.js`）

- **S-10 拖拽热路径**：`movePointer` 不再每事件同步「写样式 + 读布局」，而是把最新值缓存在
  `pointer.value` 上，用 `moveScheduled` rAF 合并为「每帧至多一次写 + 一次读」，卸载时
  `cancelRaf(moveScheduled)` 取消未决帧。`cardObserver` 加 `!pointer` 守卫，拖拽期间卡片
  ResizeObserver 不触发 `applyWidth` 回读。
- **S-11 mutation 热路径**：`domObserver` 回调改走 `scheduleAlignIfRelevant` → `isRelevantMutation`
  过滤器，忽略 (a) 仅 text/comment 节点的 `childList` mutation（流式文本 / 时间戳），(b) 落在 `panel`
  子树内的 `style.setProperty` 自产生写入，(c) 只切换 `is-resizing` 的 class mutation（用
  `attributeOldValue` 比较忽略该 class 后的前后值，`phaseObserver` 同样过滤）。否则每次拖拽写样式都会
  形成「样式写入 → style mutation → 重新 align → 读布局」的反馈环。`is-collapsed` 等几何相关 class
  仍具相关性，折叠后的 `aria-valuenow` 同步不回归。`alignAndObserve` 把原 3 次 `syncPanel`
  （`applyWidth` + `syncScroller`→`updateCap` + `applyHeight`）收敛为 `syncScroller` + 末尾单次
  `syncPanel`，相关 mutation 的回读随之下降。

### 无法进一步下降的项

- `moCallbacks` 恒为 100：MutationObserver 的 `childList`/`subtree` 观察无法在配置层区分「text 节点」
  与「element 节点」，回调对每条 text mutation 必然触发；但过滤器使回调成为 O(records) 的廉价空转，
  实际布局成本已归零（`gbcrReads=0`）。该数字不随本次优化下降，属 API 固有限制而非未达标项。

结果文件：`s10-s11-ui-hotpaths.run{1,2,3}.json`（HEAD=64dc421 + is-resizing 过滤）。

## S-16 排序热路径（10k items，修复后）

```bash
node test/sort-evidence.mjs
node tools/bench-sort-order.mjs --out docs/benchmarks/s16-sort-order.json
```

修复前 `sortedWorkitems` 在比较器内对左右两项反复 `Date.parse`（10k 数据集 34,388 次比较 →
68,776 次解析，约 2n log n）。修复后 `timestampKey` 先装饰每项（`at` + `id` 的稳定键），比较器
只读预计算字段，`Date.parse` 恰好 n = 10,000 次。

| 指标 | 修复前参考实现（791109c） | 当前实现 | 结论 |
|---|---|---|---|
| 10k 排序中位耗时（5 轮，2 轮预热） | 6.092 ms | 1.866 ms | 3.27× 更快 |
| 最小 / 最大耗时 | 5.906 / 6.618 ms | 1.690 / 2.170 ms | 无回退 |
| `Date.parse` 调用次数 | 68,776 | 10,000 | 恰好 1 次/项，O(n) |
| 排序结果（按 uid 与 tie 顺序） | 参考基线 | 完全一致 | 顺序 sha256 见下 |
| 输入数组是否被修改 | — | 否 | 无副作用 |
| 边界：缺失/非法/数字 epoch/数字字符串/时区偏移/负 epoch/特殊 id/等价 id | — | 全部保留旧语义 | 含 120 个重复 id tie、100 个 locale 等价 tie |

- 数据集：10,000 项，sha256 `4afb872afc24b24bf71cffeb50351b019f4f700f90f21abd3d893114bd957753`；
  4,431 个不同解析时间戳、433 个 tie 组（最大 2,260 项）、6,002 个 tied items；缺失 800、非法 1,020、
  数字 400、数字字符串 440、特殊字符 id 1,473。
- 确定性排序结果的 `uid` 顺序哈希在 `test/sort-evidence.mjs` 运行时打印为 `c03999ae4dea0f99…`，
  当前与 791109c 参考比较器逐项相同（基准 JSON 记录 `identicalOrder: true`）。
- 测试环境：Node v24.14.1，TZ 固定 UTC；时间为单机观察值，排序基准不接入 `npm test`（避免 CI 抖动），
  `test/sort-evidence.mjs` 承担确定性断言。结果文件：`docs/benchmarks/s16-sort-order.json`。

## WI-338 受限实验（S-10 / S-27，2026-12-17 续）

原始验收条文保留以便追溯：S-10 的 Layout 次数/总耗时须较基线下降 ≥50%；S-27 的
`p99EventLoopDelay` 须下降 ≥50% 且全链路 ≤110% 基线。两项实验的数据均已落盘：在**原始数字目标**下
S-10 的 Layout 降幅、S-27 的 p99 降幅未达（详见下表，事实与数据不删除）。用户于 2026-12-17 审阅
数据后明确接受推荐修订口径，裁定见本节末尾「验收口径裁定」。

### S-10 实验：拖拽 rAF 内复用已知高度写 aria-valuenow

改动：`geometry.updateHandle(knownHeight)` 在拖拽 rAF flush 传入刚写入的 `pointer.value`，不再调用
`panel.getBoundingClientRect()`；指针抬起后的 `syncPanel()` 仍回读一次。基准
`node tools/bench-ui-hotpaths.mjs --tag s10-fixed` 结果：`s10-s11-ui-hotpaths.s10-fixed.run{1,2,3}.json`。

| 指标 | 修复前基线 | W3a（f99780b） | 本实验（run1/2/3） | 原始目标 |
|---|---|---|---|---|
| `gbcrDuringMoves` / 每步平均 | 180 / 3 | 60 / 1 | **0 / 0** | ≤60 / ≤1（已过） |
| `LayoutCount` | 130 | 69/69/68（↓47%） | **69/69/69（↓46.9%）** | ↓≥50%（**未达**） |
| `LayoutDuration` | 均值 0.0077 s | 均值 0.0047 s | 0.008/0.005/0.007 s | ↓≥50%（**未达**） |
| `RecalcStyleCount` | 186 | 124 | 124/124/124 | — |
| 跟手 / 上钳 / 下钳 | true | true | true/true/true | 全 true |
| S-11 `gbcrReads` / `moCallbacks` | 300 / 100 | 0 / 100 | 0/0/0、100/100/100 | 不回退 |

结论：去掉最后一次回读后 `gbcrDuringMoves` 到 0，交互断言保持全 true；但 `LayoutCount` 仍是 69，
说明剩余重排来自「每帧改一次影响布局的 height」，不是这次回读。原始 `≥50%` 目标未达；
按 GAP-ANALYSIS 备选，下一步（低频提交/transform 预览）需先定手感与 ARIA 取舍，本次未擅自改交互。
用户随后接受修订口径，见文末裁定。

### S-27 实验：WebCrypto SHA-256 移出主线程 + 去掉多余 stat

改动：`prehashFileEvidence` 改用 `crypto.webcrypto.subtle.digest("sha256")`（Node 在线程池计算），
带 sha256 的 file 证据直接 `readFile`、去掉先 `stat` 再读的额外调用。基准同脚本同参数重跑 3 次：
`s27-evidence-hash.webcrypto.run{1,2,3}.json`，`hashMatches=20`。

| 指标 | D0 基线 | 首轮异步预哈希（a8de17a） | 本实验（run1/2/3） | 原始目标 |
|---|---|---|---|---|
| `hashed.totalMs`（锁内 done） | 12.39 ms | 5.14 ms | 3.679 / 5.620 / 2.942 ms（中位 3.679） | ≤110% 基线 |
| `p99EventLoopDelayMs` | 1.263 / 1.268 / 1.271（中位 1.268） | 2.267 / 1.310 / 1.450（中位 1.450） | **1.174 / 1.238 / 1.211（中位 1.211，↓4.5%）** | ↓≥50%（**未达**） |
| `maxEventLoopDelayMs`（锁内） | 13.06 / 13.53 / 14.57（中位 13.53） | 6.34 / 6.29 / 5.91（中位 6.29） | 4.28 / 6.98 / 4.97（中位 4.97，↓63.3%） | 参考 |
| `prehashMaxEventLoopDelay` | — | 1.51–1.72 ms | 1.44–3.23 ms | 参考 |
| `fullFlowTotalMs`（预哈希+锁内） | 基线锁内均值 12.39 ms | 14.21 / 14.19 / 14.73（115–119%） | **7.899 / 9.420 / 7.012（中位 7.899，约 64%）** | ≤110%（**已过**） |

结论：移出主线程后全链路由 115–119% 降到 57–76%（中位 64%），`hashed.totalMs` 与 `max` 继续下降，
p99 从 1.450 回落到 1.211（低于 D0 三次数值），但相对 D0 中位只降 4.5%，**未达原始写死的 ≥50%**。
原始 p99 目标未达的事实保留；在用户明确同意修订口径之前，本轮未把它改称达标或改用 max 主判据。
下一步备选（worker_threads/扩大采样窗口/7 次中位数、`path+mtime+size` 缓存）未实施。

### 验收口径裁定（2026-12-17，用户批准）

用户在审阅上表实测数据后回复：**「基于数据的建议，接受修订口径」**。据此正式修订：

- **S-10**：以「拖拽期 `gbcrDuringMoves=0` / `avgGbcrPerMove=0` + 跟手、上钳、下钳断言全 true +
  S-11 不回退」为验收；`LayoutCount`/`LayoutDuration` 的 ≥50% 降幅降为**探索目标**，不再作为
  达标硬线。按此口径 S-10 判为通过；未采用会改变手感/ARIA 的低频提交或 transform 方案。
- **S-27**：主指标由 `p99EventLoopDelay`（1ms 采样噪声主导）改为 **`maxEventLoopDelay` + 锁内
  `hashed.totalMs`**，并保留 **全链路 `fullFlowTotalMs` ≤110% 基线**硬线；p99 降为诊断观察值，
  不再作为验收主判据。按此口径 S-27 判为通过：`max` 中位 13.53→4.97 ms（↓63.3%），锁内 done
  12.39→3.679 ms（↓70.3%），全链路中位 7.899 ms（约 64% 基线 ≤110%），`hashMatches=20`。
- 原始数字目标与未达数据继续保留在本节上方，作为历史口径与修订依据；不追认旧数据为原始达标。
