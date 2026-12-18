/**
 * Host-human receipt commands: explicit recheck and void.
 *
 * Both are slash commands, never model tools. Recheck only observes files the
 * human already accepted; void keeps the audit record while withdrawing the
 * current acceptance. Neither path changes the done work-item status machine.
 */
import {
  RECHECK_COMMAND,
  VOID_COMMAND,
  parseReceiptIdInput,
  formatRecheckInput,
  formatVoidInput,
  validateRecheckPayload,
  validateVoidPayload,
} from "../lib/command-contract.js";

export {
  RECHECK_COMMAND,
  VOID_COMMAND,
  parseReceiptIdInput,
  formatRecheckInput,
  formatVoidInput,
  validateRecheckPayload,
  validateVoidPayload,
};

const COPY = {
  zh: {
    recheckDescription: "显式复核当前验收回执：<工单 id>；只重算已绑定文件，不改裁决",
    recheckHint: "WI-42",
    recheckUsage: "用法：/sam-recheck <工单 id>",
    recheckCommandId: "宿主没有提供 commandId，复核没有记录。",
    recheckRecorded: "已复核 {id} 的验收回执：{outcome}（一致 {same}/{tracked}；变更 {changed}，缺失 {missing}，未稳定读取 {unstable}，无法核对 {unavailable}）。当前验收裁决保持不变。命令 {commandId}。",
    recheckNotRefreshed: "已复核 {id} 的验收回执，但当前会话投影未刷新（{reason}）。复核已落账；重载不会补写这条投影。",
    voidDescription: "作废当前验收：<工单 id>；保留回执供审计，不改变 done 状态机",
    voidHint: "WI-42",
    voidUsage: "用法：/sam-void <工单 id>",
    voidCommandId: "宿主没有提供 commandId，作废没有记录。",
    voidRecorded: "已作废 {id} 的当前验收。裁决与回执保留在事件日志，工单仍为 done，等待重新验收。命令 {commandId}。",
    voidNotRefreshed: "已作废 {id} 的当前验收，但当前会话投影未刷新（{reason}）。作废已落账；重载不会补写这条投影。",
    unknownReason: "未知原因",
    outcomes: {
      clean: "绑定的本地文件全部一致",
      partial: "部分可核对项目一致，范围不完整",
      changed: "发现变更或缺失，待人工复看",
      unavailable: "无法核对",
    },
  },
  en: {
    recheckDescription: "Explicitly recheck the current acceptance receipt: <workitem id>; hashes bound files only and never changes the verdict",
    recheckHint: "WI-42",
    recheckUsage: "Usage: /sam-recheck <workitem id>",
    recheckCommandId: "The host did not provide a commandId; the recheck was not recorded.",
    recheckRecorded: "Rechecked the acceptance receipt for {id}: {outcome} (same {same}/{tracked}; changed {changed}, missing {missing}, unstable {unstable}, unavailable {unavailable}). The current acceptance verdict is unchanged. Command {commandId}.",
    recheckNotRefreshed: "Rechecked the acceptance receipt for {id}, but this session projection was not refreshed ({reason}). The check is saved; reloading will not backfill this projection.",
    voidDescription: "Void the current acceptance: <workitem id>; keeps the receipt for audit and never changes the done state machine",
    voidHint: "WI-42",
    voidUsage: "Usage: /sam-void <workitem id>",
    voidCommandId: "The host did not provide a commandId; the void was not recorded.",
    voidRecorded: "Voided the current acceptance for {id}. The verdict and receipt remain in the event log; the work item is still done and awaits a new acceptance. Command {commandId}.",
    voidNotRefreshed: "Voided the current acceptance for {id}, but this session projection was not refreshed ({reason}). The void is saved; reloading will not backfill this projection.",
    unknownReason: "unknown reason",
    outcomes: {
      clean: "all bound local files match",
      partial: "some checkable items match; coverage is incomplete",
      changed: "changes or missing files found; human review needed",
      unavailable: "no reusable binding could be checked",
    },
  },
};

function copyFor(locale) {
  return locale === "en" ? COPY.en : COPY.zh;
}

function fill(template, values) {
  return template.replace(/\{(\w+)\}/g, (_, key) => String(values[key] ?? ""));
}

async function publish(publishItem, updated, t) {
  if (!publishItem) return null;
  try {
    return await publishItem(updated);
  } catch (error) {
    return { ok: false, code: "failed", error: String(error?.message ?? error) };
  }
}

function withSourceSeq(result, publication) {
  if (typeof publication?.seq === "number" && Number.isFinite(publication.seq)) {
    result.sourceEventSeq = publication.seq;
  }
  return result;
}

/** Build the `/sam-recheck` host command definition. */
export function createRecheckCommand(store, options = {}) {
  if (!store || typeof store.recheckAcceptance !== "function") {
    throw new TypeError("createRecheckCommand requires a work-item store with recheckAcceptance");
  }
  const t = copyFor(options.locale);
  const publishItem = typeof options.publishItem === "function" ? options.publishItem : null;
  return {
    name: RECHECK_COMMAND,
    definitionId: "superagent-mode.human-receipt-recheck",
    description: t.recheckDescription,
    input: { hint: t.recheckHint },
    async handler(invocation) {
      let parsed;
      try {
        parsed = parseReceiptIdInput(invocation?.rawInput);
      } catch (error) {
        return { kind: "error", text: t.recheckUsage + " — " + String(error?.message ?? error) };
      }
      const commandId = typeof invocation?.commandId === "string" ? invocation.commandId.trim() : "";
      if (!commandId) return { kind: "error", text: t.recheckCommandId };

      let updated;
      try {
        updated = store.recheckAcceptance(parsed.id, {
          byType: "user", by: "local-user", commandId,
        });
      } catch (error) {
        return { kind: "error", text: String(error?.message ?? error) };
      }
      const publication = await publish(publishItem, updated, t);
      const check = updated?.acceptance?.receipt?.lastCheck;
      const counts = check?.counts || {};
      const values = {
        id: parsed.id,
        commandId,
        outcome: t.outcomes[check?.outcome] || t.outcomes.unavailable,
        same: counts.same ?? 0,
        tracked: counts.tracked ?? 0,
        changed: counts.changed ?? 0,
        missing: counts.missing ?? 0,
        unstable: counts.unstable ?? 0,
        unavailable: counts.unavailable ?? 0,
      };
      if (publication?.ok === true) {
        return withSourceSeq({ kind: "success", text: fill(t.recheckRecorded, values) }, publication);
      }
      return {
        kind: "success",
        text: fill(t.recheckNotRefreshed, { id: parsed.id, reason: publication?.code ?? publication?.error ?? t.unknownReason }),
      };
    },
  };
}

/** Build the `/sam-void` host command definition. */
export function createVoidCommand(store, options = {}) {
  if (!store || typeof store.voidAcceptance !== "function") {
    throw new TypeError("createVoidCommand requires a work-item store with voidAcceptance");
  }
  const t = copyFor(options.locale);
  const publishItem = typeof options.publishItem === "function" ? options.publishItem : null;
  return {
    name: VOID_COMMAND,
    definitionId: "superagent-mode.human-receipt-void",
    description: t.voidDescription,
    input: { hint: t.voidHint },
    async handler(invocation) {
      let parsed;
      try {
        parsed = parseReceiptIdInput(invocation?.rawInput);
      } catch (error) {
        return { kind: "error", text: t.voidUsage + " — " + String(error?.message ?? error) };
      }
      const commandId = typeof invocation?.commandId === "string" ? invocation.commandId.trim() : "";
      if (!commandId) return { kind: "error", text: t.voidCommandId };

      let updated;
      try {
        updated = store.voidAcceptance(parsed.id, {
          byType: "user", by: "local-user", commandId,
        });
      } catch (error) {
        return { kind: "error", text: String(error?.message ?? error) };
      }
      const publication = await publish(publishItem, updated, t);
      if (publication?.ok === true) {
        return withSourceSeq({
          kind: "success",
          text: fill(t.voidRecorded, { id: parsed.id, commandId }),
        }, publication);
      }
      return {
        kind: "success",
        text: fill(t.voidNotRefreshed, { id: parsed.id, reason: publication?.code ?? publication?.error ?? t.unknownReason }),
      };
    },
  };
}
