#!/usr/bin/env node
// Dynamic interaction audit for the SAM work-item dock.
//
// Usage: node tools/verify-workitem-dock.mjs [--report docs/ui-workitem-dock-report.json]
//
// Drives the real client.js inside a synthetic host conversation over CDP.
// It checks the four dock improvements from WI-308 plus the requested
// expand-without-moving-top behaviour:
//   1. archived record rows are 34px tall and the legacy notice is detail-only
//   2. the dock shares the composer card's width and centre at every width
//   3. a drag-chosen height survives reload, clamps at 50% of the scroller
//   4. the working status icon spins by default (reduced-motion disables it)
//   5. expanding a row keeps the panel top fixed and scrolls its own body
//   6. light/dark tokens apply to the panel, expanded detail and acceptance form
//   7. the dock collapses to a one-line pill floating on the composer top edge

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  REPO_ROOT,
  launchChrome,
  openHarnessPage,
  startHarnessServer,
} from "./ui-cdp.mjs";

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
  "--sam-input-bg", "--sam-input-ink", "--sam-input-border",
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
  const first = luminance(foreground);
  const second = luminance(background);
  return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05);
}

function parseArgs(argv) {
  let report = path.join(REPO_ROOT, "docs", "ui-workitem-dock-report.json");
  for (let index = 0; index < argv.length; index += 1) {
    if (argv[index] === "--report") report = path.resolve(argv[index + 1]);
  }
  return { report };
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const raf2 = (page) => page.evaluate("new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(true))))");
const cleanErrors = (page, facts) => [...new Set([...(page.errors || []), ...((facts && facts.harnessErrors) || [])])];

function measure(page) {
  return page.evaluate(`(() => {
    const q = (selector) => document.querySelector(selector);
    const rect = (element) => {
      if (!element) return null;
      const box = element.getBoundingClientRect();
      return { x: box.x, y: box.y, width: box.width, height: box.height, right: box.right, bottom: box.bottom };
    };
    const panel = q("[data-sam-panel]");
    const body = q(".sam-body");
    const scroller = q("[data-conversation-scroll]");
    const card = q("[data-composer-card]");
    const handle = q("[data-sam-panel-resize]");
    const rows = Array.from(document.querySelectorAll("[data-sam-workitem]"));
    return {
      present: Boolean(panel && body && scroller && card && handle),
      panel: rect(panel),
      body: rect(body),
      scroller: rect(scroller),
      card: rect(card),
      handleRect: rect(handle),
      handle: handle ? {
        now: handle.getAttribute("aria-valuenow"),
        max: handle.getAttribute("aria-valuemax"),
        min: handle.getAttribute("aria-valuemin"),
        expanded: handle.getAttribute("aria-expanded"),
      } : null,
      bodyScroll: body ? {
        scrollHeight: body.scrollHeight,
        clientHeight: body.clientHeight,
        scrollTop: body.scrollTop,
        overflowY: getComputedStyle(body).overflowY,
      } : null,
      heightVar: panel ? panel.style.getPropertyValue("--sam-panel-height") : null,
      capVar: panel ? panel.style.getPropertyValue("--sam-panel-cap") : null,
      storage: localStorage.getItem(${JSON.stringify(STORAGE_KEY)}),
      style: panel ? panel.getAttribute("style") : null,
      counts: {
        rows: rows.length,
        visibleRows: rows.filter((row) => row.checkVisibility()).length,
        statusIcons: rows.filter((row) => row.querySelector(".status-mark svg")).length,
      },
      harnessErrors: (window.__samHarness && window.__samHarness.errors) || [],
    };
  })()`);
}

async function themeFacts(page) {
  await sleep(300);
  await raf2(page);
  return page.evaluate(`(() => {
    const panel = document.querySelector("[data-sam-panel]");
    const styles = panel ? getComputedStyle(panel) : null;
    const tokens = {};
    for (const key of ${JSON.stringify(THEME_TOKENS)}) {
      tokens[key] = styles ? styles.getPropertyValue(key).trim() : "";
    }
    const read = (selector) => {
      const element = panel && panel.querySelector(selector);
      if (!element) return null;
      const computed = getComputedStyle(element);
      return {
        background: computed.backgroundColor,
        color: computed.color,
        border: computed.borderTopColor,
        visible: element.checkVisibility() && element.getBoundingClientRect().width > 0,
        text: (element.innerText || element.value || "").trim().slice(0, 48),
      };
    };
    return {
      themeAttr: document.body.hasAttribute(${JSON.stringify(THEME_ATTR)}),
      darkClass: document.documentElement.classList.contains(${JSON.stringify(DARK_CLASS)}),
      scheme: styles ? styles.colorScheme : null,
      panel: styles ? { background: styles.backgroundColor, color: styles.color, border: styles.borderTopColor, shadow: styles.boxShadow } : null,
      tokens,
      title: read(".sam-title"),
      collapseButton: read("[data-sam-panel-collapse]"),
      summary: read(".summary-copy"),
      primary: read("button.primary"),
      formLabel: read(".review-form label"),
      textarea: read(".review-form textarea"),
      accept: read(".btn-accept"),
      reject: read(".btn-reject"),
      counts: panel ? Array.from(panel.querySelectorAll(".sam-count")).map((element) => ({
        text: element.innerText.trim(),
        color: getComputedStyle(element).color,
      })) : [],
    };
  })()`);
}

async function compactFacts(page) {
  await raf2(page);
  return page.evaluate(`(() => {
    const rect = (element) => {
      if (!element) return null;
      const box = element.getBoundingClientRect();
      return { x: box.x, y: box.y, width: box.width, height: box.height, right: box.right, bottom: box.bottom };
    };
    const panel = document.querySelector("[data-sam-panel]");
    const head = panel && panel.querySelector(".sam-head");
    const card = document.querySelector("[data-composer-card]");
    const button = panel && panel.querySelector("[data-sam-panel-collapse]");
    const body = panel && panel.querySelector(".sam-body");
    const resizer = panel && panel.querySelector("[data-sam-panel-resize]");
    const feedback = panel && panel.querySelector(".sam-feedback");
    const display = (element) => element ? getComputedStyle(element).display : null;
    const children = head
      ? Array.from(head.children).filter((element) => {
        const box = element.getBoundingClientRect();
        return box.width > 0 && box.height > 0 && getComputedStyle(element).display !== "none";
      }).map((element) => {
        const box = element.getBoundingClientRect();
        return { className: element.className, centerY: box.top + box.height / 2, width: box.width, height: box.height };
      })
      : [];
    return {
      present: Boolean(panel && head && card && button),
      collapsed: Boolean(panel && panel.classList.contains("is-collapsed")),
      className: panel ? panel.className : null,
      panel: rect(panel),
      head: rect(head),
      card: rect(card),
      overlap: panel && card ? panel.getBoundingClientRect().bottom - card.getBoundingClientRect().top : null,
      children,
      headScroll: head ? { scrollWidth: head.scrollWidth, clientWidth: head.clientWidth, scrollHeight: head.scrollHeight, clientHeight: head.clientHeight } : null,
      panelScroll: panel ? { scrollWidth: panel.scrollWidth, clientWidth: panel.clientWidth, scrollHeight: panel.scrollHeight, clientHeight: panel.clientHeight } : null,
      bodyDisplay: display(body),
      resizerDisplay: display(resizer),
      feedbackDisplay: display(feedback),
      countsDisplay: display(head && head.querySelector(".sam-counts")),
      aria: button ? { label: button.getAttribute("aria-label"), expanded: button.getAttribute("aria-expanded"), controls: button.getAttribute("aria-controls") } : null,
      storage: localStorage.getItem(${JSON.stringify(COLLAPSED_KEY)}),
      heightVar: panel ? panel.style.getPropertyValue("--sam-panel-height") : null,
      expandedRows: Array.from(document.querySelectorAll("[data-sam-workitem]")).filter((row) => {
        const toggle = row.querySelector("[data-sam-toggle]");
        return toggle && toggle.getAttribute("aria-expanded") === "true" && Boolean(row.querySelector(".detail"));
      }).length,
    };
  })()`);
}


// WI-314 hero-phase geometry. The empty hero must not reserve the dock's slot;
// the first item must restore the dock in place, including from the persisted
// collapsed preference (the state in which the old empty panel was squeezed).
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
    const body = panel && panel.querySelector(".sam-body");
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
      panelFlexShrink: panel ? getComputedStyle(panel).flexShrink : null,
      panelFlex: panel ? getComputedStyle(panel).flex : null,
      bodyDisplay: body ? getComputedStyle(body).display : null,
      rows: document.querySelectorAll("[data-sam-workitem]").length,
      gapToCard: panel && card ? round(card.getBoundingClientRect().top - panel.getBoundingClientRect().bottom) : null,
      overlap: panel && card ? round(panel.getBoundingClientRect().bottom - card.getBoundingClientRect().top) : null,
      storage: localStorage.getItem(${JSON.stringify(COLLAPSED_KEY)}),
      errors: (window.__samHarness && window.__samHarness.errors) || [],
    };
  })()`);
}

async function pointers(page, type, x, y, buttons) {
  return page.send("Input.dispatchMouseEvent", {
    type, x, y, button: "left", buttons, clickCount: 1, pointerType: "mouse",
  });
}

async function dragHandleTo(page, fromY, toY) {
  const before = await measure(page);
  const x = before.handleRect.x + before.handleRect.width / 2;
  await pointers(page, "mouseMoved", x, fromY, 0);
  await pointers(page, "mousePressed", x, fromY, 1);
  for (let step = 1; step <= 8; step += 1) {
    await pointers(page, "mouseMoved", x, fromY + ((toY - fromY) * step) / 8, 1);
    await sleep(12);
  }
  await pointers(page, "mouseReleased", x, toY, 0);
  await raf2(page);
  await sleep(120);
  return measure(page);
}

async function audit(page, baseUrl) {
  const checks = [];
  const check = (id, label, ok, evidence) => {
    checks.push({ id, label, ok: Boolean(ok), evidence });
  };
  const record = { alignment: [], takeover: null, settling: null, baseline: null, animation: null, expanded: null, drag: null, archive: null, theme: null, compact: [], emptyTransition: null };
  const url = `${baseUrl}${HOST_PATH}`;

  // -----------------------------------------------------------------------
  // Render sanity and width alignment. The alignment sweep also proves the
  // dock is actually mounted by the real host harness at each width.
  // -----------------------------------------------------------------------
  for (const viewport of ALIGNMENT_VIEWPORTS) {
    await page.setViewport(viewport.width, viewport.height);
    await page.goto(url);
    await raf2(page);
    const facts = await measure(page);
    const panel = facts.panel;
    const card = facts.card;
    const widthDelta = panel && card ? Math.abs(panel.width - card.width) : null;
    const centerDelta = panel && card
      ? Math.abs((panel.x + panel.width / 2) - (card.x + card.width / 2))
      : null;
    record.alignment.push({
      ...viewport,
      panelWidth: panel && panel.width,
      cardWidth: card && card.width,
      panelX: panel && panel.x,
      cardX: card && card.x,
      widthDelta,
      centerDelta,
    });
    check(
      `align.${viewport.name}.width`,
      `dock width equals the composer card at ${viewport.width}px`,
      Boolean(panel && card && panel.width > 0 && widthDelta <= 0.5),
      { width: panel && panel.width, cardWidth: card && card.width, delta: widthDelta },
    );
    check(
      `align.${viewport.name}.center`,
      `dock centre equals the composer card centre at ${viewport.width}px`,
      Boolean(panel && card && centerDelta <= 0.5),
      { center: panel && panel.x + panel.width / 2, cardCenter: card && card.x + card.width / 2, delta: centerDelta },
    );
  }

  await page.setViewport(1280, 900);
  await page.goto(url);
  await page.evaluate(`localStorage.removeItem(${JSON.stringify(STORAGE_KEY)})`);
  await page.goto(url);
  await raf2(page);

  // -----------------------------------------------------------------------
  // Composer takeover regression. The host keeps the fallback composer mounted
  // but hides its whole chain wrapper with inline display:none while an
  // approval prompt is waiting; the fallback card becomes invisible and the
  // geometry observer drops its reference. When the prompt resolves, the
  // wrapper's style is the only mutation outside the old .composerStack
  // scope. The panel must reacquire the card, reconnect its ResizeObserver
  // and keep tracking later card width changes.
  // -----------------------------------------------------------------------
  const takeover = await page.evaluate(`(async () => {
    const frame = () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true))));
    const q = (selector) => document.querySelector(selector);
    const box = (element) => {
      const rect = element.getBoundingClientRect();
      return { x: rect.x, width: rect.width, center: rect.x + rect.width / 2 };
    };
    const facts = () => ({
      panel: box(q("[data-sam-panel]")),
      card: box(q("[data-composer-card]")),
      fallbackDisplay: q("[data-chain-overlay-fallback]").style.display,
      overlayHidden: q("[data-host-approval]").hidden,
    });
    const before = facts();
    const wrapper = q("[data-chain-overlay-fallback]");
    const overlay = q("[data-host-approval]");
    wrapper.style.display = "none";
    overlay.hidden = false;
    await frame();
    await new Promise((resolve) => setTimeout(resolve, 60));
    await frame();
    // The host re-renders the disabled input bar while an approval is pending.
    // A class mutation inside the old .composerStack scope makes the previous
    // implementation drop its card observer while the fallback is hidden.
    q(".host-input").classList.add("host-input-pending");
    await frame();
    await new Promise((resolve) => setTimeout(resolve, 60));
    await frame();
    const during = facts();
    overlay.hidden = true;
    wrapper.style.display = "contents";
    await frame();
    await new Promise((resolve) => setTimeout(resolve, 80));
    await frame();
    const restored = facts();
    document.body.style.setProperty("--host-composer-width", "560px");
    await frame();
    await new Promise((resolve) => setTimeout(resolve, 140));
    await frame();
    const resized = facts();
    document.body.style.removeProperty("--host-composer-width");
    await frame();
    await new Promise((resolve) => setTimeout(resolve, 140));
    await frame();
    const final = facts();
    return { before, during, restored, resized, final };
  })()`);
  record.takeover = takeover;
  check(
    "takeover.hidden",
    "taking over the composer hides the fallback and its dock",
    takeover.during.fallbackDisplay === "none" && takeover.during.overlayHidden === false && takeover.during.panel.width === 0,
    takeover.during,
  );
  check(
    "takeover.restored.width",
    "after the approval prompt releases the composer the dock realigns to the card",
    takeover.restored.fallbackDisplay === "contents"
      && Math.abs(takeover.restored.panel.width - takeover.restored.card.width) <= 0.5
      && Math.abs(takeover.restored.panel.center - takeover.restored.card.center) <= 0.5,
    { before: takeover.before, restored: takeover.restored },
  );
  check(
    "takeover.restored.observer",
    "the reconnected card observer still tracks a later composer width change",
    Math.abs(takeover.resized.panel.width - 560) <= 0.5
      && Math.abs(takeover.resized.panel.center - takeover.resized.card.center) <= 0.5,
    takeover.resized,
  );
  check(
    "takeover.final.width",
    "removing the test width restores the dock to the baseline card width",
    Math.abs(takeover.final.panel.width - takeover.final.card.width) <= 0.5
      && Math.abs(takeover.final.panel.center - takeover.final.card.center) <= 0.5,
    takeover.final,
  );

  // -----------------------------------------------------------------------
  // Cold-boot settling regression. The host hides the whole composer seat
  // with an ancestor data-phase while the shell is still settling. The card
  // is present but not visible, so the first alignment pass cannot bind to
  // it. When the ancestor flips to active, only that ancestor attribute
  // changes; the seat subtree observer would not notice and the dock would
  // remain at its unaligned fallback width until some unrelated mutation.
  // -----------------------------------------------------------------------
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
      return {
        phase: host && host.getAttribute("data-phase"),
        seatVisibility: seat ? getComputedStyle(seat).visibility : null,
        cardVisibility: card ? getComputedStyle(card).visibility : null,
        panelWidthStyle: panel ? panel.style.width : null,
        panel: box(panel),
        card: box(card),
      };
    };
    for (let i = 0; i < 200 && !(window.__samHarness && window.__samHarness.ready); i += 1) {
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    await frame();
    await new Promise((resolve) => setTimeout(resolve, 180));
    await frame();
    const during = facts();
    for (let i = 0; i < 400; i += 1) {
      if (q(".host-app").getAttribute("data-phase") === "active") break;
      await new Promise((resolve) => setTimeout(resolve, 15));
    }
    await new Promise((resolve) => setTimeout(resolve, 220));
    await frame();
    const restored = facts();
    document.body.style.setProperty("--host-composer-width", "560px");
    await new Promise((resolve) => setTimeout(resolve, 180));
    await frame();
    const resized = facts();
    document.body.style.removeProperty("--host-composer-width");
    return {
      during,
      restored,
      resized,
      errors: window.__samHarness.errors || [],
    };
  })()`);
  record.settling = settling;
  check(
    "settling.hides-card",
    "the cold-boot fixture really starts with the composer seat hidden in settling",
    settling.during.phase === "settling"
      && settling.during.seatVisibility === "hidden"
      && settling.during.cardVisibility === "hidden"
      && settling.during.panel && settling.during.card,
    settling.during,
  );
  check(
    "settling.restored.width",
    "the dock aligns to the composer card when settling flips to active",
    settling.restored.phase === "active"
      && settling.restored.seatVisibility === "visible"
      && Math.abs(settling.restored.panel.width - settling.restored.card.width) <= 0.5
      && Math.abs(settling.restored.panel.center - settling.restored.card.center) <= 0.5,
    { during: settling.during, restored: settling.restored },
  );
  check(
    "settling.restored.observer",
    "the dock keeps tracking composer width changes after the settling boot",
    Math.abs(settling.resized.panel.width - 560) <= 0.5
      && Math.abs(settling.resized.panel.center - settling.resized.card.center) <= 0.5,
    settling.resized,
  );

  // -----------------------------------------------------------------------
  // Baseline, mount completeness and height cap.
  // -----------------------------------------------------------------------
  const baseline = await measure(page);
  record.baseline = baseline;
  check(
    "render.sanity",
    "the host conversation and all synthetic records render (no blank DOM)",
    baseline.present && baseline.counts.rows === 5 && baseline.counts.visibleRows === 3 && baseline.counts.statusIcons === 5,
    baseline.counts,
  );
  if (!baseline.present) {
    check("render.abort", "interaction audit has the required panel, card, scroller, body and handle", false, null);
    return { checks, record };
  }
  check("errors.mount", "no console or harness errors after mount", cleanErrors(page, baseline).length === 0, cleanErrors(page, baseline));
  check(
    "height.default.auto",
    "the dock starts at content height without a pinned or stored height",
    baseline.heightVar === "" && baseline.storage === null && baseline.bodyScroll.scrollHeight <= baseline.bodyScroll.clientHeight + 1,
    { heightVar: baseline.heightVar, storage: baseline.storage, bodyScroll: baseline.bodyScroll },
  );
  const expectedCap = Math.floor(baseline.scroller.height / 2);
  check(
    "height.cap.half",
    "the maximum height is half the conversation scroller, exposed on the handle",
    baseline.capVar === `${expectedCap}px` && Number(baseline.handle.max) === expectedCap && baseline.handle.min === "160",
    { capVar: baseline.capVar, handle: baseline.handle, scrollerHeight: baseline.scroller.height, expectedCap },
  );

  // -----------------------------------------------------------------------
  // 4. Working status icon animation, plus its reduced-motion opt-out.
  // -----------------------------------------------------------------------
  const motion = await page.evaluate(`(async () => {
    const svg = document.querySelector("[data-sam-workitem].status-working .status-mark svg");
    const read = () => {
      const animation = svg ? svg.getAnimations()[0] : null;
      const style = svg ? getComputedStyle(svg) : null;
      let angle = null;
      const match = style && style.transform !== "none" ? style.transform.match(/matrix\\(([^)]+)\\)/) : null;
      if (match) {
        const [a, b] = match[1].split(",").map(Number);
        angle = Math.atan2(b, a) * 180 / Math.PI;
      }
      return {
        animationName: style ? style.animationName : null,
        duration: style ? style.animationDuration : null,
        playState: animation ? animation.playState : null,
        currentTime: animation ? animation.currentTime : null,
        angle,
      };
    };
    const first = read();
    await new Promise((resolve) => setTimeout(resolve, 260));
    const second = read();
    const others = Array.from(document.querySelectorAll("[data-sam-workitem]"))
      .filter((row) => !row.classList.contains("status-working"))
      .map((row) => {
        const icon = row.querySelector(".status-mark svg");
        return { id: row.dataset.samWorkitem, animationName: icon ? getComputedStyle(icon).animationName : null };
      });
    return {
      first,
      second,
      others,
      runningSpins: document.getAnimations().filter((animation) => animation.animationName === "sam-status-spin" && animation.playState === "running").length,
    };
  })()`);
  record.animation = motion;
  const angleDelta = motion.first.angle !== null && motion.second.angle !== null
    ? Math.abs(motion.second.angle - motion.first.angle)
    : 0;
  const timeDelta = typeof motion.second.currentTime === "number" && typeof motion.first.currentTime === "number"
    ? motion.second.currentTime - motion.first.currentTime
    : 0;
  check(
    "motion.spin.running",
    "the working status icon runs the default spin animation",
    motion.first.animationName === "sam-status-spin" && motion.first.duration === "1.6s" && motion.first.playState === "running" && motion.runningSpins === 1,
    motion.first,
  );
  check(
    "motion.spin.advances",
    "the working status icon keeps rotating over time",
    timeDelta > 120 && angleDelta > 5,
    { first: motion.first, second: motion.second, timeDelta, angleDelta },
  );
  check(
    "motion.spin.scope",
    "only the working status icon spins; other status marks stay static",
    motion.others.every((row) => row.animationName !== "sam-status-spin"),
    motion.others,
  );
  await page.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  await sleep(120);
  await raf2(page);
  const reduced = await page.evaluate(`(() => {
    const svg = document.querySelector("[data-sam-workitem].status-working .status-mark svg");
    return {
      animationName: svg ? getComputedStyle(svg).animationName : null,
      runningSpins: document.getAnimations().filter((animation) => animation.animationName === "sam-status-spin" && animation.playState === "running").length,
    };
  })()`);
  check(
    "motion.reduced",
    "prefers-reduced-motion stops the status spin",
    reduced.animationName === "none" && reduced.runningSpins === 0,
    reduced,
  );
  await page.send("Emulation.setEmulatedMedia", { features: [] });
  await sleep(120);

  // -----------------------------------------------------------------------
  // 5. Expanding a row pins the panel top and scrolls the inner body only.
  // -----------------------------------------------------------------------
  const toggleId = await page.evaluate(`document.querySelector('[data-sam-group="active"] [data-sam-toggle]').getAttribute("data-sam-toggle")`);
  const expandBefore = await measure(page);
  await page.evaluate(`document.querySelector('[data-sam-toggle="${toggleId}"]').click()`);
  await page.waitFor(
    `document.querySelector('[data-sam-toggle="${toggleId}"]').getAttribute("aria-expanded") === "true" && Boolean(document.querySelector('[data-sam-workitem="${toggleId}"] .detail'))`,
    { label: "expanded work item" },
  );
  await sleep(260);
  await raf2(page);
  const expanded = await measure(page);
  record.expanded = { toggleId, before: expandBefore, after: expanded };
  const expandTopDelta = Math.abs(expanded.panel.y - expandBefore.panel.y);
  const expandHeightDelta = Math.abs(expanded.panel.height - expandBefore.panel.height);
  check(
    "expand.top.fixed",
    "expanding a row keeps the panel top fixed (within 1px)",
    expandTopDelta <= 1 && expandHeightDelta <= 1,
    { topBefore: expandBefore.panel.y, topAfter: expanded.panel.y, topDelta: expandTopDelta, heightBefore: expandBefore.panel.height, heightAfter: expanded.panel.height, heightDelta: expandHeightDelta },
  );
  check(
    "expand.inner.scroll",
    "expanded content creates an internal scroll area instead of growing the panel",
    expanded.bodyScroll.overflowY === "auto"
      && expanded.bodyScroll.scrollHeight > expanded.bodyScroll.clientHeight + 20
      && expanded.heightVar !== "",
    { overflowY: expanded.bodyScroll.overflowY, scrollHeight: expanded.bodyScroll.scrollHeight, clientHeight: expanded.bodyScroll.clientHeight, heightVar: expanded.heightVar },
  );
  const scrolled = await page.evaluate(`(() => {
    const body = document.querySelector(".sam-body");
    body.scrollTop = body.scrollHeight;
    return body.scrollTop;
  })()`);
  await raf2(page);
  const afterScroll = await measure(page);
  check(
    "expand.inner.scrolls",
    "the inner body scrolls while the pinned top stays put",
    scrolled > 0 && Math.abs(afterScroll.panel.y - expandBefore.panel.y) <= 1 && afterScroll.bodyScroll.scrollTop > 0,
    { scrollTop: scrolled, bodyScrollTop: afterScroll.bodyScroll.scrollTop, top: afterScroll.panel.y, topBefore: expandBefore.panel.y },
  );
  const evidenceSnapshot = await page.evaluate(`(() => {
    const article = document.querySelector('[data-sam-workitem="${toggleId}"]');
    const section = article.querySelector("[data-sam-evidence]");
    const note = section ? section.querySelector("[data-sam-evidence-note]") : null;
    return {
      status: article.querySelector(".row-status") ? article.querySelector(".row-status").innerText.trim() : null,
      number: section && section.querySelector(".section-label .number") ? section.querySelector(".section-label .number").textContent.trim() : null,
      numbers: Array.from(article.querySelectorAll(".section-label .number")).map((node) => node.textContent.trim()),
      state: section ? section.getAttribute("data-sam-evidence") : null,
      badge: section && section.querySelector("[data-sam-evidence-badge]") ? section.querySelector("[data-sam-evidence-badge]").innerText.trim() : null,
      note: note ? note.innerText.replace(/\\s+/g, " ").trim() : null,
      rows: section ? Array.from(section.querySelectorAll(".evidence-row")).map((row) => row.innerText.replace(/\\s+/g, " ").trim()) : [],
    };
  })()`);
  record.expandedEvidence = evidenceSnapshot;
  check(
    "evidence.checked.badge",
    "a submitted item separates its awaiting-review status from a checked-evidence badge",
    evidenceSnapshot.status === "待人工验收"
      && evidenceSnapshot.state === "checked"
      && evidenceSnapshot.badge === "证据已核对 2 项"
      && evidenceSnapshot.note !== null
      && evidenceSnapshot.note.includes("不是验收结论"),
    { status: evidenceSnapshot.status, state: evidenceSnapshot.state, badge: evidenceSnapshot.badge, note: evidenceSnapshot.note },
  );
  check(
    "evidence.checked.rows",
    "the evidence snapshot renders each host-observed row and its file facts",
    evidenceSnapshot.rows.length === 2
      && evidenceSnapshot.rows[0].includes("docs/guide.md")
      && evidenceSnapshot.rows[0].includes("存在")
      && evidenceSnapshot.rows[0].includes("SHA-256 一致")
      && evidenceSnapshot.rows[1].includes("https://example.com/export-guide"),
    evidenceSnapshot.rows,
  );
  check(
    "evidence.numbering.dynamic",
    "the evidence section number follows the rendered self-report and progress sections",
    evidenceSnapshot.numbers.join(",") === "01,02,03,04,05,06,07"
      && evidenceSnapshot.number === "07",
    { numbers: evidenceSnapshot.numbers, evidenceNumber: evidenceSnapshot.number },
  );

  await page.evaluate(`document.querySelector('[data-sam-toggle="${toggleId}"]').click()`);
  await page.waitFor(
    `document.querySelector('[data-sam-toggle="${toggleId}"]').getAttribute("aria-expanded") === "false" && !document.querySelector('[data-sam-workitem="${toggleId}"] .detail')`,
    { label: "collapsed work item" },
  );
  await sleep(300);
  await raf2(page);
  const collapsed = await measure(page);
  check(
    "collapse.release",
    "collapsing the last expanded row releases the pinned height back to auto",
    Math.abs(collapsed.panel.y - expandBefore.panel.y) <= 1
      && Math.abs(collapsed.panel.height - expandBefore.panel.height) <= 1
      && collapsed.heightVar === ""
      && collapsed.storage === null
      && collapsed.bodyScroll.scrollHeight <= collapsed.bodyScroll.clientHeight + 1,
    { top: collapsed.panel.y, height: collapsed.panel.height, heightVar: collapsed.heightVar, storage: collapsed.storage, bodyScroll: collapsed.bodyScroll },
  );

  // -----------------------------------------------------------------------
  // 3. Drag resizing, persisted across reload, clamped at the 50% cap.
  // -----------------------------------------------------------------------
  const dragBaseline = collapsed;
  const cap = Number(dragBaseline.handle.max);
  const desired = Math.min(Math.round(dragBaseline.panel.height) + 66, cap - 20);
  const dragFromY = dragBaseline.handleRect.y + dragBaseline.handleRect.height / 2;
  const dragged = await dragHandleTo(page, dragFromY, dragFromY - (desired - dragBaseline.panel.height));
  record.drag = { desired, dragged };
  check(
    "drag.resize",
    "dragging the handle upward resizes the dock to the pointer height",
    Math.abs(dragged.panel.height - desired) <= 2
      && Math.abs(dragged.panel.bottom - dragBaseline.panel.bottom) <= 1
      && dragged.storage !== null
      && Math.abs(Number(dragged.storage) - dragged.panel.height) <= 1,
    { desired, height: dragged.panel.height, previousBottom: dragBaseline.panel.bottom, bottom: dragged.panel.bottom, storage: dragged.storage },
  );
  await page.goto(url);
  await raf2(page);
  await sleep(100);
  const reloaded = await measure(page);
  record.drag.reloaded = reloaded;
  check(
    "drag.persist.reload",
    "the dragged height survives a full page reload",
    Math.abs(reloaded.panel.height - dragged.panel.height) <= 1
      && reloaded.storage === dragged.storage
      && Number(reloaded.handle.now) === Math.round(reloaded.panel.height),
    { before: dragged.panel.height, after: reloaded.panel.height, storage: reloaded.storage, handleNow: reloaded.handle.now },
  );

  const fromMaxY = reloaded.handleRect.y + reloaded.handleRect.height / 2;
  const maxed = await dragHandleTo(page, fromMaxY, 5);
  record.drag.maxed = maxed;
  check(
    "drag.clamp.max",
    "dragging beyond the scroller cap clamps the dock to 50% of the conversation area",
    Math.abs(maxed.panel.height - cap) <= 0.5 && Number(maxed.handle.max) === cap && maxed.storage === String(cap),
    { cap, height: maxed.panel.height, handleMax: maxed.handle.max, storage: maxed.storage, scrollerHeight: maxed.scroller.height },
  );

  await page.setViewport(1280, 700);
  await sleep(200);
  await raf2(page);
  const shorter = await measure(page);
  const shorterCap = Math.floor(shorter.scroller.height / 2);
  record.drag.shorter = shorter;
  check(
    "drag.cap.follows.viewport",
    "a shorter window lowers the visible cap and clamp without erasing the stored height",
    Math.abs(shorter.panel.height - shorterCap) <= 0.5
      && Number(shorter.handle.max) === shorterCap
      && shorter.storage === String(cap),
    { viewportHeight: 700, height: shorter.panel.height, cap: shorterCap, handleMax: shorter.handle.max, storage: shorter.storage },
  );
  await page.setViewport(1280, 900);
  await sleep(200);
  await raf2(page);
  const restored = await measure(page);
  check(
    "drag.cap.restores",
    "restoring the window height restores the stored dragged height",
    Math.abs(restored.panel.height - cap) <= 0.5 && restored.storage === String(cap),
    { height: restored.panel.height, storage: restored.storage },
  );

  // A pinned expansion must not consume the user's manual height: collapsing
  // the last open row returns to that chosen height rather than to auto.
  await page.evaluate(`document.querySelector('[data-sam-toggle="${toggleId}"]').click()`);
  await page.waitFor(
    `document.querySelector('[data-sam-toggle="${toggleId}"]').getAttribute("aria-expanded") === "true" && !!document.querySelector('[data-sam-workitem="${toggleId}"] .detail')`,
    { label: "manual-height work item expanded" },
  );
  await raf2(page);
  const manualExpanded = await measure(page);
  await page.evaluate(`document.querySelector('[data-sam-toggle="${toggleId}"]').click()`);
  await page.waitFor(
    `document.querySelector('[data-sam-toggle="${toggleId}"]').getAttribute("aria-expanded") === "false" && !document.querySelector('[data-sam-workitem="${toggleId}"] .detail')`,
    { label: "manual-height work item collapsed" },
  );
  await sleep(300);
  await raf2(page);
  const manualCollapsed = await measure(page);
  record.drag.manualExpandCollapse = { expanded: manualExpanded, collapsed: manualCollapsed };
  check(
    "drag.manual.restores.after.expand",
    "expanding and then collapsing the last row restores the chosen manual height",
    Math.abs(manualExpanded.panel.y - restored.panel.y) <= 1
      && Math.abs(manualCollapsed.panel.height - restored.panel.height) <= 1
      && manualCollapsed.storage === String(cap)
      && manualCollapsed.heightVar !== "",
    { expandedTop: manualExpanded.panel.y, previousTop: restored.panel.y, expandedHeight: manualExpanded.panel.height, collapsedHeight: manualCollapsed.panel.height, chosenHeight: restored.panel.height, storage: manualCollapsed.storage },
  );

  // Double-clicking the handle returns a manual height to content-driven auto.
  await page.evaluate(`document.querySelector("[data-sam-panel-resize]").dispatchEvent(new MouseEvent("dblclick", { bubbles: true, cancelable: true }))`);
  await raf2(page);
  await sleep(200);
  const reset = await measure(page);
  check(
    "drag.reset.auto",
    "double-clicking the handle clears the stored height and returns to auto height",
    reset.storage === null
      && reset.heightVar === ""
      && Math.abs(reset.panel.height - dragBaseline.panel.height) <= 1
      && Math.abs(reset.panel.y - dragBaseline.panel.y) <= 1,
    { storage: reset.storage, heightVar: reset.heightVar, height: reset.panel.height, top: reset.panel.y },
  );

  // -----------------------------------------------------------------------
  // 1. Archived rows are 34px; the legacy badge is row-level and the evidence
  //    section (including its no-snapshot state) exists only in detail.
  // -----------------------------------------------------------------------
  await page.evaluate(`document.querySelector('[data-sam-group="legacy"] > summary').click()`);
  await page.waitFor(`document.querySelector('[data-sam-group="legacy"]').hasAttribute("open")`, { label: "legacy archive open" });
  await sleep(260);
  await raf2(page);
  const afterLegacyOpen = await measure(page);
  await page.evaluate(`document.querySelector('[data-sam-group="accepted"] > summary').click()`);
  await page.waitFor(`document.querySelector('[data-sam-group="accepted"]').hasAttribute("open")`, { label: "accepted archive open" });
  await sleep(260);
  await raf2(page);
  const afterAcceptedOpen = await measure(page);
  const archived = await page.evaluate(`(() => {
    const read = (id) => {
      const article = document.querySelector('[data-sam-workitem="' + id + '"]');
      const head = article.querySelector('[data-sam-toggle]');
      const style = getComputedStyle(head);
      const box = head.getBoundingClientRect();
      return {
        id,
        height: box.height,
        cssHeight: style.height,
        minHeight: style.minHeight,
        compact: head.classList.contains("is-compact"),
        expanded: head.getAttribute("aria-expanded"),
        detail: Boolean(article.querySelector(".detail")),
        hasEvidence: Boolean(article.querySelector("[data-sam-evidence]")),
        visible: article.checkVisibility(),
        text: article.innerText,
      };
    };
    const legacy = read("WI-19");
    const accepted = read("WI-20");
    return { legacy, accepted };
  })()`);
  record.archive = { afterLegacyOpen, afterAcceptedOpen, archived };
  for (const row of [archived.legacy, archived.accepted]) {
    check(
      `archive34.${row.id}`,
      `archived record ${row.id} collapses to a 34px row`,
      row.visible && row.compact && Math.abs(row.height - 34) <= 0.5 && row.cssHeight === "34px" && row.expanded === "false" && row.detail === false,
      { height: row.height, cssHeight: row.cssHeight, minHeight: row.minHeight, compact: row.compact, visible: row.visible, expanded: row.expanded },
    );
  }
  check(
    "legacy.badge.collapsed",
    "the collapsed legacy row carries the not-acceptable badge and no evidence section",
    archived.legacy.text.includes("旧记录不可验收") && archived.legacy.hasEvidence === false,
    { rowText: archived.legacy.text, hasEvidence: archived.legacy.hasEvidence },
  );
  check(
    "archive34.no.expanded.content",
    "opening archived rows keeps the panel top fixed while the new rows appear in the inner scroller",
    Math.abs(afterAcceptedOpen.panel.y - afterLegacyOpen.panel.y) <= 1
      && afterAcceptedOpen.bodyScroll.scrollHeight > afterLegacyOpen.bodyScroll.scrollHeight
      && afterAcceptedOpen.heightVar !== "",
    { topAfterLegacy: afterLegacyOpen.panel.y, topAfterAccepted: afterAcceptedOpen.panel.y, scrollHeightAfterLegacy: afterLegacyOpen.bodyScroll.scrollHeight, scrollHeightAfterAccepted: afterAcceptedOpen.bodyScroll.scrollHeight },
  );

  await page.evaluate(`document.querySelector('[data-sam-toggle="WI-19"]').click()`);
  await page.waitFor(
    `document.querySelector('[data-sam-toggle="WI-19"]').getAttribute("aria-expanded") === "true" && Boolean(document.querySelector('[data-sam-workitem="WI-19"] .detail'))`,
    { label: "expanded legacy record" },
  );
  await sleep(260);
  await raf2(page);
  const legacyExpanded = await measure(page);
  const legacyDetail = await page.evaluate(`(() => {
    const article = document.querySelector('[data-sam-workitem="WI-19"]');
    const detail = article.querySelector(".detail");
    return {
      expanded: article.querySelector("[data-sam-toggle]").getAttribute("aria-expanded"),
      hasNotice: article.innerText.includes("旧记录不可验收"),
      hasEvidenceEmpty: Boolean(detail && detail.querySelector('[data-sam-evidence="empty"]')),
      hasEvidenceNote: Boolean(detail && detail.querySelector("[data-sam-evidence-note]")),
      hasEmptyBadge: Boolean(detail && detail.innerText.includes("尚无证据快照")),
      detailVisible: Boolean(detail && detail.getClientRects().length > 0),
      scrollHeight: document.querySelector(".sam-body").scrollHeight,
      clientHeight: document.querySelector(".sam-body").clientHeight,
      top: document.querySelector("[data-sam-panel]").getBoundingClientRect().y,
    };
  })()`);
  record.archive.legacyExpanded = { measure: legacyExpanded, facts: legacyDetail };
  check(
    "legacy.evidence.empty.expanded",
    "the expanded legacy record has an explicit no-evidence-snapshot badge without impersonating acceptance",
    legacyDetail.expanded === "true" && legacyDetail.hasNotice && legacyDetail.hasEvidenceEmpty
      && !legacyDetail.hasEvidenceNote && legacyDetail.hasEmptyBadge && legacyDetail.detailVisible,
    legacyDetail,
  );
  check(
    "archive.item.top.fixed",
    "expanding an archived row scrolls its detail inside the pinned dock without moving the top",
    Math.abs(legacyDetail.top - afterAcceptedOpen.panel.y) <= 1
      && legacyDetail.scrollHeight > legacyDetail.clientHeight + 20
      && legacyDetail.scrollHeight > afterAcceptedOpen.bodyScroll.scrollHeight,
    { topBefore: afterAcceptedOpen.panel.y, topAfter: legacyDetail.top, scrollHeightBefore: afterAcceptedOpen.bodyScroll.scrollHeight, scrollHeightAfter: legacyDetail.scrollHeight, clientHeight: legacyDetail.clientHeight },
  );
  const legacyScrollTop = await page.evaluate(`(() => {
    const body = document.querySelector(".sam-body");
    body.scrollTop = body.scrollHeight;
    return body.scrollTop;
  })()`);
  check(
    "archive.item.scrolls",
    "the expanded legacy detail is reachable through the dock's own scroll area",
    legacyScrollTop > 0,
    { scrollTop: legacyScrollTop },
  );

  await page.evaluate(`document.querySelector('[data-sam-toggle="WI-20"]').click()`);
  await page.waitFor(
    `document.querySelector('[data-sam-toggle="WI-20"]').getAttribute("aria-expanded") === "true" && Boolean(document.querySelector('[data-sam-workitem="WI-20"] .detail'))`,
    { label: "expanded accepted record" },
  );
  await sleep(260);
  await raf2(page);
  const acceptedEvidence = await page.evaluate(`(() => {
    const article = document.querySelector('[data-sam-workitem="WI-20"]');
    const section = article.querySelector("[data-sam-evidence]");
    return {
      state: section ? section.getAttribute("data-sam-evidence") : null,
      badge: section && section.querySelector("[data-sam-evidence-badge]") ? section.querySelector("[data-sam-evidence-badge]").innerText.trim() : null,
      emptyText: section ? section.innerText.replace(/\\s+/g, " ").trim() : null,
      hasNote: Boolean(article.querySelector("[data-sam-evidence-note]")),
      visible: Boolean(section && section.getClientRects().length > 0),
    };
  })()`);
  record.archive.acceptedEvidence = acceptedEvidence;
  check(
    "accepted.evidence.empty.expanded",
    "a submitted record with no snapshot says so explicitly and never claims evidence was checked",
    acceptedEvidence.visible && acceptedEvidence.state === "empty" && acceptedEvidence.badge === "尚无证据快照"
      && acceptedEvidence.emptyText.includes("宿主尚未留下可核对的证据快照")
      && !acceptedEvidence.hasNote,
    acceptedEvidence,
  );

  // -----------------------------------------------------------------------
  // 5. Light/dark theme support on the real rendered panel. The host toggles
  // body[data-ds-dark-theme] (and this harness mirrors its html class), so the
  // audit flips that attribute instead of inspecting stylesheet text.
  // -----------------------------------------------------------------------
  await page.setViewport(1280, 900);
  await page.goto(url);
  await page.evaluate(`localStorage.removeItem(${JSON.stringify(STORAGE_KEY)}); localStorage.removeItem(${JSON.stringify(COLLAPSED_KEY)})`);
  await page.goto(url);
  await raf2(page);
  const initialCompact = await compactFacts(page);
  record.compact.initial = initialCompact;
  check(
    "compact.initial.expanded",
    "the dock starts expanded with its full body visible and no stored collapse preference",
    initialCompact.present && !initialCompact.collapsed && initialCompact.bodyDisplay !== "none"
      && initialCompact.aria && initialCompact.aria.expanded === "true" && initialCompact.aria.controls === "sam-panel-body"
      && initialCompact.storage === null,
    { collapsed: initialCompact.collapsed, bodyDisplay: initialCompact.bodyDisplay, aria: initialCompact.aria, storage: initialCompact.storage },
  );

  await page.evaluate(`document.querySelector('[data-sam-group="active"] [data-sam-toggle]').click()`);
  await page.waitFor(
    `document.querySelector('[data-sam-group="active"] [data-sam-toggle]').getAttribute("aria-expanded") === "true" && Boolean(document.querySelector('[data-sam-group="active"] .detail'))`,
    { label: "active work item expanded for theme coverage" },
  );
  await raf2(page);
  const lightMain = await themeFacts(page);
  await page.evaluate(`document.body.setAttribute(${JSON.stringify(THEME_ATTR)}, ""); document.documentElement.classList.add(${JSON.stringify(DARK_CLASS)})`);
  const darkMain = await themeFacts(page);
  await page.evaluate(`document.body.removeAttribute(${JSON.stringify(THEME_ATTR)}); document.documentElement.classList.remove(${JSON.stringify(DARK_CLASS)})`);
  const lightRestored = await themeFacts(page);
  record.theme = { lightMain, darkMain, lightRestored };

  const mainThemeMatches = (facts) => Boolean(
    facts && facts.panel && facts.title && facts.summary && facts.primary && facts.collapseButton
      && sameColor(facts.panel.background, facts.tokens["--sam-bg"])
      && sameColor(facts.title.color, facts.tokens["--sam-ink-strong"])
      && sameColor(facts.summary.color, facts.tokens["--sam-body"])
      && sameColor(facts.collapseButton.color, facts.tokens["--sam-icon-muted"])
      && sameColor(facts.primary.background, facts.tokens["--sam-primary"])
      && sameColor(facts.primary.color, facts.tokens["--sam-on-primary"]),
  );
  check(
    "theme.light.default",
    "the default light palette renders its tokens on the panel, header, detail copy and primary action",
    lightMain.themeAttr === false && lightMain.darkClass === false && lightMain.scheme === "light" && mainThemeMatches(lightMain),
    {
      themeAttr: lightMain.themeAttr, scheme: lightMain.scheme, panelBackground: lightMain.panel && lightMain.panel.background,
      titleColor: lightMain.title && lightMain.title.color, summaryColor: lightMain.summary && lightMain.summary.color,
      primary: lightMain.primary && { background: lightMain.primary.background, color: lightMain.primary.color },
    },
  );
  check(
    "theme.dark.host.attr",
    "body[data-ds-dark-theme] switches the dock, header, active detail and primary action to the dark tokens",
    darkMain.themeAttr === true && darkMain.darkClass === true && darkMain.scheme === "dark" && mainThemeMatches(darkMain)
      && !sameColor(lightMain.panel.background, darkMain.panel.background)
      && !sameColor(lightMain.title.color, darkMain.title.color)
      && !sameColor(lightMain.primary.background, darkMain.primary.background),
    {
      themeAttr: darkMain.themeAttr, scheme: darkMain.scheme, panelBackground: darkMain.panel && darkMain.panel.background,
      titleColor: darkMain.title && darkMain.title.color, summaryColor: darkMain.summary && darkMain.summary.color,
      primary: darkMain.primary && { background: darkMain.primary.background, color: darkMain.primary.color },
    },
  );
  check(
    "theme.light.reverts",
    "removing the host dark attribute restores every measured light-theme surface",
    lightRestored.themeAttr === false && lightRestored.scheme === "light"
      && sameColor(lightRestored.panel.background, lightMain.panel.background)
      && sameColor(lightRestored.title.color, lightMain.title.color)
      && sameColor(lightRestored.summary.color, lightMain.summary.color)
      && sameColor(lightRestored.primary.background, lightMain.primary.background)
      && sameColor(lightRestored.primary.color, lightMain.primary.color),
    { scheme: lightRestored.scheme, panelBackground: lightRestored.panel.background, titleColor: lightRestored.title.color },
  );

  for (const [name, facts] of [["light", lightMain], ["dark", darkMain]]) {
    const ratios = THEME_CONTRAST_PAIRS.map(([foreground, background]) => ({
      foreground, background,
      ratio: Number(contrastRatio(facts.tokens[foreground], facts.tokens[background]).toFixed(2)),
    }));
    check(
      `theme.${name}.contrast`,
      `primary copy and controls keep at least 4.5:1 contrast in the ${name} theme`,
      ratios.length === THEME_CONTRAST_PAIRS.length && ratios.every((pair) => pair.ratio >= 4.5),
      ratios,
    );
  }

  await page.evaluate(`document.querySelector('[data-sam-panel] button.primary').click()`);
  await page.waitFor(`Boolean(document.querySelector('[data-sam-panel] .review-form textarea'))`, { label: "acceptance form open for theme coverage" });
  const lightForm = await themeFacts(page);
  await page.evaluate(`document.body.setAttribute(${JSON.stringify(THEME_ATTR)}, ""); document.documentElement.classList.add(${JSON.stringify(DARK_CLASS)})`);
  const darkForm = await themeFacts(page);
  record.theme.form = { lightForm, darkForm };
  const formThemeMatches = (facts) => Boolean(
    facts && facts.formLabel && facts.textarea && facts.accept && facts.reject
      && sameColor(facts.formLabel.color, facts.tokens["--sam-label-strong"])
      && sameColor(facts.textarea.background, facts.tokens["--sam-input-bg"])
      && sameColor(facts.textarea.color, facts.tokens["--sam-input-ink"])
      && sameColor(facts.textarea.border, facts.tokens["--sam-input-border"])
      && sameColor(facts.accept.background, facts.tokens["--sam-accept"])
      && sameColor(facts.accept.color, facts.tokens["--sam-on-accept"])
      && sameColor(facts.reject.color, facts.tokens["--sam-button-ink"])
      && sameColor(facts.reject.border, facts.tokens["--sam-button-border"]),
  );
  check(
    "theme.form.light",
    "the acceptance label, textarea, accept and reject controls follow light input/button tokens",
    lightForm.scheme === "light" && formThemeMatches(lightForm),
    {
      scheme: lightForm.scheme,
      textarea: lightForm.textarea && { background: lightForm.textarea.background, color: lightForm.textarea.color },
      accept: lightForm.accept && { background: lightForm.accept.background, color: lightForm.accept.color },
      reject: lightForm.reject && { color: lightForm.reject.color, border: lightForm.reject.border },
    },
  );
  check(
    "theme.form.dark",
    "opening the host dark theme re-skins the live acceptance form without leaving light inputs or buttons",
    darkForm.themeAttr === true && darkForm.scheme === "dark" && formThemeMatches(darkForm)
      && !sameColor(lightForm.textarea.background, darkForm.textarea.background)
      && !sameColor(lightForm.accept.background, darkForm.accept.background)
      && !sameColor(lightForm.reject.color, darkForm.reject.color),
    {
      themeAttr: darkForm.themeAttr, scheme: darkForm.scheme,
      textarea: darkForm.textarea && { background: darkForm.textarea.background, color: darkForm.textarea.color },
      accept: darkForm.accept && { background: darkForm.accept.background, color: darkForm.accept.color },
      reject: darkForm.reject && { color: darkForm.reject.color, border: darkForm.reject.border },
    },
  );

  await page.evaluate(`document.body.removeAttribute(${JSON.stringify(THEME_ATTR)}); document.documentElement.classList.remove(${JSON.stringify(DARK_CLASS)})`);
  await page.evaluate(`document.querySelector('[data-sam-panel-collapse]').click()`);
  const collapsedLightTheme = await themeFacts(page);
  await page.evaluate(`document.body.setAttribute(${JSON.stringify(THEME_ATTR)}, ""); document.documentElement.classList.add(${JSON.stringify(DARK_CLASS)})`);
  const collapsedDarkTheme = await themeFacts(page);
  await page.evaluate(`document.body.removeAttribute(${JSON.stringify(THEME_ATTR)}); document.documentElement.classList.remove(${JSON.stringify(DARK_CLASS)})`);
  record.theme.collapsed = { light: collapsedLightTheme, dark: collapsedDarkTheme };
  check(
    "theme.collapsed.light",
    "the collapsed header renders the light palette after the form's dark state is removed",
    collapsedLightTheme.themeAttr === false && collapsedLightTheme.scheme === "light"
      && collapsedLightTheme.panel && collapsedLightTheme.title && collapsedLightTheme.collapseButton
      && sameColor(collapsedLightTheme.panel.background, collapsedLightTheme.tokens["--sam-bg"])
      && sameColor(collapsedLightTheme.title.color, collapsedLightTheme.tokens["--sam-ink-strong"])
      && sameColor(collapsedLightTheme.collapseButton.color, collapsedLightTheme.tokens["--sam-icon-muted"]),
    {
      themeAttr: collapsedLightTheme.themeAttr, scheme: collapsedLightTheme.scheme,
      panelBackground: collapsedLightTheme.panel && collapsedLightTheme.panel.background,
      titleColor: collapsedLightTheme.title && collapsedLightTheme.title.color,
      iconColor: collapsedLightTheme.collapseButton && collapsedLightTheme.collapseButton.color,
    },
  );
  check(
    "theme.collapsed.dark",
    "the one-line collapsed header also switches its background, title and toggle icon to dark tokens",
    collapsedDarkTheme.themeAttr === true && collapsedDarkTheme.scheme === "dark"
      && collapsedDarkTheme.panel && collapsedDarkTheme.title && collapsedDarkTheme.collapseButton
      && sameColor(collapsedDarkTheme.panel.background, collapsedDarkTheme.tokens["--sam-bg"])
      && sameColor(collapsedDarkTheme.title.color, collapsedDarkTheme.tokens["--sam-ink-strong"])
      && sameColor(collapsedDarkTheme.collapseButton.color, collapsedDarkTheme.tokens["--sam-icon-muted"])
      && collapsedLightTheme.title && collapsedDarkTheme.title && !sameColor(collapsedLightTheme.title.color, collapsedDarkTheme.title.color),
    {
      scheme: collapsedDarkTheme.scheme,
      panelBackground: collapsedDarkTheme.panel && collapsedDarkTheme.panel.background,
      titleColor: collapsedDarkTheme.title && collapsedDarkTheme.title.color,
      iconColor: collapsedDarkTheme.collapseButton && collapsedDarkTheme.collapseButton.color,
    },
  );

  // -----------------------------------------------------------------------
  // 6. The collapsed dock is one 42px header row at every width. Collapsing
  // must leave its bottom edge exactly where the expanded panel ended, while
  // the composer keeps its own top edge and the normal stack gap. In this
  // bottom-anchored flex stack the missing height becomes space above the
  // dock, so the row moves down instead of covering the composer. Each pass
  // clears preferences so the click performs a collapse instead of expanding
  // a previously persisted collapsed state.
  // -----------------------------------------------------------------------
  for (const viewport of ALIGNMENT_VIEWPORTS) {
    await page.setViewport(viewport.width, viewport.height);
    await page.goto(url);
    await page.evaluate(`localStorage.removeItem(${JSON.stringify(STORAGE_KEY)}); localStorage.removeItem(${JSON.stringify(COLLAPSED_KEY)})`);
    await page.goto(url);
    await raf2(page);
    const expandedBefore = await compactFacts(page);
    await page.evaluate(`document.querySelector('[data-sam-panel-collapse]').click()`);
    await sleep(260);
    await raf2(page);
    const collapsedAfter = await compactFacts(page);
    const centers = collapsedAfter.children.map((child) => child.centerY);
    const centerSpread = centers.length ? Math.max(...centers) - Math.min(...centers) : Infinity;
    const widthDelta = collapsedAfter.panel && collapsedAfter.card
      ? Math.abs(collapsedAfter.panel.width - collapsedAfter.card.width) : null;
    const centerDelta = collapsedAfter.panel && collapsedAfter.card
      ? Math.abs((collapsedAfter.panel.x + collapsedAfter.panel.width / 2) - (collapsedAfter.card.x + collapsedAfter.card.width / 2)) : null;
    const bottomDelta = expandedBefore.panel && collapsedAfter.panel
      ? Math.abs(collapsedAfter.panel.bottom - expandedBefore.panel.bottom) : null;
    const gapBefore = expandedBefore.panel && expandedBefore.card
      ? expandedBefore.card.y - expandedBefore.panel.bottom : null;
    const gapAfter = collapsedAfter.panel && collapsedAfter.card
      ? collapsedAfter.card.y - collapsedAfter.panel.bottom : null;
    record.compact.push({
      viewport, expandedBefore, collapsedAfter, centerSpread, widthDelta, centerDelta,
      bottomDelta, gapBefore, gapAfter,
    });
    check(
      `compact.${viewport.name}.oneLine`,
      `at ${viewport.width}px the collapsed dock is a single 42px header row with no clipped or wrapped content`,
      !expandedBefore.collapsed && collapsedAfter.collapsed && collapsedAfter.present
        && Math.abs(collapsedAfter.panel.height - 42) <= 0.5 && collapsedAfter.head && collapsedAfter.head.height === 40
        && collapsedAfter.children.length >= 2 && centerSpread <= 1.5
        && collapsedAfter.headScroll.scrollHeight <= collapsedAfter.headScroll.clientHeight + 1
        && collapsedAfter.headScroll.scrollWidth <= collapsedAfter.headScroll.clientWidth + 1
        && collapsedAfter.panelScroll.scrollWidth <= collapsedAfter.panelScroll.clientWidth + 1
        && collapsedAfter.bodyDisplay === "none" && collapsedAfter.resizerDisplay === "none"
        && (collapsedAfter.feedbackDisplay === null || collapsedAfter.feedbackDisplay === "none")
        && collapsedAfter.aria && collapsedAfter.aria.expanded === "false" && collapsedAfter.aria.label
        && collapsedAfter.storage === "1",
      {
        panelHeight: collapsedAfter.panel && collapsedAfter.panel.height, headHeight: collapsedAfter.head && collapsedAfter.head.height,
        visibleChildren: collapsedAfter.children.length, centerSpread, headScroll: collapsedAfter.headScroll,
        panelScroll: collapsedAfter.panelScroll, bodyDisplay: collapsedAfter.bodyDisplay, resizerDisplay: collapsedAfter.resizerDisplay,
        aria: collapsedAfter.aria, storage: collapsedAfter.storage,
      },
    );
    check(
      `compact.${viewport.name}.keepsBottomEdge`,
      `at ${viewport.width}px the collapsed pill keeps the expanded panel's bottom edge, follows the composer width and centre, and leaves the composer uncovered`,
      Boolean(collapsedAfter.panel && collapsedAfter.card && expandedBefore.panel
        && widthDelta <= 0.5 && centerDelta <= 0.5
        && bottomDelta !== null && bottomDelta <= 0.5
        && gapBefore !== null && gapBefore >= 0 && gapAfter !== null && gapAfter >= 0
        && Math.abs(gapAfter - gapBefore) <= 0.5
        && collapsedAfter.overlap !== null && collapsedAfter.overlap <= 0),
      {
        expandedBottom: expandedBefore.panel && expandedBefore.panel.bottom,
        collapsedBottom: collapsedAfter.panel && collapsedAfter.panel.bottom,
        bottomDelta, gapBefore, gapAfter, overlap: collapsedAfter.overlap,
        panelHeight: collapsedAfter.panel && collapsedAfter.panel.height, widthDelta, centerDelta,
      },
    );
  }

  // Collapsing through the header must not discard which detail row was open;
  // reopening returns to the pinned height with the same expanded content.
  await page.setViewport(1280, 900);
  await page.goto(url);
  await page.evaluate(`localStorage.removeItem(${JSON.stringify(STORAGE_KEY)}); localStorage.removeItem(${JSON.stringify(COLLAPSED_KEY)})`);
  await page.goto(url);
  await raf2(page);
  await page.evaluate(`document.querySelector('[data-sam-group="active"] [data-sam-toggle]').click()`);
  await page.waitFor(
    `document.querySelector('[data-sam-group="active"] [data-sam-toggle]').getAttribute("aria-expanded") === "true" && Boolean(document.querySelector('[data-sam-group="active"] .detail'))`,
    { label: "active work item expanded before collapsing the dock" },
  );
  await sleep(300);
  await raf2(page);
  const pinnedBefore = await measure(page);
  await page.evaluate(`document.querySelector('[data-sam-panel-collapse]').click()`);
  await sleep(260);
  await raf2(page);
  const collapsedWithRow = await compactFacts(page);
  await page.evaluate(`document.querySelector('[data-sam-panel-collapse]').click()`);
  await sleep(300);
  await raf2(page);
  const reopenedFull = await measure(page);
  const reopenedCompact = await compactFacts(page);
  record.compact.preserved = { pinnedBefore, collapsedWithRow, reopenedFull, reopenedCompact };
  check(
    "compact.preserves.expandedRow",
    "collapsing the dock hides but preserves the expanded work-item detail and reopening restores the pinned height",
    collapsedWithRow.collapsed && collapsedWithRow.expandedRows === 1 && collapsedWithRow.bodyDisplay === "none"
      && Math.abs(collapsedWithRow.panel.bottom - pinnedBefore.panel.bottom) <= 1
      && collapsedWithRow.overlap !== null && collapsedWithRow.overlap <= 0
      && !reopenedCompact.collapsed && reopenedCompact.expandedRows === 1 && reopenedCompact.bodyDisplay !== "none"
      && reopenedCompact.storage === null
      && Math.abs(reopenedFull.panel.height - pinnedBefore.panel.height) <= 1
      && Math.abs(reopenedFull.panel.y - pinnedBefore.panel.y) <= 1,
    {
      expandedRowsWhenCollapsed: collapsedWithRow.expandedRows, expandedRowsAfterReopen: reopenedCompact.expandedRows,
      heightWhenPinned: pinnedBefore.panel.height, heightAfterReopen: reopenedFull.panel.height,
      topWhenPinned: pinnedBefore.panel.y, topAfterReopen: reopenedFull.panel.y, storage: reopenedCompact.storage,
      bottomWhenPinned: pinnedBefore.panel.bottom, bottomWhenCollapsed: collapsedWithRow.panel.bottom,
      overlapWhenCollapsed: collapsedWithRow.overlap,
    },
  );

  // The collapsed preference survives a full page reload; reopening clears it
  // and returns to the automatic content height measured before collapsing.
  await page.goto(url);
  await page.evaluate(`localStorage.removeItem(${JSON.stringify(STORAGE_KEY)}); localStorage.removeItem(${JSON.stringify(COLLAPSED_KEY)})`);
  await page.goto(url);
  await raf2(page);
  const freshAuto = await measure(page);
  await page.evaluate(`document.querySelector('[data-sam-panel-collapse]').click()`);
  await sleep(260);
  await raf2(page);
  const collapsedBeforeReload = await compactFacts(page);
  await page.goto(url);
  await raf2(page);
  await sleep(160);
  await raf2(page);
  const reloadedCollapsed = await compactFacts(page);
  check(
    "compact.persist.reload",
    "a collapsed dock stays a one-line pill at the expanded panel's bottom edge across a full page reload",
    collapsedBeforeReload.collapsed && reloadedCollapsed.collapsed
      && reloadedCollapsed.storage === "1" && reloadedCollapsed.aria && reloadedCollapsed.aria.expanded === "false"
      && reloadedCollapsed.bodyDisplay === "none" && Math.abs(reloadedCollapsed.panel.height - 42) <= 0.5
      && Math.abs(reloadedCollapsed.panel.height - collapsedBeforeReload.panel.height) <= 0.5
      && Math.abs(reloadedCollapsed.panel.bottom - freshAuto.panel.bottom) <= 0.5
      && Math.abs(reloadedCollapsed.panel.bottom - collapsedBeforeReload.panel.bottom) <= 0.5
      && reloadedCollapsed.overlap !== null && reloadedCollapsed.overlap <= 0,
    {
      heightBeforeReload: collapsedBeforeReload.panel.height, heightAfterReload: reloadedCollapsed.panel.height,
      expandedBottom: freshAuto.panel.bottom, bottomBeforeReload: collapsedBeforeReload.panel.bottom,
      bottomAfterReload: reloadedCollapsed.panel.bottom, overlapAfterReload: reloadedCollapsed.overlap,
      collapsedAfterReload: reloadedCollapsed.collapsed, storage: reloadedCollapsed.storage, aria: reloadedCollapsed.aria,
    },
  );
  await page.evaluate(`document.querySelector('[data-sam-panel-collapse]').click()`);
  await sleep(260);
  await raf2(page);
  const afterReloadReopen = await measure(page);
  const afterReloadReopenCompact = await compactFacts(page);
  record.compact.reloadReopen = { freshAuto, reloadedCollapsed, afterReloadReopen, afterReloadReopenCompact };
  check(
    "compact.reopen.restoresAuto",
    "expanding after a persisted-collapsed reload clears the preference and restores the automatic content height",
    !afterReloadReopenCompact.collapsed && afterReloadReopenCompact.bodyDisplay !== "none"
      && afterReloadReopenCompact.storage === null && afterReloadReopenCompact.aria && afterReloadReopenCompact.aria.expanded === "true"
      && afterReloadReopen.heightVar === "" && Math.abs(afterReloadReopen.panel.height - freshAuto.panel.height) <= 1,
    {
      collapsed: afterReloadReopenCompact.collapsed, storage: afterReloadReopenCompact.storage,
      aria: afterReloadReopenCompact.aria, heightVar: afterReloadReopen.heightVar,
      height: afterReloadReopen.panel.height, freshHeight: freshAuto.panel.height,
    },
  );

  // -----------------------------------------------------------------------
  // WI-314: zero-record hero state and the 0 -> 1 transition. The synthetic
  // host mirrors the real hero nesting; React stays mounted and only the
  // projection changes, exactly like the host's live projection update.
  // -----------------------------------------------------------------------
  await page.setViewport(1280, 900);
  const emptyUrl = `${baseUrl}${EMPTY_PATH}`;
  await page.goto(emptyUrl);
  await page.evaluate(`localStorage.removeItem(${JSON.stringify(STORAGE_KEY)}); localStorage.removeItem(${JSON.stringify(COLLAPSED_KEY)})`);
  await page.goto(emptyUrl);
  await raf2(page);
  const heroEmpty = await heroFacts(page);
  check(
    "empty.hero.noDock",
    "zero work items remove the whole dock in the hero phase and reserve no slot above the composer",
    heroEmpty.phase === "hero" && heroEmpty.panelCount === 0 && heroEmpty.rows === 0
      && heroEmpty.rootChildren === 0 && heroEmpty.rootDisplay === "none" && heroEmpty.root.height === 0
      && Math.abs(heroEmpty.stack.height - heroEmpty.card.height) <= 0.5
      && heroEmpty.errors.length === 0,
    heroEmpty,
  );

  await page.evaluate("window.__samHarness.setItems([window.__samHarness.transitionItem])");
  await page.waitFor("document.querySelectorAll('[data-sam-panel]').length === 1", { label: "panel after first item" });
  await raf2(page);
  const heroFirst = await heroFacts(page);
  check(
    "empty.hero.firstItem.restores",
    "the first item restores the full dock without reloading the page or moving the composer",
    heroFirst.panelCount === 1 && heroFirst.rows === 1 && heroFirst.rootChildren === 1
      && heroFirst.panel && heroFirst.panel.height > 42 && heroFirst.bodyDisplay !== "none"
      && Math.abs(heroFirst.card.y - heroEmpty.card.y) <= 0.5
      && heroFirst.gapToCard !== null && heroFirst.gapToCard >= 7.5 && heroFirst.overlap <= 0
      && heroFirst.errors.length === 0,
    { emptyCardY: heroEmpty.card.y, ...heroFirst },
  );

  await page.evaluate(`document.querySelector('[data-sam-panel-collapse]').click()`);
  await sleep(260);
  await raf2(page);
  const heroCollapsed = await heroFacts(page);
  check(
    "empty.hero.collapsed42",
    "collapsing the hero dock is a full 42px pill at the expanded bottom edge and never covers the composer",
    heroCollapsed.panelCount === 1 && Boolean(heroCollapsed.panelClass && heroCollapsed.panelClass.includes("is-collapsed"))
      && heroCollapsed.panel && Math.abs(heroCollapsed.panel.height - 42) <= 0.5
      && Math.abs(heroCollapsed.panel.bottom - heroFirst.panel.bottom) <= 0.5
      && heroCollapsed.bodyDisplay === "none" && heroCollapsed.panelFlexShrink === "0"
      && heroCollapsed.overlap <= 0 && heroCollapsed.gapToCard >= 7.5
      && heroCollapsed.errors.length === 0,
    { expandedBottom: heroFirst.panel.bottom, ...heroCollapsed },
  );

  // Re-enter the empty hero with the collapsed preference persisted, then
  // deliver the first item. This is the path that used to show a 12px bar.
  await page.evaluate(`localStorage.setItem(${JSON.stringify(COLLAPSED_KEY)}, "1")`);
  await page.goto(emptyUrl);
  await raf2(page);
  const heroEmptyPref = await heroFacts(page);
  await page.evaluate("window.__samHarness.setItems([window.__samHarness.transitionItem])");
  await page.waitFor("document.querySelectorAll('[data-sam-panel]').length === 1", { label: "pref-collapsed panel after first item" });
  await raf2(page);
  const heroRestoredCollapsed = await heroFacts(page);
  check(
    "empty.hero.collapsedPref.restores42",
    "a persisted collapsed preference still yields a full 42px pill when the first item arrives in the hero",
    heroEmptyPref.phase === "hero" && heroEmptyPref.panelCount === 0 && heroEmptyPref.rootChildren === 0
      && heroEmptyPref.rootDisplay === "none" && heroEmptyPref.root.height === 0
      && Math.abs(heroEmptyPref.card.y - heroEmpty.card.y) <= 0.5
      && heroRestoredCollapsed.panelCount === 1 && heroRestoredCollapsed.rows === 1
      && Boolean(heroRestoredCollapsed.panelClass && heroRestoredCollapsed.panelClass.includes("is-collapsed"))
      && heroRestoredCollapsed.panel && Math.abs(heroRestoredCollapsed.panel.height - 42) <= 0.5
      && Math.abs(heroRestoredCollapsed.panel.bottom - heroFirst.panel.bottom) <= 0.5
      && heroRestoredCollapsed.bodyDisplay === "none" && heroRestoredCollapsed.panelFlexShrink === "0"
      && Math.abs(heroRestoredCollapsed.card.y - heroEmpty.card.y) <= 0.5
      && heroRestoredCollapsed.overlap <= 0 && heroRestoredCollapsed.errors.length === 0,
    { emptyPref: heroEmptyPref, firstCollapsed: heroRestoredCollapsed },
  );

  await page.evaluate(`document.querySelector('[data-sam-panel-collapse]').click()`);
  await sleep(260);
  await raf2(page);
  const heroReopened = await heroFacts(page);
  check(
    "empty.hero.reopen",
    "expanding after the persisted-collapse restore returns to the automatic full height",
    heroReopened.panel && Math.abs(heroReopened.panel.height - heroFirst.panel.height) <= 1
      && heroReopened.bodyDisplay !== "none" && heroReopened.storage === null
      && heroReopened.overlap <= 0 && heroReopened.errors.length === 0,
    { expectedHeight: heroFirst.panel.height, ...heroReopened },
  );
  record.emptyTransition = { heroEmpty, heroFirst, heroCollapsed, heroEmptyPref, heroRestoredCollapsed, heroReopened };
  await page.evaluate("localStorage.removeItem('superagent-mode:sam-panel-collapsed.v1')");

  const final = await measure(page);
  check("errors.final", "no console or harness errors after all interactions", cleanErrors(page, final).length === 0, cleanErrors(page, final));
  return { checks, record };
}

async function main() {
  const { report } = parseArgs(process.argv.slice(2));
  const startedAt = new Date().toISOString();
  const chrome = await launchChrome();
  const server = await startHarnessServer();
  const page = await openHarnessPage(chrome, server.baseUrl);
  try {
    const version = await page.cdp.send("Browser.getVersion");
    let result;
    try {
      result = await audit(page, server.baseUrl);
    } catch (error) {
      result = {
        checks: [{ id: "runtime", label: "interaction audit completed without an exception", ok: false, evidence: error && error.stack ? error.stack : String(error) }],
        record: null,
      };
    }
    const passed = result.checks.length > 0 && result.checks.every((entry) => entry.ok);
    const reportBody = {
      generatedAt: startedAt,
      harness: "chrome-headless-shell over CDP with real pointer events and dynamic DOM measurement (no screenshot-coordinate assertions)",
      node: process.version,
      browser: version.product,
      protocol: version.protocolVersion,
      source: "client.js (served unchanged; synthetic host harness with composer-card and conversation-scroll geometry)",
      storageKey: STORAGE_KEY,
      collapsedStorageKey: COLLAPSED_KEY,
      passed,
      checks: result.checks,
      measurements: result.record,
    };
    fs.mkdirSync(path.dirname(report), { recursive: true });
    fs.writeFileSync(report, `${JSON.stringify(reportBody, null, 2)}\n`);
    for (const entry of result.checks) {
      console.log(`${entry.ok ? "PASS" : "FAIL"}  ${entry.id}  ${entry.label}`);
      if (!entry.ok) console.log(`      ${JSON.stringify(entry.evidence).slice(0, 1200)}`);
    }
    const passedCount = result.checks.filter((entry) => entry.ok).length;
    console.log(`\n${passed ? "PASS" : "FAIL"}  ${passedCount}/${result.checks.length} checks · report: ${path.relative(REPO_ROOT, report)}`);
    if (!passed) process.exitCode = 1;
  } finally {
    await page.closeTarget();
    await server.close();
    await chrome.close();
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error && error.stack ? error.stack : error);
    process.exitCode = 1;
  });
}
