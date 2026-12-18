/** R1 acceptance receipts: immutable snapshots, explicit recheck, void and host commands. */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
  mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, unlinkSync, writeFileSync,
  realpathSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { createStore } from "../lib/store.js";
import { digestValue } from "../core/auto-accept/policy.js";
import { RECEIPT_LIMITS, RECEIPT_VERSION } from "../lib/store/receipts.js";
import { appendEventUnlocked } from "../lib/eventlog.js";
import {
  COMMAND_CONTRACT,
  RECHECK_COMMAND,
  VOID_COMMAND,
  formatRecheckInput,
  formatVoidInput,
  parseReceiptIdInput,
  validateRecheckPayload,
  validateVoidPayload,
} from "../lib/command-contract.js";
import {
  createRecheckCommand,
  createVoidCommand,
} from "../core/receipt-command.js";

const sha = (data) => createHash("sha256").update(data).digest("hex");

function makeDone(store, cwd, result, title = "Ship a receipt test") {
  const opened = store.openWorkitem({
    title,
    request: "Produce the declared artifacts and report evidence.",
    authorization: { basis: "explicit", quote: "Produce the artifacts." },
    sessionId: "owner-A",
    cwd,
  });
  const rev = () => store.getWorkitem(opened.id).revision;
  store.transitionWorkitem(opened.id, { status: "assigned", assignee: "worker" }, { expectedRevision: rev() });
  store.transitionWorkitem(opened.id, { status: "working" }, { expectedRevision: rev() });
  store.transitionWorkitem(opened.id, { status: "done", result }, { expectedRevision: rev() });
  return store.getWorkitem(opened.id);
}

function accept(store, id, patch = {}) {
  const item = store.getWorkitem(id);
  return store.recordAcceptance(id, {
    verdict: "accepted",
    byType: "user",
    by: "local-user",
    basedOnRevision: item.revision,
    note: "Checked the delivered bytes.",
    at: "2026-12-18T06:00:00.000Z",
    commandId: "cmd-accept-1",
    ...patch,
  });
}

{
  const parent = mkdtempSync(path.join(tmpdir(), "sam-receipt-"));
  const stateDir = path.join(parent, "state");
  const work = path.join(parent, "work");
  mkdirSync(stateDir);
  mkdirSync(path.join(work, "subdir"), { recursive: true });
  const first = Buffer.from("first deliverable\n");
  const second = Buffer.from("second deliverable\n");
  writeFileSync(path.join(work, "deliverable.txt"), first);
  writeFileSync(path.join(work, "subdir", "more.txt"), second);
  writeFileSync(path.join(parent, "outside.txt"), "outside\n");
  writeFileSync(path.join(work, "missing.txt"), "will be removed\n");
  unlinkSync(path.join(work, "missing.txt"));
  mkdirSync(path.join(work, "folder"));
  symlinkSync(path.join(work, "deliverable.txt"), path.join(work, "link.txt"));
  writeFileSync(path.join(work, "big.bin"), Buffer.alloc(RECEIPT_LIMITS.maxFileBytes + 1, 1));
  const store = createStore(stateDir);

  try {
    const result = {
      summary: "Delivered the two files plus non-file evidence.",
      artifacts: [
        { kind: "file", path: "deliverable.txt", sha256: "deadbeef".repeat(8) },
        { kind: "file", path: "subdir/more.txt" },
        { kind: "url", url: "https://example.test/evidence" },
        { kind: "commit", ref: "abc1234" },
        { kind: "command", command: "node --version", ref: "v-test" },
        { kind: "file", path: "../outside.txt" },
        { kind: "file", path: "link.txt" },
        { kind: "file", path: "folder" },
        { kind: "file", path: "missing.txt" },
        { kind: "file", path: "big.bin" },
      ],
      checks: [{ command: "node --version", exitCode: 0, evidence: "self-reported" }],
      references: ["docs/note.md", { kind: "url", url: "https://example.test/ref" }],
    };
    const item = makeDone(store, work, result, "Receipt snapshot");
    const before = structuredClone(item.result);
    const accepted = accept(store, item.id, { at: "2026-12-18T06:00:00.000Z" });
    const acceptance = accepted.acceptance;
    const receipt = acceptance.receipt;
    assert.equal(accepted.verification.state, "accepted");
    assert.equal(accepted.status, "done");
    assert.equal(accepted.revision, item.revision);
    assert.equal(acceptance.verdict, "accepted");
    assert.equal(acceptance.commandId, "cmd-accept-1");
    assert.equal(acceptance.basedOnRevision, item.revision);
    assert.equal(acceptance.at, "2026-12-18T06:00:00.000Z");
    assert.match(receipt.id, /^R-[0-9a-f]{12}$/);
    assert.equal(receipt.version, RECEIPT_VERSION);
    assert.equal(receipt.lastCheck, null);
    assert.equal(receipt.snapshot.capturedAt, acceptance.at);
    assert.equal(receipt.snapshot.root, realpathSync(work));
    assert.equal(receipt.snapshot.resultDigest, digestValue(item.result));
    assert.equal(receipt.snapshot.checksDigest, digestValue(item.result.checks));
    assert.equal(receipt.snapshot.evidenceDigest, digestValue({
      artifacts: item.result.artifacts,
      references: item.result.references,
    }));
    assert.equal(receipt.snapshot.coverage, "partial");
    assert.deepEqual(receipt.snapshot.counts, {
      artifacts: 10, checks: 1, references: 2, bound: 2, unverifiable: 9, skipped: 2,
    });
    assert.deepEqual(accepted.result, before, "acceptance must not rewrite the delivered result");

    const evidence = receipt.snapshot.items;
    assert.equal(evidence.length, 13);
    assert.equal(evidence[0].source, "artifact");
    assert.equal(evidence[0].kind, "file");
    assert.equal(evidence[0].ref, "deliverable.txt");
    assert.equal(evidence[0].status, "bound");
    assert.equal(evidence[0].sha256, sha(first), "host hash must ignore the executor's claimed sha256");
    assert.equal(evidence[0].bytes, first.length);
    assert.equal(evidence[1].sha256, sha(second));
    assert.equal(evidence[1].bytes, second.length);
    assert.equal(evidence[1].index, 1);
    for (const index of [2, 3, 4]) {
      assert.equal(evidence[index].status, "unverifiable");
      assert.equal(evidence[index].reason, "not_a_local_file");
    }
    assert.deepEqual(
      { status: evidence[5].status, reason: evidence[5].reason },
      { status: "skipped", reason: "outside_cwd" },
    );
    assert.deepEqual(
      { status: evidence[6].status, reason: evidence[6].reason },
      { status: "unverifiable", reason: "symlink" },
    );
    assert.deepEqual(
      { status: evidence[7].status, reason: evidence[7].reason },
      { status: "unverifiable", reason: "not_regular_file" },
    );
    assert.deepEqual(
      { status: evidence[8].status, reason: evidence[8].reason },
      { status: "unverifiable", reason: "missing" },
    );
    assert.deepEqual(
      { status: evidence[9].status, reason: evidence[9].reason },
      { status: "skipped", reason: "too_large" },
    );
    assert.equal(evidence[10].source, "check");
    assert.equal(evidence[10].status, "unverifiable");
    assert.equal(evidence[10].reason, "checks_not_rerun");
    assert.equal(evidence[11].source, "reference");
    assert.equal(evidence[11].reason, "reference_only");
    assert.equal(evidence[12].reason, "reference_only");
    for (const row of evidence.filter((entry) => entry.status === "bound")) {
      assert.ok(!Object.prototype.hasOwnProperty.call(row, "claimedSha256"));
    }

    const snapshotJson = JSON.stringify(receipt.snapshot);
    const rechecked = store.recheckAcceptance(item.id, {
      byType: "host", by: "receipt-test", at: "2026-12-18T06:05:00.000Z", commandId: "cmd-recheck-1",
    });
    assert.equal(JSON.stringify(rechecked.acceptance.receipt.snapshot), snapshotJson, "recheck must not change the captured snapshot");
    assert.equal(rechecked.acceptance.receipt.id, receipt.id);
    assert.equal(rechecked.acceptance.receipt.lastCheck.outcome, "partial", "checks/references are never called fully verified");
    assert.deepEqual(rechecked.acceptance.receipt.lastCheck.counts, {
      tracked: 2, same: 2, changed: 0, missing: 0, unstable: 0, unavailable: 0,
    });
    assert.equal(rechecked.acceptance.receipt.lastCheck.at, "2026-12-18T06:05:00.000Z");
    assert.equal(rechecked.acceptance.receipt.lastCheck.commandId, "cmd-recheck-1");
    assert.equal(rechecked.acceptance.verdict, "accepted");
    assert.equal(rechecked.status, "done");
    assert.equal(rechecked.revision, item.revision);

    writeFileSync(path.join(work, "deliverable.txt"), "FIRST DELIVERABLE\n"); // same size, different bytes
    const changed = store.recheckAcceptance(item.id, { byType: "user", by: "local-user", commandId: "cmd-recheck-2" });
    assert.equal(changed.acceptance.receipt.lastCheck.outcome, "changed");
    assert.equal(changed.acceptance.receipt.lastCheck.files[0].status, "changed");
    assert.equal(changed.acceptance.receipt.lastCheck.files[0].expectedSha256, sha(first));
    assert.equal(changed.acceptance.receipt.lastCheck.files[0].sha256, sha(Buffer.from("FIRST DELIVERABLE\n")));
    assert.equal(changed.acceptance.receipt.lastCheck.files[1].status, "same");
    assert.equal(changed.acceptance.verdict, "accepted", "a changed file never rewrites the historical verdict");
    assert.equal(changed.verification.state, "accepted");
    assert.equal(JSON.stringify(changed.acceptance.receipt.snapshot), snapshotJson);

    writeFileSync(path.join(work, "deliverable.txt"), first);
    const restored = store.recheckAcceptance(item.id, { byType: "user", by: "local-user" });
    assert.equal(restored.acceptance.receipt.lastCheck.outcome, "partial");
    assert.equal(restored.acceptance.receipt.lastCheck.files[0].status, "same");

    unlinkSync(path.join(work, "deliverable.txt"));
    const missing = store.recheckAcceptance(item.id, { byType: "user", by: "local-user" });
    assert.equal(missing.acceptance.receipt.lastCheck.outcome, "changed");
    assert.equal(missing.acceptance.receipt.lastCheck.files[0].status, "missing");
    assert.equal(missing.acceptance.receipt.lastCheck.counts.missing, 1);
    assert.equal(missing.acceptance.verdict, "accepted");

    writeFileSync(path.join(work, "deliverable.txt"), Buffer.alloc(RECEIPT_LIMITS.maxFileBytes + 1, 2));
    const grown = store.recheckAcceptance(item.id, { byType: "user", by: "local-user" });
    assert.equal(grown.acceptance.receipt.lastCheck.outcome, "changed");
    assert.equal(grown.acceptance.receipt.lastCheck.files[0].status, "changed");
    assert.equal(grown.acceptance.receipt.lastCheck.files[0].reason, "size_limit");

    writeFileSync(path.join(work, "deliverable.txt"), first);
    unlinkSync(path.join(work, "deliverable.txt"));
    symlinkSync(path.join(work, "subdir", "more.txt"), path.join(work, "deliverable.txt"));
    const symlinked = store.recheckAcceptance(item.id, { byType: "user", by: "local-user" });
    assert.equal(symlinked.acceptance.receipt.lastCheck.files[0].status, "unavailable");
    assert.equal(symlinked.acceptance.receipt.lastCheck.files[0].reason, "symlink");
    assert.equal(symlinked.acceptance.receipt.lastCheck.outcome, "partial", "the symlinked file is not clean; the other bound file still matches");

    writeFileSync(path.join(work, "deliverable.txt"), first);

    const beforeVoid = structuredClone(store.getWorkitem(item.id).acceptance.receipt.lastCheck);
    const voidAt = "2026-12-18T06:10:00.000Z";
    const voided = store.voidAcceptance(item.id, {
      byType: "user", by: "local-user", at: voidAt, commandId: "cmd-void-1", note: "Wrong delivery selected.",
    });
    assert.equal(voided.status, "done", "void never changes the done state machine");
    assert.equal(voided.revision, item.revision, "void never bumps revision");
    assert.equal(voided.verification.state, "unverified");
    assert.equal(voided.acceptance.verdict, "accepted", "the historical verdict stays visible for audit");
    assert.deepEqual(voided.acceptance.receipt.snapshot, receipt.snapshot);
    assert.deepEqual(voided.acceptance.receipt.lastCheck, beforeVoid);
    assert.equal(voided.acceptance.voided.at, voidAt);
    assert.equal(voided.acceptance.voided.by, "local-user");
    assert.equal(voided.acceptance.voided.commandId, "cmd-void-1");
    assert.equal(voided.acceptance.voided.note, "Wrong delivery selected.");
    assert.throws(() => store.voidAcceptance(item.id, { byType: "user", by: "local-user" }), /已经作废/);
    assert.throws(() => store.recheckAcceptance(item.id, { byType: "user", by: "local-user" }), /已作废/);

    const eventsPath = path.join(stateDir, "events.jsonl");
    const events = readFileSync(eventsPath, "utf8").trim().split("\n").map((line) => JSON.parse(line));
    const voidEvent = events.find((entry) => entry.activity === "workitem.acceptance.void" && entry.target === item.id);
    assert.ok(voidEvent, "void is appended to the event log");
    assert.equal(voidEvent.before.acceptance.verdict, "accepted");
    assert.equal(voidEvent.before.acceptance.voided, undefined);
    assert.ok(voidEvent.after.acceptance.voided);
    assert.deepEqual(voidEvent.after.acceptance.receipt.snapshot, receipt.snapshot);
    assert.ok(events.some((entry) => entry.activity === "workitem.acceptance.recheck" && entry.target === item.id));

    const acceptedAgain = accept(store, item.id, { commandId: "cmd-accept-2", at: "2026-12-18T06:15:00.000Z" });
    assert.equal(acceptedAgain.verification.state, "accepted");
    assert.notEqual(acceptedAgain.acceptance.receipt.id, receipt.id);
    assert.equal(acceptedAgain.acceptance.voided, undefined);
    assert.equal(acceptedAgain.acceptance.receipt.lastCheck, null);
    assert.equal(acceptedAgain.acceptance.commandId, "cmd-accept-2");
    console.log("ok: receipt captures host-computed hashes, evidence scope, rechecks and void semantics");
  } finally {
    rmSync(parent, { recursive: true, force: true });
  }
}

{
  // A one-file, no-check delivery is the only shape that can reach outcome=clean.
  const parent = mkdtempSync(path.join(tmpdir(), "sam-receipt-clean-"));
  const stateDir = path.join(parent, "state");
  const work = path.join(parent, "work");
  mkdirSync(stateDir);
  mkdirSync(work);
  const store = createStore(stateDir);
  try {
    const bytes = Buffer.from("exactly bound\n");
    writeFileSync(path.join(work, "only.txt"), bytes);
    const item = makeDone(store, work, {
      summary: "Only one local file.", artifacts: [{ kind: "file", path: "only.txt" }],
    }, "Clean receipt");
    const accepted = accept(store, item.id);
    assert.equal(accepted.acceptance.receipt.snapshot.coverage, "full");
    const checked = store.recheckAcceptance(item.id, { byType: "host", by: "receipt-test" });
    assert.equal(checked.acceptance.receipt.lastCheck.outcome, "clean");
    assert.deepEqual(checked.acceptance.receipt.lastCheck.counts, {
      tracked: 1, same: 1, changed: 0, missing: 0, unstable: 0, unavailable: 0,
    });
    assert.equal(checked.acceptance.receipt.lastCheck.files[0].expectedSha256, sha(bytes));
    assert.equal(checked.acceptance.receipt.lastCheck.files[0].expectedBytes, bytes.length);
    console.log("ok: a fully checkable single-file receipt can report clean");
  } finally {
    rmSync(parent, { recursive: true, force: true });
  }
}

{
  // A pre-R1 acceptance has no snapshot; reads stay compatible and a check does
  // not fabricate one. Void still removes it from the current accepted state.
  const parent = mkdtempSync(path.join(tmpdir(), "sam-receipt-legacy-"));
  const stateDir = path.join(parent, "state");
  const work = path.join(parent, "work");
  mkdirSync(stateDir);
  mkdirSync(work);
  const store = createStore(stateDir);
  try {
    writeFileSync(path.join(work, "legacy.txt"), "legacy\n");
    const item = makeDone(store, work, {
      summary: "Legacy delivery.", artifacts: [{ kind: "file", path: "legacy.txt" }],
    }, "Legacy receipt");
    accept(store, item.id);
    const statePath = path.join(stateDir, "workitems.json");
    const db = JSON.parse(readFileSync(statePath, "utf8"));
    const raw = db.items.find((entry) => entry.id === item.id);
    delete raw.acceptance.receipt;
    writeFileSync(statePath, JSON.stringify(db, null, 2));
    // This fixture deliberately rewrites state as an old version would have.
    // Anchor the chain to that state so the later void is a normal, audited
    // write rather than a test-only bypass of the integrity guard.
    appendEventUnlocked(stateDir, {
      actor: { sessionId: null, cwd: work },
      activity: "fixture.legacy-acceptance",
      target: item.id,
      before: null,
      after: raw,
    });

    const legacy = store.getWorkitem(item.id);
    assert.equal(legacy.verification.state, "accepted");
    assert.equal(legacy.acceptance.receipt, undefined);
    assert.equal(legacy.acceptance.verdict, "accepted");
    assert.throws(() => store.recheckAcceptance(item.id, { byType: "user", by: "local-user" }), /旧验收/);
    const voided = store.voidAcceptance(item.id, { byType: "user", by: "local-user", commandId: "cmd-legacy-void" });
    assert.equal(voided.verification.state, "unverified");
    assert.equal(voided.acceptance.receipt, undefined);
    assert.equal(voided.acceptance.verdict, "accepted");
    console.log("ok: legacy acceptances show as accepted, cannot be rechecked, and can still be voided");
  } finally {
    rmSync(parent, { recursive: true, force: true });
  }
}

{
  // A voided rejected acceptance cannot be used to start a rework item.
  const parent = mkdtempSync(path.join(tmpdir(), "sam-receipt-rework-"));
  const stateDir = path.join(parent, "state");
  const work = path.join(parent, "work");
  mkdirSync(stateDir);
  mkdirSync(work);
  const store = createStore(stateDir);
  try {
    writeFileSync(path.join(work, "a.txt"), "a\n");
    const item = makeDone(store, work, {
      summary: "Delivered.", artifacts: [{ kind: "file", path: "a.txt" }],
    }, "Voided rejection");
    store.recordAcceptance(item.id, {
      verdict: "rejected", byType: "user", by: "local-user", basedOnRevision: item.revision, note: "Please fix the naming.",
    });
    store.voidAcceptance(item.id, { byType: "user", by: "local-user", commandId: "cmd-void-reject" });
    assert.throws(() => store.createReworkWorkitem(item.id), /验收不通过/);
    console.log("ok: a voided rejection no longer authorizes a rework item");
  } finally {
    rmSync(parent, { recursive: true, force: true });
  }
}

{
  // Id-only commands share one strict grammar and stay in the public contract.
  for (const name of [RECHECK_COMMAND, VOID_COMMAND]) {
    assert.equal(typeof name, "string");
    assert.ok(COMMAND_CONTRACT[name], `${name} is part of the shared contract`);
    assert.deepEqual(COMMAND_CONTRACT[name], {
      name, grammar: "<workitem id>", fields: ["id"], required: ["id"],
    });
  }
  assert.equal(RECHECK_COMMAND, "sam-recheck");
  assert.equal(VOID_COMMAND, "sam-void");
  assert.deepEqual(parseReceiptIdInput("  WI-42 \n"), { id: "WI-42" });
  assert.equal(formatRecheckInput({ id: " WI-42 " }), "WI-42");
  assert.equal(formatVoidInput({ id: " WI-42 " }), "WI-42");
  assert.deepEqual(validateRecheckPayload({ id: "WI-42" }), { id: "WI-42" });
  assert.deepEqual(validateVoidPayload({ id: "WI-42" }), { id: "WI-42" });
  for (const bad of ["", "WI-1 WI-2", "WI-1 extra", " WI-1 extra "]) {
    assert.throws(() => parseReceiptIdInput(bad), undefined, `must reject ${JSON.stringify(bad)}`);
  }
  for (const bad of [null, {}, { id: "" }, { id: 42 }, { id: "WI 1" }]) {
    assert.throws(() => formatRecheckInput(bad));
    assert.throws(() => formatVoidInput(bad));
    assert.throws(() => validateRecheckPayload(bad));
    assert.throws(() => validateVoidPayload(bad));
  }
  console.log("ok: recheck and void command grammar round-trips");
}

{
  // Host command handlers only accept a real commandId, publish the updated item
  // and never touch the verdict during a recheck.
  const parent = mkdtempSync(path.join(tmpdir(), "sam-receipt-command-"));
  const stateDir = path.join(parent, "state");
  const work = path.join(parent, "work");
  mkdirSync(stateDir);
  mkdirSync(work);
  const store = createStore(stateDir);
  try {
    writeFileSync(path.join(work, "file.txt"), "bound\n");
    const item = makeDone(store, work, {
      summary: "Ready.", artifacts: [{ kind: "file", path: "file.txt" }],
    }, "Receipt commands");
    accept(store, item.id);
    const published = [];
    const publishItem = async (updated) => {
      published.push(updated);
      return { ok: true, seq: 50 + published.length };
    };
    const recheckDef = createRecheckCommand(store, { locale: "en", publishItem });
    const voidDef = createVoidCommand(store, { locale: "zh", publishItem });
    assert.equal(recheckDef.name, RECHECK_COMMAND);
    assert.equal(recheckDef.definitionId, "superagent-mode.human-receipt-recheck");
    assert.equal(voidDef.name, VOID_COMMAND);
    assert.equal(voidDef.definitionId, "superagent-mode.human-receipt-void");
    assert.ok(recheckDef.description.includes("recheck"));
    assert.ok(voidDef.description.includes("作废"));

    const missingId = await recheckDef.handler({ rawInput: item.id });
    assert.equal(missingId.kind, "error");
    assert.match(missingId.text, /commandId/);
    assert.equal(published.length, 0);

    const badInput = await recheckDef.handler({ commandId: "cmd-x", rawInput: "WI-1 extra" });
    assert.equal(badInput.kind, "error");

    const rechecked = await recheckDef.handler({ commandId: "cmd-recheck-host", rawInput: ` ${item.id} ` });
    assert.equal(rechecked.kind, "success");
    assert.equal(rechecked.sourceEventSeq, 51);
    assert.match(rechecked.text, /same 1\/1/);
    assert.match(rechecked.text, /verdict is unchanged/);
    assert.equal(store.getWorkitem(item.id).acceptance.receipt.lastCheck.commandId, "cmd-recheck-host");
    assert.equal(store.getWorkitem(item.id).acceptance.verdict, "accepted");

    const voidMissingId = await voidDef.handler({ rawInput: item.id });
    assert.equal(voidMissingId.kind, "error");
    assert.match(voidMissingId.text, /commandId/);
    const voided = await voidDef.handler({ commandId: "cmd-void-host", rawInput: item.id });
    assert.equal(voided.kind, "success");
    assert.equal(voided.sourceEventSeq, 52);
    assert.match(voided.text, /已作废/);
    assert.match(voided.text, /仍为 done/);
    assert.equal(store.getWorkitem(item.id).verification.state, "unverified");
    assert.equal(store.getWorkitem(item.id).status, "done");
    assert.equal(store.getWorkitem(item.id).revision, item.revision);
    assert.equal(published[1].acceptance.verdict, "accepted");
    assert.ok(published[1].acceptance.voided);
    console.log("ok: host recheck/void commands validate input, persist, publish and preserve done");
  } finally {
    rmSync(parent, { recursive: true, force: true });
  }
}

console.log("\nreceipt snapshot/recheck/void checks passed");
