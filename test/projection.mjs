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

testProjectionContract();
testLegacyResultCompatibility();
await testPublication();
await testInstall();
console.log(`\n${passed} projection checks passed`);
