/** 读路径兼容视图：workitem / authorization / attention 的投影与规范化（纯函数）。 */
import { isPlainObject, nonEmptyText, contractError } from "./util.js";
import { CLEAR_OUTCOMES, CLEAR_SOURCES, AUTH_BASES } from "./constants.js";

/** 旧数据不补写：读出时只加兼容视图。done 永远不是 accepted。 */
export function workitemView(item) {
  if (!item) return item;
  if (item.status !== "done") return { ...item, authorization: authorizationView(item.authorization) };
  const acceptance = item.acceptance ?? null;
  let state = item.version == null || !isPlainObject(item.result) ? "legacy-unverified" : "unverified";
  // A voided verdict stays in the record for audit, but no longer counts as
  // the current human acceptance. The done status itself is never changed.
  if (acceptance?.verdict && !acceptance.voided) state = acceptance.verdict;
  return {
    ...item,
    authorization: authorizationView(item.authorization),
    version: item.version ?? 1,
    acceptance,
    verification: { ...(isPlainObject(item.verification) ? item.verification : {}), state },
  };
}

/** 授权只是有来源的自证：verified 恒 false；旧自由文本保留但明确标 legacy-unverified。 */
export function authorizationView(auth) {
  if (typeof auth === "string") {
    return { basis: "legacy", value: auth, legacy: auth, verified: false, state: "legacy-unverified" };
  }
  if (isPlainObject(auth)) {
    return { ...auth, verified: false, legacy: false, state: "agent-self-reported" };
  }
  return auth ?? null;
}

export function normalizeAuthorization(auth) {
  if (!isPlainObject(auth)) {
    throw contractError("authorization 必须是对象（旧 string 仅作 legacy 读兼容，不再接受新写入）：{basis,quote,ref} 或 {basis:'rule',ruleId,rulesVersion,decisionId}");
  }
  const basis = String(auth.basis ?? "");
  if (!AUTH_BASES.has(basis)) throw contractError("authorization.basis 必须是 explicit|rule");
  if (basis === "explicit") {
    if (!nonEmptyText(auth.quote)) throw contractError("explicit 授权必须带非空 quote（用户原话片段）；无 quote 不得声明用户已批准");
    if (auth.ref != null && !isPlainObject(auth.ref)) {
      throw contractError("authorization.ref 必须是对象（如 {sessionId,messageId}）或 null");
    }
    return {
      basis, quote: String(auth.quote), ref: auth.ref == null ? null : { ...auth.ref },
      verified: false, declaredBy: "agent-self-report",
    };
  }
  for (const k of ["ruleId", "rulesVersion", "decisionId"]) {
    if (!nonEmptyText(String(auth[k] ?? ""))) throw contractError(`rule 授权必须带非空 ${k}`);
  }
  return {
    basis, ruleId: String(auth.ruleId), rulesVersion: auth.rulesVersion, decisionId: String(auth.decisionId),
    quote: auth.quote == null ? null : String(auth.quote),
    verified: false, declaredBy: "agent-self-report",
  };
}

export function workitemQuality(items) {
  const total = items.length;
  const cwdCovered = items.filter((i) => nonEmptyText(i.cwd)).length;
  const assigneeCovered = items.filter((i) => nonEmptyText(i.assignee)).length;
  const done = items.filter((i) => i.status === "done").map(workitemView);
  const countState = (...states) => done.filter((i) => states.includes(i.verification.state)).length;
  const ratio = (n) => total ? Math.round((n / total) * 10000) / 10000 : 0;
  const pendingReviewDone = countState("unverified");
  const legacyUnverifiedDone = countState("legacy-unverified");
  return {
    total,
    cwdCovered,
    cwdCoverage: ratio(cwdCovered),
    assigneeCovered,
    assigneeCoverage: ratio(assigneeCovered),
    done: done.length,
    // 兼容字段：曾把「待人工验收」与「旧记录」合并成一个数；新读数必须拆分呈现。
    unverifiedDone: pendingReviewDone + legacyUnverifiedDone,
    pendingReviewDone,
    legacyUnverifiedDone,
    acceptedDone: countState("accepted"),
    rejectedDone: countState("rejected"),
    unacceptedDone: done.length - countState("accepted"),
  };
}

export function resolutionView(item) {
  const r = item?.resolution;
  if (!isPlainObject(r)) {
    return { resolution: null, verification: item?.resolvedAt ? "legacy-unverified" : null };
  }
  const complete = CLEAR_OUTCOMES.has(r.outcome)
    && nonEmptyText(r.note) && nonEmptyText(r.by) && nonEmptyText(r.at)
    && nonEmptyText(r.source) && CLEAR_SOURCES.has(r.source) && nonEmptyText(r.quote);
  const verification = complete && r.verification === "recorded_by_agent"
    ? "recorded_by_agent"
    : "legacy-unverified";
  return { resolution: { ...r, verification }, verification };
}

export function attentionView(item) {
  if (!item) return item;
  return { ...item, ...resolutionView(item) };
}
