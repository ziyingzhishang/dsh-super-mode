# ADR-0003: projection 只读快照边界 — 折叠不得触文件系统

**状态:** 提议（Proposed）
**日期:** 2026-12-17
**决策者:** arch（架构 ADR 与几何适配重构）
**关联发现:** S-20（P3）· 走查基线 `791109c9eaff0514d2598c91fdfba7863f7bfed4`

## 背景

`core/projection.js` 的职责是「把 `workitem` 工具产出的完整工作项快照折叠成客户端可读的只读视图」。「它绝不读账本文件、绝不触文件系统」这一边界目前**只写在文件头注释里**（`core/projection.js:1-9`），没有任何类型、依赖或运行时的强制。未来任何一次改动（例如顺手读 `events.jsonl` 或 `workitems.json` 做「新鲜验证」）都会静默破坏「快照 vs 新鲜验证」的语义，把只读投影变成二次读盘，且无测试能拦截。

`core/tools.js` 通过 `onProjectionItem`（`core/index.js:68`）把 `workitem done` 的宿主回执快照交给投影折叠；投影的产物再经 `appendSamWorkitemEvent` 回写进宿主 session（`appendPluginRecord`，是「发布快照」而非「读新鲜账本」）。这条链路的边界如果只靠注释，跨模块改动时极易被误越。

## 决策

我们将固化「**projection = 纯只读快照折叠，不得触文件系统**」为可执行契约：

1. **纯折叠闭包**：`createSamWorkitemsProjection().apply(state, event)` 及其内部 `foldResult` / `viewOf` / `assertItem` / `createStateSchema` / `createViewSchema` / `readFirstJson` / `extractItems` / `normalizeLegacyItem` 均为纯函数——输入只有 `state` 与 `event`，输出新 state 或原引用，绝不 `import fs`、绝不读任何文件。
2. **发布层与折叠层分离**：`appendSamWorkitemEvent(sessions, item, options)` 与 `installSamWorkitemsProjection(ctx)` 属于 host 接线层，只通过 `sessions.appendPluginRecord`（或 `options.appendPluginRecord` 注入）发布快照，同样不读账本文件；它们不是「折叠」的一部分，测试时用注入 seam 隔离。
3. **可执行护栏**：新增测试用「遇调用即抛错的 fs」证明 projection 折叠路径不触发任何 fs 调用；一旦 future 改动误触 fs，测试必失败。

## 职责边界

| 模块 | 职责 | 允许触碰 | 禁止触碰 |
| --- | --- | --- | --- |
| `core/projection.js`（折叠闭包） | 把 tool 回执快照折叠为只读视图 | 内存 state/event | 文件系统、`events.jsonl`、`workitems.json`、网络、时钟以外副作用 |
| `core/tools.js` | 定义 `workitem/rules_check/attention/mode_status` 工具；产出宿主回执快照，经 `onProjectionItem` 交给投影 | 调用 store（经注入）取状态 | 直接读账本文件绕过 store |
| `core/projection.js`（发布接线 `appendSamWorkitemEvent`） | 把折叠后的快照发布进宿主 session，闭合跨 session 缺口 | `sessions.appendPluginRecord` / `options.appendPluginRecord` | 读账本文件做「新鲜验证」 |
| `core/index.js`（接线） | 组装 `onProjectionItem = (item) => appendSamWorkitemEvent(sessions, item)` | 注入 seam | — |

## 测试方案（可执行、拦截 fs 污染）

`core/projection.js` 当前**零 import**（无 `fs`），纯折叠天然不触 fs。护栏要防的是**未来回归**，因此必须让「未来误加 fs 调用」可被测试捕获：

1. **运行时守卫（推荐，主护栏）**：用 Node `module.register()`（Node ≥ 20.6，`--import`）注册一个 loader hook，拦截对 `node:fs` 的解析，注入一个「任何方法调用都抛错」的代理。测试中 import 并驱动 `createSamWorkitemsProjection().apply(...)` 跑一段代表性事件流（`tool/call` → `tool/result` 含 `workitem list`/`done` JSON，及无关 session 事件），断言折叠全程完成、无异常。若未来 projection 引入 `fs.readFileSync`，代理立刻抛错 → 测试红。
2. **依赖注入 seam（发布层）**：`appendSamWorkitemEvent` 已接受 `options.appendPluginRecord`，测试注入 stub，避免真实 host 安装；折叠路径本就无 fs 依赖，无需注入。
3. **静态守卫（次护栏，CI 友好）**：断言 `core/projection.js` 源码不出现 `import ... from "fs"` / `require("fs")` / `readFileSync` / `writeFileSync` / `readdirSync` / `statSync` / `mkdirSync` 等符号。轻量、确定性，配合运行时守卫双保险。

测试要点：折叠在「不触 fs」下仍正确处理 `apply` 的三种事件（`SAM_WORKITEM_EVENT` 直接快照、`tool/call` 记 pending、`tool/result` 折叠结果），且无关 session 事件不分配（`viewOf` 的 WeakMap 缓存语义不变）。

## 迁移步骤

1. 新增 `test/projection-readonly.mjs`（或并入 `test/` 既有结构）：运行时 fs 守卫 + 代表性事件流 + 静态符号断言。
2. 用 `options.appendPluginRecord` 注入 stub，覆盖 `appendSamWorkitemEvent` 的发布路径（不触真实 host）。
3. 若未来需要在折叠外做「新鲜验证」，必须落在 `core/tools.js` / store 层，不得进入 `core/projection.js` 折叠闭包；本 ADR 的守卫会在引入时即红。

## 验收/测试计划

- 一旦 projection 折叠路径误调 fs，测试必失败（运行时守卫 + 静态断言双保险）。
- 纯折叠 `apply` 对「直接快照 / pending / tool result」三类事件的行为不变（不触 fs 也能折叠正确）。
- `npm test` 全绿；文档与代码引用对齐（`core/projection.js` 头注释与本 ADR 一致）。

## 后果

### 积极方面
- 「只读快照 vs 新鲜验证」从注释升格为可执行契约，跨模块改动有护栏。
- 发布层与折叠层边界显式化，未来重构不会误把读盘塞进投影。

### 消极方面（已知权衡）
- 引入一个 `module.register()` loader 守卫，稍增测试复杂度；静态守卫是确定性兜底，可先落地静态 + 注入，再视需要加运行时守卫。

### 风险
- **守卫过严**：若未来投影合法地需要读内存以外的只读数据（如配置），会被误拦截。缓解：任何新增依赖先在 ADR-0003 上更新边界，再改守卫。
- **`module.register` 版本兼容**：Node < 20.6 无 `module.register`。缓解：静态守卫与注入 seam 不依赖 Node 版本，作为默认；运行时守卫按 Node 版本条件启用。

## 相关决策

- 本 ADR 固化的是 `core/projection.js` 已有注释语义，与 S-14（锁层）、S-02/S-09（几何层）无耦合。
- 与「只读模式 `SUPERAGENT_MODE_READ_ONLY=1`」语义一致：投影在任何模式下都只读快照，不产生写盘副作用。
