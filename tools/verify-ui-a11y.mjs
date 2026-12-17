#!/usr/bin/env node
// S-01 (keyboard resizing) + S-15 (forced-colors / prefers-contrast) browser
// regression coverage for the SAM work-item dock.
//
// Usage: node tools/verify-ui-a11y.mjs [--report /tmp/ui-a11y-report.json]
//
// Drives the untouched client.js in the offline CDP harness (tools/ui-cdp.mjs,
// host variant, 1440x900). Keyboard and pointer input go through real CDP
// Input.dispatchKeyEvent / Input.dispatchMouseEvent calls; media features go
// through Emulation.setEmulatedMedia. Assertions use live DOM measurements and
// computed styles only, never screenshot coordinates.
//
// Exit code is 0 only when every check passes.

import fs from "node:fs";
import path from "node:path";
import { REPO_ROOT, launchChrome, openHarnessPage, startHarnessServer } from "./ui-cdp.mjs";

const HOST_URL = "/harness?lang=zh&variant=host";
const VIEWPORT = { width: 1440, height: 900 };
const STORAGE_KEY = "superagent-mode:sam-panel-height.v1";
const PANEL_HEIGHT_MIN = 160;
const PANEL_HEIGHT_STEP = 24;
const SHIFT_MULTIPLIER = 4;
const KEY_CODES = { Tab: 9, ArrowUp: 38, ArrowDown: 40, Home: 36, End: 35 };

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const round2 = (value) => Math.round(value * 100) / 100;

function parseArgs(argv) {
  let report = null;
  for (let index = 0; index < argv.length; index += 1) {
    if (argv[index] === "--report") {
      const next = argv[index + 1];
      if (!next) throw new Error("--report requires a path");
      report = path.resolve(next);
      index += 1;
    }
  }
  return { report };
}

function createChecks() {
  const checks = [];
  const check = (id, label, ok, evidence) => {
    checks.push({ id, label, ok: Boolean(ok), evidence: evidence === undefined ? null : evidence });
    return Boolean(ok);
  };
  return { checks, check };
}

// ---------------------------------------------------------------------------
// Live page readers
// ---------------------------------------------------------------------------

const READ_RESIZE = `(() => {
  const panel = document.querySelector("[data-sam-panel]");
  if (!panel) return { missing: "panel" };
  const handle = panel.querySelector("[data-sam-panel-resize]");
  if (!handle) return { missing: "resizer" };
  const rect = panel.getBoundingClientRect();
  const style = getComputedStyle(handle);
  const active = document.activeElement;
  const harness = window.__samHarness;
  return {
    height: rect.height,
    roundedHeight: Math.round(rect.height),
    ariaNow: handle.getAttribute("aria-valuenow"),
    ariaMin: handle.getAttribute("aria-valuemin"),
    ariaMax: handle.getAttribute("aria-valuemax"),
    role: handle.getAttribute("role"),
    orientation: handle.getAttribute("aria-orientation"),
    tabindex: handle.getAttribute("tabindex"),
    activeIsResizer: active === handle,
    activeElement: active ? active.tagName + (active.className ? "." + String(active.className).split(" ")[0] : "") : null,
    focusVisible: handle.matches(":focus-visible"),
    outlineWidth: Number.parseFloat(style.outlineWidth) || 0,
    outlineStyle: style.outlineStyle,
    outlineColor: style.outlineColor,
    outlineOffset: style.outlineOffset,
    storage: localStorage.getItem(${JSON.stringify(STORAGE_KEY)}),
    inlineHeight: panel.style.getPropertyValue("--sam-panel-height"),
    isResizing: panel.classList.contains("is-resizing"),
    scrollY: window.scrollY,
    forced: window.matchMedia("(forced-colors: active)").matches,
    contrast: window.matchMedia("(prefers-contrast: more)").matches,
    harnessErrors: harness && Array.isArray(harness.errors) ? harness.errors.slice() : [],
  };
})()`;

const READ_MEDIA = `(() => {
  const panel = document.querySelector("[data-sam-panel]");
  if (!panel) return { missing: "panel" };
  const row = panel.querySelector(".samx-row");
  const selectedTab = panel.querySelector('.samx-tab[aria-selected="true"]');
  const unselectedTab = panel.querySelector('.samx-tab[aria-selected="false"]');
  const resizer = panel.querySelector("[data-sam-panel-resize]");
  const active = document.activeElement;
  const pick = (element) => {
    if (!element) return null;
    const c = getComputedStyle(element);
    return {
      backgroundColor: c.backgroundColor,
      color: c.color,
      borderTopWidth: c.borderTopWidth,
      borderTopStyle: c.borderTopStyle,
      borderTopColor: c.borderTopColor,
      outlineWidth: c.outlineWidth,
      outlineStyle: c.outlineStyle,
      outlineColor: c.outlineColor,
      outlineOffset: c.outlineOffset,
      boxShadow: c.boxShadow,
    };
  };
  const gripStyle = resizer ? getComputedStyle(resizer, "::before") : null;
  const focusOnResizer = Boolean(resizer) && active === resizer;
  return {
    forced: window.matchMedia("(forced-colors: active)").matches,
    contrast: window.matchMedia("(prefers-contrast: more)").matches,
    panel: pick(panel),
    row: pick(row),
    selectedTab: pick(selectedTab),
    unselectedTab: pick(unselectedTab),
    resizer: pick(resizer),
    grip: gripStyle ? { backgroundColor: gripStyle.backgroundColor, width: gripStyle.width, height: gripStyle.height } : null,
    focus: {
      ...pick(resizer),
      isResizer: focusOnResizer,
      focusVisible: Boolean(resizer) && focusOnResizer && resizer.matches(":focus-visible"),
    },
    selectedRows: panel.querySelectorAll('.samx-row[aria-selected="true"]').length,
  };
})()`;

async function readResize(page) {
  return page.evaluate(READ_RESIZE);
}

async function readMedia(page) {
  return page.evaluate(READ_MEDIA);
}

async function settle(page) {
  await page.evaluate(
    "new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true))))",
  );
  await sleep(20);
}

async function sendKey(page, key, { shift = false } = {}) {
  const virtualKey = KEY_CODES[key];
  if (!virtualKey) throw new Error(`unsupported key: ${key}`);
  const base = {
    key,
    code: key,
    windowsVirtualKeyCode: virtualKey,
    nativeVirtualKeyCode: virtualKey,
    modifiers: shift ? 8 : 0,
  };
  await page.send("Input.dispatchKeyEvent", { ...base, type: "rawKeyDown" });
  await page.send("Input.dispatchKeyEvent", { ...base, type: "keyUp" });
}

async function pressAndRead(page, key, options = {}) {
  await sendKey(page, key, options);
  await settle(page);
  return readResize(page);
}

function compactResize(state) {
  return {
    height: state.height,
    roundedHeight: state.roundedHeight,
    ariaNow: state.ariaNow,
    ariaMin: state.ariaMin,
    ariaMax: state.ariaMax,
    storage: state.storage,
    inlineHeight: state.inlineHeight,
    focusVisible: state.focusVisible,
    outline: `${state.outlineWidth} ${state.outlineStyle} ${state.outlineColor}`,
    scrollY: state.scrollY,
  };
}

function parseRgb(css) {
  const match = /^rgba?\(([^)]+)\)$/.exec(String(css || "").trim());
  if (!match) return null;
  const parts = match[1].split(/[\s,/]+/).filter(Boolean).map(Number);
  if (parts.length < 3 || parts.slice(0, 3).some((value) => !Number.isFinite(value))) return null;
  return { r: parts[0], g: parts[1], b: parts[2], a: parts.length >= 4 ? parts[3] : 1 };
}

function over(fg, bg) {
  if (!fg) return null;
  if (!bg || fg.a >= 1) return { r: fg.r, g: fg.g, b: fg.b, a: 1 };
  const alpha = fg.a;
  return {
    r: fg.r * alpha + bg.r * (1 - alpha),
    g: fg.g * alpha + bg.g * (1 - alpha),
    b: fg.b * alpha + bg.b * (1 - alpha),
    a: 1,
  };
}

function contrastRatio(a, b) {
  if (!a || !b) return 0;
  const channel = (value) => {
    const v = value / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  const luminance = (color) =>
    0.2126 * channel(color.r) + 0.7152 * channel(color.g) + 0.0722 * channel(color.b);
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

function diffSnapshots(a, b, prefix = "") {
  const diffs = [];
  if (a === b) return diffs;
  if (a === null || b === null || typeof a !== "object" || typeof b !== "object") {
    if (JSON.stringify(a) !== JSON.stringify(b)) {
      diffs.push({ path: prefix || "(root)", before: a, after: b });
    }
    return diffs;
  }
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const key of keys) {
    diffs.push(...diffSnapshots(a[key], b[key], prefix ? `${prefix}.${key}` : key));
  }
  return diffs;
}

// ---------------------------------------------------------------------------
// The audit
// ---------------------------------------------------------------------------

async function run(page, baseUrl, check, evidence) {
  await page.setViewport(VIEWPORT.width, VIEWPORT.height);
  await page.goto(baseUrl + HOST_URL);
  await page.waitFor("document.querySelector('[data-sam-panel]') !== null", { label: "SAM panel mounted" });
  await page.waitFor("document.querySelector('[data-sam-panel-resize]') !== null", {
    label: "resize separator mounted",
  });
  await settle(page);

  // ---- S-01: starting semantics -----------------------------------------
  const initial = await readResize(page);
  if (initial.missing) throw new Error(`harness is missing ${initial.missing}`);
  evidence.initial = compactResize(initial);

  const low = Number(initial.ariaMin);
  const high = Number(initial.ariaMax);

  check(
    "s01.start.separator-semantics",
    "the resizer is role=separator, aria-orientation=horizontal and tabindex=0",
    initial.role === "separator" && initial.orientation === "horizontal" && initial.tabindex === "0",
    { role: initial.role, orientation: initial.orientation, tabindex: initial.tabindex },
  );
  check(
    "s01.start.aria-bounds-and-now",
    "aria-valuemin is 160, aria-valuemax is higher, and aria-valuenow matches the rendered height within 1px",
    Number.isFinite(low) &&
      Number.isFinite(high) &&
      Number.isFinite(Number(initial.ariaNow)) &&
      low === PANEL_HEIGHT_MIN &&
      high > low &&
      Number(initial.ariaNow) >= low &&
      Number(initial.ariaNow) <= high &&
      Math.abs(Number(initial.ariaNow) - initial.roundedHeight) <= 1,
    {
      ariaMin: initial.ariaMin,
      ariaMax: initial.ariaMax,
      ariaNow: initial.ariaNow,
      roundedHeight: initial.roundedHeight,
    },
  );
  check(
    "s01.start.storage-semantics",
    "localStorage is absent in auto mode or holds a finite manual value when the fixture starts from a saved height",
    initial.storage === null || (initial.storage !== "" && Number.isFinite(Number(initial.storage))),
    { storage: initial.storage, auto: initial.storage === null, inlineHeight: initial.inlineHeight, height: initial.height },
  );

  // ---- S-01: real Tab traversal to the resizer --------------------------
  const tabStart = await page.evaluate(
    "({ onBody: document.activeElement === document.body, tag: document.activeElement ? document.activeElement.tagName : null })",
  );
  evidence.tabStart = tabStart;

  let tabs = 0;
  let landedOnResizer = false;
  while (tabs < 60) {
    await sendKey(page, "Tab");
    tabs += 1;
    await sleep(15);
    landedOnResizer = await page.evaluate(
      "Boolean(document.activeElement && document.activeElement.hasAttribute('data-sam-panel-resize'))",
    );
    if (landedOnResizer) break;
  }
  await settle(page);
  const focused = await readResize(page);
  evidence.focus = {
    tabs,
    startedOnBody: tabStart.onBody,
    activeIsResizer: focused.activeIsResizer,
    activeElement: focused.activeElement,
    focusVisible: focused.focusVisible,
    outlineWidth: focused.outlineWidth,
    outlineStyle: focused.outlineStyle,
    outlineColor: focused.outlineColor,
    outlineOffset: focused.outlineOffset,
  };

  check(
    "s01.focus.tab-reaches-resizer",
    "real keyboard Tab traversal moves document.activeElement to the [data-sam-panel-resize] handle",
    landedOnResizer && focused.activeIsResizer,
    { tabs, startedOnBody: tabStart.onBody, activeElement: focused.activeElement },
  );
  check(
    "s01.focus.focus-visible",
    "the Tab-focused resizer matches :focus-visible after CDP Input.dispatchKeyEvent Tab",
    focused.focusVisible === true,
    { focusVisible: focused.focusVisible, activeIsResizer: focused.activeIsResizer },
  );
  check(
    "s01.focus.outline-visible",
    "the focused resizer has a visible computed outline (style not none, width > 0)",
    focused.outlineStyle !== "none" && focused.outlineWidth > 0,
    {
      outlineWidth: focused.outlineWidth,
      outlineStyle: focused.outlineStyle,
      outlineColor: focused.outlineColor,
      outlineOffset: focused.outlineOffset,
    },
  );

  // ---- S-01: keyboard steps ---------------------------------------------
  const keyboardReads = [];
  const recordKeyState = (label, state) => {
    const entry = {
      label,
      height: state.roundedHeight,
      ariaNow: state.ariaNow,
      ariaMin: state.ariaMin,
      ariaMax: state.ariaMax,
      storage: state.storage,
      scrollY: state.scrollY,
      activeIsResizer: state.activeIsResizer,
      focusVisible: state.focusVisible,
    };
    keyboardReads.push(entry);
    return entry;
  };

  let from = focused;
  let state = await pressAndRead(page, "ArrowUp");
  recordKeyState("ArrowUp (initial)", state);
  const firstUpExpected = clamp(Math.round(from.height) + PANEL_HEIGHT_STEP, low, high);
  check(
    "s01.key.arrow-up-from-initial",
    `ArrowUp raises the panel by ${PANEL_HEIGHT_STEP}px from the fixture's starting height (clamped to the cap)`,
    Math.abs(state.height - firstUpExpected) <= 1,
    {
      before: from.height,
      after: state.height,
      expected: firstUpExpected,
      ariaNow: state.ariaNow,
      storage: state.storage,
      ariaMax: state.ariaMax,
    },
  );

  from = state;
  state = await pressAndRead(page, "Home");
  recordKeyState("Home", state);
  check(
    "s01.key.home-snaps-to-min",
    "Home snaps the rendered height to aria-valuemin",
    Math.abs(state.height - low) <= 1 && Math.abs(Number(state.ariaNow) - low) <= 1,
    { height: state.height, ariaNow: state.ariaNow, ariaMin: state.ariaMin, storage: state.storage },
  );

  from = state;
  state = await pressAndRead(page, "ArrowDown");
  recordKeyState("ArrowDown at min", state);
  check(
    "s01.key.arrow-down-clamped-at-min",
    "ArrowDown at aria-valuemin leaves height, aria-valuenow and storage unchanged",
    state.roundedHeight === from.roundedHeight &&
      state.ariaNow === from.ariaNow &&
      state.storage === from.storage,
    {
      before: { height: from.height, ariaNow: from.ariaNow, storage: from.storage },
      after: { height: state.height, ariaNow: state.ariaNow, storage: state.storage },
    },
  );

  from = state;
  state = await pressAndRead(page, "ArrowUp");
  recordKeyState("ArrowUp from min", state);
  check(
    "s01.key.arrow-up-step-24",
    `ArrowUp from the minimum raises the rendered height by ${PANEL_HEIGHT_STEP}px`,
    Math.abs(state.height - (low + PANEL_HEIGHT_STEP)) <= 1 && state.height > from.height,
    { before: from.height, after: state.height, expected: low + PANEL_HEIGHT_STEP, ariaNow: state.ariaNow, storage: state.storage },
  );

  from = state;
  state = await pressAndRead(page, "ArrowDown");
  recordKeyState("ArrowDown from min+24", state);
  check(
    "s01.key.arrow-down-step-24",
    `ArrowDown from min+${PANEL_HEIGHT_STEP} lowers the rendered height by ${PANEL_HEIGHT_STEP}px`,
    Math.abs(state.height - low) <= 1 && state.height < from.height,
    { before: from.height, after: state.height, expected: low, ariaNow: state.ariaNow, storage: state.storage },
  );

  from = state;
  state = await pressAndRead(page, "ArrowUp", { shift: true });
  recordKeyState("Shift+ArrowUp", state);
  const shiftStep = PANEL_HEIGHT_STEP * SHIFT_MULTIPLIER;
  check(
    "s01.key.shift-arrow-up-4x-step",
    `Shift+ArrowUp applies ${SHIFT_MULTIPLIER}x the step (${shiftStep}px)`,
    Math.abs(state.height - (low + shiftStep)) <= 1,
    { before: from.height, after: state.height, expected: low + shiftStep, ariaNow: state.ariaNow, storage: state.storage },
  );

  from = state;
  state = await pressAndRead(page, "End");
  recordKeyState("End", state);
  check(
    "s01.key.end-snaps-to-max",
    "End snaps the rendered height to aria-valuemax",
    Math.abs(state.height - high) <= 1 && Math.abs(Number(state.ariaNow) - high) <= 1,
    { height: state.height, ariaNow: state.ariaNow, ariaMax: state.ariaMax, storage: state.storage },
  );

  from = state;
  state = await pressAndRead(page, "ArrowUp");
  recordKeyState("ArrowUp at max", state);
  check(
    "s01.key.arrow-up-clamped-at-max",
    "ArrowUp at aria-valuemax leaves height, aria-valuenow and storage unchanged",
    state.roundedHeight === from.roundedHeight &&
      state.ariaNow === from.ariaNow &&
      state.storage === from.storage,
    {
      before: { height: from.height, ariaNow: from.ariaNow, storage: from.storage },
      after: { height: state.height, ariaNow: state.ariaNow, storage: state.storage },
    },
  );

  state = await pressAndRead(page, "Home");
  recordKeyState("Home after max", state);
  check(
    "s01.key.home-after-max",
    "Home after clamping at the cap returns the panel to aria-valuemin",
    Math.abs(state.height - low) <= 1,
    { height: state.height, ariaNow: state.ariaNow, ariaMin: state.ariaMin, storage: state.storage },
  );

  evidence.keyboardSteps = keyboardReads;

  const nowMismatch = keyboardReads.filter(
    (entry) => !Number.isFinite(Number(entry.ariaNow)) || Math.abs(Number(entry.ariaNow) - entry.height) > 1,
  );
  check(
    "s01.aria.valuenow-tracks-height",
    "after every key step aria-valuenow equals the rounded rendered panel height (±1px)",
    nowMismatch.length === 0,
    { steps: keyboardReads.length, mismatches: nowMismatch },
  );

  const storageMismatch = keyboardReads.filter(
    (entry) => entry.storage === null || Math.abs(Number(entry.storage) - entry.height) > 1,
  );
  check(
    "s01.storage.manual-height-synced",
    "after every key step localStorage holds the rounded manual panel height",
    storageMismatch.length === 0,
    { steps: keyboardReads.length, mismatches: storageMismatch },
  );

  const boundsMismatch = keyboardReads.filter(
    (entry) =>
      Number(entry.ariaMin) !== low ||
      Number(entry.ariaMax) !== high ||
      Number(entry.ariaNow) < low ||
      Number(entry.ariaNow) > high,
  );
  check(
    "s01.aria.bounds-stable",
    "aria-valuemin/max stay fixed and aria-valuenow stays within them for every key step",
    boundsMismatch.length === 0,
    { expectedMin: low, expectedMax: high, mismatches: boundsMismatch },
  );

  const scrollMismatch = keyboardReads.filter((entry) => entry.scrollY !== focused.scrollY);
  check(
    "s01.key.no-page-scroll",
    "handled Arrow/Home/End keys do not scroll the page (preventDefault)",
    scrollMismatch.length === 0,
    { baselineScrollY: focused.scrollY, mismatches: scrollMismatch },
  );

  const focusMismatch = keyboardReads.filter(
    (entry) => !entry.activeIsResizer || !entry.focusVisible,
  );
  check(
    "s01.focus.retained-during-keys",
    "the resizer keeps keyboard focus and :focus-visible after every key step",
    focusMismatch.length === 0,
    { steps: keyboardReads.length, mismatches: focusMismatch },
  );

  // ---- S-15: baseline snapshot (default theme, resizer still focused) ----
  await settle(page);
  const base = await readMedia(page);
  evidence.defaultSnapshot = base;
  evidence.selectionCoverage = {
    selectedTab: Boolean(base.selectedTab),
    selectedRowsWithAriaSelected: base.selectedRows,
    note: "list rows expose no aria-selected in this fixture; selected state is sampled on the selected tab",
  };

  check(
    "s15.baseline.default-theme",
    "before emulation the default theme is active: no forced-colors/contrast, 1px solid panel border, shadow present",
    base.forced === false &&
      base.contrast === false &&
      base.panel.borderTopStyle === "solid" &&
      base.panel.borderTopWidth === "1px" &&
      base.panel.boxShadow !== "none",
    {
      forced: base.forced,
      contrast: base.contrast,
      panelBorder: `${base.panel.borderTopWidth} ${base.panel.borderTopStyle} ${base.panel.borderTopColor}`,
      panelBackground: base.panel.backgroundColor,
      panelBoxShadow: base.panel.boxShadow,
    },
  );
  check(
    "s15.baseline.sampled-nodes",
    "panel, row, selected tab, unselected tab, resizer and its grip are all present to sample",
    Boolean(base.panel && base.row && base.selectedTab && base.unselectedTab && base.resizer && base.grip) &&
      Number.parseFloat(base.grip.width) > 0,
    {
      panel: Boolean(base.panel),
      row: Boolean(base.row),
      selectedTab: Boolean(base.selectedTab),
      unselectedTab: Boolean(base.unselectedTab),
      resizer: Boolean(base.resizer),
      gripWidth: base.grip ? base.grip.width : null,
      selectedRows: base.selectedRows,
    },
  );
  check(
    "s15.baseline.focus-visible",
    "the resizer is still keyboard-focused with :focus-visible entering the media-feature checks",
    base.focus.isResizer === true &&
      base.focus.focusVisible === true &&
      base.focus.outlineStyle === "solid" &&
      Number.parseFloat(base.focus.outlineWidth) >= 2,
    {
      isResizer: base.focus.isResizer,
      focusVisible: base.focus.focusVisible,
      outlineWidth: base.focus.outlineWidth,
      outlineStyle: base.focus.outlineStyle,
      outlineColor: base.focus.outlineColor,
    },
  );

  // ---- S-15: forced-colors ----------------------------------------------
  await page.send("Emulation.setEmulatedMedia", {
    features: [{ name: "forced-colors", value: "active" }],
  });
  await page.waitFor("window.matchMedia('(forced-colors: active)').matches === true", {
    label: "forced-colors active",
  });
  await settle(page);
  const forced = await readMedia(page);
  evidence.forcedColorsSnapshot = forced;

  check(
    "s15.forced.match-media",
    "Emulation.setEmulatedMedia makes matchMedia('(forced-colors: active)') true",
    forced.forced === true && forced.contrast === false,
    { forced: forced.forced, contrast: forced.contrast },
  );

  const forcedPanelOk =
    forced.panel.backgroundColor !== base.panel.backgroundColor &&
    forced.panel.color !== base.panel.color &&
    forced.panel.borderTopColor !== base.panel.borderTopColor &&
    forced.panel.borderTopStyle === "solid" &&
    Number.parseFloat(forced.panel.borderTopWidth) >= 1 &&
    forced.panel.boxShadow === "none";
  check(
    "s15.forced.panel-system-colors",
    "forced colors remap the panel background/foreground/border to system colors and drop the default shadow",
    forcedPanelOk,
    {
      before: {
        backgroundColor: base.panel.backgroundColor,
        color: base.panel.color,
        border: `${base.panel.borderTopWidth} ${base.panel.borderTopStyle} ${base.panel.borderTopColor}`,
        boxShadow: base.panel.boxShadow,
      },
      after: {
        backgroundColor: forced.panel.backgroundColor,
        color: forced.panel.color,
        border: `${forced.panel.borderTopWidth} ${forced.panel.borderTopStyle} ${forced.panel.borderTopColor}`,
        boxShadow: forced.panel.boxShadow,
      },
    },
  );

  const forcedRowOk =
    forced.row.borderTopStyle === "solid" &&
    Number.parseFloat(forced.row.borderTopWidth) >= 1 &&
    forced.row.backgroundColor !== base.row.backgroundColor &&
    forced.row.backgroundColor !== "rgba(0, 0, 0, 0)";
  check(
    "s15.forced.row-border",
    "forced colors give list rows a solid system-color border and an opaque system background",
    forcedRowOk,
    {
      before: {
        backgroundColor: base.row.backgroundColor,
        border: `${base.row.borderTopWidth} ${base.row.borderTopStyle} ${base.row.borderTopColor}`,
      },
      after: {
        backgroundColor: forced.row.backgroundColor,
        border: `${forced.row.borderTopWidth} ${forced.row.borderTopStyle} ${forced.row.borderTopColor}`,
      },
    },
  );

  const forcedPanelBg = parseRgb(forced.panel.backgroundColor);
  const forcedSelectedBg = over(parseRgb(forced.selectedTab.backgroundColor), forcedPanelBg);
  const forcedSelectedContrast = contrastRatio(parseRgb(forced.selectedTab.color), forcedSelectedBg);
  const forcedSelectedOk =
    forced.selectedTab.backgroundColor !== base.selectedTab.backgroundColor &&
    forced.selectedTab.backgroundColor !== forced.unselectedTab.backgroundColor &&
    forced.selectedTab.color !== forced.unselectedTab.color &&
    forcedSelectedContrast >= 3;
  check(
    "s15.forced.selected-tab-distinguishable",
    "the selected tab maps to Highlight/HighlightText, differs from unselected tabs, and keeps >=3:1 text contrast",
    forcedSelectedOk,
    {
      before: { backgroundColor: base.selectedTab.backgroundColor, color: base.selectedTab.color },
      after: { backgroundColor: forced.selectedTab.backgroundColor, color: forced.selectedTab.color },
      unselected: { backgroundColor: forced.unselectedTab.backgroundColor, color: forced.unselectedTab.color },
      contrast: round2(forcedSelectedContrast),
      selectedRowsWithAriaSelected: forced.selectedRows,
    },
  );

  const forcedResizerBg = parseRgb(forced.resizer.backgroundColor);
  const forcedResizerContrast = contrastRatio(forcedResizerBg, forcedPanelBg);
  const forcedResizerOk =
    forced.resizer.backgroundColor !== base.resizer.backgroundColor && forcedResizerContrast >= 3;
  check(
    "s15.forced.resizer-separator",
    "the resizer gets an opaque ButtonText background that contrasts >=3:1 with the Canvas panel",
    forcedResizerOk,
    {
      before: base.resizer.backgroundColor,
      after: forced.resizer.backgroundColor,
      panelBackground: forced.panel.backgroundColor,
      contrast: round2(forcedResizerContrast),
    },
  );

  const forcedGrip = parseRgb(forced.grip.backgroundColor);
  const forcedGripContrast = contrastRatio(forcedGrip, forcedResizerBg);
  check(
    "s15.forced.resizer-grip",
    "the resizer grip stays visible in forced colors (its background changes and contrasts with the resizer band)",
    forced.grip.backgroundColor !== base.grip.backgroundColor &&
      forcedGripContrast >= 3 &&
      Number.parseFloat(forced.grip.width) > 0,
    {
      before: base.grip.backgroundColor,
      after: forced.grip.backgroundColor,
      contrast: round2(forcedGripContrast),
      gripSize: `${forced.grip.width} x ${forced.grip.height}`,
    },
  );

  const forcedOutline = over(parseRgb(forced.focus.outlineColor), forcedPanelBg);
  const forcedOutlineContrast = contrastRatio(forcedOutline, forcedPanelBg);
  const forcedFocusOk =
    forced.focus.isResizer === true &&
    forced.focus.focusVisible === true &&
    forced.focus.outlineStyle === "solid" &&
    Number.parseFloat(forced.focus.outlineWidth) >= 2 &&
    forced.focus.outlineColor !== base.focus.outlineColor &&
    forcedOutlineContrast >= 3;
  check(
    "s15.forced.focus-ring",
    "the keyboard-focused resizer keeps a visible >=2px solid system Highlight outline (contrast >=3:1)",
    forcedFocusOk,
    {
      before: { width: base.focus.outlineWidth, style: base.focus.outlineStyle, color: base.focus.outlineColor },
      after: { width: forced.focus.outlineWidth, style: forced.focus.outlineStyle, color: forced.focus.outlineColor },
      focusVisible: forced.focus.focusVisible,
      contrast: round2(forcedOutlineContrast),
    },
  );

  // ---- S-15: reset after forced-colors -----------------------------------
  await page.send("Emulation.setEmulatedMedia", { features: [] });
  await page.waitFor(
    "!window.matchMedia('(forced-colors: active)').matches && !window.matchMedia('(prefers-contrast: more)').matches",
    { label: "emulated media cleared" },
  );
  await settle(page);
  const afterForcedReset = await readMedia(page);
  evidence.afterForcedColorsReset = afterForcedReset;

  check(
    "s15.reset.forced-colors-cleared",
    "clearing the emulated media makes both matchMedia queries false again",
    afterForcedReset.forced === false && afterForcedReset.contrast === false,
    { forced: afterForcedReset.forced, contrast: afterForcedReset.contrast },
  );
  const forcedResetDiff = diffSnapshots(base, afterForcedReset);
  check(
    "s15.reset.default-theme-restored",
    "clearing forced-colors restores every sampled default style exactly to the pre-emulation snapshot",
    forcedResetDiff.length === 0,
    { diffCount: forcedResetDiff.length, diff: forcedResetDiff },
  );

  // ---- S-15: prefers-contrast: more --------------------------------------
  await page.send("Emulation.setEmulatedMedia", {
    features: [{ name: "prefers-contrast", value: "more" }],
  });
  await page.waitFor("window.matchMedia('(prefers-contrast: more)').matches === true", {
    label: "prefers-contrast more active",
  });
  await settle(page);
  const contrast = await readMedia(page);
  evidence.prefersContrastSnapshot = contrast;

  check(
    "s15.contrast.match-media",
    "Emulation.setEmulatedMedia makes matchMedia('(prefers-contrast: more)') true (forced-colors stays false)",
    contrast.contrast === true && contrast.forced === false,
    { forced: contrast.forced, contrast: contrast.contrast },
  );
  check(
    "s15.contrast.panel-border-2px",
    "prefers-contrast: more widens the panel border from the default 1px to 2px solid",
    contrast.panel.borderTopWidth === "2px" &&
      contrast.panel.borderTopStyle === "solid" &&
      base.panel.borderTopWidth === "1px",
    {
      before: `${base.panel.borderTopWidth} ${base.panel.borderTopStyle} ${base.panel.borderTopColor}`,
      after: `${contrast.panel.borderTopWidth} ${contrast.panel.borderTopStyle} ${contrast.panel.borderTopColor}`,
    },
  );
  const contrastOutline = over(
    parseRgb(contrast.focus.outlineColor),
    parseRgb(contrast.panel.backgroundColor),
  );
  const contrastOutlineContrast = contrastRatio(
    contrastOutline,
    parseRgb(contrast.panel.backgroundColor),
  );
  const baseOutlineContrast = contrastRatio(
    over(parseRgb(base.focus.outlineColor), parseRgb(base.panel.backgroundColor)),
    parseRgb(base.panel.backgroundColor),
  );
  check(
    "s15.contrast.focus-outline-visible",
    "the keyboard-focused resizer keeps a visible solid outline under prefers-contrast: more",
    contrast.focus.focusVisible === true &&
      contrast.focus.outlineStyle === "solid" &&
      Number.parseFloat(contrast.focus.outlineWidth) >= 2,
    {
      focusVisible: contrast.focus.focusVisible,
      outlineWidth: contrast.focus.outlineWidth,
      outlineStyle: contrast.focus.outlineStyle,
      outlineColor: contrast.focus.outlineColor,
      outlineOffset: contrast.focus.outlineOffset,
      outlineContrast: Math.round(contrastOutlineContrast * 100) / 100,
      defaultOutlineContrast: Math.round(baseOutlineContrast * 100) / 100,
    },
  );

  // ---- S-15: reset after prefers-contrast --------------------------------
  await page.send("Emulation.setEmulatedMedia", { features: [] });
  await page.waitFor(
    "!window.matchMedia('(forced-colors: active)').matches && !window.matchMedia('(prefers-contrast: more)').matches",
    { label: "emulated media cleared after contrast" },
  );
  await settle(page);
  const afterContrastReset = await readMedia(page);
  evidence.afterContrastReset = afterContrastReset;

  check(
    "s15.reset.contrast-cleared",
    "clearing the emulated media makes both matchMedia queries false again after prefers-contrast",
    afterContrastReset.forced === false && afterContrastReset.contrast === false,
    { forced: afterContrastReset.forced, contrast: afterContrastReset.contrast },
  );
  const contrastResetDiff = diffSnapshots(base, afterContrastReset);
  check(
    "s15.reset.default-theme-restored-after-contrast",
    "clearing prefers-contrast restores every sampled default style exactly to the pre-emulation snapshot",
    contrastResetDiff.length === 0,
    { diffCount: contrastResetDiff.length, diff: contrastResetDiff },
  );

  // ---- S-01: pointer drag still resizes + refreshes ARIA ------------------
  const dragBefore = await readResize(page);
  const center = await page.evaluate(
    "(() => { const r = document.querySelector('[data-sam-resizer]').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()",
  );
  const dragDelta = -60;
  const mouse = (type, x, y, buttons) =>
    page.send("Input.dispatchMouseEvent", {
      type,
      x,
      y,
      button: "left",
      buttons,
      clickCount: 1,
      pointerType: "mouse",
    });
  await mouse("mouseMoved", center.x, center.y, 0);
  await mouse("mousePressed", center.x, center.y, 1);
  for (let step = 1; step <= 8; step += 1) {
    await mouse("mouseMoved", center.x, center.y + (dragDelta * step) / 8, 1);
    await sleep(12);
  }
  await mouse("mouseReleased", center.x, center.y + dragDelta, 0);
  await sleep(200);
  await settle(page);
  const dragAfter = await readResize(page);
  evidence.drag = {
    before: compactResize(dragBefore),
    after: compactResize(dragAfter),
    deltaY: dragDelta,
  };

  const dragExpected = clamp(Math.round(dragBefore.height) + Math.abs(dragDelta), low, high);
  check(
    "s01.drag.height-follows-pointer",
    "a real pointer drag on the resizer increases the rendered height by the drag distance (~60px upward)",
    dragAfter.height > dragBefore.height && Math.abs(dragAfter.height - dragExpected) <= 2,
    { before: dragBefore.height, after: dragAfter.height, expected: dragExpected, deltaY: dragDelta },
  );
  check(
    "s01.drag.aria-storage-refresh",
    "at pointer release aria-valuenow and localStorage reflect the dragged height",
    Math.abs(Number(dragAfter.ariaNow) - dragAfter.roundedHeight) <= 1 &&
      Math.abs(Number(dragAfter.storage) - dragAfter.roundedHeight) <= 1 &&
      dragAfter.ariaNow !== dragBefore.ariaNow,
    {
      before: { ariaNow: dragBefore.ariaNow, storage: dragBefore.storage },
      after: { ariaNow: dragAfter.ariaNow, storage: dragAfter.storage, roundedHeight: dragAfter.roundedHeight },
    },
  );
  check(
    "s01.drag.aria-bounds-preserved",
    "pointer drag leaves aria-valuemin/max unchanged and the refreshed aria-valuenow within them",
    Number(dragAfter.ariaMin) === low &&
      Number(dragAfter.ariaMax) === high &&
      Number(dragAfter.ariaNow) >= low &&
      Number(dragAfter.ariaNow) <= high,
    { ariaMin: dragAfter.ariaMin, ariaMax: dragAfter.ariaMax, ariaNow: dragAfter.ariaNow },
  );
  check(
    "s01.drag.resizing-state-cleared",
    "the panel leaves the is-resizing state after pointer release",
    dragAfter.isResizing === false,
    { isResizing: dragAfter.isResizing, activeIsResizer: dragAfter.activeIsResizer },
  );

  // ---- runtime error collection ------------------------------------------
  check(
    "runtime.no-page-errors",
    "no console error, uncaught exception or error-level log entry was collected by the CDP page facade",
    page.errors.length === 0,
    { count: page.errors.length, errors: page.errors.slice(0, 10) },
  );
  check(
    "runtime.no-harness-errors",
    "window.__samHarness.errors stayed empty through the whole audit",
    dragAfter.harnessErrors.length === 0,
    { count: dragAfter.harnessErrors.length, errors: dragAfter.harnessErrors.slice(0, 10) },
  );
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

const args = parseArgs(process.argv.slice(2));
const { checks, check } = createChecks();
const evidence = {};

const chrome = await launchChrome();
const server = await startHarnessServer();
const page = await openHarnessPage(chrome, server.baseUrl);
try {
  await run(page, server.baseUrl, check, evidence);
} catch (error) {
  check(
    "runtime.completed",
    "the a11y audit ran to completion without an uncaught harness exception",
    false,
    String(error && error.stack ? error.stack : error),
  );
} finally {
  await page.close();
  await server.close();
  await chrome.close();
}

const failedChecks = checks.filter((item) => !item.ok);
const passed = checks.length - failedChecks.length;

for (const item of checks) {
  if (item.ok) {
    console.log(`PASS  ${item.id}`);
  } else {
    console.log(`FAIL  ${item.id}: ${item.label}`);
    console.log(`      ${JSON.stringify(item.evidence)}`);
  }
}

const bucket = (prefix) => {
  const items = checks.filter((item) => item.id.startsWith(prefix));
  return `${items.filter((item) => item.ok).length}/${items.length}`;
};
console.log("");
console.log(
  `${failedChecks.length === 0 ? "PASS" : "FAIL"}  ui-a11y · ${passed}/${checks.length} checks ` +
    `(S-01 ${bucket("s01.")} · S-15 ${bucket("s15.")} · runtime ${bucket("runtime.")})`,
);
if (evidence.keyboardSteps) {
  console.log(`      heights: ${evidence.keyboardSteps.map((step) => step.height).join(" -> ")}`);
}
if (evidence.focus) {
  console.log(
    `      focus: Tab x${evidence.focus.tabs} -> ${evidence.focus.activeElement}, ` +
      `:focus-visible=${evidence.focus.focusVisible}, outline=${evidence.focus.outlineWidth} ${evidence.focus.outlineStyle} ${evidence.focus.outlineColor}`,
  );
}
if (evidence.forcedColorsSnapshot) {
  console.log(
    `      forced-colors: panel bg ${evidence.defaultSnapshot.panel.backgroundColor} -> ` +
      `${evidence.forcedColorsSnapshot.panel.backgroundColor}, selected tab bg ` +
      `${evidence.forcedColorsSnapshot.selectedTab.backgroundColor}, resizer bg ` +
      `${evidence.forcedColorsSnapshot.resizer.backgroundColor}`,
  );
}
if (evidence.prefersContrastSnapshot) {
  console.log(
    `      prefers-contrast: more: panel border ${evidence.prefersContrastSnapshot.panel.borderTopWidth} ` +
      `${evidence.prefersContrastSnapshot.panel.borderTopStyle}, focus outline ` +
      `${evidence.prefersContrastSnapshot.focus.outlineWidth} ${evidence.prefersContrastSnapshot.focus.outlineStyle}`,
  );
}

const report = {
  generatedAt: new Date().toISOString(),
  harness:
    "chrome-headless-shell over CDP: Input.dispatchKeyEvent / Input.dispatchMouseEvent, Emulation.setEmulatedMedia; live DOM and computed-style measurements only (no screenshot-coordinate assertions)",
  source: "client.js served unchanged by tools/ui-cdp.mjs; host variant at 1440x900",
  repoRoot: REPO_ROOT,
  viewport: VIEWPORT,
  storageKey: STORAGE_KEY,
  passed: failedChecks.length === 0,
  summary: { checks: checks.length, passed, failed: failedChecks.length },
  checks,
  evidence,
};

if (args.report) {
  fs.mkdirSync(path.dirname(args.report), { recursive: true });
  fs.writeFileSync(args.report, `${JSON.stringify(report, null, 2)}\n`);
  console.log(`      report: ${args.report}`);
}

process.exitCode = failedChecks.length === 0 ? 0 : 1;
