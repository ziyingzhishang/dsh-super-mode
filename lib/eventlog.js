/** v1.0.2 事件溯源：append-only JSONL + SHA-256 哈希链 + 跨进程文件锁。
 * 事件链只证明「本文件所载序列未被改」，不证明参与者的真实身份或执行结果。
 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

export const EVENT_SCHEMA = 1;
export const GENESIS_PREV = "0".repeat(64);
export const STATE_LOCK = ".state.lock";

const sleeper = new Int32Array(new SharedArrayBuffer(4));
const sleepSync = (ms) => Atomics.wait(sleeper, 0, 0, ms);
const sha256 = (text) => crypto.createHash("sha256").update(text).digest("hex");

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

/** 跨进程互斥：mkdir 原子建锁；超时/持锁过久都 fail-closed。 */
export function withFileLock(stateDir, fn, { timeoutMs = 15000, staleMs = 30000 } = {}) {
  fs.mkdirSync(stateDir, { recursive: true });
  const lockPath = path.join(stateDir, STATE_LOCK);
  const deadline = Date.now() + timeoutMs;
  let attempt = 0;
  while (true) {
    try {
      fs.mkdirSync(lockPath);
      break;
    } catch (e) {
      if (e.code !== "EEXIST") throw e;
      try {
        const st = fs.statSync(lockPath);
        if (Date.now() - st.mtimeMs > staleMs) {
          fs.rmSync(lockPath, { recursive: true, force: true });
          continue;
        }
      } catch (statErr) {
        if (statErr.code === "ENOENT") continue;
        throw statErr;
      }
      if (Date.now() >= deadline) {
        throw new Error(`superagent-mode: 获取写锁超时（${STATE_LOCK}，${timeoutMs}ms）`);
      }
      sleepSync(Math.min(5 + attempt, 30));
      attempt++;
    }
  }
  try {
    return fn();
  } finally {
    fs.rmSync(lockPath, { recursive: true, force: true });
  }
}

/**
 * 必须在 withFileLock 内调用。先验证已有链，坏链只能人工修复、绝不继续追加。
 * 分配 seq + 追加事件与上一条形成同一哈希链。
 */
export function appendEventUnlocked(stateDir, draft) {
  const v = verifyEventLog(stateDir);
  if (!v.ok) {
    const e = v.errors[0];
    throw new Error(`superagent-mode: events.jsonl 校验失败（第 ${e.line} 行：${e.message}），拒绝追加`);
  }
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
  const event = { ...body, hash: calculateHash(body) };
  fs.appendFileSync(eventsFile(stateDir), `${JSON.stringify(event)}\n`, "utf8");
  return event;
}

export function appendEvent(stateDir, draft) {
  return withFileLock(stateDir, () => appendEventUnlocked(stateDir, draft));
}
