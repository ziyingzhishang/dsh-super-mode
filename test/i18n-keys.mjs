/**
 * S-18: i18n key coverage and conflict contract.
 *
 * Dependency-free. It reads client.js as TEXT and extracts the three message
 * dictionaries (MESSAGES, EXTRA_MESSAGES, INBOX_MESSAGES) directly from their
 * object literals, so it can prove two facts the merged `client.MESSAGES`
 * export silently hides:
 *
 *   1. The zh/en key sets of every dictionary — and of the merged result —
 *      are identical, and the merged set is the committed 178-key inventory.
 *   2. No key is defined twice inside one dictionary, and no key is redefined
 *      across dictionaries (a later `Object.assign` would silently overwrite
 *      the earlier translation).
 *
 * A committed snapshot (docs/i18n-keys.snapshot.json) locks the exact key
 * inventory, so an accidental rename/addition/removal fails this test even
 * when zh and en stay in step. A self-check proves the parity assertion
 * actually catches a dropped English key.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const here = fileURLToPath(new URL("..", import.meta.url));
const clientSource = readFileSync(new URL("../client.js", import.meta.url), "utf8");

// ---------------------------------------------------------------------------
// Brace-match an object literal from a source region (string-aware), returning
// the literal's source text. `fromIndex` points at or before the opening `{`.
// ---------------------------------------------------------------------------
function extractObjectLiteral(source, fromIndex) {
  const braceStart = source.indexOf("{", fromIndex);
  assert.notEqual(braceStart, -1, "object literal opens");
  let depth = 0;
  let inString = false;
  let quote = "";
  let escaped = false;
  let end = -1;
  for (let i = braceStart; i < source.length; i += 1) {
    const char = source[i];
    if (inString) {
      if (escaped) { escaped = false; continue; }
      if (char === "\\") { escaped = true; continue; }
      if (char === quote) { inString = false; }
      continue;
    }
    if (char === '"' || char === "'") { inString = true; quote = char; continue; }
    if (char === "{") { depth += 1; continue; }
    if (char === "}") {
      depth -= 1;
      if (depth === 0) { end = i + 1; break; }
    }
  }
  assert.notEqual(end, -1, "object literal is balanced");
  return source.slice(braceStart, end);
}

// ---------------------------------------------------------------------------
// Extract a `const NAME = { ... };` object literal, evaluate it, and keep the
// source text of each per-locale sub-object for duplicate-key detection.
// ---------------------------------------------------------------------------
function extractDict(name) {
  const declaration = `const ${name} = `;
  const start = clientSource.indexOf(declaration);
  assert.notEqual(start, -1, `${name} is declared in client.js`);
  const literal = extractObjectLiteral(clientSource, start);
  const value = new Function(`return (${literal})`)();
  assert.equal(typeof value, "object", `${name} evaluates to an object`);

  const blocks = {};
  for (const locale of Object.keys(value)) {
    const marker = literal.indexOf(`${locale}:`);
    assert.notEqual(marker, -1, `${name} carries a ${locale} block`);
    blocks[locale] = extractObjectLiteral(literal, marker);
  }
  return { literal, value, blocks };
}

const dictionaries = {
  MESSAGES: extractDict("MESSAGES"),
  EXTRA_MESSAGES: extractDict("EXTRA_MESSAGES"),
  INBOX_MESSAGES: extractDict("INBOX_MESSAGES"),
};

const LOCALES = ["zh", "en"];

// ---------------------------------------------------------------------------
// 1. Every dictionary keeps its two locales on the same key set.
// ---------------------------------------------------------------------------
for (const [name, dict] of Object.entries(dictionaries)) {
  for (const locale of LOCALES) {
    assert.ok(dict.value[locale] && typeof dict.value[locale] === "object",
      `${name}.${locale} is present`);
  }
  assert.deepEqual(
    Object.keys(dict.value.zh).sort(),
    Object.keys(dict.value.en).sort(),
    `${name}: zh/en must expose the same keys`,
  );
}

// ---------------------------------------------------------------------------
// 2. No duplicate key inside one locale of one dictionary. Each per-locale
//    source block is scanned for `"key":` occurrences (values are never
//    followed by a colon), so a key defined twice — which JS and the later
//    Object.assign silently overwrite — is caught even though evaluation keeps
//    only the last value.
// ---------------------------------------------------------------------------
for (const [name, dict] of Object.entries(dictionaries)) {
  for (const locale of Object.keys(dict.value)) {
    const counts = new Map();
    for (const match of dict.blocks[locale].matchAll(/"([^"]+)":/g)) {
      const key = match[1];
      counts.set(key, (counts.get(key) || 0) + 1);
    }
    const duplicates = [...counts.entries()].filter(([, count]) => count > 1);
    assert.deepEqual(
      duplicates.map(([key, count]) => `${key} (x${count})`),
      [],
      `${name}.${locale}: no key may be declared twice`,
    );
  }
}

// ---------------------------------------------------------------------------
// 3. No key is redefined across dictionaries. A key present in both
//    EXTRA_MESSAGES and MESSAGES (or INBOX_MESSAGES and either earlier dict)
//    would be silently overwritten by the Object.assign merge.
// ---------------------------------------------------------------------------
for (const locale of LOCALES) {
  const base = new Set(Object.keys(dictionaries.MESSAGES.value[locale]));
  const extra = new Set(Object.keys(dictionaries.EXTRA_MESSAGES.value[locale]));
  const inbox = new Set(Object.keys(dictionaries.INBOX_MESSAGES.value[locale]));

  assert.deepEqual([...base].filter((key) => extra.has(key)), [],
    `EXTRA_MESSAGES.${locale} must not redefine a MESSAGES key`);
  assert.deepEqual([...base].filter((key) => inbox.has(key)), [],
    `INBOX_MESSAGES.${locale} must not redefine a MESSAGES key`);
  assert.deepEqual([...extra].filter((key) => inbox.has(key)), [],
    `INBOX_MESSAGES.${locale} must not redefine an EXTRA_MESSAGES key`);
}

// ---------------------------------------------------------------------------
// 4. The merged dictionary is the committed 264-key inventory, and zh/en stay
//    identical after the merge. The parity check lives in a helper so the
//    self-check below can prove it actually fires.
// ---------------------------------------------------------------------------
function merged(locale) {
  return {
    ...dictionaries.MESSAGES.value[locale],
    ...dictionaries.EXTRA_MESSAGES.value[locale],
    ...dictionaries.INBOX_MESSAGES.value[locale],
  };
}
function assertKeyParity(zhTable, enTable) {
  assert.deepEqual(
    Object.keys(zhTable).sort(),
    Object.keys(enTable).sort(),
    "merged zh/en dictionaries must expose the same keys",
  );
}

const zhTable = merged("zh");
const enTable = merged("en");
assertKeyParity(zhTable, enTable);

const zhKeys = Object.keys(zhTable).sort();
const snapshot = JSON.parse(readFileSync(new URL("../docs/i18n-keys.snapshot.json", import.meta.url), "utf8"));
assert.equal(snapshot.count, 264, "the merged dictionary has the committed 264 keys");
assert.deepEqual(snapshot.keys, zhKeys,
  "the merged key inventory matches docs/i18n-keys.snapshot.json");
assert.equal(zhKeys.length, 264, "the merged dictionary exposes exactly 264 keys");

// ---------------------------------------------------------------------------
// 5. Self-check: the parity assertion must actually catch a dropped key.
//    Remove one English translation from an otherwise-correct merged table and
//    prove both that the key set differs and that assertKeyParity throws.
// ---------------------------------------------------------------------------
{
  const tampered = merged("en");
  delete tampered["panel.title"];
  assert.notDeepEqual(Object.keys(tampered).sort(), zhKeys,
    "self-check: dropping an English key changes the merged key set");
  assert.throws(() => assertKeyParity(zhTable, tampered),
    "self-check: the parity assertion catches a missing English key");
}

console.log(`ok: i18n keys are covered and conflict-free (${zhKeys.length} keys, zh/en in lockstep)`);
