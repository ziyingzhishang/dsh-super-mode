#!/usr/bin/env node
/**
 * tools/repro-lock-race.mjs — S-14 / S-32 锁缺陷复现/回归脚本。
 *
 * 覆盖两条跨进程文件锁缺陷路径（用子进程 + 文件屏障编排，不用概率 sleep）：
 *
 *   (A) TOCTOU 陈旧锁抢占慢写者 + 抢锁后 recoverTransaction 回滚未决事务（丢更新）
 *       —— lib/eventlog.js withFileLock 旧实现：statSync 判 mtime>30s 后直接 rmSync；
 *           lib/store.js withStateLock 抢到锁后先 recoverTransaction 回滚被抢占写者事务。
 *   (B) 被抢占旧持有者的 finally 无条件 rmSync(lockPath)，误删后继者的新锁
 *       —— lib/eventlog.js withFileLock 旧实现的 finally 不校验自己是否仍是锁主。
 *
 * 语义约定（可翻转成 CI 回归门禁）：
 *   - 打印 `REPRODUCED` 表示该缺陷路径在当前代码上仍触发；
 *   - 退出码非零 = 缺陷仍存在（修复前预期）；退出码 0 = 缺陷已消除（修复后预期）。
 *
 * 修复后行为：场景 A 的抢锁者对「存活慢写者」fail-closed（超时报 StaleLockError，不抢占），
 * 场景 B 的 finally 因 token 不匹配而 NO-OP（不删后继者锁）→ 两条均 NOT REPRODUCED、exit 0。
 *
 * 用法：
 *   node tools/repro-lock-race.mjs [--runs N]   # 默认 N=3，连续跑 N 轮验证确定性
 *   node tools/repro-lock-race.mjs --help
 *
 * 说明：本脚本不改生产代码、不接入 npm test（正式回归见 test/lock-race.mjs）。
 * 「慢写者持锁 >staleMs」用 fs.utimesSync 把锁目录 mtime 回拨到 60s 前来确定性等价模拟
 * —— withFileLock 建锁后不刷新 mtime，真实持锁超时后 mtime 自然老化成「陈旧」，回拨只是压缩等待。
 */
import { spawn } from "node:child_process";
import {
  existsSync, mkdtempSync, rmSync, mkdirSync, writeFileSync, readFileSync, utimesSync,
} from "node:fs";
import { fileURLToPath } from "node:url";
import os from "node:os";
import path from "node:path";
import { withFileLock, STATE_LOCK, LOCK_OWNER_FILE } from "../lib/eventlog.js";
import { beginTransaction, hasPendingTransaction } from "../lib/txn.js";
import { createStore } from "../lib/store.js";

const SELF = fileURLToPath(import.meta.url);
const sleeper = new Int32Array(new SharedArrayBuffer(4));
const sleepSync = (ms) => Atomics.wait(sleeper, 0, 0, ms);
const lockPathOf = (stateDir) => path.join(stateDir, STATE_LOCK);
const ownerPathOf = (stateDir) => path.join(stateDir, STATE_LOCK, LOCK_OWNER_FILE);

// 子进程用短锁超时，使 fail-closed 判定不必真等 15s
const CHILD_ENV = {
  ...process.env,
  SUPERAGENT_MODE_LOCK_TIMEOUT_MS: "500",
  SUPERAGENT_MODE_LOCK_STALE_MS: "150",
};

// ===== 文件屏障（确定性编排，非概率 sleep）=====
const barrierFile = (dir, name) => path.join(dir, name);
const signal = (dir, name) => writeFileSync(barrierFile(dir, name), String(Date.now()));
function waitFor(dir, name, timeoutMs = 20000) {
  const f = barrierFile(dir, name);
  const deadline = Date.now() + timeoutMs;
  while (!existsSync(f)) {
    if (Date.now() >= deadline) throw new Error(`屏障超时: ${name}（${timeoutMs}ms）`);
    sleepSync(10);
  }
}

// ===== 参数与子进程 =====
function parseArgs(argv) {
  const o = { runs: 3 };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--runs") o.runs = Math.max(1, Number(argv[++i]) || 1);
    else if (a === "--role") o.role = argv[++i];
    else if (a === "--stateDir") o.stateDir = argv[++i];
    else if (a === "--barrierDir") o.barrierDir = argv[++i];
    else if (a === "--outFile") o.outFile = argv[++i];
    else if (a === "--help" || a === "-h") o.help = true;
  }
  return o;
}
const writeOut = (outFile, obj) => writeFileSync(outFile, JSON.stringify(obj));

/**
 * 场景 A 写者：真实 withFileLock 持锁 + beginTransaction（未决写），锁 mtime 老化后阻塞等待抢锁者。
 * 修复后抢锁者 fail-closed，本写者的未决事务应保持（pendingAfter=true）。
 */
function roleAWriter({ stateDir, barrierDir, outFile }) {
  const result = { pendingBefore: null, pendingAfter: null };
  withFileLock(stateDir, (lease) => {
    beginTransaction(stateDir); // 进入临界区：未决写事务（半成品写）
    result.pendingBefore = hasPendingTransaction(stateDir); // 预期 true
    const aged = new Date(Date.now() - 60_000);
    utimesSync(lease.lockPath, aged, aged); // 等价模拟「已持锁 >staleMs」
    signal(barrierDir, "a-holds");
    waitFor(barrierDir, "b-done");
    result.pendingAfter = hasPendingTransaction(stateDir); // 修复后仍 true（未被回滚）
  });
  writeOut(outFile, result);
}

/** 场景 A 抢锁者：真实 store 写路径去抢「存活且 mtime 老化」的锁；修复后应 fail-closed。 */
function roleAPreemptor({ stateDir, barrierDir, outFile }) {
  waitFor(barrierDir, "a-holds");
  let preempted = false;
  let errName = null;
  try {
    const store = createStore(stateDir);
    store.openWorkitem({
      title: "repro-preempt", request: "S-14 复现", cwd: stateDir,
      authorization: { basis: "explicit", quote: "repro-lock-race" },
    });
    preempted = true; // 成功写入即说明抢占了存活写者（缺陷仍在）
  } catch (e) {
    errName = e?.name ?? "Error";
  }
  signal(barrierDir, "b-done");
  writeOut(outFile, { preempted, errName });
}

/**
 * 场景 B：旧持有者 finally 是否误删后继者锁。
 * 在持有者临界区内把 owner token 换成后继者的 token（模拟后继者接管），
 * 再退出——修复后 finally 因 token 不匹配而 NO-OP，锁应仍在。
 */
function roleBHolder({ stateDir, outFile }) {
  withFileLock(stateDir, () => {
    writeFileSync(ownerPathOf(stateDir), JSON.stringify({ token: "successor-token", pid: process.pid, bootId: "other" }));
  });
  const lockGone = !existsSync(lockPathOf(stateDir));
  let ownerToken = null;
  try { ownerToken = JSON.parse(readFileSync(ownerPathOf(stateDir), "utf8")).token; } catch { /* ignore */ }
  writeOut(outFile, { lockGone, ownerToken });
}

// ===== 编排器 =====
function spawnChild(role, stateDir, barrierDir) {
  const outFile = path.join(barrierDir, `${role}.out.json`);
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [
      SELF, "--role", role, "--stateDir", stateDir, "--barrierDir", barrierDir, "--outFile", outFile,
    ], { stdio: ["ignore", "inherit", "inherit"], env: CHILD_ENV });
    child.on("error", reject);
    child.on("exit", (code) => {
      if (code !== 0) return reject(new Error(`子进程 ${role} 退出码 ${code}`));
      try { resolve(JSON.parse(readFileSync(outFile, "utf8"))); } catch (e) { reject(e); }
    });
  });
}

async function runScenarioA(run) {
  const stateDir = mkdtempSync(path.join(os.tmpdir(), "sam-race-a-"));
  const barrierDir = mkdtempSync(path.join(os.tmpdir(), "sam-race-a-bar-"));
  const w = spawnChild("a-writer", stateDir, barrierDir);
  const p = spawnChild("a-preemptor", stateDir, barrierDir);
  const [wr, pr] = await Promise.all([w, p]);
  rmSync(stateDir, { recursive: true, force: true });
  rmSync(barrierDir, { recursive: true, force: true });
  // 缺陷(A)仍存在 = 抢锁者成功抢占了存活写者（preempted=true）
  const reproduced = pr.preempted === true;
  return { run, kind: "A: TOCTOU 陈旧锁抢占 + 未决事务回滚", reproduced, detail: { writer: wr, preemptor: pr } };
}

async function runScenarioB(run) {
  const stateDir = mkdtempSync(path.join(os.tmpdir(), "sam-race-b-"));
  const barrierDir = mkdtempSync(path.join(os.tmpdir(), "sam-race-b-bar-"));
  const holder = spawnChild("b-holder", stateDir, barrierDir);
  const h = await holder;
  rmSync(stateDir, { recursive: true, force: true });
  rmSync(barrierDir, { recursive: true, force: true });
  // 缺陷(B)仍存在 = 旧持有者 finally 误删了后继者锁（lockGone=true）
  const reproduced = h.lockGone === true;
  return { run, kind: "B: finally 误删后继者锁", reproduced, detail: { holder: h } };
}

async function main(runs) {
  const results = [];
  for (let r = 1; r <= runs; r++) {
    const a = await runScenarioA(r);
    const b = await runScenarioB(r);
    results.push(a, b);
    console.log(`[run ${r}] ${a.kind} -> ${a.reproduced ? "REPRODUCED" : "NOT REPRODUCED"}`);
    console.log(`    writer pendingBefore=${a.detail.writer.pendingBefore} pendingAfter=${a.detail.writer.pendingAfter} preempted=${a.detail.preemptor.preempted} err=${a.detail.preemptor.errName}`);
    console.log(`[run ${r}] ${b.kind} -> ${b.reproduced ? "REPRODUCED" : "NOT REPRODUCED"}`);
    console.log(`    holder lockGone=${b.detail.holder.lockGone} ownerToken=${b.detail.holder.ownerToken}`);
  }
  const aRepro = results.filter((x) => x.kind.startsWith("A:")).some((x) => x.reproduced);
  const bRepro = results.filter((x) => x.kind.startsWith("B:")).some((x) => x.reproduced);
  console.log("\n===== 汇总 =====");
  console.log(`缺陷 A（TOCTOU 抢占 + 回滚）：${aRepro ? "仍存在（REPRODUCED）" : "已消除（NOT REPRODUCED）"}`);
  console.log(`缺陷 B（finally 误删后继锁）：${bRepro ? "仍存在（REPRODUCED）" : "已消除（NOT REPRODUCED）"}`);
  const bugPresent = aRepro || bRepro;
  console.log(bugPresent ? "结论：锁缺陷仍存在（退出码非零）" : "结论：锁缺陷已消除（退出码 0）");
  process.exitCode = bugPresent ? 1 : 0;
}

// ===== 入口 =====
const opts = parseArgs(process.argv.slice(2));
if (opts.help) {
  console.log(`用法: node tools/repro-lock-race.mjs [--runs N]
  复现 S-14/S-32 两条锁缺陷路径（TOCTOU 陈旧锁抢占 + finally 误删后继锁）。
  退出码：非零=缺陷仍存在（修复前预期），0=缺陷已消除（修复后预期）。`);
  process.exit(0);
}
switch (opts.role) {
  case "a-writer": roleAWriter(opts); break;
  case "a-preemptor": roleAPreemptor(opts); break;
  case "b-holder": roleBHolder(opts); break;
  default: await main(opts.runs);
}
