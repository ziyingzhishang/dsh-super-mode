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
- **p99 不作为判据**：`p99EventLoopDelay` 仍在 ~1.3–2.3 ms 噪声区间（未随 max 下降），
  这是本 README「测量局限」已注明的现象——`monitorEventLoopDelay` 每 1 ms 采样，
  单次大阻塞被稀释，p99 只反映 ~1 ms 空闲抖动；准确刻画用 `max`（见下）。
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
