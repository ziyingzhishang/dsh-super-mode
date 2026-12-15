/** verify --state：事件链完整性 + 最新事件记录的状态摘要与当前主状态逐文件对账。只读。 */
import { verifyEventLog, latestEvent, stateDigest } from "./eventlog.js";
import { hasPendingTransaction } from "./txn.js";

function fileDiff(expected, actual) {
  const a = new Map((expected?.files ?? []).map((f) => [f.path, f]));
  const b = new Map((actual?.files ?? []).map((f) => [f.path, f]));
  const rows = [];
  for (const p of new Set([...a.keys(), ...b.keys()])) {
    if (!a.has(p)) rows.push({ path: p, kind: "extra" });
    else if (!b.has(p)) rows.push({ path: p, kind: "missing" });
    else if (a.get(p).sha256 !== b.get(p).sha256) rows.push({ path: p, kind: "changed" });
  }
  return rows;
}

export function verifyState(stateDir) {
  if (hasPendingTransaction(stateDir)) {
    return { ok: false, code: "transaction_pending", message: "存在未决写事务；verify 只读不恢复，下一次写操作会先回滚（已提交标记则保留状态）。" };
  }
  const chain = verifyEventLog(stateDir);
  if (!chain.ok) return { ok: false, code: "events_invalid", chain, message: "事件链无效，无法信任状态摘要" };
  let actual;
  try { actual = stateDigest(stateDir); } catch (e) { return { ok: false, code: "state_unreadable", chain, message: String(e.message || e) }; }
  if (!chain.exists) {
    const hasState = actual.files.length > 0;
    return hasState
      ? { ok: false, code: "state_unanchored", chain, actual, message: "有状态但无事件链，先运行 bootstrap 建立基线" }
      : { ok: true, code: "empty", chain, actual, message: "尚无状态与事件，初始状态一致" };
  }
  const last = latestEvent(stateDir);
  if (!last || !last.state) {
    return { ok: false, code: "state_unanchored", chain, actual, message: "事件链缺少状态摘要；运行 bootstrap 迁移旧链后会追加 state.checkpoint" };
  }
  const diffs = fileDiff(last.state, actual);
  if (last.state.digest !== actual.digest && !diffs.length) diffs.push({ path: "$digest", kind: "changed" });
  const ok = last.state.digest === actual.digest;
  return {
    ok, code: ok ? "anchored" : "state_mismatch", chain, lastSeq: chain.lastSeq,
    anchoredAt: last.at ?? null, expected: last.state, actual,
    mismatches: diffs,
    message: ok ? "事件链与主状态摘要一致" : `状态与最近事件 seq=${chain.lastSeq} 的摘要不一致：${diffs.map((d) => `${d.path}(${d.kind})`).join(", ")}`,
  };
}
