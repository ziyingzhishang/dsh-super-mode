/** Rework model + host /sam-rework command: ledger stays independent of AI wake-up. */
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { createStore } from "../lib/store.js";
import { COMMAND_CONTRACT } from "../lib/command-contract.js";
import {
  REWORK_COMMAND,
  buildReworkMessage,
  createReworkCommand,
  createReworkUserMessage,
  formatReworkInput,
  parseReworkInput,
  validateReworkPayload,
} from "../core/rework-command.js";

function fixture() {
  const dir = mkdtempSync(path.join(tmpdir(), "sam-rework-"));
  const store = createStore(dir);
  const opened = store.openWorkitem({
    title: "Fix the layout audit",
    request: "Fix the layout audit and report evidence.",
    authorization: { basis: "explicit", quote: "Fix the layout audit." },
    sessionId: "owner-A",
    cwd: dir,
  });
  const step = (patch) => store.transitionWorkitem(opened.id, patch, {
    expectedRevision: store.getWorkitem(opened.id).revision,
  });
  step({ status: "assigned", assignee: "worker" });
  step({ status: "working" });
  step({
    status: "done",
    result: {
      summary: "First pass is ready.",
      checks: [{ command: "node test/rework.mjs", exitCode: 0, evidence: "not rerun by the store" }],
    },
  });
  const item = store.getWorkitem(opened.id);
  const reject = (note, commandId, basedOnRevision = item.revision) => store.recordAcceptance(item.id, {
    verdict: "rejected",
    byType: "user",
    by: "local-user",
    basedOnRevision,
    note,
    commandId,
  });
  const accept = (commandId) => store.recordAcceptance(item.id, {
    verdict: "accepted",
    byType: "user",
    by: "local-user",
    basedOnRevision: store.getWorkitem(item.id).revision,
    note: "Looks good.",
    commandId,
  });
  return { dir, store, item, reject, accept, cleanup: () => rmSync(dir, { recursive: true, force: true }) };
}

{
  assert.equal(REWORK_COMMAND, "sam-rework");
  assert.ok(COMMAND_CONTRACT[REWORK_COMMAND], "rework is part of the shared command contract");
  assert.deepEqual(parseReworkInput("  WI-42 \n"), { id: "WI-42" });
  assert.equal(formatReworkInput({ id: " WI-42 " }), "WI-42");
  assert.deepEqual(validateReworkPayload({ id: "WI-42" }), { id: "WI-42" });
  for (const bad of ["", "WI-1 WI-2", "WI-1 extra", " WI-1 extra "]) {
    assert.throws(() => parseReworkInput(bad), undefined, `must reject ${JSON.stringify(bad)}`);
  }
  for (const bad of [null, {}, { id: "" }, { id: 42 }, { id: "WI 1" }]) {
    assert.throws(() => formatReworkInput(bad));
    assert.throws(() => validateReworkPayload(bad));
  }
  const message = createReworkUserMessage("please rework");
  assert.equal(message.role, "user");
  assert.equal(message.source.kind, "user");
  assert.equal(message.content[0].type, "text");
  assert.equal(message.content[0].text, "please rework");
  assert.ok(typeof message.id === "string" && message.id.length > 0);
  console.log("ok: rework command grammar round-trips and builds a valid user-role follow-up message");
}

{
  const { dir, store, item, reject, cleanup } = fixture();
  try {
    // Only rejected items with a review comment can become rework.
    assert.throws(() => store.createReworkWorkitem(item.id, { commandId: "cmd-early" }), /验收不通过/);
    reject("", "cmd-review-empty");
    assert.throws(() => store.createReworkWorkitem(item.id, { commandId: "cmd-empty" }), /验收意见为空/);
    reject("Please fix the spacing.", "cmd-review-1");
    assert.throws(
      () => store.createReworkWorkitem(item.id, { sessionId: "owner-B", commandId: "cmd-wrong-session" }),
      /另一个会话/,
    );
    assert.equal(store.listWorkitems().length, 1, "invalid attempts never create a work item");

    const first = store.createReworkWorkitem(item.id, { sessionId: "owner-A", commandId: "cmd-rework-1" });
    assert.equal(first.created, true);
    assert.equal(first.item.id, "WI-2");
    assert.equal(first.item.status, "open");
    assert.equal(first.item.title, "返工：Fix the layout audit");
    assert.equal(first.item.kind, "rework");
    assert.equal(first.item.sessionId, "owner-A");
    assert.equal(first.item.reworkOf.id, item.id);
    assert.equal(first.item.reworkOf.revision, item.revision);
    assert.equal(first.item.reworkOf.note, "Please fix the spacing.");
    assert.equal(first.item.reworkOf.acceptanceCommandId, "cmd-review-1");
    assert.ok(first.item.reworkOf.acceptanceAt);
    assert.deepEqual(first.source.reworkIds, ["WI-2"]);
    assert.equal(first.source.acceptance.verdict, "rejected", "source acceptance remains rejected");
    assert.equal(first.source.acceptance.note, "Please fix the spacing.");
    assert.equal(first.source.reworkOf, undefined);
    assert.equal(store.getWorkitem(item.id).revision, item.revision, "linking does not bump the source revision");
    const reloaded = createStore(dir).getWorkitem(item.id);
    assert.deepEqual(reloaded.reworkIds, ["WI-2"], "the link survives a fresh store instance");

    const retry = store.createReworkWorkitem(item.id, { sessionId: "owner-A", commandId: "cmd-rework-2" });
    assert.equal(retry.created, false);
    assert.equal(retry.item.id, "WI-2");
    assert.equal(store.listWorkitems().length, 2, "same acceptance is idempotent regardless of command id");
    assert.equal(store.getWorkitem(item.id).reworkIds.length, 1);
    assert.equal(store.getWorkitem(item.id).revision, item.revision);

    // A new rejection at the same revision is a new basis and gets a new rework.
    reject("Second pass: also fix the title.", "cmd-review-2");
    const second = store.createReworkWorkitem(item.id, { sessionId: "owner-A", commandId: "cmd-rework-3" });
    assert.equal(second.created, true);
    assert.notEqual(second.item.id, first.item.id);
    assert.equal(second.item.reworkOf.note, "Second pass: also fix the title.");
    assert.deepEqual(store.getWorkitem(item.id).reworkIds, ["WI-2", second.item.id]);
    assert.equal(store.getWorkitem(first.item.id).reworkOf.note, "Please fix the spacing.", "old rework keeps its own basis");

    // Delivery bookkeeping is idempotent and does not change the work-item revision.
    const marked = store.markReworkDelivered(first.item.id, { commandId: "cmd-rework-1" });
    assert.equal(marked.changed, true);
    assert.ok(marked.item.reworkOf.deliveredAt);
    assert.equal(marked.item.revision, first.item.revision);
    const markedAgain = store.markReworkDelivered(first.item.id, { commandId: "cmd-rework-1" });
    assert.equal(markedAgain.changed, false);
    assert.equal(markedAgain.item.reworkOf.deliveredAt, marked.item.reworkOf.deliveredAt);
    assert.throws(() => store.markReworkDelivered(item.id), /不是返工单/);
    console.log("ok: rework creation is explicit, linked, idempotent per rejection, and keeps source acceptance intact");
  } finally {
    cleanup();
  }
}

{
  const { store, item, reject, accept, cleanup } = fixture();
  try {
    accept("cmd-review-accepted");
    assert.throws(() => store.createReworkWorkitem(item.id, { commandId: "cmd-no" }), /验收不通过/);
    console.log("ok: an accepted item cannot be sent to rework");
  } finally {
    cleanup();
  }
}

{
  const { store, item, reject, cleanup } = fixture();
  try {
    reject("Apply the comments to the audit.", "cmd-review-command");
    const followups = [];
    const published = [];
    let failDelivery = true;
    const agent = {
      session: { id: "owner-A" },
      followup(message) {
        if (failDelivery) throw new Error("session offline");
        followups.push(message);
      },
    };
    const command = createReworkCommand(store, {
      locale: "zh",
      publishItem(updated) { published.push(updated); return { ok: true }; },
    });
    assert.equal(command.name, "sam-rework");
    assert.equal(command.definitionId, "superagent-mode.human-rework");
    assert.ok(command.input.hint.includes("WI-42"));

    const noCommand = await command.handler({ rawInput: item.id, agent });
    assert.equal(noCommand.kind, "error");
    assert.equal(store.listWorkitems().length, 1);

    const noAgent = await command.handler({ rawInput: item.id, commandId: "cmd-no-agent" });
    assert.equal(noAgent.kind, "error");
    assert.equal(store.listWorkitems().length, 1, "no message seam means no rework is created");

    const failed = await command.handler({ rawInput: item.id, commandId: "cmd-rework-a", agent });
    assert.equal(failed.kind, "error");
    assert.match(failed.text, /session offline/);
    assert.equal(store.listWorkitems().length, 2, "the ledger item survives delivery failure");
    assert.equal(store.listWorkitems()[1].reworkOf.deliveredAt, undefined);
    assert.equal(followups.length, 0);

    failDelivery = false;
    const retried = await command.handler({ rawInput: item.id, commandId: "cmd-rework-b", agent });
    assert.equal(retried.kind, "success");
    assert.equal(store.listWorkitems().length, 2, "retry resumes the same item instead of duplicating it");
    assert.equal(followups.length, 1);
    const sent = followups[0];
    assert.equal(sent.role, "user");
    assert.equal(sent.source.kind, "user");
    assert.match(sent.content[0].text, /Apply the comments to the audit\./);
    assert.ok(sent.content[0].text.includes("WI-1"));
    assert.ok(sent.content[0].text.includes("WI-2"));
    assert.ok(store.getWorkitem("WI-2").reworkOf.deliveredAt);
    assert.ok(published.some((entry) => entry.id === "WI-2"));
    assert.ok(published.some((entry) => entry.id === "WI-1" && entry.reworkIds.includes("WI-2")));

    const again = await command.handler({ rawInput: item.id, commandId: "cmd-rework-c", agent });
    assert.equal(again.kind, "success");
    assert.match(again.text, /未重复创建/);
    assert.equal(followups.length, 1, "once delivered, the retry does not notify the AI again");
    assert.equal(store.listWorkitems().length, 2);
    assert.equal(store.getWorkitem(item.id).acceptance.verdict, "rejected");

    const source = store.getWorkitem(item.id);
    const rework = store.getWorkitem("WI-2");
    const zh = buildReworkMessage(source, rework, "zh");
    const en = buildReworkMessage(source, rework, "en");
    assert.match(zh, /用户验收意见/);
    assert.match(en, /User acceptance comments/);
    assert.ok(zh.includes("Apply the comments to the audit."));
    console.log("ok: /sam-rework creates once, delivers the recorded comments, survives retries, and never re-notifies");
  } finally {
    cleanup();
  }
}
