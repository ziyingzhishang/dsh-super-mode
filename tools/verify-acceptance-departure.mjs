#!/usr/bin/env node
// Dynamic CDP audit for in-place verified acceptance departure (WI-342).
//
// Usage: node tools/verify-acceptance-departure.mjs [--report docs/ui-acceptance-departure-report.json]
//
// Drives the real client.js inside the synthetic host harness. A verified
// acceptance returns `sourceEventSeq`, so the accepted row must stay in its
// original slot with an accepted badge/strikethrough and leave after five real
// seconds. The audit exercises real timers, pointer hover, keyboard focus and
// the aria live announcement; it never asserts from screenshot coordinates.

import fs from "node:fs";
import path from "node:path";
import { REPO_ROOT, launchChrome, openHarnessPage, startHarnessServer } from "./ui-cdp.mjs";

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const KEY_CODES = { Tab: 9 };

const ITEMS = [
  {
    id: "WI-901",
    title: "第一条待验收",
    status: "done",
    assignee: "lead",
    revision: 2,
    updatedAt: "2026-12-15T15:30:00.000Z",
    verification: { state: "unverified", checkedAt: "2026-12-15T15:30:00.000Z" },
    acceptance: null,
    result: { summary: "第一条的证据已齐备。", artifacts: [], checks: [], limitations: [], references: [] },
  },
  {
    id: "WI-902",
    title: "第二条待验收",
    status: "done",
    assignee: "lead",
    revision: 3,
    updatedAt: "2026-12-15T15:20:00.000Z",
    verification: { state: "unverified", checkedAt: "2026-12-15T15:20:00.000Z" },
    acceptance: null,
    result: { summary: "第二条的证据已齐备。", artifacts: [], checks: [], limitations: [], references: [] },
  },
  {
    id: "WI-903",
    title: "第三条待验收",
    status: "done",
    assignee: "lead",
    revision: 1,
    updatedAt: "2026-12-15T15:10:00.000Z",
    verification: { state: "unverified", checkedAt: "2026-12-15T15:10:00.000Z" },
    acceptance: null,
    result: { summary: "第三条的证据已齐备。", artifacts: [], checks: [], limitations: [], references: [] },
  },
];

const ACCEPTANCE_RESULT = {
  ok: true,
  commandId: "cmd-cdp-departure-1",
  sourceEventSeq: 9001,
  text: "Human acceptance recorded for WI-902: accepted at revision 3. Command cmd-cdp-departure-1.",
};

const SNAPSHOT = `(() => {
  const row = document.querySelector('[data-sam-leaving="WI-902"]');
  const title = row ? row.querySelector('.samx-row-title') : null;
  const bar = row ? row.querySelector('.samx-leaving-bar') : null;
  const pill = row ? row.querySelector('.samx-pill') : null;
  const live = document.querySelector('[data-sam-leaving-status]');
  const feedback = document.querySelector('[data-sam-feedback]');
  const active = document.activeElement;
  const selected = document.querySelector('[data-sam-tab][aria-selected="true"]');
  const acceptedTitle = document.querySelector('[data-sam-open="WI-902"] .samx-row-title');
  const style = (element, property) => element ? getComputedStyle(element).getPropertyValue(property) : null;
  const attr = (element, name) => element ? element.getAttribute(name) : null;
  return {
    now: performance.now(),
    present: Boolean(row),
    paused: attr(row, 'data-sam-leaving-paused'),
    rowRole: attr(row, 'role'),
    rowTabIndex: row ? row.tabIndex : null,
    rowAriaLabel: attr(row, 'aria-label'),
    rowTitle: attr(row, 'title'),
    titleText: title ? title.textContent : null,
    titleDecoration: style(title, 'text-decoration-line'),
    pillText: pill ? pill.textContent : null,
    barState: style(bar, 'animation-play-state'),
    barTransform: style(bar, 'transform'),
    barDuration: style(bar, 'animation-duration'),
    liveRole: attr(live, 'role'),
    liveMode: attr(live, 'aria-live'),
    liveAtomic: attr(live, 'aria-atomic'),
    liveText: live ? live.textContent : null,
    feedback: feedback ? feedback.textContent : null,
    openRows: Array.from(document.querySelectorAll('[data-sam-open]')).map((el) => el.getAttribute('data-sam-open')),
    allRows: Array.from(document.querySelectorAll('[data-sam-workitem]')).map((el) => el.getAttribute('data-sam-workitem')),
    activeOpen: attr(active, 'data-sam-open'),
    activeLeaving: attr(active, 'data-sam-leaving'),
    activeTag: active ? active.tagName : null,
    selectedTab: attr(selected, 'data-sam-tab'),
    tabs: Array.from(document.querySelectorAll('[data-sam-tab]')).map((el) => el.textContent.trim()),
    acceptedTitleDecoration: style(acceptedTitle, 'text-decoration-line'),
  };
})()`;

function parseArgs(argv) {
  let report = "docs/ui-acceptance-departure-report.json";
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === "--report" && argv[i + 1]) {
      report = argv[i + 1];
      i += 1;
    }
  }
  return { report: path.resolve(REPO_ROOT, report) };
}

function scaleX(transform) {
  if (!transform || transform === "none") return 1;
  const match = /^matrix\(([^)]+)\)$/.exec(transform);
  if (!match) return NaN;
  return Number(match[1].split(",")[0]);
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

async function clickSelector(page, selector) {
  const point = await page.evaluate(`(() => {
    const element = document.querySelector(${JSON.stringify(selector)});
    if (!element) return null;
    element.scrollIntoView({ block: 'center', inline: 'nearest' });
    const rect = element.getBoundingClientRect();
    return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2, width: rect.width, height: rect.height };
  })()`);
  if (!point || point.width === 0 || point.height === 0) {
    throw new Error(`element is not clickable: ${selector}`);
  }
  await page.send("Input.dispatchMouseEvent", {
    type: "mouseMoved", x: point.x, y: point.y, button: "none", buttons: 0, pointerType: "mouse",
  });
  await sleep(20);
  await page.send("Input.dispatchMouseEvent", {
    type: "mousePressed", x: point.x, y: point.y, button: "left", buttons: 1, clickCount: 1, pointerType: "mouse",
  });
  await page.send("Input.dispatchMouseEvent", {
    type: "mouseReleased", x: point.x, y: point.y, button: "left", buttons: 0, clickCount: 1, pointerType: "mouse",
  });
  return point;
}

async function waitForCondition(page, expression, timeoutMs = 3000) {
  try {
    await page.waitFor(expression, { timeoutMs });
    return true;
  } catch {
    return false;
  }
}

async function snapshot(page) {
  return page.evaluate(SNAPSHOT);
}

async function run(page, baseUrl) {
  const checks = [];
  const record = {};
  const check = (id, label, ok, evidence) => {
    checks.push({ id, label, ok: Boolean(ok), evidence });
  };

  await page.setViewport(1440, 900);
  await page.goto(`${baseUrl}/harness?lang=zh&variant=host`);
  await page.evaluate(
    `window.__samHarness.setItems(${JSON.stringify(ITEMS)});`
    + `window.__samHarness.acceptanceResult = ${JSON.stringify(ACCEPTANCE_RESULT)}; true`,
  );
  const seeded = await waitForCondition(
    page,
    `document.querySelectorAll('[data-sam-open]').length === 3`
    + ` && Array.from(document.querySelectorAll('[data-sam-open]')).map((el) => el.getAttribute('data-sam-open')).join(',') === 'WI-901,WI-902,WI-903'`,
  );
  const initial = await snapshot(page);
  record.initial = initial;
  check("setup.rows", "three active rows are seeded in the documented display order", seeded && initial.openRows.join(",") === "WI-901,WI-902,WI-903", initial);
  if (!seeded) return { checks, record };

  // Open the middle row and accept it through real pointer clicks.
  await clickSelector(page, '[data-sam-open="WI-902"]');
  const opened = await waitForCondition(
    page,
    `document.querySelector('[data-sam-panel]') && document.querySelector('[data-sam-panel]').getAttribute('data-view') === 'detail'`,
  );
  if (!opened) {
    check("setup.detail", "clicking the middle row opens its detail view", false, await snapshot(page));
    return { checks, record };
  }
  await page.evaluate("window.__acceptAt = performance.now(); true");
  await clickSelector(page, '[data-sam-review-verdict="accepted"]');
  // Move the pointer off the list before the row renders so no accidental
  // mouseenter can hold the countdown during the first timer segment.
  await page.send("Input.dispatchMouseEvent", {
    type: "mouseMoved", x: 2, y: 2, button: "none", buttons: 0, pointerType: "mouse",
  });
  const appeared = await waitForCondition(page, `document.querySelector('[data-sam-leaving="WI-902"]') !== null`, 3000);
  const focusRestored = appeared
    ? await waitForCondition(
      page,
      `document.activeElement && document.activeElement.getAttribute('data-sam-open') === 'WI-903'`,
      3000,
    )
    : false;
  const accepted = await snapshot(page);
  const acceptAt = await page.evaluate("window.__acceptAt");
  record.acceptAt = acceptAt;
  record.accepted = accepted;
  record.focusRestored = focusRestored;

  check("departure.inPlace", "verified acceptance shows no success banner, removes only the open row from the active tab, and keeps the accepted row in its original slot",
    appeared
    && accepted.feedback === null
    && accepted.openRows.join(",") === "WI-901,WI-903"
    && accepted.allRows.join(",") === "WI-901,WI-902,WI-903"
    && String(accepted.pillText || "").includes("已验收")
    && accepted.titleText === "第二条待验收",
    accepted);
  check("departure.strikethrough", "the in-place accepted title renders a real line-through", String(accepted.titleDecoration || "").includes("line-through"), { decoration: accepted.titleDecoration });
  check("departure.focusRestored", "after acceptance the keyboard focus rests on the next active row rather than being dropped", focusRestored && accepted.activeOpen === "WI-903", { focusRestored, activeOpen: accepted.activeOpen, activeTag: accepted.activeTag });
  check("departure.a11y", "the leaving row is a focusable group with accepted/pause wording in its label and a polite atomic status region",
    accepted.rowRole === "group"
    && accepted.rowTabIndex === 0
    && String(accepted.rowAriaLabel || "").includes("已验收工作项 WI-902")
    && String(accepted.rowAriaLabel || "").includes("5 秒后移出列表")
    && accepted.liveRole === "status"
    && accepted.liveMode === "polite"
    && accepted.liveAtomic === "true"
    && String(accepted.liveText || "").includes("已验收工作项 WI-902")
    && accepted.barDuration === "5s"
    && accepted.barState === "running"
    && accepted.paused === "false",
    { rowRole: accepted.rowRole, rowTabIndex: accepted.rowTabIndex, rowAriaLabel: accepted.rowAriaLabel, liveRole: accepted.liveRole, liveMode: accepted.liveMode, liveAtomic: accepted.liveAtomic, liveText: accepted.liveText, barDuration: accepted.barDuration, barState: accepted.barState });

  if (!appeared) return { checks, record };

  // Keyboard: Shift+Tab from the focused neighbor enters the leaving row.
  await sendKey(page, "Tab", { shift: true });
  let keyboardFocused = await waitForCondition(
    page,
    `document.activeElement && document.activeElement.getAttribute('data-sam-leaving') === 'WI-902'`,
    2000,
  );
  if (!keyboardFocused) {
    // Keep the remaining pause/resume assertions meaningful even if the real
    // keyboard path regressed; the failed check above carries the evidence.
    await page.evaluate("document.querySelector('[data-sam-leaving=\"WI-902\"]').focus({ preventScroll: true }); true");
    keyboardFocused = false;
  }
  const focusPaused = await waitForCondition(
    page,
    `document.querySelector('[data-sam-leaving="WI-902"]') && document.querySelector('[data-sam-leaving="WI-902"]').getAttribute('data-sam-leaving-paused') === 'true'`,
    2000,
  );
  const pausedSnapshot = await snapshot(page);
  record.pausedSnapshot = pausedSnapshot;
  check("keyboard.shiftTabReachesRow", "Shift+Tab from the restored neighbor focuses the leaving row", keyboardFocused === true, { activeLeaving: pausedSnapshot.activeLeaving, activeTag: pausedSnapshot.activeTag });
  check("keyboard.focusPauses", "focus pauses the countdown, its bar animation and the live-region wording",
    focusPaused
    && pausedSnapshot.paused === "true"
    && pausedSnapshot.barState === "paused"
    && String(pausedSnapshot.rowAriaLabel || "").includes("移出已暂停")
    && String(pausedSnapshot.rowTitle || "").includes("移出已暂停")
    && String(pausedSnapshot.liveText || "").includes("移出已暂停"),
    pausedSnapshot);

  // Hold past the original five-second deadline. If focus did not pause it,
  // the row would be gone by now.
  const pausedScale = scaleX(pausedSnapshot.barTransform);
  const holdMs = Math.max(0, acceptAt + 5400 - pausedSnapshot.now);
  await sleep(holdMs);
  const heldSnapshot = await snapshot(page);
  const heldScale = scaleX(heldSnapshot.barTransform);
  record.heldSnapshot = heldSnapshot;
  record.focusHoldMs = holdMs;
  check("keyboard.focusHoldsPastDeadline", "five seconds after acceptance the keyboard-held row is still in place with its bar frozen",
    heldSnapshot.present === true
    && heldSnapshot.paused === "true"
    && heldSnapshot.barState === "paused"
    && Number.isFinite(pausedScale)
    && Number.isFinite(heldScale)
    && Math.abs(pausedScale - heldScale) < 0.01,
    { elapsedSinceAccept: heldSnapshot.now - acceptAt, present: heldSnapshot.present, paused: heldSnapshot.paused, barState: heldSnapshot.barState, pausedScale, heldScale });

  // Tab leaves the row: focus moves to the following active row and the timer
  // resumes from its stored remaining segment, not from a fresh five seconds.
  await sendKey(page, "Tab");
  const tabResumed = await waitForCondition(
    page,
    `document.activeElement && document.activeElement.getAttribute('data-sam-open') === 'WI-903'`,
    2000,
  );
  const resumed = tabResumed
    ? await waitForCondition(
      page,
      `document.querySelector('[data-sam-leaving="WI-902"]') && document.querySelector('[data-sam-leaving="WI-902"]').getAttribute('data-sam-leaving-paused') === 'false'`,
      2000,
    )
    : false;
  const resumedSnapshot = await snapshot(page);
  record.resumedSnapshot = resumedSnapshot;
  check("keyboard.tabResumes", "Tab moves focus to the next active row and resumes the remaining countdown", tabResumed && resumed && resumedSnapshot.activeOpen === "WI-903" && resumedSnapshot.paused === "false" && resumedSnapshot.barState === "running", resumedSnapshot);

  // Let it run for a while so a hover hold proves the remaining time is not
  // reset to a full five seconds on release.
  await sleep(1500);
  const runningSnapshot = await snapshot(page);
  record.runningSnapshot = runningSnapshot;
  check("timer.runsAfterResume", "after 1.5 seconds of resumed running the row is still present and its bar is moving", runningSnapshot.present === true && runningSnapshot.paused === "false" && runningSnapshot.activeOpen === "WI-903" && runningSnapshot.barState === "running", runningSnapshot);

  // Pointer hover: a real CDP mouse move onto the row must pause it too.
  const hoverPoint = await page.evaluate(`(() => {
    const row = document.querySelector('[data-sam-leaving="WI-902"]');
    if (!row) return null;
    const rect = row.getBoundingClientRect();
    const x = Math.round(rect.left + rect.width / 2);
    const y = Math.round(rect.top + rect.height / 2);
    const hit = document.elementFromPoint(x, y);
    const target = hit && hit.closest ? hit.closest('[data-sam-leaving]') : null;
    return { x, y, hitLeaving: target ? target.getAttribute('data-sam-leaving') : null };
  })()`);
  record.hoverPoint = hoverPoint;
  if (hoverPoint) {
    await page.send("Input.dispatchMouseEvent", {
      type: "mouseMoved", x: hoverPoint.x, y: hoverPoint.y, button: "none", buttons: 0, pointerType: "mouse",
    });
  }
  const hoverPaused = hoverPoint && hoverPoint.hitLeaving === "WI-902"
    ? await waitForCondition(
      page,
      `document.querySelector('[data-sam-leaving="WI-902"]') && document.querySelector('[data-sam-leaving="WI-902"]').getAttribute('data-sam-leaving-paused') === 'true'`,
      2000,
    )
    : false;
  const hoverSnapshot = await snapshot(page);
  record.hoverSnapshot = hoverSnapshot;
  check("hover.pauses", "a real pointer hover over the leaving row pauses the countdown and bar", hoverPaused && hoverSnapshot.paused === "true" && hoverSnapshot.barState === "paused" && hoverSnapshot.activeOpen === "WI-903", { hoverPoint, hoverPaused, paused: hoverSnapshot.paused, barState: hoverSnapshot.barState, ariaLabel: hoverSnapshot.rowAriaLabel });

  // Hold the hover beyond the row's remaining time; it must stay alive.
  await sleep(4500);
  const hoverHeld = await snapshot(page);
  record.hoverHeld = hoverHeld;
  check("hover.holdsPastRemaining", "the hovered row stays after its remaining time would have elapsed while paused", hoverHeld.present === true && hoverHeld.paused === "true" && hoverHeld.barState === "paused", { now: hoverHeld.now, present: hoverHeld.present, paused: hoverHeld.paused, barState: hoverHeld.barState });

  // Release the hover and measure only the remaining segment.
  await page.send("Input.dispatchMouseEvent", {
    type: "mouseMoved", x: 2, y: 2, button: "none", buttons: 0, pointerType: "mouse",
  });
  const releaseResumed = await waitForCondition(
    page,
    `document.querySelector('[data-sam-leaving="WI-902"]') && document.querySelector('[data-sam-leaving="WI-902"]').getAttribute('data-sam-leaving-paused') === 'false'`,
    2000,
  );
  const releasedAtSnapshot = await snapshot(page);
  const releasedAt = releasedAtSnapshot.now;
  record.releasedAt = releasedAt;
  const removed = await waitForCondition(page, `document.querySelector('[data-sam-leaving="WI-902"]') === null`, 6000);
  const gone = await snapshot(page);
  const goneAt = gone.now;
  record.goneAt = goneAt;
  const elapsedAfterRelease = goneAt - releasedAt;
  record.elapsedAfterRelease = elapsedAfterRelease;
  const runningBeforeHover = runningSnapshot.now - resumedSnapshot.now;
  record.runningBeforeHover = runningBeforeHover;
  check("hover.releaseRunsRemaining", "on pointer leave the countdown resumes and removes the row after its remaining segment, not a fresh five seconds",
    releaseResumed
    && removed
    && elapsedAfterRelease > 1500
    && elapsedAfterRelease < 4500
    && elapsedAfterRelease > 5000 - runningBeforeHover - 1500,
    { releaseResumed, removed, elapsedAfterRelease, runningBeforeHover, expectedRemainingApprox: 5000 - runningBeforeHover });

  record.gone = gone;
  check("departure.cleanup", "after the real five-second departure the row and its timer are gone, with the accepted count moved to the accepted tab",
    gone.present === false
    && gone.allRows.join(",") === "WI-901,WI-903"
    && gone.openRows.join(",") === "WI-901,WI-903"
    && gone.feedback === null
    && gone.tabs.some((text) => text.includes("待处理") && text.includes("2"))
    && gone.tabs.some((text) => text.includes("已验收") && text.includes("1"))
    && gone.activeOpen === "WI-903",
    gone);

  // The projection-local accepted decision now belongs to the accepted tab as
  // an ordinary, non-leaving row.
  await clickSelector(page, '[data-sam-tab="accepted"]');
  const acceptedTabShown = await waitForCondition(
    page,
    `document.querySelector('[data-sam-open="WI-902"]') !== null && document.querySelector('[data-sam-leaving="WI-902"]') === null`,
    3000,
  );
  const acceptedTab = await snapshot(page);
  record.acceptedTab = acceptedTab;
  check("accepted.tabOwnsRow", "the accepted row is a normal row on the accepted tab once the departure finishes",
    acceptedTabShown
    && acceptedTab.selectedTab === "accepted"
    && acceptedTab.openRows.join(",") === "WI-902"
    && acceptedTab.present === false
    && String(acceptedTab.acceptedTitleDecoration || "").includes("none")
    && String(acceptedTab.acceptedTitleDecoration || "").includes("line-through") === false,
    acceptedTab);

  const errors = await page.evaluate("({ harness: window.__samHarness.errors.slice(), clicks: window.__samHarness.clicks.map((entry) => ({ type: entry.type, id: entry.payload && entry.payload.id, verdict: entry.payload && entry.payload.verdict })) })");
  record.errors = errors;
  check("errors.clean", "the real acceptance, pause, resume and tab interactions log no harness, console or page errors",
    errors.harness.length === 0
    && page.errors.length === 0
    && errors.clicks.length === 1
    && errors.clicks[0].id === "WI-902"
    && errors.clicks[0].verdict === "accepted",
    { harness: errors.harness, page: page.errors.slice(0, 5), clicks: errors.clicks });

  return { checks, record };
}

const args = parseArgs(process.argv.slice(2));
const chrome = await launchChrome();
const server = await startHarnessServer();
const page = await openHarnessPage(chrome, server.baseUrl);
let result;
try {
  result = await run(page, server.baseUrl);
} catch (error) {
  result = {
    checks: [{ id: "runtime", label: "acceptance departure audit completed without a harness exception", ok: false, evidence: String(error && error.stack ? error.stack : error) }],
    record: {},
  };
} finally {
  await page.close();
  await server.close();
  await chrome.close();
}

const failed = result.checks.filter((check) => !check.ok).length;
for (const item of result.checks) {
  if (item.ok) console.log(`PASS  ${item.id}`);
  else {
    console.log(`FAIL  ${item.id}: ${item.label}`);
    console.log(`      ${JSON.stringify(item.evidence)}`);
  }
}
const report = {
  generatedAt: new Date().toISOString(),
  harness: "chrome-headless-shell over CDP with real pointer and keyboard events, live DOM measurements, computed styles and real timers (no screenshot-coordinate assertions)",
  source: "client.js (served unchanged; synthetic host harness with a verified-acceptance submit result)",
  passed: failed === 0,
  summary: { checks: result.checks.length, failures: failed },
  checks: result.checks,
  record: result.record,
};
fs.mkdirSync(path.dirname(args.report), { recursive: true });
fs.writeFileSync(args.report, JSON.stringify(report, null, 2) + "\n");
console.log(`${failed === 0 ? "PASS" : "FAIL"}  acceptance departure audit · ${result.checks.length - failed}/${result.checks.length} checks · report: ${path.relative(REPO_ROOT, args.report)}`);
process.exitCode = failed === 0 ? 0 : 1;
