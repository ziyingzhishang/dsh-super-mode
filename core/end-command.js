/**
 * Host-human manual end command.
 *
 * Like human acceptance, this is a direct host path with no model-tool round
 * trip. It records a terminal `cancelled` state without requiring a revision:
 * the person ending a stuck or unwanted work item must not depend on the
 * agent's last known revision being current.
 */

export const END_COMMAND = "sam-end";

const COPY = {
  zh: {
    description: "人工结束工单（不走模型工具）：<工单 id> [原因]",
    hint: "WI-42 这项不再继续，手动结束",
    usage: "用法：/sam-end <工单 id> [原因]（原因选填）",
    commandId: "宿主没有提供 commandId，结束操作没有记录。",
    defaultReason: "用户手动结束",
    recorded: "已手动结束 {id}（修订 {revision}）。原因：{reason}。命令 {commandId}。",
    notRefreshed: "已手动结束 {id}（修订 {revision}），但当前会话投影未刷新（{reason}）。结束已落账；重载不会补写这条投影。",
    alreadyEnded: "工单 {id} 已是终态 {status}，无需重复结束；当前命令 {commandId}。",
    alreadyEndedNotRefreshed: "工单 {id} 已是终态 {status}；当前会话投影未刷新（{reason}）。",
    unknownReason: "未知原因",
  },
  en: {
    description: "Human manual end (no model-tool round trip): <workitem id> [reason]",
    hint: "WI-42 no longer needed; end it manually",
    usage: "Usage: /sam-end <workitem id> [reason] (reason optional)",
    commandId: "The host did not provide a commandId; the end action was not recorded.",
    defaultReason: "Ended manually by the user",
    recorded: "Manually ended {id} at revision {revision}. Reason: {reason}. Command {commandId}.",
    notRefreshed: "Manually ended {id} at revision {revision}, but this session projection was not refreshed ({reason}). The end is saved; reloading will not backfill this projection.",
    alreadyEnded: "Work item {id} is already terminal ({status}); nothing to end again. Command {commandId}.",
    alreadyEndedNotRefreshed: "Work item {id} is already terminal ({status}), and this session projection was not refreshed ({reason}).",
    unknownReason: "unknown reason",
  },
};

function copyFor(locale) {
  return locale === "en" ? COPY.en : COPY.zh;
}

function fill(template, values) {
  return template.replace(/\{(\w+)\}/g, (_, key) => String(values[key] ?? ""));
}

/** Parse `/sam-end` input: the id is one token, the optional reason is the remainder. */
export function parseEndInput(rawInput) {
  const text = typeof rawInput === "string" ? rawInput.trim() : "";
  const match = /^(\S+)(?:\s+([\s\S]+))?$/.exec(text);
  if (!match) {
    throw new TypeError("需要 <工单 id> [原因]；原因选填。");
  }
  return { id: match[1], reason: (match[2] ?? "").trim() };
}

/** Build the argument text sent after `/sam-end` by the dock. */
export function formatEndInput(request) {
  if (!request || typeof request !== "object") throw new TypeError("缺少结束参数。");
  const id = typeof request.id === "string" ? request.id.trim() : "";
  if (!id || /\s/.test(id)) {
    throw new TypeError("工单 id 不能为空，也不能含空白。");
  }
  const reason = String(request.reason ?? "").trim();
  const body = `${id}${reason ? ` ${reason}` : ""}`;
  const normalized = parseEndInput(body);
  return `${normalized.id}${normalized.reason ? ` ${normalized.reason}` : ""}`;
}

/**
 * Build the command registered on the agent's scoped commands service.
 * `publishItem` refreshes the owner session's work-item projection; the
 * ledger write remains authoritative even when that optional refresh fails.
 */
export function createEndCommand(store, options = {}) {
  if (!store || typeof store.endWorkitem !== "function") {
    throw new TypeError("createEndCommand requires a work-item store");
  }
  const t = copyFor(options.locale);
  const publishItem = typeof options.publishItem === "function" ? options.publishItem : null;

  return {
    name: END_COMMAND,
    definitionId: "superagent-mode.human-end",
    description: t.description,
    input: { hint: t.hint },
    async handler(invocation) {
      let request;
      try {
        request = parseEndInput(invocation?.rawInput);
      } catch (error) {
        return { kind: "error", text: t.usage + " — " + String(error?.message ?? error) };
      }
      const commandId = typeof invocation?.commandId === "string" ? invocation.commandId.trim() : "";
      if (!commandId) return { kind: "error", text: t.commandId };

      let outcome;
      try {
        outcome = store.endWorkitem(request.id, {
          reason: request.reason || t.defaultReason,
          endedBy: "local-user",
          commandId,
        });
      } catch (error) {
        return { kind: "error", text: String(error?.message ?? error) };
      }

      const updated = outcome.item;
      let publication = null;
      if (publishItem) {
        try {
          publication = await publishItem(updated);
        } catch (error) {
          publication = { ok: false, code: "failed", error: String(error?.message ?? error) };
        }
      }
      const published = publication?.ok === true;
      const reason = publication?.code ?? publication?.error ?? t.unknownReason;
      const values = {
        id: updated.id,
        revision: updated.revision,
        reason: updated.reason,
        status: updated.status,
        commandId,
      };
      if (outcome.changed) {
        return {
          kind: "success",
          text: published
            ? fill(t.recorded, values)
            : fill(t.notRefreshed, { ...values, reason }),
        };
      }
      return {
        kind: "success",
        text: published ? fill(t.alreadyEnded, values) : fill(t.alreadyEndedNotRefreshed, { ...values, reason }),
      };
    },
  };
}
