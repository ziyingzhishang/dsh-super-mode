/** Phase 1 shadow review: no acceptance writes, single attempt, drift/cancel gates. */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { createStore } from "../lib/store.js";
import { buildTools } from "../core/tools.js";
import { AutoAcceptCoordinator } from "../core/auto-accept/coordinator.js";
import { ShadowJournal } from "../core/auto-accept/journal.js";
import { digestValue } from "../core/auto-accept/policy.js";
import { readFileSync as readFs } from "node:fs";

let failures = 0;
let currentRepo = "";
const ok = (m) => console.log("ok:", m);
const fail = (m) => { failures++; console.log("FAIL:", m); };
const check = (cond, m) => cond ? ok(m) : fail(m);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const git = (cwd, ...args) => execFileSync("git", args, { cwd, env: { ...process.env, GIT_TERMINAL_PROMPT: "0" }, stdio: "pipe" }).toString();

function makeRepo() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "sam-aa-"));
  const repo = path.join(root, "repo");
  fs.mkdirSync(path.join(repo, "src"), { recursive: true });
  git(repo, "init", "-q");
  git(repo, "config", "user.email", "test@example.invalid");
  git(repo, "config", "user.name", "Test");
  fs.writeFileSync(path.join(repo, "src/a.txt"), "base\n");
  git(repo, "add", "src/a.txt");
  git(repo, "commit", "-qm", "base");
  const stateDir = path.join(root, "state");
  fs.mkdirSync(stateDir, { recursive: true });
  return { root, repo, stateDir };
}

function writePolicy(stateDir, policy) {
  const raw = { version: 1, policies: { review: {
    enabled: true, mode: "shadow", allowPaths: ["src/**"], denyPaths: [],
    criteria: [{ id: "c1", statement: "change is documented and correct" }],
    checks: [{ id: "smoke", argv: [process.execPath, "-e", "process.exit(0)"] }],
    limits: { maxReviewerMs: 1000 },
    reviewer: { preset: "superagent-reviewer" },
    ...policy,
  } } };
  const file = path.join(stateDir, "auto-accept.json");
  fs.writeFileSync(file, JSON.stringify(raw, null, 2));
  fs.chmodSync(file, 0o600);
  return raw;
}

function rootExec(repo, id = "root-session") {
  return { agent: { session: { id, header: { origin: "root", cwd: repo, delegationDepth: 0 } } } };
}

function fakeReviewer(onStart = () => {}) {
  const calls = [];
  return {
    calls,
    subagents: {
      async startActivation(spec) {
        calls.push(spec);
        onStart(spec);
        const result = new Promise((resolve) => setTimeout(() => resolve({ stopReason: "completed", structured: {
          verdict: "pass", summary: "looks fine", criteria: [{ id: "c1", verdict: "pass", reason: "verified from material" }],
        } }), 2));
        return { childId: "child-reviewer", name: "reviewer", result, async dispose() {} };
      },
    },
  };
}

async function setup({ policy = {}, reviewer, agents = null } = {}) {
  const { root, repo, stateDir } = makeRepo();
  writePolicy(stateDir, policy);
  const store = createStore(stateDir);
  const fake = reviewer ?? fakeReviewer();
  const coordinator = new AutoAcceptCoordinator({ store, stateDir, subagents: fake.subagents, agents, recover: false });
  const tools = buildTools(store, { autoAcceptCoordinator: coordinator });
  const exec = rootExec(repo);
  const opened = await tools.workitem.execute({ action: "open", title: "shadow test", request: "implement change",
    authorization: { basis: "explicit", quote: "do it" }, autoAccept: { policyId: "review" } }, exec);
  if (!opened.ok) throw new Error(`open failed: ${opened.error}`);
  fs.writeFileSync(path.join(repo, "src/a.txt"), "base\nchanged\n");
  const working = store.transitionWorkitem(opened.item.id, { status: "working" }, { expectedRevision: opened.item.revision });
  const done = await tools.workitem.execute({ action: "done", id: opened.item.id, expectedRevision: working.revision,
    result: { summary: "done", artifacts: [{ path: "src/a.txt" }] } }, exec);
  if (!done.ok) throw new Error(`done failed: ${done.error}`);
  await coordinator.whenIdle();
  const records = new ShadowJournal({ stateDir }).list();
  return { root, repo, stateDir, store, coordinator, tools, exec, opened, done, records, record: records[0], fake };
}

// ---- usage: capture the live child before the activation result removes it ----
{
  let childPresent = true;
  const observedCalls = [];
  const child = { session: { async readEvents() {
    observedCalls.push("read");
    return [
      { type: "assistant/message", data: { usage: { inputTokens: 100, outputTokens: 20, totalTokens: 120 } } },
      { type: "assistant/message", data: { usage: { inputTokens: 50, outputTokens: 10, totalTokens: 60, cacheReadTokens: 7 } } },
    ];
  } } };
  const agents = { get(id) { if (id === "child-usage") return childPresent ? child : null; if (id === "root-session") return {}; return null; } };
  const reviewer = { calls: [], subagents: { async startActivation(spec) {
    reviewer.calls.push(spec);
    let finish;
    const result = new Promise((resolve) => { finish = resolve; });
    // Live while the coordinator captures the handle; removed by completion.
    setTimeout(() => { childPresent = false; finish({ stopReason: "completed", structured: { verdict: "pass", summary: "ok", criteria: [{ id: "c1", verdict: "pass", reason: "ok" }] } }); }, 20);
    return { childId: "child-usage", result, async dispose() {} };
  } } };
  const s = await setup({ reviewer, agents });
  check(s.record.outcome === "pass" && s.record.usage?.inputTokens === 150 && s.record.usage?.outputTokens === 30
    && s.record.usage?.totalTokens === 180 && s.record.usage?.cacheReadTokens === 7 && s.record.usage?.steps === 2,
    "usage：子会话完成后被移除，仍从提前捕获的 session 汇总 tokens");
}

// ---- reviewer preset: no tools, only persona; no core schema can leak tools ----
{
  const yml = readFs(new URL("../cordis.patch.yml", import.meta.url), "utf8");
  const start = yml.indexOf("- id: superagent-reviewer-preset");
  const end = yml.indexOf("- id: superagent-worker-preset", start);
  const block = start >= 0 && end > start ? yml.slice(start, end) : "";
  check(block.includes("id: superagent-reviewer") && block.includes("order: 82"), "preset：注册 superagent-reviewer");
  check(block.includes("name: '@deepseek-ai/dsh-persona'")
    && !/name: '@deepseek-ai\/dsh-(tool|skill|command|mcp)|@ziyingzhishang\/dsh-super-mode|@resido\/dsh/.test(block),
    "preset：只含 persona，不挂 fs/search/bash/skill/subagent/workitem/web/MCP 工具");
}

// ---- shadow journal: 0600, exclusive claim, restart semantics ----
{
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sam-aa-journal-"));
  const stateDir = path.join(dir, "state"); fs.mkdirSync(stateDir);
  const j = new ShadowJournal({ stateDir });
  const rec = { schema: 1, runId: "r1", workitemId: "WI-1", itemRevision: 1, status: "pending", outcome: null,
    host: { pid: process.pid, startedAt: Math.round(Date.now() - process.uptime() * 1000) }, createdAt: new Date().toISOString() };
  const a = j.claim({ workitemId: "WI-1", revision: 1, record: rec });
  const b = j.claim({ workitemId: "WI-1", revision: 1, record: { ...rec, runId: "r2" } });
  const file = path.join(stateDir, "auto-accept-shadow", "WI-1-r1.json");
  check(a.claimed === true && b.claimed === false, "journal：同一 (item, revision) 只可 claim 一次");
  check((fs.statSync(file).mode & 0o777) === 0o600, "journal：记录权限 0600");
  check((fs.statSync(path.dirname(file)).mode & 0o777) === 0o700, "journal：目录权限 0700");
  j.recoverInterrupted();
  check(j.readFile(file).status === "pending", "journal：本进程在途记录不被误标中断");
  // A record from this same PID but an older host epoch (restart + PID reuse) is interrupted.
  j.update({ ...rec, host: { pid: process.pid, startedAt: Date.now() - 999999 } });
  const changed = j.recoverInterrupted();
  check(changed.length === 1 && j.readFile(file).status === "host_interrupted" && j.readFile(file).reason === "host_interrupted",
    "journal：重启后孤立 pending 标 host_interrupted，绝不重跑");
  check(j.claim({ workitemId: "WI-1", revision: 1, record: rec }).claimed === false, "journal：host_interrupted 后仍禁止第二次 claim");
}

// ---- root gate, pass, no acceptance write, single attempt, record content ----
try {
  const s = await setup();
  check(s.records.length === 1 && s.record.outcome === "pass", "影子通过：记录 outcome=pass");
  check(s.record.materialSha256 && s.record.review?.verdict === "pass" && s.record.usage === null, "影子记录含 material digest、review、criteria、耗时");
  check(Array.isArray(s.record.criteria) && s.record.criteria[0].id === "c1", "影子记录保存 criteria");
  check(s.fake.calls.length === 1 && s.fake.calls[0].agentPreset === "superagent-reviewer"
    && s.fake.calls[0].outputSchema?.properties?.verdict && s.fake.calls[0].inheritsParentContext === false,
    "reviewer：无工具 preset、outputSchema、不继承上下文、仅一次 activation");
  check(s.fake.calls[0].prompt[0].text.includes("不可信") && s.fake.calls[0].prompt[0].text.includes("src/a.txt"), "reviewer：材料包含不可信声明与变更路径");
  const item = s.store.getWorkitem(s.opened.item.id);
  check(item.status === "done" && item.acceptance == null && item.reviews == null, "影子通过：workitem 仍 done，不写 acceptance/reviews");
  const again = s.coordinator.onDone(item, { exec: s.exec });
  await s.coordinator.whenIdle();
  check(again === null && s.fake.calls.length === 1, "重复 done/重复回调：不会第二次激活 reviewer");

  // Subagent delegation and unknown callers are rejected at open.
  const subExec = { agent: { session: { id: "sub", header: { origin: "subagent", cwd: s.repo, delegationDepth: 1 } } } };
  let rejected = null;
  try { s.coordinator.prepareOpen({ policyId: "review" }, subExec); } catch (e) { rejected = e; }
  const prep = s.coordinator.prepareOpen({ policyId: "review" }, subExec);
  check(prep.ok === false && prep.error.includes("root"), "门禁：子会话/委派者不能绑定 autoAccept");
  const extra = s.coordinator.prepareOpen({ policyId: "review", admin: true }, s.exec);
  check(extra.ok === false, "门禁：autoAccept 只接受 policyId，未知字段拒绝");
} catch (e) { fail(`pass 场景异常：${e.stack}`); }

// ---- host checks fail: reviewer must not run ----
try {
  const s = await setup({ policy: { checks: [{ id: "fail", argv: [process.execPath, "-e", "process.exit(1)"] }] } });
  check(s.record.outcome === "fail" && s.record.reason === "host_check_failed", "checks 非零：直接 fail，不进入通过路径");
  check(s.fake.calls.length === 0, "checks 失败：reviewer 未被激活");
  check(s.store.getWorkitem(s.opened.item.id).acceptance == null, "checks 失败：不改工单验收状态");
} catch (e) { fail(`checks 失败场景异常：${e.stack}`); }

// ---- path not allowed / policy changed after binding ----
try {
  const { repo, stateDir } = makeRepo();
  writePolicy(stateDir, {});
  const store = createStore(stateDir);
  const fake = fakeReviewer();
  const coordinator = new AutoAcceptCoordinator({ store, stateDir, subagents: fake.subagents, recover: false });
  const tools = buildTools(store, { autoAcceptCoordinator: coordinator });
  const exec = rootExec(repo);
  const opened = await tools.workitem.execute({ action: "open", title: "t", request: "r", authorization: { basis: "explicit", quote: "do it" }, autoAccept: { policyId: "review" } }, exec);
  fs.writeFileSync(path.join(repo, "outside.txt"), "not allowed\n");
  const working = store.transitionWorkitem(opened.item.id, { status: "working" }, { expectedRevision: opened.item.revision });
  await tools.workitem.execute({ action: "done", id: opened.item.id, expectedRevision: working.revision, result: { summary: "d", artifacts: [{ path: "outside.txt" }] } }, exec);
  await coordinator.whenIdle();
  let rec = new ShadowJournal({ stateDir }).list()[0];
  check(rec.outcome === "blocked" && rec.reason === "path_not_allowed" && fake.calls.length === 0, "路径越界：blocked path_not_allowed，不进入 reviewer/通过路径");

  // Policy mutation after binding: gate blocks before material/reviewer.
  fs.rmSync(path.join(repo, "outside.txt"));
  const o2 = await tools.workitem.execute({ action: "open", title: "t2", request: "r", authorization: { basis: "explicit", quote: "do it" }, autoAccept: { policyId: "review" } }, exec);
  writePolicy(stateDir, { criteria: [{ id: "c1", statement: "changed policy statement" }] });
  fs.writeFileSync(path.join(repo, "src/a.txt"), "changed more\n");
  const w2 = store.transitionWorkitem(o2.item.id, { status: "working" }, { expectedRevision: o2.item.revision });
  await tools.workitem.execute({ action: "done", id: o2.item.id, expectedRevision: w2.revision, result: { summary: "d", artifacts: [{ path: "src/a.txt" }] } }, exec);
  await coordinator.whenIdle();
  rec = new ShadowJournal({ stateDir }).list().find((r) => r.workitemId === o2.item.id);
  check(rec.outcome === "blocked" && rec.reason === "policy_changed" && fake.calls.length === 0, "策略重读：摘要变化 ⇒ blocked policy_changed");
} catch (e) { fail(`路径/策略场景异常：${e.stack}`); }

// ---- invalid structured output and mutation during review -> fail closed ----
try {
  let n = 0;
  const bad = fakeReviewer(() => {});
  bad.subagents.startActivation = async () => {
    n++;
    const call = n;
    const result = new Promise((resolve) => setTimeout(() => resolve(call === 1
      ? { stopReason: "completed", structured: { verdict: "pass", summary: "bad", criteria: [] } }
      : { stopReason: "completed", structured: { verdict: "pass", summary: "ok", criteria: [{ id: "c1", verdict: "pass", reason: "r" }] } }), 2));
    return { childId: "bad-child", result, async dispose() {} };
  };
  const s = await setup({ reviewer: bad });
  check(s.record.outcome === "error" && s.record.reason === "invalid_reviewer_output", "缺字段/非法 criteria：error invalid_reviewer_output（fail closed）");
} catch (e) { fail(`非法输出场景异常：${e.stack}`); }

// ---- snapshot changed during review and timeout ----
try {
  const mut = fakeReviewer();
  mut.subagents.startActivation = async () => {
    const result = new Promise((resolve) => setTimeout(() => resolve({ stopReason: "completed",
      structured: { verdict: "pass", summary: "ok", criteria: [{ id: "c1", verdict: "pass", reason: "r" }] } }), 2));
    return { childId: "mut", result, async dispose() {
      // Simulate an out-of-band edit while the reviewer was running.
      fs.writeFileSync(path.join(currentRepo, "src/a.txt"), "base\nchanged\nout-of-band\n");
    } };
  };
  const { root, repo, stateDir } = makeRepo();
  currentRepo = repo;
  writePolicy(stateDir, {});
  const store = createStore(stateDir);
  const coord = new AutoAcceptCoordinator({ store, stateDir, subagents: mut.subagents, recover: false });
  const tools = buildTools(store, { autoAcceptCoordinator: coord });
  const exec = rootExec(repo);
  const op = await tools.workitem.execute({ action: "open", title: "t", request: "r", authorization: { basis: "explicit", quote: "do it" }, autoAccept: { policyId: "review" } }, exec);
  fs.writeFileSync(path.join(repo, "src/a.txt"), "base\nchanged\n");
  const w = store.transitionWorkitem(op.item.id, { status: "working" }, { expectedRevision: op.item.revision });
  await tools.workitem.execute({ action: "done", id: op.item.id, expectedRevision: w.revision, result: { summary: "d", artifacts: [{ path: "src/a.txt" }] } }, exec);
  await coord.whenIdle();
  const rec = new ShadowJournal({ stateDir }).list()[0];
  check(rec.outcome === "cancelled" && rec.reason === "snapshot_changed", "并发修改：reviewer 通过也 cancelled snapshot_changed");

  let disposed = false;
  const never = { async startActivation() { let resolve; const result = new Promise((r) => { resolve = r; }); return { childId: "slow", result, async dispose() { disposed = true; } }; } };
  // The coordinator's timeout timer is unref'd (host lifetime owns the loop);
  // keep this test process alive so the timeout can actually fire.
  const keepAlive = setInterval(() => {}, 20);
  let t;
  try { t = await setup({ policy: { limits: { maxReviewerMs: 40 } }, reviewer: { calls: [], subagents: never } }); }
  finally { clearInterval(keepAlive); }
  check(t.record.outcome === "error" && t.record.reason === "reviewer_timeout" && disposed === true, "reviewer 超时：dispose 并落 error reviewer_timeout");
} catch (e) { fail(`快照/超时场景异常：${e.stack}`); }

console.log(failures === 0 ? "\nALL PASS" : `\n${failures} FAILED`);
process.exit(failures === 0 ? 0 : 1);
