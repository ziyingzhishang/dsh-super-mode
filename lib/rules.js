/** 准入判定：明确请求直接放行；主动工作必须命中书面规则，否则 record-only 或 deny；规则库异常 fail-closed。 */
export function checkRules(store, { intent, requested } = {}) {
  if (requested === true) {
    // 不用 null 占位：DSH 的 output schema 只认标量 type，null 会触发 "must be a string"。无值就不出这个键。
    return { mode: "explicit", admitted: true, reason: "明确请求直达智能体，准入通过。" };
  }
  let rules;
  try {
    rules = store.loadRules();
  } catch {
    return { mode: "deny", admitted: false, reason: "规则库损坏，fail-closed：拒绝一切主动行动。" };
  }
  const source = rules.source ?? "file";
  const text = String(intent ?? "").toLowerCase();
  const hit = (rules.rules || []).find((rule) =>
    (rule.keywords || []).some((k) => text.includes(String(k).toLowerCase())),
  );
  if (hit) {
    const origin = source === "bundled" ? "内置最小规则库" : "规则库";
    return {
      mode: "record-only",
      admitted: false,
      rule: hit.id,
      source,
      reason: `命中${origin}规则 ${hit.id}（${hit.describe}）：以 record-only 开工单，待人批准后执行。`,
    };
  }
  return { mode: "deny", admitted: false, source, reason: "未命中任何规则：不动（最多留一句“发现了 X”）。" };
}
