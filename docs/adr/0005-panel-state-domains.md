# ADR-0005: 面板状态双域边界 — 几何控制器快照与 React 视图状态（S-09 范围修订）

**状态:** 已接受（Accepted）
**日期:** 2026-12-17
**决策者:** arch（架构 ADR 与几何适配重构）
**批准:** 用户 · 2026-12-17 · 「按推荐方案执行」（S-09 二选一选 A：收敛范围 + 补强证据）
**关联发现:** S-09（P2）· 走查基线 `791109c9eaff0514d2598c91fdfba7863f7bfed4`
**相关 ADR:** ADR-0001（HostGeometryAdapter）、ADR-0004（client.js 拆分构建）
**验证:** `tools/verify-panel-state-table.mjs`

## 背景

S-09 的原始验收措辞要求（见 `GAP-ANALYSIS.md` §S-09，与
`docs/adr/0001-host-geometry-adapter.md:101` 的计划口径一致）：

> 宽/高/折叠/手动高度收敛为一个 reducer/状态快照并单向派生；所有 CSS 变量、class、ARIA、
> localStorage 由一个同步函数从该状态派生；有加载/拖拽/折叠/重置/缩放的全状态转换表测试。

走查发现这条结构目标没有达成：

- 几何域已经收口：`client/src/geometry.js` 的 `SamPanelGeometry` 闭包内有一个 `geometry`
  快照（`width / height / cap / capVar / manual / frozen / pinned`），`derivePanelGeometry`
  是纯派生函数，`syncPanel()` 把派生值写到 CSS 变量与 resizer ARIA（`client/src/geometry.js:210`、`:55`、`:288`）。
- 折叠态没有进入这个快照：`collapsed` 仍是 `client/src/components.js:1175` 的 React
  `useState`；`toggleCollapsed()`（`:1408`）在同一个 toggle 路径里 `setCollapsed` 并
  `writePanelCollapsedPreference`，class、`aria-expanded`、`data-sam-collapsed` 由 React 渲染。
- `test/state-source.mjs` 只覆盖了 `derivePanelGeometry` 的纯函数输入与存储往返，没有一张
  「加载 → 拖拽 → 折叠 → 重置 → 缩放」的最终 DOM/ARIA/storage 转换表。

`GAP-ANALYSIS.md` §S-09 因此把它判为「实现未收口 / 边界设计未完成」，并给出 A、B 两个处置：
A 是正式承认两个状态域并用转换表补证据，需要用户批准修改 S-09 的原始验收措辞；B 是把
`collapsed` 强制并入同一快照（1–2 人日，牵涉 hook 与渲染回归）。用户于 2026-12-17 选择 A
（「按推荐方案执行」）。

本 ADR 记录这次**已批准的范围修订**：ADR-0001 中「把宽度/高度/折叠/手动高度收敛为
reducer/state snapshot，再由一个同步函数派生 CSS 变量、class、ARIA 与 localStorage」的
S-09 未来口径（`:101`）由本文取代；ADR-0001 的 HostGeometryAdapter 锚点契约本身不变。

## 决策

**接受方案 A：不把 `collapsed` 塞进几何快照，也不追求所有字段共用一个 reducer。正式承认
两个各自单一来源的状态域；跨域只通过 DOM 属性、CSS 与 localStorage 交接。**

自本 ADR 起，S-09 的验收措辞替换为：

1. **域内单一来源**：每个字段在其所属域内只有一个所有者 / 写入路径；跨域不读写对方的 JS 状态。
2. **跨域只走 DOM/CSS/storage**：域间协作仅通过面板 DOM 属性、CSS 变量与 `localStorage` 发生。
3. **转换表见证**：一张覆盖「加载 → 展开 → 拖拽 → 折叠 → 恢复 → 重置 → 视口边界 →
   detail/list」的转换表（`tools/verify-panel-state-table.mjs`），逐步见证最终
   DOM / ARIA / storage 一致。

原措辞里的「单一 reducer/状态快照」与「所有 CSS 变量、class、ARIA、localStorage 由一个同步
函数派生」不再作为 S-09 的验收项；方案 B（合并 `collapsed`）明确不做。

## 两个状态域

### 域 A — 几何控制器（`client/src/geometry.js`）

**所有者与状态**：`SamPanelGeometry` 闭包里的 `geometry` 对象（`:210`）保存
`width / height / cap / capVar / manual / frozen / pinned`。`manual` 的初值来自
`readPanelHeightPreference`（`:10`），`pinned = manual !== null`；`pointer` 是拖拽期间的
瞬时引用（不在快照字段内）。快照位于闭包内，不导出。

**派生**：`derivePanelGeometry(source)`（`:55`）是几何计算的唯一纯函数：

- `cap` 来自 `floor(scroller.clientHeight / 2)`；无 scroller 时先取 `computed max-height`，
  仍不可用才退到 `floor(innerHeight / 2)`；`capVar = cap + "px"`；
- `width` 来自 composer card 的 `getBoundingClientRect().width`（四舍五入到 2 位）；
- `height` 的优先级：拖拽预览 `pointerValue` → detail 视图公式（宽屏 `min(610, 0.7 * innerHeight)`，
  `narrow`（`BREAKPOINTS.narrow = 700`）时 `min(620, 0.76 * innerHeight)`）→ `manual` →
  `frozen`（`pinned` 时）→ `null`（auto，交由 CSS）。

**写出**：`syncPanel()`（`:288`）在非拖拽路径上调用 `derivePanelGeometry`，把派生值提交进
`geometry` 并只在这里写 DOM：

- `--sam-panel-height` = `geometry.height`（auto 时为 `null`，即移除该变量）；
- `--sam-panel-cap` = `geometry.capVar`；
- `panel.style.width` / `marginInline`（`setWidth`）；
- `updateHandle()`（`:316`）写 resizer 的 `aria-valuemin` / `aria-valuemax` /
  `aria-valuenow`。`aria-valuemax = max(min, cap)`；`aria-valuenow` 取
  `Math.round(panel.getBoundingClientRect().height)` 并夹在 `[min, max]` 里。

**持久化**：`writePanelHeightPreference`（`:21`）只由几何域调用：pointer 结束、键盘调整、
reset 时写入 `superagent-mode:sam-panel-height.v1`（`Math.round` 后的整数）；reset 时
`removeItem`。

**不拥有折叠**：几何控制器不读 React 的 `collapsed`。它只通过渲染后的 DOM 获得折叠的
**效果**（`.is-collapsed` 改 CSS 高度，进而是 `getBoundingClientRect()` 与
`aria-valuenow`）；`isDetailView()`（`:335`）读 panel 的 `is-detail` class 来切换 detail 高度公式。

**一个必须写明的例外**：拖拽期间有一条 S-10 引入的受控快路径。`movePointer` 的 rAF 用
`pointer.cap` 钳制后直接写 `geometry.height` / `--sam-panel-height`，并用
`updateHandle(pointer.value)` 预览 ARIA；它不经过 `syncPanel()`。pointerup 后
`finishPointer` 调 `updateCap()` + `applyHeight()` 回到 `syncPanel()` 的已提交派生，
并把 `geometry.manual` 向上取整后写 storage。这条例外仍属几何域，且被转换表的拖拽行覆盖
（`after pointer up` 的 CSS/ARIA/storage 一致）；它正是本 ADR 不声称「一个同步函数写完
一切」的原因之一。

### 域 B — React 视图状态（`client/src/components.js`）

**所有者与状态**：`SamWorkitemDock` 的 React state / refs：

- `collapsed`：`useState(() => readPanelCollapsedPreference(window))`（`:1175`）；
- 视图模式：`openItem` / `viewMode`（list ↔ detail，`:1260`），tab / filter、draft、feedback 等；
- 焦点与滚动记忆：`scrollMemory`（`:1188`）在折叠前保存 list / detail 的 `scrollTop`，展开后恢复。

**折叠写入路径**：`toggleCollapsed()`（`:1408`）在同一个 handler 里：

1. 若正在折叠，先读 `[data-sam-list-scroll]` / `[data-sam-detail-scroll]` 的 `scrollTop`
   存入 `scrollMemory`；
2. `setCollapsed(next)` 并 `writePanelCollapsedPreference(window, next)`（`:1421`）；
3. `afterRender` 中恢复对应 scroller 的 `scrollTop`，并把焦点放回
   `[data-sam-panel-collapse]` 按钮（`:1429-1430`）。

**DOM 输出**（React 渲染，来自视图状态）：

- panel：`is-list` / `is-detail`、`is-collapsed`，`data-view="list|detail"`，
  `data-sam-collapsed="true|false"`，detail 时还有 `data-sam-detail`；
- collapse button（`:1643`）：`aria-expanded`、`aria-label`、`aria-controls="sam-panel-body"`；
- list / detail 的 body 用 `id="sam-panel-body"`，折叠时保留挂载、由 CSS 隐藏；
- 重排/焦点恢复属于视图域，不改几何 CSS 变量，也不写高度 storage。

**折叠持久化**：读 `readPanelCollapsedPreference`（`geometry.js:31`）只认 `"1"`；
写 `writePanelCollapsedPreference`（`:39`）存 `"1"` 或 `removeItem`，都带 try/catch，storage
不可用时静默降级。

### 跨域交接（只有这些通道）

| 交接 | 机制 | 方向 |
|---|---|---|
| 折叠 → 几何 | `.is-collapsed` 改渲染高度；`geometry.js` 的 `MutationObserver` 观察到 class 变化后重新 `syncPanel()`（其内 `updateHandle` 重测 rendered rect 写 `aria-valuenow`） | React 渲染 → DOM → 几何 |
| 视图模式 → 几何 | `isDetailView()` 读 `.is-detail`，detail 高度公式与 list 手动高度不同 | React 渲染 → DOM → 几何 |
| 几何 → 布局 / ARIA | `--sam-panel-height`、`--sam-panel-cap`、panel inline width、resizer `aria-valuemin/max/now` | 几何 → CSS/DOM |
| 持久化 | `superagent-mode:sam-panel-height.v1`（几何读写）；`superagent-mode:sam-panel-collapsed.v1`（React 读写） | localStorage ↔ 各域挂载/写入路径 |

`geometry` 闭包与 React state 之间**没有**共享对象、事件总线或互相调用的 setter；两域的
一致性是 DOM 渲染完成后的可观察结果，不是事务性的 JS 同步。

## 保证（本 ADR 承诺的证据面）

1. **域内单一所有者**：几何字段只在 `geometry` 闭包内读写，派生只由 `derivePanelGeometry`
   定义；非拖拽写出现在只经 `syncPanel()` → `setWidth` / `setPanelVar` / `updateHandle`。
   拖拽预览是上节写明的受控快路径。
2. **折叠单一所有权**：`collapsed` 只在 `SamWorkitemDock` 的 state 中；改变它必须走
   `toggleCollapsed()`，state 更新与 `writePanelCollapsedPreference` 在同一 handler；class /
   `aria-expanded` / `data-sam-collapsed` 均由该 state 的渲染派生。恢复初值走
   `readPanelCollapsedPreference`。
3. **几何输出单一所有权**：`--sam-panel-height` / `--sam-panel-cap` / panel inline width 与
   resizer 的 ARIA 只由几何域写；React 不写它们。`aria-valuenow` 是 rendered rect 的
   clamp 结果，`aria-valuemax` 是 `derivePanelGeometry` 的 cap（不是硬编码 610/620）。
4. **跨域不走 JS 状态**：两域只经上表的 DOM 属性 / CSS / localStorage 交接；没有把
   `collapsed` 或 React 视图状态注入 `geometry` 快照。
5. **转变后的可观察一致**：`tools/verify-panel-state-table.mjs` 在当前分支工作树上验证
   15 步 / 82 条断言全 PASS，page error 与 harness error 均为 0（1440×900 与 375×560
   两个视口），覆盖：
   - `load.persisted`：seed 手动高度 340 + 折叠偏好后 reload，class / `data-sam-collapsed` /
     `aria-expanded` / `--sam-panel-height` / storage 一致，body 隐藏但挂载，resizer 隐藏，
     `aria-valuemax` 仍为 scroller cap；
   - `expand.from-load`、`expand.restore`：手动高度 340 / 420 恢复、`aria-valuenow` 与
     rendered height 一致、折叠 storage 清除、focus 回到折叠按钮、列表 `scrollTop` 复原；
   - `drag.resize` / `drag.persist-reload`：指针拖拽 340 → 420，CSS 变量、`aria-valuenow`、
     storage 的整数 420 三者一致，重载后仍一致；
   - `collapse.state`：class / `data-sam-collapsed` / `aria-expanded` 置位，折叠 storage 写
     `"1"`，body 隐藏但挂载、resizer 隐藏，几何 `aria-valuemin/max` 不被破坏；
   - `reset.auto` / `reset.persist-reload`：双击 resizer 后高度 storage 为 null、
     `--sam-panel-height` 移除、回到 auto 基线 250、`aria-valuenow` 同步；
   - `viewport.boundary`：1440×900 → 375×560 → 1440×900，手动高度 420 在窄视口被
     `aria-valuemax` 钳到 257（scroller 514 / 2），回宽屏恢复 420，storage 与状态不变；
   - `detail.enter` / `detail.collapse` / `detail.expand` / `detail.back-to-list`：detail
     视图高度 610（`min(610, 0.7 * 900)`）与 `--sam-panel-height` 一致，detail 下没有
     resizer、不写高度 storage，折叠/展开保留 `data-sam-detail`，返回 list 后回到 auto 基线。
6. **失败可见**：脚本逐步打印 `PASS/FAIL <step>`，任一断言失败或收集到 page error
   （`Runtime.exceptionThrown` / console.error / Log error）或 `window.__samHarness.errors`
   就退出 1；`--json` 输出带 `{step, asserted, observed, pass}` 的完整行。

## 明确不声称（Non-claims）

- **不是单一 reducer，也不是单一状态快照**：`collapsed` 不并入 `geometry`；没有「所有字段
  一个快照」的结构；不把几何域或视图域合并。
- **不导出 reducer / 快照**：`geometry` 闭包不可从外部读写；`derivePanelGeometry` 是导出的
  纯函数，它只覆盖几何派生，不是完整面板状态的 reducer；测试通过真实 DOM 驱动，不直接
  调用私有快照。`test/state-source.mjs` 不覆盖全转换表，本 ADR 的转换证据以 CDP 表为准。
- **没有一个同步函数写全部输出**：几何写 CSS 变量 / inline width / resizer ARIA；React 写
  class / `aria-expanded` / `data-sam-collapsed` / view 属性与折叠 storage；CSS 决定折叠
  时的高度。不声称「一个函数从同一 snapshot 派生 CSS 变量、class、ARIA 与 localStorage」。
- **不声称跨域原子事务**：React 提交后 class 改变，几何的 `MutationObserver` 异步再同步
  `aria-valuenow`；表只断言**稳定后**的一致，不声称半帧以内的同步。
- **不声称 `--sam-panel-height` 始终等于 rendered height**：折叠时保留手动变量（如 `420px`）
  而 CSS 强制折叠高度 42px，此时 `aria-valuenow` clamp 到 `aria-valuemin`（本次观测为
  160）——它不是展开态手动高度的表示；`aria-valuemin/max` 仍是几何 cap。detail 下没有
  resizer，因此没有 resizer ARIA 断言（表里记为 `—`）。
- **不声称手动高度在 detail 下生效**：detail 用独立公式（610 / 620 上限，0.7 / 0.76），
  不读手动高度 storage；折叠/展开 detail 也不写高度 storage。
- **不声称 storage 一定会成功**：两个 key 的读写都在 try/catch 内；隐私模式/配额失败时
  读回默认值，UI 仍可工作。不声称跨 tab 的 storage 同步。
- **不声称覆盖所有操作序列**：只覆盖脚本中的确定性序列（含 reload 与两个视口）；不做随机
  顺序 fuzz，不做真实 DSH 宿主（仅离线 CDP harness）的交互验收。

## 备选方案

- **A（采纳）**：承认双域 + 边界 ADR + 转换表补证。改动小、保持 React 对折叠的渲染所有权，
  且以最终 DOM 可观察事实补上 S-09 最关键的证据缺口。
- **B（拒绝）**：把 `collapsed` 并入 `geometry` 快照，几何层统一写 class/ARIA/storage，
  React 订阅消费。需要挑动 `components.js` 的渲染路径、焦点/滚动恢复与 `hook`，还要全量
  `verify:ui` 回归；1–2 人日，用户可见行为无收益。若未来要共享 reducer 再重新评估。
- **C（拒绝）**：保持现状并只改文案/把部分完成写成完成。S-09 的核心不是文案而是边界未定
  + 缺证据；不写 ADR 会让下一位读者继续以为存在单一 snapshot。
- **D（拒绝）**：新建一套共享 store/事件总线，两域互相订阅。相比现有 DOM 交接引入更多
  状态与生命周期面，超出 S-09 的收益；当前 DOM 通道已被转换表覆盖。

## 后果

**积极**：边界有纸面归属，S-09 可被独立复核；改动不侵入 `components.js` 的渲染与焦点/
滚动逻辑；几何数学仍是可单测的纯函数；转换表把「最终 DOM/ARIA/storage 一致」变成可重复
的机器证据。

**代价 / 已知权衡**：两域经 DOM class 协作，`.is-collapsed` / `.is-detail` 是事实上的契约
（重命名不会类型报错，需要转换表与 `verify:ui` 兜住）；两个 storage key 属于不同域，
  理论上可以独立存在（例如只有高度、没有折叠是合法状态）；`--sam-panel-height` 在折叠态是
  「手动高度变量」而渲染高度是 42px、`aria-valuenow` 为 160（本次观测），读者需要按
  上文的语义理解。
拖拽预览存在一条绕过 `syncPanel` 的 S-10 快路径，已作为受控例外记录。

**风险**：

- 改 class 名（或 detail 公式）时几何可能失配，转换表 / `verify:ui` 必须先更新；建议改
  DOM 契约前先回看本 ADR 的交接表。
- `MutationObserver` 的 class 观察与几何写 `style` 之间有忽略 style 的防循环逻辑；新增
  响应属性要确认不会形成同步环（转换表会因 `aria-valuenow` 不收敛而失败）。
- 视口 `narrow` 边界（700）两侧的 detail 高度与 list cap 是两套取值；改断点要同时看
  `BREAKPOINTS`、geometry 与样式。
- 未来若要求真正的共享状态/reducer，应新写 ADR 取代本边界（以及 ADR-0001:101 的旧口径），
  不要在本 ADR 上隐性扩展。

## 验证

```sh
node --check tools/verify-panel-state-table.mjs
node tools/verify-panel-state-table.mjs          # 默认: 逐步 PASS/FAIL + 转换表汇总
node tools/verify-panel-state-table.mjs --json   # 机器可读的 {step, asserted, observed, pass} 行
```

- 运行环境：`tools/ui-cdp.mjs` 的 `launchChrome` / `startHarnessServer` / `openHarnessPage`，
  访问 `/harness?lang=zh&variant=host`，真实 `client.js`；无网络依赖（React 已 vendored）。
  viewport 为 1440×900 与 375×560（`BREAKPOINTS.narrow = 700`）。
- 当前分支工作树（2026-12-17）结果：**15/15 步 · 82/82 断言 PASS · page errors 0 ·
  harness errors 0**，实际耗时约 8 秒。
  步骤：`baseline.clean`、`load.persisted`、`expand.from-load`、`drag.resize`、
  `drag.persist-reload`、`collapse.state`、`expand.restore`、`reset.auto`、
  `reset.persist-reload`、`viewport.boundary`、`detail.enter`、`detail.collapse`、
  `detail.expand`、`detail.back-to-list`、`errors.clean`。
- 脚本自行清空并 seed `localStorage`（高度 340 / 420、折叠 `"1"`），不依赖测试顺序之外的
  初始状态；每个 `step` 记录 `{step, asserted, observed, pass}`；page / harness error 跨
  所有步骤聚合，最终 `errors.clean` 行兑现「收集并因页面错误失败」。
- 这是离线 CDP 见证，不是真实 DSH 宿主的交互验收；`npm test` 与 `npm run verify:ui`
  仍是独立回归门。`test/state-source.mjs` 保持纯函数/存储往返测试，不替代本表。

## 参考

- `GAP-ANALYSIS.md` §S-09（`/Users/xudong/Documents/deepseek-harness/default-workspace/sam-code-review-2026-12-16/GAP-ANALYSIS.md`）
- `docs/adr/0001-host-geometry-adapter.md`（HostGeometryAdapter；`:101` 的 S-09 旧口径由本文修订）
- `docs/adr/0004-client-split-build.md`（`client/src/*` 落在 `client.js` 组装前）
- `client/src/geometry.js`、`client/src/components.js`、`client/src/styles.js`（`BREAKPOINTS`）
- `test/state-source.mjs`（S-09 纯函数与存储往返）
- `tools/verify-panel-state-table.mjs`（本 ADR 的转换表见证）

## 相关决策

- ADR-0001：HostGeometryAdapter 的锚点契约；本 ADR 只修订其 S-09「单一 reducer」口径。
- ADR-0004：client.js 拆分装配；`geometry.js` / `components.js` 是拆分后的落点。
- S-09 原始整改项的验收口径：按本 ADR 的「S-09 验收措辞替换」执行；`CHANGELOG.md` 的
  S-09 完成状态以 Lead 的交付说明与 `tools/verify-panel-state-table.mjs` 证据为准。
