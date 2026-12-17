/** superagent-mode 状态库：workitems（状态机）/attention/rules，JSON 原子写。 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { DEFAULT_RULES } from "./rules.default.js";
import { appendEventUnlocked, withFileLock, verifyEventLog, stateDigest, latestEvent, eventsFile } from "./eventlog.js";
import { beginTransaction, commitTransaction, rollbackTransaction, recoverTransaction } from "./txn.js";
import { verifyState } from "./integrity.js";
import { SCHEMA_VERSION, assertSchemaSupported, withSchema } from "./schema.js";
import { resolvePolicy } from "../core/auto-accept/policy.js";

export { SCHEMA_VERSION, assertSchemaSupported, withSchema };

/** 唯一目录解析器：显式参数 > SUPERAGENT_MODE_DIR > DSH_HOME/superagent-mode > ~/.dsh/superagent-mode（便于测试与跨仓复用）。 */
export function resolveStateDir(...args) {
  let override, env = process.env, home = os.homedir();
  if (typeof args[0] === "string") override = args[0];
  else if (args[0] && typeof args[0] === "object") {
    override = args[0].stateDir;
    env = args[0].env ?? env;
    home = args[0].home ?? home;
  }
  if (override) return path.resolve(String(override));
  if (env.SUPERAGENT_MODE_DIR) return path.resolve(String(env.SUPERAGENT_MODE_DIR));
  if (env.DSH_HOME) return path.resolve(String(env.DSH_HOME), "superagent-mode");
  return path.resolve(home, ".dsh", "superagent-mode");
}

export function defaultStateDir(env = process.env, home = os.homedir()) {
  return resolveStateDir({ env, home });
}

/** 两个环境变量都设却指向不同目录时可见提示；优先级仍按 resolveStateDir 执行。 */
export function stateDirWarnings(env = process.env) {
  const warnings = [];
  if (env.SUPERAGENT_MODE_DIR && env.DSH_HOME) {
    const explicit = path.resolve(String(env.SUPERAGENT_MODE_DIR));
    const derived = path.resolve(String(env.DSH_HOME), "superagent-mode");
    if (explicit !== derived) {
      warnings.push(`SUPERAGENT_MODE_DIR=${explicit} 覆盖了 DSH_HOME 推导目录 ${derived}`);
    }
  }
  return warnings;
}

const TRANSITIONS = {
  open: ["assigned", "working", "blocked", "done", "failed", "cancelled"],
  assigned: ["working", "blocked", "done", "failed", "cancelled"],
  working: ["blocked", "done", "failed", "cancelled"],
  blocked: ["working", "done", "failed", "cancelled"],   // 受阻可恢复/可终态
  done: [],
  failed: [],
  cancelled: [],
};

const TERMINAL_WI_STATUSES = new Set(["done", "failed", "cancelled"]);
const RESULT_ARTIFACT_KINDS = new Set(["file", "url", "commit", "command"]);
const CLEAR_OUTCOMES = new Set(["decided", "approved", "rejected", "verified", "answered", "obsolete"]);
const CLEAR_SOURCES = new Set(["agent-report", "user-message", "host-confirm"]);
const ACCEPTANCE_VERDICTS = new Set(["accepted", "rejected"]);
const ACCEPTANCE_BY_TYPES = new Set(["user", "host"]);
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

/** 归档月份分区：可解析 ISO 时间戳（YYYY-MM 前缀且月份 01–12）返回其年月；否则确定性归入 `unknown`（不回退「当前月」，避免归档边界随运行日期漂移）。 */
export function monthBucket(iso) {
  const s = String(iso ?? "");
  const m = /^(\d{4})-(\d{2})/.exec(s);
  if (!m) return "unknown";
  const month = Number(m[2]);
  if (month < 1 || month > 12) return "unknown";
  return m[0];
}

function isPlainObject(v) {
  return v !== null && typeof v === "object" && !Array.isArray(v);
}

function nonEmptyText(v) {
  return typeof v === "string" && v.trim().length > 0;
}

function contractError(message) {
  return new Error(`superagent-mode: ${message}`);
}

function artifactReference(a) {
  for (const key of ["path", "url", "ref", "command"]) {
    if (nonEmptyText(a?.[key])) return a[key].trim();
  }
  return null;
}

/**
 * Phase2 写入合同：done 的 result 必须是可核对的结构化回执，至少含一个 evidence。
 * 返回值不丢失调用方提供的字段；缺失的数组规范成 []，并检查路径存在性（可选校验 sha256）。
 */
function normalizeDoneResult(input, { cwd, at, prehashedEvidence }) {
  if (!isPlainObject(input)) {
    throw contractError("done 必须提供 result 对象：{summary, artifacts[], checks[], limitations[]}");
  }
  const summary = typeof input.summary === "string" ? input.summary.trim() : "";
  if (!summary) throw contractError("done 必须提供非空的 result.summary");
  const list = (key) => {
    if (input[key] === undefined) return [];
    if (!Array.isArray(input[key])) throw contractError(`result.${key} 必须是数组`);
    return input[key];
  };

  const artifacts = list("artifacts").map((a, i) => {
    if (!isPlainObject(a)) throw contractError(`result.artifacts[${i}] 必须是对象`);
    const kind = a.kind == null ? "file" : String(a.kind);
    if (!RESULT_ARTIFACT_KINDS.has(kind)) {
      throw contractError(`result.artifacts[${i}].kind 必须是 file|url|commit|command`);
    }
    if (!artifactReference(a)) {
      throw contractError(`result.artifacts[${i}] 必须有非空 path/url/ref/command`);
    }
    if (kind === "file" && !nonEmptyText(a.path)) {
      throw contractError(`result.artifacts[${i}] file 证据必须有非空 path`);
    }
    return { ...a, kind };
  });

  const checks = list("checks").map((c, i) => {
    if (!isPlainObject(c)) throw contractError(`result.checks[${i}] 必须是对象`);
    if (!nonEmptyText(c.command)) throw contractError(`result.checks[${i}] 必须有非空 command`);
    if (!Number.isInteger(c.exitCode)) throw contractError(`result.checks[${i}].exitCode 必须是整数`);
    return { ...c, evidence: c.evidence == null ? "" : String(c.evidence) };
  });

  const references = list("references").map((r, i) => {
    if (nonEmptyText(r)) return r.trim();
    if (isPlainObject(r) && artifactReference(r)) return r;
    throw contractError(`result.references[${i}] 必须是非空字符串或带 path/url/ref/command 的对象`);
  });
  if (!artifacts.length && !checks.length && !references.length) {
    throw contractError("done 的 result 至少需要 1 个 evidence（artifact / check / reference）");
  }

  const limitations = list("limitations").map((x, i) => {
    if (!nonEmptyText(x)) throw contractError(`result.limitations[${i}] 必须是非空字符串`);
    return x.trim();
  });

  const evidence = artifacts.map((a, index) => {
    const ref = artifactReference(a);
    const row = { index, kind: a.kind, ref, exists: null };
    if (a.kind === "file") {
      const abs = path.resolve(cwd, a.path);
      row.path = abs;
      const pre = prehashedEvidence?.[index];
      row.exists = pre ? pre.exists : fs.existsSync(abs);
      if (row.exists && nonEmptyText(a.sha256)) {
        const claimed = a.sha256.trim().replace(/^sha256:/i, "").toLowerCase();
        if (pre && (pre.error || pre.sha256)) {
          // S-27：锁外异步预哈希结果，锁内只比较不读文件（缺失/不可读语义不变）
          if (pre.error) row.hashError = pre.error;
          else { row.sha256 = pre.sha256; row.hashMatches = pre.sha256 === claimed; }
        } else {
          // 旧同步路径兼容（未提供预哈希时逐文件 readFileSync + sha256）
          try {
            row.sha256 = crypto.createHash("sha256").update(fs.readFileSync(abs)).digest("hex");
            row.hashMatches = row.sha256 === claimed;
          } catch (e) {
            row.hashError = String(e.message || e);
          }
        }
      }
    }
    return row;
  });

  const result = { ...input, summary, artifacts, checks, limitations };
  if (input.references !== undefined) result.references = references;
  return { result, verification: { state: "unverified", checkedAt: at, evidence } };
}

/**
 * S-27：锁外异步预哈希 file 证据——在进入同步锁之前用 fs.promises + 有界并发计算文件 sha256，
 * 把结果作为可选入参传给 transitionWorkitem，使同步锁内只比较/写入、不再 readFileSync + 同步 sha256。
 *
 * 返回与 artifacts 对齐的数组：file 项为 { exists, sha256, error }，非 file / 非法项为 null。
 * 哈希算法/结果与旧同步路径（readFileSync + createHash）逐字节一致；缺失/不可读语义不变
 * （exists=false 或 error 记入，不抛错）。artifact 校验仍由 normalizeDoneResult 在锁内完成。
 *
 * @param {Array} artifacts result.artifacts
 * @param {{ cwd?: string, concurrency?: number }} opts cwd 用于相对路径解析；concurrency 有界并发（默认 4）
 */
export async function prehashFileEvidence(artifacts, { cwd, concurrency = 4 } = {}) {
  const base = nonEmptyText(cwd) ? cwd : ".";
  const list = Array.isArray(artifacts) ? artifacts : [];
  const results = new Array(list.length).fill(null);
  const jobs = [];
  for (let i = 0; i < list.length; i++) {
    const a = list[i];
    if (!isPlainObject(a)) continue;
    const kind = a.kind == null ? "file" : String(a.kind);
    if (kind !== "file" || !nonEmptyText(a.path)) continue;
    jobs.push({ i, abs: path.resolve(base, a.path), claimed: a.sha256 });
  }
  if (!jobs.length) return results;
  const workers = Math.min(Math.max(1, Number(concurrency) || 1), jobs.length);
  let cursor = 0;
  const worker = async () => {
    while (cursor < jobs.length) {
      const job = jobs[cursor++];
      const r = { exists: false, sha256: null, error: null };
      try { await fs.promises.stat(job.abs); r.exists = true; } catch { r.exists = false; }
      if (r.exists && nonEmptyText(job.claimed)) {
        try {
          const data = await fs.promises.readFile(job.abs);
          r.sha256 = crypto.createHash("sha256").update(data).digest("hex");
        } catch (e) {
          r.error = String(e.message || e);
        }
      }
      results[job.i] = r;
    }
  };
  await Promise.all(Array.from({ length: workers }, () => worker()));
  return results;
}

/** 旧数据不补写：读出时只加兼容视图。done 永远不是 accepted。 */
function workitemView(item) {
  if (!item) return item;
  if (item.status !== "done") return { ...item, authorization: authorizationView(item.authorization) };
  const acceptance = item.acceptance ?? null;
  let state = item.version == null || !isPlainObject(item.result) ? "legacy-unverified" : "unverified";
  if (acceptance?.verdict) {
    if (acceptance.basedOnRevision !== (item.revision ?? 0)) state = "stale-acceptance";
    else state = acceptance.verdict;
  }
  return {
    ...item,
    authorization: authorizationView(item.authorization),
    version: item.version ?? 1,
    acceptance,
    verification: { ...(isPlainObject(item.verification) ? item.verification : {}), state },
  };
}

const AUTH_BASES = new Set(["explicit", "rule"]);

/** 授权只是有来源的自证：verified 恒 false；旧自由文本保留但明确标 legacy-unverified。 */
function authorizationView(auth) {
  if (typeof auth === "string") {
    return { basis: "legacy", value: auth, legacy: auth, verified: false, state: "legacy-unverified" };
  }
  if (isPlainObject(auth)) {
    return { ...auth, verified: false, legacy: false, state: "agent-self-reported" };
  }
  return auth ?? null;
}

function normalizeAuthorization(auth) {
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

function workitemQuality(items) {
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
    staleAcceptanceDone: countState("stale-acceptance"),
    unacceptedDone: done.length - countState("accepted"),
  };
}

function resolutionView(item) {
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

function attentionView(item) {
  if (!item) return item;
  return { ...item, ...resolutionView(item) };
}

export function createStore(stateDir, { readOnly: forceReadOnly = false } = {}) {
  if (!stateDir) throw new Error("superagent-mode: stateDir is required");
  const readOnly = () => forceReadOnly || String(process.env.SUPERAGENT_MODE_READ_ONLY ?? "").trim() === "1";
  if (!readOnly()) {
    fs.mkdirSync(stateDir, { recursive: true, mode: 0o700 });
    try { fs.chmodSync(stateDir, 0o700); } catch { /* 只读文件系统：不阻止只读查看，写时自然失败 */ }
  }
  const file = (name) => path.join(stateDir, name);
  const archiveDir = () => path.join(stateDir, "archive");
  const read = (name, fallback) => {
    let value;
    try {
      value = JSON.parse(fs.readFileSync(file(name), "utf8"));
    } catch (e) {
      if (e.code === "ENOENT") return fallback;
      throw new Error(`superagent-mode: ${name} 无法解析: ${e.message}`);
    }
    assertSchemaSupported(value, name);
    return value;
  };
  const write = (name, value) => {
    const target = file(name);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    const tmp = target + ".tmp";
    fs.writeFileSync(tmp, JSON.stringify(withSchema(value), null, 2));
    fs.renameSync(tmp, target);
  };
  const now = () => new Date().toISOString();
  let stateLockDepth = 0;
  const withStateLock = (fn, { repair = false } = {}) => {
    if (stateLockDepth > 0) return fn();
    if (readOnly()) throw new Error("superagent-mode: 只读模式（SUPERAGENT_MODE_READ_ONLY=1），写操作已暂停");
    return withFileLock(stateDir, (lease) => {
      recoverTransaction(stateDir);
      const v = verifyEventLog(stateDir);
      if (!v.ok) {
        const e = v.errors[0];
        throw new Error(`superagent-mode: events.jsonl 校验失败（第 ${e.line} 行：${e.message}），拒绝写入`);
      }
      if (!repair) {
        const integrity = verifyState(stateDir);
        if (!integrity.ok) {
          const next = integrity.code === "state_unanchored"
            ? "先运行 verify --state 确认事件链；确认是旧账本后再显式运行 bootstrap"
            : "先运行 verify --state 查明差异原因，修复前不要盲目 reanchor";
          throw new Error(`superagent-mode: ${integrity.message}（拒绝写入；${next}）`);
        }
      }
      beginTransaction(stateDir);
      stateLockDepth++;
      try {
        const result = fn();
        lease.assert(); // fencing：被回收/后继者接管则抛 StaleLockError，不提交半写
        commitTransaction(stateDir);
        return result;
      } catch (e) {
        try {
          rollbackTransaction(stateDir);
        } catch (rollbackErr) {
          throw new Error(`superagent-mode: 写入失败（${e.message || e}），且回滚失败：${rollbackErr.message || rollbackErr}`);
        }
        throw e;
      } finally {
        stateLockDepth--;
      }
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
      files = fs.readdirSync(dir).filter((f) => /^workitems-(?:\d{4}-\d{2}|unknown)\.json$/.test(f)).sort().reverse();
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

  function normalizeAutoAcceptBinding(autoAccept) {
    if (autoAccept === undefined || autoAccept === null) return undefined;
    if (!isPlainObject(autoAccept)) throw contractError("autoAccept 必须是对象");
    const allowed = new Set(["version", "policyId", "policyDigest", "baseHead", "repoRoot", "rootSessionId", "boundAt"]);
    if (Object.keys(autoAccept).some((k) => !allowed.has(k))) throw contractError("autoAccept 含未知字段");
    if (autoAccept.version !== 1) throw contractError("autoAccept.version 必须为 1");
    const policy = resolvePolicy(stateDir, autoAccept.policyId);
    if (autoAccept.policyDigest !== policy.digest) throw contractError("autoAccept 策略摘要不匹配或缺失");
    if (!/^[0-9a-f]{40,64}$/.test(String(autoAccept.baseHead ?? ""))) throw contractError("autoAccept.baseHead 缺失或非法");
    if (typeof autoAccept.repoRoot !== "string" || !path.isAbsolute(autoAccept.repoRoot)) throw contractError("autoAccept.repoRoot 必须是绝对路径");
    if (typeof autoAccept.rootSessionId !== "string" || !autoAccept.rootSessionId) throw contractError("autoAccept.rootSessionId 缺失");
    return { version: 1, policyId: policy.id, policyDigest: policy.digest, baseHead: autoAccept.baseHead,
      repoRoot: autoAccept.repoRoot, rootSessionId: autoAccept.rootSessionId,
      boundAt: typeof autoAccept.boundAt === "string" ? autoAccept.boundAt : now() };
  }

  function openWorkitem({ title, request, authorization, kind, detail, scope, sessionId, cwd, source, progress, autoAccept }) {
    return withStateLock(() => {
      const db = loadWI();
      const ts = now();
      const binding = normalizeAutoAcceptBinding(autoAccept);
      const auth = normalizeAuthorization(authorization);
      if (auth.basis === "rule") {
        const decision = loadRuleDecisions().items.find((d) => d.id === auth.decisionId);
        if (!decision || decision.mode !== "record-only"
          || decision.ruleId !== auth.ruleId || String(decision.rulesVersion) !== String(auth.rulesVersion)) {
          throw contractError("rule 授权引用的 decisionId 不存在、不是 record-only，或与 ruleId/rulesVersion 不匹配");
        }
        auth.decisionAt = decision.at;
      }
      const item = {
        id: `WI-${++db.seq}`,
        title: String(title ?? "未命名工单"),
        request: String(request ?? ""),
        authorization: auth,
        kind: String(kind ?? "task"),
        detail: String(detail ?? ""),
        scope: String(scope ?? "project"),
        sessionId: sessionId == null ? null : String(sessionId),
        cwd: normCwd(cwd),
        source: String(source ?? "agent"),
        status: "open",
        version: 2,
        assignee: null,
        blockedReason: null,
        progress: progress ? [{ at: ts, note: String(progress) }] : [],
        result: null,
        createdAt: ts,
        updatedAt: ts,
        revision: 1,
        ...(binding ? { autoAccept: binding } : {}),
      };
      db.items.push(item);
      write("workitems.json", db);
      appendEventUnlocked(stateDir, {
        actor: evActor(item), activity: "workitem.open", target: item.id, before: null, after: item,
      });
      return item;
    });
  }

  /**
   * acceptance 是独立于执行者自报的验收记录；不得通过 workitem 工具写入。
   * 记录永远绑定写入时的 revision；任何后续 revision 变化都会自动显示 stale-acceptance。
   */
  function recordAcceptance(id, acceptance = {}) {
    return withStateLock(() => {
      const db = loadWI();
      const item = db.items.find((i) => i.id === id);
      if (!item) throw contractError(`工单不存在 ${id}`);
      if (item.status !== "done") throw contractError("只有 done 工单可以验收");
      if (item.version == null || !isPlainObject(item.result)) {
        throw contractError("旧结构 result 无 evidence，不能补写验收（保持 legacy-unverified）");
      }
      if (!ACCEPTANCE_VERDICTS.has(acceptance.verdict)) throw contractError("acceptance.verdict 必须是 accepted|rejected");
      if (!ACCEPTANCE_BY_TYPES.has(acceptance.byType)) throw contractError("acceptance.byType 必须是 user|host");
      if (!nonEmptyText(acceptance.by)) throw contractError("acceptance 必须提供非空 by");
      const note = acceptance.note === undefined || acceptance.note === null ? "" : acceptance.note;
      if (typeof note !== "string") throw contractError("acceptance.note 必须是字符串");
      if (acceptance.commandId !== undefined && !nonEmptyText(acceptance.commandId)) {
        throw contractError("acceptance.commandId 必须是非空字符串");
      }
      const basedOnRevision = acceptance.basedOnRevision ?? item.revision ?? 0;
      if (!Number.isInteger(basedOnRevision)) throw contractError("acceptance.basedOnRevision 必须是整数");
      if (basedOnRevision !== (item.revision ?? 0)) {
        throw contractError(`acceptance 绑定的 revision 已过期（当前 ${item.revision ?? 0}，基于 ${basedOnRevision}），请重新读取`);
      }
      const at = acceptance.at === undefined ? now() : String(acceptance.at);
      if (!nonEmptyText(at) || Number.isNaN(Date.parse(at))) throw contractError("acceptance.at 必须是可解析的时间");
      const before = structuredClone(item);
      item.acceptance = {
        verdict: acceptance.verdict,
        byType: acceptance.byType,
        by: acceptance.by.trim(),
        at,
        basedOnRevision,
        note: note.trim(),
        ...(acceptance.commandId === undefined ? {} : { commandId: acceptance.commandId.trim() }),
      };
      write("workitems.json", db);
      appendEventUnlocked(stateDir, {
        actor: evActor(item), activity: "workitem.acceptance", target: item.id, before, after: item,
      });
      return workitemView(item);
    });
  }
  const setAcceptance = recordAcceptance;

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
      if (TERMINAL_WI_STATUSES.has(item.status)) {
        throw contractError(`工单 ${id} 已是终态 ${item.status}，不能再修改；验收请用 acceptance 独立通路`);
      }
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
      if (patch.status === "assigned" && !nonEmptyText(patch.assignee)) {
        throw contractError("assign 必须带非空 assignee");
      }
      if (patch.assignee !== undefined) item.assignee = nonEmptyText(patch.assignee) ? patch.assignee.trim() : patch.assignee;
      if (patch.cwd !== undefined && !item.cwd) item.cwd = normCwd(patch.cwd);
      if (patch.note) item.progress.push({ at: now(), note: String(patch.note) });
      const ts = now();
      if (patch.status === "done") {
        if (!nonEmptyText(item.cwd)) {
          throw contractError("done 必须有 cwd；请从 exec scope 提供，拿不到就 blocked 并登记 help");
        }
      const checked = normalizeDoneResult(patch.result, { cwd: item.cwd, at: ts, prehashedEvidence: opts.prehashedEvidence });
        item.result = checked.result;
        item.verification = checked.verification;
        item.acceptance = null;
      } else if (patch.status === "failed") {
        if (patch.result !== undefined) throw contractError("failed 必须写 reason，不得写 result");
        if (!nonEmptyText(patch.reason)) throw contractError("failed 必须提供非空 reason");
        item.reason = patch.reason.trim();
        item.result = null;
      } else if (patch.status === "cancelled") {
        // 人工结束不是完成，也不是失败：保留原因和进度，但清掉完成态证据，
        // 避免界面把旧的 result/verification 当成有效交付。
        if (patch.result !== undefined) throw contractError("cancelled 必须写 reason，不得写 result");
        item.reason = nonEmptyText(patch.reason) ? patch.reason.trim() : "用户手动结束";
        item.result = null;
        item.acceptance = null;
        delete item.verification;
        item.endedAt = ts;
        item.endedBy = nonEmptyText(patch.endedBy) ? patch.endedBy.trim() : "local-user";
        if (nonEmptyText(patch.endCommandId)) item.endCommandId = patch.endCommandId.trim();
      } else if (patch.result !== undefined) {
        throw contractError("只有 done 才能写 result");
      }
      item.updatedAt = ts;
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

  /**
   * 人工结束是宿主命令的独立通路：不经过模型工具、不要求 revision，
   * 但只能影响非终态工单。对已是终态的工单保持幂等，交由命令层重新发布
   * 当前快照，以便修复可能滞后的会话投影。
   */
  function endWorkitem(id, opts = {}) {
    return withStateLock(() => {
      const db = loadWI();
      const item = db.items.find((i) => i.id === id);
      if (!item) throw new Error(`superagent-mode: 工单不存在 ${id}`);
      if (TERMINAL_WI_STATUSES.has(item.status)) {
        return { item, changed: false };
      }
      const updated = transitionWorkitem(id, {
        status: "cancelled",
        reason: opts.reason,
        endedBy: opts.endedBy,
        endCommandId: opts.commandId,
      }, { expectedRevision: item.revision });
      return { item: updated, changed: true };
    });
  }

  const listWorkitems = ({ status } = {}) => {
    const all = loadWI().items;
    const items = all;
    const filtered = status ? items.filter((i) => i.status === status) : items;
    const views = filtered.map(workitemView);
    // quality 是整个账本的缺口度量；status 过滤只筛返回条目，不改变分母。
    views.quality = workitemQuality(all);
    return views;
  };
  const getWorkitem = (id) => {
    const item = loadWI().items.find((i) => i.id === id) ?? findArchivedWorkitem(id);
    return workitemView(item);
  };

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

  /** 销账并留可追溯回执。没有回执不能再“清掉就算完”；resolveAttention 不再是无回执别名。 */
  function clearAttention(id, receipt = {}) {
    const { outcome, note, by, at, source = "agent-report", quote, sessionRef } = receipt;
    if (!CLEAR_OUTCOMES.has(outcome)) {
      throw contractError(`attention clear 必须提供 outcome（${[...CLEAR_OUTCOMES].join("|")}）`);
    }
    if (!nonEmptyText(note)) throw contractError("attention clear 必须提供非空 note");
    if (!nonEmptyText(by)) throw contractError("attention clear 必须提供非空 by");
    if (!CLEAR_SOURCES.has(source)) throw contractError("attention clear 的 source 非法");
    if (!nonEmptyText(quote)) {
      if (source !== "agent-report") throw contractError("user-message / host-confirm 回执必须提供非空 quote");
    }
    const stamp = at === undefined ? now() : String(at);
    if (!nonEmptyText(stamp) || Number.isNaN(Date.parse(stamp))) {
      throw contractError("attention clear 的 at 必须是可解析的时间");
    }
    return withStateLock(() => {
      const db = loadAT();
      const item = db.items.find((i) => i.id === id);
      if (!item) throw new Error(`superagent-mode: attention 不存在 ${id}`);
      if (item.resolvedAt !== null && item.resolvedAt !== undefined) {
        throw contractError(`attention ${id} 已销账，不能覆盖原回执`);
      }
      const before = structuredClone(item);
      item.resolvedAt = stamp;
      item.resolution = {
        action: outcome,
        outcome,
        note: note.trim(),
        by: by.trim(),
        at: stamp,
        source,
        quote: nonEmptyText(quote) ? quote.trim() : note.trim(),
        sessionRef: sessionRef == null ? null : String(sessionRef),
        verification: "recorded_by_agent",
      };
      write("attention.json", db);
      appendEventUnlocked(stateDir, {
        actor: evActor(item), activity: "attention.clear", target: item.id, before, after: item,
      });
      return item;
    });
  }
  const resolveAttention = (id, receipt) => clearAttention(id, receipt);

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
    }).map(attentionView);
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
        resolution: {
          action: "stale-archive",
          outcome: "obsolete",
          note: `超过 ${olderThanDays} 天未销账，由显式管理操作归档（可回查 archive）`,
          by: "system:explicit-archive",
          at: new Date(nowMs).toISOString(),
          source: "agent-report",
          quote: "explicit archiveStaleAttention() invocation",
          sessionRef: null,
          verification: "recorded_by_agent",
        },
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
      .map((i) => ({ ...attentionView(i), attentionId: i.id }));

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

  /** 显式迁移：无事件时写 baseline；旧链缺状态摘要时追加 state.checkpoint。默认不抹平摘要不一致。 */
  function bootstrapBaseline({ actor = { sessionId: null, cwd: null }, reanchor = false } = {}) {
    return withStateLock(() => {
      const existing = verifyEventLog(stateDir);
      if (!existing.ok) {
        const e = existing.errors[0];
        throw new Error(`superagent-mode: events.jsonl 校验失败（第 ${e.line} 行：${e.message}），拒绝迁移`);
      }
      const actual = stateDigest(stateDir);
      if (existing.total > 0) {
        const first = JSON.parse(fs.readFileSync(eventsFile(stateDir), "utf8").split("\n")[0]);
        const last = latestEvent(stateDir);
        if (last?.state?.digest === actual.digest) {
          return { ok: true, already: true, event: first, total: existing.total, lastSeq: existing.lastSeq };
        }
        if (last?.state && !reanchor) {
          throw new Error("superagent-mode: 最近事件的状态摘要与当前状态不一致；先查 verify --state，只有经人工确认后才可用 reanchor=true 重新锚定");
        }
        const event = appendEventUnlocked(stateDir, {
          actor, activity: "state.checkpoint", target: "state",
          before: last?.state ? { digest: last.state.digest } : null,
          after: { digest: actual.digest, files: actual.files, counts: actual.counts },
        });
        return { ok: true, already: false, checkpoint: true, event, total: existing.total + 1, lastSeq: event.seq };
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
    }, { repair: true });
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
    const integrity = verifyState(stateDir);
    const paused = readOnly();
    return {
      generatedAt: now(),
      service: {
        readOnly: paused, paused, stateDir,
        pathWarnings: stateDirWarnings(),
        schemaVersion: SCHEMA_VERSION,
      },
      workitems: {
        total: wis.length,
        quality: workitemQuality(wis),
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
        integrity: integrity.code,
        integrityOk: integrity.ok,
        stateMismatches: integrity.mismatches ?? [],
      },
      policy: { attention: ATTENTION_POLICY },
    };
  }

  return {
    openWorkitem, transitionWorkitem, endWorkitem, listWorkitems, getWorkitem, recordAcceptance, setAcceptance,
    addAttention, clearAttention, resolveAttention, listAttention, listAttentionReceipts,
    attentionSummary, archiveStaleAttention,
    archiveTerminals,
    bootstrapBaseline, loadRules, loadRuleDecisions, recordRuleDecision, snapshot,
    isReadOnly: readOnly,
  };
}
