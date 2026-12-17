/** 模式核心工具：rules_check / workitem / attention / mode_status。buildTools 纯逻辑，registerTools 薄壳。 */
import { checkRules } from "../lib/rules.js";
import { attentionHead, DEFAULT_LOCALE, localizeToolDescriptions, normalizeLocale } from "./i18n.js";
import { prehashFileEvidence } from "../lib/store.js";

function extractExecScope(args, exec) {
  const sessionId = args?.sessionId
    ?? exec?.agent?.session?.id
    ?? exec?.agent?.id
    ?? exec?.session?.id
    ?? null;
  const cwd = args?.cwd
    ?? exec?.agent?.session?.header?.cwd
    ?? exec?.agent?.session?.cwd
    ?? exec?.agent?.cwd
    ?? exec?.session?.header?.cwd
    ?? exec?.cwd
    ?? null;
  return { sessionId, cwd };
}

export function buildTools(store, options = {}) {
  const locale = normalizeLocale(typeof options === "string" ? options : options.locale) ?? DEFAULT_LOCALE;
  const tools = {
    rules_check: {
      name: "rules_check",
      description: "准入建议（advisory，非门禁，不拦截宿主写入）：主动行动前查规则。requested=true 只在附 quote 原文时作 explicit 自证（verified 恒 false），无 quote 返回 needs_human；规则命中仅 record-only 待人批准，未命中/损坏 deny。每次判定写一条本地决策记录并回传 decisionId 供 rule 授权引用；它不证明用户已批准。",
      parameters: {
        type: "object",
        additionalProperties: false,
        required: ["intent"],
        properties: {
          intent: { type: "string", description: "打算做的工作描述，用于规则关键词匹配。" },
          requested: { type: "boolean", description: "agent 自报是否有人明确请求；不代表 host 已核验。" },
          quote: { type: "string", description: "用户明确请求的原话片段（不能是转述）。" },
          ref: {
            type: "object",
            properties: {
              sessionId: { type: "string" },
              messageId: { type: "string" },
            },
            description: "可选消息引用；有宿主 messageId 就填，没有不要编造。",
          },
        },
      },
      output: {
        schema: {
          type: "object",
          properties: {
            ok: { type: "boolean" },
            mode: { type: "string", enum: ["explicit", "record-only", "needs_human", "deny"] },
            admitted: { type: "boolean" },
            enforced: { type: "boolean" },
            verified: { type: "boolean" },
            selfReported: { type: "boolean" },
            decisionId: { type: "string" },
            decisionRecorded: { type: "boolean" },
            decisionError: { type: "string" },
            rulesVersion: { type: "string" },
            rule: { type: "string" },
            ruleId: { type: "string" },
            source: { type: "string" },
            reason: { type: "string" },
            error: { type: "string" },
          },
        },
        render: (_args, value) => [{
          type: "text",
          text: value?.ok
            ? JSON.stringify(value)
            : `error: ${value?.error ?? "unknown"}`,
        }],
      },
      execute: async (args, exec) => {
        try {
          const { sessionId, cwd } = extractExecScope(args, exec);
          return { ok: true, ...checkRules(store, { ...args, actor: { sessionId, cwd } }) };
        } catch (e) {
          return { ok: false, error: String(e.message || e) };
        }
      },
    },

    workitem: {
      name: "workitem",
      description: "工单记账（派工-执行闭环）：open 开单（记录请求与授权依据）/ assign 派工（必须带 assignee）/ progress 记进度（与进度播报同步）/ done 提交结构化回执（summary+至少一个 artifact/check/reference；必须能从 exec 获得 cwd）/ fail 诚实报失败（必须带 reason，不写 result）/ list 查询。done 只代表待验收（unverified），不是 accepted；验收走独立通路。状态机 open→assigned→working→done|failed，终态不可回退。每次状态迁移必须带 expectedRevision（该工单当前 revision，先从返回值或 list 获取）。",
      parameters: {
        type: "object",
        additionalProperties: false,
        required: ["action"],
        properties: {
          action: { type: "string", enum: ["open", "assign", "progress", "done", "fail", "list"] },
          id: { type: "string", description: "工单号 WI-n（assign/progress/done/fail 必填）。" },
          title: { type: "string", description: "工单标题（open 必填）。" },
          request: { type: "string", description: "原始请求内容（open 填写）。" },
          authorization: {
            type: "object",
            description: "open 必填。授权是 agent 自证、verified 恒 false：explicit 需 quote 原文；rule 需 rules_check 返回的 ruleId/rulesVersion/decisionId。",
            required: ["basis"],
            properties: {
              basis: { type: "string", enum: ["explicit", "rule"] },
              quote: { type: "string", description: "explicit 必填：用户原话片段（不能是转述）。" },
              ref: {
                type: "object",
                properties: {
                  sessionId: { type: "string" },
                  messageId: { type: "string" },
                },
              },
              ruleId: { type: "string", description: "rule 必填。" },
              rulesVersion: { type: "string", description: "rule 必填（rules_check 返回）。" },
              decisionId: { type: "string", description: "rule 必填（rules_check 返回的 RD-n）。" },
            },
          },
          sessionId: { type: "string", description: "关联会话 ID（缺省自动取调用会话或关联工单 sessionId）。" },
          cwd: { type: "string", description: "关联工作区绝对路径（缺省自动取调用会话 cwd）；done 必须有 cwd，拿不到就 blocked 并登记 help，不要编造。" },
          status: { type: "string", enum: ["open", "assigned", "working", "blocked", "done", "failed", "cancelled"], description: "按状态过滤（list 可选）。" },
          assignee: { type: "string", description: "执行者（assign 填写）。" },
          note: { type: "string", description: "进度记录：做了什么→接下来做什么（progress 填写）。" },
          result: {
            type: "object",
            description: "done 必填：{summary, artifacts[], checks[], limitations[], references[]}；summary 非空且至少有一个 artifact/check/reference。",
            required: ["summary"],
            properties: {
              summary: { type: "string" },
              artifacts: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    path: { type: "string" },
                    url: { type: "string" },
                    ref: { type: "string" },
                    command: { type: "string" },
                    kind: { type: "string", enum: ["file", "url", "commit", "command"] },
                    sha256: { type: "string" },
                  },
                },
              },
              checks: {
                type: "array",
                items: {
                  type: "object",
                  required: ["command", "exitCode"],
                  properties: {
                    command: { type: "string" },
                    exitCode: { type: "integer" },
                    evidence: { type: "string" },
                  },
                },
              },
              references: { type: "array", items: { type: "string" } },
              limitations: { type: "array", items: { type: "string" } },
            },
          },
          reason: { type: "string", description: "失败原因（fail 必填；写入 reason 字段，不写入 result）。" },
          expectedRevision: { type: "integer", minimum: 0, description: "状态迁移必填：该工单当前 revision。不匹配时拒绝，不改数据。" },
          autoAccept: {
            type: "object", additionalProperties: false, required: ["policyId"],
            description: "实验性影子自动验收绑定（open 可选）：只接受 {policyId}，由宿主校验策略、记录基线 HEAD 并在 done 后异步影子复核；Phase 1 永不写 acceptance，也不改变 done 状态。",
            properties: { policyId: { type: "string", description: "stateDir/auto-accept.json 中启用的策略 id。" } },
          },
        },
      },
      output: {
        schema: {
          type: "object",
          properties: {
            ok: { type: "boolean" },
            item: { type: "object" },
            items: { type: "array", items: { type: "object" } },
            quality: { type: "object" },
            error: { type: "string" },
          },
        },
        render: (_args, value) => [{
          type: "text",
          text: value?.ok
            ? (value.quality
              ? `${JSON.stringify(value.items ?? [])}\nquality=${JSON.stringify(value.quality)}`
              : JSON.stringify(value.item ?? value.items ?? null))
            : `error: ${value?.error ?? "unknown"}`,
        }],
      },
      execute: async (args, exec) => {
        try {
          const transition = (patch, extraOpts = {}) => {
            if (!Number.isInteger(args.expectedRevision) || args.expectedRevision < 0) {
              throw new Error("workitem 状态迁移必须带 expectedRevision（当前 revision；用 list 查询）");
            }
            return store.transitionWorkitem(args.id, patch, { expectedRevision: args.expectedRevision, ...extraOpts });
          };
          switch (args.action) {
            case "open": {
              const scope = extractExecScope(args, exec);
              let autoAccept;
              if (args.autoAccept !== undefined) {
                const coordinator = options.autoAcceptCoordinator;
                if (!coordinator) throw new Error("本宿主未启用 autoAccept 影子复核");
                const prepared = coordinator.prepareOpen(args.autoAccept, exec);
                if (!prepared?.ok) throw new Error(prepared?.error ?? "autoAccept 绑定失败");
                autoAccept = prepared.binding;
              }
              return { ok: true, item: store.openWorkitem({
                title: args.title, request: args.request, authorization: args.authorization,
                sessionId: scope.sessionId, cwd: scope.cwd, autoAccept,
              }) };
            }
            case "assign":
              return { ok: true, item: transition({ status: "assigned", assignee: args.assignee }) };
            case "progress":
              return { ok: true, item: transition({ status: "working", note: args.note }) };
            case "done": {
              const scope = extractExecScope(args, exec);
              const wi = store.getWorkitem(args.id);
              // S-27：锁外异步有界预哈希 file 证据，锁内只比较不读文件（不阻塞事件循环）
              const prehashedEvidence = await prehashFileEvidence(args.result?.artifacts, { cwd: wi?.cwd ?? scope.cwd });
              const item = transition({ status: "done", result: args.result, cwd: scope.cwd }, { prehashedEvidence });
              // Shadow review is deliberately fire-and-forget and never changes a
              // done/failed result. Journal/host failures are isolated from the tool.
              if (item?.autoAccept && options.autoAcceptCoordinator) {
                try { options.autoAcceptCoordinator.onDone(item, { exec }); }
                catch (error) { console.warn("superagent-mode: autoAccept shadow handoff failed: %s", String(error?.message ?? error)); }
              }
              return { ok: true, item };
            }
            case "fail":
              return { ok: true, item: transition({ status: "failed", reason: args.reason }) };
            case "list": {
              const found = store.listWorkitems(args.status ? { status: args.status } : {});
              // 数组上的 quality 是 store API 的附带属性；宿主工具参数必须是无损 JSON，
              // 不能把带非索引属性的数组直接交回宿主（JSON 往返会丢它）。
              return { ok: true, items: [...found], quality: found.quality };
            }
            default:
              return { ok: false, error: `未知 action ${args.action}` };
          }
        } catch (e) {
          return { ok: false, error: String(e.message || e) };
        }
      },
    },

    attention: {
      name: "attention",
      description: "人的关注项登记/销账：需要人行动的时刻（decision 待决策 / review 待审阅 / help 求助 / approval 待批准）登记一条，解决后立即 clear 销账。clear 必须有 outcome/note/by，并建议 source/quote；回执由 agent 记录（recorded_by_agent），不宣称用户确认。默认列表返回全部未销账项（>72h 仍标 aging 且不会自动归档），文本里先给摘要一行再给条目。",
      parameters: {
        type: "object",
        additionalProperties: false,
        required: ["action"],
        properties: {
          action: { type: "string", enum: ["add", "clear", "list"] },
          id: { type: "string", description: "关注项 AT-n（clear 必填）。" },
          kind: { type: "string", enum: ["decision", "review", "help", "approval"], description: "类型（add 必填）。" },
          workitemId: { type: "string", description: "关联工单号（可选）。" },
          sessionId: { type: "string", description: "关联会话 ID（缺省自动取调用会话或关联工单 sessionId）。" },
          cwd: { type: "string", description: "关联工作区绝对路径（缺省自动取调用会话或关联工单 cwd）。" },
          question: { type: "string", description: "需要人做什么（add 必填）。" },
          includeStale: { type: "boolean", description: "list 时可显式传 false 筛掉 >72h 老化项；默认 true，全部未销账项都可见。" },
          outcome: { type: "string", enum: ["decided", "approved", "rejected", "verified", "answered", "obsolete"], description: "clear 必填：销账结论枚举。" },
          note: { type: "string", description: "clear 必填：具体依据说明。" },
          by: { type: "string", description: "clear 必填：谁作出决定或给出信息的主体（如 user / lead）。" },
          source: { type: "string", enum: ["agent-report", "user-message", "host-confirm"], description: "clear 回执来源；缺省 agent-report。" },
          quote: { type: "string", description: "用户消息原文或宿主确认内容的引用；user-message / host-confirm 必须提供。" },
          at: { type: "string", description: "clear 回执时间（ISO 字符串）；缺省自动取当前时间。" },
          sessionRef: { type: "string", description: "clear 时可选的关联会话引用。" },
        },
      },
      output: {
        schema: {
          type: "object",
          properties: {
            ok: { type: "boolean" },
            item: { type: "object" },
            items: { type: "array", items: { type: "object" } },
            summary: { type: "object" },
            error: { type: "string" },
          },
        },
        render: (_args, value) => {
          if (!value?.ok) return [{ type: "text", text: `error: ${value?.error ?? "unknown"}` }];
          if (Array.isArray(value.items)) {
            return [{ type: "text", text: `${attentionHead(value.summary, locale)}\n${JSON.stringify(value.items)}` }];
          }
          return [{ type: "text", text: JSON.stringify(value.item ?? null) }];
        },
      },
      execute: async (args, exec) => {
        try {
          switch (args.action) {
            case "add": {
              const scope = extractExecScope(args, exec);
              return { ok: true, item: store.addAttention({
                kind: args.kind, workitemId: args.workitemId, question: args.question,
                sessionId: scope.sessionId, cwd: scope.cwd,
              }) };
            }
            case "clear":
              return {
                ok: true,
                item: store.clearAttention(args.id, {
                  outcome: args.outcome,
                  note: args.note,
                  by: args.by,
                  source: args.source,
                  quote: args.quote,
                  at: args.at,
                  sessionRef: args.sessionRef,
                }),
              };
            case "list":
              return {
                ok: true,
                items: store.listAttention({ includeStale: args.includeStale !== false }),
                summary: store.attentionSummary(),
              };
            default:
              return { ok: false, error: locale === "en" ? `Unknown action ${args.action}` : `未知 action ${args.action}` };
          }
        } catch (e) {
          return { ok: false, error: String(e.message || e) };
        }
      },
    },

    mode_status: {
      name: "mode_status",
      description: "模式健康度摘要（一屏）：工单计数与焦点、未销账关注项（活跃/老化/最老）、规则库状态。收尾对账用。",
      parameters: { type: "object", additionalProperties: false, properties: {} },
      output: {
        schema: {
          type: "object",
          properties: {
            ok: { type: "boolean" },
            snapshot: { type: "object" },
            error: { type: "string" },
          },
        },
        render: (_args, value) => [{
          type: "text",
          text: value?.ok ? renderSnapshot(value.snapshot, locale) : `error: ${value?.error ?? "unknown"}`,
        }],
      },
      execute: async () => {
        try {
          return { ok: true, snapshot: store.snapshot() };
        } catch (e) {
          return { ok: false, error: String(e.message || e) };
        }
      },
    },
  };
  localizeToolDescriptions(tools, locale);

  // A work-item owner watches only its own session log. Tool results for a
  // worker live in the worker's log, so successful cross-session mutations are
  // also appended to the owning session as a self-owned projection event.
  if (typeof options.onProjectionItem === "function") {
    const execute = tools.workitem.execute;
    tools.workitem.execute = async (args, exec) => {
      const value = await execute(args, exec);
      if (!value?.ok) return value;
      const scope = extractExecScope(args, exec);
      const changed = Array.isArray(value.items)
        ? value.items
        : value.item ? [value.item] : [];
      for (const item of changed) {
        if (!item || item.sessionId === scope.sessionId) continue;
        try {
          const publication = options.onProjectionItem(item);
          if (publication && typeof publication.then === "function") {
            const result = await publication;
            if (result?.ok === false && result.code === "failed") {
              console.warn("superagent-mode: work-item projection owner append failed: %s", result.error);
            }
          }
        } catch (error) {
          console.warn("superagent-mode: work-item projection owner append failed: %s", String(error?.message ?? error));
        }
      }
      return value;
    };
  }
  return tools;
}

export function registerTools(ctx, store, options = {}) {
  const tools = buildTools(store, options);
  const disposers = Object.values(tools).map((t) => ctx.tools.register(t));
  return () => disposers.forEach((d) => { try { d(); } catch {} });
}

/** 兼容旧快照：没有 pendingReviewDone 时，用 unverifiedDone - legacyUnverifiedDone 推导。 */
function qualityCounts(q) {
  const n = (value) => Number.isFinite(value) ? Math.max(0, value) : 0;
  const legacy = n(q?.legacyUnverifiedDone);
  const pending = q && Number.isFinite(q.pendingReviewDone)
    ? n(q.pendingReviewDone)
    : Math.max(0, n(q?.unverifiedDone) - legacy);
  return {
    pending,
    legacy,
    accepted: n(q?.acceptedDone),
    rejected: n(q?.rejectedDone),
    stale: n(q?.staleAcceptanceDone),
  };
}

/** 一屏摘要文本：计数 + 焦点行（≤ maxVisible），绝不 dump 全量数组。 */
export function renderSnapshot(snap, locale = DEFAULT_LOCALE) {
  const w = snap?.workitems ?? {};
  const a = snap?.attention ?? {};
  const r = snap?.rules ?? {};
  const lines = [];
  if (normalizeLocale(locale) === "en") {
    lines.push(`Mode health · ${String(snap?.generatedAt ?? "").slice(0, 16).replace("T", " ")}`);
    lines.push(`Service: schema v${snap?.service?.schemaVersion ?? snap?.schemaVersion ?? "?"} · ${snap?.service?.paused || snap?.service?.readOnly ? "paused (read-only)" : "writable"} · stateDir=${snap?.service?.stateDir ?? "-"}`);
    for (const warning of snap?.service?.pathWarnings ?? []) lines.push(`Path warning: ${warning}`);
    lines.push(`Work items ${w.total ?? 0}: in flight ${w.inFlight ?? 0} / open ${w.open ?? 0} / blocked ${w.blocked ?? 0} / terminal ${w.terminal ?? 0}`);
    if (w.quality) {
      const q = w.quality;
      const c = qualityCounts(q);
      lines.push(`Quality: awaiting human review ${c.pending} · accepted ${c.accepted} · rejected ${c.rejected} · stale acceptance ${c.stale} · legacy not verifiable ${c.legacy} | cwd covered ${q.cwdCovered ?? 0}/${q.total ?? 0} · assignee covered ${q.assigneeCovered ?? 0}/${q.total ?? 0}`);
    }
    lines.push(attentionHead(a, locale));
    lines.push(`Rules ${r.state ?? "?"}: ${r.count ?? 0} rule${r.count === 1 ? "" : "s"}${r.source ? ` (${r.source})` : ""}`);
    const ev = snap?.events ?? {};
    lines.push(ev.state === "ok"
      ? `Event chain verify ok: ${ev.total ?? 0} record(s) (last seq ${ev.lastSeq ?? 0}) · state digest ${ev.integrity ?? "?"}`
      : ev.state === "broken"
        ? `Event chain verify fail: line ${ev.firstBadLine ?? "?"} is corrupt (writes rejected)`
        : "Event chain missing: no events yet (starts with the first write)");
    for (const i of w.focus ?? []) lines.push(`· ${i.id} [${i.status}] ${i.title}`);
    for (const i of a.visible ?? []) lines.push(`· ${i.id} [${i.kind}] ${i.question}`);
    if ((a.hidden?.count ?? 0) > 0) {
      lines.push(`· ${a.hidden.count} more not shown: ${(a.hidden.ids ?? []).join(", ")}`);
    }
    return lines.join("\n");
  }
  lines.push(`模式健康度 · ${String(snap?.generatedAt ?? "").slice(0, 16).replace("T", " ")}`);
  lines.push(`服务：schema v${snap?.service?.schemaVersion ?? snap?.schemaVersion ?? "?"} · ${snap?.service?.paused || snap?.service?.readOnly ? "paused（只读）" : "writable"} · stateDir=${snap?.service?.stateDir ?? "-"}`);
  for (const warning of snap?.service?.pathWarnings ?? []) lines.push(`路径警告：${warning}`);
  lines.push(`工单 ${w.total ?? 0}：进行中 ${w.inFlight ?? 0} / 待开工 ${w.open ?? 0} / 阻塞 ${w.blocked ?? 0} / 已终态 ${w.terminal ?? 0}`);
  if (w.quality) {
    const q = w.quality;
    const c = qualityCounts(q);
    lines.push(`质量：待人工验收 ${c.pending} · 验收通过 ${c.accepted} · 已退回 ${c.rejected} · 待复验 ${c.stale} · 旧记录不可验收 ${c.legacy} ｜ cwd 覆盖 ${q.cwdCovered ?? 0}/${q.total ?? 0} · assignee 覆盖 ${q.assigneeCovered ?? 0}/${q.total ?? 0}`);
  }
  lines.push(attentionHead(a));
  lines.push(`规则 ${r.state ?? "?"}：${r.count ?? 0} 条${r.source ? `（${r.source}）` : ""}`);
  const ev = snap?.events ?? {};
  lines.push(ev.state === "ok"
    ? `事件链 verify ok：${ev.total ?? 0} 条（末 seq ${ev.lastSeq ?? 0}） · 状态摘要 ${ev.integrity ?? "?"}`
    : ev.state === "broken"
      ? `事件链 verify fail：第 ${ev.firstBadLine ?? "?"} 行损坏（写入已拒绝）`
      : "事件链 missing：尚无事件（第一次写入时开始）");
  for (const i of w.focus ?? []) lines.push(`· ${i.id} [${i.status}] ${i.title}`);
  for (const i of a.visible ?? []) lines.push(`· ${i.id} [${i.kind}] ${i.question}`);
  if ((a.hidden?.count ?? 0) > 0) {
    lines.push(`· 还有 ${a.hidden.count} 条未展示：${(a.hidden.ids ?? []).join(", ")}`);
  }
  return lines.join("\n");
}
