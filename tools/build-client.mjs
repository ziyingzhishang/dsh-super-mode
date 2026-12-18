/**
 * Zero-dependency client assembler for the S-03 split (ADR-0004).
 *
 * This is a real build, not a plan: it reads CommonJS-style module bodies from a
 * source directory (client/src by default) and assembles them into either
 *
 *   --mode single   one client.js — every module inlined as an IIFE behind a
 *                   local `__samRequire` shim. The OUTER factory `require` is
 *                   invoked only for "react", so the current single-file contract
 *                   (require == ["react"]) is preserved exactly;
 *
 *   --mode chunks   client.js (entry, eager deps) + one client.<name>.js per
 *                   module, each self-registering via window.__ModuleLoader__.load
 *                   with the `chunk` field (the host's named-chunk protocol).
 *
 *   --check         lock the CURRENT single-file contract (registration shape,
 *                   the require specifiers the entry factory uses, and the exact
 *                   export set). Does not need client/src.
 *
 * Before emitting, every module body is evaluated with node's built-in `Function`
 * (zero npm deps) and checked against the manifest's declared `exports` — a
 * missing export is a hard error, so a future split can never silently drop an
 * export or break the entry wiring.
 *
 * Determinism: the emitted text carries no timestamp/Date/random and modules are
 * emitted in the manifest's topological (dependency) order, so a rebuild is
 * byte-identical.
 *
 * Usage:
 *   node tools/build-client.mjs --check
 *   node tools/build-client.mjs --mode single [--manifest client/client.manifest.json] [--src client/src] [--out .]
 *   node tools/build-client.mjs --mode chunks [...]
 */
import assert from "node:assert/strict";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

// ---------------------------------------------------------------------------
// Default manifest (ADR-0004 module boundaries). `deps` are MODULE names;
// `file` is relative to srcDir; `chunk` is the host chunk filename.
// ---------------------------------------------------------------------------
const DEFAULT_MANIFEST = {
  id: "@ziyingzhishang/dsh-super-mode",
  srcDir: "client/src",
  modules: [
    {
      name: "i18n",
      file: "i18n.js",
      chunk: "client.i18n.js",
      deps: [],
      exports: ["MESSAGES", "resolveLocale", "asTranslator", "timeText", "clockText", "setHostLocaleId"],
    },
    { name: "styles", file: "styles.js", chunk: "client.styles.js", deps: [], exports: ["STYLE_TEXT", "INBOX_STYLE", "BREAKPOINTS"] },
    {
      name: "geometry",
      file: "geometry.js",
      chunk: "client.geometry.js",
      deps: ["styles"],
      exports: [
        "SamPanelGeometry", "derivePanelGeometry", "HostGeometryAdapter", "PANEL_HEIGHT_MIN",
        "PANEL_HEIGHT_STORAGE_KEY", "PANEL_COLLAPSED_STORAGE_KEY",
        "readPanelHeightPreference", "writePanelHeightPreference",
        "readPanelCollapsedPreference", "writePanelCollapsedPreference",
      ],
    },
    {
      name: "components",
      file: "components.js",
      chunk: "client.components.js",
      deps: ["i18n", "geometry"],
      exports: [
        "SamWorkitemDock", "SamWorkitemDetails", "workitemBucket", "sortedWorkitems",
        "dockSummary", "timestampKey", "createAcceptanceSubmitter", "createEndSubmitter", "createReworkSubmitter",
        "createRecheckSubmitter", "createVoidSubmitter",
        "createArtifactOpener", "artifactTarget", "fileAddressFor", "PROJECTION_KEY",
      ],
    },
  ],
  entry: {
    file: "entry.js",
    chunk: "client.js",
    deps: ["i18n", "styles", "geometry", "components"],
    exports: [
      "inject", "apply", "MESSAGES", "PROJECTION_KEY", "STYLE_TEXT", "INBOX_STYLE", "BREAKPOINTS",
      "resolveLocale", "timeText", "clockText", "timestampKey", "workitemBucket", "sortedWorkitems", "dockSummary",
      "SamWorkitemDock", "SamWorkitemDetails", "createAcceptanceSubmitter", "createEndSubmitter", "createReworkSubmitter",
      "createRecheckSubmitter", "createVoidSubmitter",
      "createArtifactOpener", "artifactTarget", "fileAddressFor",
      "HostGeometryAdapter", "SamPanelGeometry", "derivePanelGeometry",
      "PANEL_HEIGHT_STORAGE_KEY", "PANEL_COLLAPSED_STORAGE_KEY",
      "readPanelHeightPreference", "writePanelHeightPreference",
      "readPanelCollapsedPreference", "writePanelCollapsedPreference",
    ],
  },
};

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function normalizeBody(text) {
  return String(text).replace(/\r\n/g, "\n").trim();
}

// Module bodies are emitted VERBATIM (no per-line re-indent). Re-indenting would
// shift the content of multi-line template literals — notably INBOX_STYLE, whose
// CSS lines are flush-left — and change the injected CSS bytes. Correctness of the
// injected styles therefore beats pretty-printing here.
function bodyLines(text) {
  return text.split("\n");
}

function chunkSpec(chunk) {
  return `./${chunk}`;
}

function moduleIndex(modules) {
  return new Map(modules.map((m) => [m.name, m]));
}

function topoOrder(modules) {
  const byName = moduleIndex(modules);
  const ordered = [];
  const visiting = new Set();
  const visited = new Set();
  const visit = (name) => {
    if (visited.has(name)) return;
    if (visiting.has(name)) throw new Error(`build-client: circular dependency at module "${name}"`);
    visiting.add(name);
    const mod = byName.get(name);
    if (!mod) throw new Error(`build-client: unknown dependency "${name}"`);
    for (const dep of mod.deps || []) visit(dep);
    visiting.delete(name);
    visited.add(name);
    ordered.push(mod);
  };
  for (const mod of modules) visit(mod.name);
  return ordered;
}

// ---------------------------------------------------------------------------
// Source loading
// ---------------------------------------------------------------------------
function loadModule(srcDir, mod) {
  const filePath = join(srcDir, mod.file);
  let body;
  try {
    body = readFileSync(filePath, "utf8");
  } catch (err) {
    if (err && err.code === "ENOENT") {
      throw new Error(`build-client: missing source ${filePath} (module "${mod.name || "entry"}")`);
    }
    throw err;
  }
  return { ...mod, body: normalizeBody(body) };
}

function loadSources(manifest, srcDir) {
  const modules = manifest.modules.map((mod) => loadModule(srcDir, mod));
  const entry = loadModule(srcDir, { ...manifest.entry, name: "entry" });
  return { modules, entry };
}

// ---------------------------------------------------------------------------
// Emission
// ---------------------------------------------------------------------------
function emitChunkFile({ id, chunk, deps, body }) {
  const specList = (deps || []).map((s) => `\`${s}\``).join(", ");
  return [
    `window.__ModuleLoader__.load({`,
    `  id: \`${id}\`,`,
    `  chunk: \`${chunk}\`,`,
    `  deps: [${specList}],`,
    `  factory: (require) => {`,
    `    var module = { exports: {} };`,
    `    var exports = module.exports;`,
    ...bodyLines(body),
    `    return module.exports;`,
    `  },`,
    `});`,
    ``,
  ].join("\n");
}

function emitEntryFile({ id, deps, body }) {
  const specList = (deps || []).map((s) => `\`${s}\``).join(", ");
  return [
    `window.__ModuleLoader__.load({`,
    `  id: \`${id}\`,`,
    `  deps: [${specList}],`,
    `  factory: (require) => {`,
    `    var module = { exports: {} };`,
    `    var exports = module.exports;`,
    ...bodyLines(body),
    `    return module.exports;`,
    `  },`,
    `});`,
    ``,
  ].join("\n");
}

function emitSingleFile({ id, modules, entry }) {
  const ordered = topoOrder(modules);
  const chunkOf = (name) => moduleIndex(modules).get(name).chunk;
  const lines = [
    `window.__ModuleLoader__.load({`,
    `  id: \`${id}\`,`,
    `  factory: (require) => {`,
    `    var __samChunks = Object.create(null);`,
    `    var __samRequire = (spec) => (spec === "react" ? require("react") : __samChunks[spec]);`,
    ``,
  ];
  for (const mod of ordered) {
    const spec = chunkSpec(chunkOf(mod.name));
    lines.push(`    __samChunks[\`${spec}\`] = (function () {`);
    lines.push(`      var module = { exports: {} };`);
    lines.push(`      var exports = module.exports;`);
    lines.push(`      var require = __samRequire;`);
    lines.push(...bodyLines(mod.body));
    lines.push(`      return module.exports;`);
    lines.push(`    })();`);
    lines.push(``);
  }
  lines.push(`    var __samEntry = (function () {`);
  lines.push(`      var module = { exports: {} };`);
  lines.push(`      var exports = module.exports;`);
  lines.push(`      var require = __samRequire;`);
  lines.push(...bodyLines(entry.body));
  lines.push(`      return module.exports;`);
  lines.push(`    })();`);
  lines.push(`    return __samEntry;`);
  lines.push(`  },`);
  lines.push(`});`);
  lines.push(``);
  return lines.join("\n");
}

// ---------------------------------------------------------------------------
// Export-contract validation (evaluates the real bodies, zero deps)
// ---------------------------------------------------------------------------
function evaluateBody(body, deps, reactStub) {
  const module = { exports: {} };
  const localRequire = (spec) => {
    if (spec === "react") return reactStub;
    if (Object.prototype.hasOwnProperty.call(deps, spec)) return deps[spec];
    throw new Error(`unresolved require("${spec}")`);
  };
  // eslint-disable-next-line no-new-func
  const factory = new Function("require", "module", "exports", body);
  factory(localRequire, module, module.exports);
  return module.exports;
}

function assertDeclaredExports(kind, name, exported, declared) {
  const keys = exported !== null && typeof exported === "object" ? Object.keys(exported) : [];
  for (const key of declared || []) {
    if (keys.indexOf(key) < 0) {
      throw new Error(`build-client: export contract violation — ${kind} "${name}" is missing declared export "${key}"`);
    }
  }
}

function validateExports({ id, modules, entry }, reactStub) {
  const byName = moduleIndex(modules);
  const chunkOf = (name) => byName.get(name).chunk;
  const react = reactStub || { createElement: () => ({}), Fragment: Symbol("Fragment") };
  const evaluated = new Map();
  for (const mod of topoOrder(modules)) {
    const deps = {};
    for (const depName of mod.deps || []) deps[chunkSpec(chunkOf(depName))] = evaluated.get(depName);
    let exported;
    try {
      exported = evaluateBody(mod.body, deps, react);
    } catch (err) {
      throw new Error(`build-client: failed to evaluate module "${mod.name}" (${mod.chunk}): ${err.message}`);
    }
    assertDeclaredExports("module", `${mod.name} (${mod.chunk})`, exported, mod.exports);
    evaluated.set(mod.name, exported);
  }
  const entryDeps = {};
  for (const depName of entry.deps || []) entryDeps[chunkSpec(chunkOf(depName))] = evaluated.get(depName);
  let entryExported;
  try {
    entryExported = evaluateBody(entry.body, entryDeps, react);
  } catch (err) {
    throw new Error(`build-client: failed to evaluate entry (${entry.chunk}): ${err.message}`);
  }
  assertDeclaredExports("entry", entry.chunk, entryExported, entry.exports);
  return { modules: evaluated, entry: entryExported };
}

// ---------------------------------------------------------------------------
// Build entry points
// ---------------------------------------------------------------------------
function buildSingle(manifest, srcDir) {
  const { modules, entry } = loadSources(manifest, srcDir);
  validateExports({ id: manifest.id, modules, entry });
  return emitSingleFile({ id: manifest.id, modules, entry });
}

function buildChunks(manifest, srcDir) {
  const { modules, entry } = loadSources(manifest, srcDir);
  validateExports({ id: manifest.id, modules, entry });
  const chunkOf = (name) => moduleIndex(modules).get(name).chunk;
  const files = {};
  for (const mod of modules) {
    const deps = (mod.deps || []).map((n) => chunkSpec(chunkOf(n)));
    files[mod.chunk] = emitChunkFile({ id: manifest.id, chunk: mod.chunk, deps, body: mod.body });
  }
  const entryDeps = (entry.deps || []).map((n) => chunkSpec(chunkOf(n)));
  files[entry.chunk] = emitEntryFile({ id: manifest.id, deps: entryDeps, body: entry.body });
  return files;
}

// ---------------------------------------------------------------------------
// Current-contract lock (--check)
// ---------------------------------------------------------------------------
async function checkCurrentContract(entryExports) {
  const clientPath = pathToFileURL(new URL("../client.js", import.meta.url).pathname).href;
  const priorWindow = globalThis.window;
  const priorDocument = globalThis.document;
  let specification;
  globalThis.window = { __ModuleLoader__: { load(value) { specification = value; } } };
  try {
    await import(`${clientPath}?contract=${Date.now()}`);
  } finally {
    if (priorWindow === undefined) delete globalThis.window;
    else globalThis.window = priorWindow;
    if (priorDocument === undefined) delete globalThis.document;
    else globalThis.document = priorDocument;
  }
  assert.ok(specification, "client.js did not register via window.__ModuleLoader__.load");

  const required = [];
  const React = { createElement: () => ({}), Fragment: Symbol("Fragment") };
  const client = specification.factory((name) => { required.push(name); return React; });

  console.log(`registration id   : ${specification.id}`);
  console.log(`registration chunk: ${specification.chunk ?? "(entry)"}`);
  console.log(`deps              : ${JSON.stringify(specification.deps ?? [])}`);
  console.log(`require specifiers: ${JSON.stringify([...new Set(required)])}`);

  const exports = entryExports || DEFAULT_MANIFEST.entry.exports;
  for (const key of exports) {
    assert.ok(key in client, `entry exports must expose ${key} (ADR-0004 export contract)`);
  }
  assert.deepEqual(
    [...new Set(required)],
    ["react"],
    "current single-file contract: the entry factory must require exactly 'react'",
  );
  console.log(`ok: single-file contract locked — ${exports.length} exports present, require() == ["react"]`);
}

function loadManifest(path) {
  return JSON.parse(readFileSync(path, "utf8"));
}

function plan(manifest) {
  const byName = moduleIndex(manifest.modules);
  console.log(`ADR-0004 split plan (id ${manifest.id}):\n`);
  for (const mod of topoOrder(manifest.modules)) {
    console.log(`  [${mod.name.padEnd(10)}] ${mod.file.padEnd(14)} -> chunk ${mod.chunk}`);
    console.log(`               exports: ${mod.exports.join(", ")}`);
    if (mod.deps && mod.deps.length) console.log(`               deps   : ${mod.deps.map((d) => byName.get(d).chunk).join(", ")}`);
  }
  console.log(`\n  [entry     ] ${manifest.entry.file.padEnd(14)} -> ${manifest.entry.chunk}`);
  console.log(`               deps: [${manifest.entry.deps.map((d) => byName.get(d).chunk).map((c) => `"./${c}"`).join(", ")}]`);
  console.log(`               exports: ${manifest.entry.exports.join(", ")}`);
  console.log("\n  modes:");
  console.log("    single  concat all modules into one client.js; require('react') stays the only external");
  console.log("    chunks  emit client.js (entry, eager deps) + one client.<name>.js per module");
}

// ---------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------
function parseArgs(argv) {
  const args = { mode: null, check: false, plan: false, manifest: null, src: null, out: null, unknown: null };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === "--check") args.check = true;
    else if (a === "--plan") args.plan = true;
    else if (a === "--mode") args.mode = argv[++i];
    else if (a === "--manifest") args.manifest = argv[++i];
    else if (a === "--src") args.src = argv[++i];
    else if (a === "--out") args.out = argv[++i];
    else args.unknown = a;
  }
  return args;
}

function usage() {
  console.error("usage: node tools/build-client.mjs [--check|--plan|--mode single|chunks]");
  console.error("       [--manifest <json>] [--src <dir>] [--out <dir>]");
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.unknown) {
    console.error(`build-client: unknown argument ${args.unknown}`);
    usage();
    process.exitCode = 2;
    return;
  }
  if (args.check) {
    await checkCurrentContract();
    return;
  }
  if (args.plan) {
    plan(DEFAULT_MANIFEST);
    return;
  }
  if (!args.mode) {
    usage();
    process.exitCode = 2;
    return;
  }
  const manifest = args.manifest ? loadManifest(resolve(args.manifest)) : DEFAULT_MANIFEST;
  const srcDir = resolve(args.src || manifest.srcDir || "client/src");
  const outDir = resolve(args.out || process.cwd());
  if (args.mode === "single") {
    const text = buildSingle(manifest, srcDir);
    writeFileSync(join(outDir, manifest.entry.chunk), text);
    console.log(`built ${manifest.entry.chunk} (single mode, ${text.length} bytes)`);
  } else if (args.mode === "chunks") {
    const files = buildChunks(manifest, srcDir);
    mkdirSync(outDir, { recursive: true });
    for (const [name, text] of Object.entries(files)) writeFileSync(join(outDir, name), text);
    console.log(`built ${Object.keys(files).length} files (chunks mode)`);
  } else {
    console.error(`build-client: unknown mode ${args.mode} (expected single|chunks)`);
    usage();
    process.exitCode = 2;
  }
}

export {
  DEFAULT_MANIFEST,
  loadManifest,
  loadSources,
  topoOrder,
  emitChunkFile,
  emitEntryFile,
  emitSingleFile,
  buildSingle,
  buildChunks,
  validateExports,
  checkCurrentContract,
};

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  main().catch((err) => {
    console.error(err && err.stack ? err.stack : String(err));
    process.exitCode = 1;
  });
}
