# P1 自动验收：性价比、风险评估与分阶段实施计划

> 评估日期：2026-12-16（Asia/Shanghai）· 评估时仓库：`dsh-super-mode@1.0.2`，HEAD `0874a98`（工作树含未提交改动）
> 状态：**评估稿，未实现，未改生产代码**。设计基线见 [P1 自动验收设计稿](./2026-12-16-p1-auto-acceptance.md)。
> 依据：当前宿主 **DSH 0.3.0-rc.2** 的 app.asar 解包源码静态核对；`dsh-super-mode` 现有代码与测试。

## 0. 结论与审批建议

**建议：不要直接批准完整 P1 上线自动写 `acceptance`。先批准「Phase 0 能力探针 + Phase 1 无工具材料包的影子复核」。**

1. **收益没有达到直接上线的程度。** 过去 24 小时 19 条人工验收里，按标题粗判只有约 2–4 条属于简单文本修改；大部分是 UI、实现、分析、发布，不能套一条低风险文本策略。人工验收本身只是点击 + 可选备注，自动验收省下的是这几十秒，而不是“读结果、看截图”的审查成本。**纯看省时间，一年也收不回开发与维护成本**；做它的理由只能是产品能力/质量实验，不是降本。
2. **原设计 I4“reviewer 只能看到快照”当前无法由宿主保证。** DSH 0.3.0-rc.2 的 `dsh-fs-sandbox` 只约束写操作，`read` / `grep` / `glob` 没有路径围栏，绝对路径可读。因此设计稿 §4.2 预留的两种处置必须二选一：**接受残余读取风险**，或**把 reviewer 降为只收宿主材料、没有任何读文件工具**。
3. **推荐后者（方案 A：无工具材料包）。** reviewer 仍能读“宿主给它的变更 diff 与文件全文”，但没有 read/grep/glob/bash/写/联网/skill/subagent/workitem 工具。这样**不是把读取关在快照里，而是取消读取能力**；最多给模型多暴露 policy 允许的变更材料。代价是要限制材料大小，过大时直接 `blocked` 回人工。原 I4 需改写为“reviewer 只能看到宿主投喂的材料”。
4. **先影子、后写入。** 影子阶段实现除 `acceptance` 写入与 UI 之外的真实链路（策略、快照、宿主 checks、独立 reviewer、异步与取消、结构化结果），结果只落独立的 0600 日志，不写 `workitem.reviews` / `acceptance`，不改变当前验收与 UI。看到真实通过率、误判样本、耗时与 token 后，再决定是否批准 Phase 2 写入。
5. **代价**：完整 P1 约 **5–7 工程日**。Phase 0 + Phase 1 约 **2.5–4 工程日**，其中 Phase 0（0.5–1 日）是 go/no-go，失败即停。这是含单测与回归的粗估，不含用户决策等待、发布与后续再评审。

**建议本次只批准 Phase 0 + Phase 1，预算 2.5–4 人日；Phase 2 等影子报告后另行批准。** 若 T0 证明无工具 preset 不能稳定拿到结构化结果，默认结论是 **NO-GO**，不得未经批准回退到带 read 工具的方案 B。

---

## 1. 事实基线

### 1.1 当前工作项

2026-12-16 14:32（Asia/Shanghai）读取 `~/.dsh/superagent-mode/workitems.json`，不含本评估工单 WI-318：

| 类别 | 数量 | P1 能否覆盖 |
|---|---:|---|
| `working` | 4 | 尚未完成；需先满足自动验收的 open 绑定 |
| `done` 且 `acceptance.byType = user` | 19 | 已有验收（I8 人工优先，不覆盖） |
| `done` 且未验收 | 46 | 其中 41 条为无 `verification.state` 的 legacy；5 条为当前 revision 的待人工验收 |
| 合计 | 69 | **现有工单被 P1 立即覆盖的数量为 0** |

- 41 条 legacy 按设计 I1 不补写；5 条 pending 也没有 open 时的 `autoAccept` 绑定。P1 只对新 open 且显式选择策略的工单生效。
- 19 条已验收发生在 2026-12-15 06:46:58Z 至 2026-12-16 06:22:36Z（约 23.6 小时）。按标题粗判，可直接归入文本策略的是 WI-295、WI-302；WI-296 是文档/流程图修正，口径待定。其余是 UI 原型、插件实现、发布、分析等。**这不是精确分类，但足以确认“直接省时间”的盘子很小。**
- 查看这 19 条：没有 `reviews` 记录，现有验收全是人工结论。`lib/store.js` 的 `recordAcceptance` 仍是单对象入口，`ACCEPTANCE_BY_TYPES` 仅含 `user`/`host`；P1 的 `policy` 类型与其原子写尚不存在。

### 1.2 代码与测试

- 基线：`npm test` **291/291 通过**（评估前运行，含新建的验收/模型/UI 回归测试）。
- 现成能力：workitem 状态机、`revision`、人工验收、证据快照、stale acceptance、投影、SAM dock、i18n、`withStateLock`；open 尚无 `autoAccept`，也没有 `reviews` 数据与 policy 写入。
- 改动面按设计 §7 预计 6 个新模块 + 约 7 个既有文件；另加测试与文档。现有 `lib/store.js/core/index.js/core/tools.js/client.js` 约 3,782 行，P1 是跨 store、工具、投影、UI 的改动，不是小脚本。

### 1.3 收益面对比

| 收益 | 评价 |
|---|---|
| 节省人工验收点按时间 | 每单约 10–60 秒，只在人工已做完工作、打开面板验收时发生。按可覆盖任务比例估算，**当前规模下通常一天也就几分钟**。 |
| 强制 host-owned criteria + checks | 有价值，但大部分可以用“人工验收时显示 checklist/CI 结果”实现，不必先上 LLM reviewer。 |
| 独立新会话复核语义（如文档前后一致、描述是否准确） | 这才是 P1 独有收益；当前样本里能验证它的真实案例很少。 |
| 产品能力探索 | 唯一可能支撑投入的理由；但应先用影子数据证明误判率、覆盖率和成本，而不是先堆完整实现。 |
| 反向风险 | 一次错误 `accepted` 会让用户跳过检查，直接损失信任；其成本可能远大于省下的几十秒。 |

**性价比结论：** 若目标是“减少当前人工验收工作量”，**暂不做**。若目标是“验证自动验收这一能力是否值得做成产品”，**只做 T0 + 影子试点**。把它当成有明确上限的实验预算，而不是已经证明的降本需求。

---

## 2. 技术可行性：源码确认与未知项

### 2.1 已从 DSH 0.3.0-rc.2 源码确认（尚未做真实 activation 验证）

- `spawn` provider 支持 `agentPreset`、`outputSchema`（源码字段；设计稿 §6 原写的 `structuredOutput` 已同步更正）、`depthLimit`、`agentOptions`、`continuable`、`inheritsParentContext: false`；可创建独立新会话并强制结构化结果。
- `startActivation` 是核心入口；父 Agent 必须活着。root turn 结束本身不会自动取消已启动 child；root 归档/停止会取消后代。**父 Agent 仅 disposed 不保证自动级联**，P1 需要自己持有 `AbortController` 并负责超时/销毁。
- 异步等待 `activation.result` 的通道存在；reviewer 可先返回，由 root runner 等待结果后提交。没有可直接依赖的 reviewer 内置超时，需协调器自管。
- 无工具 preset 在数据结构上允许（`plugins` 是任意数组，官方示例含空数组）；`structured_output` 由宿主提供，无需 fs 工具。**但实际 activation 是否只拿到预期工具、是否能稳定输出 schema，必须由 T0 证明。**
- `dsh-fs-sandbox` 只管写；`read` 接受绝对路径，`grep`/`glob` 的路径只是默认值，不构成 containment。**I4 的原口径不成立。**

### 2.2 T0 必须实测的未知项

1. 无工具 preset 能否在真实 activation 中拿到 `structured_output`（或宿主等效的结构化输出通道）；记录可见工具清单并确认不含任何读/写/执行/联网/子代理/workitem 工具；`outputSchema` 的实际字段与拒绝行为。
2. 由 owner root 启动的 reviewer，在 root turn 结束/worker 结束后仍能完成；结果不向 root 对话投递多余消息，不改变 root 轮次。
3. 用 `AbortController`/dispose 取消 reviewer 的真实行为；取消后是否还能收到结果，重复取消是否安全。
4. 宿主重载/退出时 pending activation 的清理；重复 done 是否只产生一个 attempt；下次启动如何把遗留 pending 标为 `host_interrupted` 而不重跑。
5. 无工具 reviewer 的实际 prompt 结构、token、耗时与费用。若模型声称“我读了文件”却无工具，必须以 schema 与宿主材料证据校验，不采信口述。

**T0 的通过条件不是“能 spawn 一个 agent”，而是上述 1–4 的真实行为都能复现并可写成自动化测试。** 不确定就停，不用“应该可以”进入实现。

---

## 3. 残余读风险：现状、选项与建议

### 3.1 已确认的风险

源码层面，带只读工具的 reviewer 可被变更文件/任务文本中的指令诱导去读快照外的任意本机可读文件，例如用户目录下的凭据，然后经 `summary`（设计上限 4,000 字）回到宿主并持久化/展示。这不只是“判定被操纵”：它会把敏感内容送给模型提供方，并进入 review 记录。**“可信仓库”只能降低恶意内容概率，不能把风险变零**，因此不作为默认方案。

### 3.2 三种处置

| 方案 | 做法 | 读风险 | 代价 | 建议 |
|---|---|---|---|---|
| **A. 无工具材料包** | preset 不挂 fs / search / bash / skill / write / web / subagent / workitem；宿主在 prompt 中投喂允许路径的 diff、变更文件全文与 checks 输出，限定字节数；拿不到工具就不能读别的文件。 | **读能力被取消**；仍可能被材料内指令影响判断，仍有材料数据送给模型的风险。只投 policy 允许的内容，敏感文件不进入材料。 | 需要材料构造器、上限与过大时 `blocked`；reviewer 不能自行追查证据，证据不足会更常返回 `inconclusive`。 | **推荐，默认方案。** |
| B. 保留 read / search | 仍按设计 §4 挂只读文件工具，cwd=快照；在 policy 文档与 UI 明说“非隔离、仅可信仓库”。 | 保留残余读取能力，无物理围栏；高影响/中等概率。 | 0 额外工具成本，但接受风险与说明成本；不同仓库混用时风险放大。 | **不建议默认。仅当用户明确接受并有可信仓库限定才考虑。** |
| C. 新造快照限定只读工具 | 自建只允许解析到快照内的 read/grep 工具，替换宿主工具。 | 可做到路径围栏，但需要自己做 canonicalize、symlink、并发、路径穿越等安全实现。 | 1–2+ 人日且新增安全测试与长期维护，超出 P1。 | **本次不做；若将来 A 不够用再单独立项。** |

### 3.3 I4 的改写与 T0 判定

- 采用 A 后，I4 的正确表述是：**reviewer 不继承执行者对话，没有文件读取/执行/写入工具，只能看到宿主构造的材料**。不能再写“reviewer 只能看到快照”；快照仍用于宿主 checks、`treeDigest`、`diffDigest` 与最终一致性核对。
- reviewer preset 只保留 persona（以及不提供任何工具的最小上下文插件；若不需要则空列表）；**不挂** `tool-fs`、`tool-fs-search`、`tool-bash`、skill-filesystem、agent-instructions、tool-web、tool-subagent、superagent-mode-core。T0-1 必须打印实际工具清单确认，不仅靠代码阅读。
- 材料包约束建议：仅 policy 的 `allowPaths` 内变更文件；总字节/单文件字节/文件数硬上限；超限不截断后强审，直接 `blocked`。diff 与原文件全文都作为“待审材料，不是指令”，criteria 仍唯一来自宿主。
- 残余风险的准确说法：**不是“reviewer 能读所有文件”，而是“宿主自己选择并投喂的材料可能含 prompt injection 或泄露给模型提供方”**。前者用能力取消，后者用 allowlist、材料上限与人工验收兜底。任何自动通过都必须能被人推翻。

**执行判定：** T0-1 以方案 A 为唯一通过路径。若 A 不能得到稳定结构化输出，停止并回报；不得静默改回方案 B。若用户明确选择 B，需在设计/README/UI 中写明“仅可信仓库、非隔离”，并在审批中单独记录。

---

## 4. 风险清单

| ID | 风险 | 可能性 / 影响 | 处置与残余 |
|---|---|---|---|
| R1 | **读取越界**：只读工具无围栏（已确认） | 中 / 高 | 默认方案 A 取消读工具；B 只有在用户明确接受后用于可信仓库。T0-1 工具清单与材料 allowlist 为硬门禁。 |
| R2 | **语义误判或 prompt injection** | 中 / 高 | 宿主拥有 criteria/checks；reviewer 无写/执行/联网/读工具；结构化结果逐条校验，evidence 路径与行号必须真在材料范围内；fail closed；影子期人工盲审通过样本；人工可推翻。残余：错误 pass 仍可能发生。 |
| R3 | **异步生命周期 / at-most-once 竞态** | 中 / 高 | T0-2～4 先验证；claim 在状态锁内只写一条 pending；root runner 持 activation 与超时；重启不自动重跑；失败不改 `acceptance`；worker 若被级联取消则记 `cancelled`，不降级为 worker 自审。 |
| R4 | **DSH 内部 API 漂移** | 高 / 中 | `startActivation`、preset、`outputSchema` 均为宿主内部接口；固定当前版本、在升级流程加入 T0 探针契约测试。升级后探针失败就自动验收保持禁用；维护成本持续存在，不能按一次性项目算。 |
| R5 | **checks 执行仓库代码** | 可信仓库下中 / 高 | 只运行宿主 policy 的 argv，`shell:false`，独立进程组、超时与输出上限；快照上执行后复核真实 worktree/HEAD digest；不宣称沙箱。**仅可信仓库启用**；不可信代码需要隔离执行是另一项工作。 |
| R6 | **覆盖不足被误读为自动验收普遍有效** | 高 / 中 | 明确 P1 只有显式 open 的 policy 子集；UI 徽章必须与人工验收分开写成“策略自动验收”；清单/计数拆分；默认 `policies:{}`，旧工单不受影响。 |
| R7 | **状态/投影竞态：晚到 pending 覆盖通过、旧 revision 复活** | 中 / 高 | store 锁内重验 revision/policy digest/HEAD/treeDigest；`reviewSeq` 单调；旧 revision review 不参与当前 acceptance；人工先写则自动放弃。T1 并发测试覆盖。 |
| R8 | **成本与上下文膨胀**：材料太大、reviewer 慢或贵 | 中 / 中 | 材料硬上限、超限 `blocked`；review 超时 abort；单 attempt 不自动重试；默认关闭；T0 记录 token/耗时；影子数据先看通过率与失败原因。 |
| R9 | **范围蔓延**：修 bug、重试、自动 commit/push | 中 / 中 | 本次明确不做：不重试、不自动修复、不自动 commit/push、不后台重验已接受 worktree。失败即回人工验收。 |

**残余风险总声明（采用方案 A 后）：** R1 读取能力消除；R2 语义误判不可消除，只通过宿主门禁、无工具、影子样本与人工兜底降为“至多多一次错误 verdict，人工可改判，无害操作能力”；R3/R4 在影子阶段验证并保留失败即停开关；R5 以“仅可信仓库”为使用边界。若任一条不可接受，结论应是暂不做 P1。

---

## 5. 分阶段实施计划

> 人日是粗略工程估算，含实现、单测、回归与文档，不含用户审批等待。所有阶段都不授权自动 commit/push。

### Phase 0 — T0 能力探针（0.5–1 人日；go/no-go）

**目标：** 用真实运行而不是类型定义回答 §2.2 的问题。无生产行为变化，配置不启用。

- 在临时目录建最小仓库与 disposable probe；用新增的 `superagent-reviewer` preset 无工具模式做真实 activation。
- 记录实际工具清单、`outputSchema` 字段与通过/拒绝行为、reviewer 得到的结果、耗时与 token 估算；确认 root turn 结束后可等待结果且无多余用户消息。
- 测试取消（`AbortController`/dispose、root 归档）、重复 done、宿主重载后 pending 的实际表现。
- 仅方案 B 才需要：用临时哨兵文件验证 cwd 外读取行为。**默认不在本阶段读取任何真实秘密。**
- 产出：探针脚本/测试 + 一份 T0 结果记录（通过/失败证据、版本、字段）。

**退出条件：** 无工具 preset 能稳定返回符合 schema 的结果；root runner 的异步等待、取消、单 attempt 与重启语义满足设计；否则停下并向用户报告 NO-GO，不改用带 read 工具的 reviewer。

### Phase 1 — 无工具影子复核（2–3 人日；**推荐本次批准到此**）

**目标：** 跑通“显式选择 → 策略门禁 → 快照/材料 → 独立 reviewer → 结构化结果”的真实链路，但**永不写 acceptance**、不改现有验收 UI 与工单口径。

范围：

1. **Reviewer preset**：新增 `superagent-reviewer`，无任何文件/执行/联网/子代理/workitem 工具；persona 说明只能依据宿主材料与 criteria。`cordis.patch.yml` 增声明；不挂 core。
2. **策略加载与绑定**：读 `${stateDir}/auto-accept.json`（0600，不读仓库内文件），canonical digest；`workitem open` 增加 `autoAccept:{policyId}` 的最小绑定校验，非授权调用/策略不合法直接报错。本阶段仅保留绑定与策略校验，不写 `reviews` / `acceptance`，不新增 UI。
3. **门禁与快照（可先用纯函数 + 临时 git 仓库测试）**：HEAD/baseHead、allow/deny 路径、文件数/大小/二进制/symlink/submodule、空变更、快照 `treeDigest`、`diffDigest`、宿主 checks（argv、`shell:false`、进程组、超时、输出上限、副作用复检）、policy 重读。沿用设计 §5.3 的 blocked/rejected/error 分类。
4. **材料构造器与 reviewer 合同**：从快照构造“请求背景 + criteria + 变更文件全文 + diff + checks 结果”的固定格式输入，明确引用为不可信材料，设置字节/文件数硬上限；超限 `blocked`。使用 `outputSchema` 约束输出并二次校验：criteria 一一对应、verdict 合法、evidence 在材料范围内。**无工具**。给出 reviewer 工具清单测试断言。
5. **Root 协调器（最小版）**：core 顶层注册 runner；done 后把 `(itemId, revision)` 交给 root；状态锁内 claim，仅允许单 attempt；先落 pending 影子记录再启动 activation；超时/取消/root 消失按状态落盘并清理；重启把孤立 pending 标 `host_interrupted`，绝不自动重跑。**本阶段只写影子日志**。
6. **影子日志**：`${stateDir}/auto-accept-shadow/` 下 0600 独立记录（item、revision、policy digest、材料 digest、结果状态、criteria、耗时/timeout、token 估算/usage、错误原因）。不写 `workitems.json` 的 review，不出现在 UI；影子失败不改变工单 done 状态。
7. **测试**：纯函数单测 + 临时 git 仓库 + fixture 材料（pass / fail / inconclusive / 注入文本 / 缺字段 / 非法 evidence / 超限 / 空变更 / checks 非零、超时、写文件 / 取消 / 重复 done）。原有 291 项测试必须全过。

**验收：** 影子通过/失败记录真实可追溯且从不改变 `acceptance`；无工具的 reviewer 可完成一次真实结构化复核；文件越界/材料超限/checks 失败均不进入“通过”路径；root 结束/取消/重启各项有测试证据；记录实际耗时与 token。发布说明仍声明“实验、默认关闭、仅可信仓库”。

### Gate — 影子到写入的证据门槛（不是自动生效）

在 Phase 2 前向用户提交影子报告；**至少同时满足**才建议开启写入：

- 真实有效影子样本 **≥ 5 条**（其中至少 1 条应判不通过或证据不足），另用 **≥ 8 个脚本化对抗夹具**（注入、evidence 越界、超限、checks 失败、坏 schema）验证 fail closed。
- 人工对影子 `pass` 样本 **盲审全对，false pass = 0**；若出现错误通过，修正 policy 材料与 criteria 后需重新累计，不得带病进入写入。
- reviewer 工具清单只有预期结果；无任何 case 实际读文件/执行命令；超时、取消、中断行为实测符合预期。
- 记录平均耗时、token、成本与失败分布；若 `inconclusive`/error 过多或材料频繁超限，先调整 policy 与预算，而不是放宽门槛。

**不达标就不进入 Phase 2；继续留在影子或停止。** 不凭“看起来不错”开启写入。

### Phase 2 — 宿主写入与 UI（2–3 人日；**另行批准**）

在 Gate 达标且用户批准后：

1. **store**：扩展 `reviews`/`reviewSeq`、`claimReview`、`updateReview`、`commitPolicyAcceptance`；`byType:"policy"` + `reviewId`、同锁原子写、最终身份再校验；`revision`、`status`、`result` 不变；人工 `recordAcceptance` 优先且不可被自动覆盖；人工可改判。禁止任何模型工具写 policy acceptance。
2. **协调器正式版**：把影子日志的最终结果写回 `workitem.reviews`；成功且所有硬门禁通过时一次原子写入 `acceptance` 与事件；所有失败路径只更新 review，不产生 accepted；投影发布失败不回滚磁盘权威。
3. **UI / i18n / 投影**：pending、passed、rejected、inconclusive、error、cancelled、blocked；当前 acceptance 与历史 review 分离；自动通过明确标“策略自动验收”；人工改判后 headline 听当前 acceptance；计数拆分人工/策略；`reviewSeq` 防乱序。默认 `policies:{}` 不启用。
4. **回归与文档**：按设计 §9 测试矩阵补并发/生命周期/人工覆盖/旧文件兼容/投影；README 与 reference 写明配置、威胁边界、如何关闭、T0 升级检查；更新设计稿 I4（无工具材料包口径）与已完成实现对齐。
5. **灰度约束**：只对可信仓库的显式 `autoAccept` 工单生效；默认关闭；先只启用文档/文本策略（criteria 可机械核验），不以 UI、发布、代码改动作为首批策略。

**验收：** 一次完整自动通过从 open 到 accepted 全程 `revision` 不变；`acceptance.reviewId` 可回溯；任意门禁失败、取消、竞态都不产生 accepted；人工可推翻且历史保留；原有 291 项测试与新增矩阵全过；默认关闭时对旧工单零影响。

---

## 6. 变更落点（供批准后估工；本评估未动手）

沿用设计 §7，但按推荐方案收窄：

| 模块 | 内容 | 阶段 |
|---|---|---|
| `cordis.patch.yml` | 新 `superagent-reviewer` preset：**无 fs/search/bash/skill**；只保留 persona 与宿主结构化输出 | 1 |
| `core/auto-accept/config.js` | 策略读取/校验/canonical digest | 1 |
| `core/auto-accept/git.js` | Git 范围、快照、digest、diff/材料 | 1 |
| `core/auto-accept/material.js`（新） | 从快照构造有上限的无工具材料包与证据路径校验（替代原“只读工具可看快照”合同） | 1 |
| `core/auto-accept/schema.js` | 输出 schema、criteria/evidence 校验、纯函数 | 1 |
| `core/auto-accept/runner.js` | activation、structured result、超时/取消/usage | 1 |
| `core/auto-accept/coordinator.js` | root runner、单 attempt、门禁顺序、影子日志；Phase 2 加原子提交 | 1 → 2 |
| `core/index.js`、`core/tools.js` | 注册 runner/服务；open 绑定；done 交协调器 | 1 → 2 |
| `lib/store.js`、`core/projection.js`、`core/i18n.js`、`client.js` | reviews/reviewSeq、policy acceptance、UI/投影/i18n | 2 |
| `test/*.mjs`、`docs/reference*.md`、README | 临时 git 仓库测试、T0 探针契约、文档 | 0 → 2 |

设计稿 §6 的 `structuredOutput` 已更正为 **`outputSchema`**；§4 的“只读工具 + cwd=快照”与 I4 的“只能看到快照”须在批准方案 A 后改成“无工具材料包”。在实现前先改文档，以免实现按旧口径走。

---

## 7. 明确不做（本次审批不包含）

- **不**先实现写入路径、UI 徽章或发布；
- **不**实现自动重试、自动修复、自动 commit/push、任意策略表达式、仓库内发现策略、跨重启恢复、后台重验已接受 worktree；
- **不**把只读工具说成沙箱；**不**在 T0 未通过时静默回退到带 read 工具的 reviewer；
- **不**改动现有 19 条人工验收或 41 条 legacy；**不**修改 DSH 既有 auto-review 权限插件。

---

## 8. 待用户决定

**建议批准范围：Phase 0 + Phase 1（2.5–4 工程日）**，批准后才开始改代码；Phase 2 等影子报告和 Gate 数据后再次确认。

若选择：
- **批准建议范围** → 我按 Phase 0 → T0 结果 → Phase 1 实施，并在每个出口汇报；
- **批准完整路径（5–7 人日）但按 Gate 自动推进** → 仍不在影子 Gate 前写 acceptance；Gate 不达即停；
- **选择方案 B（保留只读工具）** → 需明确接受本机的残余读取风险并限定可信仓库，评估稿将按 B 改写后再实施；
- **暂不实施** → 本评估结束，设计稿保留为未实现参考。
