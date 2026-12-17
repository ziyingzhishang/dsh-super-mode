/** 存储核心：目录/读写/事务锁/账本加载/归档原语。领域 factory 通过 ctx 注入复用，无跨领域依赖。 */
import fs from "node:fs";
import path from "node:path";
import { assertSchemaSupported, withSchema } from "../schema.js";
import { withFileLock, verifyEventLog } from "../eventlog.js";
import { beginTransaction, commitTransaction, rollbackTransaction, recoverTransaction } from "../txn.js";
import { verifyState } from "../integrity.js";
import { monthBucket, parseIsoMs } from "./util.js";

export function createStoreCore(stateDir, { forceReadOnly = false } = {}) {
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

  return {
    stateDir, readOnly, file, archiveDir, read, write, now,
    withStateLock, evActor, loadWI, loadAT, appendToArchive, findArchivedWorkitem,
  };
}
