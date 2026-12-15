/** 自包含冒烟测试：node test/smoke.mjs（无依赖，不碰真实状态库）。 */
import { readFileSync, existsSync, mkdtempSync, readdirSync, writeFileSync, rmSync, statSync } from "node:fs";
import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { pathToFileURL } from "node:url";
import os from "node:os";
import path from "node:path";
import { createStore, ATTENTION_POLICY } from "../lib/store.js";
import { verifyEventLog, GENESIS_PREV, calculateHash } from "../lib/eventlog.js";
import { checkRules } from "../lib/rules.js";
import { buildTools, renderSnapshot } from "../core/tools.js";
import { MODE_MANIFESTO, registerPrompt } from "../core/prompt.js";

const PKG = new URL("..", import.meta.url).pathname.replace(/\/$/, "");
let failures = 0;
const fail = (m) => { failures++; console.log("FAIL:", m); };
const ok = (m) => console.log("ok:", m);
const read = (f) => readFileSync(`${PKG}/${f}`, "utf8");
const tmp = () => mkdtempSync(path.join(os.tmpdir(), "sam-smoke-"));

// ===== 1. 清单 / 导出 / patch =====
function testManifest() {
  const pkg = JSON.parse(read("package.json"));
  pkg.name === "@ziyingzhishang/dsh-super-mode" ? ok("package name") : fail(`package name ${pkg.name}`);
  pkg.version === "1.0.1" ? ok("version 1.0.1") : fail(`version ${pkg.version}`);
  pkg.dsh?.bundle?.patch === "./cordis.patch.yml" ? ok("dsh.bundle.patch") : fail("dsh.bundle.patch");
  pkg.exports?.["./core"] === "./core/index.js" ? ok("exports ./core") : fail("exports ./core");
  !pkg.exports?.["."] && !pkg.exports?.["./client"] ? ok("无根导出/无 client 导出") : fail("多余导出");
  if (pkg.dsh?.client) fail("dsh.client 应保持删除"); else ok("dsh.client 已删除");
  for (const dead of ["index.js", "lib/routes.js", "lib/metrics.js", "icon.svg", "client.js", "locale", "core/locale"]) {
    existsSync(`${PKG}/${dead}`) ? fail(`死文件复活: ${dead}`) : ok(`已删 ${dead}`);
  }
  for (const f of ["core/index.js", "core/tools.js", "core/prompt.js", "lib/store.js", "lib/rules.js", "lib/rules.default.js", "cordis.patch.yml", "README.md", "CHANGELOG.md", "HISTORY-GAPS.md"]) {
    existsSync(`${PKG}/${f}`) ? ok(`存在 ${f}`) : fail(`缺文件 ${f}`);
  }
  for (const f of ["core/", "lib/", "cordis.patch.yml", "README.md", "CHANGELOG.md", "HISTORY-GAPS.md"]) {
    (pkg.files || []).includes(f) ? ok(`files 覆盖 ${f}`) : fail(`files 未覆盖 ${f}`);
  }
  for (const [, target] of Object.entries(pkg.exports || {})) {
    existsSync(path.join(PKG, target)) ? ok(`exports 目标存在 ${target}`) : fail(`exports 目标缺失 ${target}`);
  }

  const patch = read("cordis.patch.yml");
  const rows = patch.split("\n").filter((l) => !l.trim().startsWith("#")).join("\n");
  patch.includes("superagent-mode-preset") ? ok("patch：模式 preset") : fail("patch 缺模式 preset");
  patch.includes("superagent-worker-preset") ? ok("patch：执行器 preset") : fail("patch 缺执行器 preset");
  (patch.match(/'@ziyingzhishang\/dsh-super-mode\/core'/g) || []).length === 2
    ? ok("patch：两处 core 指向新包名") : fail("patch core 引用不是 2 处新包名");
  !patch.includes("@local/superagent-mode") ? ok("patch 无旧包名") : fail("patch 仍含旧包名");
  !/^\s*- id: superagent-mode\s*$/m.test(patch) ? ok("patch 无根插件行（死代码）") : fail("patch 仍有根插件行");
  !patch.includes("thresholdChars") ? ok("patch 无 Resido 越界阈值（边界去重）") : fail("patch 仍含 thresholdChars");
  !rows.includes("stateDir") ? ok("patch 无 stateDir 硬编码") : fail("patch 含 stateDir");
  !rows.includes("bash-sandbox") && !rows.includes("pwsh-sandbox") ? ok("preset 无 sandbox 提供者行") : fail("preset 含 sandbox 提供者行");
  !rows.includes("dshHomePath") ? ok("patch 无 Loader 表达式依赖") : fail("patch 含 dshHomePath");
  const bundle = read("README.md");
  bundle.includes("@ziyingzhishang/dsh-super-mode") ? ok("README 用新包名") : fail("README 无新包名");
}

// ===== 2. store：工单状态机 =====
function testStore(dir) {
  const s = createStore(dir);
  const wi = s.openWorkitem({ title: "T", request: "R", authorization: "explicit", cwd: dir });
  wi.id === "WI-1" && wi.status === "open" ? ok("open → WI-1") : fail("open workitem");
  let missingAssignee = false;
  try { s.transitionWorkitem("WI-1", { status: "assigned" }); } catch { missingAssignee = true; }
  missingAssignee ? ok("assign 缺 assignee → 拒绝") : fail("assign 缺 assignee 未拒绝");
  s.transitionWorkitem("WI-1", { status: "assigned", assignee: "worker" });
  s.transitionWorkitem("WI-1", { status: "working", note: "进行中" });
  const done = s.transitionWorkitem("WI-1", {
    status: "done",
    result: {
      summary: "完成",
      checks: [{ command: "npm test", exitCode: 0, evidence: "ALL PASS" }],
      limitations: [],
    },
  });
  done.status === "done" && done.progress.length === 1 ? ok("状态机 open→assigned→working→done") : fail("状态机链路");
  done.verification?.state === "unverified" && done.version === 2
    ? ok("done 后 verification.state=unverified") : fail(`done 验收状态 ${JSON.stringify(done.verification)}`);
  try { s.transitionWorkitem("WI-1", { status: "working" }); fail("终态可回退（不该）"); } catch { ok("终态不可回退"); }
  s.openWorkitem({ title: "T2", request: "R2", authorization: "explicit", cwd: "/tmp/x" });
  s.listWorkitems({ status: "open" }).length === 1 ? ok("listWorkitems({status}) 过滤生效") : fail("listWorkitems 过滤");
  s.listWorkitems({ status: "done" }).length === 1 ? ok("listWorkitems done") : fail("listWorkitems done");

  // blocked → 自动登记 attention
  const w2 = s.openWorkitem({ title: "T3", request: "R3", authorization: "explicit" });
  s.transitionWorkitem(w2.id, { status: "blocked", blockedReason: "缺决策 X" });
  const ats = s.listAttention();
  ats.length === 1 && ats[0].kind === "help" && ats[0].workitemId === w2.id ? ok("blocked 自动登记 attention") : fail("blocked attention");
  s.clearAttention(ats[0].id, {
    outcome: "approved", note: "已确认", by: "user", source: "user-message", quote: "可以",
  });
  s.listAttention().length === 0 ? ok("clear 后离开默认列表") : fail("clear 未生效");
  s.listAttention({ includeResolved: true }).length === 1 ? ok("includeResolved 可回查") : fail("includeResolved");
}

// ===== 3. attention 生命周期：去重 / 老化 / 自动归档 =====
function testAttentionLifecycle() {
  const dir = tmp();
  const s = createStore(dir);
  const a = s.addAttention({ kind: "decision", question: "要我做什么？" });
  const b = s.addAttention({ kind: "decision", question: "要我做什么？" });
  a.id === b.id ? ok("同 kind+question+工单 去重（同 id）") : fail("去重失败");
  s.listAttention().length === 1 ? ok("去重后只 1 条") : fail("去重后条目数不对");
  const c = s.addAttention({ kind: "review", question: "要我做什么？" });
  c.id !== a.id ? ok("不同 kind 不去重") : fail("kind 不同也被去重");
  const d = s.addAttention({ kind: "decision", question: "另一个问题" });
  d.id !== a.id ? ok("不同 question 不去重") : fail("question 不同也被去重");
  ATTENTION_POLICY.staleHours === 72 && ATTENTION_POLICY.autoArchiveDays === false
    && ATTENTION_POLICY.manualArchiveDays === 7 && ATTENTION_POLICY.maxVisible === 8
    ? ok("ATTENTION_POLICY 72h / 自动归档关闭 / 手工阈值 7d / 8")
    : fail("ATTENTION_POLICY 异常");

  // 手工把两条改老：80h → 老化；8 天 → 仍必须保留，读操作不得自动归档。
  const raw = JSON.parse(readFileSync(path.join(dir, "attention.json"), "utf8"));
  const old = raw.items.find((i) => i.id === c.id);
  old.createdAt = new Date(Date.now() - 80 * 3600 * 1000).toISOString();
  const veryOld = raw.items.find((i) => i.id === d.id);
  veryOld.createdAt = new Date(Date.now() - 8 * 24 * 3600 * 1000).toISOString();
  writeFileSync(path.join(dir, "attention.json"), JSON.stringify(raw, null, 2));

  const listed = s.listAttention();
  listed.map((i) => i.id).includes(c.id) && listed.map((i) => i.id).includes(d.id)
    ? ok("默认列表不隐藏老化条目") : fail("默认列表仍隐藏老化条目");
  listed.length === 3 ? ok("默认列表含全部 3 条未销账") : fail(`默认未销账数 ${listed.length}`);
  const sum0 = s.attentionSummary();
  sum0.active === 1 && sum0.stale === 2 ? ok("summary active=1 stale=2") : fail(`summary ${JSON.stringify(sum0)}`);

  const before = readFileSync(path.join(dir, "attention.json"), "utf8");
  const mtimeBefore = statSync(path.join(dir, "attention.json")).mtimeMs;
  const snapStable = s.snapshot();
  s.snapshot();
  readFileSync(path.join(dir, "attention.json"), "utf8") === before
    && statSync(path.join(dir, "attention.json")).mtimeMs === mtimeBefore
    && !existsSync(path.join(dir, "archive"))
    ? ok("mode_status/snapshot 读操作不写 attention、不建 archive")
    : fail("snapshot 读操作改动了 attention/archive");
  const snapText = renderSnapshot(snapStable);
  snapStable.attention.stale === 2 && snapStable.attention.unresolved === 3
    && snapStable.attention.visible.some((i) => i.id === c.id && i.aging === true)
    && snapStable.attention.visible.some((i) => i.id === d.id && i.aging === true)
    && snapText.includes(c.id) && snapText.includes(d.id)
    ? ok("老化项在 mode_status 摘要与文本中可见")
    : fail("老化项仍被 mode_status 隐藏");

  const arch = s.archiveStaleAttention({});
  arch.archived === 1 && arch.ids[0] === d.id ? ok("仅显式手工归档 >7d 的 1 条") : fail(`archive ${JSON.stringify(arch)}`);
  const files = readdirSync(path.join(dir, "archive"));
  files.some((f) => /^attention-\d{4}-\d{2}\.json$/.test(f)) ? ok("归档文件按月落盘") : fail("无归档文件");
  const arc = JSON.parse(readFileSync(path.join(dir, "archive", files.find((f) => f.startsWith("attention-"))), "utf8"));
  arc.items.some((i) => i.id === d.id && i.resolution?.action === "stale-archive") ? ok("归档回执 action=stale-archive") : fail("归档回执缺失");
  s.listAttention({ includeResolved: true, includeStale: true }).some((i) => i.id === d.id) ? fail("归档条目仍在 attention.json") : ok("归档条目已移出 attention.json");

  // snapshot 必须摘要化：不含全量 workitems 数组，body 有界
  for (let i = 0; i < 20; i++) s.openWorkitem({ title: `批量 ${i}`, request: "r", authorization: "explicit" });
  const snap = s.snapshot();
  Array.isArray(snap.workitems) ? fail("snapshot 仍返回全量 workitems 数组") : ok("snapshot.workitems 是摘要对象");
  typeof snap.workitems.total === "number" && Array.isArray(snap.workitems.focus) ? ok("snapshot 有计数+焦点") : fail("snapshot 结构");
  snap.workitems.focus.length <= ATTENTION_POLICY.maxVisible ? ok("focus ≤ 8") : fail("focus 超 8");
  snap.attention.visible.length <= ATTENTION_POLICY.maxVisible ? ok("attention.visible ≤ 8") : fail("visible 超 8");
  JSON.stringify(snap).length < 4000 ? ok(`snapshot 体积有界 (${JSON.stringify(snap).length})`) : fail("snapshot 过大");

  // 超过 8 条时必须显式给出被折叠数量与 IDs，不能用“前 8 条”静默隐藏。
  for (let i = 0; i < 10; i++) s.addAttention({ kind: "help", question: `折叠测试 ${i}` });
  const manySnap = s.snapshot();
  const hidden = manySnap.attention.hidden;
  const visibleIds = new Set(manySnap.attention.visible.map((i) => i.id));
  hidden?.count === 4 && hidden.ids.length === 4 && hidden.ids.every((id) => !visibleIds.has(id))
    ? ok("摘要折叠 4 条时给出数量+全部 IDs") : fail(`折叠元数据 ${JSON.stringify(hidden)}`);
  const manyText = renderSnapshot(manySnap);
  manyText.includes(`还有 ${hidden?.count} 条`) && hidden.ids.every((id) => manyText.includes(id))
    ? ok("mode_status 文本列出折叠数量+IDs") : fail("mode_status 文本静默折叠");
  rmSync(dir, { recursive: true, force: true });
}

// ===== 4. 事件链：baseline 锚定 / 追加 / 精确到行的篡改检测 =====
function testEventChain() {
  const dir = tmp();
  const legacyWI = {
    seq: 291,
    items: [{ id: "WI-1", title: "旧数据", request: "历史请求", status: "done", result: "old result" }],
  };
  const legacyAT = {
    seq: 12,
    items: [{ id: "AT-4", kind: "help", question: "旧关注项", createdAt: "2026-12-01T00:00:00.000Z", resolvedAt: null }],
  };
  const rawWI = JSON.stringify(legacyWI, null, 2);
  const rawAT = JSON.stringify(legacyAT, null, 2);
  writeFileSync(path.join(dir, "workitems.json"), rawWI);
  writeFileSync(path.join(dir, "attention.json"), rawAT);
  const digest = (s) => createHash("sha256").update(s).digest("hex");
  const s = createStore(dir);
  const base = s.bootstrapBaseline();
  base.ok && base.event?.seq === 1 && base.event?.prevHash === GENESIS_PREV
    ? ok("baseline 事件 seq=1 锚定 GENESIS") : fail(`baseline ${JSON.stringify(base)}`);
  base.event?.activity === "baseline.import"
    && base.event?.after?.workitems?.sha256 === digest(rawWI)
    && base.event?.after?.attention?.sha256 === digest(rawAT)
    && base.event?.after?.workitems?.count === 1 && base.event?.after?.attention?.count === 1
    ? ok("baseline 引用旧文件 SHA-256 / seq / count，未补造旧工单")
    : fail(`baseline 锚点错误 ${JSON.stringify(base.event)}`);
  JSON.parse(readFileSync(path.join(dir, "workitems.json"), "utf8")).items.length === 1
    ? ok("baseline 后旧 WI 数不增加") : fail("baseline 补造了旧 WI");
  const duplicate = s.bootstrapBaseline();
  duplicate.ok && duplicate.event?.seq === 1 ? ok("baseline 幂等") : fail("baseline 重复写入");

  const w = s.openWorkitem({ title: "新工单", request: "新请求", authorization: "explicit", cwd: dir });
  const a = s.addAttention({ kind: "help", question: "新关注项", sessionId: "s1", cwd: dir });
  w.id === "WI-292" && a.id === "AT-13" ? ok("baseline 后新记录沿用原 seq") : fail(`baseline 后新记录 seq: ${w.id}/${a.id}`);
  const v1 = verifyEventLog(dir);
  v1.ok && v1.total === 3 && v1.lastSeq === 3 ? ok("事件链：baseline + 2 次写 = 3 条，verify 通过") : fail(`verify ${JSON.stringify(v1)}`);
  const all = readFileSync(path.join(dir, "events.jsonl"), "utf8").trimEnd().split("\n").map(JSON.parse);
  const last = all[2];
  last.activity === "attention.open" && last.target === a.id
    && last.actor?.sessionId === "s1" && last.actor?.cwd === dir
    && last.before === null && last.after?.id === a.id
    && last.hash === calculateHash(last) && last.prevHash === all[1].hash
    ? ok("事件带 actor/activity/target/before/after/prevHash/hash") : fail("事件字段缺失");

  const original = readFileSync(path.join(dir, "events.jsonl"), "utf8");
  const tampered = original.split("\n");
  const e2 = JSON.parse(tampered[1]);
  e2.after.title = "被篡改";
  tampered[1] = JSON.stringify(e2);
  writeFileSync(path.join(dir, "events.jsonl"), tampered.join("\n"));
  const v2 = verifyEventLog(dir);
  !v2.ok && v2.firstBadLine === 2 && v2.errors.some((e) => e.code === "hash_mismatch")
    ? ok("内容篡改 → verify 失败并指行 2") : fail(`篡改检测 ${JSON.stringify(v2)}`);
  const brokenSnap = s.snapshot();
  brokenSnap.events.state === "broken" && brokenSnap.events.firstBadLine === 2
    && renderSnapshot(brokenSnap).includes("事件链 verify fail：第 2 行损坏")
    ? ok("mode_status 摘要显示事件链损坏与坏行") : fail(`坏链摘要 ${JSON.stringify(brokenSnap.events)}`);

  const lines = original.trimEnd().split("\n");
  const deleted = [lines[0], lines[2], ""].join("\n");
  writeFileSync(path.join(dir, "events.jsonl"), deleted);
  const v3 = verifyEventLog(dir);
  !v3.ok && v3.firstBadLine === 2 && v3.errors.some((e) => e.code === "seq_mismatch" || e.code === "chain_mismatch")
    ? ok("删行/链断裂 → verify 失败并指行 2") : fail(`删行检测 ${JSON.stringify(v3)}`);

  writeFileSync(path.join(dir, "events.jsonl"), [lines[0], lines[1], lines[1], lines[2], ""].join("\n"));
  const v4 = verifyEventLog(dir);
  !v4.ok && v4.firstBadLine === 3 && v4.errors.some((e) => e.code === "seq_mismatch")
    ? ok("插入重复行 → verify 失败并指行 3") : fail(`插行检测 ${JSON.stringify(v4)}`);

  writeFileSync(path.join(dir, "events.jsonl"), [lines[0], lines[2], lines[1], ""].join("\n"));
  const v5 = verifyEventLog(dir);
  !v5.ok && v5.firstBadLine === 2 ? ok("重排事件 → verify 失败并指行 2") : fail(`重排检测 ${JSON.stringify(v5)}`);

  writeFileSync(path.join(dir, "events.jsonl"), original);
  verifyEventLog(dir).ok ? ok("恢复原文后 verify 再次通过") : fail("恢复后 verify 失败");
  let refused = false;
  const beforeBad = readFileSync(path.join(dir, "workitems.json"), "utf8");
  writeFileSync(path.join(dir, "events.jsonl"), tampered.join("\n"));
  try { s.addAttention({ kind: "help", question: "不应写进坏链" }); } catch (e) { refused = /校验失败|拒绝/.test(String(e.message)); }
  refused && readFileSync(path.join(dir, "workitems.json"), "utf8") === beforeBad
    && verifyEventLog(dir).firstBadLine === 2
    ? ok("事件链损坏时拒绝继续追加（fail-closed）") : fail("坏链仍被追加/写入");
  rmSync(dir, { recursive: true, force: true });
}

// ===== 4aa. 读路径零副作用：不创建事件、不改变事件文件 =====
function testEventLogReadOnly() {
  const dir = tmp();
  const s = createStore(dir);
  s.listWorkitems({});
  s.listAttention({ includeStale: true });
  s.attentionSummary();
  s.snapshot();
  !existsSync(path.join(dir, "events.jsonl")) ? ok("读路径不创建 events.jsonl") : fail("读路径创建了 events.jsonl");

  const w = s.openWorkitem({ title: "读测试", request: "r", authorization: "explicit" });
  s.transitionWorkitem(w.id, { status: "assigned", assignee: "a" });
  s.addAttention({ kind: "help", question: "读测试 AT" });
  const ef = path.join(dir, "events.jsonl");
  const before = readFileSync(ef, "utf8");
  const mtime = statSync(ef).mtimeMs;
  for (let i = 0; i < 3; i++) {
    s.getWorkitem(w.id);
    s.listWorkitems({ includeTerminal: true });
    s.listAttention({ includeResolved: true, includeStale: true });
    s.listAttentionReceipts(50);
    s.attentionSummary();
    s.snapshot();
  }
  readFileSync(ef, "utf8") === before && statSync(ef).mtimeMs === mtime
    ? ok("list/get/summary/snapshot 读路径不改 events.jsonl") : fail("读路径改写了 events.jsonl");
  verifyEventLog(dir).ok ? ok("读操作后 verify 仍通过") : fail("读后 verify 失败");
  rmSync(dir, { recursive: true, force: true });
}

// ===== 4b. 并发 2×20 次写：文件锁 + seq + 链均不丢不重 =====
async function testConcurrentWrites() {
  const dir = tmp();
  createStore(dir);
  const storeUrl = pathToFileURL(path.join(PKG, "lib/store.js")).href;
  const code = [
    `import { createStore } from ${JSON.stringify(storeUrl)};`,
    "const s = createStore(process.env.SAM_TEST_DIR);",
    "for (let i = 0; i < 20; i++) s.addAttention({ kind: \"help\", question: `worker ${process.env.SAM_TEST_WORKER}-${i}` });",
  ].join("\n");
  const run = (worker) => new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ["--input-type=module", "-e", code], {
      env: { ...process.env, SAM_TEST_DIR: dir, SAM_TEST_WORKER: worker },
      stdio: ["ignore", "pipe", "pipe"],
    });
    let out = "";
    child.stdout.on("data", (d) => { out += d; });
    child.stderr.on("data", (d) => { out += d; });
    child.on("error", reject);
    child.on("close", (c) => c === 0 ? resolve(out) : reject(new Error(`worker ${worker} exit ${c}: ${out}`)));
  });
  await Promise.all([run("A"), run("B")]);
  const v = verifyEventLog(dir);
  const events = readFileSync(path.join(dir, "events.jsonl"), "utf8").trimEnd().split("\n").map(JSON.parse);
  const at = JSON.parse(readFileSync(path.join(dir, "attention.json"), "utf8"));
  v.ok && v.total === 40 && v.lastSeq === 40 && events.every((e, i) => e.seq === i + 1)
    ? ok("并发 2×20 写：40 条事件 seq 连续且 verify 通过")
    : fail(`并发事件链 ${JSON.stringify(v)}`);
  new Set(events.map((e) => e.target)).size === 40 && at.items.length === 40 && at.seq === 40
    ? ok("并发写：40 条 attention 不丢不重，attention seq=40")
    : fail(`并发丢重 items=${at.items.length} seq=${at.seq}`);
  !existsSync(path.join(dir, ".state.lock")) ? ok("并发后文件锁已释放，无残留锁") : fail("残留锁");
  rmSync(dir, { recursive: true, force: true });
}

async function testRevisionGuards() {
  const dir = tmp();
  const s = createStore(dir);
  const tools = buildTools(s);
  const opened = await tools.workitem.execute({
    action: "open", title: "补 revision", request: "并发写保护", authorization: "explicit", cwd: dir,
  });
  opened.ok && opened.item?.revision === 1 ? ok("新工单 revision=1") : fail(`open revision ${JSON.stringify(opened)}`);
  const id = opened.item?.id;
  const assigned = await tools.workitem.execute({
    action: "assign", id, assignee: "worker", expectedRevision: 1,
  });
  assigned.ok && assigned.item?.revision === 2 ? ok("expectedRevision 命中 → 事务成功") : fail(`assign ${JSON.stringify(assigned)}`);
  const stale = await tools.workitem.execute({
    action: "done", id, result: "stale", expectedRevision: 1,
  });
  !stale.ok && /revision|版本/i.test(stale.error ?? "")
    ? ok("expectedRevision 过期 → 拒绝")
    : fail(`stale revision 未被拒绝 ${JSON.stringify(stale)}`);
  const after = s.listWorkitems({}).find((i) => i.id === id);
  after?.status === "assigned" && after?.revision === 2 && (after?.result ?? null) === null
    ? ok("冲突写入未改数据、未递增 revision")
    : fail(`冲突后状态 ${JSON.stringify(after)}`);
  const missing = await tools.workitem.execute({ action: "done", id, result: "no revision" });
  !missing.ok && /expectedRevision/i.test(missing.error ?? "")
    ? ok("workitem 状态迁移必须带 expectedRevision")
    : fail(`缺少 expectedRevision 未被拒绝 ${JSON.stringify(missing)}`);
  const done = await tools.workitem.execute({
    action: "done", id, expectedRevision: 2, cwd: dir,
    result: { summary: "fresh", checks: [{ command: "node test/smoke.mjs", exitCode: 0, evidence: "ALL PASS" }] },
  });
  done.ok && done.item?.revision === 3 && verifyEventLog(dir).ok
    ? ok("带正确 revision 的迁移成功且事件链仍通过 verify")
    : fail(`done ${JSON.stringify(done)} / verify ${JSON.stringify(verifyEventLog(dir))}`);
  rmSync(dir, { recursive: true, force: true });
}

// ===== 4ab. Phase2 写入合同：done 证据 / fail reason / acceptance 隔离 / 旧视图 =====
function testWriteContract() {
  const dir = tmp();
  const s = createStore(dir);
  const w = s.openWorkitem({ title: "写入合同", request: "R", authorization: "explicit", cwd: dir });
  s.transitionWorkitem(w.id, { status: "assigned", assignee: "worker" });
  s.transitionWorkitem(w.id, { status: "working" });
  let rev = s.getWorkitem(w.id).revision;
  const throws = (fn) => { try { fn(); return false; } catch { return true; } };
  let rejected = 0;
  for (const result of [undefined, null, "string", { summary: "空证据", artifacts: [], checks: [], references: [] }]) {
    if (throws(() => s.transitionWorkitem(w.id, { status: "done", result }, { expectedRevision: rev }))) rejected++;
  }
  rejected === 4 ? ok("done 缺 result/summary/evidence → 拒绝") : fail(`done 空证据仅拒绝 ${rejected}/4`);
  const unchanged = s.getWorkitem(w.id);
  unchanged.status === "working" && unchanged.revision === rev
    ? ok("被拒 done 不改状态/revision") : fail("被拒 done 留下半写状态");

  const evidencePath = path.join(dir, "evidence.txt");
  writeFileSync(evidencePath, "evidence\n");
  const sha = createHash("sha256").update(readFileSync(evidencePath)).digest("hex");
  const done = s.transitionWorkitem(w.id, {
    status: "done",
    result: {
      summary: "证据齐全",
      artifacts: [{ kind: "file", path: evidencePath, sha256: sha }],
      checks: [{ command: "node test/smoke.mjs", exitCode: 0, evidence: "ALL PASS" }],
      limitations: ["仅冒烟验证"],
      references: ["README.md"],
    },
  }, { expectedRevision: rev });
  done.status === "done" && done.verification?.state === "unverified"
    && done.verification?.evidence?.[0]?.exists === true
    && done.verification?.evidence?.[0]?.hashMatches === true
    && done.acceptance === null
    ? ok("done 有证据 → unverified 且做路径/哈希核对") : fail(`done verification ${JSON.stringify(done.verification)}`);
  done.revision === rev + 1 ? ok("done revision +1") : fail("done revision 未递增");
  done.verification?.checkedAt ? ok("verification.checkedAt 已记录") : fail("缺 checkedAt");
  throws(() => s.transitionWorkitem(w.id, { status: "progress", note: "回退" }))
    ? ok("done 终态不可通过 transition 改写") : fail("done 仍可 transition");

  const accepted = s.recordAcceptance(w.id, {
    verdict: "accepted", byType: "user", by: "用户", note: "已核对证据", basedOnRevision: done.revision,
  });
  accepted.verification?.state === "accepted" && accepted.acceptance?.byType === "user"
    ? ok("独立 acceptance 通路可标记 accepted") : fail(`acceptance ${JSON.stringify(accepted.acceptance)}`);
  throws(() => s.recordAcceptance(w.id, {
    verdict: "rejected", byType: "agent", by: "agent", note: "越权", basedOnRevision: done.revision,
  })) ? ok("agent 不能走 acceptance（byType 必须 user|host）") : fail("agent 验收未被拒绝");

  const goodRaw = readFileSync(path.join(dir, "workitems.json"));
  const raw = JSON.parse(goodRaw.toString("utf8"));
  const rawDone = raw.items.find((i) => i.id === w.id);
  rawDone.revision += 1;
  writeFileSync(path.join(dir, "workitems.json"), JSON.stringify(raw, null, 2));
  s.getWorkitem(w.id).verification?.state === "stale-acceptance"
    ? ok("revision 变化后验收视图 stale-acceptance") : fail("stale acceptance 未识别");
  writeFileSync(path.join(dir, "workitems.json"), goodRaw);

  const b = s.openWorkitem({ title: "失败合同", request: "R", authorization: "explicit", cwd: dir });
  s.transitionWorkitem(b.id, { status: "assigned", assignee: "worker" });
  s.transitionWorkitem(b.id, { status: "working" });
  rev = s.getWorkitem(b.id).revision;
  throws(() => s.transitionWorkitem(b.id, { status: "failed" }, { expectedRevision: rev }))
    ? ok("fail 无 reason → 拒绝") : fail("fail 无 reason 未拒绝");
  throws(() => s.transitionWorkitem(b.id, { status: "failed", reason: "x", result: "旧式" }, { expectedRevision: rev }))
    ? ok("fail 不能写 result") : fail("fail 接受 result");
  const failed = s.transitionWorkitem(b.id, { status: "failed", reason: "缺依赖" }, { expectedRevision: rev });
  failed.status === "failed" && failed.reason === "缺依赖" && failed.result === null
    ? ok("fail 写 reason、result=null") : fail("fail 回执不对");

  const c = s.openWorkitem({ title: "无 cwd", request: "R", authorization: "explicit" });
  s.transitionWorkitem(c.id, { status: "assigned", assignee: "worker" });
  s.transitionWorkitem(c.id, { status: "working" });
  throws(() => s.transitionWorkitem(c.id, {
    status: "done", result: { summary: "x", references: ["README.md"] },
  })) ? ok("done 无 cwd → 拒绝") : fail("done 无 cwd 未拒绝");
  s.getWorkitem(c.id).status === "working" ? ok("无 cwd 的 done 被拒后状态未变") : fail("无 cwd done 状态改变");

  const q = s.snapshot().workitems.quality;
  q.legacyUnverifiedDone === 0 && q.unverifiedDone === 0 && q.acceptedDone === 1
    ? ok("snapshot quality 统计 accepted/unverified") : fail(`quality ${JSON.stringify(q)}`);

  // 旧记录只读兼容：不补写版本、不补写验收、不补写回执。
  const legacyDir = tmp();
  const legacyWI = {
    seq: 1,
    items: [{
      id: "WI-1", title: "旧 done", request: "历史", authorization: "explicit",
      status: "done", result: "旧字符串回执", revision: 1, progress: [],
    }],
  };
  const legacyAT = {
    seq: 1,
    items: [{
      id: "AT-1", kind: "help", question: "旧销账", createdAt: "2026-12-01T00:00:00.000Z",
      resolvedAt: "2026-12-02T00:00:00.000Z", resolution: { action: "approved", note: "旧回执" },
    }],
  };
  writeFileSync(path.join(legacyDir, "workitems.json"), JSON.stringify(legacyWI, null, 2));
  writeFileSync(path.join(legacyDir, "attention.json"), JSON.stringify(legacyAT, null, 2));
  const ls = createStore(legacyDir);
  const lw = ls.getWorkitem("WI-1");
  const la = ls.listAttention({ includeResolved: true })[0];
  lw.verification?.state === "legacy-unverified" && lw.version === 1 && lw.acceptance === null
    && la.verification === "legacy-unverified"
    ? ok("旧 done / 旧销账 → legacy-unverified 只读视图") : fail(`legacy view ${JSON.stringify(lw.verification)} ${JSON.stringify(la)}`);
  ls.snapshot().workitems.quality.legacyUnverifiedDone === 1
    ? ok("quality 标出 legacyUnverifiedDone") : fail("quality 未标 legacy");
  JSON.stringify(JSON.parse(readFileSync(path.join(legacyDir, "workitems.json"), "utf8"))) === JSON.stringify(legacyWI)
    ? ok("旧 workitems.json 读取后字节未改") : fail("旧 workitems 被写回");
  ls.listWorkitems()[0].verification.state === "legacy-unverified" ? ok("listWorkitems 同样返回兼容视图") : fail("list view 缺 legacy");

  rmSync(dir, { recursive: true, force: true });
  rmSync(legacyDir, { recursive: true, force: true });
}

function testCli() {
  const dir = tmp();
  const s = createStore(dir);
  s.openWorkitem({ title: "CLI", request: "verify", authorization: "explicit" });
  const run = (args) => spawnSync(process.execPath, [path.join(PKG, "core/cli.js"), ...args], { encoding: "utf8" });
  const okRun = run(["verify", dir]);
  okRun.status === 0 && /^verify ok：1 条/.test(okRun.stdout)
    ? ok("verify 子命令：正常链退出 0") : fail(`verify CLI ${okRun.status} ${okRun.stdout} ${okRun.stderr}`);
  writeFileSync(path.join(dir, "events.jsonl"), `${readFileSync(path.join(dir, "events.jsonl"), "utf8")}{"bad":true}\n`);
  const badRun = run(["verify", dir]);
  badRun.status === 1 && badRun.stdout.includes("verify fail") && badRun.stdout.includes("firstBadLine=2")
    ? ok("verify 子命令：坏链退出 1 并报 physical line") : fail(`verify 坏链 CLI ${badRun.status} ${badRun.stdout}`);
  const fresh = tmp();
  const missingRun = run(["verify", fresh]);
  missingRun.status === 1 && missingRun.stdout.includes("missing")
    && !existsSync(path.join(fresh, "events.jsonl"))
    ? ok("verify 子命令：无事件退出 1，且不创建 events.jsonl") : fail(`verify 空 CLI ${missingRun.status} ${missingRun.stdout}`);
  rmSync(dir, { recursive: true, force: true });
  rmSync(fresh, { recursive: true, force: true });

  const legacy = tmp();
  writeFileSync(path.join(legacy, "workitems.json"), JSON.stringify({ seq: 2, items: [] }));
  const boot = run(["bootstrap", legacy]);
  boot.status === 0 && verifyEventLog(legacy).ok && verifyEventLog(legacy).total === 1
    ? ok("bootstrap 子命令：首次写 baseline，verify 通过") : fail(`bootstrap CLI ${boot.status} ${boot.stdout} ${boot.stderr}`);
  const twice = run(["bootstrap", legacy]);
  twice.status === 0 && twice.stdout.includes("already") && verifyEventLog(legacy).total === 1
    ? ok("bootstrap 子命令幂等") : fail(`bootstrap 幂等 CLI ${twice.status} ${twice.stdout}`);
  rmSync(legacy, { recursive: true, force: true });
}

// ===== 5. 规则库：内置兜底 + 用户文件优先 + 损坏 fail-closed =====
function testRules() {
  const dir = tmp();
  const s = createStore(dir);
  const r0 = s.loadRules();
  r0.source === "bundled" && r0.rules.length === 5 ? ok("无 rules.json → 内置 5 条") : fail("内置规则库");
  const hit = checkRules(s, { intent: "帮我排查一下这个 bug" });
  hit.mode === "record-only" && hit.rule === "R-READ" && hit.admitted === false ? ok("内置规则命中仍为 record-only") : fail(`内置命中 ${JSON.stringify(hit)}`);
  const ex = checkRules(s, { intent: "xxx", requested: true });
  ex.admitted === true ? ok("explicit 放行") : fail("explicit");
  !("rule" in ex) && !("source" in ex) ? ok("explicit 不返回 rule/source（不给 schema 塞 null）") : fail("explicit 返回了 null 字段");
  const miss = checkRules(s, { intent: "今天天气怎么样" });
  miss.mode === "deny" ? ok("未命中 → deny") : fail("未命中 deny");
  !("rule" in miss) ? ok("deny 不返回 rule null") : fail("deny 返回了 rule null");
  Object.values(checkRules(s, { intent: "排查" })).every((v) => v !== null) ? ok("返回值无 null（schema type 单一）") : fail("返回值含 null");

  writeFileSync(path.join(dir, "rules.json"), JSON.stringify({ rules: [{ id: "U-1", describe: "自定义", keywords: ["自定义词"] }] }));
  const r1 = s.loadRules();
  r1.source === "file" && r1.rules.length === 1 ? ok("用户 rules.json 优先") : fail("用户规则覆盖");
  checkRules(s, { intent: "来个自定义词" }).rule === "U-1" ? ok("用户规则命中") : fail("用户规则命中");

  writeFileSync(path.join(dir, "rules.json"), "{not json");
  const bad = checkRules(s, { intent: "排查" });
  bad.mode === "deny" && /fail-closed/.test(bad.reason) ? ok("规则库损坏 → fail-closed deny") : fail(`损坏未 fail-closed: ${JSON.stringify(bad)}`);
  rmSync(dir, { recursive: true, force: true });
}

// ===== 5. core 工具 + 模式手册 =====
async function testTools() {
  const dir = tmp();
  const s = createStore(dir);
  const tools = buildTools(s);
  Object.keys(tools).sort().join(",") === "attention,mode_status,rules_check,workitem"
    ? ok("4 个工具齐全") : fail(`工具集 ${Object.keys(tools)}`);

  const st = await tools.mode_status.execute({});
  st.ok && st.snapshot ? ok("mode_status ok") : fail("mode_status");
  const text = renderSnapshot(st.snapshot);
  text.includes("模式健康度") && text.includes("工单") && text.includes("关注") && text.includes("规则")
    ? ok("摘要文本四段齐") : fail("摘要文本缺段");
  text.includes("事件链 missing") ? ok("mode_status 摘要显示事件链缺失") : fail(`事件链缺失未显示: ${text}`);
  text.split("\n").length <= 14 ? ok(`摘要 ≤14 行 (${text.split("\n").length})`) : fail("摘要行数过多");
  !text.includes('"request"') ? ok("摘要不含全量请求体") : fail("摘要泄漏全量数据");

  await tools.attention.execute({ action: "add", kind: "decision", question: "Q" });
  const afterWriteText = renderSnapshot(s.snapshot());
  afterWriteText.includes("事件链 verify ok：1 条（末 seq 1）")
    ? ok("mode_status 摘要显示事件链 verify ok") : fail(`事件链正常未显示: ${afterWriteText}`);
  const lst = await tools.attention.execute({ action: "list" });
  lst.ok && lst.items.length === 1 && typeof lst.summary === "object" ? ok("attention list 带 summary") : fail("attention list");
  lst.summary.active === 1 ? ok("summary.active=1") : fail("summary.active");
  const listText = tools.attention.output.render({ action: "list" }, lst).map((p) => p.text).join("\n");
  listText.startsWith("关注 1 条：活跃 1 / 老化 0") && listText.includes('"question":"Q"')
    ? ok("attention list 文本：摘要行 + 条目") : fail(`attention list 文本缺摘要: ${listText.slice(0, 80)}`);
  const cleared = await tools.attention.execute({
    action: "clear", id: lst.items[0].id, outcome: "decided", note: "用户确认", by: "user",
    source: "user-message", quote: "确认", sessionRef: "s-1", at: "2026-12-20T01:02:03.000Z",
  });
  cleared.ok && cleared.item?.resolution?.action === "decided"
    && cleared.item.resolution.note === "用户确认" && cleared.item.resolution.sessionRef === "s-1"
    && cleared.item.resolution.by === "user" && cleared.item.resolution.quote === "确认"
    && cleared.item.resolution.at === "2026-12-20T01:02:03.000Z" && cleared.item.resolvedAt === cleared.item.resolution.at
    ? ok("attention clear 带 outcome/note/sessionRef 回执") : fail(`clear 回执 ${JSON.stringify(cleared.item?.resolution)}`);
  const after = await tools.attention.execute({ action: "list" });
  const afterText = tools.attention.output.render({ action: "list" }, after).map((p) => p.text).join("\n");
  after.items.length === 0 && afterText.startsWith("关注 0 条：活跃 0 / 老化 0")
    ? ok("销账后 list 文本归零") : fail("销账后 list 未归零");
  await tools.attention.execute({ action: "add", kind: "help", question: "Q2" });
  const l2 = await tools.attention.execute({ action: "list" });
  const c2 = await tools.attention.execute({ action: "clear", id: l2.items[0].id });
  !c2.ok && /outcome|回执|note|by/i.test(c2.error ?? "")
    ? ok("attention clear 缺回执 → 拒绝") : fail(`无回执 clear 未被拒绝 ${JSON.stringify(c2)}`);
  const l3 = await tools.attention.execute({ action: "list" });
  l3.items?.some((i) => i.id === l2.items[0].id) ? ok("拒绝 clear 后条目仍未销账") : fail("拒绝 clear 后条目消失");

  const rc = await tools.rules_check.execute({ intent: "排查问题" });
  rc.ok && rc.mode === "record-only" ? ok("rules_check 工具走内置规则") : fail("rules_check 工具");

  let registered = 0;
  const disposers = [];
  const ctx = { tools: { register: () => { registered++; const d = () => {}; disposers.push(d); return d; } } };
  const dispose = (await import("../core/tools.js")).registerTools(ctx, s);
  registered === 4 ? ok("registerTools 注册 4 个") : fail(`注册数 ${registered}`);
  typeof dispose === "function" ? ok("registerTools 返回 disposer") : fail("registerTools 无 disposer");
  dispose();
  disposers.forEach((d) => d());

  MODE_MANIFESTO.includes("进度可见") && MODE_MANIFESTO.includes("打扰分层") && MODE_MANIFESTO.includes("处理闭环")
    ? ok("模式手册：三大支柱") : fail("模式手册缺内容");
  let sectioned = 0;
  const pctx = {
    systemPrompt: {
      getSectionOrder: () => 5000,
      section: (s2) => { sectioned++; s2.name === "superagent-mode" ? ok("section name") : fail("section name"); return () => {}; },
    },
  };
  const pd = registerPrompt(pctx);
  sectioned === 1 ? ok("registerPrompt 注册 1 节") : fail("registerPrompt");
  typeof pd === "function" ? ok("registerPrompt disposer") : fail("registerPrompt disposer");
  rmSync(dir, { recursive: true, force: true });
}

testManifest();
testStore(tmp());
testAttentionLifecycle();
testEventChain();
testEventLogReadOnly();
await testConcurrentWrites();
await testRevisionGuards();
testWriteContract();
testCli();
testRules();
await testTools();

console.log(failures === 0 ? "\nALL PASS" : `\n${failures} FAILED`);
process.exit(failures === 0 ? 0 : 1);
