/**
 * store facade：对外导出与拆分前完全一致。
 * 拆分后 lib/store.js 只负责组装（core + 领域 factory），具体实现见 lib/store/ 子模块。
 * 领域依赖方向（无循环 import）：facade → core/领域；领域 factory 之间只经运行期 api 对象延迟引用。
 */

export { SCHEMA_VERSION, assertSchemaSupported, withSchema } from "./schema.js";
export { resolveStateDir, defaultStateDir, stateDirWarnings } from "./store/paths.js";
export { DEFAULT_ARCHIVE_POLICY, ATTENTION_POLICY } from "./store/constants.js";
export { monthBucket } from "./store/util.js";
export { prehashFileEvidence } from "./store/evidence.js";

import { createStoreCore } from "./store/core.js";
import { makeWorkitemDomain } from "./store/workitems.js";
import { makeAttentionDomain } from "./store/attention.js";
import { makeRulesDomain } from "./store/rules.js";
import { makeStateDomain } from "./store/state.js";

export function createStore(stateDir, { readOnly: forceReadOnly = false } = {}) {
  if (!stateDir) throw new Error("superagent-mode: stateDir is required");
  const core = createStoreCore(stateDir, { forceReadOnly });
  // 领域工厂共享一个 api 对象：跨领域方法（如 workitem → addAttention、attention → getWorkitem）
  // 在运行期经 api 延迟引用，避免模块级循环依赖，同时保持调用时已完全装配。
  const api = {};
  Object.assign(api, makeWorkitemDomain(core, api));
  Object.assign(api, makeAttentionDomain(core, api));
  Object.assign(api, makeRulesDomain(core));
  Object.assign(api, makeStateDomain(core, api));
  return {
    openWorkitem: api.openWorkitem,
    transitionWorkitem: api.transitionWorkitem,
    endWorkitem: api.endWorkitem,
    listWorkitems: api.listWorkitems,
    getWorkitem: api.getWorkitem,
    recordAcceptance: api.recordAcceptance,
    setAcceptance: api.setAcceptance,
    recheckAcceptance: api.recheckAcceptance,
    voidAcceptance: api.voidAcceptance,
    createReworkWorkitem: api.createReworkWorkitem,
    markReworkDelivered: api.markReworkDelivered,
    addAttention: api.addAttention,
    clearAttention: api.clearAttention,
    resolveAttention: api.resolveAttention,
    listAttention: api.listAttention,
    listAttentionReceipts: api.listAttentionReceipts,
    attentionSummary: api.attentionSummary,
    archiveStaleAttention: api.archiveStaleAttention,
    archiveTerminals: api.archiveTerminals,
    bootstrapBaseline: api.bootstrapBaseline,
    loadRules: api.loadRules,
    loadRuleDecisions: api.loadRuleDecisions,
    recordRuleDecision: api.recordRuleDecision,
    snapshot: api.snapshot,
    isReadOnly: core.readOnly,
  };
}
