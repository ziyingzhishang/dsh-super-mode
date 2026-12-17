# ADR-0001: HostGeometryAdapter — 收敛 SamPanelGeometry 对宿主内部 DOM 的强耦合

**状态:** 已接受（Accepted；S-09 口径由 ADR-0005 修订）
**日期:** 2026-12-17
**决策者:** arch（架构 ADR 与几何适配重构）
**关联发现:** S-02（P1）、S-09（P2）· 走查基线 `791109c9eaff0514d2598c91fdfba7863f7bfed4`

> 2026-12-17 追记：用户批准 S-09 方案 A。ADR-0001:101 中「宽/高/折叠/手动高度收敛为单一
> reducer/状态快照并由一个同步函数派生全部输出」的旧口径由 ADR-0005（面板双状态域）取代；
> 本 ADR 的 HostGeometryAdapter 锚点契约本身不变。

## 背景

`client.js` 的 `SamPanelGeometry` 几何引擎为了不复制宿主的 CSS 变量，改为直接读取真实 composer card 与 conversation scroller，并向上遍历 DOM 匹配宿主私有属性：

- `findCard()`（`client.js:1921-1933`）：从 `panel.parentElement` 向上遍历，用 `querySelectorAll("[data-composer-card]")` 找到可见的 composer 卡片；
- `findObservedRoot()`（`client.js:1935-1948`）：匹配 `data-composer-seat` / `data-chain-overlay-fallback` / 含 `[data-composer-card]` 的最近祖先；
- `findScroller()`（`client.js:1950-1958`）：向上遍历到 `body`，匹配 `data-conversation-scroll`；
- `findPhaseRoot()`（`client.js:1966-1974`）：匹配 `data-phase` / `data-content-phase`，用于监听宿主「settling」相位切换。

此外，`cardObserver` / `domObserver` / `phaseObserver` / `scrollerObserver` 分别把 `ResizeObserver` / `MutationObserver` 挂到这些宿主私有节点上。几何引擎对宿主内部 DOM 契约的依赖是隐式的、散落在四段遍历函数里，且一旦宿主改属性名，几何逻辑会**静默失效**（面板宽度不跟随、高度上限丢失、相位切换丢失），可移植性/可扩展性风险最高（S-02，P1）。

同时，几何/滚动状态（宽度、高度、折叠态、手动高度）同时存在于 React state、DOM class、CSS 变量与 `localStorage`，经 `setPanelVar` / `setWidth` / `classList` / `setAttribute` 等命令式同步，形成多源真相（S-09，P2）。本 ADR 只定 S-02 的契约层；S-09 的状态收口在其后、复用本契约。

## 决策

我们将引入一个**语义化的 `HostGeometryAdapter`**，把所有宿主私有选择器收敛到单一适配层（单文件/单常量表），只暴露少量语义方法；`SamPanelGeometry` 只通过 adapter 的语义方法取锚点，不再直接引用任何宿主私有属性名。adapter 允许通过 props/注入覆盖，默认适配保持与当前宿主行为完全一致；缺失必需锚点时**显式告警并降级为原生布局**，不再静默失效。**不改宿主内部实现。**

## 接口契约（草案）

`HostGeometryAdapter` 以面板根元素（`root`）为入参，返回语义锚点：

```js
// 语义接口：几何引擎只调用这些方法，不感知宿主私有属性名
const HostGeometryAdapter = {
  // 面板应匹配宽度的 composer 卡片；找不到返回 null（降级为自适应宽度）
  getCard(root)          -> Element | null,   // 现状: findCard()
  // 需要挂 MutationObserver/ResizeObserver 的观察子树根；找不到回退 root
  getObservedRoot(root)  -> Element,          // 现状: findObservedRoot()
  // 会话滚动容器，用于高度上限（cap）计算；找不到返回 null
  getScroller(root)      -> Element | null,   // 现状: findScroller()
  // 承载 data-phase/data-content-phase 的相位根，用于监听 settling；找不到返回 null
  getPhaseRoot(root)     -> Element | null,   // 现状: findPhaseRoot()
};
```

约束：

1. **选择器集中**：所有宿主私有属性名（`data-composer-card` / `data-composer-seat` / `data-chain-overlay-fallback` / `data-conversation-scroll` / `data-phase` / `data-content-phase`）只出现在默认 adapter 的常量表里，代码其余位置不得出现。
2. **注入覆盖**：`SamPanelGeometry` 通过 `props.geometryAdapter`（或等价注入点）接收 adapter；测试/未来宿主可注入自定义实现，不触碰默认表。面板自身锚点（`data-sam-panel-resize` 拖拽手柄、`data-sam-list-scroll` / `data-sam-detail-scroll`）是 SAM 自有契约，**不**归 adapter，继续由面板内部管理。
3. **缺锚点显式告警 + 降级**：`getCard` / `getScroller` / `getPhaseRoot` 返回 `null` 时，几何引擎记录一次 `console.warn`（并写入 `window.__samHarness.errors` 供 `verify:ui` 断言），随后降级为原生布局——面板用自适应宽度、不绑定对应 observer、不锁定高度上限——而不是静默失效。
4. **默认适配字节等价**：默认 adapter 的四段查找逻辑与现有 `find*` 逐行等价（同一遍历起点、同一可见性判定、同一回退顺序），确保先落地契约、不引入行为变化。
5. **不改宿主**：adapter 只读宿主 DOM（查询 + 观察），不向宿主节点写入属性或样式，不要求宿主新增锚点；未来宿主若提供稳定 `data-sam-*` 锚点，只需替换 adapter 实现。

## 考虑的替代方案

### 方案 A：要求宿主提供稳定 `data-sam-*` 锚点（改宿主契约）
- **描述:** 由宿主在 composer card / scroller / phase root 上挂稳定的 `data-sam-*` 属性，几何引擎只认这些锚点。
- **优点:** 契约最干净，几何引擎零宿主私有知识。
- **缺点:** 需要改宿主内部实现，跨边界协调成本高，且当前宿主无此锚点。
- **拒绝原因:** 违背「不改宿主内部实现」的边界约束；本计划明确宿主改动不可行。

### 方案 B：保留现状，仅加契约注释（最小改动）
- **描述:** 不抽象 adapter，只把四段 `find*` 集中加注释说明依赖了哪些宿主属性。
- **优点:** 改动极小、无行为风险。
- **缺点:** 不解决可移植性与可测试性问题，选择器仍散落、仍无注入点、无法用伪 DOM 测试证明几何逻辑独立于宿主。
- **拒绝原因:** 无法满足 S-02 的验收（「宿主私有选择器只在 adapter 出现」「注入 adapter 的测试证明几何逻辑不依赖宿主私有属性」）。

### 方案 C：引入 `HostGeometryAdapter`（采纳）
- **描述:** 如上「决策」所述，语义接口 + 集中选择器 + 注入覆盖 + 显式降级。
- **优点:** 可移植性/可测试性最高；默认行为字节等价、风险可控；为 S-09 的状态收口提供稳定的锚点契约层；未来换宿主只换 adapter。
- **缺点:** 多一层间接；需在默认适配与现有逻辑间保持严格等价，否则有回归风险。
- **选择原因:** 在「不改宿主」约束下，这是唯一同时满足可移植性、可注入测试与显式降级三项验收的方案。

## 后果

### 积极方面
- 宿主私有选择器收敛到单一位置，宿主 DOM 契约变化的影响面从四段散落函数收窄到一个 adapter。
- 几何逻辑可用伪造 DOM + 注入 adapter 独立测试，不再依赖真实宿主。
- 缺锚点时从「静默失效」变为「显式告警 + 降级原生布局」，故障可观测、可断言。
- 为 S-09（单一状态源 + 单向派生）提供稳定的锚点抽象，S-09 可复用 adapter 而不重复选择器逻辑。

### 消极方面（已知权衡）
- 多一层 adapter 间接，新增约 40–60 行适配代码；对 3157 行单体文件是有限的正向拆分。
- 需要为「默认适配与现状字节等价」建立回归护栏，否则等价性难以保证。

### 风险
- **等价性回归风险**：adapter 重写 `find*` 时若改变了遍历起点或回退顺序，面板宽度/高度上限行为会变。缓解：默认 adapter 与现有 `find*` 逐行对齐，并用 `verify:ui`（1440/375）与伪 DOM 测试双重把关。
- **降级路径未被真实宿主覆盖**：真实 DSH 冒烟若未做，降级分支只能在离线仿真里验证。缓解：交付说明如实标注「仅离线仿真，未验真实宿主」。
- **过度抽象**：若 adapter 塞入过多方法会变成「上帝接口」。缓解：冻结为 4 个语义方法，面板自身锚点不纳入。

## 迁移步骤

1. 新建 `geometry.js`（或等价单文件，仍字符串导出、不引入构建），把四个 `find*` 函数连同宿主属性常量表搬入，组装成默认 `HostGeometryAdapter`。
2. `SamPanelGeometry` 接收 `props.geometryAdapter`，`layoutEffect` 内改用 `adapter.getCard/getObservedRoot/getScroller/getPhaseRoot` 取锚点，observer 挂接逻辑改为对返回值为 `null` 时走显式告警 + 降级分支。
3. 删除 `client.js` 中散落的宿主私有属性字面量（`data-composer-*` / `data-conversation-scroll` / `data-phase` / `data-content-phase`），确保这些字符串只存在于 adapter 常量表。
4. 新增伪 DOM / 注入 adapter 测试：注入不含任何宿主私有属性的假 adapter，证明几何逻辑正常；注入返回 `null` 的 adapter，断言出现显式告警且面板降级为原生布局。
5. 跑 `npm test` 与 `npm run verify:ui`（离线 CDP，1440/375 布局无回归）；条件允许时对真实 DSH 做一次冒烟，未做则如实标注。
6. ADR 评审通过后，实现方可在 W2b 落地（本轮仅 ADR，不改 `client.js`）。

## 与 S-09 的关系

- **顺序**：S-02 先行，S-09 排在其后（`REMEDIATION-PLAN.md` 明确 S-02 → S-09 串行，避免几何/样式 diff 冲突）。
- **边界**：S-02 只解决「几何引擎从哪取锚点」（契约层）；S-09 解决「几何/滚动状态怎么存、怎么派生出 DOM/CSS 变量/localStorage」（状态层）。
- **复用**：S-09 的单一状态源实现通过 adapter 取锚点后，把宽度/高度/折叠/手动高度收敛为 reducer/state snapshot，再由一个同步函数单向派生到 CSS 变量、class、ARIA 与 `localStorage`；热路径内部可变值（如 `scrollMemory`、拖拽中的 `pointer`）改 `ref`。S-09 不重复选择器逻辑。

## 验收/测试计划

- 宿主私有属性字符串只出现在 adapter 常量表（可 grep 断言）。
- 伪 DOM + 注入 adapter 测试证明几何逻辑不依赖宿主私有属性。
- 缺失锚点有显式提示断言（`console.warn` / `window.__samHarness.errors` 命中）。
- `npm test` 全绿；`npm run verify:ui`（离线 CDP 仿真）1440/375 布局无回归。
- 真实 DSH 冒烟：条件允许则做；未做则在交付说明如实标注「仅离线仿真，未验真实宿主」。

## 相关决策

- S-09（几何/滚动状态多源真相 + 命令式 DOM）——复用本 adapter，排在其后。
- S-03（client.js 3157 行单体文件拆分）——`geometry.js` 的落点与之协同，但不绑定 S-03 的拆分节奏。
- S-31（CDP 验证套件不在 `npm test`）——本 ADR 的回归门依赖其提供的 `npm run verify:ui` / `test:ui` 入口。
