#!/usr/bin/env node
// Dynamic layout and accessibility audit for the Direction-A work-item dock.
//
// Usage: node tools/verify-ui-layout.mjs [--report docs/ui-layout-report.json]
//
// Drives the real client.js in the synthetic host (a composer card below the
// dock, real conversation scroller) through CDP at viewports including the
// 699/700/701 breakpoint boundary. Every
// assertion is measured from the live DOM; no screenshot coordinates are used.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { REPO_ROOT, launchChrome, openHarnessPage, startHarnessServer } from "./ui-cdp.mjs";

const VIEWPORTS = [
  { name: "desktop", width: 1440, height: 900, stack: false },
  { name: "laptop", width: 1024, height: 768, stack: false },
  { name: "breakpoint", width: 760, height: 900, stack: false },
  { name: "bp-699", width: 699, height: 900, stack: true },
  { name: "bp-700", width: 700, height: 900, stack: true },
  { name: "bp-701", width: 701, height: 900, stack: false },
  { name: "phone", width: 375, height: 812, stack: true },
  { name: "narrow", width: 320, height: 720, stack: true },
];
const HOST_PATH = "/harness?lang=zh&variant=host";
const MIN_TARGET = (viewport) => (viewport.width <= 700 ? 44 : 32);
const NOTE_TOGGLE_TEXT = "添加意见（选填）";

function parseArgs(argv) {
  let report = path.join(REPO_ROOT, "docs", "ui-layout-report.json");
  for (let index = 0; index < argv.length; index += 1) {
    if (argv[index] === "--report") report = path.resolve(argv[index + 1]);
  }
  return { report };
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const FACTS = `(() => {
  const round = (value) => Math.round(value * 100) / 100;
  const rect = (element) => {
    if (!element) return null;
    const r = element.getBoundingClientRect();
    return { x: round(r.x), y: round(r.y), width: round(r.width), height: round(r.height), right: round(r.right), bottom: round(r.bottom) };
  };
  const panel = document.querySelector("[data-sam-panel]");
  if (!panel) return { missing: true };
  const card = document.querySelector("[data-composer-card]");
  const style = getComputedStyle(panel);
  const visible = (element) => {
    const r = element.getBoundingClientRect();
    const cs = getComputedStyle(element);
    return r.width > 1 && r.height > 1 && cs.display !== "none" && cs.visibility !== "hidden";
  };
  const controls = Array.from(panel.querySelectorAll("button, [role=tab], a, summary"))
    .filter(visible)
    .filter((element) => !element.matches("[data-sam-resizer]"))
    .map((element) => ({
      text: (element.innerText || element.getAttribute("aria-label") || "").trim().replace(/\\s+/g, " ").slice(0, 28),
      className: String(element.className).split(" ")[0],
      ...rect(element),
    }));
  const textElements = Array.from(panel.querySelectorAll("*"))
    .filter(visible)
    .filter((element) => Array.from(element.childNodes).some((node) => node.nodeType === 3 && node.textContent.trim()));
  const fonts = textElements.map((element) => ({
    text: element.textContent.trim().replace(/\\s+/g, " ").slice(0, 28),
    className: String(element.className).split(" ")[0],
    size: parseFloat(getComputedStyle(element).fontSize),
  }));
  const bodyClasses = ["summary-copy", "samx-detail-title", "samx-row-title", "artifact-name"];
  const panelRect = panel.getBoundingClientRect();
  const cardRect = card ? card.getBoundingClientRect() : null;
  const overflowing = Array.from(panel.querySelectorAll("*"))
    .filter(visible)
    .filter((element) => {
      const r = element.getBoundingClientRect();
      return r.right > panelRect.right + 1 || r.left < panelRect.left - 1;
    })
    .slice(0, 10)
    .map((element) => ({ className: String(element.className).slice(0, 80), ...rect(element) }));
  const detailScroll = panel.querySelector("[data-sam-detail-scroll]");
  const form = panel.querySelector(".samx-review-form");
  const toggle = panel.querySelector(".samx-note-toggle");
  return {
    view: panel.getAttribute("data-view"),
    collapsed: panel.getAttribute("data-sam-collapsed"),
    panel: { ...rect(panel), maxHeight: parseFloat(style.maxHeight), cap: style.getPropertyValue("--sam-panel-cap").trim() },
    card: rect(card),
    gapToComposer: cardRect ? round(cardRect.top - panelRect.bottom) : null,
    centerDelta: cardRect ? round((panelRect.left + panelRect.right - cardRect.left - cardRect.right) / 2) : null,
    docOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    panelOverflow: panel.scrollWidth - panel.clientWidth,
    overflowing,
    rows: panel.querySelectorAll("[data-sam-open]").length,
    tabs: panel.querySelectorAll("[role=tab]").length,
    detailTabs: panel.querySelectorAll("[data-sam-detail-tab]").length,
    controls,
    smallTargets: controls.filter((control) => control.height < (innerWidth <= 700 ? 44 : 32) - 0.5 || control.width < (innerWidth <= 700 ? 44 : 32) - 0.5),
    fonts: { small: fonts.filter((font) => font.size < 12), bodySmall: fonts.filter((font) => bodyClasses.includes(font.className) && font.size < 14) },
    detailScroll: detailScroll ? { ...rect(detailScroll), scrollTop: Math.round(detailScroll.scrollTop * 100) / 100, scrollHeight: detailScroll.scrollHeight, clientHeight: detailScroll.clientHeight } : null,
    foot: rect(panel.querySelector(".samx-foot")),
    detail: rect(panel.querySelector(".samx-detail")),
    noteOpen: form ? form.getAttribute("data-note-open") : null,
    toggle: toggle ? { ...rect(toggle), text: toggle.innerText.trim(), expanded: toggle.getAttribute("aria-expanded") } : null,
    activeElement: document.activeElement ? { className: String(document.activeElement.className || "").split(" ")[0], tag: document.activeElement.tagName } : null,
    textareas: Array.from(panel.querySelectorAll("textarea")).map((element) => ({ visible: visible(element), ...rect(element) })),
    feedbackCount: panel.querySelectorAll("[data-sam-feedback]").length,
    styleLoaded: Boolean(document.querySelector("#sam-client-style") && document.querySelector("#sam-client-style").textContent.length > 1000),
    harnessErrors: (window.__samHarness && window.__samHarness.errors) || [],
  };
})()`;

function createChecks() {
  const checks = [];
  const check = (id, label, ok, evidence) => {
    const value = typeof evidence === "function" ? evidence() : evidence;
    checks.push({ id, label, ok: Boolean(ok), evidence: value === undefined ? null : value });
    return Boolean(ok);
  };
  return { checks, check };
}

function parseArgsReport() {
  return parseArgs(process.argv.slice(2));
}

async function facts(page) {
  return page.evaluate(FACTS);
}

async function runViewport(page, viewport) {
  const { checks, check } = createChecks();
  const { name, width, height, stack } = viewport;
  const minTarget = MIN_TARGET(viewport);
  await page.setViewport(width, height);
  await page.goto(`${serverBase}${HOST_PATH}`);
  await page.waitFor("document.querySelector('[data-sam-panel]') !== null", { label: `${name} panel mounted` });
  const list = await facts(page);

  check("mounted", "three active rows, three inbox tabs and the real client stylesheet render", list.rows === 3 && list.tabs === 3 && list.styleLoaded, { rows: list.rows, tabs: list.tabs, styleLoaded: list.styleLoaded });
  check("errors.list", "no console or harness error after mounting", list.harnessErrors.length === 0 && page.errors.length === 0, { harness: list.harnessErrors, page: page.errors.slice(0, 5) });
  check("list.align", "list dock shares the composer card width and centre", Math.abs(list.centerDelta) <= 1 && Math.abs(list.panel.width - list.card.width) <= 1, { panelWidth: list.panel.width, cardWidth: list.card.width, centerDelta: list.centerDelta });
  check("list.gap", "the list dock sits above the composer without overlap or a layout hole", list.gapToComposer >= 0 && list.gapToComposer <= 12, { gap: list.gapToComposer });
  check("list.overflow", "no document, panel or child horizontal overflow in the list", list.docOverflow <= 1 && list.panelOverflow <= 1 && list.overflowing.length === 0, { docOverflow: list.docOverflow, panelOverflow: list.panelOverflow, overflowing: list.overflowing });
  check("list.targets", `every visible control is at least ${minTarget}px in each direction`, list.smallTargets.length === 0, list.smallTargets);
  check("list.fonts", "labels stay at >=12px and primary copy at >=14px in the list", list.fonts.small.length === 0 && list.fonts.bodySmall.length === 0, list.fonts);

  await page.evaluate("document.querySelector('[data-sam-open]').click()");
  await page.waitFor("document.querySelector('[data-sam-panel]').getAttribute('data-view') === 'detail'", { label: `${name} detail open` });
  await sleep(300);
  const detail = await facts(page);
  const heightLimit = (stack || width <= 700 ? 0.76 : 0.7) * height + 1;
  const listCap = parseFloat(list.panel.cap);

  check("detail.open", "a list row opens the detail view with three content tabs and a review form", detail.view === "detail" && detail.detailTabs === 3 && detail.noteOpen === "false", { view: detail.view, detailTabs: detail.detailTabs, noteOpen: detail.noteOpen });
  check("detail.height", "detail height exceeds the 50% list cap and stays within the 70vh/76vh reading budget", detail.panel.height > listCap + 1 && detail.panel.height <= heightLimit, { height: detail.panel.height, listCap, heightLimit: Math.round(heightLimit * 100) / 100 });
  check("detail.footer", "the closed decision bar is under 80px so most of the detail viewport stays readable", detail.foot && detail.foot.height < 80, { footerHeight: detail.foot && detail.foot.height, panelHeight: detail.panel.height, scrollHeight: detail.detailScroll && detail.detailScroll.clientHeight });
  check("detail.scroll", "the detail body has its own scrollport and a usable reading area", Boolean(detail.detailScroll) && detail.detailScroll.clientHeight >= 350 && detail.detailScroll.scrollHeight > detail.detailScroll.clientHeight, detail.detailScroll);
  check("detail.gap", "the detail dock keeps its bottom edge above the composer", detail.gapToComposer >= 0 && detail.gapToComposer <= 12 && Math.abs(detail.centerDelta) <= 1, { gap: detail.gapToComposer, centerDelta: detail.centerDelta });
  check("detail.targets", `every visible detail control is at least ${minTarget}px in each direction`, detail.smallTargets.length === 0, detail.smallTargets);
  check("detail.fonts", "labels stay at >=12px and primary copy at >=14px in the detail", detail.fonts.small.length === 0 && detail.fonts.bodySmall.length === 0, detail.fonts);
  check("detail.overflow", "no document, panel or child horizontal overflow in the detail", detail.docOverflow <= 1 && detail.panelOverflow <= 1 && detail.overflowing.length === 0, { docOverflow: detail.docOverflow, panelOverflow: detail.panelOverflow, overflowing: detail.overflowing });

  await page.evaluate("document.querySelector('[data-sam-artifact]').click()");
  await page.waitFor("document.querySelector('[data-sam-artifact-row=\"0\"]') && document.querySelector('[data-sam-artifact-row=\"0\"]').getAttribute('data-sam-artifact-state') === 'opened'", { label: `${name} artifact opened` });
  const artifact = await page.evaluate(`(() => {
    const panel = document.querySelector("[data-sam-panel]");
    const rows = Array.from(panel.querySelectorAll("[data-sam-artifact-row]"));
    const first = rows[0];
    const badge = first ? first.querySelector("[data-sam-artifact-badge]") : null;
    const panelRect = panel.getBoundingClientRect();
    const rowRect = first ? first.getBoundingClientRect() : null;
    const badgeRect = badge ? badge.getBoundingClientRect() : null;
    return {
      states: rows.map((row) => row.getAttribute("data-sam-artifact-state")),
      badgeText: badge ? badge.innerText.trim().replace(/\\s+/g, " ") : null,
      badgeRole: badge ? badge.getAttribute("role") : null,
      badgeFont: badge ? parseFloat(getComputedStyle(badge).fontSize) : null,
      panelTip: panel.querySelectorAll("[data-sam-feedback]").length,
      rowErrors: panel.querySelectorAll("[data-sam-artifact-feedback]").length,
      badgeInsideRow: Boolean(rowRect && badgeRect && badgeRect.left >= rowRect.left - 1 && badgeRect.right <= rowRect.right + 1 && badgeRect.top >= rowRect.top - 1 && badgeRect.bottom <= rowRect.bottom + 1),
      docOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      panelOverflow: panel.scrollWidth - panel.clientWidth,
      harnessErrors: (window.__samHarness && window.__samHarness.errors) || [],
    };
  })()`);
  check("artifact.inline", "opening a preview adds a badge only to its own row, removes the panel tip, and stays inside the row",
    artifact.states[0] === "opened" && artifact.states[1] === "idle" && artifact.badgeRole === "status"
      && Boolean(artifact.badgeText && artifact.badgeText.includes("已打开"))
      && artifact.badgeFont >= 12
      && artifact.panelTip === 0 && artifact.rowErrors === 0 && artifact.badgeInsideRow
      && artifact.docOverflow <= 1 && artifact.panelOverflow <= 1
      && artifact.harnessErrors.length === 0 && page.errors.length === 0,
    artifact);

  await page.evaluate("(() => { const scroller = document.querySelector('[data-sam-detail-scroll]'); scroller.scrollTop = scroller.scrollHeight; })()");
  await sleep(120);
  const scrolled = await facts(page);
  const footBeforeBottom = detail.foot.y + detail.foot.height;
  const footAfterBottom = scrolled.foot.y + scrolled.foot.height;
  check("detail.footerWhileScrolled", "the decision bar stays at the same viewport position after the detail scrolls to its end", Boolean(scrolled.detailScroll) && scrolled.detailScroll.scrollTop > 0 && Math.abs(scrolled.foot.y - detail.foot.y) <= 1 && Math.abs(footAfterBottom - footBeforeBottom) <= 1 && footAfterBottom <= height && scrolled.foot.y >= 0, { scrollTop: scrolled.detailScroll && scrolled.detailScroll.scrollTop, maxScroll: scrolled.detailScroll ? scrolled.detailScroll.scrollHeight - scrolled.detailScroll.clientHeight : null, footerBefore: detail.foot, footerAfter: scrolled.foot, viewportHeight: height });

  await page.evaluate("document.querySelector('.samx-note-toggle').click()");
  await page.waitFor("document.querySelector('.samx-review-form').getAttribute('data-note-open') === 'true'", { label: `${name} optional note opened` });
  await sleep(180);
  const openNote = await facts(page);
  const visibleTextarea = openNote.textareas.find((field) => field.visible);
  check("note.toggle", "the optional-note toggle exposes the textarea and reports aria-expanded", openNote.noteOpen === "true" && openNote.toggle && openNote.toggle.expanded === "true" && Boolean(visibleTextarea), { noteOpen: openNote.noteOpen, toggle: openNote.toggle, textarea: visibleTextarea || null });
  check("note.overflow", "opening the optional note never introduces overflow or undersized controls", openNote.docOverflow <= 1 && openNote.panelOverflow <= 1 && openNote.overflowing.length === 0 && openNote.smallTargets.length === 0, { docOverflow: openNote.docOverflow, panelOverflow: openNote.panelOverflow, smallTargets: openNote.smallTargets });
  check("note.errors", "no console or harness error through the detail and optional-note path", openNote.harnessErrors.length === 0 && page.errors.length === 0, { harness: openNote.harnessErrors, page: page.errors.slice(0, 5) });

  await page.evaluate("document.querySelector('.samx-note-toggle').click()");
  await page.waitFor("document.querySelector('.samx-review-form').getAttribute('data-note-open') === 'false'", { label: `${name} optional note closed` });
  await page.evaluate("document.querySelector('[data-sam-detail-tab=\"evidence\"]').click()");
  await page.waitFor("document.querySelector('[data-sam-detail-panel=\"evidence\"]') !== null", { label: `${name} evidence tab` });
  const evidence = await page.evaluate("(() => ({ view: document.querySelector('[data-sam-panel]').getAttribute('data-view'), text: document.querySelector('[data-sam-detail-panel]').innerText.slice(0, 160) }))()");
  check("tabs.evidence", "the evidence tab switches content without leaving the detail view", evidence.view === "detail" && evidence.text.length > 0, evidence);
  await page.evaluate("document.querySelector('[data-sam-detail-tab=\"records\"]').click()");
  await page.waitFor("document.querySelector('[data-sam-detail-panel=\"records\"]') !== null", { label: `${name} records tab` });
  const records = await page.evaluate("(() => ({ view: document.querySelector('[data-sam-panel]').getAttribute('data-view'), text: document.querySelector('[data-sam-detail-panel]').innerText.slice(0, 160) }))()");
  check("tabs.records", "the records tab switches content without leaving the detail view", records.view === "detail" && records.text.length > 0, records);

  await page.send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 });
  await sleep(200);
  const afterEscape = await page.evaluate("(() => ({ view: document.querySelector('[data-sam-panel]').getAttribute('data-view'), rows: document.querySelectorAll('[data-sam-open]').length, active: String(document.activeElement && document.activeElement.className || '') }))()");
  check("keyboard.escape", "Escape returns from detail to the list", afterEscape.view === "list" && afterEscape.rows === 3, afterEscape);

  const expandedArrow = await page.evaluate("(() => { const path = document.querySelector('[data-sam-panel] [data-sam-panel-collapse] path'); return { d: path && path.getAttribute('d'), expanded: document.querySelector('[data-sam-panel] [data-sam-panel-collapse]').getAttribute('aria-expanded') }; })()");
  check("collapse.arrowExpanded", "the expanded header shows a downward chevron to collapse", expandedArrow.expanded === "true" && expandedArrow.d === "M3.4 6.2L8 10.8l4.6-4.6", expandedArrow);
  await page.evaluate("document.querySelector('[data-sam-panel] [data-sam-panel-collapse]').click()");
  await page.waitFor("document.querySelector('[data-sam-panel]').getAttribute('data-sam-collapsed') === 'true'", { label: `${name} collapsed` });
  const collapsedArrow = await page.evaluate("(() => { const path = document.querySelector('[data-sam-panel] [data-sam-panel-collapse] path'); return { d: path && path.getAttribute('d'), expanded: document.querySelector('[data-sam-panel] [data-sam-panel-collapse]').getAttribute('aria-expanded') }; })()");
  check("collapse.arrowCollapsed", "the collapsed row shows an upward chevron to expand", collapsedArrow.expanded === "false" && collapsedArrow.d === "M3.4 9.8L8 5.2l4.6 4.6", collapsedArrow);
  await page.evaluate("document.querySelector('[data-sam-panel] [data-sam-panel-collapse]').click()");
  await page.waitFor("document.querySelector('[data-sam-panel]').getAttribute('data-sam-collapsed') === 'false'", { label: `${name} expanded again` });

  return {
    name, width, height, stack,
    passed: checks.every((item) => item.ok),
    checks,
  };
}

let serverBase = "";
const args = parseArgsReport();
const chrome = await launchChrome();
const server = await startHarnessServer();
serverBase = server.baseUrl;
const page = await openHarnessPage(chrome, server.baseUrl);
const report = { generatedAt: new Date().toISOString(), harness: "chrome-headless-shell over CDP (dynamic DOM measurement; no screenshot-coordinate assertions)", source: "client.js (served unchanged; React 18.3.1 UMD vendored in tools/vendor/react)", viewports: [] };
let failed = 0;
try {
  for (const viewport of VIEWPORTS) {
    let result;
    try {
      result = await runViewport(page, viewport);
    } catch (error) {
      result = { name: viewport.name, width: viewport.width, height: viewport.height, stack: viewport.stack, passed: false, checks: [{ id: "runtime", label: "layout audit completed without a harness exception", ok: false, evidence: String(error && error.stack ? error.stack : error) }] };
    }
    report.viewports.push(result);
    const passed = result.checks.filter((item) => item.ok).length;
    console.log(`${result.passed ? "PASS" : "FAIL"}  ${String(viewport.width + "x" + viewport.height).padEnd(10)} ${viewport.name.padEnd(11)} ${passed}/${result.checks.length} checks`);
    for (const item of result.checks.filter((entry) => !entry.ok)) {
      console.log(`      ✗ ${item.id}: ${item.label}`);
      console.log(`        ${JSON.stringify(item.evidence)}`);
      failed += 1;
    }
  }
} finally {
  await page.close();
  await server.close();
  await chrome.close();
}
report.passed = failed === 0;
report.summary = { viewports: report.viewports.length, checks: report.viewports.reduce((sum, item) => sum + item.checks.length, 0), failures: failed };
fs.mkdirSync(path.dirname(args.report), { recursive: true });
fs.writeFileSync(args.report, JSON.stringify(report, null, 2) + "\n");
console.log(`${failed === 0 ? "PASS" : "FAIL"}  ${VIEWPORTS.length} viewports · report: ${path.relative(REPO_ROOT, args.report)}`);
process.exitCode = failed === 0 ? 0 : 1;
