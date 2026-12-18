#!/usr/bin/env node
// Dynamic CDP audit for the R1 acceptance receipt UI.
//
// Usage: node tools/verify-receipt-ui.mjs [--report docs/ui-receipt-report.json]
//
// Drives the real built client.js inside the synthetic host harness with real
// pointer events. It checks the rendered snapshot/legacy states, the raw JSON
// disclosure at desktop and mobile widths, the explicit recheck and void
// confirmation paths, and that both requests stay visibly busy until the host
// projection arrives (no optimistic receipt mutation).

import fs from "node:fs";
import path from "node:path";
import { REPO_ROOT, launchChrome, openHarnessPage, startHarnessServer } from "./ui-cdp.mjs";

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function parseArgs(argv) {
  let report = "docs/ui-receipt-report.json";
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === "--report" && argv[i + 1]) {
      report = argv[i + 1];
      i += 1;
    }
  }
  return { report: path.resolve(REPO_ROOT, report) };
}

const flat = (value) => String(value || "").replace(/\s+/g, " ").trim();

function makeReceipt() {
  return {
    version: 1,
    id: "RCPT-CDP-1",
    snapshot: {
      version: 1,
      capturedAt: "2026-12-15T16:00:00.000Z",
      root: "/work/demo",
      resultDigest: "d".repeat(64),
      checksDigest: "e".repeat(64),
      evidenceDigest: "f".repeat(64),
      coverage: "partial",
      items: [
        {
          index: 0, source: "artifact", kind: "file", ref: "docs/guide.md", status: "bound",
          absPath: "/work/demo/docs/guide.md", bytes: 128, sha256: "b".repeat(64),
        },
        {
          index: 1, source: "check", kind: "command", ref: "npm test", status: "unverifiable",
          reason: "checks_not_rerun",
        },
        {
          index: 2, source: "artifact", kind: "file", ref: "https://example.test/report",
          status: "skipped", reason: "not_local_file",
        },
      ],
      counts: { artifacts: 2, checks: 1, references: 0, bound: 1, unverifiable: 1, skipped: 1 },
    },
    lastCheck: null,
  };
}

const acceptedReceipt = {
  id: "WI-R1-1",
  title: "带回执快照的验收",
  status: "done",
  assignee: "lead",
  revision: 3,
  updatedAt: "2026-12-15T16:20:00.000Z",
  verification: { state: "accepted" },
  acceptance: {
    verdict: "accepted",
    byType: "user",
    by: "local-user",
    basedOnRevision: 3,
    note: "回执已核对",
    at: "2026-12-15T16:20:00.000Z",
    commandId: "cmd-accept-cdp",
    receipt: makeReceipt(),
  },
  result: {
    summary: "验收回执交互验证样本。",
    artifacts: [{ kind: "file", path: "docs/guide.md" }],
    checks: [{ command: "npm test", exitCode: 0 }],
    limitations: [],
    references: [],
  },
};

const legacyAccepted = {
  ...acceptedReceipt,
  id: "WI-R1-2",
  title: "旧格式验收",
  acceptance: {
    verdict: "accepted",
    byType: "user",
    by: "local-user",
    basedOnRevision: 3,
    note: "旧记录未保存快照",
    at: "2026-12-15T16:00:00.000Z",
    commandId: "cmd-accept-legacy",
  },
};

const checkedAcceptance = {
  ...acceptedReceipt,
  acceptance: {
    ...acceptedReceipt.acceptance,
    receipt: {
      ...acceptedReceipt.acceptance.receipt,
      lastCheck: {
        commandId: "cmd-cdp-recheck-1",
        at: "2026-12-15T16:30:00.000Z",
        byType: "user",
        by: "local-user",
        outcome: "changed",
        counts: { tracked: 1, same: 0, changed: 1, missing: 0, unstable: 0, unavailable: 0 },
        files: [{
          index: 0, ref: "docs/guide.md", status: "changed",
          expectedSha256: "b".repeat(64), sha256: "c".repeat(64), bytes: 129,
        }],
      },
    },
  },
};

const voidedAcceptance = {
  ...checkedAcceptance,
  verification: { state: "unverified" },
  acceptance: {
    ...checkedAcceptance.acceptance,
    voided: {
      at: "2026-12-15T16:40:00.000Z",
      byType: "user",
      by: "local-user",
      commandId: "cmd-cdp-void-1",
      note: "需要重新取证",
    },
  },
};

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

async function waitFrames(page) {
  return page.evaluate(
    "new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true))))",
  );
}

async function waitForCondition(page, expression, timeoutMs = 3000) {
  try {
    await page.waitFor(expression, { timeoutMs });
    return true;
  } catch {
    return false;
  }
}

const SNAPSHOT = `(() => {
  const q = (selector) => document.querySelector(selector);
  const rect = (element) => {
    if (!element) return null;
    const box = element.getBoundingClientRect();
    return { left: box.left, right: box.right, top: box.top, bottom: box.bottom, width: box.width, height: box.height };
  };
  const receipt = q('[data-sam-receipt]');
  const recheck = q('[data-sam-receipt-recheck]');
  const voidButton = q('[data-sam-receipt-void]');
  const confirmBox = q('[data-sam-receipt-void-confirm-box]');
  const confirmButton = q('[data-sam-receipt-void-confirm]');
  const cancelButton = q('[data-sam-receipt-void-cancel]');
  const details = q('[data-sam-receipt-details]');
  const raw = q('[data-sam-receipt-raw]');
  const panel = q('[data-sam-panel]');
  const acceptanceRecord = q('[data-sam-acceptance-record]');
  const detailScroll = q('[data-sam-detail-scroll]');
  const feedback = q('[data-sam-feedback]');
  const buttonState = (element) => element ? {
    label: element.innerText,
    disabled: Boolean(element.disabled),
    ariaBusy: element.getAttribute('aria-busy'),
    rect: rect(element),
  } : null;
  return {
    viewport: { width: window.innerWidth, height: window.innerHeight },
    view: panel ? panel.getAttribute('data-view') : null,
    pageOverflow: document.documentElement.scrollWidth - window.innerWidth,
    detailOverflow: detailScroll ? detailScroll.scrollWidth - detailScroll.clientWidth : null,
    feedback: feedback ? feedback.innerText : null,
    reviewForm: Boolean(q('[data-sam-review-form]')),
    opened: Array.from(document.querySelectorAll('[data-sam-open]')).map((el) => el.getAttribute('data-sam-open')),
    acceptanceRecord: acceptanceRecord ? acceptanceRecord.getAttribute('data-sam-acceptance-record') : null,
    receipt: receipt ? {
      id: receipt.getAttribute('data-sam-receipt-id'),
      state: receipt.getAttribute('data-sam-receipt-state'),
      busy: receipt.getAttribute('data-sam-receipt-busy'),
      chip: receipt.querySelector('[data-sam-receipt-chip]') ? receipt.querySelector('[data-sam-receipt-chip]').innerText : null,
      text: receipt.innerText,
      rect: rect(receipt),
      summary: receipt.querySelector('[data-sam-receipt-summary]') ? receipt.querySelector('[data-sam-receipt-summary]').innerText : null,
      lastCheck: receipt.querySelector('[data-sam-receipt-last-check]') ? {
        outcome: receipt.querySelector('[data-sam-receipt-last-check]').getAttribute('data-sam-receipt-last-check'),
        text: receipt.querySelector('[data-sam-receipt-last-check]').innerText,
      } : null,
      noCheck: Boolean(receipt.querySelector('[data-sam-receipt-no-check]')),
      detailsOpen: details ? Boolean(details.open) : null,
      rawText: raw ? raw.textContent : null,
      rawRect: rect(raw),
      rawOverflow: raw ? raw.scrollWidth - raw.clientWidth : null,
    } : null,
    panelRect: rect(panel),
    recheck: buttonState(recheck),
    voidButton: buttonState(voidButton),
    confirmBox: confirmBox ? { text: confirmBox.innerText, rect: rect(confirmBox) } : null,
    confirmButton: buttonState(confirmButton),
    cancelButton: buttonState(cancelButton),
    calls: window.__samHarness.clicks.map((entry) => ({
      type: entry.type,
      id: entry.payload && entry.payload.id,
    })),
  };
})()`;

function inside(inner, outer) {
  return Boolean(inner && outer)
    && inner.left >= outer.left - 0.75
    && inner.right <= outer.right + 0.75
    && inner.top >= outer.top - 0.75
    && inner.bottom <= outer.bottom + 0.75;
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
  await page.evaluate(`window.__samHarness.setItems(${JSON.stringify([acceptedReceipt])}); true`);

  const acceptedTab = await waitForCondition(page, "Boolean(document.querySelector('[data-sam-tab=\"accepted\"]'))");
  if (acceptedTab) {
    await clickSelector(page, '[data-sam-tab="accepted"]');
  }
  const row = await waitForCondition(page, "Boolean(document.querySelector('[data-sam-open=\"WI-R1-1\"]'))");
  if (row) {
    await clickSelector(page, '[data-sam-open="WI-R1-1"]');
  }
  const receiptLoaded = await waitForCondition(
    page,
    "Boolean(document.querySelector('[data-sam-receipt]')) && document.querySelector('[data-sam-panel]').getAttribute('data-view') === 'detail'",
  );
  const initial = await snapshot(page);
  record.initial = initial;
  check("setup.acceptedDetail", "the accepted-tab row opens a detail with a receipt section", acceptedTab && row && receiptLoaded && initial.view === "detail" && initial.receipt && initial.receipt.state === "captured", initial);
  if (!receiptLoaded) return { checks, record };

  const copy = await page.evaluate(`(() => {
    const t = window.__samHarness.t;
    return {
      summary: t('receipt.snapshotSummary', { bound: '1', unverifiable: '1', skipped: '1', total: '3' }),
      noCheck: t('receipt.noCheck'),
      recheck: t('receipt.recheck'),
      recheckWorking: t('receipt.recheckWorking'),
      void: t('receipt.void'),
      voidWorking: t('receipt.voidWorking'),
      voidConfirm: t('receipt.voidConfirm'),
      voidConfirmButton: t('receipt.voidConfirmButton'),
      voidCancel: t('receipt.voidCancel'),
      voided: t('receipt.voided'),
      changed: t('receipt.outcome.changed'),
      coveragePartial: t('receipt.coverage.partial'),
      fileStatusUnverifiable: t('receipt.fileStatus.unverifiable'),
      legacyNote: t('receipt.old'),
      recorded: { recheck: t('receipt.recheckRecorded'), void: t('receipt.voidRecorded') },
    };
  })()`);
  record.copy = copy;
  const initialText = flat(initial.receipt.text);
  check(
    "receipt.captured",
    "the captured receipt renders its summary, scope chip, id and explicit no-recheck-yet note",
    initial.text !== null
      && initial.receipt.id === "RCPT-CDP-1"
      && initial.receipt.state === "captured"
      && initial.receipt.busy === "false"
      && initialText.includes(flat(copy.summary))
      && flat(initial.receipt.chip) === copy.coveragePartial
      && initialText.includes("RCPT-CDP-1")
      && initialText.includes(flat(copy.noCheck))
      && initial.receipt.noCheck
      && initial.receipt.lastCheck === null,
    { text: initialText, chip: initial.receipt.chip },
  );
  check(
    "receipt.layout.desktop",
    "receipt content and both actions stay inside the panel at 1440px and both actions are enabled",
    inside(initial.receipt.rect, initial.panelRect)
      && inside(initial.recheck.rect, initial.receipt.rect)
      && inside(initial.voidButton.rect, initial.receipt.rect)
      && initial.recheck.disabled === false
      && initial.voidButton.disabled === false
      && initial.recheck.rect.height >= 32
      && initial.voidButton.rect.height >= 32
      && initial.pageOverflow <= 0
      && (initial.detailOverflow === null || initial.detailOverflow <= 1),
    { panel: initial.panelRect, receipt: initial.receipt.rect, recheck: initial.recheck, void: initial.voidButton, pageOverflow: initial.pageOverflow },
  );

  await clickSelector(page, "[data-sam-receipt-details] > summary");
  const detailsOpened = await waitForCondition(page, "document.querySelector('[data-sam-receipt-details]').open === true");
  const details = await snapshot(page);
  record.details = details;
  check(
    "receipt.details.raw",
    "the raw receipt disclosure opens with the full snapshot JSON and does not widen the panel",
    detailsOpened
      && details.receipt.detailsOpen
      && details.receipt.rawText.includes('"checks_not_rerun"')
      && details.receipt.rawText.includes('"id": "RCPT-CDP-1"')
      && details.receipt.rawRect.right <= details.receipt.rect.right + 0.75
      && details.receipt.rawOverflow <= 1
      && details.pageOverflow <= 0,
    { rawRight: details.receipt.rawRect.right, receiptRight: details.receipt.rect.right, rawOverflow: details.receipt.rawOverflow },
  );

  await page.setViewport(390, 844);
  await waitFrames(page);
  const narrow = await snapshot(page);
  record.narrow = narrow;
  check(
    "receipt.layout.mobile",
    "the receipt, disclosure and both action buttons stay inside the panel at 390px without horizontal overflow",
    inside(narrow.receipt.rect, narrow.panelRect)
      && inside(narrow.recheck.rect, narrow.receipt.rect)
      && inside(narrow.voidButton.rect, narrow.receipt.rect)
      && narrow.receipt.rawRect.right <= narrow.receipt.rect.right + 0.75
      && narrow.pageOverflow <= 0
      && (narrow.detailOverflow === null || narrow.detailOverflow <= 1),
    { panel: narrow.panelRect, receipt: narrow.receipt.rect, recheck: narrow.recheck, void: narrow.voidButton, pageOverflow: narrow.pageOverflow },
  );
  await page.setViewport(1440, 900);
  await waitFrames(page);

  await clickSelector(page, "[data-sam-receipt-recheck]");
  const recheckBusy = await waitForCondition(
    page,
    "document.querySelector('[data-sam-receipt]').getAttribute('data-sam-receipt-busy') === 'recheck'",
  );
  const pendingRecheck = await snapshot(page);
  record.pendingRecheck = pendingRecheck;
  check(
    "receipt.recheck.request",
    "clicking recheck sends only its id and immediately shows a disabled busy state without changing the snapshot",
    recheckBusy
      && pendingRecheck.calls.length === 1
      && pendingRecheck.calls[0].type === "recheck"
      && pendingRecheck.calls[0].id === "WI-R1-1"
      && flat(pendingRecheck.recheck.label) === copy.recheckWorking
      && pendingRecheck.recheck.disabled
      && pendingRecheck.recheck.ariaBusy === "true"
      && pendingRecheck.voidButton.disabled
      && pendingRecheck.receipt.state === "captured"
      && pendingRecheck.receipt.lastCheck === null,
    { calls: pendingRecheck.calls, recheck: pendingRecheck.recheck, void: pendingRecheck.voidButton },
  );

  await page.evaluate("window.__samHarness.resolveRecheck({ ok: true, commandId: 'cmd-cdp-recheck-1', text: '已提交复核。', sourceEventSeq: 91 }); true");
  await waitFrames(page);
  const acknowledgedRecheck = await snapshot(page);
  record.acknowledgedRecheck = acknowledgedRecheck;
  check(
    "receipt.recheck.awaitsProjection",
    "an acknowledged recheck stays busy until a projection with that command id actually arrives",
    acknowledgedRecheck.receipt.busy === "recheck"
      && acknowledgedRecheck.receipt.state === "captured"
      && acknowledgedRecheck.receipt.lastCheck === null
      && flat(acknowledgedRecheck.recheck.label) === copy.recheckWorking
      && acknowledgedRecheck.voidButton.disabled
      && acknowledgedRecheck.calls.length === 1,
    { busy: acknowledgedRecheck.receipt.busy, recheck: acknowledgedRecheck.recheck, lastCheck: acknowledgedRecheck.receipt.lastCheck },
  );

  await page.evaluate(`window.__samHarness.setItems(${JSON.stringify([checkedAcceptance])}); true`);
  const recheckArrived = await waitForCondition(
    page,
    "document.querySelector('[data-sam-receipt]').getAttribute('data-sam-receipt-state') === 'changed'"
      + " && document.querySelector('[data-sam-receipt]').getAttribute('data-sam-receipt-busy') === 'false'",
  );
  const checked = await snapshot(page);
  record.checked = checked;
  const checkedText = flat(checked.receipt.text);
  check(
    "receipt.recheck.projection",
    "the matching projection replaces busy with the new changed outcome and re-enables both actions",
    recheckArrived
      && checked.receipt.state === "changed"
      && checked.receipt.busy === "false"
      && checked.receipt.lastCheck
      && checked.receipt.lastCheck.outcome === "changed"
      && checkedText.includes(copy.changed)
      && checked.receipt.lastCheck.text.includes("一致 0/1")
      && checked.receipt.lastCheck.text.includes("变更 1")
      && checked.recheck.disabled === false
      && checked.voidButton.disabled === false
      && flat(checked.feedback).includes(copy.recorded.recheck)
      && checked.receipt.summary === initial.receipt.summary,
    { state: checked.receipt.state, busy: checked.receipt.busy, lastCheck: checked.receipt.lastCheck, feedback: checked.feedback },
  );

  await clickSelector(page, "[data-sam-receipt-void]");
  const confirmOpened = await waitForCondition(page, "Boolean(document.querySelector('[data-sam-receipt-void-confirm-box]'))");
  const confirming = await snapshot(page);
  record.confirming = confirming;
  check(
    "receipt.void.confirm",
    "the first void click only opens an inline confirmation; it sends no command and the cancel route is available",
    confirmOpened
      && confirming.calls.length === 1
      && confirming.confirmBox
      && flat(confirming.confirmBox.text).includes(copy.voidConfirm)
      && flat(confirming.confirmButton.label) === copy.voidConfirmButton
      && flat(confirming.cancelButton.label) === copy.voidCancel
      && confirming.receipt.state === "changed"
      && confirming.recheck.disabled === true
      && confirming.acceptanceRecord === "accepted",
    { calls: confirming.calls, confirm: confirming.confirmBox, confirmButton: confirming.confirmButton, cancel: confirming.cancelButton, recheck: confirming.recheck },
  );

  await clickSelector(page, "[data-sam-receipt-void-cancel]");
  const confirmClosed = await waitForCondition(
    page,
    "Boolean(document.querySelector('[data-sam-receipt-void]')) && !document.querySelector('[data-sam-receipt-void-confirm-box]')",
  );
  const cancelled = await snapshot(page);
  record.cancelled = cancelled;
  check(
    "receipt.void.cancel",
    "cancelling the confirmation restores the normal actions and sends nothing",
    confirmClosed
      && cancelled.calls.length === 1
      && cancelled.voidButton
      && flat(cancelled.voidButton.label) === copy.void
      && cancelled.voidButton.disabled === false
      && cancelled.receipt.state === "changed",
    { calls: cancelled.calls, void: cancelled.voidButton, state: cancelled.receipt.state },
  );

  await clickSelector(page, "[data-sam-receipt-void]");
  await waitForCondition(page, "Boolean(document.querySelector('[data-sam-receipt-void-confirm-box]'))");
  await clickSelector(page, "[data-sam-receipt-void-confirm]");
  const voidBusy = await waitForCondition(
    page,
    "document.querySelector('[data-sam-receipt]').getAttribute('data-sam-receipt-busy') === 'void'",
  );
  const pendingVoid = await snapshot(page);
  record.pendingVoid = pendingVoid;
  check(
    "receipt.void.request",
    "confirming void sends only its id, keeps the accepted record, and shows a visible disabled working label",
    voidBusy
      && pendingVoid.calls.length === 2
      && pendingVoid.calls[1].type === "void"
      && pendingVoid.calls[1].id === "WI-R1-1"
      && pendingVoid.receipt.busy === "void"
      && pendingVoid.receipt.state === "changed"
      && pendingVoid.acceptanceRecord === "accepted"
      && pendingVoid.voidButton
      && flat(pendingVoid.voidButton.label) === copy.voidWorking
      && pendingVoid.voidButton.disabled
      && pendingVoid.voidButton.ariaBusy === "true"
      && pendingVoid.recheck.disabled,
    { calls: pendingVoid.calls, void: pendingVoid.voidButton, state: pendingVoid.receipt.state, record: pendingVoid.acceptanceRecord },
  );

  await page.evaluate("window.__samHarness.resolveVoid({ ok: true, commandId: 'cmd-cdp-void-1', text: '已作废验收。', sourceEventSeq: 92 }); true");
  await waitFrames(page);
  const acknowledgedVoid = await snapshot(page);
  record.acknowledgedVoid = acknowledgedVoid;
  check(
    "receipt.void.awaitsProjection",
    "an acknowledged void keeps the accepted record and working label until the void projection arrives",
    acknowledgedVoid.receipt.busy === "void"
      && acknowledgedVoid.receipt.state === "changed"
      && acknowledgedVoid.acceptanceRecord === "accepted"
      && acknowledgedVoid.voidButton
      && flat(acknowledgedVoid.voidButton.label) === copy.voidWorking
      && acknowledgedVoid.voidButton.disabled
      && acknowledgedVoid.voidButton.ariaBusy === "true",
    { busy: acknowledgedVoid.receipt.busy, state: acknowledgedVoid.receipt.state, record: acknowledgedVoid.acceptanceRecord, void: acknowledgedVoid.voidButton },
  );

  await page.evaluate(`window.__samHarness.setItems(${JSON.stringify([voidedAcceptance])}); true`);
  const voidArrived = await waitForCondition(
    page,
    "document.querySelector('[data-sam-receipt]').getAttribute('data-sam-receipt-state') === 'voided'"
      + " && document.querySelector('[data-sam-receipt]').getAttribute('data-sam-receipt-busy') === 'false'",
  );
  const voided = await snapshot(page);
  record.voided = voided;
  const voidedText = flat(voided.receipt.text);
  check(
    "receipt.void.projection",
    "the void projection shows the audit note and returns the item to the review form without either receipt action",
    voidArrived
      && voided.receipt.state === "voided"
      && voided.receipt.busy === "false"
      && voidedText.includes(copy.voided)
      && voidedText.includes("需要重新取证")
      && voided.reviewForm
      && voided.recheck === null
      && voided.voidButton === null
      && voided.receipt.lastCheck
      && voided.receipt.lastCheck.outcome === "changed",
    { state: voided.receipt.state, busy: voided.receipt.busy, reviewForm: voided.reviewForm, recheck: voided.recheck, void: voided.voidButton },
  );

  await clickSelector(page, "[data-sam-back]");
  await waitForCondition(page, "!document.querySelector('[data-sam-panel][data-view=\"detail\"]')");
  await page.evaluate(`window.__samHarness.setItems(${JSON.stringify([legacyAccepted])}); true`);
  const legacyRow = await waitForCondition(page, "Boolean(document.querySelector('[data-sam-open=\"WI-R1-2\"]'))");
  if (legacyRow) {
    await clickSelector(page, '[data-sam-open="WI-R1-2"]');
  }
  const legacyLoaded = await waitForCondition(
    page,
    "Boolean(document.querySelector('[data-sam-receipt]')) && document.querySelector('[data-sam-receipt]').getAttribute('data-sam-receipt-state') === 'legacy'",
  );
  const legacy = await snapshot(page);
  record.legacy = legacy;
  check(
    "receipt.legacy",
    "a legacy acceptance explains the missing snapshot, hides recheck and raw JSON, but keeps void available",
    legacyLoaded
      && legacy.receipt.state === "legacy"
      && legacy.receipt.busy === "false"
      && flat(legacy.receipt.text).includes(flat(copy.legacyNote))
      && legacy.recheck === null
      && legacy.receipt.rawText === null
      && legacy.voidButton
      && flat(legacy.voidButton.label) === copy.void
      && legacy.voidButton.disabled === false,
    { state: legacy.receipt.state, text: flat(legacy.receipt.text), recheck: legacy.recheck, void: legacy.voidButton },
  );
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
    checks: [{
      id: "runtime",
      label: "receipt UI audit completed without a harness exception",
      ok: false,
      evidence: String(error && error.stack ? error.stack : error),
    }],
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
  harness: "chrome-headless-shell over CDP with real pointer events, live DOM measurements and deferred host-command promises",
  source: "client.js (served unchanged; synthetic host harness with recheck and void projections)",
  passed: failed === 0,
  summary: { checks: result.checks.length, failures: failed },
  checks: result.checks,
  record: result.record,
};
fs.mkdirSync(path.dirname(args.report), { recursive: true });
fs.writeFileSync(args.report, JSON.stringify(report, null, 2) + "\n");
console.log(`${failed === 0 ? "PASS" : "FAIL"}  receipt UI audit · ${result.checks.length - failed}/${result.checks.length} checks · report: ${path.relative(REPO_ROOT, args.report)}`);
process.exitCode = failed === 0 ? 0 : 1;
