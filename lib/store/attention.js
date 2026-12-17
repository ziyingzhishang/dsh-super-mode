/** attention 领域：登记/销账/老化摘要/显式归档。跨领域只经 api.getWorkitem 延迟引用。 */
import { appendEventUnlocked } from "../eventlog.js";
import { attentionView, resolutionView } from "./view.js";
import { normCwd, parseIsoMs, contractError, nonEmptyText } from "./util.js";
import { CLEAR_OUTCOMES, CLEAR_SOURCES, ATTENTION_POLICY, DAY_MS } from "./constants.js";

export function makeAttentionDomain(core, api) {
  const { stateDir, read, write, now, withStateLock, evActor, loadAT, appendToArchive } = core;

  function addAttention({ kind, workitemId, question, sessionId, cwd, source, sourceRef }) {
    return withStateLock(() => {
      const valid = ["decision", "review", "help", "approval"];
      if (!valid.includes(kind)) throw new Error(`superagent-mode: attention kind 非法 ${kind}`);
      const linkedWi = workitemId ? api.getWorkitem(workitemId) : null;
      const effSessionId = sessionId != null
        ? String(sessionId)
        : (source && source.id != null ? String(source.id) : (linkedWi && linkedWi.sessionId ? String(linkedWi.sessionId) : null));
      const effCwd = normCwd(cwd) ?? normCwd(linkedWi && linkedWi.cwd) ?? null;
      const db = loadAT();
      const questionText = String(question ?? "");
      // 去重：同一 kind + 同一 question + 同一工单的未销账项只留一条（重复登记返回原条目，不占新号）。
      const existing = db.items.find((i) =>
        (i.resolvedAt === null || i.resolvedAt === undefined)
        && i.kind === kind && i.question === questionText
        && (i.workitemId ?? null) === (workitemId ?? null));
      if (existing) return existing;
      const item = {
        id: `AT-${++db.seq}`,
        kind,
        workitemId: workitemId ?? null,
        sessionId: effSessionId,
        cwd: effCwd,
        question: questionText,
        source: source ? { type: String(source.type ?? "session"), id: source.id ?? effSessionId, title: String(source.title ?? "") } : null,
        sourceRef: sourceRef == null ? null : String(sourceRef),
        createdAt: now(), resolvedAt: null, resolution: null,
      };
      db.items.push(item);
      write("attention.json", db);
      appendEventUnlocked(stateDir, {
        actor: evActor(item), activity: "attention.open", target: item.id, before: null, after: item,
      });
      return item;
    });
  }

  /** 销账并留可追溯回执。没有回执不能再“清掉就算完”；resolveAttention 不再是无回执别名。 */
  function clearAttention(id, receipt = {}) {
    const { outcome, note, by, at, source = "agent-report", quote, sessionRef } = receipt;
    if (!CLEAR_OUTCOMES.has(outcome)) {
      throw contractError(`attention clear 必须提供 outcome（${[...CLEAR_OUTCOMES].join("|")}）`);
    }
    if (!nonEmptyText(note)) throw contractError("attention clear 必须提供非空 note");
    if (!nonEmptyText(by)) throw contractError("attention clear 必须提供非空 by");
    if (!CLEAR_SOURCES.has(source)) throw contractError("attention clear 的 source 非法");
    if (!nonEmptyText(quote)) {
      if (source !== "agent-report") throw contractError("user-message / host-confirm 回执必须提供非空 quote");
    }
    const stamp = at === undefined ? now() : String(at);
    if (!nonEmptyText(stamp) || Number.isNaN(Date.parse(stamp))) {
      throw contractError("attention clear 的 at 必须是可解析的时间");
    }
    return withStateLock(() => {
      const db = loadAT();
      const item = db.items.find((i) => i.id === id);
      if (!item) throw new Error(`superagent-mode: attention 不存在 ${id}`);
      if (item.resolvedAt !== null && item.resolvedAt !== undefined) {
        throw contractError(`attention ${id} 已销账，不能覆盖原回执`);
      }
      const before = structuredClone(item);
      item.resolvedAt = stamp;
      item.resolution = {
        action: outcome,
        outcome,
        note: note.trim(),
        by: by.trim(),
        at: stamp,
        source,
        quote: nonEmptyText(quote) ? quote.trim() : note.trim(),
        sessionRef: sessionRef == null ? null : String(sessionRef),
        verification: "recorded_by_agent",
      };
      write("attention.json", db);
      appendEventUnlocked(stateDir, {
        actor: evActor(item), activity: "attention.clear", target: item.id, before, after: item,
      });
      return item;
    });
  }
  const resolveAttention = (id, receipt) => clearAttention(id, receipt);

  const atAgeHours = (it, nowMs = Date.now()) => Math.max(0, (nowMs - parseIsoMs(it.createdAt)) / 3600000);
  const atIsStale = (it, nowMs = Date.now()) =>
    (it.resolvedAt === null || it.resolvedAt === undefined) && atAgeHours(it, nowMs) > ATTENTION_POLICY.staleHours;

  /**
   * 默认回全部未销账项（包含 >72h 的老化项，绝不静默隐藏）；
   * includeResolved=true 才取回已销账项；includeStale=false 仅供显式筛掉老化项。
   */
  const listAttention = ({ includeResolved = false, includeStale = true } = {}) => {
    const items = loadAT().items;
    const nowMs = Date.now();
    return items.filter((i) => {
      if (!includeResolved && i.resolvedAt !== null && i.resolvedAt !== undefined) return false;
      if (!includeStale && atIsStale(i, nowMs)) return false;
      return true;
    }).map(attentionView);
  };

  /**
   * 显式管理操作：把未销账且超过阈值（默认 manualArchiveDays=7 天）的 attention
   * 记 stale-archive 回执后按月迁入 archive/。没有任何读路径/定时路径会调用它。
   */
  function archiveStaleAttention({ nowMs = Date.now(), olderThanDays = ATTENTION_POLICY.manualArchiveDays } = {}) {
    return withStateLock(() => {
      const db = loadAT();
      const cutoff = nowMs - Math.max(0, Number(olderThanDays)) * DAY_MS;
      const stale = db.items.filter((i) =>
        (i.resolvedAt === null || i.resolvedAt === undefined) && parseIsoMs(i.createdAt) < cutoff);
      if (!stale.length) return { archived: 0, ids: [], files: [] };
      const stamped = stale.map((i) => ({
        ...i,
        resolvedAt: new Date(nowMs).toISOString(),
        resolution: {
          action: "stale-archive",
          outcome: "obsolete",
          note: `超过 ${olderThanDays} 天未销账，由显式管理操作归档（可回查 archive）`,
          by: "system:explicit-archive",
          at: new Date(nowMs).toISOString(),
          source: "agent-report",
          quote: "explicit archiveStaleAttention() invocation",
          sessionRef: null,
          verification: "recorded_by_agent",
        },
      }));
      const files = appendToArchive("attention", stamped);
      const ids = new Set(stale.map((i) => i.id));
      write("attention.json", { seq: db.seq, items: db.items.filter((i) => !ids.has(i.id)) });
      for (let i = 0; i < stale.length; i++) {
        appendEventUnlocked(stateDir, {
          actor: evActor(stale[i]), activity: "attention.stale_archive", target: stale[i].id,
          before: stale[i], after: stamped[i],
        });
      }
      return { archived: stamped.length, ids: [...ids], files };
    });
  }

  /** 关注项摘要（给 mode_status 用）：计数 + 最老年龄 + 可见窗口 + 被折叠项的数量与 IDs。 */
  function attentionSummary(nowMs = Date.now()) {
    const items = loadAT().items;
    const unresolved = items.filter((i) => i.resolvedAt === null || i.resolvedAt === undefined);
    const active = unresolved.filter((i) => !atIsStale(i, nowMs));
    const stale = unresolved.filter((i) => atIsStale(i, nowMs));
    const oldest = unresolved.reduce((m, i) => Math.max(m, atAgeHours(i, nowMs)), 0);
    const ordered = unresolved.slice().sort((a, b) => {
      const sa = atIsStale(a, nowMs) ? 0 : 1;
      const sb = atIsStale(b, nowMs) ? 0 : 1;
      return sa - sb || parseIsoMs(a.createdAt) - parseIsoMs(b.createdAt);
    });
    const hiddenItems = ordered.slice(ATTENTION_POLICY.maxVisible);
    return {
      active: active.length,
      stale: stale.length,
      unresolved: unresolved.length,
      total: items.length,
      oldestDays: oldest ? Math.round((oldest / 24) * 10) / 10 : 0,
      visible: ordered.slice(0, ATTENTION_POLICY.maxVisible).map((i) => ({
        id: i.id,
        kind: i.kind,
        question: String(i.question ?? "").slice(0, 80),
        workitemId: i.workitemId ?? null,
        ageHours: Math.round(atAgeHours(i, nowMs)),
        aging: atIsStale(i, nowMs),
      })),
      hidden: { count: hiddenItems.length, ids: hiddenItems.map((i) => i.id) },
    };
  }

  /** 销账回执：最近 N 条，含 attentionId 与回执动作（面板结果回执一行）。 */
  const listAttentionReceipts = (limit = 50) =>
    loadAT().items.filter((i) => i.resolvedAt !== null)
      .slice().sort((a, b) => String(b.resolvedAt).localeCompare(String(a.resolvedAt)))
      .slice(0, limit)
      .map((i) => ({ ...attentionView(i), attentionId: i.id }));

  return {
    addAttention, clearAttention, resolveAttention, listAttention, listAttentionReceipts,
    attentionSummary, archiveStaleAttention,
  };
}
