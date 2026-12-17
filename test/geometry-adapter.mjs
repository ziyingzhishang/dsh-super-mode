/**
 * S-02 HostGeometryAdapter tests. Proves three things without a browser:
 *
 *   1. The default adapter resolves every semantic anchor from the host DOM
 *      contract (data-composer-card / -seat / chain-overlay-fallback /
 *      conversation-scroll / phase) and degrades to null + native layout when
 *      a host private attribute is absent.
 *   2. SamPanelGeometry accepts an injected geometryAdapter and drives the
 *      panel width/cap/height from it, never touching the host selectors.
 *   3. A structurally missing anchor warns once per mount (console.warn +
 *      __samHarness.errors) and degrades gracefully instead of throwing.
 */
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";

const priorWindow = globalThis.window;
let specification;
globalThis.window = { __ModuleLoader__: { load(value) { specification = value; } } };
try {
  await import(`${pathToFileURL(new URL("../client.js", import.meta.url).pathname).href}?test=${Date.now()}`);
} finally {
  if (priorWindow === undefined) delete globalThis.window;
  else globalThis.window = priorWindow;
}
assert.ok(specification, "client module registered with the DSH module loader");

const Fragment = Symbol("Fragment");
const cleanups = [];
const React = {
  Fragment,
  createElement(type, props, ...children) {
    const next = { ...(props || {}) };
    if (children.length === 1) next.children = children[0];
    else if (children.length > 0) next.children = children;
    return { type, props: next };
  },
  // Run the layout effect synchronously so SamPanelGeometry's DOM binding is
  // deterministic; capture cleanups so teardown can be asserted separately.
  useLayoutEffect(effect) {
    const cleanup = effect();
    if (typeof cleanup === "function") cleanups.push(cleanup);
  },
};
const client = specification.factory((name) => (name === "react" ? React : undefined));
const { HostGeometryAdapter, SamPanelGeometry } = client;
assert.equal(typeof HostGeometryAdapter, "object", "HostGeometryAdapter is exported");
assert.equal(typeof SamPanelGeometry, "function", "SamPanelGeometry is exported");

// ---------------------------------------------------------------------------
// Minimal fake DOM (attribute selectors + rects only — no browser needed).
// ---------------------------------------------------------------------------

function matchesSelector(el, selector) {
  const re = /\[([a-zA-Z0-9_-]+)(?:="([^"]*)")?\]/g;
  let m;
  let saw = false;
  while ((m = re.exec(selector))) {
    saw = true;
    if (!el.hasAttribute(m[1])) return false;
    if (m[2] !== undefined && el.getAttribute(m[1]) !== m[2]) return false;
  }
  return saw;
}

function queryAll(root, selector) {
  const result = [];
  const walk = (node) => {
    for (const child of node.children) {
      if (matchesSelector(child, selector)) result.push(child);
      walk(child);
    }
  };
  walk(root);
  return result;
}

function makeFakeElement(tag, attrs = {}, opts = {}) {
  const styleVars = {};
  const rect = {
    width: opts.width ?? 0,
    height: opts.height ?? 0,
    top: 0,
    left: 0,
    right: opts.width ?? 0,
    bottom: opts.height ?? 0,
  };
  const listeners = new Map();
  const el = {
    tagName: String(tag).toUpperCase(),
    _attrs: { ...attrs },
    _visible: opts.visible !== false,
    children: [],
    clientHeight: opts.clientHeight ?? opts.height ?? 0,
    parentElement: null,
    ownerDocument: null,
    style: {
      width: "",
      marginInline: "",
      setProperty(name, value) { styleVars[name] = value; },
      getPropertyValue(name) { return styleVars[name] || ""; },
      removeProperty(name) { delete styleVars[name]; },
    },
    classList: {
      _set: new Set(),
      contains(name) { return this._set.has(name); },
      add(name) { this._set.add(name); },
      remove(name) { this._set.delete(name); },
    },
    getBoundingClientRect() { return { ...rect }; },
    getClientRects() { return this._visible ? [{ ...rect }] : []; },
    hasAttribute(name) { return name in this._attrs; },
    getAttribute(name) { return name in this._attrs ? this._attrs[name] : null; },
    setAttribute(name, value) { this._attrs[name] = String(value); },
    removeAttribute(name) { delete this._attrs[name]; },
    addEventListener(type, fn) { if (!listeners.has(type)) listeners.set(type, []); listeners.get(type).push(fn); },
    removeEventListener(type, fn) {
      const list = listeners.get(type);
      if (!list) return;
      const index = list.indexOf(fn);
      if (index >= 0) list.splice(index, 1);
    },
    appendChild(child) { this.children.push(child); child.parentElement = this; return child; },
    querySelector(selector) { return queryAll(this, selector)[0] || null; },
    querySelectorAll(selector) { return queryAll(this, selector); },
    focus() {},
    setPointerCapture() {},
    releasePointerCapture() {},
    closest() { return null; },
  };
  return el;
}

function makeFakeStorage(initial = {}) {
  const data = { ...initial };
  return {
    getItem(key) { return key in data ? data[key] : null; },
    setItem(key, value) { data[key] = String(value); },
    removeItem(key) { delete data[key]; },
    data,
  };
}

function makeFakeWindow(opts = {}) {
  const listeners = new Map();
  return {
    innerWidth: opts.innerWidth ?? 1200,
    innerHeight: opts.innerHeight ?? 800,
    localStorage: makeFakeStorage(opts.storage),
    __samHarness: opts.harness ?? null,
    getComputedStyle() { return { maxHeight: "none", visibility: "visible", display: "block" }; },
    requestAnimationFrame(callback) { return setTimeout(callback, 0); },
    cancelAnimationFrame(id) { clearTimeout(id); },
    setTimeout,
    clearTimeout,
    ResizeObserver: class { constructor(cb) { this.cb = cb; } observe() {} disconnect() {} },
    MutationObserver: class { constructor(cb) { this.cb = cb; } observe() {} disconnect() {} },
    addEventListener(type, fn) { if (!listeners.has(type)) listeners.set(type, []); listeners.get(type).push(fn); },
    removeEventListener(type, fn) {
      const list = listeners.get(type);
      if (!list) return;
      const index = list.indexOf(fn);
      if (index >= 0) list.splice(index, 1);
    },
  };
}

function makeFakeDocument(win) {
  const documentElement = makeFakeElement("html");
  const body = makeFakeElement("body");
  const doc = { body, documentElement, defaultView: win };
  body.ownerDocument = doc;
  documentElement.ownerDocument = doc;
  return doc;
}

// ---------------------------------------------------------------------------
// Test 1 — default adapter resolves host anchors and degrades when absent.
// ---------------------------------------------------------------------------

{
  const win = makeFakeWindow();
  const doc = makeFakeDocument(win);
  // One host root carries every anchor; panel and card are its children.
  const composerRoot = makeFakeElement("div", {
    "data-composer-seat": "",
    "data-phase": "idle",
    "data-conversation-scroll": "",
  });
  const panel = makeFakeElement("div", { "data-sam-panel": "" });
  const card = makeFakeElement("div", { "data-composer-card": "" }, { width: 320, height: 96 });
  composerRoot.appendChild(panel);
  composerRoot.appendChild(card);
  doc.body.appendChild(composerRoot);
  panel.ownerDocument = doc;
  composerRoot.ownerDocument = doc;
  card.ownerDocument = doc;

  assert.equal(HostGeometryAdapter.getCard(panel), card, "getCard resolves the visible composer card");
  assert.equal(HostGeometryAdapter.getObservedRoot(panel), composerRoot, "getObservedRoot resolves the composer seat");
  assert.equal(HostGeometryAdapter.getScroller(panel), composerRoot, "getScroller resolves the conversation scroller");
  assert.equal(HostGeometryAdapter.getPhaseRoot(panel), composerRoot, "getPhaseRoot resolves the phase-bearing ancestor");
}

{
  const win = makeFakeWindow();
  const doc = makeFakeDocument(win);
  const composerRoot = makeFakeElement("div", { "data-composer-seat": "", "data-phase": "settling" });
  const panel = makeFakeElement("div", { "data-sam-panel": "" });
  // The card exists but is hidden while the conversation is settling.
  const hiddenCard = makeFakeElement("div", { "data-composer-card": "" }, { width: 320, visible: false });
  composerRoot.appendChild(panel);
  composerRoot.appendChild(hiddenCard);
  doc.body.appendChild(composerRoot);
  panel.ownerDocument = doc;
  composerRoot.ownerDocument = doc;
  hiddenCard.ownerDocument = doc;

  assert.equal(HostGeometryAdapter.getCard(panel), null, "getCard skips a hidden settling card");
  assert.equal(HostGeometryAdapter.getPhaseRoot(panel), composerRoot, "phase root is still reachable while settling");
}

{
  const win = makeFakeWindow();
  const doc = makeFakeDocument(win);
  // No host anchor at all: everything degrades, observed root falls back to parent.
  const plainParent = makeFakeElement("div");
  const panel = makeFakeElement("div", { "data-sam-panel": "" });
  plainParent.appendChild(panel);
  doc.body.appendChild(plainParent);
  panel.ownerDocument = doc;
  plainParent.ownerDocument = doc;

  assert.equal(HostGeometryAdapter.getCard(panel), null, "getCard degrades to null without a host card");
  assert.equal(HostGeometryAdapter.getScroller(panel), null, "getScroller degrades to null without a host scroller");
  assert.equal(HostGeometryAdapter.getPhaseRoot(panel), null, "getPhaseRoot degrades to null without a phase root");
  assert.equal(HostGeometryAdapter.getObservedRoot(panel), plainParent, "getObservedRoot falls back to the panel parent");
}

// ---------------------------------------------------------------------------
// Test 2 — injected adapter decouples the geometry from the host selectors
// and reports structurally missing anchors once per mount.
// ---------------------------------------------------------------------------

{
  const calls = { card: 0, root: 0, scroller: 0, phase: 0 };
  const injected = {
    getCard(panel) { calls.card += 1; assert.ok(panel); return null; },
    getObservedRoot(panel) { calls.root += 1; return null; },
    getScroller(panel) { calls.scroller += 1; return null; },
    getPhaseRoot(panel) { calls.phase += 1; return null; },
  };
  const win = makeFakeWindow({ harness: { errors: [] } });
  const doc = makeFakeDocument(win);
  const panel = makeFakeElement("div", { "data-sam-panel": "" }, { width: 0, height: 0 });
  doc.body.appendChild(panel);
  panel.ownerDocument = doc;

  const originalWarn = console.warn;
  const warns = [];
  console.warn = (...args) => warns.push(args.join(" "));
  try {
    SamPanelGeometry({ node: panel, t: (key) => key, geometryAdapter: injected });
  } finally {
    console.warn = originalWarn;
  }

  assert.ok(calls.card > 0 && calls.root > 0 && calls.scroller > 0 && calls.phase > 0,
    "every injected adapter method was consulted instead of the host selectors");
  assert.equal(panel.style.width, "", "missing card degrades to native width");
  assert.equal(panel.style.getPropertyValue("--sam-panel-height"), "", "missing anchors degrade to native height");
  assert.deepEqual(win.__samHarness.errors, [
    "sam.geometry.missingAnchor:card",
    "sam.geometry.missingAnchor:phaseRoot",
    "sam.geometry.missingAnchor:scroller",
  ], "harness diagnostics record each missing anchor exactly once");
  assert.equal(warns.length, 3, "console.warn fires once per missing anchor");
  assert.ok(warns.every((w) => w.startsWith("[sam] host geometry anchor missing:")), "warn text is structured");
}

// ---------------------------------------------------------------------------
// Test 3 — injected fake anchors drive the panel width and cap; no warnings.
// ---------------------------------------------------------------------------

{
  const win = makeFakeWindow({ harness: { errors: [] } });
  const doc = makeFakeDocument(win);
  const panel = makeFakeElement("div", { "data-sam-panel": "" }, { width: 0, height: 40 });
  doc.body.appendChild(panel);
  panel.ownerDocument = doc;

  const fakeCard = makeFakeElement("div", {}, { width: 320 });
  const fakeScroller = makeFakeElement("div", {}, { clientHeight: 400 });
  const fakePhase = makeFakeElement("div", { "data-phase": "idle" });
  const injected = {
    getCard: () => fakeCard,
    getObservedRoot: () => panel,
    getScroller: () => fakeScroller,
    getPhaseRoot: () => fakePhase,
  };

  const originalWarn = console.warn;
  const warns = [];
  console.warn = (...args) => warns.push(args.join(" "));
  try {
    SamPanelGeometry({ node: panel, t: (key) => key, geometryAdapter: injected });
  } finally {
    console.warn = originalWarn;
  }

  assert.equal(panel.style.width, "320px", "injected card width drives the panel width");
  assert.equal(panel.style.getPropertyValue("--sam-panel-cap"), "200px", "injected scroller clientHeight drives the drag cap");
  assert.deepEqual(win.__samHarness.errors, [], "fully-bound anchors produce no diagnostics");
  assert.equal(warns.length, 0, "fully-bound anchors produce no warnings");
}

// ---------------------------------------------------------------------------
// Test 4 — teardown of the injected-adapter mount does not throw.
// ---------------------------------------------------------------------------

{
  const win = makeFakeWindow();
  const doc = makeFakeDocument(win);
  const panel = makeFakeElement("div", { "data-sam-panel": "" }, { width: 0, height: 40 });
  doc.body.appendChild(panel);
  panel.ownerDocument = doc;
  const injected = { getCard: () => null, getObservedRoot: () => null, getScroller: () => null, getPhaseRoot: () => null };
  SamPanelGeometry({ node: panel, t: (key) => key, geometryAdapter: injected });
  const cleanup = cleanups.shift();
  assert.equal(typeof cleanup, "function", "layout effect returns a cleanup");
  assert.doesNotThrow(() => cleanup(), "cleanup tears listeners/observers down without throwing");
}

console.log("geometry-adapter checks passed");
