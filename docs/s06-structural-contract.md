# S-06 结构契约与验收口径

**状态：** 已按 2026-12-17 的推荐整改包（P0 证据补齐）修订验收口径
**范围：** `client/src/components.js` 中跨渲染的可变槽
**替代结论：** 不再以「修复前后渲染次数减少」作为 S-06 的验收指标

## 背景

旧实现用 `const [slot] = React.useState(init)` 保存了若干跨渲染可变槽，但只取了数组第一个元素，**从未调用 setter**。因此它们本来就不会产生额外 render；以「渲染计数下降」验收，在修复前代码上无法产生差异，也不能作为改造收益的证据。

## 修订后的验收（结构契约）

以下六处跨渲染可变容器必须用 `useRef` 保存，不能声明为 React state 元组：

| 槽 | 用途 |
| --- | --- |
| `panelRef` | 真实面板 DOM 节点 |
| `attachPanel` | ref callback；把节点镜像到 `panelNode` 并触发一次 geometry 挂载 |
| `geometryApi` | 几何控制器暴露的命令式 API |
| `scrollMemory` | 列表/详情滚动位置记忆 |
| `rowIndex` | `data-sam-open` id → 行节点 Map，O(1) 焦点恢复 |
| `registerRow` | 稳定的行 ref 注册回调 |

同时保留以下约束：

1. 真正影响渲染的值（如 `filter`、`openId`、`collapsed`、`panelNode`、`drafts`）继续是 React state；
2. hook 必须无条件调用，且 null 首帧 → 对象次帧、列表 → 详情等真实转换中的调用顺序一致；
3. 不宣称「渲染次数减少」；如需数字，预期与修复前**持平**。

## 证据映射

| 验收点 | 用例 | 断言 |
| --- | --- | --- |
| 六个可变槽均为 `useRef`，且不在 `useState` 元组中 | `test/mutable-slots.mjs` | 静态扫描 `client/src/components.js`；逐项检查声明与 useState 绑定集合 |
| 渲染 state 保持为 state | `test/mutable-slots.mjs` | `filter`/`openId`/`collapsed`/`panelNode`/`drafts` 仍在 useState 元组中 |
| hook 顺序与数量稳定 | `test/client.mjs`（S-33） | 列表 → 详情 → 输入备注等状态转换，hook 序列逐项相同 |
| null 首帧无条件 hook | `test/hook-first-null.mjs` | null → 对象两帧 hook 序列一致 |

## 为何不是 render count

在旧代码上「只读 useState 值、不调用 setter」的 slot 不会触发额外渲染；把同一组 React 状态更新分别喂给改前和改后组件，render 次数应相同。用一条无法区分改前/改后的数字作为验收，会把结构与 API 语义问题伪装成性能问题。结构契约可以直接被静态检查与 hook 序列测试证伪，因此采用它；渲染次数如后续需要，可作为「无回退」对照指标，而不是 S-06 的通过依据。
