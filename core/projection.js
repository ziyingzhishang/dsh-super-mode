/**
 * SAM work-item projection (host half).
 *
 * The model already produces complete work-item snapshots through the `workitem`
 * tool. This module folds only those results, scoped to the session that owns
 * this log, into a read-only view for the client. It never reads the ledger
 * file or the filesystem: "host-observed" evidence below is the snapshot that
 * the host returned when `workitem done` ran, not a fresh verification.
 *
 * Kept dependency-free on purpose: the DSH client loads plain JS without a
 * bundler, while this host module only needs the `.parse` part of a schema.
 */

export const SAM_WORKITEMS_KEY = "samWorkitems";
export const SAM_WORKITEMS_STATE_VERSION = 2;
// DSH only accepts arbitrary owner-session records through the sanctioned
// `appendPluginRecord` API, whose type grammar is `plugin:`-namespaced. Plain
// session.append() is reserved for released SessionEventMap types and rejects
// this record, which would silently leave a worker's mutation unprojected.
export const SAM_WORKITEM_EVENT = "plugin:super-mode/sam-workitem";

const WORKITEM_STATUSES = new Set(["open", "assigned", "working", "blocked", "done", "failed", "cancelled"]);

function invalid(message) {
  throw new TypeError(`samWorkitems projection: ${message}`);
}

function isObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isString(value) {
  return typeof value === "string" && value.length > 0;
}

function assertItem(item) {
  if (!isObject(item)) invalid("an item is not an object");
  if (!isString(item.id)) invalid("an item has no id");
  if (!isString(item.sessionId)) invalid(`item ${JSON.stringify(item.id)} has no owner sessionId`);
  if (typeof item.title !== "string") invalid(`item ${JSON.stringify(item.id)} has no title`);
  if (!WORKITEM_STATUSES.has(item.status)) {
    invalid(`item ${JSON.stringify(item.id)} has an unknown status ${JSON.stringify(item.status)}`);
  }
  if (item.result !== null && item.result !== undefined && !isObject(item.result)) {
    invalid(`item ${JSON.stringify(item.id)} has a malformed result`);
  }
  if (item.verification !== undefined && !isObject(item.verification)) {
    invalid(`item ${JSON.stringify(item.id)} has a malformed verification snapshot`);
  }
  if (item.acceptance !== null && item.acceptance !== undefined && !isObject(item.acceptance)) {
    invalid(`item ${JSON.stringify(item.id)} has a malformed acceptance record`);
  }
  return item;
}

/**
 * DSH's projection registry only requires `.parse`. A dependency-free schema
 * keeps this plugin usable without adding Zod to its install footprint.
 */
export function createStateSchema() {
  return {
    parse(value) {
      if (!isObject(value)) invalid("state is not an object");
      if (!isString(value.ownerSessionId)) invalid("state has no ownerSessionId");
      if (!Array.isArray(value.items)) invalid("state.items is not an array");
      if (!Array.isArray(value.pending) || value.pending.some((id) => !isString(id))) {
        invalid("state.pending is not an array of call ids");
      }
      if (!Number.isInteger(value.asOfSeq) || value.asOfSeq < -1) invalid("state.asOfSeq is invalid");
      if (value.asOfAt !== null && !Number.isFinite(value.asOfAt)) invalid("state.asOfAt is invalid");

      const ids = new Set();
      for (const item of value.items) {
        assertItem(item);
        if (item.sessionId !== value.ownerSessionId) {
          invalid(`item ${JSON.stringify(item.id)} does not belong to the owner session`);
        }
        if (ids.has(item.id)) invalid(`duplicate work-item id ${JSON.stringify(item.id)}`);
        ids.add(item.id);
      }
      return value;
    },
  };
}

/**
 * Serializes a single host-observed evidence row without turning it into an
 * independent acceptance. The row is retained verbatim so the client can show
 * exactly which file/hash the host reported (including hashes and failures).
 */
function evidenceRows(verification) {
  return Array.isArray(verification?.evidence) ? verification.evidence : [];
}

export function createViewSchema() {
  return {
    parse(value) {
      if (!isObject(value)) invalid("view is not an object");
      if (!isString(value.ownerSessionId)) invalid("view has no ownerSessionId");
      if (!Array.isArray(value.items)) invalid("view.items is not an array");
      if (!Number.isInteger(value.asOfSeq) || value.asOfSeq < -1) invalid("view.asOfSeq is invalid");
      if (value.asOfAt !== null && !Number.isFinite(value.asOfAt)) invalid("view.asOfAt is invalid");
      for (const item of value.items) {
        assertItem(item);
        if (item.sessionId !== value.ownerSessionId) invalid("view leaked another session's work item");
        if (item.verification !== undefined) evidenceRows(item.verification);
      }
      return value;
    },
  };
}

/**
 * Parse the first JSON value from a tool result. Long `workitem list` results
 * may be followed by a spill notice, and failed tools may return plain text.
 * Returns undefined for anything that is not a complete JSON value.
 */
export function readFirstJson(text) {
  if (typeof text !== "string") return undefined;
  const source = text.trimStart();
  if (source[0] !== "[" && source[0] !== "{") return undefined;
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = 0; i < source.length; i += 1) {
    const ch = source[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === "\\") escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') {
      inString = true;
    } else if (ch === "[" || ch === "{") {
      depth += 1;
    } else if (ch === "]" || ch === "}") {
      depth -= 1;
      if (depth === 0) {
        try {
          return JSON.parse(source.slice(0, i + 1));
        } catch {
          return undefined;
        }
      }
      if (depth < 0) return undefined;
    }
  }
  return undefined;
}

function resultText(message) {
  const content = message?.content;
  if (!Array.isArray(content)) return "";
  return content
    .filter((part) => part?.type === "text" && typeof part.text === "string")
    .map((part) => part.text)
    .join("\n");
}

/**
 * v1.0.2 changed `result` from free text to an evidence-carrying object, but
 * old session logs still contain the string form. Normalize only at the
 * ingestion boundary so the state/view schemas keep one current shape. The
 * old text becomes a summary with no evidence, and the item stays visibly
 * `legacy-unverified` instead of looking like a fresh structured delivery.
 */
function normalizeLegacyItem(item) {
  if (!isObject(item) || typeof item.result !== "string") return item;
  const verification = isObject(item.verification) ? item.verification : {};
  return {
    ...item,
    result: { summary: item.result, legacy: true },
    ...(item.status === "done" ? { verification: { ...verification, state: "legacy-unverified" } } : {}),
  };
}

/**
 * Accept the shapes the workitem tool has returned across versions: one item
 * object, an array (including the truncated list wrapper), or an ok/item
 * envelope used by older hosts. Unknown text yields no items.
 */
export function extractItems(payload) {
  if (Array.isArray(payload)) return payload.filter((item) => isObject(item) && isString(item.id)).map(normalizeLegacyItem);
  if (!isObject(payload)) return [];
  if (isString(payload.id) && typeof payload.status === "string") return [normalizeLegacyItem(payload)];
  if (isObject(payload.item) && isString(payload.item.id)) return [normalizeLegacyItem(payload.item)];
  if (Array.isArray(payload.items)) return payload.items.filter((item) => isObject(item) && isString(item.id)).map(normalizeLegacyItem);
  return [];
}

/**
 * 只有影响 SAM 面板渲染的显示字段发生变化才触发刷新（client.js 逐字段核对）。
 * 其余字段是存储内部冗余，变化时不重建/不替换，避免对整对象做 JSON.stringify
 * 深比较：request、authorization、kind、detail、scope、source、version、assignee、
 * createdAt、autoAccept、endedAt、endedBy、endCommandId。
 *
 * 嵌套对象（verification/acceptance/result/progress）整体比较，保证任何显示
 * 子字段（如 verification.state、acceptance.verdict、result.summary、progress[].note）
 * 变化仍被识别；仅顶层内部字段变化时被忽略。
 */
const DISPLAY_ITEM_FIELDS = [
  "id", "title", "status", "revision", "updatedAt", "cwd", "sessionId",
  "blockedReason", "reason", "verification", "acceptance", "result", "progress",
  "reworkOf", "reworkIds",
];

function displaySlice(item) {
  const slice = {};
  for (const key of DISPLAY_ITEM_FIELDS) slice[key] = item[key];
  return slice;
}

function sameItem(left, right) {
  if (left === right) return true;
  if (!isObject(left) || !isObject(right)) return false;
  try {
    return JSON.stringify(displaySlice(left)) === JSON.stringify(displaySlice(right));
  } catch {
    return false;
  }
}

function foldResult(state, event, callId, parsed) {
  const pending = state.pending.filter((id) => id !== callId);
  if (!parsed) return { ...state, pending };

  const incoming = extractItems(parsed).filter((item) => item.sessionId === state.ownerSessionId);
  if (incoming.length === 0) return { ...state, pending };

  const items = state.items.slice();
  let changed = false;
  for (const item of incoming) {
    const index = items.findIndex((candidate) => candidate.id === item.id);
    if (index === -1) {
      items.push(item);
      changed = true;
      continue;
    }
    const previous = items[index];
    if (sameItem(previous, item)) continue;
    // The log is ordered, but a replayed/late list result must not roll a
    // newer revision back to an older snapshot.
    if (Number.isInteger(previous.revision) && Number.isInteger(item.revision) && item.revision < previous.revision) {
      continue;
    }
    items[index] = item;
    changed = true;
  }

  if (!changed && pending.length === state.pending.length) return state;
  return {
    ...state,
    items,
    pending,
    asOfSeq: event.seq,
    asOfAt: Number.isFinite(event.time) ? event.time : state.asOfAt,
  };
}

/**
 * Pure fold. It returns the same reference when an event cannot change either
 * the state or the client-visible view. In particular, unrelated session
 * events never allocate.
 */
export function createSamWorkitemsProjection() {
  const stateSchema = createStateSchema();
  const viewSchema = createViewSchema();
  const viewCache = new WeakMap();

  function viewOf(state) {
    const cached = viewCache.get(state.items);
    if (cached !== undefined && cached.ownerSessionId === state.ownerSessionId && cached.asOfSeq === state.asOfSeq && cached.asOfAt === state.asOfAt) {
      return cached;
    }
    const view = {
      ownerSessionId: state.ownerSessionId,
      asOfSeq: state.asOfSeq,
      asOfAt: state.asOfAt,
      items: state.items,
    };
    viewCache.set(state.items, view);
    return view;
  }

  return {
    key: SAM_WORKITEMS_KEY,
    stateVersion: SAM_WORKITEMS_STATE_VERSION,
    stateSchema,
    init(header) {
      return {
        ownerSessionId: String(header.id),
        items: [],
        pending: [],
        asOfSeq: -1,
        asOfAt: null,
      };
    },
    apply(state, event) {
      if (!state || typeof state !== "object" || event == null) return state;
      if (event.type === SAM_WORKITEM_EVENT) {
        const item = normalizeLegacyItem(event.data?.item);
        try {
          assertItem(item);
        } catch {
          return state;
        }
        if (item.sessionId !== state.ownerSessionId) return state;
        const index = state.items.findIndex((candidate) => candidate.id === item.id);
        if (index !== -1) {
          const previous = state.items[index];
          if (sameItem(previous, item)) return state;
          // An event appended to another session may arrive after this owner
          // has seen a newer revision through its own tool result.
          if (Number.isInteger(previous.revision) && Number.isInteger(item.revision) && item.revision < previous.revision) {
            return state;
          }
        }
        const items = state.items.slice();
        if (index === -1) items.push(item);
        else items[index] = item;
        return {
          ...state,
          items,
          asOfSeq: event.seq,
          asOfAt: Number.isFinite(event.time) ? event.time : state.asOfAt,
        };
      }
      if (event.type === "tool/call") {
        const data = event.data;
        if (data?.name !== "workitem" || !isString(data.callId)) return state;
        if (state.pending.includes(data.callId)) return state;
        return { ...state, pending: [...state.pending, data.callId] };
      }
      if (event.type !== "tool/result") return state;
      const message = event.data?.message;
      const callId = message?.toolCallId ?? event.data?.toolCallId;
      if (!isString(callId) || !state.pending.includes(callId)) return state;
      const parsed = readFirstJson(resultText(message));
      return foldResult(state, event, callId, parsed);
    },
    wire: {
      viewSchema,
      view: viewOf,
      // A session list must not carry every work item. Open-session snapshots
      // still include this view through the ordinary projection subscription.
      summary: false,
    },
  };
}

/**
 * Copy one successful mutation snapshot into its owner session. A worker's
 * tool result is logged in the worker session, where the owner projection
 * cannot see it; this self-owned event closes that cross-session gap without
 * teaching the projection to read the ledger or another session's log.
 *
 * The caller reports failures so the tool result stays truthful. Returning a
 * discriminated value keeps this function usable without a logger in tests.
 */
let hostAppendPluginRecord;
let warnedNoPluginRecordApi = false;

/**
 * The helper lives in DSH's session-store package, not in the plugin bundle.
 * Import it lazily so the dependency-free CLI tests keep running without a
 * host installation. `options.appendPluginRecord` is the same seam used by
 * tests to exercise this function without that installation.
 */
async function loadHostAppendPluginRecord() {
  if (typeof hostAppendPluginRecord === "function") return hostAppendPluginRecord;
  try {
    const module = await import("@deepseek-ai/dsh-session-store");
    if (typeof module.appendPluginRecord === "function") {
      hostAppendPluginRecord = module.appendPluginRecord;
      return hostAppendPluginRecord;
    }
  } catch (error) {
    if (!warnedNoPluginRecordApi) {
      warnedNoPluginRecordApi = true;
      console.warn("superagent-mode: host session-store plugin-record API unavailable: %s", String(error?.message ?? error));
    }
  }
  return undefined;
}

export async function appendSamWorkitemEvent(sessions, item, options = {}) {
  if (!sessions || typeof sessions.get !== "function") return { ok: false, code: "unavailable" };
  if (!isObject(item) || !isString(item.sessionId)) return { ok: false, code: "invalid" };
  try {
    assertItem(item);
  } catch (error) {
    return { ok: false, code: "invalid", error: String(error?.message ?? error) };
  }
  const session = sessions.get(item.sessionId);
  if (!session) return { ok: false, code: "no-session" };
  const appendPluginRecord = typeof options.appendPluginRecord === "function"
    ? options.appendPluginRecord
    : await loadHostAppendPluginRecord();
  if (typeof appendPluginRecord !== "function") return { ok: false, code: "unavailable" };
  try {
    const seq = appendPluginRecord(session, SAM_WORKITEM_EVENT, { item });
    return { ok: true, seq };
  } catch (error) {
    return { ok: false, code: "failed", error: String(error?.message ?? error) };
  }
}

/**
 * Install the projection without making the CLI host depend on the projection
 * service. Optional injection mirrors the rest of this package's host half.
 */
export function installSamWorkitemsProjection(ctx) {
  ctx.inject(["sessionProjections"], (scope) => {
    scope.effect(() => {
      let disposed = false;
      let handle;
      const registration = scope.sessionProjections.register(createSamWorkitemsProjection());
      Promise.resolve(registration).then(
        (ready) => {
          if (disposed) return ready?.dispose?.();
          handle = ready;
        },
        (error) => {
          scope.logger?.warn?.("superagent-mode: SAM work-item projection registration failed: %o", error);
        },
      );
      return () => {
        disposed = true;
        return handle?.dispose?.();
      };
    }, "superagent-mode: SAM work-item projection");
  });
}
