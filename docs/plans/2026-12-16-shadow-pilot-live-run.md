# Phase 1 重启后真实影子复核 pilot（2026-12-16）

> 隔离验证：临时 Git 仓库 + 独立 `stateDir`，不读写用户生产 `~/.dsh/superagent-mode`，不写任何验收。报告见 [shadow-pilot-report.json](shadow-pilot-report.json)；重启后复测见 [shadow-pilot-report-post-restart.json](shadow-pilot-report-post-restart.json)。

## 环境

- 宿主：DSH 0.3.0-rc.2，headless runtime 真实 `agents` / `subagents` 服务与本地插件代码。
- reviewer：生产 preset `superagent-reviewer`（仅 persona，无工具），真实模型 `foohoo/deepseek-v4-flash`。
- 重启后配置镜像确认 `superagent-reviewer-preset` 位于生效配置中（order 82，仅挂 `@deepseek-ai/dsh-persona`）。
- 工单：`WI-1`，root 会话 `open` 时显式传 `autoAccept:{policyId:"pilot"}`；基线干净，`README.md` 修改在绑定之后完成。
- policy：`allowPaths:["README.md"]`；criterion `c1`: README contains a note that the shadow pilot is complete；宿主 check `note-present` 为真实 `node -e` argv、`shell:false`。

## 结果

- `open`、`done` 工具处理器均返回 `ok:true`；done 后 revision 3，`status:"done"`。
- 影子记录恰 1 条：`outcome:"pass"`，耗时 2327 ms（reviewer 2136 ms）。
- 宿主 check：`ok:true`，exitCode 0，20 ms；reviewer 结构化输出经二次校验通过，criterion `c1` 为 pass。
- `usage`：inputTokens 4399，outputTokens 315，totalTokens 10602，cacheReadTokens 5888，steps 1。
- 工单复核后：`acceptance:null`，`reviews:null`，无 acceptance 文件；未发生第二次 activation。
- 记录含 `materialSha256`、policy digest、reviewer childId、prompt digest 与 verified 漂移标记。

## 发现与修复

首轮真实运行通过，但 usage 为 `null`：reviewer 完成后子会话立刻从 `agents.get()` 移除，等 result 回来再读已晚。修复为 coordinator 在 `startActivation` 返回后立即捕获 live child session 引用，结果回来后从该引用读 usage；补了“完成后子会话被移除仍能汇总 usage”的回归测试。修复后第二轮真实运行 7/7 检查为 true。

说明：本轮验证使用隔离 headless runtime 中运行的生产组件 + 真实 reviewer 模型，不是当前 GUI 会话内直接发起的一次人工操作。

## 重启后复测

宿主重启后（桌面 host PID 77932；团队 sidecar 启动时间 15:51:15）使用同一磁盘代码与同一隔离 pilot 再跑一轮：

- 仍只产生 1 条影子记录，`outcome:"pass"`，总耗时 2250 ms（reviewer 2085 ms）。
- `usage` 再次捕获：inputTokens 4401，outputTokens 444，totalTokens 10733，cacheReadTokens 5888，steps 1（均为嵌套字段）。
- 7/7 检查为 true：`singleRecord`、`reviewerRan`、`reviewValidated`、`reviewerUsageCaptured`、`workitemStillUnaccepted`、`noGeneratedAcceptanceFile`、`doneRevisionBound`。
- 工单仍为 `status:"done"`、`revision:3`、`acceptance:null`；生产目录下没有 `auto-accept*` 状态文件。

说明：这是重启后用隔离 headless runtime 对同一生产组件与真实 reviewer 的复测，不是对运行中 GUI 进程内存的直接 introspection；桌面宿主已按新的磁盘代码重新启动。
