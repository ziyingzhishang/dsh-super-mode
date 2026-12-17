#!/usr/bin/env node
// S-09 (approved option A) transition-table witness for the panel state domains.
//
// Usage: node tools/verify-panel-state-table.mjs [--json]
//
// Drives the real client.js inside the host-like CDP harness
// (`/harness?lang=zh&variant=host`) and walks the full state table:
//
//   load (seeded manual height + collapsed preference)
//     -> expand (restored manual height / focus)
//     -> drag (height / ARIA / storage)
//     -> collapse (class / aria-expanded / data-sam-collapsed / storage / scroll memory)
//     -> expand (view, scroll, focus restored)
//     -> reset (double-click resizer: back to auto, storage key removed)
//     -> viewport boundary (1440x900 -> 375x560 -> 1440x900 with a manual height)
//     -> detail/list view (collapse survives the view switch, state comes back)
//
// Every step records `{step, asserted, observed, pass}` plus the per-assertion
// checks. The script exits 0 only if every assertion passes and no page error
// (Runtime.exceptionThrown / console.error / Log error) or harness error was
// collected. Nothing here is written to the product; storage is cleared and
// seeded by the test itself through the harness page's localStorage.
//
// The harness serves client.js unchanged; the no-network requirement comes from
// tools/ui-cdp.mjs (React is vendored there).

import { launchChrome, startHarnessServer, openHarnessPage } from "./ui-cdp.mjs";

const HOST_PATH = "/harness?lang=zh&variant=host";
const WIDE = { width: 1440, height: 900 };
const NARROW = { width: 375, height: 560 };

// Mirrors client/src/geometry.js (single-source constants are verified through
// observed behaviour, not by importing the module into Node).
const HEIGHT_KEY = "superagent-mode:sam-panel-height.v1";
const COLLAPSED_KEY = "superagent-mode:sam-panel-collapsed.v1";
const HEIGHT_MIN = 160;
const COLLAPSED_MAX_RENDERED = 60; // .sam-panel.is-collapsed is 42px
const DRAG_DELTA = -80; // list drag upward: 340 -> 420 at 1440x900 (cap 427)

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const MEASURE = `(() => {
  const round = (value) => Math.round(value * 100) / 100;
  const num = (value) => {
    const parsed = parseFloat(value);
    return Number.isFinite(parsed) ? parsed : null;
  };
  const panel = document.querySelector("[data-sam-panel]");
  if (!panel) {
    return {
      present: false,
      heightStorage: localStorage.getItem(${JSON.stringify(HEIGHT_KEY)}),
      collapsedStorage: localStorage.getItem(${JSON.stringify(COLLAPSED_KEY)}),
      harnessErrors: (window.__samHarness && window.__samHarness.errors) || [],
    };
  }
  const resizer = panel.querySelector("[data-sam-panel-resize]");
  const button = panel.querySelector("[data-sam-panel-collapse]");
  const list = panel.querySelector(".samx-list");
  const detail = panel.querySelector(".samx-detail");
  const content = list || detail;
  const scroller = document.querySelector("[data-conversation-scroll]");
  const listScroll = panel.querySelector("[data-sam-list-scroll]");
  const panelStyle = window.getComputedStyle(panel);
  const rect = panel.getBoundingClientRect();
  const aria = resizer ? {
    now: num(resizer.getAttribute("aria-valuenow")),
    min: num(resizer.getAttribute("aria-valuemin")),
    max: num(resizer.getAttribute("aria-valuemax")),
    role: resizer.getAttribute("role"),
    tabindex: resizer.getAttribute("tabindex"),
    display: window.getComputedStyle(resizer).display,
  } : null;
  const active = document.activeElement;
  return {
    present: true,
    view: panel.getAttribute("data-view"),
    panelClass: panel.className,
    detailId: panel.getAttribute("data-sam-detail"),
    collapsed: panel.classList.contains("is-collapsed"),
    collapsedAttr: panel.getAttribute("data-sam-collapsed"),
    height: round(rect.height),
    rect: { left: round(rect.left), right: round(rect.right), width: round(rect.width) },
    heightVar: panel.style.getPropertyValue("--sam-panel-height").trim() || null,
    capVar: num(panelStyle.getPropertyValue("--sam-panel-cap")),
    maxHeight: num(panelStyle.maxHeight),
    scrollerHeight: scroller ? scroller.clientHeight : null,
    aria,
    button: button ? {
      expanded: button.getAttribute("aria-expanded"),
      controls: button.getAttribute("aria-controls"),
      label: button.getAttribute("aria-label"),
    } : null,
    ariaExpanded: button ? button.getAttribute("aria-expanded") : null,
    activeIsCollapse: Boolean(active && active.hasAttribute && active.hasAttribute("data-sam-panel-collapse")),
    content: content ? {
      kind: list ? "list" : "detail",
      display: window.getComputedStyle(content).display,
      connected: content.isConnected,
      rowCount: list ? list.querySelectorAll("[data-sam-open]").length : null,
    } : null,
    listScroll: listScroll ? {
      top: round(listScroll.scrollTop),
      scrollHeight: listScroll.scrollHeight,
      clientHeight: listScroll.clientHeight,
    } : null,
    heightStorage: localStorage.getItem(${JSON.stringify(HEIGHT_KEY)}),
    collapsedStorage: localStorage.getItem(${JSON.stringify(COLLAPSED_KEY)}),
    innerWidth: window.innerWidth,
    innerHeight: window.innerHeight,
    harnessErrors: (window.__samHarness && window.__samHarness.errors) || [],
  };
})()`;

function finite(value) {
  return typeof value === "number" && Number.isFinite(value);
}

function near(actual, expected, tolerance = 1) {
  return finite(actual) && finite(expected) && Math.abs(actual - expected) <= tolerance;
}

function hasClass(panelClass, name) {
  return typeof panelClass === "string" && panelClass.split(/\s+/).includes(name);
}

function observedFrom(m) {
  const aria = m.aria || {};
  return {
    view: m.view === undefined ? null : m.view,
    collapsed: m.collapsed === undefined ? null : m.collapsed,
    collapsedAttr: m.collapsedAttr === undefined ? null : m.collapsedAttr,
    ariaExpanded: m.ariaExpanded === undefined ? null : m.ariaExpanded,
    height: m.height === undefined ? null : m.height,
    heightVar: m.heightVar === undefined ? null : m.heightVar,
    ariaNow: aria.now === undefined ? null : aria.now,
    ariaMin: aria.min === undefined ? null : aria.min,
    ariaMax: aria.max === undefined ? null : aria.max,
    capVar: m.capVar === undefined ? null : m.capVar,
    heightStorage: m.heightStorage === undefined ? null : m.heightStorage,
    collapsedStorage: m.collapsedStorage === undefined ? null : m.collapsedStorage,
    detailId: m.detailId === undefined ? null : m.detailId,
    bodyDisplay: m.content ? m.content.display : null,
    bodyMounted: m.content ? m.content.connected : null,
    contentRows: m.content ? m.content.rowCount : null,
    resizerDisplay: aria.display === undefined ? null : aria.display,
    focus: m.activeIsCollapse ? "collapse-button" : null,
    scrollTop: m.listScroll ? m.listScroll.top : null,
    pageErrors: [],
    harnessErrors: m.harnessErrors || [],
  };
}

function createChecks() {
  const checks = [];
  const add = (label, ok, detail) => {
    const entry = { label, ok: Boolean(ok) };
    if (detail !== undefined) entry.detail = detail;
    checks.push(entry);
    return entry.ok;
  };
  return { checks, add };
}

function makeRow(step, checks, observed) {
  const failures = checks.filter((item) => !item.ok).map((item) => item.label);
  return {
    step,
    asserted: checks.map((item) => item.label),
    observed,
    pass: failures.length === 0,
    checks,
    failures,
  };
}

function pct(value) {
  return value === null || value === undefined ? "—" : String(value);
}

function printSummary(rows, extra) {
  const totalAssertions = rows.reduce((sum, row) => sum + row.checks.length, 0);
  const passedAssertions = rows.reduce(
    (sum, row) => sum + row.checks.filter((item) => item.ok).length,
    0,
  );
  const passedSteps = rows.filter((row) => row.pass).length;

  for (const row of rows) {
    const ok = row.checks.filter((item) => item.ok).length;
    console.log(`${row.pass ? "PASS" : "FAIL"}  ${row.step}  (${ok}/${row.checks.length} assertions)`);
    for (const item of row.checks) {
      if (!item.ok) {
        console.log(`      x ${item.label}`);
        if (item.detail !== undefined) console.log(`        detail: ${JSON.stringify(item.detail)}`);
      }
    }
    if (!row.pass) console.log(`      observed: ${JSON.stringify(row.observed)}`);
  }

  console.log("");
  console.log("Transition table (settled end-state of each step)");
  console.log("| step | result | assertions | view | collapsed | height | height var | aria now/min/max | storage height/collapsed |");
  console.log("| --- | --- | --- | --- | --- | --- | --- | --- | --- |");
  for (const row of rows) {
    const o = row.observed || {};
    const ok = row.checks.filter((item) => item.ok).length;
    console.log(
      `| ${row.step} | ${row.pass ? "PASS" : "FAIL"} | ${ok}/${row.checks.length}`
      + ` | ${pct(o.view)} | ${pct(o.collapsed)} | ${pct(o.height)} | ${pct(o.heightVar) === "—" ? "—" : (o.heightVar || "auto")}`
      + ` | ${pct(o.ariaNow)}/${pct(o.ariaMin)}/${pct(o.ariaMax)}`
      + ` | ${o.heightStorage === null || o.heightStorage === undefined ? "null" : o.heightStorage}`
      + ` / ${o.collapsedStorage === null || o.collapsedStorage === undefined ? "null" : o.collapsedStorage} |`,
    );
  }
  console.log("");
  console.log(
    `${passedSteps === rows.length && passedAssertions === totalAssertions ? "PASS" : "FAIL"}`
    + `  panel state transition table · ${passedSteps}/${rows.length} steps · ${passedAssertions}/${totalAssertions} assertions`
    + ` · page errors ${extra.pageErrors} · harness errors ${extra.harnessErrors}`,
  );

  return { totalAssertions, passedAssertions, passedSteps, totalSteps: rows.length };
}

async function run(page, baseUrl) {
  const url = `${baseUrl}${HOST_PATH}`;
  const rows = [];
  const errorSets = { page: new Set(), harness: new Set() };

  async function measure() {
    const m = await page.evaluate(MEASURE);
    for (const error of page.errors) errorSets.page.add(String(error));
    for (const error of m.harnessErrors || []) errorSets.harness.add(String(error));
    return m;
  }

  function observed(m, extra = {}) {
    return { ...observedFrom(m), pageErrors: page.errors.slice(), ...extra };
  }

  async function reload() {
    await page.goto(url);
    await sleep(350);
  }

  async function fresh() {
    await page.goto(url);
    await page.evaluate("localStorage.clear()");
    await reload();
  }

  async function clickCollapse(expectCollapsed) {
    const clicked = await page.evaluate(`(() => {
      const button = document.querySelector("[data-sam-panel-collapse]");
      if (!button) return false;
      button.click();
      return true;
    })()`);
    if (!clicked) throw new Error("collapse button [data-sam-panel-collapse] is missing");
    await page.waitFor(
      `document.querySelector("[data-sam-panel]").getAttribute("data-sam-collapsed") === ${JSON.stringify(expectCollapsed ? "true" : "false")}`,
      { label: `data-sam-collapsed=${expectCollapsed}` },
    );
    await sleep(350);
    return measure();
  }

  async function dragResizer(deltaY) {
    const handle = await page.evaluate(`(() => {
      const node = document.querySelector("[data-sam-panel-resize]");
      if (!node) return null;
      const r = node.getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    })()`);
    if (!handle) throw new Error("resize handle [data-sam-panel-resize] is missing");
    const pointer = (type, x, y, buttons) => page.send("Input.dispatchMouseEvent", {
      type, x, y, button: "left", buttons, clickCount: 1, pointerType: "mouse",
    });
    await pointer("mouseMoved", handle.x, handle.y, 0);
    await pointer("mousePressed", handle.x, handle.y, 1);
    for (let step = 1; step <= 8; step += 1) {
      await pointer("mouseMoved", handle.x, handle.y + (deltaY * step) / 8, 1);
      await sleep(12);
    }
    await pointer("mouseReleased", handle.x, handle.y + deltaY, 0);
    await sleep(350);
  }

  async function doubleClickResizer() {
    const clicked = await page.evaluate(`(() => {
      const node = document.querySelector("[data-sam-panel-resize]");
      if (!node) return false;
      const r = node.getBoundingClientRect();
      node.dispatchEvent(new MouseEvent("dblclick", {
        bubbles: true, cancelable: true, clientX: r.x + r.width / 2, clientY: r.y + r.height / 2,
      }));
      return true;
    })()`);
    if (!clicked) throw new Error("resize handle [data-sam-panel-resize] is missing for dblclick");
    await sleep(350);
    return measure();
  }

  // -- 0. clean baseline ------------------------------------------------
  await page.setViewport(WIDE.width, WIDE.height);
  await fresh();
  const m0 = await measure();
  {
    const { checks, add } = createChecks();
    const a0 = m0.aria || {};
    add("storage is clean before seeding (no manual height, no collapsed preference)",
      m0.heightStorage === null && m0.collapsedStorage === null,
      { heightStorage: m0.heightStorage, collapsedStorage: m0.collapsedStorage });
    add("clean load is an expanded list view",
      m0.present === true && m0.view === "list" && m0.collapsed === false
      && m0.collapsedAttr === "false" && m0.ariaExpanded === "true",
      { view: m0.view, collapsed: m0.collapsed, collapsedAttr: m0.collapsedAttr, ariaExpanded: m0.ariaExpanded });
    add("clean load has no manual height: --sam-panel-height is absent and height storage is null",
      m0.heightVar === null && m0.heightStorage === null, { heightVar: m0.heightVar, heightStorage: m0.heightStorage });
    add("cap = floor(scroller.clientHeight / 2), exposed by --sam-panel-cap and aria-valuemax",
      m0.scrollerHeight !== null && a0.max === Math.floor(m0.scrollerHeight / 2) && a0.max === m0.capVar,
      { scrollerHeight: m0.scrollerHeight, capVar: m0.capVar, ariaMax: a0.max });
    add("aria-valuenow equals rendered height and stays within [aria-valuemin, aria-valuemax]",
      a0.now === Math.round(m0.height) && a0.now >= a0.min && a0.now <= a0.max
      && a0.min === Math.min(HEIGHT_MIN, a0.max) && m0.height <= a0.max + 0.5,
      { height: m0.height, aria: a0 });
    add("resizer is a visible separator with role=separator and tabindex=0",
      a0.role === "separator" && a0.tabindex === "0" && a0.display !== "none",
      { role: a0.role, tabindex: a0.tabindex, display: a0.display });
    add("list body is visible and mounted",
      m0.content && m0.content.kind === "list" && m0.content.display !== "none"
      && m0.content.connected === true && m0.content.rowCount > 0,
      m0.content);
    add("no page or harness errors during clean load", page.errors.length === 0 && (m0.harnessErrors || []).length === 0,
      { pageErrors: page.errors, harnessErrors: m0.harnessErrors });
    rows.push(makeRow("baseline.clean", checks, observed(m0)));
  }
  const baseline = m0;

  // -- 1. load: seeded manual height + collapsed preference --------------
  await page.evaluate(`localStorage.setItem(${JSON.stringify(HEIGHT_KEY)}, "340"); localStorage.setItem(${JSON.stringify(COLLAPSED_KEY)}, "1")`);
  await reload();
  const m1 = await measure();
  {
    const { checks, add } = createChecks();
    const a1 = m1.aria || {};
    add("seeded height=340 and collapsed=1 are still the stored preferences after reload",
      m1.heightStorage === "340" && m1.collapsedStorage === "1",
      { heightStorage: m1.heightStorage, collapsedStorage: m1.collapsedStorage });
    add("collapsed preference renders as React view state in the list panel (class, data attr, aria-expanded)",
      m1.view === "list" && m1.collapsed === true && hasClass(m1.panelClass, "is-collapsed")
      && m1.collapsedAttr === "true" && m1.ariaExpanded === "false",
      { view: m1.view, panelClass: m1.panelClass, collapsedAttr: m1.collapsedAttr, ariaExpanded: m1.ariaExpanded });
    add("collapsed geometry keeps the persisted manual height in --sam-panel-height",
      m1.heightVar === "340px", { heightVar: m1.heightVar });
    add("collapsed panel renders the collapsed chrome height (<= 60px), not the manual height",
      m1.height <= COLLAPSED_MAX_RENDERED, { height: m1.height, heightVar: m1.heightVar });
    add("collapsed body stays mounted but hidden; its rows remain in the DOM",
      m1.content && m1.content.display === "none" && m1.content.connected === true
      && m1.content.rowCount > 0, m1.content);
    add("resizer is hidden while collapsed", a1.display === "none", { display: a1.display });
    add("geometry cap/aria bounds are unchanged by the collapsed class (max still follows the scroller)",
      a1.max === baseline.aria.max && a1.max === m1.capVar && a1.min === Math.min(HEIGHT_MIN, a1.max),
      { ariaMax: a1.max, baselineAriaMax: baseline.aria.max, capVar: m1.capVar, ariaMin: a1.min });
    add("collapsed aria-valuenow clamps to aria-valuemin rather than claiming the manual height",
      a1.now === a1.min, { now: a1.now, min: a1.min, max: a1.max, height: m1.height });
    add("no page or harness errors during restored load", page.errors.length === 0 && (m1.harnessErrors || []).length === 0,
      { pageErrors: page.errors, harnessErrors: m1.harnessErrors });
    rows.push(makeRow("load.persisted", checks, observed(m1)));
  }

  // -- 2. expand from the loaded collapsed state --------------------------
  const m2 = await clickCollapse(false);
  {
    const { checks, add } = createChecks();
    const a2 = m2.aria || {};
    add("expanding clears the collapsed class/data attr and flips aria-expanded",
      m2.collapsed === false && !hasClass(m2.panelClass, "is-collapsed")
      && m2.collapsedAttr === "false" && m2.ariaExpanded === "true",
      { panelClass: m2.panelClass, collapsedAttr: m2.collapsedAttr, ariaExpanded: m2.ariaExpanded });
    add("persisted manual height 340 is restored in the rendered height and CSS variable",
      near(m2.height, 340) && m2.heightVar === "340px", { height: m2.height, heightVar: m2.heightVar });
    add("expanded aria-valuenow agrees with rendered height and aria-valuemax/max remain the geometry cap",
      a2.now === Math.round(m2.height) && a2.max === baseline.aria.max && a2.max === m2.capVar
      && m2.height <= a2.max + 0.5, { aria: a2, height: m2.height, capVar: m2.capVar });
    add("expanding clears the collapsed storage key and leaves the manual height key intact",
      m2.collapsedStorage === null && m2.heightStorage === "340",
      { collapsedStorage: m2.collapsedStorage, heightStorage: m2.heightStorage });
    add("body and resizer are visible again", m2.content && m2.content.display !== "none"
      && (a2.display || "") !== "none", { content: m2.content, resizerDisplay: a2.display });
    add("focus returns to the collapse button after expansion",
      m2.activeIsCollapse === true, { activeIsCollapse: m2.activeIsCollapse });
    add("no page or harness errors during expand", page.errors.length === 0 && (m2.harnessErrors || []).length === 0,
      { pageErrors: page.errors, harnessErrors: m2.harnessErrors });
    rows.push(makeRow("expand.from-load", checks, observed(m2)));
  }

  // -- 3. drag: height / ARIA / storage ------------------------------------
  await dragResizer(DRAG_DELTA);
  const m3 = await measure();
  {
    const { checks, add } = createChecks();
    const a3 = m3.aria || {};
    add("pointer drag moves the rendered height by the drag delta (upward pointer movement grows the panel; clamped only by the geometry cap)",
      near(m3.height - m2.height, -DRAG_DELTA, 2), { before: m2.height, after: m3.height, delta: m3.height - m2.height });
    add("after pointer up --sam-panel-height, rendered height and aria-valuenow agree",
      m3.heightVar === `${Math.round(m3.height)}px` && a3.now === Math.round(m3.height),
      { height: m3.height, heightVar: m3.heightVar, ariaNow: a3.now });
    add("drag never exceeds the geometry cap and aria-valuemax stays the scroller-derived cap",
      m3.height <= a3.max + 0.5 && a3.max === Math.floor(m3.scrollerHeight / 2) && a3.max === m3.capVar,
      { height: m3.height, ariaMax: a3.max, capVar: m3.capVar, scrollerHeight: m3.scrollerHeight });
    add("storage records a rounded integer manual height equal to the rendered height",
      m3.heightStorage !== null && /^\d+$/.test(m3.heightStorage)
      && m3.heightStorage === String(Math.round(m3.height)), { heightStorage: m3.heightStorage, height: m3.height });
    add("dragging does not change collapse/view state or the collapsed storage key",
      m3.collapsed === false && m3.collapsedAttr === "false" && m3.ariaExpanded === "true"
      && m3.collapsedStorage === null && m3.view === "list",
      { collapsed: m3.collapsed, collapsedAttr: m3.collapsedAttr, ariaExpanded: m3.ariaExpanded, collapsedStorage: m3.collapsedStorage, view: m3.view });
    add("no page or harness errors during drag", page.errors.length === 0 && (m3.harnessErrors || []).length === 0,
      { pageErrors: page.errors, harnessErrors: m3.harnessErrors });
    rows.push(makeRow("drag.resize", checks, observed(m3, {
      beforeHeight: m2.height, afterHeight: m3.height, delta: m3.height - m2.height,
    })));
  }
  // Manual height survives a reload (stored rounded value -> geometry snapshot).
  await reload();
  const m3b = await measure();
  {
    const { checks, add } = createChecks();
    const a3b = m3b.aria || {};
    add("reload restores the dragged manual height from storage (height, CSS var, aria agree)",
      near(m3b.height, m3.height) && m3b.heightVar === m3.heightVar && a3b.now === Math.round(m3b.height)
      && m3b.heightStorage === m3.heightStorage,
      { height: m3b.height, heightVar: m3b.heightVar, ariaNow: a3b.now, heightStorage: m3b.heightStorage });
    add("reload keeps expanded list state and the same geometry cap",
      m3b.collapsed === false && m3b.collapsedAttr === "false" && m3b.view === "list"
      && a3b.max === m3.aria.max && m3b.collapsedStorage === null,
      { collapsed: m3b.collapsed, view: m3b.view, ariaMax: a3b.max, collapsedStorage: m3b.collapsedStorage });
    add("no page or harness errors after reloading the dragged height",
      page.errors.length === 0 && (m3b.harnessErrors || []).length === 0,
      { pageErrors: page.errors, harnessErrors: m3b.harnessErrors });
    rows.push(makeRow("drag.persist-reload", checks, observed(m3b)));
  }
  const beforeCollapse = m3b;

  // -- 4. collapse: class / ARIA / storage / scroll memory ------------------
  const scrollSetup = await page.evaluate(`(() => {
    const scroller = document.querySelector("[data-sam-list-scroll]");
    if (!scroller) return null;
    scroller.style.paddingBottom = "600px";
    scroller.scrollTop = 80;
    return { top: scroller.scrollTop, scrollHeight: scroller.scrollHeight, clientHeight: scroller.clientHeight };
  })()`);
  await sleep(120);
  const m4pre = await measure();
  const m4 = await clickCollapse(true);
  {
    const { checks, add } = createChecks();
    const a4 = m4.aria || {};
    const a4pre = m4pre.aria || {};
    add("collapse state renders in class + data-sam-collapsed + aria-expanded",
      m4.collapsed === true && hasClass(m4.panelClass, "is-collapsed") && m4.collapsedAttr === "true"
      && m4.ariaExpanded === "false", { panelClass: m4.panelClass, collapsedAttr: m4.collapsedAttr, ariaExpanded: m4.ariaExpanded });
    add("collapsed storage is set while the manual height storage is untouched",
      m4.collapsedStorage === "1" && m4.heightStorage === beforeCollapse.heightStorage,
      { collapsedStorage: m4.collapsedStorage, heightStorage: m4.heightStorage });
    add("collapse hides the body (still mounted) and the resizer",
      m4.content && m4.content.display === "none" && m4.content.connected === true
      && m4.content.rowCount > 0 && a4.display === "none", { content: m4.content, resizerDisplay: a4.display });
    add("collapsed panel height is the collapsed chrome height and the manual CSS variable is retained",
      m4.height <= COLLAPSED_MAX_RENDERED && m4.heightVar === beforeCollapse.heightVar,
      { height: m4.height, heightVar: m4.heightVar, beforeHeightVar: beforeCollapse.heightVar });
    add("collapse does not corrupt geometry ARIA: min/max unchanged, now clamped into [min, max]",
      a4.min === a4pre.min && a4.max === a4pre.max && a4.max === m4.capVar
      && a4.now >= a4.min && a4.now <= a4.max && a4.now === Math.min(a4.max, Math.max(a4.min, Math.round(m4.height))),
      { before: a4pre, after: a4, height: m4.height });
    add("collapse keeps the list view and does not write a manual height",
      m4.view === "list" && m4.heightStorage === beforeCollapse.heightStorage,
      { view: m4.view, heightStorage: m4.heightStorage });
    add("scroll memory precondition: list scrollTop is non-zero before collapsing",
      Boolean(scrollSetup && scrollSetup.top > 0), { scrollSetup });
    add("no page or harness errors during collapse", page.errors.length === 0 && (m4.harnessErrors || []).length === 0,
      { pageErrors: page.errors, harnessErrors: m4.harnessErrors });
    rows.push(makeRow("collapse.state", checks, observed(m4, {
      scrollBeforeCollapse: scrollSetup ? scrollSetup.top : null,
      heightBeforeCollapse: m4pre.height,
    })));
  }

  // -- 5. expand / restore: view, scroll, focus -----------------------------
  const m5 = await clickCollapse(false);
  {
    const { checks, add } = createChecks();
    const a5 = m5.aria || {};
    const a4 = m4.aria || {};
    const preAria = beforeCollapse.aria || {};
    add("expanding from collapse restores class, data attr, aria-expanded and collapsed storage",
      m5.collapsed === false && !hasClass(m5.panelClass, "is-collapsed") && m5.collapsedAttr === "false"
      && m5.ariaExpanded === "true" && m5.collapsedStorage === null,
      { panelClass: m5.panelClass, collapsedAttr: m5.collapsedAttr, ariaExpanded: m5.ariaExpanded, collapsedStorage: m5.collapsedStorage });
    add("expanding restores the dragged manual height and geometry aria (now/max/min) exactly",
      near(m5.height, beforeCollapse.height) && m5.heightVar === beforeCollapse.heightVar
      && a5.now === Math.round(m5.height) && a5.max === preAria.max && a5.min === preAria.min
      && m5.heightStorage === beforeCollapse.heightStorage,
      { height: m5.height, heightVar: m5.heightVar, aria: a5, beforeAria: preAria, heightStorage: m5.heightStorage });
    add("body and resizer are visible again", m5.content && m5.content.display !== "none"
      && a5.display !== "none" && m5.content.connected === true, { content: m5.content, resizerDisplay: a5.display });
    add("expand restores the saved list scrollTop",
      Boolean(scrollSetup) && near(m5.listScroll && m5.listScroll.top, scrollSetup.top, 2),
      { restored: m5.listScroll ? m5.listScroll.top : null, before: scrollSetup ? scrollSetup.top : null });
    add("expand returns keyboard focus to the collapse button", m5.activeIsCollapse === true,
      { activeIsCollapse: m5.activeIsCollapse });
    add("aria-valuemax is still the geometry cap after collapse/expand round-trip",
      a5.max === Math.floor(m5.scrollerHeight / 2) && a5.max === m5.capVar
      && a5.max === a4.max, { ariaMax: a5.max, capVar: m5.capVar, collapsedAriaMax: a4.max });
    add("no page or harness errors during re-expand", page.errors.length === 0 && (m5.harnessErrors || []).length === 0,
      { pageErrors: page.errors, harnessErrors: m5.harnessErrors });
    rows.push(makeRow("expand.restore", checks, observed(m5, {
      scrollBeforeCollapse: scrollSetup ? scrollSetup.top : null,
    })));
  }

  // Clean up the scroll-memory fixture before the reset assertions.
  await page.evaluate(`(() => {
    const scroller = document.querySelector("[data-sam-list-scroll]");
    if (scroller) { scroller.style.paddingBottom = ""; scroller.scrollTop = 0; }
  })()`);
  await sleep(150);

  // -- 6. reset: double-click resizer -> auto height -------------------------
  const m6pre = await measure();
  const m6 = await doubleClickResizer();
  {
    const { checks, add } = createChecks();
    const a6 = m6.aria || {};
    add("reset clears the stored manual height key", m6.heightStorage === null,
      { heightStorage: m6.heightStorage, before: m6pre.heightStorage });
    add("reset removes --sam-panel-height so CSS returns to auto height",
      m6.heightVar === null, { heightVar: m6.heightVar });
    add("reset returns the rendered height to the clean auto baseline",
      near(m6.height, baseline.height, 1) && m6.height <= a6.max + 0.5,
      { height: m6.height, baselineHeight: baseline.height, ariaMax: a6.max });
    add("after reset aria-valuenow equals the auto rendered height and aria-valuemax is the cap",
      a6.now === Math.round(m6.height) && a6.max === baseline.aria.max && a6.max === m6.capVar,
      { aria: a6, height: m6.height, capVar: m6.capVar });
    add("reset leaves collapsed/list state and collapsed storage clear",
      m6.collapsed === false && m6.collapsedAttr === "false" && m6.ariaExpanded === "true"
      && m6.collapsedStorage === null && m6.view === "list",
      { collapsed: m6.collapsed, collapsedAttr: m6.collapsedAttr, ariaExpanded: m6.ariaExpanded, collapsedStorage: m6.collapsedStorage, view: m6.view });
    add("no page or harness errors during reset", page.errors.length === 0 && (m6.harnessErrors || []).length === 0,
      { pageErrors: page.errors, harnessErrors: m6.harnessErrors });
    rows.push(makeRow("reset.auto", checks, observed(m6, { beforeHeight: m6pre.height, beforeHeightVar: m6pre.heightVar })));
  }
  await reload();
  const m6b = await measure();
  {
    const { checks, add } = createChecks();
    add("reset is durable across reload: storage stays null and --sam-panel-height stays absent",
      m6b.heightStorage === null && m6b.heightVar === null,
      { heightStorage: m6b.heightStorage, heightVar: m6b.heightVar });
    add("reload after reset renders the auto baseline again",
      near(m6b.height, baseline.height, 1) && (m6b.aria || {}).now === Math.round(m6b.height),
      { height: m6b.height, baselineHeight: baseline.height, ariaNow: (m6b.aria || {}).now });
    add("no page or harness errors after reloading the reset state",
      page.errors.length === 0 && (m6b.harnessErrors || []).length === 0,
      { pageErrors: page.errors, harnessErrors: m6b.harnessErrors });
    rows.push(makeRow("reset.persist-reload", checks, observed(m6b)));
  }

  // -- 7. viewport boundary: 1440x900 -> 375x560 -> 1440x900 ----------------
  await page.evaluate(`localStorage.setItem(${JSON.stringify(HEIGHT_KEY)}, "420")`);
  await reload();
  const m7w = await measure();
  await page.setViewport(NARROW.width, NARROW.height);
  await sleep(650);
  const m7n = await measure();
  await page.setViewport(WIDE.width, WIDE.height);
  await sleep(650);
  const m7b = await measure();
  {
    const { checks, add } = createChecks();
    const wideBefore = m7w.aria || {};
    const narrow = m7n.aria || {};
    const wideAfter = m7b.aria || {};
    add("precondition: at 1440x900 the seeded manual height 420 is fully rendered below its cap",
      near(m7w.height, 420) && m7w.heightVar === "420px" && wideBefore.now === 420
      && wideBefore.max === Math.floor(m7w.scrollerHeight / 2),
      { height: m7w.height, heightVar: m7w.heightVar, aria: wideBefore, scrollerHeight: m7w.scrollerHeight });
    add("narrow viewport: rendered height never exceeds the geometry cap and the manual var/storage are unchanged",
      m7n.innerWidth === NARROW.width && m7n.height <= narrow.max + 0.5
      && m7n.heightVar === "420px" && m7n.heightStorage === "420",
      { innerWidth: m7n.innerWidth, height: m7n.height, aria: narrow, heightVar: m7n.heightVar, heightStorage: m7n.heightStorage });
    add("narrow viewport: aria-valuemax follows the smaller scroller cap, and aria-valuenow clamps to it",
      narrow.max === Math.floor(m7n.scrollerHeight / 2) && narrow.max === m7n.capVar
      && narrow.now === Math.round(m7n.height) && narrow.now === narrow.max
      && narrow.min === Math.min(HEIGHT_MIN, narrow.max),
      { scrollerHeight: m7n.scrollerHeight, capVar: m7n.capVar, aria: narrow, height: m7n.height });
    add("narrow viewport: collapsed/list state and storage are unchanged",
      m7n.collapsed === false && m7n.collapsedAttr === "false" && m7n.ariaExpanded === "true"
      && m7n.collapsedStorage === null && m7n.view === "list",
      { collapsed: m7n.collapsed, collapsedAttr: m7n.collapsedAttr, ariaExpanded: m7n.ariaExpanded, collapsedStorage: m7n.collapsedStorage, view: m7n.view });
    add("narrow viewport: the panel fits inside the 375px viewport (no horizontal overflow)",
      m7n.rect && m7n.rect.left >= -0.5 && m7n.rect.right <= m7n.innerWidth + 0.5,
      { rect: m7n.rect, innerWidth: m7n.innerWidth });
    add("returning to 1440x900 restores the full manual height 420 and the wide cap",
      near(m7b.height, 420) && m7b.heightVar === "420px" && wideAfter.now === 420
      && wideAfter.max === wideBefore.max && m7b.heightStorage === "420",
      { height: m7b.height, heightVar: m7b.heightVar, aria: wideAfter, heightStorage: m7b.heightStorage });
    add("viewport round-trip leaves collapsed/list state and storage unchanged",
      m7b.collapsed === false && m7b.collapsedAttr === "false" && m7b.ariaExpanded === "true"
      && m7b.collapsedStorage === null && m7b.view === "list",
      { collapsed: m7b.collapsed, collapsedAttr: m7b.collapsedAttr, ariaExpanded: m7b.ariaExpanded, collapsedStorage: m7b.collapsedStorage, view: m7b.view });
    add("no page or harness errors during the viewport round-trip",
      page.errors.length === 0 && (m7b.harnessErrors || []).length === 0
      && (m7n.harnessErrors || []).length === 0,
      { pageErrors: page.errors, harnessErrors: m7b.harnessErrors, narrowHarnessErrors: m7n.harnessErrors });
    rows.push(makeRow("viewport.boundary", checks, observed(m7b, {
      wideBefore: { height: m7w.height, aria: wideBefore },
      narrow: { height: m7n.height, aria: narrow, innerWidth: m7n.innerWidth, capVar: m7n.capVar, scrollerHeight: m7n.scrollerHeight },
    })));
  }

  // -- 8. detail vs list view: collapse/geometry must not clobber view state --
  await page.evaluate("localStorage.clear()");
  await reload();
  const clickedRow = await page.evaluate(`(() => {
    const row = document.querySelector("[data-sam-open]");
    if (!row) return false;
    row.click();
    return true;
  })()`);
  if (!clickedRow) throw new Error("no [data-sam-open] row available to enter detail view");
  await page.waitFor(`document.querySelector("[data-sam-panel]").getAttribute("data-view") === "detail"`, { label: "detail view" });
  await sleep(400);
  const m8d = await measure();
  {
    const { checks, add } = createChecks();
    add("opening a row switches to detail view without changing collapse/storage state",
      m8d.view === "detail" && hasClass(m8d.panelClass, "is-detail") && m8d.collapsed === false
      && m8d.collapsedAttr === "false" && m8d.ariaExpanded === "true" && m8d.collapsedStorage === null,
      { view: m8d.view, panelClass: m8d.panelClass, collapsed: m8d.collapsed, collapsedAttr: m8d.collapsedAttr, ariaExpanded: m8d.ariaExpanded });
    add("detail geometry derives its height from the viewport formula and writes it to --sam-panel-height",
      m8d.innerHeight === WIDE.height && m8d.heightVar !== null
      && m8d.heightVar === `${Math.round(m8d.height)}px` && m8d.height > 0
      && near(m8d.height, Math.max(Math.min(HEIGHT_MIN, m8d.capVar || HEIGHT_MIN), Math.min(610, Math.round(m8d.innerHeight * 0.7))), 1),
      { height: m8d.height, heightVar: m8d.heightVar, innerHeight: m8d.innerHeight, capVar: m8d.capVar });
    add("detail body is visible and no resizer is rendered in detail view",
      m8d.content && m8d.content.kind === "detail" && m8d.content.display !== "none"
      && m8d.content.connected === true && m8d.aria === null,
      { content: m8d.content, aria: m8d.aria });
    add("manual height storage stays empty in detail view", m8d.heightStorage === null,
      { heightStorage: m8d.heightStorage });
    add("no page or harness errors after entering detail view", page.errors.length === 0 && (m8d.harnessErrors || []).length === 0,
      { pageErrors: page.errors, harnessErrors: m8d.harnessErrors });
    rows.push(makeRow("detail.enter", checks, observed(m8d)));
  }
  const m8c = await clickCollapse(true);
  {
    const { checks, add } = createChecks();
    add("collapsing in detail view keeps the detail view and its data-sam-detail id",
      m8c.view === "detail" && m8c.detailId === m8d.detailId && m8c.detailId !== null
      && hasClass(m8c.panelClass, "is-detail") && hasClass(m8c.panelClass, "is-collapsed"),
      { view: m8c.view, detailId: m8c.detailId, beforeDetailId: m8d.detailId, panelClass: m8c.panelClass });
    add("detail collapse sets class/data attr/aria-expanded/storage and hides the body but keeps it mounted",
      m8c.collapsed === true && m8c.collapsedAttr === "true" && m8c.ariaExpanded === "false"
      && m8c.collapsedStorage === "1" && m8c.content && m8c.content.display === "none"
      && m8c.content.connected === true,
      { collapsed: m8c.collapsed, collapsedAttr: m8c.collapsedAttr, ariaExpanded: m8c.ariaExpanded, collapsedStorage: m8c.collapsedStorage, content: m8c.content });
    add("detail collapse uses the collapsed chrome height but retains the detail height variable",
      m8c.height <= COLLAPSED_MAX_RENDERED && m8c.heightVar === m8d.heightVar && m8c.heightStorage === null,
      { height: m8c.height, heightVar: m8c.heightVar, detailHeightVar: m8d.heightVar, heightStorage: m8c.heightStorage });
    add("no page or harness errors during detail collapse", page.errors.length === 0 && (m8c.harnessErrors || []).length === 0,
      { pageErrors: page.errors, harnessErrors: m8c.harnessErrors });
    rows.push(makeRow("detail.collapse", checks, observed(m8c)));
  }
  const m8e = await clickCollapse(false);
  {
    const { checks, add } = createChecks();
    add("expanding in detail view restores the same detail item and its detail geometry",
      m8e.view === "detail" && m8e.detailId === m8d.detailId && m8e.collapsed === false
      && m8e.collapsedAttr === "false" && m8e.ariaExpanded === "true" && m8e.collapsedStorage === null
      && near(m8e.height, m8d.height) && m8e.heightVar === m8d.heightVar,
      { view: m8e.view, detailId: m8e.detailId, collapsed: m8e.collapsed, height: m8e.height, detailHeight: m8d.height, heightVar: m8e.heightVar });
    add("expanded detail body is visible and focus returns to the collapse button",
      m8e.content && m8e.content.display !== "none" && m8e.content.connected === true
      && m8e.activeIsCollapse === true, { content: m8e.content, activeIsCollapse: m8e.activeIsCollapse });
    add("no page or harness errors while expanding detail", page.errors.length === 0 && (m8e.harnessErrors || []).length === 0,
      { pageErrors: page.errors, harnessErrors: m8e.harnessErrors });
    rows.push(makeRow("detail.expand", checks, observed(m8e)));
  }
  const wentBack = await page.evaluate(`(() => {
    const back = document.querySelector("[data-sam-back]");
    if (!back) return false;
    back.click();
    return true;
  })()`);
  if (!wentBack) throw new Error("[data-sam-back] is missing in detail view");
  await page.waitFor(`document.querySelector("[data-sam-panel]").getAttribute("data-view") === "list"`, { label: "list view after back" });
  await sleep(400);
  const m8l = await measure();
  {
    const { checks, add } = createChecks();
    const a8 = m8l.aria || {};
    add("leaving detail returns to the expanded list view with the clean auto height",
      m8l.view === "list" && m8l.collapsed === false && m8l.collapsedAttr === "false"
      && m8l.ariaExpanded === "true" && m8l.heightVar === null && m8l.heightStorage === null
      && m8l.collapsedStorage === null,
      { view: m8l.view, collapsed: m8l.collapsed, heightVar: m8l.heightVar, heightStorage: m8l.heightStorage, collapsedStorage: m8l.collapsedStorage });
    add("list geometry after detail is coherent: auto height near baseline, aria-valuenow equals rendered height, max is the cap",
      near(m8l.height, baseline.height, 1) && a8.now === Math.round(m8l.height)
      && a8.max === baseline.aria.max && a8.max === m8l.capVar && m8l.content && m8l.content.rowCount > 0,
      { height: m8l.height, baselineHeight: baseline.height, aria: a8, capVar: m8l.capVar, content: m8l.content });
    add("no page or harness errors after returning to list view", page.errors.length === 0 && (m8l.harnessErrors || []).length === 0,
      { pageErrors: page.errors, harnessErrors: m8l.harnessErrors });
    rows.push(makeRow("detail.back-to-list", checks, observed(m8l)));
  }

  // -- 9. collected errors across the whole run ------------------------------
  {
    const { checks, add } = createChecks();
    const pageErrors = [...errorSets.page];
    const harnessErrors = [...errorSets.harness];
    add("no page error (Runtime.exceptionThrown / console.error / Log error) was collected across all transitions",
      pageErrors.length === 0, pageErrors);
    add("no window.__samHarness.errors entry was collected across all transitions",
      harnessErrors.length === 0, harnessErrors);
    rows.push(makeRow("errors.clean", checks, {
      view: null, collapsed: null, height: null, heightVar: null,
      ariaNow: null, ariaMin: null, ariaMax: null,
      heightStorage: null, collapsedStorage: null,
      pageErrors, harnessErrors,
    }));
  }

  return { rows, pageErrors: [...errorSets.page], harnessErrors: [...errorSets.harness] };
}

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------
const asJson = process.argv.includes("--json");
let chrome;
let server;
let page;
let result;
let fatal = null;
try {
  chrome = await launchChrome();
  server = await startHarnessServer();
  page = await openHarnessPage(chrome, server.baseUrl);
  result = await run(page, server.baseUrl);
} catch (error) {
  fatal = error;
} finally {
  try { if (page) await page.close(); } catch { /* best effort */ }
  try { if (server) await server.close(); } catch { /* best effort */ }
  try { if (chrome) await chrome.close(); } catch { /* best effort */ }
}

if (fatal) {
  const message = String(fatal && fatal.stack ? fatal.stack : fatal);
  if (asJson) {
    console.log(JSON.stringify({
      generatedAt: new Date().toISOString(),
      passed: false,
      summary: { steps: 0, assertions: 0, failed: 1, runtimeError: message },
      rows: [],
    }, null, 2));
  } else {
    console.log(`FAIL  panel state transition table · runtime error before the table completed`);
    console.log(message);
  }
  process.exitCode = 1;
} else {
  const report = {
    generatedAt: new Date().toISOString(),
    harness: "chrome-headless-shell over CDP; real client.js; deterministic localStorage seeding",
    url: HOST_PATH,
    viewports: { wide: WIDE, narrow: NARROW },
    storageKeys: { height: HEIGHT_KEY, collapsed: COLLAPSED_KEY },
    passed: result.rows.every((row) => row.pass) && result.pageErrors.length === 0 && result.harnessErrors.length === 0,
    summary: {
      steps: result.rows.length,
      assertions: result.rows.reduce((sum, row) => sum + row.checks.length, 0),
      pageErrors: result.pageErrors.length,
      harnessErrors: result.harnessErrors.length,
    },
    rows: result.rows,
  };
  if (asJson) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    const s = printSummary(result.rows, {
      pageErrors: result.pageErrors.length,
      harnessErrors: result.harnessErrors.length,
    });
    if (s.passedSteps !== s.totalSteps || s.passedAssertions !== s.totalAssertions) report.passed = false;
  }
  process.exitCode = report.passed ? 0 : 1;
}
