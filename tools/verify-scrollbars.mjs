#!/usr/bin/env node
// S-22 acceptance verification: standard scrollbar-width / scrollbar-color
// fallback on the SAM work-item dock, next to the retained ::-webkit-scrollbar*
// rules, in a real Chromium rendering surface.
//
// Usage:
//   node tools/verify-scrollbars.mjs [--screenshot-dir <dir>]
//
// What this proves, through the existing CDP harness (real client.js, no mocks):
//   1. the loaded CSSOM carries `scrollbar-width: thin` and
//      `scrollbar-color: var(--sam-scroll-thumb) transparent` for .samx-list,
//      .samx-detail-scroll and .sam-body, while the WebKit pseudo-element
//      rules are still present; CSS.supports() and getComputedStyle() agree;
//   2. with --hide-scrollbars omitted (launchChrome({ hideScrollbars:false }))
//      Chromium paints a real classic scrollbar: the .samx-list is forced into
//      overflow with test-only synthetic rows, the gutter is measured
//      (offsetWidth - clientWidth), and the screenshot is pixel-sampled for the
//      exact --sam-scroll-thumb token colour;
//   3. a test-only in-page override (`scrollbar-width:auto; scrollbar-color:auto`)
//      changes the rendering (gutter 11px -> 9px, thumb pixels differ), i.e. the
//      standard declarations are effective, not inert;
//   4. the naturally overflowing .samx-detail-scroll behaves the same way, and
//      switching the dock to the dark theme changes the painted token colour;
//   5. the default launchChrome() (--hide-scrollbars) path still reports the
//      same computed styles but paints no scrollbar at all (gutter 0), so the
//      new option did not change the default.
//
// Screenshots and report.json go to os.tmpdir() by default; no binary assets
// are written into the repository. Exit code 0 = PASS, 1 = FAIL.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import { REPO_ROOT, launchChrome, openHarnessPage, startHarnessServer } from "./ui-cdp.mjs";

const HOST_PATH = "/harness?lang=zh&variant=host";
const VIEWPORT = { width: 1440, height: 900 };
const LIST = ".samx-list";
const DETAIL = ".samx-detail-scroll";
const PANEL = "[data-sam-panel]";
const TOKEN_NAME = "--sam-scroll-thumb";
const ADD_ROWS = 40;
const ROW_HEIGHT = 40;
const SUPPRESS_STYLE_ID = "sam-scrollbars-verify-suppress";
const DEFAULT_SHOT_DIR = path.join(os.tmpdir(), "sam-scrollbars-verify");

const FRAME = "new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true))))";

// ---------------------------------------------------------------------------
// CSS colour helpers
// ---------------------------------------------------------------------------

function parseHexRgb(value) {
  const match = /^#([0-9a-f]{6})$/i.exec(String(value || "").trim());
  if (!match) return null;
  return [0, 2, 4].map((offset) => parseInt(match[1].slice(offset, offset + 2), 16));
}

// getComputedStyle().scrollbarColor serialises as "<thumb> <track>", e.g.
// "rgb(203, 191, 169) rgba(0, 0, 0, 0)". "auto" means no standard colour.
function parseScrollbarColor(value) {
  const text = String(value || "").trim();
  if (!text || text === "auto") return null;
  const colors = text.match(/rgba?\([^)]*\)/g) || [];
  if (colors.length !== 2) return null;
  const numbers = colors.map((part) => (part.match(/[\d.]+/g) || []).map(Number));
  return { thumb: numbers[0].slice(0, 3), track: numbers[1] };
}

function sameRgb(a, b) {
  return Boolean(a && b) && a.length >= 3 && b.length >= 3 && a[0] === b[0] && a[1] === b[1] && a[2] === b[2];
}

function describeErrors(list) {
  if (!list || list.length === 0) return "";
  return list.slice(0, 3).join(" | ").slice(0, 300);
}

// ---------------------------------------------------------------------------
// Minimal PNG decoder + scrollbar-strip analyser (Node zlib only).
// Chrome's Page.captureScreenshot gives 8-bit RGB/RGBA PNGs.
// ---------------------------------------------------------------------------

function decodePng(buffer) {
  if (buffer.length < 8 || buffer.readUInt32BE(0) !== 0x89504e47 || buffer.readUInt32BE(4) !== 0x0d0a1a0a) {
    throw new Error("screenshot is not a PNG");
  }
  let offset = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  const idat = [];
  while (offset < buffer.length) {
    const length = buffer.readUInt32BE(offset);
    const type = buffer.toString("ascii", offset + 4, offset + 8);
    const data = buffer.subarray(offset + 8, offset + 8 + length);
    if (type === "IHDR") {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8];
      colorType = data[9];
    } else if (type === "IDAT") {
      idat.push(data);
    } else if (type === "IEND") {
      break;
    }
    offset += 12 + length;
  }
  const channels = colorType === 6 ? 4 : colorType === 2 ? 3 : 0;
  if (!channels || bitDepth !== 8) {
    throw new Error(`unsupported screenshot PNG (colorType=${colorType}, bitDepth=${bitDepth})`);
  }
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const stride = width * channels;
  const pixels = Buffer.alloc(stride * height);
  let previous = Buffer.alloc(stride);
  for (let y = 0; y < height; y += 1) {
    const filter = raw[y * (stride + 1)];
    const line = raw.subarray(y * (stride + 1) + 1, y * (stride + 1) + 1 + stride);
    const current = Buffer.alloc(stride);
    for (let x = 0; x < stride; x += 1) {
      const left = x >= channels ? current[x - channels] : 0;
      const up = previous[x];
      const upLeft = x >= channels ? previous[x - channels] : 0;
      let value = line[x];
      if (filter === 1) value = (value + left) & 255;
      else if (filter === 2) value = (value + up) & 255;
      else if (filter === 3) value = (value + ((left + up) >> 1)) & 255;
      else if (filter === 4) {
        const p = left + up - upLeft;
        const pa = Math.abs(p - left);
        const pb = Math.abs(p - up);
        const pc = Math.abs(p - upLeft);
        value = (value + (pa <= pb && pa <= pc ? left : pb <= pc ? up : upLeft)) & 255;
      }
      current[x] = value;
    }
    current.copy(pixels, y * stride);
    previous = current;
  }
  return { width, height, channels, data: pixels };
}

// Count exact token-coloured pixels inside the right-hand gutter strip and
// measure the thumb as a contiguous column block / row run.
function analyzeScrollbarStrip(image, gutter, tokenRgb) {
  const { width, height, channels, data } = image;
  const stripStart = Math.max(0, width - Math.max(0, gutter));
  const columnCounts = new Array(width).fill(0);
  const rowCounts = new Array(height).fill(0);
  let totalTokenPixels = 0;
  let stripTokenPixels = 0;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const index = (y * width + x) * channels;
      if (data[index] === tokenRgb[0] && data[index + 1] === tokenRgb[1] && data[index + 2] === tokenRgb[2]) {
        totalTokenPixels += 1;
        if (x >= stripStart) {
          stripTokenPixels += 1;
          columnCounts[x] += 1;
          rowCounts[y] += 1;
        }
      }
    }
  }
  const thumbColumns = [];
  for (let x = stripStart; x < width; x += 1) if (columnCounts[x] > 0) thumbColumns.push(x);
  let longestRowRun = 0;
  let run = 0;
  for (const count of rowCounts) {
    if (count >= 2) {
      run += 1;
      if (run > longestRowRun) longestRowRun = run;
    } else {
      run = 0;
    }
  }
  return {
    width,
    height,
    gutter,
    stripStart,
    totalTokenPixels,
    stripTokenPixels,
    thumbColumnCount: thumbColumns.length,
    thumbColumnRange: thumbColumns.length ? [thumbColumns[0], thumbColumns[thumbColumns.length - 1]] : null,
    thumbRowRun: longestRowRun,
  };
}

function countDifferentPixels(a, b, fromX = 0) {
  if (a.width !== b.width || a.height !== b.height) return null;
  let total = 0;
  let strip = 0;
  for (let y = 0; y < a.height; y += 1) {
    for (let x = 0; x < a.width; x += 1) {
      const ia = (y * a.width + x) * a.channels;
      const ib = (y * b.width + x) * b.channels;
      if (a.data[ia] !== b.data[ib] || a.data[ia + 1] !== b.data[ib + 1] || a.data[ia + 2] !== b.data[ib + 2]) {
        total += 1;
        if (x >= fromX) strip += 1;
      }
    }
  }
  return { total, strip };
}

// ---------------------------------------------------------------------------
// Page-side helpers (expressions are serialized, no Node closures leak in)
// ---------------------------------------------------------------------------

function injectRowsExpression(count) {
  return `(() => {
    const list = document.querySelector(${JSON.stringify(LIST)});
    if (!list) return 0;
    const fragment = document.createDocumentFragment();
    for (let i = 0; i < ${Number(count)}; i += 1) {
      const row = document.createElement("div");
      row.setAttribute("data-sam-open", "");
      row.style.cssText = "height:${Number(ROW_HEIGHT)}px;display:flex;align-items:center;padding:0 10px;border-bottom:1px solid #ddd;font-size:13px;";
      row.textContent = "synthetic scroll row " + i;
      fragment.appendChild(row);
    }
    list.appendChild(fragment);
    list.scrollTop = 0;
    return list.querySelectorAll("[data-sam-open]").length;
  })()`;
}

function measureScrollerExpression(selector) {
  return `(() => {
    const el = document.querySelector(${JSON.stringify(selector)});
    if (!el) return null;
    const panel = document.querySelector(${JSON.stringify(PANEL)});
    const style = getComputedStyle(el);
    const panelStyle = panel ? getComputedStyle(panel) : null;
    const rect = el.getBoundingClientRect();
    const rows = Array.from(el.querySelectorAll("[data-sam-open]"));
    let maxRowRight = null;
    for (const row of rows) {
      const right = row.getBoundingClientRect().right;
      if (maxRowRight === null || right > maxRowRight) maxRowRight = right;
    }
    return {
      rect: { x: rect.x, y: rect.y, width: rect.width, height: rect.height },
      offsetWidth: el.offsetWidth,
      clientWidth: el.clientWidth,
      offsetHeight: el.offsetHeight,
      clientHeight: el.clientHeight,
      scrollHeight: el.scrollHeight,
      scrollWidth: el.scrollWidth,
      scrollTop: el.scrollTop,
      scrollbarWidth: style.scrollbarWidth,
      scrollbarColor: style.scrollbarColor,
      overflowY: style.overflowY,
      token: panelStyle ? panelStyle.getPropertyValue(${JSON.stringify(TOKEN_NAME)}).trim() : "",
      rows: rows.length,
      maxRowRight,
      contentRight: rect.x + el.clientWidth,
      view: panel ? panel.getAttribute("data-view") : null,
    };
  })()`;
}

const CSS_FACTS_EXPRESSION = `(() => {
  const wanted = {
    list: ".sam-panel .samx-list",
    detail: ".sam-panel .samx-detail-scroll",
    body: ".sam-panel .sam-body",
  };
  const base = {};
  const webkit = [];
  const visit = (rules, media) => {
    for (const rule of rules) {
      const selector = rule.selectorText || "";
      if (selector) {
        for (const [key, target] of Object.entries(wanted)) {
          if (!media && selector === target) {
            base[key] = {
              width: rule.style.getPropertyValue("scrollbar-width").trim(),
              color: rule.style.getPropertyValue("scrollbar-color").trim(),
            };
          }
        }
        if (selector.indexOf("::-webkit-scrollbar") >= 0) {
          webkit.push({ selector, width: rule.style.getPropertyValue("width").trim() });
        }
      }
      if (rule.cssRules && rule.cssRules.length) visit(rule.cssRules, rule.conditionText || media || "");
    }
  };
  for (const sheet of document.styleSheets) {
    try {
      visit(sheet.cssRules, "");
    } catch (error) {
      // A cross-origin or unreadable sheet is not this fixture's client style.
    }
  }
  const style = document.querySelector("#sam-client-style");
  return {
    base,
    webkit,
    styleLength: style ? style.textContent.length : 0,
  };
})()`;

const SUPPRESS_CSS =
  ".sam-panel .samx-list, .sam-panel .samx-detail-scroll { scrollbar-width: auto !important; scrollbar-color: auto !important; }";

// ---------------------------------------------------------------------------
// Check bookkeeping
// ---------------------------------------------------------------------------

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

function info(message) {
  console.log(`  info  ${message}`);
}

const gutterOf = (facts) => facts.offsetWidth - facts.clientWidth;

async function captureClip(page, facts, filePath) {
  const clip = {
    x: Math.floor(facts.rect.x),
    y: Math.floor(facts.rect.y),
    width: Math.ceil(facts.rect.width),
    height: Math.ceil(facts.rect.height),
    scale: 1,
  };
  const shot = await page.send("Page.captureScreenshot", {
    format: "png",
    fromSurface: true,
    captureBeyondViewport: false,
    clip,
  });
  const buffer = Buffer.from(shot.data, "base64");
  fs.writeFileSync(filePath, buffer);
  return buffer;
}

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
      console.log("Usage: node tools/verify-scrollbars.mjs [--screenshot-dir <dir>]");
      process.exit(0);
    } else {
      throw new Error(`unknown argument: ${arg}`);
    }
  }
  return options;
}

async function addSuppressionStyle(page, selector) {
  await page.evaluate(`(() => {
    const old = document.getElementById(${JSON.stringify(SUPPRESS_STYLE_ID)});
    if (old) old.remove();
    const style = document.createElement("style");
    style.id = ${JSON.stringify(SUPPRESS_STYLE_ID)};
    style.textContent = ${JSON.stringify(SUPPRESS_CSS)};
    document.head.appendChild(style);
  })()`);
  await page.waitFor(
    `(() => { const el = document.querySelector(${JSON.stringify(selector)}); return el ? getComputedStyle(el).scrollbarWidth === "auto" : false; })()`,
    { label: "suppressed standard scrollbar props" },
  );
  await page.evaluate(FRAME);
}

async function removeSuppressionStyle(page, selector) {
  await page.evaluate(`(() => { const style = document.getElementById(${JSON.stringify(SUPPRESS_STYLE_ID)}); if (style) style.remove(); })()`);
  await page.waitFor(
    `(() => { const el = document.querySelector(${JSON.stringify(selector)}); return el ? getComputedStyle(el).scrollbarWidth === "thin" : false; })()`,
    { label: "restored standard scrollbar props" },
  );
  await page.evaluate(FRAME);
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const screenshotDir = options.screenshotDir;
  fs.mkdirSync(screenshotDir, { recursive: true });

  console.log("S-22 standard scrollbar fallback verification — real Chromium over CDP");
  console.log(`screenshot dir: ${screenshotDir}`);

  const record = { screenshots: [], engine: null, css: null, list: null, detail: null, hidden: null };
  const screenshots = record.screenshots;

  let server = null;
  let chrome = null;
  let page = null;
  let hiddenChrome = null;
  let hiddenPage = null;
  let fatal = null;

  try {
    server = await startHarnessServer(REPO_ROOT);
    chrome = await launchChrome({ hideScrollbars: false });
    page = await openHarnessPage(chrome, server.baseUrl);
    await page.setViewport(VIEWPORT.width, VIEWPORT.height);
    await page.goto(`${server.baseUrl}${HOST_PATH}`);
    await page.waitFor(`document.querySelector(${JSON.stringify(LIST)}) !== null`, { label: "list mount" });

    console.log(`\n[1/6] boot · ${chrome.binary}`);
    const boot = await page.evaluate(`(() => ({
      ready: window.__samHarness && window.__samHarness.ready === true,
      listCount: document.querySelectorAll(${JSON.stringify(LIST)}).length,
      detailCount: document.querySelectorAll(${JSON.stringify(DETAIL)}).length,
      bodyCount: document.querySelectorAll(".sam-body").length,
      harnessErrors: (window.__samHarness && window.__samHarness.errors) || [],
    }))()`);
    check("boot.harness-ready", "harness booted (window.__samHarness.ready === true)", boot.ready === true);
    check("boot.samx-list", "host fixture renders exactly one .samx-list", boot.listCount === 1, String(boot.listCount));
    check("boot.samx-detail-absent", "host fixture starts in list view (no .samx-detail-scroll yet)", boot.detailCount === 0, String(boot.detailCount));
    check("boot.page-errors", "no page errors after boot", page.errors.length === 0, describeErrors(page.errors));
    check("boot.harness-errors", "harness reports no errors after boot", boot.harnessErrors.length === 0, describeErrors(boot.harnessErrors));
    info(`.sam-body nodes in host fixture: ${boot.bodyCount} (legacy selector is present in CSS only)`);

    console.log("\n[2/6] engine support · loaded CSSOM");
    const engine = await page.evaluate(`(() => ({
      userAgent: navigator.userAgent,
      supportsWidth: CSS.supports("scrollbar-width", "thin"),
      supportsColor: CSS.supports("scrollbar-color", "rgb(0, 0, 0) transparent"),
      innerWidth: window.innerWidth,
      innerHeight: window.innerHeight,
      dpr: window.devicePixelRatio,
    }))()`);
    const versionMatch = /(?:HeadlessChrome|Chrome)\/(\d+)/.exec(engine.userAgent);
    const chromeMajor = versionMatch ? Number(versionMatch[1]) : 0;
    const engineLabel = versionMatch ? `Chromium ${versionMatch[0]}` : engine.userAgent;
    record.engine = { ...engine, chromeMajor, engineLabel, binary: chrome.binary };
    check("engine.supports-scrollbar-width", 'CSS.supports("scrollbar-width", "thin") === true', engine.supportsWidth === true, String(engine.supportsWidth));
    check("engine.supports-scrollbar-color", 'CSS.supports("scrollbar-color", "rgb(0, 0, 0) transparent") === true', engine.supportsColor === true, String(engine.supportsColor));
    check("engine.chromium-121-plus", "Chromium >= 121 (standard scrollbar props can override the WebKit pseudo styling)", chromeMajor >= 121, engineLabel);
    check("engine.viewport", "measurement viewport is 1440x900 @1x", engine.innerWidth === VIEWPORT.width && engine.innerHeight === VIEWPORT.height && engine.dpr === 1, `${engine.innerWidth}x${engine.innerHeight} @${engine.dpr}x`);

    const cssFacts = await page.evaluate(CSS_FACTS_EXPRESSION);
    const rawCss = await page.evaluate("document.querySelector('#sam-client-style') ? document.querySelector('#sam-client-style').textContent : ''");
    record.css = cssFacts;

    const listRule = cssFacts.base.list || {};
    const detailRule = cssFacts.base.detail || {};
    const bodyRule = cssFacts.base.body || {};
    check("css.style-loaded", "loaded #sam-client-style is non-empty", cssFacts.styleLength > 1000, `${cssFacts.styleLength} chars`);
    check("css.list.width", "loaded .samx-list rule sets scrollbar-width: thin", listRule.width === "thin", JSON.stringify(listRule.width));
    check("css.list.color", "loaded .samx-list rule sets scrollbar-color: var(--sam-scroll-thumb) transparent", listRule.color === "var(--sam-scroll-thumb) transparent", JSON.stringify(listRule.color));
    check("css.detail.width", "loaded .samx-detail-scroll rule sets scrollbar-width: thin", detailRule.width === "thin", JSON.stringify(detailRule.width));
    check("css.detail.color", "loaded .samx-detail-scroll rule sets scrollbar-color: var(--sam-scroll-thumb) transparent", detailRule.color === "var(--sam-scroll-thumb) transparent", JSON.stringify(detailRule.color));
    check("css.body.width", "loaded legacy .sam-body rule sets scrollbar-width: thin", bodyRule.width === "thin", JSON.stringify(bodyRule.width));
    check("css.body.color", "loaded legacy .sam-body rule sets scrollbar-color: var(--sam-scroll-thumb) transparent", bodyRule.color === "var(--sam-scroll-thumb) transparent", JSON.stringify(bodyRule.color));

    const webkitWidthRule = cssFacts.webkit.find((rule) =>
      rule.selector.includes(".samx-list::-webkit-scrollbar") &&
      rule.selector.includes(".samx-detail-scroll::-webkit-scrollbar") &&
      !rule.selector.includes("::-webkit-scrollbar-thumb"));
    const webkitThumbRule = cssFacts.webkit.find((rule) =>
      rule.selector.includes(".samx-list::-webkit-scrollbar-thumb") &&
      rule.selector.includes(".samx-detail-scroll::-webkit-scrollbar-thumb"));
    check("css.webkit-width-rule", "::-webkit-scrollbar rule retained for .samx-list and .samx-detail-scroll (width: 9px)", Boolean(webkitWidthRule) && webkitWidthRule.width === "9px", webkitWidthRule ? webkitWidthRule.width : "missing");
    check("css.webkit-thumb-rule", "::-webkit-scrollbar-thumb rule retained for .samx-list and .samx-detail-scroll", Boolean(webkitThumbRule), webkitThumbRule ? "present" : "missing");

    const rawWidthCount = (rawCss.match(/scrollbar-width:\s*thin/g) || []).length;
    const rawColorCount = (rawCss.match(/scrollbar-color:\s*var\(--sam-scroll-thumb\)\s*transparent/g) || []).length;
    const thumbRuleHasToken = (prefix) => {
      const match = new RegExp(`\\.${prefix}::-webkit-scrollbar-thumb[^{]*\\{[^}]*var\\(--sam-scroll-thumb\\)`).exec(rawCss);
      return Boolean(match);
    };
    check("css.raw-declaration-counts", "raw loaded CSS keeps >= 3 scrollbar-width:thin and >= 3 scrollbar-color declarations (body/list/detail)", rawWidthCount >= 3 && rawColorCount >= 3, `${rawWidthCount} width / ${rawColorCount} color`);
    check("css.webkit-thumb-token", "::-webkit-scrollbar-thumb rules still use var(--sam-scroll-thumb)", thumbRuleHasToken("samx-list") && thumbRuleHasToken("samx-detail-scroll"), `list=${thumbRuleHasToken("samx-list")} detail=${thumbRuleHasToken("samx-detail-scroll")}`);

    console.log("\n[3/6] computed styles · token (light + dark)");
    let list = await page.evaluate(measureScrollerExpression(LIST));
    const tokenHex = list ? list.token : "";
    const tokenRgb = parseHexRgb(tokenHex);
    const parsedColor = list ? parseScrollbarColor(list.scrollbarColor) : null;
    check("computed.list.width", ".samx-list computed scrollbar-width is thin", Boolean(list) && list.scrollbarWidth === "thin", list ? list.scrollbarWidth : "no element");
    check("computed.list.color-token", ".samx-list computed scrollbar-color thumb equals the --sam-scroll-thumb token", Boolean(parsedColor) && sameRgb(parsedColor.thumb, tokenRgb), list ? `${list.scrollbarColor} · token ${tokenHex}` : "no element");
    check("computed.list.track-transparent", ".samx-list computed scrollbar-color track is transparent", Boolean(parsedColor) && parsedColor.track.every((part) => part === 0), list ? list.scrollbarColor : "no element");
    check("computed.list.token-resolves", "--sam-scroll-thumb resolves to an rgb colour on .sam-panel", Boolean(tokenRgb), tokenHex);

    const setTheme = async (dark) => {
      if (dark) {
        await page.evaluate(`document.body.setAttribute("data-ds-dark-theme", ""); document.documentElement.classList.add("theme-with-dark-background");`);
      } else {
        await page.evaluate(`document.body.removeAttribute("data-ds-dark-theme"); document.documentElement.classList.remove("theme-with-dark-background");`);
      }
      await page.evaluate(FRAME);
    };
    await setTheme(true);
    const listDark = await page.evaluate(measureScrollerExpression(LIST));
    const darkTokenRgb = parseHexRgb(listDark ? listDark.token : "");
    const darkParsedColor = listDark ? parseScrollbarColor(listDark.scrollbarColor) : null;
    check("theme.dark.token-changes", "dark theme resolves a different --sam-scroll-thumb token", Boolean(listDark) && listDark.token !== tokenHex && Boolean(darkTokenRgb), `${tokenHex} -> ${listDark ? listDark.token : "n/a"}`);
    check("theme.dark.color-token", "dark-theme computed scrollbar-color thumb equals the dark token", Boolean(darkParsedColor) && sameRgb(darkParsedColor.thumb, darkTokenRgb), listDark ? listDark.scrollbarColor : "no element");
    await setTheme(false);
    const listLightAgain = await page.evaluate(measureScrollerExpression(LIST));
    const backParsedColor = listLightAgain ? parseScrollbarColor(listLightAgain.scrollbarColor) : null;
    check("theme.restore.color-token", "light theme restores the light token colour", Boolean(backParsedColor) && sameRgb(backParsedColor.thumb, tokenRgb), listLightAgain ? listLightAgain.scrollbarColor : "no element");
    record.theme = { lightToken: tokenHex, darkToken: listDark ? listDark.token : null, darkColor: listDark ? listDark.scrollbarColor : null };

    console.log("\n[4/6] .samx-list paints a real scrollbar (hideScrollbars:false)");
    const listBeforeInjection = list;
    const injectedRows = await page.evaluate(injectRowsExpression(ADD_ROWS));
    await page.evaluate(FRAME);
    list = await page.evaluate(measureScrollerExpression(LIST));
    const listGutter = gutterOf(list);
    check("list.rows-injected", "test-only synthetic rows were appended to .samx-list", injectedRows === ADD_ROWS + 3, `${injectedRows} [data-sam-open] rows`);
    check("list.overflow", ".samx-list overflows (scrollHeight > clientHeight)", list.scrollHeight > list.clientHeight + 100, `scrollHeight ${list.scrollHeight} > clientHeight ${list.clientHeight}`);
    const scrolledBy = await page.evaluate(`(() => { const el = document.querySelector(${JSON.stringify(LIST)}); el.scrollTop = 120; const value = el.scrollTop; el.scrollTop = 0; return value; })()`);
    await page.evaluate(FRAME);
    check("list.scrollable", ".samx-list actually scrolls (scrollTop 120 sticks)", scrolledBy > 0, `scrollTop=${scrolledBy}`);
    check("list.gutter-positive", "visible scrollbar gutter exists: offsetWidth - clientWidth > 0", listGutter > 0, `${list.offsetWidth} - ${list.clientWidth} = ${listGutter}px`);
    check("list.gutter-thin", "scrollbar gutter is thin-scale (<= 14px)", listGutter > 0 && listGutter <= 14, `${listGutter}px`);
    check("list.gutter-no-overlap", "list rows stay clear of the scrollbar gutter", list.maxRowRight !== null && list.maxRowRight <= list.contentRight + 0.5, `row inset ${list.maxRowRight === null ? "n/a" : Math.round((list.contentRight - list.maxRowRight) * 100) / 100}px`);
    check("list.no-horizontal-overflow", ".samx-list has no horizontal scrollbar", list.scrollWidth <= list.clientWidth, `scrollWidth ${list.scrollWidth} / clientWidth ${list.clientWidth}`);
    check("list.computed-width", ".samx-list computed scrollbar-width remains thin after overflow", list.scrollbarWidth === "thin", list.scrollbarWidth);
    const listColor = parseScrollbarColor(list.scrollbarColor);
    check("list.computed-color", ".samx-list computed scrollbar-color still equals the token after overflow", Boolean(listColor) && sameRgb(listColor.thumb, tokenRgb), list.scrollbarColor);

    const listStandardPath = path.join(screenshotDir, "list-standard.png");
    const listStandardImage = decodePng(await captureClip(page, list, listStandardPath));
    screenshots.push(listStandardPath);
    const listStandardStrip = analyzeScrollbarStrip(listStandardImage, listGutter, tokenRgb);
    check("list.thumb-pixels", "screenshot: token-coloured thumb pixels are painted inside the gutter", listStandardStrip.stripTokenPixels >= 50, `${listStandardStrip.stripTokenPixels} px of ${tokenHex} in last ${listGutter} cols`);
    check("list.thumb-columns", "screenshot: thumb occupies multiple columns (not invisible)", listStandardStrip.thumbColumnCount >= 2, `${listStandardStrip.thumbColumnCount} cols [${listStandardStrip.thumbColumnRange ? listStandardStrip.thumbColumnRange.join("..") : "n/a"}]`);
    check("list.thumb-run", "screenshot: thumb has a contiguous horizontal run", listStandardStrip.thumbRowRun >= 20, `${listStandardStrip.thumbRowRun} rows`);

    console.log("\n[5/6] standard declarations are effective · suppression comparison · detail");
    await addSuppressionStyle(page, LIST);
    const listSuppressed = await page.evaluate(measureScrollerExpression(LIST));
    const suppressedGutter = gutterOf(listSuppressed);
    const suppressedColor = parseScrollbarColor(listSuppressed.scrollbarColor);
    check("list.suppress-applied", "test-only style sets computed scrollbar-width/color to auto", listSuppressed.scrollbarWidth === "auto" && listSuppressed.scrollbarColor === "auto", `width=${listSuppressed.scrollbarWidth} color=${listSuppressed.scrollbarColor}`);
    check("list.suppress-gutter-positive", "WebKit fallback still paints a scrollbar when standard props are auto", suppressedGutter > 0, `${listSuppressed.offsetWidth} - ${listSuppressed.clientWidth} = ${suppressedGutter}px`);
    check("list.suppress-gutter-differs", "standard properties change the rendered gutter width (11px vs 9px)", suppressedGutter !== listGutter, `standard ${listGutter}px vs suppressed ${suppressedGutter}px`);

    const listSuppressedPath = path.join(screenshotDir, "list-suppressed.png");
    const listSuppressedImage = decodePng(await captureClip(page, listSuppressed, listSuppressedPath));
    screenshots.push(listSuppressedPath);
    const listSuppressedStrip = analyzeScrollbarStrip(listSuppressedImage, suppressedGutter, tokenRgb);
    check("list.suppress-thumb-pixels", "screenshot: WebKit fallback still paints the token-coloured thumb", listSuppressedStrip.stripTokenPixels >= 50, `${listSuppressedStrip.stripTokenPixels} px of ${tokenHex}`);
    const pixelDiff = countDifferentPixels(listStandardImage, listSuppressedImage, listStandardImage.width - Math.max(listGutter, suppressedGutter));
    check("list.suppress-diff-pixels", "screenshots differ in the gutter strip when standard props are suppressed", Boolean(pixelDiff) && pixelDiff.strip > 0 && pixelDiff.total > 0, pixelDiff ? `${pixelDiff.strip} strip px / ${pixelDiff.total} total px differ` : "size mismatch");
    check("list.suppress-scroll-intact", "suppressed state keeps the same overflowing scrollHeight", listSuppressed.scrollHeight === list.scrollHeight, `${listSuppressed.scrollHeight} / ${list.scrollHeight}`);

    await removeSuppressionStyle(page, LIST);
    const listRestored = await page.evaluate(measureScrollerExpression(LIST));
    const restoredGutter = gutterOf(listRestored);
    check("list.restore-width", "removing the test-only override restores scrollbar-width:thin", listRestored.scrollbarWidth === "thin", listRestored.scrollbarWidth);
    check("list.restore-gutter", "removing the test-only override restores the standard gutter width", restoredGutter === listGutter, `${restoredGutter}px vs ${listGutter}px`);

    const clicked = await page.evaluate(`(() => { const row = document.querySelector("[data-sam-open]"); if (!row) return false; row.click(); return true; })()`);
    await page.waitFor(`document.querySelector(${JSON.stringify(DETAIL)}) !== null && document.querySelector(${JSON.stringify(LIST)}) === null`, { label: "detail view" });
    await page.evaluate(FRAME);
    let detail = await page.evaluate(measureScrollerExpression(DETAIL));
    const detailGutter = detail ? gutterOf(detail) : 0;
    const detailColor = detail ? parseScrollbarColor(detail.scrollbarColor) : null;
    check("detail.view", "clicking a row opens the detail view with .samx-detail-scroll", clicked === true && Boolean(detail) && detail.view === "detail", detail ? `view=${detail.view}` : "no detail scroller");
    check("detail.computed-width", ".samx-detail-scroll computed scrollbar-width is thin", Boolean(detail) && detail.scrollbarWidth === "thin", detail ? detail.scrollbarWidth : "n/a");
    check("detail.computed-color", ".samx-detail-scroll computed scrollbar-color equals the token", Boolean(detailColor) && sameRgb(detailColor.thumb, tokenRgb), detail ? detail.scrollbarColor : "n/a");
    check("detail.overflow", ".samx-detail-scroll overflows naturally (no test content injected)", Boolean(detail) && detail.scrollHeight > detail.clientHeight, detail ? `scrollHeight ${detail.scrollHeight} > clientHeight ${detail.clientHeight}` : "n/a");
    check("detail.gutter-positive", ".samx-detail-scroll paints a visible scrollbar gutter", detailGutter > 0, `${detail ? detail.offsetWidth : "n/a"} - ${detail ? detail.clientWidth : "n/a"} = ${detailGutter}px`);
    const detailPath = path.join(screenshotDir, "detail-standard.png");
    const detailImage = decodePng(await captureClip(page, detail, detailPath));
    screenshots.push(detailPath);
    const detailStrip = analyzeScrollbarStrip(detailImage, detailGutter, tokenRgb);
    check("detail.thumb-pixels", "detail screenshot: token-coloured thumb pixels are painted inside the gutter", detailStrip.stripTokenPixels >= 50, `${detailStrip.stripTokenPixels} px of ${tokenHex}`);
    check("detail.thumb-columns", "detail screenshot: thumb occupies multiple columns", detailStrip.thumbColumnCount >= 2, `${detailStrip.thumbColumnCount} cols`);
    check("detail.thumb-run", "detail screenshot: thumb has a contiguous horizontal run", detailStrip.thumbRowRun >= 20, `${detailStrip.thumbRowRun} rows`);

    await addSuppressionStyle(page, DETAIL);
    const detailSuppressed = await page.evaluate(measureScrollerExpression(DETAIL));
    const detailSuppressedGutter = detailSuppressed ? gutterOf(detailSuppressed) : 0;
    check("detail.suppress-gutter-differs", "standard properties also change the detail scroller gutter", detailSuppressedGutter !== detailGutter, `standard ${detailGutter}px vs suppressed ${detailSuppressedGutter}px`);
    await removeSuppressionStyle(page, DETAIL);
    const detailRestored = await page.evaluate(measureScrollerExpression(DETAIL));
    check("detail.restore-gutter", "detail gutter is restored after removing the override", detailRestored ? gutterOf(detailRestored) === detailGutter : false, detailRestored ? `${gutterOf(detailRestored)}px` : "n/a");
    check("detail.page-errors", "no page errors throughout the main session", page.errors.length === 0, describeErrors(page.errors));
    const mainHarnessErrors = await page.evaluate("(window.__samHarness && window.__samHarness.errors) || []");
    check("detail.harness-errors", "harness reports no errors throughout the main session", mainHarnessErrors.length === 0, describeErrors(mainHarnessErrors));

    record.list = {
      gutter: listGutter,
      beforeInjection: listBeforeInjection,
      afterInjection: list,
      suppressed: listSuppressed,
      restored: listRestored,
      standardStrip: listStandardStrip,
      suppressedStrip: listSuppressedStrip,
      pixelDiff,
    };
    record.detail = {
      gutter: detailGutter,
      facts: detail,
      suppressedGutter: detailSuppressedGutter,
      restoredGutter: detailRestored ? gutterOf(detailRestored) : null,
      strip: detailStrip,
    };

    // --- default launchChrome() path: --hide-scrollbars must still hide it ---
    await page.close();
    page = null;
    await chrome.close();
    chrome = null;

    console.log("\n[6/6] default launchChrome() path (--hide-scrollbars)");
    hiddenChrome = await launchChrome();
    hiddenPage = await openHarnessPage(hiddenChrome, server.baseUrl);
    await hiddenPage.setViewport(VIEWPORT.width, VIEWPORT.height);
    await hiddenPage.goto(`${server.baseUrl}${HOST_PATH}`);
    await hiddenPage.waitFor(`document.querySelector(${JSON.stringify(LIST)}) !== null`, { label: "hidden-path list mount" });
    const hiddenBoot = await hiddenPage.evaluate(`(() => ({ listCount: document.querySelectorAll(${JSON.stringify(LIST)}).length, harnessErrors: (window.__samHarness && window.__samHarness.errors) || [] }))()`);
    check("hidden.boot", "default launchChrome() boots the same host fixture", hiddenBoot.listCount === 1, `${hiddenBoot.listCount} .samx-list`);

    await hiddenPage.evaluate(injectRowsExpression(ADD_ROWS));
    await hiddenPage.evaluate(FRAME);
    const hiddenList = await hiddenPage.evaluate(measureScrollerExpression(LIST));
    const hiddenGutter = gutterOf(hiddenList);
    check("hidden.overflow", "hidden-path .samx-list also overflows after the same row injection", hiddenList.scrollHeight > hiddenList.clientHeight, `scrollHeight ${hiddenList.scrollHeight} > clientHeight ${hiddenList.clientHeight}`);
    check("hidden.gutter-zero", "default --hide-scrollbars path paints no gutter (offsetWidth == clientWidth)", hiddenGutter === 0, `${hiddenList.offsetWidth} - ${hiddenList.clientWidth} = ${hiddenGutter}px`);
    const hiddenPath = path.join(screenshotDir, "list-hidden-scrollbars.png");
    const hiddenImage = decodePng(await captureClip(hiddenPage, hiddenList, hiddenPath));
    screenshots.push(hiddenPath);
    const hiddenStrip = analyzeScrollbarStrip(hiddenImage, listGutter, tokenRgb);
    check("hidden.no-thumb-pixels", "hidden-path screenshot has no token-coloured thumb pixels in the gutter strip", hiddenStrip.stripTokenPixels === 0, `${hiddenStrip.stripTokenPixels} px in last ${listGutter} cols`);
    check("hidden.page-errors", "no page errors on the hidden-scrollbars path", hiddenPage.errors.length === 0, describeErrors(hiddenPage.errors));
    check("hidden.harness-errors", "harness reports no errors on the hidden-scrollbars path", hiddenBoot.harnessErrors.length === 0, describeErrors(hiddenBoot.harnessErrors));

    record.hidden = {
      gutter: hiddenGutter,
      facts: hiddenList,
      strip: hiddenStrip,
      screenshot: hiddenPath,
    };
  } catch (error) {
    fatal = error;
    check("runtime.completed", "verifier completed without an unexpected exception", false, error && error.message ? error.message : String(error));
    console.error(error && error.stack ? error.stack : String(error));
  } finally {
    try { if (page) await page.close(); } catch (error) { /* already closed */ }
    try { if (hiddenPage) await hiddenPage.close(); } catch (error) { /* already closed */ }
    try { if (chrome) await chrome.close(); } catch (error) { /* already closed */ }
    try { if (hiddenChrome) await hiddenChrome.close(); } catch (error) { /* already closed */ }
    try { if (server) await server.close(); } catch (error) { /* already closed */ }
  }

  const total = passed + failed;
  const verdict = failed === 0 ? "PASS" : "FAIL";
  const report = {
    title: "S-22 standard scrollbar fallback verification",
    generatedAt: new Date().toISOString(),
    passed: failed === 0,
    summary: { checks: total, passed, failed, failures: checks.filter((entry) => !entry.ok).map((entry) => entry.id) },
    engine: record.engine,
    viewport: VIEWPORT,
    screenshotDir,
    screenshots,
    checks,
    measurements: { theme: record.theme || null, css: record.css || null, list: record.list || null, detail: record.detail || null, hidden: record.hidden || null },
    fatal: fatal ? String(fatal.stack || fatal) : null,
  };
  fs.writeFileSync(path.join(screenshotDir, "report.json"), JSON.stringify(report, null, 2) + "\n");

  console.log("");
  console.log(`${verdict}  S-22 scrollbar verification · ${passed}/${total} checks passed · engine ${record.engine ? record.engine.engineLabel : "unknown"} · screenshots/report: ${screenshotDir}`);
  if (failed > 0) console.log(`failed checks: ${checks.filter((entry) => !entry.ok).map((entry) => entry.id).join(", ")}`);
  process.exitCode = failed === 0 ? 0 : 1;
}

await main();
