/**
 * Dependency-free client contract tests for the SAM work-item dock.
 *
 * No DOM is required: the Real component function runs against a tiny
 * deterministic hooks runtime, and every action is driven through the props
 * the host slot gives it. Network and DSH sidebar services are seams here;
 * their real implementations live in apply()/createArtifactOpener().
 */
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import { parseAcceptanceInput } from "../core/acceptance-command.js";
import { parseEndInput } from "../core/end-command.js";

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
  React.useState = (initial) => {
    const index = cursor++;
    if (!(index in values)) values[index] = typeof initial === "function" ? initial() : initial;
    return [values[index], (update) => {
      values[index] = typeof update === "function" ? update(values[index]) : update;
    }];
  };
  return {
    render() {
      cursor = 0;
      const resolved = typeof props === "function" ? props() : props;
      const tree = client.SamWorkitemDock(resolved);
      // A branch that skips hooks renders fine once and then corrupts the
      // host's hook list on the next projection update (the 0 -> 1 path).
      if (expectedHooks === null) expectedHooks = cursor;
      else assert.equal(cursor, expectedHooks, "every render must call the same number of hooks");
      return tree;
    },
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
const stale = makeItem({
  id: "WI-108",
  title: "验收后又有改动",
  updatedAt: "2026-12-15T16:10:00.000Z",
  verification: { state: "stale-acceptance" },
  acceptance: {
    verdict: "accepted",
    byType: "user",
    by: "local-user",
    basedOnRevision: 2,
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

// ---------------------------------------------------------------------------
// Pure status and ordering contract
// ---------------------------------------------------------------------------

assert.equal(client.workitemBucket(pending), "review");
assert.equal(client.workitemBucket(stale), "review", "stale acceptance must never count as accepted");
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
// Grouping and count rendering: accepted, legacy and active never mix
// ---------------------------------------------------------------------------

{
  const state = dockState([pending, stale, rejected, legacy, blocked, working, failed, accepted]);
  const runtime = makeHookRenderer({ useProjection: () => state, t });
  const view = runtime.render();
  assert.ok(findAttr(view, "data-sam-panel"), "the panel has a stable scoped root");

  const active = findAttr(view, "data-sam-group", "active");
  const legacyGroup = findAttr(view, "data-sam-group", "legacy");
  const acceptedGroup = findAttr(view, "data-sam-group", "accepted");
  assert.ok(active && legacyGroup && acceptedGroup, "active, legacy and accepted groups each have their own container");

  const ids = (group) => findAllAttr(group, "data-sam-workitem").map((node) => String(node.props["data-sam-workitem"]));
  assert.deepEqual(ids(active).sort(), ["WI-101", "WI-103", "WI-105", "WI-106", "WI-107", "WI-108"].sort());
  assert.deepEqual(ids(legacyGroup), ["WI-104"]);
  assert.deepEqual(ids(acceptedGroup), ["WI-102"]);
  assert.equal(legacyGroup.props.open, false, "legacy records start collapsed");
  assert.equal(acceptedGroup.props.open, false, "accepted records start collapsed");

  const count = (key) => compact(findAttr(view, "data-sam-count", key));
  assert.equal(count("review"), "2 待人工验收");
  assert.equal(count("rejected"), "1 已退回");
  assert.equal(count("blocked"), "1 受阻");
  assert.equal(count("failed"), "1 失败");
  assert.equal(count("working"), "1 进行中");
  assert.equal(count("legacy"), "1 旧记录不可验收");
  assert.equal(count("accepted"), "1 验收通过");

  const pendingRow = findAttr(view, "data-sam-workitem", "WI-101");
  const staleRow = findAttr(view, "data-sam-workitem", "WI-108");
  assert.ok(compact(pendingRow).includes("待人工验收"));
  assert.ok(compact(staleRow).includes("需复验"), "a stale acceptance is explicitly labelled as needing re-review");
  assert.ok(compact(findAttr(view, "data-sam-workitem", "WI-103")).includes("已退回"));
  assert.ok(compact(findAttr(view, "data-sam-workitem", "WI-105")).includes("受阻"));
  assert.ok(compact(findAttr(view, "data-sam-workitem", "WI-107")).includes("失败"));
  assert.ok(compact(findAttr(view, "data-sam-workitem", "WI-106")).includes("进行中"));
  assert.ok(compact(legacyGroup).includes("旧记录不可验收"));
  assert.ok(compact(acceptedGroup).includes("验收通过"));
  assert.ok(compact(legacyGroup).includes("旧记录不可验收"));
  assert.ok(findAttr(legacyGroup, "data-sam-toggle", "WI-104").props.className.includes("is-compact"),
    "legacy record rows use the compact 34px style");
  assert.ok(findAttr(acceptedGroup, "data-sam-toggle", "WI-102").props.className.includes("is-compact"),
    "accepted record rows use the compact 34px style");
  assert.ok(!compact(acceptedGroup).includes("说明一致"), "accepted notes stay out of the collapsed 34px row");
  assert.equal(findAttr(legacyGroup, "data-sam-review-start"), undefined,
    "collapsed legacy rows expose no review action even in the rendered tree");
  assert.equal(findAttr(legacyGroup, "data-sam-review-verdict"), undefined);

  const runtime2 = makeHookRenderer({ useProjection: () => state, t });
  let legacyView = runtime2.render();
  const legacyGroupNode = findAttr(legacyView, "data-sam-group", "legacy");
  let prevented = false;
  legacyGroupNode.props.onClick({
    preventDefault() { prevented = true; },
    target: { closest: () => null },
  });
  assert.equal(prevented, false, "a click inside the archived content must not be hijacked as a summary toggle");
  assert.equal(findAttr(runtime2.render(), "data-sam-group", "legacy").props.open, false);
  legacyGroupNode.props.onClick({
    preventDefault() { prevented = true; },
    target: { closest: (selector) => selector === "summary" ? {} : null },
  });
  assert.equal(prevented, true);
  legacyView = runtime2.render();
  const openedLegacy = findAttr(legacyView, "data-sam-group", "legacy");
  assert.equal(openedLegacy.props.open, true);
  assert.equal(findAttr(openedLegacy, "data-sam-evidence"), undefined,
    "evidence detail stays out of a collapsed row even after its group opens");
  assert.equal(findAttr(openedLegacy, "data-sam-review-start"), undefined, "opened legacy records still cannot be accepted");
  assert.equal(findAttr(openedLegacy, "data-sam-review-verdict"), undefined);
  const legacyToggle = findAttr(legacyView, "data-sam-toggle", "WI-104");
  assert.ok(legacyToggle);
  legacyToggle.props.onClick();
  legacyView = runtime2.render();
  const openedLegacyItem = findAttr(legacyView, "data-sam-workitem", "WI-104");
  assert.ok(compact(openedLegacyItem).includes("旧记录不可验收"), "legacy status stays visible in the expanded record");
  assert.ok(compact(openedLegacyItem).includes("尚无证据快照"),
    "an expanded legacy record without host evidence gets the explicit no-snapshot badge");
  assert.equal(findAttr(openedLegacyItem, "data-sam-evidence", "empty") !== undefined, true,
    "the legacy evidence section is marked as empty for UI audits");
  assert.equal(findAttr(openedLegacyItem, "data-sam-evidence-note"), undefined,
    "an empty snapshot never claims that host-checked evidence exists");
  assert.equal(findAttr(legacyView, "data-sam-toggle", "WI-104").props["aria-expanded"], true);

  const runtime3 = makeHookRenderer({ useProjection: () => state, t });
  let acceptedView = runtime3.render();
  findAttr(acceptedView, "data-sam-group", "accepted").props.onClick({
    preventDefault() {},
    target: { closest: () => ({}) },
  });
  acceptedView = runtime3.render();
  findAttr(acceptedView, "data-sam-toggle", "WI-102").props.onClick();
  acceptedView = runtime3.render();
  const openedAccepted = findAttr(acceptedView, "data-sam-workitem", "WI-102");
  assert.ok(compact(openedAccepted).includes("说明一致"), "accepted note appears in the expanded detail");
  assert.ok(compact(openedAccepted).includes("执行者自报"), "the expanded accepted record keeps host verification evidence");
  assert.equal(findAttr(openedAccepted, "data-sam-review-start"), undefined, "accepted records cannot be re-opened for review");
}
console.log("ok: review, rejected, legacy and accepted groups render separately with truthful counts");

// ---------------------------------------------------------------------------
// Collapse: one-line state is explicit, accessible, and remembered per browser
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
    const collapse = findAttr(view, "data-sam-panel-collapse");
    assert.equal(expanded.props.className, "sam-panel");
    assert.equal(expanded.props["data-sam-collapsed"], "false");
    assert.equal(collapse.type, "button");
    assert.equal(collapse.props.type, "button");
    assert.equal(collapse.props["aria-expanded"], "true");
    assert.equal(collapse.props["aria-controls"], "sam-panel-body");
    assert.equal(collapse.props["aria-label"], zh["panel.collapse"]);
    assert.equal(collapse.props.title, zh["panel.collapseHint"]);
    assert.equal(findAttr(view, "id", "sam-panel-body").props.className, "sam-body");

    collapse.props.onClick();
    view = runtime.render();
    assert.equal(findAttr(view, "data-sam-panel").props.className, "sam-panel is-collapsed");
    assert.equal(findAttr(view, "data-sam-panel").props["data-sam-collapsed"], "true");
    assert.equal(findAttr(view, "data-sam-panel-collapse").props["aria-expanded"], "false");
    assert.equal(findAttr(view, "data-sam-panel-collapse").props["aria-label"], zh["panel.expand"]);
    assert.equal(findAttr(view, "data-sam-panel-collapse").props.title, zh["panel.expandHint"]);
    assert.equal(storage.get("superagent-mode:sam-panel-collapsed.v1"), "1", "collapsed state is persisted");
    assert.ok(compact(findAttr(view, "data-sam-panel")).includes(zh["panel.title"]), "the one-line surface keeps the dock title");

    const reloaded = makeHookRenderer({ useProjection: () => dockState([pending]), t });
    const reloadedView = reloaded.render();
    assert.equal(findAttr(reloadedView, "data-sam-panel").props.className, "sam-panel is-collapsed",
      "a fresh mount restores the remembered collapsed state");
    findAttr(reloadedView, "data-sam-panel-collapse").props.onClick();
    reloaded.render();
    assert.equal(storage.has("superagent-mode:sam-panel-collapsed.v1"), false,
      "expanding clears the persisted collapsed state instead of writing a second default");

    globalThis.window = {
      get localStorage() { throw new Error("storage disabled"); },
    };
    const unavailable = makeHookRenderer({ useProjection: () => dockState([pending]), t });
    let unavailableView = unavailable.render();
    assert.equal(findAttr(unavailableView, "data-sam-panel").props.className, "sam-panel",
      "disabled browser storage falls back to the expanded dock");
    findAttr(unavailableView, "data-sam-panel-collapse").props.onClick();
    unavailableView = unavailable.render();
    assert.equal(findAttr(unavailableView, "data-sam-panel").props.className, "sam-panel is-collapsed",
      "collapsing still works when the preference cannot be stored");
  } finally {
    if (previousWindow === undefined) delete globalThis.window;
    else globalThis.window = previousWindow;
  }
}
console.log("ok: collapse toggles a single accessible control and survives reload without blocking on storage");

// ---------------------------------------------------------------------------
// Accepted work item can be expanded and shows host evidence, artifacts, audit
// ---------------------------------------------------------------------------

{
  const runtime = makeHookRenderer({ useProjection: () => dockState([pending]), t });
  let view = runtime.render();
  const toggle = findAttr(view, "data-sam-toggle", "WI-101");
  assert.ok(toggle, "the work-item header is a toggle button");
  assert.equal(toggle.props["aria-expanded"], false);
  assert.equal(findAttr(view, "data-sam-review-start", "WI-101"), undefined, "collapsed rows do not render accept buttons");
  toggle.props.onClick();
  view = runtime.render();

  const article = findAttr(view, "data-sam-workitem", "WI-101");
  assert.equal(compact(article).includes("说明已补齐到 6 节"), true, "expanded detail shows the structured summary");
  assert.ok(compact(article).includes("补齐说明的 6 个章节"));
  assert.ok(compact(article).includes("node test/client.mjs"));
  assert.ok(compact(article).includes("npm run lint"));
  assert.ok(compact(article).includes("右侧栏预览只读"));
  assert.ok(compact(article).includes("docs/reference.md"));
  assert.ok(compact(article).includes("执行者自报"));
  assert.ok(compact(article).includes("当前修订"));
  assert.ok(compact(article).includes("r3"));
  assert.ok(compact(article).includes("session-A"));
  const artifactButtons = findAllAttr(article, "data-sam-artifact");
  assert.equal(artifactButtons.length, 2, "only file and http(s) URL artifacts are openable");
  assert.ok(artifactButtons.every((node) => node.type === "button"));
  assert.ok(compact(artifactButtons[0]).includes("guide.md"));
  assert.ok(compact(artifactButtons[0]).includes("预览"));
  assert.ok(compact(artifactButtons[1]).includes("example.com/report"));
  assert.ok(compact(article).includes("command"), "non-openable command evidence is still visible for audit");
  assert.ok(compact(article).includes("abc1234"), "commit references stay visible");
  assert.ok(compact(article).includes("尚无证据快照"),
    "a submitted record without a host evidence snapshot says so explicitly");
  assert.equal(findAttr(article, "data-sam-evidence", "empty") !== undefined, true);
  assert.equal(findAttr(article, "data-sam-evidence-note"), undefined,
    "an empty snapshot omits the checked-evidence footnote");
  const pendingSections = collect(article)
    .filter((node) => node.props && node.props.className === "section-label")
    .map(compact);
  assert.deepEqual(pendingSections.map((label) => label.slice(0, 2)), ["01", "02", "03", "04", "05", "06", "07"],
    "the evidence section follows the real self-report and progress section counts");
}
console.log("ok: expanded detail renders the real result, progress, checks, limits, references, artifacts and audit");

// ---------------------------------------------------------------------------
// Evidence snapshot badge: host-checked rows use dynamic numbering and never
// impersonate acceptance; working records have no submitted evidence section.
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
  let view = runtime.render();
  findAttr(view, "data-sam-toggle", "WI-110").props.onClick();
  view = runtime.render();
  const article = findAttr(view, "data-sam-workitem", "WI-110");
  assert.equal(findAttr(article, "data-sam-evidence", "checked") !== undefined, true);
  assert.ok(compact(article).includes("证据已核对 2 项"), "the badge counts the host snapshot rows");
  assert.ok(findAttr(article, "data-sam-evidence-note") !== undefined,
    "the checked-evidence footnote appears only with a real snapshot");
  assert.ok(compact(article).includes("不是验收结论"), "the badge is explicitly not an acceptance verdict");
  assert.ok(compact(article).includes("两枚不同的徽章"), "checked evidence and acceptance are separate badges");
  assert.ok(compact(article).includes("docs/evidence.md"));
  assert.ok(compact(article).includes("存在"));
  assert.ok(compact(article).includes("SHA-256 一致"));
  assert.ok(compact(article).includes("example.com/report"));
  const evidenceRows = findAllAttr(article, "data-sam-evidence-list");
  assert.equal(evidenceRows.length, 1);
  assert.equal(evidenceRows[0].props.children.length, 2);
  const numbered = collect(article)
    .filter((node) => node.props && node.props.className === "section-label")
    .map(compact);
  assert.deepEqual(numbered.map((label) => label.slice(0, 2)), ["01", "02", "03", "04"],
    "summary, artifacts, progress and evidence receive consecutive numbers without a hard-coded 06 gap");
  assert.ok(numbered[2].includes("最新进度"), "progress is numbered after the actual report sections");
  assert.ok(numbered[3].includes("证据快照"), "evidence takes the next number after progress");

  const workingRuntime = makeHookRenderer({ useProjection: () => dockState([working]), t });
  let workingView = workingRuntime.render();
  findAttr(workingView, "data-sam-toggle", "WI-106").props.onClick();
  workingView = workingRuntime.render();
  const workingArticle = findAttr(workingView, "data-sam-workitem", "WI-106");
  assert.equal(findAttr(workingArticle, "data-sam-evidence"), undefined,
    "working records never show a submitted-evidence section or badge");
  assert.ok(!compact(workingArticle).includes("尚无证据快照"));
}
console.log("ok: evidence badge distinguishes host-checked snapshots, missing snapshots and acceptance; numbering is dynamic");

// ---------------------------------------------------------------------------
// Acceptance flow: optional note, accept, host-localised success, optimistic archive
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
    openArtifact: async () => ({ ok: true, kind: "file", target: "dsh-resource://file/example" }),
  });
  let view = runtime.render();
  findAttr(view, "data-sam-toggle", "WI-101").props.onClick();
  view = runtime.render();
  const start = findAttr(view, "data-sam-review-start", "WI-101");
  assert.ok(start);
  assert.equal(compact(start), "验收这项");
  start.props.onClick();
  view = runtime.render();

  const note = findAttr(view, "data-sam-review-note", "WI-101");
  assert.ok(note, "the review form has an optional note textarea");
  assert.equal(note.type, "textarea");
  assert.equal(note.props.disabled, false);
  assert.ok(compact(view).includes("验收意见"));
  assert.ok(compact(view).includes("选填"));
  assert.ok(findButton(view, "接受"), "the prototype's accept button replaces the old accept label");
  assert.ok(findButton(view, "退回修改"));
  assert.equal(findButton(view, "不通过"), undefined);
  assert.equal(findButton(view, "取消"), undefined, "the accepted prototype has no cancel button");
  assert.equal(compact(findAttr(view, "data-sam-review-verdict", "accepted")), "接受");
  assert.equal(compact(findAttr(view, "data-sam-review-verdict", "rejected")), "退回修改");

  note.props.onChange({ target: { value: "  说明与示例一致  " } });
  view = runtime.render();
  assert.match(textOf(findAttr(view, "data-sam-review-note", "WI-101")), /^ {0,2}说明与示例一致/);
  const acceptedButton = findAttr(view, "data-sam-review-verdict", "accepted");
  const pendingPromise = acceptedButton.props.onClick();
  view = runtime.render();
  assert.equal(findAttr(view, "data-sam-review-verdict", "accepted").props.disabled, true);
  assert.equal(findAttr(view, "data-sam-review-verdict", "rejected").props.disabled, true);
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
  // The host projection may still be stale. Local state makes the accepted
  // decision truthful immediately, and must also stay guarded by revision.
  view = runtime.render();
  const active = findAttr(view, "data-sam-group", "active");
  let archive = findAttr(view, "data-sam-group", "accepted");
  assert.equal(findAttr(active, "data-sam-workitem", "WI-101"), undefined, "accepted item leaves the active list");
  assert.ok(findAttr(archive, "data-sam-workitem", "WI-101"), "accepted item moves into the archive");
  assert.equal(archive.props.open, true, "the archive opens after this user's successful acceptance");
  assert.ok(!compact(archive).includes("说明与示例一致"), "the accepted row is compact until the record is expanded");
  assert.equal(compact(findAttr(view, "data-sam-count", "review")), undefined);
  assert.equal(compact(findAttr(view, "data-sam-count", "accepted")), "1 验收通过");
  assert.ok(compact(view).includes(hostText), "host result text (including projection warning) is surfaced");
  assert.equal(findAttr(view, "data-sam-review-verdict"), undefined, "the review form closes after success");
  assert.equal(findAttr(view, "data-sam-review-note"), undefined);
  const acceptedToggle = findAttr(view, "data-sam-toggle", "WI-101");
  assert.ok(acceptedToggle, "accepted items are expandable compact rows");
  assert.ok(acceptedToggle.props.className.includes("is-compact"));
  acceptedToggle.props.onClick();
  view = runtime.render();
  archive = findAttr(view, "data-sam-group", "accepted");
  assert.ok(compact(archive).includes("说明与示例一致"), "the saved note appears once the accepted record is expanded");
  assert.ok(compact(archive).includes("用户 本机"), "expanded accepted rows keep the host's decision provenance");
  assert.ok(compact(archive).includes("r3"), "expanded accepted rows keep the accepted revision");
}
console.log("ok: accept submits a trimmed optional note bound to the revision, surfaces the host text, and archives optimistically");

// ---------------------------------------------------------------------------
// Rejection flow and re-review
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
  let view = runtime.render();
  findAttr(view, "data-sam-toggle", "WI-101").props.onClick();
  view = runtime.render();
  findAttr(view, "data-sam-review-start", "WI-101").props.onClick();
  view = runtime.render();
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
  const article = findAttr(view, "data-sam-workitem", "WI-101");
  assert.ok(article, "rejected items stay in the active list for rework");
  assert.ok(compact(article).includes("已退回"));
  assert.ok(compact(article).includes("需要补充测试"), "the rejected note stays visible");
  assert.ok(compact(view).includes("已记录退回修改。"));
  const again = findAttr(view, "data-sam-review-start", "WI-101");
  assert.ok(again);
  assert.equal(compact(again), "重新验收");
  assert.equal(findAttr(view, "data-sam-review-note"), undefined, "the form closes after the rejection is recorded");
  assert.equal(compact(findAttr(view, "data-sam-count", "rejected")), "1 已退回");
  assert.equal(findAttr(view, "data-sam-count", "review"), undefined);
  assert.equal(findAttr(findAttr(view, "data-sam-group", "accepted"), "data-sam-workitem", "WI-101"), undefined,
    "a rejected item never moves into the accepted archive");

  again.props.onClick();
  view = runtime.render();
  const emptyNote = findAttr(view, "data-sam-review-note", "WI-101");
  assert.equal(emptyNote.props.value, "");
  emptyNote.props.onChange({ target: { value: "   " } });
  view = runtime.render();
  await findAttr(view, "data-sam-review-verdict", "rejected").props.onClick();
  view = runtime.render();
  assert.equal(calls[1].note, "", "whitespace-only notes are sent as an empty optional note");
  assert.ok(compact(view).includes("未填写验收意见"), "a blank rejection explains that no note was supplied");
}
console.log("ok: reject keeps the item active, records the note, and offers re-review with an empty note");

// ---------------------------------------------------------------------------
// Failed acceptance retains the draft and surfaces the host error
// ---------------------------------------------------------------------------

{
  const state = dockState([pending]);
  let invoked = 0;
  const runtime = makeHookRenderer({
    useProjection: () => state,
    t,
    submitAcceptance: async () => {
      invoked += 1;
      return { ok: false, error: "Revision conflict: reload and review again." };
    },
  });
  let view = runtime.render();
  findAttr(view, "data-sam-toggle", "WI-101").props.onClick();
  view = runtime.render();
  findAttr(view, "data-sam-review-start", "WI-101").props.onClick();
  view = runtime.render();
  findAttr(view, "data-sam-review-note", "WI-101").props.onChange({ target: { value: "保留这段意见" } });
  view = runtime.render();
  await findAttr(view, "data-sam-review-verdict", "accepted").props.onClick();
  view = runtime.render();

  assert.equal(invoked, 1);
  assert.ok(compact(view).includes("Revision conflict: reload and review again."));
  assert.ok(compact(view).includes("提交失败"));
  const note = findAttr(view, "data-sam-review-note", "WI-101");
  assert.ok(note, "the form stays open after a failed write");
  assert.equal(note.props.value, "保留这段意见", "a failed acceptance never loses the typed note");
  assert.equal(findAttr(view, "data-sam-review-verdict", "accepted").props.disabled, false);
  assert.ok(findAttr(findAttr(view, "data-sam-group", "active"), "data-sam-workitem", "WI-101"));
  assert.equal(findAttr(findAttr(view, "data-sam-group", "accepted"), "data-sam-workitem", "WI-101"), undefined);
}
console.log("ok: failed submissions retain the draft, keep the form open, and show the host error");

// ---------------------------------------------------------------------------
// No submit seam means no fake acceptance write
// ---------------------------------------------------------------------------

{
  const runtime = makeHookRenderer({ useProjection: () => dockState([pending]), t });
  let view = runtime.render();
  findAttr(view, "data-sam-toggle", "WI-101").props.onClick();
  view = runtime.render();
  const start = findAttr(view, "data-sam-review-start", "WI-101");
  assert.ok(start);
  assert.equal(start.props.disabled, true, "without a host submit seam the start action is disabled");
  start.props.onClick();
  view = runtime.render();
  assert.equal(findAttr(view, "data-sam-review-note"), undefined, "no local-only accept form opens without a submit seam");
  assert.equal(findAttr(view, "data-sam-review-verdict"), undefined);
}
console.log("ok: without a host submit seam the dock cannot start or fake an acceptance");

// ---------------------------------------------------------------------------
// Manual end: active items expose one honest action and settle into cancelled
// ---------------------------------------------------------------------------

{
  const runtime = makeHookRenderer({ useProjection: () => dockState([cancelled]), t });
  const view = runtime.render();
  assert.equal(compact(findAttr(view, "data-sam-count", "cancelled")), "1 已结束");
  assert.equal(findAttr(view, "data-sam-count", "working"), undefined);
  const row = findAttr(view, "data-sam-workitem", "WI-109");
  assert.ok(compact(row).includes("已手动结束"));
  assert.ok(compact(row).includes("已手动结束的任务"));
  assert.equal(findAttr(row, "data-sam-review-start"), undefined, "a cancelled item offers no acceptance start");
  findAttr(view, "data-sam-toggle", "WI-109").props.onClick();
  const opened = runtime.render();
  const detail = findAttr(opened, "data-sam-workitem", "WI-109");
  assert.ok(compact(detail).includes("结束原因：用户手动结束"));
  assert.ok(compact(detail).includes(t("end.endedTitle")));
  assert.ok(compact(detail).includes(t("end.endedHelp")));
  assert.equal(findAttr(opened, "data-sam-end", "WI-109"), undefined);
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
  assert.equal(findAttr(view, "data-sam-end", "WI-106"), undefined, "the end action stays inside the expanded item");
  findAttr(view, "data-sam-toggle", "WI-106").props.onClick();
  view = runtime.render();
  const button = findAttr(view, "data-sam-end", "WI-106");
  assert.ok(button, "an active working item exposes the manual end button");
  assert.equal(compact(button), "手动结束");
  assert.equal(Boolean(button.props.disabled), false);

  const pending = button.props.onClick();
  view = runtime.render();
  assert.deepEqual(requests, [{ id: "WI-106", reason: "用户手动结束" }],
    "the UI sends the id and default reason, never a stale revision");
  const busy = findAttr(view, "data-sam-end", "WI-106");
  assert.equal(busy.props.disabled, true, "a second click cannot race the same end request");
  assert.equal(compact(busy), "正在结束…");

  settle({ ok: true, text: "Manually ended WI-106 in the host." });
  await pending;
  view = runtime.render();
  assert.equal(findAttr(view, "data-sam-end", "WI-106"), undefined, "the ended item no longer offers the action");
  assert.equal(compact(findAttr(view, "data-sam-count", "working")), undefined, "the optimistic row left the working bucket");
  assert.equal(compact(findAttr(view, "data-sam-count", "cancelled")), "1 已结束");
  const endedRow = findAttr(view, "data-sam-workitem", "WI-106");
  assert.ok(compact(endedRow).includes("已手动结束"));
  assert.ok(compact(endedRow).includes("结束原因：用户手动结束"));
  assert.ok(compact(endedRow).includes(t("end.endedTitle")));
  assert.ok(compact(endedRow).includes(t("end.endedHelp")));
  assert.equal(findAttr(endedRow, "data-sam-review-start"), undefined);
  assert.ok(compact(view).includes("Manually ended WI-106 in the host."));
}

{
  const runtime = makeHookRenderer({
    useProjection: () => dockState([working]),
    t,
    submitEnd: async () => ({ ok: false, error: "Ledger is read-only" }),
  });
  let view = runtime.render();
  findAttr(view, "data-sam-toggle", "WI-106").props.onClick();
  view = runtime.render();
  await findAttr(view, "data-sam-end", "WI-106").props.onClick();
  view = runtime.render();
  assert.equal(compact(findAttr(view, "data-sam-count", "working")), "1 进行中", "a failed end leaves the item active");
  assert.equal(findAttr(view, "data-sam-count", "cancelled"), undefined);
  assert.ok(compact(view).includes("结束失败：Ledger is read-only"));
  const retry = findAttr(view, "data-sam-end", "WI-106");
  assert.ok(retry);
  assert.equal(Boolean(retry.props.disabled), false, "failure releases the button for a retry");
  assert.equal(compact(retry), "手动结束");
}

{
  const runtime = makeHookRenderer({ useProjection: () => dockState([working]), t });
  let view = runtime.render();
  findAttr(view, "data-sam-toggle", "WI-106").props.onClick();
  view = runtime.render();
  const button = findAttr(view, "data-sam-end", "WI-106");
  assert.equal(button.props.disabled, true, "without a host end seam the end action is disabled");
  assert.ok(compact(view).includes(t("end.noHost")));
  await button.props.onClick();
  view = runtime.render();
  assert.ok(compact(view).includes(t("end.noHost")));
  assert.ok(findAttr(view, "data-sam-workitem", "WI-106"), "the item is never locally ended without a host acknowledgement");
}
console.log("ok: manual end is available on active items, disables while busy, reconciles failures, and never fakes success");

// ---------------------------------------------------------------------------
// Artifact buttons call the injected opener; results and failures are visible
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
  let view = runtime.render();
  findAttr(view, "data-sam-toggle", "WI-101").props.onClick();
  view = runtime.render();
  let buttons = findAllAttr(view, "data-sam-artifact");
  assert.equal(buttons.length, 2);
  buttons[0].props.onClick();
  await Promise.resolve();
  await Promise.resolve();
  view = runtime.render();
  assert.equal(opened.length, 1);
  assert.equal(opened[0].item.id, "WI-101");
  assert.equal(opened[0].artifact.path, "docs/guide.md");
  assert.ok(compact(view).includes(fill("artifact.opened", { name: "guide.md" })));
  assert.equal(findAttr(view, "data-sam-toggle", "WI-101").props["aria-expanded"], true, "opening an artifact keeps detail open");

  nextOpenResult = { ok: false, errorKey: "artifact.error.noCwd" };
  buttons = findAllAttr(view, "data-sam-artifact");
  buttons[1].props.onClick();
  await Promise.resolve();
  await Promise.resolve();
  view = runtime.render();
  assert.equal(opened.length, 2);
  assert.ok(compact(view).includes(t("artifact.error.noCwd")));
}

{
  const runtime = makeHookRenderer({ useProjection: () => dockState([pending]), t });
  let view = runtime.render();
  findAttr(view, "data-sam-toggle", "WI-101").props.onClick();
  view = runtime.render();
  const buttons = findAllAttr(view, "data-sam-artifact");
  assert.ok(buttons.length > 0);
  assert.ok(buttons.every((node) => node.props.disabled === true), "without an opener the artifact buttons are inert");
  assert.equal(findAttr(view, "data-sam-artifact-static", undefined), undefined,
    "non-openable artifacts never become fake buttons");
}
console.log("ok: artifact buttons call the host seam, keep detail open, and surface failure text");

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
  assert.match(invalidId.error, /id must be non-empty/);
  const invalidReason = await submitEnd({ id: "WI-42", reason: { text: "Why" } });
  assert.equal(invalidReason.ok, false);
  assert.match(invalidReason.error, /reason must be a string/);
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
    assert.ok(effects.some((label) => String(label).includes("styles")), "apply installs the scoped stylesheet");
    assert.equal(appended.length, 1);
    assert.ok(appended[0].textContent.includes(".sam-panel"));
    assert.equal(appended[0].textContent.includes(":root"), false, "the extracted prototype CSS must not leak :root rules");

    const props = registration.def.inject("session-A");
    assert.equal(typeof props.submitAcceptance, "function");
    assert.equal(typeof props.submitEnd, "function");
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
assert.ok(client.STYLE_TEXT.includes(".sam-panel .workitem"));
assert.equal(/^\s*\.workitem\s*\{/m.test(client.STYLE_TEXT), false, "generic prototype selectors must be scoped under .sam-panel");
assert.ok(client.STYLE_TEXT.includes("@keyframes"), "the prototype entrance animation is retained");
assert.ok(client.STYLE_TEXT.includes("prefers-reduced-motion"));
assert.ok(client.STYLE_TEXT.includes("body[data-ds-dark-theme] .sam-panel"), "the host dark attribute selects the dark palette");
assert.equal([...client.STYLE_TEXT.matchAll(/--sam-[a-z0-9-]+:/g)].length, 140, "light and dark palettes declare the same 70 tokens");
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

console.log("\nclient checks passed");
