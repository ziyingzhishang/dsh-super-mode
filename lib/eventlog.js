/** v1.0.2 事件溯源：append-only JSONL + SHA-256 哈希链 + 跨进程文件锁。
 * 事件链只证明「本文件所载序列未被改」，不证明参与者的真实身份或执行结果。
 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import os from "node:os";

export const EVENT_SCHEMA = 1;
export const GENESIS_PREV = "0".repeat(64);
export const STATE_LOCK = ".state.lock";
export const LOCK_OWNER_FILE = "owner.json";
/** 回收者闸门目录名：串行化「判定陈旧 + rename 认领」，消除双回收者竞抢陈旧锁的 TOCTOU。 */
const REAP_GATE = STATE_LOCK + ".reap";

/** 锁租约失效/陈旧锁无法安全回收时抛出的错误（fail-closed）。 */
export class StaleLockError extends Error {
  constructor(message) {
    super(message);
    this.name = "StaleLockError";
  }
}

const sleeper = new Int32Array(new SharedArrayBuffer(4));
const sleepSync = (ms) => Atomics.wait(sleeper, 0, 0, ms);
const sha256 = (text) => crypto.createHash("sha256").update(text).digest("hex");
/** 本进程实例随机标识：与 pid 组合用于跨进程锁的存活判定诊断，抵御 PID 复用误判。 */
const PROCESS_BOOT_ID = crypto.randomBytes(16).toString("hex");

/**
 * 每 stateDir 一份「已校验链尾」快照（仅本进程内存态）。append 据此做增量尾校验：
 * 当 events.jsonl 的 identity(ino)/size/mtime 与快照完全一致时，视为未被外部改动，
 * 直接信任快照的 head/lastSeq 做 O(1) 追加；否则回退全链 verifyEventLog。
 * 首次、文件替换、截断、外部改动、损坏都走全链，坏链 fail-closed——绝不跳过中间/尾部校验。
 */
const verifiedTailCache = new Map();

/** 确定性 JSON：对象键排序，数组保留顺序；用于让哈希跨机器可复算。 */
export function canonicalJson(value) {
  if (value === null) return "null";
  if (Array.isArray(value)) {
    return `[${value.map((v) => (v === undefined ? "null" : canonicalJson(v))).join(",")}]`;
  }
  if (typeof value === "object") {
    return `{${Object.keys(value).filter((k) => value[k] !== undefined).sort()
      .map((k) => `${JSON.stringify(k)}:${canonicalJson(value[k])}`).join(",")}}`;
  }
  if (typeof value === "undefined") return "null";
  return JSON.stringify(value);
}

/** hash = sha256(prevHash + canonicalJson(事件去掉 hash 字段))。 */
export function calculateHash(event) {
  const { hash: _hash, ...body } = event;
  return sha256(`${body.prevHash ?? ""}${canonicalJson(body)}`);
}

export const eventsFile = (stateDir) => path.join(stateDir, "events.jsonl");

/**
 * 只读校验。任何改动/删行/重排都会留下 evidence，返回第一条错的物理行号。
 * 读操作不创建文件、不修改任何内容。
 */
export function verifyEventLog(stateDir) {
  const file = eventsFile(stateDir);
  let raw;
  try {
    raw = fs.readFileSync(file, "utf8");
  } catch (e) {
    if (e.code === "ENOENT") {
      return { ok: true, exists: false, total: 0, lastSeq: 0, head: null, errors: [], firstBadLine: null };
    }
    throw e;
  }
  const errors = [];
  if (raw === "") {
    return { ok: true, exists: true, total: 0, lastSeq: 0, head: null, errors, firstBadLine: null };
  }
  const lines = raw.split("\n");
  if (lines[lines.length - 1] === "") lines.pop();
  let prevHash = GENESIS_PREV;
  let lastSeq = 0;
  let head = null;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const lineNo = i + 1;
    let ev;
    if (line.trim() === "") {
      errors.push({ line: lineNo, code: "empty_line", message: `第 ${lineNo} 行为空` });
      continue;
    }
    try {
      ev = JSON.parse(line);
    } catch {
      errors.push({ line: lineNo, code: "invalid_json", message: `第 ${lineNo} 行不是合法 JSON` });
      continue;
    }
    if (!ev || typeof ev !== "object" || Array.isArray(ev)) {
      errors.push({ line: lineNo, code: "invalid_event", message: `第 ${lineNo} 行不是事件对象` });
      continue;
    }
    if (ev.schema !== EVENT_SCHEMA) {
      errors.push({ line: lineNo, code: "schema_mismatch", message: `第 ${lineNo} 行 schema=${JSON.stringify(ev.schema)}，期望 ${EVENT_SCHEMA}` });
    }
    if (ev.seq !== lineNo) {
      errors.push({ line: lineNo, code: "seq_mismatch", message: `第 ${lineNo} 行 seq=${JSON.stringify(ev.seq)}，期望 ${lineNo}` });
    }
    if (ev.prevHash !== prevHash) {
      errors.push({ line: lineNo, code: "chain_mismatch", message: `第 ${lineNo} 行 prevHash 与上一条 hash 不衔接` });
    }
    if (typeof ev.hash !== "string" || ev.hash !== calculateHash(ev)) {
      errors.push({ line: lineNo, code: "hash_mismatch", message: `第 ${lineNo} 行 hash 与内容不符` });
    }
    if (!Number.isInteger(ev.seq) || ev.seq > lastSeq) lastSeq = ev.seq;
    head = typeof ev.hash === "string" ? ev.hash : head;
    prevHash = typeof ev.hash === "string" ? ev.hash : null;
  }
  return {
    ok: errors.length === 0,
    exists: true,
    total: lines.length,
    lastSeq,
    head,
    errors,
    firstBadLine: errors[0]?.line ?? null,
  };
}

const lockOwnerPath = (lockPath) => path.join(lockPath, LOCK_OWNER_FILE);
const reapGatePath = (stateDir) => path.join(stateDir, REAP_GATE);

/** 读锁目录内的 owner 元数据；缺失返回 null（崩溃于建锁与写 owner 之间的孤儿锁），损坏则 fail-closed 抛错。 */
function readOwner(lockPath) {
  let raw;
  try {
    raw = fs.readFileSync(lockOwnerPath(lockPath), "utf8");
  } catch (e) {
    if (e.code === "ENOENT") return null;
    throw new StaleLockError(`superagent-mode: 锁 owner 元数据不可读，拒绝猜测：${e.message}`);
  }
  let owner;
  try {
    owner = JSON.parse(raw);
  } catch (e) {
    throw new StaleLockError(`superagent-mode: 锁 owner 元数据损坏，拒绝猜测：${e.message}`);
  }
  if (!owner || typeof owner.token !== "string" || !owner.token || !Number.isInteger(owner.pid)) {
    throw new StaleLockError(`superagent-mode: 锁 owner 元数据结构非法，拒绝猜测`);
  }
  return owner;
}

/** 持有者进程是否存活：ESRCH=已死；EPERM/其他=存在（保守视为存活，fail-closed）；同进程=存活。 */
function isProcessAlive(pid) {
  if (pid === process.pid) return true;
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    if (e.code === "ESRCH") return false;
    return true;
  }
}

/**
 * 原子认领陈旧锁：把锁目录 rename 到唯一墓碑路径（同目录 rename 原子，多个竞争者只有一个成功），
 * 校验移走的确实是我们判定的陈旧锁（owner token 一致），再清理墓碑。绝不 rm 原路径。
 * 若误移了被并发替换的新鲜锁（防御性，正常闸门串行下不可达），立即 rename 回原路径并放弃认领。
 */
function atomicReclaimStaleLock(lockPath, token, expectedOwnerToken) {
  const tombstone = `${lockPath}.reaping.${token}`;
  try {
    fs.renameSync(lockPath, tombstone);
  } catch (e) {
    if (e.code === "ENOENT") return false; // 已被他人认领
    throw e;
  }
  if (expectedOwnerToken) {
    let actual = null;
    try { actual = readOwner(tombstone); } catch { actual = null; }
    if (actual && actual.token !== expectedOwnerToken) {
      // 误移了新鲜锁：恢复原状并放弃（防御性；恢复失败留待 fencing fail-closed）
      try { fs.renameSync(tombstone, lockPath); } catch { /* ignore */ }
      return false;
    }
  }
  try {
    fs.rmSync(tombstone, { recursive: true, force: true });
  } catch { /* 清理失败留待人工，不影响安全性 */ }
  return true;
}

/**
 * 回收者闸门：mkdir 原子互斥，确保同一时刻只有一个回收者处于「重判 + rename」临界区。
 * 取得闸门后写 owner 租约；闸门自身遗留按陈旧死租约回收，回收不了则 fail-closed（超时抛 StaleLockError）。
 */
function acquireReapGate(stateDir, token, deadline, resolvedStale) {
  const gatePath = reapGatePath(stateDir);
  let attempt = 0;
  while (true) {
    try {
      fs.mkdirSync(gatePath);
    } catch (e) {
      if (e.code !== "EEXIST") throw e;
      // 闸门已被占用：判定能否安全回收陈旧闸门
      const owner = readOwner(gatePath); // 缺失=null，损坏=抛 StaleLockError
      let mtimeMs = Date.now();
      try {
        mtimeMs = fs.statSync(gatePath).mtimeMs;
      } catch (se) {
        if (se.code === "ENOENT") continue; // 闸门刚被释放
        throw se;
      }
      const aged = Date.now() - mtimeMs > resolvedStale;
      if (aged && owner && !isProcessAlive(owner.pid)) {
        atomicReclaimStaleLock(gatePath, token, owner.token);
        continue;
      }
      if (Date.now() >= deadline) {
        if (aged && !owner) {
          throw new StaleLockError(`superagent-mode: 回收闸门 ${REAP_GATE} 缺少 owner 元数据且已陈旧，无法安全回收，请人工确认并移除后再试`);
        }
        throw new StaleLockError(`superagent-mode: 获取回收闸门超时（${REAP_GATE}，持有者进程存活或无法证明安全，拒绝抢占）`);
      }
      sleepSync(Math.min(5 + attempt, 30));
      attempt++;
      continue;
    }
    // 取得闸门：写入 owner 租约；失败则释放闸门并抛出（不遗留无主闸门）
    try {
      writeOwner(gatePath, {
        token,
        pid: process.pid,
        bootId: PROCESS_BOOT_ID,
        hostname: (() => { try { return os.hostname(); } catch { return null; } })(),
        createdAt: new Date().toISOString(),
        leaseMs: resolvedStale,
      });
    } catch (e) {
      try { fs.rmSync(gatePath, { recursive: true, force: true }); } catch { /* ignore */ }
      throw e;
    }
    return true;
  }
}

/** 仅当自己仍是闸门持有者（token 匹配）才释放；token 不匹配则 NO-OP（绝不误删后继者闸门）。 */
function releaseReapGate(stateDir, token) {
  const gatePath = reapGatePath(stateDir);
  let cur = null;
  try { cur = readOwner(gatePath); } catch { cur = null; }
  if (cur && cur.token === token) {
    try { fs.rmSync(gatePath, { recursive: true, force: true }); } catch { /* ignore */ }
  }
}

/**
 * 在回收者闸门内串行化「重判 + 认领」：取得闸门后重新读 owner+stat+isProcessAlive，
 * 仅当仍「陈旧且持有者已死」时 rename 认领（rename 后校验墓碑 owner 一致，防御性）。
 * 闸门 finally 释放。返回是否完成认领。
 */
function reclaimStaleLockUnderGate(stateDir, lockPath, token, deadline, resolvedStale) {
  acquireReapGate(stateDir, token, deadline, resolvedStale);
  try {
    const owner = readOwner(lockPath); // 闸门内重读：可能已被其他路径释放/接管
    if (!owner) return false;
    let mtimeMs = Date.now();
    try {
      mtimeMs = fs.statSync(lockPath).mtimeMs;
    } catch (se) {
      if (se.code === "ENOENT") return false; // 刚被释放
      throw se;
    }
    const aged = Date.now() - mtimeMs > resolvedStale;
    if (!aged || isProcessAlive(owner.pid)) return false; // 已非「陈旧死锁」，放弃认领
    return atomicReclaimStaleLock(lockPath, token, owner.token);
  } finally {
    releaseReapGate(stateDir, token);
  }
}

function writeOwner(lockPath, owner) {
  const ownerFile = lockOwnerPath(lockPath);
  const tmp = `${ownerFile}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(owner));
  fs.renameSync(tmp, ownerFile);
}

/**
 * 跨进程互斥：mkdir 原子建锁 + 锁目录内写 owner 租约（token/pid/bootId）。
 * - 释放仅当自己仍是锁主（token 匹配）才删锁，绝不误删后继者锁；
 * - 陈旧回收走原子 rename 认领，且仅当「mtime 已陈旧 + 持有者进程已死」才回收；
 * - 缺 owner 元数据 / 持有者仍存活 / 无法证明安全 → fail-closed（不抢占，超时报 StaleLockError）。
 * fn(lease) 内可调用 lease.assert() 在提交前做 fencing 复核。
 */
export function withFileLock(stateDir, fn, { timeoutMs, staleMs } = {}) {
  const env = process.env;
  const resolvedTimeout = timeoutMs
    ?? (Number(env.SUPERAGENT_MODE_LOCK_TIMEOUT_MS) > 0 ? Number(env.SUPERAGENT_MODE_LOCK_TIMEOUT_MS) : 15000);
  const resolvedStale = staleMs
    ?? (Number(env.SUPERAGENT_MODE_LOCK_STALE_MS) > 0 ? Number(env.SUPERAGENT_MODE_LOCK_STALE_MS) : 30000);

  fs.mkdirSync(stateDir, { recursive: true });
  const lockPath = path.join(stateDir, STATE_LOCK);
  const token = crypto.randomBytes(16).toString("hex");
  const deadline = Date.now() + resolvedTimeout;
  let attempt = 0;

  // 抢锁
  while (true) {
    try {
      fs.mkdirSync(lockPath);
      break;
    } catch (e) {
      if (e.code !== "EEXIST") throw e;
      // 已有锁：读 owner，判定能否安全回收
      const owner = readOwner(lockPath); // 缺失=null，损坏=抛 StaleLockError
      let mtimeMs = Date.now();
      try {
        mtimeMs = fs.statSync(lockPath).mtimeMs;
      } catch (se) {
        if (se.code === "ENOENT") continue; // 锁刚被释放
        throw se;
      }
      const aged = Date.now() - mtimeMs > resolvedStale;
      if (aged && owner && !isProcessAlive(owner.pid)) {
        reclaimStaleLockUnderGate(stateDir, lockPath, token, deadline, resolvedStale);
        continue;
      }
      // 无法安全回收（缺 owner / 持有者存活 / mtime 未陈旧）→ 等待，超时则 fail-closed
      if (Date.now() >= deadline) {
        if (aged && !owner) {
          throw new StaleLockError(`superagent-mode: 锁 ${STATE_LOCK} 缺少 owner 元数据且已陈旧，无法安全回收，请人工确认并移除后再试`);
        }
        throw new StaleLockError(`superagent-mode: 获取写锁超时（${STATE_LOCK}，${resolvedTimeout}ms；持有者进程存活或无法证明安全，拒绝抢占）`);
      }
      sleepSync(Math.min(5 + attempt, 30));
      attempt++;
    }
  }

  // 写入 owner 租约；失败则释放刚抢到的裸锁并抛出（不遗留无主锁）
  const owner = {
    token,
    pid: process.pid,
    bootId: PROCESS_BOOT_ID,
    hostname: (() => { try { return os.hostname(); } catch { return null; } })(),
    createdAt: new Date().toISOString(),
    leaseMs: resolvedTimeout,
  };
  try {
    writeOwner(lockPath, owner);
  } catch (e) {
    try { fs.rmSync(lockPath, { recursive: true, force: true }); } catch { /* ignore */ }
    throw e;
  }

  const lease = {
    token,
    lockPath,
    /** fencing：提交前复核租约，token 不一致（被回收/后继者接管）则抛 StaleLockError。 */
    assert() {
      const cur = readOwner(lockPath);
      if (!cur || cur.token !== token) {
        throw new StaleLockError(`superagent-mode: 锁租约已失效（被回收或后继者接管），拒绝写入`);
      }
    },
  };

  try {
    return fn(lease);
  } finally {
    // 仅当自己仍是锁主才释放；token 不匹配或元数据缺失时 NO-OP（绝不误删后继者锁）
    let cur = null;
    try { cur = readOwner(lockPath); } catch { cur = null; }
    if (cur && cur.token === token) {
      try { fs.rmSync(lockPath, { recursive: true, force: true }); } catch { /* ignore */ }
    }
  }
}

/** events.jsonl 的轻量 identity：ino（文件身份，抵御 rename 替换）+ size + mtimeMs。 */
function statEventsFile(stateDir) {
  try {
    const st = fs.statSync(eventsFile(stateDir));
    return { exists: true, ino: st.ino, size: st.size, mtimeMs: st.mtimeMs };
  } catch (e) {
    if (e.code === "ENOENT") return { exists: false, ino: null, size: 0, mtimeMs: 0 };
    throw e;
  }
}

/**
 * 取得可信链尾 { head, lastSeq, total }，供 append 增量使用：
 * - 无文件 → 空链；
 * - 文件与快照（ino/size/mtime）完全一致 → 信任缓存，O(1)，不读不重哈希全链；
 * - 否则全链 verifyEventLog；坏链抛错（fail-closed，绝不跳过任何损坏）。
 * 每次成功返回后都会把「本次 stat 的 identity + 已校验尾部」写回快照，供下一次复用。
 */
function verifiedTail(stateDir) {
  const st = statEventsFile(stateDir);
  if (!st.exists) {
    const tail = { head: null, lastSeq: 0, total: 0 };
    verifiedTailCache.set(stateDir, { ino: st.ino, size: st.size, mtimeMs: st.mtimeMs, ...tail });
    return tail;
  }
  const cached = verifiedTailCache.get(stateDir);
  const unchanged = cached
    && cached.ino === st.ino
    && cached.size === st.size
    && cached.mtimeMs === st.mtimeMs;
  if (!unchanged) {
    // 追加只进不退：同一文件字节数收缩 = 尾部事件被移除（合法前缀的截断无法靠链哈希自证），
    // 属「未知外部改动」，fail-closed 拒绝，绝不静默回退 seq 重写。
    if (cached && cached.ino === st.ino && st.size < cached.size) {
      throw new Error(`superagent-mode: events.jsonl 被截断（${cached.size} → ${st.size} 字节，追加只进不退），拒绝追加`);
    }
    const v = verifyEventLog(stateDir);
    if (!v.ok) {
      const e = v.errors[0];
      throw new Error(`superagent-mode: events.jsonl 校验失败（第 ${e.line} 行：${e.message}），拒绝追加`);
    }
    const tail = { head: v.head, lastSeq: v.lastSeq, total: v.total };
    verifiedTailCache.set(stateDir, { ino: st.ino, size: st.size, mtimeMs: st.mtimeMs, ...tail });
    return tail;
  }
  return { head: cached.head, lastSeq: cached.lastSeq, total: cached.total };
}

/**
 * 必须在 withFileLock 内调用。先校验已有链（增量尾校验，首次/外部改动/损坏仍全链），
 * 坏链只能人工修复、绝不继续追加。分配 seq + 追加事件与上一条形成同一哈希链。
 */
export function appendEventUnlocked(stateDir, draft) {
  const v = verifiedTail(stateDir);
  const body = {
    schema: EVENT_SCHEMA,
    seq: v.lastSeq + 1,
    at: draft.at ?? new Date().toISOString(),
    actor: {
      sessionId: draft.actor?.sessionId ?? null,
      cwd: draft.actor?.cwd ?? null,
    },
    activity: String(draft.activity ?? "unknown"),
    target: String(draft.target ?? "unknown"),
    before: draft.before ?? null,
    after: draft.after ?? null,
    prevHash: v.head ?? GENESIS_PREV,
  };
  // 每个事件同时锚定写入后的主状态摘要。旧事件没有该字段，仍可通过链校验；
  // verify --state 会把缺摘要报告为待 bootstrap 迁移，而不是假装已核对。
  body.state = stateDigest(stateDir);
  const event = { ...body, hash: calculateHash(body) };
  fs.appendFileSync(eventsFile(stateDir), `${JSON.stringify(event)}\n`, "utf8");
  // 追加成功后把可信链尾推进到本条事件（O(1)），供下一次增量校验；重新 stat 以反映新 size/mtime。
  const st = statEventsFile(stateDir);
  verifiedTailCache.set(stateDir, {
    ino: st.ino, size: st.size, mtimeMs: st.mtimeMs,
    head: event.hash, lastSeq: event.seq, total: v.total + 1,
  });
  return event;
}

export function appendEvent(stateDir, draft) {
  return withFileLock(stateDir, () => appendEventUnlocked(stateDir, draft));
}

/** 主状态文件（含按月归档）的路径集合；rules.json/事件日志/事务目录不在此列。 */
export function listStateFiles(stateDir) {
  const out = [];
  for (const name of ["workitems.json", "attention.json", "rule-decisions.json"]) {
    if (fs.existsSync(path.join(stateDir, name))) out.push(name);
  }
  const ad = path.join(stateDir, "archive");
  let names = [];
  try { names = fs.readdirSync(ad).filter((n) => n.endsWith(".json") && fs.statSync(path.join(ad, n)).isFile()).sort(); } catch (e) { if (e.code !== "ENOENT") throw e; }
  for (const n of names) out.push(`archive/${n}`);
  return out;
}

/**
 * 对主状态的原始字节做 SHA-256 摘要（规范化排序的路径清单再哈希）。
 * 仅用于本地一致性检测；没有外部锚点时，能重算摘要的人也能改写它。
 */
export function stateDigest(stateDir) {
  const files = listStateFiles(stateDir).map((rel) => {
    const raw = fs.readFileSync(path.join(stateDir, rel));
    return { path: rel, sha256: sha256(raw.toString("base64")), bytes: raw.length };
  });
  const totals = { workitems: 0, attention: 0, archived: 0 };
  const meta = {};
  for (const f of files) {
    try {
      const v = JSON.parse(fs.readFileSync(path.join(stateDir, f.path), "utf8"));
      if (Array.isArray(v?.items)) {
        if (f.path === "workitems.json") { totals.workitems = v.items.length; meta.workitems = { seq: v.seq, schemaVersion: v.schemaVersion ?? null }; }
        else if (f.path === "attention.json") { totals.attention = v.items.length; meta.attention = { seq: v.seq, schemaVersion: v.schemaVersion ?? null }; }
        else if (f.path.startsWith("archive/")) totals.archived += v.items.length;
      }
    } catch { /* digest still covers raw bytes; read paths report malformed JSON separately */ }
  }
  return {
    version: 1,
    algorithm: "sha256",
    digest: sha256(canonicalJson(files)),
    files,
    counts: totals,
    meta,
  };
}

export function latestEvent(stateDir) {
  try {
    const lines = fs.readFileSync(eventsFile(stateDir), "utf8").split("\n").filter(Boolean);
    if (!lines.length) return null;
    return JSON.parse(lines[lines.length - 1]);
  } catch (e) {
    if (e.code === "ENOENT") return null;
    throw e;
  }
}
