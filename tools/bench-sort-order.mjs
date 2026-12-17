#!/usr/bin/env node
/**
 * S-16 manual benchmark: pre-fix comparator (791109c) vs current
 * decorate-sort-undecorate sortedWorkitems, on the same deterministic
 * 10,000-item dataset as test/sort-evidence.mjs.
 *
 * Manual only — NOT wired into npm test. The timing check is a single
 * machine-dependent observation; wiring it into CI would make the suite
 * flaky. Exit code is 0 when the median is not worse and the ordering /
 * parse-count assertions hold, 1 when the current median is slower (the
 * numbers are still printed).
 *
 * Usage: node tools/bench-sort-order.mjs [--out report.json]
 */
import { readFileSync, writeFileSync } from "node:fs";
import { performance } from "node:perf_hooks";
import crypto from "node:crypto";
import {
  createSortEvidenceDataset,
  referenceSort,
  loadCurrentSortClient,
  summarizeSortEvidenceDataset,
} from "../test/sort-evidence.mjs";

const RUNS = 5;
const WARMUPS = 2;

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? (sorted[middle - 1] + sorted[middle]) / 2
    : sorted[middle];
}

function round(value) {
  return Number(value.toFixed(3));
}

function hashJson(value) {
  return crypto.createHash("sha256").update(JSON.stringify(value)).digest("hex");
}

function countParseCalls(fn) {
  const original = Date.parse;
  let calls = 0;
  Date.parse = function countingDateParse(...args) {
    calls += 1;
    return original.apply(Date, args);
  };
  let value;
  try {
    value = fn();
  } finally {
    Date.parse = original;
  }
  return { calls, value, restored: Date.parse === original };
}

async function main() {
  const outIndex = process.argv.indexOf("--out");
  const outPath = outIndex !== -1 ? process.argv[outIndex + 1] : null;

  const { client } = await loadCurrentSortClient();
  const items = createSortEvidenceDataset();
  const stats = summarizeSortEvidenceDataset(items);
  const clientSource = readFileSync(new URL("../client.js", import.meta.url));
  const clientSha256 = crypto.createHash("sha256").update(clientSource).digest("hex");

  const referenceOrder = referenceSort(items);
  const currentOrder = client.sortedWorkitems({ items });
  const identicalOrder = hashJson(referenceOrder.map((item) => item.uid))
    === hashJson(currentOrder.map((item) => item.uid));

  // Warm both paths on the same fixture before collecting samples.
  for (let i = 0; i < WARMUPS; i += 1) {
    referenceSort(items);
    client.sortedWorkitems({ items });
  }

  const perRunMs = { reference: [], current: [] };
  // Alternate order per run so thermal/GC drift does not systematically
  // favour one implementation.
  for (let run = 0; run < RUNS; run += 1) {
    const order = run % 2 === 0 ? ["reference", "current"] : ["current", "reference"];
    for (const who of order) {
      const start = performance.now();
      if (who === "reference") referenceSort(items);
      else client.sortedWorkitems({ items });
      perRunMs[who].push(round(performance.now() - start));
    }
  }

  const medianMs = {
    reference: round(median(perRunMs.reference)),
    current: round(median(perRunMs.current)),
  };
  const minMs = {
    reference: Math.min(...perRunMs.reference),
    current: Math.min(...perRunMs.current),
  };
  const maxMs = {
    reference: Math.max(...perRunMs.reference),
    current: Math.max(...perRunMs.current),
  };

  // Parse-call counts are measured outside the timed samples so the counting
  // wrapper cannot skew the elapsed numbers.
  const referenceCount = countParseCalls(() => referenceSort(items));
  const currentCount = countParseCalls(() => client.sortedWorkitems({ items }));
  const parseCalls = {
    reference: referenceCount.calls,
    referenceComparisons: referenceCount.calls / 2,
    current: currentCount.calls,
    currentEqualsItemCount: currentCount.calls === items.length,
  };

  const acceptance = {
    identicalOrder,
    parseCallsLinear: parseCalls.currentEqualsItemCount,
    parseCallsFewerThanReference: parseCalls.current < parseCalls.reference,
    medianNotWorse: medianMs.current <= medianMs.reference,
  };
  const verdict = Object.values(acceptance).every(Boolean) ? "pass" : "fail";

  const report = {
    schema: "s16-sort-order-bench/v1",
    node: process.version,
    tz: process.env.TZ || null,
    dataset: {
      size: stats.size,
      sha256: stats.sha256,
      distinctParsedTimestamps: stats.distinctParsedTimestamps,
      tiedTimestampGroups: stats.tiedTimestampGroups,
      tiedItems: stats.tiedItems,
      missingUpdatedAt: stats.missingUpdatedAt,
      invalidTimestampStrings: stats.invalidTimestampStrings,
      numericEpochValues: stats.numericEpochValues,
      numericEpochStrings: stats.numericEpochStrings,
      specialCharacterIds: stats.specialCharacterIds,
    },
    client: { path: "client.js", sha256: clientSha256 },
    warmupRuns: WARMUPS,
    runs: RUNS,
    perRunMs,
    medianMs,
    minMs,
    maxMs,
    speedup: medianMs.current > 0 ? round(medianMs.reference / medianMs.current) : null,
    parseCalls,
    acceptance,
    verdict,
  };

  if (outPath) writeFileSync(outPath, `${JSON.stringify(report, null, 2)}\n`);
  console.log(JSON.stringify(report, null, 2));
  if (verdict !== "pass") {
    console.error("S-16 bench: acceptance failed — see report.acceptance");
    process.exitCode = 1;
  }
}

try {
  await main();
} catch (error) {
  console.error("FAIL: S-16 sort-order benchmark");
  console.error(error && error.stack ? error.stack : String(error));
  process.exitCode = 1;
}
