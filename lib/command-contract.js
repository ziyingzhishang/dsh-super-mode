/**
 * Single source of truth for the human-command text contract shared by the
 * browser dock (client.js) and the host command handlers (core/*-command.js).
 *
 * The dock serializes a verdict/end request into a plain command line; the host
 * parses it back. Both sides must stay byte-compatible, so the grammar, the
 * field lists, the required fields, the escaping rules (the trailing
 * note/reason is free text and may contain spaces and newlines) and the
 * parse/serialize functions all live here.
 *
 * Zero dependencies: this module imports nothing, so it loads unchanged in Node
 * and in a dependency-free browser bundle. core/*-command.js re-export these
 * functions; the browser dock reuses them through the same module or through a
 * generated copy (tools/generate-command-contract.mjs) when the client loader
 * cannot import a sibling file.
 */

export const ACCEPTANCE_COMMAND = "sam-review";
export const END_COMMAND = "sam-end";
export const REWORK_COMMAND = "sam-rework";
export const RECHECK_COMMAND = "sam-recheck";
export const VOID_COMMAND = "sam-void";

export const ACCEPTANCE_VERDICTS = ["accepted", "rejected"];

/**
 * Declarative, machine-readable contract (one descriptor per command). The
 * runtime parse/format functions below are the authoritative implementation;
 * this descriptor is the same grammar expressed as data for generation,
 * validation tooling and the client-side copy.
 */
export const COMMAND_CONTRACT = {
  [ACCEPTANCE_COMMAND]: {
    name: ACCEPTANCE_COMMAND,
    grammar: "<workitem id> <accepted|rejected> <revision> [note]",
    fields: ["id", "verdict", "basedOnRevision", "note"],
    required: ["id", "verdict", "basedOnRevision"],
    verdicts: ACCEPTANCE_VERDICTS,
    trailingField: "note",
  },
  [END_COMMAND]: {
    name: END_COMMAND,
    grammar: "<workitem id> [reason]",
    fields: ["id", "reason"],
    required: ["id"],
    trailingField: "reason",
  },
  [REWORK_COMMAND]: {
    name: REWORK_COMMAND,
    grammar: "<workitem id>",
    fields: ["id"],
    required: ["id"],
  },
  [RECHECK_COMMAND]: {
    name: RECHECK_COMMAND,
    grammar: "<workitem id>",
    fields: ["id"],
    required: ["id"],
  },
  [VOID_COMMAND]: {
    name: VOID_COMMAND,
    grammar: "<workitem id>",
    fields: ["id"],
    required: ["id"],
  },
};

/**
 * Parse the raw input DSH hands the command handler. The note is optional;
 * when present it is the remainder of the line, so it may contain spaces and
 * newlines. The first three grammar tokens and any revision checks remain
 * strict.
 */
export function parseAcceptanceInput(rawInput) {
  const text = typeof rawInput === "string" ? rawInput.trim() : "";
  const match = /^(\S+)\s+(accepted|rejected)\s+(\d+)(?:\s+([\s\S]*))?$/.exec(text);
  if (!match) {
    throw new TypeError("需要 <工单 id> <accepted|rejected> <revision> [备注]；备注选填。");
  }
  const basedOnRevision = Number(match[3]);
  if (!Number.isSafeInteger(basedOnRevision)) {
    throw new TypeError("revision 必须是安全整数。");
  }
  const note = (match[4] ?? "").trim();
  return { id: match[1], verdict: match[2], basedOnRevision, note };
}

/** Build the argument text sent after `/sam-review` by the dock. */
export function formatAcceptanceInput(review) {
  if (!review || typeof review !== "object") throw new TypeError("缺少验收参数。");
  if (typeof review.id !== "string" || !review.id.trim() || /\s/.test(review.id)) {
    throw new TypeError("工单 id 不能为空，也不能含空白。");
  }
  const note = String(review.note ?? "").trim();
  const body = `${review.id} ${review.verdict} ${review.basedOnRevision}${note ? ` ${note}` : ""}`;
  const normalized = parseAcceptanceInput(body);
  return `${normalized.id} ${normalized.verdict} ${normalized.basedOnRevision}${normalized.note ? ` ${normalized.note}` : ""}`;
}

/**
 * Field-level validation for an acceptance payload, mirroring the dock's
 * inline checks. `formatAcceptanceInput` only validates the id and then relies
 * on the round-trip parse; this validator reports each field explicitly so the
 * dock can reuse one canonical check instead of duplicating it.
 */
export function validateAcceptancePayload(review) {
  if (!review || typeof review !== "object") throw new TypeError("缺少验收参数。");
  const id = typeof review.id === "string" ? review.id.trim() : "";
  if (!id || /\s/.test(id)) throw new TypeError("工单 id 不能为空，也不能含空白。");
  if (review.verdict !== "accepted" && review.verdict !== "rejected") {
    throw new TypeError("验收结论必须是 accepted 或 rejected。");
  }
  if (!Number.isSafeInteger(review.basedOnRevision) || review.basedOnRevision < 0) {
    throw new TypeError("验收 revision 必须是非负整数。");
  }
  if (review.note !== undefined && review.note !== null && typeof review.note !== "string") {
    throw new TypeError("验收备注必须是字符串。");
  }
  return review;
}

/** Parse `/sam-end` input: the id is one token, the optional reason is the remainder. */
export function parseEndInput(rawInput) {
  const text = typeof rawInput === "string" ? rawInput.trim() : "";
  const match = /^(\S+)(?:\s+([\s\S]+))?$/.exec(text);
  if (!match) {
    throw new TypeError("需要 <工单 id> [原因]；原因选填。");
  }
  return { id: match[1], reason: (match[2] ?? "").trim() };
}

/** Build the argument text sent after `/sam-end` by the dock. */
export function formatEndInput(request) {
  if (!request || typeof request !== "object") throw new TypeError("缺少结束参数。");
  const id = typeof request.id === "string" ? request.id.trim() : "";
  if (!id || /\s/.test(id)) {
    throw new TypeError("工单 id 不能为空，也不能含空白。");
  }
  const reason = String(request.reason ?? "").trim();
  const body = `${id}${reason ? ` ${reason}` : ""}`;
  const normalized = parseEndInput(body);
  return `${normalized.id}${normalized.reason ? ` ${normalized.reason}` : ""}`;
}

/** Field-level validation for an end payload, mirroring the dock's inline checks. */
export function validateEndPayload(request) {
  if (!request || typeof request !== "object") throw new TypeError("缺少结束参数。");
  const id = typeof request.id === "string" ? request.id.trim() : "";
  if (!id || /\s/.test(id)) throw new TypeError("工单 id 不能为空，也不能含空白。");
  if (request.reason !== undefined && request.reason !== null && typeof request.reason !== "string") {
    throw new TypeError("结束原因必须是字符串。");
  }
  return request;
}

/** Parse `/sam-rework` input: the source work-item id is the only argument. */
export function parseReworkInput(rawInput) {
  const text = typeof rawInput === "string" ? rawInput.trim() : "";
  const match = /^(\S+)$/.exec(text);
  if (!match) {
    throw new TypeError("需要 <工单 id>。");
  }
  return { id: match[1] };
}

/** Build the argument text sent after `/sam-rework` by the dock. */
export function formatReworkInput(request) {
  if (!request || typeof request !== "object") throw new TypeError("缺少返工参数。");
  const id = typeof request.id === "string" ? request.id.trim() : "";
  if (!id || /\s/.test(id)) throw new TypeError("工单 id 不能为空，也不能含空白。");
  return parseReworkInput(id).id;
}

/** Field-level validation for a rework payload, mirroring the dock's inline checks. */
export function validateReworkPayload(request) {
  if (!request || typeof request !== "object") throw new TypeError("缺少返工参数。");
  const id = typeof request.id === "string" ? request.id.trim() : "";
  if (!id || /\s/.test(id)) throw new TypeError("工单 id 不能为空，也不能含空白。");
  return request;
}

/** Parse `/sam-recheck` or `/sam-void`: the work-item id is the only argument. */
export function parseReceiptIdInput(rawInput) {
  const text = typeof rawInput === "string" ? rawInput.trim() : "";
  const match = /^(\S+)$/.exec(text);
  if (!match) throw new TypeError("需要 <工单 id>。");
  return { id: match[1] };
}

/** Build the argument text sent after `/sam-recheck` by the dock. */
export function formatRecheckInput(request) {
  if (!request || typeof request !== "object") throw new TypeError("缺少复核参数。");
  const id = typeof request.id === "string" ? request.id.trim() : "";
  if (!id || /\s/.test(id)) throw new TypeError("工单 id 不能为空，也不能含空白。");
  return parseReceiptIdInput(id).id;
}

/** Field-level validation for a recheck payload, mirroring the dock's inline checks. */
export function validateRecheckPayload(request) {
  if (!request || typeof request !== "object") throw new TypeError("缺少复核参数。");
  const id = typeof request.id === "string" ? request.id.trim() : "";
  if (!id || /\s/.test(id)) throw new TypeError("工单 id 不能为空，也不能含空白。");
  return request;
}

/** Build the argument text sent after `/sam-void` by the dock. */
export function formatVoidInput(request) {
  if (!request || typeof request !== "object") throw new TypeError("缺少作废参数。");
  const id = typeof request.id === "string" ? request.id.trim() : "";
  if (!id || /\s/.test(id)) throw new TypeError("工单 id 不能为空，也不能含空白。");
  return parseReceiptIdInput(id).id;
}

/** Field-level validation for a void payload, mirroring the dock's inline checks. */
export function validateVoidPayload(request) {
  if (!request || typeof request !== "object") throw new TypeError("缺少作废参数。");
  const id = typeof request.id === "string" ? request.id.trim() : "";
  if (!id || /\s/.test(id)) throw new TypeError("工单 id 不能为空，也不能含空白。");
  return request;
}
