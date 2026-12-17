#!/usr/bin/env node
/**
 * test/evidence-hash.mjs — S-27 证据哈希异步预取（有界并发）回归。
 *
 * 覆盖：
 *  1. prehashFileEvidence 单元：哈希与参考 sha256 逐字节一致、相对路径按 cwd 解析、
 *     非 file 项为 null、缺失文件 exists=false、不可读（目录）error 记入不抛错、有界并发上限生效。
 *  2. store done 直调：预哈希路径与旧同步回退路径产生的 evidence.sha256/hashMatches 完全一致。
 *  3. e2e：经 core/tools.js 异步入口 done，证据核对通过且 verifyState anchored。
 *
 * 运行：node test/evidence-hash.mjs
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { createStore, prehashFileEvidence } from "../lib/store.js";
import { verifyState } from "../lib/integrity.js";
import { buildTools } from "../core/tools.js";

const sha = (buf) => crypto.createHash("sha256").update(buf).digest("hex");
let checks = 0;
const failures = [];
function check(cond, label) {
  checks++;
  if (!cond) failures.push(label);
  console.log(`${cond ? "ok" : "FAIL"} - ${label}`);
}
function eq(actual, expected, label) {
  const ok = Object.is(actual, expected);
  checks++;
  if (!ok) failures.push(`${label}（期望 ${JSON.stringify(expected)}，实际 ${JSON.stringify(actual)}）`);
  console.log(`${ok ? "ok" : "FAIL"} - ${label}`);
}

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "evh-"));
const contents = [];
const files = [];
for (let i = 0; i < 6; i++) {
  const buf = crypto.randomBytes(256 * 1024 + i);
  const f = path.join(dir, `f${i}.bin`);
  fs.writeFileSync(f, buf);
  contents.push(buf);
  files.push(f);
}

// ===== 1. prehashFileEvidence 单元 =====
{
  const artifacts = files.map((f, i) => ({ kind: "file", path: f, sha256: sha(contents[i]) }));
  const pre = await prehashFileEvidence(artifacts, { cwd: dir, concurrency: 4 });
  eq(pre.length, files.length, "prehash 结果数组长度 = artifacts 数");
  for (let i = 0; i < files.length; i++) {
    eq(pre[i].exists, true, `prehash[${i}].exists=true`);
    eq(pre[i].sha256, sha(contents[i]), `prehash[${i}].sha256 与参考 sha256 逐字节一致`);
    eq(pre[i].error, null, `prehash[${i}].error=null`);
  }
  // 非 file 项 → null；file 项照常
  const mixed = [
    { kind: "url", url: "http://x", sha256: "ignored" },
    { kind: "file", path: files[0], sha256: sha(contents[0]) },
  ];
  const mixedPre = await prehashFileEvidence(mixed, { cwd: dir });
  eq(mixedPre[0], null, "非 file 项 → null");
  eq(mixedPre[1].sha256, sha(contents[0]), "混合数组中的 file 项照常哈希");
}
// 相对路径按 cwd 解析
{
  const rel = "rel.bin";
  const buf = crypto.randomBytes(1024);
  fs.writeFileSync(path.join(dir, rel), buf);
  const pre = await prehashFileEvidence([{ kind: "file", path: rel, sha256: sha(buf) }], { cwd: dir });
  eq(pre[0].sha256, sha(buf), "相对路径按 cwd 解析");
}
// 缺失文件 → exists=false，不抛错
{
  const pre = await prehashFileEvidence([{ kind: "file", path: path.join(dir, "nope.bin"), sha256: "deadbeef" }], { cwd: dir });
  eq(pre[0].exists, false, "缺失文件 → exists=false");
  eq(pre[0].sha256, null, "缺失文件 → sha256=null");
  eq(pre[0].error, null, "缺失文件 → error=null（与旧语义一致）");
}
// 不可读（目录）→ exists=true 但 error 记入，不抛错
{
  const sub = path.join(dir, "subdir");
  fs.mkdirSync(sub);
  const pre = await prehashFileEvidence([{ kind: "file", path: sub, sha256: "deadbeef" }], { cwd: dir });
  eq(pre[0].exists, true, "目录 → exists=true（stat 成功，与 existsSync 一致）");
  eq(pre[0].sha256, null, "目录 → sha256=null");
  check(!!pre[0].error, "目录 → error 非空（readFile 失败记入，不抛）");
}
// 有界并发上限
{
  const orig = fs.promises.readFile;
  let active = 0, maxActive = 0;
  fs.promises.readFile = async function (...args) {
    active++;
    maxActive = Math.max(maxActive, active);
    try { return await orig.apply(this, args); } finally { active--; }
  };
  try {
    const artifacts = files.map((f, i) => ({ kind: "file", path: f, sha256: sha(contents[i]) }));
    await prehashFileEvidence(artifacts, { cwd: dir, concurrency: 2 });
  } finally {
    fs.promises.readFile = orig;
  }
  check(maxActive <= 2, `有界并发生效（maxActive=${maxActive} ≤ 2）`);
  check(maxActive >= 1, `确实发生读取（maxActive=${maxActive} ≥ 1）`);
}

// ===== 2. store done 直调：预哈希 vs 同步回退，证据一致 =====
function makeStore(prefix) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  const s = createStore(d);
  const wi = s.openWorkitem({ title: "T", request: "R", authorization: { basis: "explicit", quote: "evidence-hash" }, cwd: d });
  s.transitionWorkitem(wi.id, { status: "assigned", assignee: "w" });
  s.transitionWorkitem(wi.id, { status: "working" });
  return { s, d, id: wi.id };
}
const mkResult = (files) => ({
  summary: "done",
  artifacts: files.map((f, i) => ({ kind: "file", path: f, sha256: sha(contents[i]) })),
  checks: [{ command: "npm test", exitCode: 0 }],
  limitations: [],
});

{
  const { s, d, id } = makeStore("evh-a-");
  const result = mkResult(files);
  const pre = await prehashFileEvidence(result.artifacts, { cwd: d });
  const done = s.transitionWorkitem(id, { status: "done", result }, { prehashedEvidence: pre });
  const ev = done.verification.evidence;
  for (let i = 0; i < files.length; i++) {
    eq(ev[i].sha256, sha(contents[i]), `done(预哈希) evidence[${i}].sha256 一致`);
    eq(ev[i].hashMatches, true, `done(预哈希) evidence[${i}].hashMatches=true`);
  }
  fs.rmSync(d, { recursive: true, force: true });
}
{
  const { s, d, id } = makeStore("evh-b-");
  const result = mkResult(files);
  const done = s.transitionWorkitem(id, { status: "done", result }); // 旧同步回退路径
  const ev = done.verification.evidence;
  for (let i = 0; i < files.length; i++) {
    eq(ev[i].sha256, sha(contents[i]), `done(同步) evidence[${i}].sha256 一致`);
    eq(ev[i].hashMatches, true, `done(同步) evidence[${i}].hashMatches=true`);
  }
  fs.rmSync(d, { recursive: true, force: true });
}

// ===== 3. e2e：经 core/tools.js 异步入口 done =====
{
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "evh-e2e-"));
  const s = createStore(d);
  const tools = buildTools(s);
  const opened = s.openWorkitem({ title: "E2E", request: "R", authorization: { basis: "explicit", quote: "e2e" }, cwd: d });
  s.transitionWorkitem(opened.id, { status: "assigned", assignee: "w" });
  s.transitionWorkitem(opened.id, { status: "working" });
  const rev = s.getWorkitem(opened.id).revision;
  const out = await tools.workitem.execute(
    { action: "done", id: opened.id, result: mkResult(files), expectedRevision: rev },
    { cwd: d },
  );
  eq(out.ok, true, "e2e 异步入口 done 成功");
  const ev = out.item.verification.evidence;
  check(ev.length >= files.length, `e2e evidence 数正确（${ev.length}）`);
  for (let i = 0; i < files.length; i++) {
    eq(ev[i].hashMatches, true, `e2e evidence[${i}].hashMatches=true`);
    eq(ev[i].sha256, sha(contents[i]), `e2e evidence[${i}].sha256 与参考一致`);
  }
  const integrity = verifyState(d);
  check(integrity.ok, "e2e 后 verifyState anchored");
  fs.rmSync(d, { recursive: true, force: true });
}

fs.rmSync(dir, { recursive: true, force: true });

// ===== 汇总 =====
console.log(`\n${failures.length ? "FAIL" : "ALL PASS"} (${checks} checks)`);
if (failures.length) {
  console.log("失败项：");
  for (const f of failures) console.log(`  - ${f}`);
}
process.exitCode = failures.length ? 1 : 0;
