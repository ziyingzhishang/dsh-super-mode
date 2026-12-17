/**
 * Host-human "ask the AI to apply the review comments" command.
 *
 * Rejecting an acceptance records the verdict only. This separate command is
 * the explicit trigger that creates one linked rework work item and wakes the
 * current session with the recorded comments. The store owns idempotency; this
 * layer owns validation, message delivery and the optional projection refresh.
 */

import { randomUUID } from "node:crypto";
import { REWORK_COMMAND, formatReworkInput, parseReworkInput, validateReworkPayload } from "../lib/command-contract.js";

export { REWORK_COMMAND, formatReworkInput, parseReworkInput, validateReworkPayload };

const COPY = {
  zh: {
    description: "按验收不通过的意见让 AI 返工：<工单 id>（新建关联返工单并通知当前会话）",
    hint: "WI-42",
    usage: "用法：/sam-rework <工单 id>",
    commandId: "宿主没有提供 commandId，返工请求没有记录。",
    noAgent: "无法投递返工消息：当前宿主没有提供会话投递接口，未创建返工单。",
    recorded: "已创建关联返工单 {reworkId}（原单 {id}），并把验收意见发给当前会话的 AI。命令 {commandId}。",
    recordedNotRefreshed: "已创建返工单 {reworkId} 并把验收意见发给 AI，但当前会话投影未刷新（{reason}）。账本与消息已生效。",
    already: "工单 {id} 的这次验收不通过已经发起过返工：{reworkId}；未重复创建，也未再通知 AI。命令 {commandId}。",
    alreadyNotRefreshed: "工单 {id} 的这次验收不通过已有返工单 {reworkId}；未重复创建或通知 AI，当前会话投影也未刷新（{reason}）。",
    redelivered: "返工单 {reworkId} 已存在；已重新把验收意见发给当前会话的 AI（未重复创建）。命令 {commandId}。",
    redeliveredNotRefreshed: "返工单 {reworkId} 已存在，已重新把验收意见发给 AI，但当前会话投影未刷新（{reason}）。",
    deliveryFailed: "返工单 {reworkId} 已创建，但向当前会话投递返工消息失败（{error}）。请重试 /sam-rework {id}；不会重复创建工单。",
    unknownReason: "未知原因",
    message(input) {
      return [
        "（用户已验收不通过，并要求按意见修改；这是由宿主 /sam-rework 触发的返工请求）",
        "",
        `原工单：${input.sourceId}《${input.sourceTitle}》`,
        `返工单：${input.reworkId}`,
        "",
        "用户验收意见：",
        input.note,
        "",
        `请按以上意见修改，并把本次修改结果交付到返工单 ${input.reworkId}：先 workitem get 读取要求，过程中用 workitem progress 记录进度，完成后用 workitem done 提交结构化结果与证据。`,
        `原工单 ${input.sourceId} 的验收记录保持不变，不要覆盖；不要把这次返工当成原单已验收通过。`,
      ].join("\n");
    },
  },
  en: {
    description: "Ask the AI to apply rejected-acceptance comments: <workitem id> (creates a linked rework item and notifies this session)",
    hint: "WI-42",
    usage: "Usage: /sam-rework <workitem id>",
    commandId: "The host did not provide a commandId; the rework request was not recorded.",
    noAgent: "Cannot deliver the rework message: this host exposes no session delivery seam. No rework item was created.",
    recorded: "Created linked rework item {reworkId} for {id} and sent the acceptance comments to this session's AI. Command {commandId}.",
    recordedNotRefreshed: "Created rework item {reworkId} and sent the comments to the AI, but this session projection was not refreshed ({reason}). The ledger and message are persisted.",
    already: "Rework was already requested for this rejection of {id}: {reworkId}; nothing was created or notified again. Command {commandId}.",
    alreadyNotRefreshed: "Rework {reworkId} already exists for this rejection of {id}; nothing was created or notified again, and this session projection was not refreshed ({reason}).",
    redelivered: "Rework item {reworkId} already existed; the comments were sent to this session's AI again without creating another item. Command {commandId}.",
    redeliveredNotRefreshed: "Rework item {reworkId} already existed and the comments were sent to the AI again, but this session projection was not refreshed ({reason}).",
    deliveryFailed: "Rework item {reworkId} was created, but delivering the message to this session failed ({error}). Retry /sam-rework {id}; no duplicate item will be created.",
    unknownReason: "unknown reason",
    message(input) {
      return [
        "(The user rejected acceptance and asked for changes; this rework request was triggered by the host /sam-rework command)",
        "",
        `Source work item: ${input.sourceId} (${input.sourceTitle})`,
        `Rework work item: ${input.reworkId}`,
        "",
        "User acceptance comments:",
        input.note,
        "",
        `Apply the comments above and deliver the result on rework item ${input.reworkId}: run workitem get first, record progress with workitem progress, and submit the structured result and evidence with workitem done.`,
        `Leave the acceptance record of source item ${input.sourceId} unchanged; this rework does not turn it into an accepted item.`,
      ].join("\n");
    },
  },
};

function copyFor(locale) {
  return locale === "en" ? COPY.en : COPY.zh;
}

function fill(template, values) {
  return template.replace(/\{(\w+)\}/g, (_, key) => String(values[key] ?? ""));
}

function nonEmpty(value) {
  return typeof value === "string" && value.trim().length > 0;
}

/** Build the plain user-role message the host will hand to the current session agent. */
export function buildReworkMessage(source, rework, locale = "zh") {
  const note = source && source.acceptance && typeof source.acceptance.note === "string"
    ? source.acceptance.note.trim()
    : (rework && rework.reworkOf && rework.reworkOf.note ? String(rework.reworkOf.note) : "");
  return copyFor(locale).message({
    sourceId: source.id,
    sourceTitle: source.title || source.id,
    reworkId: rework.id,
    note,
  });
}

/**
 * A message produced by the host command is an ordinary user-role turn input.
 * Build the minimal validated shape DSH accepts; avoid importing the host's
 * private LLM package so this plugin keeps its dependency-free install.
 */
export function createReworkUserMessage(text) {
  return {
    id: randomUUID(),
    role: "user",
    content: [{ type: "text", text }],
    source: { kind: "user" },
  };
}

export function createReworkCommand(store, options = {}) {
  if (!store || typeof store.createReworkWorkitem !== "function" || typeof store.markReworkDelivered !== "function") {
    throw new TypeError("createReworkCommand requires a work-item store");
  }
  const t = copyFor(options.locale);
  const publishItem = typeof options.publishItem === "function" ? options.publishItem : null;

  async function publish(items) {
    if (!publishItem) return { ok: false, code: "unavailable" };
    let outcome = { ok: true };
    for (const item of items) {
      try {
        const result = await publishItem(item);
        if (result?.ok !== true) outcome = result || { ok: false, code: "failed" };
      } catch (error) {
        outcome = { ok: false, code: "failed", error: String(error?.message ?? error) };
      }
    }
    return outcome;
  }

  return {
    name: REWORK_COMMAND,
    definitionId: "superagent-mode.human-rework",
    description: t.description,
    input: { hint: t.hint },
    async handler(invocation) {
      let request;
      try {
        request = parseReworkInput(invocation?.rawInput);
      } catch (error) {
        return { kind: "error", text: t.usage + " — " + String(error?.message ?? error) };
      }
      const commandId = typeof invocation?.commandId === "string" ? invocation.commandId.trim() : "";
      if (!commandId) return { kind: "error", text: t.commandId };

      const agent = invocation?.agent;
      const sessionId = agent && agent.session && nonEmpty(agent.session.id) ? agent.session.id : "";
      if (!sessionId || typeof agent.followup !== "function") return { kind: "error", text: t.noAgent };

      let outcome;
      try {
        outcome = store.createReworkWorkitem(request.id, { sessionId, commandId });
      } catch (error) {
        return { kind: "error", text: String(error?.message ?? error) };
      }

      let rework = outcome.item;
      const alreadyDelivered = !outcome.created && nonEmpty(rework.reworkOf && rework.reworkOf.deliveredAt);
      if (alreadyDelivered) {
        const publication = await publish([rework, outcome.source]);
        const values = { id: request.id, reworkId: rework.id, commandId };
        return {
          kind: "success",
          text: publication?.ok === true
            ? fill(t.already, values)
            : fill(t.alreadyNotRefreshed, { ...values, reason: publication?.code ?? publication?.error ?? t.unknownReason }),
        };
      }

      const text = buildReworkMessage(outcome.source, rework, options.locale === "en" ? "en" : "zh");
      try {
        agent.followup(createReworkUserMessage(text));
      } catch (error) {
        return { kind: "error", text: fill(t.deliveryFailed, { id: request.id, reworkId: rework.id, error: String(error?.message ?? error) }) };
      }

      try {
        const marked = store.markReworkDelivered(rework.id, { commandId });
        rework = marked.item;
      } catch (error) {
        // The message has already been delivered. A failed bookkeeping write must
        // not turn that into a second creation; retry would redeliver once more.
      }

      const publication = await publish([rework, outcome.source]);
      const values = { id: request.id, reworkId: rework.id, commandId };
      if (outcome.created) {
        return {
          kind: "success",
          text: publication?.ok === true
            ? fill(t.recorded, values)
            : fill(t.recordedNotRefreshed, { ...values, reason: publication?.code ?? publication?.error ?? t.unknownReason }),
        };
      }
      return {
        kind: "success",
        text: publication?.ok === true
          ? fill(t.redelivered, values)
          : fill(t.redeliveredNotRefreshed, { ...values, reason: publication?.code ?? publication?.error ?? t.unknownReason }),
      };
    },
  };
}
