/**
 * Command-contract tests: the human-command text contract must be defined in
 * exactly one place (lib/command-contract.js), reused by core, byte-identical
 * to the existing wire format, and keep its generated JSON snapshot in sync.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

import {
  ACCEPTANCE_COMMAND,
  ACCEPTANCE_VERDICTS,
  END_COMMAND,
  COMMAND_CONTRACT,
  formatAcceptanceInput,
  parseAcceptanceInput,
  validateAcceptancePayload,
  formatEndInput,
  parseEndInput,
  validateEndPayload,
} from "../lib/command-contract.js";

import {
  ACCEPTANCE_COMMAND as coreAcceptanceCommand,
  formatAcceptanceInput as coreFormatAcceptance,
  parseAcceptanceInput as coreParseAcceptance,
} from "../core/acceptance-command.js";

import {
  END_COMMAND as coreEndCommand,
  formatEndInput as coreFormatEnd,
  parseEndInput as coreParseEnd,
} from "../core/end-command.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

// ---------------------------------------------------------------------------
// 1. Single source of truth: core re-exports must be the very same functions.
// ---------------------------------------------------------------------------
{
  assert.strictEqual(coreAcceptanceCommand, ACCEPTANCE_COMMAND);
  assert.strictEqual(coreFormatAcceptance, formatAcceptanceInput);
  assert.strictEqual(coreParseAcceptance, parseAcceptanceInput);
  assert.strictEqual(coreEndCommand, END_COMMAND);
  assert.strictEqual(coreFormatEnd, formatEndInput);
  assert.strictEqual(coreParseEnd, parseEndInput);
  console.log("ok: core re-exports the single contract module (no duplicated definition)");
}

// ---------------------------------------------------------------------------
// 2. Byte-identical acceptance wire format (mirrors test/acceptance.mjs).
// ---------------------------------------------------------------------------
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
  assert.equal(formatAcceptanceInput({ id: "WI-7", verdict: "accepted", basedOnRevision: 12, note: "" }), "WI-7 accepted 12");
  assert.equal(formatAcceptanceInput({ id: "WI-7", verdict: "accepted", basedOnRevision: 12 }), "WI-7 accepted 12");
  assert.equal(ACCEPTANCE_COMMAND, "sam-review");
  assert.deepEqual(ACCEPTANCE_VERDICTS, ["accepted", "rejected"]);
  console.log("ok: acceptance format/parse is byte-identical to the existing wire format");
}

// ---------------------------------------------------------------------------
// 3. Byte-identical end wire format (mirrors test/end.mjs).
// ---------------------------------------------------------------------------
{
  assert.deepEqual(parseEndInput(" WI-9   no longer needed\nsecond line  "), {
    id: "WI-9",
    reason: "no longer needed\nsecond line",
  });
  assert.deepEqual(parseEndInput("WI-9"), { id: "WI-9", reason: "" });
  assert.equal(formatEndInput({ id: "WI-9" }), "WI-9");
  assert.equal(formatEndInput({ id: " WI-9 ", reason: "  later  " }), "WI-9 later");
  assert.equal(formatEndInput({ id: "WI-9", reason: "line one\nline two" }), "WI-9 line one\nline two");
  assert.throws(() => formatEndInput({ id: "WI 9" }));
  assert.equal(END_COMMAND, "sam-end");
  console.log("ok: end format/parse is byte-identical to the existing wire format");
}

// ---------------------------------------------------------------------------
// 4. Round-trip.
// ---------------------------------------------------------------------------
{
  for (const verdict of ACCEPTANCE_VERDICTS) {
    const note = "note with   spaces\nand a second line";
    const original = { id: "WI-1", verdict, basedOnRevision: 7, note };
    assert.deepEqual(parseAcceptanceInput(formatAcceptanceInput(original)), original);
  }
  const end = { id: "WI-2", reason: "reason with   spaces\nand a second line" };
  assert.deepEqual(parseEndInput(formatEndInput(end)), end);
  console.log("ok: acceptance and end payloads round-trip exactly");
}

// ---------------------------------------------------------------------------
// 5. Invalid input: missing fields, invalid revision, unknown fields.
// ---------------------------------------------------------------------------
{
  // Missing/invalid acceptance inputs (mirrors test/acceptance.mjs invalid set).
  for (const invalid of [
    "",
    "WI-7 maybe 12 nope",
    "WI-7 accepted nope nope",
    "WI-7 accepted -1 nope",
    "WI-7 accepted 1.5 nope",
    "WI-7 accepted 12,",
    "WI-7 accepted 9007199254740992 nope",
    "accepted 12",              // missing id
    "WI-7 accepted",            // missing revision
  ]) {
    assert.throws(() => parseAcceptanceInput(invalid), undefined, `must reject ${JSON.stringify(invalid)}`);
  }
  for (const invalid of ["", "   ", null, undefined]) {
    assert.throws(() => parseEndInput(invalid));
  }

  // Validator rejects missing required fields and wrong types.
  assert.throws(() => validateAcceptancePayload({ verdict: "accepted", basedOnRevision: 1 }), /id/);
  assert.throws(() => validateAcceptancePayload({ id: "WI-1", basedOnRevision: 1 }), /验收结论/);
  assert.throws(() => validateAcceptancePayload({ id: "WI-1", verdict: "maybe", basedOnRevision: 1 }), /验收结论/);
  assert.throws(() => validateAcceptancePayload({ id: "WI-1", verdict: "accepted" }), /revision/);
  assert.throws(() => validateAcceptancePayload({ id: "WI-1", verdict: "accepted", basedOnRevision: -1 }), /revision/);
  assert.throws(() => validateAcceptancePayload({ id: "WI-1", verdict: "accepted", basedOnRevision: 1.5 }), /revision/);
  assert.throws(() => validateAcceptancePayload({ id: "WI-1", verdict: "accepted", basedOnRevision: 1, note: 42 }), /备注/);
  assert.throws(() => validateEndPayload({ reason: "x" }), /id/);
  assert.throws(() => validateEndPayload({ id: "WI-1", reason: 42 }), /原因/);

  // Unknown/extra fields are ignored by format (serialization reads known keys only).
  assert.equal(
    formatAcceptanceInput({ id: "WI-7", verdict: "accepted", basedOnRevision: 12, note: "", extra: "ignored", another: 1 }),
    "WI-7 accepted 12",
  );
  assert.equal(
    formatEndInput({ id: "WI-9", reason: "x", unknown: true }),
    "WI-9 x",
  );
  // Unknown fields are accepted by validators (they only check the known ones).
  assert.deepEqual(
    validateAcceptancePayload({ id: "WI-7", verdict: "accepted", basedOnRevision: 12, unknown: true }),
    { id: "WI-7", verdict: "accepted", basedOnRevision: 12, unknown: true },
  );
  console.log("ok: missing fields, invalid revisions and unknown fields are handled");
}

// ---------------------------------------------------------------------------
// 6. Escaping: trailing free text keeps internal whitespace and newlines.
// ---------------------------------------------------------------------------
{
  const multiline = "first line\nsecond line\n  indented tail  ";
  assert.equal(
    formatAcceptanceInput({ id: "WI-1", verdict: "accepted", basedOnRevision: 3, note: multiline }),
    "WI-1 accepted 3 first line\nsecond line\n  indented tail",
  );
  assert.equal(
    formatEndInput({ id: "WI-1", reason: multiline }),
    "WI-1 first line\nsecond line\n  indented tail",
  );
  console.log("ok: trailing note/reason preserves internal whitespace and newlines, trimming only the ends");
}

// ---------------------------------------------------------------------------
// 7. Locale independence: the wire format never depends on zh/en UI copy.
// ---------------------------------------------------------------------------
{
  const payload = { id: "WI-1", verdict: "rejected", basedOnRevision: 9, note: "no" };
  const a = formatAcceptanceInput(payload);
  const b = formatAcceptanceInput(payload);
  assert.equal(a, b);
  assert.equal(a, "WI-1 rejected 9 no");
  assert.equal(ACCEPTANCE_COMMAND, "sam-review");
  assert.equal(END_COMMAND, "sam-end");
  // The contract descriptor carries no locale field at all.
  assert.equal("locale" in COMMAND_CONTRACT[ACCEPTANCE_COMMAND], false);
  assert.equal("locale" in COMMAND_CONTRACT[END_COMMAND], false);
  console.log("ok: the command text contract is locale-independent (zh/en unaffected)");
}

// ---------------------------------------------------------------------------
// 8. Generated snapshot stays in sync with the module.
// ---------------------------------------------------------------------------
{
  const snapshotPath = path.join(root, "docs", "command-contract.json");
  const snapshot = JSON.parse(readFileSync(snapshotPath, "utf8"));
  assert.equal(snapshot.schema, 1);
  assert.deepEqual(snapshot.commands, COMMAND_CONTRACT);
  console.log("ok: docs/command-contract.json is in sync with lib/command-contract.js");
}

console.log("\ncommand contract checks passed");
