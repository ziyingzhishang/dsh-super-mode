/** SAM work-item projection and owner-session publication regression tests. */
import assert from "node:assert/strict";
import {
  SAM_WORKITEMS_KEY,
  SAM_WORKITEMS_STATE_VERSION,
  SAM_WORKITEM_EVENT,
  createSamWorkitemsProjection,
  appendSamWorkitemEvent,
  installSamWorkitemsProjection,
} from "../core/projection.js";

let passed = 0;
function ok(name) {
  passed += 1;
  console.log(`ok: ${name}`);
}

function fixture(id, sessionId, overrides = {}) {
  return {
    id,
    sessionId,
    title: `Task ${id}`,
    status: "assigned",
    revision: 1,
    updatedAt: "2026-12-15T04:00:00.000Z",
    result: null,
    ...overrides,
  };
}

// 完整工单快照：包含存储内部字段（request/authorization/kind/detail/scope/source/
// version/assignee/createdAt/autoAccept/endedAt/endedBy/endCommandId），用于验证
// S-26「仅显示字段变化才刷新」。
function fullItem(id, overrides = {}) {
  return {
    id,
    sessionId: "owner-A",
    title: `Task ${id}`,
    request: "原始请求文本，很长的一段描述，用于占据字符串体积",
    authorization: { basis: "explicit", quote: "用户原话片段", ref: { sessionId: "s-1", messageId: "m-1" }, verified: false, declaredBy: "agent-self-report" },
    kind: "task",
    detail: "补充说明",
    scope: "project",
    source: "agent",
    status: "assigned",
    version: 2,
    assignee: "alice",
    blockedReason: null,
    progress: [],
    result: null,
    createdAt: "2026-12-15T03:00:00.000Z",
    updatedAt: "2026-12-15T04:00:00.000Z",
    revision: 1,
    ...overrides,
  };
}

function testProjectionContract() {
  const projection = createSamWorkitemsProjection();
  assert.equal(projection.key, SAM_WORKITEMS_KEY);
  assert.equal(projection.stateVersion, SAM_WORKITEMS_STATE_VERSION);
  assert.equal(projection.wire.summary, false);
  assert.equal(typeof projection.stateSchema.parse, "function");
  assert.equal(typeof projection.wire.viewSchema.parse, "function");
  ok("projection exposes the host registration contract");

  let state = projection.init({ id: "owner-A" });
  assert.deepEqual(state, {
    ownerSessionId: "owner-A",
    items: [],
    pending: [],
    asOfSeq: -1,
    asOfAt: null,
  });
  assert.deepEqual(projection.stateSchema.parse(state), state);
  ok("init is scoped to the owner session and schema-valid");

  // An unrelated event is a no-op, preserving both state and view identity.
  const firstView = projection.wire.view(state);
  assert.strictEqual(projection.apply(state, { type: "assistant/text", seq: 1, data: {} }), state);
  assert.strictEqual(projection.wire.view(state), firstView);
  assert.equal(firstView.pending, undefined);
  ok("unrelated events preserve identity and the view never leaks pending calls");

  state = projection.apply(state, {
    type: "tool/call",
    seq: 2,
    time: 2000,
    data: { name: "workitem", callId: "call-1" },
  });
  assert.deepEqual(state.pending, ["call-1"]);
  assert.equal(projection.apply(state, {
    type: "tool/call",
    seq: 3,
    time: 2001,
    data: { name: "other-tool", callId: "call-2" },
  }), state);
  ok("only workitem tool calls become pending; other tools are ignored");

  const own = fixture("WI-1", "owner-A", {
    status: "working",
    revision: 2,
    progress: [{ at: "2026-12-15T04:00:01.000Z", note: "Running checks" }],
  });
  const foreign = fixture("WI-Foreign", "worker-B");
  state = projection.apply(state, {
    type: "tool/result",
    seq: 4,
    time: 2002,
    data: {
      message: {
        toolCallId: "call-1",
        content: [{ type: "text", text: JSON.stringify({ ok: true, items: [own, foreign] }) }],
      },
    },
  });
  assert.deepEqual(state.pending, []);
  assert.deepEqual(state.items.map((item) => item.id), ["WI-1"]);
  assert.equal(state.asOfSeq, 4);
  assert.equal(state.asOfAt, 2002);
  const view = projection.wire.view(state);
  assert.deepEqual(view.items, [own]);
  assert.equal(view.asOfSeq, 4);
  assert.deepEqual(projection.wire.viewSchema.parse(view), view);
  ok("tool results fold only the owner's session items and clear pending");

  // A worker's tool result is in its own session; the owner receives the
  // committed snapshot through a plugin record instead.
  const finished = fixture("WI-2", "owner-A", {
    status: "done",
    revision: 3,
    verification: {
      state: "unverified",
      checkedAt: "2026-12-15T04:00:02.000Z",
      evidence: [{ index: 0, kind: "file", path: "/tmp/proof.txt", exists: true, sha256: "a".repeat(64), hashMatches: true }],
    },
    acceptance: null,
  });
  const record = {
    type: SAM_WORKITEM_EVENT,
    seq: 5,
    time: 2003,
    data: { item: finished },
  };
  const withRecord = projection.apply(state, record);
  assert.notEqual(withRecord, state);
  assert.deepEqual(withRecord.items.map((item) => item.id).sort(), ["WI-1", "WI-2"]);
  assert.equal(withRecord.asOfSeq, 5);
  assert.equal(withRecord.asOfAt, 2003);
  assert.deepEqual(projection.stateSchema.parse(withRecord), withRecord);
  ok("owner-session plugin records add/update work items with evidence snapshots");

  // Foreign records and malformed data must never poison the owner projection.
  assert.strictEqual(projection.apply(withRecord, {
    type: SAM_WORKITEM_EVENT,
    seq: 6,
    time: 2004,
    data: { item: foreign },
  }), withRecord);
  assert.strictEqual(projection.apply(withRecord, {
    type: SAM_WORKITEM_EVENT,
    seq: 6,
    time: 2004,
    data: { item: { id: "WI-3", sessionId: "owner-A", status: "done" } },
  }), withRecord);
  ok("foreign or malformed records are rejected without changing state");

  const newer = { ...finished, revision: 4, title: "Task WI-2 updated" };
  const updated = projection.apply(withRecord, {
    type: SAM_WORKITEM_EVENT,
    seq: 7,
    time: 2005,
    data: { item: newer },
  });
  assert.equal(updated.items.find((item) => item.id === "WI-2").title, "Task WI-2 updated");
  assert.strictEqual(projection.apply(updated, {
    type: SAM_WORKITEM_EVENT,
    seq: 8,
    time: 2006,
    data: { item: finished },
  }), updated);
  assert.strictEqual(projection.apply(updated, {
    type: SAM_WORKITEM_EVENT,
    seq: 8,
    time: 2006,
    data: { item: newer },
  }), updated);
  ok("newer revisions update; older or identical snapshots are ignored");

  assert.equal(projection.stateSchema.parse(updated).items.length, 2);
  assert.throws(() => projection.stateSchema.parse({ ...updated, items: "broken" }));
  ok("state schema rejects malformed projections");
}

function testLegacyResultCompatibility() {
  const projection = createSamWorkitemsProjection();
  const legacy = {
    id: "WI-legacy",
    sessionId: "owner-A",
    title: "Old delivery",
    status: "done",
    revision: 4,
    result: "free-text delivery from v1.0.1",
  };

  let state = projection.init({ id: "owner-A" });
  state = projection.apply(state, {
    type: "tool/call",
    seq: 10,
    time: 1000,
    data: { name: "workitem", callId: "call-legacy" },
  });
  state = projection.apply(state, {
    type: "tool/result",
    seq: 11,
    time: 1001,
    data: {
      message: {
        toolCallId: "call-legacy",
        content: [{ type: "text", text: JSON.stringify(legacy) }],
      },
    },
  });
  assert.deepEqual(state.items[0].result, {
    summary: "free-text delivery from v1.0.1",
    legacy: true,
  });
  assert.equal(state.items[0].verification.state, "legacy-unverified");
  assert.equal(state.items[0].verification.evidence, undefined);
  assert.doesNotThrow(() => projection.stateSchema.parse(state));
  assert.doesNotThrow(() => projection.wire.viewSchema.parse(projection.wire.view(state)));
  ok("legacy string results become legacy-unverified summaries that pass state and view schemas");

  const eventState = projection.apply(state, {
    type: SAM_WORKITEM_EVENT,
    seq: 12,
    time: 1002,
    data: { item: { ...legacy, id: "WI-legacy-record" } },
  });
  assert.equal(eventState.items.find((item) => item.id === "WI-legacy-record").verification.state, "legacy-unverified");
  assert.doesNotThrow(() => projection.stateSchema.parse(eventState));
  ok("owner-session plugin records also normalize legacy string results");

  const structured = {
    ...legacy,
    revision: 5,
    result: { summary: "structured delivery", artifacts: [], checks: [], limitations: [] },
    verification: { state: "unverified", checkedAt: null, evidence: [] },
  };
  const updated = projection.apply(eventState, {
    type: SAM_WORKITEM_EVENT,
    seq: 13,
    time: 1003,
    data: { item: structured },
  });
  const upgraded = updated.items.find((item) => item.id === "WI-legacy");
  assert.equal(upgraded.result.summary, "structured delivery");
  assert.equal(upgraded.verification.state, "unverified");
  ok("a newer structured result supersedes the legacy summary");

  assert.throws(
    () => projection.stateSchema.parse({ ...state, items: [{ ...state.items[0], result: 42 }] }),
    /has a malformed result/,
  );
  ok("legacy tolerance does not admit non-string malformed results");
}

async function testPublication() {
  const sessions = { get: (id) => (id === "owner-A" ? { id } : undefined) };
  const item = fixture("WI-9", "owner-A", { status: "working", revision: 2 });
  const calls = [];
  const result = await appendSamWorkitemEvent(sessions, item, {
    appendPluginRecord(session, type, data) {
      calls.push({ session, type, data });
      return 42;
    },
  });
  assert.deepEqual(result, { ok: true, seq: 42 });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].session.id, "owner-A");
  assert.equal(calls[0].type, SAM_WORKITEM_EVENT);
  assert.deepEqual(calls[0].data, { item });
  assert.equal(typeof sessions.get("owner-A").append, "undefined");
  ok("publication uses appendPluginRecord with the plugin: record type");

  let called = false;
  const invalid = await appendSamWorkitemEvent(sessions, { id: "WI-9", sessionId: "owner-A" }, {
    appendPluginRecord() { called = true; return 1; },
  });
  assert.equal(invalid.ok, false);
  assert.equal(invalid.code, "invalid");
  assert.equal(called, false);
  ok("invalid snapshots never reach the host log");

  assert.equal((await appendSamWorkitemEvent(sessions, fixture("WI-10", "missing"), {
    appendPluginRecord() { called = true; },
  })).code, "no-session");
  assert.equal((await appendSamWorkitemEvent(null, item, { appendPluginRecord() {} })).code, "unavailable");
  const failed = await appendSamWorkitemEvent(sessions, item, {
    appendPluginRecord() { throw new Error("store closed"); },
  });
  assert.deepEqual(failed, { ok: false, code: "failed", error: "store closed" });
  assert.equal(called, false);
  ok("missing sessions, unavailable APIs and host errors are reported, not hidden");
}

async function testInstall() {
  let cleanup;
  let effectLabel;
  const handle = { disposed: 0, dispose() { this.disposed += 1; } };
  let resolveRegistration;
  const registration = new Promise((resolve) => { resolveRegistration = resolve; });
  let registered;
  const scope = {
    effect(fn, label) {
      effectLabel = label;
      cleanup = fn();
    },
    sessionProjections: {
      register(projection) {
        registered = projection;
        return registration;
      },
    },
  };
  let injectNames;
  const ctx = {
    inject(names, callback) {
      injectNames = names;
      callback(scope);
    },
  };
  installSamWorkitemsProjection(ctx);
  assert.deepEqual(injectNames, ["sessionProjections"]);
  assert.equal(registered.key, SAM_WORKITEMS_KEY);
  assert.match(effectLabel, /SAM work-item projection/);
  resolveRegistration(handle);
  await new Promise((resolve) => setImmediate(resolve));
  cleanup();
  assert.equal(handle.disposed, 1);
  ok("install optionally registers the projection and disposes through scope.effect");
}

function testDisplayFieldComparison() {
  const projection = createSamWorkitemsProjection();
  let state = projection.init({ id: "owner-A" });
  const seed = fullItem("WI-D1");
  state = projection.apply(state, {
    type: SAM_WORKITEM_EVENT, seq: 1, time: 1000, data: { item: seed },
  });
  assert.equal(state.items.length, 1);

  // 类 1：只改存储内部字段（非显示字段）→ sameItem 视为相同 → 不刷新（状态引用不变）。
  const internalOnly = {
    ...seed,
    request: "changed request",
    authorization: { basis: "rule", ruleId: "R-1", rulesVersion: "v2", decisionId: "RD-1", verified: false, declaredBy: "agent-self-report" },
    kind: "bug",
    detail: "changed detail",
    scope: "session",
    source: "host",
    version: 99,
    assignee: "bob",
    createdAt: "2026-12-15T03:30:00.000Z",
    autoAccept: { version: 1, policyId: "pilot", policyDigest: "d", baseHead: "h", repoRoot: "/r", rootSessionId: "owner-A", boundAt: "2026-12-15T03:31:00.000Z" },
    endedAt: "2026-12-15T05:00:00.000Z",
    endedBy: "local-user",
    endCommandId: "cmd-1",
  };
  assert.strictEqual(
    projection.apply(state, { type: SAM_WORKITEM_EVENT, seq: 2, time: 1001, data: { item: internalOnly } }),
    state,
  );
  ok("S-26: 只改内部冗余字段不刷新（request/authorization/kind/detail/scope/source/version/assignee/createdAt/autoAccept/endedAt/endedBy/endCommandId）");

  // 类 2：任一显示字段变化 → sameItem 视为不同 → 必须刷新（状态引用变化 + 字段已更新）。
  const displayCases = [
    ["revision", { revision: 2 }],
    ["updatedAt", { updatedAt: "2026-12-15T04:00:01.000Z" }],
    ["status", { status: "working" }],
    ["title", { title: "renamed" }],
    ["cwd", { cwd: "/tmp/new-cwd" }],
    ["blockedReason", { blockedReason: "need help" }],
    ["reason", { reason: "boom" }],
    ["progress", { progress: [{ at: "2026-12-15T04:00:01.000Z", note: "step" }] }],
    ["result", { result: { summary: "s", artifacts: [], checks: [] } }],
    ["verification.state", { verification: { state: "unverified", checkedAt: null, evidence: [] } }],
    ["acceptance", { acceptance: { verdict: "accepted", byType: "user", by: "u", at: "2026-12-15T05:00:00.000Z", basedOnRevision: 1, note: "ok" } }],
  ];
  let seq = 3;
  for (const [label, patch] of displayCases) {
    const current = state.items.find((item) => item.id === "WI-D1");
    const changed = { ...current, ...patch };
    const next = projection.apply(state, {
      type: SAM_WORKITEM_EVENT, seq: seq++, time: 1000 + seq, data: { item: changed },
    });
    assert.notStrictEqual(next, state, `display field "${label}" must trigger a refresh`);
    const key = label.split(".")[0];
    assert.deepEqual(next.items.find((item) => item.id === "WI-D1")[key], changed[key], `display field "${label}" value not applied`);
    state = next;
  }
  ok("S-26: revision/updatedAt/status/title/cwd/blockedReason/reason/progress/result/verification.state/acceptance 任一变化都会刷新");
}

// S-26 刷新基准：新（按显示字段切片）比较不得慢于旧（全量 JSON.stringify）。
// sameItem 未导出，这里内联两份实现做同输入、同迭代的对比；字段清单与
// core/projection.js 的 DISPLAY_ITEM_FIELDS 保持一致。
function legacySameItem(left, right) {
  if (left === right) return true;
  try {
    return JSON.stringify(left) === JSON.stringify(right);
  } catch {
    return false;
  }
}

function slicedSameItem(left, right) {
  if (left === right) return true;
  if (!left || typeof left !== "object" || !right || typeof right !== "object") return false;
  const fields = [
    "id", "title", "status", "revision", "updatedAt", "cwd", "sessionId",
    "blockedReason", "reason", "verification", "acceptance", "result", "progress",
  ];
  const slice = (item) => {
    const out = {};
    for (const key of fields) out[key] = item[key];
    return out;
  };
  try {
    return JSON.stringify(slice(left)) === JSON.stringify(slice(right));
  } catch {
    return false;
  }
}

function testRefreshBenchmark() {
  const realistic = {
    ...fullItem("WI-B1"),
    status: "done",
    cwd: "/tmp/project",
    result: {
      summary: "delivery summary",
      artifacts: [
        { kind: "file", path: "/tmp/a.txt", sha256: "a".repeat(64) },
        { kind: "url", url: "https://example.com/x" },
        { kind: "commit", ref: "abc123", sha256: "b".repeat(64) },
      ],
      checks: [
        { command: "npm test", exitCode: 0, evidence: "291 passed" },
        { command: "node bench", exitCode: 0 },
      ],
      limitations: ["none"],
      references: ["docs/README.md"],
    },
    verification: {
      state: "unverified",
      checkedAt: "2026-12-15T04:00:00.000Z",
      evidence: [
        { kind: "file", path: "/tmp/a.txt", exists: true, sha256: "a".repeat(64), hashMatches: true },
        { kind: "url", url: "https://example.com/x", exists: false, hashMatches: false },
      ],
    },
    progress: [
      { at: "2026-12-15T04:00:01.000Z", note: "step 1" },
      { at: "2026-12-15T04:00:02.000Z", note: "step 2" },
    ],
  };
  // 内部字段变化、显示字段完全一致的典型「应跳过刷新」场景。
  const internalOnly = { ...realistic, request: "x".repeat(300), authorization: { basis: "rule", ruleId: "R", rulesVersion: "v9", decisionId: "RD", verified: false, declaredBy: "agent-self-report" } };
  assert.equal(slicedSameItem(realistic, internalOnly), true);
  assert.equal(legacySameItem(realistic, internalOnly), false);

  const N = 20_000;
  for (let i = 0; i < 2000; i++) { legacySameItem(realistic, internalOnly); slicedSameItem(realistic, internalOnly); }
  let t0 = process.hrtime.bigint();
  for (let i = 0; i < N; i++) legacySameItem(realistic, internalOnly);
  const legacyMs = Number(process.hrtime.bigint() - t0) / 1e6;
  t0 = process.hrtime.bigint();
  for (let i = 0; i < N; i++) slicedSameItem(realistic, internalOnly);
  const slicedMs = Number(process.hrtime.bigint() - t0) / 1e6;
  assert.ok(
    slicedMs <= legacyMs * 1.15,
    `sliced comparison (${slicedMs.toFixed(2)}ms) should not be slower than legacy full stringify (${legacyMs.toFixed(2)}ms)`,
  );
  ok(`S-26: 显示字段切片比较不慢于全量 stringify（${slicedMs.toFixed(2)}ms vs ${legacyMs.toFixed(2)}ms / ${N} 次）`);
}

testProjectionContract();
testLegacyResultCompatibility();
testDisplayFieldComparison();
testRefreshBenchmark();
await testPublication();
await testInstall();
console.log(`\n${passed} projection checks passed`);
