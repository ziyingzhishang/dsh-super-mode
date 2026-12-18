/**
 * Dependency-free client contract tests for the SAM work-item dock.
 *
 * No DOM is required: the Real component function runs against a tiny
 * deterministic hooks runtime, and every action is driven through the props
 * the host slot gives it. Network and DSH sidebar services are seams here;
 * their real implementations live in apply()/createArtifactOpener().
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { parseAcceptanceInput } from "../core/acceptance-command.js";
import { parseEndInput } from "../core/end-command.js";
import {
  ACCEPTANCE_COMMAND,
  END_COMMAND,
  REWORK_COMMAND,
  RECHECK_COMMAND,
  VOID_COMMAND,
  ACCEPTANCE_VERDICTS,
  COMMAND_CONTRACT,
  formatAcceptanceInput,
  formatEndInput,
  formatReworkInput,
  parseReworkInput,
  parseReceiptIdInput,
  validateAcceptancePayload,
  validateEndPayload,
  validateReworkPayload,
} from "../lib/command-contract.js";
import { renderClientContract, CLIENT_MARKERS } from "../tools/generate-command-contract.mjs";

const priorWindow = globalThis.window;
let specification;
let priorDocument = globalThis.document;
globalThis.window = { __ModuleLoader__: { load(value) { specification = value; } } };
try {
  await import(`${pathToFileURL(new URL("../client.js", import.meta.url).pathname).href}?test=${Date.now()}`);
} finally {
  if (priorWindow === undefined) delete globalThis.window;
  else globalThis.window = priorWindow;
}
assert.ok(specification, "client module registered with the DSH module loader");

const Fragment = Symbol("Fragment");
const React = {
  Fragment,
  createElement(type, props, ...children) {
    const next = { ...(props || {}) };
    if (children.length === 1) next.children = children[0];
    else if (children.length > 0) next.children = children;
    return { type, props: next };
  },
};
const client = specification.factory((name) => {
  assert.equal(name, "react");
  return React;
});

// ---------------------------------------------------------------------------
// Render and query helpers
// ---------------------------------------------------------------------------

function textOf(node) {
  if (node === null || node === undefined || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(textOf).join(" ");
  if (typeof node.type === "function") return textOf(node.type(node.props));
  if (node.type === Fragment) return textOf(node.props.children);
  return textOf(node.props.children);
}

function collect(node, result = []) {
  if (node === null || node === undefined || typeof node !== "object") return result;
  if (Array.isArray(node)) {
    node.forEach((child) => collect(child, result));
    return result;
  }
  if (typeof node.type === "function") {
    collect(node.type(node.props), result);
    return result;
  }
  result.push(node);
  if (node.type === Fragment) collect(node.props.children, result);
  else if (node.props && node.props.children !== undefined) collect(node.props.children, result);
  return result;
}

const compact = (value) => (value === undefined ? undefined : textOf(value).replace(/\s+/g, " ").trim());

function findAttr(tree, name, value) {
  return collect(tree).find((node) => node.props && node.props[name] !== undefined
    && (value === undefined || String(node.props[name]) === String(value)));
}

function findAllAttr(tree, name, value) {
  return collect(tree).filter((node) => node.props && node.props[name] !== undefined
    && (value === undefined || String(node.props[name]) === String(value)));
}

function findButton(tree, label) {
  return collect(tree).find((node) => node.type === "button" && compact(node) === label);
}

function buttonLabels(tree) {
  return collect(tree).filter((node) => node.type === "button").map(compact);
}

// A tiny deterministic hooks runtime. makeHookRenderer(props) creates one
// mounted instance; render() runs a normal render pass from hook index zero.
function makeHookRenderer(props) {
  const values = [];
  let cursor = 0;
  let expectedHooks = null;
  let memoRuns = 0;
  // S-33: every hook call is recorded (in call order) for the current render,
  // then snapshotted at the end of render() so a later tree walk cannot muddy
  // it. hookSequence() returns that snapshot — the hook order contract.
  let sequence = [];
  let lastSequence = [];
  let pendingEffects = [];
  const depsChanged = (previous, deps) => (
    !previous
    || !Array.isArray(previous.deps)
    || !Array.isArray(deps)
    || previous.deps.length !== deps.length
    || previous.deps.some((dep, i) => dep !== deps[i])
  );
  React.useState = (initial) => {
    const index = cursor++;
    sequence.push("useState");
    if (!(index in values)) values[index] = typeof initial === "function" ? initial() : initial;
    return [values[index], (update) => {
      values[index] = typeof update === "function" ? update(values[index]) : update;
    }];
  };
  // S-05: a minimal useMemo with React's reference-equality dependency
  // semantics. memoRuns counts factory executions (not cache hits) so tests
  // can prove an unrelated state change skips recompute.
  React.useMemo = (factory, deps) => {
    const index = cursor++;
    sequence.push("useMemo");
    const previous = values[index];
    if (depsChanged(previous, deps)) {
      const value = factory();
      memoRuns += 1;
      values[index] = { deps: deps ? deps.slice() : deps, value };
    }
    return values[index].value;
  };
  // S-06: useRef holds a stable { current } across renders — the mutable,
  // non-render slot semantics the refactored panel slots rely on.
  React.useRef = (initial) => {
    const index = cursor++;
    sequence.push("useRef");
    if (!(index in values)) values[index] = { current: initial };
    return values[index];
  };
  // The dock's only effect owns the five-second departure timers. This runner
  // follows React's dependency/cleanup contract so tests can drive real
  // pause/resume transitions by advancing a fake clock.
  React.useEffect = (effect, deps) => {
    const index = cursor++;
    sequence.push("useEffect");
    const previous = values[index];
    if (!depsChanged(previous, deps)) return;
    pendingEffects.push(() => {
      if (previous && typeof previous.cleanup === "function") previous.cleanup();
      const cleanup = effect();
      values[index] = { deps: Array.isArray(deps) ? deps.slice() : deps, cleanup };
    });
  };
  return {
    render() {
      cursor = 0;
      sequence = [];
      pendingEffects = [];
      const resolved = typeof props === "function" ? props() : props;
      const tree = client.SamWorkitemDock(resolved);
      // A branch that skips hooks renders fine once and then corrupts the
      // host's hook list on the next projection update (the 0 -> 1 path).
      if (expectedHooks === null) expectedHooks = cursor;
      else assert.equal(cursor, expectedHooks, "every render must call the same number of hooks");
      lastSequence = sequence.slice();
      const effects = pendingEffects;
      pendingEffects = [];
      effects.forEach((run) => run());
      return tree;
    },
    memoRuns: () => memoRuns,
    hookSequence: () => lastSequence.slice(),
  };
}

const zh = client.MESSAGES.zh;
const en = client.MESSAGES.en;
assert.deepEqual(Object.keys(zh).sort(), Object.keys(en).sort(), "zh/en dictionaries must expose the same keys");
const t = (key, vars = {}) => {
  const template = zh[key];
  assert.equal(typeof template, "string", `missing zh message: ${key}`);
  return template.replace(/\{(\w+)\}/g, (_, name) => String(vars[name] ?? `{${name}}`));
};
const fill = (key, vars) => t(key, vars);

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

function makeItem(overrides = {}) {
  return {
    id: "WI-101",
    sessionId: "session-A",
    title: "补齐导出说明与示例校验",
    status: "done",
    cwd: "/work/demo",
    revision: 3,
    updatedAt: "2026-12-15T15:00:00.000Z",
    source: "agent",
    progress: [
      { at: "2026-12-15T14:40:00.000Z", note: "补齐说明的 6 个章节。" },
      { at: "2026-12-15T14:55:00.000Z", note: "复核示例与引用。" },
    ],
    verification: { state: "unverified", checkedAt: "2026-12-15T15:00:00.000Z" },
    acceptance: null,
    result: {
      summary: "说明已补齐到 6 节，示例覆盖了主要字段。",
      artifacts: [
        { kind: "file", path: "docs/guide.md", sha256: "a".repeat(64) },
        { kind: "url", url: "https://example.com/report" },
        { kind: "command", command: "npm test" },
        { kind: "commit", ref: "abc1234" },
      ],
      checks: [
        { command: "node test/client.mjs", exitCode: 0, evidence: "all green" },
        { command: "npm run lint", exitCode: 1, evidence: "1 warning" },
      ],
      limitations: ["右侧栏预览只读。"],
      references: ["docs/reference.md"],
    },
    ...overrides,
  };
}

function makeReceipt(overrides = {}) {
  return {
    version: 1,
    id: "RCPT-101",
    snapshot: {
      version: 1,
      capturedAt: "2026-12-15T16:00:00.000Z",
      root: "/work/demo",
      resultDigest: "d".repeat(64),
      checksDigest: "e".repeat(64),
      evidenceDigest: "f".repeat(64),
      coverage: "partial",
      items: [
        { index: 0, source: "artifact", kind: "file", ref: "docs/guide.md", status: "bound",
          absPath: "/work/demo/docs/guide.md", bytes: 128, sha256: "b".repeat(64) },
        { index: 1, source: "check", kind: "command", ref: "npm test", status: "unverifiable",
          reason: "checks_not_rerun" },
        { index: 2, source: "artifact", kind: "file", ref: "../outside.txt", status: "skipped",
          reason: "outside_cwd" },
      ],
      counts: { artifacts: 2, checks: 1, references: 0, bound: 1, unverifiable: 1, skipped: 1 },
    },
    lastCheck: null,
    ...overrides,
  };
}

const pending = makeItem();
const accepted = makeItem({
  id: "WI-102",
  title: "历史已验收",
  verification: { state: "accepted" },
  acceptance: {
    verdict: "accepted",
    byType: "user",
    by: "local-user",
    basedOnRevision: 3,
    note: "说明一致",
    at: "2026-12-15T16:00:00.000Z",
  },
  updatedAt: "2026-12-15T16:00:00.000Z",
});
const receiptAccepted = makeItem({
  id: "WI-110",
  title: "带回执快照的验收",
  updatedAt: "2026-12-15T16:20:00.000Z",
  verification: { state: "accepted" },
  acceptance: {
    verdict: "accepted",
    byType: "user",
    by: "local-user",
    basedOnRevision: 3,
    note: "回执已核对",
    at: "2026-12-15T16:20:00.000Z",
    commandId: "cmd-accept-110",
    receipt: makeReceipt(),
  },
});
const rejected = makeItem({
  id: "WI-103",
  title: "退回修改的工单",
  verification: { state: "rejected" },
  acceptance: {
    verdict: "rejected",
    byType: "user",
    by: "local-user",
    basedOnRevision: 3,
    note: "引用需要更新",
    at: "2026-12-15T16:05:00.000Z",
  },
});
const legacy = makeItem({
  id: "WI-104",
  title: "旧格式记录",
  verification: { state: "legacy-unverified" },
  acceptance: null,
  result: null,
});
const blocked = makeItem({
  id: "WI-105",
  title: "需要决定路径规则",
  status: "blocked",
  blockedReason: "需要确认导出目录。",
  result: null,
  verification: undefined,
  acceptance: null,
});
const working = makeItem({
  id: "WI-106",
  title: "还在补齐示例",
  status: "working",
  result: null,
  verification: undefined,
  acceptance: null,
});
const failed = makeItem({
  id: "WI-107",
  title: "命令执行失败",
  status: "failed",
  reason: "命令退出码 1",
  result: null,
  verification: undefined,
  acceptance: null,
});
const cancelled = makeItem({
  id: "WI-109",
  title: "已手动结束的任务",
  status: "cancelled",
  reason: "用户手动结束",
  result: null,
  verification: undefined,
  acceptance: null,
});
const revisionChanged = makeItem({
  id: "WI-108",
  title: "验收后又有改动",
  updatedAt: "2026-12-15T16:10:00.000Z",
  revision: 4,
  verification: { state: "accepted" },
  acceptance: {
    verdict: "accepted",
    byType: "user",
    by: "local-user",
    basedOnRevision: 3,
    note: "上次一致",
    at: "2026-12-15T16:00:00.000Z",
  },
});
const dockState = (items) => ({
  ownerSessionId: "session-A",
  items,
  pending: [],
  asOfSeq: 20,
  asOfAt: 1790000000000,
});
// Three active rows in display order; accepting the middle one proves the
// leaving row keeps its slot between both neighbors.
function leavingQueue() {
  return [
    makeItem({ id: "WI-301", title: "第一条待验收", updatedAt: "2026-12-15T15:30:00.000Z" }),
    makeItem({ id: "WI-302", title: "第二条待验收", updatedAt: "2026-12-15T15:20:00.000Z" }),
    makeItem({ id: "WI-303", title: "第三条待验收", updatedAt: "2026-12-15T15:10:00.000Z" }),
  ];
}

// ---------------------------------------------------------------------------
// Pure status and ordering contract
// ---------------------------------------------------------------------------

assert.equal(client.workitemBucket(pending), "review");
assert.equal(client.workitemBucket(revisionChanged), "accepted",
  "a recorded accepted verdict stays displayed when the revision moves past the recorded one");
assert.equal(client.workitemBucket(rejected), "rejected");
assert.equal(client.workitemBucket(accepted), "accepted");
assert.equal(client.workitemBucket(legacy), "legacy");
assert.equal(client.workitemBucket(blocked), "blocked");
assert.equal(client.workitemBucket(working), "working");
assert.equal(client.workitemBucket(failed), "failed");
assert.equal(client.workitemBucket(cancelled), "cancelled", "a cancelled item never counts as done, failed, or working");
assert.equal(client.workitemBucket({ ...pending, verification: undefined, acceptance: { verdict: "accepted" } }), "accepted");
assert.equal(client.workitemBucket({ ...pending, verification: undefined, acceptance: { verdict: "rejected" } }), "rejected");
assert.equal(client.workitemBucket({ ...legacy, acceptance: { verdict: "accepted" } }), "legacy",
  "legacy-unverified dominates a stale legacy acceptance field");
assert.equal(client.workitemBucket({ ...pending, status: "assigned" }), "working");

{
  const sorted = client.sortedWorkitems({
    items: [
      { ...pending, id: "WI-OLD", updatedAt: "2026-12-14T00:00:00.000Z" },
      { ...accepted, id: "WI-NEW", updatedAt: "2026-12-15T05:00:00.000Z" },
    ],
  });
  assert.deepEqual(sorted.map((entry) => entry.id), ["WI-NEW", "WI-OLD"]);
  assert.equal(client.sortedWorkitems({ items: [] }).length, 0);
}

{
  const state = dockState([accepted, pending]);
  assert.equal(client.dockSummary(state, t), "1 待人工验收 · 1 验收通过");
  assert.equal(client.dockSummary({ ...state, items: [pending], pending: ["call-1", "call-2"] }, t), "1 待人工验收");
  assert.equal(client.dockSummary({ ...state, items: [] }, t), zh["panel.count"].replace("{count}", "0"));
}
console.log("ok: buckets classify acceptance truthfully; ordering and summary ignore pending calls");

{
  // WI-314: an empty projection must leave no dock (and no reserved height),
  // then the first real work item must bring the full panel back in the same
  // mounted instance, through the same hook order.
  let items = [];
  const runtime = makeHookRenderer(() => ({
    t,
    useProjection: () => ({ ...dockState(items), pending: ["call-1"] }),
  }));
  assert.equal(runtime.render(), null, "zero work items (even with pending calls) render no panel at all");
  items = [pending];
  const one = runtime.render();
  assert.ok(findAttr(one, "data-sam-panel"), "the panel appears when the first work item arrives");
  assert.equal(findAllAttr(one, "data-sam-workitem").length, 1, "the first work item is rendered");
  items = [];
  assert.equal(runtime.render(), null, "returning to zero work items removes the dock again");
  items = [pending];
  assert.ok(findAttr(runtime.render(), "data-sam-panel"), "the dock can return after an empty projection");
}
console.log("ok: zero items render no dock; the first item restores it without breaking hook order");

// ---------------------------------------------------------------------------
// Direction A inbox: three truthful tabs, counts, rows and empty states
// ---------------------------------------------------------------------------

function openRow(runtime, id) {
  let view = runtime.render();
  const row = findAttr(view, "data-sam-open", id);
  assert.ok(row, `row ${id} is present`);
  // S-25: opening is delegated to the list section, not a per-row closure.
  // Simulate event delegation: target.closest resolves the row element and the
  // section handler reads the raw id off its data attribute.
  const panel = findAttr(view, "data-sam-panel");
  assert.ok(panel && typeof panel.props.onClick === "function", "the list section owns the delegated opener");
  panel.props.onClick({ target: { closest: () => ({ getAttribute: (key) => (key === "data-sam-open" ? id : null) }) } });
  return runtime.render();
}

// Deterministic clock for the five-second departure contract. Effects still
// receive real scheduled callbacks; only time is advanced explicitly here.
function installFakeClock(start = 1_000_000) {
  const realSetTimeout = globalThis.setTimeout;
  const realClearTimeout = globalThis.clearTimeout;
  const realNow = Date.now;
  let now = start;
  let nextId = 1;
  const timers = new Map();
  globalThis.setTimeout = (fn, ms = 0, ...args) => {
    const id = nextId++;
    timers.set(id, { fn, at: now + Math.max(0, Number(ms) || 0), args });
    return id;
  };
  globalThis.clearTimeout = (id) => { timers.delete(id); };
  Date.now = () => now;
  return {
    now: () => now,
    pending: () => timers.size,
    advance(ms) {
      now += ms;
      for (;;) {
        const due = [...timers.entries()]
          .filter(([, timer]) => timer.at <= now)
          .sort((left, right) => left[1].at - right[1].at || left[0] - right[0]);
        if (due.length === 0) break;
        const [id, timer] = due[0];
        timers.delete(id);
        timer.fn(...timer.args);
      }
    },
    restore() {
      timers.clear();
      globalThis.setTimeout = realSetTimeout;
      globalThis.clearTimeout = realClearTimeout;
      Date.now = realNow;
    },
  };
}

{
  const state = dockState([pending, revisionChanged, rejected, legacy, blocked, working, failed, accepted]);
  const runtime = makeHookRenderer({ useProjection: () => state, t });
  let view = runtime.render();
  assert.ok(findAttr(view, "data-sam-panel"), "the panel has a stable scoped root");
  assert.equal(findAttr(view, "data-sam-panel").props["data-view"], "list");
  assert.equal(findAttr(view, "data-sam-panel").props["data-sam-collapsed"], "false");

  const tabs = findAllAttr(view, "data-sam-tab");
  assert.deepEqual(tabs.map((tab) => tab.props["data-sam-tab"]), ["active", "accepted", "legacy"]);
  assert.deepEqual(tabs.map((tab) => compact(tab)), ["待处理 5", "已验收 2", "旧记录 1"]);
  assert.equal(tabs[0].props["aria-selected"], "true");
  assert.equal(tabs[1].props["aria-selected"], "false");
  assert.equal(tabs[0].props.tabIndex, 0);
  assert.equal(tabs[1].props.tabIndex, -1);
  assert.ok(tabs.every((tab) => tab.props.role === "tab" && tab.props["aria-controls"] === "sam-panel-body"));
  const listPanel = findAttr(view, "id", "sam-panel-body");
  assert.equal(listPanel.props.role, "tabpanel");
  assert.equal(listPanel.props["aria-labelledby"], "sam-inbox-tab-active");
  assert.equal(findAttr(view, "data-sam-review-form"), undefined, "the list never renders an acceptance form");
  assert.equal(findAttr(view, "data-sam-back"), undefined);
  assert.equal(findAttr(view, "data-sam-detail-tab"), undefined);
  const resizer = findAttr(view, "data-sam-resizer");
  assert.equal(resizer.props.role, "separator", "S-01: the resizer keeps its separator role");
  assert.equal(resizer.props.tabIndex, 0, "S-01: the resizer is keyboard focusable");
  assert.equal(resizer.props["aria-orientation"], "horizontal");
  assert.equal(resizer.props["aria-valuenow"], 160, "S-01: the resizer exposes its height as a range value");
  assert.ok(resizer.props["aria-label"], "S-01: the resizer has a localised label");

  const activeIds = findAllAttr(view, "data-sam-open").map((row) => String(row.props["data-sam-workitem"]));
  assert.deepEqual([...activeIds].sort(), ["WI-101", "WI-103", "WI-105", "WI-106", "WI-107"].sort());
  assert.deepEqual(activeIds.slice(0, 2).sort(), ["WI-101", "WI-103"].sort(),
    "items waiting on a human decision (review and rejected) stay ahead of working/blocked/failed rows");
  assert.ok(compact(findAttr(view, "data-sam-open", "WI-101")).includes("待人工验收"));
  assert.ok(compact(findAttr(view, "data-sam-open", "WI-103")).includes("已退回"));
  assert.ok(compact(findAttr(view, "data-sam-open", "WI-105")).includes("受阻"));
  assert.ok(compact(findAttr(view, "data-sam-open", "WI-106")).includes("进行中"));
  assert.ok(compact(findAttr(view, "data-sam-open", "WI-107")).includes("失败"));
  assert.ok(compact(findAttr(view, "data-sam-open", "WI-101")).includes("WI-101"));
  const pendingRow = compact(findAttr(view, "data-sam-open", "WI-101"));
  assert.ok(pendingRow.includes("提交于"), "the list row says when the result was handed over");
  assert.ok(pendingRow.includes("项产物") && pendingRow.includes("项检查"), "the list row says why it is waiting: what evidence there is to read");
  assert.ok(compact(findAttr(view, "data-sam-open", "WI-103")).includes("已退回，等待执行者修改"));
  assert.ok(compact(findAttr(view, "data-sam-open", "WI-105")).includes("待决定"));
  assert.ok(compact(findAttr(view, "data-sam-open", "WI-106")).includes("执行中"));
  // dsh-codex-style's reduced-motion layer exempts [data-state="ongoing"] (and
  // its descendants); the working icon must carry that marker or it is frozen.
  const workingRow = findAttr(view, "data-sam-open", "WI-106");
  const ongoingMarks = findAllAttr(workingRow, "data-state", "ongoing");
  assert.equal(ongoingMarks.length, 1, "the working status icon is marked as an ongoing loader");
  assert.equal(ongoingMarks[0].props.className, "status-mark");
  assert.equal(ongoingMarks[0].props["aria-hidden"], "true");
  assert.ok(collect(ongoingMarks[0]).some((node) => node.type === "svg"), "the ongoing marker wraps the spinner svg");
  for (const id of ["WI-101", "WI-103", "WI-105", "WI-107"]) {
    assert.equal(findAllAttr(findAttr(view, "data-sam-open", id), "data-state", "ongoing").length, 0,
      `non-working row ${id} carries no ongoing loader marker`);
  }
  assert.equal(findAttr(view, "data-sam-artifact"), undefined, "artifact actions live in detail, not in list rows");

  findAttr(view, "data-sam-tab", "accepted").props.onClick();
  view = runtime.render();
  assert.equal(findAttr(view, "data-sam-tab", "accepted").props["aria-selected"], "true");
  assert.deepEqual(findAllAttr(view, "data-sam-open").map((row) => row.props["data-sam-workitem"]), ["WI-108", "WI-102"]);
  assert.ok(compact(findAttr(view, "data-sam-open", "WI-102")).includes("验收通过"));
  assert.ok(compact(findAttr(view, "data-sam-open", "WI-102")).includes("验收于"), "an accepted row leads with when it was accepted");
  assert.ok(compact(findAttr(view, "data-sam-open", "WI-108")).includes("验收通过"),
    "a verdict stays displayed even after the revision moves past the recorded one");
  assert.equal(findAttr(view, "data-sam-workitem", "WI-101"), undefined);

  findAttr(view, "data-sam-tab", "legacy").props.onClick();
  view = runtime.render();
  assert.deepEqual(findAllAttr(view, "data-sam-open").map((row) => row.props["data-sam-workitem"]), ["WI-104"]);
  assert.ok(compact(findAttr(view, "data-sam-panel")).includes(zh["inbox.legacyBanner"]));
  assert.ok(compact(findAttr(view, "data-sam-open", "WI-104")).includes("旧记录不可验收"));
  assert.ok(compact(findAttr(view, "data-sam-open", "WI-104")).includes("只读旧记录"));
  assert.equal(findAttr(view, "data-sam-review-form"), undefined);
  assert.equal(findAttr(view, "data-sam-end"), undefined);

  // A zero-count tab explains itself instead of showing an empty scroll area.
  const emptyRuntime = makeHookRenderer({ useProjection: () => dockState([pending]), t });
  let emptyView = emptyRuntime.render();
  findAttr(emptyView, "data-sam-tab", "accepted").props.onClick();
  emptyView = emptyRuntime.render();
  assert.ok(compact(findAttr(emptyView, "data-sam-panel")).includes(zh["inbox.empty.accepted"]));
  assert.ok(compact(findAttr(emptyView, "data-sam-panel")).includes(zh["inbox.emptyHint"]));
  assert.equal(findAllAttr(emptyView, "data-sam-open").length, 0);
  assert.equal(findAttr(emptyView, "data-sam-tab", "accepted").props["aria-selected"], "true");
}
console.log("ok: A inbox tabs separate active/accepted/legacy truthfully and explain empty states");

// ---------------------------------------------------------------------------
// Detail: one reading height, three tabs, all original content reachable
// ---------------------------------------------------------------------------

{
  const runtime = makeHookRenderer({ useProjection: () => dockState([pending]), t });
  let view = openRow(runtime, "WI-101");
  assert.equal(findAttr(view, "data-sam-panel").props["data-view"], "detail");
  assert.equal(findAttr(view, "data-sam-panel").props["data-sam-detail"], "WI-101");
  assert.ok(findAttr(view, "data-sam-panel").props.className.includes("is-detail"));
  assert.ok(findAttr(view, "data-sam-back"));
  assert.equal(findAttr(view, "data-sam-tab"), undefined, "the list tab strip is not repeated in detail");

  let detailTabs = findAllAttr(view, "data-sam-detail-tab");
  assert.deepEqual(detailTabs.map((tab) => tab.props["data-sam-detail-tab"]), ["summary", "evidence", "records"]);
  assert.deepEqual(detailTabs.map((tab) => compact(tab)), ["摘要", "证据", "记录"]);
  assert.equal(detailTabs[0].props["aria-selected"], "true");
  assert.ok(detailTabs.every((tab) => tab.props["aria-controls"] === "sam-inbox-detail-panel"));
  const detailPanel = findAttr(view, "id", "sam-inbox-detail-panel");
  assert.equal(detailPanel.props.role, "tabpanel");
  assert.equal(detailPanel.props["aria-labelledby"], "sam-inbox-dtab-summary");
  assert.equal(detailPanel.props["data-sam-detail-panel"], "summary");
  assert.equal(compact(findAttr(view, "data-sam-panel")).includes("第 1 项 · 共 1 项"), true);

  const summaryText = compact(findAttr(view, "data-sam-panel"));
  assert.ok(summaryText.includes("说明已补齐到 6 节"), "the reader starts with the executor's conclusion");
  assert.ok(summaryText.includes("执行者自报"));
  assert.ok(summaryText.includes("node test/client.mjs"));
  assert.ok(summaryText.includes("npm run lint"));
  assert.ok(summaryText.includes("右侧栏预览只读"));
  assert.ok(summaryText.includes("docs/reference.md"));
  assert.ok(summaryText.includes("abc1234"), "non-openable commit evidence stays visible");
  assert.equal(findAllAttr(view, "data-sam-artifact").length, 2, "only file and URL artifacts become buttons");
  assert.equal(findAttr(view, "data-sam-evidence"), undefined, "host evidence has its own tab, not the summary");

  findAttr(view, "data-sam-detail-tab", "evidence").props.onClick();
  view = runtime.render();
  assert.equal(findAttr(view, "data-sam-detail-tab", "evidence").props["aria-selected"], "true");
  assert.equal(findAttr(view, "id", "sam-inbox-detail-panel").props["data-sam-detail-panel"], "evidence");
  assert.equal(findAttr(view, "id", "sam-inbox-detail-panel").props["aria-labelledby"], "sam-inbox-dtab-evidence");
  assert.equal(findAttr(view, "data-sam-evidence", "empty") !== undefined, true);
  assert.ok(compact(findAttr(view, "data-sam-panel")).includes("尚无证据快照"));
  assert.equal(findAttr(view, "data-sam-evidence-note"), undefined);

  findAttr(view, "data-sam-detail-tab", "records").props.onClick();
  view = runtime.render();
  assert.equal(findAttr(view, "id", "sam-inbox-detail-panel").props["data-sam-detail-panel"], "records");
  const recordsText = compact(findAttr(view, "id", "sam-inbox-detail-panel"));
  assert.ok(recordsText.includes("最新进度"));
  assert.ok(recordsText.includes("补齐说明的 6 个章节"), "progress history is reachable");
  assert.ok(recordsText.includes(zh["audit.toggle"]), "audit record is reachable");
  assert.ok(recordsText.includes("r3"));
  assert.ok(recordsText.includes("session-A"));
  assert.ok(recordsText.includes(zh["audit.acceptance"]));

  // Escape returns to the same list tab; it never closes the whole dock.
  let prevented = false;
  findAttr(view, "data-sam-panel").props.onKeyDown({
    key: "Escape",
    defaultPrevented: false,
    preventDefault() { prevented = true; },
  });
  assert.equal(prevented, true);
  view = runtime.render();
  assert.equal(findAttr(view, "data-sam-panel").props["data-view"], "list");
  assert.equal(findAttr(view, "data-sam-tab", "active").props["aria-selected"], "true");
  assert.equal(findAttr(view, "data-sam-back"), undefined);
  assert.ok(findAttr(view, "data-sam-open", "WI-101"));

  // Calling Escape with an already consumed event is a no-op.
  openRow(runtime, "WI-101");
  let root = findAttr(runtime.render(), "data-sam-panel");
  root.props.onKeyDown({ key: "Escape", defaultPrevented: true, preventDefault() { throw new Error("must not prevent default twice"); } });
  assert.equal(findAttr(runtime.render(), "data-sam-panel").props["data-view"], "detail");
}
console.log("ok: detail opens at reading height with summary/evidence/records tabs and Escape returns to the list");

// ---------------------------------------------------------------------------
// Keyboard tab model: roles, roving tabindex and arrow/Home/End movement
// ---------------------------------------------------------------------------

{
  const runtime = makeHookRenderer({ useProjection: () => dockState([pending, accepted]), t });
  let view = runtime.render();
  let prevented = false;
  const listTabs = findAttr(view, "role", "tablist");
  listTabs.props.onKeyDown({ key: "ArrowRight", preventDefault() { prevented = true; } });
  assert.equal(prevented, true);
  view = runtime.render();
  assert.equal(findAttr(view, "data-sam-tab", "accepted").props["aria-selected"], "true");
  assert.equal(findAttr(view, "data-sam-tab", "active").props["aria-selected"], "false");
  assert.equal(findAttr(view, "data-sam-tab", "accepted").props.tabIndex, 0);
  assert.equal(findAttr(view, "data-sam-tab", "active").props.tabIndex, -1);

  findAttr(view, "role", "tablist").props.onKeyDown({ key: "End", preventDefault() {} });
  view = runtime.render();
  assert.equal(findAttr(view, "data-sam-tab", "legacy").props["aria-selected"], "true");
  findAttr(view, "role", "tablist").props.onKeyDown({ key: "Home", preventDefault() {} });
  view = runtime.render();
  assert.equal(findAttr(view, "data-sam-tab", "active").props["aria-selected"], "true");
  findAttr(view, "role", "tablist").props.onKeyDown({ key: "ArrowLeft", preventDefault() {} });
  view = runtime.render();
  assert.equal(findAttr(view, "data-sam-tab", "legacy").props["aria-selected"], "true", "ArrowLeft wraps");

  findAttr(view, "data-sam-tab", "active").props.onClick();
  view = runtime.render();
  view = openRow(runtime, "WI-101");
  findAttr(view, "role", "tablist").props.onKeyDown({ key: "ArrowRight", preventDefault() {} });
  view = runtime.render();
  assert.equal(findAttr(view, "data-sam-detail-tab", "evidence").props["aria-selected"], "true");
  findAttr(view, "role", "tablist").props.onKeyDown({ key: "End", preventDefault() {} });
  view = runtime.render();
  assert.equal(findAttr(view, "data-sam-detail-tab", "records").props["aria-selected"], "true");
  findAttr(view, "role", "tablist").props.onKeyDown({ key: "Home", preventDefault() {} });
  view = runtime.render();
  assert.equal(findAttr(view, "data-sam-detail-tab", "summary").props["aria-selected"], "true");

  // Unknown keys neither move focus nor consume the event.
  const before = view;
  let consumed = false;
  findAttr(view, "role", "tablist").props.onKeyDown({ key: "Enter", preventDefault() { consumed = true; } });
  assert.equal(consumed, false);
  assert.equal(findAttr(runtime.render(), "data-sam-detail-tab", "summary").props["aria-selected"], "true");
  assert.ok(before);
}
console.log("ok: list and detail tabs expose a roving-tabindex keyboard model with arrow/Home/End movement");

// ---------------------------------------------------------------------------
// Collapse: body state stays mounted, preference persists, no fake reload
// ---------------------------------------------------------------------------

{
  const storage = new Map();
  const previousWindow = globalThis.window;
  globalThis.window = {
    localStorage: {
      getItem(key) { return storage.has(key) ? storage.get(key) : null; },
      setItem(key, value) { storage.set(key, String(value)); },
      removeItem(key) { storage.delete(key); },
    },
  };
  try {
    const runtime = makeHookRenderer({ useProjection: () => dockState([pending]), t });
    let view = runtime.render();
    const expanded = findAttr(view, "data-sam-panel");
    assert.ok(expanded.props.className.includes("is-list"));
    assert.equal(expanded.props["data-sam-collapsed"], "false");
    let collapse = findAttr(view, "data-sam-panel-collapse");
    assert.equal(collapse.type, "button");
    assert.equal(collapse.props.type, "button");
    assert.equal(collapse.props["aria-expanded"], "true");
    assert.equal(collapse.props["aria-controls"], "sam-panel-body");
    assert.equal(collapse.props["aria-label"], zh["panel.collapse"]);
    assert.equal(collapse.props.title, zh["panel.collapseHint"]);
    assert.equal(findAttr(collapse, "d").props.d, "M3.4 6.2L8 10.8l4.6-4.6",
      "the expanded panel's collapse control points down");
    assert.ok(findAttr(view, "id", "sam-panel-body"));

    collapse.props.onClick();
    view = runtime.render();
    const collapsed = findAttr(view, "data-sam-panel");
    assert.ok(collapsed.props.className.includes("is-collapsed"));
    assert.equal(collapsed.props["data-sam-collapsed"], "true");
    collapse = findAttr(view, "data-sam-panel-collapse");
    assert.equal(collapse.props["aria-expanded"], "false");
    assert.equal(collapse.props["aria-label"], zh["panel.expand"]);
    assert.equal(collapse.props.title, zh["panel.expandHint"]);
    assert.equal(findAttr(collapse, "d").props.d, "M3.4 9.8L8 5.2l4.6 4.6",
      "the collapsed panel's expand control points up");
    assert.equal(storage.get("superagent-mode:sam-panel-collapsed.v1"), "1", "collapsed state is persisted");
    assert.equal(findAttr(view, "data-sam-tab"), undefined, "the collapsed header shows no tab strip");
    assert.ok(findAttr(view, "data-sam-list-scroll"), "the list body stays mounted so its scroll and drafts survive collapse");
    assert.ok(compact(collapsed).includes(zh["panel.title"]));
    assert.ok(compact(collapsed).includes("1 待处理 · 0 已验收"));

    const reloaded = makeHookRenderer({ useProjection: () => dockState([pending]), t });
    let reloadedView = reloaded.render();
    assert.ok(findAttr(reloadedView, "data-sam-panel").props.className.includes("is-collapsed"),
      "a fresh mount restores the remembered collapsed state");
    assert.equal(findAttr(reloadedView, "data-sam-tab"), undefined);
    findAttr(reloadedView, "data-sam-panel-collapse").props.onClick();
    reloadedView = reloaded.render();
    assert.equal(storage.has("superagent-mode:sam-panel-collapsed.v1"), false,
      "expanding clears the persisted preference");
    assert.equal(findAttr(reloadedView, "data-sam-tab", "active").props["aria-selected"], "true",
      "expanding restores the same list tab and control");

    globalThis.window = { get localStorage() { throw new Error("storage disabled"); } };
    const unavailable = makeHookRenderer({ useProjection: () => dockState([pending]), t });
    let unavailableView = unavailable.render();
    assert.ok(!findAttr(unavailableView, "data-sam-panel").props.className.includes("is-collapsed"));
    findAttr(unavailableView, "data-sam-panel-collapse").props.onClick();
    unavailableView = unavailable.render();
    assert.ok(findAttr(unavailableView, "data-sam-panel").props.className.includes("is-collapsed"),
      "collapsing still works when the preference cannot be stored");
  } finally {
    if (previousWindow === undefined) delete globalThis.window;
    else globalThis.window = previousWindow;
  }
}
console.log("ok: collapse keeps the body mounted and the preference survives reload without blocking on storage");

// ---------------------------------------------------------------------------
// Evidence tab: host snapshot badge, dynamic numbering, no acceptance conflation
// ---------------------------------------------------------------------------

{
  const evidenceItem = makeItem({
    id: "WI-110",
    title: "带宿主观测证据的工单",
    result: {
      summary: "证据可核对。",
      artifacts: [
        { kind: "file", path: "docs/evidence.md", sha256: "a".repeat(64) },
        { kind: "url", url: "https://example.com/report" },
      ],
      checks: [],
      limitations: [],
    },
    verification: {
      state: "unverified",
      checkedAt: "2026-12-15T15:00:00.000Z",
      evidence: [
        { index: 0, kind: "file", ref: "docs/evidence.md", path: "/work/demo/docs/evidence.md", exists: true, sha256: "a".repeat(64), hashMatches: true },
        { index: 1, kind: "url", ref: "https://example.com/report", exists: null },
      ],
    },
  });
  const runtime = makeHookRenderer({ useProjection: () => dockState([evidenceItem]), t });
  let view = openRow(runtime, "WI-110");
  findAttr(view, "data-sam-detail-tab", "evidence").props.onClick();
  view = runtime.render();
  const panel = findAttr(view, "id", "sam-inbox-detail-panel");
  assert.equal(findAttr(panel, "data-sam-evidence", "checked") !== undefined, true);
  assert.ok(compact(panel).includes("证据已核对 2 项"));
  assert.ok(compact(panel).includes("不是验收结论"));
  assert.ok(compact(panel).includes("两枚不同的徽章"));
  assert.ok(compact(panel).includes("docs/evidence.md"));
  assert.ok(compact(panel).includes("存在"));
  assert.ok(compact(panel).includes("SHA-256 一致"));
  assert.ok(compact(panel).includes("example.com/report"));
  assert.ok(findAttr(panel, "data-sam-evidence-note") !== undefined);
  assert.equal(findAllAttr(panel, "data-sam-evidence-list")[0].props.children.length, 2);
  const labels = collect(panel).filter((node) => node.props && node.props.className === "section-label").map(compact);
  assert.equal(labels.length, 1);
  assert.ok(labels[0].startsWith("01"));

  const workingRuntime = makeHookRenderer({ useProjection: () => dockState([working]), t });
  let workingView = openRow(workingRuntime, "WI-106");
  assert.equal(findAttr(workingView, "data-sam-evidence"), undefined, "working records do not show evidence in summary");
  findAttr(workingView, "data-sam-detail-tab", "evidence").props.onClick();
  workingView = workingRuntime.render();
  assert.equal(findAttr(workingView, "data-sam-evidence"), undefined);
  assert.ok(compact(findAttr(workingView, "id", "sam-inbox-detail-panel")).includes(zh["inbox.evidencePending"]));
}
console.log("ok: the evidence tab keeps host snapshot truth, dynamic numbering and the acceptance boundary");

// ---------------------------------------------------------------------------
// Acceptance: fixed decision bar, optional trimmed note, optimistic archive
// ---------------------------------------------------------------------------

{
  const state = dockState([pending]);
  const calls = [];
  let resolveSubmit;
  const runtime = makeHookRenderer({
    useProjection: () => state,
    t,
    submitAcceptance(review) {
      calls.push(review);
      return new Promise((resolve) => { resolveSubmit = resolve; });
    },
  });
  let view = openRow(runtime, "WI-101");
  assert.ok(findAttr(view, "data-sam-decision", "review"), "the decision bar is present immediately without a start step");
  assert.equal(findAttr(view, "data-sam-review-start"), undefined, "A removes the old two-step start button");
  const note = findAttr(view, "data-sam-review-note", "WI-101");
  assert.ok(note, "the fixed footer carries the optional note field");
  assert.equal(note.type, "textarea");
  assert.equal(note.props.rows, 2, "the note is two rows to keep the fixed footer compact");
  assert.equal(note.props.disabled, false);
  assert.ok(compact(view).includes("验收意见"));
  assert.ok(compact(view).includes("选填"));
  assert.ok(compact(view).includes(zh["accept.boundTo"].replace("{revision}", "3")));
  const reviewForm = collect(view).find((node) => node.props && String(node.props.className || "").includes("samx-review-form"));
  assert.ok(reviewForm, "the detail view renders the compact review form");
  assert.equal(reviewForm.props["data-note-open"], "false", "the note starts collapsed so the fixed footer stays compact");
  const noteToggle = findAttr(view, "data-sam-note-toggle", "WI-101");
  assert.ok(noteToggle, "the collapsed note exposes an explicit optional-note toggle");
  assert.equal(noteToggle.props["aria-expanded"], "false");
  noteToggle.props.onClick();
  view = runtime.render();
  assert.equal(collect(view).find((node) => node.props && String(node.props.className || "").includes("samx-review-form")).props["data-note-open"], "true", "the toggle opens the optional note");
  assert.equal(findAttr(view, "data-sam-note-toggle", "WI-101").props["aria-expanded"], "true");

  const verdicts = findAllAttr(view, "data-sam-review-verdict");
  assert.deepEqual(verdicts.map((button) => button.props["data-sam-review-verdict"]), ["rejected", "accepted"],
    "reject comes before accept in DOM order");
  assert.deepEqual(verdicts.map(compact), ["退回修改", "接受"]);
  assert.equal(findButton(view, "验收这项"), undefined);
  assert.equal(findButton(view, "取消"), undefined);
  assert.equal(findAttr(view, "data-sam-end"), undefined);

  note.props.onChange({ target: { value: "  说明与示例一致  " } });
  view = runtime.render();
  assert.equal(findAttr(view, "data-sam-review-note", "WI-101").props.value, "说明与示例一致");
  const acceptedButton = findAttr(view, "data-sam-review-verdict", "accepted");
  const pendingPromise = acceptedButton.props.onClick();
  view = runtime.render();
  assert.equal(findAttr(view, "data-sam-review-verdict", "accepted").props.disabled, true);
  assert.equal(findAttr(view, "data-sam-review-verdict", "rejected").props.disabled, true);
  assert.equal(findAttr(view, "data-sam-review-note", "WI-101").props.disabled, true);
  assert.ok(compact(view).includes("提交中…"));
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0], {
    id: "WI-101",
    verdict: "accepted",
    basedOnRevision: 3,
    note: "说明与示例一致",
  });

  const hostText = "Human acceptance recorded for WI-101, but this session projection was not refreshed (failed). The verdict is saved; reloading will not backfill this projection.";
  resolveSubmit({ ok: true, commandId: "cmd-901", text: hostText });
  await pendingPromise;
  view = runtime.render();
  assert.equal(findAttr(view, "data-sam-panel").props["data-view"], "list", "accept returns to the queue list");
  assert.equal(findAttr(view, "data-sam-tab", "active").props["aria-selected"], "true");
  assert.equal(findAttr(view, "data-sam-open", "WI-101"), undefined, "accepted item leaves the active tab");
  assert.deepEqual(findAllAttr(view, "data-sam-open").map((row) => row.props["data-sam-workitem"]), []);
  assert.deepEqual(findAllAttr(view, "data-sam-tab").map(compact), ["待处理 0", "已验收 1", "旧记录 0"]);
  assert.ok(compact(view).includes(zh["inbox.empty.active"]));
  assert.ok(compact(view).includes(hostText), "the host result text, including any projection warning, is surfaced");
  assert.ok(compact(findAttr(view, "data-sam-feedback")).includes(hostText));
  assert.equal(findAttr(view, "data-sam-leaving", "WI-101"), undefined,
    "a success without sourceEventSeq never fakes an in-place verified departure");
  const feedbackNode = findAttr(view, "data-sam-feedback");
  assert.equal(feedbackNode.props.role, "status", "S-21: success feedback is a polite status region");
  assert.equal(feedbackNode.props["aria-live"], undefined, "S-21: role=status/alert already implies a live region; aria-live is redundant");
  assert.equal(findAttr(view, "data-sam-review-verdict"), undefined, "the form closes after success");
  assert.equal(findAttr(view, "data-sam-review-note"), undefined);

  findAttr(view, "data-sam-tab", "accepted").props.onClick();
  view = runtime.render();
  assert.ok(findAttr(view, "data-sam-open", "WI-101"), "accepted item moves into the accepted tab");
  view = openRow(runtime, "WI-101");
  assert.ok(findAttr(view, "data-sam-acceptance-record", "accepted"), "the accepted record is visible immediately in detail");
  const acceptedText = compact(findAttr(view, "data-sam-panel"));
  assert.ok(acceptedText.includes("说明与示例一致"), "the saved note is shown");
  assert.ok(acceptedText.includes("本机"), "the decision provenance is shown");
  assert.ok(acceptedText.includes("基于修订 3"), "the accepted revision is shown");
  assert.equal(findAttr(view, "data-sam-review-form"), undefined, "accepted records cannot be re-opened for review");
  assert.equal(findAttr(view, "data-sam-decision"), undefined);
  assert.equal(findAttr(view, "data-sam-end"), undefined);
  findAttr(view, "data-sam-detail-tab", "records").props.onClick();
  view = runtime.render();
  assert.ok(compact(findAttr(view, "id", "sam-inbox-detail-panel")).includes("验收通过"));
  assert.ok(compact(findAttr(view, "id", "sam-inbox-detail-panel")).includes("cmd-901"));
}
console.log("ok: accept submits a trimmed optional note, archives optimistically, and shows the host text");

// ---------------------------------------------------------------------------
// Verified acceptance: in-place accepted state, strikethrough, 5 s departure
// ---------------------------------------------------------------------------

{
  const clock = installFakeClock();
  try {
    const state = dockState(leavingQueue());
    // Drive the real client bridge from a host command envelope, not a fake
    // submitAcceptance result: this is the seam that originally dropped
    // sourceEventSeq before the panel could enter the in-place departure path.
    const submitAcceptance = client.createAcceptanceSubmitter(async () => ({
      ok: true,
      value: {
        commandId: "cmd-leave-1",
        result: {
          kind: "success",
          sourceEventSeq: 77,
          text: "Human acceptance recorded for WI-302: accepted at revision 3. Command cmd-leave-1.",
        },
      },
    }), "owner-A");
    const runtime = makeHookRenderer({
      useProjection: () => state,
      t,
      submitAcceptance,
    });
    let view = openRow(runtime, "WI-302");
    await findAttr(view, "data-sam-review-verdict", "accepted").props.onClick();
    view = runtime.render();
    assert.equal(findAttr(view, "data-sam-panel").props["data-view"], "list");
    assert.equal(findAttr(view, "data-sam-feedback"), undefined, "verified acceptance has no banner");
    assert.equal(findAttr(view, "data-sam-tab", "active").props["aria-selected"], "true");
    assert.deepEqual(findAllAttr(view, "data-sam-open").map((row) => row.props["data-sam-workitem"]), ["WI-301", "WI-303"]);
    assert.deepEqual(findAllAttr(view, "data-sam-workitem").map((row) => row.props["data-sam-workitem"]),
      ["WI-301", "WI-302", "WI-303"], "the leaving row keeps its original slot");
    const leavingRow = findAttr(view, "data-sam-leaving", "WI-302");
    assert.ok(leavingRow, "the accepted row stays in place");
    assert.equal(leavingRow.type, "div");
    assert.equal(leavingRow.props.role, "group");
    assert.equal(leavingRow.props.tabIndex, 0, "keyboard focus can hold the countdown");
    assert.ok(String(leavingRow.props.className).includes("is-leaving"));
    assert.ok(String(leavingRow.props.className).includes("status-accepted"));
    assert.equal(leavingRow.props["data-sam-leaving-paused"], "false");
    assert.ok(compact(leavingRow).includes("已验收"));
    assert.ok(compact(leavingRow).includes("第二条待验收"));
    const titleNode = collect(leavingRow).find((node) => node.props && String(node.props.className || "").includes("samx-row-title"));
    assert.equal(titleNode.props.children, "第二条待验收");
    const barNode = collect(leavingRow).find((node) => node.props && String(node.props.className || "").includes("samx-leaving-bar"));
    assert.equal(barNode.props.style.animationDuration, "5000ms");
    assert.equal(barNode.props.style.animationPlayState, "running");
    assert.ok(leavingRow.props["aria-label"].includes("已验收工作项 WI-302"));
    assert.ok(leavingRow.props["aria-label"].includes("5 秒后移出列表"));
    const live = findAttr(view, "data-sam-leaving-status");
    assert.ok(live, "a stable live region announces the verified acceptance");
    assert.equal(live.props.role, "status");
    assert.ok(compact(live).includes("已验收工作项 WI-302"));
    assert.equal(clock.pending(), 1, "exactly one departure timer is armed");
    clock.advance(4999);
    view = runtime.render();
    assert.ok(findAttr(view, "data-sam-leaving", "WI-302"), "the row is still present 1 ms before the deadline");
    clock.advance(1);
    view = runtime.render();
    assert.equal(findAttr(view, "data-sam-leaving", "WI-302"), undefined, "the row leaves at five seconds");
    assert.deepEqual(findAllAttr(view, "data-sam-workitem").map((row) => row.props["data-sam-workitem"]), ["WI-301", "WI-303"]);
    assert.equal(clock.pending(), 0, "expiry cleans up its timer");
    assert.deepEqual(findAllAttr(view, "data-sam-tab").map(compact), ["待处理 2", "已验收 1", "旧记录 0"]);
    findAttr(view, "data-sam-tab", "accepted").props.onClick();
    view = runtime.render();
    assert.ok(findAttr(view, "data-sam-open", "WI-302"), "the accepted tab now owns the row as a normal accepted item");
    assert.equal(findAttr(view, "data-sam-leaving", "WI-302"), undefined);
  } finally {
    clock.restore();
  }
}
console.log("ok: verified acceptance keeps the row slot, marks it accepted, and leaves it after five seconds");

// ---------------------------------------------------------------------------
// Departure pause: hover and focus hold the countdown without consuming time;
// releasing the last hold resumes only the remaining segment.
// ---------------------------------------------------------------------------

{
  const clock = installFakeClock();
  try {
    const state = dockState(leavingQueue());
    const runtime = makeHookRenderer({
      useProjection: () => state,
      t,
      submitAcceptance: async () => ({
        ok: true,
        commandId: "cmd-leave-2",
        sourceEventSeq: 78,
        text: "Human acceptance recorded for WI-302: accepted at revision 3. Command cmd-leave-2.",
      }),
    });
    let view = openRow(runtime, "WI-302");
    await findAttr(view, "data-sam-review-verdict", "accepted").props.onClick();
    view = runtime.render();
    clock.advance(2000);
    view = runtime.render();

    let row = findAttr(view, "data-sam-leaving", "WI-302");
    row.props.onMouseEnter();
    view = runtime.render();
    row = findAttr(view, "data-sam-leaving", "WI-302");
    assert.equal(row.props["data-sam-leaving-paused"], "true");
    assert.ok(row.props["aria-label"].includes("移出已暂停"));
    assert.equal(row.props.title, zh["inbox.leavingPaused"]);
    let barNode = collect(row).find((node) => node.props && String(node.props.className || "").includes("samx-leaving-bar"));
    assert.equal(barNode.props.style.animationPlayState, "paused");
    assert.equal(clock.pending(), 0, "a hover-paused row schedules no timer");
    clock.advance(10000);
    view = runtime.render();
    assert.ok(findAttr(view, "data-sam-leaving", "WI-302"), "hover holds the row past the original deadline");

    row = findAttr(view, "data-sam-leaving", "WI-302");
    row.props.onFocus();
    view = runtime.render();
    row = findAttr(view, "data-sam-leaving", "WI-302");
    row.props.onMouseLeave();
    view = runtime.render();
    row = findAttr(view, "data-sam-leaving", "WI-302");
    assert.equal(row.props["data-sam-leaving-paused"], "true", "focus keeps the hold after hover ends");
    assert.equal(clock.pending(), 0);
    clock.advance(10000);
    view = runtime.render();
    assert.ok(findAttr(view, "data-sam-leaving", "WI-302"), "focus alone still holds the row");

    row = findAttr(view, "data-sam-leaving", "WI-302");
    row.props.onBlur();
    view = runtime.render();
    row = findAttr(view, "data-sam-leaving", "WI-302");
    assert.equal(row.props["data-sam-leaving-paused"], "false");
    assert.equal(row.props.title, zh["inbox.leavingHint"].replace("{seconds}", "5"));
    assert.ok(row.props["aria-label"].includes("5 秒后移出列表"));
    assert.equal(clock.pending(), 1, "resuming arms the remaining segment");
    clock.advance(2999);
    view = runtime.render();
    assert.ok(findAttr(view, "data-sam-leaving", "WI-302"), "the resumed deadline is based on the remaining time");
    clock.advance(1);
    view = runtime.render();
    assert.equal(findAttr(view, "data-sam-leaving", "WI-302"), undefined, "the row leaves after the remaining segment");
  } finally {
    clock.restore();
  }
}
console.log("ok: hover and focus pause the five-second departure and resume only the remaining time");

// ---------------------------------------------------------------------------
// A tab switch ends an in-place departure instead of carrying a ghost across
// tabs or letting a stale timer mutate another bucket.
// ---------------------------------------------------------------------------

{
  const clock = installFakeClock();
  try {
    const state = dockState(leavingQueue());
    const runtime = makeHookRenderer({
      useProjection: () => state,
      t,
      submitAcceptance: async () => ({
        ok: true,
        commandId: "cmd-leave-3",
        sourceEventSeq: 79,
        text: "Human acceptance recorded for WI-302: accepted at revision 3. Command cmd-leave-3.",
      }),
    });
    let view = openRow(runtime, "WI-302");
    await findAttr(view, "data-sam-review-verdict", "accepted").props.onClick();
    view = runtime.render();
    assert.ok(findAttr(view, "data-sam-leaving", "WI-302"));
    assert.equal(clock.pending(), 1);
    findAttr(view, "data-sam-tab", "accepted").props.onClick();
    view = runtime.render();
    assert.equal(findAttr(view, "data-sam-leaving", "WI-302"), undefined, "switching tabs clears leaving ghosts");
    assert.ok(findAttr(view, "data-sam-open", "WI-302"), "the accepted tab shows the normal accepted row");
    assert.equal(clock.pending(), 0, "clearing the departure cancels its timer");
    findAttr(view, "data-sam-tab", "active").props.onClick();
    view = runtime.render();
    assert.equal(findAttr(view, "data-sam-leaving", "WI-302"), undefined);
    assert.deepEqual(findAllAttr(view, "data-sam-open").map((row) => row.props["data-sam-workitem"]), ["WI-301", "WI-303"]);
  } finally {
    clock.restore();
  }
}
console.log("ok: switching tabs clears in-place departures and cancels their timers");

// ---------------------------------------------------------------------------
// Rejection: stays active, saves the note, keeps the form available for retry
// ---------------------------------------------------------------------------

{
  const state = dockState([pending]);
  const calls = [];
  const runtime = makeHookRenderer({
    useProjection: () => state,
    t,
    submitAcceptance: async (review) => {
      calls.push(review);
      return { ok: true, commandId: "cmd-902", text: "已记录退回修改。" };
    },
  });
  let view = openRow(runtime, "WI-101");
  findAttr(view, "data-sam-review-note", "WI-101").props.onChange({ target: { value: "需要补充测试" } });
  view = runtime.render();
  await findAttr(view, "data-sam-review-verdict", "rejected").props.onClick();
  view = runtime.render();

  assert.deepEqual(calls[0], {
    id: "WI-101",
    verdict: "rejected",
    basedOnRevision: 3,
    note: "需要补充测试",
  });
  assert.equal(findAttr(view, "data-sam-panel").props["data-view"], "list", "reject also returns to the list");
  const row = findAttr(view, "data-sam-open", "WI-101");
  assert.ok(row, "rejected items stay in the active queue for rework");
  assert.ok(compact(row).includes("已退回"));
  assert.ok(compact(view).includes("已记录退回修改。"));
  assert.deepEqual(findAllAttr(view, "data-sam-tab").map(compact), ["待处理 1", "已验收 0", "旧记录 0"]);
  assert.equal(findAttr(view, "data-sam-review-note"), undefined, "the list has no lingering form");

  view = openRow(runtime, "WI-101");
  assert.ok(findAttr(view, "data-sam-decision", "review"), "the decision bar is available directly on rejected items");
  assert.equal(findAttr(view, "data-sam-review-note", "WI-101").props.value, "",
    "a fresh rejected detail opens with an empty optional note");
  assert.ok(findAttr(view, "data-sam-acceptance-record", "rejected"));
  assert.ok(compact(findAttr(view, "data-sam-panel")).includes("需要补充测试"),
    "the previous rejection note remains visible in the record");
  findAttr(view, "data-sam-review-note", "WI-101").props.onChange({ target: { value: "   " } });
  view = runtime.render();
  await findAttr(view, "data-sam-review-verdict", "rejected").props.onClick();
  view = runtime.render();
  assert.equal(calls[1].note, "", "whitespace-only notes are sent as an empty optional note");
  view = openRow(runtime, "WI-101");
  assert.ok(compact(findAttr(view, "data-sam-panel")).includes("未填写验收意见"), "a blank rejection is explained truthfully");
}
console.log("ok: reject keeps the item active, saves the note, and keeps an empty-note retry available");

// ---------------------------------------------------------------------------
// Failure, busy and unavailable seams never fake a write
// ---------------------------------------------------------------------------

{
  const runtime = makeHookRenderer({
    useProjection: () => dockState([pending]),
    t,
    submitAcceptance: async () => ({ ok: false, error: "Revision conflict: reload and review again." }),
  });
  let view = openRow(runtime, "WI-101");
  findAttr(view, "data-sam-review-note", "WI-101").props.onChange({ target: { value: "保留这段意见" } });
  view = runtime.render();
  await findAttr(view, "data-sam-review-verdict", "accepted").props.onClick();
  view = runtime.render();
  assert.equal(findAttr(view, "data-sam-panel").props["data-view"], "detail", "the form stays open after a failed write");
  assert.ok(compact(view).includes("Revision conflict: reload and review again."));
  assert.ok(compact(view).includes("验收失败"));
  const note = findAttr(view, "data-sam-review-note", "WI-101");
  assert.ok(note);
  assert.equal(note.props.value, "保留这段意见", "a failed acceptance never loses the typed note");
  assert.equal(findAttr(view, "data-sam-review-verdict", "accepted").props.disabled, false);
  assert.equal(findAttr(view, "data-sam-review-verdict", "rejected").props.disabled, false);
}

{
  const runtime = makeHookRenderer({ useProjection: () => dockState([pending]), t });
  let view = openRow(runtime, "WI-101");
  assert.equal(findAttr(view, "data-sam-review-note", "WI-101").props.disabled, true,
    "without a host submit seam the optional note is disabled");
  assert.ok(findAllAttr(view, "data-sam-review-verdict").every((button) => button.props.disabled === true),
    "without a host submit seam both verdicts are disabled");
  assert.equal(findAttr(view, "data-sam-decision", "review") !== undefined, true,
    "the read-only decision context still explains the state");
  await findAttr(view, "data-sam-review-verdict", "accepted").props.onClick();
  view = runtime.render();
  assert.equal(findAttr(view, "data-sam-panel").props["data-view"], "detail");
  assert.equal(findAttr(view, "data-sam-acceptance-record"), undefined,
    "no acceptance record is fabricated without a host acknowledgement");
}
console.log("ok: failed and unavailable submissions retain drafts, explain errors, and never fake acceptance");

// ---------------------------------------------------------------------------
// Manual end: active items expose one honest action and settle into cancelled
// ---------------------------------------------------------------------------

{
  const runtime = makeHookRenderer({ useProjection: () => dockState([cancelled]), t });
  let view = runtime.render();
  const row = findAttr(view, "data-sam-open", "WI-109");
  assert.ok(compact(row).includes("已手动结束"));
  assert.ok(compact(view).includes(zh["end.endedTitle"]) === false, "the list stays compact and does not show detail help");
  view = openRow(runtime, "WI-109");
  const text = compact(findAttr(view, "data-sam-panel"));
  assert.ok(text.includes("结束原因：用户手动结束"));
  assert.ok(text.includes(zh["end.endedTitle"]));
  assert.ok(text.includes(zh["end.endedHelp"]));
  assert.equal(findAttr(view, "data-sam-end", "WI-109"), undefined);
  assert.equal(findAttr(view, "data-sam-decision"), undefined);
  assert.equal(findAttr(view, "data-sam-review-form"), undefined);
}

{
  const requests = [];
  let settle;
  const runtime = makeHookRenderer({
    useProjection: () => dockState([working]),
    t,
    submitEnd(request) {
      requests.push(request);
      return new Promise((resolve) => { settle = resolve; });
    },
  });
  let view = runtime.render();
  assert.equal(findAttr(view, "data-sam-end", "WI-106"), undefined, "end stays out of the list");
  view = openRow(runtime, "WI-106");
  const button = findAttr(view, "data-sam-end", "WI-106");
  assert.ok(button, "a working detail exposes the manual end action");
  assert.equal(compact(button), "手动结束");
  assert.equal(button.props.disabled, false);
  assert.ok(findAttr(view, "data-sam-decision", "end"));

  const pendingPromise = button.props.onClick();
  view = runtime.render();
  assert.deepEqual(requests, [{ id: "WI-106", reason: "用户手动结束" }],
    "the UI sends the id and default reason, never a stale revision");
  assert.equal(findAttr(view, "data-sam-end", "WI-106").props.disabled, true);
  assert.equal(compact(findAttr(view, "data-sam-end", "WI-106")), "正在结束…");

  settle({ ok: true, text: "Manually ended WI-106 in the host." });
  await pendingPromise;
  view = runtime.render();
  assert.equal(findAttr(view, "data-sam-end", "WI-106"), undefined, "the ended item no longer offers the action");
  assert.equal(findAttr(view, "data-sam-panel").props["data-view"], "detail", "ending keeps the current detail readable");
  assert.equal(findAttr(view, "data-sam-panel").props["data-sam-detail"], "WI-106");
  assert.ok(compact(findAttr(view, "data-sam-panel")).includes("Manually ended WI-106 in the host."));
  const endedText = compact(findAttr(view, "data-sam-panel"));
  assert.ok(endedText.includes(zh["end.endedTitle"]));
  assert.ok(endedText.includes(zh["end.endedHelp"]));
  assert.equal(findAttr(view, "data-sam-decision"), undefined);
  findAttr(view, "data-sam-back").props.onClick();
  view = runtime.render();
  assert.deepEqual(findAllAttr(view, "data-sam-tab").map(compact), ["待处理 1", "已验收 0", "旧记录 0"]);
  const endedRow = findAttr(view, "data-sam-open", "WI-106");
  assert.ok(endedRow);
  assert.ok(compact(endedRow).includes("已手动结束"));
}

{
  const runtime = makeHookRenderer({
    useProjection: () => dockState([working]),
    t,
    submitEnd: async () => ({ ok: false, error: "Ledger is read-only" }),
  });
  let view = openRow(runtime, "WI-106");
  await findAttr(view, "data-sam-end", "WI-106").props.onClick();
  view = runtime.render();
  assert.equal(findAttr(view, "data-sam-panel").props["data-sam-detail"], "WI-106", "a failed end leaves the item active");
  assert.ok(compact(view).includes("结束失败：Ledger is read-only"));
  const retry = findAttr(view, "data-sam-end", "WI-106");
  assert.ok(retry);
  assert.equal(Boolean(retry.props.disabled), false, "failure releases the button for a retry");
  assert.equal(compact(retry), "手动结束");
}

{
  const runtime = makeHookRenderer({ useProjection: () => dockState([working]), t });
  let view = openRow(runtime, "WI-106");
  const button = findAttr(view, "data-sam-end", "WI-106");
  assert.equal(button.props.disabled, true, "without a host end seam the end action is disabled");
  assert.ok(compact(view).includes(zh["end.noHost"]));
  await button.props.onClick();
  view = runtime.render();
  assert.ok(compact(view).includes(zh["end.noHost"]));
  assert.equal(findAttr(view, "data-sam-panel").props["data-sam-detail"], "WI-106", "the item is never locally ended without a host acknowledgement");
  assert.ok(findAttr(view, "data-sam-end", "WI-106"));
}

{
  const runtime = makeHookRenderer({ useProjection: () => dockState([blocked]), t });
  let view = openRow(runtime, "WI-105");
  const button = findAttr(view, "data-sam-end", "WI-105");
  assert.ok(button, "blocked items also expose manual end");
  assert.ok(compact(view).includes("受阻原因：需要确认导出目录。"));
}
console.log("ok: manual end is available on active detail items, disables while busy, reconciles failures and keeps truth");

// ---------------------------------------------------------------------------
// Artifact buttons call the injected opener; results and failures stay on the
// clicked artifact row instead of replacing the panel header with a tip strip.
// ---------------------------------------------------------------------------

{
  const opened = [];
  let nextOpenResult = { ok: true, kind: "file", target: "dsh-resource://file/example" };
  const runtime = makeHookRenderer({
    useProjection: () => dockState([pending]),
    t,
    openArtifact: async (item, artifact) => {
      opened.push({ item, artifact });
      return nextOpenResult;
    },
  });
  let view = openRow(runtime, "WI-101");
  let buttons = findAllAttr(view, "data-sam-artifact");
  assert.equal(buttons.length, 2);
  await buttons[0].props.onClick();
  view = runtime.render();
  assert.equal(opened.length, 1);
  assert.equal(opened[0].item.id, "WI-101");
  assert.equal(opened[0].artifact.path, "docs/guide.md");
  assert.equal(findAttr(view, "data-sam-feedback"), undefined, "opening a preview never renders the panel-level tip");
  assert.equal(findAttr(view, "data-sam-artifact-row", "0").props["data-sam-artifact-state"], "opened");
  assert.equal(findAttr(view, "data-sam-artifact-row", "1").props["data-sam-artifact-state"], "idle",
    "only the clicked artifact row gets the success badge");
  const badge = findAttr(findAttr(view, "data-sam-artifact-row", "0"), "data-sam-artifact-badge", "opened");
  assert.ok(badge, "the opened row exposes its status badge");
  assert.equal(badge.props.role, "status");
  assert.ok(compact(badge).includes(t("artifact.opened")));
  assert.equal(findAttr(view, "data-sam-panel").props["data-sam-detail"], "WI-101", "opening an artifact keeps detail open");

  nextOpenResult = { ok: false, errorKey: "artifact.error.noCwd" };
  buttons = findAllAttr(view, "data-sam-artifact");
  await buttons[1].props.onClick();
  view = runtime.render();
  assert.equal(opened.length, 2);
  assert.equal(findAttr(view, "data-sam-feedback"), undefined, "a failed open also stays out of the panel-level tip");
  assert.equal(findAttr(view, "data-sam-artifact-row", "0").props["data-sam-artifact-state"], "opened",
    "the earlier success badge stays on its own row");
  const failureRow = findAttr(view, "data-sam-artifact-row", "1");
  assert.equal(failureRow.props["data-sam-artifact-state"], "error");
  const failure = findAttr(failureRow, "data-sam-artifact-feedback");
  assert.ok(failure, "a failed open shows its error under the same artifact row");
  assert.equal(failure.props.role, "alert");
  assert.ok(compact(failure).includes(t("artifact.error.noCwd")));
  assert.equal(findAttr(view, "data-sam-panel").props["data-sam-detail"], "WI-101");
}

{
  const runtime = makeHookRenderer({ useProjection: () => dockState([pending]), t });
  let view = openRow(runtime, "WI-101");
  const buttons = findAllAttr(view, "data-sam-artifact");
  assert.ok(buttons.length > 0);
  assert.ok(buttons.every((node) => node.props.disabled === true), "without an opener the artifact buttons are inert");
  assert.equal(findAttr(view, "data-sam-artifact-static", undefined), undefined,
    "non-openable artifacts never become fake buttons");
}
console.log("ok: artifact buttons call the host seam, keep the detail open, and surface row-local success/failure state");
// ---------------------------------------------------------------------------
// Pure address and target helpers mirror @deepseek-ai/dsh-util-workspace-path
// ---------------------------------------------------------------------------

assert.equal(
  client.fileAddressFor("session-A", "/work/demo", "docs/a b.md"),
  "dsh-resource://file/session/session-A//work/demo/docs/a%20b.md",
);
assert.equal(
  client.fileAddressFor("session-A", "/work/demo/", "./docs/guide.md"),
  "dsh-resource://file/session/session-A//work/demo/docs/guide.md",
);
assert.equal(
  client.fileAddressFor("session-A", "/work/demo", "/other/a.md"),
  "dsh-resource://file/session/session-A//other/a.md",
);
assert.equal(
  client.fileAddressFor("sid:1", "C:\\repo", "docs\\x.md"),
  "dsh-resource://file/session/sid:1/C:/repo/docs/x.md",
  "Windows paths use the host backslash merge, then normalize to address segments",
);
assert.equal(
  client.fileAddressFor("session-A", "/work/demo", "C:/abs/a.md"),
  "dsh-resource://file/session/session-A/C:/abs/a.md",
);

{
  const fileItem = makeItem({ sessionId: undefined, cwd: "/work/demo" });
  let target = client.artifactTarget(fileItem, fileItem.result.artifacts[0], "session-A");
  assert.equal(target.ok, true);
  assert.equal(target.kind, "file");
  assert.equal(target.target, "dsh-resource://file/session/session-A//work/demo/docs/guide.md");

  target = client.artifactTarget(fileItem, { kind: "url", url: "https://example.com/report" }, "session-A");
  assert.equal(target.ok, true);
  assert.equal(target.kind, "url");
  assert.equal(target.target, "https://example.com/report");

  target = client.artifactTarget({ ...fileItem, cwd: undefined }, { kind: "file", path: "docs/guide.md" }, "session-A");
  assert.equal(target.ok, false);
  assert.equal(target.errorKey, "artifact.error.noCwd");

  target = client.artifactTarget({ ...fileItem, sessionId: undefined }, { kind: "file", path: "/abs/a.md" }, "");
  assert.equal(target.ok, false);
  assert.equal(target.errorKey, "artifact.error.noSession");

  target = client.artifactTarget(fileItem, { kind: "url", url: "javascript:alert(1)" }, "session-A");
  assert.equal(target.ok, false);
  assert.equal(target.errorKey, "artifact.error.invalidUrl");

  target = client.artifactTarget(fileItem, { kind: "command", command: "npm test" }, "session-A");
  assert.equal(target.ok, false);
  assert.equal(target.errorKey, "artifact.error.unsupported");
}
console.log("ok: local address generation matches the host's file-address format");

// ---------------------------------------------------------------------------
// createArtifactOpener routes files to sidebarRight.openResource and URLs to the
// sidebar's Browser tab, falling back to window.open only when that tab is absent.
// ---------------------------------------------------------------------------

{
  const sidebarCalls = [];
  const sidebar = { async openResource(address) { sidebarCalls.push(address); } };
  const opener = client.createArtifactOpener({ getSidebarRight: () => sidebar, sessionId: "session-A" });
  const result = await opener(pending, pending.result.artifacts[0]);
  assert.deepEqual(result, {
    ok: true,
    kind: "file",
    target: "dsh-resource://file/session/session-A//work/demo/docs/guide.md",
  });
  assert.deepEqual(sidebarCalls, ["dsh-resource://file/session/session-A//work/demo/docs/guide.md"]);

  const urlCalls = [];
  const urlOpener = client.createArtifactOpener({
    getSidebarRight: () => sidebar,
    sessionId: "session-A",
    openUrl(url, target) { urlCalls.push([url, target]); return true; },
  });
  const urlResult = await urlOpener(pending, { kind: "url", url: "https://example.com/report" });
  assert.deepEqual(urlResult, { ok: true, kind: "url", target: "https://example.com/report" });
  assert.deepEqual(urlCalls, [["https://example.com/report", "_blank"]]);
  assert.equal(sidebarCalls.length, 1, "URLs never reuse the file-resource channel");

  const tabCalls = [];
  const tabSidebar = {
    async openResource(address) { sidebarCalls.push(address); },
    openTab(kind, options) { tabCalls.push([kind, options]); },
  };
  const tabOpenCalls = [];
  const tabOpener = client.createArtifactOpener({
    getSidebarRight: () => tabSidebar,
    canOpenUrlInSidebar: () => true,
    sessionId: "session-A",
    openUrl(...args) { tabOpenCalls.push(args); return true; },
  });
  const tabResult = await tabOpener(pending, { kind: "url", url: "https://example.com/report" });
  assert.deepEqual(tabResult, { ok: true, kind: "url", target: "https://example.com/report" });
  assert.deepEqual(tabCalls, [["browser", { params: { url: "https://example.com/report" } }]]);
  assert.deepEqual(tabOpenCalls, [], "a successful Browser-tab handoff must not also open a window");

  const blockedCalls = [];
  const blockedOpener = client.createArtifactOpener({
    getSidebarRight: () => tabSidebar,
    canOpenUrlInSidebar: () => false,
    sessionId: "session-A",
    openUrl(...args) { blockedCalls.push(args); return true; },
  });
  assert.equal((await blockedOpener(pending, { kind: "url", url: "https://example.com/report" })).ok, true);
  assert.equal(blockedCalls.length, 1, "without a registered Browser tab the window fallback still opens the URL");

  const throwingCalls = [];
  const throwingOpener = client.createArtifactOpener({
    getSidebarRight: () => ({
      openTab() { throw new Error("browser unavailable"); },
    }),
    canOpenUrlInSidebar: () => true,
    sessionId: "session-A",
    openUrl(...args) { throwingCalls.push(args); return true; },
  });
  assert.equal((await throwingOpener(pending, { kind: "url", url: "https://example.com/report" })).ok, true);
  assert.deepEqual(throwingCalls, [["https://example.com/report", "_blank"]]);

  const noSidebar = await client.createArtifactOpener({ getSidebarRight: () => null, sessionId: "session-A" })(pending, pending.result.artifacts[0]);
  assert.equal(noSidebar.ok, false);
  assert.equal(noSidebar.errorKey, "artifact.error.openFailed");

  const throwing = await client.createArtifactOpener({
    getSidebarRight: () => ({ async openResource() { throw new Error("sidebar unavailable"); } }),
    sessionId: "session-A",
  })(pending, pending.result.artifacts[0]);
  assert.equal(throwing.ok, false);
  assert.equal(throwing.errorKey, "artifact.error.openFailed");

  const invalid = await opener(pending, { kind: "url", url: "file:///etc/passwd" });
  assert.equal(invalid.ok, false);
  assert.equal(invalid.errorKey, "artifact.error.invalidUrl");
  assert.equal(sidebarCalls.length, 1);

  const closingSidebar = { async openResource() { throw new Error("closed"); } };
  const fallbackOpener = client.createArtifactOpener({
    getSidebarRight: () => closingSidebar,
    sessionId: "session-A",
    openUrl() { return false; },
  });
  const urlFailure = await fallbackOpener(pending, { kind: "url", url: "https://example.com/report" });
  assert.equal(urlFailure.ok, false);
  assert.equal(urlFailure.errorKey, "artifact.error.openFailed");
}
console.log("ok: artifacts open in the right sidebar (files and URLs), with a window fallback only for URLs");

// ---------------------------------------------------------------------------
// The command bridge keeps its parseable, revision-bound command contract
// ---------------------------------------------------------------------------

{
  const remoteCalls = [];
  const submit = client.createAcceptanceSubmitter(async (sessionId, line, attachments) => {
    remoteCalls.push({ sessionId, line, attachments });
    return { ok: true, value: { commandId: "cmd-88", result: { kind: "success", text: "Recorded." } } };
  }, "owner-A");
  const result = await submit({
    id: "WI-42",
    verdict: "accepted",
    basedOnRevision: 3,
    note: "Checked line one\nline two",
  });
  assert.deepEqual(result, { ok: true, commandId: "cmd-88", text: "Recorded." });
  assert.equal(remoteCalls.length, 1);
  assert.equal(remoteCalls[0].sessionId, "owner-A");
  assert.deepEqual(remoteCalls[0].attachments, []);
  assert.ok(remoteCalls[0].line.startsWith("/sam-review "));
  assert.deepEqual(
    parseAcceptanceInput(remoteCalls[0].line.slice("/sam-review ".length)),
    { id: "WI-42", verdict: "accepted", basedOnRevision: 3, note: "Checked line one\nline two" },
  );

  const noNote = await submit({ id: "WI-42", verdict: "accepted", basedOnRevision: 3 });
  assert.deepEqual(noNote, { ok: true, commandId: "cmd-88", text: "Recorded." });
  assert.equal(remoteCalls[1].line, "/sam-review WI-42 accepted 3");
  assert.deepEqual(parseAcceptanceInput(remoteCalls[1].line.slice("/sam-review ".length)), {
    id: "WI-42",
    verdict: "accepted",
    basedOnRevision: 3,
    note: "",
  });

  const refreshed = client.createAcceptanceSubmitter(async () => ({
    ok: true,
    value: {
      commandId: "cmd-89",
      result: { kind: "success", text: "Recorded.", sourceEventSeq: 1234 },
    },
  }), "owner-A");
  assert.deepEqual(
    await refreshed({ id: "WI-42", verdict: "accepted", basedOnRevision: 3, note: "" }),
    { ok: true, commandId: "cmd-89", text: "Recorded.", sourceEventSeq: 1234 },
    "the bridge forwards the host's authoritative projection refresh marker",
  );

  const unmarked = client.createAcceptanceSubmitter(async () => ({
    ok: true,
    value: {
      commandId: "cmd-90",
      result: { kind: "success", text: "Recorded.", sourceEventSeq: "1234" },
    },
  }), "owner-A");
  assert.deepEqual(
    await unmarked({ id: "WI-42", verdict: "accepted", basedOnRevision: 3, note: "" }),
    { ok: true, commandId: "cmd-90", text: "Recorded." },
    "an invalid marker is never forwarded as verified refresh evidence",
  );

  const handlerError = client.createAcceptanceSubmitter(async () => ({
    ok: true,
    value: { commandId: "cmd-79", result: { kind: "error", text: "Only done items can be accepted." } },
  }), "owner-A");
  const refused = await handlerError({ id: "WI-42", verdict: "accepted", basedOnRevision: 3, note: "n" });
  assert.equal(refused.ok, false);
  assert.ok(refused.error.includes("Only done items can be accepted."));

  const transport = client.createAcceptanceSubmitter(async () => ({
    ok: false,
    error: { code: "offline", message: "Host unavailable" },
  }), "owner-A");
  const unavailable = await transport({ id: "WI-42", verdict: "accepted", basedOnRevision: 3, note: "n" });
  assert.equal(unavailable.ok, false);
  assert.ok(unavailable.error.includes("Host unavailable"));

  const unknown = client.createAcceptanceSubmitter(async () => ({ ok: true, value: undefined }), "owner-A");
  const missing = await unknown({ id: "WI-42", verdict: "accepted", basedOnRevision: 3, note: "n" });
  assert.equal(missing.ok, false);
}
console.log("ok: the client bridge submits a parseable sam-review line and propagates remote failures");

// ---------------------------------------------------------------------------
// The manual end bridge mirrors the command seam without a revision argument
// ---------------------------------------------------------------------------

{
  const executed = [];
  let nextResponse = {
    ok: true,
    value: { commandId: "cmd-end-8", result: { kind: "success", text: "Manually ended WI-42." } },
  };
  const submitEnd = client.createEndSubmitter(async (...args) => {
    executed.push(args);
    return nextResponse;
  }, "owner-A");

  assert.deepEqual(await submitEnd({ id: "WI-42", reason: " No longer needed " }), {
    ok: true,
    commandId: "cmd-end-8",
    text: "Manually ended WI-42.",
  });
  assert.equal(executed[0][0], "owner-A");
  assert.equal(executed[0][1], "/sam-end WI-42 No longer needed");
  assert.deepEqual(executed[0][2], []);
  assert.deepEqual(parseEndInput(executed[0][1].slice("/sam-end ".length)), { id: "WI-42", reason: "No longer needed" });

  await submitEnd({ id: " WI-42 " });
  assert.equal(executed[1][1], "/sam-end WI-42", "the optional reason is omitted and ids are trimmed");

  const invalidId = await submitEnd({ id: "WI 42", reason: "Why" });
  assert.equal(invalidId.ok, false);
  assert.match(invalidId.error, /不能为空/);
  const invalidReason = await submitEnd({ id: "WI-42", reason: { text: "Why" } });
  assert.equal(invalidReason.ok, false);
  assert.match(invalidReason.error, /必须是字符串/);
  assert.equal(executed.length, 2, "invalid requests never reach the host command bridge");

  nextResponse = { ok: true, value: { commandId: "cmd-9", result: { kind: "error", text: "No such work item." } } };
  const refused = await submitEnd({ id: "WI-404" });
  assert.equal(refused.ok, false);
  assert.match(refused.error, /No such work item/);

  nextResponse = { ok: false, error: { code: "read-only", message: "Ledger is read-only" } };
  const unavailable = await submitEnd({ id: "WI-42" });
  assert.equal(unavailable.ok, false);
  assert.match(unavailable.error, /Ledger is read-only/);

  nextResponse = { ok: true, value: { result: { kind: "success", text: "Saved." } } };
  const noCommand = await submitEnd({ id: "WI-42" });
  assert.equal(noCommand.ok, false);
  assert.match(noCommand.error, /no commandId/);

  const thrown = client.createEndSubmitter(async () => { throw new Error("bridge closed"); }, "owner-A");
  const dropped = await thrown({ id: "WI-42" });
  assert.equal(dropped.ok, false);
  assert.match(dropped.error, /bridge closed/);
}
console.log("ok: the end bridge submits /sam-end without a revision, validates its input, and surfaces host errors");

// ---------------------------------------------------------------------------
// The rework bridge submits only the id; the recorded comment is read by host
// ---------------------------------------------------------------------------

{
  const executed = [];
  let nextResponse = {
    ok: true,
    value: { commandId: "cmd-rework-8", result: { kind: "success", text: "已创建关联返工单 WI-201（原单 WI-42），并把验收意见发给当前会话的 AI。" } },
  };
  const submitRework = client.createReworkSubmitter(async (...args) => {
    executed.push(args);
    return nextResponse;
  }, "owner-A");

  assert.deepEqual(await submitRework({ id: "WI-42" }), {
    ok: true,
    commandId: "cmd-rework-8",
    text: "已创建关联返工单 WI-201（原单 WI-42），并把验收意见发给当前会话的 AI。",
  });
  assert.equal(executed[0][0], "owner-A");
  assert.equal(executed[0][1], "/sam-rework WI-42");
  assert.deepEqual(executed[0][2], []);
  assert.deepEqual(parseReworkInput(executed[0][1].slice("/sam-rework ".length)), { id: "WI-42" });

  await submitRework({ id: " WI-42 " });
  assert.equal(executed[1][1], "/sam-rework WI-42", "ids are trimmed and no note is ever sent from the client");
  for (const bad of [{ id: "WI 42" }, { id: "" }, null]) {
    const invalid = await submitRework(bad);
    assert.equal(invalid.ok, false);
  }
  assert.equal(executed.length, 2, "invalid requests never reach the host command bridge");

  nextResponse = { ok: true, value: { commandId: "cmd-9", result: { kind: "error", text: "验收意见为空，无法按意见修改" } } };
  const refused = await submitRework({ id: "WI-42" });
  assert.equal(refused.ok, false);
  assert.match(refused.error, /验收意见为空/);

  nextResponse = { ok: false, error: { code: "offline", message: "Host unavailable" } };
  const unavailable = await submitRework({ id: "WI-42" });
  assert.equal(unavailable.ok, false);
  assert.match(unavailable.error, /Host unavailable/);

  nextResponse = { ok: true, value: { result: { kind: "success", text: "Saved." } } };
  const noCommand = await submitRework({ id: "WI-42" });
  assert.equal(noCommand.ok, false);
  assert.match(noCommand.error, /no commandId/);

  const thrown = client.createReworkSubmitter(async () => { throw new Error("bridge closed"); }, "owner-A");
  const dropped = await thrown({ id: "WI-42" });
  assert.equal(dropped.ok, false);
  assert.match(dropped.error, /bridge closed/);
}
console.log("ok: the rework bridge submits /sam-rework <id>, validates its input, and surfaces host errors");

// ---------------------------------------------------------------------------
// Receipt bridges: id-only lines, and sourceEventSeq survives only when the
// host really refreshed the projection (so the dock can wait for that truth).
// ---------------------------------------------------------------------------

for (const [label, factory, command] of [
  ["recheck", client.createRecheckSubmitter, RECHECK_COMMAND],
  ["void", client.createVoidSubmitter, VOID_COMMAND],
]) {
  const executed = [];
  let nextResponse = {
    ok: true,
    value: {
      commandId: "cmd-" + label + "-8",
      result: { kind: "success", sourceEventSeq: 81, text: "Recorded." },
    },
  };
  const submit = factory(async (...args) => {
    executed.push(args);
    return nextResponse;
  }, "owner-A");

  assert.deepEqual(await submit({ id: " WI-42 " }), {
    ok: true,
    commandId: "cmd-" + label + "-8",
    text: "Recorded.",
    sourceEventSeq: 81,
  });
  assert.equal(executed[0][0], "owner-A");
  assert.equal(executed[0][1], "/" + command + " WI-42");
  assert.deepEqual(executed[0][2], []);
  assert.deepEqual(parseReceiptIdInput(executed[0][1].slice(("/" + command + " ").length)), { id: "WI-42" });

  nextResponse = {
    ok: true,
    value: { commandId: "cmd-" + label + "-9", result: { kind: "success", text: "Saved." } },
  };
  const withoutRefresh = await submit({ id: "WI-43" });
  assert.equal(withoutRefresh.ok, true);
  assert.equal("sourceEventSeq" in withoutRefresh, false, "no refresh means no projection token");

  for (const bad of [{ id: "WI 42" }, { id: "" }, null]) {
    const invalid = await submit(bad);
    assert.equal(invalid.ok, false);
  }
  assert.equal(executed.length, 2, "invalid receipt ids never reach the host bridge");

  nextResponse = {
    ok: true,
    value: { commandId: "cmd-refused", result: { kind: "error", text: "No such work item." } },
  };
  const refused = await submit({ id: "WI-404" });
  assert.equal(refused.ok, false);
  assert.match(refused.error, /No such work item/);

  nextResponse = { ok: false, error: { code: "offline", message: "Host unavailable" } };
  const unavailable = await submit({ id: "WI-42" });
  assert.equal(unavailable.ok, false);
  assert.match(unavailable.error, /Host unavailable/);

  nextResponse = { ok: true, value: { result: { kind: "success", text: "Saved." } } };
  const noCommand = await submit({ id: "WI-42" });
  assert.equal(noCommand.ok, false);
  assert.match(noCommand.error, /no commandId/);

  const thrown = factory(async () => { throw new Error("bridge closed"); }, "owner-A");
  const dropped = await thrown({ id: "WI-42" });
  assert.equal(dropped.ok, false);
  assert.match(dropped.error, /bridge closed/);
}
console.log("ok: receipt bridges submit /sam-recheck and /sam-void id-only lines and only forward a real refresh token");

// ---------------------------------------------------------------------------
// apply(): optional sidebarRight injection, slot wiring, style installation
// ---------------------------------------------------------------------------

{
  assert.deepEqual(client.inject, ["slots", "locale", "remote", "remote.commands"]);
  const remoteCalls = [];
  const sidebarCalls = [];
  const effects = [];
  let slotName = null;
  let registration = null;
  let localeRegistration = null;
  const injected = [];
  const appended = [];
  const previousDocument = globalThis.document;
  globalThis.document = {
    createElement(tag) {
      return { tagName: tag.toUpperCase(), attributes: {}, textContent: "", remove() {} };
    },
    head: { appendChild(node) { appended.push(node); } },
  };
  try {
    const sidebar = { async openResource(address) { sidebarCalls.push(address); } };
    const ctx = {
      effect(effect, label) { effects.push(label); const dispose = effect(); return typeof dispose === "function" ? dispose : () => {}; },
      locale: { register(namespace, dictionary) { localeRegistration = { namespace, dictionary }; return () => {}; } },
      slots: {
        inject(name, setup) { slotName = name; setup(); },
        register(def, component) { registration = { def, component }; return () => {}; },
      },
      inject(dependencies, callback) {
        injected.push(dependencies);
        if (dependencies.includes("sidebarRight")) callback({ sidebarRight: sidebar });
        if (dependencies.includes("sidebarRightTabs")) callback({ sidebarRightTabs: { get: (kind) => kind === "browser" } });
      },
      remote: {
        commands: {
          async execute(...args) {
            remoteCalls.push(args);
            return { ok: true, value: { commandId: "cmd-77", result: { kind: "success", text: "Human acceptance recorded for WI-101." } } };
          },
        },
      },
    };
    client.apply(ctx);

    assert.equal(slotName, "conversation.input.dock");
    assert.ok(registration, "the slot registration was handed to slots.register");
    assert.equal(registration.def.name, "conversation.input.dock");
    assert.equal(registration.def.id, "sam-workitems");
    assert.equal(registration.def.locale, "superagent-mode");
    assert.equal(registration.component, client.SamWorkitemDock);
    assert.equal(localeRegistration.namespace, "superagent-mode");
    assert.equal(localeRegistration.dictionary, client.MESSAGES);
    assert.deepEqual(injected, [["sidebarRight"], ["sidebarRightTabs"]]);
    // S-19: the slot/inject string keys stay byte-identical to the frozen
    // constants (module-internal; asserted through apply/inject, no new export).
    assert.deepEqual(client.inject, ["slots", "locale", "remote", "remote.commands"],
      "S-19: top-level inject dependencies keep the exact host keys");
    assert.ok(effects.some((label) => String(label).includes("styles")), "apply installs the scoped stylesheet");
    assert.equal(appended.length, 1);
    assert.ok(appended[0].textContent.includes(".sam-panel"));
    assert.equal(appended[0].textContent.includes(":root"), false, "the extracted prototype CSS must not leak :root rules");

    const props = registration.def.inject("session-A");
    assert.equal(typeof props.submitAcceptance, "function");
    assert.equal(typeof props.submitEnd, "function");
    assert.equal(typeof props.submitRecheck, "function");
    assert.equal(typeof props.submitVoid, "function");
    assert.equal(typeof props.openArtifact, "function");

    const submitResult = await props.submitAcceptance({
      id: "WI-101", verdict: "accepted", basedOnRevision: 3, note: "ok",
    });
    assert.equal(submitResult.ok, true);
    assert.deepEqual(remoteCalls[0], ["session-A", "/sam-review WI-101 accepted 3 ok", []]);

    const endResult = await props.submitEnd({ id: "WI-101", reason: "No longer needed" });
    assert.equal(endResult.ok, true);
    assert.equal(endResult.commandId, "cmd-77");
    assert.deepEqual(remoteCalls[1], ["session-A", "/sam-end WI-101 No longer needed", []]);

    const recheckResult = await props.submitRecheck({ id: "WI-101" });
    assert.equal(recheckResult.ok, true);
    assert.deepEqual(remoteCalls[2], ["session-A", "/sam-recheck WI-101", []]);

    const voidResult = await props.submitVoid({ id: "WI-101" });
    assert.equal(voidResult.ok, true);
    assert.deepEqual(remoteCalls[3], ["session-A", "/sam-void WI-101", []]);

    const openResult = await props.openArtifact(pending, pending.result.artifacts[0]);
    assert.equal(openResult.ok, true);
    assert.deepEqual(sidebarCalls, ["dsh-resource://file/session/session-A//work/demo/docs/guide.md"]);

    // The slot inject prop is sufficient to mount a working component.
    const runtime = makeHookRenderer({ ...props, useProjection: () => dockState([pending]), t });
    const view = runtime.render();
    assert.ok(findAttr(view, "data-sam-panel"));
  } finally {
    if (previousDocument === undefined) delete globalThis.document;
    else globalThis.document = previousDocument;
  }
}
console.log("ok: apply wires the optional sidebar service and supplies props without making it a hard dependency");

// ---------------------------------------------------------------------------
// CSS scoping sanity checks
// ---------------------------------------------------------------------------

assert.equal(typeof client.STYLE_TEXT, "string");
assert.ok(client.STYLE_TEXT.includes(".sam-panel"));
  assert.equal(client.STYLE_TEXT.includes(".sam-panel .workitem"), false, "S-04: the dead prototype row styles are removed");
  assert.equal(/^\s*\.workitem\s*\{/m.test(client.STYLE_TEXT), false, "generic prototype selectors must be scoped under .sam-panel");
assert.ok(client.STYLE_TEXT.includes("@keyframes"), "the prototype entrance animation is retained");
assert.ok(client.STYLE_TEXT.includes("prefers-reduced-motion"));
assert.ok(client.STYLE_TEXT.includes("body[data-ds-dark-theme] .sam-panel"), "the host dark attribute selects the dark palette");
assert.equal([...client.STYLE_TEXT.matchAll(/--sam-(?!r-)[a-z0-9-]+:/g)].length, 140, "light and dark palettes declare the same 70 tokens");
assert.equal([...client.STYLE_TEXT.matchAll(/--sam-r-[a-z0-9-]+:/g)].length, 5, "five shared radius aliases are declared once on .sam-panel");
const declaredTokens = new Set([...client.STYLE_TEXT.matchAll(/(--sam-[a-z0-9-]+):/g)].map((match) => match[1]));
const referencedTokens = new Set([...client.STYLE_TEXT.matchAll(/var\((--sam-[a-z0-9-]+)/g)]
  .map((match) => match[1])
  .filter((token) => !token.startsWith("--sam-panel-")));
assert.deepEqual([...referencedTokens].filter((token) => !declaredTokens.has(token)), [],
  "every semantic CSS variable has a light value");
assert.ok(/\.sam-panel\.is-collapsed\s*\{[^}]*height:\s*var\(--sam-collapsed-height\)\s*!important/.test(client.STYLE_TEXT),
  "the collapsed state overrides manual and automatic heights");
const collapsedRule = client.STYLE_TEXT.match(/\.sam-panel\.is-collapsed\s*\{([^}]*)\}/);
assert.ok(collapsedRule, "the collapsed state has its own rule");
assert.ok(/margin-bottom:\s*0\s*;/.test(collapsedRule[1]),
  "the collapsed rule keeps the normal stack gap instead of pulling the dock over the composer");
assert.equal(/margin-bottom:\s*calc\(\s*-/.test(client.STYLE_TEXT), false,
  "no negative bottom margin overlaps the composer");
assert.match(client.MESSAGES.zh["panel.collapseHint"] || "", /保持底边位置不变/);
assert.match(client.MESSAGES.en["panel.collapseHint"] || "", /bottom edge/);
assert.ok(/\.sam-panel\.is-collapsed\s+\.sam-body,[\s\S]{0,120}?display:\s*none/.test(client.STYLE_TEXT),
  "the collapsed surface hides the body without unmounting its state");
  console.log("ok: prototype CSS is embedded and scoped under .sam-panel");

  // -------------------------------------------------------------------------
  // W1 remediation assertions (S-04 / S-08 / S-15 / S-16 / S-22)
  // -------------------------------------------------------------------------

  {
    // S-04: dead prototype renderers are no longer exported.
    for (const deadFn of ["renderDecision", "renderWorkitem", "chevronIcon", "rowNoteText"]) {
      assert.equal(typeof client[deadFn], "undefined", "S-04: dead renderer removed: " + deadFn);
    }
    // S-04: their dedicated styles are gone; the live surface stays.
    for (const deadSel of [".workitem-head", ".row-status", ".row-note", ".row-title", ".row-copy", ".detail-grid", ".eyebrow", ".chevron", ".btn-end"]) {
      assert.equal(client.STYLE_TEXT.includes(deadSel), false, "S-04: dead selector removed: " + deadSel);
    }
    assert.equal(/\.sam-panel \.decision\s*\{/.test(client.STYLE_TEXT), false, "S-04: the decision aside rule is removed");
    assert.ok(client.STYLE_TEXT.includes(".sam-panel .detail"), "S-04: the live details panel surface is retained");
    assert.ok(client.STYLE_TEXT.includes(".decision-result"), "S-04: the live decision-result summary is retained");
  }

  {
    // S-08: breakpoints are a single exported constant that JS and CSS both read.
    assert.deepEqual(client.BREAKPOINTS, { narrow: 700, medium: 760, compact: 620, small: 500, tiny: 360 });
    assert.ok(client.STYLE_TEXT.includes(`@media (max-width: ${client.BREAKPOINTS.medium}px)`), "S-08: STYLE_TEXT medium breakpoint tracks BREAKPOINTS");
    assert.ok(client.STYLE_TEXT.includes(`@media (max-width: ${client.BREAKPOINTS.compact}px)`), "S-08: STYLE_TEXT compact breakpoint tracks BREAKPOINTS");
    assert.ok(client.INBOX_STYLE.includes(`@media (max-width: ${client.BREAKPOINTS.narrow}px)`), "S-08: INBOX_STYLE narrow breakpoint tracks BREAKPOINTS");
    assert.ok(client.INBOX_STYLE.includes(`@media (max-width: ${client.BREAKPOINTS.small}px)`), "S-08: INBOX_STYLE small breakpoint tracks BREAKPOINTS");
    assert.ok(client.INBOX_STYLE.includes(`@media (max-width: ${client.BREAKPOINTS.tiny}px)`), "S-08: INBOX_STYLE tiny breakpoint tracks BREAKPOINTS");
  }

  {
    // S-15: locale resolution is deterministic; unknown locales fall back to zh.
    assert.equal(client.resolveLocale("en-US"), "en");
    assert.equal(client.resolveLocale("zh-CN"), "zh");
    assert.equal(client.resolveLocale("fr-FR"), "zh");
    assert.ok(["en", "zh"].includes(client.resolveLocale("")), "S-15: an empty locale resolves to a supported locale");
  }

  {
    // S-16: the sort key is parsed once and exported; ordering is unchanged.
    assert.equal(client.timestampKey("2026-12-15T05:00:00.000Z"), Date.parse("2026-12-15T05:00:00.000Z"));
    assert.equal(client.timestampKey(undefined), 0);
    assert.equal(client.timestampKey("garbage"), 0);
  }

  {
    // S-17: Intl date/time formatting follows the resolved locale. The
    // fallback chain (document.lang when no host locale is captured) yields
    // distinct, culture-correct zh vs en strings, and the clock stays 24-hour.
    const previousDocument = globalThis.document;
    const stamp = "2026-12-15T15:00:00.000Z";
    try {
      globalThis.document = { documentElement: { lang: "zh-CN" } };
      const zhDate = client.timeText(stamp);
      const zhClock = client.clockText(stamp);
      globalThis.document = { documentElement: { lang: "en" } };
      const enDate = client.timeText(stamp);
      const enClock = client.clockText(stamp);
      assert.notEqual(zhDate, enDate, "S-17: zh and en date formats differ through the fallback chain");
      assert.match(zhClock, /\d{2}:\d{2}/, "S-17: zh clock stays 24-hour");
      assert.match(enClock, /\d{2}:\d{2}/, "S-17: en clock stays 24-hour");
      assert.ok(!/[AP]M/i.test(enClock), "S-17: en clock avoids 12-hour AM/PM");
    } finally {
      globalThis.document = previousDocument;
    }
  }

  {
    // S-17: the host UI locale service (ctx.get("locale").getSnapshot().active)
    // outranks document.lang. After apply captures it, resolveLocale and the
    // date formatter follow the host language, not document.lang.
    const previousDocument = globalThis.document;
    const stamp = "2026-12-15T15:00:00.000Z";
    const minimalCtx = (localeService) => ({
      get(name) { return name === "locale" ? localeService : undefined; },
      effect() { return () => {}; },
      locale: { register() { return () => {}; } },
      slots: { inject() {}, register() { return () => {}; } },
      inject() {},
      remote: { commands: { execute: async () => ({ ok: true }) } },
    });
    try {
      globalThis.document = { documentElement: { lang: "en" } };
      const enDate = client.timeText(stamp);
      globalThis.document = { documentElement: { lang: "zh-CN" } };
      client.apply(minimalCtx({ getSnapshot: () => ({ active: "en" }) }));
      assert.equal(client.resolveLocale(), "en", "S-17: the host locale service drives resolveLocale");
      assert.equal(client.timeText(stamp), enDate, "S-17: host locale 'en' formats like document.lang 'en'");
      // Reset the host-locale capture so later tests keep the document/navigator
      // fallback: an apply whose snapshot has no `active` clears the slot.
      client.apply(minimalCtx({ getSnapshot: () => ({}) }));
    } finally {
      globalThis.document = previousDocument;
    }
  }

  {
    // S-22: forced-colors and increased-contrast support are present.
    assert.ok(client.INBOX_STYLE.includes("@media (forced-colors: active)"), "S-22: forced-colors palette is present");
    assert.ok(client.INBOX_STYLE.includes("@media (prefers-contrast: more)"), "S-22: increased-contrast focus is present");
  }

  {
    // S-05: derived data (sort + map + bucketing + second sort + find +
    // findIndex) is memoized by its real inputs. Typing a note changes only
    // `drafts`, so the factories must not re-run even though the component
    // re-renders; a real input change (new items) must recompute.
    let items = [pending, accepted];
    const runtime = makeHookRenderer(() => ({ useProjection: () => dockState(items), t }));
    let view = openRow(runtime, "WI-101");
    const note = findAttr(view, "data-sam-review-note", "WI-101");
    assert.ok(note, "the review detail exposes a note field for the S-05 probe");
    const before = runtime.memoRuns();

    note.props.onChange({ target: { value: "正在输入备注" } });
    view = runtime.render();
    assert.equal(findAttr(view, "data-sam-review-note", "WI-101").props.value, "正在输入备注", "the draft is recorded");
    assert.equal(runtime.memoRuns(), before, "S-05: typing a note must not recompute derived data");

    items = [pending, accepted, makeItem({
      id: "WI-200",
      title: "新增的一条",
      updatedAt: "2026-12-15T17:00:00.000Z",
    })];
    view = runtime.render();
    assert.ok(runtime.memoRuns() > before, "S-05: a real input change (new items) must recompute derived data");
    assert.ok(findAttr(view, "data-sam-panel"), "the panel stays mounted through the input change");
  }

  {
    // S-24: special-character ids stay byte-exact in the data attributes the
    // O(1) row index keys on. They must never be sanitized, and never be
    // interpolated into a CSS selector (the lookup reads the attribute value
    // verbatim as the Map key).
    const tricky = [
      makeItem({ id: 'WI 10/2 "quote" <tag> &', title: "带特殊字符" }),
      makeItem({ id: "WI\u0000ctrl\u0001", title: "控制字符" }),
    ];
    const runtime = makeHookRenderer({ useProjection: () => dockState(tricky), t });
    const view = runtime.render();
    const ids = findAllAttr(view, "data-sam-open").map((row) => row.props["data-sam-open"]);
    assert.equal(ids.length, 2, "S-24: two special-char rows render");
    assert.ok(ids.includes('WI 10/2 "quote" <tag> &'), "S-24: quotes/slashes/tags survive verbatim as the row index key");
    assert.ok(ids.includes("WI\u0000ctrl\u0001"), "S-24: control chars survive verbatim as the row index key");
    const workitemIds = findAllAttr(view, "data-sam-workitem").map((row) => row.props["data-sam-workitem"]);
    assert.ok(workitemIds.includes('WI 10/2 "quote" <tag> &') && workitemIds.includes("WI\u0000ctrl\u0001"),
      "S-24: data-sam-workitem mirrors the exact id");
  }

  {
    // S-25: rows carry no per-row click closure — one delegated handler on the
    // list section owns opening. With a stable projection (the host reuses the
    // same state object between unrelated re-renders) the render-count baseline
    // proves a row open recomputes only the two detail memos (openItem +
    // detailIndex), never the two list-derived memos (displayItems + buckets).
    const items = [pending, rejected];
    const runtime = makeHookRenderer({ useProjection: () => dockState(items), t });
    const view = runtime.render();
    const rows = findAllAttr(view, "data-sam-open");
    assert.ok(rows.length >= 2, "two active rows are rendered");
    assert.ok(rows.every((row) => row.props.onClick === undefined),
      "S-25: rows have no per-row onClick (delegated to the section)");
    const panel = findAttr(view, "data-sam-panel");
    assert.equal(typeof panel.props.onClick, "function",
      "S-25: the list section owns the single delegated opener");

    // Filter toggling changes only the `filter` state, which is an input to no
    // memo, so the derived-data factories must not re-run at all.
    const beforeFilter = runtime.memoRuns();
    const acceptedTab = findAllAttr(view, "data-sam-tab").find((tab) => tab.props["data-sam-tab"] === "accepted");
    acceptedTab.props.onClick();
    runtime.render();
    assert.equal(runtime.memoRuns(), beforeFilter,
      "S-25: a filter toggle recomputes no derived data");

    const before = runtime.memoRuns();
    panel.props.onClick({ target: { closest: () => ({ getAttribute: (key) => (key === "data-sam-open" ? "WI-101" : null) }) } });
    const detail = runtime.render();
    assert.equal(findAttr(detail, "data-sam-detail").props["data-sam-detail"], "WI-101",
      "S-25: the delegated opener opens the targeted row");
    assert.equal(runtime.memoRuns(), before + 2,
      "S-25: a row open recomputes only the two detail memos, not the list-derived memos");
  }

// ---------------------------------------------------------------------------
// S-12b: the client command construction is driven by the shared contract
// (lib/command-contract.js), inlined as a generated copy. The inlined region
// must be byte-identical to the generator output and behaviorally identical to
// the lib module, and the client bridges must emit the same bytes.
// ---------------------------------------------------------------------------

{
  // 1. The inlined region equals the generator output (single source of truth).
  const clientSource = readFileSync(new URL("../client.js", import.meta.url), "utf8");
  const lines = clientSource.split("\n");
  const beginIdx = lines.findIndex((line) => line.includes(CLIENT_MARKERS.begin));
  const endIdx = lines.findIndex((line) => line.includes(CLIENT_MARKERS.end));
  assert.ok(beginIdx !== -1 && endIdx !== -1 && endIdx > beginIdx, "client.js carries the command-contract marker pair");
  const inlined = lines.slice(beginIdx + 1, endIdx)
    .map((line) => (line.startsWith("    ") ? line.slice(4) : line))
    .join("\n").trimEnd() + "\n";
  assert.equal(inlined, renderClientContract(), "inlined client contract is byte-identical to the generator output");

  // 2. The generated copy is behaviorally identical to lib/command-contract.js.
  const copy = new Function(
    renderClientContract()
    + "\nreturn { ACCEPTANCE_COMMAND, END_COMMAND, REWORK_COMMAND, ACCEPTANCE_VERDICTS, COMMAND_CONTRACT, parseAcceptanceInput, formatAcceptanceInput, validateAcceptancePayload, parseEndInput, formatEndInput, validateEndPayload, parseReworkInput, formatReworkInput, validateReworkPayload };",
  )();
  assert.equal(copy.ACCEPTANCE_COMMAND, ACCEPTANCE_COMMAND);
  assert.equal(copy.END_COMMAND, END_COMMAND);
  assert.equal(copy.REWORK_COMMAND, REWORK_COMMAND);
  assert.deepEqual(copy.ACCEPTANCE_VERDICTS, ACCEPTANCE_VERDICTS);
  assert.deepEqual(copy.COMMAND_CONTRACT, COMMAND_CONTRACT);

  const reviews = [
    { id: "WI-42", verdict: "accepted", basedOnRevision: 3, note: "Checked line one\nline two" },
    { id: "WI-42", verdict: "rejected", basedOnRevision: 3 },
    { id: "WI-7", verdict: "accepted", basedOnRevision: 12, note: "" },
    { id: "WI-1", verdict: "accepted", basedOnRevision: 3, note: "  spaced  " },
  ];
  const ends = [
    { id: "WI-42", reason: " No longer needed " },
    { id: "WI-42" },
    { id: "WI-7", reason: "multi\nline  " },
  ];
  for (const review of reviews) {
    assert.equal(copy.formatAcceptanceInput(review), formatAcceptanceInput(review));
    assert.deepEqual(copy.parseAcceptanceInput(copy.formatAcceptanceInput(review)), parseAcceptanceInput(formatAcceptanceInput(review)));
    assert.deepEqual(copy.validateAcceptancePayload(review), validateAcceptancePayload(review));
  }
  for (const request of ends) {
    assert.equal(copy.formatEndInput(request), formatEndInput(request));
    assert.deepEqual(copy.parseEndInput(copy.formatEndInput(request)), parseEndInput(formatEndInput(request)));
    assert.deepEqual(copy.validateEndPayload(request), validateEndPayload(request));
  }
  for (const bad of [
    { verdict: "accepted", basedOnRevision: 1 },
    { id: "WI-1", basedOnRevision: 1 },
    { id: "WI-1", verdict: "maybe", basedOnRevision: 1 },
    { id: "WI-1", verdict: "accepted", basedOnRevision: -1 },
    { id: "WI-1", verdict: "accepted", basedOnRevision: 1, note: 42 },
  ]) {
    assert.throws(() => copy.validateAcceptancePayload(bad));
    assert.throws(() => validateAcceptancePayload(bad));
  }
  for (const bad of [{ reason: "x" }, { id: "WI-1", reason: 42 }]) {
    assert.throws(() => copy.validateEndPayload(bad));
    assert.throws(() => validateEndPayload(bad));
  }
  for (const request of [{ id: "WI-42" }, { id: " WI-7 " }]) {
    assert.equal(copy.formatReworkInput(request), formatReworkInput(request));
    assert.deepEqual(copy.parseReworkInput(copy.formatReworkInput(request)), parseReworkInput(formatReworkInput(request)));
    assert.deepEqual(copy.validateReworkPayload(request), validateReworkPayload(request));
  }
  for (const bad of [null, {}, { id: "" }, { id: 42 }, { id: "WI 1" }]) {
    assert.throws(() => copy.validateReworkPayload(bad));
    assert.throws(() => validateReworkPayload(bad));
  }

  // 3. The client bridges emit lines byte-identical to the contract format.
  let capturedAcceptance;
  const submit = client.createAcceptanceSubmitter(async (_sessionId, line) => {
    capturedAcceptance = line;
    return { ok: true, value: { commandId: "c1", result: { kind: "success", text: "ok" } } };
  }, "session-A");
  const acceptancePayload = { id: "WI-42", verdict: "accepted", basedOnRevision: 3, note: "hi there" };
  await submit(acceptancePayload);
  assert.equal(capturedAcceptance, "/" + ACCEPTANCE_COMMAND + " " + formatAcceptanceInput(acceptancePayload));

  let capturedEnd;
  const endSubmit = client.createEndSubmitter(async (_sessionId, line) => {
    capturedEnd = line;
    return { ok: true, value: { commandId: "c2", result: { kind: "success", text: "ok" } } };
  }, "session-A");
  const endPayload = { id: "WI-42", reason: "done now" };
  await endSubmit(endPayload);
  assert.equal(capturedEnd, "/" + END_COMMAND + " " + formatEndInput(endPayload));
}
console.log("ok: the client command construction is driven by the shared contract (byte-identical generated copy)");

// ---------------------------------------------------------------------------
// S-33: hook order contract. React requires every render to call the same
// hooks in the same order; a conditional hook (one that appears only in some
// renders) corrupts the host's hook list on the next update. The recorded
// sequence of hook calls — not just their count — must be identical between
// the first (list) and second (detail) render of a real state transition.
// ---------------------------------------------------------------------------

{
  const runtime = makeHookRenderer({ useProjection: () => dockState([pending, accepted]), t });
  runtime.render();
  const firstSequence = runtime.hookSequence();
  assert.ok(firstSequence.length > 0, "the first render records a hook sequence");
  assert.ok(firstSequence.includes("useState"), "the panel keeps its state hooks");
  assert.ok(firstSequence.includes("useMemo"), "the panel keeps its memoized derivations");

  // Opening a row is a real state transition (openId/detailTab), not a
  // projection change: it must run the exact same hook order.
  openRow(runtime, "WI-101");
  const secondSequence = runtime.hookSequence();
  assert.deepEqual(secondSequence, firstSequence,
    "S-33: list and detail renders call the same hooks in the same order");

  // A second, unrelated state change (typing a note) re-renders through the
  // same order too, so the contract holds beyond a single open/close pair.
  const note = findAttr(runtime.render(), "data-sam-review-note", "WI-101");
  assert.ok(note, "the detail view exposes the note field");
  note.props.onChange({ target: { value: "备注" } });
  runtime.render();
  assert.deepEqual(runtime.hookSequence(), firstSequence,
    "S-33: a draft-only state change keeps the hook order intact");
}
console.log("ok: S-33 — every render runs the same hook sequence (order contract)");

// S-33 self-check: a recorder with the same shape must catch a conditional
// hook, proving the assertion above is not vacuous.
{
  const log = [];
  const seen = [];
  let cursor = 0;
  const fakeUseState = (initial) => {
    const index = cursor++;
    log.push("useState");
    if (!(index in seen)) seen[index] = initial;
    return [seen[index], () => {}];
  };
  const render = (flag) => {
    cursor = 0;
    log.length = 0;
    fakeUseState("a");
    if (flag) fakeUseState("b");
    fakeUseState("c");
    return log.slice();
  };
  assert.deepEqual(render(true), ["useState", "useState", "useState"]);
  assert.deepEqual(render(false), ["useState", "useState"]);
  assert.notDeepEqual(render(true), render(false),
    "S-33 self-check: a conditional hook changes the recorded sequence and would fail the contract");
}

// ---------------------------------------------------------------------------
// Rework: rejection only records; an independent button creates the linked
// item and history links both directions without touching the review record.
// ---------------------------------------------------------------------------

{
  const noNote = makeItem({
    id: "WI-109",
    title: "没有意见的退回",
    verification: { state: "rejected" },
    acceptance: {
      verdict: "rejected", byType: "user", by: "local-user",
      basedOnRevision: 3, note: "", at: "2026-12-15T16:06:00.000Z",
    },
  });
  let calls = 0;
  let runtime = makeHookRenderer({
    useProjection: () => dockState([noNote]),
    t,
    submitRework: async () => { calls += 1; return { ok: true, commandId: "cmd-no", text: "should not run" }; },
  });
  let view = openRow(runtime, "WI-109");
  let button = findAttr(view, "data-sam-rework", "WI-109");
  assert.ok(button, "a rejected item with no comment still shows the rework control");
  assert.equal(button.props.disabled, true, "rework without a comment cannot invite the AI");
  assert.ok(compact(view).includes(zh["rework.needNote"]));
  assert.ok(compact(view).includes("没有意见的退回"), "the rejected record stays readable above the disabled action");
  assert.equal(calls, 0);

  runtime = makeHookRenderer({ useProjection: () => dockState([rejected]), t });
  view = openRow(runtime, "WI-103");
  button = findAttr(view, "data-sam-rework", "WI-103");
  assert.ok(button);
  assert.equal(button.props.disabled, true, "no host rework seam disables the action");
  assert.ok(compact(view).includes(zh["rework.noHost"]));

  // Rejection's own form is still there; the rework button is a separate control.
  assert.ok(findAttr(view, "data-sam-decision", "review"));
  assert.equal(findAttr(view, "data-sam-review-verdict", "rejected") !== undefined, true);
}

{
  let state = dockState([rejected]);
  const calls = [];
  let resolveSubmit;
  const runtime = makeHookRenderer({
    useProjection: () => state,
    t,
    submitRework(request) {
      calls.push(request);
      return new Promise((resolve) => { resolveSubmit = resolve; });
    },
  });
  let view = openRow(runtime, "WI-103");
  const button = findAttr(view, "data-sam-rework", "WI-103");
  assert.ok(button, "the independent rework button appears on a rejected item");
  assert.equal(button.props.disabled, false);
  assert.equal(compact(button), zh["rework.button"]);
  assert.ok(compact(view).includes(zh["rework.help"]));
  assert.equal(findAttr(view, "data-sam-acceptance-record", "rejected") !== undefined, true);

  const promise = button.props.onClick();
  view = runtime.render();
  assert.equal(findAttr(view, "data-sam-rework", "WI-103").props.disabled, true);
  assert.ok(compact(view).includes(zh["rework.working"]));
  assert.deepEqual(calls, [{ id: "WI-103" }], "only the id reaches the client bridge; the host reads the recorded note");

  const hostText = "已创建关联返工单 WI-201（原单 WI-103），并把验收意见发给当前会话的 AI。命令 cmd-rw-1。";
  resolveSubmit({ ok: true, commandId: "cmd-rw-1", text: hostText });
  await promise;
  view = runtime.render();
  assert.ok(compact(findAttr(view, "data-sam-feedback")).includes(hostText));
  assert.equal(findAttr(view, "data-sam-feedback").props.role, "status");
  assert.equal(findAttr(view, "data-sam-rework", "WI-103").props.disabled, true,
    "until the projection catches up the button stays disabled instead of inviting a second request");
  assert.ok(compact(view).includes(zh["rework.pending"]));

  // The host publishes both items: the source gains reworkIds and the child
  // carries reworkOf. A late projection replaces the pending button with a link.
  const child = makeItem({
    id: "WI-201",
    title: "返工：退回修改的工单",
    status: "open",
    revision: 1,
    updatedAt: "2026-12-15T16:20:00.000Z",
    acceptance: null,
    verification: { state: "unverified" },
    result: null,
    progress: [],
    reworkOf: {
      id: "WI-103", revision: 3,
      acceptanceAt: rejected.acceptance.at,
      note: "引用需要更新",
    },
  });
  state = dockState([{ ...rejected, reworkIds: ["WI-201"] }, child]);
  view = runtime.render();
  assert.equal(findAttr(view, "data-sam-rework", "WI-103"), undefined, "the linked item replaces the create button for this rejection");
  assert.ok(findAttr(view, "data-sam-rework-link", "WI-201"), "the source detail links to its rework item");
  assert.ok(compact(findAttr(view, "data-sam-rework-relations")).includes("返工 · 1"));
  assert.ok(compact(findAttr(view, "data-sam-rework-relations")).includes("基于修订 3"));
  findAttr(view, "data-sam-back").props.onClick();
  view = runtime.render();
  assert.ok(compact(findAttr(view, "data-sam-open", "WI-103")).includes("关联返工 1 张"), "the source row mentions its linked rework");
  view = openRow(runtime, "WI-103");

  findAttr(view, "data-sam-rework-link", "WI-201").props.onClick();
  view = runtime.render();
  assert.equal(findAttr(view, "data-sam-panel").props["data-sam-detail"], "WI-201");
  assert.ok(findAttr(view, "data-sam-rework-source-open", "WI-103"), "the rework detail links back to the source");
  assert.ok(compact(findAttr(view, "data-sam-rework-relations")).includes("引用需要更新"), "the source review comment remains visible on the rework");
  assert.ok(compact(findAttr(view, "data-sam-rework-relations")).includes("基于修订 3"));
  findAttr(view, "data-sam-rework-source-open", "WI-103").props.onClick();
  view = runtime.render();
  assert.equal(findAttr(view, "data-sam-panel").props["data-sam-detail"], "WI-103");
  assert.equal(findAttr(view, "data-sam-acceptance-record", "rejected") !== undefined, true, "the source acceptance remains a rejection");
}
console.log("ok: rejection shows an independent rework button; the linked item and history appear only after the projection updates");

// ---------------------------------------------------------------------------
// R1 receipt: older acceptances have no snapshot, current ones show scope and
// raw details. Recheck/void stay busy until the authoritative projection lands.
// ---------------------------------------------------------------------------

{
  const state = dockState([accepted, receiptAccepted]);
  const runtime = makeHookRenderer({
    useProjection: () => state,
    t,
    submitRecheck: async () => ({ ok: false }),
    submitVoid: async () => ({ ok: false }),
  });
  let view = runtime.render();
  findAttr(view, "data-sam-tab", "accepted").props.onClick();
  view = runtime.render();
  view = openRow(runtime, "WI-102");
  let receipt = findAttr(view, "data-sam-receipt");
  assert.ok(receipt, "an accepted item always shows the receipt area");
  assert.equal(receipt.props["data-sam-receipt-state"], "legacy");
  assert.ok(compact(receipt).includes(zh["receipt.old"]), "a pre-receipt acceptance says it cannot be rechecked");
  assert.equal(findAttr(receipt, "data-sam-receipt-recheck"), undefined, "legacy acceptances never get a recheck button");
  assert.ok(findAttr(receipt, "data-sam-receipt-void", "WI-102"), "a legacy acceptance can still be voided");
  findAttr(view, "data-sam-back").props.onClick();
  view = runtime.render();
  view = openRow(runtime, "WI-110");
  receipt = findAttr(view, "data-sam-receipt");
  assert.equal(receipt.props["data-sam-receipt-state"], "captured");
  assert.equal(receipt.props["data-sam-receipt-id"], "RCPT-101");
  assert.equal(receipt.props["data-sam-receipt-busy"], "false");
  const summary = compact(receipt);
  assert.ok(summary.includes(fill("receipt.snapshotSummary", {
    bound: "1", unverifiable: "1", skipped: "1", total: "3",
  })), "the receipt states its exact evidence scope");
  assert.ok(summary.includes(fill("receipt.captured", { time: client.timeText("2026-12-15T16:00:00.000Z") })));
  assert.ok(summary.includes(zh["receipt.noCheck"]), "a receipt without a recheck asks for an explicit one");
  assert.equal(findAttr(receipt, "data-sam-receipt-last-check"), undefined);
  assert.equal(findAttr(view, "data-sam-receipt-recheck", "WI-110").props.disabled, false);
  assert.equal(findAttr(view, "data-sam-receipt-void", "WI-110").props.disabled, false);
  const raw = findAttr(receipt, "data-sam-receipt-raw");
  assert.ok(raw, "raw receipt JSON is available on demand");
  assert.ok(String(raw.props.children).includes('"checks_not_rerun"'));
  assert.ok(String(raw.props.children).includes('"symlink"') === false);
}
console.log("ok: receipt detail states scope, legacy limit and raw snapshot; both actions are exposed only where valid");

{
  const clock = installFakeClock();
  try {
    let state = dockState([receiptAccepted]);
    const calls = [];
    let resolveCommand;
    const submitRecheck = (request) => {
      calls.push(request);
      return new Promise((resolve) => { resolveCommand = resolve; });
    };
    const runtime = makeHookRenderer({
      useProjection: () => state,
      t,
      submitRecheck,
      submitVoid: async () => ({ ok: false }),
    });
    let view = runtime.render();
    findAttr(view, "data-sam-tab", "accepted").props.onClick();
    view = runtime.render();
    view = openRow(runtime, "WI-110");

    const click = findAttr(view, "data-sam-receipt-recheck", "WI-110").props.onClick();
    assert.deepEqual(calls, [{ id: "WI-110" }], "recheck sends the id and nothing else");
    view = runtime.render();
    let receipt = findAttr(view, "data-sam-receipt");
    assert.equal(receipt.props["data-sam-receipt-busy"], "recheck");
    assert.equal(findAttr(view, "data-sam-receipt-recheck", "WI-110").props.disabled, true);
    assert.equal(findAttr(view, "data-sam-receipt-recheck", "WI-110").props["aria-busy"], "true");
    assert.ok(compact(findAttr(view, "data-sam-receipt-recheck", "WI-110")).includes(zh["receipt.recheckWorking"]));
    assert.equal(findAttr(view, "data-sam-receipt-last-check"), undefined, "submission does not fabricate a check result");

    resolveCommand({ ok: true, commandId: "cmd-recheck-110", text: "已复核", sourceEventSeq: 91 });
    await click;
    view = runtime.render();
    receipt = findAttr(view, "data-sam-receipt");
    assert.equal(receipt.props["data-sam-receipt-busy"], "recheck",
      "an acknowledged command stays busy until its projection arrives");
    assert.equal(receipt.props["data-sam-receipt-state"], "captured");
    assert.equal(findAttr(view, "data-sam-receipt-last-check"), undefined);
    assert.equal(findAttr(view, "data-sam-receipt-void", "WI-110").props.disabled, true);

    const checked = {
      ...receiptAccepted,
      acceptance: {
        ...receiptAccepted.acceptance,
        receipt: {
          ...receiptAccepted.acceptance.receipt,
          lastCheck: {
            commandId: "cmd-recheck-110",
            at: "2026-12-15T16:30:00.000Z",
            byType: "user",
            by: "local-user",
            outcome: "changed",
            counts: { tracked: 1, same: 0, changed: 1, missing: 0, unstable: 0, unavailable: 0 },
            files: [{ index: 0, ref: "docs/guide.md", status: "changed",
              expectedSha256: "b".repeat(64), sha256: "c".repeat(64), bytes: 129 }],
          },
        },
      },
    };
    state = dockState([checked]);
    view = runtime.render();
    view = runtime.render();
    receipt = findAttr(view, "data-sam-receipt");
    assert.equal(receipt.props["data-sam-receipt-busy"], "false", "the matching projection releases the busy state");
    assert.equal(receipt.props["data-sam-receipt-state"], "changed");
    const last = findAttr(receipt, "data-sam-receipt-last-check", "changed");
    assert.ok(last, "the latest explicit check outcome is visible");
    assert.ok(compact(last).includes(zh["receipt.outcome.changed"]));
    assert.ok(compact(last).includes("一致 0/1 · 变更 1"));
    assert.equal(findAttr(view, "data-sam-receipt-recheck", "WI-110").props.disabled, false);
    assert.equal(findAttr(view, "data-sam-receipt-void", "WI-110").props.disabled, false);
    assert.ok(compact(findAttr(view, "data-sam-feedback")).includes("已复核"));
  } finally {
    clock.restore();
  }
}
console.log("ok: recheck stays busy until its own projection, then shows the new check without touching the snapshot");

{
  const clock = installFakeClock();
  try {
    let state = dockState([receiptAccepted]);
    const calls = [];
    let resolveCommand;
    const submitVoid = (request) => {
      calls.push(request);
      return new Promise((resolve) => { resolveCommand = resolve; });
    };
    const runtime = makeHookRenderer({
      useProjection: () => state,
      t,
      submitVoid,
      submitRecheck: () => { throw new Error("recheck must not run while confirming void"); },
    });
    let view = runtime.render();
    findAttr(view, "data-sam-tab", "accepted").props.onClick();
    view = runtime.render();
    view = openRow(runtime, "WI-110");
    const before = findAttr(view, "data-sam-acceptance-record");
    assert.equal(before.props["data-sam-acceptance-record"], "accepted");

    findAttr(view, "data-sam-receipt-void", "WI-110").props.onClick();
    view = runtime.render();
    assert.equal(calls.length, 0, "the first click only asks for confirmation");
    assert.ok(findAttr(view, "data-sam-receipt-void-confirm-box"));
    assert.ok(compact(findAttr(view, "data-sam-receipt-void-confirm-box")).includes(zh["receipt.voidConfirm"]));
    assert.equal(findAttr(view, "data-sam-receipt-void", "WI-110"), undefined);
    assert.equal(findAttr(view, "data-sam-receipt-recheck", "WI-110").props.disabled, true,
      "recheck cannot compete with an open void confirmation");
    findAttr(view, "data-sam-receipt-void-cancel", "WI-110").props.onClick();
    view = runtime.render();
    assert.equal(calls.length, 0);
    assert.equal(findAttr(view, "data-sam-receipt-void-confirm-box"), undefined);
    assert.ok(findAttr(view, "data-sam-receipt-void", "WI-110"));
    assert.equal(findAttr(view, "data-sam-receipt-recheck", "WI-110").props.disabled, false);

    findAttr(view, "data-sam-receipt-void", "WI-110").props.onClick();
    view = runtime.render();
    const confirm = findAttr(view, "data-sam-receipt-void-confirm", "WI-110").props.onClick();
    assert.deepEqual(calls, [{ id: "WI-110" }]);
    view = runtime.render();
    let receipt = findAttr(view, "data-sam-receipt");
    assert.equal(receipt.props["data-sam-receipt-busy"], "void");
    assert.equal(receipt.props["data-sam-receipt-state"], "captured");
    assert.equal(findAttr(view, "data-sam-acceptance-record").props["data-sam-acceptance-record"], "accepted",
      "void is never applied optimistically");
    assert.equal(findAttr(view, "data-sam-receipt-confirm-box"), undefined);
    const voidBusyButton = findAttr(view, "data-sam-receipt-void", "WI-110");
    assert.ok(voidBusyButton);
    assert.equal(compact(voidBusyButton), zh["receipt.voidWorking"]);
    assert.equal(voidBusyButton.props["aria-busy"], "true");
    assert.equal(voidBusyButton.props.disabled, true);

    resolveCommand({ ok: true, commandId: "cmd-void-110", text: "已作废", sourceEventSeq: 92 });
    await confirm;
    view = runtime.render();
    receipt = findAttr(view, "data-sam-receipt");
    assert.equal(receipt.props["data-sam-receipt-busy"], "void", "still waiting for the void projection");
    assert.equal(receipt.props["data-sam-receipt-state"], "captured");
    assert.equal(compact(findAttr(view, "data-sam-receipt-void", "WI-110")), zh["receipt.voidWorking"]);

    const voidedAcceptance = {
      ...receiptAccepted.acceptance,
      voided: {
        at: "2026-12-15T16:40:00.000Z",
        byType: "user",
        by: "local-user",
        commandId: "cmd-void-110",
        note: "需要重新取证",
      },
    };
    state = dockState([{ ...receiptAccepted, verification: { state: "unverified" }, acceptance: voidedAcceptance }]);
    view = runtime.render();
    view = runtime.render();
    receipt = findAttr(view, "data-sam-receipt");
    assert.equal(receipt.props["data-sam-receipt-busy"], "false");
    assert.equal(receipt.props["data-sam-receipt-state"], "voided");
    assert.equal(findAttr(view, "data-sam-acceptance-record").props["data-sam-acceptance-record"], "voided");
    assert.ok(compact(receipt).includes(fill("receipt.voidNote", { note: "需要重新取证" })));
    assert.ok(compact(receipt).includes(zh["receipt.voidedHint"]));
    assert.equal(findAttr(receipt, "data-sam-receipt-recheck"), undefined, "a voided receipt cannot be rechecked");
    assert.equal(findAttr(receipt, "data-sam-receipt-void"), undefined, "a voided receipt cannot be voided again");
    assert.equal(findAttr(receipt, "data-sam-receipt-void-confirm"), undefined);
    assert.ok(findAttr(view, "data-sam-review-form"), "void returns the item to review while keeping done");
    assert.ok(compact(findAttr(view, "data-sam-feedback")).includes("已作废"));
  } finally {
    clock.restore();
  }
}
console.log("ok: void requires confirmation, never mutates locally, and the void projection restores review while keeping the audit record");

console.log("\nclient checks passed");
