/** 自包含冒烟测试：node test/smoke.mjs（无依赖，不碰真实状态库）。 */
import { readFileSync, existsSync, mkdtempSync, readdirSync, writeFileSync, rmSync, statSync, mkdirSync } from "node:fs";
import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { pathToFileURL } from "node:url";
import os from "node:os";
import path from "node:path";
import { isDeepStrictEqual } from "node:util";
import { createStore, ATTENTION_POLICY, resolveStateDir, stateDirWarnings } from "../lib/store.js";
import { verifyEventLog, GENESIS_PREV, calculateHash } from "../lib/eventlog.js";
import { verifyState } from "../lib/integrity.js";
import { beginTransaction, hasPendingTransaction } from "../lib/txn.js";
import { checkRules } from "../lib/rules.js";
import { buildTools, renderSnapshot } from "../core/tools.js";
import { getPublicSnapshot, SCHEMA_VERSION, SNAPSHOT_API_VERSION } from "../core/index.js";
import { MODE_MANIFESTO, modeManifest, registerPrompt } from "../core/prompt.js";
import { MODE_MANIFESTO_EN, normalizeLocale, resolveLocale } from "../core/i18n.js";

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
  pkg.version === "1.2.0" ? ok("version 1.2.0") : fail(`version ${pkg.version}`);
  pkg.dsh?.bundle?.patch === "./cordis.patch.yml" ? ok("dsh.bundle.patch") : fail("dsh.bundle.patch");
  pkg.exports?.["./core"] === "./core/index.js" ? ok("exports ./core") : fail("exports ./core");
  pkg.exports?.["./client"] === "./client.js" ? ok("exports ./client") : fail("exports ./client");
  pkg.exports?.["./icon"] === "./icon.svg" ? ok("exports ./icon") : fail("exports ./icon");
  pkg.exports?.["."] === "./index.js" ? ok("exports . 指向 Host 根插件") : fail("exports . 未指向 index.js");
  pkg.dsh?.client?.platform === "web" && pkg.dsh.client.immediately === true
    ? ok("dsh.client：Web 立即加载") : fail("dsh.client 配置缺失");
  pkg.peerDependencies?.["@deepseek-ai/dsh-session-store"] === ">=0.2.3-alpha.4"
    && pkg.peerDependenciesMeta?.["@deepseek-ai/dsh-session-store"]?.optional === true
    && pkg.devDependencies?.["@deepseek-ai/dsh-session-store"] === ">=0.2.3-alpha.4"
    ? ok("宿主 session-store peer 声明（可选，供 plugin-record 发布）")
    : fail("缺宿主 session-store peer 声明，运行时会拒绝 bare import");
  Array.isArray(pkg.dsh?.client?.inject) && pkg.dsh.client.inject.length === 2
    ? ok("dsh.client：只注入 slots/locale 服务") : fail("dsh.client.inject 不完整");
  for (const dead of ["lib/routes.js", "lib/metrics.js", "core/locale"]) {
    existsSync(`${PKG}/${dead}`) ? fail(`死文件复活: ${dead}`) : ok(`已删 ${dead}`);
  }
  for (const f of ["core/index.js", "core/tools.js", "core/prompt.js", "core/i18n.js", "lib/store.js", "lib/rules.js", "lib/rules.default.js", "cordis.patch.yml", "README.md", "README.zh-CN.md", "CHANGELOG.md", "HISTORY-GAPS.md", "locale/en.json", "locale/zh.json", "docs/reference.md", "docs/reference.zh-CN.md", "docs/architecture.svg", "docs/architecture.zh-CN.svg", "docs/flow.svg", "docs/flow.zh-CN.svg", "docs/effect-mode-status.en.png", "docs/effect-mode-status.zh-CN.png", "docs/effect-workitem-receipt.en.png"]) {
    existsSync(`${PKG}/${f}`) ? ok(`存在 ${f}`) : fail(`缺文件 ${f}`);
  }
  for (const f of ["core/", "lib/", "tools/", "cordis.patch.yml", "README.md", "README.zh-CN.md", "docs/", "locale/*.json", "CHANGELOG.md", "HISTORY-GAPS.md"]) {
    (pkg.files || []).includes(f) ? ok(`files 覆盖 ${f}`) : fail(`files 未覆盖 ${f}`);
  }
  for (const f of ["tools/ui-cdp.mjs", "tools/verify-ui-layout.mjs", "tools/verify-workitem-dock.mjs", "tools/verify-ui-a11y.mjs", "tools/verify-scrollbars.mjs", "tools/verify-panel-state-table.mjs", "tools/verify-acceptance-departure.mjs", "tools/verify-receipt-ui.mjs"]) {
    existsSync(`${PKG}/${f}`) ? ok(`存在 ${f}`) : fail(`缺文件 ${f}`);
  }
  const uiGates = ["verify-ui-layout.mjs", "verify-workitem-dock.mjs", "verify-ui-a11y.mjs", "verify-scrollbars.mjs", "verify-panel-state-table.mjs", "verify-acceptance-departure.mjs", "verify-receipt-ui.mjs"];
  const verifyUiScript = pkg.scripts?.["verify:ui"] || "";
  uiGates.every((script) => verifyUiScript.includes(script)) && pkg.scripts?.["test:ui"] === verifyUiScript
    ? ok("verify:ui / test:ui 覆盖布局、交互、无障碍、滚动条、状态转换、离场与回执交互回归")
    : fail("verify:ui 命令缺失或未覆盖全部 UI 回归门");
  for (const f of ["index.js", "client.js", "icon.svg"]) {
    (pkg.files || []).includes(f) ? ok(`files 覆盖 ${f}`) : fail(`files 未覆盖 ${f}`);
    existsSync(`${PKG}/${f}`) ? ok(`存在 ${f}`) : fail(`缺文件 ${f}`);
  }
  for (const [, target] of Object.entries(pkg.exports || {})) {
    if (target.includes("*")) continue;
    existsSync(path.join(PKG, target)) ? ok(`exports 目标存在 ${target}`) : fail(`exports 目标缺失 ${target}`);
  }
  pkg.exports?.["./locale/*.json"] === "./locale/*.json" ? ok("exports locale JSON") : fail("exports locale JSON");
  pkg.exports?.["./i18n"] === undefined || pkg.exports?.["./i18n"] === "./core/i18n.js" ? ok("i18n 内部模块，不额外暴露") : fail("exports ./i18n");
  for (const lang of ["en", "zh"]) {
    const meta = JSON.parse(read(`locale/${lang}.json`)).meta;
    typeof meta.title === "string" && typeof meta.description === "string" && typeof meta.detail === "string"
      ? ok(`locale/${lang} meta 完整`) : fail(`locale/${lang} meta 缺字段`);
    existsSync(`${PKG}/${meta.detail}`) ? ok(`locale/${lang} detail 存在 ${meta.detail}`) : fail(`locale/${lang} detail 缺失`);
  }
  JSON.parse(read("locale/en.json")).meta.detail !== JSON.parse(read("locale/zh.json")).meta.detail
    ? ok("中英详情页分开") : fail("中英 detail 指向同一文件");

  const patch = read("cordis.patch.yml");
  const rows = patch.split("\n").filter((l) => !l.trim().startsWith("#")).join("\n");
  (rows.match(/name: '@deepseek-ai\/dsh-tool-todo'/g) || []).length === 2
    ? ok("patch：两个 preset 都恢复了原生 Todo 工具") : fail("patch 未在两个 preset 中恢复原生 Todo 工具");
  const todoBlocks = rows.split(/\n(?=\s*- id: )/).filter((block) => /^\s*- id: tool-todo\s*$/m.test(block));
  const reminderBlocks = todoBlocks.filter((block) => /\n\s+name: '@deepseek-ai\/dsh-tool-todo'\n\s+config:\n\s+allowParallelInProgress: true\n\s+reminder:\n\s+enabled: true\n\s+intervalSteps: 8\s*$/.test(block));
  todoBlocks.length === 2 && reminderBlocks.length === 2
    ? ok("patch：两个 preset 的 todo reminder 均开启（8 步）")
    : fail(`patch：todo reminder 配置不符合预期（tool-todo ${todoBlocks.length} 块，合规 ${reminderBlocks.length} 块）`);
  patch.includes("superagent-mode-preset") ? ok("patch：模式 preset") : fail("patch 缺模式 preset");
  patch.includes("superagent-worker-preset") ? ok("patch：执行器 preset") : fail("patch 缺执行器 preset");
  (patch.match(/'@ziyingzhishang\/dsh-super-mode\/core'/g) || []).length === 2
    ? ok("patch：两处 core 指向新包名") : fail("patch core 引用不是 2 处新包名");
  !patch.includes("@local/superagent-mode") ? ok("patch 无旧包名") : fail("patch 仍含旧包名");
  /^ {4}- id: superagent-mode-ui\s*\n {6}name: '@ziyingzhishang\/dsh-super-mode'\s*$/m.test(patch)
    ? ok("patch：活动 Host 根条目启用 dsh.client 扫描") : fail("patch 缺包根 Host 条目（dsh.client 不会被扫描）");
  !/^\s*- id: superagent-mode\s*$/m.test(patch) ? ok("patch 无与 preset 重名的旧根插件行") : fail("patch 仍有与 preset 重名的旧根插件行");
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
  const wi = s.openWorkitem({ title: "T", request: "R", authorization: { basis: "explicit", quote: "用户明确要求：实施 v1.0.2" }, cwd: dir });
  wi.id === "WI-1" && wi.status === "open" ? ok("open → WI-1") : fail("open workitem");
  let missingAssignee = false;
  try { s.transitionWorkitem("WI-1", { status: "assigned" }); } catch { missingAssignee = true; }
  missingAssignee ? ok("assign 缺 assignee → 拒绝") : fail("assign 缺 assignee 未拒绝");
  s.transitionWorkitem("WI-1", { status: "assigned", assignee: "worker" });
  let reassignMissingAssignee = false;
  try {
    s.transitionWorkitem("WI-1", { status: "assigned" });
  } catch (e) {
    reassignMissingAssignee = /assign 必须/.test(String(e.message));
  }
  reassignMissingAssignee && s.getWorkitem("WI-1").revision === 2 && s.getWorkitem("WI-1").assignee === "worker"
    ? ok("已 assigned 工单 reassign 缺 assignee → 拒绝且不改 revision")
    : fail("已 assigned 工单 reassign 缺 assignee 未拒绝或改动了 revision");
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
  s.openWorkitem({ title: "T2", request: "R2", authorization: { basis: "explicit", quote: "用户明确要求：实施 v1.0.2" }, cwd: "/tmp/x" });
  s.listWorkitems({ status: "open" }).length === 1 ? ok("listWorkitems({status}) 过滤生效") : fail("listWorkitems 过滤");
  s.listWorkitems({ status: "done" }).length === 1 ? ok("listWorkitems done") : fail("listWorkitems done");

  // blocked → 自动登记 attention
  const w2 = s.openWorkitem({ title: "T3", request: "R3", authorization: { basis: "explicit", quote: "用户明确要求：实施 v1.0.2" } });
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
  // 新完整性护栏：测试模拟时间变化属于显式改状态，必须重新锚定。
  s.bootstrapBaseline({ reanchor: true });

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
  for (let i = 0; i < 20; i++) s.openWorkitem({ title: `批量 ${i}`, request: "r", authorization: { basis: "explicit", quote: "用户明确要求：实施 v1.0.2" } });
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

  const w = s.openWorkitem({ title: "新工单", request: "新请求", authorization: { basis: "explicit", quote: "用户明确要求：实施 v1.0.2" }, cwd: dir });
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

  const w = s.openWorkitem({ title: "读测试", request: "r", authorization: { basis: "explicit", quote: "用户明确要求：实施 v1.0.2" } });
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
    action: "open", title: "补 revision", request: "并发写保护", authorization: { basis: "explicit", quote: "用户明确要求：实施 v1.0.2" }, cwd: dir,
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
  const w = s.openWorkitem({ title: "写入合同", request: "R", authorization: { basis: "explicit", quote: "用户明确要求：实施 v1.0.2" }, cwd: dir });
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
  s.getWorkitem(w.id).verification?.state === "accepted"
    ? ok("revision 变化后验收视图保持 accepted（裁决不因 revision 变化失效）") : fail(`验收未保持 accepted：${JSON.stringify(s.getWorkitem(w.id).verification)}`);
  writeFileSync(path.join(dir, "workitems.json"), goodRaw);

  const b = s.openWorkitem({ title: "失败合同", request: "R", authorization: { basis: "explicit", quote: "用户明确要求：实施 v1.0.2" }, cwd: dir });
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

  const c = s.openWorkitem({ title: "无 cwd", request: "R", authorization: { basis: "explicit", quote: "用户明确要求：实施 v1.0.2" } });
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
      id: "WI-1", title: "旧 done", request: "历史", authorization: { basis: "explicit", quote: "用户明确要求：实施 v1.0.2" },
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
  s.openWorkitem({ title: "CLI", request: "verify", authorization: { basis: "explicit", quote: "用户明确要求：实施 v1.0.2" } });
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
  const ex = checkRules(s, { intent: "xxx", requested: true, quote: "用户明确批准实施 v1.0.2", actor: { sessionId: "s1", cwd: "/work" } });
  ex.admitted === true && ex.mode === "explicit" && ex.verified === false && ex.selfReported === true
    ? ok("explicit 附 quote 才放行，且标记未验证") : fail(`explicit ${JSON.stringify(ex)}`);
  !("rule" in ex) && !("source" in ex) ? ok("explicit 不返回 rule/source（不给 schema 塞 null）") : fail("explicit 返回了 null 字段");
  ex.decisionId && ex.decisionRecorded === true && s.loadRuleDecisions().items.some((d) => d.id === ex.decisionId && d.actor?.sessionId === "s1")
    ? ok("rules_check 记录决定并回传 decisionId") : fail(`决定记录缺失 ${JSON.stringify(ex)}`);
  const noQuote = checkRules(s, { intent: "xxx", requested: true });
  noQuote.mode === "needs_human" && noQuote.admitted === false
    ? ok("requested=true 无 quote 不放行") : fail(`无 quote 仍放行 ${JSON.stringify(noQuote)}`);
  const miss = checkRules(s, { intent: "今天天气怎么样" });
  miss.mode === "deny" ? ok("未命中 → deny") : fail("未命中 deny");
  !("rule" in miss) ? ok("deny 不返回 rule null") : fail("deny 返回了 rule null");
  Object.values(checkRules(s, { intent: "排查" })).every((v) => v !== null) ? ok("返回值无 null（schema type 单一）") : fail("返回值含 null");

  writeFileSync(path.join(dir, "rules.json"), JSON.stringify({ rules: [{ id: "U-1", describe: "自定义", keywords: ["自定义词"] }] }));
  const r1 = s.loadRules();
  r1.source === "file" && r1.rules.length === 1 ? ok("用户 rules.json 优先") : fail("用户规则覆盖");
  const hit1 = checkRules(s, { intent: "来个自定义词" });
  hit1.rule === "U-1" ? ok("用户规则命中") : fail("用户规则命中");
  hit1.decisionId && hit1.rulesVersion && hit1.admitted === false
    ? ok("rule 命中回传 ruleId/rulesVersion/decisionId（仍 record-only）") : fail(`rule 命中契约 ${JSON.stringify(hit1)}`);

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

  const emptyList = await tools.workitem.execute({ action: "list" });
  let listLossless = false;
  try { listLossless = isDeepStrictEqual(emptyList, JSON.parse(JSON.stringify(emptyList))); } catch {}
  listLossless ? ok("workitem list 结果可无损 JSON 往返") : fail("workitem list 结果不是无损 JSON（数组附带的 quality 会丢失）");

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
  const rcText = tools.rules_check.output.render({ intent: "排查问题" }, rc).map((p) => p.text).join("\n");
  let rcShown = null;
  try { rcShown = JSON.parse(rcText); } catch {}
  rcShown?.decisionId === rc.decisionId && rcShown?.decisionRecorded === true
    && rcShown?.enforced === false && rcShown?.verified === false && rcShown?.selfReported === true
    ? ok("rules_check render 可见返回 decisionId 与 advisory 标记")
    : fail(`rules_check render 漏字段: ${rcText}`);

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
  ["每个里程碑", "整表刷新", "连续 8 个助手步", "todo-reminder", "todos: []", "不得用 todo 的完成状态作为 workitem evidence"]
    .every((s) => MODE_MANIFESTO.includes(s))
    ? ok("模式手册：里程碑整表刷新 + reminder 对账（中）") : fail("模式手册缺里程碑刷新或 reminder 对账条款");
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

// ===== Phase3：授权对象 + 规则决定记录（不是宿主批准） =====
function testAuthorizationContracts() {
  const dir = tmp();
  const s = createStore(dir);
  const throwsWith = (fn, re) => { try { fn(); return false; } catch (e) { return re.test(String(e.message || e)); } };
  const base = { title: "授权测试", request: "R", cwd: dir };

  throwsWith(() => s.openWorkitem({ ...base }), /authorization/) ? ok("open 缺 authorization 拒绝") : fail("open 缺 authorization 未拒绝");
  throwsWith(() => s.openWorkitem({ ...base, authorization: "explicit" }), /authorization/)
    ? ok("旧 string authorization 只读兼容、禁止新写入") : fail("旧 string authorization 仍可写入");
  throwsWith(() => s.openWorkitem({ ...base, authorization: { basis: "explicit" } }), /quote/)
    ? ok("explicit 缺 quote 拒绝") : fail("explicit 缺 quote 未拒绝");
  throwsWith(() => s.openWorkitem({ ...base, authorization: { basis: "other", quote: "x" } }), /basis/)
    ? ok("未知 authorization.basis 拒绝") : fail("未知 basis 未拒绝");

  const wi = s.openWorkitem({
    ...base, sessionId: "s-1",
    authorization: { basis: "explicit", quote: "用户说：按 07 报告推进 v1.0.2", ref: { sessionId: "s-1", messageId: "m-1" } },
  });
  const a = s.getWorkitem(wi.id).authorization;
  a.basis === "explicit" && a.quote === "用户说：按 07 报告推进 v1.0.2"
    && a.ref?.messageId === "m-1" && a.verified === false && a.declaredBy === "agent-self-report"
    ? ok("explicit 授权存 quote/ref 且 verified 恒 false") : fail(`authorization 视图 ${JSON.stringify(a)}`);

  const hit = checkRules(s, { intent: "帮我排查一下这个 bug", actor: { sessionId: "s-2", cwd: dir } });
  hit.mode === "record-only" && hit.decisionId
    ? ok("规则命中生成本地 decisionId（advisory，不是批准）") : fail(`decision 未记录 ${JSON.stringify(hit)}`);
  const rw = s.openWorkitem({
    ...base, title: "规则授权",
    authorization: { basis: "rule", ruleId: hit.ruleId, rulesVersion: hit.rulesVersion, decisionId: hit.decisionId },
  });
  rw.authorization.basis === "rule" && rw.authorization.decisionId === hit.decisionId && rw.authorization.verified === false
    ? ok("rule 授权引用有效 decisionId 且不冒充已验证") : fail(`rule authorization ${JSON.stringify(rw.authorization)}`);
  const decFile = JSON.parse(readFileSync(path.join(dir, "rule-decisions.json"), "utf8"));
  const rd = decFile.items.find((d) => d.id === hit.decisionId);
  rd?.mode === "record-only" && rd?.actor?.sessionId === "s-2" && rd?.ruleId === hit.ruleId
    ? ok("rule-decisions 持久化 mode/actor/ruleId") : fail(`rule decision 字段 ${JSON.stringify(rd)}`);
  throwsWith(() => s.openWorkitem({
    ...base, title: "伪授权",
    authorization: { basis: "rule", ruleId: hit.ruleId, rulesVersion: hit.rulesVersion, decisionId: "RD-99999" },
  }), /decisionId|不存在|不匹配/) ? ok("伪造/不匹配 decisionId 的 rule 授权拒绝") : fail("伪 decisionId 未拒绝");
  throwsWith(() => s.openWorkitem({
    ...base, title: "版本不符",
    authorization: { basis: "rule", ruleId: hit.ruleId, rulesVersion: "999", decisionId: hit.decisionId },
  }), /decisionId|不存在|不匹配/) ? ok("rulesVersion 不匹配的 rule 授权拒绝") : fail("rulesVersion 不匹配未拒绝");

  const legacyDir = tmp();
  writeFileSync(path.join(legacyDir, "workitems.json"), JSON.stringify({
    seq: 1, items: [{ id: "WI-9", title: "旧授权", request: "r", status: "open", authorization: "explicit", revision: 0 }],
  }));
  const lg = createStore(legacyDir).getWorkitem("WI-9").authorization;
  lg.basis === "legacy" && lg.legacy === "explicit" && lg.state === "legacy-unverified" && lg.verified === false
    ? ok("旧 string authorization 读取为 basis=legacy / legacy-unverified") : fail(`legacy authorization ${JSON.stringify(lg)}`);
  rmSync(legacyDir, { recursive: true, force: true });
  rmSync(dir, { recursive: true, force: true });
}

// ===== Phase4：schema 握手 / 公共读面 / 状态摘要 =====
function testSchemaAndVerifiedState() {
  const dir = tmp();
  const s = createStore(dir);
  const w = s.openWorkitem({
    title: "schema 测试", request: "contract", cwd: dir,
    authorization: { basis: "explicit", quote: "用户明确要求：实施 v1.0.2" },
  });
  s.addAttention({ kind: "help", question: "schema 测试关注" });
  const wis = JSON.parse(readFileSync(path.join(dir, "workitems.json"), "utf8"));
  const ats = JSON.parse(readFileSync(path.join(dir, "attention.json"), "utf8"));
  wis.schemaVersion === SCHEMA_VERSION && ats.schemaVersion === SCHEMA_VERSION
    ? ok(`workitems/attention 顶层写入 schemaVersion=${SCHEMA_VERSION}`) : fail("顶层 schemaVersion 缺失");

  const vs = verifyState(dir);
  vs.ok === true && vs.code === "anchored" && Array.isArray(vs.actual?.files)
    ? ok("verifyState：链与当前状态摘要一致 anchored") : fail(`verifyState ${JSON.stringify(vs)}`);
  const snap = getPublicSnapshot(dir);
  snap.schemaVersion === SCHEMA_VERSION && snap.apiVersion === SNAPSHOT_API_VERSION
    && snap.apiVersion === "1" && typeof snap.generatedAt === "string"
    && snap.service?.stateDir === path.resolve(dir)
    ? ok("getPublicSnapshot 带 schemaVersion/apiVersion/generatedAt/stateDir")
    : fail(`public snapshot ${JSON.stringify(snap).slice(0, 300)}`);
  const text = renderSnapshot(s.snapshot());
  text.includes(`schema v${SCHEMA_VERSION}`) && text.includes(`stateDir=${dir}`) && text.includes("状态摘要 anchored")
    ? ok("mode_status 展示 schemaVersion/stateDir/状态摘要") : fail(`mode_status 缺少字段\n${text}`);

  const eventsBefore = readFileSync(path.join(dir, "events.jsonl"));
  getPublicSnapshot(dir);
  readFileSync(path.join(dir, "events.jsonl")).equals(eventsBefore) && verifyState(dir).ok
    ? ok("getPublicSnapshot 是纯读（不改事件/摘要）") : fail("getPublicSnapshot 有写副作用");

  const badDir = tmp();
  writeFileSync(path.join(badDir, "workitems.json"), JSON.stringify({ schemaVersion: 999, seq: 0, items: [] }));
  let rejectedUnknown = false;
  try { createStore(badDir).listWorkitems(); } catch (e) { rejectedUnknown = /不受支持/.test(e.message); }
  rejectedUnknown ? ok("未知 major schemaVersion 可见拒绝（不是读成空）") : fail("未知 schemaVersion 未拒绝");
  rmSync(badDir, { recursive: true, force: true });

  const cli = path.join(PKG, "core/cli.js");
  const good = spawnSync(process.execPath, [cli, "verify", dir, "--state", "--json"], { encoding: "utf8" });
  let goodJson = null;
  try { goodJson = JSON.parse(good.stdout); } catch {}
  good.status === 0 && goodJson?.ok === true && goodJson?.code === "anchored"
    ? ok("CLI verify --state --json：anchored 退出 0") : fail(`verify --state CLI ${good.status} ${good.stdout} ${good.stderr}`);
  writeFileSync(path.join(dir, "workitems.json"), readFileSync(path.join(dir, "workitems.json"), "utf8") + "\n");
  const bad = spawnSync(process.execPath, [cli, "verify", dir, "--state"], { encoding: "utf8" });
  bad.status === 1 && bad.stdout.includes("state_mismatch") && bad.stdout.includes("workitems.json(changed)")
    ? ok("verify --state：手改主状态后退出 1 并报差异文件") : fail(`verify --state 差异 CLI ${bad.status} ${bad.stdout}`);
  let refused = false;
  try { s.addAttention({ kind: "help", question: "摘要不一致后写" }); } catch (e) { refused = /摘要不一致|拒绝写入/.test(e.message); }
  refused ? ok("状态摘要不一致时写操作 fail-closed 拒绝") : fail("摘要不一致仍可写入");

  rmSync(dir, { recursive: true, force: true });
}

function testStateDirResolution() {
  const env = { SUPERAGENT_MODE_DIR: "/tmp/sam-env-dir", DSH_HOME: "/tmp/sam-dsh" };
  const home = "/tmp/sam-home";
  resolveStateDir({ stateDir: "/tmp/sam-explicit", env, home }) === path.resolve("/tmp/sam-explicit")
    && resolveStateDir({ env, home }) === path.resolve(env.SUPERAGENT_MODE_DIR)
    && resolveStateDir({ env: { DSH_HOME: env.DSH_HOME }, home }) === path.resolve(env.DSH_HOME, "superagent-mode")
    && resolveStateDir({ env: {}, home }) === path.resolve(home, ".dsh", "superagent-mode")
    ? ok("stateDir 优先级：显式 > SUPERAGENT_MODE_DIR > DSH_HOME > ~/.dsh")
    : fail("stateDir 优先级错误");
  stateDirWarnings(env).length === 1 && /覆盖/.test(stateDirWarnings(env)[0])
    ? ok("两环境变量指向不同目录时有可见 warning") : fail("stateDir 环境不一致缺少 warning");
}

// ===== Phase5：read-only 护栏 + 未决事务恢复 =====
function testReadOnlyGuard() {
  const dir = tmp();
  const s = createStore(dir);
  const w = s.openWorkitem({
    title: "只读测试", request: "r", cwd: dir,
    authorization: { basis: "explicit", quote: "用户明确要求：实施 v1.0.2" },
  });
  s.transitionWorkitem(w.id, { status: "assigned", assignee: "tester" });
  s.transitionWorkitem(w.id, { status: "working" });
  s.transitionWorkitem(w.id, { status: "done", result: { summary: "只读测试", references: ["README.md"] } });
  const doneRev = s.getWorkitem(w.id).revision;
  const w2 = s.openWorkitem({
    title: "只读待办", request: "r2",
    authorization: { basis: "explicit", quote: "用户明确要求：实施 v1.0.2" },
  });
  const at = s.addAttention({ kind: "help", question: "只读前关注项" });
  const watched = ["workitems.json", "attention.json", "events.jsonl"];
  const before = new Map(watched.map((f) => [f, readFileSync(path.join(dir, f))]));
  const old = process.env.SUPERAGENT_MODE_READ_ONLY;
  try {
    process.env.SUPERAGENT_MODE_READ_ONLY = "1";
    const attempts = {
      open: () => s.openWorkitem({ title: "x", request: "x", authorization: { basis: "explicit", quote: "x" } }),
      transition: () => s.transitionWorkitem(w2.id, { status: "assigned", assignee: "a" }),
      end: () => s.endWorkitem(w2.id, { reason: "只读测试" }),
      acceptance: () => s.recordAcceptance(w.id, { verdict: "accepted", byType: "user", by: "用户", note: "核对", basedOnRevision: doneRev }),
      attention: () => s.addAttention({ kind: "help", question: "只读写关注" }),
      clear: () => s.clearAttention(at.id, { outcome: "decided", note: "已核对", by: "用户", source: "user-message", quote: "同意" }),
      archiveAt: () => s.archiveStaleAttention(),
      archiveWi: () => s.archiveTerminals(),
      bootstrap: () => s.bootstrapBaseline(),
      decision: () => s.recordRuleDecision({ intent: "x", requested: true, quote: "x", mode: "explicit", admitted: true }),
    };
    const blocked = [];
    for (const [name, fn] of Object.entries(attempts)) {
      try { fn(); } catch (e) { if (/只读/.test(String(e.message || e))) blocked.push(name); }
    }
    blocked.length === Object.keys(attempts).length
      ? ok(`SUPERAGENT_MODE_READ_ONLY=1：${blocked.length} 个写入口全部拒绝`)
      : fail(`read-only 只拦住 ${blocked.join(",")} / ${Object.keys(attempts).join(",")}`);
    const snap = s.snapshot();
    snap.service?.paused === true && renderSnapshot(snap).includes("paused")
      ? ok("read-only 时 mode_status 显式显示 paused") : fail("read-only 时 mode_status 未显示 paused");
    s.listWorkitems({ includeTerminal: true }).length >= 2 && s.listAttention({ includeStale: true }).some((x) => x.id === at.id)
      ? ok("read-only 仍可读取工单与关注项") : fail("read-only 破坏读路径");
    const unchanged = watched.every((f) => readFileSync(path.join(dir, f)).equals(before.get(f)));
    unchanged ? ok("read-only 被拒绝的写未改状态/事件") : fail("read-only 仍发生磁盘变化");
    const iso = getPublicSnapshot(dir);
    iso.schemaVersion === SCHEMA_VERSION && iso.service.paused === true
      ? ok("read-only 下公共读面仍可用且报告 paused") : fail("read-only 公共读面失败");
  } finally {
    if (old === undefined) delete process.env.SUPERAGENT_MODE_READ_ONLY;
    else process.env.SUPERAGENT_MODE_READ_ONLY = old;
  }
  rmSync(dir, { recursive: true, force: true });
}

function testTransactionRecovery() {
  const dir = tmp();
  const s = createStore(dir);
  s.openWorkitem({
    title: "事务恢复", request: "r", cwd: dir,
    authorization: { basis: "explicit", quote: "用户明确要求：实施 v1.0.2" },
  });
  s.addAttention({ kind: "help", question: "事务恢复关注项" });
  const originalWI = readFileSync(path.join(dir, "workitems.json"));
  const originalEvents = readFileSync(path.join(dir, "events.jsonl"));

  beginTransaction(dir);
  writeFileSync(path.join(dir, "workitems.json"), originalWI);
  mkdirSync(path.join(dir, "archive"), { recursive: true });
  writeFileSync(path.join(dir, "archive", "attention-2026-12.json"), JSON.stringify({ items: [{ id: "AT-new" }] }));
  writeFileSync(path.join(dir, "events.jsonl"), Buffer.concat([originalEvents, Buffer.from("{\"broken\":true}\n")]));
  hasPendingTransaction(dir) ? ok("模拟崩溃：留下 .state.txn 未决标记") : fail("未识别未决事务");
  verifyState(dir).code === "transaction_pending" && hasPendingTransaction(dir)
    ? ok("未决事务期间 verify --state 只读报告 pending、不擅自恢复") : fail("verify --state 擅自处理未决事务");
  const added = s.addAttention({ kind: "help", question: "恢复后继续写" });
  added && added.id && !hasPendingTransaction(dir)
    ? ok("下一次写先恢复未决事务，再继续本次写") : fail("下一次写未恢复/未完成");
  readFileSync(path.join(dir, "workitems.json")).equals(originalWI)
    && !existsSync(path.join(dir, "archive", "attention-2026-12.json"))
    ? ok("恢复还原旧状态并删除事务中新建的 archive 文件") : fail("事务恢复未完整还原 archive");
  verifyState(dir).ok && verifyEventLog(dir).ok && s.listAttention({ includeStale: true }).some((a) => a.id === added.id)
    ? ok("恢复后链/摘要一致且新写入已落地") : fail("恢复后完整性/新写入不对");
  const afterRecovery = readFileSync(path.join(dir, "workitems.json"));
  let rejected = false;
  try {
    s.transitionWorkitem(s.listWorkitems()[0].id, { status: "done", result: null });
  } catch { rejected = true; }
  rejected && !hasPendingTransaction(dir) && readFileSync(path.join(dir, "workitems.json")).equals(afterRecovery)
    ? ok("业务校验失败后回滚并清掉事务目录") : fail("失败写残留事务或半写状态");
  rmSync(dir, { recursive: true, force: true });
}

function testI18n() {
  normalizeLocale("zh-Hans-CN") === "zh" && normalizeLocale("en-US") === "en" && normalizeLocale("ja") === undefined
    ? ok("i18n：BCP 47 归一化，仅接受 zh/en") : fail("i18n：locale 归一化");
  const fakeCtx = (preference) => ({ get: (name) => name === "settings"
    ? { describe: () => [{ ns: "locale", value: preference === undefined ? {} : { preference } }] }
    : undefined });
  resolveLocale(undefined, fakeCtx("en")) === "en" && resolveLocale("zh", fakeCtx("en")) === "zh"
    ? ok("i18n：显式 config 覆盖宿主 locale") : fail("i18n：locale 解析优先级");

  const enTools = buildTools({}, { locale: "en" });
  const zhTools = buildTools({});
  const han = /[\u4e00-\u9fff]/u;
  const paths = [];
  const walk = (value, prefix) => {
    if (!value || typeof value !== "object") return;
    for (const [key, child] of Object.entries(value)) {
      if (key === "description" && typeof child === "string") paths.push([prefix, child]);
      else if (child && typeof child === "object") walk(child, prefix);
    }
  };
  walk(enTools, undefined);
  paths.length === 40 && paths.every(([, text]) => !han.test(text))
    ? ok(`i18n：40 条英文工具说明，无中文残留`) : fail(`i18n：英文工具说明 ${paths.filter(([, t]) => han.test(t)).length}/40 泄漏或数量 ${paths.length}`);
  zhTools.rules_check.description.includes("准入建议") && zhTools.workitem.description.includes("工单记账")
    ? ok("i18n：默认 zh 工具说明不变") : fail("i18n：默认 zh 说明被改坏");
  zhTools.rules_check.description === buildTools({}, { locale: "zh" }).rules_check.description
    ? ok("i18n：zh 显式 locale") : fail("i18n：zh 显式 locale 不一致");

  const mixed = buildTools({}, { locale: "en-US" });
  mixed.mode_status.description.startsWith("One-screen") ? ok("i18n：locale 变体也可用") : fail("i18n：locale 变体失败");

  const snap = {
    generatedAt: "2026-12-15T09:00:00.000Z",
    service: { schemaVersion: 2, stateDir: "/tmp/state", pathWarnings: [] },
    workitems: { total: 3, inFlight: 1, open: 1, blocked: 0, terminal: 1, focus: [{ id: "WI-1", status: "working", title: "x" }], quality: { cwdCovered: 1, assigneeCovered: 1, total: 3, unverifiedDone: 1, legacyUnverifiedDone: 0 } },
    attention: { unresolved: 1, active: 1, stale: 0, oldestDays: 0, visible: [{ id: "AT-1", kind: "help", question: "q" }], hidden: { count: 1, ids: ["AT-9"] } },
    rules: { state: "ok", count: 2, source: "default" },
    events: { state: "ok", total: 4, lastSeq: 4, integrity: "ok" },
  };
  const en = renderSnapshot(snap, "en");
  ["Mode health", "Work items 3", "in flight 1", "Attention 1", "Rules ok", "Event chain verify ok", "1 more not shown"].every((s) => en.includes(s))
    ? ok("i18n：英文 mode_status 一屏摘要") : fail("i18n：英文摘要缺字段");
  !han.test(en) ? ok("i18n：英文摘要无中文残留") : fail("i18n：英文摘要仍有中文");
  renderSnapshot(snap) === renderSnapshot(snap, "zh") && renderSnapshot(snap).startsWith("模式健康度")
    ? ok("i18n：默认 zh 摘要不变") : fail("i18n：zh 摘要被改坏");
  renderSnapshot({ ...snap, service: { ...snap.service, paused: true } }, "en").includes("paused (read-only)")
    ? ok("i18n：英文 paused 状态") : fail("i18n：英文 paused");

  let captured;
  const pctx = { systemPrompt: { getSectionOrder: () => 10, section: (s) => { captured = s; return () => {}; } } };
  registerPrompt(pctx, { locale: "en" })();
  captured?.text === MODE_MANIFESTO_EN && !han.test(captured.text) && captured.text.includes("Visible progress")
    ? ok("i18n：英文模式手册已注入") : fail("i18n：英文模式手册");
  registerPrompt(pctx, { locale: "zh" })();
  captured?.text === MODE_MANIFESTO ? ok("i18n：中文模式手册不变") : fail("i18n：中文模式手册");
  ["every milestone", "whole list", "8 assistant steps", "todo-reminder", "todos: []", "never cite todo completion as work-item evidence"]
    .every((s) => MODE_MANIFESTO_EN.includes(s))
    ? ok("i18n：英文手册含里程碑刷新与 reminder 对账") : fail("i18n：英文手册缺里程碑刷新或 reminder 对账条款");
  modeManifest("en-GB") === MODE_MANIFESTO_EN ? ok("i18n：手册 locale 变体") : fail("i18n：手册 locale 变体");
}

async function testRootHostPlugin() {
  const root = await import("../index.js");
  typeof root.apply === "function" && root.apply() === undefined
    ? ok("Host 根插件可导入且 apply 无副作用") : fail("Host 根插件缺少无行为 apply");
}

testManifest();
await testRootHostPlugin();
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
testAuthorizationContracts();
testSchemaAndVerifiedState();
testStateDirResolution();
testReadOnlyGuard();
testTransactionRecovery();
testI18n();

console.log(failures === 0 ? "\nALL PASS" : `\n${failures} FAILED`);
process.exit(failures === 0 ? 0 : 1);
