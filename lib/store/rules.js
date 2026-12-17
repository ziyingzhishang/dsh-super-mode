/** 规则领域：规则库/判定记录（rules_check 落盘）。无跨领域依赖。 */
import { DEFAULT_RULES } from "../rules.default.js";
import { appendEventUnlocked } from "../eventlog.js";
import { isPlainObject } from "./util.js";

export function makeRulesDomain(core) {
  const { stateDir, read, write, now, withStateLock } = core;

  function loadRules() {
    const raw = read("rules.json", null);
    // 缺失 → 回退内置最小规则库（只覆盖只读/沉淀类，命中仍为 record-only，须人批准）；损坏才 fail-closed。
    if (raw === null) return { ...DEFAULT_RULES, source: "bundled" };
    if (!Array.isArray(raw.rules)) throw new Error("superagent-mode: 规则库损坏");
    return { ...raw, source: "file" };
  }

  function loadRuleDecisions() {
    const db = read("rule-decisions.json", { seq: 0, items: [] });
    if (!Array.isArray(db.items)) throw new Error("superagent-mode: rule-decisions.json 结构损坏");
    return db;
  }

  /** rules_check 的每次判定都留一条决定记录；它是可引用的自证依据，不是用户批准。 */
  function recordRuleDecision(input = {}) {
    return withStateLock(() => {
      const db = loadRuleDecisions();
      const ts = now();
      const id = `RD-${++db.seq}`;
      const decision = {
        id, at: ts,
        intent: String(input.intent ?? "").slice(0, 500),
        requested: input.requested === true,
        quote: input.quote == null ? null : String(input.quote).slice(0, 1000),
        ref: isPlainObject(input.ref) ? { ...input.ref } : null,
        mode: String(input.mode ?? "deny"),
        admitted: input.admitted === true,
        ruleId: input.ruleId == null ? null : String(input.ruleId),
        rulesVersion: input.rulesVersion ?? null,
        source: input.source == null ? null : String(input.source),
        reason: String(input.reason ?? ""),
        enforced: false, verified: false, selfReported: true,
        actor: isPlainObject(input.actor) ? { ...input.actor } : null,
      };
      db.items.push(decision);
      write("rule-decisions.json", db);
      appendEventUnlocked(stateDir, {
        actor: decision.actor ?? { sessionId: null, cwd: null },
        activity: "rules.check", target: id, before: null,
        after: { mode: decision.mode, admitted: decision.admitted, ruleId: decision.ruleId, rulesVersion: decision.rulesVersion, decisionId: id },
      });
      return decision;
    });
  }

  return { loadRules, loadRuleDecisions, recordRuleDecision };
}
