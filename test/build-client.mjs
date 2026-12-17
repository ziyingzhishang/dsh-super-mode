/**
 * Synthetic fixture tests for tools/build-client.mjs (S-03, ADR-0004).
 *
 * Exercises the real assembler against inline CommonJS module bodies written to
 * a temp directory — NOT the future client/src, and without touching client.js /
 * test/client.mjs / package.json. Covers:
 *
 *   1. single mode: the entry factory's require is invoked only with "react";
 *   2. chunks mode: entry deps list every chunk; each client.<name>.js registers
 *      itself exactly once with the matching `chunk` field;
 *   3. chunks actually wire up end-to-end (host require resolves the chunks);
 *   4. deterministic output (rebuild is byte-identical);
 *   5. export-contract validation (a missing declared export is a hard error);
 *   6. idempotent emission (exactly one __ModuleLoader__.load per file);
 *   7. the --check path still locks the current single-file contract.
 */
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, rmSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

import {
  DEFAULT_MANIFEST,
  buildSingle,
  buildChunks,
  checkCurrentContract,
} from "../tools/build-client.mjs";

// ---------------------------------------------------------------------------
// Synthetic sources (inline CommonJS bodies matching DEFAULT_MANIFEST exports)
// ---------------------------------------------------------------------------
const SOURCES = {
  "i18n.js": [
    `var MESSAGES = { "dock.title": "Workitems", "dock.empty": "Nothing yet" };`,
    `function resolveLocale(locale) { return locale || "en"; }`,
    `module.exports = { MESSAGES: MESSAGES, resolveLocale: resolveLocale };`,
  ].join("\n"),
  "styles.js": [
    `var STYLE_TEXT = ".sam-panel{}";`,
    `var INBOX_STYLE = ".sam-inbox{}";`,
    `var BREAKPOINTS = { narrow: 768 };`,
    `module.exports = { STYLE_TEXT: STYLE_TEXT, INBOX_STYLE: INBOX_STYLE, BREAKPOINTS: BREAKPOINTS };`,
  ].join("\n"),
  "geometry.js": [
    `function SamPanelGeometry() { this.ready = true; }`,
    `module.exports = { SamPanelGeometry: SamPanelGeometry };`,
  ].join("\n"),
  "components.js": [
    `var i18n = require("./client.i18n.js");`,
    `var styles = require("./client.styles.js");`,
    `var geometry = require("./client.geometry.js");`,
    `function SamWorkitemDock() { return !!(i18n.MESSAGES && styles.BREAKPOINTS && geometry.SamPanelGeometry); }`,
    `function SamWorkitemDetails() {}`,
    `function workitemBucket(items) { return items || []; }`,
    `function sortedWorkitems(items) { return items || []; }`,
    `function dockSummary(items) { return (items || []).length; }`,
    `function timestampKey(t) { return String(t); }`,
    `function createAcceptanceSubmitter() { return function () {}; }`,
    `function createEndSubmitter() { return function () {}; }`,
    `function createArtifactOpener() { return function () {}; }`,
    `function artifactTarget(a) { return a; }`,
    `function fileAddressFor(p) { return p; }`,
    `var PROJECTION_KEY = "projection";`,
    `module.exports = {`,
    `  SamWorkitemDock: SamWorkitemDock, SamWorkitemDetails: SamWorkitemDetails,`,
    `  workitemBucket: workitemBucket, sortedWorkitems: sortedWorkitems,`,
    `  dockSummary: dockSummary, timestampKey: timestampKey,`,
    `  createAcceptanceSubmitter: createAcceptanceSubmitter, createEndSubmitter: createEndSubmitter,`,
    `  createArtifactOpener: createArtifactOpener, artifactTarget: artifactTarget,`,
    `  fileAddressFor: fileAddressFor, PROJECTION_KEY: PROJECTION_KEY,`,
    `};`,
  ].join("\n"),
  "entry.js": [
    `var React = require("react");`,
    `var i18n = require("./client.i18n.js");`,
    `var styles = require("./client.styles.js");`,
    `var geometry = require("./client.geometry.js");`,
    `var components = require("./client.components.js");`,
    `function inject() {}`,
    `function apply(ctx) {`,
    `  return Boolean(React && i18n.resolveLocale && styles.STYLE_TEXT && geometry.SamPanelGeometry && components.SamWorkitemDock);`,
    `}`,
    `module.exports = {`,
    `  inject: inject, apply: apply,`,
    `  MESSAGES: i18n.MESSAGES,`,
    `  PROJECTION_KEY: components.PROJECTION_KEY,`,
    `  STYLE_TEXT: styles.STYLE_TEXT, INBOX_STYLE: styles.INBOX_STYLE, BREAKPOINTS: styles.BREAKPOINTS,`,
    `  resolveLocale: i18n.resolveLocale,`,
    `  timestampKey: components.timestampKey,`,
    `  workitemBucket: components.workitemBucket, sortedWorkitems: components.sortedWorkitems,`,
    `  dockSummary: components.dockSummary,`,
    `  SamWorkitemDock: components.SamWorkitemDock, SamWorkitemDetails: components.SamWorkitemDetails,`,
    `  createAcceptanceSubmitter: components.createAcceptanceSubmitter, createEndSubmitter: components.createEndSubmitter,`,
    `  createArtifactOpener: components.createArtifactOpener,`,
    `  artifactTarget: components.artifactTarget, fileAddressFor: components.fileAddressFor,`,
    `};`,
  ].join("\n"),
};

function makeFixture() {
  const srcDir = mkdtempSync(join(tmpdir(), "build-client-"));
  for (const [file, body] of Object.entries(SOURCES)) writeFileSync(join(srcDir, file), body);
  return srcDir;
}

function countLoads(text) {
  return (text.match(/__ModuleLoader__\.load\(/g) || []).length;
}

function registrationsOf(text) {
  const registrations = [];
  // eslint-disable-next-line no-new-func
  new Function("window", text)({ __ModuleLoader__: { load: (value) => registrations.push(value) } });
  return registrations;
}

const ReactStub = { createElement: () => ({}), Fragment: Symbol("fragment") };
const ALL_ENTRY_EXPORTS = DEFAULT_MANIFEST.entry.exports;
const ALL_CHUNKS = DEFAULT_MANIFEST.modules.map((m) => m.chunk);

// ---------------------------------------------------------------------------
let srcDir;
try {
  srcDir = makeFixture();

  // 1. single mode: only "react" reaches the outer require.
  {
    const single = buildSingle(DEFAULT_MANIFEST, srcDir);
    assert.equal(countLoads(single), 1, "single output registers exactly once");
    assert.ok(!/\n  chunk: /.test(single), "single output must not carry a chunk field");
    const [spec] = registrationsOf(single);
    assert.equal(spec.id, DEFAULT_MANIFEST.id, "single entry id matches manifest");
    assert.equal(spec.chunk, undefined, "single entry is the entry (no chunk field)");

    const required = [];
    const client = spec.factory((name) => { required.push(name); return ReactStub; });
    assert.deepEqual([...new Set(required)], ["react"], "single mode: outer require is called only with 'react'");
    for (const key of ALL_ENTRY_EXPORTS) assert.ok(key in client, `single entry exports ${key}`);
    assert.equal(client.apply({}), true, "single apply() wires every module through the local shim");
    console.log("ok: single mode — require unique to 'react', all exports wired");
  }

  // 2 + 3. chunks mode: self-registration + end-to-end wiring.
  let files;
  {
    files = buildChunks(DEFAULT_MANIFEST, srcDir);
    assert.deepEqual(Object.keys(files).sort(), ["client.js", ...ALL_CHUNKS].sort(), "chunks emit entry + one file per module");

    const [entrySpec] = registrationsOf(files["client.js"]);
    assert.equal(entrySpec.chunk, undefined, "chunks entry has no chunk field");
    assert.deepEqual(entrySpec.deps, ALL_CHUNKS.map((c) => `./${c}`), "entry deps list every chunk in order");

    for (const chunk of ALL_CHUNKS) {
      const regs = registrationsOf(files[chunk]);
      assert.equal(regs.length, 1, `${chunk} self-registers exactly once`);
      assert.equal(regs[0].chunk, chunk, `${chunk} carries its own chunk name`);
      assert.equal(regs[0].id, DEFAULT_MANIFEST.id, `${chunk} id matches manifest id`);
    }

    // Host-style require: resolve "./client.<name>.js" to the chunk's exports.
    const chunkSpecs = {};
    for (const chunk of ALL_CHUNKS) [chunkSpecs[chunk]] = registrationsOf(files[chunk]);
    const cache = new Map();
    const hostRequire = (spec) => {
      if (spec === "react") return ReactStub;
      const chunk = spec.slice(2);
      if (cache.has(chunk)) return cache.get(chunk);
      assert.ok(chunkSpecs[chunk], `chunk ${chunk} is registered before use`);
      const exported = chunkSpecs[chunk].factory(hostRequire);
      cache.set(chunk, exported);
      return exported;
    };
    const [entryReg] = registrationsOf(files["client.js"]);
    const client = entryReg.factory(hostRequire);
    for (const key of ALL_ENTRY_EXPORTS) assert.ok(key in client, `chunks entry exports ${key}`);
    assert.equal(client.apply({}), true, "chunks apply() wires modules through the host require");
    console.log("ok: chunks mode — eager deps + self-registration + end-to-end wiring");
  }

  // 4. deterministic output.
  {
    assert.equal(buildSingle(DEFAULT_MANIFEST, srcDir), buildSingle(DEFAULT_MANIFEST, srcDir), "single rebuild is byte-identical");
    assert.deepEqual(buildChunks(DEFAULT_MANIFEST, srcDir), buildChunks(DEFAULT_MANIFEST, srcDir), "chunks rebuild is byte-identical");
    console.log("ok: deterministic — repeat builds are byte-identical");
  }

  // 5. export-contract validation: a declared-but-missing export is a hard error.
  {
    const bad = JSON.parse(JSON.stringify(DEFAULT_MANIFEST));
    bad.modules[0].exports = ["MESSAGES", "resolveLocale", "MISSING_EXPORT"];
    assert.throws(
      () => buildSingle(bad, srcDir),
      /export contract violation.*MISSING_EXPORT/,
      "a declared export missing from the source must fail the build",
    );
    console.log("ok: export contract — missing export fails the build");
  }

  // 6. idempotent emission: exactly one registration per emitted file.
  {
    for (const [name, text] of Object.entries(files)) {
      assert.equal(countLoads(text), 1, `${name} has exactly one __ModuleLoader__.load (no duplicate boilerplate)`);
    }
    console.log("ok: idempotent — one __ModuleLoader__.load per emitted file");
  }

  // 7. --check still locks the current single-file contract.
  {
    await checkCurrentContract(ALL_ENTRY_EXPORTS);
    console.log("ok: --check locks the current single-file contract");
  }

  console.log("\nbuild-client checks passed");
} finally {
  if (srcDir) rmSync(srcDir, { recursive: true, force: true });
}
