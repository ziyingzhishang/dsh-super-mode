#!/usr/bin/env node
/**
 * test/archive-partition.mjs — S-29 归档月份分区确定性回归。
 *
 * 覆盖：
 *  1. monthBucket 单元：空/NaN/垃圾/非法月份 → 固定 `unknown`（不随运行日期漂移）；
 *     正常 ISO 时间戳 → 原年月（YYYY-MM）。
 *  2. archiveTerminals 集成：正常终态工单/关注按月归档、文件可读、
 *     事件链 verifyEventLog 与状态 verifyState 均通过。
 *
 * 不依赖当前日期断言任何「当月」结果；非法时间戳断言恒为字面量 "unknown"，
 * 历史时间戳断言其原始年月（证明分桶源自时间戳本身而非系统时钟）。
 *
 * 运行：node test/archive-partition.mjs
 */
import { mkdtempSync, rmSync, readdirSync, readFileSync, existsSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { createStore, monthBucket } from "../lib/store.js";
import { verifyEventLog } from "../lib/eventlog.js";
import { verifyState } from "../lib/integrity.js";

const DAY_MS = 86400000;
const UNKNOWN = "unknown";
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

// ===== 1. monthBucket 单元测试 =====
// 空/缺/非字符串/垃圾/NaN/数字 → unknown
eq(monthBucket(undefined), UNKNOWN, "undefined → unknown");
eq(monthBucket(null), UNKNOWN, "null → unknown");
eq(monthBucket(""), UNKNOWN, "空串 → unknown");
eq(monthBucket("   "), UNKNOWN, "纯空白 → unknown");
eq(monthBucket("garbage"), UNKNOWN, "非日期字符串 → unknown");
eq(monthBucket("NaN"), UNKNOWN, "\"NaN\" → unknown");
eq(monthBucket(NaN), UNKNOWN, "NaN → unknown");
eq(monthBucket(0), UNKNOWN, "0 → unknown");
eq(monthBucket(1734422400000), UNKNOWN, "epoch 毫秒数字 → unknown");
// 非法月份 → unknown
eq(monthBucket("2026-13-01"), UNKNOWN, "月 13 → unknown");
eq(monthBucket("2026-00-01"), UNKNOWN, "月 00 → unknown");
eq(monthBucket("2026-99"), UNKNOWN, "月 99 → unknown");
eq(monthBucket("2026-1"), UNKNOWN, "单位数月份 → unknown");
// 正常时间戳 → 原月（分桶源自时间戳，非系统时钟）
eq(monthBucket("2026-12-17T09:00:00.000Z"), "2026-12", "完整 ISO → 2026-12");
eq(monthBucket("2026-01-01T00:00:00.000Z"), "2026-01", "一月 → 2026-01");
eq(monthBucket("2026-12"), "2026-12", "YYYY-MM → 2026-12");
eq(monthBucket("2026-01"), "2026-01", "YYYY-MM 一月 → 2026-01");
eq(monthBucket("1999-06-15"), "1999-06", "历史日期 → 1999-06");
eq(monthBucket("2030-07-31T23:59:59.999Z"), "2030-07", "未来日期 → 2030-07");
// 确定性：非法时间戳恒为字面量 unknown，不含年月（不随运行日期变化）
const g1 = monthBucket("definitely-not-a-date");
const g2 = monthBucket("definitely-not-a-date");
eq(g1, UNKNOWN, "确定性：垃圾串 → unknown");
eq(g1, g2, "确定性：同输入多次结果一致");
check(!/^\d{4}-\d{2}/.test(monthBucket("definitely-not-a-date")), "确定性：unknown 不含年月（不随运行日期漂移）");

// ===== 2. archiveTerminals 集成测试 =====
const stateDir = mkdtempSync(path.join(os.tmpdir(), "ap-"));
const store = createStore(stateDir);
const wi = store.openWorkitem({ title: "归档工单", request: "S-29 归档回归", cwd: stateDir, authorization: { basis: "explicit", quote: "archive-partition" } });
store.transitionWorkitem(wi.id, { status: "assigned", assignee: "worker" });
const done = store.transitionWorkitem(wi.id, {
  status: "done",
  result: { summary: "完成", checks: [{ command: "npm test", exitCode: 0, evidence: "ALL PASS" }], limitations: [] },
});
eq(done.status, "done", "工单进入 done 终态");

const at = store.addAttention({ kind: "review", workitemId: wi.id, question: "需要审阅", cwd: stateDir });
const resolved = store.resolveAttention(at.id, { outcome: "verified", note: "审阅通过", by: "user" });
check(resolved.resolvedAt != null, "关注项已销账（resolvedAt 非空）");

// 用未来 nowMs + keepRecentTerminals:0 强制归档全部终态
const res = store.archiveTerminals({ nowMs: Date.now() + 2 * DAY_MS, keepRecentTerminals: 0 });
eq(res.archivedWorkitems, 1, "归档 1 条终态工单");
eq(res.archivedAttention, 1, "归档 1 条已销账关注");

// 归档文件名按月分区（正常时间戳不落入 unknown）
const files = readdirSync(path.join(stateDir, "archive")).filter((f) => f.endsWith(".json")).sort();
eq(files.length, 2, "archive/ 恰好两个按月分区文件");
const wiFile = files.find((f) => f.startsWith("workitems-"));
const atFile = files.find((f) => f.startsWith("attention-"));
check(!!wiFile && /^workitems-\d{4}-\d{2}\.json$/.test(wiFile), `工单归档文件名为合法月份分区（${wiFile}）`);
check(!!atFile && /^attention-\d{4}-\d{2}\.json$/.test(atFile), `关注归档文件名为合法月份分区（${atFile}）`);
check(!files.some((f) => f.includes("unknown")), "正常时间戳不落入 unknown 分区");

// 归档文件可读，条目在对应分区中，month 字段与文件名一致
const wiArc = JSON.parse(readFileSync(path.join(stateDir, "archive", wiFile), "utf8"));
const atArc = JSON.parse(readFileSync(path.join(stateDir, "archive", atFile), "utf8"));
check(Array.isArray(wiArc.items) && wiArc.items.some((i) => i.id === wi.id), "工单归档文件含该工单且 items 为数组");
check(Array.isArray(atArc.items) && atArc.items.some((i) => i.id === at.id), "关注归档文件含该关注且 items 为数组");
eq(wiArc.month, wiFile.replace(/^workitems-/, "").replace(/\.json$/, ""), "工单归档 month 字段与文件名一致");
eq(atArc.month, atFile.replace(/^attention-/, "").replace(/\.json$/, ""), "关注归档 month 字段与文件名一致");
eq(wiArc.month, done.updatedAt.slice(0, 7), "工单分桶 = 其 updatedAt 的原始年月");

// 归档后事件链与状态仍一致（不被 verifyEventLog / verifyState 拒绝）
const chain = verifyEventLog(stateDir);
check(chain.ok, "归档后 verifyEventLog 通过");
const integrity = verifyState(stateDir);
check(integrity.ok, "归档后 verifyState 通过（anchored）");
eq(integrity.code, "anchored", "verifyState 状态码为 anchored");

rmSync(stateDir, { recursive: true, force: true });

// ===== 汇总 =====
console.log(`\n${failures.length ? "FAIL" : "ALL PASS"} (${checks} checks)`);
if (failures.length) {
  console.log("失败项：");
  for (const f of failures) console.log(`  - ${f}`);
}
process.exitCode = failures.length ? 1 : 0;
