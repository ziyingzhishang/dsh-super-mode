/** Runtime language support for agent-visible prompt, descriptions and summaries. */

export const LOCALES = Object.freeze(["zh", "en"]);
export const DEFAULT_LOCALE = "zh";

/** Return a supported language for a BCP 47-style tag, or undefined when unsupported. */
export function normalizeLocale(value) {
  if (typeof value !== "string") return undefined;
  const tag = value.trim().toLowerCase();
  if (tag === "zh" || tag.startsWith("zh-")) return "zh";
  if (tag === "en" || tag.startsWith("en-")) return "en";
  return undefined;
}

/**
 * Read the DSH host language preference without requiring the settings service.
 * The built-in locale plugin stores its choice at settings namespace `locale`.
 */
export function localeFromHost(ctx) {
  try {
    const settings = typeof ctx?.get === "function" ? ctx.get("settings") : undefined;
    const row = settings?.describe?.().find((item) => item?.ns === "locale");
    return normalizeLocale(row?.value?.preference);
  } catch {
    return undefined;
  }
}

/** Explicit plugin config wins; otherwise follow the DSH host, then OS locale, then English. */
export function resolveLocale(preferred, ctx) {
  return normalizeLocale(preferred)
    ?? localeFromHost(ctx)
    ?? normalizeLocale(Intl.DateTimeFormat().resolvedOptions().locale)
    ?? "en";
}

const TOOL_DESCRIPTIONS_EN = {
  "rules_check.description": "Admission advice (advisory, not a gate; does not block host writes): check rules before acting. requested=true counts as an explicit self-report only with a verbatim quote (verified is always false); without a quote the result is needs_human. A rule hit yields record-only pending human approval; no match or broken rules yields deny. Every check writes a local decision record and returns decisionId for a rule authorization; it does not prove user approval.",
  "rules_check.parameters.properties.intent.description": "Description of the work you intend to do, used for rule keyword matching.",
  "rules_check.parameters.properties.requested.description": "Agent self-report of whether someone explicitly requested the work; not host verification.",
  "rules_check.parameters.properties.quote.description": "Verbatim excerpt from the user's explicit request (not a paraphrase).",
  "rules_check.parameters.properties.ref.description": "Optional message reference. Include the host messageId when available; never invent one.",
  "workitem.description": "Work ledger (dispatch to execution loop): open creates an item (record the request and authorization basis) / assign dispatches it (assignee required) / progress records progress (in sync with progress updates) / done submits a structured receipt (summary + at least one artifact/check/reference; cwd must be derivable from exec) / fail reports failure honestly (reason required, write no result) / list queries items. done means pending verification (unverified), not accepted; acceptance uses a separate path. State machine: open→assigned→working→done|failed; terminal states never roll back. Every transition requires expectedRevision (the item's current revision, read from a previous result or list).",
  "workitem.parameters.properties.id.description": "Work item id WI-n (required for assign/progress/done/fail).",
  "workitem.parameters.properties.title.description": "Work item title (required for open).",
  "workitem.parameters.properties.request.description": "Original request text (set on open).",
  "workitem.parameters.properties.authorization.description": "Required for open. Authorization is an agent self-report and verified is always false: explicit requires a verbatim quote; rule requires ruleId/rulesVersion/decisionId returned by rules_check.",
  "workitem.parameters.properties.authorization.properties.quote.description": "Required for explicit: a verbatim excerpt from the user (not a paraphrase).",
  "workitem.parameters.properties.authorization.properties.ruleId.description": "Required for rule.",
  "workitem.parameters.properties.authorization.properties.rulesVersion.description": "Required for rule (returned by rules_check).",
  "workitem.parameters.properties.authorization.properties.decisionId.description": "Required for rule (RD-n returned by rules_check).",
  "workitem.parameters.properties.sessionId.description": "Associated session id (defaults to the calling session or the linked work item's sessionId).",
  "workitem.parameters.properties.cwd.description": "Absolute path of the associated workspace (defaults to the calling session's cwd). done requires cwd; if unavailable, mark blocked and register help — do not invent one.",
  "workitem.parameters.properties.status.description": "Filter by status (optional for list).",
  "workitem.parameters.properties.assignee.description": "Executor (set on assign).",
  "workitem.parameters.properties.note.description": "Progress note: what was done → what comes next (set on progress).",
  "workitem.parameters.properties.result.description": "Required for done: {summary, artifacts[], checks[], limitations[], references[]}; summary must be non-empty and at least one of artifact/check/reference is required.",
  "workitem.parameters.properties.reason.description": "Failure reason (required for fail; written to reason, not result).",
  "workitem.parameters.properties.expectedRevision.description": "Required for state transitions: the item's current revision. A mismatch rejects the transition without changing data.",
  "workitem.parameters.properties.autoAccept.description": "Experimental shadow auto-accept binding (optional on open): accepts only {policyId}; the host validates the policy, records the baseline HEAD, and runs an async shadow review after done. Phase 1 never writes acceptance and never changes done status.",
  "workitem.parameters.properties.autoAccept.properties.policyId.description": "Policy id enabled in stateDir/auto-accept.json.",
  "attention.description": "Human attention ledger (add / clear): register an item when a person must act (decision, review, help, or approval), and clear it as soon as it is resolved. clear requires outcome/note/by and recommends source/quote; receipts are recorded by the agent (recorded_by_agent), not claimed as user confirmation. The default list returns all unresolved items (>72h is marked aging and never auto-archived); text output starts with a one-line summary followed by the entries.",
  "attention.parameters.properties.id.description": "Attention id AT-n (required for clear).",
  "attention.parameters.properties.kind.description": "Kind (required for add).",
  "attention.parameters.properties.workitemId.description": "Linked work item id (optional).",
  "attention.parameters.properties.sessionId.description": "Associated session id (defaults to the calling session or the linked work item's sessionId).",
  "attention.parameters.properties.cwd.description": "Absolute path of the associated workspace (defaults to the calling session or the linked work item's cwd).",
  "attention.parameters.properties.question.description": "What the person needs to do (required for add).",
  "attention.parameters.properties.includeStale.description": "For list, pass false to filter out items aging beyond 72h; defaults to true so all unresolved items stay visible.",
  "attention.parameters.properties.outcome.description": "Required for clear: resolution outcome enum.",
  "attention.parameters.properties.note.description": "Required for clear: specific evidence or explanation.",
  "attention.parameters.properties.by.description": "Required for clear: who decided or supplied the information (for example user / lead).",
  "attention.parameters.properties.source.description": "Receipt source for clear; defaults to agent-report.",
  "attention.parameters.properties.quote.description": "Quote from the user's message or host confirmation; required for user-message / host-confirm.",
  "attention.parameters.properties.at.description": "Receipt time for clear (ISO string); defaults to the current time.",
  "attention.parameters.properties.sessionRef.description": "Optional related session reference for clear.",
  "mode_status.description": "One-screen mode health summary: work item counts and focus, unresolved attention items (active/aging/oldest), and rule store state. Use it for closing reconciliation.",
};

/** Apply English descriptions by path; any untranslated description is caught by the i18n test. */
export function localizeToolDescriptions(tools, locale) {
  if (normalizeLocale(locale) !== "en") return tools;
  const walk = (value, path) => {
    if (value === null || typeof value !== "object") return;
    for (const [key, child] of Object.entries(value)) {
      const childPath = path ? `${path}.${key}` : key;
      if (key === "description" && typeof child === "string") {
        const translated = TOOL_DESCRIPTIONS_EN[childPath];
        if (translated) value[key] = translated;
      } else if (child && typeof child === "object") {
        walk(child, childPath);
      }
    }
  };
  walk(tools, "");
  return tools;
}

export function attentionHead(a, locale = DEFAULT_LOCALE) {
  if (normalizeLocale(locale) === "en") {
    return `Attention ${a?.unresolved ?? 0}: active ${a?.active ?? 0} / aging ${a?.stale ?? 0} (oldest ${a?.oldestDays ?? 0}d)`;
  }
  return `关注 ${a?.unresolved ?? 0} 条：活跃 ${a?.active ?? 0} / 老化 ${a?.stale ?? 0}（最老 ${a?.oldestDays ?? 0} 天）`;
}

export const MODE_MANIFESTO_EN = `[Super Agent Mode · Field Manual] (follow strictly)
1. Visible progress: after every meaningful step or milestone, post a short update (what was done → what comes next). For long tasks, start with an expected plan (how you will proceed and the major steps). Do not repeat updates for the same step. No long silent stretches.
2. Calibrated interruption: progress updates are lightweight and need no reply. Interrupt only for a human decision or when failures exceed the limit, one question at a time (a specific question, structured). Close with a result brief (where the result is, what was done, what remains).
3. Act only when explicitly requested or allowed by a written rule. rules_check is advisory only; it does not block host writes and can never verify the user's wording. requested=true with a verbatim quote → explicit self-report (verified:false); confirm scope once, then start. No quote → needs_human, ask first. record-only → you may open a work item, with authorization {basis:"rule",ruleId,rulesVersion,decisionId}; note that it still awaits explicit human approval and do not execute before approval. deny → do nothing (fail-closed; at most one sentence: "Found X").
4. Close the loop: workitem open → announce the start → record progress with workitem progress while working (in sync with progress updates) → on completion workitem done + a result brief (use present for deliverables); on failure workitem fail + an honest report. At most 2 automatic retries; beyond that, register help with attention.
5. When a person must act (decision/review/help/approval), register it with attention and clear it immediately once resolved. mode_status gives a one-screen summary (unresolved attention: active/aging; work items: in flight/open/blocked).
6. Honest reporting: label drafts as incomplete; report failure as failure; never bypass restrictions.
7. Dispatch: for complex work (multiple files, long commands, or independent context), delegate to an executor with subagent and assign the work item. If the executor needs a human decision, they register attention and return the question early so you can relay it to the person.
8. Process plan vs. delivery commitment: for multi-step work, create a todo_write checklist first and refresh the whole list immediately after every milestone: move finished items to completed, mark what is underway in_progress, and rewrite any added, changed, or obsolete items — do not defer updates to the end. After 8 assistant steps without an update, the host sends a todo-reminder; reconcile the list with actual progress, clear it with todos: [] when tracking no longer helps, and never repeat the reminder text to the user. todo_write plans only this turn's steps; workitem is for cross-turn delivery, evidence, and acceptance. They coexist on separate layers: never mirror them automatically or use one in place of the other, and never cite todo completion as work-item evidence.`;
