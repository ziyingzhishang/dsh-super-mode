/** 模式核心工具：rules_check / workitem / attention / mode_status。buildTools 纯逻辑，registerTools 薄壳。 */
import { checkRules } from "../lib/rules.js";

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

/** 关注摘要一行（mode_status 与 attention list 共用）。 */
function attentionHead(a) {
  return `关注 ${a?.unresolved ?? 0} 条：活跃 ${a?.active ?? 0} / 老化 ${a?.stale ?? 0}（最老 ${a?.oldestDays ?? 0} 天）`;
}

export function buildTools(store) {
  return {
    rules_check: {
      name: "rules_check",
      description: "准入判定（主动行动前必查）：requested=true 为明确请求直接放行；否则按书面规则匹配（用户 rules.json 优先，缺失时回退内置最小只读规则库）——命中返回 record-only（只记录待批），未命中或规则库损坏返回 deny（fail-closed，不动）。",
      parameters: {
        type: "object",
        additionalProperties: false,
        required: ["intent"],
        properties: {
          intent: { type: "string", description: "打算做的工作描述，用于规则关键词匹配。" },
          requested: { type: "boolean", description: "是否有人明确请求该工作（明确指派）。" },
        },
      },
      output: {
        schema: {
          type: "object",
          properties: {
            ok: { type: "boolean" },
            mode: { type: "string", enum: ["explicit", "record-only", "deny"] },
            admitted: { type: "boolean" },
            rule: { type: "string" },
            source: { type: "string" },
            reason: { type: "string" },
            error: { type: "string" },
          },
        },
        render: (_args, value) => [{
          type: "text",
          text: value?.ok
            ? `mode=${value.mode} admitted=${value.admitted} rule=${value.rule ?? "-"} source=${value.source ?? "-"} reason=${value.reason}`
            : `error: ${value?.error ?? "unknown"}`,
        }],
      },
      execute: async (args) => {
        try {
          return { ok: true, ...checkRules(store, args) };
        } catch (e) {
          return { ok: false, error: String(e.message || e) };
        }
      },
    },

    workitem: {
      name: "workitem",
      description: "工单记账（派工-执行闭环）：open 开单（记录请求与授权依据）/ assign 派工 / progress 记进度（与进度播报同步）/ done 回执 / fail 诚实报失败 / list 查询。状态机 open→assigned→working→done|failed，终态不可回退。每次状态迁移必须带 expectedRevision（该工单当前 revision，先从返回值或 list 获取）；不匹配会被拒绝，避免覆盖另一会话的写入。",
      parameters: {
        type: "object",
        additionalProperties: false,
        required: ["action"],
        properties: {
          action: { type: "string", enum: ["open", "assign", "progress", "done", "fail", "list"] },
          id: { type: "string", description: "工单号 WI-n（assign/progress/done/fail 必填）。" },
          title: { type: "string", description: "工单标题（open 必填）。" },
          request: { type: "string", description: "原始请求内容（open 填写）。" },
          authorization: { type: "string", description: "授权依据：explicit 或规则号（open 填写）。" },
          sessionId: { type: "string", description: "关联会话 ID（缺省自动取调用会话或关联工单 sessionId）。" },
          cwd: { type: "string", description: "关联工作区绝对路径（缺省自动取调用会话 cwd，供项目域隔离）。" },
          status: { type: "string", enum: ["open", "assigned", "working", "blocked", "done", "failed"], description: "按状态过滤（list 可选）。" },
          assignee: { type: "string", description: "执行者（assign 填写）。" },
          note: { type: "string", description: "进度记录：做了什么→接下来做什么（progress 填写）。" },
          result: { type: "string", description: "结果位置与说明（done 填写）。" },
          reason: { type: "string", description: "失败原因（fail 填写）。" },
          expectedRevision: { type: "integer", minimum: 0, description: "状态迁移必填：该工单当前 revision。不匹配时拒绝，不改数据。" },
        },
      },
      output: {
        schema: {
          type: "object",
          properties: {
            ok: { type: "boolean" },
            item: { type: "object" },
            items: { type: "array", items: { type: "object" } },
            error: { type: "string" },
          },
        },
        render: (_args, value) => [{
          type: "text",
          text: value?.ok
            ? JSON.stringify(value.item ?? value.items ?? null)
            : `error: ${value?.error ?? "unknown"}`,
        }],
      },
      execute: async (args, exec) => {
        try {
          const transition = (patch) => {
            if (!Number.isInteger(args.expectedRevision) || args.expectedRevision < 0) {
              throw new Error("workitem 状态迁移必须带 expectedRevision（当前 revision；用 list 查询）");
            }
            return store.transitionWorkitem(args.id, patch, { expectedRevision: args.expectedRevision });
          };
          switch (args.action) {
            case "open": {
              const scope = extractExecScope(args, exec);
              return { ok: true, item: store.openWorkitem({
                title: args.title, request: args.request, authorization: args.authorization ?? "explicit",
                sessionId: scope.sessionId, cwd: scope.cwd,
              }) };
            }
            case "assign":
              return { ok: true, item: transition({ status: "assigned", assignee: args.assignee }) };
            case "progress":
              return { ok: true, item: transition({ status: "working", note: args.note }) };
            case "done":
              return { ok: true, item: transition({ status: "done", result: args.result ?? null }) };
            case "fail":
              return { ok: true, item: transition({ status: "failed", result: args.reason ?? "失败" }) };
            case "list":
              return { ok: true, items: store.listWorkitems(args.status ? { status: args.status } : {}) };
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
      description: "人的关注项登记/销账：需要人行动的时刻（decision 待决策 / review 待审阅 / help 求助 / approval 待批准）登记一条，解决后立即 clear 销账，clear 可带 outcome/note/sessionRef 留回执。默认列表返回全部未销账项（>72h 仍标 aging 且不会自动归档），文本里先给摘要一行再给条目。",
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
          outcome: { type: "string", description: "clear 时的销账回执动作（可选，如 decided / verified / approved）。" },
          note: { type: "string", description: "clear 时的销账回执说明（可选）。" },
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
            return [{ type: "text", text: `${attentionHead(value.summary)}\n${JSON.stringify(value.items)}` }];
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
                  action: args.outcome,
                  note: args.note,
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
              return { ok: false, error: `未知 action ${args.action}` };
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
          text: value?.ok ? renderSnapshot(value.snapshot) : `error: ${value?.error ?? "unknown"}`,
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
}

export function registerTools(ctx, store) {
  const tools = buildTools(store);
  const disposers = Object.values(tools).map((t) => ctx.tools.register(t));
  return () => disposers.forEach((d) => { try { d(); } catch {} });
}

/** 一屏摘要文本：计数 + 焦点行（≤ maxVisible），绝不 dump 全量数组。 */
export function renderSnapshot(snap) {
  const w = snap?.workitems ?? {};
  const a = snap?.attention ?? {};
  const r = snap?.rules ?? {};
  const lines = [];
  lines.push(`模式健康度 · ${String(snap?.generatedAt ?? "").slice(0, 16).replace("T", " ")}`);
  lines.push(`工单 ${w.total ?? 0}：进行中 ${w.inFlight ?? 0} / 待开工 ${w.open ?? 0} / 阻塞 ${w.blocked ?? 0} / 已终态 ${w.terminal ?? 0}`);
  lines.push(attentionHead(a));
  lines.push(`规则 ${r.state ?? "?"}：${r.count ?? 0} 条${r.source ? `（${r.source}）` : ""}`);
  const ev = snap?.events ?? {};
  lines.push(ev.state === "ok"
    ? `事件链 verify ok：${ev.total ?? 0} 条（末 seq ${ev.lastSeq ?? 0}）`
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
