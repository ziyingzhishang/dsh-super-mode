// Offline, reproducible CDP harness for the SAM work-item dock.
//
// It serves the real client.js unchanged, mounts SamWorkitemDock with synthetic
// records, and exposes layout measurements through Chrome DevTools Protocol.
// No screenshot coordinates are used to decide page height or layout facts.
//
// Runtime requirements: Node.js >= 24 (built-in WebSocket, fetch is not needed)
// and chrome-headless-shell (or Chrome). React 18.3.1 UMD is vendored under
// tools/vendor/react so the harness works without network access.

import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const VENDOR_REACT = path.join(REPO_ROOT, "tools", "vendor", "react");

export const EXPECTED_ROW_COUNT = 3;
export const EXPECTED_ACCEPTED_COUNT = 1;
export const PENDING_ID = "WI-21";

function readText(filePath) {
  return fs.readFileSync(filePath, "utf8");
}

// ---------------------------------------------------------------------------
// Browser discovery / lifecycle
// ---------------------------------------------------------------------------

export function resolveChrome() {
  const explicit = [process.env.CHROME_HEADLESS_SHELL, process.env.CHROME_PATH].filter(Boolean);
  for (const candidate of explicit) {
    if (fs.existsSync(candidate)) return candidate;
  }

  const cacheRoots = [
    path.join(os.homedir(), "Library", "Caches", "ms-playwright"),
    path.join(os.homedir(), ".cache", "ms-playwright"),
    process.env.PLAYWRIGHT_BROWSERS_PATH || "",
  ].filter(Boolean);

  for (const root of cacheRoots) {
    if (!fs.existsSync(root)) continue;
    const entries = fs.readdirSync(root).filter((name) => name.startsWith("chromium_headless_shell-"));
    for (const entry of entries.sort().reverse()) {
      for (const platformDir of fs.readdirSync(path.join(root, entry))) {
        const candidate = path.join(root, entry, platformDir, "chrome-headless-shell");
        if (fs.existsSync(candidate)) return candidate;
      }
    }
  }

  const systemCandidates = [
    "/Applications/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
    "/usr/bin/google-chrome",
  ];
  for (const candidate of systemCandidates) {
    if (fs.existsSync(candidate)) return candidate;
  }

  throw new Error(
    [
      "chrome-headless-shell not found.",
      "Point to a browser with CHROME_HEADLESS_SHELL=<path> or CHROME_PATH=<path>,",
      "or install one into the Playwright cache so it is discovered automatically:",
      "  npx --yes playwright install --with-deps chromium-headless-shell",
      "(resolveChrome also searches ~/Library/Caches/ms-playwright, ~/.cache/ms-playwright,",
      " $PLAYWRIGHT_BROWSERS_PATH, and the standard system Chrome/Chromium locations.)",
    ].join("\n"),
  );
}

// `hideScrollbars` defaults to true so every existing caller is unchanged.
// Scrollbar-painting verifiers pass { hideScrollbars: false } to opt out of
// the --hide-scrollbars switch (S-22).
export async function launchChrome({ hideScrollbars = true } = {}) {
  const binary = resolveChrome();
  const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), "sam-workitem-cdp-"));
  const args = [
    "--no-sandbox",
    "--disable-gpu",
    "--disable-dev-shm-usage",
    "--disable-background-networking",
    "--disable-component-update",
    "--no-first-run",
    "--no-default-browser-check",
    ...(hideScrollbars ? ["--hide-scrollbars"] : []),
    "--force-device-scale-factor=1",
    "--remote-debugging-port=0",
    `--user-data-dir=${profileDir}`,
    "about:blank",
  ];
  if (!path.basename(binary).startsWith("chrome-headless-shell")) args.unshift("--headless=new");

  const proc = spawn(binary, args, { stdio: ["ignore", "ignore", "pipe"] });
  let stderr = "";
  let exited = null;

  const wsUrl = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`Timed out waiting for Chrome DevTools endpoint.\n${stderr}`));
    }, 15_000);

    const onData = (chunk) => {
      stderr += chunk.toString("utf8");
      const match = stderr.match(/DevTools listening on (ws:\/\/[^\s]+)/);
      if (match) {
        clearTimeout(timer);
        proc.stderr.off("data", onData);
        resolve(match[1]);
      }
    };
    proc.stderr.on("data", onData);
    proc.on("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
    proc.on("exit", (code, signal) => {
      exited = { code, signal };
      clearTimeout(timer);
      reject(new Error(`Chrome exited before opening DevTools (code=${code}, signal=${signal}).\n${stderr}`));
    });
  });

  return {
    binary,
    wsUrl,
    get stderr() {
      return stderr;
    },
    get exited() {
      return exited;
    },
    async close() {
      if (exited) return;
      await new Promise((resolve) => {
        const timer = setTimeout(() => {
          try {
            proc.kill("SIGKILL");
          } catch {
            // The process may already be gone.
          }
          resolve();
        }, 1500);
        proc.once("exit", () => {
          clearTimeout(timer);
          resolve();
        });
        proc.kill("SIGTERM");
      });
      fs.rmSync(profileDir, { recursive: true, force: true });
    },
  };
}

// ---------------------------------------------------------------------------
// Minimal CDP connection
// ---------------------------------------------------------------------------

export class CdpConnection {
  constructor(socket) {
    this.socket = socket;
    this.nextId = 1;
    this.pending = new Map();
    this.listeners = new Set();
    socket.addEventListener("message", (event) => {
      const text = typeof event.data === "string" ? event.data : Buffer.from(event.data).toString("utf8");
      const message = JSON.parse(text);
      if (message.id) {
        const entry = this.pending.get(message.id);
        if (!entry) return;
        this.pending.delete(message.id);
        if (message.error) entry.reject(new Error(`${message.error.message || "CDP error"} (${message.error.code || "?"})`));
        else entry.resolve(message.result);
        return;
      }
      for (const listener of this.listeners) listener(message);
    });
    socket.addEventListener("close", () => {
      for (const { reject } of this.pending.values()) reject(new Error("CDP socket closed"));
      this.pending.clear();
    });
  }

  static async connect(wsUrl) {
    const socket = new WebSocket(wsUrl);
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`Timed out connecting to ${wsUrl}`)), 10_000);
      socket.addEventListener(
        "open",
        () => {
          clearTimeout(timer);
          resolve();
        },
        { once: true },
      );
      socket.addEventListener(
        "error",
        (event) => {
          clearTimeout(timer);
          reject(new Error(`Failed to connect to ${wsUrl}: ${event.message || "websocket error"}`));
        },
        { once: true },
      );
    });
    return new CdpConnection(socket);
  }

  onEvent(listener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  send(method, params = {}, sessionId) {
    const id = this.nextId++;
    const payload = { id, method, params };
    if (sessionId) payload.sessionId = sessionId;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`CDP ${method} timed out`));
      }, 15_000);
      this.pending.set(id, {
        resolve: (value) => {
          clearTimeout(timer);
          resolve(value);
        },
        reject: (error) => {
          clearTimeout(timer);
          reject(error);
        },
      });
      this.socket.send(JSON.stringify(payload));
    });
  }

  close() {
    try {
      this.socket.close();
    } catch {
      // Already closed.
    }
  }
}

// ---------------------------------------------------------------------------
// Synthetic fixtures. Every record, path and timestamp below is invented.
// ---------------------------------------------------------------------------

const ARTIFACT_SHA = "5a6fa8b5fe2c92f1b7b355a27e94a2e2c0ef15c9f55eb69ffc2afbc1e7a5d57".slice(0, 64);

function fixturesZh() {
  return {
    ownerSessionId: "session-synthetic-a",
    items: [
      {
        id: "WI-21",
        title: "补齐导出说明与示例校验",
        status: "done",
        assignee: "lead",
        revision: 6,
        updatedAt: "2026-12-15T07:42:00.000Z",
        verification: {
          state: "unverified",
          checkedAt: "2026-12-15T07:42:00.000Z",
          evidence: [
            { index: 0, kind: "file", ref: "docs/guide.md", path: "/work/demo/docs/guide.md", exists: true, sha256: ARTIFACT_SHA, hashMatches: true },
            { index: 1, kind: "url", ref: "https://example.com/export-guide", exists: null },
          ],
        },
        acceptance: null,
        progress: [
          { at: "2026-12-15T07:42:00.000Z", note: "复核 3 处引用，导出示例与说明对齐。" },
          { at: "2026-12-15T07:08:00.000Z", note: "补上「取消之后」一节，保留失败分支。" },
        ],
        result: {
          summary: "说明已补齐到 6 节，示例与正文一致；3 处引用的复核通过。可以验收，也可以退回修改。",
          artifacts: [
            {
              kind: "file",
              path: "docs/guide.md",
              sha256: ARTIFACT_SHA,
            },
            {
              kind: "url",
              url: "https://example.com/export-guide",
              label: "导出说明 · 在线预览",
            },
          ],
          checks: [
            {
              command: "node test/client.mjs",
              exitCode: 0,
              evidence: "3 处引用一致",
            },
          ],
          limitations: ["Windows 路径的下载提示尚未覆盖，留给受阻工作项。"],
          references: ["docs/reference.zh-CN.md"],
        },
      },
      {
        id: "WI-22",
        title: "确认 Windows 路径的下载提示",
        status: "blocked",
        assignee: "lead",
        revision: 2,
        updatedAt: "2026-12-15T07:30:00.000Z",
        blockedReason: "待决定：说明里是否可以直接展示原始路径占位符？",
        result: null,
        acceptance: null,
      },
      {
        id: "WI-23",
        title: "更新首次导出的失败提示",
        status: "working",
        assignee: "lead",
        revision: 1,
        updatedAt: "2026-12-15T07:20:00.000Z",
        progress: [{ at: "2026-12-15T07:20:00.000Z", note: "正在补退出码与重试入口的对照。" }],
        result: null,
        acceptance: null,
      },
      {
        id: "WI-20",
        title: "统一导出目录命名",
        status: "done",
        assignee: "lead",
        revision: 3,
        updatedAt: "2026-12-15T06:50:00.000Z",
        verification: { state: "accepted", checkedAt: "2026-12-15T06:50:00.000Z" },
        acceptance: {
          verdict: "accepted",
          byType: "user",
          by: "local-user",
          basedOnRevision: 3,
          note: "目录命名与约定一致。",
          at: "2026-12-15T06:50:00.000Z",
        },
        result: {
          summary: "目录名已统一为 kebab-case。",
          artifacts: [],
          checks: [],
          limitations: [],
          references: [],
        },
      },
    ],
  };
}

function fixturesEn() {
  return {
    ownerSessionId: "session-synthetic-a",
    items: [
      {
        id: "WI-21",
        title: "Expand the export guide and validate its examples",
        status: "done",
        assignee: "lead",
        revision: 6,
        updatedAt: "2026-12-15T07:42:00.000Z",
        verification: {
          state: "unverified",
          checkedAt: "2026-12-15T07:42:00.000Z",
          evidence: [
            { index: 0, kind: "file", ref: "docs/guide.en.md", path: "/work/demo/docs/guide.en.md", exists: true, sha256: ARTIFACT_SHA, hashMatches: true },
            { index: 1, kind: "url", ref: "https://example.com/export-guide", exists: null },
          ],
        },
        acceptance: null,
        progress: [
          { at: "2026-12-15T07:42:00.000Z", note: "Cross-checked the three references; examples match the guide." },
          { at: "2026-12-15T07:08:00.000Z", note: "Added the “after cancel” section and kept the failure branch." },
        ],
        result: {
          summary: "The guide now has six sections, its examples match the text, and the three references cross-check. Ready to accept or return.",
          artifacts: [
            {
              kind: "file",
              path: "docs/guide.en.md",
              sha256: ARTIFACT_SHA,
            },
            {
              kind: "url",
              url: "https://example.com/export-guide",
              label: "Export guide · online preview",
            },
          ],
          checks: [
            {
              command: "node test/client.mjs",
              exitCode: 0,
              evidence: "3 references match",
            },
          ],
          limitations: ["The Windows download notice is not covered yet; it stays with the blocked item."],
          references: ["docs/reference.md"],
        },
      },
      {
        id: "WI-22",
        title: "Confirm the Windows download notice",
        status: "blocked",
        assignee: "lead",
        revision: 2,
        updatedAt: "2026-12-15T07:30:00.000Z",
        blockedReason: "Decide whether the guide may show the raw path placeholder.",
        result: null,
        acceptance: null,
      },
      {
        id: "WI-23",
        title: "Update the first-export failure notice",
        status: "working",
        assignee: "lead",
        revision: 1,
        updatedAt: "2026-12-15T07:20:00.000Z",
        progress: [{ at: "2026-12-15T07:20:00.000Z", note: "Aligning exit codes with the retry entry point." }],
        result: null,
        acceptance: null,
      },
      {
        id: "WI-20",
        title: "Unify export folder naming",
        status: "done",
        assignee: "lead",
        revision: 3,
        updatedAt: "2026-12-15T06:50:00.000Z",
        verification: { state: "accepted", checkedAt: "2026-12-15T06:50:00.000Z" },
        acceptance: {
          verdict: "accepted",
          byType: "user",
          by: "local-user",
          basedOnRevision: 3,
          note: "Folder names follow the agreed pattern.",
          at: "2026-12-15T06:50:00.000Z",
        },
        result: {
          summary: "Folder names now use kebab-case.",
          artifacts: [],
          checks: [],
          limitations: [],
          references: [],
        },
      },
    ],
  };
}

export function fixtureFor(lang) {
  if (lang === "zh") return fixturesZh();
  if (lang === "en") return fixturesEn();
  throw new Error(`Unsupported language: ${lang}`);
}

const REVIEW_NOTE = {
  zh: "已核对 3 处引用与示例校验，说明与正文一致。",
  en: "Checked the references; examples match the guide.",
};

// ---------------------------------------------------------------------------
// Harness document
// ---------------------------------------------------------------------------

const DOCS_COPY = {
  zh: {
    htmlLang: "zh-CN",
    title: "SAM 工作项 · 收件箱与详情近景（合成数据）",
    brand: "DSH&nbsp;&nbsp;/&nbsp;&nbsp;SUPER AGENT MODE",
    pill: "中文 · 合成数据",
    eyebrow: "03 — 可验收的工作项面板",
    heading: "面板到底展示什么？",
    sub: "这是会话输入区 dock 的近景示意：列表 → 打开 → 裁决。标签与层级依照 client.js，所有记录与时间都是虚构的。",
    stageLabel: "DSH 客户端扩展 / conversation.input.dock",
    stageTag: "人工验收",
    legendTitle: "一次验收 · 三个动作",
    legend: [
      ["01", "列表", "待验收排在最前，受阻与进行中各有归处。"],
      ["02", "打开", "自报、证据、记录分三个页签，进度、审计与制品都能读到。"],
      ["03", "裁决", "意见选填；接受即最终，AI 不再复核。"],
    ],
    endline: "合成数据账本 · 近景示意 · 标签与层级依照 client.js",
    langMark: "ZH",
  },
  en: {
    htmlLang: "en",
    title: "SAM work items · inbox and detail close-up (synthetic data)",
    brand: "DSH&nbsp;&nbsp;/&nbsp;&nbsp;SUPER AGENT MODE",
    pill: "EN · SYNTHETIC DATA",
    eyebrow: "03 — THE REVIEWABLE DOCK",
    heading: "What the dock actually shows.",
    sub: "A close-up of the conversation dock: list → open → decide. Labels and hierarchy follow client.js; every record and timestamp is invented.",
    stageLabel: "DSH CLIENT EXTENSION / conversation.input.dock",
    stageTag: "HUMAN ACCEPTANCE",
    legendTitle: "ONE REVIEW · THREE MOVES",
    legend: [
      ["01", "Scan", "Items awaiting review come first; blocked and working stay visible."],
      ["02", "Open", "Self-report, checks, limits, artifacts and progress under three tabs."],
      ["03", "Decide", "The note is optional; acceptance is final and never re-run by AI."],
    ],
    endline: "Synthetic demo ledger · illustrative close-up · labels and hierarchy follow client.js",
    langMark: "EN",
  },
};

const BASE_CSS = `
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; }
  body {
    font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "Helvetica Neue", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif;
    color: #302b23;
    background:
      radial-gradient(1100px 540px at 92% -10%, #f2dfc5 0%, rgba(242,223,197,0) 64%),
      radial-gradient(900px 520px at 2% 104%, #eee4d1 0%, rgba(238,228,209,0) 68%),
      linear-gradient(180deg, #f9f4e9 0%, #f7f0e3 58%, #f4ecdc 100%);
    -webkit-font-smoothing: antialiased;
  }
`;

const DOCS_CSS = `
  body { width: 1440px; padding: 46px 80px 34px; }
  .mast { display: flex; align-items: center; justify-content: space-between; }
  .brand { display: flex; align-items: center; gap: 9px; color: #7e4a34; font-size: 13px; font-weight: 650; letter-spacing: 2.6px; }
  .brand-dot { width: 8px; height: 8px; border-radius: 50%; background: #b15335; box-shadow: 0 0 0 3px rgba(177,83,53,.10); }
  .pill { padding: 7px 15px; border: 1px solid #cdbba1; border-radius: 999px; color: #6e604c; font-size: 12px; letter-spacing: 1.1px; background: rgba(255,252,244,.58); }
  .hero { margin-top: 44px; }
  .eyebrow { color: #9b5c40; font-size: 12px; font-weight: 650; letter-spacing: 1.25px; }
  h1 { margin: 12px 0 13px; color: #2f2921; font-family: "Iowan Old Style", "Palatino Linotype", Palatino, Georgia, "Songti SC", "STSong", serif; font-size: 56px; font-weight: 600; line-height: 1.12; letter-spacing: -1.2px; }
  .sub { max-width: 1000px; margin: 0; color: #685d4e; font-size: 17.5px; line-height: 1.65; }
  .stage { margin-top: 30px; }
  .stage-head { display: flex; align-items: center; justify-content: space-between; margin: 0 2px 10px; color: #7b6f5e; font-size: 11.5px; letter-spacing: .55px; }
  .stage-label { display: flex; align-items: center; gap: 10px; font-family: "SFMono-Regular", "SF Mono", ui-monospace, Menlo, Consolas, monospace; }
  .traffic { display: flex; gap: 5px; margin-right: 2px; }
  .traffic i { width: 8px; height: 8px; display: block; border-radius: 50%; background: #cdbca5; }
  .traffic i:first-child { background: #b7795d; }
  .stage-tag { padding: 4px 12px; border: 1px solid #d1bfa7; border-radius: 999px; color: #8a533c; font-size: 11px; letter-spacing: 1.15px; background: rgba(255,251,242,.62); }
  #sam-root { position: relative; }
  .legend { margin-top: 23px; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); border: 1px solid #d4c4ae; border-radius: 14px; background: rgba(255,252,244,.66); overflow: hidden; }
  .leg { padding: 18px 22px 19px; }
  .leg + .leg { border-left: 1px solid #dfd2bf; }
  .leg-kicker { display: flex; align-items: center; gap: 9px; color: #9b5c40; font-family: "SFMono-Regular", "SF Mono", ui-monospace, Menlo, Consolas, monospace; font-size: 11px; letter-spacing: .8px; }
  .leg-kicker::after { content: ""; height: 1px; flex: 1; background: #e4d8c6; }
  .leg-main { margin-top: 8px; color: #342d24; font-family: "Iowan Old Style", "Palatino Linotype", Palatino, Georgia, "Songti SC", "STSong", serif; font-size: 25px; font-weight: 600; letter-spacing: -.3px; }
  .leg-sub { margin-top: 5px; color: #7a6e5c; font-size: 13px; line-height: 1.55; }
  .endline { display: flex; align-items: center; justify-content: space-between; margin-top: 21px; color: #8c7e6b; font-size: 11.5px; letter-spacing: .25px; }
  .endline .mark { font-family: "SFMono-Regular", "SF Mono", ui-monospace, Menlo, Consolas, monospace; letter-spacing: 1px; }
  .docs-caption { margin: 0 2px 10px; color: #887b69; font-size: 11.5px; line-height: 1.5; }
`;

const VERIFY_CSS = `
  body { background: #f6f1e7; }
  .verify { padding: 18px; }
  .verify .hint { max-width: 900px; margin: 0 0 10px; color: #6f6455; font-size: 12px; }
  .verify .sam-panel { max-width: 1280px; }
`;

// A layout-faithful shell for the host variant. The conversation scroller,
// composer seat, dock slot and composer card mirror the actual host nesting:
// [data-conversation-scroll] -> [data-composer-seat] -> .composer-stack
//   -> #sam-root (the dock) -> [data-composer-card]
// The card width deliberately differs from the scroller width so alignment is
// measured against the card, not against the parent container.
const HOST_CSS = `
  html, body { width: 100%; height: 100%; overflow: hidden; }
  body { background: #f5f0e5; }
  .host-app { display: flex; width: 100vw; height: 100vh; overflow: hidden; background: #faf6ed; }
  .host-sidebar {
    box-sizing: border-box; flex: 0 0 228px; width: 228px; height: 100%; min-height: 0;
    display: flex; flex-direction: column; gap: 24px; padding: 20px 14px;
    background: #2d2a25; color: #e8e0d2;
  }
  .host-brand { display: flex; align-items: center; gap: 9px; padding: 0 8px; font-size: 13px; font-weight: 600; line-height: 1.4; }
  .host-dot { flex: 0 0 9px; width: 9px; height: 9px; border-radius: 50%; background: #d08a65; }
  .host-nav { display: flex; flex-direction: column; gap: 4px; }
  .host-nav-active { padding: 8px 10px; border-radius: 8px; background: rgba(255,255,255,.07); color: #e4d8c5; font-size: 12px; line-height: 20px; }
  .host-nav-row { padding: 6px 10px; color: #b4a99a; font-size: 12px; line-height: 20px; }
  .host-main { flex: 1 1 auto; min-width: 0; min-height: 0; display: flex; flex-direction: column; overflow: hidden; }
  .host-topbar {
    box-sizing: border-box; flex: 0 0 46px; display: flex; align-items: center; justify-content: space-between;
    padding: 0 22px; border-bottom: 1px solid #e8dfcf; color: #6e6252; font-size: 12px; line-height: 1.5;
  }
  [data-conversation-content] { flex: 1 1 auto; min-width: 0; min-height: 0; display: flex; flex-direction: column; overflow: hidden; }
  [data-conversation-scroll] {
    box-sizing: border-box; display: flex; flex-direction: column; flex: 1 1 auto; min-height: 0;
    overflow-y: auto; overscroll-behavior: contain; scrollbar-gutter: stable; padding: 0 20px;
  }
  /* New sessions land in the hero phase: there is no transcript, and the
     host centres the composer seat inside the scrollport. This is the layout
     in which the zero-record state has to leave no gap. */
  .host-app[data-phase="hero"] [data-conversation-scroll] { justify-content: center; overflow-y: auto; }
  .host-app[data-phase="hero"] .host-chat { display: none; }
  .host-chat { display: flex; flex-direction: column; gap: 16px; width: 100%; max-width: 720px; margin: 0 auto; padding: 24px 0 14px; }
  .host-msg {
    max-width: 84%; padding: 10px 14px; border-radius: 13px; border: 1px solid #e7dccb;
    background: #fffdf8; box-shadow: 0 2px 5px rgba(70,49,20,.04); color: #463a2d; font-size: 13px; line-height: 1.6;
  }
  .host-msg.user { align-self: flex-end; background: #efe4d1; }
  .host-msg-label { display: block; margin-bottom: 3px; color: #98866c; font-size: 10px; letter-spacing: .08em; text-transform: uppercase; }
  [data-composer-seat] {
    box-sizing: border-box; flex: 0 0 auto; position: sticky; bottom: 0; z-index: 2; margin-top: auto; padding: 8px 0 12px;
    background: linear-gradient(180deg, rgba(250,246,237,0) 0, #faf6ed 18px);
  }
  .host-app[data-phase="settling"] [data-composer-seat] { visibility: hidden; }
  .composer-stack { display: flex; flex-direction: column; align-items: stretch; gap: 8px; width: 100%; }
  #sam-root { display: block; width: 100%; min-width: 0; }
  /* The real renderer wraps each slot entry in a display:contents anchor, so
     an empty slot is not a flex item. Keep the synthetic block mount faithful:
     with no rendered children it must not eat the composer stack's 8px gap. */
  #sam-root:empty { display: none; }
  .host-composer-card {
    box-sizing: border-box; display: flex; align-items: center; gap: 10px;
    width: min(calc(100% - 16px), var(--host-composer-width, 720px)); height: 84px;
    margin-inline: auto; padding: 0 18px; border: 1px solid #cfc1aa; border-radius: 21px;
    background: #fffdf7; box-shadow: 0 8px 22px rgba(67,47,18,.09);
  }
  .host-input { flex: 1 1 auto; color: #9a8b76; font-size: 13px; line-height: 1.5; text-align: left; }
  .host-send { flex: 0 0 32px; width: 32px; height: 32px; border-radius: 50%; display: flex; align-items: center; justify-content: center; background: #a45b3f; color: #fff; font-size: 13px; line-height: 1; }
  .host-approval-takeover {
    box-sizing: border-box; width: min(calc(100% - 16px), var(--host-composer-width, 720px));
    margin-inline: auto; padding: 15px 18px; border: 1px solid #cfa98d; border-radius: 21px;
    background: #fff5ea; color: #68462d; font-size: 13px; line-height: 1.6; text-align: left;
  }
  .host-approval-takeover[hidden] { display: none; }
  @media (max-width: 1000px) { .host-sidebar { display: none; } }
`;

function hostMarkup({ hero = false } = {}) {
  return `
  <div class="host-app" data-phase="${hero ? "hero" : "active"}">
    <aside class="host-sidebar">
      <div class="host-brand"><span class="host-dot"></span><span>DeepSeek Harness</span></div>
      <div class="host-nav">
        <div class="host-nav-active">新会话</div>
        <div class="host-nav-row">工作区</div>
        <div class="host-nav-row">自动化</div>
        <div class="host-nav-row">设置</div>
      </div>
    </aside>
    <section class="host-main">
      <div class="host-topbar"><span>合成会话 · 宿主布局</span><span>local</span></div>
      <div data-conversation-content>
        <div data-conversation-scroll>
          <div class="host-chat">
            <div class="host-msg"><span class="host-msg-label">SYNTHETIC TURN 1</span>请检查工作项面板的最新布局；这里全部是测试数据。</div>
            <div class="host-msg user">记录行改紧凑一些，同时保持会话区可用。</div>
            <div class="host-msg"><span class="host-msg-label">SYNTHETIC TURN 2</span>可以打开任一行查看详情；面板不应遮住整个会话区。</div>
            <div class="host-msg user">详情在面板内滚动，页签和决定条保持可见。</div>
            <div class="host-msg"><span class="host-msg-label">SYNTHETIC TURN 3</span>宽度应对齐下方的会话输入框。</div>
          </div>
          <div data-composer-seat>
            <div data-chain-overlay-fallback="conversation.composer" style="display: contents">
              <div class="composer-stack">
                <div id="sam-root"></div>
                <div class="host-composer-card" data-composer-card>
                  <div class="host-input">给 DeepSeek Harness 发送消息…</div>
                  <div class="host-send" aria-hidden="true">↑</div>
                </div>
              </div>
            </div>
            <div class="host-approval-takeover" data-host-approval hidden>等待用户确认：接管输入区时，面板必须保持隐藏并在归还后重新对齐。</div>
          </div>
        </div>
      </div>
    </section>
  </div>`;
}

function docsMarkup(lang) {
  const copy = DOCS_COPY[lang];
  return `
  <header class="mast">
    <div class="brand"><span class="brand-dot"></span><span>${copy.brand}</span></div>
    <div class="pill">${copy.pill}</div>
  </header>
  <section class="hero">
    <div class="eyebrow">${copy.eyebrow}</div>
    <h1>${copy.heading}</h1>
    <p class="sub">${copy.sub}</p>
  </section>
  <section class="stage">
    <div class="stage-head">
      <span class="stage-label"><span class="traffic" aria-hidden="true"><i></i><i></i><i></i></span>${copy.stageLabel}</span>
      <span class="stage-tag">${copy.stageTag}</span>
    </div>
    <div id="sam-root"></div>
  </section>
  <section class="legend" aria-label="${copy.legendTitle}">
    ${copy.legend.map(([num, main, sub]) => `<div class="leg"><div class="leg-kicker">${num} / ${copy.legendTitle === "一次验收 · 三个动作" ? "验收动线" : "REVIEW FLOW"}</div><div class="leg-main">${main}</div><div class="leg-sub">${sub}</div></div>`).join("\n    ")}
  </section>
  <footer class="endline"><span>●&nbsp; ${copy.endline}</span><span class="mark">${copy.langMark}</span></footer>`;
}

function bootScript(lang, variant, fixture) {
  return `
  (function () {
    const lang = ${JSON.stringify(lang)};
    const variant = ${JSON.stringify(variant)};
    const state = window.__SAM_HARNESS_FIXTURE__;
    const harness = { ready: false, errors: [], lang, variant, clicks: [], lastArtifact: null };
    window.__samHarness = harness;
    window.addEventListener("error", function (event) {
      harness.errors.push(String(event.message || event.error || "window error"));
    });
    window.addEventListener("unhandledrejection", function (event) {
      harness.errors.push("unhandled rejection: " + String(event.reason));
    });
    try {
      if (!window.React || !window.ReactDOM || !window.__samSpec) {
        throw new Error("React UMD or client module did not load");
      }
      const client = window.__samSpec.factory(function (name) {
        if (name === "react") return window.React;
        throw new Error("unknown client dependency: " + name);
      });
      Object.assign(harness, { client: undefined, fixture: state });
      const style = document.createElement("style");
      style.id = "sam-client-style";
      style.textContent = client.STYLE_TEXT + "\\n" + (client.INBOX_STYLE || "");
      document.head.appendChild(style);
      const template = client.MESSAGES[lang];
      const translator = function (key, vars) {
        const text = template && template[key];
        if (typeof text !== "string") return key + (vars ? " " + JSON.stringify(vars) : "");
        return text.replace(/\\{(\\w+)\\}/g, function (_, name) {
          return vars && Object.prototype.hasOwnProperty.call(vars, name) ? String(vars[name]) : "{" + name + "}";
        });
      };
      harness.t = translator;
      harness.submitAcceptance = function (payload) {
        harness.clicks.push({ type: "submit", payload });
        // Most audits leave the default refusal in place. The acceptance
        // departure audit sets acceptanceResult to exercise the verified
        // success path (ok + sourceEventSeq) without touching client.js.
        return Promise.resolve(harness.acceptanceResult || { ok: false, error: "layout harness: submit is disabled" });
      };
      harness.submitRework = function (payload) {
        harness.clicks.push({ type: "rework", payload: payload || null });
        return new Promise(function (resolve) { harness.resolveRework = resolve; });
      };
      harness.submitRecheck = function (payload) {
        harness.clicks.push({ type: "recheck", payload: payload || null });
        return new Promise(function (resolve) { harness.resolveRecheck = resolve; });
      };
      harness.submitVoid = function (payload) {
        harness.clicks.push({ type: "void", payload: payload || null });
        return new Promise(function (resolve) { harness.resolveVoid = resolve; });
      };
      harness.openArtifact = function (item, artifact) { harness.clicks.push({ type: "artifact", item: item && item.id, artifact }); harness.lastArtifact = artifact; return Promise.resolve({ ok: true }); };
      const root = ReactDOM.createRoot(document.getElementById("sam-root"));
      if (variant === "host-settling") document.querySelector(".host-app").setAttribute("data-phase", "settling");
      const dockProps = {
        t: translator,
        useProjection: function () { return state; },
        submitAcceptance: harness.submitAcceptance,
        submitRework: harness.submitRework,
        submitRecheck: harness.submitRecheck,
        submitVoid: harness.submitVoid,
        openArtifact: harness.openArtifact
      };
      const renderDock = function () {
        root.render(React.createElement(client.SamWorkitemDock, dockProps));
      };
      renderDock();
      // The empty-state regression drives the real component from zero records
      // to its first record in place, without reloading the host page.
      harness.setItems = function (items) {
        state.items = Array.isArray(items) ? items : [];
        renderDock();
      };
      harness.transitionItem = window.__SAM_EMPTY_TRANSITION_ITEM__ || null;
      requestAnimationFrame(function () {
        requestAnimationFrame(function () {
          harness.ready = true;
          document.documentElement.setAttribute("data-sam-harness-ready", "true");
          if (variant === "host-settling") {
            setTimeout(function () {
              document.querySelector(".host-app").setAttribute("data-phase", "active");
            }, 1600);
          }
        });
      });
    } catch (error) {
      harness.errors.push("mount: " + (error && error.stack ? error.stack : String(error)));
      harness.ready = true;
      document.documentElement.setAttribute("data-sam-harness-error", harness.errors[0]);
    }
  })();`;
}

export function buildHarnessHtml({ lang = "zh", variant = "verify" } = {}) {
  const fixture = fixtureFor(lang);
  const copy = DOCS_COPY[lang];
  const isDocs = variant === "docs";
  const isEmptyHost = variant === "host-empty";
  const isHost = variant === "host" || variant === "host-settling" || isEmptyHost;
  if (isHost && !isEmptyHost) {
    fixture.items.push({
      id: "WI-19",
      title: lang === "zh" ? "旧格式导入记录" : "Legacy imported record",
      status: "done",
      assignee: "lead",
      revision: 1,
      updatedAt: "2026-12-14T09:10:00.000Z",
      verification: { state: "legacy-unverified" },
      acceptance: null,
      result: null,
    });
  }
  const transitionItem = isEmptyHost ? fixture.items[0] || null : null;
  if (isEmptyHost) fixture.items = [];
  return `<!doctype html>
<html lang="${copy.htmlLang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${copy.title}</title>
<style>${BASE_CSS}${isHost ? HOST_CSS : isDocs ? DOCS_CSS : VERIFY_CSS}</style>
</head>
<body>
${isHost ? hostMarkup({ hero: isEmptyHost }) : `<main class="${isDocs ? "docs" : "verify"}">
${isDocs ? docsMarkup(lang) : `<p class="hint">SAM work-item dock · synthetic fixture · ${lang} · harness viewport</p><div id="sam-root"></div>`}
</main>
`}
<script>window.__ModuleLoader__ = { load: function (spec) { window.__samSpec = spec; } };</script>
<script>window.__SAM_HARNESS_FIXTURE__ = ${JSON.stringify(fixture)};</script>
${transitionItem ? `<script>window.__SAM_EMPTY_TRANSITION_ITEM__ = ${JSON.stringify(transitionItem)};</script>` : ""}
<script src="/vendor/react.production.min.js"></script>
<script src="/vendor/react-dom.production.min.js"></script>
<script src="/client.js"></script>
<script>${bootScript(lang, variant, fixture)}</script>
</body>
</html>`;
}

export const REVIEW_NOTE_FOR = REVIEW_NOTE;

// ---------------------------------------------------------------------------
// Tiny HTTP server for /client.js, vendored React and the generated harness.
// ---------------------------------------------------------------------------

export async function startHarnessServer(root = REPO_ROOT) {
  const cache = new Map();
  const sendFile = (res, filePath, type) => {
    if (!cache.has(filePath)) cache.set(filePath, readText(filePath));
    res.writeHead(200, {
      "content-type": type,
      "cache-control": "no-store",
    });
    res.end(cache.get(filePath));
  };

  const server = http.createServer((req, res) => {
    const url = new URL(req.url || "/", "http://127.0.0.1");
    if (url.pathname === "/favicon.ico") {
      res.writeHead(204);
      res.end();
      return;
    }
    if (url.pathname === "/client.js") {
      sendFile(res, path.join(root, "client.js"), "application/javascript; charset=utf-8");
      return;
    }
    if (url.pathname === "/vendor/react.production.min.js") {
      sendFile(res, path.join(VENDOR_REACT, "react.production.min.js"), "application/javascript; charset=utf-8");
      return;
    }
    if (url.pathname === "/vendor/react-dom.production.min.js") {
      sendFile(res, path.join(VENDOR_REACT, "react-dom.production.min.js"), "application/javascript; charset=utf-8");
      return;
    }
    if (url.pathname === "/harness") {
      try {
        const html = buildHarnessHtml({
          lang: url.searchParams.get("lang") || "zh",
          variant: url.searchParams.get("variant") || "verify",
        });
        res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
        res.end(html);
      } catch (error) {
        res.writeHead(500, { "content-type": "text/plain; charset=utf-8" });
        res.end(String(error && error.stack ? error.stack : error));
      }
      return;
    }
    res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
    res.end("not found");
  });

  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  return {
    baseUrl: `http://127.0.0.1:${address.port}`,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

// ---------------------------------------------------------------------------
// Page facade used by the verifier / renderer
// ---------------------------------------------------------------------------

export async function openHarnessPage(chrome, baseUrl, origin = REPO_ROOT) {
  const cdp = await CdpConnection.connect(chrome.wsUrl);
  const { targetId } = await cdp.send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await cdp.send("Target.attachToTarget", { targetId, flatten: true });
  const page = {
    cdp,
    sessionId,
    targetId,
    errors: [],
    async send(method, params = {}) {
      return cdp.send(method, params, sessionId);
    },
    async evaluate(expression) {
      const result = await cdp.send(
        "Runtime.evaluate",
        { expression, awaitPromise: true, returnByValue: true, userGesture: true },
        sessionId,
      );
      if (result.exceptionDetails) {
        const detail = result.exceptionDetails;
        throw new Error(
          `evaluate failed: ${detail.exception?.description || detail.text || "unknown exception"}\n${expression.slice(0, 500)}`,
        );
      }
      return result.result && result.result.value;
    },
    async waitFor(expression, { timeoutMs = 8000, label = undefined } = {}) {
      const started = Date.now();
      let last;
      while (Date.now() - started < timeoutMs) {
        try {
          last = await page.evaluate(expression);
          if (last) return last;
        } catch (error) {
          last = `error: ${error.message}`;
        }
        await new Promise((resolve) => setTimeout(resolve, 60));
      }
      throw new Error(`Timed out waiting for ${label || expression} (last=${String(last)})`);
    },
    async goto(url) {
      page.errors = [];
      await page.send("Page.navigate", { url });
      await page.waitFor("document.readyState === 'complete'", { label: `load ${url}` });
      await page.waitFor("window.__samHarness && window.__samHarness.ready === true", {
        label: "React harness ready",
      });
      await page.evaluate("document.fonts && document.fonts.ready ? document.fonts.ready.then(() => true) : true");
      return page;
    },
    async setViewport(width, height, { mobile = false } = {}) {
      await page.send("Emulation.setDeviceMetricsOverride", {
        width,
        height,
        deviceScaleFactor: 1,
        mobile,
      });
      await page.evaluate(
        "new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true))))",
      );
    },
    async screenshotPng(filePath) {
      const metrics = await page.evaluate(
        "({ width: document.documentElement.clientWidth, height: Math.max(document.documentElement.scrollHeight, document.body.scrollHeight) })",
      );
      const shot = await page.send("Page.captureScreenshot", {
        format: "png",
        fromSurface: true,
        captureBeyondViewport: true,
        clip: { x: 0, y: 0, width: metrics.width, height: metrics.height, scale: 1 },
      });
      fs.writeFileSync(filePath, Buffer.from(shot.data, "base64"));
      return metrics;
    },
    async close() {
      try {
        await page.send("Target.closeTarget", { targetId });
      } catch {
        // Page may already be gone.
      }
      cdp.close();
    },
  };

  cdp.onEvent((message) => {
    if (message.sessionId !== sessionId) return;
    if (message.method === "Runtime.exceptionThrown") {
      const details = message.params.exceptionDetails;
      page.errors.push(`exception: ${details.exception?.description || details.text || "unknown exception"}`);
    } else if (message.method === "Runtime.consoleAPICalled") {
      if (message.params.type === "error" || message.params.type === "assert") {
        const text = (message.params.args || [])
          .map((arg) => arg.value ?? arg.description ?? arg.unserializableValue ?? "")
          .join(" ");
        page.errors.push(`console.${message.params.type}: ${text}`);
      }
    } else if (message.method === "Log.entryAdded" && message.params.entry.level === "error") {
      page.errors.push(`log: ${message.params.entry.text}`);
    }
  });

  await page.send("Page.enable");
  await page.send("Runtime.enable");
  await page.send("Log.enable");
  page.baseUrl = baseUrl;
  // Let the owner close the target without relying on browser shutdown.
  page.closeTarget = async () => {
    try {
      await cdp.send("Target.closeTarget", { targetId });
    } catch {
      // Ignore: the browser may already be closing.
    }
    cdp.close();
  };
  return page;
}

// Link an origin parameter only to make callers explicit that this page uses
// the deployed client source; it is not consulted for geometry decisions.
export const HARNESS_ORIGIN = fs.realpathSync(REPO_ROOT);

// Collect layout facts in the browser. The function is serialized, so it must
// stay self-contained (no closure references).
export async function collectLayoutFacts(page) {
  return page.evaluate(`(() => {
    const round = (value) => Math.round(value * 100) / 100;
    const rectOf = (element) => {
      if (!element) return null;
      const r = element.getBoundingClientRect();
      return { x: round(r.x), y: round(r.y), width: round(r.width), height: round(r.height), right: round(r.right), bottom: round(r.bottom) };
    };
    const panel = document.querySelector('[data-sam-panel]');
    if (!panel) return { missingPanel: true };
    const documentElement = document.documentElement;
    const panelRect = panel.getBoundingClientRect();
    const details = Array.from(document.querySelectorAll('[data-sam-panel] .detail'));
    const firstDetail = details[0] || null;
    const main = firstDetail ? firstDetail.querySelector('.detail-main') : null;
    const decision = firstDetail ? firstDetail.querySelector('.decision') : null;
    const form = firstDetail ? firstDetail.querySelector('.review-form') : null;
    const textarea = form ? form.querySelector('textarea') : null;
    const activeRows = Array.from(document.querySelectorAll('[data-sam-group="active"] [data-sam-workitem]'));
    const acceptedRows = Array.from(document.querySelectorAll('[data-sam-group="accepted"] [data-sam-workitem]'));
    const buttons = Array.from(panel.querySelectorAll('button')).filter((button) => {
      const r = button.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    });
    const buttonRects = buttons.map((button) => ({ text: (button.textContent || '').trim().slice(0, 40), rect: rectOf(button) }));
    const verdictButtons = firstDetail ? Array.from(firstDetail.querySelectorAll('[data-sam-review-verdict]')).map((button) => ({
      verdict: button.getAttribute('data-sam-review-verdict'),
      text: (button.textContent || '').trim(),
      disabled: Boolean(button.disabled),
      rect: rectOf(button),
    })) : [];
    const overflowing = [];
    const viewportWidth = documentElement.clientWidth;
    for (const element of panel.querySelectorAll('*')) {
      if (element.namespaceURI !== 'http://www.w3.org/1999/xhtml') continue;
      const r = element.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      if (r.right > panelRect.right + 1) {
        overflowing.push({ tag: element.tagName.toLowerCase(), className: String(element.className || '').slice(0, 80), right: round(r.right), panelRight: round(panelRect.right) });
      }
    }
    const grid = firstDetail ? firstDetail.querySelector('.detail-grid') : null;
    const styles = firstDetail ? getComputedStyle(firstDetail.querySelector('.detail-grid') || firstDetail) : null;
    return {
      viewport: { width: innerWidth, height: innerHeight, dpr: devicePixelRatio },
      document: {
        clientWidth: documentElement.clientWidth,
        scrollWidth: documentElement.scrollWidth,
        scrollHeight: documentElement.scrollHeight,
        bodyScrollHeight: document.body.scrollHeight,
      },
      panel: {
        rect: rectOf(panel),
        clientWidth: panel.clientWidth,
        scrollWidth: panel.scrollWidth,
        clientHeight: panel.clientHeight,
        scrollHeight: panel.scrollHeight,
      },
      rows: {
        active: activeRows.length,
        accepted: acceptedRows.length,
        total: panel.querySelectorAll('[data-sam-workitem]').length,
      },
      details: {
        count: details.length,
        sectionLabels: firstDetail ? Array.from(firstDetail.querySelectorAll('.section-label')).map((node) => (node.textContent || '').trim()) : [],
        mainRect: rectOf(main),
        decisionRect: rectOf(decision),
        formRect: rectOf(form),
        textareaRect: rectOf(textarea),
        textareaValue: textarea ? textarea.value : null,
        textareaPlaceholder: textarea ? textarea.placeholder : null,
        gridColumns: styles ? styles.gridTemplateColumns : null,
        buttonRects,
        verdictButtons,
      },
      acceptedOpen: (() => {
        const group = document.querySelector('[data-sam-group="accepted"]');
        return group ? group.hasAttribute('open') : null;
      })(),
      acceptedRowRect: rectOf(document.querySelector('[data-sam-group="accepted"] [data-sam-workitem]')),
      acceptedRowVisible: (() => {
        const row = document.querySelector('[data-sam-group="accepted"] [data-sam-workitem]');
        return row && typeof row.checkVisibility === "function"
          ? row.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })
          : null;
      })(),
      horizontal: {
        documentOverflow: documentElement.scrollWidth - viewportWidth,
        panelOverflow: panel.scrollWidth - panel.clientWidth,
        overflowingChildren: overflowing.slice(0, 20),
      },
      harnessErrors: (window.__samHarness && window.__samHarness.errors) || null,
      clientStyleLoaded: Boolean(document.querySelector('#sam-client-style') && document.querySelector('#sam-client-style').textContent.length > 1000),
    };
  })()`);
}
