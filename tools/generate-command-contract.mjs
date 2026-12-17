#!/usr/bin/env node
// Zero-dependency generator: emits the machine-readable command contract as
// JSON, derived from lib/command-contract.js (the single source of truth).
//
// Usage:
//   node tools/generate-command-contract.mjs                 # stdout
//   node tools/generate-command-contract.mjs --out docs/command-contract.json
//
// The JSON snapshot is checked into the repo so tooling and the client-side
// copy can consume the contract without importing the module. test/command-contract.mjs
// asserts the snapshot stays in sync with the module (re-generate → identical).

import fs from "node:fs";
import { COMMAND_CONTRACT } from "../lib/command-contract.js";

const SNAPSHOT_SCHEMA = 1;

const payload = JSON.stringify(
  {
    schema: SNAPSHOT_SCHEMA,
    commands: COMMAND_CONTRACT,
  },
  null,
  2,
) + "\n";

const outIndex = process.argv.indexOf("--out");
const outPath = outIndex !== -1 ? process.argv[outIndex + 1] : null;
if (outPath) {
  fs.writeFileSync(outPath, payload);
} else {
  process.stdout.write(payload);
}
