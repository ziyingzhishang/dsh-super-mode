/**
 * S-20 / ADR-0003 — projection read-only snapshot boundary (test-only).
 *
 * The SAM work-item projection folds host-observed snapshots into a read-only
 * client view and must never touch the filesystem. This test enforces that
 * boundary dynamically: it registers a Node customization hook that replaces
 * `node:fs` / `fs` / `node:fs/promises` with a module whose every entry point
 * throws on use, then drives the real projection through a representative
 * event stream. If the fold ever reads the ledger (or writes anything), the
 * stub throws and the test fails. A static source scan is the deterministic
 * backstop, and an armed-stub self-check proves the guard is not silently
 * bypassed.
 *
 * Run standalone:  node test/projection-boundary.mjs
 * (Intentionally not wired into `npm test`; the Lead will integrate it.)
 */

import assert from "node:assert/strict";
import { readFileSync as realReadFileSync } from "node:fs";
import { registerHooks } from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PROJECTION_FILE = path.join(ROOT, "core", "projection.js");

let passed = 0;
function ok(name) {
  passed += 1;
  console.log(`ok: ${name}`);
}

// ---------------------------------------------------------------------------
// 1. fs throw-stub via customization hooks (Node >= 22.15 / 24)
// ---------------------------------------------------------------------------

const FS_STUB_URL = "node:sam-projection-fs-stub";

// Every fs entry point — sync, callback, and promises names — becomes a
// function that throws on use, so both `import fs from "node:fs"` and
// `import { readFileSync } from "node:fs"` are covered.
const FS_NAMES = [
  "readFileSync", "writeFileSync", "appendFileSync", "readSync", "writeSync",
  "openSync", "closeSync", "readdirSync", "statSync", "lstatSync", "fstatSync",
  "existsSync", "accessSync", "mkdirSync", "mkdtempSync", "rmSync", "rmdirSync",
  "unlinkSync", "copyFileSync", "renameSync", "chmodSync", "chownSync",
  "readlinkSync", "symlinkSync", "linkSync", "truncateSync", "utimesSync",
  "realpathSync", "fsyncSync", "createReadStream", "createWriteStream", "watch",
  "watchFile", "unwatchFile",
  "readFile", "writeFile", "appendFile", "read", "write", "open", "close",
  "readdir", "stat", "lstat", "fstat", "exists", "access", "mkdir", "mkdtemp",
  "rm", "rmdir", "unlink", "copyFile", "rename", "chmod", "chown", "readlink",
  "symlink", "link", "truncate", "utimes", "realpath",
];

function stubSource() {
  const named = FS_NAMES.map((name) => `export const ${name} = thrower(${JSON.stringify(name)});`).join("\n");
  return [
    "const thrower = (name) => function fsStub() {",
    "  throw new Error(\"projection must not touch the filesystem (blocked node:fs.\" + name + \")\");",
    "};",
    "const promisesStub = new Proxy({}, {",
    "  get(_t, p) {",
    "    if (p === Symbol.toStringTag) return \"fs-boundary-stub\";",
    "    return thrower(\"promises.\" + String(p));",
    "  },",
    "});",
    "const defaultStub = new Proxy(function fsModule() {}, {",
    "  get(_t, p) {",
    "    if (p === \"promises\") return promisesStub;",
    "    if (p === \"default\") return defaultStub;",
    "    if (p === Symbol.toStringTag) return \"fs-boundary-stub\";",
    "    if (p === Symbol.toPrimitive) return () => \"fs-boundary-stub\";",
    "    return thrower(String(p));",
    "  },",
    "  apply() { return thrower(\"call\")(); },",
    "});",
    "export default defaultStub;",
    "export const promises = promisesStub;",
    named,
  ].join("\n");
}

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (
      specifier === "node:fs" || specifier === "fs"
      || specifier === "node:fs/promises" || specifier === "fs/promises"
    ) {
      return { url: FS_STUB_URL, shortCircuit: true };
    }
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url === FS_STUB_URL) {
      return { format: "module", shortCircuit: true, source: stubSource() };
    }
    return nextLoad(url, context);
  },
});

// ---------------------------------------------------------------------------
// 2. Self-check: the throw-stub is actually armed (guards against a silent
//    bypass that would turn this into an empty "green" run).
// ---------------------------------------------------------------------------

const stubFs = await import("node:fs");
assert.throws(() => stubFs.readFileSync("/no/such/file"), /filesystem/);
assert.throws(() => stubFs.default.readFileSync("/no/such/file"), /filesystem/);
assert.throws(() => stubFs.writeFileSync("/no/such/file", "x"), /filesystem/);
const stubFsPromises = await import("node:fs/promises");
assert.throws(() => stubFsPromises.readFile("/no/such/file"), /filesystem/);
ok("fs throw-stub is armed: default, named, and promises entry points all throw");

// ---------------------------------------------------------------------------
// 3. Static guard (deterministic backstop for named imports)
// ---------------------------------------------------------------------------

const source = realReadFileSync(PROJECTION_FILE, "utf8");
const FS_IMPORT_RE = /(?:from\s+["'](?:node:)?fs(?:\/promises)?["'])|(?:import\s*\(\s*["'](?:node:)?fs(?:\/promises)?["']\s*\))|(?:require\s*\(\s*["'](?:node:)?fs(?:\/promises)?["']\s*\))/;
assert.doesNotMatch(source, FS_IMPORT_RE, "projection source must not import/require node:fs");
// Unambiguous long fs symbols (avoid short words that appear in prose, e.g. "read-only").
for (const symbol of [
  "readFileSync", "writeFileSync", "appendFileSync", "readdirSync", "existsSync",
  "statSync", "lstatSync", "mkdirSync", "rmSync", "unlinkSync", "copyFileSync",
  "createReadStream", "createWriteStream", "watchFile", "readFile", "writeFile",
  "readdir",
]) {
  assert.doesNotMatch(source, new RegExp(`\\b${symbol}\\b`), `projection source must not reference ${symbol}`);
}
ok("static guard: projection source has no fs import, require, or fs symbol");

// ---------------------------------------------------------------------------
// 4. Drive the real fold under the guard (positive examples — real work)
// ---------------------------------------------------------------------------

const projectionModule = await import(pathToFileURL(PROJECTION_FILE).href);
const {
  SAM_WORKITEM_EVENT,
  createSamWorkitemsProjection,
  appendSamWorkitemEvent,
  installSamWorkitemsProjection,
} = projectionModule;

function fixture(id, sessionId, overrides = {}) {
  return {
    id,
    sessionId,
    title: `Task ${id}`,
    status: "assigned",
    revision: 1,
    updatedAt: "2026-12-15T04:00:00.000Z",
    result: null,
    ...overrides,
  };
}

const projection = createSamWorkitemsProjection();
assert.equal(projection.key, "samWorkitems");
assert.equal(projection.stateVersion, 2);

let state = projection.init({ id: "owner-A" });
assert.deepEqual(state.items, []);
assert.equal(state.asOfSeq, -1);

// Unrelated event is a no-op.
state = projection.apply(state, { type: "assistant/text", seq: 1, data: {} });
assert.equal(state.asOfSeq, -1);

// workitem tool call becomes pending.
state = projection.apply(state, {
  type: "tool/call", seq: 2, time: 2000, data: { name: "workitem", callId: "call-1" },
});
assert.deepEqual(state.pending, ["call-1"]);

// tool result folds only the owner session's items and clears pending.
const own = fixture("WI-1", "owner-A", { status: "working", revision: 2 });
const foreign = fixture("WI-F", "worker-B");
state = projection.apply(state, {
  type: "tool/result", seq: 3, time: 2002,
  data: {
    message: {
      toolCallId: "call-1",
      content: [{ type: "text", text: JSON.stringify({ ok: true, items: [own, foreign] }) }],
    },
  },
});
assert.deepEqual(state.pending, []);
assert.deepEqual(state.items.map((item) => item.id), ["WI-1"]);
assert.equal(state.asOfSeq, 3);

// Direct owner-session snapshot record updates the item.
const done = { ...own, status: "done", revision: 3 };
state = projection.apply(state, {
  type: SAM_WORKITEM_EVENT, seq: 4, time: 2003, data: { item: done },
});
assert.equal(state.items.find((item) => item.id === "WI-1").status, "done");
assert.equal(state.asOfSeq, 4);

assert.doesNotThrow(() => projection.stateSchema.parse(state));
assert.doesNotThrow(() => projection.wire.viewSchema.parse(projection.wire.view(state)));
ok("fold: representative stream folds correctly with zero filesystem access");

// Publication seam: injected appendPluginRecord avoids the host import and any fs.
const sessions = { get: (id) => (id === "owner-A" ? { id } : undefined) };
const calls = [];
const publication = await appendSamWorkitemEvent(
  sessions,
  fixture("WI-9", "owner-A", { status: "working", revision: 2 }),
  {
    appendPluginRecord(session, type, data) {
      calls.push({ session, type, data });
      return 42;
    },
  },
);
assert.deepEqual(publication, { ok: true, seq: 42 });
assert.equal(calls.length, 1);
assert.equal(calls[0].type, SAM_WORKITEM_EVENT);
assert.deepEqual(calls[0].data, { item: fixture("WI-9", "owner-A", { status: "working", revision: 2 }) });
ok("publication: injected seam works without touching fs or importing the host store");

// Install seam: registration happens through ctx.inject / scope.effect, no fs.
let registered = null;
installSamWorkitemsProjection({
  inject(names, callback) {
    assert.deepEqual(names, ["sessionProjections"]);
    callback({
      effect(fn) { fn(); },
      sessionProjections: { register(p) { registered = p; return Promise.resolve({ dispose() {} }); } },
    });
  },
});
assert.equal(registered?.key, "samWorkitems");
ok("install: registers the projection through the inject seam with zero fs access");

console.log(`\n${passed} projection-boundary checks passed`);
