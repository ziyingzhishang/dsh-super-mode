# Changelog

## Unreleased — v1.0.2 Phase2（2026-12-15）

### 写入合同：done / fail / clear
- `done` 必须提交结构化 `result`：非空 `summary`，以及至少一个 `artifacts[]`（路径引用的存在性会核对，可选 sha256 比对）、`checks[]`（command + exitCode + evidence）或 `references[]`。空 result / 无 evidence 报错且不写入（关闭 F-TRACE-4、F-CTRL-4）。
- `done` 必须有 `cwd`（优先取入参，其次 exec scope；拿不到就拒绝，不编造）；`assign` 必须带 `assignee`（关闭 F-TRACE-5 的新写入部分，旧数据只标缺口）。
- `fail` 必须带 `reason`，只写 `reason` 字段、不再写入 `result`（关闭 F-CTRL-4）。
- `workitem.done` 只表示「已提交、待验收」：结果带 `version:2` 与视图中 `verification.state:"unverified"`，不会自动变成 accepted（关闭 F-TRACE-8、F-HUM-1 的完成自证部分）。
- 新增 store 层 `recordAcceptance()`（`verdict: accepted|rejected`、`byType: user|host`、`by`、`at`、`basedOnRevision`、`note`），与 `done` 分离、按 revision 绑定；revision 变化后视图为 `stale-acceptance`。**未注册为 agent 工具**，当前没有宿主确认通路；`byType` 仍是调用方标注，不是身份认证。因此 agent 实际可走流程里的 done 一律停在 `unverified`。
- `attention.clear` 现在必须带 `outcome`（decided|approved|rejected|verified|answered|obsolete）、`note`、`by`；时间 `at` 缺省取当前时间。`source` 缺省 `agent-report`，`user-message|host-confirm` 必须带非空 `quote`。回执固定标 `verification:"recorded_by_agent"`，不冒充用户确认（关闭 F-TRACE-7、F-CTRL-6、F-HUM-2）。
- 旧 done（字符串 result / 无 version）与旧销账（无完整回执）只在**视图层**显示 `legacy-unverified`，不补写磁盘；旧数据不会被自动验收。新 `workitems.json` 每次 done 保存证据核对结果与 `checkedAt`（关闭 F-TRACE-7/8 的旧数据部分）。
- `listWorkitems()` 返回数组上的 `quality` 计数（cwd 覆盖率、assignee 覆盖率、unverified/legacy/accepted/stale 数、未验收 done 数），`mode_status` 增加一行质量摘要；`snapshot().workitems.quality` 同源（cwd 与 assignee 覆盖为 F-TRACE-5 的度量）。
- **未关闭（按计划留待后续）**：authorization 结构（F-TRACE-3 / F-HUM-5 等）不属于本步；acceptance 的「证明来自用户/宿主」需要宿主通路，本步不宣称已具备。

### 测试
- `test/smoke.mjs` 新增 Phase2 写入合同用例：空 done / 无 evidence / 无 cwd 拒绝且不改 revision、结构化回执与哈希核对、fail 必填 reason 且不能写 result、assign 缺 assignee 拒绝、acceptance 只能 `user|host` 且 stale 可识别、clear 缺字段拒绝与 at/source/quote 持久化、旧记录只读 `legacy-unverified` 与 quality 统计。`npm test` 全绿。

## Unreleased — v1.0.2 Phase1（2026-12-15）

### Phase0：先停掉静默吞数据
- 停用 `snapshot()` 的自动 stale 归档；`attention` 默认列表恢复包含 >72h 未销账项（仍标 `aging`，`mode_status` 单列 `stale` 计数并给出折叠 IDs）。旧 `stale-archive` 不会被自动复活；后续需人工逐条确认（关闭 F-HUM-3 / F-HUM-4 的默认隐藏部分）。
- 读写路径均无自动归档副作用；`archiveStaleAttention()` 保留为显式管理 API。

### Phase1：events.jsonl 哈希链 + 写锁 + revision
- 新增 `lib/eventlog.js`：`events.jsonl` 追加式事件，canonical JSON + SHA-256 + `prevHash` 链；内容篡改、删行、插入重复行、重排都能 `verify` 并报第一条损坏的物理行号（F-TRACE-2 / F-CTRL-8）。
- 新增 `.state.lock` 目录锁：`seq` 分配、状态写入、事件追加跨进程串行；两进程并发 40 写的测试无丢失、无重复 seq（F-CTRL-7）。
- `workitem.revision` 每次迁移 +1；`workitem` 工具的 assign/progress/done/fail 必填 `expectedRevision`，过期或缺失时拒绝且不改数据（F-CTRL-7）。这是写冲突保护，不是身份授权。
- 新增 `bootstrapBaseline()` / `npm run bootstrap`：把旧 `workitems.json` / `attention.json` 的 SHA-256、seq、count 写成第一条 baseline 事件，幂等、不补造旧工单（F-TRACE-1）。
- 新增 `npm run verify` 与 `mode_status` 事件链摘要：`verify ok` / 坏行 `verify fail` / `missing`；坏链时拒绝继续写（fail-closed）。
- 新增 `HISTORY-GAPS.md`：承认 WI-1..199 共 199 条永久缺失，旧数据无事件级 before/after。
- README 写明验证边界：无外部锚点时是可被重算的有限 tamper-evident，不宣称防篡改；并记录状态与事件分两步写在崩溃/IO 错误下可能出现的间隙。

### 测试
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
