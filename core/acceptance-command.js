/**
 * Host-human acceptance command.
 *
 * This path deliberately does not depend on a model tool round trip: the
 * slash command records the user's verdict directly, while the existing store
 * keeps its done/evidence/CAS checks authoritative.
 */

import { ACCEPTANCE_COMMAND, formatAcceptanceInput, parseAcceptanceInput } from "../lib/command-contract.js";

export { ACCEPTANCE_COMMAND, formatAcceptanceInput, parseAcceptanceInput };

const COPY = {
  zh: {
    description: "人工验收（不走模型工具）：<工单 id> <accepted|rejected> <revision> [备注]",
    hint: "WI-42 accepted 3 已核对宿主观察到的证据",
    usage: "用法：/sam-review <工单 id> <accepted|rejected> <revision> [备注]（备注选填）",
    commandId: "宿主没有提供 commandId，验收没有记录。",
    recorded: "已记录 {id} 的人工验收：{verdict}（修订 {revision}）。命令 {commandId}。",
    notRefreshed: "已记录 {id} 的人工验收，但当前会话投影未刷新（{reason}）。验收已落账；重载不会补写这条投影。",
    unknownReason: "未知原因",
  },
  en: {
    description: "Human acceptance (no model-tool round trip): <workitem id> <accepted|rejected> <revision> [note]",
    hint: "WI-42 accepted 3 checked the host-observed evidence",
    usage: "Usage: /sam-review <workitem id> <accepted|rejected> <revision> [note] (note optional)",
    commandId: "The host did not provide a commandId; acceptance was not recorded.",
    recorded: "Human acceptance recorded for {id}: {verdict} at revision {revision}. Command {commandId}.",
    notRefreshed: "Human acceptance recorded for {id}, but this session projection was not refreshed ({reason}). The verdict is saved; reloading will not backfill this projection.",
    unknownReason: "unknown reason",
  },
};

function copyFor(locale) {
  return locale === "en" ? COPY.en : COPY.zh;
}

function fill(template, values) {
  return template.replace(/\{(\w+)\}/g, (_, key) => String(values[key] ?? ""));
}

/**
 * Build the command definition registered on the agent's scoped commands
 * service. The UI reads the same record through the normal work-item
 * projection after `publishItem` refreshes the owner session.
 */
export function createAcceptanceCommand(store, options = {}) {
  if (!store || typeof store.recordAcceptance !== "function") {
    throw new TypeError("createAcceptanceCommand requires a work-item store");
  }
  const t = copyFor(options.locale);
  const publishItem = typeof options.publishItem === "function" ? options.publishItem : null;

  return {
    name: ACCEPTANCE_COMMAND,
    definitionId: "superagent-mode.human-acceptance",
    description: t.description,
    input: { hint: t.hint },
    async handler(invocation) {
      let review;
      try {
        review = parseAcceptanceInput(invocation?.rawInput);
      } catch (error) {
        return { kind: "error", text: fill(t.usage, {}) + " — " + String(error?.message ?? error) };
      }
      const commandId = typeof invocation?.commandId === "string" ? invocation.commandId.trim() : "";
      if (!commandId) return { kind: "error", text: t.commandId };

      let updated;
      try {
        updated = store.recordAcceptance(review.id, {
          verdict: review.verdict,
          byType: "user",
          by: "local-user",
          basedOnRevision: review.basedOnRevision,
          note: review.note,
          commandId,
        });
      } catch (error) {
        return { kind: "error", text: String(error?.message ?? error) };
      }

      let publication = null;
      if (publishItem) {
        try {
          publication = await publishItem(updated);
        } catch (error) {
          publication = { ok: false, code: "failed", error: String(error?.message ?? error) };
        }
      }
      if (publication?.ok === true) {
        const result = {
          kind: "success",
          text: fill(t.recorded, { id: review.id, verdict: review.verdict, revision: review.basedOnRevision, commandId }),
        };
        // The remote command result may carry the authoritative domain event
        // that owns the refreshed presentation. Forward the publication seq so
        // the dock can distinguish a verified in-place refresh from the
        // "recorded but projection not refreshed" warning path below.
        if (typeof publication.seq === "number" && Number.isFinite(publication.seq)) {
          result.sourceEventSeq = publication.seq;
        }
        return result;
      }
      const reason = publication?.code ?? publication?.error ?? t.unknownReason;
      return {
        kind: "success",
        text: fill(t.notRefreshed, { id: review.id, reason }),
      };
    },
  };
}
