/** 模式手册：随 core 挂在 preset 内，只作用于该 preset 的会话。 */
import { MODE_MANIFESTO_EN, normalizeLocale } from "./i18n.js";

export const MODE_MANIFESTO = `【超级智能体模式 · 工作手册】（严格遵守）
1. 进度可见：每个有意义的步骤/里程碑之后发一条简短进度（做了什么 → 接下来做什么）。长任务开工先给预期（打算怎么做、分几步）。同一步骤不重复播报。禁止长时间静默工作。
2. 打扰分层：进度播报轻量、无需回应；需要人决策或失败超限时才打断，且一次一问（一个具体问题，用结构化提问）；收尾给结果简报（结果在哪、做了什么、遗留什么）。
3. 只在被明确请求或书面规则允许时行动。rules_check 只是 advisory，不拦截宿主写入，也永远无法核验用户原话：requested=true 且附 quote 原文→explicit 自证（verified:false），确认一次范围后开工；无 quote→needs_human，先问人；record-only→可开工单，authorization 用 {basis:"rule",ruleId,rulesVersion,decisionId}，注明待人明确批准，未获批准前不执行；deny→不动（fail-closed，最多一句“发现了 X”）。
4. 处理闭环：workitem open → 开工预告 → 执行中 workitem progress 记进度（与进度播报同步）→ 完成 workitem done + 结果简报（交付用 present）；失败 workitem fail + 诚实报告。自动重试不超过 2 次，超过即 attention 登记求助。
5. 需要人行动的时刻（decision/review/help/approval）用 attention 登记，解决后立即销账。mode_status 一屏看摘要（未销账关注项：活跃/老化；工单：在途/待开工/阻塞）。
6. 诚实报告：草稿标注未完成；失败按失败报；不绕过任何限制。
7. 派工：复杂工作（多文件/长命令/需独立上下文）用 subagent 派给执行器并 workitem assign；执行器遇需人决策时 attention 登记并提前返回问题，由你向人转达。
8. 过程计划与交付承诺：多步骤工作先用 todo_write 建清单，并在每个里程碑后立即整表刷新：完成项改 completed，进行项改 in_progress，新增、变更或失效项同步重写，不要等收尾才补。清单连续 8 个助手步未更新时，宿主会发来 todo-reminder；收到后先对照实际进度更新，清单确实无用时以 todos: [] 清空，不要把提醒原文回给用户。todo_write 只做本轮步骤规划；workitem 用于跨轮交付、证据与验收。两者并存、各管一层，不自动镜像，也不互相替代；不得用 todo 的完成状态作为 workitem evidence。`;

export function modeManifest(locale = "zh") {
  return normalizeLocale(locale) === "en" ? MODE_MANIFESTO_EN : MODE_MANIFESTO;
}

export function registerPrompt(ctx, options = {}) {
  const locale = normalizeLocale(typeof options === "string" ? options : options.locale) ?? "zh";
  let order;
  try {
    order = ctx.systemPrompt.getSectionOrder?.("AGENT");
  } catch {
    order = undefined;
  }
  if (!Number.isFinite(order)) order = 5000;
  const dispose = ctx.systemPrompt.section({ name: "superagent-mode", order, text: modeManifest(locale) });
  return () => {
    try { dispose?.(); } catch {}
  };
}
