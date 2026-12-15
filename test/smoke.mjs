/** 自包含冒烟测试：node test/smoke.mjs（无依赖，不碰真实状态库）。 */
import { readFileSync, existsSync, mkdtempSync, readdirSync, writeFileSync, rmSync, statSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { createStore, ATTENTION_POLICY } from "../lib/store.js";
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
  for (const f of ["core/index.js", "core/tools.js", "core/prompt.js", "lib/store.js", "lib/rules.js", "lib/rules.default.js", "cordis.patch.yml", "README.md", "CHANGELOG.md"]) {
    existsSync(`${PKG}/${f}`) ? ok(`存在 ${f}`) : fail(`缺文件 ${f}`);
  }
  for (const f of ["core/", "lib/", "cordis.patch.yml", "README.md", "CHANGELOG.md"]) {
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
  const wi = s.openWorkitem({ title: "T", request: "R", authorization: "explicit" });
  wi.id === "WI-1" && wi.status === "open" ? ok("open → WI-1") : fail("open workitem");
  s.transitionWorkitem("WI-1", { status: "assigned", assignee: "worker" });
  s.transitionWorkitem("WI-1", { status: "working", note: "进行中" });
  const done = s.transitionWorkitem("WI-1", { status: "done", result: "done" });
  done.status === "done" && done.progress.length === 1 ? ok("状态机 open→assigned→working→done") : fail("状态机链路");
  try { s.transitionWorkitem("WI-1", { status: "working" }); fail("终态可回退（不该）"); } catch { ok("终态不可回退"); }
  s.openWorkitem({ title: "T2", request: "R2", authorization: "explicit", cwd: "/tmp/x" });
  s.listWorkitems({ status: "open" }).length === 1 ? ok("listWorkitems({status}) 过滤生效") : fail("listWorkitems 过滤");
  s.listWorkitems({ status: "done" }).length === 1 ? ok("listWorkitems done") : fail("listWorkitems done");

  // blocked → 自动登记 attention
  const w2 = s.openWorkitem({ title: "T3", request: "R3", authorization: "explicit" });
  s.transitionWorkitem(w2.id, { status: "blocked", blockedReason: "缺决策 X" });
  const ats = s.listAttention();
  ats.length === 1 && ats[0].kind === "help" && ats[0].workitemId === w2.id ? ok("blocked 自动登记 attention") : fail("blocked attention");
  s.clearAttention(ats[0].id, { action: "approved", note: "ok" });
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

// ===== 4. 规则库：内置兜底 + 用户文件优先 + 损坏 fail-closed =====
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
  text.split("\n").length <= 14 ? ok(`摘要 ≤14 行 (${text.split("\n").length})`) : fail("摘要行数过多");
  !text.includes('"request"') ? ok("摘要不含全量请求体") : fail("摘要泄漏全量数据");

  await tools.attention.execute({ action: "add", kind: "decision", question: "Q" });
  const lst = await tools.attention.execute({ action: "list" });
  lst.ok && lst.items.length === 1 && typeof lst.summary === "object" ? ok("attention list 带 summary") : fail("attention list");
  lst.summary.active === 1 ? ok("summary.active=1") : fail("summary.active");
  const listText = tools.attention.output.render({ action: "list" }, lst).map((p) => p.text).join("\n");
  listText.startsWith("关注 1 条：活跃 1 / 老化 0") && listText.includes('"question":"Q"')
    ? ok("attention list 文本：摘要行 + 条目") : fail(`attention list 文本缺摘要: ${listText.slice(0, 80)}`);
  const cleared = await tools.attention.execute({
    action: "clear", id: lst.items[0].id, outcome: "decided", note: "用户确认", sessionRef: "s-1",
  });
  cleared.ok && cleared.item?.resolution?.action === "decided"
    && cleared.item.resolution.note === "用户确认" && cleared.item.resolution.sessionRef === "s-1"
    ? ok("attention clear 带 outcome/note/sessionRef 回执") : fail(`clear 回执 ${JSON.stringify(cleared.item?.resolution)}`);
  const after = await tools.attention.execute({ action: "list" });
  const afterText = tools.attention.output.render({ action: "list" }, after).map((p) => p.text).join("\n");
  after.items.length === 0 && afterText.startsWith("关注 0 条：活跃 0 / 老化 0")
    ? ok("销账后 list 文本归零") : fail("销账后 list 未归零");
  await tools.attention.execute({ action: "add", kind: "help", question: "Q2" });
  const l2 = await tools.attention.execute({ action: "list" });
  const c2 = await tools.attention.execute({ action: "clear", id: l2.items[0].id });
  c2.ok && c2.item?.resolution?.action === null ? ok("clear 不带回执仍兼容（字段 null）") : fail("无回执 clear 破坏");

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
testRules();
await testTools();

console.log(failures === 0 ? "\nALL PASS" : `\n${failures} FAILED`);
process.exit(failures === 0 ? 0 : 1);
