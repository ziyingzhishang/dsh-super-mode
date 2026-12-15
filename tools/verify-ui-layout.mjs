#!/usr/bin/env node
// Dynamic layout audit for the SAM work-item dock.
//
// Usage: node tools/verify-ui-layout.mjs [--report docs/ui-layout-report.json]
//
// The audit drives the real client.js in chrome-headless-shell over CDP at
// several viewport widths, expands the pending item, opens its review form,
// types a note, and measures grid geometry / overflow from the live DOM.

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

const VIEWPORTS = [
  { name: "desktop", width: 1440, height: 900, stack: false },
  { name: "laptop", width: 1024, height: 768, stack: false },
  { name: "breakpoint", width: 760, height: 900, stack: true },
  { name: "phone", width: 390, height: 844, stack: true },
  { name: "narrow", width: 320, height: 720, stack: true },
];

function parseArgs(argv) {
  let report = path.join(REPO_ROOT, "docs", "ui-layout-report.json");
  for (let index = 0; index < argv.length; index += 1) {
    if (argv[index] === "--report") report = path.resolve(argv[index + 1]);
  }
  return { report };
}

function cleanErrors(page, facts) {
  return [...new Set([...page.errors, ...((facts && facts.harnessErrors) || [])])];
}

function numbersWithinRect(rect, container, tolerance = 1.5) {
  return (
    Boolean(rect && container) &&
    rect.width > 0 &&
    rect.height > 0 &&
    rect.x >= container.x - tolerance &&
    rect.right <= container.right + tolerance &&
    rect.y >= container.y - tolerance &&
    rect.bottom <= container.bottom + tolerance
  );
}

function horizontallyWithinRect(rect, container, tolerance = 1.5) {
  return (
    Boolean(rect && container) &&
    rect.width > 0 &&
    rect.x >= container.x - tolerance &&
    rect.right <= container.right + tolerance
  );
}

async function auditViewport(page, baseUrl, viewport) {
  const checks = [];
  const check = (id, label, ok, evidence) => {
    checks.push({ id, label, ok: Boolean(ok), evidence });
  };
  let facts;
  let fullFacts;

  try {
    await page.setViewport(viewport.width, viewport.height);
    await page.goto(`${baseUrl}/harness?lang=zh&variant=verify`);
    facts = await collectLayoutFacts(page);
    if (facts.missingPanel) {
      check("mounted", "panel renders", false, facts);
      return { ...viewport, passed: false, checks };
    }

    check("mounted", "three active rows and one archived row render", facts.rows.active === EXPECTED_ROW_COUNT && facts.rows.accepted === EXPECTED_ACCEPTED_COUNT, facts.rows);
    check("style", "real client stylesheet is loaded", facts.clientStyleLoaded === true, { clientStyleLoaded: facts.clientStyleLoaded });
    check("collapsed", "the accepted archive starts collapsed and no detail is open", facts.details.count === 0 && facts.acceptedOpen === false && facts.acceptedRowVisible === false, {
      details: facts.details.count,
      acceptedOpen: facts.acceptedOpen,
      acceptedRowVisible: facts.acceptedRowVisible,
    });
    check("baseline.document", "no document-level horizontal overflow", facts.horizontal.documentOverflow <= 1, facts.horizontal.documentOverflow);
    check("baseline.panel", "no horizontal overflow inside the panel", facts.horizontal.panelOverflow <= 1, facts.horizontal.panelOverflow);
    check("baseline.children", "no child protrudes beyond the panel", facts.horizontal.overflowingChildren.length === 0, facts.horizontal.overflowingChildren);
    check("baseline.errors", "no console or harness errors after mount", cleanErrors(page, facts).length === 0, cleanErrors(page, facts));

    const toggleClicked = await page.evaluate(`(() => {
      const button = document.querySelector('[data-sam-toggle="${PENDING_ID}"]');
      if (!button) return false;
      button.click();
      return true;
    })()`);
    check("toggle.click", "the pending row can be expanded", toggleClicked === true, toggleClicked);
    await page.waitFor(`Boolean(document.querySelector('[data-sam-panel] .detail'))`, { label: "expanded detail" });
    const ariaExpanded = await page.evaluate(`document.querySelector('[data-sam-toggle="${PENDING_ID}"]').getAttribute('aria-expanded')`);
    facts = await collectLayoutFacts(page);

    check("expanded.count", "exactly one item is expanded", facts.details.count === 1, facts.details.count);
    check("expanded.aria", "aria-expanded follows the open row", ariaExpanded === "true", ariaExpanded);
    check("expanded.sections", "self-report and progress sections all render", facts.details.sectionLabels.length >= 5, facts.details.sectionLabels);
    check("expanded.form", "the review form is not rendered before review starts", facts.details.formRect === null, facts.details.formRect);
    check("expanded.grid", "detail-main and decision are laid out side by side above the breakpoint", viewport.stack ? facts.details.gridColumns.split(/\s+/).length === 1 : facts.details.gridColumns.split(/\s+/).length === 2, facts.details.gridColumns);
    if (viewport.stack) {
      check("expanded.decision", "decision stacks below the evidence at narrow widths", facts.details.decisionRect.y >= facts.details.mainRect.bottom - 1, {
        mainBottom: facts.details.mainRect.bottom,
        decisionTop: facts.details.decisionRect.y,
      });
    } else {
      check("expanded.decision", "decision sits to the right of the evidence with a gutter", facts.details.decisionRect.x > facts.details.mainRect.right, {
        mainRight: facts.details.mainRect.right,
        decisionLeft: facts.details.decisionRect.x,
      });
    }
    check("expanded.document", "no document-level horizontal overflow after expanding", facts.horizontal.documentOverflow <= 1, facts.horizontal.documentOverflow);
    check("expanded.panel", "no horizontal overflow inside the panel after expanding", facts.horizontal.panelOverflow <= 1, facts.horizontal.panelOverflow);
    check("expanded.children", "expanded content stays within the panel bounds", facts.horizontal.overflowingChildren.length === 0, facts.horizontal.overflowingChildren);
    check("expanded.errors", "no console or harness errors after expanding", cleanErrors(page, facts).length === 0, cleanErrors(page, facts));

    const reviewClicked = await page.evaluate(`(() => {
      const button = document.querySelector('[data-sam-review-start="${PENDING_ID}"]');
      if (!button) return false;
      button.click();
      return true;
    })()`);
    check("review.click", "the review action is present and clickable", reviewClicked === true, reviewClicked);
    await page.waitFor(`Boolean(document.querySelector('[data-sam-review-form="${PENDING_ID}"]'))`, { label: "review form" });

    const note = REVIEW_NOTE_FOR.zh;
    const focused = await page.evaluate(`(() => {
      const textarea = document.querySelector('[data-sam-review-note="${PENDING_ID}"]');
      if (!textarea) return false;
      textarea.focus();
      return document.activeElement === textarea;
    })()`);
    check("review.focus", "the acceptance note can be focused", focused === true, focused);
    await page.send("Input.insertText", { text: note });
    await page.waitFor(
      `Boolean(document.querySelector('[data-sam-review-note="${PENDING_ID}"]')) && document.querySelector('[data-sam-review-note="${PENDING_ID}"]').value === ${JSON.stringify(note)}`,
      { label: "textarea value after typing", timeoutMs: 3000 },
    );
    facts = await collectLayoutFacts(page);
    fullFacts = facts;

    check("review.form", "the form is visible inside the decision column", Boolean(facts.details.formRect && facts.details.formRect.width > 100 && facts.details.formRect.height > 80), facts.details.formRect);
    check("review.note", "typing reaches the controlled textarea", facts.details.textareaValue === note, { expectedLength: note.length, actualLength: facts.details.textareaValue?.length });
    check("review.placeholder", "the optional-note placeholder is present", Boolean(facts.details.textareaPlaceholder), facts.details.textareaPlaceholder);
    check("review.textarea.size", "the textarea remains large enough at this width", facts.details.textareaRect.width >= 150 && facts.details.textareaRect.height >= 70, facts.details.textareaRect);
    check("review.textarea.bounds", "the textarea stays inside the decision column", numbersWithinRect(facts.details.textareaRect, facts.details.decisionRect), {
      textarea: facts.details.textareaRect,
      decision: facts.details.decisionRect,
    });
    const verdicts = facts.details.verdictButtons;
    check("review.verdict.count", "accept and return buttons both render", verdicts.length === 2 && verdicts.every((button) => !button.disabled), verdicts.map((button) => ({ verdict: button.verdict, disabled: button.disabled })));
    check("review.verdict.size", "both verdict buttons meet the 32px control height", verdicts.length === 2 && verdicts.every((button) => button.rect.height >= 30 && button.rect.width >= 30), verdicts.map((button) => ({ verdict: button.verdict, rect: button.rect })));
    check("review.verdict.bounds", "both verdict buttons stay inside the decision column", verdicts.length === 2 && verdicts.every((button) => numbersWithinRect(button.rect, facts.details.decisionRect)), verdicts.map((button) => ({ verdict: button.verdict, rect: button.rect })));
    check("review.buttons.inside", "all visible buttons stay horizontally within the panel", facts.details.buttonRects.every((button) => horizontallyWithinRect(button.rect, facts.panel.rect)), facts.details.buttonRects.filter((button) => !horizontallyWithinRect(button.rect, facts.panel.rect)));
    check("review.document", "no document-level horizontal overflow with the form open", facts.horizontal.documentOverflow <= 1, facts.horizontal.documentOverflow);
    check("review.panel", "no horizontal overflow inside the panel with the form open", facts.horizontal.panelOverflow <= 1, facts.horizontal.panelOverflow);
    check("review.children", "form content stays within the panel bounds", facts.horizontal.overflowingChildren.length === 0, facts.horizontal.overflowingChildren);
    check("review.errors", "no console or harness errors after opening and typing in the form", cleanErrors(page, facts).length === 0, cleanErrors(page, facts));

    const archiveClicked = await page.evaluate(`(() => {
      const summary = document.querySelector('[data-sam-group="accepted"] > summary');
      if (!summary) return false;
      summary.click();
      return true;
    })()`);
    await page.waitFor(`document.querySelector('[data-sam-group="accepted"]').hasAttribute('open')`, { label: "accepted archive open" });
    const openFacts = await collectLayoutFacts(page);
    check("archive.click", "the accepted archive can be expanded", archiveClicked === true, archiveClicked);
    check("archive.visible", "the archived row is laid out and visible after opening", openFacts.acceptedOpen === true && openFacts.acceptedRowVisible === true && openFacts.acceptedRowRect.height > 0 && openFacts.acceptedRowRect.width > 0, {
      rect: openFacts.acceptedRowRect,
      visible: openFacts.acceptedRowVisible,
    });
    check("archive.overflow", "the open archive creates no horizontal overflow", openFacts.horizontal.documentOverflow <= 1 && openFacts.horizontal.panelOverflow <= 1 && openFacts.horizontal.overflowingChildren.length === 0, openFacts.horizontal);
    check("archive.errors", "no console or harness errors after opening the archive", cleanErrors(page, openFacts).length === 0, cleanErrors(page, openFacts));

    return {
      ...viewport,
      passed: checks.every((entry) => entry.ok),
      checks,
      measurements: {
        baseline: null,
        expanded: null,
        final: {
          document: fullFacts.document,
          panel: fullFacts.panel,
          rows: fullFacts.rows,
          details: fullFacts.details,
          horizontal: fullFacts.horizontal,
          acceptedOpen: openFacts.acceptedOpen,
          acceptedRowRect: openFacts.acceptedRowRect,
        },
      },
    };
  } catch (error) {
    check("runtime", "layout audit completed without a harness exception", false, error && error.stack ? error.stack : String(error));
    return { ...viewport, passed: false, checks, measurements: fullFacts || facts || null };
  }
}

async function main() {
  const { report } = parseArgs(process.argv.slice(2));
  const chrome = await launchChrome();
  const server = await startHarnessServer();
  const page = await openHarnessPage(chrome, server.baseUrl);
  const startedAt = new Date().toISOString();
  try {
    const version = await page.cdp.send("Browser.getVersion");
    const viewports = [];
    for (const viewport of VIEWPORTS) {
      const result = await auditViewport(page, server.baseUrl, viewport);
      viewports.push(result);
      const seconds = (result.checks || []).filter((entry) => entry.ok).length;
      console.log(`${result.passed ? "PASS" : "FAIL"}  ${String(result.width).padStart(4)}x${String(result.height).padEnd(4)} ${result.name.padEnd(10)}  ${seconds}/${result.checks.length} checks`);
      for (const failed of result.checks.filter((entry) => !entry.ok)) {
        console.log(`      ✗ ${failed.id}: ${failed.label}`);
        if (failed.evidence !== undefined) console.log(`        ${JSON.stringify(failed.evidence).slice(0, 700)}`);
      }
    }

    const reportBody = {
      generatedAt: startedAt,
      harness: "chrome-headless-shell over CDP (dynamic DOM measurement; no screenshot-coordinate assertions)",
      node: process.version,
      browser: version.product,
      protocol: version.protocolVersion,
      source: "client.js (served unchanged; React 18.3.1 UMD vendored in tools/vendor/react)",
      viewports,
      passed: viewports.every((viewport) => viewport.passed),
    };

    fs.mkdirSync(path.dirname(report), { recursive: true });
    fs.writeFileSync(report, `${JSON.stringify(reportBody, null, 2)}\n`);
    console.log(`\n${reportBody.passed ? "PASS" : "FAIL"}  ${viewports.length} viewports · report: ${path.relative(REPO_ROOT, report)}`);
    if (!reportBody.passed) process.exitCode = 1;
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
