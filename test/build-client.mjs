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
 *
 * And, against the REAL client/src sources:
 *
 *   8. directory contract: every file named by DEFAULT_MANIFEST exists;
 *   9. style equivalence: building the real client/src reproduces the committed
 *      client.js STYLE_TEXT / INBOX_STYLE / BREAKPOINTS byte-for-byte, with the
 *      multi-line INBOX_STYLE rules staying flush-left (verbatim emission).
 */
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, rmSync, existsSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath, pathToFileURL } from "node:url";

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
    `function asTranslator() { return function (k) { return k; }; }`,
    `function timeText(t) { return String(t); }`,
    `function clockText(t) { return String(t); }`,
    `function setHostLocaleId(id) { return id; }`,
    `module.exports = { MESSAGES: MESSAGES, resolveLocale: resolveLocale, asTranslator: asTranslator, timeText: timeText, clockText: clockText, setHostLocaleId: setHostLocaleId };`,
  ].join("\n"),
  "styles.js": [
    `var STYLE_TEXT = ".sam-panel{}";`,
    `var INBOX_STYLE = ".sam-inbox{}";`,
    `var BREAKPOINTS = { narrow: 768 };`,
    `module.exports = { STYLE_TEXT: STYLE_TEXT, INBOX_STYLE: INBOX_STYLE, BREAKPOINTS: BREAKPOINTS };`,
  ].join("\n"),
  "geometry.js": [
    `var styles = require("./client.styles.js");`,
    `var PANEL_HEIGHT_MIN = 160;`,
    `var PANEL_HEIGHT_STORAGE_KEY = "sam.panel.height";`,
    `var PANEL_COLLAPSED_STORAGE_KEY = "sam.panel.collapsed";`,
    `function readPanelHeightPreference() { return null; }`,
    `function writePanelHeightPreference() {}`,
    `function readPanelCollapsedPreference() { return null; }`,
    `function writePanelCollapsedPreference() {}`,
    `function derivePanelGeometry() { return { height: null }; }`,
    `var HostGeometryAdapter = { getCard: function () { return null; } };`,
    `function SamPanelGeometry() { this.ready = !!styles.BREAKPOINTS; }`,
    `module.exports = {`,
    `  SamPanelGeometry: SamPanelGeometry, derivePanelGeometry: derivePanelGeometry, HostGeometryAdapter: HostGeometryAdapter,`,
    `  PANEL_HEIGHT_MIN: PANEL_HEIGHT_MIN, PANEL_HEIGHT_STORAGE_KEY: PANEL_HEIGHT_STORAGE_KEY, PANEL_COLLAPSED_STORAGE_KEY: PANEL_COLLAPSED_STORAGE_KEY,`,
    `  readPanelHeightPreference: readPanelHeightPreference, writePanelHeightPreference: writePanelHeightPreference,`,
    `  readPanelCollapsedPreference: readPanelCollapsedPreference, writePanelCollapsedPreference: writePanelCollapsedPreference,`,
    `};`,
  ].join("\n"),
  "components.js": [
    `var i18n = require("./client.i18n.js");`,
    `var geometry = require("./client.geometry.js");`,
    `function SamWorkitemDock() { return !!(i18n.MESSAGES && geometry.SamPanelGeometry); }`,
    `function SamWorkitemDetails() {}`,
    `function workitemBucket(items) { return items || []; }`,
    `function sortedWorkitems(items) { return items || []; }`,
    `function dockSummary(items) { return (items || []).length; }`,
    `function timestampKey(t) { return String(t); }`,
    `function createAcceptanceSubmitter() { return function () {}; }`,
    `function createEndSubmitter() { return function () {}; }`,
    `function createReworkSubmitter() { return function () {}; }`,
    `function createRecheckSubmitter() { return function () {}; }`,
    `function createVoidSubmitter() { return function () {}; }`,
    `function createArtifactOpener() { return function () {}; }`,
    `function artifactTarget(a) { return a; }`,
    `function fileAddressFor(p) { return p; }`,
    `var PROJECTION_KEY = "projection";`,
    `module.exports = {`,
    `  SamWorkitemDock: SamWorkitemDock, SamWorkitemDetails: SamWorkitemDetails,`,
    `  workitemBucket: workitemBucket, sortedWorkitems: sortedWorkitems,`,
    `  dockSummary: dockSummary, timestampKey: timestampKey,`,
    `  createAcceptanceSubmitter: createAcceptanceSubmitter, createEndSubmitter: createEndSubmitter,`,
    `  createReworkSubmitter: createReworkSubmitter,`,
    `  createRecheckSubmitter: createRecheckSubmitter, createVoidSubmitter: createVoidSubmitter,`,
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
    `  resolveLocale: i18n.resolveLocale, timeText: i18n.timeText, clockText: i18n.clockText,`,
    `  timestampKey: components.timestampKey,`,
    `  workitemBucket: components.workitemBucket, sortedWorkitems: components.sortedWorkitems,`,
    `  dockSummary: components.dockSummary,`,
    `  SamWorkitemDock: components.SamWorkitemDock, SamWorkitemDetails: components.SamWorkitemDetails,`,
    `  createAcceptanceSubmitter: components.createAcceptanceSubmitter, createEndSubmitter: components.createEndSubmitter,`,
    `  createReworkSubmitter: components.createReworkSubmitter,`,
    `  createRecheckSubmitter: components.createRecheckSubmitter, createVoidSubmitter: components.createVoidSubmitter,`,
    `  createArtifactOpener: components.createArtifactOpener,`,
    `  artifactTarget: components.artifactTarget, fileAddressFor: components.fileAddressFor,`,
    `  HostGeometryAdapter: geometry.HostGeometryAdapter, SamPanelGeometry: geometry.SamPanelGeometry, derivePanelGeometry: geometry.derivePanelGeometry,`,
    `  PANEL_HEIGHT_STORAGE_KEY: geometry.PANEL_HEIGHT_STORAGE_KEY, PANEL_COLLAPSED_STORAGE_KEY: geometry.PANEL_COLLAPSED_STORAGE_KEY,`,
    `  readPanelHeightPreference: geometry.readPanelHeightPreference, writePanelHeightPreference: geometry.writePanelHeightPreference,`,
    `  readPanelCollapsedPreference: geometry.readPanelCollapsedPreference, writePanelCollapsedPreference: geometry.writePanelCollapsedPreference,`,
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
const REPO_ROOT = fileURLToPath(new URL("../", import.meta.url));

async function loadExportsFromFile(pathname) {
  let specification;
  const priorWindow = globalThis.window;
  globalThis.window = { __ModuleLoader__: { load: (value) => { specification = value; } } };
  try {
    await import(`${pathToFileURL(pathname).href}?t=${Date.now()}-${Math.random()}`);
  } finally {
    if (priorWindow === undefined) delete globalThis.window;
    else globalThis.window = priorWindow;
  }
  assert.ok(specification, `${pathname} did not register via window.__ModuleLoader__.load`);
  return specification.factory((name) => {
    if (name === "react") return ReactStub;
    throw new Error(`unexpected require("${name}") while loading ${pathname}`);
  });
}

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

  // 8. real client/src: directory contract + single-mode build from the real sources.
  {
    const srcDir = join(REPO_ROOT, "client/src");
    for (const mod of DEFAULT_MANIFEST.modules) {
      assert.ok(existsSync(join(srcDir, mod.file)), `manifest module source missing: client/src/${mod.file}`);
    }
    assert.ok(existsSync(join(srcDir, DEFAULT_MANIFEST.entry.file)), `manifest entry source missing: client/src/${DEFAULT_MANIFEST.entry.file}`);

    const single = buildSingle(DEFAULT_MANIFEST, srcDir);
    const [spec] = registrationsOf(single);
    const built = spec.factory((name) => {
      if (name === "react") return ReactStub;
      throw new Error(`unexpected require("${name}") in real single build`);
    });

    // Style equivalence vs the committed client.js (golden artifact).
    const committed = await loadExportsFromFile(join(REPO_ROOT, "client.js"));
    assert.equal(built.STYLE_TEXT, committed.STYLE_TEXT, "STYLE_TEXT diverges from committed client.js");
    assert.equal(built.INBOX_STYLE, committed.INBOX_STYLE, "INBOX_STYLE diverges from committed client.js");
    assert.deepEqual(built.BREAKPOINTS, committed.BREAKPOINTS, "BREAKPOINTS diverge from committed client.js");

    // Structural sanity: non-empty CSS that still contains the real selectors.
    // (Byte-equality above is the authoritative guard against re-indentation:
    // a revert to indentLines would change INBOX_STYLE and fail there first.)
    assert.ok(built.STYLE_TEXT.includes(".sam-panel"), "STYLE_TEXT must contain .sam-panel");
    assert.ok(built.INBOX_STYLE.includes(".sam-"), "INBOX_STYLE must contain .sam- selectors");
    console.log("ok: real client/src — directory contract + style equivalence vs committed client.js");
  }

  console.log("\nbuild-client checks passed");
} finally {
  if (srcDir) rmSync(srcDir, { recursive: true, force: true });
}
