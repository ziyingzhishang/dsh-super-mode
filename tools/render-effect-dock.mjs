#!/usr/bin/env node
// Render the documentation close-up of the SAM work-item dock from the real
// client.js, over CDP, with synthetic data.
//
// Usage: node tools/render-effect-dock.mjs [--lang both|zh|en] [--out-dir docs]
//
// Page height is found dynamically: the script reads `scrollHeight` from the
// live document (and the dock body's scroll/client heights) until the viewport
// stabilises and the expanded content is no longer clipped. Because the live
// dock now pins its top while a row is open, the illustration resets the height
// to auto after opening the detail (as a double-click on the handle does) to
// show the whole expanded state. No screenshot coordinates are used to pick
// the height. The PNGs are then written to
// docs/effect-workitem-dock.{en,zh-CN}.png.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  EXPECTED_ACCEPTED_COUNT,
  EXPECTED_ROW_COUNT,
  PENDING_ID,
  REVIEW_NOTE_FOR,
  REPO_ROOT,
  collectLayoutFacts,
  launchChrome,
  openHarnessPage,
  startHarnessServer,
} from "./ui-cdp.mjs";

const WIDTH = 1440;
const INITIAL_HEIGHT = 900;
const LANG_SUFFIX = { zh: "zh-CN", en: "en" };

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

async function measureDocument(page) {
  return page.evaluate(`(() => {
    const root = document.documentElement;
    const body = document.body;
    const panel = document.querySelector('[data-sam-panel]');
    const dockBody = document.querySelector('.sam-body');
    return {
      viewportWidth: innerWidth,
      viewportHeight: innerHeight,
      scrollWidth: root.scrollWidth,
      clientWidth: root.clientWidth,
      scrollHeight: root.scrollHeight,
      bodyScrollHeight: body.scrollHeight,
      bodyBottom: Math.round(body.getBoundingClientRect().bottom * 100) / 100,
      panel: panel ? { clientHeight: panel.clientHeight, scrollHeight: panel.scrollHeight } : null,
      dockBody: dockBody ? { clientHeight: dockBody.clientHeight, scrollHeight: dockBody.scrollHeight } : null,
    };
  })()`);
}

async function fitHeightToContent(page, lang, log) {
  let height = INITIAL_HEIGHT;
  let stable = false;
  let last = null;

  for (let attempt = 1; attempt <= 8; attempt += 1) {
    await page.setViewport(WIDTH, height);
    await page.evaluate("window.scrollTo(0, 0); true");
    const measured = await measureDocument(page);
    last = measured;
    const clippedBy = measured.dockBody ? Math.max(0, measured.dockBody.scrollHeight - measured.dockBody.clientHeight) : 0;
    log.push({
      attempt,
      viewportHeight: height,
      scrollHeight: measured.scrollHeight,
      bodyScrollHeight: measured.bodyScrollHeight,
      panelClientHeight: measured.panel?.clientHeight,
      panelScrollHeight: measured.panel?.scrollHeight,
      dockBodyClientHeight: measured.dockBody?.clientHeight,
      dockBodyScrollHeight: measured.dockBody?.scrollHeight,
      clippedBy,
    });

    if (clippedBy > 1) {
      // A height-capped dock hides overflow internally. Raise the viewport by
      // the measured delta plus a margin so the next measurement sees the
      // natural document, not the capped dock.
      height = Math.max(height + clippedBy + 24, measured.scrollHeight);
      continue;
    }

    if (measured.scrollHeight > height + 1) {
      height = measured.scrollHeight;
      continue;
    }

    // No clipped dock and the document fits: root scrollHeight now equals the
    // viewport. body.scrollHeight is the intrinsic content height.
    if (Math.abs(measured.bodyScrollHeight - height) <= 1) {
      stable = true;
      break;
    }
    const target = measured.bodyScrollHeight;
    if (target < 320) throw new Error(`Refusing implausibly small document height ${target} for ${lang}`);
    height = target;
  }

  if (!stable) {
    throw new Error(`Could not stabilise the docs viewport height for ${lang}; measurements: ${JSON.stringify(log)}`);
  }

  const final = await measureDocument(page);
  const verticalOverflow = final.scrollHeight - final.viewportHeight;
  if (final.viewportHeight !== height || verticalOverflow < -1 || final.scrollHeight !== height) {
    throw new Error(`Viewport not settled at measured scrollHeight for ${lang}: ${JSON.stringify({ height, final })}`);
  }
  if (final.scrollWidth !== WIDTH || final.clientWidth !== WIDTH) {
    throw new Error(`Unexpected horizontal document size for ${lang}: ${JSON.stringify({ width: WIDTH, final })}`);
  }
  if (final.panel.scrollHeight > final.panel.clientHeight + 1) {
    throw new Error(`Dock is still height-clipped after fitting for ${lang}: ${JSON.stringify(final.panel)}`);
  }
  if (!final.dockBody || final.dockBody.scrollHeight > final.dockBody.clientHeight + 1) {
    throw new Error(`Dock body content is still clipped after fitting for ${lang}: ${JSON.stringify(final.dockBody)}`);
  }
  return { height, last, log };
}

async function renderLanguage(page, baseUrl, lang, outDir) {
  const suffix = LANG_SUFFIX[lang];
  const note = REVIEW_NOTE_FOR[lang];
  const log = [];

  await page.setViewport(WIDTH, INITIAL_HEIGHT);
  await page.goto(`${baseUrl}/harness?lang=${lang}&variant=docs`);
  let facts = await collectLayoutFacts(page);
  if (facts.missingPanel || facts.rows.active !== EXPECTED_ROW_COUNT || facts.rows.accepted !== EXPECTED_ACCEPTED_COUNT) {
    throw new Error(`Docs harness did not render the expected rows for ${lang}: ${JSON.stringify(facts.rows)}`);
  }
  if (facts.clientStyleLoaded !== true) throw new Error(`Client stylesheet missing for ${lang}`);

  const toggled = await page.evaluate(`(() => {
    const button = document.querySelector('[data-sam-toggle="${PENDING_ID}"]');
    if (!button) return false;
    button.click();
    return true;
  })()`);
  if (!toggled) throw new Error(`Could not find the pending item row for ${lang}`);
  await page.waitFor(`Boolean(document.querySelector('[data-sam-panel] .detail'))`, { label: "expanded detail" });

  const reviewOpened = await page.evaluate(`(() => {
    const button = document.querySelector('[data-sam-review-start="${PENDING_ID}"]');
    if (!button) return false;
    button.click();
    return true;
  })()`);
  if (!reviewOpened) throw new Error(`Could not find the review action for ${lang}`);
  await page.waitFor(`Boolean(document.querySelector('[data-sam-review-form="${PENDING_ID}"]'))`, { label: "review form" });

  const focused = await page.evaluate(`(() => {
    const textarea = document.querySelector('[data-sam-review-note="${PENDING_ID}"]');
    if (!textarea) return false;
    textarea.focus();
    return document.activeElement === textarea;
  })()`);
  if (!focused) throw new Error(`Could not focus the review note for ${lang}`);
  await page.send("Input.insertText", { text: note });
  await page.waitFor(
    `document.querySelector('[data-sam-review-note="${PENDING_ID}"]').value === ${JSON.stringify(note)}`,
    { label: "review note", timeoutMs: 3000 },
  );
  // Expanding pins the dock at its current height in the host. For this
  // content-focused illustration, reset that manual height to auto through
  // the same handle double-click users have, so the full detail can fit.
  const reset = await page.evaluate(`(() => {
    const handle = document.querySelector("[data-sam-panel-resize]");
    if (!handle) return false;
    handle.dispatchEvent(new MouseEvent("dblclick", { bubbles: true, cancelable: true }));
    return true;
  })()`);
  if (!reset) throw new Error(`Could not reset the dock height for the illustration (${lang})`);
  await page.evaluate("new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true))))");
  const autoHeight = await page.evaluate(`(() => {
    const panel = document.querySelector("[data-sam-panel]");
    return { heightVar: panel.style.getPropertyValue("--sam-panel-height"), storage: localStorage.getItem("superagent-mode:sam-panel-height.v1") };
  })()`);
  if (autoHeight.heightVar !== "" || autoHeight.storage !== null) {
    throw new Error(`The docs illustration did not reset to auto height for ${lang}: ${JSON.stringify(autoHeight)}`);
  }
  // The screenshot is a static illustration, so drop the keyboard focus ring.
  await page.evaluate("document.activeElement && document.activeElement.blur && document.activeElement.blur(); window.scrollTo(0, 0); true");

  const fitted = await fitHeightToContent(page, lang, log);
  facts = await collectLayoutFacts(page);
  const errors = [...new Set([...page.errors, ...(facts.harnessErrors || [])])];
  if (errors.length > 0) throw new Error(`Console or harness errors while rendering ${lang}: ${JSON.stringify(errors)}`);
  if (facts.details.count !== 1 || !facts.details.formRect || facts.details.textareaValue !== note) {
    throw new Error(`The rendered docs state is incomplete for ${lang}: ${JSON.stringify({ count: facts.details.count, form: facts.details.formRect, noteLength: facts.details.textareaValue?.length })}`);
  }
  if (facts.horizontal.documentOverflow > 1 || facts.horizontal.panelOverflow > 1 || facts.horizontal.overflowingChildren.length > 0) {
    throw new Error(`Horizontal overflow in the docs layout for ${lang}: ${JSON.stringify(facts.horizontal)}`);
  }
  const lastChild = await page.evaluate(`(() => {
    const footer = document.querySelector('.endline');
    return footer ? footer.getBoundingClientRect().bottom : null;
  })()`);
  if (lastChild === null || lastChild > fitted.height || lastChild < fitted.height - 80) {
    throw new Error(`The footer does not end near the measured document bottom for ${lang}: footer=${lastChild}, height=${fitted.height}`);
  }

  const pngPath = path.join(outDir, `effect-workitem-dock.${suffix}.png`);
  const png = await page.screenshotPng(pngPath);
  if (png.height !== fitted.height || png.width !== WIDTH) {
    throw new Error(`Screenshot dimensions differ from measured document for ${lang}: png=${JSON.stringify(png)} expected=${WIDTH}x${fitted.height}`);
  }

  const summary = {
    lang,
    width: WIDTH,
    height: fitted.height,
    png: path.relative(REPO_ROOT, pngPath),
    pngBytes: fs.statSync(pngPath).size,
    panel: { rect: facts.panel.rect, scrollHeight: facts.panel.scrollHeight, clientHeight: facts.panel.clientHeight },
    layoutIterations: log,
    checks: {
      rows: facts.rows,
      detailCount: facts.details.count,
      formRect: facts.details.formRect,
      textareaRect: facts.details.textareaRect,
      textareaValue: facts.details.textareaValue,
      decisionRect: facts.details.decisionRect,
      gridColumns: facts.details.gridColumns,
      horizontal: facts.horizontal,
      consoleErrors: errors,
    },
  };
  return summary;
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
      const summary = await renderLanguage(page, server.baseUrl, lang, outDir);
      summaries.push(summary);
      console.log(
        `${lang.padEnd(2)}  ${summary.png}  ${summary.width}x${summary.height}  panel ${summary.panel.rect.width}x${summary.panel.rect.height}  ` +
          `(${summary.layoutIterations.length} scrollHeight measurement${summary.layoutIterations.length === 1 ? "" : "s"}; no clipping)`,
      );
      for (const step of summary.layoutIterations) {
        console.log(
          `      h=${String(step.viewportHeight).padEnd(4)} scrollHeight=${String(step.scrollHeight).padEnd(4)} body=${String(step.bodyScrollHeight).padEnd(4)} ` +
            `panel=${step.panelClientHeight}/${step.panelScrollHeight} dockBody=${step.dockBodyClientHeight}/${step.dockBodyScrollHeight}${step.clippedBy ? ` (clipped ${step.clippedBy})` : ""}`,
          );
      }
    }
    console.log(`\nRendered ${summaries.length} documentation close-up${summaries.length === 1 ? "" : "s"} with chrome-headless-shell over CDP.`);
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
