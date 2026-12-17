/** S-28 事件追加增量尾校验回归：
 * - 首次全检、连续 append 走 O(1) 增量、坏链/截断/插入/重排/替换拒绝（fail-closed）、
 * - 外部追加后重验、verifyEventLog 仍全链、多进程并发不丢不重。
 * 只测 lib/eventlog.js 的公开入口，不依赖 lib/store.js。
 */
import { mkdtempSync, readFileSync, writeFileSync, rmSync, renameSync } from "node:fs";
import { spawn } from "node:child_process";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  appendEventUnlocked, verifyEventLog, calculateHash, GENESIS_PREV, EVENT_SCHEMA,
} from "../lib/eventlog.js";

const PKG = fileURLToPath(new URL("..", import.meta.url));
let failures = 0;
const fail = (m) => { failures++; console.log("FAIL:", m); };
const ok = (m) => console.log("ok:", m);
const tmp = () => mkdtempSync(path.join(os.tmpdir(), "sam-evlog-inc-"));
const ef = (dir) => path.join(dir, "events.jsonl");
const readChain = (dir) => {
  try { return readFileSync(ef(dir), "utf8").trimEnd().split("\n").filter(Boolean).map(JSON.parse); }
  catch (e) { if (e.code === "ENOENT") return []; throw e; }
};
const check = (cond, msg) => (cond ? ok(msg) : fail(msg));

function seed(dir, n) {
  for (let i = 0; i < n; i++) appendEventUnlocked(dir, { activity: "seed", target: "t", after: { i } });
}

/** 子进程并发调用 appendEvent（带锁）追加事件，验证跨进程不丢不重。 */
function runChildAppend(dir, count, id) {
  const modUrl = pathToFileURL(path.join(PKG, "lib/eventlog.js")).href;
  const script = `
    const { appendEvent } = await import(process.env.MOD_URL);
    const dir = process.env.DIR, id = process.env.ID, n = Number(process.env.N);
    for (let i = 0; i < n; i++) appendEvent(dir, { activity: "child-" + id, target: "t", after: { child: id, i } });
  `;
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ["--input-type=module", "-e", script], {
      env: { ...process.env, MOD_URL: modUrl, DIR: dir, N: String(count), ID: String(id) },
    });
    let err = "";
    child.stderr.on("data", (d) => { err += d; });
    child.on("error", reject);
    child.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`child ${id} exit ${code}: ${err}`))));
  });
}

function testFirstAppend() {
  const dir = tmp();
  try {
    const ev = appendEventUnlocked(dir, { activity: "open", target: "t", after: { x: 1 } });
    check(ev.seq === 1 && ev.prevHash === GENESIS_PREV && typeof ev.hash === "string" && ev.hash === calculateHash(ev),
      "首次追加 seq=1、锚定 GENESIS、hash 自洽");
    const v = verifyEventLog(dir);
    check(v.ok && v.total === 1 && v.lastSeq === 1 && v.head === ev.hash, "首次追加后 verifyEventLog 全链通过");
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

function testConsecutiveAppend() {
  const dir = tmp();
  try {
    const N = 2000;
    seed(dir, N);
    const v = verifyEventLog(dir);
    const chain = readChain(dir);
    const contiguous = chain.length === N && chain.every((e, i) => e.seq === i + 1);
    const linked = chain.every((e, i) => i === 0 ? e.prevHash === GENESIS_PREV : e.prevHash === chain[i - 1].hash);
    check(v.ok && v.total === N && v.lastSeq === N, `连续 ${N} 条追加链完整（total=${v.total}）`);
    check(contiguous && linked, "seq 连续且逐条 prevHash 衔接");
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

function testCorruptionRejects() {
  const scenarios = [
    {
      name: "改中间行",
      tamper: (lines) => { const e = JSON.parse(lines[2]); e.after.title = "被篡改"; lines[2] = JSON.stringify(e); return lines; },
    },
    {
      name: "改尾行",
      tamper: (lines) => { const e = JSON.parse(lines[lines.length - 1]); e.after.title = "被篡改"; lines[lines.length - 1] = JSON.stringify(e); return lines; },
    },
    {
      name: "截断-移除尾行",
      tamper: (lines) => lines.slice(0, -1),
    },
    {
      name: "截断-半行",
      tamper: (lines) => [lines[0], lines[1], lines[2].slice(0, 20)],
    },
    {
      name: "插入重复行",
      tamper: (lines) => [lines[0], lines[1], lines[1], ...lines.slice(2)],
    },
    {
      name: "重排",
      tamper: (lines) => { const t = lines[1]; lines[1] = lines[2]; lines[2] = t; return lines; },
    },
  ];
  for (const sc of scenarios) {
    const dir = tmp();
    try {
      seed(dir, 5);
      const lines = readChain(dir).map(JSON.stringify);
      writeFileSync(ef(dir), sc.tamper(lines).join("\n") + "\n");
      let rejected = false;
      try { appendEventUnlocked(dir, { activity: "bad", target: "t" }); }
      catch (e) { rejected = /校验失败|拒绝|截断/.test(String(e.message)); }
      check(rejected, `坏链拒绝：${sc.name}`);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  }
}

function testFileReplacementReverify() {
  const dir = tmp();
  try {
    seed(dir, 3);
    const replacement = path.join(dir, "events.replacement");
    const body = {
      schema: EVENT_SCHEMA, seq: 1, at: new Date().toISOString(),
      actor: { sessionId: null, cwd: null }, activity: "replaced", target: "t",
      before: null, after: { r: 1 }, prevHash: GENESIS_PREV,
      state: { version: 1, algorithm: "sha256", digest: "", files: [], counts: { workitems: 0, attention: 0, archived: 0 }, meta: {} },
    };
    const ev = { ...body, hash: calculateHash(body) };
    writeFileSync(replacement, JSON.stringify(ev) + "\n");
    renameSync(replacement, ef(dir)); // 新 inode，替换整个文件
    const ev2 = appendEventUnlocked(dir, { activity: "after-replace", target: "t" });
    check(ev2.seq === 2 && ev2.prevHash === ev.hash, `文件替换（新 inode）后全链重验并续 seq=2`);
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

function testVerifyEventLogStillFull() {
  const dir = tmp();
  try {
    seed(dir, 4);
    const lines = readChain(dir).map(JSON.stringify);
    const e = JSON.parse(lines[1]); e.after.title = "被篡改"; lines[1] = JSON.stringify(e);
    writeFileSync(ef(dir), lines.join("\n") + "\n");
    const v = verifyEventLog(dir);
    check(!v.ok && v.firstBadLine === 2 && v.errors.some((er) => er.code === "hash_mismatch"),
      "verifyEventLog 保留全链行为：缓存命中后仍检出中间篡改");
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

async function testExternalAppendReverify() {
  const dir = tmp();
  try {
    seed(dir, 3);
    await runChildAppend(dir, 2, "ext"); // 子进程（独立缓存）追加 2 条
    const before = readChain(dir).length;
    const ev = appendEventUnlocked(dir, { activity: "parent", target: "t" });
    check(before === 5 && ev.seq === 6, `外部追加后父进程续 seq=6（此前 ${before} 条），无重复`);
    const v = verifyEventLog(dir);
    check(v.ok && v.total === 6 && v.lastSeq === 6, "外部追加后全链可验证");
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

async function testMultiProcessNoLossNoDup() {
  const dir = tmp();
  const children = 4, perChild = 25;
  try {
    await Promise.all(Array.from({ length: children }, (_, i) => runChildAppend(dir, perChild, i)));
    const v = verifyEventLog(dir);
    const chain = readChain(dir);
    const seqs = chain.map((e) => e.seq);
    const contiguous = seqs.length === children * perChild && seqs.every((s, i) => s === i + 1);
    check(v.ok && v.total === children * perChild && contiguous,
      `多进程并发 ${children}×${perChild} 不丢不重（${chain.length} 条，seq 连续）`);
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

testFirstAppend();
testConsecutiveAppend();
testCorruptionRejects();
testFileReplacementReverify();
testVerifyEventLogStillFull();
await testExternalAppendReverify();
await testMultiProcessNoLossNoDup();

if (failures) {
  console.error(`\n${failures} eventlog-incremental check(s) FAILED`);
  process.exit(1);
}
console.log(`\neventlog-incremental checks passed`);
