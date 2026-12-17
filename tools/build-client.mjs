/**
 * Zero-dependency build/plan/check tool for the S-03 client split (ADR-0004).
 *
 * This is a prototype, not a build: it does NOT touch client.js. It offers
 *   --check   lock the current single-file contract (registration shape +
 *             the exact set of require specifiers the entry factory uses);
 *   --plan    print the module manifest and the files each build mode emits.
 *
 * The real assembler (--mode single|chunks) lands in S-03 proper, after the
 * split sources exist in client/src/. Its contract is specified here and in
 * docs/adr/0004-client-split-build.md.
 *
 * Usage: node tools/build-client.mjs [--check|--plan]
 */
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";

// ADR-0004 module boundaries (order matters: i18n → styles → geometry → components).
const MANIFEST = [
  { name: "i18n", file: "client.i18n.mjs", chunk: "client.i18n.js", exports: ["MESSAGES", "resolveLocale"] },
  { name: "styles", file: "client.styles.mjs", chunk: "client.styles.js", exports: ["STYLE_TEXT", "INBOX_STYLE", "BREAKPOINTS"] },
  { name: "geometry", file: "client.geometry.mjs", chunk: "client.geometry.js", exports: ["SamPanelGeometry"] },
  {
    name: "components",
    file: "client.components.mjs",
    chunk: "client.components.js",
    exports: [
      "SamWorkitemDock", "SamWorkitemDetails", "workitemBucket", "sortedWorkitems",
      "dockSummary", "timestampKey", "createAcceptanceSubmitter", "createEndSubmitter",
      "createArtifactOpener", "artifactTarget", "fileAddressFor", "PROJECTION_KEY",
    ],
  },
];

const ENTRY_EXPORTS = [
  "inject", "apply", "MESSAGES", "PROJECTION_KEY", "STYLE_TEXT", "INBOX_STYLE", "BREAKPOINTS",
  "resolveLocale", "timestampKey", "workitemBucket", "sortedWorkitems", "dockSummary",
  "SamWorkitemDock", "SamWorkitemDetails", "createAcceptanceSubmitter", "createEndSubmitter",
  "createArtifactOpener", "artifactTarget", "fileAddressFor",
];

async function checkCurrentContract() {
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

  for (const key of ENTRY_EXPORTS) {
    assert.ok(key in client, `entry exports must expose ${key} (ADR-0004 export contract)`);
  }
  assert.deepEqual(
    [...new Set(required)],
    ["react"],
    "current single-file contract: the entry factory must require exactly 'react'",
  );
  console.log(`ok: single-file contract locked — ${ENTRY_EXPORTS.length} exports present, require() == ["react"]`);
}

function plan() {
  console.log("ADR-0004 split plan (S-03 proper will implement the assembler):\n");
  for (const m of MANIFEST) {
    console.log(`  [${m.name.padEnd(10)}] ${m.file.padEnd(22)} -> chunk ${m.chunk}`);
    console.log(`               exports: ${m.exports.join(", ")}`);
  }
  console.log(`\n  [entry     ] client.entry.mjs      -> client.js`);
  console.log(`               deps: [${MANIFEST.map((m) => `"./${m.chunk}"`).join(", ")}]`);
  console.log(`               exports: ${ENTRY_EXPORTS.join(", ")}`);
  console.log("\n  modes:");
  console.log("    single  concat all modules into one client.js; require('react') stays the only external");
  console.log("    chunks  emit client.js (entry, eager deps) + one client.<name>.js per module");
}

const mode = process.argv[2];
if (mode === "--check") await checkCurrentContract();
else if (mode === "--plan") plan();
else {
  console.error("usage: node tools/build-client.mjs [--check|--plan]");
  process.exitCode = 2;
}
