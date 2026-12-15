#!/usr/bin/env node
/** 命令行入口：verify（只读校验） / bootstrap（旧状态首次锚定）。 */
import path from "node:path";
import { verifyEventLog } from "../lib/eventlog.js";
import { createStore, defaultStateDir } from "../lib/store.js";

const USAGE = "用法：node core/cli.js verify [stateDir] [--json] | node core/cli.js bootstrap [stateDir] [--json]";

function argsOf(argv) {
  const json = argv.includes("--json");
  const rest = argv.filter((a) => a !== "--json");
  const command = rest[0];
  const stateDir = path.resolve(rest[1] ?? defaultStateDir());
  return { command, stateDir, json };
}

function printVerify(v, dir) {
  if (!v.exists) return `verify missing: events.jsonl 不存在（${dir}）；先运行 bootstrap`;
  if (!v.ok) {
    const lines = [`verify fail：共 ${v.total} 条，firstBadLine=${v.firstBadLine}`];
    for (const e of v.errors) lines.push(`  第 ${e.line} 行 [${e.code}] ${e.message}`);
    return lines.join("\n");
  }
  return `verify ok：${v.total} 条，lastSeq=${v.lastSeq}，head=${v.head ?? "-"}`;
}

const { command, stateDir, json } = argsOf(process.argv.slice(2));
if (command !== "verify" && command !== "bootstrap") {
  console.error(USAGE);
  process.exitCode = 64;
} else if (command === "verify") {
  const v = verifyEventLog(stateDir);
  if (json) console.log(JSON.stringify(v, null, 2));
  else console.log(printVerify(v, stateDir));
  if (!v.exists || !v.ok) process.exitCode = 1;
} else {
  try {
    const r = createStore(stateDir).bootstrapBaseline();
    if (json) console.log(JSON.stringify(r, null, 2));
    else if (r.already) console.log(`bootstrap already：已有 ${r.total} 条事件，未重复写 baseline`);
    else console.log(`bootstrap ok：baseline seq=${r.event?.seq}（${stateDir}）`);
    if (!r.ok) process.exitCode = 1;
  } catch (e) {
    console.error(`bootstrap fail：${e.message || e}`);
    process.exitCode = 1;
  }
}
