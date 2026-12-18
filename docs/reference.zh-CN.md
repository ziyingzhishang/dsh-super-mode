# 超级智能体模式 · 技术手册

完整合同：状态库、schema、授权、事件链、事务、验收与已知限制。快速入门、安装和效果图见 [README.zh-CN.md](../README.zh-CN.md)。

[English reference](reference.md) · [仓库入口](../README.zh-CN.md)

## 适用性（先读）

- 评审基线：**1 个用户、2 个 cwd、约 14.6 天磨合期、92/291 条 WI 留存、done:failed=87:0**。这不是大样本效果证据。
- 只推荐给需要跨多次续跑、多步骤、有依赖和验收边的长任务。**短任务、只读任务、一次性任务是净开销**，不要为了用它而用它。
- 不支持「大范围适用」「多用户」「团队权限」「合规审计」或「防篡改」的任何宣传。`verified:false` 的意思是本机没有宿主证明。
- SAM 的 **attention 是 human-action attention（待人关注项）**，与 Resido 的 attention budget（上下文预算）不是同一个对象。
- 账本边界：SAM workitem 不吞并 DSH todo / team task / board task；v1.2.0 不做统一账本，也不做自动镜像。

## 装了什么

| 部件 | 说明 |
|---|---|
| preset `superagent-mode` | 「超级智能体模式」，手动选择。persona + 工具面 + `core` 子插件 |
| preset `superagent-worker` | 「超级智能体执行器」，派工给子代理用，不供手动选择 |
| `superagent-mode-core` | 挂在两个 preset 作用域内：注册 4 个工具 + 注入《工作手册》system prompt 段，并在宿主提供 `commands` 服务时注册人工 `/sam-review` 斜杠命令 |
| 包根 `@ziyingzhishang/dsh-super-mode` | 一个刻意无行为的 Host 插件（`index.js`）。它的活动 Loader 条目让 `dsh-client-modules` 扫描 `dsh.client` 并把 `client.js` 加入 Web boot manifest。 |
| 工具 `rules_check` | **准入建议（advisory，非门禁）**：`requested:true` + `quote` → `explicit`；无 quote → `needs_human`；规则命中 → `record-only`；未命中或规则库损坏 → `deny`。输出恒 `enforced:false` / `verified:false` / `selfReported:true`，并写 `decisionId` 供引用 |
| 工具 `workitem` | 公开 action 是 `open`、`assign`、`progress`、`done`、`fail`、`list`。存储状态机是 `open→assigned→working→blocked→done\|failed`，但公开工具不能设置 `blocked`。`open` 要结构化 `authorization`，`assign` 要 `assignee`，`done` 要结构化证据，`fail` 要 `reason`；`assign` / `progress` / `done` / `fail` 必须带 `expectedRevision`，`open` 会返回它 |
| 工具 `attention` | 待人关注项：登记 / 带必填回执销账 / 列表（去重、老化；不会自动归档） |
| 工具 `mode_status` | 一屏健康度摘要：工单计数与焦点、质量缺口、关注项计数与老化、规则库状态、事件链与状态摘要状态、schemaVersion、stateDir、paused、路径警告 |
| Web `client.js` | 在 `conversation.input.dock` 注册双语 `SamWorkitemDock`，读取 `samWorkitems` 投影。收件箱分为**待处理**／**已验收**／**旧记录**，一次打开一个带页签的详情（摘要、证据、记录），并把**接受**／**退回修改**与选填验收意见固定在决定条中。验收经宿主命令服务提交；面板不直接读写账本，也不注册 HTTP 路由。 |
| 宿主投影 `samWorkitems` | 会话作用域内的纯折叠：消费 `workitem` 工具结果与 `plugin:super-mode/sam-workitem` 记录，为面板供数而不读写账本。 |

## SAM 工作项投影与可验收面板

两个 superagent preset 都挂载 `@deepseek-ai/dsh-tool-todo`，原生 Todo 与 `workitem` 并存。Todo 清单规划当前这一轮，工作项是会话的持久交付面。两者均启用原生提醒（`reminder.enabled: true`、`intervalSteps: 8`，`maxReminderChars` 默认 16384）：最新清单仍有未完成项，且自上次 Todo 写入或提醒送达起已过 8 个助手步时，下一步开始前注入一条 `todo-reminder`；任意 Todo 写入或提醒送达重置计数，清空或全部完成即解除。手册第 8 条要求每个里程碑后立即整表刷新，收到提醒先对账，清单无用时以 `todos: []` 清空。面板不会把清单条目镜像进 SAM，勾选 Todo 完成也不构成工单裁决的证据；`workitem` 仍是交付的任务对象。

### 投影合同

`createSamWorkitemsProjection()` 注册 key `samWorkitems`、`stateVersion: 2`，`init(header)` 将它限定到 `header.id`。状态是 `{ownerSessionId, items, pending, asOfSeq, asOfAt}`；`wire.summary` 为 `false`，`wire.view()` 只给出 `{ownerSessionId, items, asOfSeq, asOfAt}`。两个 schema 都是只需 `.parse` 的无依赖对象；非法状态或视图会抛错。旧版 `done` 条目的 `result` 若是字符串，会折叠为 `{summary, legacy: true}` 并标 `verification.state: "legacy-unverified"`；折叠同时读取 `workitem` 工具结果与 owner 会话的 plugin 记录，stateVersion 提升使归一化之前写入的缓存失效。

- `name:"workitem"` 的 `tool/call` 把 `callId` 放入内部 `pending`。匹配的 `tool/result` 清除它，从消息文本读取第一个完整 JSON，接受单条 item、`items[]` 包装或 `ok`/`item` 封套。只保留 `sessionId` 等于 owner 的条目。其他工具、无关事件、坏 JSON 和旧 revision 都是无操作。
- 跨会话的成功修改记在 worker 的 tool result 里，owner 看不到；因此工具包装层通过宿主正式 API `appendPluginRecord(session, "plugin:super-mode/sam-workitem", {item})` 把每条改动过的 foreign-owner 工单追加进 owner 会话。它不使用普通 session append，也不读取其他会话日志。发布失败只记录日志，不会把已成功的账本写入改成工具失败。
- 折叠只接受该插件类型、只接受 owner 的 `sessionId`、只接受不低于当前 revision 的条目（同 revision 是无操作），畸形记录直接跳过。`pending` 永不进入客户端视图，也不会泄漏进面板。`reworkOf` 与 `reworkIds` 关联字段在条目白名单中，会随投影带到面板。
- 投影是当前会话事件日志的重建，不是第二个事实源。没有匹配事件的会话可以不显示工单；刷新后或其他会话里，权威仍是账本，通过 `mode_status` 与 `workitem` 读取。

### 客户端合同

`package.json` 声明 `dsh.client`（`platform: "web"`、`immediately`，注入 `slots` 与 `locale`）、`./client` 与 `./icon` 导出，以及 bundle `meta.title` / `meta.description`。patch 还插入无行为的包根 Host 插件，使这份元数据能被发现：`dsh-client-modules` 只扫描活动包根 Loader 条目的 `dsh.client`。有了这条根条目，`client.js` 才会注册 `zh`/`en` 词典及 `conversation.input.dock` / `sam-workitems` 槽位；`locale/zh.json` 与 `locale/en.json` 提供 bundle 元数据。客户端模块自己的 `inject` 请求 `remote` 与 `remote.commands`；验收与结束表单通过 `remote.commands.execute(sessionId, line, attachments)` 提交，不直接读写账本，也不注册 HTTP 路由。

- 视图为空时面板隐藏。非空时，一个可折叠标题行下面是三页签收件箱：**待处理**、**已验收**、**旧记录**（内部键 `active`、`accepted`、`legacy`），每个页签带计数。待处理内按关注优先级排序：待人工验收、已退回、进行中、受阻、失败、已取消；同一状态内按 `updatedAt` 倒序（ID 倒序兜底）。已验收与旧记录各有页签，旧记录只读。行是原生按钮（`data-sam-open`），不再是可折叠元素。pending 不在视图里，面板也不读取它。
- 打开一行后用一个详情视图替换列表；同一时间只保留一个详情。详情头显示状态徽章、ID、更新时间、标题和情境说明（交来验收、退回原因或旧记录只读说明）。随后是三个页签：**摘要**（模型的结构化自报：summary、artifacts、checks、limitations、references）、**证据**（宿主观测快照）与**记录**（进度加审计信息：revision、session、更新时间、verification 状态、验收记录、宿主 commandId）。`.samx-detail-scroll` 是唯一的内容滚动区；页签栏在上，决定条固定在下。
- 摘要中的文件产物点击后在右侧栏预览，URL 产物也优先在右侧栏打开；无论成功或失败，详情都保持打开。打开成功只在被点击的产物行内增加「已打开」徽章，失败则把错误信息放在同一产物行下方；反馈不占用面板顶部的 tip 条，也不会跑到另一行。
- 证据保留 `done` 时账本记录的宿主观测事实（`exists`、`sha256`、`hashMatches`、`hashError`），不代表工作内容正确。证据徽章始终标明观测状态：有快照时为「证据已核对 N 项」，已提交但宿主未留下快照时为「尚无证据快照」，旧记录为「旧记录不可验收」。只有核对过的快照才渲染「自动取证结果不是验收结论」的注释。没有独立验收记录前，`done` 仍是未验收。
- done 工单始终显示 verification 状态（`unverified`、`accepted`、`rejected` 或旧格式）。已有验收记录时，页签上方的横幅显示 verdict、备注、作者（`byType` user/host 与名称）、时间与所依据 revision；「记录」页签的审计再给出完整验收信息与宿主 commandId，没有则说明未记录。验收始终独立于自报与证据：没有独立验收的已提交工单仍显示 done 未验收。
- 对处于待人工验收或已退回、且符合条件的 `done` 工单（revision 为整数、result 为对象、verification 非旧格式且带 evidence 数组），页签下方的固定决定条显示**接受**／**退回修改**、本次裁决将绑定的 revision，以及默认收起（意见为空时）的选填验收意见展开控件。意见留空不会禁用任一按钮，宿主仍会收到合法裁决；命令在途时两个按钮都锁定禁用。命令失败或被拒时会留在详情中，保留草稿并原处显示错误。带数值 `sourceEventSeq` 的验收成功会关闭详情、清空备注，让该行原地变为**已验收**并加删除线，保留列表滚动位置，并把焦点恢复到下一活动行（或上一行）；该行按可暂停的 5 秒计时自动离场，悬停或键盘聚焦会暂停，解除后只续跑剩余时间，polite 读屏区域会播报验收与暂停状态。缺少 `sourceEventSeq` 的接受成功（宿主未确认投影已刷新）仍把宿主命令输出显示为反馈，把待处理列表滚回顶部并把焦点放到第一行（若已无待处理项则落在页签）。退回恢复列表位置并聚焦被退回的行。被退回的工单可在详情中再次复核；归档验收若没有备注，会显示未填写验收意见。
- 返工是独立控件，不属于验收表单。已退回且当前验收记录尚无已知返工单的工单，会在页签上方单独区域显示**发起返工**按钮。只有已记录的驳回带非空意见、注入了宿主返工通道且没有其他操作在途时才启用；在途请求、空意见、缺通道，以及刚发起、正在等待投影刷新时都会禁用并说明原因。点击只发送工单 id（`/sam-rework <id>`）。成功后按钮保持禁用并显示等待中，直到投影中出现返工单，随后创建按钮被链接替代；失败则恢复按钮并显示错误。已退回的原单列出关联返工单；返工单详情显示原单 id、依据 revision 与验收意见；两个链接都能打开对方详情。若投影中已有子单、但验收依据对不上，原单历史仍会列出该子单，但不会把它当成当前返工单。
- R1 回执在详情页显示为独立的回执区：快照摘要给出已绑定本地文件、不可核对和未纳入项的数量，最近一次显式复核显示结果与计数，原始 JSON 只在展开详情时出现；旧验收没有快照时说明无法复核，仍可选择作废。`复核` 只在存在快照、验收未作废且注入宿主通道时出现；`作废` 需先展开二次确认，取消不会发命令；确认框展开期间复核入口也会禁用，避免两个操作互相竞争。提交时不乐观改写验收：按钮显示进行中并禁用两个操作，直到投影里的 `receipt.lastCheck.commandId` 或 `acceptance.voided.commandId` 与刚发起的命令一致；四秒未等到投影则解除等待并提示超时。作废后的投影让工单回到待验收，保留已作废的验收记录与回执原文，不再提供复核或再次作废；旧验收或已作废的验收不会出现不该有的入口。
- 面板宽度与中心跟随相邻的 composer 卡片。列表默认按内容自适应高度。顶部拖拽柄支持指针拖动或键盘（方向键步进、Home/End 跳到上下限、双击恢复自动），带 `role="separator"` 与操作提示。手动高度以 `superagent-mode:sam-panel-height.v1` 写入 `localStorage` 并跨刷新保留；可见高度上限为会话滚动区高度的一半（`Math.floor(clientHeight * 0.5)`），窗口变矮时临时收紧但不抹除首选项。打开详情时隐藏拖拽柄，把高度预算提升到 `min(610px, 70vh)`（700px 及以下为 `min(620px, 76vh)`），不受列表上限约束；返回列表恢复其手动高度。打开详情期间记住列表滚动位置；打开详情或切换页签时详情滚动归零；目标页签内容足以滚动时，把其标题停到顶部。`进行中` 的状态图标以 1.6s 线性无限旋转，`prefers-reduced-motion: reduce` 时静止。
- 面板跟随宿主主题，不提供独立开关：`.sam-panel` 默认使用亮色 `--sam-*` 调色板，`body[data-ds-dark-theme] .sam-panel` 将其替换为暗色调色板并设 `color-scheme: dark`。调色板覆盖外壳、详情视图、页签、表单控件、反馈条和折叠阴影。审计会读取这些实时渲染表面的计算颜色，并核对两种主题下的 19 组主要文案/控件 token 对比度不低于 4.5:1；浅淡的装饰性 token 不在该对比度保证内。
- 键盘与播报合同：收件箱页签组与详情页签组使用 `role="tab"` / `role="tabpanel"` 与 roving `tabIndex`；ArrowLeft/ArrowRight 循环移动，Home/End 跳到两端，移动即激活目标页签。行按键 Enter/Space 打开，焦点移到**返回**；Esc 关闭详情，把焦点放回原行并恢复列表滚动位置。选填意见控件带 `aria-expanded` 与 `aria-controls`；反馈在成功时用礼貌 `status`，错误时用坚决 `alert`。布局审计要求每个可见控件在每个方向至少 32px（700px 及以下至少 44px），可见标签至少 12px，主要文案至少 14px。
- 标题行的折叠控件带 `aria-expanded` 与 `aria-controls="sam-panel-body"`，切换 `.is-collapsed`。展开态显示朝下箭头（点击折叠），折叠态显示朝上箭头（点击展开）。折叠后的面板高 42px，仍跟随 composer 宽度与中心，并使展开态面板的下边沿保持在原位。折叠规则使用 `margin-bottom: 0`，没有负偏移：底部锚定的 composer 吸收减少的高度，折叠行随之下移，原有堆叠间距保留且不发生遮挡。折叠态隐藏主体、`.samx-detail`、反馈条与拖拽柄，但保留当前列表或详情挂载；折叠摘要显示待处理与已验收计数。500px 及以下隐藏折叠行计数。偏好以 `"1"` 写入 `superagent-mode:sam-panel-collapsed.v1`，展开时移除。同一次挂载内折叠再展开保留当前视图与滚动位置；刷新后再展开则回到列表、使用自动列表高度。手动高度偏好仍单独保存在 `superagent-mode:sam-panel-height.v1`。

- 面板圆角按五个语义别名跟随实时宿主圆角令牌：`--sam-r-dock` → `--dsw-radius-lg`（不读取 `--dsw-radius-panel`），`--sam-r-block` 与 `--sam-r-action` → `--dsw-radius-md`，`--sam-r-control` → `--dsw-radius-sm`，`--sam-r-chip` → `--dsw-radius-xs`；宿主未提供令牌时回退到 16/12/8/4px。展开态与折叠态共用同一组 `lg` 四角。十条胶囊／圆点规则保留 `corner-shape: round`，其余表面继承宿主的 `superellipse(1.5)`；2px 页签指示条与 0px 相邻行接缝保持原有几何。

### 人工验收命令

`/sam-review <工单 id> <accepted|rejected> <revision> [备注]` 由 `superagent-mode-core` 仅在宿主提供 `commands` 服务时注册。前三个参数必填。备注选填，可以包含多个词；省略或只有空白时记为 `note: ""`。它是宿主斜杠命令，不是 agent 工具，也不是 HTTP 路由。点击面板按钮和直接在输入框键入这条命令走同一个处理器。

命令读取当前工单，要求状态为 `done`、result 为结构化对象，且 revision 与当前值完全一致。它写入 `acceptance`：`verdict`、`byType:"user"`、`by:"local-user"`、`at`、`basedOnRevision`、`note` 与本次调用宿主提供的 `commandId`，然后把更新后的工单发布到 owner 会话供投影刷新。宿主没有提供 `commandId` 时不写验收；非法 verdict、过期 revision、旧格式 result 或只读状态都会拒绝且不改数据。如果验收已存入但投影刷新发布失败，命令会说明已记录但未能刷新。命令报告自己的结果；store 的校验与事务规则仍是权威。持久化记录见下文「写入合同」。

### 人工结束命令

`/sam-end <工单 id> [原因]` 与 `/sam-review` 一起注册。原因选填，可以包含多个词。它通过 `store.endWorkitem()` 写入终态 `cancelled`，固定记录 `endedBy: "local-user"` 与调用方的宿主 `commandId`；不需要 agent 提供 `expectedRevision`，不生成验收，也不计为完成。已处于终态的工单不会被改动。命令会把更新后的条目发布到 owner 会话，并在这次可选的投影刷新失败时报告出来，而不会撤销已落账的写入。面板把同一通路作为「进行中」或「已阻塞」记录展开后的**手动结束**按钮。缺少宿主 `commandId` 的命令会在写入前被拒绝。

### 人工返工命令

`/sam-rework <工单 id>` 与 `/sam-review`、`/sam-end` 一起注册。它需要宿主提供 `commandId`，且当前会话有 agent；客户端只发送 id，不发送意见或 revision。处理时调用 `store.createReworkWorkitem(id, {sessionId, commandId})`，随后用原单、已记录的驳回意见与新工单 id 组装用户消息，通过 `agent.followup` 发给该会话的 agent，再把返工消息标记为已投递并把两张更新后的工单发布到 owner 会话。投递失败会返回错误，已创建的工单保留且不带 `deliveredAt`，重试可以再次投递；发布失败会被报告，但不会撤销账本写入。成功记录投递后再次重试不会重复发送消息。

store 要求原单为 `done`、`acceptance.verdict:"rejected"`、意见非空，且 `acceptance.basedOnRevision` 等于原单当前 revision；也不允许从另一个会话发起返工。新工单以 `kind:"rework"`、`status:"open"`、`revision:1` 追加，标题／请求／详情由原单派生，`authorization` 引用已记录的驳回意见与验收引用，`reworkOf` 写入 `{id, revision, acceptanceAt, note, acceptanceCommandId?}`，并继承原单的 owner／session／cwd。原单的 `reworkIds` 追加新 id 并更新 `updatedAt`；其 `status`、`acceptance`、`result` 都不改。幂等键由原单 id、依据 revision 与验收记录组成（双方都有 `commandId` 时比对它，否则比对验收时间）：对同一驳回重复请求会返回已有工单并带 `created:false`，不会创建第二张。

### 验收回执、显式复核与作废

宿主在 `recordAcceptance()` 写入每次验收（无论接受还是退回）时，同步生成 `acceptance.receipt`。`snapshot` 限定在工单的 `cwd` 内，只读取已声明的本地文件并记录 SHA-256 与字节数；越界路径、符号链接、过大、不稳定、非普通文件或不可读的项保留在 `items` 中并给出原因，不阻断人工裁决。检查命令不会在验收时被重跑，其它证据只列为不可核对。快照按单文件和总量限长，是审计线索，不是证据真实性证明，也不采用执行者自报的哈希。旧验收没有 `receipt`，读取和重写保持兼容，不会在事后补写。

`/sam-recheck <工单 id>` 与 `/sam-void <工单 id>` 和 `/sam-review` 一起注册，只接受工单 id；它们是宿主斜杠命令，不是 agent 工具。两者都需要宿主 `commandId`，成功后把更新后的工单发布到 owner 会话，并在这项可选刷新失败时报告已落账但未能刷新。`/sam-recheck` 调用 `store.recheckAcceptance()`，只重算快照中已绑定的本地文件，把结果、计数和命令记录写入 `acceptance.receipt.lastCheck`；它不改 verdict、revision、快照或原始验收意见。旧验收没有快照、已作废的验收或不存在验收记录的工单都会被拒绝且不改数据。`/sam-void` 调用 `store.voidAcceptance()`，在 `acceptance.voided` 记下时间、来源、身份与命令 id；原 verdict、意见和回执原文全部保留供审计，但 `workitemView()` 不再把作废的裁决计为当前验收，`verification.state` 回到 `unverified`。`done` 状态与 revision 都不变，作废后的验收不能再复核，也不能据其驳回发起返工；重新验收后才可再次复核。`void.note` 是 store API 的可选字段，当前斜杠命令只发送 id。

## 安装

从 npm 安装 `@ziyingzhishang/dsh-super-mode@1.2.0` 到桌面 profile 的 `~/.dsh/profiles/desktop/package.json`：

```jsonc
{
  "dependencies": { "@ziyingzhishang/dsh-super-mode": "^1.2.0" },
  "dsh": { "profile": { "bundles": ["@ziyingzhishang/dsh-super-mode"] } }
}
```

然后 `pnpm install` 并重启 DSH（Cmd+Q → 重开）。本地开发时先克隆仓库，把版本换成 `link:/absolute/path/to/dsh-super-mode`。`dsh.bundle.patch` 指向 `cordis.patch.yml`，插入两个 preset 和启用 `dsh.client` 发现所需的无行为包根 Host 条目。随后包的 `dsh.client` 元数据把 `client.js` 载入 Web 客户端。

核心跨仓读面由 `@ziyingzhishang/dsh-super-mode/core` 导出（`SCHEMA_VERSION`、`SNAPSHOT_API_VERSION`、`getPublicSnapshot()`、`resolveStateDir` 等）。`@resido/dsh` 是可选 peer，未安装不影响 preset 使用；Resido 侧的读失败上报不在本仓库内。

## 状态库

解析顺序（唯一实现 `resolveStateDir`）：**显式 `stateDir` → `SUPERAGENT_MODE_DIR` → `DSH_HOME/superagent-mode` → `~/.dsh/superagent-mode`**。两个环境变量同时存在但指向不同目录时，`mode_status` 会显示路径警告；优先级不变。新目录以 `0700` 创建，旧文件权限不改。

| 文件 | 内容 |
|---|---|
| `workitems.json` | 工单（seq 单调），顶层带 `schemaVersion: 2` |
| `attention.json` | 待人关注项，顶层带 `schemaVersion: 2` |
| `rule-decisions.json` | `rules_check` 的每次准入建议记录（`RD-n`）；它是本地自证记录，不是用户批准 |
| `rules.json` | **可选**，用户书面规则库（缺省用内置 5 条）；不在状态摘要覆盖范围内 |
| `events.jsonl` | **追加式哈希链事件**（baseline / workitem.* / attention.* / rules.check / state.checkpoint）；每条新事件附写入后的主状态 SHA-256 摘要 |
| `.state.lock/` | 写入时短暂存在的目录锁；进程崩溃残留的锁超过 30s 视为 stale 并清理 |
| `.state.txn/` | 一次写事务的备份与提交标记；正常写结束即清理，崩溃残留由下一次写先恢复 |
| `archive/workitems-YYYY-MM.json` | 终态工单按月归档（可回查） |
| `archive/attention-YYYY-MM.json` | 显式归档的 attention（可回查） |

## 路径与 schema 合同（v1.0.2 Phase4）

- `schemaVersion: 2`：缺字段或值为 1 的旧文件按 legacy 只读兼容，下一次写升级为 2；`schemaVersion` 非法或大于 2 → 读取**可见地报错**，不会读成空、不会 fail-soft 成「没有未结事项」。写入始终打当前 `schemaVersion`（当前为 2）。
- `getPublicSnapshot(stateDir?)`：只读、不创建目录、纯读无副作用。返回稳定的公共摘要（`apiVersion:"1"`、`schemaVersion`、`generatedAt`、`service.stateDir/paused/pathWarnings`、工单计数/质量/焦点、attention 摘要、规则库状态、事件链与摘要对账状态）。不包含全量正文。
- `SCHEMA_VERSION` 与 `SNAPSHOT_API_VERSION` 由 `core` 导出。读方必须先校验；遇到未知 schema，应**可见地拒绝**并把原因写入自己的 `gate_events`，不能当作空数据继续。该 Resido 侧行为属于另一仓库，不是本包的 1.0.2 阻塞项。
- 读面只读旧合法 schema 只做展示，不补写旧数据；schema 升级发生在下一次正常写入。

## 规则库与授权（advisory，不是门禁）

- `rules.json` 存在且能解析 → 以用户文件为准（`source:"file"`）。缺失 → 回退**内置最小规则库**（5 条只读/沉淀类：排查取证、跑测试、写文档、清理残留、记录发现；`source:"bundled"`）。损坏 → `deny`，理由写明 fail-closed。
- **规则命中仍是 record-only**：`admitted:false`，不自动放行，也不代表用户已批准。可以据此开单，但 `authorization` 必须引用本次 decision；获得用户明确批准前不得执行。内置规则见 `lib/rules.default.js`。
- `rules_check` **每次判定都会写一条 `rule-decisions.json` 记录**（`RD-n`）并追加 `rules.check` 事件；返回值带 `decisionId`，规则库可用的规则判定还带 `rulesVersion`（命中时还带 `ruleId`/`source`）。`explicit` 分支不加载规则库，因此不返回 `rulesVersion`。记录失败时返回 `decisionRecorded:false` 与 `decisionError`，不会伪造 `decisionId`。
- `requested:true` 只是 agent 主张：**带用户原话 `quote`** 才是 `explicit` 自证（`admitted:true` 但仍 `verified:false`、`enforced:false`）；没有 `quote` 返回 `needs_human`，先问用户，不自动放行。本插件无法验证用户是否真的说过。
- `open` 的 `authorization` 必须是对象：
  ```jsonc
  { "basis": "explicit", "quote": "用户原话片段", "ref": { "sessionId": "…", "messageId": "…" } }
  { "basis": "rule", "ruleId": "…", "rulesVersion": "…", "decisionId": "RD-…" }
  ```
  `explicit` 必须有非空 `quote`；`rule` 的 `decisionId` 必须在当前状态库存在，且是 `record-only`、`ruleId` / `rulesVersion` 完全匹配。校验通过只证明该记录存在，**不证明用户批准**。`authorization.verified` 恒为 `false`，并标 `declaredBy:"agent-self-report"`。
- 旧字符串授权（如 `"explicit"`）只读兼容：视图为 `basis:"legacy"`、`legacy:"explicit"`、`state:"legacy-unverified"`、`verified:false`；禁止再用字符串写新记录。
- 评审数据里 **0 条 rule 授权、0 次 record-only 实际命中**，所以 v1.0.2 冻结规则面增长（不再扩关键词/DSL），30 天后再看是否删除。

## attention 生命周期

- **去重**：同 `kind` + 同 `question` + 同 `workitemId` 的未销账项，重复登记返回原条目，不占新号。
- **老化**：> **72h** 未销账 → 仍在默认列表里，`aging:true` / `mode_status` 单列 `stale` 计数（`includeStale:false` 仅供显式过滤）。
- **自动归档已停用**：v1.0.2 Phase0 起，`snapshot()` / `attention list` / 读路径都不会自动归档；>72h 的项继续保留。`archiveStaleAttention()` 是 store 里保留的显式管理 API，当前没有工具入口。
- **销账回执**：`attention clear` 必须带 `outcome`（decided / approved / rejected / verified / answered / obsolete）、`note`、`by`，`at` 缺省取当前时间；`source` 缺省 `agent-report`，`user-message` / `host-confirm` 必须带非空 `quote`。`resolution` 固定标 `verification:"recorded_by_agent"`（记录 agent 声称，不等同于用户本人确认）。旧的无完整回执销账在视图中为 `legacy-unverified`，不补写磁盘。
- **列表文本**：`attention list` 先给一行「关注 N 条：活跃 A / 老化 S（最老 D 天）」，再给条目 JSON。
- **展示上限**：`mode_status` / `attention list` 的 `visible` 最多 **8** 条。
- 常量：`lib/store.js` 的 `ATTENTION_POLICY = { staleHours: 72, autoArchiveDays: false, manualArchiveDays: 7, maxVisible: 8 }`。

## 事件链、状态对账与写事务（v1.0.2 Phase1 / 5）

- **events.jsonl**：每次状态写入追加一行 `{schema, seq, at, actor:{sessionId,cwd}, activity, target, before, after, prevHash, hash, state}`；`seq` 从 1 起连续，`hash = sha256(prevHash + canonicalJson(去掉 hash 的事件))`（canonical = 对象键排序、数组保序）。`state` 是写入后的主状态摘要。只记写入，不记读取。
- **verify**：检查 JSON/schema、连续 seq、prevHash 衔接与 hash。报第一条损坏的**物理行号**；坏链时后续写全部拒绝（fail-closed），需人工看 `verify` 输出修复。
- **状态对账 `verify --state`**：在事件链通过后，把最新事件里的 `state` 与当前 `workitems.json` / `attention.json` / `rule-decisions.json` / `archive/*.json` 的原始字节摘要逐文件对比。`ok/code` 为 `anchored`（一致）、`state_mismatch`（有差异，列出 changed/missing/extra 文件）、`state_unanchored`（旧链缺摘要，需 bootstrap）、`events_invalid`、`transaction_pending` 或 `empty`。它是本地一致性检测，不是防篡改，也不覆盖 `rules.json`。
- **写锁**：`seq` 分配、`expectedRevision` 校验、状态写入、事件追加都在 `.state.lock` 内完成，跨进程串行。锁等待有超时；崩溃残留锁只在 mtime 超过 30s 后视为 stale。
- **写事务**：每次写前把全部主状态与 `events.jsonl` 备份到 `.state.txn/`，所有文件写完后原子落下 `COMMITTED` 标记再清理。业务校验失败立即回滚；进程在提交前崩溃，下一次写会先恢复到旧镜像并删除该事务新建的归档文件。`verify --state` 看见未决事务只报 `transaction_pending`，不擅自恢复。它仍是单机文件事务，不提供跨机器互斥或 fsync 级电源故障保证。
- **一致性闸门**：状态与最新事件摘要不一致时，写操作**拒绝**并提示先查 `verify --state`；旧链缺摘要用 `npm run bootstrap` 追加 `state.checkpoint` 迁移。不要为了过闸门而盲目重新锚定。
- **baseline**：升级到 1.0.2 后先用 `npm run bootstrap` 把现有主状态摘要存成第一条 `baseline.import` 事件；已有摘要一致时幂等不重复写。**不补造历史**（WI-1..199 永久缺失），详见 [HISTORY-GAPS.md](../HISTORY-GAPS.md)。
- **revision / expectedRevision**：工单新字段 `revision` 从 1 起，每次状态迁移 +1。`workitem` 的 assign / progress / done / fail **必须带** `expectedRevision`（取返回值或 list 中的 `revision`）；不匹配会拒绝且不改数据。旧工单无 `revision` 时按 0 处理，第一次成功迁移后为 1。
- **blocked 不是公开 action**：store 的状态转移表与 `workitem list --status blocked` 仍认识 `blocked`；经 store 进入该状态会自动登记一条 help 待人关注项。公开 `workitem` 的 action 枚举没有 `blocked`；需要人帮忙时用 `attention`，不要让 agent 调用不存在的状态变更。
- **命令**：`npm run verify -- [stateDir]`（只读校验事件链，正常退出 0；坏链退出 1）、`npm run verify -- [stateDir] --state`（再对账主状态摘要）、`npm run bootstrap -- [stateDir]`。默认 stateDir 同上。`--json` 输出完整结果。
- **mode_status** 会显示 `verify ok / verify fail（第 N 行）/ missing` 与 `状态摘要 anchored / state_mismatch / ...`。
- **验证边界**：没有外部锚点时，持写权限的人可重算整条链与摘要；它只能发现非恶意改写或未重算哈希的改写。它也不证明 actor 身份或执行结果。不要把它称为「防篡改」。

## 写入合同（v1.0.2 Phase2）

- **done = 已提交，不是已验收**。`result` 必须是对象：非空 `summary`，且至少一个 `artifacts[]`（文件/URL/commit/command 引用；文件引用会核对存在性，带 sha256 时比对）、`checks[]`（`command`、`exitCode`、`evidence`）或 `references[]`。空 result / 空证据直接报错，不改数据。
- **cwd / assignee**：`assign` 必须带 `assignee`；`done` 必须能从入参或 exec scope 得到 `cwd`。拿不到就用 `attention` 登记 help，不要编造。公开 `workitem` 工具没有 `blocked` action。
- **fail**：必须带非空 `reason`，写入独立 `reason` 字段，`result` 保持 `null`；不能借 done 的字段写失败。
- **verification**：新 done 保存 `version:2`、`acceptance:null`、证据核对结果与 `checkedAt`，视图 `verification.state:"unverified"`。旧字符串 result 或缺 version 的 done 只显示 `legacy-unverified`（不补造、不自动 accepted）。
- **返工是新工单，不是裁决**：`createReworkWorkitem()` 只接受 `done` 且当前验收为 `rejected`、意见非空、revision 一致的原单。它追加 `kind:"rework"` 的工单并写入 `reworkOf`，在原单 `reworkIds` 中加入新 id，不改原单的 verification、acceptance 或 result。同一验收记录重试会返回已有子单。投递记录保存在 `reworkOf.deliveredAt`，与子单是否验收无关；详情里的互相链接不改变任何工单状态。
- **acceptance 分离**：store 的 `recordAcceptance()` 接受 `{verdict: accepted|rejected, byType: user|host, by, at, basedOnRevision, note}`，按 revision 绑定。`note` 可以省略或为空，统一归为 `""`；传入非字符串会被拒绝。裁决记录后即使工单 revision 变化也保持显示。该 API **未注册为 agent 工具**；产品通路是上文的宿主 `/sam-review` 命令。命令固定写 `byType:"user"`、`by:"local-user"` 与宿主提供的 `commandId`；store API 本身仍不认证调用方，直接调用的代码可以给别的标注。注册它并不会让记录变成密码学签名，也不证明证据为真。
- **quality**：`listWorkitems()` 返回的数组带 `quality`（cwd / assignee 覆盖率、unverified / legacy / accepted / rejected 计数、未验收 done 数）；`mode_status` 输出一行质量摘要。旧数据不会被补字段。

## 自动验收影子复核（Phase 1 实验，默认关闭）

Phase 1 只跑「显式绑定 → 策略门禁 → 快照/材料 → 无工具 reviewer → 结构化影子结果」，**永不写 `acceptance`、`reviews`、投影或 UI**。没有配置策略时所有既有工单不受影响。

- **配置**：`${stateDir}/auto-accept.json`（默认 `~/.dsh/superagent-mode/auto-accept.json`），须为 0600 普通文件，不读取仓库内同名文件。文件形如 `{"version":1,"policies":{"docs":{"enabled":true,"mode":"shadow","allowPaths":["docs/**"],"criteria":[{"id":"c1","statement":"..."}],"checks":[{"id":"links","argv":["node","tools/check.mjs"],"timeoutMs":30000}],"limits":{"maxReviewerMs":120000},"reviewer":{"preset":"superagent-reviewer"}}}}`。`checks` 至少一项且是宿主拥有的 argv（`shell:false`）；`reviewer.provider`/`model` 必须成对出现，省略时继承宿主默认。digest 取自规范化策略内容，绑定后任何策略变化都会阻断本次影子。
- **open 绑定**：`workitem` 的 `open` 仅可额外传 `autoAccept:{policyId}`；只有 root 会话（非子代理、无 parent、delegationDepth=0）能绑定，且要求干净的 Git 工作区与可解析的基线 HEAD。未知字段、禁用/无效策略、非 Git、脏工作区都直接拒绝 open。子会话即使调用 `workitem` 也不能绑定。
- **执行**：`done` 返回后，协调器按 `(工单 id, revision)` 在 `auto-accept-shadow/` 0600 日志中独占 claim，先落 `pending` 再异步启动 `superagent-reviewer`（无工具 preset，只收宿主材料包；上下文不继承，输出受 `outputSchema` 二次校验）。同一 revision 至多一次 attempt，重复 `done`/重复回调/重启都不会重跑；重启时遗留的 `pending` 记为 `host_interrupted`。
- **不通过路径**：非 Git/工作区不干净/策略非法、路径越界、材料超限、空变更、`checks` 非零或超时/写文件、reviewer 超时、缺字段或 evidence 越界、复核期间快照/策略变化、root 消失/插件 dispose 都只会落影子结果（`blocked` / `cancelled` / `error` / `fail`），永远不进入 pass，也不改工单的 `done`、人工验收或展示。
- **记录**：每条记录含工单、revision、策略与材料 digest、outcome/reason、criteria 结论、耗时、reviewer 与 usage（宿主可读时）。`pass` 也只是影子观察，不代表已验收；仍需人工裁决。Phase 2 的写入与 UI 不在本次范围，必须等影子报告达到门槛并另行批准。
- **升级检查**：`superagent-reviewer` 依赖宿主的 `startActivation` / `outputSchema` / `agents.get` / preset 注入内部接口（见 `test/t0-probe/` 与 `docs/plans/2026-12-16-t0-probe-findings.md`）。宿主升级后用 T0 探针复验，失败即保持默认关闭。

## 只读开关

`SUPERAGENT_MODE_READ_ONLY=1`：所有 SAM 状态写入口（工单、关注项、规则决定、验收、归档、bootstrap 等）立即报错，`mode_status` 显示 `paused（只读）`；读路径、`verify` 与公共快照仍可用。**它只能暂停账本的写入，不能阻止宿主的 `write` / `bash` 写文件**；真只读必须靠宿主权限策略。

## 已知限制

- 状态/事件事务是单机目录锁 + 备份/恢复；多个进程可串行，跨机器不可互斥。没有 fsync 级持久性证明，也不能防止有写权限的人重写全部历史和摘要。
- 事件只记录状态迁移的 before/after 摘要，不记录规则库改写、读操作和宿主行为；旧状态没有事件级 before/after，`rules.json` 不在摘要覆盖内。
- 锁是单机本地文件系统锁；`actor.sessionId` 来自入参/宿主上下文，是记录不是身份认证。
- 这是单用户工具的写冲突保护，不是多租户授权。唯一 UI 是 SAM 工作项面板。它能通过宿主命令记录验收裁决，但不能编辑工单字段或任意账本状态；本包不注册 HTTP 路由。
- `/sam-review` 命令增加了宿主发起、由用户操作的写入通路。它的价值是本地来源记录：命令固定提供 `by:"local-user"` 和面板无法自行选择的宿主 `commandId`。这里仍没有 messageId、已认证的用户身份或签名，直接调用 `recordAcceptance()` 的代码也不会被识别。验收裁决是本地用户的声明，不是证据准确的证明。
- `authorization.verified:false` 与回执 `verification:"recorded_by_agent"` 都是刻意的诚实标识；不要把存在 quote / decisionId / commandId / acceptance 字段读成主张为真或已有受验证的人类身份签名。

## 边界（v1.0 去重）

SAM 的 patch **不再配置** `tool-result-pruner` 的 `thresholdChars / headChars / tailChars` —— 上下文治理阈值归 Resido 所有，SAM 只管模式/工单/关注项。

## 开发

```bash
npm test                         # 冒烟 + 投影/发布 + 无依赖客户端渲染测试
node test/projection.mjs         # 投影折叠、发布与可选注册
node test/client.mjs             # 面板渲染、验收提交器与命令接线
npm run verify:ui                # 7 套 CDP 审计：8 视口布局、收件箱交互、键盘/ARIA + forced-colors/prefers-contrast、滚动条、15 步状态转换表、验收离场、圆角令牌（需要 chrome-headless-shell）
npm run verify -- <stateDir>      # 只读校验事件链
npm run verify -- <stateDir> --state  # 链 + 当前状态摘要逐文件对账
npm run bootstrap -- <stateDir>   # 首次迁移/旧链补 state.checkpoint
```
