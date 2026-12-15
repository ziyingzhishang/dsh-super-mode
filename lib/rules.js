/**
 * 准入判定只是 advisory：requested 是 agent 自报，必须附 quote；命中规则也仅 record-only。
 * 每次判定落一条可引用决定记录（decisionId），但永远不声称 host 已验证或已批准。
 */
const hasText = (v) => typeof v === "string" && v.trim().length > 0;

function audited(store, base, payload) {
  let decision;
  try {
    decision = store.recordRuleDecision({ ...payload, ...base });
  } catch (e) {
    // 记录失败不能伪造 decisionId；调用方最多得到一条无凭据的 advisory。
    return { ...base, decisionRecorded: false, decisionError: String(e.message || e) };
  }
  const out = { ...base, decisionId: decision.id, decisionRecorded: true };
  if (decision.rulesVersion != null) out.rulesVersion = decision.rulesVersion;
  return out;
}

export function checkRules(store, { intent, requested, quote, ref, actor } = {}) {
  const common = { intent, requested, quote, ref, actor };
  if (requested === true) {
    if (hasText(quote)) {
      return audited(store, {
        mode: "explicit", admitted: true,
        enforced: false, verified: false, selfReported: true,
        reason: "agent 自报用户明确请求并附原文 quote；未由宿主核验，不得当成已批准。",
      }, common);
    }
    return audited(store, {
      mode: "needs_human", admitted: false,
      enforced: false, verified: false, selfReported: true,
      reason: "声称用户已请求但没有 quote 原文：请向用户确认并取得原文，不自动放行。",
    }, common);
  }

  let rules;
  try {
    rules = store.loadRules();
  } catch {
    return audited(store, {
      mode: "deny", admitted: false,
      enforced: false, verified: false, selfReported: true,
      reason: "规则库损坏，fail-closed：建议不动；本插件不拦截宿主工具。",
    }, common);
  }

  const source = rules.source ?? "file";
  const rulesVersion = String(rules.version ?? 1);
  const text = String(intent ?? "").toLowerCase();
  const hit = (rules.rules || []).find((rule) =>
    (rule.keywords || []).some((k) => text.includes(String(k).toLowerCase())),
  );
  if (hit) {
    const origin = source === "bundled" ? "内置最小规则库" : "规则库";
    return audited(store, {
      mode: "record-only", admitted: false, rule: hit.id, ruleId: hit.id, source, rulesVersion,
      enforced: false, verified: false, selfReported: true,
      reason: `命中${origin}规则 ${hit.id}（${hit.describe}）：只开 record-only 工单，等人明确批准后才执行（本插件无法验证批准）。`,
    }, { ...common, ruleId: hit.id, source, rulesVersion });
  }
  return audited(store, {
    mode: "deny", admitted: false, source, rulesVersion,
    enforced: false, verified: false, selfReported: true,
    reason: "未命中任何规则：建议不动（最多留一句“发现了 X”）；本插件不拦截宿主工具。",
  }, { ...common, source, rulesVersion });
}
