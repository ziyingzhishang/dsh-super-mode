#!/usr/bin/env node
// SAM dock radius-token verification: the dock follows the live host
// --dsw-radius-* tokens through semantic aliases, keeps full-round pills/dots
// explicitly round, and does not let the expanded/collapsed dock corners drift.
//
// Usage:
//   node tools/verify-radius-tokens.mjs [--screenshot-dir <dir>]
//
// What this proves in real Chromium over CDP (built client.js, synthetic host):
//   1. the real host base tokens + global superellipse corner-shape rule are
//      installed as a test-only fixture on :root, then three host token scales
//      are exercised by changing only body-level --dsw-radius-* variables:
//      standard (lg16/md12/sm8/xs4), hard/sharp (8/6/4/2) and soft (20/14/10/6);
//   2. in every scale, the expanded dock uses --dsw-radius-lg (never
//      --dsw-radius-panel), internal blocks/actions/controls/chips resolve to
//      md/md/sm/xs, and the collapsed dock keeps the same four corners;
//   3. full-round pills/dots keep 999px / 50% and compute to round, while
//      ordinary rounded pieces inherit superellipse(1.5); the 2px tab indicator
//      and the 0px adjacent-row seam stay as designed;
//   4. switching token scales does not reload the page or remount the dock; only
//      the body token variables changed;
//   5. removing every --dsw-radius-* variable leaves the declared fallbacks
//      (16px, 12px, 8px, 4px) intact instead of collapsing to 0px.
//
// Screenshots (expanded/collapsed for each of the three scales) and report.json
// go to os.tmpdir() by default; no binary assets are written into the repo.
// Exit code 0 = PASS, 1 = FAIL.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { REPO_ROOT, launchChrome, openHarnessPage, startHarnessServer } from "./ui-cdp.mjs";

const HOST_PATH = "/harness?lang=zh&variant=host";
const VIEWPORT = { width: 1440, height: 1000 };
const PANEL = "[data-sam-panel]";
const DEFAULT_SHOT_DIR = path.join(os.tmpdir(), "sam-radius-verify");
const FRAME = "new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true))))";
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Mirrors the host's radius presets (base tokens) in the synthetic harness.
// These are test-only fixtures: the SAM stylesheet itself contains only
// --sam-r-* aliases with matching fallbacks.
const HOST_TOKENS = { xs: 4, sm: 8, md: 12, lg: 16, xl: 20, panel: 28 };
const HOST_TOKENS_CSS = `:root {
  --dsw-radius-xs: ${HOST_TOKENS.xs}px;
  --dsw-radius-sm: ${HOST_TOKENS.sm}px;
  --dsw-radius-md: ${HOST_TOKENS.md}px;
  --dsw-radius-lg: ${HOST_TOKENS.lg}px;
  --dsw-radius-xl: ${HOST_TOKENS.xl}px;
  --dsw-radius-panel: ${HOST_TOKENS.panel}px;
}`;
// Same scoped shape rule as the host's corner-shape stylesheet.
const HOST_CORNER_SHAPE_CSS = `@supports (corner-shape: superellipse(1.5)) {
  :root { --dsw-corner-shape: superellipse(1.5); }
  *, *::before, *::after { corner-shape: var(--dsw-corner-shape); }
}`;

const SCALES = [
  {
    id: "standard",
    label: "standard (lg 16 / md 12 / sm 8 / xs 4)",
    expected: { ...HOST_TOKENS },
    codex: null,
  },
  {
    id: "sharp",
    label: "hard/sharp (lg 8 / md 6 / sm 4 / xs 2)",
    expected: { xs: 2, sm: 4, md: 6, lg: 8, xl: 10, panel: 12 },
    codex: { xs: 2, sm: 4, md: 6, lg: 8, xl: 10, panel: 12 },
  },
  {
    id: "soft",
    label: "soft (lg 20 / md 14 / sm 10 / xs 6)",
    expected: { xs: 6, sm: 10, md: 14, lg: 20, xl: 24, panel: 32 },
    codex: { xs: 6, sm: 10, md: 14, lg: 20, xl: 24, panel: 32 },
  },
];
const FALLBACK_SCALE = {
  id: "fallback",
  label: "fallback (host tokens removed)",
  expected: { ...HOST_TOKENS },
};

// Elements actually present in the list view of the host fixture.
const LIST_SPECS = [
  { key: "dock", selector: PANEL, role: "dock" },
  { key: "row", selector: ".samx-row", role: "block" },
  { key: "tab", selector: ".samx-tab", role: "action-top" },
  { key: "collapse", selector: ".samx-collapse", role: "control" },
  { key: "mark", selector: ".samx-mark", role: "control" },
  { key: "status", selector: ".samx-status", role: "round-50" },
  { key: "pill", selector: ".samx-pill", role: "round-999" },
  { key: "tabCount", selector: ".samx-tab-n", role: "round-999" },
  { key: "resizer", selector: ".sam-resizer", pseudo: "::before", role: "round-999" },
  { key: "tabIndicator", selector: '.samx-tab[aria-selected="true"]', pseudo: "::after", role: "indicator" },
  { key: "adjacentRow", selector: ".samx-row + .samx-row", role: "adjacent" },
];

// Elements in the default (self-report) detail view, after the optional note
// field is opened so the textarea is actually rendered.
const DETAIL_SPECS = [
  { key: "back", selector: ".samx-back", role: "control" },
  { key: "detailTab", selector: '.samx-detail-tab[aria-selected="true"]', role: "action-top" },
  { key: "detailTabIndicator", selector: '.samx-detail-tab[aria-selected="true"]', pseudo: "::after", role: "indicator" },
  { key: "artifact", selector: ".artifact", role: "block" },
  { key: "fileIcon", selector: ".file-icon", role: "control" },
  { key: "noteToggle", selector: ".samx-note-toggle", role: "control" },
  { key: "noteField", selector: ".review-form textarea", role: "block" },
  { key: "accept", selector: ".samx-foot .review-form .btn-accept", role: "action" },
  { key: "reject", selector: ".samx-foot .review-form .btn-reject", role: "action" },
];

// Common detail pieces plus evidence rows, chips and badge.
const EVIDENCE_SPECS = [
  { key: "back", selector: ".samx-back", role: "control" },
  { key: "detailTab", selector: '.samx-detail-tab[aria-selected="true"]', role: "action-top" },
  { key: "detailTabIndicator", selector: '.samx-detail-tab[aria-selected="true"]', pseudo: "::after", role: "indicator" },
  { key: "noteToggle", selector: ".samx-note-toggle", role: "control" },
  { key: "noteField", selector: ".review-form textarea", role: "block" },
  { key: "accept", selector: ".samx-foot .review-form .btn-accept", role: "action" },
  { key: "reject", selector: ".samx-foot .review-form .btn-reject", role: "action" },
  { key: "evidenceRow", selector: ".evidence-row", role: "control" },
  { key: "evidenceKind", selector: ".evidence-kind", role: "chip" },
  { key: "evidenceBadge", selector: ".evidence-badge", role: "round-999" },
];

function parseArgs(argv) {
  const options = { screenshotDir: DEFAULT_SHOT_DIR };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--screenshot-dir") {
      const value = argv[i + 1];
      if (!value) throw new Error("--screenshot-dir needs a path");
      options.screenshotDir = path.resolve(value);
      i += 1;
    } else if (arg === "--help" || arg === "-h") {
      console.log("Usage: node tools/verify-radius-tokens.mjs [--screenshot-dir <dir>]");
      process.exit(0);
    } else {
      throw new Error(`unknown argument: ${arg}`);
    }
  }
  return options;
}

const checks = [];
let passed = 0;
let failed = 0;

function check(id, label, ok, detail = "") {
  const entry = { id, label, ok: Boolean(ok), detail: String(detail === undefined ? "" : detail) };
  checks.push(entry);
  if (entry.ok) passed += 1;
  else failed += 1;
  const suffix = entry.detail ? ` — ${entry.detail}` : "";
  console.log(`  ${entry.ok ? "PASS" : "FAIL"}  ${id} · ${label}${suffix}`);
}

function isRoundRole(role) {
  return role === "round-50" || role === "round-999";
}

function isRoundShape(value) {
  return value === "round" || value === "superellipse(1)";
}

function expectedRadii(expected, role) {
  const { xs, sm, md } = expected;
  const px = (value) => `${value}px`;
  switch (role) {
    case "dock":
      return [px(expected.lg), px(expected.lg), px(expected.lg), px(expected.lg)];
    case "block":
    case "action":
      return [px(md), px(md), px(md), px(md)];
    case "control":
      return [px(sm), px(sm), px(sm), px(sm)];
    case "chip":
      return [px(xs), px(xs), px(xs), px(xs)];
    case "action-top":
      return [px(md), px(md), "0px", "0px"];
    case "round-50":
      return ["50%", "50%", "50%", "50%"];
    case "round-999":
      return ["999px", "999px", "999px", "999px"];
    case "indicator":
      return ["2px", "2px", "0px", "0px"];
    case "adjacent":
      return ["0px", "0px", px(md), px(md)];
    default:
      throw new Error(`unknown radius role: ${role}`);
  }
}

async function readTokens(page) {
  return page.evaluate(`(() => {
    const names = ["xs", "sm", "md", "lg", "xl", "panel"];
    const grab = (cs) => Object.fromEntries(names.map((name) => [name, cs.getPropertyValue("--dsw-radius-" + name).trim()]));
    return {
      root: grab(getComputedStyle(document.documentElement)),
      body: grab(getComputedStyle(document.body)),
    };
  })()`);
}

async function readSpecs(page, specs) {
  return page.evaluate(`(() => {
    const specs = ${JSON.stringify(specs)};
    const out = {};
    for (const spec of specs) {
      const el = document.querySelector(spec.selector);
      if (!el) {
        out[spec.key] = null;
        continue;
      }
      const cs = spec.pseudo ? getComputedStyle(el, spec.pseudo) : getComputedStyle(el);
      out[spec.key] = {
        selector: spec.selector,
        pseudo: spec.pseudo || null,
        radii: [cs.borderTopLeftRadius, cs.borderTopRightRadius, cs.borderBottomLeftRadius, cs.borderBottomRightRadius],
        cornerShape: cs.getPropertyValue("corner-shape").trim(),
        display: cs.display,
      };
    }
    return out;
  })()`);
}

function auditSpecs(id, label, specs, values, expected) {
  const mismatches = [];
  for (const spec of specs) {
    const got = values[spec.key];
    if (!got) {
      mismatches.push(`${spec.key}: ${spec.selector}${spec.pseudo || ""} missing`);
      continue;
    }
    const want = expectedRadii(expected, spec.role);
    if (got.radii.join("|") !== want.join("|")) {
      mismatches.push(`${spec.key}: got ${got.radii.join(" ")}, want ${want.join(" ")}`);
    }
    if (isRoundRole(spec.role)) {
      if (!isRoundShape(got.cornerShape)) {
        mismatches.push(`${spec.key}: corner-shape ${got.cornerShape || "(empty)"}, want round`);
      }
    } else if (got.cornerShape !== "superellipse(1.5)") {
      mismatches.push(`${spec.key}: corner-shape ${got.cornerShape || "(empty)"}, want superellipse(1.5)`);
    }
  }
  const detail = mismatches.length
    ? mismatches.join("; ")
    : `${specs.length} elements match (${specs.map((spec) => `${spec.key} ${values[spec.key].radii[0]}`).join(", ")})`;
  check(id, label, mismatches.length === 0, detail);
  return mismatches.length === 0;
}

async function installHostFixtures(page) {
  await page.evaluate(`(() => {
    const put = (id, css) => {
      let style = document.getElementById(id);
      if (!style) {
        style = document.createElement("style");
        style.id = id;
        document.head.appendChild(style);
      }
      style.textContent = css;
    };
    put("sam-radius-verify-host-tokens", ${JSON.stringify(HOST_TOKENS_CSS)});
    put("sam-radius-verify-host-shape", ${JSON.stringify(HOST_CORNER_SHAPE_CSS)});
    return true;
  })()`);
  await page.evaluate(FRAME);
}

async function applyScale(page, scale) {
  await page.evaluate(`(() => {
    const id = "sam-radius-verify-codex";
    let style = document.getElementById(id);
    const values = ${JSON.stringify(scale.codex)};
    if (!values) {
      if (style) style.remove();
      return true;
    }
    if (!style) {
      style = document.createElement("style");
      style.id = id;
      document.head.appendChild(style);
    }
    style.textContent = "body { " + Object.entries(values)
      .map(([name, value]) => "--dsw-radius-" + name + ": " + value + "px !important;")
      .join(" ") + " }";
    return true;
  })()`);
  await page.evaluate(FRAME);
  await sleep(80);
}

async function setCollapsed(page, collapsed) {
  const state = await page.evaluate(`document.querySelector(${JSON.stringify(PANEL)}).classList.contains("is-collapsed")`);
  if (state === collapsed) return;
  await page.evaluate("document.querySelector('[data-sam-panel-collapse]').click()");
  await page.waitFor(`document.querySelector(${JSON.stringify(PANEL)}).classList.contains("is-collapsed") === ${collapsed}`, {
    label: collapsed ? "dock collapsed" : "dock expanded",
  });
  await sleep(260);
}

async function openDetail(page) {
  await page.evaluate("document.querySelector('[data-sam-open]').click()");
  await page.waitFor(`document.querySelector(${JSON.stringify(PANEL)}).getAttribute("data-view") === "detail"`, {
    label: "detail view opened",
  });
  await sleep(220);
}

async function openNote(page) {
  const alreadyOpen = await page.evaluate("document.querySelector('.samx-review-form').getAttribute('data-note-open') === 'true'");
  if (!alreadyOpen) {
    await page.evaluate("document.querySelector('.samx-note-toggle').click()");
    await page.waitFor("document.querySelector('.samx-review-form').getAttribute('data-note-open') === 'true'", {
      label: "optional note opened",
    });
    await sleep(160);
  }
}

async function openEvidenceTab(page) {
  await page.evaluate("document.querySelector('[data-sam-detail-tab=\"evidence\"]').click()");
  await page.waitFor("document.querySelector('[data-sam-detail-panel=\"evidence\"]') !== null", {
    label: "evidence tab opened",
  });
  await sleep(120);
}

async function backToList(page) {
  await page.evaluate("document.querySelector('[data-sam-back]').click()");
  await page.waitFor(`document.querySelector(${JSON.stringify(PANEL)}).getAttribute("data-view") === "list"`, {
    label: "back to list",
  });
  await page.waitFor("document.querySelector('.samx-row') !== null", { label: "list rows remounted" });
  await sleep(160);
}

async function capture(page, screenshotDir, name, state, scaleId, screenshots) {
  const filePath = path.join(screenshotDir, name);
  const metrics = await page.screenshotPng(filePath);
  screenshots.push({ scale: scaleId, state, path: filePath, width: metrics.width, height: metrics.height });
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const screenshotDir = options.screenshotDir;
  fs.mkdirSync(screenshotDir, { recursive: true });

  console.log("SAM dock radius-token verification — real Chromium over CDP");
  console.log(`screenshot dir: ${screenshotDir}`);

  const report = {
    name: "SAM dock radius-token verification",
    startedAt: new Date().toISOString(),
    viewport: VIEWPORT,
    screenshotDir,
    screenshots: [],
    scales: {},
    fallback: null,
    lifecycle: null,
    engine: null,
    pageErrors: [],
    harnessErrors: [],
    checks: [],
    summary: null,
  };
  const screenshots = report.screenshots;

  let server = null;
  let chrome = null;
  let page = null;
  let fatal = null;

  try {
    server = await startHarnessServer(REPO_ROOT);
    chrome = await launchChrome();
    page = await openHarnessPage(chrome, server.baseUrl);
    report.engine = {
      binary: chrome.binary,
      userAgent: await page.evaluate("navigator.userAgent"),
      supportsCornerShape: await page.evaluate(
        "CSS.supports('corner-shape', 'superellipse(1.5)') && CSS.supports('corner-shape', 'round')",
      ),
    };
    await page.setViewport(VIEWPORT.width, VIEWPORT.height);
    await page.goto(`${server.baseUrl}${HOST_PATH}`);
    await page.waitFor(`document.querySelector(${JSON.stringify(PANEL)}) !== null`, { label: "dock mounted" });

    const boot = await page.evaluate(`(() => {
      const style = document.querySelector("#sam-client-style");
      const rows = document.querySelectorAll("[data-sam-open]");
      return {
        ready: Boolean(window.__samHarness && window.__samHarness.ready === true),
        rows: rows.length,
        styleLoaded: Boolean(style && style.textContent.includes("--sam-r-dock") && style.textContent.includes("corner-shape: round")),
        styleLength: style ? style.textContent.length : 0,
      };
    })()`);
    check(
      "boot.mount",
      "the real client.js renders the list with the real SAM stylesheet",
      boot.ready && boot.rows === 3 && boot.styleLoaded,
      JSON.stringify(boot),
    );
    check(
      "engine.corner-shape",
      "Chromium supports corner-shape: superellipse(1.5) and round",
      report.engine.supportsCornerShape,
      report.engine.userAgent,
    );

    await installHostFixtures(page);
    await page.evaluate(`(() => {
      window.__samRadiusSentinel = { token: "same-page", panel: document.querySelector(${JSON.stringify(PANEL)}) };
      return true;
    })()`);
    const firstTokens = await readTokens(page);
    report.scales.standard = { expected: SCALES[0].expected, tokens: firstTokens };
    check(
      "fixture.host-tokens",
      "synthetic host base tokens and superellipse rule are installed on :root",
      firstTokens.root.lg === "16px" && firstTokens.root.panel === "28px" && firstTokens.body.lg === "16px",
      `root lg=${firstTokens.root.lg}, panel=${firstTokens.root.panel}; body lg=${firstTokens.body.lg}`,
    );

    for (const scale of SCALES) {
      if (!report.scales[scale.id]) report.scales[scale.id] = { expected: scale.expected, screenshots: {} };
      const run = report.scales[scale.id];
      run.screenshots = run.screenshots || {};

      const beforeNode = await page.evaluate(`(() => {
        const sentinel = window.__samRadiusSentinel;
        return Boolean(sentinel && sentinel.panel === document.querySelector(${JSON.stringify(PANEL)}));
      })()`);
      await applyScale(page, scale);

      const tokens = await readTokens(page);
      const wantedBody = Object.fromEntries(Object.entries(scale.expected).map(([name, value]) => [name, `${value}px`]));
      const wantedRoot = Object.fromEntries(Object.entries(HOST_TOKENS).map(([name, value]) => [name, `${value}px`]));
      const bodyOk = Object.keys(wantedBody).every((name) => tokens.body[name] === wantedBody[name]);
      const rootOk = Object.keys(wantedRoot).every((name) => tokens.root[name] === wantedRoot[name]);
      run.tokens = tokens;
      run.bodyTokenMatch = bodyOk;
      run.rootTokenMatch = rootOk;
      run.nodeStableBefore = beforeNode;
      const tokenDetail = bodyOk
        ? `body lg ${tokens.body.lg}, md ${tokens.body.md}, sm ${tokens.body.sm}, xs ${tokens.body.xs}, panel ${tokens.body.panel}`
        : `body=${JSON.stringify(tokens.body)}`;
      check(
        `${scale.id}.tokens`,
        `${scale.label} · host radius presets resolve on body and root defaults stay untouched`,
        bodyOk && rootOk,
        tokenDetail,
      );

      // Expanded list dock + every internal role visible in the list.
      const list = await readSpecs(page, LIST_SPECS);
      run.list = list;
      run.nodeStableAfter = await page.evaluate(`(() => {
        const sentinel = window.__samRadiusSentinel;
        return Boolean(sentinel && sentinel.panel === document.querySelector(${JSON.stringify(PANEL)}));
      })()`);
      auditSpecs(
        `${scale.id}.list`,
        `${scale.label} · expanded list: dock lg, blocks/actions md, controls sm, full-round round, indicator/zero seam intact`,
        LIST_SPECS,
        list,
        scale.expected,
      );
      await capture(page, screenshotDir, `${scale.id}-expanded.png`, "expanded", scale.id, screenshots);
      run.screenshots.expanded = path.join(screenshotDir, `${scale.id}-expanded.png`);

      // Collapsed dock: same radius on all four corners (no 14px override).
      await setCollapsed(page, true);
      const collapsed = await readSpecs(page, [{ key: "dock", selector: PANEL, role: "dock" }]);
      run.collapsed = collapsed;
      auditSpecs(
        `${scale.id}.collapsed`,
        `${scale.label} · collapsed dock keeps the same four lg corners as expanded`,
        [{ key: "dock", selector: PANEL, role: "dock" }],
        collapsed,
        scale.expected,
      );
      await capture(page, screenshotDir, `${scale.id}-collapsed.png`, "collapsed", scale.id, screenshots);
      run.screenshots.collapsed = path.join(screenshotDir, `${scale.id}-collapsed.png`);
      await setCollapsed(page, false);

      // Detail view: artifact block, icon/control, textarea block, footer buttons
      // action, detail tab action + indicator, file icon/chip in evidence.
      await openDetail(page);
      await openNote(page);
      const detail = await readSpecs(page, DETAIL_SPECS);
      run.detail = detail;
      auditSpecs(
        `${scale.id}.detail`,
        `${scale.label} · detail: artifact/textarea md, controls sm, footer actions md, detail indicator 2px`,
        DETAIL_SPECS,
        detail,
        scale.expected,
      );
      await openEvidenceTab(page);
      const evidence = await readSpecs(page, EVIDENCE_SPECS);
      run.evidence = evidence;
      auditSpecs(
        `${scale.id}.evidence`,
        `${scale.label} · evidence: rows sm, kinds xs, badge round, detail tab action + indicator`,
        EVIDENCE_SPECS,
        evidence,
        scale.expected,
      );
      await backToList(page);
    }

    // One page, one dock node: changing tokens never reloaded or remounted.
    const lifecycle = await page.evaluate(`(() => {
      const sentinel = window.__samRadiusSentinel;
      return {
        alive: Boolean(sentinel),
        sameDockNode: Boolean(sentinel && sentinel.panel === document.querySelector(${JSON.stringify(PANEL)})),
        navigationEntries: performance.getEntriesByType("navigation").length,
        view: document.querySelector(${JSON.stringify(PANEL)}).getAttribute("data-view"),
        collapsed: document.querySelector(${JSON.stringify(PANEL)}).classList.contains("is-collapsed"),
      };
    })()`);
    report.lifecycle = lifecycle;
    check(
      "lifecycle.no-reload-remount",
      "all three token scales ran on the same page and the same dock DOM node, and the list state was restored",
      lifecycle.alive && lifecycle.sameDockNode && lifecycle.navigationEntries === 1 && lifecycle.view === "list" && lifecycle.collapsed === false,
      JSON.stringify(lifecycle),
    );

    // Fallback: remove the host token fixture and the codex override style.
    // The alias declarations in client.js must carry their own host defaults.
    await page.evaluate(`(() => {
      const tokens = document.getElementById("sam-radius-verify-host-tokens");
      const codex = document.getElementById("sam-radius-verify-codex");
      if (tokens) tokens.remove();
      if (codex) codex.remove();
      return true;
    })()`);
    await page.evaluate(FRAME);
    await sleep(80);
    const fallbackTokens = await readTokens(page);
    const tokensAbsent = [...Object.values(fallbackTokens.root), ...Object.values(fallbackTokens.body)].every((value) => value === "");
    check(
      "fallback.tokens-removed",
      "all --dsw-radius-* tokens are absent before measuring the SAM aliases' fallbacks",
      tokensAbsent,
      `root=${JSON.stringify(fallbackTokens.root)} body=${JSON.stringify(fallbackTokens.body)}`,
    );

    const fallback = { expected: FALLBACK_SCALE.expected, tokens: fallbackTokens };
    const fallbackList = await readSpecs(page, LIST_SPECS);
    fallback.list = fallbackList;
    auditSpecs(
      "fallback.list",
      "fallback · list dock 16px, rows/tabs 12px, controls 8px, round/indicator intact without host tokens",
      LIST_SPECS,
      fallbackList,
      FALLBACK_SCALE.expected,
    );
    await openDetail(page);
    await openNote(page);
    const fallbackDetail = await readSpecs(page, DETAIL_SPECS);
    fallback.detail = fallbackDetail;
    auditSpecs(
      "fallback.detail",
      "fallback · detail artifact/textarea 12px, controls 8px, actions 12px",
      DETAIL_SPECS,
      fallbackDetail,
      FALLBACK_SCALE.expected,
    );
    await openEvidenceTab(page);
    const fallbackEvidence = await readSpecs(page, EVIDENCE_SPECS);
    fallback.evidence = fallbackEvidence;
    auditSpecs(
      "fallback.evidence",
      "fallback · evidence kinds keep their 4px chip radius without host tokens",
      EVIDENCE_SPECS,
      fallbackEvidence,
      FALLBACK_SCALE.expected,
    );
    await backToList(page);
    report.fallback = fallback;

    // The CSSOM contract for things that are pseudo/paint-only: scrollbar
    // thumbs stay 999px; no raw non-zero radius is left for the 2px indicator.
    const cssom = await page.evaluate(`(() => {
      const out = { scrollbarThumbs: [], scrollbarCount: 0, roundRuleCount: 0, radiusRuleCount: 0 };
      const walk = (rules) => {
        for (const rule of rules) {
          if (rule.cssRules && rule.cssRules.length) walk(rule.cssRules);
          if (!rule.selectorText || !rule.style) continue;
          const selector = rule.selectorText;
          const radius = rule.style.borderRadius || "";
          if (radius) out.radiusRuleCount += 1;
          if (rule.style.cornerShape === "round") out.roundRuleCount += 1;
          if (
            selector.includes(".samx-list::-webkit-scrollbar-thumb")
            || selector.includes(".samx-detail-scroll::-webkit-scrollbar-thumb")
          ) {
            out.scrollbarCount += 1;
            out.scrollbarThumbs.push({ selector, radius });
          }
        }
      };
      for (const sheet of document.styleSheets) {
        try {
          walk(sheet.cssRules);
        } catch {
          // The synthetic harness has no cross-origin stylesheets; ignore if one appears.
        }
      }
      return out;
    })()`);
    const scrollbarOk =
      cssom.scrollbarThumbs.length > 0
      && cssom.scrollbarThumbs.some((entry) => entry.selector.includes(".samx-list::-webkit-scrollbar-thumb"))
      && cssom.scrollbarThumbs.some((entry) => entry.selector.includes(".samx-detail-scroll::-webkit-scrollbar-thumb"))
      && cssom.scrollbarThumbs.every((entry) => entry.radius === "999px");
    check(
      "cssom.scrollbar-round",
      "the list/detail scrollbar thumb rules remain 999px in the loaded CSSOM",
      scrollbarOk,
      `${cssom.scrollbarThumbs.length} rules: ${cssom.scrollbarThumbs.map((entry) => `${entry.selector.split(",")[0].trim()} → ${entry.radius}`).join("; ")}`,
    );

    report.pageErrors = page.errors.slice();
    report.harnessErrors = (await page.evaluate("(window.__samHarness && window.__samHarness.errors) || []")) || [];
    check(
      "errors.clean",
      "no console exception or harness error through the whole token/swatch path",
      report.pageErrors.length === 0 && report.harnessErrors.length === 0,
      `page=${report.pageErrors.length}, harness=${report.harnessErrors.length}`,
    );
  } catch (error) {
    fatal = error;
    check("harness.fatal", "verification aborted", false, error && error.stack ? error.stack.split("\n")[0] : String(error));
    console.error(error);
  } finally {
    if (page) report.pageErrors = page.errors.slice();
    report.finishedAt = new Date().toISOString();
    report.checks = checks;
    report.summary = {
      total: checks.length,
      passed,
      failed,
      failures: checks.filter((entry) => !entry.ok).map((entry) => entry.id),
    };
    const reportPath = path.join(screenshotDir, "report.json");
    fs.writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`);
    try {
      if (page) await page.close();
    } catch {
      // Page may already be gone.
    }
    try {
      if (chrome) await chrome.close();
    } catch {
      // Chrome may already be gone.
    }
    try {
      if (server) await server.close();
    } catch {
      // Server may already be gone.
    }
    const verdict = failed === 0 ? "PASS" : "FAIL";
    console.log(`\n${verdict}  radius-token verification · ${passed}/${checks.length} checks passed`);
    console.log(`report: ${reportPath}`);
    console.log(`screenshots: ${screenshots.length} in ${screenshotDir}`);
    if (fatal) process.exitCode = 1;
    else if (failed > 0) process.exitCode = 1;
  }
}

await main();
