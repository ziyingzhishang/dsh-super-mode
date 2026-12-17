#!/usr/bin/env node
/**
 * S-10 / S-11 可重复 CDP 性能基线：面板拖拽手柄 + composer seat 无关 mutation。
 *
 * 沿用 tools/ui-cdp.mjs 的离线 CDP harness（chrome-headless-shell + --no-sandbox），
 * 不改 client.js / test/client.mjs，不依赖新 npm 包。通过
 * Page.addScriptToEvaluateOnNewDocument 在 client.js 之前注入探针，量测：
 *
 *   S-10 拖拽热路径：对 [data-sam-panel-resize] 做 N 步 pointermove（向上），统计
 *     - pointermove 期间 Element.prototype.getBoundingClientRect 回读次数（每步 1 次 updateHandle）
 *     - Performance.getMetrics 的 LayoutCount / LayoutDuration / RecalcStyleCount / RecalcStyleDuration
 *     - 拖拽后几何：finalHeight 是否 == clampTo(cap, start + N*step)（跟手），
 *       以及大幅上/下拖拽是否钳制到 cap / min（钳制正确）。
 *
 *   S-11 mutation 热路径：在 [data-composer-seat] 的 .host-input 上做 N 次「无关」文本
 *     mutation（不改布局，逐帧散布，模拟流式文本），统计 MutationObserver 回调次数与
 *     getBoundingClientRect 回读次数；再做一次「相关」mutation（data-phase 切换）正向检查，
 *     确认 observer 仍会触发、几何仍会重读。
 *
 * 用法：
 *   node tools/bench-ui-hotpaths.mjs
 *   BENCH_ROOT=/tmp/sam-w3a-baseline BENCH_HEAD=dfb9ec4 BENCH_RUN=1 \
 *     node tools/bench-ui-hotpaths.mjs > docs/benchmarks/s10-s11-ui-hotpaths.runN.json
 *
 * 环境变量：
 *   BENCH_ROOT           client.js 所在仓库根（默认本仓库 REPO_ROOT；用干净 worktree 跑基线）
 *   BENCH_HEAD           git head 标识（写进结果 env）
 *   BENCH_RUN            运行序号（写进结果 env）
 *   BENCH_VIEWPORT       视口 "WxH"（默认 1440x900）
 *   BENCH_DRAG_STEPS     S-10 拖拽步数（默认 60）
 *   BENCH_DRAG_STEP_PX   每步像素（默认 2，向上）
 *   BENCH_MUTATIONS      S-11 无关 mutation 次数（默认 100）
 *   BENCH_MUT_RAF_WAIT   每次 mutation 后等待的 rAF 帧数（默认 2，保证 observer+raf 跑完）
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  REPO_ROOT, resolveChrome, launchChrome, startHarnessServer, openHarnessPage,
} from "./ui-cdp.mjs";

const ROOT = process.env.BENCH_ROOT || REPO_ROOT;
const HEAD = process.env.BENCH_HEAD || "unknown";
const RUN = process.env.BENCH_RUN || "1";
const VIEWPORT = (process.env.BENCH_VIEWPORT || "1440x900").split("x").map(Number);
const DRAG_STEPS = Number.parseInt(process.env.BENCH_DRAG_STEPS ?? "60", 10);
const DRAG_STEP_PX = Number.parseInt(process.env.BENCH_DRAG_STEP_PX ?? "2", 10);
const MUTATIONS = Number.parseInt(process.env.BENCH_MUTATIONS ?? "100", 10);
const MUT_RAF_WAIT = Number.parseInt(process.env.BENCH_MUT_RAF_WAIT ?? "2", 10);
const PANEL_HEIGHT_MIN = 160; // 与 client.js 常量一致
const HOST_URL = "/harness?lang=zh&variant=host";

const round = (n) => Math.round(n * 1000) / 1000;
const clampTo = (limit, value) => {
  const low = Math.min(PANEL_HEIGHT_MIN, limit > 0 ? limit : PANEL_HEIGHT_MIN);
  const high = Math.max(low, limit > 0 ? limit : low);
  return Math.round(Math.max(low, Math.min(high, value)));
};

// 在 client.js 之前注入的计数探针（每次导航只跑一次）。
const INSTRUMENT = `(function () {
  var gbcr = 0, moCb = 0, moRec = 0;
  var origGbcr = Element.prototype.getBoundingClientRect;
  Element.prototype.getBoundingClientRect = function () {
    gbcr += 1;
    return origGbcr.apply(this, arguments);
  };
  var NativeMO = window.MutationObserver;
  function WrappedMO(callback) {
    return new NativeMO(function (records, observer) {
      moCb += 1;
      moRec += records.length;
      return callback(records, observer);
    });
  }
  WrappedMO.prototype = NativeMO.prototype;
  window.MutationObserver = WrappedMO;
  window.__bench = {
    reset: function () { gbcr = 0; moCb = 0; moRec = 0; },
    snapshot: function () { return { gbcr: gbcr, moCallbacks: moCb, moRecords: moRec }; },
  };
})();`;

async function getMetrics(page) {
  const res = await page.send("Performance.getMetrics");
  const out = {};
  for (const m of res.metrics) out[m.name] = m.value;
  return out;
}

function metricsDelta(after, before) {
  const names = [
    "LayoutCount", "LayoutDuration", "RecalcStyleCount", "RecalcStyleDuration",
    "ScriptDuration", "TaskDuration", "JSHeapUsedSize",
  ];
  const delta = {};
  for (const n of names) {
    const a = after[n], b = before[n];
    if (typeof a === "number" && typeof b === "number") delta[n] = round(a - b);
  }
  return delta;
}

function envInfo() {
  const cpus = os.cpus();
  return {
    node: process.version,
    platform: os.platform(),
    arch: os.arch(),
    release: os.release(),
    cpuModel: cpus[0]?.model ?? "unknown",
    cpuCount: cpus.length,
    chrome: path.basename(resolveChrome()),
    head: HEAD,
    run: RUN,
    root: path.basename(ROOT),
    ts: new Date().toISOString(),
  };
}

async function dispatchMouse(page, type, x, y, buttons = 0, clickCount = 0) {
  const params = { type, x, y, pointerType: "mouse" };
  if (type === "mousePressed") { params.button = "left"; params.buttons = 1; params.clickCount = clickCount || 1; }
  else if (type === "mouseReleased") { params.button = "left"; params.buttons = 0; params.clickCount = clickCount || 1; }
  else { params.button = "none"; params.buttons = buttons; }
  await page.send("Input.dispatchMouseEvent", params);
}

async function drag(page, x, y0, y1, steps) {
  await dispatchMouse(page, "mousePressed", x, y0);
  if (steps <= 1) {
    await dispatchMouse(page, "mouseMoved", x, y1, 1);
  } else {
    for (let i = 1; i <= steps; i++) {
      const y = y0 + ((y1 - y0) * i) / steps;
      await dispatchMouse(page, "mouseMoved", x, Math.round(y), 1);
    }
  }
  await dispatchMouse(page, "mouseReleased", x, y1);
}

async function readPanelState(page) {
  return page.evaluate(`(() => {
    const panel = document.querySelector("[data-sam-panel]");
    const handle = document.querySelector("[data-sam-panel-resize]");
    if (!panel) return { missing: true };
    const r = panel.getBoundingClientRect();
    const hr = handle ? handle.getBoundingClientRect() : null;
    return {
      height: Math.round(r.height),
      top: Math.round(r.top),
      width: Math.round(r.width),
      handleY: hr ? Math.round(hr.top + hr.height / 2) : null,
      handleX: hr ? Math.round(hr.left + hr.width / 2) : null,
      ariaMin: handle ? handle.getAttribute("aria-valuemin") : null,
      ariaMax: handle ? handle.getAttribute("aria-valuemax") : null,
      ariaNow: handle ? handle.getAttribute("aria-valuenow") : null,
      collapsed: panel.getAttribute("data-sam-collapsed") === "true",
    };
  })()`);
}

async function measureDrag(page) {
  const before0 = await readPanelState(page);
  if (!before0 || before0.missing || before0.handleY == null) {
    throw new Error("panel or resize handle not found; cannot measure S-10 drag");
  }
  const x = before0.handleX;
  const y0 = before0.handleY;
  const startHeight = before0.height;
  const cap = Number(before0.ariaMax) > 0 ? Number(before0.ariaMax) : startHeight;

  await page.evaluate("window.__bench.reset()");
  const metricsBefore = await getMetrics(page);
  await dispatchMouse(page, "mousePressed", x, y0);
  await page.evaluate("window.__bench.reset()"); // 只统计 pointermove 期间
  for (let i = 1; i <= DRAG_STEPS; i++) {
    await dispatchMouse(page, "mouseMoved", x, y0 - i * DRAG_STEP_PX, 1);
  }
  const movesOnly = await page.evaluate("window.__bench.snapshot()");
  const endY = y0 - DRAG_STEPS * DRAG_STEP_PX;
  await dispatchMouse(page, "mouseReleased", x, endY);
  const metricsAfter = await getMetrics(page);
  const after = await readPanelState(page);

  const expected = clampTo(cap, startHeight + DRAG_STEPS * DRAG_STEP_PX);
  const follows = Math.abs(after.height - expected) <= 1;
  const min = Number(before0.ariaMin) > 0 ? Number(before0.ariaMin) : PANEL_HEIGHT_MIN;

  // 钳制：分步向上拖到超过 cap（含 overshoot），应钳制到 cap（坐标保持在视口内，避免 off-screen 丢事件）
  const OVERSHOOT = 80;
  const upDelta = Math.round(cap - after.height) + OVERSHOOT;
  await drag(page, x, after.handleY, after.handleY - upDelta, 20);
  const up = await readPanelState(page);
  const clampedUp = Math.abs(up.height - cap) <= 1;
  // 钳制：分步向下拖到低于 min（含 overshoot），应钳制到 min
  const downDelta = Math.round(up.height - min) + OVERSHOOT;
  await drag(page, x, up.handleY, up.handleY + downDelta, 20);
  const down = await readPanelState(page);
  const clampedDown = Math.abs(down.height - min) <= 1;

  return {
    startHeight,
    finalHeight: after.height,
    expectedHeight: expected,
    followsPointer: follows,
    cap,
    min,
    clampUp: { height: up.height, expected: cap, ok: clampedUp },
    clampDown: { height: down.height, expected: min, ok: clampedDown },
    gbcrDuringMoves: movesOnly.gbcr,
    avgGbcrPerMove: round(movesOnly.gbcr / DRAG_STEPS),
    metricsDelta: metricsDelta(metricsAfter, metricsBefore),
  };
}

async function measureMutations(page) {
  const result = await page.evaluate(`(async () => {
    const input = document.querySelector("[data-composer-seat] .host-input");
    if (!input) return { error: "composer input not found" };
    window.__bench.reset();
    const perMutation = [];
    for (let i = 0; i < ${MUTATIONS}; i++) {
      const before = window.__bench.snapshot();
      input.textContent = "bench mutation " + i;
      for (let f = 0; f < ${MUT_RAF_WAIT}; f++) {
        await new Promise((r) => requestAnimationFrame(r));
      }
      const after = window.__bench.snapshot();
      perMutation.push({ mo: after.moCallbacks - before.moCallbacks, gbcr: after.gbcr - before.gbcr });
    }
    return { totals: window.__bench.snapshot(), perMutation };
  })()`);
  if (result.error) throw new Error(result.error);
  const totals = result.totals;
  const sum = (k) => result.perMutation.reduce((acc, p) => acc + (p[k] || 0), 0);
  return {
    unrelatedMutations: MUTATIONS,
    moCallbacks: totals.moCallbacks,
    moRecords: totals.moRecords,
    gbcrReads: totals.gbcr,
    perMutation: {
      moCallbacks: round(sum("mo") / MUTATIONS),
      gbcrReads: round(sum("gbcr") / MUTATIONS),
      minMo: Math.min(...result.perMutation.map((p) => p.mo)),
      maxMo: Math.max(...result.perMutation.map((p) => p.mo)),
      minGbcr: Math.min(...result.perMutation.map((p) => p.gbcr)),
      maxGbcr: Math.max(...result.perMutation.map((p) => p.gbcr)),
    },
  };
}

async function positiveCheck(page) {
  const app = await page.evaluate(`(() => {
    const node = document.querySelector(".host-app");
    return node ? node.getAttribute("data-phase") : null;
  })()`);
  if (app == null) return { error: "host-app not found" };

  await page.evaluate("window.__bench.reset()");
  await page.evaluate(`document.querySelector(".host-app").setAttribute("data-phase", "hero")`);
  for (let f = 0; f < MUT_RAF_WAIT; f++) {
    await page.evaluate("new Promise((r) => requestAnimationFrame(r))");
  }
  const after = await page.evaluate("window.__bench.snapshot()");
  const panelAfter = await readPanelState(page);

  // 恢复，避免影响后续
  await page.evaluate(`document.querySelector(".host-app").setAttribute("data-phase", "active")`);
  for (let f = 0; f < MUT_RAF_WAIT; f++) {
    await page.evaluate("new Promise((r) => requestAnimationFrame(r))");
  }

  return {
    mutation: "data-phase: active -> hero",
    moCallbacksFired: after.moCallbacks > 0,
    gbcrRead: after.gbcr > 0,
    moCallbacks: after.moCallbacks,
    gbcr: after.gbcr,
    panelStillValid: Boolean(panelAfter && panelAfter.width > 0 && panelAfter.height > 0),
  };
}

async function main() {
  let chrome = null;
  let server = null;
  let page = null;
  try {
    chrome = await launchChrome();
    server = await startHarnessServer(ROOT);
    page = await openHarnessPage(chrome, server.baseUrl, ROOT);
    await page.send("Page.addScriptToEvaluateOnNewDocument", { source: INSTRUMENT });
    await page.send("Performance.enable");
    await page.setViewport(VIEWPORT[0], VIEWPORT[1]);
    await page.goto(server.baseUrl + HOST_URL);
    // 让初始 alignAndObserve / ResizeObserver 稳定后再测
    await page.evaluate("new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r))))");

    const t0 = performance.now();
    const s10 = await measureDrag(page);
    const s11 = await measureMutations(page);
    const positive = await positiveCheck(page);
    const totalMs = performance.now() - t0;

    const out = {
      benchmark: "ui-hotpaths (S-10 drag / S-11 mutation)",
      env: envInfo(),
      config: {
        viewport: { width: VIEWPORT[0], height: VIEWPORT[1] },
        dragSteps: DRAG_STEPS,
        dragStepPx: DRAG_STEP_PX,
        mutations: MUTATIONS,
        mutationRafWait: MUT_RAF_WAIT,
      },
      totalMs: round(totalMs),
      s10_drag: s10,
      s11_mutation: s11,
      s11_positiveCheck: positive,
      errors: page.errors,
      harnessErrors: await page.evaluate(
        "(window.__samHarness && window.__samHarness.errors) ? window.__samHarness.errors : null",
      ),
    };
    return out;
  } finally {
    if (page) { try { await page.close(); } catch { /* ignore */ } }
    if (server) { try { await server.close(); } catch { /* ignore */ } }
    if (chrome) { try { await chrome.close(); } catch { /* ignore */ } }
  }
}

main()
  .then((out) => {
    process.stdout.write(JSON.stringify(out, null, 2) + "\n");
    const errs = (out.errors || []).concat(out.harnessErrors || []);
    if (errs.length) process.exitCode = 1;
  })
  .catch((error) => {
    process.stderr.write(`bench-ui-hotpaths failed: ${error && error.stack ? error.stack : error}\n`);
    process.exitCode = 1;
  });
