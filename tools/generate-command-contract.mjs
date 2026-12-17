#!/usr/bin/env node
// Zero-dependency generator: emits two artifacts from lib/command-contract.js,
// the single source of truth for the human-command text contract:
//
//   1. the machine-readable JSON snapshot (docs/command-contract.json) for
//      tooling that cannot import the module;
//   2. the browser-dock copy (a marked region in client.js) — the same source
//      with `export ` prefixes stripped, so the dependency-free client loader
//      can reuse the identical parse/format/validate functions without
//      importing a sibling file.
//
// Usage:
//   node tools/generate-command-contract.mjs                    # JSON snapshot to stdout
//   node tools/generate-command-contract.mjs --out docs/command-contract.json
//   node tools/generate-command-contract.mjs --client           # client copy to stdout
//   node tools/generate-command-contract.mjs --inject-client client.js
//
// test/command-contract.mjs asserts the JSON snapshot is in sync with the
// module; test/client.mjs asserts the inlined client copy is byte-identical to
// renderClientContract() and behaviorally identical to lib/command-contract.js.

import fs from "node:fs";
import { pathToFileURL } from "node:url";
import { COMMAND_CONTRACT } from "../lib/command-contract.js";

const SNAPSHOT_SCHEMA = 1;

/** JSON snapshot: the contract descriptor expressed as data. */
export function renderSnapshot() {
  return JSON.stringify(
    {
      schema: SNAPSHOT_SCHEMA,
      commands: COMMAND_CONTRACT,
    },
    null,
    2,
  ) + "\n";
}

/**
 * Browser-dock copy: the lib source with its `export ` prefixes stripped. The
 * result is a self-contained block of `const`/`function` declarations that is
 * valid inside the client factory closure. Only `export const` and
 * `export function` are supported — anything else fails loudly so a future
 * lib edit cannot silently drift the client copy.
 */
export function renderClientContract() {
  const source = fs.readFileSync(new URL("../lib/command-contract.js", import.meta.url), "utf8");
  const forms = [...source.matchAll(/^export\s+(\S+)/gm)].map((match) => match[1]);
  for (const form of forms) {
    if (form !== "const" && form !== "function") {
      throw new Error(`client-contract transform does not support "export ${form}"`);
    }
  }
  const body = source.replace(/^export\s+/gm, "");
  if (/^\s*export\b/m.test(body)) {
    throw new Error("client-contract transform left an `export` token behind");
  }
  return body.trimEnd() + "\n";
}

/** Marker pair that brackets the generated copy inside client.js. */
export const CLIENT_MARKERS = {
  begin: "// === BEGIN command-contract (generated from lib/command-contract.js; do not edit) ===",
  end: "// === END command-contract ===",
};

/** Rewrite the marked region of client.js with the current generated copy. */
export function injectClientContract(clientPath) {
  const source = fs.readFileSync(clientPath, "utf8");
  const begin = source.indexOf(CLIENT_MARKERS.begin);
  const end = source.indexOf(CLIENT_MARKERS.end);
  if (begin === -1 || end === -1 || end <= begin) {
    throw new Error("client.js is missing the command-contract marker pair");
  }
  // Reuse the begin-marker line's leading whitespace as the factory-body indent
  // so the copy and both markers sit at the same level as the surrounding code.
  const lineStart = source.lastIndexOf("\n", begin) + 1;
  const indent = source.slice(lineStart, begin);
  const body = renderClientContract()
    .split("\n")
    .map((line) => (line === "" ? line : indent + line))
    .join("\n");
  const replaced = source.slice(0, lineStart)
    + indent + CLIENT_MARKERS.begin + "\n"
    + body
    + indent + CLIENT_MARKERS.end
    + source.slice(end + CLIENT_MARKERS.end.length);
  fs.writeFileSync(clientPath, replaced);
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  const flagIndex = (flag) => process.argv.indexOf(flag);
  const outIndex = flagIndex("--out");
  const clientIndex = flagIndex("--client");
  const injectIndex = flagIndex("--inject-client");
  if (outIndex !== -1) {
    fs.writeFileSync(process.argv[outIndex + 1], renderSnapshot());
  } else if (clientIndex !== -1) {
    process.stdout.write(renderClientContract());
  } else if (injectIndex !== -1) {
    injectClientContract(process.argv[injectIndex + 1]);
  } else {
    process.stdout.write(renderSnapshot());
  }
}
