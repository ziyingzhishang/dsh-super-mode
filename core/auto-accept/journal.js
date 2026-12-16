/** Phase 1 shadow log: one private, atomically rewritten JSON record per attempt.
 *
 * Path: `${stateDir}/auto-accept-shadow/<workitemId>-r<revision>.json`.
 * `claim()` uses O_EXCL on that final path, so (itemId, revision) has exactly one
 * attempt across processes. The record is durable before any reviewer starts.
 * Records are never written under the reviewed repository, and never touch
 * `workitems.json`.
 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

export const SHADOW_DIR = "auto-accept-shadow";
export const SHADOW_SCHEMA = 1;

function assertWorkitemId(id) {
  if (typeof id !== "string" || !/^WI-\d+$/.test(id)) throw new Error(`非法工单 id：${String(id)}`);
}
function recordName(workitemId, revision) {
  assertWorkitemId(workitemId);
  if (!Number.isInteger(revision) || revision < 0) throw new Error("非法工单 revision");
  return `${workitemId}-r${revision}.json`;
}

export class ShadowJournal {
  constructor({ stateDir, dir = path.join(stateDir, SHADOW_DIR), fsImpl = fs }) {
    this.stateDir = stateDir;
    this.dir = dir;
    this.fs = fsImpl;
  }

  _ensureDir() {
    this.fs.mkdirSync(this.dir, { recursive: true, mode: 0o700 });
    try { this.fs.chmodSync(this.dir, 0o700); } catch {}
  }

  _atomicWrite(file, record) {
    const tmp = path.join(this.dir, `.tmp-${process.pid}-${crypto.randomBytes(6).toString("hex")}`);
    const text = JSON.stringify(record, null, 2) + "\n";
    const fd = this.fs.openSync(tmp, "wx", 0o600);
    try {
      this.fs.writeFileSync(fd, text, "utf8");
      try { this.fs.fsyncSync(fd); } catch {}
    } finally { this.fs.closeSync(fd); }
    try {
      this.fs.chmodSync(tmp, 0o600);
      this.fs.renameSync(tmp, file);
    } catch (e) { try { this.fs.unlinkSync(tmp); } catch {} throw e; }
  }

  /** Atomically claim (workitemId, revision) and durably write the pending record. */
  claim({ workitemId, revision, record }) {
    this._ensureDir();
    const file = path.join(this.dir, recordName(workitemId, revision));
    let fd;
    try {
      fd = this.fs.openSync(file, "wx", 0o600);
    } catch (e) {
      if (e.code === "EEXIST") return { claimed: false, record: this.readFile(file), file };
      throw e;
    }
    try {
      this.fs.writeFileSync(fd, JSON.stringify(record, null, 2) + "\n", "utf8");
      try { this.fs.fsyncSync(fd); } catch {}
    } finally { this.fs.closeSync(fd); }
    try { this.fs.chmodSync(file, 0o600); } catch {}
    return { claimed: true, record, file };
  }

  /** Replace an already-claimed record atomically (0600, never following a symlink). */
  update(record) {
    const file = path.join(this.dir, recordName(record.workitemId, record.itemRevision));
    let st;
    try { st = this.fs.lstatSync(file); } catch (e) { throw new Error(`影子记录不存在：${path.basename(file)}（${e.code}）`); }
    if (st.isSymbolicLink() || !st.isFile()) throw new Error("影子记录必须是普通文件");
    this._atomicWrite(file, record);
    return record;
  }

  readFile(file) {
    try { return JSON.parse(this.fs.readFileSync(file, "utf8")); } catch { return null; }
  }

  list() {
    let names;
    try { names = this.fs.readdirSync(this.dir); } catch (e) { if (e.code === "ENOENT") return []; throw e; }
    return names.filter((n) => /^WI-\d+-r\d+\.json$/.test(n)).sort().map((n) => this.readFile(path.join(this.dir, n))).filter(Boolean);
  }

  /** A malformed or unreadable existing record still blocks a second attempt. */
  hasAttempt(workitemId, revision) {
    try { this.fs.lstatSync(path.join(this.dir, recordName(workitemId, revision))); return true; } catch (e) { return e.code !== "ENOENT"; }
  }

  /**
   * After a real host restart, pending/running records are marked once and never
   * retried. Guard rails: a record from this live process (same pid + process
   * start epoch) is left alone, so a second plugin instance in the same host
   * cannot misclassify an in-flight attempt.
   */
  recoverInterrupted({ pid = process.pid, startedAt = Date.now() - process.uptime() * 1000, isAlive = (p) => {
    try { process.kill(p, 0); return true; } catch (e) { return e.code === "EPERM"; }
  } } = {}) {
    const changed = [];
    for (const rec of this.list()) {
      if (!rec || rec.status === "finished" || rec.status === "host_interrupted") continue;
      if (rec.host?.pid === pid && Math.abs((rec.host.startedAt ?? 0) - startedAt) < 2000) continue;
      if (rec.host?.pid && rec.host.pid !== pid && isAlive(rec.host.pid)) continue;
      if (rec.host?.pid && rec.host.pid === pid && Math.abs((rec.host.startedAt ?? 0) - startedAt) >= 2000) {
        // PID was reused by this new host; old attempt is definitively dead.
      }
      const now = new Date().toISOString();
      const next = { ...rec, status: "host_interrupted", outcome: "cancelled", reason: "host_interrupted",
        message: "宿主在影子复核完成前重启或退出；不会自动重跑", finishedAt: now, updatedAt: now };
      this.update(next);
      changed.push(next);
    }
    return changed;
  }
}
