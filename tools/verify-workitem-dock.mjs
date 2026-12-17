#!/usr/bin/env node
// Dynamic interaction audit for the Direction-A SAM work-item dock.
//
// Usage: node tools/verify-workitem-dock.mjs [--report docs/ui-workitem-dock-report.json]
//
// Drives the real client.js inside the synthetic host conversation over CDP:
// dock alignment and composer takeover, cold-boot settling, resizing (drag,
// keyboard, clamp, double-click reset, persistence), the collapsed pill,
// detail/reading geometry, light/dark token contrast and the empty -> first
// item transition. Screenshots are never used for layout assertions.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { REPO_ROOT, launchChrome, openHarnessPage, startHarnessServer } from "./ui-cdp.mjs";

const STORAGE_KEY = "superagent-mode:sam-panel-height.v1";
const COLLAPSED_KEY = "superagent-mode:sam-panel-collapsed.v1";
const THEME_ATTR = "data-ds-dark-theme";
const DARK_CLASS = "theme-with-dark-background";
const HOST_PATH = "/harness?lang=zh&variant=host";
const SETTLING_PATH = "/harness?lang=zh&variant=host-settling";
const EMPTY_PATH = "/harness?lang=zh&variant=host-empty";
const ALIGNMENT_VIEWPORTS = [
  { name: "desktop", width: 1440, height: 900 },
  { name: "laptop", width: 1100, height: 900 },
  { name: "sidebar-hidden", width: 1000, height: 800 },
  { name: "breakpoint", width: 760, height: 900 },
  { name: "phone", width: 390, height: 844 },
  { name: "narrow", width: 320, height: 720 },
];
const THEME_TOKENS = [
  "--sam-bg", "--sam-surface", "--sam-ink", "--sam-ink-strong", "--sam-body", "--sam-body-2",
  "--sam-muted", "--sam-accent", "--sam-link", "--sam-icon-muted",
  "--sam-primary", "--sam-on-primary", "--sam-accept", "--sam-on-accept",
  "--sam-review", "--sam-danger", "--sam-rejected", "--sam-working", "--sam-success",
  "--sam-ok-bg", "--sam-ok-ink", "--sam-err-bg", "--sam-err-ink",
  "--sam-button-ink", "--sam-button-border", "--sam-label-strong",
  "--sam-input-bg", "--sam-input-ink", "--sam-input-border", "--sam-hint",
];
// Primary copy and controls; decorative/faint metadata is intentionally excluded
// from this guard, but these pairs must remain readable in both themes.
const THEME_CONTRAST_PAIRS = [
  ["--sam-ink", "--sam-bg"],
  ["--sam-ink-strong", "--sam-bg"],
  ["--sam-body", "--sam-bg"],
  ["--sam-body", "--sam-surface"],
  ["--sam-body-2", "--sam-surface"],
  ["--sam-muted", "--sam-bg"],
  ["--sam-accent", "--sam-bg"],
  ["--sam-link", "--sam-surface"],
  ["--sam-review", "--sam-bg"],
  ["--sam-danger", "--sam-bg"],
  ["--sam-rejected", "--sam-bg"],
  ["--sam-working", "--sam-bg"],
  ["--sam-success", "--sam-bg"],
  ["--sam-primary", "--sam-on-primary"],
  ["--sam-accept", "--sam-on-accept"],
  ["--sam-ok-ink", "--sam-ok-bg"],
  ["--sam-err-ink", "--sam-err-bg"],
  ["--sam-button-ink", "--sam-surface"],
  ["--sam-input-ink", "--sam-input-bg"],
];

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function parseColor(value) {
  const text = String(value || "").trim();
  const hex = text.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (hex) {
    const digits = hex[1].length === 3 ? hex[1].split("").map((part) => part + part).join("") : hex[1];
    return [0, 2, 4].map((offset) => parseInt(digits.slice(offset, offset + 2), 16));
  }
  const rgb = text.match(/^rgba?\(([^)]+)\)$/i);
  if (rgb) {
    const parts = rgb[1].split(/[,\s/]+/).filter(Boolean).map(Number);
    if (parts.length >= 3 && parts.slice(0, 3).every(Number.isFinite)) return parts.slice(0, 3);
  }
  return null;
}
function sameColor(actual, expected) {
  const left = parseColor(actual);
  const right = parseColor(expected);
  return Boolean(left && right && left.every((channel, index) => channel === right[index]));
}
function contrastRatio(foreground, background) {
  const luminance = (color) => {
    const channels = parseColor(color);
    if (!channels) return NaN;
    const linear = channels.map((channel) => {
      const value = channel / 255;
      return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
  };
  const a = luminance(foreground);
  const b = luminance(background);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

function parseArgs(argv) {
  let report = path.join(REPO_ROOT, "docs", "ui-workitem-dock-report.json");
  for (let index = 0; index < argv.length; index += 1) {
    if (argv[index] === "--report") report = path.resolve(argv[index + 1]);
  }
  return { report };
}

async function pointer(page, type, x, y, buttons) {
  return page.send("Input.dispatchMouseEvent", { type, x, y, button: "left", buttons, clickCount: 1, pointerType: "mouse" });
}

async function dragHandle(page, fromY, deltaY) {
  const handle = await page.evaluate("(() => { const r = document.querySelector('[data-sam-resizer]').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()");
  await pointer(page, "mouseMoved", handle.x, handle.y, 0);
  await pointer(page, "mousePressed", handle.x, handle.y, 1);
  for (let step = 1; step <= 8; step += 1) {
    await pointer(page, "mouseMoved", handle.x, handle.y + (deltaY * step) / 8, 1);
    await sleep(12);
  }
  await pointer(page, "mouseReleased", handle.x, handle.y + deltaY, 0);
  await sleep(180);
}

const MEASURE = `(() => {
  const round = (value) => Math.round(value * 100) / 100;
  const rect = (element) => {
    if (!element) return null;
    const r = element.getBoundingClientRect();
    return { x: round(r.x), y: round(r.y), width: round(r.width), height: round(r.height), right: round(r.right), bottom: round(r.bottom) };
  };
  const panel = document.querySelector("[data-sam-panel]");
  const card = document.querySelector("[data-composer-card]");
  const resizer = panel ? panel.querySelector("[data-sam-resizer]") : null;
  const body = panel ? panel.querySelector(".samx-list") : null;
  const head = panel ? panel.querySelector(".samx-head") : null;
  const foot = panel ? panel.querySelector(".samx-foot") : null;
  const detail = panel ? panel.querySelector(".samx-detail") : null;
  const style = panel ? getComputedStyle(panel) : null;
  const cs = (element) => element ? getComputedStyle(element) : null;
  const visibleHeadKids = head ? Array.from(head.children).filter((element) => {
    const b = element.getBoundingClientRect();
    return b.width > 0 && b.height > 0 && getComputedStyle(element).display !== "none";
  }).map((element) => {
    const b = element.getBoundingClientRect();
    return { className: String(element.className).split(" ")[0], centerY: round(b.top + b.height / 2), height: round(b.height) };
  }) : [];
  const panelBox = panel ? panel.getBoundingClientRect() : null;
  const cardBox = card ? card.getBoundingClientRect() : null;
  return {
    present: Boolean(panel),
    view: panel ? panel.getAttribute("data-view") : null,
    collapsed: panel ? panel.classList.contains("is-collapsed") : null,
    className: panel ? panel.className : null,
    panel: rect(panel),
    card: rect(card),
    gapToCard: panelBox && cardBox ? round(cardBox.top - panelBox.bottom) : null,
    overlap: panelBox && cardBox ? round(panelBox.bottom - cardBox.top) : null,
    widthDelta: panelBox && cardBox ? round(panelBox.width - cardBox.width) : null,
    centerDelta: panelBox && cardBox ? round((panelBox.left + panelBox.right - cardBox.left - cardBox.right) / 2) : null,
    marginBottom: style ? style.marginBottom : null,
    maxHeight: style ? style.maxHeight : null,
    cap: style ? style.getPropertyValue("--sam-panel-cap").trim() : null,
    heightVar: panel ? panel.style.getPropertyValue("--sam-panel-height") : null,
    heightStorage: localStorage.getItem(${JSON.stringify(STORAGE_KEY)}),
    collapsedStorage: localStorage.getItem(${JSON.stringify(COLLAPSED_KEY)}),
    bodyDisplay: body ? getComputedStyle(body).display : null,
    head: rect(head),
    headKids: visibleHeadKids,
    headSpread: visibleHeadKids.length ? round(Math.max(...visibleHeadKids.map((item) => item.centerY)) - Math.min(...visibleHeadKids.map((item) => item.centerY))) : null,
    foot: rect(foot),
    detail: rect(detail),
    resizer: resizer ? {
      display: getComputedStyle(resizer).display,
      rect: rect(resizer),
      now: resizer.getAttribute("aria-valuenow"),
      min: resizer.getAttribute("aria-valuemin"),
      max: resizer.getAttribute("aria-valuemax"),
    } : null,
    collapseButton: panel ? (() => {
      const button = panel.querySelector("[data-sam-panel-collapse]");
      return button ? { expanded: button.getAttribute("aria-expanded"), controls: button.getAttribute("aria-controls"), label: button.getAttribute("aria-label") } : null;
    })() : null,
    accordionRows: panel ? panel.querySelectorAll("[data-sam-open]").length : 0,
    errors: (window.__samHarness && window.__samHarness.errors) || [],
  };
})()`;

async function measure(page) {
  return page.evaluate(MEASURE);
}

async function themeFacts(page) {
  return page.evaluate(`(() => {
    const panel = document.querySelector("[data-sam-panel]");
    const styles = panel ? getComputedStyle(panel) : null;
    const tokens = {};
    for (const key of ${JSON.stringify(THEME_TOKENS)}) tokens[key] = styles ? styles.getPropertyValue(key).trim() : "";
    const read = (selector) => {
      const element = selector ? panel && panel.querySelector(selector) : panel;
      if (!element) return null;
      const computed = getComputedStyle(element);
      return {
        background: computed.backgroundColor,
        color: computed.color,
        border: computed.borderTopColor,
        visible: element.getBoundingClientRect().width > 0 && element.getBoundingClientRect().height > 0,
        text: (element.innerText || element.value || "").trim().slice(0, 40),
      };
    };
    return {
      themeAttr: document.body.hasAttribute(${JSON.stringify(THEME_ATTR)}),
      darkClass: document.documentElement.classList.contains(${JSON.stringify(DARK_CLASS)}),
      scheme: styles ? styles.colorScheme : null,
      panel: styles ? { background: styles.backgroundColor, color: styles.color, border: styles.borderTopColor } : null,
      tokens,
      title: read(".samx-detail-title"),
      text: read(".summary-copy"),
      toggle: read(".samx-note-toggle"),
      textarea: read(".samx-review-form textarea"),
      accept: read(".btn-accept"),
      reject: read(".btn-reject"),
      badge: read(".samx-badge"),
      errors: (window.__samHarness && window.__samHarness.errors) || [],
    };
  })()`);
}

function heroFacts(page) {
  return page.evaluate(`(() => {
    const q = (selector) => document.querySelector(selector);
    const round = (value) => Math.round(value * 100) / 100;
    const rect = (element) => {
      if (!element) return null;
      const box = element.getBoundingClientRect();
      return { x: round(box.x), y: round(box.y), width: round(box.width), height: round(box.height), right: round(box.right), bottom: round(box.bottom) };
    };
    const root = q("#sam-root");
    const card = q("[data-composer-card]");
    const stack = q(".composer-stack");
    const panel = q("[data-sam-panel]");
    const list = panel && panel.querySelector(".samx-list");
    const head = panel && panel.querySelector(".samx-head");
    return {
      phase: q(".host-app") ? q(".host-app").getAttribute("data-phase") : null,
      rootChildren: root ? root.childElementCount : null,
      rootDisplay: root ? getComputedStyle(root).display : null,
      root: rect(root),
      stack: rect(stack),
      card: rect(card),
      panel: rect(panel),
      panelCount: document.querySelectorAll("[data-sam-panel]").length,
      panelClass: panel ? panel.className : null,
      flexShrink: panel ? getComputedStyle(panel).flexShrink : null,
      listDisplay: list ? getComputedStyle(list).display : null,
      rows: document.querySelectorAll("[data-sam-open]").length,
      gapToCard: panel && card ? round(card.getBoundingClientRect().top - panel.getBoundingClientRect().bottom) : null,
      overlap: panel && card ? round(panel.getBoundingClientRect().bottom - card.getBoundingClientRect().top) : null,
      widthDelta: panel && card ? round(panel.getBoundingClientRect().width - card.getBoundingClientRect().width) : null,
      centerDelta: panel && card ? round((panel.getBoundingClientRect().left + panel.getBoundingClientRect().right - card.getBoundingClientRect().left - card.getBoundingClientRect().right) / 2) : null,
      bodyDisplay: list ? getComputedStyle(list).display : null,
      headKids: head ? Array.from(head.children).filter((element) => element.getBoundingClientRect().width > 0 && element.getBoundingClientRect().height > 0).length : null,
      storage: localStorage.getItem(${JSON.stringify(COLLAPSED_KEY)}),
      errors: (window.__samHarness && window.__samHarness.errors) || [],
    };
  })()`);
}

function createChecks() {
  const checks = [];
  let failures = 0;
  const check = (id, label, ok, evidence) => {
    const value = typeof evidence === "function" ? evidence() : evidence;
    checks.push({ id, label, ok: Boolean(ok), evidence: value === undefined ? null : value });
    if (!ok) failures += 1;
    return Boolean(ok);
  };
  return { checks, check, failures: () => failures };
}

async function run(page, baseUrl) {
  const { checks, check, failures } = createChecks();
  const record = {};
  const url = `${baseUrl}${HOST_PATH}`;
  const fresh = async () => {
    await page.goto(url);
    await page.evaluate("localStorage.clear()");
    await page.goto(url);
    await sleep(260);
  };

  // 1. Alignment: the dock always equals the composer card width and centre.
  await page.setViewport(1440, 900);
  for (const viewport of ALIGNMENT_VIEWPORTS) {
    await page.setViewport(viewport.width, viewport.height);
    await fresh();
    const facts = await measure(page);
    record[`align.${viewport.name}`] = facts;
    check(`align.${viewport.name}`, `dock matches the composer width and centre at ${viewport.width}px`, facts.present && Math.abs(facts.widthDelta) <= 0.5 && Math.abs(facts.centerDelta) <= 0.5 && facts.gapToCard >= 0, { widthDelta: facts.widthDelta, centerDelta: facts.centerDelta, gapToCard: facts.gapToCard, width: facts.panel && facts.panel.width, cardWidth: facts.card && facts.card.width });
  }
  record.alignment = ALIGNMENT_VIEWPORTS.map((viewport) => record[`align.${viewport.name}`]);
  for (const key of Object.keys(record)) if (key.startsWith("align.") && key !== "alignment") delete record[key];

  // 2. Composer takeover: approval overlay hides the fallback, then releases it.
  await page.setViewport(1440, 900);
  await fresh();
  const takeover = await page.evaluate(`(async () => {
    const frame = () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true))));
    const q = (selector) => document.querySelector(selector);
    const box = (element) => {
      const rect = element.getBoundingClientRect();
      return { x: rect.x, width: rect.width, center: rect.x + rect.width / 2 };
    };
    const facts = () => ({
      panel: box(q("[data-sam-panel]")), card: box(q("[data-composer-card]")),
      fallbackDisplay: q("[data-chain-overlay-fallback]").style.display,
      overlayHidden: q("[data-host-approval]").hidden,
    });
    const before = facts();
    const wrapper = q("[data-chain-overlay-fallback]");
    const overlay = q("[data-host-approval]");
    wrapper.style.display = "none";
    overlay.hidden = false;
    await frame(); await new Promise((resolve) => setTimeout(resolve, 60)); await frame();
    q(".host-input").classList.add("host-input-pending");
    await frame(); await new Promise((resolve) => setTimeout(resolve, 60)); await frame();
    const during = facts();
    overlay.hidden = true;
    wrapper.style.display = "contents";
    await frame(); await new Promise((resolve) => setTimeout(resolve, 80)); await frame();
    const restored = facts();
    document.body.style.setProperty("--host-composer-width", "560px");
    await frame(); await new Promise((resolve) => setTimeout(resolve, 140)); await frame();
    const resized = facts();
    document.body.style.removeProperty("--host-composer-width");
    await frame(); await new Promise((resolve) => setTimeout(resolve, 140)); await frame();
    const final = facts();
    return { before, during, restored, resized, final };
  })()`);
  record.takeover = takeover;
  check("takeover.hidden", "an approval overlay hides the fallback composer and the dock", takeover.during.fallbackDisplay === "none" && takeover.during.overlayHidden === false && takeover.during.panel.width === 0, takeover.during);
  check("takeover.restored.width", "the dock realigns when the composer comes back", takeover.restored.fallbackDisplay === "contents" && Math.abs(takeover.restored.panel.width - takeover.restored.card.width) <= 0.5 && Math.abs(takeover.restored.panel.center - takeover.restored.card.center) <= 0.5, { restored: takeover.restored, card: takeover.restored.card });
  check("takeover.restored.observer", "the reconnected observer tracks a later composer width change", Math.abs(takeover.resized.panel.width - 560) <= 0.5 && Math.abs(takeover.resized.panel.center - takeover.resized.card.center) <= 0.5, takeover.resized);
  check("takeover.final.width", "removing the temporary width restores the baseline alignment", Math.abs(takeover.final.panel.width - takeover.final.card.width) <= 0.5 && Math.abs(takeover.final.panel.center - takeover.final.card.center) <= 0.5, takeover.final);

  // 3. Cold-boot settling: hidden composer seat, then active, then a width change.
  await page.goto(`${baseUrl}${SETTLING_PATH}`);
  const settling = await page.evaluate(`(async () => {
    const frame = () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true))));
    const q = (selector) => document.querySelector(selector);
    const box = (element) => {
      if (!element) return null;
      const rect = element.getBoundingClientRect();
      return { x: rect.x, width: rect.width, center: rect.x + rect.width / 2 };
    };
    const facts = () => {
      const panel = q("[data-sam-panel]");
      const card = q("[data-composer-card]");
      const seat = q("[data-composer-seat]");
      const host = q(".host-app");
      return { phase: host && host.getAttribute("data-phase"), seatVisibility: seat ? getComputedStyle(seat).visibility : null, cardVisibility: card ? getComputedStyle(card).visibility : null, panel: box(panel), card: box(card) };
    };
    for (let i = 0; i < 200 && !(window.__samHarness && window.__samHarness.ready); i += 1) await new Promise((resolve) => setTimeout(resolve, 10));
    await frame(); await new Promise((resolve) => setTimeout(resolve, 180)); await frame();
    const during = facts();
    for (let i = 0; i < 400; i += 1) { if (q(".host-app").getAttribute("data-phase") === "active") break; await new Promise((resolve) => setTimeout(resolve, 15)); }
    await new Promise((resolve) => setTimeout(resolve, 220)); await frame();
    const restored = facts();
    document.body.style.setProperty("--host-composer-width", "560px");
    await new Promise((resolve) => setTimeout(resolve, 180)); await frame();
    const resized = facts();
    document.body.style.removeProperty("--host-composer-width");
    return { during, restored, resized, errors: window.__samHarness.errors || [] };
  })()`);
  record.settling = settling;
  check("settling.hidesCard", "the cold-boot fixture starts with the composer seat hidden", settling.during.phase === "settling" && settling.during.seatVisibility === "hidden" && settling.during.cardVisibility === "hidden" && Boolean(settling.during.panel) && Boolean(settling.during.card), settling.during);
  check("settling.restored.width", "the dock aligns to the composer when settling flips to active", settling.restored.phase === "active" && Math.abs(settling.restored.panel.width - settling.restored.card.width) <= 0.5 && Math.abs(settling.restored.panel.center - settling.restored.card.center) <= 0.5, { restored: settling.restored, card: settling.restored.card });
  check("settling.restored.observer", "the dock keeps tracking composer width changes after cold boot", Math.abs(settling.resized.panel.width - 560) <= 0.5 && Math.abs(settling.resized.panel.center - settling.resized.card.center) <= 0.5, settling.resized);
  check("settling.errors", "no harness error through cold-boot settling", settling.errors.length === 0, settling.errors);

  // 4. Resize: drag, clamp, persist, double-click reset, keyboard steps, detail height.
  await page.setViewport(1440, 900);
  await fresh();
  const baseline = await measure(page);
  record.baseline = baseline;
  check("baseline.dock", "the default list dock is a 250px panel above the composer with a resizer", baseline.present && baseline.panel.height >= 240 && baseline.panel.height <= 260 && baseline.gapToCard === 8 && baseline.resizer && baseline.resizer.display !== "none" && baseline.resizer.now === "250", { height: baseline.panel.height, gapToCard: baseline.gapToCard, resizer: baseline.resizer });
  const resizerTop = baseline.resizer.rect.y + baseline.resizer.rect.height / 2;
  await dragHandle(page, resizerTop, -120);
  const dragged = await measure(page);
  record.drag = dragged;
  check("drag.grow", "dragging the resizer up grows the list dock and writes the height preference", dragged.panel.height > baseline.panel.height + 100 && dragged.panel.height <= Number(dragged.resizer.max) + 0.5 && dragged.heightStorage === String(Math.round(dragged.panel.height)) && dragged.gapToCard >= 0, { before: baseline.panel.height, after: dragged.panel.height, stored: dragged.heightStorage, gap: dragged.gapToCard });
  await page.goto(url); await sleep(350);
  const reloaded = await measure(page);
  record.reload = reloaded;
  check("drag.persist", "a drag-chosen height survives reload", Math.abs(reloaded.panel.height - dragged.panel.height) <= 1 && reloaded.heightStorage === dragged.heightStorage && reloaded.gapToCard >= 0, { height: reloaded.panel.height, stored: reloaded.heightStorage, gap: reloaded.gapToCard });

  await page.evaluate("document.querySelector('[data-sam-open]').click()");
  await page.waitFor("document.querySelector('[data-sam-panel]').getAttribute('data-view') === 'detail'", { label: "detail after drag" });
  await sleep(320);
  const detail = await measure(page);
  record.detail = detail;
  check("detail.geometry", "detail lifts the 50% list cap, hides the resizer and keeps a compact decision footer", detail.view === "detail" && detail.panel.height > parseFloat(detail.cap) + 1 && (!detail.resizer || detail.resizer.display === "none") && detail.foot && detail.foot.height < 80 && Math.abs(detail.centerDelta) <= 0.5 && detail.gapToCard >= 0, { height: detail.panel.height, cap: detail.cap, footer: detail.foot && detail.foot.height, resizer: detail.resizer, gap: detail.gapToCard });
  await page.evaluate("document.querySelector('[data-sam-back]').click()");
  await page.waitFor("document.querySelector('[data-sam-panel]').getAttribute('data-view') === 'list'", { label: "back to list" });
  await sleep(260);
  const back = await measure(page);
  check("drag.restoredFromDetail", "returning from detail restores the drag-chosen list height and visible resizer", Math.abs(back.panel.height - dragged.panel.height) <= 1 && back.heightStorage === dragged.heightStorage && back.resizer && back.resizer.display !== "none", { height: back.panel.height, stored: back.heightStorage });

  const backHandle = back.resizer.rect;
  await dragHandle(page, backHandle.y + backHandle.height / 2, -400);
  const capped = await measure(page);
  check("drag.clampHigh", "dragging above the 50% cap stops at aria-valuemax", Math.abs(capped.panel.height - Number(capped.resizer.max)) <= 0.5 && capped.resizer.now === capped.resizer.max && capped.gapToCard >= 0, { height: capped.panel.height, max: capped.resizer.max, now: capped.resizer.now });
  const cappedHandle = capped.resizer.rect;
  await dragHandle(page, cappedHandle.y + cappedHandle.height / 2, 600);
  const floored = await measure(page);
  check("drag.clampLow", "dragging below the reading floor stops at aria-valuemin without covering the composer", Math.abs(floored.panel.height - Number(floored.resizer.min)) <= 0.5 && floored.resizer.now === floored.resizer.min && floored.gapToCard >= 0, { height: floored.panel.height, min: floored.resizer.min, now: floored.resizer.now, gap: floored.gapToCard });

  await page.evaluate(`(() => { const h = document.querySelector('[data-sam-resizer]'); const r = h.getBoundingClientRect(); const e = new MouseEvent('dblclick', { bubbles: true, cancelable: true, clientX: r.x + r.width / 2, clientY: r.y + r.height / 2 }); h.dispatchEvent(e); })()`);
  await sleep(260);
  const reset = await measure(page);
  check("drag.reset", "double-clicking the resizer clears the manual height back to the automatic list height", Math.abs(reset.panel.height - baseline.panel.height) <= 1 && reset.heightStorage === null && reset.heightVar === "", { height: reset.panel.height, stored: reset.heightStorage, heightVar: reset.heightVar });

  await page.evaluate(`(() => { const h = document.querySelector('[data-sam-resizer]'); h.focus(); h.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true, cancelable: true })); })()`);
  await sleep(220);
  const keyUp = await measure(page);
  check("keyboard.resizeUp", "ArrowUp on the focused resizer grows the dock by a keyboard step", keyUp.panel.height > reset.panel.height + 1 && keyUp.panel.height <= Number(keyUp.resizer.max) && keyUp.heightStorage !== null && keyUp.panel.height < 500, { before: reset.panel.height, after: keyUp.panel.height, stored: keyUp.heightStorage });

  // Collapse: one line, bottom edge held against the composer, body kept mounted.
  await fresh();
  const viaKeyboard = await page.evaluate(`(() => { const h = document.querySelector('[data-sam-resizer]'); h.focus(); h.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true, cancelable: true })); return true; })()`);
  await sleep(200);
  const afterEnd = await measure(page);
  check("keyboard.resizeEnd", "End snaps the resizer to the 50% cap", viaKeyboard && Math.abs(afterEnd.panel.height - Number(afterEnd.resizer.max)) <= 0.5, { height: afterEnd.panel.height, max: afterEnd.resizer.max });

  const collapsedRows = [];
  for (const viewport of ALIGNMENT_VIEWPORTS) {
    await page.setViewport(viewport.width, viewport.height);
    await fresh();
    const before = await measure(page);
    await page.evaluate("document.querySelector('[data-sam-panel-collapse]').click()");
    await sleep(320);
    const after = await measure(page);
    collapsedRows.push({ name: viewport.name, before, after });
    check(`collapse.${viewport.name}`, `collapsing at ${viewport.width}px leaves a one-line pill at the same bottom edge`, after.collapsed && after.panel.height >= 30 && after.panel.height <= 60 && after.headSpread !== null && after.headSpread <= 1.5 && Math.abs(after.panel.bottom - before.panel.bottom) <= 0.5 && Math.abs(after.centerDelta) <= 0.5 && Math.abs(after.widthDelta) <= 0.5, { expandedHeight: before.panel.height, collapsedHeight: after.panel.height, bottomBefore: before.panel.bottom, bottomAfter: after.panel.bottom, headSpread: after.headSpread, bodyDisplay: after.bodyDisplay });
    check(`collapse.${viewport.name}.composer`, "the collapsed pill keeps a non-negative gap to the composer and does not use negative margin", after.gapToCard >= 0 && after.gapToCard <= 12 && after.overlap <= 0 && after.marginBottom === "0px" && after.collapseButton && after.collapseButton.expanded === "false", { gapToCard: after.gapToCard, overlap: after.overlap, marginBottom: after.marginBottom, button: after.collapseButton });
    check(`collapse.${viewport.name}.mounted`, "the collapsed dock keeps its list body mounted but hidden and hides the resizer", after.bodyDisplay === "none" && after.resizer && after.resizer.display === "none" && after.collapsedStorage === "1", { bodyDisplay: after.bodyDisplay, resizerDisplay: after.resizer && after.resizer.display, storage: after.collapsedStorage });
  }
  record.collapse = collapsedRows;
  await page.setViewport(1440, 900);
  await fresh();
  await page.evaluate("document.querySelector('[data-sam-panel-collapse]').click()");
  await sleep(250);
  await page.goto(url); await sleep(350);
  const persistedCollapsed = await measure(page);
  check("collapse.persist", "the collapsed preference survives reload and remains bottom-aligned", persistedCollapsed.collapsed === true && persistedCollapsed.collapsedStorage === "1" && Math.abs(persistedCollapsed.gapToCard - 8) <= 0.5 && persistedCollapsed.panel.height <= 60, { collapsed: persistedCollapsed.collapsed, storage: persistedCollapsed.collapsedStorage, height: persistedCollapsed.panel.height, gap: persistedCollapsed.gapToCard });
  await page.evaluate("document.querySelector('[data-sam-panel-collapse]').click()");
  await page.waitFor("document.querySelector('[data-sam-panel]').getAttribute('data-sam-collapsed') === 'false'", { label: "expanded after persisted collapse" });
  await sleep(250);
  const reopened = await measure(page);
  check("collapse.reopen", "expanding after a persisted collapse restores the automatic list height", reopened.collapsed === false && reopened.bodyDisplay !== "none" && reopened.heightStorage === null && Math.abs(reopened.panel.height - baseline.panel.height) <= 1 && reopened.gapToCard === 8, { height: reopened.panel.height, gap: reopened.gapToCard, storage: reopened.heightStorage, bodyDisplay: reopened.bodyDisplay });
  check("collapse.errors", "no console or harness error after drag, keyboard and collapse interactions", reopened.errors.length === 0 && page.errors.length === 0, { harness: reopened.errors, page: page.errors.slice(0, 5) });

  // 5. Light / dark theme: tokens and primary controls must switch and stay AA.
  await fresh();
  await page.evaluate("document.querySelector('[data-sam-open]').click()");
  await page.waitFor("document.querySelector('[data-sam-panel]').getAttribute('data-view') === 'detail'", { label: "detail for theme" });
  await sleep(240);
  await page.evaluate("document.querySelector('.samx-note-toggle').click()");
  await sleep(250);
  const light = await themeFacts(page);
  await page.evaluate(`document.body.setAttribute(${JSON.stringify(THEME_ATTR)}, ""); document.documentElement.classList.add(${JSON.stringify(DARK_CLASS)})`);
  await sleep(360);
  const dark = await themeFacts(page);
  record.theme = { light, dark };
  const minRatio = (theme) => Math.min(...THEME_CONTRAST_PAIRS.map(([foreground, background]) => contrastRatio(theme.tokens[foreground], theme.tokens[background])));
  const lightRatios = THEME_CONTRAST_PAIRS.map(([foreground, background]) => ({ pair: `${foreground} on ${background}`, ratio: contrastRatio(light.tokens[foreground], light.tokens[background]) }));
  const darkRatios = THEME_CONTRAST_PAIRS.map(([foreground, background]) => ({ pair: `${foreground} on ${background}`, ratio: contrastRatio(dark.tokens[foreground], dark.tokens[background]) }));
  check("theme.light.contrast", "every light-theme primary token pair meets WCAG AA (4.5:1)", lightRatios.every((item) => item.ratio >= 4.5), { min: minRatio(light), failing: lightRatios.filter((item) => item.ratio < 4.5) });
  check("theme.dark.contrast", "every dark-theme primary token pair meets WCAG AA (4.5:1)", darkRatios.every((item) => item.ratio >= 4.5), { min: minRatio(dark), failing: darkRatios.filter((item) => item.ratio < 4.5) });
  check("theme.light", "the light theme has a light colour scheme and palette", light.themeAttr === false && light.scheme === "light" && sameColor(light.panel.background, light.tokens["--sam-bg"]) && sameColor(light.title.color, light.tokens["--sam-ink-strong"]) && sameColor(light.toggle.color, light.tokens["--sam-link"]), { scheme: light.scheme, panel: light.panel, title: light.title && light.title.color, toggle: light.toggle && light.toggle.color });
  check("theme.dark", "the dark theme switches the scheme, panel, title and note toggle to dark tokens", dark.themeAttr === true && dark.darkClass === true && dark.scheme === "dark" && sameColor(dark.panel.background, dark.tokens["--sam-bg"]) && sameColor(dark.title.color, dark.tokens["--sam-ink-strong"]) && sameColor(dark.toggle.color, dark.tokens["--sam-link"]) && !sameColor(light.panel.background, dark.panel.background) && !sameColor(light.title.color, dark.title.color), { scheme: dark.scheme, panel: dark.panel, title: dark.title && dark.title.color, toggle: dark.toggle && dark.toggle.color });
  check("theme.dark.form", "the optional-note textarea and accept/reject buttons switch to readable dark controls", dark.textarea && dark.textarea.visible && dark.textarea.background !== light.textarea.background && dark.textarea.color !== light.textarea.color && dark.accept && dark.accept.background !== light.accept.background && dark.reject && dark.reject.color !== light.reject.color, { textarea: dark.textarea && { background: dark.textarea.background, color: dark.textarea.color }, accept: dark.accept && { background: dark.accept.background, color: dark.accept.color }, reject: dark.reject && { color: dark.reject.color } });
  check("theme.errors", "no harness error while switching themes with the optional note open", light.errors.length === 0 && dark.errors.length === 0, { light: light.errors, dark: dark.errors });
  await page.evaluate(`document.body.removeAttribute(${JSON.stringify(THEME_ATTR)}); document.documentElement.classList.remove(${JSON.stringify(DARK_CLASS)})`);

  // 6. Empty hero -> first item -> collapse -> persisted collapse -> reopen.
  await page.setViewport(1280, 900);
  const emptyUrl = `${baseUrl}${EMPTY_PATH}`;
  await page.goto(emptyUrl);
  await page.evaluate("localStorage.clear()");
  await page.goto(emptyUrl);
  await sleep(280);
  const heroEmpty = await heroFacts(page);
  record.empty = { heroEmpty };
  check("empty.hero.noDock", "zero work items remove the dock and reserve no slot above the composer", heroEmpty.phase === "hero" && heroEmpty.panelCount === 0 && heroEmpty.rows === 0 && heroEmpty.rootChildren === 0 && heroEmpty.rootDisplay === "none" && heroEmpty.root.height === 0 && Math.abs(heroEmpty.stack.height - heroEmpty.card.height) <= 0.5 && heroEmpty.errors.length === 0, heroEmpty);

  await page.evaluate("window.__samHarness.setItems([window.__samHarness.transitionItem])");
  await page.waitFor("document.querySelectorAll('[data-sam-panel]').length === 1", { label: "panel after first item" });
  await sleep(300);
  const heroFirst = await heroFacts(page);
  record.empty.heroFirst = heroFirst;
  check("empty.hero.firstItem.restores", "the first item restores a full dock without moving the composer", heroFirst.panelCount === 1 && heroFirst.rows === 1 && heroFirst.rootChildren === 1 && heroFirst.panel.height > 42 && heroFirst.bodyDisplay !== "none" && Math.abs(heroFirst.card.y - heroEmpty.card.y) <= 0.5 && heroFirst.gapToCard >= 7.5 && Math.abs(heroFirst.widthDelta) <= 0.5 && Math.abs(heroFirst.centerDelta) <= 0.5 && heroFirst.overlap <= 0 && heroFirst.errors.length === 0, { emptyCardY: heroEmpty.card.y, ...heroFirst });

  await page.evaluate("document.querySelector('[data-sam-panel-collapse]').click()");
  await sleep(320);
  const heroCollapsed = await heroFacts(page);
  record.empty.heroCollapsed = heroCollapsed;
  check("empty.hero.collapsed", "collapsing the first-item dock yields a full 42px pill at the expanded bottom edge", heroCollapsed.panelCount === 1 && String(heroCollapsed.panelClass).includes("is-collapsed") && Math.abs(heroCollapsed.panel.height - 42) <= 0.5 && Math.abs(heroCollapsed.panel.bottom - heroFirst.panel.bottom) <= 0.5 && heroCollapsed.bodyDisplay === "none" && Math.abs(heroCollapsed.gapToCard - 8) <= 0.5 && heroCollapsed.overlap <= 0 && heroCollapsed.errors.length === 0, { firstBottom: heroFirst.panel.bottom, ...heroCollapsed });

  await page.evaluate(`localStorage.setItem(${JSON.stringify(COLLAPSED_KEY)}, "1")`);
  await page.goto(emptyUrl); await sleep(280);
  const heroEmptyPref = await heroFacts(page);
  await page.evaluate("window.__samHarness.setItems([window.__samHarness.transitionItem])");
  await page.waitFor("document.querySelectorAll('[data-sam-panel]').length === 1", { label: "pref-collapsed panel after first item" });
  await sleep(300);
  const heroRestoredCollapsed = await heroFacts(page);
  record.empty.heroRestoredCollapsed = heroRestoredCollapsed;
  check("empty.hero.collapsedPref", "a persisted collapse preference still yields a full 42px pill when the first item arrives", heroEmptyPref.phase === "hero" && heroEmptyPref.panelCount === 0 && heroEmptyPref.rootChildren === 0 && heroEmptyPref.rootDisplay === "none" && Math.abs(heroEmptyPref.card.y - heroEmpty.card.y) <= 0.5 && heroRestoredCollapsed.panelCount === 1 && String(heroRestoredCollapsed.panelClass).includes("is-collapsed") && Math.abs(heroRestoredCollapsed.panel.height - 42) <= 0.5 && Math.abs(heroRestoredCollapsed.panel.bottom - heroFirst.panel.bottom) <= 0.5 && heroRestoredCollapsed.bodyDisplay === "none" && Math.abs(heroRestoredCollapsed.card.y - heroEmpty.card.y) <= 0.5 && heroRestoredCollapsed.overlap <= 0 && heroRestoredCollapsed.errors.length === 0, { emptyPref: heroEmptyPref, firstCollapsed: heroRestoredCollapsed });

  await page.evaluate("document.querySelector('[data-sam-panel-collapse]').click()");
  await sleep(300);
  const heroReopened = await heroFacts(page);
  record.empty.heroReopened = heroReopened;
  check("empty.hero.reopen", "expanding after the persisted-collapse restore returns to the automatic full height", heroReopened.panel && Math.abs(heroReopened.panel.height - heroFirst.panel.height) <= 1 && heroReopened.bodyDisplay !== "none" && heroReopened.storage === null && heroReopened.overlap <= 0 && heroReopened.errors.length === 0, { expectedHeight: heroFirst.panel.height, ...heroReopened });
  await page.evaluate("localStorage.removeItem('superagent-mode:sam-panel-collapsed.v1')");

  // 7. Rework: a rejection only records the verdict, the separate rework action
  // stays disabled for an empty note, sends only the id, and replaces itself
  // with a two-way link once the host projection contains the child item.
  await page.goto(url);
  await page.evaluate("localStorage.clear()");
  await page.goto(url);
  await sleep(260);
  const reworkAt = "2026-12-15T16:06:00.000Z";
  const reworkBase = {
    id: "WI-REWORK-1",
    title: "走查夹具：按意见返工",
    status: "done",
    assignee: "lead",
    revision: 3,
    updatedAt: "2026-12-15T16:05:00.000Z",
    cwd: "/work/demo",
    sessionId: "session-synthetic-a",
    verification: { state: "rejected", checkedAt: reworkAt },
    acceptance: {
      verdict: "rejected",
      byType: "user",
      by: "local-user",
      basedOnRevision: 3,
      note: "请先补充引用与校验说明。",
      at: reworkAt,
      commandId: "cmd-review-rework",
    },
    result: {
      summary: "初版已完成，待按意见补充。",
      artifacts: [],
      checks: [],
      limitations: [],
      references: [],
    },
  };
  const reworkBlank = {
    ...reworkBase,
    acceptance: { ...reworkBase.acceptance, note: "", commandId: "cmd-review-rework-blank" },
  };
  await page.evaluate(`window.__samHarness.setItems(${JSON.stringify([reworkBlank])})`);
  await sleep(220);
  await page.evaluate(`document.querySelector('[data-sam-open="WI-REWORK-1"]').click()`);
  await page.waitFor("document.querySelectorAll('[data-sam-rework-action]').length === 1", { label: "rework action for empty-note rejection" });
  await sleep(220);
  const reworkEmpty = await page.evaluate(`(() => {
    const button = document.querySelector('[data-sam-rework="WI-REWORK-1"]');
    const action = document.querySelector('[data-sam-rework-action]');
    return {
      exists: Boolean(button),
      disabled: button ? button.disabled : null,
      label: button ? button.textContent.trim() : null,
      help: action ? action.textContent.replace(/\\s+/g, " ").trim() : null,
      panelText: (document.querySelector('[data-sam-panel]') || {}).textContent || "",
    };
  })()`);
  record.reworkEmpty = reworkEmpty;
  check("rework.emptyNote.disabled", "a rejection without a note explains why rework is disabled and keeps the action disabled", reworkEmpty.exists && reworkEmpty.disabled === true && reworkEmpty.label === "让 AI 按意见修改" && reworkEmpty.help.includes("没有填写修改意见") && reworkEmpty.panelText.includes("验收未通过"), reworkEmpty);

  const reworkReady = {
    ...reworkBase,
    acceptance: { ...reworkBase.acceptance, commandId: "cmd-review-rework" },
  };
  await page.evaluate(`window.__samHarness.setItems(${JSON.stringify([reworkReady])})`);
  await sleep(220);
  const reworkLayout = await page.evaluate(`(() => {
    const button = document.querySelector('[data-sam-rework="WI-REWORK-1"]');
    const action = document.querySelector('[data-sam-rework-action]');
    const panel = document.querySelector('[data-sam-panel]');
    const br = button ? button.getBoundingClientRect() : null;
    const pr = panel ? panel.getBoundingClientRect() : null;
    return {
      exists: Boolean(button),
      disabled: button ? button.disabled : null,
      label: button ? button.textContent.trim() : null,
      help: action ? action.textContent.replace(/\\s+/g, " ").trim() : null,
      pageOverflow: document.documentElement.scrollWidth - window.innerWidth,
      panelOverflow: panel ? panel.scrollWidth - panel.clientWidth : null,
      buttonWidth: br ? br.width : null,
      buttonHeight: br ? br.height : null,
      insideHorizontally: Boolean(br && pr && br.left >= pr.left - 0.5 && br.right <= pr.right + 0.5),
    };
  })()`);
  record.reworkLayout = reworkLayout;
  check("rework.ready.action", "a rejected item with a note shows an enabled, in-panel rework action with a usable hit target", reworkLayout.exists && reworkLayout.disabled === false && reworkLayout.label === "让 AI 按意见修改" && reworkLayout.help.includes("不会改动原验收记录") && reworkLayout.pageOverflow <= 0 && reworkLayout.panelOverflow <= 0 && reworkLayout.insideHorizontally && reworkLayout.buttonWidth >= 120 && reworkLayout.buttonHeight >= 32, reworkLayout);

  await page.evaluate(`window.__samHarness.setItems(${JSON.stringify([reworkReady])})`);
  await page.evaluate(`document.querySelector('[data-sam-rework="WI-REWORK-1"]').click()`);
  await sleep(160);
  const reworkBusy = await page.evaluate(`(() => {
    const button = document.querySelector('[data-sam-rework="WI-REWORK-1"]');
    const calls = window.__samHarness.clicks.filter((entry) => entry.type === "rework");
    return {
      label: button ? button.textContent.trim() : null,
      disabled: button ? button.disabled : null,
      calls: calls.map((entry) => ({ type: entry.type, payload: entry.payload })),
    };
  })()`);
  record.reworkBusy = reworkBusy;
  check("rework.request.busy", "clicking rework sends only the item id and shows a disabled busy state while waiting", reworkBusy.calls.length === 1 && JSON.stringify(reworkBusy.calls[0].payload) === JSON.stringify({ id: "WI-REWORK-1" }) && reworkBusy.label === "正在创建返工单…" && reworkBusy.disabled === true, reworkBusy);

  await page.evaluate(`window.__samHarness.resolveRework(${JSON.stringify({ ok: true, commandId: "cmd-ui-rework", text: "已创建关联返工单 WI-REWORK-2（原单 WI-REWORK-1）。命令 cmd-ui-rework。" })})`);
  await sleep(220);
  const reworkSubmitted = await page.evaluate(`(() => {
    const button = document.querySelector('[data-sam-rework="WI-REWORK-1"]');
    const feedback = document.querySelector('[data-sam-feedback]');
    return {
      label: button ? button.textContent.trim() : null,
      disabled: button ? button.disabled : null,
      feedback: feedback ? feedback.textContent.replace(/\\s+/g, " ").trim() : null,
      actionStillVisible: Boolean(document.querySelector('[data-sam-rework-action]')),
    };
  })()`);
  record.reworkSubmitted = reworkSubmitted;
  check("rework.request.submitted", "after the command succeeds the button waits for the linked item projection and shows the host receipt", reworkSubmitted.label === "已提交，等待关联单…" && reworkSubmitted.disabled === true && Boolean(reworkSubmitted.feedback && reworkSubmitted.feedback.includes("已创建关联返工单 WI-REWORK-2")) && reworkSubmitted.actionStillVisible === true, reworkSubmitted);

  const reworkChild = {
    id: "WI-REWORK-2",
    title: "返工：按意见返工",
    request: "返工自 WI-REWORK-1。验收不通过意见：请先补充引用与校验说明。",
    kind: "rework",
    sessionId: "session-synthetic-a",
    source: "user",
    status: "open",
    assignee: "lead",
    progress: [{ at: reworkAt, note: "由人工验收不通过发起返工" }],
    result: null,
    createdAt: reworkAt,
    updatedAt: reworkAt,
    revision: 1,
    reworkOf: {
      id: "WI-REWORK-1",
      revision: 3,
      acceptanceAt: reworkAt,
      acceptanceCommandId: "cmd-review-rework",
      note: "请先补充引用与校验说明。",
    },
  };
  const reworkLinked = { ...reworkReady, reworkIds: ["WI-REWORK-2"], updatedAt: reworkAt };
  await page.evaluate(`window.__samHarness.setItems(${JSON.stringify([reworkLinked, reworkChild])})`);
  await sleep(260);
  const reworkSource = await page.evaluate(`(() => {
    const link = document.querySelector('[data-sam-rework-link="WI-REWORK-2"]');
    const relation = document.querySelector('[data-sam-rework-relations]');
    return {
      linkExists: Boolean(link),
      linkText: link ? link.textContent.replace(/\\s+/g, " ").trim() : null,
      relationText: relation ? relation.textContent.replace(/\\s+/g, " ").trim() : null,
      actionStillVisible: Boolean(document.querySelector('[data-sam-rework-action]')),
      text: (document.querySelector('[data-sam-panel]') || {}).textContent || "",
    };
  })()`);
  record.reworkSource = reworkSource;
  check("rework.source.linked", "receiving the child projection replaces the action with a linked-rework history pointing at the new item", reworkSource.linkExists && reworkSource.linkText.includes("查看返工单 WI-REWORK-2") && reworkSource.relationText.includes("关联返工 · 1") && reworkSource.actionStillVisible === false && reworkSource.text.includes("请先补充引用与校验说明") && reworkSource.text.includes("验收未通过"), reworkSource);

  await page.evaluate(`document.querySelector('[data-sam-rework-link="WI-REWORK-2"]').click()`);
  await sleep(260);
  const reworkChildView = await page.evaluate(`(() => {
    const sourceLink = document.querySelector('[data-sam-rework-source-open="WI-REWORK-1"]');
    const relation = document.querySelector('[data-sam-rework-relations]');
    const panel = document.querySelector('[data-sam-panel]');
    return {
      sourceLinkExists: Boolean(sourceLink),
      sourceLinkText: sourceLink ? sourceLink.textContent.replace(/\\s+/g, " ").trim() : null,
      relationText: relation ? relation.textContent.replace(/\\s+/g, " ").trim() : null,
      actionVisible: Boolean(document.querySelector('[data-sam-rework-action]')),
      panelText: panel ? panel.textContent : "",
      pageOverflow: document.documentElement.scrollWidth - window.innerWidth,
    };
  })()`);
  record.reworkChildView = reworkChildView;
  check("rework.child.backlink", "the rework item links back to its source and quotes the recorded rejection note without offering another rework action", reworkChildView.sourceLinkExists && reworkChildView.sourceLinkText.includes("查看原单 WI-REWORK-1") && reworkChildView.relationText.includes("原单") && reworkChildView.relationText.includes("请先补充引用与校验说明") && reworkChildView.actionVisible === false && reworkChildView.panelText.includes("返工：按意见返工") && reworkChildView.pageOverflow <= 0, reworkChildView);

  await page.evaluate(`document.querySelector('[data-sam-rework-source-open="WI-REWORK-1"]').click()`);
  await sleep(240);
  const reworkReturn = await page.evaluate(`(() => ({
    backToSource: Boolean(document.querySelector('[data-sam-rework-link="WI-REWORK-2"]')),
    actionVisible: Boolean(document.querySelector('[data-sam-rework-action]')),
  }))()`);
  record.reworkReturn = reworkReturn;
  check("rework.source.return", "opening the source link from the rework item returns to the source with the existing rework link intact", reworkReturn.backToSource === true && reworkReturn.actionVisible === false, reworkReturn);

  const final = await measure(page);
  check("errors.final", "no console or harness error after all interactions", final.errors.length === 0 && page.errors.length === 0, { harness: final.errors, page: page.errors.slice(0, 5) });

  return { checks, record, failed: failures() };
}

const args = parseArgs(process.argv.slice(2));
const chrome = await launchChrome();
const server = await startHarnessServer();
const page = await openHarnessPage(chrome, server.baseUrl);
let result;
try {
  result = await run(page, server.baseUrl);
} catch (error) {
  result = { checks: [{ id: "runtime", label: "dock audit completed without a harness exception", ok: false, evidence: String(error && error.stack ? error.stack : error) }], record: {}, failed: 1 };
} finally {
  await page.close();
  await server.close();
  await chrome.close();
}
for (const item of result.checks) {
  if (item.ok) console.log(`PASS  ${item.id}`);
  else {
    console.log(`FAIL  ${item.id}: ${item.label}`);
    console.log(`      ${JSON.stringify(item.evidence)}`);
  }
}
const report = {
  generatedAt: new Date().toISOString(),
  harness: "chrome-headless-shell over CDP with real pointer events and dynamic DOM measurement (no screenshot-coordinate assertions)",
  source: "client.js (served unchanged; synthetic host harness with composer-card and conversation-scroll geometry)",
  storageKey: STORAGE_KEY,
  collapsedStorageKey: COLLAPSED_KEY,
  passed: result.failed === 0,
  summary: { checks: result.checks.length, failures: result.failed },
  checks: result.checks,
  record: result.record,
};
fs.mkdirSync(path.dirname(args.report), { recursive: true });
fs.writeFileSync(args.report, JSON.stringify(report, null, 2) + "\n");
console.log(`${result.failed === 0 ? "PASS" : "FAIL"}  dock interaction audit · ${result.checks.length - result.failed}/${result.checks.length} checks · report: ${path.relative(REPO_ROOT, args.report)}`);
process.exitCode = result.failed === 0 ? 0 : 1;
