#!/usr/bin/env node
/**
 * test/lock-reclaim-race.mjs — S-14 F1 确定性回归测试：双回收者竞抢陈旧锁的 TOCTOU。
 *
 * 被检缺陷（F1）：lib/eventlog.js 的 withFileLock 在回收陈旧锁时，
 *   「判定陈旧且持有者已死」（readOwner + statSync + isProcessAlive）与
 *   「rename 认领」（atomicReclaimStaleLock 内的 renameSync）之间不是原子的。
 *   两个回收者 B、D 同时观察到同一把陈旧死锁 L0 时：D 先 rename 认领并新建新鲜锁 L1、
 *   进入临界区；B 随后执行的 renameSync 会把 D 的新鲜锁 L1 移走（而非它刚判定的 L0），
 *   于是 B 也 mkdir 新锁并进入临界区 —— 双持锁。
 *
 * 复现原理（确定性，只用文件屏障 + 有界等待，无概率 sleep）：
 *   1. 制造一把「已死持有者」陈旧锁 L0：owner.pid 指向一个已退出子进程，mtime 老化。
 *   2. D（子进程，未打补丁）等待 "go" 后调用 withFileLock。
 *   3. B（本进程）调用 withFileLock；在 B 的「锁回收 rename」处打 fs.renameSync 补丁：
 *      补丁先放行 D（signal "go"），再用一个有界窗口等待 D 是否进入 fn（signal "d-inside"），
 *      记录此刻 lockPath 的 owner 证据，最后执行真正的 renameSync。
 *   4. 旧实现（无回收闸门）：D 在窗口内回收 L0 → 新建 L1 → 进入 fn，B 的 rename 移走 L1
 *      （owner≠dead-token）→ B 也持锁 → 双持（RED）。
 *   5. 修复后（回收者闸门）：D 在窗口内被闸门挡住、无法进入 fn，B 的 rename 移走的是 L0
 *      （owner=dead-token）→ 无重叠（GREEN），B、D 最终依次成功。
 *
 * 判定（面向「红 → 绿」回归，机制无关的「重叠检测」）：
 *   - reproduced = (D 在 B 回收窗口内进入 fn) 且 (B rename 移走的 owner ≠ dead-token)。
 *   - 当前未修复 HEAD：reproduced=true →【红】(exit 1)。
 *   - 修复后：reproduced=false →【绿】(exit 0)。
 *   - 注入未触发 → TEST BROKEN (exit 2)，避免「机制失效却误报绿」。
 *
 * 用法：node test/lock-reclaim-race.mjs
 * 对照旧实现：git show HEAD:lib/eventlog.js 或临时 git stash 后运行，应红。
 */
import fs from "node:fs";
import { spawn, spawnSync } from "node:child_process";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { withFileLock, STATE_LOCK, LOCK_OWNER_FILE } from "../lib/eventlog.js";

const SELF = fileURLToPath(import.meta.url);
const sleeper = new Int32Array(new SharedArrayBuffer(4));
const sleepSync = (ms) => Atomics.wait(sleeper, 0, 0, ms);
const lockPathOf = (stateDir) => path.join(stateDir, STATE_LOCK);
const ownerPathOf = (stateDir) => path.join(stateDir, STATE_LOCK, LOCK_OWNER_FILE);
/** B 在回收 rename 处放行 D、并观察 D 是否进入 fn 的有界窗口（ms）。 */
const RECLAIM_WINDOW_MS = 2000;

// ===== 文件屏障（与 test/lock-race.mjs 同款，零概率 sleep） =====
const barrierFile = (dir, name) => path.join(dir, name);
const signalBarrier = (dir, name) => fs.writeFileSync(barrierFile(dir, name), String(Date.now()));
/** 有界等待：窗口内出现返回 true，超时返回 false（不抛，避免误把「被闸门挡住」当失败）。 */
function waitBarrierWithin(dir, name, timeoutMs) {
  const f = barrierFile(dir, name);
  const deadline = Date.now() + timeoutMs;
  while (!fs.existsSync(f)) {
    if (Date.now() >= deadline) return false;
    sleepSync(5);
  }
  return true;
}
function waitBarrier(dir, name, timeoutMs = 10000) {
  if (!waitBarrierWithin(dir, name, timeoutMs)) throw new Error(`屏障超时: ${name}`);
}

// ===== 参数解析（子进程角色） =====
function parseArgs(argv) {
  const o = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--role") o.role = argv[++i];
    else if (a === "--stateDir") o.stateDir = argv[++i];
    else if (a === "--barrierDir") o.barrierDir = argv[++i];
    else if (a === "--outFile") o.outFile = argv[++i];
  }
  return o;
}

/**
 * D（第一个回收者，真实 withFileLock，未打补丁）：等 "go" 后回收陈旧锁并进入 fn，
 * 驻留到 "release"。修复后它会被回收者闸门挡在门外，直到 B 完成回收+释放。
 */
function roleDHolder({ stateDir, barrierDir, outFile }) {
  waitBarrier(barrierDir, "go");
  const result = { acquired: false, pid: process.pid };
  try {
    withFileLock(stateDir, () => {
      result.acquired = true;
      signalBarrier(barrierDir, "d-inside");
      waitBarrier(barrierDir, "release");
    }, { timeoutMs: 20000, staleMs: 150 });
  } catch (e) {
    result.err = e?.name ?? "Error";
  }
  fs.writeFileSync(outFile, JSON.stringify(result));
}

// ===== 制造「已死持有者」的陈旧锁 L0 =====
function plantStaleDeadLock(stateDir) {
  fs.mkdirSync(lockPathOf(stateDir), { recursive: true });
  const dead = spawnSync(process.execPath, ["-e", ""]); // 已退出的子进程 pid
  fs.writeFileSync(ownerPathOf(stateDir), JSON.stringify({
    token: "dead-token",
    pid: dead.pid,
    bootId: "dead-boot",
    hostname: null,
    createdAt: new Date(Date.now() - 60_000).toISOString(),
    leaseMs: 15000,
  }));
  const aged = new Date(Date.now() - 60_000);
  fs.utimesSync(lockPathOf(stateDir), aged, aged);
  return dead.pid;
}

async function main() {
  const stateDir = fs.mkdtempSync(path.join(os.tmpdir(), "fr1-state-"));
  const barrierDir = fs.mkdtempSync(path.join(os.tmpdir(), "fr1-bar-"));
  const dOut = path.join(barrierDir, "d.out.json");

  plantStaleDeadLock(stateDir);

  // 启动 D（真实竞争者，未打补丁）
  const dChild = spawn(process.execPath, [
    SELF, "--role", "d-holder",
    "--stateDir", stateDir, "--barrierDir", barrierDir, "--outFile", dOut,
  ], { stdio: ["ignore", "ignore", "inherit"] });
  const dPromise = new Promise((resolve, reject) => {
    dChild.on("error", reject);
    dChild.on("exit", (code) => {
      if (code !== 0) return reject(new Error(`子进程 d-holder 退出码 ${code}`));
      try { resolve(JSON.parse(fs.readFileSync(dOut, "utf8"))); } catch (e) { reject(e); }
    });
  });

  // 在本进程（B）注入 fs.renameSync：只在「锁回收 rename」时拦截一次。
  const origRenameSync = fs.renameSync;
  let interceptCount = 0;
  let ownerSeenAtBrename = null;
  let dEnteredDuringReclaim = false;
  fs.renameSync = function (from, to) {
    if (from === lockPathOf(stateDir) && to.startsWith(lockPathOf(stateDir) + ".reaping.")) {
      interceptCount++;
      // B 已判定「陈旧+死者」，正要 rename 认领 —— 有界放行 D，观察其是否进入 fn：
      signalBarrier(barrierDir, "go");
      dEnteredDuringReclaim = waitBarrierWithin(barrierDir, "d-inside", RECLAIM_WINDOW_MS);
      try {
        ownerSeenAtBrename = JSON.parse(fs.readFileSync(ownerPathOf(stateDir), "utf8"));
      } catch {
        ownerSeenAtBrename = null;
      }
    }
    return origRenameSync.call(fs, from, to);
  };

  // B（本进程）抢锁：修复后应移走陈旧 L0（owner=dead-token），不触发 D 的新鲜锁。
  let bAcquired = false;
  let bErr = null;
  try {
    withFileLock(stateDir, () => {
      bAcquired = true;
      signalBarrier(barrierDir, "b-inside");
    }, { timeoutMs: 8000, staleMs: 150 });
  } catch (e) {
    bErr = e?.name ?? "Error";
  }

  // 放行 D 退出 fn_D，收集其结果
  signalBarrier(barrierDir, "release");
  const dResult = await dPromise;

  // 恢复 fs（进程即将退出，尽力而为）
  fs.renameSync = origRenameSync;

  const injectionFired = interceptCount === 1 && ownerSeenAtBrename !== null;
  const movedFreshLock = ownerSeenAtBrename !== null && ownerSeenAtBrename.token !== "dead-token";
  const reproduced = injectionFired && dEnteredDuringReclaim && movedFreshLock;

  // 输出可人工判断的证据
  console.log("=".repeat(72));
  console.log("S-14 F1 双回收者竞抢陈旧锁（TOCTOU）确定性回归");
  console.log("=".repeat(72));
  console.log(`injectionFired          = ${injectionFired} (interceptCount=${interceptCount})`);
  console.log(`D 在 B 回收窗口内进 fn  = ${dEnteredDuringReclaim}`);
  console.log(`B rename 时 lockPath owner = ${JSON.stringify(ownerSeenAtBrename)}`);
  console.log(`  期望（已修复）         = 移走陈旧死锁 owner.token="dead-token"`);
  console.log(`B acquired              = ${bAcquired}${bErr ? ` (err=${bErr})` : ""}`);
  console.log(`D acquired              = ${dResult.acquired} (pid=${dResult.pid})`);

  if (!injectionFired) {
    console.error("\nTEST BROKEN：注入未按预期触发，无法判定（不是绿）。");
    console.error("  检查：陈旧锁 L0 是否按预期存在、fs.renameSync 补丁是否生效。");
    process.exitCode = 2;
  } else if (reproduced) {
    console.error("\nRED · 复现 F1：双回收者 TOCTOU（双持锁）。");
    console.error(`  D 在 B 的回收窗口内已进入临界区，且 B 的 rename 移走的是 owner.token=${ownerSeenAtBrename.token}`);
    console.error(`  （存活 pid=${ownerSeenAtBrename.pid}），而非它判定的陈旧死锁 "dead-token"。`);
    console.error("  修复（回收者闸门 + 闸门内重判 + 墓碑 owner 校验）后，本测试应转绿。");
    process.exitCode = 1;
  } else {
    console.log("\nGREEN · F1 未复现：B 与 D 未重叠持锁。");
    console.log(`  ${bAcquired && dResult.acquired
      ? "B、D 均最终成功（顺序获取，无重叠）"
      : `B=${bAcquired} D=${dResult.acquired}（B 合理超时也属无重叠，不误判为双持）`}`);
    process.exitCode = 0;
  }

  fs.rmSync(stateDir, { recursive: true, force: true });
  fs.rmSync(barrierDir, { recursive: true, force: true });
}

const opts = parseArgs(process.argv.slice(2));
if (opts.role === "d-holder") {
  roleDHolder(opts);
} else {
  main().catch((e) => {
    console.error("运行失败:", e);
    process.exitCode = 2;
  });
}
