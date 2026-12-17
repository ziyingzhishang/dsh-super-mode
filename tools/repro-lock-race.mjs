#!/usr/bin/env node
/**
 * tools/repro-lock-race.mjs — S-14 / S-32 锁缺陷确定性复现脚本。
 *
 * 复现两条跨进程文件锁缺陷路径（用「两个子进程 + 文件屏障」编排，不用概率 sleep）：
 *
 *   (A) TOCTOU 陈旧锁抢占慢写者 + 抢锁后 recoverTransaction 回滚未决事务（丢更新）
 *       —— lib/eventlog.js withFileLock：statSync(lockPath) 判 mtime>30s 后直接
 *          rmSync(lockPath)，stat→rm 非原子，且无持有者 PID 存活校验；lib/store.js
 *          withStateLock 抢到锁后先 recoverTransaction，回滚被抢占写者的未决事务。
 *   (B) 被抢占旧持有者的 finally 无条件 rmSync(lockPath)，误删后继者的新锁
 *       —— lib/eventlog.js withFileLock 的 finally 不校验自己是否仍是锁主。
 *
 * 语义约定（供未来把本脚本翻转成回归测试使用）：
 *   - 打印 `REPRODUCED` 表示该缺陷路径在当前代码上稳定触发；
 *   - 退出码非零 = 缺陷仍存在（修复前预期）；退出码 0 = 缺陷已消除（修复后预期）。
 *
 * 用法：
 *   node tools/repro-lock-race.mjs [--runs N]   # 默认 N=3，连续跑 N 轮验证确定性
 *   node tools/repro-lock-race.mjs --help
 *
 * 说明：本脚本只加复现脚本、不改生产代码，也不接入 npm test。
 * 「慢写者持锁 >30s」用 fs.utimesSync 把锁目录 mtime 回拨到 60s 前来确定性地等价模拟
 * —— 因为 withFileLock 建锁后从不刷新 mtime，真实持锁超过 30s 时 mtime 自然老化成「陈旧」，
 * 回拨 mtime 只是把这段真实等待时间压缩成瞬时，不改变判定路径。
 */
import { spawn } from "node:child_process";
import {
  existsSync, mkdtempSync, rmSync, mkdirSync, writeFileSync, readFileSync, utimesSync,
} from "node:fs";
import { fileURLToPath } from "node:url";
import os from "node:os";
import path from "node:path";
import { withFileLock, STATE_LOCK } from "../lib/eventlog.js";
import { beginTransaction, hasPendingTransaction } from "../lib/txn.js";
import { createStore } from "../lib/store.js";

const SELF = fileURLToPath(import.meta.url);
const sleeper = new Int32Array(new SharedArrayBuffer(4));
const sleepSync = (ms) => Atomics.wait(sleeper, 0, 0, ms);
const lockPath = (stateDir) => path.join(stateDir, STATE_LOCK);

// ===== 文件屏障（确定性编排，非概率 sleep）=====
const barrierFile = (barrierDir, name) => path.join(barrierDir, name);
const signal = (barrierDir, name) => writeFileSync(barrierFile(barrierDir, name), String(Date.now()));
function waitFor(barrierDir, name, timeoutMs = 20000) {
  const f = barrierFile(barrierDir, name);
  const deadline = Date.now() + timeoutMs;
  while (!existsSync(f)) {
    if (Date.now() >= deadline) throw new Error(`屏障超时: ${name}（${timeoutMs}ms）`);
    sleepSync(10);
  }
}

// ===== 子进程角色 =====
function parseRoleArgs(argv) {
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

function writeOut(outFile, obj) {
  writeFileSync(outFile, JSON.stringify(obj));
}

/**
 * 场景 A 写者：模拟「慢写者」——持锁 + 已 beginTransaction（未决写），锁 mtime 已老化。
 * 完成后写 pendingBefore/pendingAfter（其未决事务是否被抢锁者回滚）到 outFile。
 */
function roleAWriter({ stateDir, barrierDir, outFile }) {
  mkdirSync(lockPath(stateDir)); // 与 withFileLock 相同的建锁原语
  beginTransaction(stateDir); // 进入临界区：未决写事务（半成品写）
  const pendingBefore = hasPendingTransaction(stateDir); // 预期 true：写者正持未决事务
  const aged = new Date(Date.now() - 60_000); // 等价模拟「已持锁 >30s 且 mtime 从未刷新」
  utimesSync(lockPath(stateDir), aged, aged);
  signal(barrierDir, "a-holds");
  waitFor(barrierDir, "b-done"); // 等待抢锁者完成（期间抢锁者回滚掉本写者的未决事务）
  const pendingAfter = hasPendingTransaction(stateDir); // 预期 false：未决事务被回滚 → 丢更新
  writeOut(outFile, { role: "a-writer", pendingBefore, pendingAfter });
}

/**
 * 场景 A 抢锁者：通过真实 store 写路径（withStateLock → withFileLock → recoverTransaction）
 * 去抢一个「活着但 mtime 已老化」的锁；成功即证明抢占（若锁被尊重应 15s 超时抛错）。
 */
function roleAPreemptor({ stateDir, barrierDir, outFile }) {
  waitFor(barrierDir, "a-holds");
  const t0 = Date.now();
  let preempted = false;
  let writeOk = false;
  let err = null;
  try {
    const store = createStore(stateDir);
    const item = store.openWorkitem({
      title: "repro-preempt", request: "S-32 复现", cwd: stateDir,
      authorization: { basis: "explicit", quote: "repro-lock-race" },
    });
    preempted = true;
    writeOk = !!item && item.id === "WI-1";
  } catch (e) {
    err = String(e && e.message ? e.message : e);
  }
  const elapsedMs = Date.now() - t0;
  signal(barrierDir, "b-done");
  writeOut(outFile, { role: "a-preemptor", preempted, writeOk, elapsedMs, err });
}

/**
 * 场景 B 首位持有者：用真实 withFileLock，锁 mtime 老化后阻塞等待后继者抢占；
 * fn 返回时触发 finally 的 rmSync —— 此刻 lockPath 已是后继者的锁，故误删之。
 */
function roleBFirstHolder({ stateDir, barrierDir, outFile }) {
  withFileLock(stateDir, () => {
    const aged = new Date(Date.now() - 60_000);
    utimesSync(lockPath(stateDir), aged, aged); // 让后继者能抢占
    signal(barrierDir, "a-in");
    waitFor(barrierDir, "b-acquired"); // 等后继者已建自己的锁
    // 返回 → finally 无条件 rmSync(lockPath) → 误删后继者的锁
  });
  signal(barrierDir, "a-done");
  writeOut(outFile, { role: "b-first-holder" });
}

/**
 * 场景 B 后继者：抢占老化的锁后仍留在临界区，观察自己的锁是否被旧持有者的 finally 删掉。
 */
function roleBSuccessor({ stateDir, barrierDir, outFile }) {
  waitFor(barrierDir, "a-in");
  let lockGone = null;
  withFileLock(stateDir, () => {
    signal(barrierDir, "b-acquired");
    waitFor(barrierDir, "a-done"); // 等旧持有者 finally 跑完
    lockGone = !existsSync(lockPath(stateDir)); // 预期 true：自己的锁被误删
  });
  writeOut(outFile, { role: "b-successor", lockGone });
}

// ===== 编排器 =====
function spawnChild(role, stateDir, barrierDir) {
  const outFile = path.join(barrierDir, `${role}.out.json`);
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [
      SELF, "--role", role, "--stateDir", stateDir, "--barrierDir", barrierDir, "--outFile", outFile,
    ], { stdio: ["ignore", "inherit", "inherit"] });
    child.on("error", reject);
    child.on("exit", (code) => {
      if (code !== 0) return reject(new Error(`子进程 ${role} 退出码 ${code}`));
      let result = null;
      try { result = JSON.parse(readFileSync(outFile, "utf8")); } catch (e) { reject(e); return; }
      resolve(result);
    });
  });
}

async function runScenarioA(run) {
  const stateDir = mkdtempSync(path.join(os.tmpdir(), "sam-race-a-"));
  const barrierDir = mkdtempSync(path.join(os.tmpdir(), "sam-race-a-bar-"));
  const writer = spawnChild("a-writer", stateDir, barrierDir);
  const preemptor = spawnChild("a-preemptor", stateDir, barrierDir);
  const [w, p] = await Promise.all([writer, preemptor]);
  rmSync(stateDir, { recursive: true, force: true });
  rmSync(barrierDir, { recursive: true, force: true });
  const reproduced = p.preempted === true && p.writeOk === true
    && w.pendingBefore === true && w.pendingAfter === false;
  return { run, kind: "A: TOCTOU 陈旧锁抢占 + 未决事务回滚", reproduced, detail: { writer: w, preemptor: p } };
}

async function runScenarioB(run) {
  const stateDir = mkdtempSync(path.join(os.tmpdir(), "sam-race-b-"));
  const barrierDir = mkdtempSync(path.join(os.tmpdir(), "sam-race-b-bar-"));
  const first = spawnChild("b-first-holder", stateDir, barrierDir);
  const successor = spawnChild("b-successor", stateDir, barrierDir);
  const [f, s] = await Promise.all([first, successor]);
  rmSync(stateDir, { recursive: true, force: true });
  rmSync(barrierDir, { recursive: true, force: true });
  const reproduced = s.lockGone === true;
  return { run, kind: "B: finally 误删后继者锁", reproduced, detail: { first: f, successor: s } };
}

async function main(runs) {
  const results = [];
  for (let r = 1; r <= runs; r++) {
    const a = await runScenarioA(r);
    const b = await runScenarioB(r);
    results.push(a, b);
    const tagA = a.reproduced ? "REPRODUCED" : "NOT REPRODUCED";
    const tagB = b.reproduced ? "REPRODUCED" : "NOT REPRODUCED";
    console.log(`[run ${r}] ${a.kind} -> ${tagA}`);
    if (a.detail.preemptor.err) console.log(`    preemptor err: ${a.detail.preemptor.err}`);
    console.log(`    pendingBefore=${a.detail.writer.pendingBefore} pendingAfter=${a.detail.writer.pendingAfter} elapsedMs=${a.detail.preemptor.elapsedMs}`);
    console.log(`[run ${r}] ${b.kind} -> ${tagB}`);
    console.log(`    successor lockGone=${b.detail.successor.lockGone}`);
  }
  const aRepro = results.filter((r) => r.kind.startsWith("A:")).every((r) => r.reproduced);
  const bRepro = results.filter((r) => r.kind.startsWith("B:")).every((r) => r.reproduced);
  console.log("\n===== 汇总 =====");
  console.log(`缺陷 A（TOCTOU 抢占 + 回滚）：${aRepro ? "全部轮次稳定复现" : "未稳定复现"}`);
  console.log(`缺陷 B（finally 误删后继锁）：${bRepro ? "全部轮次稳定复现" : "未稳定复现"}`);
  const bugPresent = aRepro || bRepro;
  console.log(bugPresent ? "结论：锁缺陷仍存在（REPRODUCED，退出码非零）" : "结论：锁缺陷未复现（已修复，退出码 0）");
  process.exitCode = bugPresent ? 1 : 0;
}

// ===== 入口 =====
const opts = parseRoleArgs(process.argv.slice(2));
if (opts.help) {
  console.log(`用法: node tools/repro-lock-race.mjs [--runs N]
  复现 S-14/S-32 两条锁缺陷路径（TOCTOU 陈旧锁抢占 + finally 误删后继锁）。
  退出码：非零=缺陷仍存在（修复前预期），0=缺陷已消除（修复后预期）。`);
  process.exit(0);
}
switch (opts.role) {
  case "a-writer": roleAWriter(opts); break;
  case "a-preemptor": roleAPreemptor(opts); break;
  case "b-first-holder": roleBFirstHolder(opts); break;
  case "b-successor": roleBSuccessor(opts); break;
  default: await main(opts.runs);
}
