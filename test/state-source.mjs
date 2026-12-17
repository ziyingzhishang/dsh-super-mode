/**
 * S-09 single-state-source tests. Proves, without a browser:
 *
 *   1. derivePanelGeometry is the single pure derivation: one state snapshot
 *      maps to { capNumber, width, height, capVar } with the exact panel math
 *      (width from the card, drag cap from the scroller / innerHeight, height
 *      from manual > frozen > detail).
 *   2. The persistence helpers round-trip the original keys and formats
 *      (height is rounded; collapsed is stored as "1").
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

const client = specification.factory((name) => (name === "react" ? { createElement() {} } : undefined));
const {
  derivePanelGeometry,
  PANEL_HEIGHT_STORAGE_KEY,
  PANEL_COLLAPSED_STORAGE_KEY,
  readPanelHeightPreference,
  writePanelHeightPreference,
  readPanelCollapsedPreference,
  writePanelCollapsedPreference,
} = client;
assert.equal(typeof derivePanelGeometry, "function", "derivePanelGeometry is exported");

function makeStorage(initial = {}) {
  const data = { ...initial };
  return {
    getItem(key) { return key in data ? data[key] : null; },
    setItem(key, value) { data[key] = String(value); },
    removeItem(key) { delete data[key]; },
    data,
  };
}

function win(overrides = {}) {
  return { localStorage: makeStorage(overrides.storage), ...overrides };
}

// ---------------------------------------------------------------------------
// derivePanelGeometry — single derivation
// ---------------------------------------------------------------------------

{
  // List, auto height (nothing pinned).
  const derived = derivePanelGeometry({
    card: null, scroller: null, manual: null, frozen: null, pinned: false, cap: 0,
    pointerActive: false, detailView: false, narrow: false, innerWidth: 1200,
    innerHeight: 800, cssMaxHeight: "none",
  });
  assert.equal(derived.width, null, "no card -> native width");
  assert.equal(derived.height, null, "auto list -> native height");
  assert.equal(derived.capNumber, 400, "no scroller -> cap falls back to floor(innerHeight/2)");
  assert.equal(derived.capVar, null, "no scroller -> no drag cap var");
}

{
  const derived = derivePanelGeometry({
    card: { getBoundingClientRect: () => ({ width: 320 }) }, scroller: { clientHeight: 400 },
    manual: 200, frozen: null, pinned: true, cap: 0, pointerActive: false,
    detailView: false, narrow: false, innerWidth: 1200, innerHeight: 800, cssMaxHeight: "none",
  });
  assert.equal(derived.width, "320px", "card width drives the panel width");
  assert.equal(derived.capNumber, 200, "scroller clientHeight drives the drag cap");
  assert.equal(derived.capVar, "200px", "scroller present -> cap var set");
  assert.equal(derived.height, "200px", "a pinned manual height wins over frozen");
}

{
  const derived = derivePanelGeometry({
    card: null, scroller: null, manual: null, frozen: 240, pinned: true, cap: 200,
    pointerActive: false, detailView: false, narrow: false, innerWidth: 1200,
    innerHeight: 800, cssMaxHeight: "none",
  });
  assert.equal(derived.height, "240px", "frozen height is used when manual is unset but pinned");
}

{
  const derived = derivePanelGeometry({
    card: null, scroller: null, manual: null, frozen: null, pinned: false, cap: 400,
    pointerActive: false, detailView: true, narrow: false, innerWidth: 1200,
    innerHeight: 800, cssMaxHeight: "none",
  });
  assert.equal(derived.height, "560px", "detail view caps at round(0.7 * innerHeight)");
}

{
  const derived = derivePanelGeometry({
    card: null, scroller: null, manual: null, frozen: null, pinned: false, cap: 400,
    pointerActive: false, detailView: true, narrow: true, innerWidth: 600,
    innerHeight: 800, cssMaxHeight: "none",
  });
  assert.equal(derived.height, "608px", "narrow detail view caps at round(0.76 * innerHeight)");
}

{
  // During a drag the cap must stay frozen (pointerActive), so updateCap's
  // original `if (pointer) return` semantics are preserved by the derivation.
  const derived = derivePanelGeometry({
    card: null, scroller: { clientHeight: 400 }, manual: null, frozen: null, pinned: false,
    cap: 200, pointerActive: true, detailView: false, narrow: false, innerWidth: 1200,
    innerHeight: 800, cssMaxHeight: "none",
  });
  assert.equal(derived.capNumber, 200, "pointerActive preserves the frozen drag cap");
  assert.equal(derived.capVar, null, "pointerActive does not emit a cap var");
}

{
  const derived = derivePanelGeometry({
    card: null, scroller: null, manual: null, frozen: null, pinned: false, cap: 0,
    pointerActive: false, detailView: false, narrow: false, innerWidth: 1200,
    innerHeight: 800, cssMaxHeight: "500px",
  });
  assert.equal(derived.capNumber, 500, "an explicit CSS max-height wins over innerHeight");
}

// ---------------------------------------------------------------------------
// Persistence round-trip (original keys + formats preserved)
// ---------------------------------------------------------------------------

{
  assert.equal(PANEL_HEIGHT_STORAGE_KEY, "superagent-mode:sam-panel-height.v1", "height key unchanged");
  assert.equal(PANEL_COLLAPSED_STORAGE_KEY, "superagent-mode:sam-panel-collapsed.v1", "collapsed key unchanged");

  const w = win();
  assert.equal(readPanelHeightPreference(w), null, "empty storage reads as null");
  assert.equal(writePanelHeightPreference(w, 234.7), true, "height write reports success");
  assert.equal(w.localStorage.getItem(PANEL_HEIGHT_STORAGE_KEY), "235", "height is rounded and stored as a string");
  assert.equal(readPanelHeightPreference(w), 235, "height round-trips as a number");
  assert.equal(writePanelHeightPreference(w, null), true, "null height write reports success");
  assert.equal(w.localStorage.getItem(PANEL_HEIGHT_STORAGE_KEY), null, "null height removes the key");
}

{
  const w = win();
  for (const bad of ["abc", "", "0", "-5", "12px"]) {
    w.localStorage.setItem(PANEL_HEIGHT_STORAGE_KEY, bad);
    assert.equal(readPanelHeightPreference(w), null, `invalid height "${bad}" reads as null`);
  }
}

{
  const w = win();
  assert.equal(readPanelCollapsedPreference(w), false, "empty storage reads as expanded");
  assert.equal(writePanelCollapsedPreference(w, true), true, "collapse write reports success");
  assert.equal(w.localStorage.getItem(PANEL_COLLAPSED_STORAGE_KEY), "1", "collapsed is stored as the literal \"1\"");
  assert.equal(readPanelCollapsedPreference(w), true, "collapsed round-trips");
  assert.equal(writePanelCollapsedPreference(w, false), true, "expand write reports success");
  assert.equal(w.localStorage.getItem(PANEL_COLLAPSED_STORAGE_KEY), null, "expand removes the key");
  assert.equal(readPanelCollapsedPreference(w), false, "removed key reads as expanded");
}

console.log("state-source checks passed");
