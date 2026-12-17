/** 状态领域：事件链 bootstrap / 状态快照（mode_status 投影）。跨领域只经 api（attentionSummary / loadRules）延迟引用。 */
import fs from "node:fs";
import crypto from "node:crypto";
import { SCHEMA_VERSION } from "../schema.js";
import { appendEventUnlocked, verifyEventLog, stateDigest, latestEvent, eventsFile } from "../eventlog.js";
import { verifyState } from "../integrity.js";
import { stateDirWarnings } from "./paths.js";
import { TERMINAL_WI_STATUSES, ATTENTION_POLICY } from "./constants.js";
import { workitemQuality } from "./view.js";

export function makeStateDomain(core, api) {
  const { stateDir, file, read, withStateLock, readOnly, loadWI, now } = core;

  /** 显式迁移：无事件时写 baseline；旧链缺状态摘要时追加 state.checkpoint。默认不抹平摘要不一致。 */
  function bootstrapBaseline({ actor = { sessionId: null, cwd: null }, reanchor = false } = {}) {
    return withStateLock(() => {
      const existing = verifyEventLog(stateDir);
      if (!existing.ok) {
        const e = existing.errors[0];
        throw new Error(`superagent-mode: events.jsonl 校验失败（第 ${e.line} 行：${e.message}），拒绝迁移`);
      }
      const actual = stateDigest(stateDir);
      if (existing.total > 0) {
        const first = JSON.parse(fs.readFileSync(eventsFile(stateDir), "utf8").split("\n")[0]);
        const last = latestEvent(stateDir);
        if (last?.state?.digest === actual.digest) {
          return { ok: true, already: true, event: first, total: existing.total, lastSeq: existing.lastSeq };
        }
        if (last?.state && !reanchor) {
          throw new Error("superagent-mode: 最近事件的状态摘要与当前状态不一致；先查 verify --state，只有经人工确认后才可用 reanchor=true 重新锚定");
        }
        const event = appendEventUnlocked(stateDir, {
          actor, activity: "state.checkpoint", target: "state",
          before: last?.state ? { digest: last.state.digest } : null,
          after: { digest: actual.digest, files: actual.files, counts: actual.counts },
        });
        return { ok: true, already: false, checkpoint: true, event, total: existing.total + 1, lastSeq: event.seq };
      }
      const digest = (name) => {
        const target = file(name);
        let raw;
        try {
          raw = fs.readFileSync(target);
        } catch (e) {
          if (e.code === "ENOENT") return { sha256: null, bytes: 0, seq: null, count: 0, missing: true };
          throw e;
        }
        let parsed;
        try {
          parsed = JSON.parse(raw.toString("utf8"));
        } catch (e) {
          throw new Error(`superagent-mode: ${name} 无法解析，不能 bootstrap baseline: ${e.message}`);
        }
        return {
          sha256: crypto.createHash("sha256").update(raw).digest("hex"),
          bytes: raw.length,
          seq: parsed && Number.isFinite(Number(parsed.seq)) ? Number(parsed.seq) : null,
          count: parsed && Array.isArray(parsed.items) ? parsed.items.length : 0,
        };
      };
      const after = { workitems: digest("workitems.json"), attention: digest("attention.json") };
      const event = appendEventUnlocked(stateDir, {
        actor, activity: "baseline.import", target: "state", before: null, after,
      });
      return { ok: true, already: false, event, total: 1, lastSeq: 1 };
    }, { repair: true });
  }

  function snapshot() {
    const nowMs = Date.now();
    const wis = loadWI().items;
    let rulesState = "ok";
    let rulesCount = 0;
    let rulesSource = null;
    try {
      const rules = api.loadRules();
      rulesCount = rules.rules.length;
      rulesSource = rules.source ?? "file";
    } catch (e) {
      rulesState = /缺失/.test(e.message) ? "missing" : "corrupt";
    }
    const inFlight = wis.filter((i) => ["assigned", "working"].includes(i.status));
    const open = wis.filter((i) => i.status === "open");
    const blocked = wis.filter((i) => i.status === "blocked");
    const at = api.attentionSummary(nowMs);
    const ev = verifyEventLog(stateDir);
    const integrity = verifyState(stateDir);
    const paused = readOnly();
    return {
      generatedAt: now(),
      service: {
        readOnly: paused, paused, stateDir,
        pathWarnings: stateDirWarnings(),
        schemaVersion: SCHEMA_VERSION,
      },
      workitems: {
        total: wis.length,
        quality: workitemQuality(wis),
        inFlight: inFlight.length,
        open: open.length,
        blocked: blocked.length,
        terminal: wis.filter((i) => TERMINAL_WI_STATUSES.has(i.status)).length,
        focus: [...inFlight, ...open, ...blocked].slice(0, ATTENTION_POLICY.maxVisible)
          .map((i) => ({ id: i.id, title: i.title, status: i.status, updatedAt: i.updatedAt })),
      },
      attention: at,
      rules: { state: rulesState, count: rulesCount, source: rulesSource },
      events: {
        state: !ev.exists ? "missing" : (ev.ok ? "ok" : "broken"),
        total: ev.total,
        lastSeq: ev.lastSeq,
        firstBadLine: ev.firstBadLine,
        integrity: integrity.code,
        integrityOk: integrity.ok,
        stateMismatches: integrity.mismatches ?? [],
      },
      policy: { attention: ATTENTION_POLICY },
    };
  }

  return { bootstrapBaseline, snapshot };
}
