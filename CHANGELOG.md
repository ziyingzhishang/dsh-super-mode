# Changelog

## 1.2.0 — 2026-12-17

### 验收回执（R1 · 2026-12-18）

- **可追溯的验收回执快照**：人工验收时记录 `acceptance.receipt`（version 1），只对 `cwd` 内普通文件计算 SHA-256 与字节数；目录、符号链接、越界路径、缺失/超大文件、命令与声明型证据逐项标明不可核对或未纳入的原因，检查不重跑，且上述限制不阻断人工验收。旧验收不补写、不迁移：仍显示原先的已验收，但没有快照时明确说明不能复核。
- **显式复核与作废**：新增只接收工单 id 的 `/sam-recheck` 与 `/sam-void` 命令及共享解析/注册，保持原有人工命令响应格式。复核只重算当次快照绑定的本地文件并记录 `receipt.lastCheck`，不改原验收裁决；作废写入 `acceptance.voided`，保留原裁决与回执供审计，工单仍为 `done` 并回到待验收，后续返工校验作废状态。
- **回执 UI**：已验收详情显示快照范围/摘要、最近复核结果与按需展开的原始 JSON；旧验收无快照时隐藏复核。复核与作废只发送 id；作废需二次确认，确认展开期间禁用复核，取消不发命令。提交后不乐观改写验收或回执，按钮显示禁用的「复核中…」/「作废中…」，直到宿主投影里的 `lastCheck.commandId` 或 `voided.commandId` 与本次命令匹配；四秒无投影则停止等待并提示超时。新增 `test/receipt.mjs`、客户端回归及 `tools/verify-receipt-ui.mjs`（CDP 14 项，1440px/390px、有快照/旧验收、原始 JSON、取消与确认、等待投影），并将回执单测与 CDP 审计接入 `npm test`、`test:ui` / `verify:ui` 与文档。验证：`npm test` exit 0；`npm run verify:ui` exit 0（布局 8 视口 ×25、交互 64/64、a11y 43/43、滚动条 65/65、状态表 82/82、离场 16/16、回执 14/14、圆角 25/25）。

### 圆角令牌（2026-12-17）

- **SAM 面板圆角改由宿主 `--dsw-radius-*` 令牌派生**：将写死的 15px/14px 圆角收敛为 5 个 `--sam-r-*` 语义别名（dock → `--dsw-radius-lg`，block/action → md，control → sm，chip → xs），并保留 16/12/8/4px 回退值；dock 不接受 `--dsw-radius-panel`，展开与折叠共用同一组四角。pill、圆点等 10 处显式 `corner-shape: round` 保持全圆，2px 页签指示条、相邻行 0px 接缝及其余元素的宿主 `superellipse(1.5)` 保持原设计；语义 token 覆盖 list / detail / evidence 的 42 条圆角规则 / 43 条声明。新增 `test/radius-tokens.mjs` 锁定别名、全量规则分类与无折叠态覆盖；新增 `tools/verify-radius-tokens.mjs`（CDP 25 项：三档 host token × list/detail/evidence × 展开/折叠，含无 token fallback、无 reload/remount 与 6 张临时截图），两者接入 `npm test` 与 `test:ui` / `verify:ui`。验证：`npm test` exit 0；`npm run verify:ui` exit 0（布局 200/200、交互 64/64、a11y 43/43、滚动条 65/65、状态表 82/82、离场 16/16、圆角 25/25）。

### 缺陷修复

- **验收离场桥接透传 `sourceEventSeq`（WI-343 · 2026-12-17）**：`createAcceptanceSubmitter` 从宿主命令回执中透传有限数值的 `sourceEventSeq`，修复真实桥接丢失投影刷新标记后误走顶部 banner 回退路径的问题；`test/client.mjs` 增加跨桥接透传与缺失回退回归。验证：`npm test` exit 0（1101 checks）。
- **验收反馈改为原地离场（WI-342 · 2026-12-17）**：普通验收成功不再在列表顶部弹绿色 banner；带宿主确认 `sourceEventSeq` 的验收成功让该行原地变为「已验收」+ 删除线，5 秒后自动离场。悬停或键盘聚焦可暂停倒计时，恢复后只续跑剩余时间；验收后焦点落到下一活动行，离场行 `role="group"` / `tabIndex=0`，并由 `aria-live="polite"` 区域播报。缺少 `sourceEventSeq` 时保留原来的投影未刷新提示路径。新增 `tools/verify-acceptance-departure.mjs`（CDP，16 项，覆盖真实 5 秒计时、悬停/焦点暂停与恢复、键盘焦点、删除线/动画和 ARIA）；`test/client.mjs` 增补假时钟计时、暂停、键盘与清理回归；`test:ui` / `verify:ui` 接入第 6 套 UI 审计。验证：`npm test` exit 0；`npm run verify:ui` exit 0（布局 200/200、交互 64/64、a11y 43/43、滚动条 65/65、状态表 82/82、离场 16/16）。
- **工作项 loading 图标（2026-12-17）**：`working` 状态的 `.status-mark` 增加 `data-state="ongoing"`，命中 `dsh-codex-style` `KEEP_MOTION` 的 ongoing 豁免，修复手动「动效减弱」下 spinner 被压成静态的问题；`test/client.mjs` 增加仅 working 行携带该标记的回归断言。

### 架构走查与性能整改（S 系列）

**WI-338 整改闭环（2026-12-17 续）**：按 GAP-ANALYSIS 推荐包完成 P0 证据、S-09 方案 A 与 S-10/S-27 受限实验。
- **P0 证据**：S-01 键盘全矩阵 + ARIA/焦点 CDP 24 项；S-15 `Emulation.setEmulatedMedia` 模拟 forced-colors / prefers-contrast 17 项（并把高对比焦点环从半透明 `Highlight` 改为 `var(--sam-focus)`）；S-08 `BREAKPOINTS` 单源插值 + 699/700/701 边界测试，布局 8 视口 ×25 全绿；S-22 Chromium 真实滚动条绘制/令牌色/抑制对照 65 项；S-16 10k 项差分 9 项（顺序与旧比较器完全一致、`Date.parse` 68,776→10,000、基准中位 6.092→1.866 ms ≈3.27×，详见基准 README）；S-06 以结构契约定稿（新增 `test/mutable-slots.mjs`，不虚构 render count 收益）。新增 CDP 套件 `tools/verify-ui-a11y.mjs`、`tools/verify-scrollbars.mjs`、`tools/verify-panel-state-table.mjs`，均接入 `verify:ui`/`test:ui`。
- **S-09 方案 A**：新增 `docs/adr/0005-panel-state-domains.md`，正式承认 geometry 快照与 React 折叠态两个单一来源并取代 ADR-0001:101 的旧 S-09 口径；`tools/verify-panel-state-table.mjs` 以 15 步 / 82 断言覆盖加载→拖拽→折叠→恢复→重置→缩放→详情状态转换（全 PASS）。ADR-0001 已标 Accepted 并追记该范围修订。
- **S-10 受限实验**：拖拽 rAF 复用已知高度写 `aria-valuenow`，`gbcrDuringMoves` 60→0、每步平均 1→0，跟手/上下钳制仍全 true；`LayoutCount` 仍为 69/69/69（基线 130，↓46.9%），**原始 ≥50% 未达**。保留原始数据；用户 2026-12-17 接受修订口径后按「0 回读 + 跟手/钳制正确 + S-11 不回退」判为通过，Layout 数字降为探索目标，未采用会改变手感/ARIA 的下一步方案。
- **S-27 受限实验**：`prehashFileEvidence` 改用 WebCrypto 并把多余的 `stat` 去掉，全链路中位 14.21→7.90 ms（约 64% 基线，≤110% 达标）、`hashed.totalMs` 中位 4.93→3.68 ms、max 中位 6.29→4.97 ms；`p99` 中位 1.268→1.211 ms（仅 ↓4.5%），**原始 ↓≥50% 未达**。用户 2026-12-17 明确同意修订口径：主指标改为 max/锁内耗时 + 全链路 ≤110%，p99 降为诊断观察值；按新口径判为通过。
- **用户验收口径裁定（2026-12-17）**：审阅实测数据后回复「基于数据的建议，接受修订口径」——S-10 以 0 回读 + 交互正确验收；S-27 主指标改用 max/锁内耗时并保留全链路 ≤110% 硬线，p99 不再作为主判据；原始数字与未达事实保留在基准文档，不改写历史。
- **S-03 冻结基线差分（如实记为不通过）**：`tools/verify-split-equivalence.mjs` 对 75a53a0→64dc421 双跑 13 区 73 检，58 过 / 15 差，**不判等价**（exit 1）。差异全因 64dc421 混入 `/sam-rework` 客户端半边（新增导出/文案/样式/契约/返工 UI），其 host 半边到 f489b6b 才补齐，故 64dc421 当时 `test/client.mjs`、`test/i18n-keys.mjs` 两项红（当前 HEAD 已绿）。共有 30 个导出、纯函数/几何/桥接/acceptance/end 等一致；报告见 `docs/benchmarks/s03-split-equivalence.json` 与 ADR-0004 注记；不接入 CI，不擅自重写历史。
- **最终验证**：`npm test` 22 个脚本全 exit 0；`npm run verify:ui` exit 0 —— 布局 200/200（8 视口）、dock 交互 64/64、a11y 43/43、滚动条 65/65、状态转换表 82/82；`node tools/build-client.mjs --check` 与重新装配的 `client.js` 逐字节一致。S-10/S-27 已由用户裁定按修订口径结案（见上）；S-03 历史提交不一致未重写历史，作为已知限制保留。

**架构决策记录（ADR）**：新增 `docs/adr/` 五篇——0001 HostGeometryAdapter 收敛几何组件对宿主内部 DOM 的强耦合（S-02/S-09）、0002 锁租约与 fail-closed 语义（S-14/S-32）、0003 projection 只读快照边界（S-20）、0004 client.js 单体拆分构建方案（S-03）、0005 面板几何/视图双状态域（S-09 方案 A）；配套零依赖装配原型 `tools/build-client.mjs`。

**client.js 单体拆分落地（S-03/S-07）**：按 ADR-0004 把 `client.js` 拆为 `client/src/{i18n,styles,geometry,components,entry}.js` 五个 CommonJS 模块体，`tools/build-client.mjs` 升级为真实装配器（`--mode single` 拼接 + `--check` 契约锁 + 逐模块导出契约硬门禁），`client.js` 由 `--mode single` 重新生成（禁手改产物）；模块体逐字节包裹、不重缩进，保证 `INBOX_STYLE` 多行模板字面量样式字节不变。`test/build-client.mjs` 增强为真实 `client/src` 构建 + 目录契约 + 与已提交 `client.js` 的样式字节等价断言。验证全绿：`node test/build-client.mjs`、`--check`、`npm test`、`npm run verify:ui`（125/125 + 64/64）、`npm pack --dry-run`（136 文件）。

**UI 无障碍与渲染卫生（W1 · 8 项）**：`client.js` 清理死代码与冗余样式、修正无障碍属性与渲染卫生（S-01/04/08/15/16/21/22/23），`test/client.mjs` 扩展回归断言，`npm test` 全绿。

**锁与并发（S-14/S-32 + F1）**：`lib/eventlog.js` 落地锁租约与 token 校验释放，消除文件锁 TOCTOU 与 finally 误删；新增 `test/lock-race.mjs` 与 `tools/repro-lock-race.mjs` 竞态复现。跟进 F1：stale 锁回收改为带门控复核 + token 校验 claim 的串行化回收，`test/lock-reclaim-race.mjs`。

**命令契约单源（S-12a/S-12b）**：新增 `lib/command-contract.js` 单一命令契约与生成 schema 快照 `docs/command-contract.json`，`/sam-review`、`/sam-end` 解析统一收敛（S-12a）；`client.js` 改用生成副本内联，`tools/generate-command-contract.mjs` 支持 `--inject-client`，`test/client.mjs` 字节等价断言通过（S-12b）。

**派生列表记忆化（S-05）**：`client.js` 用 `useMemo` 记忆化派生列表数据，减少重复计算。

**i18n 字典契约（S-18）**：新增 `test/i18n-keys.mjs` 与 `docs/i18n-keys.snapshot.json`（键集合快照 + 冲突检测），zh/en 双语锁步。

**Hook 顺序契约（S-33）**：`test/client.mjs` 增加 hook 调用顺序契约；随后修复 null 首帧条件 hook 早退，并新增 `test/hook-first-null.mjs` 证明 null→对象两帧 hook 序列一致（修前红：首帧 15 / 次帧 19；修后绿：两帧各 19），已挂入 `npm test`。

**几何适配与边界（S-02/S-09/S-20）**：`client.js` 引入 HostGeometryAdapter 注入（S-02）、geometry 快照与 `syncPanel` 单向派生（S-09 **部分完成**：宽/高/手动高度由快照派生，折叠态仍由 React state + localStorage 独立维护，尚未并入同一快照；`test/state-source.mjs` 覆盖派生与存储往返，未覆盖计划要求的加载/拖拽/折叠/重置/缩放边界全状态转换表）与 projection 只读边界守卫（S-20）；新增 `test/geometry-adapter.mjs`、`test/projection-boundary.mjs`、`test/state-source.mjs`。

**Store 域拆分（S-13）**：`lib/store.js` 从单一 god-object 拆为 `lib/store/{core,state,view,workitems,evidence,attention,rules,paths,util,constants}.js` 十个域模块，facade 保持原 API 与调用方零改动；smoke/acceptance/auto-accept 全绿，提交 `d71711b`。

**S-26 派生列表比较**：`core/projection.js` 的 `sameItem` 改为只比较影响显示的字段切片，不再对整条工单 `JSON.stringify`；显示相关字段变更仍重建、内部冗余字段变更不刷新，`test/projection.mjs` 两类用例覆盖。

**归档分桶确定性（S-29）**：`lib/store.js` 对非法/未知时间戳改用确定性归档分桶，`test/archive-partition.mjs`。

**性能（S-27/S-28/S-10/S-11）**：
- S-28 事件追加由全量重验链 O(N²) 改为可信链尾增量校验 O(N)：5000 条 67 s → 250 ms（约 268×），`test/eventlog-incremental.mjs`。
- S-27 证据 sha256 移出同步锁为有界异步预哈希：锁内 done 12.39 ms → 5.14 ms（↓58%），最坏事件循环阻塞 13.72 ms → 6.18 ms（↓55%），`test/evidence-hash.mjs`（69 checks）。**未满足计划原始验收**：p99 1.263 ms → 2.267 ms（未降反升），`fullFlowTotalMs` 14.21/14.19/14.73 ms 为基线 12.39 ms 的 115–119%（超过「不得慢 >10%」）；仅锁内 done 与 max 事件循环阻塞两项改善达标，属**部分达标**。
- S-10/S-11 建立 CDP 热路径基线：拖拽每步 3 次 `getBoundingClientRect` 回读（`gbcrDuringMoves=180`）、无关 mutation 每次 1 回调 + 3 回读（`gbcrReads=300`）；`tools/bench-ui-hotpaths.mjs` + `docs/benchmarks/s10-s11-ui-hotpaths.run{1,2,3}.json`。
- **W3a 修复后（最终 `f99780b`，三次实测）**：S-10 拖拽 `gbcrDuringMoves` 180→60、`avgGbcrPerMove` 3→1（命中 `≤60`/`≤1`）；`LayoutCount` 130→69/69/68（↓47%）、`LayoutDuration` 均值 0.0077→0.0047 s（↓39%）——两项降幅未达计划里 ≥50% 的强化目标，已如实写进基准文档；`RecalcStyleCount` 186→124（↓33%）。S-11 `gbcrReads` 300→0、`perMutation=0`，相关 `data-phase` 正向检查仍 fired。跟手、上钳、下钳三项几何断言全 `true`。实现含 S-10 rAF 合并、S-11 窄化 mutation 过滤与 `is-resizing` 单类过滤（保留 `is-collapsed` 触发，折叠 aria 同步不回归）。

**客户端渲染与卫生收尾（W3a/W3b · S-06/10/11/17/19/24/25/30）**：S-06 可变槽改 `useRef`；S-19 宿主/命令/inject 字符串键收敛为冻结常量；S-24 列表行用 ref Map 索引直接恢复焦点（不拼 CSS 选择器）；S-17 日期/时间跟随宿主 locale；S-25 传给子组件的 view 对象与回调稳定化；S-30 删除 stale-acceptance 的 store/core/UI/i18n/test 残留并把字典快照更新为 178 键（返工闭环新增键随后单独计入）。`test/client.mjs` 已补对应断言，`npm test` 与 `npm run verify:ui` 全绿。

**CI 浏览器 UI 车道（S-31/S-32）**：新增 `.github/workflows/ui.yml` 浏览器 UI 车道与 `docs/ui-testing.md`，补 `tools/repro-lock-race.mjs` 竞态复现。

基准数字出处：`docs/benchmarks/README.md`（D0 基线 `791109c`，S-27/S-28 修复后测于 `8ccf4af`/`a8de17a`，S-10/S-11 最终测于 `f99780b`）。

**交付说明 · 首轮部分达标与未验范围（历史记录，已由上方 WI-338 条目补齐/复核）**：S-10 测量窗口 `gbcrDuringMoves=60`（每步 1 次无障碍同步回读，直接 pointermove 处理器内 0 次）命中 `≤60`/`≤1`，但 `LayoutCount` ↓47%、`LayoutDuration` ↓39% 未达计划 ≥50%，按部分达标交付；S-27 见上条；S-09 折叠态未入快照、状态转换表不完整；W1 的测试缺口：S-15 仅字符串断言而无 forced-colors 模拟、S-22 无 Firefox/浏览器级滚动条实测、S-08 仅测 760px 单点而未覆盖 700px 边界两侧、S-16 排序仅 3 条未测 10k 条、S-01 键盘只断言 ArrowUp/End 未覆盖向下/Home/焦点与 aria 同步、S-06 缺修复前后渲染计数对比、S-03 的行为等价仅由导出/样式/构建契约与交互审计间接证明。上述均为非阻断已知缺口；全量 `npm test`、`npm run verify:ui`（125/125 + 64/64）在最终工作树全绿。**WI-338 续做后：S-01/06/08/15/16/22 已补证据，S-09 按批准方案 A 双状态域收口；S-10/S-27 原始数字仍未达，但用户 2026-12-17 已接受修订口径（S-10 以 0 回读 + 交互正确验收；S-27 主指标改 max/锁内耗时 + 全链路 ≤110%，p99 降为诊断观察值）而结案；S-03 差分揭示 64dc421 混入 rework 而判不等价，详见上。**

### Phase16 — SAM 工作项面板 A 方向：三态收件箱、阅读式详情与固定决定条
- 列表由“逐项折叠的长页”改为三页签收件箱：**待处理**（含验收过期）/ **已验收** / **旧记录**，页签各自计数；待处理按等待人工处理优先排序（待验收、已退回、进行中、受阻、失败、已取消），同状态内按更新时间倒序。旧记录保持只读，不再占据活动列表。
- 单条打开后进入独立的详情视图：标题区保留状态、ID、更新时间与情境说明，下面用 **摘要** / **证据** / **记录** 三个页签承载模型自报、宿主观测证据和进度/审计信息；同一时间只渲染一个详情。验收记录横幅显示裁决、意见、作者、时间与所依据 revision；审计仍保留完整字段与宿主 commandId。证据、自报、验收三层的语义边界不变。
- 待验收与已退回的详情在页签下方固定**接受/退回**决定条；选填验收意见默认收起，意见为空不禁用裁决。命令在途时双按钮锁定；成功关闭详情并给出宿主反馈，失败留在详情保留草稿并就地报错。接受回列表顶部聚焦首行，退回恢复原列表滚动位置并聚焦该行；被退回项可再次复核，验收过期项留在待处理且不计入已验收。
- 列表默认内容自适应高度，顶部拖拽柄仍支持指针、方向键、Home/End 与双击复位，手动高度与 50% 上限持久化逻辑保留。打开详情时隐藏拖拽柄，并把高度预算提升到 `min(610px, 70vh)`（≤700px 为 `min(620px, 76vh)`），不受列表上限约束；返回列表恢复手动高度。两个页签组都采用 `role=tab`、roving `tabIndex`、方向键/Home/End 激活；Enter/Space 打开行，Esc 返回并还原焦点，选填意见控件带 `aria-expanded`/`aria-controls`，反馈使用 live region。
- 新增 `tools/verify-ui-layout.mjs`：在真实 `client.js` + 真实样式下用 CDP 动态测量 5 个视口（1440×900、1024×768、760×900、375×812、320×720），每个 25 项检查，共 125 项，覆盖样式挂载与 console 清洁度、无横向溢出、控件/字号下限、列表与详情几何、详情高度预算、滚动到底后决定条不位移、页签切换、选填意见、Esc 返回、折叠/展开箭头方向与产物行内「已打开」徽章。`tools/verify-workitem-dock.mjs` 保留并结合既有交互能力扩到 64 项，覆盖 composer 对齐、审批接管/冷启动 settling、拖拽与持久化、详情高度约束、六档宽度折叠底边几何、主题对比度、空态首次出现，以及返工区的空意见禁用、只发送工单 id、成功回执、投影后关联与双向回链。两份报告分别写入 `docs/ui-layout-report.json` 与 `docs/ui-workitem-dock-report.json`，当前均为 0 失败。
- 重出四张合成数据效果图：新增 `docs/effect-workitem-list.{en,zh-CN}.png`（收件箱列表），`docs/effect-workitem-dock.{en,zh-CN}.png` 改为详情页签与固定决定条；README 双语、`docs/reference.md` 与 `docs/reference.zh-CN.md` 同步新交互、键盘/无障碍合同、折叠计数断点（500px）与审计数字，并删除旧的六视口号与 `details` 结构描述。
- **UI 反馈细节修正**：折叠态的展开按钮改为朝上箭头，展开态的折叠按钮改为朝下箭头；打开产物后的状态改在对应产物行内展示——成功在行内增加「已打开」徽章，失败在行下显示错误信息，不再占用面板顶部的 feedback tip 条。`test/client.mjs` 增补箭头方向、行级状态隔离与顶部 tip 缺席断言。
- **返工闭环（验收不通过与返工分离）**：`/sam-review` 的退回修改只记录 `acceptance`，不改状态、不自动创建工单。新增宿主命令 `/sam-rework <id>`（`core/rework-command.js`，与原生命令契约、客户端 bridge 及 schema 快照同步）：`store.createReworkWorkitem()` 校验当前有效 `rejected` 验收、非空意见与 revision，幂等创建 `kind:"rework"` 的新工单，`reworkOf` 绑定原单 id／revision／验收时间与意见，原单 `reworkIds` 建立反向关联，原单的 status、acceptance、result 均不改写；命令经 `agent.followup` 把验收意见投递给当前会话 AI，未投递成功的失败保留可重试状态，已投递则避免重复通知。面板在已退回详情中新增独立的「发起返工」区：空意见、缺宿主通道、在途与等待投影时禁用并解释；成功收到投影后按钮替换为关联单链接，原单可列出多张返工历史，返工单详情回链原单并展示原验收意见；新增 `test/rework.mjs` 与 `test/client.mjs` 的 bridge／按钮／关联回归，并在 `verify:ui` 中加入返工区空意见禁用、只发 id、创建中／等待投影、成功回执、关联链接与回链检查（交互审计 64/64）。README 双语、技术参考与 CHANGELOG 同步。

## 1.1.0 — 2026-12-16

Native Todo reminders, evidence/status consistency fixes, a collapsible/theme-aware work-item dock, manual end-task, and the experimental Phase 1 shadow auto-review pilot.

### Phase15 — Todo 刷新提醒：8 步兜底 + 手册里程碑对账
- `cordis.patch.yml` 两个 preset 的 `@deepseek-ai/dsh-tool-todo` 启用 `reminder: { enabled: true, intervalSteps: 8 }`（`maxReminderChars` 沿用宿主默认 16384）：最新清单仍有未完成项、且自上次 Todo 写入或提醒送达起经过 8 个助手步时，下一步开始前注入一条 `todo-reminder`；写入或送达提醒会重置计数，空清单/全部完成自动停发。修改仅落在本包，不改 DSH 代码。
- `core/prompt.js` / `core/i18n.js` 第 8 条改为「多步骤先建 todo，每个里程碑后立即整表刷新」，并补充收到 `todo-reminder` 先对账、`todos: []` 清空、不复述提醒原文；保留「Todo 完成不是 workitem 证据」的边界。
- README 双语与 `docs/reference` 同步提醒配置与触发语义；`test/smoke.mjs` 断言两个 preset 的 reminder 配置及中英文手册的新条款。

### Phase14 — 自动验收 Phase 1：无工具影子复核（默认关闭，不写验收）
- 新增 `core/auto-accept/`（策略校验、Git 快照/材料、宿主 checks、reviewer 合同与输出校验、0600 影子日志、root 协调器）与 `cordis.patch.yml` 的 `superagent-reviewer` 无工具 preset（仅 persona，不挂 fs/search/bash/skill/subagent/workitem/web/MCP）。
- `workitem open` 支持实验性 `autoAccept:{policyId}`：只允许 root 会话、须为干净 Git 基线，校验 `${stateDir}/auto-accept.json` 的 0600 策略与 digest。`done` 后按 `(itemId, revision)` 单次 claim，异步启动无工具 reviewer，只写 `auto-accept-shadow/`；不写 `acceptance`/`reviews`/投影/UI，不改 `done` 状态，重启不重跑并把孤立 pending 记为 `host_interrupted`。
- 所有失败关闭路径（策略/路径/材料超限、空变更、checks 非零/超时/写文件、reviewer 超时或非法输出、快照/策略漂移、root 消失/取消）均只落影子结果，永不进入 pass。策略文件默认不存在即关闭。
- 新增 `test/auto-accept.mjs`（临时 git 仓库 + journal + 门禁 + checks + 注入/非法输出/漂移/超时回归，含“reviewer 只能是无工具 preset”断言）并挂入 `npm test`；`smoke` 的 i18n 工具说明计数由 38 更新为 40。README 双语、技术参考与 CHANGELOG 同步说明这是实验、默认关闭、仅可信仓库，Phase 2 写入/UI 尚未批准。
- **重启后实测**：DSH 重启后在隔离 headless runtime 用真实无工具 reviewer 模型完成一轮影子复核（`outcome=pass`，7/7 检查；工单仍 `done`、无 acceptance/reviews）。首轮发现 reviewer 完成后子会话即被移除导致 usage 丢失，已改为运行中提前捕获 session 并补回归测试；证据见 `docs/plans/2026-12-16-shadow-pilot-live-run.md`，可复跑脚本 `test/pilot/shadow-live-plugin.mjs`。

### Phase13 — P0 原生任务并存 + P2 状态口径与证据徽章
- **P0 原生任务与工作项并存**：`cordis.patch.yml` 的两个 superagent preset 重新挂载 `@deepseek-ai/dsh-tool-todo`；`core/prompt.js` / `core/i18n.js` 的手册新增第 8 条，明确 `todo_write` 只规划本轮步骤，`workitem` 负责跨轮交付、证据与验收，两者各管一层、不自动镜像、互不替代，Todo 完成状态不能充当工作项证据。面板、投影与账本均不读取或镜像 Todo。
- **P2 状态与数字口径**：`lib/store.js` 的 `quality` 新增 `pendingReviewDone`（保留 `unverifiedDone` 兼容值）；`mode_status`、面板行状态、计数徽章与归档分组把「待人工验收」「验收通过」「已退回」「待复验」「旧记录不可验收」分开呈现，不再把旧记录算作待人工验收。英文对应 `Legacy record · not verifiable`、`Awaiting human review`、`Accepted`。
- **P2 证据徽章与验收徽章分离**：`client.js` 的证据区在三种观测状态下都显示专用 `data-sam-evidence` 徽章与文案（`证据已核对 N 项` / `尚无证据快照` / `旧记录不可验收`）；只有存在已核对快照时才渲染 `data-sam-evidence-note` 的「自动取证结果不是验收结论」注释，空快照与旧记录不再显示该注释。证据 section 编号仍按实际渲染的自报与进度 section 顺延。
- **测试与文档**：`test/client.mjs` 扩展旧记录、空快照、未核对/已核对与动态编号断言；`tools/verify-workitem-dock.mjs` 新增 `evidence.checked.badge`、`evidence.checked.rows`、`evidence.numbering.dynamic`、`accepted.evidence.empty.expanded`，并在旧记录检查中断言无注释节点；交互审计 80/80。README 双语与技术参考同步原生 Todo 并存、状态/徽章语义、验收按钮文案与 80 项审计计数，并按新徽章重出双语 dock 效果图。双语 `mode_status` 图改由真实 `renderSnapshot()` 输出渲染，并新增 `tools/render-mode-status.mjs` 复现脚本，图片高度取 CDP 实测 DOM `scrollHeight`。

### Phase12 — 零项空态不渲染，首个工作项在 hero 恢复完整 42px 折叠条
- `client.js`：所有 hook 保持无条件调用后，`displayItems.length === 0` 直接返回 `null`。工作项为零（包括只有 pending 调用）时不再渲染面板骨架、不再占用 composer 上方的 `gap`；同一已挂载实例收到第一条投影后恢复完整面板（0 → 1 不破坏 hook 顺序）。
- `.sam-panel` 增加 `flex: 0 0 auto`：宿主 hero 的 flex column 不能再把面板压缩；折叠态保持 42px，底边与展开态对齐，和 composer 之间保留 8px 间距且不重叠。
- `tools/verify-workitem-dock.mjs` 新增 hero 空态与 0→1 的 CDP 动态回归（`empty.hero.noDock`、`empty.hero.firstItem.restores`、`empty.hero.collapsed42`、`empty.hero.collapsedPref.restores42`、`empty.hero.reopen`）：测量空态无面板/零占位、首项恢复、折叠 42px、持久化折叠偏好下首项仍为 42px、再次展开恢复自动高度；当前交互审计 76/76。
- `test/client.mjs` 的 hook 运行时增加 hook 调用次数一致性断言，并补零项→首项→零项→首项的契约回归；`npm test` 与 `npm run verify:ui` 全绿。

### Phase11 — 审批接管后的宽度重对齐与人工结束工单
- `client.js` 的宽度对齐观察根从 composer fallback 内的 `.composerStack` 提升到包住整个审批插槽的 `[data-composer-seat]`（缺失时回退到 `[data-chain-overlay-fallback]`，再回退 `.composerStack`）：宿主在审批等待期间把整段 fallback 设为 `display:none` 时，面板随之为 0 宽并释放卡片观察；归还为 `display:contents` 时仍能收到变更、重新找到卡片、建立 `ResizeObserver` 并对齐宽度，之后卡片自身的宽度变化继续被跟踪。
- 新增宿主人工 `/sam-end <工单 id> [原因]` 斜杠命令、`store.endWorkitem()` 与面板「手动结束」入口：只对 `working` / `blocked` 记录显示，直接写入终态 `cancelled`（`endedBy:"local-user"`、宿主 `commandId`、可选原因），不依赖 agent 的 revision，不计完成、不生成验收；已终态工单重复结束不改数据。成功时面板先把该行移入已结束分组并保留进度；命令会报告投影刷新失败但保留账本写入。`/sam-end` 与 `/sam-review` 一样由 `superagent-mode-core` 在宿主提供 `commands` 服务时注册。
- `tools/ui-cdp.mjs` 的 host variant 补上 composer 审批接管结构（`[data-composer-seat]` → `[data-chain-overlay-fallback]` → `.composerStack`，以及独立审批提示）。`tools/verify-workitem-dock.mjs` 新增 `takeover.hidden`、`takeover.restored.width`、`takeover.restored.observer`、`takeover.final.width` 四项动态断言：在 `display:none` 期间触发旧作用域内的 class 变更再归还，验证重连后不仅能回到 720px，也能继续跟随 560px 的卡片宽度变化。另加 `settling.hides-card`、`settling.restored.width`、`settling.restored.observer` 三项冷启动断言：祖先 `data-phase="settling"` 隐藏整个 seat 时，仅切回 `active` 也必须重新找到卡片、对齐并继续跟随后续宽度变化。回退旧观察根时负对照为 65/68，其中 takeover 三项失败；当前为 71/71，六视口布局审计仍为 5 × 37/37。
- 新增 `test/end.mjs`，并扩展 store、command、client 与 acceptance 测试覆盖人工结束的解析、终态、不改已完成工单、`endedBy` / 原因 / 命令 ID、无 `commandId` 拒绝、失败回滚与面板即时迁移；`npm test` 全绿。`npm run verify:ui` 重新生成 `docs/ui-workitem-dock-report.json`（71 项）。

## 1.0.2 — 2026-12-15

### Phase10 — 工作项 dock 的亮/暗主题与单行悬浮折叠态
- `client.js` 的 dock 调色板现同时定义亮色与暗色 token，并跟随宿主设置 `body[data-ds-dark-theme]` 切换 `.sam-panel` 的 `color-scheme`；覆盖面板外壳、标题、状态图标、展开详情、验收表单的 label/textarea/accept/reject，以及折叠态的阴影和图标。面板不引入自己的主题开关或主题持久化。
- 标题行新增带 `aria-expanded` / `aria-controls="sam-panel-body"` 的折叠按钮：折叠后面板收成 42px 单行，与 composer 同宽同中心；下边沿保持展开态的原始位置，折叠行随底部锚定的 composer 下移而不遮挡输入框。折叠规则移除负 `margin-bottom`，恢复常规堆叠间距；主体、拖拽柄与反馈条隐藏，620px 及以下隐藏计数。折叠偏好以 `superagent-mode:sam-panel-collapsed.v1` 跨刷新保存；同一次挂载内折叠再展开保留已打开的记录与钉住的顶边高度，刷新后重新展开则清除偏好并回到内容自适应高度。
- 扩展 `tools/verify-workitem-dock.mjs`：在真实 `client.js` 渲染中通过宿主属性切换亮/暗主题，读取面板、标题、详情、主操作与验收表单的计算颜色，并核对两种主题下 19 组主要文案/控件 token 的对比度不低于 4.5:1；在六档宽度下验证折叠态的 42px 单行、无滚动溢出、与 composer 的宽度/中心、折叠前后底边偏差 ≤ 0.5px、保留非负堆叠间距且无重叠、折叠保留展开态、跨刷新折叠与重新展开恢复自动高度。动态 CDP 审计现为 64 项，报告同步输出 `docs/ui-workitem-dock-report.json`。
- 双语文档同步主题钩子、对比度覆盖范围、折叠状态字段与偏好键，并链接 64 项动态审计报告；`npm run verify:ui` 的说明改为六视口与主题/折叠审计。既有双语效果图已按当前 `client.js` 重渲染以纳入折叠控件，截图仍只使用合成数据。

### Phase9 — 工作项 dock 的紧凑行、宽度对齐、持久化高度与状态动效
- 已验收／旧记录改为 34px 紧凑行，旧记录「不可验收」的说明移入展开态；活动行仍保留完整标题与摘要。展开时钉住面板顶边，新增内容只增加 `.sam-body` 的内部滚动高度，不会把面板向上推；最后一行收起后解除顶边锁定，恢复展开前的有效高度（未手动设高时即内容自适应）。归档分组展开同样先钉住当前高度。
- 新增顶部拖拽柄：指针拖动或键盘（方向键、Home/End）调整高度，双击重置。手动高度以 `superagent-mode:sam-panel-height.v1` 写入 `localStorage` 并跨刷新保留；可见高度上限为会话滚动区高度的一半，窗口变矮时按新上限收紧但保留偏好值。容器或 composer 卡片尺寸变化时用 `ResizeObserver` 重算上限与对齐。
- dock 宽度与中心跟随 composer 卡片，覆盖 1440–320px 的六档宽度。「进行中」状态图标以 1.6s 线性无限旋转，`prefers-reduced-motion: reduce` 时静止；展开仍会播放短入场动画。DOM 激活后才挂载几何管理，裁切与滚动均使用 dynamic 实测而非固定像素。
- 新增 `tools/verify-workitem-dock.mjs`：用 chrome-headless-shell + CDP 在真实 `client.js` 与宿主变体 harness 上执行鼠标拖拽、点击、滚动、刷新、媒体查询等交互，验证六档宽度对齐、34px 行高、旧记录说明展开才见、顶边固定与内部滚动、拖拽持久化与 50% 上限、动效及 reduced-motion，并输出 `docs/ui-workitem-dock-report.json`；`tools/verify-ui-layout.mjs` 的既有五视口 37 项回归保持通过。`tools/` 纳入发布清单，`npm run verify:ui` 顺序运行两份审计；`test/smoke.mjs` 校验命令与文件。
- `test/client.mjs` 与 `tools/ui-cdp.mjs` 扩展宿主 DOM 变体、紧凑归档行、说明移入展开态、拖拽与持久化接线、键盘/双击重置及动效样式断言。同步更新双语文档与面板效果图；效果图脚本在展开后通过拖柄双击复位为内容自适应，并按 `.sam-body` 的真实 `scrollHeight` 校验无内部裁切，再做动态视口适配。`npm test` 全量通过。

### Phase8 — 验收意见改为选填（对齐 SAM UI 原型）
- `/sam-review` 的语法改为 `<工单 id> <accepted|rejected> <revision> [备注]`：备注可省略或只含空白，统一归一化为 `note: ""`；前三个参数、revision 冲突与资格校验保持不变。
- `recordAcceptance()` 允许省略或空备注；显式传入非字符串仍拒绝。`client.js` 的验收表单文案改为「验收意见（选填）」，空意见不再禁用「通过／不通过」，提交桥接不再追加尾随空格；归档记录没有意见时显示「未填写验收意见。」（英文对应文案同步）。
- 同步 README、双语技术参考、CHANGELOG 与中英文效果图：更新 `/sam-review` 语法、可选备注和空意见展示，并把中文 README 的按钮名与当前面板统一为「通过／不通过」。
- 扩展 `test/acceptance.mjs` 与 `test/client.mjs`：覆盖无备注解析与格式化、store 省略备注和非字符串拒绝、宿主命令省略备注写入、空备注表单提交、提交桥接不追加尾随参数及归档空意见展示；`npm test` 全量通过。

### Phase7 — 人工验收写回（取代 Phase6 的“只读面板”边界）
- 新增仅宿主人类命令入口 `/sam-review <工单 id> <accepted|rejected> <revision> <备注>`（`core/acceptance-command.js`；Phase8 起备注改为选填），不走模型工具往返。命令校验当前 revision、`done` 状态及可验收的结构化回执后调用 `recordAcceptance()`，以 `byType:"user"`、`by:"local-user"` 和宿主 `commandId` 落账；缺少 `commandId` 或任何校验失败都不改数据。
- 命令成功后通过 host `appendPluginRecord` 刷新 owner 会话的 `samWorkitems` 投影；账本写入成功但投影发布失败时明确回报「已记录，但当前会话投影未刷新」。不新增验收型 agent 工具，不改工单状态机。
- 在 `peerDependencies` 声明可选宿主 `@deepseek-ai/dsh-session-store`：未声明时 DSH 的 linked-import 运行时不会把宿主的 session-store 暴露给该包，导致 `appendPluginRecord` 的 bare import 失败、验收记录成功却报 `unavailable`。并修正失败提示，不再声称重载会补写缺失的投影记录。
- `client.js` 的 `SamWorkitemDock` 为当前会话中 `done` 且回执结构有效的工作项提供验收备注（Phase8 起选填）、**Accept** / **Reject** 和绑定的 revision；调用 `remote.commands.execute(sessionId, "/sam-review …")`，提交中禁用重复操作，失败保留备注并内联显示宿主错误。写入后重新投影可显示 `acceptance`；revision 变化后仍标 stale。
- 修复写回后的 dock 状态文案：折叠标题和展开标题原先把所有 `done` 固定写成「未验证」，即使验收投影已更新；现在直接显示当前 revision 的验收结果（通过／未通过／过期／旧记录未验证），避免摘要已更新而工单行仍看似未验收。
- README、双语技术参考与四张架构／流程图 SVG 同步为“面板提交宿主命令”的边界。四张 PNG 由 chrome-headless-shell CDP 动态测量 `scrollHeight` 后重渲染；工作项面板的英文／中文效果图也随验收表单重渲染。修正架构图第 3 节标题与说明的边界重叠，并补上 `/sam-review` 命令和第 3 节的本地化标题。
- 新增 `test/acceptance.mjs` 并扩展 `test/client.mjs`：覆盖命令解析、备注／revision／资格校验、人工来源与 `commandId` 持久化、owner 投影刷新、发布失败提示，以及 dock 的资格门控、提交路径、失败留稿；`npm test` 全量通过。

### Phase6 — SAM 工作项投影与只读面板
- 两个 superagent preset 都不再挂载 `@deepseek-ai/dsh-tool-todo`；`workitem` 成为这些 preset 唯一的任务对象，原生 Todo 仍留给挂载它的宿主 preset。
- 新增会话投影 `samWorkitems`（`stateVersion: 2`）：只折叠 owner 会话的 `workitem` 工具结果与 `plugin:super-mode/sam-workitem` 记录，按 revision 去重，过滤其他会话与坏记录；`pending` 只留在内部，不进入 `wire.view()`／摘要。旧版字符串 `result` 在 projection 层归一化为 `{summary, legacy: true}` 并标 `verification.state: "legacy-unverified"`，因此含旧结果的会话不再被 schema 拒绝；历史 jsonl 与 store 原语义不变。stateVersion 提升使旧缓存回退重折。
- 跨会话成功写入通过宿主正式 API `appendPluginRecord` 发布到 owner 会话；缺失或发布失败只记警告，不把成功的账本写入改成工具失败。
- 新增 Web `client.js` 与 `dsh.client` 元数据：在 `conversation.input.dock` 注册双语只读 `SamWorkitemDock`，折叠显示状态、进度、证据快照、独立验收与模型自报。done 仍标 unverified；没有验收操作、写入按钮或宿主路由。`recordAcceptance()` 仍没有可信宿主入口。
- 修正 Web 客户端入口注册：`dsh-client-modules` 只扫描活动包根 Loader 条目的 `dsh.client`，因此新增无行为的 Host 根插件 `index.js`，由 `cordis.patch.yml` 插入 `@ziyingzhishang/dsh-super-mode` 包根条目激活扫描；`exports["."]` 与 `files` 一并声明。此前只声明 `dsh.client` 而未激活根条目，`client.js` 不会进入 Web boot manifest，只读面板无法注册。
- README、双语技术参考与架构／流程图同步：删除「没有 UI」「Todo 独立于 SAM」等过时说法，改为工作项投影与只读面板的边界。
- 新增 `test/projection.mjs` 与 `test/client.mjs`，`npm test` 全量通过；`smoke.mjs` 增补 preset 无 Todo 工具、client 导出与打包清单断言。

### 双语入口、运行文案与文档资产
- 重写 [README.md](README.md) 与新增 [README.zh-CN.md](README.zh-CN.md)：以「先读三句话」说明 advisory / 回执 / 单用户边界，用组件架构图、运行流程图与五步循环讲清运作方式，并补安装、locale、适用性、校验命令与文档导航。`verify --state` 与 `workitem list` 明确移出主循环，标为只读诊断 / 查询；`blocked` 注明为 store 状态而非公开 action。
- 新增 [技术参考](docs/reference.md) 与[中文技术参考](docs/reference.zh-CN.md)，保留状态库、schema、授权、attention、事件链、事务、写入合同与已知限制的完整契约。
- 新增中英文[架构图](docs/architecture.svg)（[中文](docs/architecture.zh-CN.svg)）与[运行流程图](docs/flow.svg)（[中文](docs/flow.zh-CN.svg)），明确 preset、core 治理工具、本地账本与只读工作项面板的边界；另附三张合成数据效果图：[mode_status 英文](docs/effect-mode-status.en.png)、[mode_status 中文](docs/effect-mode-status.zh-CN.png)、[workitem done 回执](docs/effect-workitem-receipt.en.png)。效果图不是真实账号截图。
- `core` 新增运行时 locale（`zh` / `en`）：优先显式 `config.locale`，其次 DSH 宿主语言偏好、操作系统 locale、英文；工具描述与《工作手册》支持英文，中文行为保持默认。包元数据通过 `locale/en.json`、`locale/zh.json` 提供双语 title/description，并加入 `exports` / `files` 打包清单。

### Phase3 — 授权契约与 advisory 措辞
- `workitem.open` 的 `authorization` 改为结构化对象并删除默认值：`explicit` 必须有用户原话 `quote`（可选 `ref:{sessionId,messageId}`）；`rule` 必须带 `ruleId` / `rulesVersion` / `decisionId`，且 decision 必须存在、是 `record-only` 并完全匹配。所有新授权的 `verified` 恒为 `false`，标 `declaredBy:"agent-self-report"`——本地自证不是宿主已核验。
- 旧字符串授权只读兼容为 `basis:"legacy"`、`legacy:"explicit"`、`state:"legacy-unverified"`；新写入直接用字符串会被拒绝。
- `rules_check` 输出 `enforced:false`、`verified:false`、`selfReported:true`；`requested:true` 无 quote 返回 `needs_human`，规则命中只到 `record-only`，不宣称已批准。工具说明与手册改为 advisory（不拦截宿主写入）。
- 新增 `rule-decisions.json`：每次 `rules_check` 都落一条 `RD-n` 决定记录并追加 `rules.check` 事件；输出带 `decisionId` / `rulesVersion`（命中还带 `ruleId`）。记录失败返回 `decisionRecorded:false`，绝不伪造 decisionId。rule 授权引用本地决定记录，仍不等于用户批准。

### Phase4 — schema 握手、路径解析与公共读面
- 新增 `lib/schema.js`：`SCHEMA_VERSION = 2`；两个主 JSON 顶层写 `schemaVersion`；缺省或 1 只读兼容，未知/非法 major 明确报错，不 fail-soft 成空。
- `core/contract.js` 导出 `getPublicSnapshot()`（纯读、不建目录、无全量正文）与 `SNAPSHOT_API_VERSION = "1"`；`core/paths.js` 单一路径实现：显式 `stateDir` > `SUPERAGENT_MODE_DIR` > `DSH_HOME/superagent-mode` > `~/.dsh/superagent-mode`。两个 env 冲突时 `mode_status` 显示 warning；新目录权限 0700。
- `mode_status` 增加 `schemaVersion`、解析后的 `stateDir`、`paused（只读）`、路径警告、状态摘要对账结果。README 新增 Validity/适用性、跨仓读面合同与真门禁边界；package 声明可选 peer `@resido/dsh`。

### Phase5 — 状态对账、写事务与只读护栏
- 每条新事件嵌入写入后的主状态摘要（`stateDigest`: 逐文件 SHA-256、字节数与计数），覆盖 `workitems.json`、`attention.json`、`rule-decisions.json` 与 `archive/*.json`。`verify --state` 在链校验之后逐文件对账：`anchored` / `state_mismatch`（列差异）/ `state_unanchored` / `events_invalid` / `transaction_pending` / `empty`；`--json` 可机读。旧链缺摘要需要 bootstrap 追加 `state.checkpoint`，不假装已核对。
- 新增 `lib/txn.js`：每次写先备份全部主状态与 `events.jsonl`，改写完落 `COMMITTED` 后清理；业务异常立即回滚，提交前崩溃由下一次写先恢复旧镜像（并删掉该事务新建的状态/归档文件）。`verify --state` 遇到未决事务只报告，不擅自恢复。
- 写入闸门：状态摘要与最新事件不一致时拒绝写；`SUPERAGENT_MODE_READ_ONLY=1` 动态拦截所有 SAM 状态写入口（工单/关注项/规则决定/归档/bootstrap），`mode_status` 显示 `paused`，读面仍可用。它**不能**阻止宿主的 `write` / `bash`。
- `mode_status` 保留 unverified / legacy-unverified / unresolved aging 与事件链状态，并新增 schema、stateDir、摘要对账输出。README 更新事务/摘要验证边界，替换原「状态与事件不是同一事务」的已知限制。

### 测试（Phase3–5 新增 4 类 + 全量回归）
- 新增授权契约用例：无 authorization、旧 string 禁止新写、explicit 缺 quote、未知 basis、rule 的 decisionId / ruleId / rulesVersion 不匹配均拒绝；explicit 存 quote/ref 且 verified:false；规则命中落 decision 记录且 rule 授权可引用；旧 string 只读映射 legacy-unverified。
- 新增 schema 与状态摘要用例：顶层 schemaVersion、未知 major 可见拒绝、公共快照字段与纯读、`verify --state --json` anchored / state_mismatch 退出码与差异文件、摘要不一致时写入拒绝。
- 新增 PathResolution：四层优先级与 env 冲突 warning。
- 新增 read-only：9 类写入口全部拒绝、状态与事件零变化、`mode_status` 与公共快照显示 paused、读路径仍可用。
- 新增 txn recovery：未决事务下 verify 只读报 pending、下一次写先回滚并删新建归档文件、失败写回滚清除事务目录、恢复后链/摘要一致且新写入落地。
- `npm test` 全量通过（含既有 Phase1/2 的事件链、并发、revision、写入合同与 CLI 用例）。

### Phase2 — 写入合同（2026-12-15）

#### 写入合同：done / fail / clear
- `done` 必须提交结构化 `result`：非空 `summary`，以及至少一个 `artifacts[]`（路径引用的存在性会核对，可选 sha256 比对）、`checks[]`（command + exitCode + evidence）或 `references[]`。空 result / 无 evidence 报错且不写入（关闭 F-TRACE-4、F-CTRL-4）。
- `done` 必须有 `cwd`（优先取入参，其次 exec scope；拿不到就拒绝，不编造）；`assign` 必须带 `assignee`（关闭 F-TRACE-5 的新写入部分，旧数据只标缺口）。
- `fail` 必须带 `reason`，只写 `reason` 字段、不再写入 `result`（关闭 F-CTRL-4）。
- `workitem.done` 只表示「已提交、待验收」：结果带 `version:2` 与视图中 `verification.state:"unverified"`，不会自动变成 accepted（关闭 F-TRACE-8、F-HUM-1 的完成自证部分）。
- 新增 store 层 `recordAcceptance()`（`verdict: accepted|rejected`、`byType: user|host`、`by`、`at`、`basedOnRevision`、`note`），与 `done` 分离、按 revision 绑定；revision 变化后视图为 `stale-acceptance`。**未注册为 agent 工具**，当前没有宿主确认通路；`byType` 仍是调用方标注，不是身份认证。因此 agent 实际可走流程里的 done 一律停在 `unverified`。
- `attention.clear` 现在必须带 `outcome`（decided|approved|rejected|verified|answered|obsolete）、`note`、`by`；时间 `at` 缺省取当前时间。`source` 缺省 `agent-report`，`user-message|host-confirm` 必须带非空 `quote`。回执固定标 `verification:"recorded_by_agent"`，不冒充用户确认（关闭 F-TRACE-7、F-CTRL-6、F-HUM-2）。
- 旧 done（字符串 result / 无 version）与旧销账（无完整回执）只在**视图层**显示 `legacy-unverified`，不补写磁盘；旧数据不会被自动验收。新 `workitems.json` 每次 done 保存证据核对结果与 `checkedAt`（关闭 F-TRACE-7/8 的旧数据部分）。
- `listWorkitems()` 返回数组上的 `quality` 计数（cwd 覆盖率、assignee 覆盖率、unverified/legacy/accepted/stale 数、未验收 done 数），`mode_status` 增加一行质量摘要；`snapshot().workitems.quality` 同源（cwd 与 assignee 覆盖为 F-TRACE-5 的度量）。
- **未关闭（按计划留待后续）**：authorization 结构（F-TRACE-3 / F-HUM-5 等）不属于本步；acceptance 的「证明来自用户/宿主」需要宿主通路，本步不宣称已具备。

#### 测试
- `test/smoke.mjs` 新增 Phase2 写入合同用例：空 done / 无 evidence / 无 cwd 拒绝且不改 revision、结构化回执与哈希核对、fail 必填 reason 且不能写 result、assign 缺 assignee 拒绝、acceptance 只能 `user|host` 且 stale 可识别、clear 缺字段拒绝与 at/source/quote 持久化、旧记录只读 `legacy-unverified` 与 quality 统计。`npm test` 全绿。

### Phase1 — 事件链与写一致性（2026-12-15）

#### Phase0：先停掉静默吞数据
- 停用 `snapshot()` 的自动 stale 归档；`attention` 默认列表恢复包含 >72h 未销账项（仍标 `aging`，`mode_status` 单列 `stale` 计数并给出折叠 IDs）。旧 `stale-archive` 不会被自动复活；后续需人工逐条确认（关闭 F-HUM-3 / F-HUM-4 的默认隐藏部分）。
- 读写路径均无自动归档副作用；`archiveStaleAttention()` 保留为显式管理 API。

#### Phase1：events.jsonl 哈希链 + 写锁 + revision
- 新增 `lib/eventlog.js`：`events.jsonl` 追加式事件，canonical JSON + SHA-256 + `prevHash` 链；内容篡改、删行、插入重复行、重排都能 `verify` 并报第一条损坏的物理行号（F-TRACE-2 / F-CTRL-8）。
- 新增 `.state.lock` 目录锁：`seq` 分配、状态写入、事件追加跨进程串行；两进程并发 40 写的测试无丢失、无重复 seq（F-CTRL-7）。
- `workitem.revision` 每次迁移 +1；`workitem` 工具的 assign/progress/done/fail 必填 `expectedRevision`，过期或缺失时拒绝且不改数据（F-CTRL-7）。这是写冲突保护，不是身份授权。
- 新增 `bootstrapBaseline()` / `npm run bootstrap`：把旧 `workitems.json` / `attention.json` 的 SHA-256、seq、count 写成第一条 baseline 事件，幂等、不补造旧工单（F-TRACE-1）。
- 新增 `npm run verify` 与 `mode_status` 事件链摘要：`verify ok` / 坏行 `verify fail` / `missing`；坏链时拒绝继续写（fail-closed）。
- 新增 `HISTORY-GAPS.md`：承认 WI-1..199 共 199 条永久缺失，旧数据无事件级 before/after。
- README 写明验证边界：无外部锚点时是可被重算的有限 tamper-evident，不宣称防篡改；并记录状态与事件分两步写在崩溃/IO 错误下可能出现的间隙。

#### 测试
- `test/smoke.mjs` 增加事件链、篡改/删行/插行/重排、读路径零副作用、两进程并发写、revision 冲突、CLI verify/bootstrap 的回归用例。`npm test` 全绿。

## 1.0.1 — 2026-12-14

- `attention` clear 可带 `outcome` / `note` / `sessionRef`，写入 `resolution.{action,note,sessionRef}` 回执（此前 clear 后三字段恒为 null）。不带仍兼容。
- `attention list` 的文本 render 改为「摘要一行 + 条目 JSON」：`关注 N 条：活跃 A / 老化 S（最老 D 天）` + items（此前 summary 只在返回数据里，模型看不到）。

## 1.0.0 — 2026-12-14

首个独立仓版本（从 `default-workspace/packages/superagent-mode` 迁出，改名为 `@ziyingzhishang/dsh-super-mode`）。
仓库：https://github.com/ziyingzhishang/dsh-super-mode

### 迁移
- 包名 `@local/superagent-mode` → `@ziyingzhishang/dsh-super-mode`；版本 `0.1.0` → `1.0.0`。
- `exports` 只留 `./core`（`./core/index.js`）；移除 `.`、`./locale/*.json`、`./icon`。
- `cordis.patch.yml` 的两个 preset 内 core 名改指新包；去掉 `@local/superagent-mode` 根插件行。
- 状态库路径不变（`~/.dsh/superagent-mode`），历史 workitems / attention 沿用。

### P0 死代码清理
- 删：`index.js`（根插件）、`lib/routes.js`（`/api/sam/*` 路由）、`lib/metrics.js`（268 行数据装配）、`icon.svg`、`locale/`、`core/locale/`、`cordis.patch.yml.bak-pre-resido`、`cordis.patch.yml.cl-bak`、`test/acceptance.md`（已删面板的验收剧本）。
- 根插件行消失 ⇒ `inject` 从 8 个宿主服务（connection / agentDefaultModel / sessions / sessionQuery / sessionProjections / schedule / skills / tokenMeter）降到 `core` 的 2 个（tools / systemPrompt）。
- 实证：宿主与客户端均无 `api/sam` 消费者（app.asar、profile node_modules 全无命中）。

### P0 attention 生命周期
- 去重：同 kind + question + workitemId 的未销账项返回原条目。
- 老化：>72h 未销账不进默认列表（`listAttention` 默认只回活跃；`includeStale` 可取回）。
- 自动归档：>7 天未销账 → `resolution.action="stale-archive"` 回执后迁入 `archive/attention-YYYY-MM.json`。
- 展示上限：`visible` ≤ 8 条；`snapshot()` 改为摘要对象（不再 dump 全量 workitems）。

### P0 规则库
- 新增 `lib/rules.default.js`：内置最小规则库 5 条（R-READ / R-TEST / R-DOC / R-CLEAN / R-NOTE），只覆盖只读·沉淀类，命中仍为 record-only。
- `loadRules()`：缺 `rules.json` → 内置（source=bundled）；有文件 → 用户优先（source=file）；损坏 → 仍 fail-closed。
- `checkRules()` 返回 `source`；理由文案区分「内置最小规则库 / 规则库 / 损坏 fail-closed」。

### P0 mode_status 摘要化
- `snapshot()` 返回：`workitems{total,inFlight,open,blocked,terminal,focus[]}` + `attention{active,stale,unresolved,total,oldestDays,visible[]}` + `rules{state,count,source}` + `policy`。
- render 输出一屏文本（≤14 行），不再 JSON dump。

### P0 边界去重
- 两个 preset 的 `tool-result-pruner` 去掉 `thresholdChars: 8192 / headChars: 4096 / tailChars: 1024`（Resido 机制，避免双重所有）。
- preset 描述「人的关注面板」→「人的关注登记（attention）」（面板已不在）。

### 测试
- 重写 `test/smoke.mjs`：清单/patch 守卫、工单状态机、attention 去重·老化·归档、规则库三级、摘要体积上限、工具注册与手册。

### 修复
- `rules_check` 顶层输出不再给 `rule` / `source` 塞 `null`：DSH 的 enforced JSON Schema 子集只认单标量 `type`，null 会触发 `must be a string`（历史会话里 rules_check 每次报错的根因）；无值即省略键。
- `attention` 输出 schema 补声明 `summary`；清理工具描述与手册里已不存在的「面板」措辞。
