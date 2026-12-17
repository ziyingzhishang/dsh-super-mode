/** workitem 状态机与验收/销账/授权常量（纯数据，无副作用）。 */

export const TRANSITIONS = {
  open: ["assigned", "working", "blocked", "done", "failed", "cancelled"],
  assigned: ["working", "blocked", "done", "failed", "cancelled"],
  working: ["blocked", "done", "failed", "cancelled"],
  blocked: ["working", "done", "failed", "cancelled"],   // 受阻可恢复/可终态
  done: [],
  failed: [],
  cancelled: [],
};

export const TERMINAL_WI_STATUSES = new Set(["done", "failed", "cancelled"]);
export const RESULT_ARTIFACT_KINDS = new Set(["file", "url", "commit", "command"]);
export const CLEAR_OUTCOMES = new Set(["decided", "approved", "rejected", "verified", "answered", "obsolete"]);
export const CLEAR_SOURCES = new Set(["agent-report", "user-message", "host-confirm"]);
export const ACCEPTANCE_VERDICTS = new Set(["accepted", "rejected"]);
export const ACCEPTANCE_BY_TYPES = new Set(["user", "host"]);
export const AUTH_BASES = new Set(["explicit", "rule"]);
export const DAY_MS = 24 * 3600 * 1000;

export const DEFAULT_ARCHIVE_POLICY = Object.freeze({
  maxAgeDays: 14,
  keepRecentTerminals: 30,
});

/** attention 生命周期：72h 未销账 → 老化但仍可见；自动归档关闭；显式管理操作才可用 7 天阈值。 */
export const ATTENTION_POLICY = Object.freeze({
  staleHours: 72,
  autoArchiveDays: false,
  manualArchiveDays: 7,
  maxVisible: 8,
});
