#!/usr/bin/env node
// Render the documentation close-ups of the SAM work-item dock from the real
// client.js, over CDP, with synthetic data only.
//
// Usage: node tools/render-effect-dock.mjs [--lang both|zh|en] [--out-dir docs]
//
// Direction A has two surfaces that matter in the docs: the list (clickable
// status tabs and scan-friendly rows) and the opened detail (reading height,
// fixed decision footer). Both are captured per language. The page height is
// found dynamically from the live document's scrollHeight until it stabilises;
// no screenshot coordinates are used to pick the height. The opened detail is a
// real reading pane: its body may scroll while the footer stays fixed, so the
// script asserts the footer geometry instead of trying to unclip the scroll
// body. PNGs are written to docs/effect-workitem-list.* and
// docs/effect-workitem-dock.*.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  EXPECTED_ACCEPTED_COUNT,
  EXPECTED_ROW_COUNT,
  PENDING_ID,
  REPO_ROOT,
  launchChrome,
  openHarnessPage,
  startHarnessServer,
} from "./ui-cdp.mjs";

const WIDTH = 1440;
const INITIAL_HEIGHT = 900;
const LANG_SUFFIX = { zh: "zh-CN", en: "en" };
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function parseArgs(argv) {
  let langs = ["zh", "en"];
  let outDir = path.join(REPO_ROOT, "docs");
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--lang") {
      const value = argv[index + 1];
      if (value === "both") langs = ["zh", "en"];
      else if (value === "zh" || value === "en") langs = [value];
      else throw new Error(`Unknown --lang value: ${value}`);
      index += 1;
    } else if (arg === "--out-dir") {
      outDir = path.resolve(argv[index + 1]);
      index += 1;
    }
  }
  return { langs, outDir };
}

// The docs variant is an illustration, not a host shell: it deliberately has
// no composer card, conversation scroller, or phase ancestor for
// HostGeometryAdapter to bind. Its S-02 degradation diagnostics are expected
// here; every other console or harness error remains fatal.
const DOCS_GEOMETRY_DIAGNOSTICS = new Set([
  "sam.geometry.missingAnchor:card",
  "sam.geometry.missingAnchor:phaseRoot",
  "sam.geometry.missingAnchor:scroller",
]);

function unexpectedErrors(page, state) {
  return [...new Set([...page.errors, ...(state.harnessErrors || [])])]
    .filter((error) => !DOCS_GEOMETRY_DIAGNOSTICS.has(error));
}

const FACTS = `(() => {
  const round = (value) => Math.round(value * 100) / 100;
  const rect = (element) => {
    if (!element) return null;
    const r = element.getBoundingClientRect();
    return { x: round(r.x), y: round(r.y), width: round(r.width), height: round(r.height), right: round(r.right), bottom: round(r.bottom) };
  };
  const root = document.documentElement;
  const panel = document.querySelector('[data-sam-panel]');
  if (!panel) return { missingPanel: true, errors: (window.__samHarness && window.__samHarness.errors) || [] };
  const footer = panel.querySelector('.samx-foot');
  const scroll = panel.querySelector('.samx-detail-scroll');
  const resizer = panel.querySelector('[data-sam-resizer]');
  const tabs = Array.from(panel.querySelectorAll('[data-sam-tab]')).map((tab) => ({
    key: tab.getAttribute('data-sam-tab'),
    text: (tab.textContent || '').trim(),
    selected: tab.getAttribute('aria-selected') === 'true',
  }));
  return {
    viewport: { width: innerWidth, height: innerHeight },
    document: {
      clientWidth: root.clientWidth,
      scrollWidth: root.scrollWidth,
      scrollHeight: root.scrollHeight,
      bodyScrollHeight: document.body.scrollHeight,
    },
    view: panel.getAttribute('data-view'),
    detailId: panel.getAttribute('data-sam-detail'),
    panel: rect(panel),
    scroll: scroll ? { clientHeight: scroll.clientHeight, scrollHeight: scroll.scrollHeight } : null,
    footer: rect(footer),
    footerDisplay: footer ? getComputedStyle(footer).display : null,
    footerPosition: footer ? getComputedStyle(footer).position : null,
    resizerDisplay: resizer ? getComputedStyle(resizer).display : null,
    tabs,
    detailTabs: Array.from(panel.querySelectorAll('[data-sam-detail-tab]')).map((tab) => ({
      key: tab.getAttribute('data-sam-detail-tab'),
      text: (tab.textContent || '').trim(),
      selected: tab.getAttribute('aria-selected') === 'true',
    })),
    rows: Array.from(panel.querySelectorAll('[data-sam-open]')).map((row) => ({
      id: row.getAttribute('data-sam-workitem'),
      text: (row.textContent || '').replace(/\\s+/g, ' ').trim(),
    })),
    styleLoaded: Boolean(document.querySelector('#sam-client-style') && document.querySelector('#sam-client-style').textContent.length > 1000),
    harnessErrors: (window.__samHarness && window.__samHarness.errors) || [],
  };
})()`;

async function facts(page) {
  return page.evaluate(FACTS);
}

async function fitHeightToContent(page, lang, log) {
  let height = INITIAL_HEIGHT;
  let stable = false;
  for (let attempt = 1; attempt <= 8; attempt += 1) {
    await page.setViewport(WIDTH, height);
    await page.evaluate("window.scrollTo(0, 0); true");
    await sleep(80);
    const measured = await page.evaluate(`(() => {
      const root = document.documentElement;
      const panel = document.querySelector('[data-sam-panel]');
      const scroll = panel && panel.querySelector('.samx-detail-scroll');
      return {
        viewportWidth: innerWidth,
        viewportHeight: innerHeight,
        scrollWidth: root.scrollWidth,
        clientWidth: root.clientWidth,
        scrollHeight: root.scrollHeight,
        bodyScrollHeight: document.body.scrollHeight,
        panelHeight: panel ? panel.getBoundingClientRect().height : null,
        detailScroll: scroll ? { clientHeight: scroll.clientHeight, scrollHeight: scroll.scrollHeight } : null,
      };
    })()`);
    log.push({ attempt, viewportHeight: height, ...measured });
    if (measured.scrollWidth > WIDTH + 1 || measured.clientWidth !== WIDTH) {
      throw new Error(`Unexpected horizontal document size for ${lang} at ${height}px: ${JSON.stringify(measured)}`);
    }
    // The detail body is allowed to scroll inside its reading pane. The page
    // itself must fit the measured viewport once the footer and legend end.
    // body.scrollHeight is the intrinsic content height; documentElement's
    // scrollHeight is clamped to the viewport, so the intrinsic value drives
    // the fit (same contract as the pre-Direction-A illustration).
    const target = measured.bodyScrollHeight;
    if (Math.abs(target - height) <= 1) {
      stable = true;
      break;
    }
    if (target < 320) throw new Error(`Refusing implausibly small document height ${target} for ${lang}`);
    height = target;
  }
  if (!stable) throw new Error(`Could not stabilise the docs viewport height for ${lang}: ${JSON.stringify(log)}`);
  const final = await facts(page);
  const overflow = final.document.scrollWidth - final.document.clientWidth;
  if (final.viewport.height !== height || final.document.scrollHeight > height + 1 || overflow > 1) {
    throw new Error(`Docs page not settled for ${lang}: ${JSON.stringify({ height, document: final.document })}`);
  }
  return { height, final, log };
}

async function blurAndTop(page) {
  await page.evaluate("document.activeElement && document.activeElement.blur && document.activeElement.blur(); window.scrollTo(0, 0); true");
}

async function assertPageChrome(page, state, height, lang) {
  const lastChild = await page.evaluate(`(() => {
    const footer = document.querySelector('.endline');
    return footer ? footer.getBoundingClientRect().bottom : null;
  })()`);
  if (lastChild === null || lastChild > height || lastChild < height - 80) {
    throw new Error(`The footer does not end near the measured document bottom for ${lang}: footer=${lastChild}, height=${height}`);
  }
  if (state.view === "list") {
    if (state.rows.length !== EXPECTED_ROW_COUNT) throw new Error(`Unexpected active row count for ${lang}: ${JSON.stringify(state.rows)}`);
    const accepted = state.tabs.find((tab) => tab.key === "accepted");
    if (accepted && !accepted.text.includes(String(EXPECTED_ACCEPTED_COUNT))) throw new Error(`Unexpected accepted count for ${lang}: ${accepted.text}`);
    if (state.footer) throw new Error(`The list view unexpectedly renders the decision footer for ${lang}`);
    const pending = state.rows.find((row) => row.id === PENDING_ID);
    if (!pending || !pending.text.includes("项产物") && !pending.text.includes("artifact")) {
      throw new Error(`The list row no longer explains why it is waiting for ${lang}: ${pending && pending.text}`);
    }
  } else {
    if (state.view !== "detail" || state.detailId !== PENDING_ID) throw new Error(`Detail did not open ${PENDING_ID} for ${lang}`);
    if (!state.footer || state.footer.height >= 80) throw new Error(`The decision footer is missing or too tall for ${lang}: ${JSON.stringify(state.footer)}`);
    if (state.footer.bottom > state.panel.bottom + 0.5 || state.footer.bottom > state.viewport.height + 0.5) {
      throw new Error(`The decision footer is outside the panel/viewport for ${lang}: ${JSON.stringify({ footer: state.footer, panel: state.panel, viewport: state.viewport })}`);
    }
    if (state.resizerDisplay && state.resizerDisplay !== "none") throw new Error(`The resizer is still visible in detail for ${lang}`);
    if (state.scroll && state.scroll.scrollHeight - state.scroll.clientHeight > 4) {
      // Expected for a low viewport: this is the reading pane, not clipping.
      // Recorded in the summary so reviewers can see how much is scrollable.
    } else if (!state.scroll) {
      throw new Error(`The detail reading pane is missing for ${lang}`);
    }
    const active = state.detailTabs.find((tab) => tab.selected);
    if (!active || active.key !== "summary") throw new Error(`The opened detail does not start on Summary for ${lang}: ${JSON.stringify(state.detailTabs)}`);
  }
}

async function capture(page, outDir, name, lang, height) {
  const pngPath = path.join(outDir, `${name}.${LANG_SUFFIX[lang]}.png`);
  const png = await page.screenshotPng(pngPath);
  if (png.width !== WIDTH || png.height !== height) {
    throw new Error(`Screenshot dimensions differ from measured document for ${lang}/${name}: png=${JSON.stringify(png)} expected=${WIDTH}x${height}`);
  }
  return { png: path.relative(REPO_ROOT, pngPath), pngBytes: fs.statSync(pngPath).size };
}

async function renderLanguage(page, baseUrl, lang, outDir) {
  const log = [];
  await page.setViewport(WIDTH, INITIAL_HEIGHT);
  await page.goto(`${baseUrl}/harness?lang=${lang}&variant=docs`);
  await page.waitFor("Boolean(document.querySelector('[data-sam-panel]'))", { label: "docs panel" });
  await sleep(300);
  let state = await facts(page);
  const errors0 = unexpectedErrors(page, state);
  if (errors0.length) throw new Error(`Console or harness errors on docs load for ${lang}: ${JSON.stringify(errors0)}`);
  if (!state.styleLoaded) throw new Error(`Client stylesheet missing for ${lang}`);
  if (state.view !== "list") throw new Error(`Docs harness did not start in list view for ${lang}`);

  // 1. List close-up: status tabs as navigation, scan-friendly rows.
  await blurAndTop(page);
  let fitted = await fitHeightToContent(page, lang, log);
  state = fitted.final;
  await assertPageChrome(page, state, fitted.height, lang);
  const listSummary = {
    lang,
    view: "list",
    width: WIDTH,
    height: fitted.height,
    tabs: state.tabs,
    rows: state.rows,
    ...(await capture(page, outDir, "effect-workitem-list", lang, fitted.height)),
  };

  // 2. Detail close-up: default Summary tab, note collapsed, fixed footer.
  await page.evaluate(`document.querySelector('[data-sam-open="${PENDING_ID}"]').click(); true`);
  await page.waitFor(`document.querySelector('[data-sam-panel]').getAttribute('data-view') === 'detail'`, { label: "detail view" });
  await sleep(360);
  state = await facts(page);
  if (state.errors && state.errors.length) throw new Error(`Harness error opening detail for ${lang}: ${JSON.stringify(state.errors)}`);
  await blurAndTop(page);
  fitted = await fitHeightToContent(page, lang, log);
  state = fitted.final;
  await assertPageChrome(page, state, fitted.height, lang);
  state = await facts(page);
  const errors = unexpectedErrors(page, state);
  if (errors.length) throw new Error(`Console or harness errors while rendering ${lang}: ${JSON.stringify(errors)}`);

  const detailSummary = {
    lang,
    view: "detail",
    width: WIDTH,
    height: fitted.height,
    detailId: state.detailId,
    panel: state.panel,
    detailScroll: state.scroll,
    footer: state.footer,
    footerPosition: state.footerPosition,
    detailTabs: state.detailTabs,
    tabs: state.tabs,
    rows: state.rows,
    ...(await capture(page, outDir, "effect-workitem-dock", lang, fitted.height)),
  };

  return { listSummary, detailSummary, log, errors };
}

async function main() {
  const { langs, outDir } = parseArgs(process.argv.slice(2));
  fs.mkdirSync(outDir, { recursive: true });
  const chrome = await launchChrome();
  const server = await startHarnessServer();
  const page = await openHarnessPage(chrome, server.baseUrl);
  try {
    const summaries = [];
    for (const lang of langs) {
      const output = await renderLanguage(page, server.baseUrl, lang, outDir);
      summaries.push(output);
      console.log(`${lang}: ${output.listSummary.png} ${output.listSummary.width}x${output.listSummary.height} · ${output.detailSummary.png} ${output.detailSummary.width}x${output.detailSummary.height}`);
      console.log(`   list tabs: ${output.listSummary.tabs.map((tab) => `${tab.key}=${tab.text}`).join(" · ")}`);
      console.log(`   detail: ${output.detailSummary.detailId} · footer=${output.detailSummary.footer.height}px (${output.detailSummary.footerPosition}) · scroll=${output.detailSummary.detailScroll.clientHeight}/${output.detailSummary.detailScroll.scrollHeight}`);
      console.log(`   layout iterations: ${output.log.map((step) => `${step.viewportHeight}→${Math.max(step.bodyScrollHeight, step.scrollHeight)}`).join(", ")}`);
    }
    console.log(`\nRendered ${summaries.length * 2} documentation close-up${summaries.length === 2 ? "s" : ""} with chrome-headless-shell over CDP, with document height measured from live scrollHeight.`);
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
