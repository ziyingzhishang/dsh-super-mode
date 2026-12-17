#!/usr/bin/env node
/**
 * test/lock-race.mjs — S-14 / S-32 锁租约正式并发回归测试。
 *
 * 自包含（子进程 + 文件屏障，零概率 sleep），验证 withFileLock 修复后的四条核心断言：
 *   T1 活着但 mtime 老化的慢写者不被抢占（竞争者 fail-closed 超时，不进入临界区）
 *   T2 死/陈旧锁可安全回收（owner 持有者已死 → 原子 rename 认领后获取成功）
 *   T3 仅当前锁主可释放：旧持有者 finally 不误删后继者锁（token 不匹配 → NO-OP）
 *   T4 抢锁失败者不回滚存活写者的未决事务（store 层 recoverTransaction 不被触发）
 * 另附端到端 E2E：两个 store 并发写同一 stateDir，事件链始终可验证、计数不丢。
 *
 * 用法：node test/lock-race.mjs [--runs N]   # 默认 N=100
 * 退出码：0=全部通过；非零=存在失败（打印首个失败详情）。
 * 说明：不接入 package.json（由 Lead 稍后接入），先直接 node 运行验证。
 */
import { spawn, spawnSync } from "node:child_process";
import {
  existsSync, mkdtempSync, rmSync, mkdirSync, writeFileSync, readFileSync, utimesSync,
} from "node:fs";
import { fileURLToPath } from "node:url";
import os from "node:os";
import path from "node:path";
import { withFileLock, STATE_LOCK, LOCK_OWNER_FILE, StaleLockError, verifyEventLog } from "../lib/eventlog.js";
import { beginTransaction, hasPendingTransaction } from "../lib/txn.js";
import { createStore } from "../lib/store.js";

const SELF = fileURLToPath(import.meta.url);
const sleeper = new Int32Array(new SharedArrayBuffer(4));
const sleepSync = (ms) => Atomics.wait(sleeper, 0, 0, ms);
const lockPathOf = (stateDir) => path.join(stateDir, STATE_LOCK);
const ownerPathOf = (stateDir) => path.join(stateDir, STATE_LOCK, LOCK_OWNER_FILE);

// 子进程锁超时（fail-closed 用短超时，避免 15s 真实等待）
const CHILD_ENV = {
  ...process.env,
  SUPERAGENT_MODE_LOCK_TIMEOUT_MS: "400",
  SUPERAGENT_MODE_LOCK_STALE_MS: "150",
};

// ===== 极简断言 =====
let passCount = 0;
const failures = [];
function check(cond, label) {
  if (cond) passCount++;
  else failures.push(label);
  return cond;
}
function failSummary() {
  return failures.length ? `FAILED: ${failures.join(" | ")}` : `ALL PASS (${passCount} checks)`;
}

// ===== 文件屏障 =====
const barrierFile = (dir, name) => path.join(dir, name);
const signalBarrier = (dir, name) => writeFileSync(barrierFile(dir, name), String(Date.now()));
function waitBarrier(dir, name, timeoutMs = 10000) {
  const f = barrierFile(dir, name);
  const deadline = Date.now() + timeoutMs;
  while (!existsSync(f)) {
    if (Date.now() >= deadline) throw new Error(`屏障超时: ${name}`);
    sleepSync(5);
  }
}

// ===== 子进程角色 =====
function parseArgs(argv) {
  const o = { runs: 100 };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--runs") o.runs = Math.max(1, Number(argv[++i]) || 1);
    else if (a === "--role") o.role = argv[++i];
    else if (a === "--stateDir") o.stateDir = argv[++i];
    else if (a === "--barrierDir") o.barrierDir = argv[++i];
    else if (a === "--outFile") o.outFile = argv[++i];
    else if (a === "--txn") o.txn = argv[++i];
    else if (a === "--prefix") o.prefix = argv[++i];
    else if (a === "--count") o.count = argv[++i];
  }
  return o;
}
const writeOut = (outFile, obj) => writeFileSync(outFile, JSON.stringify(obj));

/** T1/T4 写者：真实 withFileLock 持锁 + 可选 beginTransaction，mtime 老化后阻塞等待竞争者。 */
function roleLiveWriter({ stateDir, barrierDir, outFile, txn }) {
  const result = { acquired: false, pendingBefore: null, pendingAfter: null };
  withFileLock(stateDir, (lease) => {
    result.acquired = true;
    if (txn) {
      beginTransaction(stateDir);
      result.pendingBefore = hasPendingTransaction(stateDir);
    }
    const aged = new Date(Date.now() - 60_000);
    utimesSync(lease.lockPath, aged, aged); // 等价模拟持锁 >staleMs
    signalBarrier(barrierDir, "writer-holds");
    waitBarrier(barrierDir, "competitor-done");
    if (txn) result.pendingAfter = hasPendingTransaction(stateDir);
  });
  writeOut(outFile, result);
}

/** T1 竞争者：直接 withFileLock，短超时，应 fail-closed（StaleLockError 超时）。 */
function roleCompetitor({ stateDir, barrierDir, outFile }) {
  waitBarrier(barrierDir, "writer-holds");
  let acquired = false;
  let errName = null;
  try {
    withFileLock(stateDir, () => { acquired = true; }, { timeoutMs: 400, staleMs: 150 });
  } catch (e) {
    errName = e?.name ?? "Error";
  }
  signalBarrier(barrierDir, "competitor-done");
  writeOut(outFile, { acquired, errName });
}

/** T4 竞争者：真实 store 写路径，短超时，应 fail-closed 且不回滚写者未决事务。 */
function roleStoreCompetitor({ stateDir, barrierDir, outFile }) {
  waitBarrier(barrierDir, "writer-holds");
  let acquired = false;
  let errName = null;
  try {
    const store = createStore(stateDir);
    store.openWorkitem({ title: "race", request: "race", cwd: stateDir, authorization: { basis: "explicit", quote: "race" } });
    acquired = true;
  } catch (e) {
    errName = e?.name ?? "Error";
  }
  signalBarrier(barrierDir, "competitor-done");
  writeOut(outFile, { acquired, errName });
}

function spawnChild(role, stateDir, barrierDir, extra = {}, env = CHILD_ENV) {
  const outFile = path.join(barrierDir, `${role}.out.json`);
  const args = [SELF, "--role", role, "--stateDir", stateDir, "--barrierDir", barrierDir, "--outFile", outFile];
  for (const [k, v] of Object.entries(extra)) args.push(`--${k}`, String(v));
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, args, { stdio: ["ignore", "ignore", "inherit"], env });
    child.on("error", reject);
    child.on("exit", (code) => {
      if (code !== 0) return reject(new Error(`子进程 ${role} 退出码 ${code}`));
      try { resolve(JSON.parse(readFileSync(outFile, "utf8"))); } catch (e) { reject(e); }
    });
  });
}

/** E2E 写者：连续 openWorkitem count 次（真实 store 写路径，与其他写者并发争锁）。 */
function roleE2eWriter({ stateDir, outFile, prefix, count }) {
  const store = createStore(stateDir);
  const n = Math.max(1, Number(count) || 1);
  for (let i = 0; i < n; i++) {
    store.openWorkitem({ title: `${prefix}-${i}`, request: "e2e", cwd: stateDir, authorization: { basis: "explicit", quote: "e2e" } });
  }
  writeOut(outFile, { count: n });
}

// ===== 四个核心断言子测试 =====
async function t1_liveHolderNotPreempted() {
  const stateDir = mkdtempSync(path.join(os.tmpdir(), "lr-t1-"));
  const barrierDir = mkdtempSync(path.join(os.tmpdir(), "lr-t1b-"));
  const w = spawnChild("live-writer", stateDir, barrierDir, { txn: 0 });
  const c = spawnChild("competitor", stateDir, barrierDir);
  const [wr, cr] = await Promise.all([w, c]);
  rmSync(stateDir, { recursive: true, force: true });
  rmSync(barrierDir, { recursive: true, force: true });
  return check(wr.acquired === true, "T1 写者进入临界区")
    && check(cr.acquired === false, "T1 竞争者未进入临界区")
    && check(cr.errName === "StaleLockError", "T1 竞争者 fail-closed(StaleLockError)");
}

async function t4_storeTxnNotRolledBack() {
  const stateDir = mkdtempSync(path.join(os.tmpdir(), "lr-t4-"));
  const barrierDir = mkdtempSync(path.join(os.tmpdir(), "lr-t4b-"));
  const w = spawnChild("live-writer", stateDir, barrierDir, { txn: 1 });
  const c = spawnChild("store-competitor", stateDir, barrierDir);
  const [wr, cr] = await Promise.all([w, c]);
  rmSync(stateDir, { recursive: true, force: true });
  rmSync(barrierDir, { recursive: true, force: true });
  return check(wr.pendingBefore === true, "T4 写者持未决事务(before)")
    && check(cr.acquired === false, "T4 竞争者未抢到锁")
    && check(cr.errName === "StaleLockError", "T4 竞争者 fail-closed(StaleLockError)")
    && check(wr.pendingAfter === true, "T4 存活写者未决事务未被回滚(after)");
}

function t2_deadHolderReclaimed() {
  const stateDir = mkdtempSync(path.join(os.tmpdir(), "lr-t2-"));
  mkdirSync(lockPathOf(stateDir), { recursive: true });
  // 制造一个「已死持有者」的锁：用一个已退出的子进程 pid
  const dead = spawnSync(process.execPath, ["-e", ""]);
  writeFileSync(ownerPathOf(stateDir), JSON.stringify({
    token: "dead-token", pid: dead.pid, bootId: "dead-boot",
    hostname: null, createdAt: new Date(Date.now() - 60_000).toISOString(), leaseMs: 15000,
  }));
  const aged = new Date(Date.now() - 60_000);
  utimesSync(lockPathOf(stateDir), aged, aged);
  let acquired = false;
  try {
    withFileLock(stateDir, () => { acquired = true; }, { timeoutMs: 2000, staleMs: 150 });
  } catch (e) {
    rmSync(stateDir, { recursive: true, force: true });
    return check(false, `T2 死锁回收抛错: ${e.message}`);
  }
  const cleaned = !existsSync(lockPathOf(stateDir));
  rmSync(stateDir, { recursive: true, force: true });
  return check(acquired === true, "T2 死锁被安全回收后获取成功")
    && check(cleaned, "T2 回收后锁已释放清理");
}

function t3_onlyOwnerReleases() {
  const stateDir = mkdtempSync(path.join(os.tmpdir(), "lr-t3-"));
  withFileLock(stateDir, (lease) => {
    // 模拟后继者接管：把 owner token 换成别的（此刻旧持有者已非锁主）
    writeFileSync(ownerPathOf(stateDir), JSON.stringify({ token: "successor-token", pid: process.pid, bootId: "other" }));
    void lease;
  });
  const stillExists = existsSync(lockPathOf(stateDir));
  const ownerAfter = (() => {
    try { return JSON.parse(readFileSync(ownerPathOf(stateDir), "utf8")); } catch { return null; }
  })();
  rmSync(stateDir, { recursive: true, force: true });
  return check(stillExists, "T3 旧持有者 finally 不误删后继者锁")
    && check(ownerAfter?.token === "successor-token", "T3 后继者 token 未被破坏");
}

// ===== 端到端：两个 store 并发写，事件链可验证且计数不丢 =====
async function e2e_concurrentWrites() {
  const stateDir = mkdtempSync(path.join(os.tmpdir(), "lr-e2e-"));
  const barrierDir = mkdtempSync(path.join(os.tmpdir(), "lr-e2eb-"));
  // 并发写者用默认 env（15s 超时），避免正常争锁被 400ms 误判 fail-closed
  const a = spawnChild("e2e-writer", stateDir, barrierDir, { prefix: "A", count: 5 }, process.env);
  const b = spawnChild("e2e-writer", stateDir, barrierDir, { prefix: "B", count: 5 }, process.env);
  await Promise.all([a, b]);
  const store = createStore(stateDir);
  const items = store.listWorkitems();
  const chain = verifyEventLog(stateDir);
  const ok = items.length === 10 && chain.ok;
  rmSync(stateDir, { recursive: true, force: true });
  rmSync(barrierDir, { recursive: true, force: true });
  return check(ok, `E2E 并发写后计数=${items.length} 且事件链可验证`);
}

// ===== 入口 =====
const opts = parseArgs(process.argv.slice(2));
switch (opts.role) {
  case "live-writer": roleLiveWriter({ ...opts, txn: Number(opts.txn || 0) }); break;
  case "competitor": roleCompetitor(opts); break;
  case "store-competitor": roleStoreCompetitor(opts); break;
  case "e2e-writer": roleE2eWriter(opts); break;
  default: {
    const runs = opts.runs;
    console.log(`test/lock-race.mjs：${runs} 轮锁租约回归`);
    const t0 = Date.now();
    for (let r = 1; r <= runs; r++) {
      if (!(await t1_liveHolderNotPreempted()) && failures.length) break;
      if (!(await t4_storeTxnNotRolledBack()) && failures.length) break;
      if (!t2_deadHolderReclaimed() && failures.length) break;
      if (!t3_onlyOwnerReleases() && failures.length) break;
      if (r % 25 === 0) console.log(`  ... ${r}/${runs} 轮`);
    }
    if (!failures.length) {
      console.log(`  E2E 并发写（单次）...`);
      await e2e_concurrentWrites();
    }
    const dt = ((Date.now() - t0) / 1000).toFixed(1);
    console.log(`\n${failSummary()} · 耗时 ${dt}s`);
    if (failures.length) {
      console.error(failures.map((f) => `  ✗ ${f}`).join("\n"));
      process.exitCode = 1;
    } else {
      console.log(`  ${runs} 轮无 flaky，全部断言通过`);
    }
  }
}
