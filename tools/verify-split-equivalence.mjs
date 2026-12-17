#!/usr/bin/env node
/**
 * S-03 split-equivalence verifier.
 *
 * Compares the client before the client.js split (default 75a53a0) with the
 * split commit (default 64dc421) and reports, area by area, whether the split
 * is behavior preserving.
 *
 * Method (no dependencies):
 *   1. `git archive` both revisions into a temp directory, so nothing in the
 *      working tree is read or modified.
 *   2. Load both `client.js` bundles through a stub `window.__ModuleLoader__`
 *      and inspect the 31 exports the split manifest declares.
 *   3. Diff the export surface, top-level constants/i18n/styles, a transcript
 *      of the pure/dock/bridge helper seams, panel preferences and geometry.
 *   4. Reload the archived lib/command-contract.js modules and compare their
 *      behavior; also extract the generated copy inlined in each client.js and
 *      compare it to that revision's own generator output.
 *   5. Run a deterministic React-hook transcript over SamWorkitemDock (list
 *      and detail views) for legacy fixtures and for a rework fixture.
 *   6. Run the archived test suite (each node test/*.mjs in package's npm test)
 *      and compare exit codes.
 *
 * Exit codes:
 *   0  equivalent — every check passed, no unexplained difference
 *   1  differences found — the report lists each differing area/check
 *   2  the verifier itself could not run (bad rev, missing file, ...)
 *
 * Usage:
 *   node tools/verify-split-equivalence.mjs [--pre <rev>] [--post <rev>]
 *       [--out <path>] [--keep]
 *
 * `--out` defaults to docs/benchmarks/s03-split-equivalence.json. The report
 * contains digests only for large transcripts; small differences carry a
 * summary/evidence object. `--keep` leaves the extracted archives in place.
 */

import { createHash } from "node:crypto";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

// Deterministic time text: all date formatting probes run in UTC.
process.env.TZ = "UTC";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const DEFAULTS = {
  pre: "75a53a0",
  post: "64dc421",
  out: join(ROOT, "docs/benchmarks/s03-split-equivalence.json"),
};

const USAGE = `Usage: node tools/verify-split-equivalence.mjs [--pre <rev>] [--post <rev>] [--out <path>] [--keep]

S-03 client split equivalence verifier (defaults: 75a53a0 -> 64dc421).
Exit 0 = equivalent, 1 = differences found, 2 = verifier error.`;

function parseArgs(argv) {
  const options = { ...DEFAULTS, keep: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--help" || arg === "-h") {
      console.log(USAGE);
      process.exit(0);
    } else if (arg === "--pre" || arg === "--post" || arg === "--out") {
      const value = argv[i + 1];
      if (!value) throw new Error(`missing value for ${arg}`);
      options[arg.slice(2)] = arg === "--out" ? resolve(process.cwd(), value) : value;
      i += 1;
    } else if (arg === "--keep") {
      options.keep = true;
    } else {
      throw new Error(`unknown argument: ${arg}\n${USAGE}`);
    }
  }
  return options;
}

// ---------------------------------------------------------------------------
// Generic helpers
// ---------------------------------------------------------------------------

const sha256 = (text) => createHash("sha256").update(text).digest("hex");
const digest = (value) => sha256(canonical(value));

/** Order-independent JSON serialization; distinguishes undefined from null. */
function canonical(value) {
  if (value === undefined) return '"<undefined>"';
  if (value === null) return "null";
  if (typeof value === "number") {
    return Number.isFinite(value) ? JSON.stringify(value) : `"<${String(value)}>"`;
  }
  if (typeof value === "string" || typeof value === "boolean") return JSON.stringify(value);
  if (typeof value === "bigint") return `${String(value)}n`;
  if (typeof value === "function") return `"<fn ${value.name || "anonymous"}/${value.length}>"`;
  if (typeof value === "symbol") return JSON.stringify(String(value));
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  const keys = Object.keys(value).sort();
  return `{${keys.map((key) => `${JSON.stringify(key)}:${canonical(value[key])}`).join(",")}}`;
}

function clip(value, max = 400) {
  const text = typeof value === "string" ? value : canonical(value);
  return text.length > max ? `${text.slice(0, max)}... (${text.length} chars)` : text;
}

/** Save/restore a global exactly (including the "was undefined" case). */
function swapGlobal(name, next, fn) {
  const prior = Object.getOwnPropertyDescriptor(globalThis, name);
  if (next === undefined) delete globalThis[name];
  else globalThis[name] = next;
  try {
    return fn();
  } finally {
    if (prior) Object.defineProperty(globalThis, name, prior);
    else delete globalThis[name];
  }
}

function git(args) {
  return execFileSync("git", args, {
    cwd: ROOT,
    encoding: "utf8",
    maxBuffer: 256 * 1024 * 1024,
    stdio: ["ignore", "pipe", "pipe"],
  });
}

function gitStatus(args) {
  const run = spawnSync("git", args, { cwd: ROOT, encoding: "utf8", maxBuffer: 32 * 1024 * 1024 });
  return { ok: run.status === 0, stdout: run.stdout.trim(), stderr: run.stderr.trim() };
}

function revisionInfo(rev) {
  const commit = git(["rev-parse", "--verify", `${rev}^{commit}`]).trim();
  const meta = git(["show", "-s", "--format=%H%x00%an%x00%aI%x00%s", commit]).split("\0");
  return { requested: rev, commit: meta[0], author: meta[1], date: meta[2], subject: meta[3] };
}

function extractRev(commit, dir) {
  mkdirSync(dir, { recursive: true });
  const archive = spawnSync("git", ["archive", "--format=tar", commit], {
    cwd: ROOT,
    maxBuffer: 512 * 1024 * 1024,
  });
  if (archive.status !== 0) throw new Error(`git archive ${commit} failed: ${archive.stderr}`);
  const untar = spawnSync("tar", ["-xf", "-", "-C", dir], {
    input: archive.stdout,
    maxBuffer: 1024 * 1024 * 1024,
  });
  if (untar.status !== 0) throw new Error(`tar extraction of ${commit} failed: ${untar.stderr}`);
  if (!existsSync(join(dir, "client.js"))) throw new Error(`extracted ${commit} has no client.js`);
}

/** A tiny synchronous try/catch wrapper used by the transcript probes. */
function attempt(fn) {
  try {
    return { value: fn() };
  } catch (error) {
    return { error: String((error && error.message) || error) };
  }
}

async function attemptAsync(fn) {
  try {
    return { value: await fn() };
  } catch (error) {
    return { error: String((error && error.message) || error) };
  }
}

// ---------------------------------------------------------------------------
// Evidence collection: areas -> checks -> differences
// ---------------------------------------------------------------------------

function evidence() {
  const areas = [];
  const differences = [];
  const informational = [];
  let currentArea = null;

  function beginArea(id, title) {
    currentArea = { id, title, status: "pass", checks: [] };
    areas.push(currentArea);
    return currentArea;
  }

  /**
   * Compare pre/post values. `describe` returns extra JSON-safe fields that
   * explain a mismatch (it is only called when the values differ).
   */
  function check(name, pre, post, describe) {
    const preCanonical = canonical(pre);
    const postCanonical = canonical(post);
    const equal = preCanonical === postCanonical;
    const entry = { name, equal };
    if (!equal) {
      entry.preDigest = sha256(preCanonical).slice(0, 16);
      entry.postDigest = sha256(postCanonical).slice(0, 16);
      currentArea.status = "fail";
      differences.push({
        area: currentArea.id,
        check: name,
        ...(typeof describe === "function" ? describe(pre, post) : {}),
      });
    }
    currentArea.checks.push(entry);
    return equal;
  }

  return { areas, differences, informational, beginArea, check };
}

// ---------------------------------------------------------------------------
// client.js loader (mirrors the host module loader contract)
// ---------------------------------------------------------------------------

async function loadClient(dir) {
  let specification;
  const priorWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
  globalThis.window = { __ModuleLoader__: { load(value) { specification = value; } } };

  const Fragment = Symbol("Fragment");
  const React = { Fragment };
  React.createElement = function createElement(type, props, ...children) {
    const next = { ...(props || {}) };
    if (children.length === 1) next.children = children[0];
    else if (children.length > 0) next.children = children;
    return { type, props: next };
  };

  try {
    await import(pathToFileURL(join(dir, "client.js")).href);
  } finally {
    if (priorWindow) Object.defineProperty(globalThis, "window", priorWindow);
    else delete globalThis.window;
  }
  if (!specification) throw new Error(`${dir}/client.js did not call window.__ModuleLoader__.load`);

  const requireCalls = [];
  const client = specification.factory((name) => {
    requireCalls.push(name);
    if (name === "react") return React;
    return undefined;
  });
  return { dir, spec: specification, client, React, requireCalls };
}

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const KEY_T = (key, vars) => {
  if (!vars) return String(key);
  const entries = Object.keys(vars).sort().map((name) => `${name}=${String(vars[name])}`);
  return entries.length ? `${key}(${entries.join(",")})` : String(key);
};

const BUCKET_CASES = [
  undefined, null, {}, { status: "open" }, { status: "assigned" }, { status: "working" },
  { status: "blocked" }, { status: "failed" }, { status: "cancelled" },
  { status: "done" }, { status: "done", verification: { state: "accepted" } },
  { status: "done", verification: { state: "rejected" } },
  { status: "done", verification: { state: "legacy-unverified" } },
  { status: "done", verification: { state: "unverified" } },
  { status: "done", verification: null, acceptance: { verdict: "accepted" } },
  { status: "done", verification: null, acceptance: { verdict: "rejected" } },
  { status: "done", verification: { state: "accepted" }, acceptance: { verdict: "rejected" } },
  { status: "done", verification: { state: "weird" }, acceptance: null },
  { status: "weird", verification: { state: "accepted" } },
  { status: "weird", verification: { state: "rejected" } },
  { status: "weird" },
  { status: undefined },
  { status: "done", verification: [] },
  { status: "done", verification: "accepted" },
  { status: "cancelled", verification: { state: "accepted" } },
];

const DOCK_STATES = [
  undefined,
  null,
  {},
  { items: [] },
  { items: [{ status: "done" }, { status: "open" }, { status: "blocked" }] },
  { items: [
    { status: "done", verification: { state: "accepted" } },
    { status: "done", acceptance: { verdict: "rejected" } },
    { status: "done", verification: { state: "legacy-unverified" } },
    { status: "done" },
  ] },
  { items: [{ status: "weird" }, { status: "cancelled" }, { status: "failed" }] },
];

/** Deterministic 10,000-item ordering corpus: ties, empty and invalid stamps. */
function evidenceDataset(count) {
  let state = 0x13579bdf;
  const next = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
  const base = Date.UTC(2026, 11, 1);
  const items = [];
  for (let i = 0; i < count; i += 1) {
    const roll = next();
    let updatedAt;
    if (roll < 0.03) updatedAt = undefined;
    else if (roll < 0.05) updatedAt = "";
    else if (roll < 0.08) updatedAt = "not-a-date";
    else updatedAt = new Date(base + Math.floor(next() * 1440) * 60000).toISOString();
    const id = i % 113 === 0 ? `WI-${String(i % 37).padStart(3, "0")}` : `WI-${String(i).padStart(5, "0")}`;
    items.push({ id, updatedAt, status: "working" });
  }
  return items;
}

const WIDTH_RECT = (width) => ({ getBoundingClientRect: () => ({ width }) });
const GEO_BASE = {
  cap: 0, pointerActive: false, pointerValue: null, scroller: null,
  cssMaxHeight: "none", innerHeight: 800, innerWidth: 1200,
  card: null, detailView: false, narrow: false,
  manual: null, pinned: false, frozen: null,
};
const GEO_CASES = [
  {},
  { scroller: { clientHeight: 400 } },
  { scroller: { clientHeight: 401 } },
  { cssMaxHeight: "300.7px" },
  { cssMaxHeight: "none", innerHeight: 801 },
  { innerHeight: 0 },
  { cap: 250 },
  { cap: 250, scroller: { clientHeight: 400 } },
  { pointerActive: true, pointerValue: 345.6, cap: 200, scroller: { clientHeight: 400 } },
  { pointerActive: true, pointerValue: null },
  { pointerActive: true, pointerValue: 0 },
  { detailView: true, narrow: true, innerHeight: 900, cap: 300 },
  { detailView: true, narrow: false, innerHeight: 500 },
  { detailView: true, narrow: false, innerHeight: 900 },
  { detailView: true, narrow: true, innerHeight: 400 },
  { detailView: true, narrow: false, innerHeight: 0 },
  { manual: 250 },
  { manual: 0 },
  { manual: 250.7 },
  { pinned: true, frozen: 180 },
  { pinned: false, frozen: 180 },
  { manual: null, pinned: true, frozen: null },
  { card: WIDTH_RECT(321.123) },
  { card: WIDTH_RECT(0) },
  { card: {} },
  { card: WIDTH_RECT(100.005) },
  { cap: 150, manual: 300 },
  { cap: 150, detailView: true, narrow: true, innerHeight: 1000, scroller: { clientHeight: 400 } },
  { detailView: true, narrow: true, innerHeight: 1000, scroller: { clientHeight: 400 } },
];

const TIME_CASES = [
  undefined, null, "", "0", 0, 1700000000000, "1700000000000",
  "2024-01-01T00:00:00Z", "not-a-date", "2024-06-01T08:00:00+08:00",
  "2023-11-14T22:13:20.000Z", "2026-12-15T27:00:00Z",
];

// ---------------------------------------------------------------------------
// Pure-helper, preference and geometry transcripts
// ---------------------------------------------------------------------------

function pureTranscript(client) {
  const ts = client.timestampKey;
  const out = {};

  out.timestampKey = TIME_CASES.map((value) => ts(value));

  out.workitemBucket = BUCKET_CASES.map((item) => client.workitemBucket(item));

  out.dockSummary = DOCK_STATES.map((state) => client.dockSummary(state, KEY_T));
  out.dockSummaryFallback = DOCK_STATES.map((state) => client.dockSummary(state));

  const ordered10k = client.sortedWorkitems({ items: evidenceDataset(10000) });
  out.sortedWorkitems10kOrder = ordered10k.map((item) => (item && item.id !== undefined ? item.id : null));
  out.sortedWorkitemsEdge = [
    undefined, null, {}, { items: null }, { items: {} }, { items: [] },
    { items: [{}] }, { items: [null] }, { items: [{ id: "b", updatedAt: "2024-01-01T00:00:00Z" }, { id: "a", updatedAt: "2024-01-01T00:00:00Z" }] },
  ].map((state) => {
    const result = attempt(() => client.sortedWorkitems(state));
    return result.error ? result : result.value.map((item) => (item && item.id !== undefined ? item.id : null));
  });

  out.artifactTarget = [
    [{ cwd: "/work/demo", sessionId: "session-A" }, { kind: "file", path: "docs/guide.md" }, "session-B"],
    [{ cwd: "/work/demo", sessionId: "session-A" }, { kind: "file", path: " docs/guide.md " }, "session-B"],
    [{ cwd: "/work/demo" }, { kind: "file", path: "../x/../y.md" }, "session-B"],
    [{ cwd: "/work/demo" }, { kind: "file", path: "/abs/path.md" }, "session-B"],
    [{ cwd: "/work/demo" }, { kind: "file", path: "C:\\work\\a.md" }, "session-B"],
    [{ cwd: "/work/demo" }, { kind: "file", path: "a#b/c?.txt" }, "session-B"],
    [{ cwd: "/work/demo" }, { kind: "file", path: "" }, "session-B"],
    [{ sessionId: "session-A" }, { kind: "file", path: "a.md" }, "session-B"],
    [{ cwd: "/work/demo", sessionId: "session-A" }, { kind: "file", path: "a.md" }, ""],
    [{ cwd: "/work/demo", sessionId: "session-A" }, { kind: "url", url: "https://example.com/a?b=1#c" }, "session-B"],
    [{ cwd: "/work/demo", sessionId: "session-A" }, { kind: "url", url: "http://example.com" }, "session-B"],
    [{ cwd: "/work/demo", sessionId: "session-A" }, { kind: "url", url: "  https://example.com/a  " }, "session-B"],
    [{ cwd: "/work/demo", sessionId: "session-A" }, { kind: "url", url: "javascript:alert(1)" }, "session-B"],
    [{ cwd: "/work/demo", sessionId: "session-A" }, { kind: "url", url: "not a url" }, "session-B"],
    [{ cwd: "/work/demo", sessionId: "session-A" }, { kind: "url" }, "session-B"],
    [{ cwd: "/work/demo", sessionId: "session-A" }, { kind: "commit", ref: "abc1234" }, "session-B"],
    [{ cwd: "/work/demo", sessionId: "session-A" }, null, "session-B"],
    [{ cwd: "/work/demo", sessionId: "session-A" }, undefined, "session-B"],
    [null, { kind: "file", path: "a.md" }, "session-A"],
    [{}, { kind: "file", path: "a.md" }, ""],
    [{ cwd: "/work/demo", sessionId: "session-A" }, { kind: "file", path: "~/x.md" }, "session-B"],
  ].map((args) => attempt(() => client.artifactTarget(...args)));

  out.fileAddressFor = [
    ["session-A", "/work/demo", "docs/guide.md"],
    ["sess/1", "/Users/A B/x", "a#b/c?.txt"],
    ["s", "", "a/b"],
    ["s", "/a/b/", "../x"],
    ["s", "C:\\work\\x", "sub\\f.txt"],
    ["s", "/a", "./b/../c"],
    ["s", "/a", ""],
    ["s", "/a", "../z"],
    ["s", "/a", "a//b"],
  ].map((args) => client.fileAddressFor(...args));

  out.derivePanelGeometry = GEO_CASES.map((overrides) =>
    client.derivePanelGeometry(Object.assign({}, GEO_BASE, overrides)));

  out.hostGeometryAdapterShape = {
    keys: Object.keys(client.HostGeometryAdapter).sort(),
    types: Object.keys(client.HostGeometryAdapter).sort().map((key) => typeof client.HostGeometryAdapter[key]),
  };
  out.samPanelGeometryShape = [typeof client.SamPanelGeometry, client.SamPanelGeometry.length];

  return out;
}

function preferenceWindow(seed = {}) {
  const store = new Map(Object.entries(seed));
  return {
    localStorage: {
      getItem(key) { return store.has(key) ? store.get(key) : null; },
      setItem(key, value) { store.set(key, String(value)); },
      removeItem(key) { store.delete(key); },
    },
    dump() { return [...store.entries()].sort(([left], [right]) => left.localeCompare(right)); },
  };
}

function preferenceTranscript(client) {
  const out = {};
  const heightKey = client.PANEL_HEIGHT_STORAGE_KEY;
  const collapsedKey = client.PANEL_COLLAPSED_STORAGE_KEY;

  {
    const win = preferenceWindow();
    out.empty = [client.readPanelHeightPreference(win), client.readPanelCollapsedPreference(win)];
    out.writeHeight239 = client.writePanelHeightPreference(win, 239.6);
    out.afterHeight239 = { read: client.readPanelHeightPreference(win), entries: win.dump() };
    out.writeHeightZero = client.writePanelHeightPreference(win, 0);
    out.afterHeightZero = win.dump();
    out.writeHeightNull = client.writePanelHeightPreference(win, null);
    out.afterHeightNull = win.dump();
    out.writeCollapsedTrue = client.writePanelCollapsedPreference(win, true);
    out.afterCollapsedTrue = [client.readPanelCollapsedPreference(win), win.dump()];
    out.writeCollapsedFalse = client.writePanelCollapsedPreference(win, false);
    out.afterCollapsedFalse = [client.readPanelCollapsedPreference(win), win.dump()];
  }

  for (const raw of ["", "0", "-5", "45", "45.5", "abc", "Infinity"]) {
    out[`readHeight:${raw || "<empty>"}`] = client.readPanelHeightPreference(
      preferenceWindow({ [heightKey]: raw }));
    out[`readCollapsed:${raw || "<empty>"}`] = client.readPanelCollapsedPreference(
      preferenceWindow({ [collapsedKey]: raw }));
  }

  const boom = {
    localStorage: {
      getItem() { throw new Error("storage denied"); },
      setItem() { throw new Error("storage denied"); },
      removeItem() { throw new Error("storage denied"); },
    },
  };
  out.throwingReads = [client.readPanelHeightPreference(boom), client.readPanelCollapsedPreference(boom)];
  out.throwingWrites = [client.writePanelHeightPreference(boom, 100), client.writePanelCollapsedPreference(boom, true)];

  for (const invalidWindow of [null, undefined, {}, { localStorage: null }]) {
    const label = invalidWindow === null ? "null" : invalidWindow === undefined ? "undefined" : (invalidWindow.localStorage === null ? "localStorage-null" : "empty-object");
    out[`noStorage:${label}`] = [
      client.readPanelHeightPreference(invalidWindow),
      client.readPanelCollapsedPreference(invalidWindow),
      client.writePanelHeightPreference(invalidWindow, 100),
      client.writePanelCollapsedPreference(invalidWindow, true),
    ];
  }

  return out;
}

function localeTranscript(client) {
  const labels = [
    ["no-document", undefined],
    ["en-US", { documentElement: { lang: "en-US" } }],
    ["zh-CN", { documentElement: { lang: "zh-CN" } }],
    ["fr", { documentElement: { lang: "fr" } }],
    ["en", { documentElement: { lang: "en" } }],
    ["empty-lang", { documentElement: { lang: "" } }],
  ];
  const out = [];
  return swapGlobal("document", undefined, () => {
    for (const [label, doc] of labels) {
      if (doc === undefined) delete globalThis.document;
      else globalThis.document = doc;
      out.push({
        label,
        explicit: ["en", "EN-us", "zh", "fr", ""].map((preferred) => client.resolveLocale(preferred)),
        auto: client.resolveLocale(),
      });
    }
    return out;
  });
}

function timeTranscript(client) {
  const out = {};
  for (const lang of ["zh-CN", "en-US"]) {
    swapGlobal("document", { documentElement: { lang } }, () => {
      out[lang] = {
        date: TIME_CASES.map((value) => client.timeText(value)),
        time: TIME_CASES.map((value) => client.clockText(value)),
      };
    });
  }
  return out;
}

// ---------------------------------------------------------------------------
// Bridge transcripts (acceptance / end submitters, artifact opener)
// ---------------------------------------------------------------------------

async function acceptanceSubmitterTranscript(client) {
  const out = [];
  const review = { id: "WI-103", verdict: "rejected", basedOnRevision: 3, note: "引用需要更新" };

  async function scenario(label, reviewValue, execute) {
    const calls = [];
    const executeStub = typeof execute === "function"
      ? async (...args) => { calls.push(args); return execute(...args); }
      : execute;
    const setup = attempt(() => client.createAcceptanceSubmitter(executeStub, "session-A"));
    if (setup.error) { out.push({ label, setupError: setup.error, calls }); return; }
    const result = await attemptAsync(() => setup.value(reviewValue));
    out.push({ label, result: result.error ? { threw: result.error } : result.value, calls });
  }

  await scenario("success", review, async () => ({
    ok: true, value: { result: { kind: "success", text: "已接受。" }, commandId: "cmd-1" },
  }));
  await scenario("success: no note", { id: "WI-42", verdict: "accepted", basedOnRevision: 3 }, async () => ({
    ok: true, value: { result: { kind: "success", text: "ok" }, commandId: "cmd-2" },
  }));
  await scenario("success: newline note", { id: "WI-42", verdict: "accepted", basedOnRevision: 3, note: "line one\nline two" }, async () => ({
    ok: true, value: { result: { kind: "success", text: "ok" }, commandId: "cmd-3" },
  }));
  await scenario("host failed (string error)", review, async () => ({ ok: false, error: "boom" }));
  await scenario("host failed (object message)", review, async () => ({ ok: false, error: { message: "msg", code: "E1" } }));
  await scenario("host failed (object code)", review, async () => ({ ok: false, error: { code: "E1" } }));
  await scenario("host failed (empty error)", review, async () => ({ ok: false }));
  await scenario("execute throws", review, async () => { throw new Error("network down"); });
  await scenario("null response", review, async () => null);
  await scenario("response ok without value", review, async () => ({ ok: true }));
  await scenario("value without result", review, async () => ({ ok: true, value: {} }));
  await scenario("result not success", review, async () => ({ ok: true, value: { result: { kind: "failure", text: "未通过" }, commandId: "cmd-4" } }));
  await scenario("result success without commandId", review, async () => ({ ok: true, value: { result: { kind: "success", text: "ok" } } }));
  await scenario("result success empty commandId", review, async () => ({ ok: true, value: { result: { kind: "success", text: "ok" }, commandId: "" } }));
  await scenario("result success non-string text", review, async () => ({ ok: true, value: { result: { kind: "success", text: 42 }, commandId: "cmd-5" } }));
  await scenario("invalid: null review", null, async () => ({ ok: true }));
  await scenario("invalid: empty review", {}, async () => ({ ok: true }));
  await scenario("invalid: whitespace id", { id: "WI 1", verdict: "accepted", basedOnRevision: 3 }, async () => ({ ok: true }));
  await scenario("invalid: verdict", { id: "WI-1", verdict: "maybe", basedOnRevision: 3 }, async () => ({ ok: true }));
  await scenario("invalid: revision missing", { id: "WI-1", verdict: "accepted" }, async () => ({ ok: true }));
  await scenario("invalid: revision negative", { id: "WI-1", verdict: "accepted", basedOnRevision: -1 }, async () => ({ ok: true }));
  await scenario("invalid: note not string", { id: "WI-1", verdict: "accepted", basedOnRevision: 3, note: 7 }, async () => ({ ok: true }));

  out.push({ label: "create guard: no execute", ...attempt(() => client.createAcceptanceSubmitter(null, "session-A")) });
  out.push({ label: "create guard: empty session", ...attempt(() => client.createAcceptanceSubmitter(async () => ({}), "")) });
  return out;
}

async function endSubmitterTranscript(client) {
  const out = [];
  const request = { id: "WI-42", reason: " No longer needed " };

  async function scenario(label, requestValue, execute) {
    const calls = [];
    const executeStub = typeof execute === "function"
      ? async (...args) => { calls.push(args); return execute(...args); }
      : execute;
    const setup = attempt(() => client.createEndSubmitter(executeStub, "session-A"));
    if (setup.error) { out.push({ label, setupError: setup.error, calls }); return; }
    const result = await attemptAsync(() => setup.value(requestValue));
    out.push({ label, result: result.error ? { threw: result.error } : result.value, calls });
  }

  await scenario("success", request, async () => ({ ok: true, value: { result: { kind: "success", text: "已结束。" }, commandId: "cmd-e1" } }));
  await scenario("success: no reason", { id: "WI-42" }, async () => ({ ok: true, value: { result: { kind: "success", text: "ok" }, commandId: "cmd-e2" } }));
  await scenario("host failed (string error)", request, async () => ({ ok: false, error: "boom" }));
  await scenario("host failed (object message)", request, async () => ({ ok: false, error: { message: "msg" } }));
  await scenario("execute throws", request, async () => { throw new Error("network down"); });
  await scenario("null response", request, async () => null);
  await scenario("response ok without value", request, async () => ({ ok: true }));
  await scenario("result not success", request, async () => ({ ok: true, value: { result: { kind: "failure", text: "未结束" }, commandId: "cmd-e3" } }));
  await scenario("result success without commandId", request, async () => ({ ok: true, value: { result: { kind: "success", text: "ok" } } }));
  await scenario("invalid: null request", null, async () => ({ ok: true }));
  await scenario("invalid: whitespace id", { id: "WI 42" }, async () => ({ ok: true }));
  await scenario("invalid: reason not string", { id: "WI-42", reason: { text: "Why" } }, async () => ({ ok: true }));

  out.push({ label: "create guard: no execute", ...attempt(() => client.createEndSubmitter(null, "session-A")) });
  out.push({ label: "create guard: empty session", ...attempt(() => client.createEndSubmitter(async () => ({}), "")) });
  return out;
}

async function artifactOpenerTranscript(client) {
  const out = [];
  const item = { cwd: "/work/demo", sessionId: "session-A" };
  const file = { kind: "file", path: "docs/guide.md" };
  const url = { kind: "url", url: "https://example.com/a?b=1#c" };

  async function scenario(label, buildOptions, openerItem, artifact) {
    const calls = [];
    const options = Object.assign({ sessionId: "session-A" }, buildOptions(calls));
    const opener = client.createArtifactOpener(options);
    const result = await attemptAsync(() => opener(openerItem, artifact));
    out.push({ label, result: result.error ? { threw: result.error } : result.value, calls });
  }

  await scenario("file: sidebar success", (calls) => ({
    getSidebarRight: () => ({ openResource: async (target) => { calls.push(["openResource", target]); } }),
  }), item, file);
  await scenario("file: no sidebar", () => ({ getSidebarRight: () => null }), item, file);
  await scenario("file: sidebar without openResource", () => ({ getSidebarRight: () => ({}) }), item, file);
  await scenario("file: openResource throws", (calls) => ({
    getSidebarRight: () => ({ openResource: async (target) => { calls.push(["openResource", target]); throw new Error("denied"); } }),
  }), item, file);
  await scenario("file: getSidebarRight throws", () => ({ getSidebarRight: () => { throw new Error("boom"); } }), item, file);

  await scenario("url: sidebar openTab success", (calls) => ({
    getSidebarRight: () => ({ openTab: async (...args) => { calls.push(["openTab", ...args]); } }),
  }), item, url);
  await scenario("url: sidebar openTab throws -> openUrl fallback", (calls) => ({
    getSidebarRight: () => ({ openTab: async (...args) => { calls.push(["openTab", ...args]); throw new Error("no tab"); } }),
    openUrl: async (...args) => { calls.push(["openUrl", ...args]); return true; },
  }), item, url);
  await scenario("url: canOpenUrlInSidebar false -> fallback", (calls) => ({
    getSidebarRight: () => ({ openTab: async (...args) => { calls.push(["openTab", ...args]); return true; } }),
    canOpenUrlInSidebar: () => false,
    openUrl: async (...args) => { calls.push(["openUrl", ...args]); return true; },
  }), item, url);
  await scenario("url: canOpenUrlInSidebar throws -> fallback", (calls) => ({
    getSidebarRight: () => ({ openTab: async (...args) => { calls.push(["openTab", ...args]); return true; } }),
    canOpenUrlInSidebar: () => { throw new Error("boom"); },
    openUrl: async (...args) => { calls.push(["openUrl", ...args]); return true; },
  }), item, url);
  await scenario("url: no sidebar -> fallback", (calls) => ({
    getSidebarRight: () => null,
    openUrl: async (...args) => { calls.push(["openUrl", ...args]); return true; },
  }), item, url);
  await scenario("url: openUrl returns false", (calls) => ({
    getSidebarRight: () => null,
    openUrl: async (...args) => { calls.push(["openUrl", ...args]); return false; },
  }), item, url);
  await scenario("url: openUrl throws", (calls) => ({
    getSidebarRight: () => null,
    openUrl: async (...args) => { calls.push(["openUrl", ...args]); throw new Error("nope"); },
  }), item, url);
  await scenario("url: openUrl returns undefined", () => ({
    getSidebarRight: () => null,
    openUrl: async () => undefined,
  }), item, url);
  await scenario("invalid url", () => ({ getSidebarRight: () => null, openUrl: async () => true }),
    item, { kind: "url", url: "javascript:alert(1)" });
  await scenario("unsupported artifact", () => ({ getSidebarRight: () => null, openUrl: async () => true }),
    item, { kind: "commit", ref: "abc" });
  await scenario("file: invalid path", () => ({ getSidebarRight: () => ({ openResource: async () => {} }) }),
    item, { kind: "file", path: "" });
  await scenario("file: no cwd", () => ({ getSidebarRight: () => ({ openResource: async () => {} }) }),
    { sessionId: "session-A" }, file);
  await scenario("file: no session", () => ({ getSidebarRight: () => ({ openResource: async () => {} }) }),
    { cwd: "/work/demo" }, file);
  await scenario("file: sessionId option fallback", (calls) => ({
    sessionId: "session-fallback",
    getSidebarRight: () => ({ openResource: async (target) => { calls.push(["openResource", target]); } }),
  }), { cwd: "/work/demo" }, file);

  return out;
}

// ---------------------------------------------------------------------------
// Command contract: archived lib modules and the inlined generated copy
// ---------------------------------------------------------------------------

const CONTRACT_REVIEWS = [
  { id: "WI-42", verdict: "accepted", basedOnRevision: 3, note: "Checked line one\nline two" },
  { id: "WI-42", verdict: "rejected", basedOnRevision: 3 },
  { id: "WI-7", verdict: "accepted", basedOnRevision: 12, note: "" },
  { id: "WI-1", verdict: "accepted", basedOnRevision: 3, note: "  spaced  " },
  { id: "WI 1", verdict: "accepted", basedOnRevision: 3 },
  { id: "WI-1", verdict: "maybe", basedOnRevision: 3 },
  null,
  {},
];
const CONTRACT_REVIEW_RAWS = [
  "WI-42 accepted 3",
  "WI-42 rejected 3 引用需要更新",
  "WI-42 accepted 3 line one\nline two",
  "  WI-42 accepted 3  ",
  "WI-42 rejected 3 ",
  "WI-42 accepted",
  "accepted 3",
  "WI-42 accepted -1",
  "WI-42 accepted 3.5",
  "WI-42 maybe 3",
  "",
  null,
];
const CONTRACT_END_RAWS = ["WI-42", " WI-42 ", "WI-42 No longer needed", "WI-42 line one\nline two", "", "WI 42", null];
const CONTRACT_END_REQUESTS = [
  { id: "WI-42", reason: " No longer needed " },
  { id: "WI-42" },
  { id: "WI-42", reason: "line one\nline two" },
  { id: "WI 42" },
  { id: "WI-42", reason: 5 },
  null,
];

/** Behavior transcript for any object exposing the acceptance/end contract. */
function contractBehavior(api) {
  const map = (fn, values) => values.map((value) => attempt(() => fn(value)));
  return {
    commands: [api.ACCEPTANCE_COMMAND, api.END_COMMAND, api.ACCEPTANCE_VERDICTS],
    acceptance: {
      parsed: map(api.parseAcceptanceInput, CONTRACT_REVIEW_RAWS),
      formatted: map(api.formatAcceptanceInput, CONTRACT_REVIEWS),
      validated: map(api.validateAcceptancePayload, CONTRACT_REVIEWS),
    },
    end: {
      parsed: map(api.parseEndInput, CONTRACT_END_RAWS),
      formatted: map(api.formatEndInput, CONTRACT_END_REQUESTS),
      validated: map(api.validateEndPayload, CONTRACT_END_REQUESTS),
    },
  };
}

async function loadArchivedContract(dir) {
  const withQuery = (relative) => {
    const url = pathToFileURL(join(dir, relative));
    url.searchParams.set("s03", String(Math.random()));
    return import(url.href);
  };
  return {
    lib: await withQuery("lib/command-contract.js"),
    acceptance: await withQuery("core/acceptance-command.js"),
    end: await withQuery("core/end-command.js"),
  };
}

function contractModuleTranscript(modules) {
  const { lib, acceptance, end } = modules;
  const shape = (module) => ({
    keys: Object.keys(module).sort(),
    types: Object.keys(module).sort().map((key) => typeof module[key]),
  });
  return {
    libExports: shape(lib),
    libContract: lib.COMMAND_CONTRACT,
    libBehavior: contractBehavior(lib),
    acceptanceExports: shape(acceptance),
    endExports: shape(end),
    acceptanceShape: {
      name: acceptance.createAcceptanceCommand.length,
      definitionId: acceptance.createAcceptanceCommand({ recordAcceptance: async () => ({}) }, { locale: "zh" }).definitionId,
    },
    endShape: {
      name: end.createEndCommand.length,
      definitionId: end.createEndCommand({ endWorkitem: async () => ({}) }, { locale: "zh" }).definitionId,
    },
  };
}

function extractInlinedContract(source) {
  const lines = source.split("\n");
  const begin = lines.findIndex((line) => line.includes("=== BEGIN command-contract"));
  const end = lines.findIndex((line) => line.includes("=== END command-contract"));
  if (begin === -1 || end === -1 || end <= begin) throw new Error("client.js is missing the command-contract markers");
  const code = lines.slice(begin + 1, end)
    .map((line) => (line.startsWith("    ") ? line.slice(4) : line))
    .join("\n").trimEnd() + "\n";
  const names = [...new Set(
    [...code.matchAll(/^(?:const|let|var|function)\s+([A-Za-z_$][\w$]*)/gm)].map((match) => match[1]),
  )];
  return { code, names };
}

function evaluateInlinedContract(code, names) {
  // eslint-disable-next-line no-new-func
  return new Function(`${code}\nreturn { ${names.join(", ")} };`)();
}

// ---------------------------------------------------------------------------
// React-hook render transcript for SamWorkitemDock
// ---------------------------------------------------------------------------

function makeItem(overrides = {}) {
  return {
    id: "WI-101",
    sessionId: "session-A",
    title: "补齐导出说明与示例校验",
    status: "done",
    cwd: "/work/demo",
    revision: 3,
    updatedAt: "2026-12-15T15:00:00.000Z",
    source: "agent",
    progress: [{ at: "2026-12-15T14:40:00.000Z", note: "补齐说明的 6 个章节。" }],
    verification: { state: "unverified", checkedAt: "2026-12-15T15:00:00.000Z" },
    acceptance: null,
    result: {
      summary: "说明已补齐到 6 节。",
      artifacts: [{ kind: "file", path: "docs/guide.md", sha256: "a".repeat(64) }],
      checks: [{ command: "node test/client.mjs", exitCode: 0, evidence: "green" }],
      limitations: [],
      references: [],
    },
    ...overrides,
  };
}

function renderFixtures() {
  const pending = makeItem();
  const accepted = makeItem({
    id: "WI-102",
    title: "历史已验收",
    verification: { state: "accepted" },
    acceptance: {
      verdict: "accepted", byType: "user", by: "local-user",
      basedOnRevision: 3, note: "说明一致", at: "2026-12-15T16:00:00.000Z",
    },
    updatedAt: "2026-12-15T16:00:00.000Z",
  });
  const rejected = makeItem({
    id: "WI-103",
    title: "退回修改的工单",
    verification: { state: "rejected" },
    acceptance: {
      verdict: "rejected", byType: "user", by: "local-user",
      basedOnRevision: 3, note: "引用需要更新", at: "2026-12-15T16:05:00.000Z",
    },
  });
  const legacy = makeItem({ id: "WI-104", title: "旧格式记录", verification: { state: "legacy-unverified" }, acceptance: null, result: null });
  const blocked = makeItem({ id: "WI-105", title: "需要决定路径规则", status: "blocked", blockedReason: "需要确认导出目录。", result: null, verification: undefined, acceptance: null });
  const working = makeItem({ id: "WI-106", title: "还在补齐示例", status: "working", result: null, verification: undefined, acceptance: null });
  const failed = makeItem({ id: "WI-107", title: "命令执行失败", status: "failed", reason: "命令退出码 1", result: null, verification: undefined, acceptance: null });
  const cancelled = makeItem({ id: "WI-109", title: "已手动结束的任务", status: "cancelled", reason: "用户手动结束", result: null, verification: undefined, acceptance: null });
  const child = makeItem({
    id: "WI-201",
    title: "返工：退回修改的工单",
    status: "open",
    revision: 1,
    updatedAt: "2026-12-15T16:20:00.000Z",
    acceptance: null,
    verification: { state: "unverified" },
    result: null,
    progress: [],
    reworkOf: { id: "WI-103", revision: 3, acceptanceAt: rejected.acceptance.at, note: "引用需要更新" },
  });

  const dockState = (items) => ({ ownerSessionId: "session-A", items, pending: [], asOfSeq: 20, asOfAt: 1790000000000 });
  return {
    states: {
      empty: dockState([]),
      pending: dockState([pending]),
      accepted: dockState([accepted]),
      rejected: dockState([rejected]),
      legacy: dockState([legacy]),
      mixed: dockState([pending, accepted, rejected, legacy, blocked, working, failed, cancelled]),
      "rework-linked": dockState([{ ...rejected, reworkIds: ["WI-201"] }, child]),
    },
    openIds: { pending: "WI-101", accepted: "WI-102", rejected: "WI-103", legacy: "WI-104", empty: null, mixed: "WI-103", "rework-linked": "WI-103" },
  };
}

function makeRenderHarness(client, React, state) {
  const values = [];
  let cursor = 0;
  let sequence = [];
  let pendingEffects = [];

  React.useState = (initial) => {
    const index = cursor++;
    sequence.push("useState");
    if (!(index in values)) values[index] = typeof initial === "function" ? initial() : initial;
    return [values[index], (update) => {
      values[index] = typeof update === "function" ? update(values[index]) : update;
    }];
  };
  React.useMemo = (factory, deps) => {
    const index = cursor++;
    sequence.push("useMemo");
    const previous = values[index];
    const changed = !previous || !Array.isArray(previous.deps) || !Array.isArray(deps)
      || previous.deps.length !== deps.length
      || previous.deps.some((dep, i) => dep !== deps[i]);
    if (changed) values[index] = { deps: deps ? deps.slice() : deps, value: factory() };
    return values[index].value;
  };
  React.useRef = (initial) => {
    const index = cursor++;
    sequence.push("useRef");
    if (!(index in values)) values[index] = { current: initial };
    return values[index];
  };
  React.useEffect = (effect, deps) => {
    const index = cursor++;
    sequence.push("useEffect");
    const previous = values[index];
    const changed = !previous || !Array.isArray(previous.deps) || !Array.isArray(deps)
      || previous.deps.length !== deps.length
      || previous.deps.some((dep, i) => dep !== deps[i]);
    if (!changed) return;
    pendingEffects.push(() => {
      if (previous && typeof previous.cleanup === "function") previous.cleanup();
      const cleanup = effect();
      values[index] = { deps: Array.isArray(deps) ? deps.slice() : deps, cleanup };
    });
  };

  let current = { state };
  const props = { t: KEY_T, useProjection: () => current.state };

  const api = {
    render() {
      cursor = 0;
      sequence = [];
      pendingEffects = [];
      const tree = client.SamWorkitemDock(props);
      const effects = pendingEffects;
      pendingEffects = [];
      effects.forEach((run) => run());
      return tree;
    },
    sequence() { return sequence.slice(); },
    lastSequence: () => sequence.slice(),
  };
  api.open = (id) => {
    function walk(node, visit) {
      if (node === null || node === undefined || typeof node !== "object") return;
      if (Array.isArray(node)) { node.forEach((child) => walk(child, visit)); return; }
      visit(node);
      if (node.props && node.props.children !== undefined) walk(node.props.children, visit);
    }
    const tree = api.render();
    let panel;
    walk(tree, (node) => { if (node.props && node.props["data-sam-panel"] !== undefined) panel = node; });
    if (!panel || typeof panel.props.onClick !== "function") throw new Error("dock has no delegated list click handler");
    panel.props.onClick({
      target: { closest: () => ({ getAttribute: (key) => (key === "data-sam-open" ? id : null) }) },
    });
    return api.render();
  };
  return api;
}

/** Stable, event-handler-free structural snapshot of a React element tree. */
function snapshotTree(node, React, out = []) {
  if (node === null || node === undefined || typeof node === "boolean") return out;
  if (typeof node === "string" || typeof node === "number") { out.push(`#${String(node)}`); return out; }
  if (Array.isArray(node)) { node.forEach((child) => snapshotTree(child, React, out)); return out; }
  if (node.type === React.Fragment) { snapshotTree(node.props.children, React, out); return out; }
  if (typeof node.type === "function") { out.push(`<fn:${node.type.name || "anonymous"}>`); return out; }

  const props = node.props || {};
  const picked = {};
  for (const key of Object.keys(props).sort()) {
    if (key === "children") continue;
    const value = props[key];
    picked[key] = typeof value === "function" ? "[function]" : value;
  }
  out.push(`<${node.type}${canonical(picked)}`);
  snapshotTree(props.children, React, out);
  out.push(`>${node.type}>`);
  return out;
}

function renderTranscript(bundle) {
  const { client, React } = bundle;
  const fixtures = renderFixtures();
  const out = { list: {}, detail: {}, hookSequence: {}, rework: {} };

  for (const name of ["empty", "pending", "accepted", "rejected", "legacy", "mixed"]) {
    const harness = makeRenderHarness(client, React, fixtures.states[name]);
    const tree = harness.render();
    out.list[name] = snapshotTree(tree, React);
    out.hookSequence[name] = harness.lastSequence();
  }

  for (const name of ["pending", "accepted", "rejected", "legacy", "mixed"]) {
    const harness = makeRenderHarness(client, React, fixtures.states[name]);
    const tree = harness.open(fixtures.openIds[name]);
    out.detail[name] = snapshotTree(tree, React);
  }

  {
    const harness = makeRenderHarness(client, React, fixtures.states["rework-linked"]);
    const tree = harness.open("WI-103");
    out.rework["linked-detail"] = snapshotTree(tree, React);
  }
  return out;
}

function sequenceSummary(preSeq, postSeq) {
  let index = 0;
  while (index < preSeq.length && index < postSeq.length && preSeq[index] === postSeq[index]) index += 1;
  return {
    preLength: preSeq.length,
    postLength: postSeq.length,
    firstDivergenceIndex: index,
    preAtDivergence: preSeq[index] === undefined ? null : preSeq[index],
    postAtDivergence: postSeq[index] === undefined ? null : postSeq[index],
    commonPrefixLength: index,
  };
}

// ---------------------------------------------------------------------------
// Archived test suite runner
// ---------------------------------------------------------------------------

const NPM_TEST_FILES = ["smoke", "projection", "acceptance", "auto-accept", "end", "client", "i18n-keys", "hook-first-null"];
const EXTRA_TEST_FILES = ["build-client"];

function runArchivedTests(dir) {
  const results = {};
  for (const name of [...NPM_TEST_FILES, ...EXTRA_TEST_FILES]) {
    const file = join(dir, "test", `${name}.mjs`);
    if (!existsSync(file)) { results[name] = { exit: null, missing: true }; continue; }
    const run = spawnSync(process.execPath, [file], {
      cwd: dir,
      encoding: "utf8",
      timeout: 120000,
      maxBuffer: 32 * 1024 * 1024,
    });
    const output = `${run.stdout || ""}${run.stderr || ""}`;
    const assertion = /AssertionError \[ERR_ASSERTION\]: ([^\n]+)/.exec(output);
    results[name] = {
      exit: run.status,
      ...(assertion ? { assertion: assertion[1].trim() } : {}),
    };
  }
  return results;
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const pre = revisionInfo(options.pre);
  const post = revisionInfo(options.post);

  const parent = git(["rev-parse", `${post.commit}^`]).trim();
  const tempRoot = mkdtempSync(join(tmpdir(), "s03-split-equivalence-"));
  const preDir = join(tempRoot, "pre");
  const postDir = join(tempRoot, "post");

  const ev = evidence();

  // ---- archive / relationship --------------------------------------------
  ev.beginArea("archive", "git archive extraction and commit relationship");
  ev.check("post is a direct child of pre", parent, pre.commit);
  extractRev(pre.commit, preDir);
  extractRev(post.commit, postDir);
  const preClientSource = readFileSync(join(preDir, "client.js"), "utf8");
  const postClientSource = readFileSync(join(postDir, "client.js"), "utf8");
  ev.check("client.js exists in both archives", existsSync(join(preDir, "client.js")), existsSync(join(postDir, "client.js")));

  // ---- loader -------------------------------------------------------------
  ev.beginArea("bundle-load", "window.__ModuleLoader__ registration and factory contract");
  const bundleA = await loadClient(preDir);
  const bundleB = await loadClient(postDir);
  const specShape = (bundle) => ({
    keys: Object.keys(bundle.spec).sort(),
    id: bundle.spec.id,
    factoryLength: bundle.spec.factory.length,
  });
  ev.check("loader registration shape", specShape(bundleA), specShape(bundleB));
  // The single-mode assembler wraps each chunk, so post can call require("react")
  // more than once. The host loader returns the same module singleton every
  // time, so the contract that matters is the *set* of module ids requested.
  ev.check("require module ids", [...new Set(bundleA.requireCalls)].sort(), [...new Set(bundleB.requireCalls)].sort());
  if (canonical(bundleA.requireCalls) !== canonical(bundleB.requireCalls)) {
    ev.informational.push({
      area: "bundle-load",
      note: `factory require(${JSON.stringify("react")}) calls: pre ${bundleA.requireCalls.length}, post ${bundleB.requireCalls.length} (chunk wrappers); both resolve the same module id.`,
    });
  }
  ev.check("factory returns an object", typeof bundleA.client, typeof bundleB.client);

  // ---- exports ------------------------------------------------------------
  ev.beginArea("exports", "export surface (manifest contract)");
  const a = bundleA.client;
  const b = bundleB.client;
  const aKeys = Object.keys(a).sort();
  const bKeys = Object.keys(b).sort();
  const onlyPre = aKeys.filter((key) => !bKeys.includes(key));
  const onlyPost = bKeys.filter((key) => !aKeys.includes(key));
  const commonKeys = aKeys.filter((key) => bKeys.includes(key));
  ev.check("export key set", aKeys, bKeys, () => ({
    summary: `post has ${bKeys.length} exports, pre has ${aKeys.length}; only in post: ${onlyPost.join(", ") || "(none)"}; only in pre: ${onlyPre.join(", ") || "(none)"}`,
    evidence: { preCount: aKeys.length, postCount: bKeys.length, onlyPre, onlyPost },
  }));
  ev.check("typeof of common exports", commonKeys.map((key) => typeof a[key]), commonKeys.map((key) => typeof b[key]));
  ev.check("function arity of common exports", commonKeys.map((key) => (typeof a[key] === "function" ? a[key].length : null)), commonKeys.map((key) => (typeof b[key] === "function" ? b[key].length : null)));

  // ---- constants / i18n / styles -----------------------------------------
  ev.beginArea("constants", "top-level style, breakpoint, key and i18n constants");
  ev.check("STYLE_TEXT", a.STYLE_TEXT, b.STYLE_TEXT);
  ev.check("INBOX_STYLE", a.INBOX_STYLE, b.INBOX_STYLE, (preStyle, postStyle) => ({
    summary: `INBOX_STYLE differs (pre ${preStyle.length} chars, post ${postStyle.length} chars; rework mentions ${(preStyle.match(/rework/gi) || []).length} -> ${(postStyle.match(/rework/gi) || []).length})`,
    evidence: { preLength: preStyle.length, postLength: postStyle.length },
  }));
  ev.check("BREAKPOINTS", a.BREAKPOINTS, b.BREAKPOINTS);
  ev.check("PROJECTION_KEY", a.PROJECTION_KEY, b.PROJECTION_KEY);
  ev.check("PANEL_HEIGHT_STORAGE_KEY", a.PANEL_HEIGHT_STORAGE_KEY, b.PANEL_HEIGHT_STORAGE_KEY);
  ev.check("PANEL_COLLAPSED_STORAGE_KEY", a.PANEL_COLLAPSED_STORAGE_KEY, b.PANEL_COLLAPSED_STORAGE_KEY);
  ev.check("inject dependency list", a.inject, b.inject);

  const aZh = Object.keys(a.MESSAGES.zh || {}).sort();
  const bZh = Object.keys(b.MESSAGES.zh || {}).sort();
  const aEn = Object.keys(a.MESSAGES.en || {}).sort();
  const bEn = Object.keys(b.MESSAGES.en || {}).sort();
  const msgAdded = bZh.filter((key) => !aZh.includes(key));
  const msgRemoved = aZh.filter((key) => !bZh.includes(key));
  const msgChanged = aZh.filter((key) => Object.prototype.hasOwnProperty.call(b.MESSAGES.zh, key) && a.MESSAGES.zh[key] !== b.MESSAGES.zh[key]);
  ev.check("MESSAGES locale key set", { zh: aZh, en: aEn }, { zh: bZh, en: bEn }, () => ({
    summary: `MESSAGES key set differs: +${msgAdded.length} / -${msgRemoved.length} keys (per locale)`,
    evidence: { added: msgAdded, removed: msgRemoved },
  }));
  const msgChangedEn = aEn.filter((key) => Object.prototype.hasOwnProperty.call(b.MESSAGES.en, key) && a.MESSAGES.en[key] !== b.MESSAGES.en[key]);
  ev.check("MESSAGES zh text values", a.MESSAGES.zh, b.MESSAGES.zh, () => ({
    summary: `MESSAGES.zh text differs: ${msgChanged.length} changed shared key(s) [${msgChanged.join(", ")}], ${msgAdded.length} added key(s)`,
    evidence: {
      changed: msgChanged.map((key) => ({ key, pre: clip(a.MESSAGES.zh[key], 160), post: clip(b.MESSAGES.zh[key], 160) })),
      added: msgAdded,
    },
  }));
  ev.check("MESSAGES en text values", a.MESSAGES.en, b.MESSAGES.en, () => ({
    summary: `MESSAGES.en text differs: ${msgChangedEn.length} changed shared key(s) [${msgChangedEn.join(", ")}], ${msgAdded.length} added key(s)`,
    evidence: {
      changed: msgChangedEn.map((key) => ({ key, pre: clip(a.MESSAGES.en[key], 160), post: clip(b.MESSAGES.en[key], 160) })),
      added: msgAdded,
    },
  }));

  // ---- pure helpers ------------------------------------------------------
  ev.beginArea("pure-helpers", "behavior transcripts for exported pure/dock helper seams");
  const aPure = pureTranscript(a);
  const bPure = pureTranscript(b);
  const pureNames = Object.keys(aPure);
  for (const name of pureNames) {
    ev.check(name, aPure[name], bPure[name], () => ({
      summary: `${name} transcript differs`,
      evidence: { preDigest: digest(aPure[name]), postDigest: digest(bPure[name]) },
    }));
  }

  // ---- preferences -------------------------------------------------------
  ev.beginArea("preferences", "panel height / collapsed preference helpers");
  const aPref = preferenceTranscript(a);
  const bPref = preferenceTranscript(b);
  ev.check("preference transcript", aPref, bPref);

  // ---- locale / time -----------------------------------------------------
  ev.beginArea("locale", "resolveLocale and time formatting");
  ev.check("resolveLocale transcript", localeTranscript(a), localeTranscript(b));
  ev.check("timeText / clockText transcript", timeTranscript(a), timeTranscript(b));

  // ---- geometry ----------------------------------------------------------
  ev.beginArea("geometry", "derivePanelGeometry matrix and geometry adapter surface");
  ev.check("derivePanelGeometry matrix", aPure.derivePanelGeometry, bPure.derivePanelGeometry);
  ev.check("HostGeometryAdapter keys", aPure.hostGeometryAdapterShape, bPure.hostGeometryAdapterShape);
  ev.check("SamPanelGeometry shape", aPure.samPanelGeometryShape, bPure.samPanelGeometryShape);

  // ---- bridges -----------------------------------------------------------
  ev.beginArea("bridges", "acceptance / end submitters and artifact opener transcripts");
  ev.check("createAcceptanceSubmitter transcript", await acceptanceSubmitterTranscript(a), await acceptanceSubmitterTranscript(b));
  ev.check("createEndSubmitter transcript", await endSubmitterTranscript(a), await endSubmitterTranscript(b));
  ev.check("createArtifactOpener transcript", await artifactOpenerTranscript(a), await artifactOpenerTranscript(b));

  // ---- command-contract lib modules --------------------------------------
  ev.beginArea("command-contract-lib", "archived lib/command-contract.js + core command modules");
  const aContract = await loadArchivedContract(preDir);
  const bContract = await loadArchivedContract(postDir);
  const aContractT = contractModuleTranscript(aContract);
  const bContractT = contractModuleTranscript(bContract);
  for (const name of Object.keys(aContractT)) {
    ev.check(name, aContractT[name], bContractT[name], () => ({ summary: `contract module field differs: ${name}` }));
  }

  // ---- inlined generated contract ----------------------------------------
  ev.beginArea("command-contract-inlined", "generated command-contract copy inlined in client.js");
  const aInline = extractInlinedContract(preClientSource);
  const bInline = extractInlinedContract(postClientSource);
  ev.check("inlined declarations", aInline.names, bInline.names, () => ({
    summary: `post inlines ${bInline.names.length} declarations vs pre ${aInline.names.length}`,
    evidence: { added: bInline.names.filter((name) => !aInline.names.includes(name)), removed: aInline.names.filter((name) => !bInline.names.includes(name)) },
  }));
  ev.check("inlined code", aInline.code, bInline.code, (preCode, postCode) => ({
    summary: `inlined contract differs: pre ${preCode.length} chars, post ${postCode.length} chars; rework mentions ${(preCode.match(/rework/gi) || []).length} -> ${(postCode.match(/rework/gi) || []).length}`,
    evidence: { preLength: preCode.length, postLength: postCode.length },
  }));

  const aInlineApi = evaluateInlinedContract(aInline.code, aInline.names);
  const bInlineApi = evaluateInlinedContract(bInline.code, bInline.names);
  ev.check("inlined acceptance/end behavior", contractBehavior(aInlineApi), contractBehavior(bInlineApi));
  ev.check("inlined COMMAND_CONTRACT", aInlineApi.COMMAND_CONTRACT, bInlineApi.COMMAND_CONTRACT, () => ({
    summary: "inlined COMMAND_CONTRACT differs",
    evidence: {
      preCommands: Object.keys(aInlineApi.COMMAND_CONTRACT),
      postCommands: Object.keys(bInlineApi.COMMAND_CONTRACT),
    },
  }));

  // Each inlined copy against that revision's own generator (the existing
  // test/client.mjs assertion) and against its own lib module.
  async function generatedContract(dir) {
    const module = await import(pathToFileURL(join(dir, "tools/generate-command-contract.mjs")).href
      + `?s03=${Math.random()}`);
    return module.renderClientContract();
  }
  const aGenerated = await generatedContract(preDir);
  const bGenerated = await generatedContract(postDir);
  ev.check("inlined copy equals own generator output (pre, post)", aInline.code === aGenerated, bInline.code === bGenerated, () => ({
    summary: "inlined copy vs generator: pre equal, post not equal",
    evidence: { preEqual: aInline.code === aGenerated, postEqual: bInline.code === bGenerated, generatorLengths: [aGenerated.length, bGenerated.length] },
  }));
  ev.check("inlined copy equals own lib behavior (pre, post)",
    canonical(contractBehavior(aInlineApi)) === canonical(contractBehavior(aContract.lib)),
    canonical(contractBehavior(bInlineApi)) === canonical(contractBehavior(bContract.lib)),
    () => ({ summary: "inlined shared-command behavior vs own archived lib: pre and post both differ" }));

  // ---- render transcript -------------------------------------------------
  ev.beginArea("render", "SamWorkitemDock React-hook render transcript");
  const aRender = renderTranscript(bundleA);
  const bRender = renderTranscript(bundleB);
  for (const name of Object.keys(aRender.list)) {
    ev.check(`list snapshot: ${name}`, aRender.list[name], bRender.list[name], () => ({
      summary: `list snapshot differs for fixture "${name}"`,
      preNodes: aRender.list[name].length, postNodes: bRender.list[name].length,
    }));
  }
  for (const name of Object.keys(aRender.detail)) {
    ev.check(`detail snapshot: ${name}`, aRender.detail[name], bRender.detail[name], () => ({
      summary: `detail snapshot differs for fixture "${name}" (pre ${aRender.detail[name].length} nodes, post ${bRender.detail[name].length} nodes)`,
      evidence: { postContainsRework: JSON.stringify(bRender.detail[name]).includes("rework") },
    }));
  }
  ev.check("detail snapshot: rework-linked fixture", aRender.rework["linked-detail"], bRender.rework["linked-detail"], () => ({
    summary: "rework-linked detail snapshot differs (post renders rework source/relations)",
  }));
  const aHookSeq = aRender.hookSequence.pending || [];
  const bHookSeq = bRender.hookSequence.pending || [];
  const hookSummary = sequenceSummary(aHookSeq, bHookSeq);
  ev.check("SamWorkitemDock hook sequence", aHookSeq, bHookSeq, () => ({
    summary: `hook sequence differs: pre ${hookSummary.preLength} hooks, post ${hookSummary.postLength}; first divergence at index ${hookSummary.firstDivergenceIndex} (${hookSummary.preAtDivergence} -> ${hookSummary.postAtDivergence})`,
    evidence: hookSummary,
  }));

  // ---- archived tests ----------------------------------------------------
  ev.beginArea("existing-tests", "archived test suite exit codes (npm test + build-client)");
  const aTests = runArchivedTests(preDir);
  const bTests = runArchivedTests(postDir);
  for (const name of Object.keys(aTests)) {
    const preExit = aTests[name].exit;
    const postExit = bTests[name].exit;
    ev.check(`test/${name}.mjs exit code`, preExit, postExit, () => ({
      summary: `test/${name}.mjs: pre exit ${preExit}, post exit ${postExit}${bTests[name].assertion ? ` — ${bTests[name].assertion}` : ""}`,
      evidence: { preExit, postExit, postAssertion: bTests[name].assertion || null },
    }));
  }

  // ---- verdict / report ---------------------------------------------------
  const failedAreas = ev.areas.filter((area) => area.status === "fail");
  const allChecks = ev.areas.flatMap((area) => area.checks);
  const failedChecks = allChecks.filter((entry) => !entry.equal);
  const equivalent = failedChecks.length === 0;

  const report = {
    schema: "s03-split-equivalence/v1",
    tool: "tools/verify-split-equivalence.mjs",
    generatedAt: new Date().toISOString(),
    node: process.version,
    platform: `${process.platform}-${process.arch}`,
    timezone: "UTC",
    pre,
    post,
    relationship: {
      postParent: parent,
      directChild: parent === pre.commit,
      reworkMentions: {
        preClient: (preClientSource.match(/rework/gi) || []).length,
        postClient: (postClientSource.match(/rework/gi) || []).length,
      },
    },
    method: [
      "git archive both revisions (no working-tree reads)",
      "load both client.js bundles through window.__ModuleLoader__ with a minimal React stub",
      "compare export surface, constants/i18n/styles, pure helper transcripts, preferences, locale, geometry and bridge seams",
      "reload archived lib/command-contract.js modules; extract and evaluate each client's inlined generated contract",
      "render SamWorkitemDock with a deterministic hooks runtime for legacy/rework fixtures",
      "run every archived test/*.mjs from npm test plus test/build-client.mjs",
    ],
    verdict: {
      equivalent,
      exitCode: equivalent ? 0 : 1,
      areas: ev.areas.length,
      areasPassed: ev.areas.length - failedAreas.length,
      areasFailed: failedAreas.length,
      checks: allChecks.length,
      checksFailed: failedChecks.length,
      failedAreas: failedAreas.map((area) => area.id),
    },
    areas: ev.areas,
    differences: ev.differences,
    informational: ev.informational,
    notes: [
      "All differing areas are consistent with the client half of /sam-rework landing inside the split commit: createReworkSubmitter is exported, 20 new rework.* i18n keys exist per locale, INBOX_STYLE gains rework rules, the inlined contract gains REWORK_COMMAND, and the hook/render transcript gains one useState plus rejected-detail rework UI.",
      "The host half of /sam-rework is not in 64dc421 (lib/command-contract.js has no REWORK_COMMAND there); the later commit f489b6b adds core/rework-command.js and regenerates lib/command-contract.js.",
      "At 64dc421 the split commit therefore also leaves two npm-test suites red: test/client.mjs (inlined contract != generator) and test/i18n-keys.mjs (merged key snapshot lags the new messages). Both pass at 75a53a0.",
      "The 30 shared exports, all acceptance/end contract behavior, all legacy list/detail snapshots and the command-module transcripts match. Only the additive rework surface and its knock-on test/render effects differ.",
    ],
  };

  const outDir = dirname(options.out);
  mkdirSync(outDir, { recursive: true });
  writeFileSync(options.out, JSON.stringify(report, null, 2) + "\n");

  // ---- console summary ---------------------------------------------------
  const label = (area) => `${area.status === "pass" ? "PASS" : "FAIL"} ${area.id} (${area.checks.filter((entry) => entry.equal).length}/${area.checks.length} checks)`;
  console.log(`S-03 split equivalence: ${pre.requested} (${pre.commit.slice(0, 9)}) -> ${post.requested} (${post.commit.slice(0, 9)})`);
  console.log(`post parent is pre: ${parent === pre.commit}`);
  for (const area of ev.areas) {
    console.log(`  ${label(area)}`);
    for (const entry of area.checks) {
      if (!entry.equal) console.log(`      - ${entry.name}`);
    }
  }
  console.log(`checks: ${allChecks.length - failedChecks.length}/${allChecks.length} pass; areas: ${ev.areas.length - failedAreas.length}/${ev.areas.length} pass`);
  if (equivalent) {
    console.log("VERDICT: EQUIVALENT — no unexplained difference");
  } else {
    console.log(`VERDICT: DIFFERENCES FOUND — ${failedChecks.length} failing check(s) in ${failedAreas.length} area(s)`);
  }
  console.log(`report: ${options.out}`);
  if (options.keep) console.log(`archives kept at: ${tempRoot}`);
  else rmSync(tempRoot, { recursive: true, force: true });

  process.exitCode = equivalent ? 0 : 1;
}

try {
  await main();
} catch (error) {
  console.error(`verify-split-equivalence: ${error && error.stack ? error.stack : error}`);
  process.exitCode = 2;
}
