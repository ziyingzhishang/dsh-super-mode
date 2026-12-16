// Render the synthetic README mode_status illustrations from the REAL
// renderSnapshot() output. Page height is measured from the live DOM with
// CDP (documentElement.scrollHeight); screenshot coordinates are never used
// to decide layout or crop height.
//
// Usage: node tools/render-mode-status.mjs
// Requires Node.js >= 24 and chrome-headless-shell (or Chrome).

import fs from "node:fs";
import path from "node:path";
import { launchChrome, CdpConnection, REPO_ROOT } from "./ui-cdp.mjs";
import { renderSnapshot } from "../core/tools.js";

const COPY = {
  en: {
    locale: "en",
    tag: "01 — ORIENT BEFORE ACTING",
    headline: "The ledger, in one screen.",
    lede: "mode_status shows the state of work, human attention and integrity before the next move.",
    synthetic: "EN · SYNTHETIC DATA",
    view: "READ-ONLY VIEW",
    foot: "Synthetic demo ledger · English locale · output produced by renderSnapshot()",
  },
  zh: {
    locale: "zh",
    tag: "01 — 行动之前，先读账本",
    headline: "一屏，读懂手头的账。",
    lede: "mode_status 在下一步之前，先给出工单、待人关注项与事件链的状态。",
    synthetic: "中文 · SYNTHETIC DATA",
    view: "只读视图",
    foot: "合成示例账本 · 中文 locale · 输出由 renderSnapshot() 渲染",
  },
};

function syntheticSnapshot(lang) {
  const focus = lang === "en"
    ? [
        { id: "WI-1", status: "working", title: "Write the bilingual README" },
        { id: "WI-2", status: "open", title: "Publish the v1.16.0 notes" },
        { id: "WI-3", status: "done", title: "Ship the evidence badges" },
        { id: "WI-4", status: "done", title: "Archive the legacy ledger" },
        { id: "WI-5", status: "done", title: "Keep the collapsed dock anchored" },
      ]
    : [
        { id: "WI-1", status: "working", title: "写作双语文档入口" },
        { id: "WI-2", status: "open", title: "发布 v1.16.0 说明" },
        { id: "WI-3", status: "done", title: "交付证据徽章" },
        { id: "WI-4", status: "done", title: "归档旧记录账本" },
        { id: "WI-5", status: "done", title: "保持折叠态底边对齐" },
      ];
  const attention = lang === "en"
    ? [
        { id: "AT-1", kind: "decision", question: "Should the notes announce the English locale?" },
        { id: "AT-2", kind: "review", question: "Check the receipt evidence before accepting the README work?" },
      ]
    : [
        { id: "AT-1", kind: "decision", question: "发布说明是否宣布英文语言选项？" },
        { id: "AT-2", kind: "review", question: "验收 README 前，先确认回执证据是否完整？" },
      ];
  return {
    generatedAt: "2026-12-15T03:13:00Z",
    service: { schemaVersion: 2, paused: false, readOnly: false, stateDir: "~/.dsh/superagent-mode", pathWarnings: [] },
    workitems: {
      total: 5,
      inFlight: 1,
      open: 1,
      blocked: 0,
      terminal: 3,
      quality: {
        pendingReviewDone: 1,
        acceptedDone: 1,
        rejectedDone: 0,
        staleAcceptanceDone: 0,
        legacyUnverifiedDone: 1,
        unverifiedDone: 2,
        total: 5,
        cwdCovered: 5,
        assigneeCovered: 3,
      },
      focus,
    },
    attention: { unresolved: 2, active: 2, stale: 0, oldestDays: 0, visible: attention, hidden: { count: 0, ids: [] } },
    rules: { state: "ok", count: 5, source: "bundled" },
    events: { state: "ok", total: 14, lastSeq: 14, integrity: "anchored" },
  };
}

function escapeHtml(text) {
  return String(text).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function renderLines(text) {
  const rows = text.split("\n");
  return rows.map((line) => {
    if (line.startsWith("· ")) {
      const body = escapeHtml(line.slice(2)).replace(
        /^([A-Z]+-\d+) \[([a-z-]+)\]/,
        (_m, id, status) => `<span class="id">${id}</span> <span class="st st-${status}">[${status}]</span>`,
      );
      return `<div class="ln bullet">· ${body}</div>`;
    }
    let cls = "plain";
    if (/^(Work items|工单 )/.test(line)) cls = "strong";
    else if (/^(Quality|质量：)/.test(line)) cls = "quality";
    else if (/^(Attention|关注 )/.test(line)) cls = "attention";
    else if (/^(Rules|规则 )|^(Event chain|事件链 )/.test(line)) cls = "positive";
    return `<div class="ln ${cls}">${escapeHtml(line)}</div>`;
  }).join("\n");
}

function pageHtml(lang) {
  const c = COPY[lang];
  const text = renderSnapshot(syntheticSnapshot(lang), c.locale);
  return `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=1280, initial-scale=1">
<title>mode_status — ${escapeHtml(c.synthetic)}</title>
<style>
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; }
  body {
    width: 1280px;
    padding: 40px 64px 38px;
    color: #46524d;
    font-family: "Avenir Next", "Segoe UI", "PingFang SC", "Helvetica Neue", sans-serif;
    background:
      radial-gradient(780px 420px at 92% 3%, rgba(175, 207, 194, .38), transparent 66%),
      radial-gradient(660px 420px at 4% 100%, rgba(219, 203, 168, .34), transparent 70%),
      #f4f0e5;
  }
  header { display: flex; align-items: center; justify-content: space-between; }
  .brand { display: flex; align-items: center; gap: 10px; color: #145039; font: 600 12px/1 "SFMono-Regular", Menlo, Consolas, monospace; letter-spacing: .15em; }
  .dot { width: 9px; height: 9px; border-radius: 50%; background: #18845e; box-shadow: 0 0 0 3px rgba(24,132,94,.08); }
  .pill { border: 1px solid rgba(46,72,64,.22); border-radius: 999px; padding: 10px 18px; color: #42544c; font: 11px/1 "SFMono-Regular", Menlo, Consolas, monospace; letter-spacing: .13em; background: rgba(255,255,255,.25); }
  .tag { margin-top: 47px; color: #236d55; font: 600 11px/1 "SFMono-Regular", Menlo, Consolas, monospace; letter-spacing: .18em; }
  h1 { margin: 17px 0 0; color: #12372c; font: 400 61px/1.13 "Iowan Old Style", "Palatino Linotype", "Songti SC", "STSong", Georgia, serif; letter-spacing: -.028em; }
  .lede { margin-top: 17px; color: #59675f; font: 16px/1.65 "SFMono-Regular", Menlo, Consolas, "PingFang SC", monospace; }
  .lede code { color: #186247; background: rgba(64, 143, 113, .12); border-radius: 4px; padding: 2px 5px; }
  .card { margin-top: 36px; overflow: hidden; border: 1px solid #ded8ca; border-radius: 26px; background: #fcfbf7; box-shadow: 0 26px 44px -30px rgba(28, 46, 38, .42); }
  .card-head { display: flex; align-items: center; justify-content: space-between; height: 52px; padding: 0 26px; border-bottom: 1px solid #e2ebdf; background: #eaf2ec; }
  .head-left { display: flex; align-items: center; gap: 14px; color: #365147; font: 11px/1 "SFMono-Regular", Menlo, Consolas, monospace; letter-spacing: .13em; }
  .lights { display: flex; gap: 6px; }
  .lights i { width: 7px; height: 7px; border-radius: 50%; background: #83ad9e; display: block; }
  .head-left strong { color: #174332; font-weight: 700; font-size: 13px; letter-spacing: .04em; margin-left: 4px; }
  .view { border: 1px solid #b7d4c4; border-radius: 999px; padding: 8px 14px; color: #246c53; font: 10px/1 "SFMono-Regular", Menlo, Consolas, monospace; letter-spacing: .12em; }
  .card-body { padding: 20px 30px 22px; font: 15px/1.77 "SFMono-Regular", Menlo, Consolas, "PingFang SC", monospace; }
  .ln { white-space: pre-wrap; overflow-wrap: anywhere; }
  .plain { color: #59635e; }
  .quality { color: #7c8580; }
  .strong { color: #143e30; font-weight: 700; }
  .attention { color: #b4560d; font-weight: 700; }
  .positive { color: #176342; font-weight: 700; }
  .bullet .id { color: #33544a; }
  .bullet .st { font-weight: 600; }
  .st-working { color: #176342; }
  .st-open { color: #176342; }
  .st-done { color: #176342; }
  footer { display: flex; align-items: center; justify-content: space-between; margin-top: 15px; color: #728077; font: 12px/1.6 "SFMono-Regular", Menlo, Consolas, monospace; }
  .footnote { display: flex; align-items: center; gap: 8px; }
  .footnote .dot { width: 5px; height: 5px; box-shadow: none; background: #6d9b87; }
  .lang { color: #68786f; font-size: 13px; }
</style>
</head>
<body>
<header>
  <div class="brand"><span class="dot"></span>DSH / SUPER AGENT MODE</div>
  <div class="pill">${escapeHtml(c.synthetic)}</div>
</header>
<div class="tag">${escapeHtml(c.tag)}</div>
<h1>${escapeHtml(c.headline)}</h1>
<div class="lede"><code>mode_status</code>${lang === "en" ? " " : " "}${escapeHtml(c.lede.replace(/^mode_status\s*/, ""))}</div>
<section class="card">
  <div class="card-head">
    <div class="head-left"><span class="lights"><i></i><i></i><i></i></span><span>DSH TOOL RESULT /</span><strong>mode_status</strong></div>
    <div class="view">${escapeHtml(c.view)}</div>
  </div>
  <div class="card-body">${renderLines(text)}</div>
</section>
<footer>
  <div class="footnote"><span class="dot"></span>${escapeHtml(c.foot)}</div>
  <div class="lang">${lang === "en" ? "en" : "zh-CN"}</div>
</footer>
</body>
</html>`;
}

function sleep(ms) { return new Promise((resolve) => setTimeout(resolve, ms)); }

async function renderOne(chrome, lang, outFile) {
  const html = pageHtml(lang);
  const cdp = await CdpConnection.connect(chrome.wsUrl);
  const { targetId } = await cdp.send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await cdp.send("Target.attachToTarget", { targetId, flatten: true });
  const errors = [];
  cdp.onEvent((message) => {
    if (message.sessionId !== sessionId) return;
    if (message.method === "Runtime.exceptionThrown") errors.push(message.params.exceptionDetails.text);
    if (message.method === "Runtime.consoleAPICalled" && message.params.type === "error") errors.push("console.error");
  });
  const send = (method, params = {}) => cdp.send(method, params, sessionId);
  try {
    await send("Page.enable");
    await send("Runtime.enable");
    await send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 640, deviceScaleFactor: 1, mobile: false });
    const { frameTree } = await send("Page.getFrameTree");
    await send("Page.setDocumentContent", { frameId: frameTree.frame.id, html });
    await send("Runtime.evaluate", { expression: "document.fonts.ready", awaitPromise: true, returnByValue: true });
    // Dynamic measurement only: derive the captured height from the rendered DOM.
    const measured = await send("Runtime.evaluate", {
      expression: "JSON.stringify({height: document.documentElement.scrollHeight, width: document.documentElement.scrollWidth, lines: document.querySelectorAll('.ln').length})",
      returnByValue: true,
    });
    const facts = JSON.parse(measured.result.value);
    if (facts.width > 1280) throw new Error(`Unexpected horizontal overflow: ${facts.width}`);
    if (facts.lines !== 14) throw new Error(`Expected 14 rendered mode_status lines, got ${facts.lines}`);
    if (errors.length) throw new Error(`Page errors: ${errors.join("; ")}`);
    await send("Emulation.setDeviceMetricsOverride", { width: 1280, height: facts.height, deviceScaleFactor: 1, mobile: false });
    await sleep(80);
    const shot = await send("Page.captureScreenshot", {
      format: "png",
      fromSurface: true,
      captureBeyondViewport: true,
      clip: { x: 0, y: 0, width: 1280, height: facts.height, scale: 1 },
    });
    fs.writeFileSync(outFile, Buffer.from(shot.data, "base64"));
    return facts;
  } finally {
    try { await send("Target.closeTarget", { targetId }); } catch {}
    cdp.close();
  }
}

async function main() {
  const chrome = await launchChrome();
  try {
    for (const [lang, file] of [["en", "effect-mode-status.en.png"], ["zh", "effect-mode-status.zh-CN.png"]]) {
      const out = path.join(REPO_ROOT, "docs", file);
      const facts = await renderOne(chrome, lang, out);
      console.log(`${file}: ${facts.width}×${facts.height}, ${facts.lines} text lines`);
    }
  } finally {
    await chrome.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
