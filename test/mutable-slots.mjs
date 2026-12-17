/**
 * S-06 structural contract: mutable, non-rendering slots that live across
 * renders must be `useRef` values (never `useState`). The old code took only the
 * value of `useState(init)` and never called its setter, so it did not cause
 * extra renders; "fewer renders" was therefore never the right acceptance
 * signal. The contract we can actually hold is structural and testable:
 *
 *   1. the six cross-render mutable slots are declared with `useRef`;
 *   2. none of them is bound to a React `useState` tuple;
 *   3. the existing hook-order tests (test/client.mjs, test/hook-first-null.mjs)
 *      continue to prove render-time hooks stay unconditional and ordered.
 *
 * If someone later moves one of these slots back to `useState`, this test fails
 * even if the unused setter happens not to change render behavior today.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const source = fs.readFileSync(path.join(root, "client/src/components.js"), "utf8");

const MUTABLE_SLOTS = ["panelRef", "attachPanel", "geometryApi", "scrollMemory", "rowIndex", "registerRow"];

// Capture both `const name = useRef(...)` and `const name = React.useRef(...)`.
const useRefDecls = new Set(
  [...source.matchAll(/const\s+([A-Za-z_$][\w$]*)\s*=\s*(?:React\.)?useRef\s*\(/g)].map((m) => m[1]),
);
const useStateTuples = [...source.matchAll(/const\s+\[\s*([A-Za-z_$][\w$]*)\s*,\s*([A-Za-z_$][\w$]*)\s*\]\s*=\s*React\.useState\s*\(/g)]
  .map((m) => ({ value: m[1], setter: m[2] }));

for (const name of MUTABLE_SLOTS) {
  assert.ok(useRefDecls.has(name), `S-06: mutable slot ${name} must be declared with useRef`);
  assert.equal(
    useStateTuples.some((tuple) => tuple.value === name || tuple.setter === name),
    false,
    `S-06: mutable slot ${name} must not be a useState tuple`,
  );
}

// The slots are stable containers: every `useRef` call must be unconditional
// (inside the one component body, not under a conditional branch). The hook
// sequence suites already enforce this at runtime; this source guard keeps the
// static declaration easy to find for future edits.
for (const name of MUTABLE_SLOTS) {
  const declaration = source.match(new RegExp(`const\\s+${name}\\s*=\\s*(?:React\\.)?useRef\\s*\\(`));
  assert.ok(declaration, `S-06: declaration for ${name} is present`);
}

// Render-state slots remain allowed; guard only the known cross-render mutable
// container names, so the contract is explicit rather than a blanket ban.
const stateValues = new Set(useStateTuples.map((tuple) => tuple.value));
for (const expectedState of ["filter", "openId", "collapsed", "panelNode", "drafts"]) {
  assert.ok(stateValues.has(expectedState), `S-06: render state ${expectedState} stays React state`);
}

console.log("mutable-slots checks passed: 6 mutable slots are useRef, render state stays useState");
