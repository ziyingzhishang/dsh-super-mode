# 超级智能体模式

**面向 DeepSeek Harness 单用户、长任务的自律账本与准入建议。** 两个 agent preset、四个治理工具、一个可验收的工作项面板、一份工作手册——都落在可读的本地文件里。

[English](README.md) · [技术手册](docs/reference.zh-CN.md) · [English reference](docs/reference.md)

## 先读三句话

- **是建议，不是门禁。** `rules_check` 只给准入建议，从不拦截宿主写入。`requested`、`authorization` 与 `verified` 都是 agent 自报；只有宿主才能在工具调用前真正拒绝权限。
- **是回执，不是验收。** `workitem done` 提交结构化主张与证据，直到有人记录裁决前都停在 `unverified`。面板通过宿主 `/sam-review` 命令发送 **接受**／**退回修改**，验收意见选填，并绑定当前 revision。它记录的是本地用户的裁决，不是密码学签名，也不证明证据内容为真。**退回修改只记录该裁决，不会自动发起返工。** 带非空意见的退回项另外提供独立 **发起返工** 按钮，经 `/sam-rework <id>` 创建一张关联的 `kind:"rework"` 工单，并把已记录的验收意见发给当前会话的 AI；它不篡改原退回单，也不把返工当成验收。验收时宿主还会捕获一份有界回执快照（本地文件哈希及不可核对原因），面板详情可查看快照与显式复核结果，也可作废当前验收；复核不改裁决，作废保留审计记录并回到待验收，`done` 状态机不变。
- **单用户本地工具。** 不是多租户授权，不是合规审计，也不防篡改。会话面板只通过这个宿主命令写入人工裁决；本包不注册 HTTP 路由。

## 一眼看懂

| 部件 | 它做什么 |
|---|---|
| preset `superagent-mode` | 手动选择的**超级智能体模式**：persona、工具面与 `core` 子插件。 |
| preset `superagent-worker` | 派工给子代理时使用的执行器 preset；不供手动选择。 |
| `rules_check` | 准入建议。`requested:true` + 用户原话 `quote` → `explicit`；没有 quote → `needs_human`；规则命中 → `record-only`；未命中或规则库损坏 → `deny`。输出恒带 `enforced:false`、`verified:false`、`selfReported:true`。 |
| `workitem` | 公开 action：`open`、`assign`、`progress`、`done`、`fail`、`list`。存储状态机是 `open → assigned → working → blocked → done \| failed`，但公开工具不能把工单设为 `blocked`，只有存量记录或旧兼容记录会携带它。`assign` / `progress` / `done` / `fail` 必须带 `expectedRevision`；`open` 要结构化 `authorization` 并返回首个 revision；`done` 要结构化证据，`fail` 要 `reason`。 |
| `attention` | 待人关注项：登记、带必填回执销账、列表。会去重、会老化，但不会自动归档。 |
| `mode_status` | 一屏健康度摘要：工单计数与焦点、质量缺口、关注项计数与老化、规则库状态、事件链与状态摘要对账、schema 版本、状态目录、paused 与路径警告。 |
| SAM 工作项面板 | 位于 `conversation.input.dock` 的折叠面板，读取 `samWorkitems` 会话投影；分开显示宿主观测证据、模型自报与独立验收。符合条件的 `done` 工单提供验收意见（选填）与 **接受**／**退回修改**，经宿主命令服务提交 `/sam-review`。带有验收意见的退回项还会显示独立的 **发起返工** 按钮，经 `/sam-rework` 创建关联返工单，并在原单与返工单的详情里互相链接。已验收工单的详情显示 R1 回执快照、最近显式复核与 **复核**／**作废** 入口（后者二次确认）；旧验收没有快照，只能作废后重新验收。 |

## 架构

![超级智能体模式组件架构图：DSH 宿主 preset、注册四个治理工具的 core 子插件、本地账本，以及可验收的 SAM 工作项面板](docs/architecture.zh-CN.svg)

bundle 用 patch 插入两个 preset：`superagent-mode` 是手动选择的模式，`superagent-worker` 是它的派工执行器。两者都挂载同一个 `superagent-mode-core` 子插件；它注册四个治理工具并注入《工作手册》。两个 preset 也都挂载 `@deepseek-ai/dsh-tool-todo`，让原生任务清单规划本轮工作，并与持久的 `workitem` 账本并存；两者都为它开启 `reminder: { enabled: true, intervalSteps: 8 }`，清单连续 8 个助手步未刷新就会在下一步前收到 `todo-reminder`。patch 还把包根激活为一个刻意无行为的 Host 插件：DSH 只扫描活动包根 Loader 条目的 `dsh.client` 元数据，这个条目让 Web 客户端能加载 `client.js`。账本是本地 JSON 文件；Web 客户端增加一个面板，验收动作调用宿主 `/sam-review` 命令。本包不注册 HTTP 路由。`bash`、`read` / `write`、`subagent` 等宿主工具仍是另一层工具面。可选 peer `@resido/dsh` 不属于这条循环。

## 一个循环，五步

![超级智能体模式运行流程：定位、查规则、开单、推进与收尾](docs/flow.zh-CN.svg)

1. **定向**——`mode_status` 先展示在途工单、待处理关注项和账本是否健康。续跑从本地账本开始，而不是从聊天记录里重拼状态。
2. **检查**——`rules_check` 留下带 `decisionId` 的准入建议。规则命中仍只到 `record-only`：可以据此开单，但在用户明确批准前不得执行。
3. **开单**——`workitem open` 记下请求与结构化授权依据；`explicit` 必须附用户原话 `quote`。
4. **推进**——`workitem progress` 记下做了什么、接下来做什么。从 `open` 后的第一次迁移起，带上当前 `expectedRevision`。
5. **收尾**——`workitem done` 提交非空摘要，以及 artifacts、checks 或 references。它表示「交来待验收」，不是「已验收」。`workitem fail` 则记录失败原因。

`workitem list` 与 `verify --state` 都在主循环之外。`list` 只读，无需 `expectedRevision`。`verify --state` 是只读 CLI 诊断，把哈希链事件与当前状态逐文件对账；它不是复核或验收步骤。下一次续跑读账本，不读聊天记录。

箭头只描述常见路径，不是强制顺序：`mode_status` 与 `rules_check` 可跳过，`open` 也可直接进入 `done` 或 `fail`。`open` 不带 `expectedRevision`，之后的 `assign` / `progress` / `done` / `fail` 带当前 revision。需要人帮忙时用 `attention`；公开工具不能设置 `blocked`。

`attention` 承载需要人行动的打断：决策、审阅、求助或批准。一次只问一个具体问题；解决后带上依据销账。工作手册要求 agent 遵守这套纪律，但不会代替宿主强制执行。

## SAM 工作项是任务面

两个 superagent preset 都挂载 `@deepseek-ai/dsh-tool-todo`，原生 Todo 与 `workitem` 并存。两者分层不同：Todo 清单规划当前这一轮，工作项是会话的持久交付面。两者均启用原生提醒（`reminder.enabled: true`、`intervalSteps: 8`，`maxReminderChars` 默认 16384）：最新清单仍有未完成项，且自上次 Todo 写入或提醒送达起已过 8 个助手步时，下一步开始前注入一条 `todo-reminder`；任意 Todo 写入或提醒送达重置计数，清空或全部完成即解除。手册第 8 条要求每个里程碑后立即整表刷新，收到提醒先对账，清单无用时以 `todos: []` 清空。清单条目不会被镜像为工单，勾选 Todo 完成也不构成 `workitem done` 或验收的证据。

面板渲染当前会话的 `samWorkitems` 投影，输入是会话事件日志，不是直接读 `workitems.json`：匹配的 `workitem` 工具调用与结果提供本会话工单；跨会话的成功修改由宿主插件记录 `plugin:super-mode/sam-workitem` 追加进 owner 会话。只显示 `sessionId` 等于 owner 会话的工单；尚未完成的调用只留在内部状态，不会进入视图。

打开工单后以舒适的阅读高度查看。列表按真实状态分成三个页签：**待处理** 先列等待人工验收的工单，再列已退回、进行中、受阻、失败和已取消的工单；**已验收** 与 **旧记录** 各有独立页签，旧记录只读、不可验收。详情分为三个页签：**摘要** 看模型的结构化自报，**证据** 看宿主观测快照，**记录** 看进度与审计信息（验收记录、修订、会话）。已有独立验收时，验收记录显示在页签上方。这些层保持分离：宿主观测证据只证明它实际检查过的内容（例如文件存在性、SHA-256 是否匹配）；未经人复核，`workitem done` 仍只表示「交来待验收」且为 `unverified`。证据徽章始终指明观测状态：有快照时为「证据已核对 N 项」，宿主未留下快照时为「尚无证据快照」，旧记录为「旧记录不可验收」。这些徽章都不是验收结论；已提交的工单在没有独立裁决前保持「待人工验收」。只有已有核对快照时才显示解释性注释。

符合条件且为 `done` 的工单，打开后可填写验收意见（选填）并选 **接受** 或 **退回修改**；决定条固定在页签内容滚动区下方，读到底仍可操作。意见可以留空：直接提交仍会记录裁决，验收记录会显示未填写验收意见。面板调用 `remote.commands.execute(sessionId, '/sam-review <id> <verdict> <revision> [note]')`。宿主命令写入带 `by:"local-user"` 与宿主提供 `commandId` 的验收记录，再刷新会话投影。没有 commandId 或命令被拒时，记录不变，面板会在原处显示错误。裁决绑定写入时的 revision，之后工单 revision 变化也不会清除已记录的裁决。这是人工宿主通路，不是 agent 工具。刷新或重开会话后账本仍是权威来源，仍需通过工具读取。

**退回修改不会自动开始返工。** 在一条带非空意见的驳回记录落账后，已退回的详情里会出现独立的 **发起返工** 按钮。它调用 `remote.commands.execute(sessionId, '/sam-rework <id>')`；意见和 revision 由宿主从账本读取，不由客户端发送。宿主命令创建一张新工单：`kind:"rework"`，`reworkOf` 记录原单 id、revision、验收时间／命令 ID 与意见，原单的 `reworkIds` 追加新单 id。原单仍为 `done`、`acceptance.verdict:"rejected"`，验收记录不会被覆盖。命令随后把验收意见作为用户消息投递给当前会话的 AI，让它按新的返工单行动。对同一次驳回重试会找到已有返工单而不是重复创建；已经投递过的返工单再次重试也不会重复唤醒 AI。验收意见为空时按钮禁用并解释原因；已经有关联返工单时，原单详情显示返工链接而不是创建按钮。原单与返工单详情互相链接，并展示形成该返工的原验收意见。若会话投影尚未刷新，按钮会保持禁用并显示等待中，避免同一操作重复创建工单。

## 自动验收影子复核（Phase 1，实验、默认关闭）

Phase 1 只做影子观察：在 root 会话 `workitem open` 显式绑定 `autoAccept:{policyId}` 后，`done` 会按宿主策略采集只读材料、运行机械 checks，并异步启动无工具的 `superagent-reviewer` 做结构化复核。结果只写入 `${stateDir}/auto-accept-shadow/` 的 0600 独立日志，**从不写人工验收、`reviews`、投影或 UI**；`done` 仍是「待人工验收」。默认 `policies:{}` 什么都不启用，仅建议在可信仓库试用。策略文件、绑定条件、失败关闭路径与升级注意事项见[技术参考](docs/reference.zh-CN.md#自动验收影子复核phase-1-实验默认关闭)。

## 看一眼

下面是**合成数据的示意渲染**，不是真实账号截图。`mode_status` 的中文效果如下；[英文版](docs/effect-mode-status.en.png)使用同一布局。中英两图都直接渲染真实 `renderSnapshot()` 产生的文本，可用 `node tools/render-mode-status.mjs` 重建；图片高度由 CDP 实测 DOM 的 `scrollHeight` 决定。

![mode_status 中文健康度摘要](docs/effect-mode-status.zh-CN.png)

`workitem done` 返回一张证据回执：摘要、证据引用与检查结果。状态停在 `unverified`，独立的验收字段保持 `null`。

![带证据、状态为 unverified 的 workitem done 回执](docs/effect-workitem-receipt.en.png)

面板由会话投影驱动，不读 `workitems.json`。列表按真实状态分栏，打开后进入统一的阅读高度详情，摘要、证据与独立验收保持分离。合成列表：[中文](docs/effect-workitem-list.zh-CN.png) · [English](docs/effect-workitem-list.en.png)。合成详情：[中文](docs/effect-workitem-dock.zh-CN.png) · [English](docs/effect-workitem-dock.en.png)。

面板的宽度与中心跟随输入区 composer 卡片。列表默认按内容自适应高度；顶部拖拽柄可用鼠标或键盘调高（方向键；Home/End；双击回到自适应），手动高度跨刷新保存，最大为会话滚动区高度的一半。点开一行后隐藏拖拽柄，阅读高度上限提升到 `min(610px, 70vh)`（700px 及以下为 `min(620px, 76vh)`）；详情在独立滚动区里，决定条固定在下方，返回列表时恢复手动高度。两个页签组都使用 roving tabindex，可用方向键 / Home / End 移动；Enter 打开一行，Esc 返回列表并把焦点放回该行。带宿主确认 `sourceEventSeq` 的验收成功会让该行原地变为**已验收**并加删除线，焦点落到下一活动行，5 秒后自动离场；悬停或键盘聚焦可暂停倒计时，恢复后只续跑剩余时间，并由 polite 的读屏区域播报。宿主尚未确认投影刷新时保留原来的顶部成功提示与回到待处理列表顶部行为。退回仍回到原行并保留列表滚动位置。「进行中」的状态图标默认旋转，系统开启“减弱动态效果”时静止。

「进行中」或「已阻塞」的记录在详情中提供**手动结束**。它通过宿主命令服务提交 `/sam-end <工单 id> [原因]`，以 `endedBy: "local-user"` 和宿主提供的命令 ID 写入终态 `cancelled`。它不像 `done` 那样需要 agent 先给出当前 revision，也不会生成验收或计为完成。点击后立即生效；若会话投影未能刷新，面板会明确提示，账本仍是权威记录。对已处于终态的工单再次结束不会改动数据。对齐观察根位于 composer 的审批 fallback 包装层之上，等待审批时该包装层被隐藏，不会让面板停在旧宽度。

面板跟随宿主主题：默认使用亮色方案，宿主设置 `body[data-ds-dark-theme]` 时，面板、详情页签、验收表单与折叠后的标题行一起切换到对应的暗色方案。标题行的折叠按钮把面板收成单行 42px，保留标题、在宽度允许时显示摘要计数，并提供展开按钮。折叠行的下边沿与展开态的面板下边沿保持同一位置：底部锚定的 composer 吸收减少的高度，折叠行随之下移，因此不会遮挡输入框。折叠态隐藏主体、拖拽柄与反馈条，但列表或详情保持挂载。折叠偏好以 `superagent-mode:sam-panel-collapsed.v1` 跨刷新保存；展开即清除偏好，同一次挂载内折叠再展开会保留当前视图与滚动位置。500px 及以下宽度不显示折叠行的计数。

面板圆角直接读取实时宿主 `--dsw-radius-*` 令牌并映射为五个语义别名：外层 dock 用 `--dsw-radius-lg`（不读取 `--dsw-radius-panel`），块与操作用 `--dsw-radius-md`，控件用 `--dsw-radius-sm`，标签用 `--dsw-radius-xs`；宿主没有圆角令牌时回退到 16/12/8/4px。展开态与折叠态共用同一组 `lg` 四角。胶囊与圆点保留 `corner-shape: round`，其余表面继承宿主的 `superellipse(1.5)`；2px 页签指示条与相邻行接缝保持原有几何。

合成数据 CDP 审计现已覆盖八套。布局审计在八个视口（1440×900、1024×768、760×900、699×900、700×900、701×900、375×812、320×720）各做 25 项检查，覆盖真实样式挂载、无横向溢出、主控件尺寸与字号、列表与详情几何、详情高度预算、详情滚到底时固定决定条仍在原位、证据与记录页签切换、选填意见、Esc 返回、折叠/展开两种箭头方向，以及产物行内「已打开」徽章且不出现面板顶部 tip。交互审计另做 64 项检查，覆盖与 composer 对齐、审批接管与冷启动 settling、拖拽/键盘/重置调高与高度持久化、详情解除列表高度上限并在返回后恢复、六档宽度的折叠底边几何、两套主题调色板与对比度、首条工单出现时的过渡、返工区的空意见禁用／只发送工单 id／成功回执与投影后的双向关联，以及 console 清洁度。无障碍审计 43 项，覆盖键盘/ARIA 与 forced-colors/prefers-contrast；滚动条审计 65 项；面板状态转换表 15 步、82 项断言；验收离场审计用真实计时做 16 项检查：原地已验收样式、指针与键盘暂停、续跑剩余时间、焦点恢复和 polite 读屏区域；验收回执审计 14 项，覆盖有快照与旧格式回执、1440px 和 390px 下展开原始 JSON 不产生横向溢出、只发送 id 的复核、需取消或确认的作废，以及直到匹配宿主投影到达前保持可见且禁用的进行中状态；圆角令牌审计 25 项，覆盖三档实时宿主 token（标准 / 硬朗 / 柔和）下列表、详情、证据与折叠态、无宿主 token 回退以及同页同节点的稳定性。见 [ui-testing.md](docs/ui-testing.md)、[ui-layout-report.json](docs/ui-layout-report.json)、[ui-workitem-dock-report.json](docs/ui-workitem-dock-report.json)、[ui-a11y-report.json](docs/ui-a11y-report.json)、[ui-acceptance-departure-report.json](docs/ui-acceptance-departure-report.json) 与 [ui-receipt-report.json](docs/ui-receipt-report.json)。

![SAM 工作项列表，待处理、已验收与旧记录分栏显示](docs/effect-workitem-list.zh-CN.png)

![展开的 SAM 工作项详情，包含摘要、证据与记录页签及固定决定条](docs/effect-workitem-dock.zh-CN.png)

图示（SVG）：[中文架构图](docs/architecture.zh-CN.svg) · [中文运行流程](docs/flow.zh-CN.svg) · [English architecture](docs/architecture.svg) · [English workflow](docs/flow.svg)。PNG 渲染：[中文架构图](docs/architecture.zh-CN.png) · [中文运行流程](docs/flow.zh-CN.png) · [English architecture](docs/architecture.png) · [English workflow](docs/flow.png)。

## 安装

从 npm 安装 `@ziyingzhishang/dsh-super-mode@1.2.0` 到 desktop profile。

1. 在 `~/.dsh/profiles/desktop/package.json` 里加入依赖并登记 bundle。保留 profile 原有的其他字段：

   ```jsonc
   {
     "dependencies": {
       "@ziyingzhishang/dsh-super-mode": "^1.2.0"
     },
     "dsh": {
       "profile": {
         "bundles": ["@ziyingzhishang/dsh-super-mode"]
       }
     }
   }
   ```

2. 在 desktop profile 目录运行 `pnpm install`，然后完全退出并重开 DSH（Cmd+Q → 重开）。
3. 新建会话，手动选择 `超级智能体模式`（mode preset）。第二个 preset `超级智能体执行器` 专供派工。

本地开发时先克隆仓库，把版本换成绝对 `link:` 路径 `"@ziyingzhishang/dsh-super-mode": "link:/absolute/path/to/dsh-super-mode"`，再运行 `pnpm install`。

`dsh.bundle.patch` 指向 `cordis.patch.yml`，插入两个 preset 和一个启用 `dsh.client` 扫描的无行为包根 Host 条目。核心读面从 `@ziyingzhishang/dsh-super-mode/core` 导出。`@resido/dsh` 是可选 peer，不安装不影响 preset 使用。`@deepseek-ai/dsh-session-store` 也是可选 peer：它声明宿主自己提供该模块的意图，让 DSH 的 linked-import 运行时解析 `appendPluginRecord` 的 bare import；缺少这个 peer 声明时验收仍会落账，但 owner 会话投影不会刷新。

## 语言与 locale

中英文在同一包里：工具描述、注入的工作手册、包元数据和文档都有两种语言。locale 的解析顺序是：

1. core 插件 `config` 中显式写的 `locale`（`"en"` 或 `"zh"`）；
2. DSH 宿主的语言偏好；
3. 操作系统 locale；
4. 英文。

`zh-*`、`en-*` 标签会归到对应语言。要在自己控制的 profile 里固定语言，**两个** preset 的 `superagent-mode-core` 子项都要设置：

```yaml
- id: superagent-mode-core
  name: '@ziyingzhishang/dsh-super-mode/core'
  config: { locale: en }
```

这里本地化的是面向 agent 的文案。落盘 JSON 的键、工具名和状态 token 是稳定合同值。

## 适用性

- 评审基线：**1 个用户、2 个 cwd、约 14.6 天磨合期、92/291 条 WI 留存、done:failed = 87:0**。这不是大样本效果证据。
- 只推荐给跨多次续跑、多步骤、有依赖和验收边的长任务。**短任务、只读任务、一次性任务是净开销**，不要为了用它而用它。
- `attention` 是 **human-action attention（待人关注项）**，与 Resido 的上下文 attention budget 不是同一个对象。
- SAM 的 workitem 不吞并 DSH todo / team task / board task；v1.2.0 不做统一账本，也不做自动镜像。
- 不支持「大范围适用」「多用户」「团队权限」「合规审计」「防篡改」的宣传。`verified:false` 的意思是本机没有宿主证明。

## 校验与开发

```bash
npm test                                             # 冒烟 + 投影/发布 + 客户端渲染测试
npm run verify:ui                                    # 7 套动态 DOM 审计：8 视口布局、收件箱/决定条交互、键盘/ARIA、滚动条、状态转换表、验收离场与圆角令牌
npm run verify -- ~/.dsh/superagent-mode            # 只读校验事件链
npm run verify -- ~/.dsh/superagent-mode --state    # 事件链 + 当前状态逐文件对账
npm run bootstrap -- ~/.dsh/superagent-mode         # 旧链的一次性迁移
```

`verify` 只读，坏链时退出码非零。先读完迁移合同再运行 `bootstrap`。完整字段、失败模式与保证边界见[技术手册](docs/reference.zh-CN.md)。

## 文档

- [中文技术参考](docs/reference.zh-CN.md) · [English technical reference](docs/reference.md)
- [中文架构图](docs/architecture.zh-CN.svg) · [中文运行流程](docs/flow.zh-CN.svg) · [English architecture diagram](docs/architecture.svg) · [English workflow](docs/flow.svg)
- [更新日志](CHANGELOG.md) · [历史缺口](HISTORY-GAPS.md) · [MIT 许可](LICENSE)
