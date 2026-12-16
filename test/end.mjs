/** Store and host-command tests for manual ending (/sam-end). */
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { createStore } from "../lib/store.js";
import {
  END_COMMAND,
  createEndCommand,
  formatEndInput,
  parseEndInput,
} from "../core/end-command.js";

function fixture(status = "working") {
  const dir = mkdtempSync(path.join(tmpdir(), "sam-end-"));
  const store = createStore(dir);
  const opened = store.openWorkitem({
    title: "Manually ending a work item",
    request: "The person decides the task is no longer needed.",
    authorization: { basis: "explicit", quote: "Please stop this task." },
    sessionId: "owner-A",
    cwd: dir,
  });
  const step = (patch) => store.transitionWorkitem(opened.id, patch, {
    expectedRevision: store.getWorkitem(opened.id).revision,
  });
  step({ status: "assigned", assignee: "worker" });
  step({ status: "working" });
  if (status === "done") {
    step({ status: "done", result: { summary: "Work is ready.", references: ["README.md"] } });
  } else if (status === "failed") {
    step({ status: "failed", reason: "The command failed." });
  } else if (status === "cancelled") {
    store.endWorkitem(opened.id, { reason: "Previously ended", commandId: "cmd-seed" });
  }
  return {
    dir,
    store,
    id: opened.id,
    cleanup: () => rmSync(dir, { recursive: true, force: true }),
  };
}

{
  assert.deepEqual(parseEndInput(" WI-9   no longer needed\nsecond line  "), {
    id: "WI-9",
    reason: "no longer needed\nsecond line",
  });
  assert.deepEqual(parseEndInput("WI-9"), { id: "WI-9", reason: "" });
  for (const invalid of ["", "   ", null, undefined]) {
    assert.throws(() => parseEndInput(invalid));
  }
  assert.equal(formatEndInput({ id: "WI-9" }), "WI-9");
  assert.equal(formatEndInput({ id: " WI-9 ", reason: "  later  " }), "WI-9 later");
  assert.equal(formatEndInput({ id: "WI-9", reason: "line one\nline two" }), "WI-9 line one\nline two");
  assert.throws(() => formatEndInput({ id: "WI 9" }));
  console.log("ok: /sam-end input parses an id plus optional free-text reason and round-trips");
}

{
  const f = fixture();
  try {
    f.store.transitionWorkitem(f.id, { note: "Halfway through the task" });
    f.store.transitionWorkitem(f.id, { status: "blocked", blockedReason: "Waiting on a decision" });
    f.store.transitionWorkitem(f.id, { status: "working" });
    const before = f.store.getWorkitem(f.id);
    assert.equal(before.status, "working");

    const outcome = f.store.endWorkitem(f.id, {
      reason: "  No longer needed  ",
      endedBy: "local-user",
      commandId: "cmd-end-1",
    });
    assert.equal(outcome.changed, true);
    const ended = f.store.getWorkitem(f.id);
    assert.equal(ended.status, "cancelled");
    assert.equal(ended.reason, "No longer needed");
    assert.equal(ended.revision, before.revision + 1, "ending advances the revision without a caller-supplied revision");
    assert.equal(ended.endedBy, "local-user");
    assert.equal(ended.endCommandId, "cmd-end-1");
    assert.equal(typeof ended.endedAt, "string");
    assert.ok(ended.endedAt.length > 0);
    assert.equal(ended.result, null, "cancelled keeps no delivery result");
    assert.equal(ended.acceptance, null);
    assert.equal(ended.verification, undefined);
    assert.equal(ended.progress.length, before.progress.length, "progress history is retained");
    assert.equal(ended.progress.at(-1).note, "Halfway through the task");
    assert.equal(ended.blockedReason, null);

    const again = f.store.endWorkitem(f.id, { reason: "A different reason" });
    assert.equal(again.changed, false, "ending an already terminal item is idempotent");
    assert.equal(again.item.revision, ended.revision);
    assert.equal(f.store.getWorkitem(f.id).reason, "No longer needed");

    const events = readFileSync(path.join(f.dir, "events.jsonl"), "utf8").trimEnd().split("\n").map(JSON.parse);
    assert.equal(events.at(-1).activity, "workitem.cancelled");
    assert.equal(events.at(-1).target, f.id);
    assert.equal(events.at(-1).after.status, "cancelled");
    console.log("ok: endWorkitem writes terminal cancelled without a revision, retains progress, and is idempotent");
  } finally {
    f.cleanup();
  }
}

{
  const open = fixture();
  const blocked = fixture();
  const done = fixture("done");
  const failed = fixture("failed");
  try {
    blocked.store.transitionWorkitem(blocked.id, { status: "blocked", blockedReason: "Stuck" });
    assert.equal(blocked.store.getWorkitem(blocked.id).status, "blocked");
    assert.equal(blocked.store.endWorkitem(blocked.id, { reason: "Stop waiting" }).changed, true);
    assert.equal(blocked.store.getWorkitem(blocked.id).status, "cancelled");

    for (const f of [done, failed]) {
      const before = f.store.getWorkitem(f.id);
      const outcome = f.store.endWorkitem(f.id, { reason: "Too late" });
      assert.equal(outcome.changed, false, `${before.status} is already terminal`);
      assert.equal(outcome.item.status, before.status);
      assert.equal(f.store.getWorkitem(f.id).revision, before.revision);
    }

    assert.throws(() => open.store.endWorkitem("WI-missing"), /工单不存在/);
    console.log("ok: manual ending accepts blocked items, refuses to rewrite other terminal states, and rejects unknown ids");
  } finally {
    open.cleanup();
    blocked.cleanup();
    done.cleanup();
    failed.cleanup();
  }
}

{
  const f = fixture();
  const calls = [];
  try {
    const definition = createEndCommand(f.store, {
      locale: "en",
      publishItem: async (item) => {
        calls.push(item);
        return { ok: true, seq: 7 };
      },
    });
    assert.equal(definition.name, END_COMMAND);
    assert.equal(definition.definitionId, "superagent-mode.human-end");
    assert.ok(definition.description.includes("manual end"));

    const noId = await definition.handler({ rawInput: f.id });
    assert.equal(noId.kind, "error");
    assert.match(noId.text, /commandId/);
    assert.equal(f.store.getWorkitem(f.id).status, "working");

    const malformed = await definition.handler({ rawInput: "   ", commandId: "cmd-bad" });
    assert.equal(malformed.kind, "error");
    assert.equal(calls.length, 0);

    // The UI may hold an older revision when a person clicks; ending must not
    // depend on that stale snapshot because there is no revision argument.
    const staleRevision = f.store.getWorkitem(f.id).revision;
    f.store.transitionWorkitem(f.id, { note: "Late progress from the worker" });
    assert.ok(f.store.getWorkitem(f.id).revision > staleRevision);

    const ended = await definition.handler({
      rawInput: `${f.id} No longer needed`,
      commandId: "cmd-end-wired",
    });
    assert.equal(ended.kind, "success");
    assert.match(ended.text, /Manually ended/);
    assert.match(ended.text, /No longer needed/);
    assert.match(ended.text, /cmd-end-wired/);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].status, "cancelled");
    assert.equal(calls[0].reason, "No longer needed");
    assert.equal(f.store.getWorkitem(f.id).status, "cancelled");
    assert.equal(f.store.getWorkitem(f.id).endCommandId, "cmd-end-wired");

    const already = await definition.handler({ rawInput: f.id, commandId: "cmd-again" });
    assert.equal(already.kind, "success");
    assert.match(already.text, /already terminal \(cancelled\)/);
    assert.equal(calls.length, 2, "an already terminal item is republished to repair a lagging projection");
    assert.equal(calls[1].revision, calls[0].revision);
    console.log("ok: /sam-end writes without a revision, publishes the snapshot, and reports an already-terminal item");
  } finally {
    f.cleanup();
  }
}

{
  const f = fixture();
  try {
    const noSession = createEndCommand(f.store, {
      locale: "en",
      publishItem: async () => ({ ok: false, code: "no-session" }),
    });
    const result = await noSession.handler({ rawInput: f.id, commandId: "cmd-nosession" });
    assert.equal(result.kind, "success", "the ledger write stays authoritative when projection fails");
    assert.match(result.text, /not refreshed \(no-session\)/);
    const ended = f.store.getWorkitem(f.id);
    assert.equal(ended.status, "cancelled");
    assert.equal(ended.reason, "Ended manually by the user");

    const throwing = createEndCommand(f.store, {
      locale: "en",
      publishItem: async () => { throw new Error("host log closed"); },
    });
    const already = await throwing.handler({ rawInput: f.id, commandId: "cmd-throw" });
    assert.equal(already.kind, "success");
    assert.match(already.text, /already terminal \(cancelled\)/);
    assert.match(already.text, /not refreshed \(failed\)/);

    const zh = createEndCommand(f.store, {
      locale: "zh",
      publishItem: async () => ({ ok: true }),
    });
    assert.match(zh.description, /人工结束/);
    console.log("ok: projection failures are surfaced honestly while the ended state remains saved");
  } finally {
    f.cleanup();
  }
}

console.log("\nmanual end checks passed");
