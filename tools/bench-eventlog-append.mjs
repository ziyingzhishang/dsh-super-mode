#!/usr/bin/env node
/**
 * S-28 性能基线：每次事件追加全量重验链 + 全量重哈希，归档 O(N²)。
 *
 * 直接调用 lib/eventlog.js 的 appendEventUnlocked（即 store 每次写操作在文件锁内
 * 调用的追加原语），从空链追加 N 条事件，量测总耗时与每条平均耗时，并每 500 条
 * 记录一次累计耗时与批均耗时，以展示随链长线性增长的每次追加成本（O(N²)）。
 * 结束时验证最终链完整（verifyEventLog ok + 总条数正确）并清理临时目录。
 * 不改生产代码；appendEventUnlocked 单独调用仅用于单进程基准（无并发，锁开销非目标）。
 *
 * 用法：
 *   node tools/bench-eventlog-append.mjs
 *   BENCH_EVENTS=5000 BENCH_HEAD=<git-head> BENCH_RUN=1 node tools/bench-eventlog-append.mjs
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { performance } from "node:perf_hooks";
import { appendEventUnlocked, verifyEventLog } from "../lib/eventlog.js";

const N = Number.parseInt(process.env.BENCH_EVENTS ?? "5000", 10);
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

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sam-bench-eventlog-"));
const t0 = performance.now();
let prevElapsed = 0;
const checkpoints = [];
try {
  for (let i = 1; i <= N; i++) {
    appendEventUnlocked(dir, {
      actor: { sessionId: "bench", cwd: dir },
      activity: "benchmark.append",
      target: `ev-${i}`,
      before: null,
      after: { seq: i, note: "benchmark event", payload: "x".repeat(64) },
    });
    if (i % 500 === 0) {
      const elapsedMs = performance.now() - t0;
      checkpoints.push({ events: i, elapsedMs: round(elapsedMs), batchMs: round(elapsedMs - prevElapsed) });
      prevElapsed = elapsedMs;
      process.stderr.write(`\r[bench-eventlog-append] appended ${i}/${N} events (${round(elapsedMs)}ms)`);
    }
  }
} finally {
  // 即使中途失败也尽量不污染全局临时目录；验证结果在清理前捕获。
}
const totalMs = performance.now() - t0;
process.stderr.write(`\n`);

const chain = verifyEventLog(dir);
const out = {
  benchmark: "eventlog-append (S-28)",
  env: envInfo(),
  config: { events: N },
  totalMs: round(totalMs),
  avgMsPerEvent: round(totalMs / N),
  checkpoints,
  verification: {
    ok: chain.ok,
    total: chain.total,
    lastSeq: chain.lastSeq,
    errors: chain.errors?.length ?? 0,
  },
};
fs.rmSync(dir, { recursive: true, force: true });
process.stdout.write(JSON.stringify(out, null, 2) + "\n");
