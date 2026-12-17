#!/usr/bin/env node
/**
 * S-27 性能基线：done 提交时对 file 证据的同步 readFileSync + sha256 阻塞事件循环。
 *
 * 走 lib/store.js 的公开入口（createStore / openWorkitem / transitionWorkitem），
 * 用临时目录 + 20 个 1MiB file 证据做 done，量测：
 *   - done 总耗时（同步锁内耗时：修复前 = 逐文件 readFileSync + sha256；修复后 = 只比较预哈希结果）
 *   - perf_hooks.monitorEventLoopDelay 的事件循环延迟 p99/max（纳秒，附毫秒换算）
 * 同时跑一组「同数量 file 证据但不带 sha256」的对照组，用于隔离哈希成本。
 *
 * S-27 修复后：预哈希（prehashFileEvidence，锁外异步有界并发）单独计时并记录其事件循环影响，
 * 不计入「锁内 done」耗时；`fullFlowTotalMs` = 预哈希墙钟 + 锁内 done，用于与 D0 总耗时同口径对比。
 * 结束时清理临时目录；不改生产代码、不放宽任何校验。
 *
 * 用法：
 *   node tools/bench-evidence-hash.mjs
 *   BENCH_FILES=20 BENCH_SIZE_MIB=1 BENCH_HEAD=<git-head> BENCH_RUN=1 node tools/bench-evidence-hash.mjs
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { performance, monitorEventLoopDelay } from "node:perf_hooks";
import { createStore, prehashFileEvidence } from "../lib/store.js";

const FILE_COUNT = Number.parseInt(process.env.BENCH_FILES ?? "20", 10);
const SIZE_MIB = Number.parseInt(process.env.BENCH_SIZE_MIB ?? "1", 10);
const FILE_BYTES = SIZE_MIB * 1024 * 1024;

const round = (n) => Math.round(n * 1000) / 1000;

function envInfo() {
  const cpus = os.cpus();
  return {
    node: process.version,
    platform: os.platform(),
    arch: os.arch(),
    release: os.release(),
    cpuModel: cpus[0]?.model ?? "unknown",
    cpuCount: cpus.length,
    head: process.env.BENCH_HEAD ?? "unknown",
    run: process.env.BENCH_RUN ?? "1",
    ts: new Date().toISOString(),
  };
}

/** 确定性填充 1MiB（内容不影响 sha256 速度，但保证可复算、可跨机复现）。 */
function fillBuffer(size, seedByte) {
  const buf = Buffer.allocUnsafe(size);
  const pattern = Buffer.allocUnsafe(4096);
  for (let i = 0; i < 4096; i++) pattern[i] = (i * 31 + seedByte) & 0xff;
  for (let off = 0; off < size; off += 4096) pattern.copy(buf, off, 0, Math.min(4096, size - off));
  return buf;
}

function buildArtifacts(dir) {
  const artifacts = [];
  for (let i = 0; i < FILE_COUNT; i++) {
    const buf = fillBuffer(FILE_BYTES, (i * 37 + 11) & 0xff);
    const file = path.join(dir, `evidence-${String(i).padStart(3, "0")}.bin`);
    fs.writeFileSync(file, buf);
    // 预先计算「声称的」sha256（agent 侧成本，不在 store 校验的计时范围内）。
    artifacts.push({ kind: "file", path: file, sha256: crypto.createHash("sha256").update(buf).digest("hex") });
  }
  return artifacts;
}

/** 准备一个独立临时目录 + store + 已推进到 working 的工单。 */
function prepareScenario(withSha256) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sam-bench-evidence-"));
  const artifacts = buildArtifacts(dir);
  const store = createStore(dir);
  const wi = store.openWorkitem({
    title: `S-27 ${withSha256 ? "hash" : "no-hash"} benchmark`,
    request: "性能基线（不改生产代码）",
    authorization: { basis: "explicit", quote: "用户明确要求：性能基准（不改生产代码）" },
    cwd: dir,
  });
  store.transitionWorkitem(wi.id, { status: "assigned", assignee: "bench" });
  store.transitionWorkitem(wi.id, { status: "working" });
  const rev = store.getWorkitem(wi.id).revision;
  const resultArtifacts = withSha256 ? artifacts : artifacts.map(({ sha256: _sha256, ...rest }) => rest);
  const result = {
    summary: `S-27 证据${withSha256 ? "哈希" : "无哈希"}基准`,
    artifacts: resultArtifacts,
    checks: [{ command: "node tools/bench-evidence-hash.mjs", exitCode: 0 }],
    limitations: ["性能基准，非真实交付"],
  };
  // 锁内 done：只比较预哈希结果，不再 readFileSync + sha256（S-27 目标）
  const runDone = (prehashedEvidence) =>
    store.transitionWorkitem(wi.id, { status: "done", result }, { expectedRevision: rev, prehashedEvidence });
  return { dir, runDone, artifacts: resultArtifacts };
}

/** 计时同步 fn() 并同时用 monitorEventLoopDelay 采样事件循环阻塞（纳秒）。 */
async function measure(fn) {
  const monitor = monitorEventLoopDelay({ resolution: 1 });
  monitor.enable();
  await new Promise((r) => setTimeout(r, 60)); // 让监视器先采样几拍，避免冷启动
  const t0 = performance.now();
  const value = fn();
  const totalMs = performance.now() - t0;
  await new Promise((r) => setTimeout(r, 60)); // 把阻塞后的延迟采样收进来
  monitor.disable();
  return {
    value,
    totalMs,
    p99Ns: monitor.percentile(99),
    meanNs: monitor.mean,
    maxNs: monitor.max,
    samples: monitor.count,
  };
}

/** 计时异步 fn()（用于锁外预哈希墙钟与事件循环影响）。 */
async function measureAsync(fn) {
  const monitor = monitorEventLoopDelay({ resolution: 1 });
  monitor.enable();
  await new Promise((r) => setTimeout(r, 60));
  const t0 = performance.now();
  const value = await fn();
  const totalMs = performance.now() - t0;
  await new Promise((r) => setTimeout(r, 60));
  monitor.disable();
  return {
    value,
    totalMs,
    p99Ns: monitor.percentile(99),
    meanNs: monitor.mean,
    maxNs: monitor.max,
    samples: monitor.count,
  };
}

// 预热：丢弃一次 hashed + 一次 control，消除 JIT/页缓存冷启动对首测的干扰。
{
  const warmupA = prepareScenario(true);
  try {
    const pre = await prehashFileEvidence(warmupA.artifacts, { cwd: warmupA.dir });
    warmupA.runDone(pre);
  } finally {
    fs.rmSync(warmupA.dir, { recursive: true, force: true });
  }
  const warmupB = prepareScenario(false);
  try {
    const pre = await prehashFileEvidence(warmupB.artifacts, { cwd: warmupB.dir });
    warmupB.runDone(pre);
  } finally {
    fs.rmSync(warmupB.dir, { recursive: true, force: true });
  }
}

const hashed = prepareScenario(true);
const control = prepareScenario(false);
try {
  // 锁外异步预哈希（有界并发）：单计墙钟 + 事件循环影响，不计入锁内 done 耗时
  const preHashed = await measureAsync(() => prehashFileEvidence(hashed.artifacts, { cwd: hashed.dir }));
  const preControl = await measureAsync(() => prehashFileEvidence(control.artifacts, { cwd: control.dir }));
  // 锁内同步 done：只比较预哈希结果
  const h = await measure(() => hashed.runDone(preHashed.value));
  const c = await measure(() => control.runDone(preControl.value));

  const hashMatches = h.value?.verification?.evidence?.filter((e) => e.hashMatches === true).length ?? 0;
  const evidenceWithoutHash = c.value?.verification?.evidence?.filter((e) => e.sha256 === undefined).length ?? 0;

  const out = {
    benchmark: "evidence-hash (S-27)",
    env: envInfo(),
    config: { files: FILE_COUNT, sizeMiB: SIZE_MIB, totalBytes: FILE_COUNT * FILE_BYTES },
    hashed: {
      totalMs: round(h.totalMs),
      prehashMs: round(preHashed.totalMs),
      prehashMaxEventLoopDelayNs: preHashed.maxNs,
      p99EventLoopDelayNs: h.p99Ns,
      p99EventLoopDelayMs: round(h.p99Ns / 1e6),
      meanEventLoopDelayNs: h.meanNs,
      maxEventLoopDelayNs: h.maxNs,
      monitorSamples: h.samples,
      hashMatches,
    },
    controlNoSha256: {
      totalMs: round(c.totalMs),
      prehashMs: round(preControl.totalMs),
      p99EventLoopDelayNs: c.p99Ns,
      p99EventLoopDelayMs: round(c.p99Ns / 1e6),
      monitorSamples: c.samples,
      evidenceWithoutHash,
    },
    hashDeltaMs: round(h.totalMs - c.totalMs),
    hashPerFileMs: round((h.totalMs - c.totalMs) / FILE_COUNT),
    fullFlowTotalMs: round(preHashed.totalMs + h.totalMs),
  };
  process.stdout.write(JSON.stringify(out, null, 2) + "\n");
} finally {
  fs.rmSync(hashed.dir, { recursive: true, force: true });
  fs.rmSync(control.dir, { recursive: true, force: true });
}
