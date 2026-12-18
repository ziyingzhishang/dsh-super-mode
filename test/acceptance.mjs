/** Host-command tests for human acceptance, independent of the model tools. */
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import * as nodeModule from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";

import { createStore } from "../lib/store.js";
import { apply as applyCore } from "../core/index.js";
import {
  ACCEPTANCE_COMMAND,
  createAcceptanceCommand,
  formatAcceptanceInput,
  parseAcceptanceInput,
} from "../core/acceptance-command.js";
import { END_COMMAND } from "../core/end-command.js";
import { REWORK_COMMAND } from "../core/rework-command.js";
import { RECHECK_COMMAND, VOID_COMMAND } from "../core/receipt-command.js";

function fixture() {
  const dir = mkdtempSync(path.join(tmpdir(), "sam-accept-"));
  const store = createStore(dir);
  const opened = store.openWorkitem({
    title: "Review the projection",
    request: "Finish the work and make it reviewable.",
    authorization: { basis: "explicit", quote: "Please finish and review it." },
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
      summary: "Host-observed evidence is ready.",
      checks: [{ command: "node test/acceptance.mjs", exitCode: 0, evidence: "not rerun by the store" }],
    },
  });
  const item = store.getWorkitem(opened.id);
  return { dir, store, item, cleanup: () => rmSync(dir, { recursive: true, force: true }) };
}

{
  const parsed = parseAcceptanceInput("  WI-7 accepted 12   checked the evidence\nsecond line  ");
  assert.deepEqual(parsed, {
    id: "WI-7",
    verdict: "accepted",
    basedOnRevision: 12,
    note: "checked the evidence\nsecond line",
  });
  assert.equal(
    formatAcceptanceInput(parsed),
    "WI-7 accepted 12 checked the evidence\nsecond line",
  );
  assert.deepEqual(
    parseAcceptanceInput(formatAcceptanceInput({ ...parsed, verdict: "rejected" })),
    { ...parsed, verdict: "rejected" },
  );
  for (const invalid of [
    "",
    "WI-7 maybe 12 nope",
    "WI-7 accepted nope nope",
    "WI-7 accepted -1 nope",
    "WI-7 accepted 1.5 nope",
    "WI-7 accepted 12,",
    "WI-7 accepted 9007199254740992 nope",
  ]) {
    assert.throws(() => parseAcceptanceInput(invalid), undefined, `must reject ${JSON.stringify(invalid)}`);
  }
  assert.deepEqual(parseAcceptanceInput("WI-7 accepted 12"), {
    id: "WI-7",
    verdict: "accepted",
    basedOnRevision: 12,
    note: "",
  });
  assert.deepEqual(parseAcceptanceInput("WI-7 rejected 12 \n "), {
    id: "WI-7",
    verdict: "rejected",
    basedOnRevision: 12,
    note: "",
  });
  assert.equal(formatAcceptanceInput({ id: "WI-7", verdict: "accepted", basedOnRevision: 12, note: "" }), "WI-7 accepted 12");
  assert.equal(formatAcceptanceInput({ id: "WI-7", verdict: "accepted", basedOnRevision: 12 }), "WI-7 accepted 12");
  assert.equal(ACCEPTANCE_COMMAND, "sam-review");
  console.log("ok: human acceptance input round-trips with an optional note and malformed commands never reach the store");
}

{
  const { dir, store, item, cleanup } = fixture();
  try {
    const published = [];
    const definition = createAcceptanceCommand(store, {
      locale: "en",
      publishItem(updated) {
        published.push(updated);
        return { ok: true, seq: 41 };
      },
    });
    assert.equal(definition.name, "sam-review");
    assert.equal(definition.definitionId, "superagent-mode.human-acceptance");
    assert.ok(definition.description.length > 0);
    assert.ok(definition.input.hint.includes("WI-42"));

    const missingCommand = await definition.handler({
      rawInput: `${item.id} accepted ${item.revision} Missing command id`,
    });
    assert.equal(missingCommand.kind, "error");
    assert.equal(store.getWorkitem(item.id).acceptance, null);

    const result = await definition.handler({
      rawInput: `${item.id} accepted ${item.revision} Checked the host-observed evidence`,
      commandId: "cmd-123",
    });
    assert.equal(result.kind, "success");
    assert.ok(result.text.includes("cmd-123"));
    assert.equal(result.sourceEventSeq, 41, "a verified publication forwards its authoritative event seq");
    const accepted = store.getWorkitem(item.id);
    assert.equal(accepted.acceptance.verdict, "accepted");
    assert.equal(accepted.acceptance.byType, "user");
    assert.equal(accepted.acceptance.by, "local-user");
    assert.equal(accepted.acceptance.basedOnRevision, item.revision);
    assert.equal(accepted.acceptance.note, "Checked the host-observed evidence");
    assert.equal(accepted.acceptance.commandId, "cmd-123");
    assert.equal(accepted.verification.state, "accepted");
    assert.equal(published.length, 1);
    assert.equal(published[0].acceptance.commandId, "cmd-123");

    const stale = await definition.handler({
      rawInput: `${item.id} rejected ${item.revision - 1} This revision is old`,
      commandId: "cmd-stale",
    });
    assert.equal(stale.kind, "error");
    assert.equal(store.getWorkitem(item.id).acceptance.commandId, "cmd-123");

    console.log("ok: the host command records a human acceptance with command provenance and rejects stale revisions");
  } finally {
    cleanup();
  }
}

{
  const { store, item, cleanup } = fixture();
  try {
    const definition = createAcceptanceCommand(store, { locale: "en" });
    const malformed = await definition.handler({ rawInput: "not a valid command", commandId: "cmd-bad" });
    assert.equal(malformed.kind, "error");
    const refused = await definition.handler({
      rawInput: `${item.id} rejected ${item.revision} The evidence does not cover the request`,
      commandId: "cmd-reject",
    });
    assert.equal(refused.kind, "success");
    assert.ok(/not refreshed|重新/.test(refused.text), "missing projection creates an honest success-with-warning");
    assert.equal(store.getWorkitem(item.id).acceptance.verdict, "rejected");
    console.log("ok: projection publication failures are reported without pretending the write failed");
  } finally {
    cleanup();
  }
}

{
  const dir = mkdtempSync(path.join(tmpdir(), "sam-accept-open-"));
  const store = createStore(dir);
  try {
    const opened = store.openWorkitem({
      title: "Still open",
      request: "Not finished yet.",
      authorization: { basis: "explicit", quote: "Write this work item." },
      cwd: dir,
    });
    const definition = createAcceptanceCommand(store, { locale: "en" });
    const refused = await definition.handler({
      rawInput: `${opened.id} accepted ${opened.revision} Too early`,
      commandId: "cmd-too-early",
    });
    assert.equal(refused.kind, "error");
    assert.equal(store.getWorkitem(opened.id).acceptance ?? null, null);
    console.log("ok: the command cannot accept an item that has not reached done");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

{
  const { store, item, cleanup } = fixture();
  try {
    const accepted = store.recordAcceptance(item.id, {
      verdict: "accepted",
      byType: "user",
      by: "local-user",
      basedOnRevision: item.revision,
    });
    assert.equal(accepted.acceptance.note, "");
    assert.equal(accepted.acceptance.verdict, "accepted");
    assert.equal(accepted.verification.state, "accepted");
    assert.throws(
      () => store.recordAcceptance(item.id, {
        verdict: "accepted",
        byType: "user",
        by: "local-user",
        basedOnRevision: item.revision,
        note: 42,
      }),
      /acceptance\.note 必须是字符串/,
    );
    console.log("ok: the store accepts a missing note while still requiring a string when one is supplied");
  } finally {
    cleanup();
  }
}

{
  const { store, item, cleanup } = fixture();
  try {
    const published = [];
    const definition = createAcceptanceCommand(store, {
      locale: "en",
      publishItem(updated) {
        published.push(updated);
        return { ok: true };
      },
    });
    const result = await definition.handler({
      rawInput: `${item.id} accepted ${item.revision}`,
      commandId: "cmd-no-note",
    });
    assert.equal(result.kind, "success");
    assert.equal(result.sourceEventSeq, undefined, "a publication without a seq never fabricates verified feedback");
    const accepted = store.getWorkitem(item.id);
    assert.equal(accepted.acceptance.note, "");
    assert.equal(accepted.acceptance.commandId, "cmd-no-note");
    assert.equal(accepted.verification.state, "accepted");
    assert.equal(published.length, 1);
    assert.equal(published[0].acceptance.note, "");
    console.log("ok: the host command records an acceptance with the note omitted");
  } finally {
    cleanup();
  }
}

{
  const { dir, store, item, cleanup } = fixture();
  const calls = [];
  const sessions = { get(id) { return id === "owner-A" ? { id } : undefined; } };
  const commands = [];
  const registeredTools = [];
  const injected = [];
  let disposed = 0;
  let commandDisposer = null;

  const makeScope = (services) => ({
    ...services,
    effect(fn) {
      const disposer = fn();
      assert.equal(typeof disposer, "function");
      return disposer;
    },
  });
  const ctx = {
    logger: { warn() {} },
    inject(names, callback) {
      injected.push(names);
      if (names.includes("sessions")) callback(makeScope({ sessions }));
      if (names.includes("commands")) {
        callback(makeScope({
          commands: {
            register(definition) {
              commands.push(definition);
              commandDisposer = () => { disposed += 1; };
              return commandDisposer;
            },
          },
        }));
      }
      // This fixture has no sessionProjections service: that injection stays
      // pending, exactly as it does on a CLI host.
    },
    effect(fn) {
      const disposer = fn();
      assert.equal(typeof disposer, "function");
      return disposer;
    },
    tools: {
      register(definition) {
        registeredTools.push(definition);
        return () => {};
      },
    },
    systemPrompt: {
      getSectionOrder() { return 5000; },
      section() { return () => {}; },
    },
  };

  // The host-only session-store import is the one dependency this local test
  // lacks. Replace just that specifier so this exercises the real core
  // wiring and the real projection serializer, without network or a DSH host.
  const source = [
    "export function appendPluginRecord(session, type, payload) {",
    "  globalThis.__samAppendCalls.push({ sessionId: session?.id, type, item: payload?.item });",
    "  return 42;",
    "}",
  ].join("\n");
  const hook = typeof nodeModule.registerHooks === "function"
    ? nodeModule.registerHooks({
        resolve(specifier, context, nextResolve) {
          if (specifier === "@deepseek-ai/dsh-session-store") {
            return { url: `data:text/javascript,${encodeURIComponent(source)}`, shortCircuit: true };
          }
          return nextResolve(specifier, context);
        },
      })
    : null;
  const previous = globalThis.__samAppendCalls;
  globalThis.__samAppendCalls = calls;
  try {
    applyCore(ctx, { stateDir: dir, locale: "en" });
    assert.ok(injected.some((names) => names.includes("commands")), "core optionally injects commands");
    assert.equal(registeredTools.length, 4);
    assert.equal(commands.length, 5, "core registers all five human commands");
    const reworkDefinition = commands.find((entry) => entry.name === REWORK_COMMAND);
    assert.ok(reworkDefinition, "the rework command is registered");
    assert.equal(reworkDefinition.definitionId, "superagent-mode.human-rework");
    const recheckDefinition = commands.find((entry) => entry.name === RECHECK_COMMAND);
    assert.ok(recheckDefinition, "the receipt recheck command is registered");
    assert.equal(recheckDefinition.definitionId, "superagent-mode.human-receipt-recheck");
    const voidDefinition = commands.find((entry) => entry.name === VOID_COMMAND);
    assert.ok(voidDefinition, "the acceptance void command is registered");
    assert.equal(voidDefinition.definitionId, "superagent-mode.human-receipt-void");
    const definition = commands.find((entry) => entry.name === ACCEPTANCE_COMMAND);
    assert.ok(definition, "the acceptance command is registered");
    const endDefinition = commands.find((entry) => entry.name === END_COMMAND);
    assert.ok(endDefinition, "the manual end command is registered");
    assert.equal(endDefinition.definitionId, "superagent-mode.human-end");
    assert.ok(reworkDefinition.description.includes("rework"));
    assert.equal(definition.name, ACCEPTANCE_COMMAND);
    assert.equal(definition.definitionId, "superagent-mode.human-acceptance");
    assert.ok(definition.description.includes("Human acceptance"));

    const result = await definition.handler({
      commandId: "cmd-host-wired",
      rawInput: ` ${item.id} accepted ${item.revision} Checked the host-observed evidence`,
      agent: {},
      attachments: [],
      signal: new AbortController().signal,
    });
    const updated = store.getWorkitem(item.id);
    assert.equal(updated.acceptance.verdict, "accepted");
    assert.equal(updated.acceptance.commandId, "cmd-host-wired");
    assert.equal(updated.verification.state, "accepted");

    if (hook) {
      assert.equal(calls.length, 1, "the owner-session projection received one verified update");
      assert.equal(calls[0].sessionId, "owner-A");
      assert.equal(calls[0].type, "plugin:super-mode/sam-workitem");
      assert.equal(calls[0].item.acceptance.commandId, "cmd-host-wired");
      assert.equal(result.kind, "success");
      assert.ok(result.text.includes("cmd-host-wired"));
      assert.equal(result.sourceEventSeq, 42, "the real appendPluginRecord seq reaches the command result");
    } else {
      // Older Node versions do not expose synchronous module hooks. The write
      // still has to be recorded; only the publication assertion is skipped.
      assert.equal(result.kind, "success");
      assert.match(result.text, /not refreshed/);
    }
    commandDisposer();
    assert.equal(disposed, 1, "cores's scoped effect owns the command disposer");
    console.log("ok: core registers /sam-review on the commands service and refreshes the owner session");
  } finally {
    globalThis.__samAppendCalls = previous;
    hook?.deregister?.();
    cleanup();
  }
}

console.log("\nacceptance command checks passed");
