# T0 能力探针：已核实的可执行路径与 API 签名（2026-12-16，首轮）

> 状态：**只完成了环境与 API 面的核实，尚未跑通真实 activation。T0 仍为未决（未 GO）**。
> 依据：DSH 0.3.0-rc.2 安装包（app.asar 解出的 `@deepseek-ai/*` 源码）+ 一次真实 `--dump-config` 调用。

## 1. 临时 profile 可建、可 dump（已实测）

```bash
DSH_HOME=/tmp/t0probe-home ELECTRON_RUN_AS_NODE=1 \
  "/Applications/DeepSeek Harness.app/Contents/MacOS/DeepSeek Harness" \
  "/Applications/DeepSeek Harness.app/Contents/Resources/app.asar/dsh/node_modules/@deepseek-ai/dsh-desktop-host/lib/cli.js" \
  --profile t0probe --from-default-profile headless --dump-config
```

- 退出码 0。生成 `/tmp/t0probe-home/profiles/t0probe/{package.json,cordis.yml,cordis.patch.yml,pnpm-workspace.yaml}`。
- `package.json` 的 `dsh.profile.bundles` = `@deepseek-ai/dsh-base` + `@deepseek-ai/dsh-headless`；`cordis.patch.yml` 初值 `[]`。
- 没有复制 credentials；要用真实 provider 需在 `DSH_HOME` 下提供 `.credentials.yaml`（或等效 env），并在 profile patch 里重新启用 credentials 行 — 这一步未实测。
- `dsh` CLI 支持可重复的全局 `--patch <path>`（`@deepseek-ai/dsh/lib/bin-*.js` 文档串：「Repeatable single-value collector: `--patch a.yml --patch b.yml`」）。

## 2. headless 启动契约

- `dsh-headless` patch 把 `agent-preset-registry` 从 base 的 `disabled: true` 改为 `disabled: false`（`dsh-headless/cordis.patch.yml` 第 15–16 行）。**所以在 headless profile 上注册 reviewer preset 可行**。
- `dsh-headless` 的 `headless-runner`：`await ctx.get('loader')?.await()` 之后取 `agents` / `agentDefaultModel` / `sessions`，并通过 `ctx.get('appExit')` 退出；任务空字符串会 throw「a task is required」。
  → 探针方案：patch 里 `- id: headless-runner\n  disabled: true`，仍传一个占位 task 位置参数以满足 argparse，由探针插件自己 `await ctx.get('loader')?.await()` 后干活、结束时调用 `ctx.get('appExit')(code)`。
- 创建父 Agent 的调用（照抄 headless-runner 的真实用法）：

```js
const { agent } = await agents.create({
  sessionId,                 // brandString<SessionId>(`session-${randomUUID()}`)
  meta: { cwd },             // cwd 由 ctx.get('fs').resolve('.') 的 processPath 得出
  agentOptions,              // { provider, model, reasoningEffort }
  setup,                     // (agentCtx, agent) => void | Promise<void>
})
```

## 3. `startActivation` 真实签名（`@deepseek-ai/dsh-subagent/src/index.ts`）

```ts
ctx.subagents.startActivation({
  provider: 'spawn',           // 需已注册 provider；spawn 的 capabilities 含 agentPreset / outputSchema / agentOptions / depthLimit
  label: string,
  name?: string,               // 1–32 小写字母数字连字符；省略自动 agent-N
  prompt: ContentBlock[],      // 初始任务（ContentBlock 数组，不是字符串）
  parent: Agent,               // 必须是 ctx.agents.get(id) === parent 的同一个活 Agent，否则 UNAUTHORIZED
  signal: AbortSignal,         // caller 自己的取消信号
  delivery: 'caller',          // 'parent'=通知模型；'caller'=只把结果返回给调用方（探针用 caller）
  agentPreset?: 'superagent-reviewer', // 需 provider.capabilities.agentPreset 且 inheritsParentContext=false
  outputSchema?: ObjectJsonSchema,     // object-rooted，assertObjectJsonSchema 校验
  agentOptions?: AgentOptions,
  maxDepth?: number,
  cwd?: string,
  childId?: SessionId,
}) : Promise<SubagentActivation>

interface SubagentActivation {
  childId: SessionId
  name: string
  messageId?: MessageId
  result: Promise<SubagentResult>  // teardown 后 settle；capture 失败会 reject
  dispose(): Promise<void>         // 只停这一个 activation
}

interface SubagentResult {
  output: readonly ContentBlock[]
  structured?: unknown
  diagnostic?: string
  stopReason: 'completed' | 'aborted' | 'error' | 'max-tokens' | 'refusal'
}
```

- 服务里还有 `ctx.subagents.rootOf(caller)`、`capacityOf(caller)`、`namesOf(agent)`、`resolveName(...)` 可用。
- `structured_output` 工具不是 preset 给的：`@deepseek-ai/dsh-subagent/src/structured.ts` 里 `attachStructuredRuntime` / `STRUCTURED_OUTPUT_TOOL = 'structured_output'` 由宿主在 child scope 注入；**空 `plugins: []` 的 preset 理论上仍可取到它，但必须由 T0 实测确认**。

## 4. 下一步（未做，属 T0 本体）

1. 写 `t0-probe` patch：重启用 credentials 行、`llm-pi-ai` provider 配置（照 desktop 的 foohoo / deepseek-v4-flash）、注册 `t0-reviewer` preset（`@deepseek-ai/dsh-agent-preset`，`plugins: []`）、`- id: headless-runner disabled: true`、插入探针插件 entry。
2. 探针插件：loader.await → agents.create 父 Agent → 读实际工具名清单 → `startActivation`（agentPreset=t0-reviewer，outputSchema，delivery=caller）→ await result 断言 `structured` 与 usage → `appExit(0/1)`，结果写 JSON 报告。
3. 必须实测的 go/no-go 项（评估稿 §2.2 / §3.3）：
   - T0-1 实际工具清单：是否只有 `structured_output`（无 fs/bash/skill/agent-instructions 等），以及输出 schema 是否稳定满足。
   - T0-2 root turn 结束/父 agent 仍活时，`result` 可 await 到；不产生多余用户消息。
   - T0-3 取消（AbortController / dispose）与 root 归档的行为。
   - T0-4 宿主重载后 pending 的实际表现。
   - 记录耗时与 token/usage。

## 5. 未决风险

- **还没有任何一次真实 activation** —— T0 go/no-go 结论未得出；不得据此进入 Phase 1 写入链路实现。
- `DSH_HOME` 临时 profile 是否能在不复制用户整个 `~/.dsh` 的情况下解析 credentials / provider（仅 dump-config 成功，未真实跑过 provider 调用）。
- 空 preset 的「实际工具清单为空」与 structured_output 的稳定性均未验证。
- 探针落位目录未定：建议 `dsh-super-mode/test/t0-probe/`（脚本可重跑），finding 与结果记录落在 `docs/plans/2026-12-16-t0-*.md`。
