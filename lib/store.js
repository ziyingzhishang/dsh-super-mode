/** superagent-mode 状态库：workitems（状态机）/attention/rules，JSON 原子写。 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { DEFAULT_RULES } from "./rules.default.js";
import { appendEventUnlocked, withFileLock, verifyEventLog, eventsFile } from "./eventlog.js";

/** 状态库默认目录：$DSH_HOME/superagent-mode，否则 ~/.dsh/superagent-mode（参数可注入便于测试）。 */
export function defaultStateDir(env = process.env, home = os.homedir()) {
  return env.DSH_HOME ? path.join(env.DSH_HOME, "superagent-mode") : path.join(home, ".dsh", "superagent-mode");
}

const TRANSITIONS = {
  open: ["assigned", "working", "blocked", "done", "failed"],
  assigned: ["working", "blocked", "done", "failed"],
  working: ["blocked", "done", "failed"],
  blocked: ["working", "done", "failed"],   // 受阻可恢复/可终态
  done: [],
  failed: [],
};

const TERMINAL_WI_STATUSES = new Set(["done", "failed"]);
const DAY_MS = 24 * 3600 * 1000;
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

function normCwd(v) {
  if (v == null) return null;
  const s = String(v).trim();
  if (!s) return null;
  try {
    const resolved = path.resolve(s);
    return resolved.length > 1 ? resolved.replace(/[\\/]+$/, "") : resolved;
  } catch {
    return s.replace(/[\\/]+$/, "") || null;
  }
}

function parseIsoMs(v) {
  const ms = Date.parse(String(v || ""));
  return Number.isFinite(ms) ? ms : 0;
}

function monthBucket(iso) {
  const s = String(iso || "");
  if (/^\d{4}-\d{2}/.test(s)) return s.slice(0, 7);
  return new Date().toISOString().slice(0, 7);
}

export function createStore(stateDir) {
  if (!stateDir) throw new Error("superagent-mode: stateDir is required");
  fs.mkdirSync(stateDir, { recursive: true });
  const file = (name) => path.join(stateDir, name);
  const archiveDir = () => path.join(stateDir, "archive");
  const read = (name, fallback) => {
    try {
      return JSON.parse(fs.readFileSync(file(name), "utf8"));
    } catch (e) {
      if (e.code === "ENOENT") return fallback;
      throw new Error(`superagent-mode: ${name} 无法解析: ${e.message}`);
    }
  };
  const write = (name, value) => {
    const target = file(name);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    const tmp = target + ".tmp";
    fs.writeFileSync(tmp, JSON.stringify(value, null, 2));
    fs.renameSync(tmp, target);
  };
  const now = () => new Date().toISOString();
  let stateLockDepth = 0;
  const withStateLock = (fn) => {
    if (stateLockDepth > 0) return fn();
    return withFileLock(stateDir, () => {
      const v = verifyEventLog(stateDir);
      if (!v.ok) {
        const e = v.errors[0];
        throw new Error(`superagent-mode: events.jsonl 校验失败（第 ${e.line} 行：${e.message}），拒绝写入`);
      }
      stateLockDepth++;
      try { return fn(); } finally { stateLockDepth--; }
    });
  };
  const evActor = (item) => ({ sessionId: item?.sessionId ?? null, cwd: item?.cwd ?? null });

  const loadWI = () => read("workitems.json", { seq: 0, items: [] });
  const loadAT = () => read("attention.json", { seq: 0, items: [] });

  function appendToArchive(prefix, items) {
    if (!items.length) return [];
    const byMonth = new Map();
    for (const it of items) {
      const ym = monthBucket(it.resolvedAt || it.updatedAt || it.createdAt);
      if (!byMonth.has(ym)) byMonth.set(ym, []);
      byMonth.get(ym).push(it);
    }
    fs.mkdirSync(archiveDir(), { recursive: true });
    const filesWritten = [];
    for (const [ym, batch] of byMonth.entries()) {
      const rel = path.join("archive", `${prefix}-${ym}.json`);
      let existing = { items: [] };
      try {
        const parsed = read(rel, { items: [] });
        if (parsed && Array.isArray(parsed.items)) existing = parsed;
      } catch {
        existing = { items: [] };
      }
      const byId = new Map();
      for (const x of existing.items) {
        if (x && x.id) byId.set(x.id, x);
      }
      for (const x of batch) {
        if (x && x.id) byId.set(x.id, x);
      }
      const merged = [...byId.values()].sort((a, b) =>
        parseIsoMs(a.createdAt || a.updatedAt) - parseIsoMs(b.createdAt || b.updatedAt)
      );
      write(rel, { month: ym, updatedAt: now(), items: merged });
      filesWritten.push(rel);
    }
    return filesWritten;
  }

  /** 有界终态归档：绝不归档任何未结 WI/AT；终态保留 24h 内回执以及（≤keepRecentTerminals 且 ≤maxAgeDays）条目，其余按月迁入 archive/，seq 单调不断号。 */
  function archiveTerminals(opts = {}) {
    return withStateLock(() => {
    const maxAgeDays = Number.isFinite(Number(opts.maxAgeDays))
      ? Math.max(0, Number(opts.maxAgeDays))
      : DEFAULT_ARCHIVE_POLICY.maxAgeDays;
    const keepRecent = Number.isFinite(Number(opts.keepRecentTerminals))
      ? Math.max(0, Math.round(Number(opts.keepRecentTerminals)))
      : DEFAULT_ARCHIVE_POLICY.keepRecentTerminals;
    const nowMs = Number.isFinite(Number(opts.nowMs)) ? Number(opts.nowMs) : Date.now();
    const maxAgeMs = maxAgeDays * DAY_MS;

    const splitItems = (items, isTerminal, tsOf) => {
      const active = [];
      const terminals = [];
      for (const it of items || []) {
        if (isTerminal(it)) terminals.push(it);
        else active.push(it);
      }
      terminals.sort((a, b) => parseIsoMs(tsOf(b)) - parseIsoMs(tsOf(a)));
      const keepTerm = [];
      const moveTerm = [];
      for (let i = 0; i < terminals.length; i++) {
        const it = terminals[i];
        const ageMs = Math.max(0, nowMs - parseIsoMs(tsOf(it)));
        const within24h = ageMs < DAY_MS;
        const withinRecentWindow = i < keepRecent && (maxAgeMs === 0 ? false : ageMs <= maxAgeMs);
        if (within24h || withinRecentWindow) keepTerm.push(it);
        else moveTerm.push(it);
      }
      // 维持原创建顺序便于阅读
      const kept = [...active, ...keepTerm].sort((a, b) =>
        parseIsoMs(a.createdAt || a.updatedAt) - parseIsoMs(b.createdAt || b.updatedAt)
      );
      return { kept, archived: moveTerm };
    };

    const wiDb = loadWI();
    const wiSplit = splitItems(wiDb.items, (i) => TERMINAL_WI_STATUSES.has(i.status), (i) => i.updatedAt || i.createdAt);
    let wiFiles = [];
    if (wiSplit.archived.length) {
      wiFiles = appendToArchive("workitems", wiSplit.archived);
      write("workitems.json", { seq: wiDb.seq, items: wiSplit.kept });
      for (const it of wiSplit.archived) {
        appendEventUnlocked(stateDir, {
          actor: evActor(it), activity: "workitem.archive", target: it.id,
          before: it, after: { archived: true },
        });
      }
    }

    const atDb = loadAT();
    const atSplit = splitItems(atDb.items, (a) => a.resolvedAt !== null && a.resolvedAt !== undefined, (a) => a.resolvedAt || a.createdAt);
    let atFiles = [];
    if (atSplit.archived.length) {
      atFiles = appendToArchive("attention", atSplit.archived);
      write("attention.json", { seq: atDb.seq, items: atSplit.kept });
      for (const it of atSplit.archived) {
        appendEventUnlocked(stateDir, {
          actor: evActor(it), activity: "attention.archive", target: it.id,
          before: it, after: { archived: true },
        });
      }
    }

    return {
      archivedWorkitems: wiSplit.archived.length,
      keptWorkitems: wiSplit.kept.length,
      archivedAttention: atSplit.archived.length,
      keptAttention: atSplit.kept.length,
      archiveFiles: [...wiFiles, ...atFiles],
    };
    });
  }

  function findArchivedWorkitem(id) {
    const dir = archiveDir();
    let files = [];
    try {
      files = fs.readdirSync(dir).filter((f) => /^workitems-\d{4}-\d{2}\.json$/.test(f)).sort().reverse();
    } catch {
      return undefined;
    }
    for (const f of files) {
      try {
        const parsed = read(path.join("archive", f), null);
        const hit = parsed && Array.isArray(parsed.items) ? parsed.items.find((i) => i && i.id === id) : undefined;
        if (hit) return hit;
      } catch { /* ignore */ }
    }
    return undefined;
  }

  function openWorkitem({ title, request, authorization, kind, detail, scope, sessionId, cwd, source, progress }) {
    return withStateLock(() => {
      const db = loadWI();
      const ts = now();
      const item = {
        id: `WI-${++db.seq}`,
        title: String(title ?? "未命名工单"),
        request: String(request ?? ""),
        authorization: String(authorization ?? "explicit"),
        kind: String(kind ?? "task"),
        detail: String(detail ?? ""),
        scope: String(scope ?? "project"),
        sessionId: sessionId == null ? null : String(sessionId),
        cwd: normCwd(cwd),
        source: String(source ?? "agent"),
        status: "open",
        assignee: null,
        blockedReason: null,
        progress: progress ? [{ at: ts, note: String(progress) }] : [],
        result: null,
        createdAt: ts,
        updatedAt: ts,
        revision: 1,
      };
      db.items.push(item);
      write("workitems.json", db);
      appendEventUnlocked(stateDir, {
        actor: evActor(item), activity: "workitem.open", target: item.id, before: null, after: item,
      });
      return item;
    });
  }

  function transitionWorkitem(id, patch, opts = {}) {
    return withStateLock(() => {
      const db = loadWI();
      const item = db.items.find((i) => i.id === id);
      if (!item) throw new Error(`superagent-mode: 工单不存在 ${id}`);
      const expectedRevision = opts.expectedRevision ?? patch.expectedRevision;
      if (expectedRevision !== undefined && Number(expectedRevision) !== (item.revision ?? 0)) {
        throw new Error(`superagent-mode: 工单 ${id} revision 不匹配（当前 ${item.revision ?? 0}，期望 ${expectedRevision}），请重新读取后再写`);
      }
      const before = structuredClone(item);
      let enteredBlocked = false;
      if (patch.status && patch.status !== item.status) {
        const allowed = TRANSITIONS[item.status] || [];
        if (!allowed.includes(patch.status)) {
          throw new Error(`superagent-mode: 状态机禁止 ${item.status} → ${patch.status}`);
        }
        item.status = patch.status;
        enteredBlocked = patch.status === "blocked";
        if (patch.status !== "blocked") item.blockedReason = null;
      }
      if (patch.blockedReason !== undefined) item.blockedReason = patch.blockedReason == null ? null : String(patch.blockedReason);
      if (patch.assignee !== undefined) item.assignee = patch.assignee;
      if (patch.cwd !== undefined && !item.cwd) item.cwd = normCwd(patch.cwd);
      if (patch.note) item.progress.push({ at: now(), note: String(patch.note) });
      if (patch.result !== undefined) item.result = patch.result;
      item.updatedAt = now();
      item.revision = (item.revision ?? 0) + 1;
      write("workitems.json", db);
      appendEventUnlocked(stateDir, {
        actor: evActor(item),
        activity: patch.status ? `workitem.${patch.status}` : "workitem.update",
        target: item.id, before, after: item,
      });
      // blocked = 待人信号：自动登记 attention（透传 sessionId 与 cwd，避免无归属孤儿项）
      if (enteredBlocked) {
        addAttention({
          kind: "help",
          workitemId: item.id,
          sessionId: item.sessionId,
          cwd: item.cwd,
          question: String(patch.blockedReason || item.detail || item.title),
          source: { type: "session", id: item.sessionId, title: item.title },
        });
      }
      return item;
    });
  }

  const listWorkitems = ({ status } = {}) => {
    const items = loadWI().items;
    return status ? items.filter((i) => i.status === status) : items;
  };
  const getWorkitem = (id) => loadWI().items.find((i) => i.id === id) ?? findArchivedWorkitem(id);

  function addAttention({ kind, workitemId, question, sessionId, cwd, source, sourceRef }) {
    return withStateLock(() => {
      const valid = ["decision", "review", "help", "approval"];
      if (!valid.includes(kind)) throw new Error(`superagent-mode: attention kind 非法 ${kind}`);
      const linkedWi = workitemId ? getWorkitem(workitemId) : null;
      const effSessionId = sessionId != null
        ? String(sessionId)
        : (source && source.id != null ? String(source.id) : (linkedWi && linkedWi.sessionId ? String(linkedWi.sessionId) : null));
      const effCwd = normCwd(cwd) ?? normCwd(linkedWi && linkedWi.cwd) ?? null;
      const db = loadAT();
      const questionText = String(question ?? "");
      // 去重：同一 kind + 同一 question + 同一工单的未销账项只留一条（重复登记返回原条目，不占新号）。
      const existing = db.items.find((i) =>
        (i.resolvedAt === null || i.resolvedAt === undefined)
        && i.kind === kind && i.question === questionText
        && (i.workitemId ?? null) === (workitemId ?? null));
      if (existing) return existing;
      const item = {
        id: `AT-${++db.seq}`,
        kind,
        workitemId: workitemId ?? null,
        sessionId: effSessionId,
        cwd: effCwd,
        question: questionText,
        source: source ? { type: String(source.type ?? "session"), id: source.id ?? effSessionId, title: String(source.title ?? "") } : null,
        sourceRef: sourceRef == null ? null : String(sourceRef),
        createdAt: now(), resolvedAt: null, resolution: null,
      };
      db.items.push(item);
      write("attention.json", db);
      appendEventUnlocked(stateDir, {
        actor: evActor(item), activity: "attention.open", target: item.id, before: null, after: item,
      });
      return item;
    });
  }

  /** 销账并留回执（action/note/sessionRef）；resolveAttention 为其无回执别名。 */
  function clearAttention(id, { action, note, sessionRef } = {}) {
    return withStateLock(() => {
      const db = loadAT();
      const item = db.items.find((i) => i.id === id);
      if (!item) throw new Error(`superagent-mode: attention 不存在 ${id}`);
      const before = structuredClone(item);
      item.resolvedAt = now();
      item.resolution = { action: action == null ? null : String(action), note: note == null ? null : String(note), sessionRef: sessionRef == null ? null : String(sessionRef) };
      write("attention.json", db);
      appendEventUnlocked(stateDir, {
        actor: evActor(item), activity: "attention.clear", target: item.id, before, after: item,
      });
      return item;
    });
  }
  const resolveAttention = (id) => clearAttention(id);

  const atAgeHours = (it, nowMs = Date.now()) => Math.max(0, (nowMs - parseIsoMs(it.createdAt)) / 3600000);
  const atIsStale = (it, nowMs = Date.now()) =>
    (it.resolvedAt === null || it.resolvedAt === undefined) && atAgeHours(it, nowMs) > ATTENTION_POLICY.staleHours;

  /**
   * 默认回全部未销账项（包含 >72h 的老化项，绝不静默隐藏）；
   * includeResolved=true 才取回已销账项；includeStale=false 仅供显式筛掉老化项。
   */
  const listAttention = ({ includeResolved = false, includeStale = true } = {}) => {
    const items = loadAT().items;
    const nowMs = Date.now();
    return items.filter((i) => {
      if (!includeResolved && i.resolvedAt !== null && i.resolvedAt !== undefined) return false;
      if (!includeStale && atIsStale(i, nowMs)) return false;
      return true;
    });
  };

  /**
   * 显式管理操作：把未销账且超过阈值（默认 manualArchiveDays=7 天）的 attention
   * 记 stale-archive 回执后按月迁入 archive/。没有任何读路径/定时路径会调用它。
   */
  function archiveStaleAttention({ nowMs = Date.now(), olderThanDays = ATTENTION_POLICY.manualArchiveDays } = {}) {
    return withStateLock(() => {
      const db = loadAT();
      const cutoff = nowMs - Math.max(0, Number(olderThanDays)) * DAY_MS;
      const stale = db.items.filter((i) =>
        (i.resolvedAt === null || i.resolvedAt === undefined) && parseIsoMs(i.createdAt) < cutoff);
      if (!stale.length) return { archived: 0, ids: [], files: [] };
      const stamped = stale.map((i) => ({
        ...i,
        resolvedAt: new Date(nowMs).toISOString(),
        resolution: { action: "stale-archive", note: `超过 ${olderThanDays} 天未销账，由显式管理操作归档（可回查 archive）`, sessionRef: null },
      }));
      const files = appendToArchive("attention", stamped);
      const ids = new Set(stale.map((i) => i.id));
      write("attention.json", { seq: db.seq, items: db.items.filter((i) => !ids.has(i.id)) });
      for (let i = 0; i < stale.length; i++) {
        appendEventUnlocked(stateDir, {
          actor: evActor(stale[i]), activity: "attention.stale_archive", target: stale[i].id,
          before: stale[i], after: stamped[i],
        });
      }
      return { archived: stamped.length, ids: [...ids], files };
    });
  }

  /** 关注项摘要（给 mode_status 用）：计数 + 最老年龄 + 可见窗口 + 被折叠项的数量与 IDs。 */
  function attentionSummary(nowMs = Date.now()) {
    const items = loadAT().items;
    const unresolved = items.filter((i) => i.resolvedAt === null || i.resolvedAt === undefined);
    const active = unresolved.filter((i) => !atIsStale(i, nowMs));
    const stale = unresolved.filter((i) => atIsStale(i, nowMs));
    const oldest = unresolved.reduce((m, i) => Math.max(m, atAgeHours(i, nowMs)), 0);
    const ordered = unresolved.slice().sort((a, b) => {
      const sa = atIsStale(a, nowMs) ? 0 : 1;
      const sb = atIsStale(b, nowMs) ? 0 : 1;
      return sa - sb || parseIsoMs(a.createdAt) - parseIsoMs(b.createdAt);
    });
    const hiddenItems = ordered.slice(ATTENTION_POLICY.maxVisible);
    return {
      active: active.length,
      stale: stale.length,
      unresolved: unresolved.length,
      total: items.length,
      oldestDays: oldest ? Math.round((oldest / 24) * 10) / 10 : 0,
      visible: ordered.slice(0, ATTENTION_POLICY.maxVisible).map((i) => ({
        id: i.id,
        kind: i.kind,
        question: String(i.question ?? "").slice(0, 80),
        workitemId: i.workitemId ?? null,
        ageHours: Math.round(atAgeHours(i, nowMs)),
        aging: atIsStale(i, nowMs),
      })),
      hidden: { count: hiddenItems.length, ids: hiddenItems.map((i) => i.id) },
    };
  }

  /** 销账回执：最近 N 条，含 attentionId 与回执动作（面板结果回执一行）。 */
  const listAttentionReceipts = (limit = 50) =>
    loadAT().items.filter((i) => i.resolvedAt !== null)
      .slice().sort((a, b) => String(b.resolvedAt).localeCompare(String(a.resolvedAt)))
      .slice(0, limit)
      .map((i) => ({ ...i, attentionId: i.id }));

  function loadRules() {
    const raw = read("rules.json", null);
    // 缺失 → 回退内置最小规则库（只覆盖只读/沉淀类，命中仍为 record-only，须人批准）；损坏才 fail-closed。
    if (raw === null) return { ...DEFAULT_RULES, source: "bundled" };
    if (!Array.isArray(raw.rules)) throw new Error("superagent-mode: 规则库损坏");
    return { ...raw, source: "file" };
  }

  /** 显式一次性迁移：把升级前已有的 workitems/attention 仅用哈希锚定为 seq=1，不补造任何旧工单。 */
  function bootstrapBaseline({ actor = { sessionId: null, cwd: null } } = {}) {
    return withStateLock(() => {
      const existing = verifyEventLog(stateDir);
      if (!existing.ok) {
        const e = existing.errors[0];
        throw new Error(`superagent-mode: events.jsonl 校验失败（第 ${e.line} 行：${e.message}），拒绝迁移`);
      }
      if (existing.total > 0) {
        const first = JSON.parse(fs.readFileSync(eventsFile(stateDir), "utf8").split("\n")[0]);
        return { ok: true, already: true, event: first, total: existing.total, lastSeq: existing.lastSeq };
      }
      const digest = (name) => {
        const target = file(name);
        let raw;
        try {
          raw = fs.readFileSync(target);
        } catch (e) {
          if (e.code === "ENOENT") return { sha256: null, bytes: 0, seq: null, count: 0, missing: true };
          throw e;
        }
        let parsed;
        try {
          parsed = JSON.parse(raw.toString("utf8"));
        } catch (e) {
          throw new Error(`superagent-mode: ${name} 无法解析，不能 bootstrap baseline: ${e.message}`);
        }
        return {
          sha256: crypto.createHash("sha256").update(raw).digest("hex"),
          bytes: raw.length,
          seq: parsed && Number.isFinite(Number(parsed.seq)) ? Number(parsed.seq) : null,
          count: parsed && Array.isArray(parsed.items) ? parsed.items.length : 0,
        };
      };
      const after = { workitems: digest("workitems.json"), attention: digest("attention.json") };
      const event = appendEventUnlocked(stateDir, {
        actor, activity: "baseline.import", target: "state", before: null, after,
      });
      return { ok: true, already: false, event, total: 1, lastSeq: 1 };
    });
  }

  function snapshot() {
    const nowMs = Date.now();
    const wis = loadWI().items;
    let rulesState = "ok";
    let rulesCount = 0;
    let rulesSource = null;
    try {
      const rules = loadRules();
      rulesCount = rules.rules.length;
      rulesSource = rules.source ?? "file";
    } catch (e) {
      rulesState = /缺失/.test(e.message) ? "missing" : "corrupt";
    }
    const inFlight = wis.filter((i) => ["assigned", "working"].includes(i.status));
    const open = wis.filter((i) => i.status === "open");
    const blocked = wis.filter((i) => i.status === "blocked");
    const at = attentionSummary(nowMs);
    const ev = verifyEventLog(stateDir);
    return {
      generatedAt: now(),
      workitems: {
        total: wis.length,
        inFlight: inFlight.length,
        open: open.length,
        blocked: blocked.length,
        terminal: wis.filter((i) => TERMINAL_WI_STATUSES.has(i.status)).length,
        focus: [...inFlight, ...open, ...blocked].slice(0, ATTENTION_POLICY.maxVisible)
          .map((i) => ({ id: i.id, title: i.title, status: i.status, updatedAt: i.updatedAt })),
      },
      attention: at,
      rules: { state: rulesState, count: rulesCount, source: rulesSource },
      events: {
        state: !ev.exists ? "missing" : (ev.ok ? "ok" : "broken"),
        total: ev.total,
        lastSeq: ev.lastSeq,
        firstBadLine: ev.firstBadLine,
      },
      policy: { attention: ATTENTION_POLICY },
    };
  }

  return {
    openWorkitem, transitionWorkitem, listWorkitems, getWorkitem,
    addAttention, clearAttention, resolveAttention, listAttention, listAttentionReceipts,
    attentionSummary, archiveStaleAttention,
    archiveTerminals,
    bootstrapBaseline, loadRules, snapshot,
  };
}
