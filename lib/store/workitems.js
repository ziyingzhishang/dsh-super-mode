/** workitem 领域：开单/状态机/终态归档/验收读投影。跨领域只经 api（loadRuleDecisions / addAttention）延迟引用。 */
import path from "node:path";
import { appendEventUnlocked } from "../eventlog.js";
import { resolvePolicy } from "../../core/auto-accept/policy.js";
import { normalizeDoneResult } from "./evidence.js";
import { normalizeAuthorization, workitemView, workitemQuality } from "./view.js";
import { captureReceipt, recheckReceipt } from "./receipts.js";
import { normCwd, parseIsoMs, contractError, nonEmptyText, isPlainObject } from "./util.js";
import {
  TRANSITIONS, TERMINAL_WI_STATUSES, DEFAULT_ARCHIVE_POLICY, DAY_MS,
  ACCEPTANCE_VERDICTS, ACCEPTANCE_BY_TYPES,
} from "./constants.js";

export function makeWorkitemDomain(core, api) {
  const { stateDir, read, write, now, withStateLock, evActor, loadWI, loadAT, appendToArchive, findArchivedWorkitem } = core;

  function normalizeAutoAcceptBinding(autoAccept) {
    if (autoAccept === undefined || autoAccept === null) return undefined;
    if (!isPlainObject(autoAccept)) throw contractError("autoAccept 必须是对象");
    const allowed = new Set(["version", "policyId", "policyDigest", "baseHead", "repoRoot", "rootSessionId", "boundAt"]);
    if (Object.keys(autoAccept).some((k) => !allowed.has(k))) throw contractError("autoAccept 含未知字段");
    if (autoAccept.version !== 1) throw contractError("autoAccept.version 必须为 1");
    const policy = resolvePolicy(stateDir, autoAccept.policyId);
    if (autoAccept.policyDigest !== policy.digest) throw contractError("autoAccept 策略摘要不匹配或缺失");
    if (!/^[0-9a-f]{40,64}$/.test(String(autoAccept.baseHead ?? ""))) throw contractError("autoAccept.baseHead 缺失或非法");
    if (typeof autoAccept.repoRoot !== "string" || !path.isAbsolute(autoAccept.repoRoot)) throw contractError("autoAccept.repoRoot 必须是绝对路径");
    if (typeof autoAccept.rootSessionId !== "string" || !autoAccept.rootSessionId) throw contractError("autoAccept.rootSessionId 缺失");
    return { version: 1, policyId: policy.id, policyDigest: policy.digest, baseHead: autoAccept.baseHead,
      repoRoot: autoAccept.repoRoot, rootSessionId: autoAccept.rootSessionId,
      boundAt: typeof autoAccept.boundAt === "string" ? autoAccept.boundAt : now() };
  }

  function openWorkitem({ title, request, authorization, kind, detail, scope, sessionId, cwd, source, progress, autoAccept }) {
    return withStateLock(() => {
      const db = loadWI();
      const ts = now();
      const binding = normalizeAutoAcceptBinding(autoAccept);
      const auth = normalizeAuthorization(authorization);
      if (auth.basis === "rule") {
        const decision = api.loadRuleDecisions().items.find((d) => d.id === auth.decisionId);
        if (!decision || decision.mode !== "record-only"
          || decision.ruleId !== auth.ruleId || String(decision.rulesVersion) !== String(auth.rulesVersion)) {
          throw contractError("rule 授权引用的 decisionId 不存在、不是 record-only，或与 ruleId/rulesVersion 不匹配");
        }
        auth.decisionAt = decision.at;
      }
      const item = {
        id: `WI-${++db.seq}`,
        title: String(title ?? "未命名工单"),
        request: String(request ?? ""),
        authorization: auth,
        kind: String(kind ?? "task"),
        detail: String(detail ?? ""),
        scope: String(scope ?? "project"),
        sessionId: sessionId == null ? null : String(sessionId),
        cwd: normCwd(cwd),
        source: String(source ?? "agent"),
        status: "open",
        version: 2,
        assignee: null,
        blockedReason: null,
        progress: progress ? [{ at: ts, note: String(progress) }] : [],
        result: null,
        createdAt: ts,
        updatedAt: ts,
        revision: 1,
        ...(binding ? { autoAccept: binding } : {}),
      };
      db.items.push(item);
      write("workitems.json", db);
      appendEventUnlocked(stateDir, {
        actor: evActor(item), activity: "workitem.open", target: item.id, before: null, after: item,
      });
      return item;
    });
  }

  /**
   * acceptance 是独立于执行者自报的验收记录；不得通过 workitem 工具写入。
   * 记录永远绑定写入时的 revision（写入时校验 basedOnRevision）；verdict 一旦记录即保持显示，不因后续 revision 变化而失效。
   */
  function recordAcceptance(id, acceptance = {}) {
    return withStateLock(() => {
      const db = loadWI();
      const item = db.items.find((i) => i.id === id);
      if (!item) throw contractError(`工单不存在 ${id}`);
      if (item.status !== "done") throw contractError("只有 done 工单可以验收");
      if (item.version == null || !isPlainObject(item.result)) {
        throw contractError("旧结构 result 无 evidence，不能补写验收（保持 legacy-unverified）");
      }
      if (!ACCEPTANCE_VERDICTS.has(acceptance.verdict)) throw contractError("acceptance.verdict 必须是 accepted|rejected");
      if (!ACCEPTANCE_BY_TYPES.has(acceptance.byType)) throw contractError("acceptance.byType 必须是 user|host");
      if (!nonEmptyText(acceptance.by)) throw contractError("acceptance 必须提供非空 by");
      const note = acceptance.note === undefined || acceptance.note === null ? "" : acceptance.note;
      if (typeof note !== "string") throw contractError("acceptance.note 必须是字符串");
      if (acceptance.commandId !== undefined && !nonEmptyText(acceptance.commandId)) {
        throw contractError("acceptance.commandId 必须是非空字符串");
      }
      const basedOnRevision = acceptance.basedOnRevision ?? item.revision ?? 0;
      if (!Number.isInteger(basedOnRevision)) throw contractError("acceptance.basedOnRevision 必须是整数");
      if (basedOnRevision !== (item.revision ?? 0)) {
        throw contractError(`acceptance 绑定的 revision 已过期（当前 ${item.revision ?? 0}，基于 ${basedOnRevision}），请重新读取`);
      }
      const at = acceptance.at === undefined ? now() : String(acceptance.at);
      if (!nonEmptyText(at) || Number.isNaN(Date.parse(at))) throw contractError("acceptance.at 必须是可解析的时间");
      const before = structuredClone(item);
      const receipt = captureReceipt({ item, at });
      item.acceptance = {
        verdict: acceptance.verdict,
        byType: acceptance.byType,
        by: acceptance.by.trim(),
        at,
        basedOnRevision,
        note: note.trim(),
        receipt,
        ...(acceptance.commandId === undefined ? {} : { commandId: acceptance.commandId.trim() }),
      };
      write("workitems.json", db);
      appendEventUnlocked(stateDir, {
        actor: evActor(item), activity: "workitem.acceptance", target: item.id, before, after: item,
      });
      return workitemView(item);
    });
  }
  const setAcceptance = recordAcceptance;

  function receiptAction(opts = {}, label) {
    if (!isPlainObject(opts)) throw contractError(`${label} 参数必须是对象`);
    if (!ACCEPTANCE_BY_TYPES.has(opts.byType)) throw contractError(`${label}.byType 必须是 user|host`);
    if (!nonEmptyText(opts.by)) throw contractError(`${label} 必须提供非空 by`);
    if (opts.commandId !== undefined && !nonEmptyText(opts.commandId)) {
      throw contractError(`${label}.commandId 必须是非空字符串`);
    }
    const at = opts.at === undefined ? now() : String(opts.at);
    if (!nonEmptyText(at) || Number.isNaN(Date.parse(at))) throw contractError(`${label}.at 必须是可解析的时间`);
    return {
      at,
      byType: opts.byType,
      by: opts.by.trim(),
      ...(opts.commandId === undefined ? {} : { commandId: opts.commandId.trim() }),
    };
  }

  /**
   * 人工显式复核：只重算验收时绑定的本地文件，不更改 verdict、revision 或快照。
   * 旧验收（无 receipt）不能凭空重建，必须先重新验收。
   */
  function recheckAcceptance(id, opts = {}) {
    return withStateLock(() => {
      const db = loadWI();
      const item = db.items.find((i) => i.id === id);
      if (!item) throw contractError(`工单不存在 ${id}`);
      const current = item.acceptance;
      if (!current || !isPlainObject(current)) throw contractError("该工单当前没有验收记录，不能复核");
      if (current.voided) throw contractError("该验收已作废，不能复核；请重新验收该版本");
      if (!current.receipt || !isPlainObject(current.receipt.snapshot)) {
        throw contractError("该验收是旧验收，没有回执快照，无法复核；请重新验收");
      }
      const action = receiptAction(opts, "recheck");
      const before = structuredClone(item);
      item.acceptance = {
        ...current,
        receipt: {
          ...current.receipt,
          lastCheck: recheckReceipt({ receipt: current.receipt, ...action }),
        },
      };
      write("workitems.json", db);
      appendEventUnlocked(stateDir, {
        actor: evActor(item), activity: "workitem.acceptance.recheck", target: item.id, before, after: item,
      });
      return workitemView(item);
    });
  }

  /**
   * 作废当前验收：verdict 与回执原文保留供审计，但视图状态回到未验收。
   * 不改 done/工单状态机、不删除回执、不递增 revision。
   */
  function voidAcceptance(id, opts = {}) {
    return withStateLock(() => {
      const db = loadWI();
      const item = db.items.find((i) => i.id === id);
      if (!item) throw contractError(`工单不存在 ${id}`);
      const current = item.acceptance;
      if (!current || !isPlainObject(current)) throw contractError("该工单当前没有可作废的验收记录");
      if (current.voided) throw contractError("该验收已经作废，不能重复作废");
      const action = receiptAction(opts, "void");
      if (opts.note !== undefined && opts.note !== null && typeof opts.note !== "string") {
        throw contractError("void.note 必须是字符串");
      }
      const note = typeof opts.note === "string" ? opts.note.trim() : "";
      const before = structuredClone(item);
      item.acceptance = {
        ...current,
        voided: { ...action, ...(note ? { note } : {}) },
      };
      write("workitems.json", db);
      appendEventUnlocked(stateDir, {
        actor: evActor(item), activity: "workitem.acceptance.void", target: item.id, before, after: item,
      });
      return workitemView(item);
    });
  }

  /**
   * 验收不通过之后，由独立的 /sam-rework 触发创建关联返工单。
   * 这里只建新单并记下与原验收记录的关系，不自动改变原单结论。
   * 同一原单 + 同一验收记录（acceptance.at）幂等：重复调用返回已建返工单。
   */
  function createReworkWorkitem(id, opts = {}) {
    return withStateLock(() => {
      const db = loadWI();
      const source = db.items.find((i) => i.id === id);
      if (!source) throw new Error(`superagent-mode: 工单不存在 ${id}`);
      if (source.status !== "done") throw contractError("只有已完成且验收不通过的工单才能发起返工");
      const acceptance = source.acceptance;
      if (!acceptance || acceptance.voided || acceptance.verdict !== "rejected") {
        throw contractError("只有验收不通过的工单才能发起返工；验收通过或尚未验收的工单不能返工");
      }
      const note = nonEmptyText(acceptance.note) ? acceptance.note.trim() : "";
      if (!note) throw contractError("验收意见为空，无法按意见修改；请先带修改意见记录验收不通过");
      const sourceRevision = source.revision ?? 0;
      if (Number(acceptance.basedOnRevision) !== sourceRevision) {
        throw contractError(`验收绑定的 revision 已过期（当前 ${sourceRevision}，验收基于 ${acceptance.basedOnRevision}），请重新验收`);
      }
      const acceptanceAt = nonEmptyText(acceptance.at) ? String(acceptance.at) : "";
      if (!acceptanceAt) throw contractError("验收记录缺少时间，无法定位返工依据");
      const acceptanceCommandId = nonEmptyText(acceptance.commandId) ? String(acceptance.commandId).trim() : "";
      if (nonEmptyText(source.sessionId) && nonEmptyText(opts.sessionId) && source.sessionId !== opts.sessionId) {
        throw contractError("该工单属于另一个会话，不能在当前会话发起返工");
      }
      const existing = db.items.find((candidate) => candidate && candidate.reworkOf
        && candidate.reworkOf.id === id
        && Number(candidate.reworkOf.revision) === sourceRevision
        && (acceptanceCommandId && candidate.reworkOf.acceptanceCommandId
          ? candidate.reworkOf.acceptanceCommandId === acceptanceCommandId
          : candidate.reworkOf.acceptanceAt === acceptanceAt));
      if (existing) {
        return { item: workitemView(existing), source: workitemView(source), created: false };
      }
      const ts = now();
      const reworkId = `WI-${++db.seq}`;
      const owner = nonEmptyText(source.sessionId)
        ? source.sessionId
        : (nonEmptyText(opts.sessionId) ? String(opts.sessionId) : null);
      const authorization = normalizeAuthorization({
        basis: "explicit",
        quote: note,
        ref: {
          sessionId: owner,
          acceptanceAt,
          ...(nonEmptyText(opts.commandId) ? { commandId: String(opts.commandId).trim() } : {}),
        },
      });
      const rework = {
        id: reworkId,
        title: `返工：${source.title}`,
        request: `返工自 ${source.id}（${source.title}）。验收不通过意见：${note}`,
        authorization,
        kind: "rework",
        detail: `原单 ${source.id} · 基于修订 ${sourceRevision}\n验收不通过意见：${note}`,
        scope: source.scope ?? "project",
        sessionId: owner,
        cwd: source.cwd ?? null,
        source: "user",
        status: "open",
        version: 2,
        assignee: source.assignee ?? null,
        blockedReason: null,
        progress: [{ at: ts, note: "由人工验收不通过发起返工" }],
        result: null,
        createdAt: ts,
        updatedAt: ts,
        revision: 1,
        reworkOf: {
          id: source.id, revision: sourceRevision, acceptanceAt,
          ...(acceptanceCommandId ? { acceptanceCommandId } : {}), note,
        },
      };
      const sourceBefore = structuredClone(source);
      db.items.push(rework);
      if (!Array.isArray(source.reworkIds)) source.reworkIds = [];
      if (!source.reworkIds.includes(reworkId)) source.reworkIds.push(reworkId);
      source.updatedAt = ts;
      write("workitems.json", db);
      appendEventUnlocked(stateDir, {
        actor: evActor(rework), activity: "workitem.rework", target: rework.id, before: null, after: rework,
      });
      appendEventUnlocked(stateDir, {
        actor: evActor(source), activity: "workitem.rework-link", target: source.id, before: sourceBefore, after: source,
      });
      return { item: workitemView(rework), source: workitemView(source), created: true };
    });
  }

  /** 记录返工消息已成功投递，供 /sam-rework 重试时判断是否需要再次唤醒 AI。 */
  function markReworkDelivered(id, opts = {}) {
    return withStateLock(() => {
      const db = loadWI();
      const item = db.items.find((i) => i.id === id);
      if (!item || !item.reworkOf) throw new Error(`superagent-mode: 返工单不存在或不是返工单 ${id}`);
      if (item.reworkOf.deliveredAt) return { item: workitemView(item), changed: false };
      const before = structuredClone(item);
      item.reworkOf.deliveredAt = now();
      if (nonEmptyText(opts.commandId)) item.reworkOf.deliveryCommandId = String(opts.commandId).trim();
      write("workitems.json", db);
      appendEventUnlocked(stateDir, {
        actor: evActor(item), activity: "workitem.rework-delivered", target: item.id, before, after: item,
      });
      return { item: workitemView(item), changed: true };
    });
  }

  function transitionWorkitem(id, patch, opts = {}) {
    return withStateLock(() => {
      const db = loadWI();
      const item = db.items.find((i) => i.id === id);
      if (!item) throw new Error(`superagent-mode: 工单不存在 ${id}`);
      const expectedRevision = opts.expectedRevision ?? patch.expectedRevision;
      if (expectedRevision !== undefined && Number(expectedRevision) !== (item.revision ?? 0)) {
        throw new Error(`superagent-mode: 工单 ${id} revision 不匹配（当前 ${item.revision ?? 0}，期望 ${expectedRevision}），请重新读取后再写`);
      }
      const before = structuredClone(item);
      if (TERMINAL_WI_STATUSES.has(item.status)) {
        throw contractError(`工单 ${id} 已是终态 ${item.status}，不能再修改；验收请用 acceptance 独立通路`);
      }
      let enteredBlocked = false;
      if (patch.status && patch.status !== item.status) {
        const allowed = TRANSITIONS[item.status] || [];
        if (!allowed.includes(patch.status)) {
          throw new Error(`superagent-mode: 状态机禁止 ${item.status} → ${patch.status}`);
        }
        item.status = patch.status;
        enteredBlocked = patch.status === "blocked";
        if (patch.status !== "blocked") item.blockedReason = null;
      }
      if (patch.blockedReason !== undefined) item.blockedReason = patch.blockedReason == null ? null : String(patch.blockedReason);
      if (patch.status === "assigned" && !nonEmptyText(patch.assignee)) {
        throw contractError("assign 必须带非空 assignee");
      }
      if (patch.assignee !== undefined) item.assignee = nonEmptyText(patch.assignee) ? patch.assignee.trim() : patch.assignee;
      if (patch.cwd !== undefined && !item.cwd) item.cwd = normCwd(patch.cwd);
      if (patch.note) item.progress.push({ at: now(), note: String(patch.note) });
      const ts = now();
      if (patch.status === "done") {
        if (!nonEmptyText(item.cwd)) {
          throw contractError("done 必须有 cwd；请从 exec scope 提供，拿不到就 blocked 并登记 help");
        }
      const checked = normalizeDoneResult(patch.result, { cwd: item.cwd, at: ts, prehashedEvidence: opts.prehashedEvidence });
        item.result = checked.result;
        item.verification = checked.verification;
        item.acceptance = null;
      } else if (patch.status === "failed") {
        if (patch.result !== undefined) throw contractError("failed 必须写 reason，不得写 result");
        if (!nonEmptyText(patch.reason)) throw contractError("failed 必须提供非空 reason");
        item.reason = patch.reason.trim();
        item.result = null;
      } else if (patch.status === "cancelled") {
        // 人工结束不是完成，也不是失败：保留原因和进度，但清掉完成态证据，
        // 避免界面把旧的 result/verification 当成有效交付。
        if (patch.result !== undefined) throw contractError("cancelled 必须写 reason，不得写 result");
        item.reason = nonEmptyText(patch.reason) ? patch.reason.trim() : "用户手动结束";
        item.result = null;
        item.acceptance = null;
        delete item.verification;
        item.endedAt = ts;
        item.endedBy = nonEmptyText(patch.endedBy) ? patch.endedBy.trim() : "local-user";
        if (nonEmptyText(patch.endCommandId)) item.endCommandId = patch.endCommandId.trim();
      } else if (patch.result !== undefined) {
        throw contractError("只有 done 才能写 result");
      }
      item.updatedAt = ts;
      item.revision = (item.revision ?? 0) + 1;
      write("workitems.json", db);
      appendEventUnlocked(stateDir, {
        actor: evActor(item),
        activity: patch.status ? `workitem.${patch.status}` : "workitem.update",
        target: item.id, before, after: item,
      });
      // blocked = 待人信号：自动登记 attention（透传 sessionId 与 cwd，避免无归属孤儿项）
      if (enteredBlocked) {
        api.addAttention({
          kind: "help",
          workitemId: item.id,
          sessionId: item.sessionId,
          cwd: item.cwd,
          question: String(patch.blockedReason || item.detail || item.title),
          source: { type: "session", id: item.sessionId, title: item.title },
        });
      }
      return item;
    });
  }

  /**
   * 人工结束是宿主命令的独立通路：不经过模型工具、不要求 revision，
   * 但只能影响非终态工单。对已是终态的工单保持幂等，交由命令层重新发布
   * 当前快照，以便修复可能滞后的会话投影。
   */
  function endWorkitem(id, opts = {}) {
    return withStateLock(() => {
      const db = loadWI();
      const item = db.items.find((i) => i.id === id);
      if (!item) throw new Error(`superagent-mode: 工单不存在 ${id}`);
      if (TERMINAL_WI_STATUSES.has(item.status)) {
        return { item, changed: false };
      }
      const updated = transitionWorkitem(id, {
        status: "cancelled",
        reason: opts.reason,
        endedBy: opts.endedBy,
        endCommandId: opts.commandId,
      }, { expectedRevision: item.revision });
      return { item: updated, changed: true };
    });
  }

  const listWorkitems = ({ status } = {}) => {
    const all = loadWI().items;
    const items = all;
    const filtered = status ? items.filter((i) => i.status === status) : items;
    const views = filtered.map(workitemView);
    // quality 是整个账本的缺口度量；status 过滤只筛返回条目，不改变分母。
    views.quality = workitemQuality(all);
    return views;
  };
  const getWorkitem = (id) => {
    const item = loadWI().items.find((i) => i.id === id) ?? findArchivedWorkitem(id);
    return workitemView(item);
  };

  /** 有界终态归档：绝不归档任何未结 WI/AT；终态保留 24h 内回执以及（≤keepRecentTerminals 且 ≤maxAgeDays）条目，其余按月迁入 archive/，seq 单调不断号。 */
  function archiveTerminals(opts = {}) {
    return withStateLock(() => {
    const maxAgeDays = Number.isFinite(Number(opts.maxAgeDays))
      ? Math.max(0, Number(opts.maxAgeDays))
      : DEFAULT_ARCHIVE_POLICY.maxAgeDays;
    const keepRecent = Number.isFinite(Number(opts.keepRecentTerminals))
      ? Math.max(0, Math.round(Number(opts.keepRecentTerminals)))
      : DEFAULT_ARCHIVE_POLICY.keepRecentTerminals;
    const nowMs = Number.isFinite(Number(opts.nowMs)) ? Number(opts.nowMs) : Date.now();
    const maxAgeMs = maxAgeDays * DAY_MS;

    const splitItems = (items, isTerminal, tsOf) => {
      const active = [];
      const terminals = [];
      for (const it of items || []) {
        if (isTerminal(it)) terminals.push(it);
        else active.push(it);
      }
      terminals.sort((a, b) => parseIsoMs(tsOf(b)) - parseIsoMs(tsOf(a)));
      const keepTerm = [];
      const moveTerm = [];
      for (let i = 0; i < terminals.length; i++) {
        const it = terminals[i];
        const ageMs = Math.max(0, nowMs - parseIsoMs(tsOf(it)));
        const within24h = ageMs < DAY_MS;
        const withinRecentWindow = i < keepRecent && (maxAgeMs === 0 ? false : ageMs <= maxAgeMs);
        if (within24h || withinRecentWindow) keepTerm.push(it);
        else moveTerm.push(it);
      }
      // 维持原创建顺序便于阅读
      const kept = [...active, ...keepTerm].sort((a, b) =>
        parseIsoMs(a.createdAt || a.updatedAt) - parseIsoMs(b.createdAt || b.updatedAt)
      );
      return { kept, archived: moveTerm };
    };

    const wiDb = loadWI();
    const wiSplit = splitItems(wiDb.items, (i) => TERMINAL_WI_STATUSES.has(i.status), (i) => i.updatedAt || i.createdAt);
    let wiFiles = [];
    if (wiSplit.archived.length) {
      wiFiles = appendToArchive("workitems", wiSplit.archived);
      write("workitems.json", { seq: wiDb.seq, items: wiSplit.kept });
      for (const it of wiSplit.archived) {
        appendEventUnlocked(stateDir, {
          actor: evActor(it), activity: "workitem.archive", target: it.id,
          before: it, after: { archived: true },
        });
      }
    }

    const atDb = loadAT();
    const atSplit = splitItems(atDb.items, (a) => a.resolvedAt !== null && a.resolvedAt !== undefined, (a) => a.resolvedAt || a.createdAt);
    let atFiles = [];
    if (atSplit.archived.length) {
      atFiles = appendToArchive("attention", atSplit.archived);
      write("attention.json", { seq: atDb.seq, items: atSplit.kept });
      for (const it of atSplit.archived) {
        appendEventUnlocked(stateDir, {
          actor: evActor(it), activity: "attention.archive", target: it.id,
          before: it, after: { archived: true },
        });
      }
    }

    return {
      archivedWorkitems: wiSplit.archived.length,
      keptWorkitems: wiSplit.kept.length,
      archivedAttention: atSplit.archived.length,
      keptAttention: atSplit.kept.length,
      archiveFiles: [...wiFiles, ...atFiles],
    };
    });
  }

  return {
    openWorkitem, transitionWorkitem, endWorkitem, listWorkitems, getWorkitem,
    recordAcceptance, setAcceptance, recheckAcceptance, voidAcceptance,
    createReworkWorkitem, markReworkDelivered, archiveTerminals,
  };
}
