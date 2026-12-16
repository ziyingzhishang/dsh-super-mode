/** Root coordinator for Phase 1 shadow review.
 *
 * The coordinator runs only after a bound workitem transitions to `done`. It
 * never writes `workitem.reviews` or `acceptance`, and it never changes the
 * workitem. One durable shadow record is claimed per (workitemId, revision),
 * written 0600 under stateDir before any activation; the review is single
 * attempt and a host restart marks leftovers `host_interrupted`.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import { resolvePolicy, AutoAcceptError } from "./policy.js";
import { captureBaseline, buildMaterial } from "./material.js";
import { isClean, resolveRepo } from "./git.js";
import { runChecks } from "./checks.js";
import { ShadowJournal } from "./journal.js";
import { buildReviewPrompt, reviewerPromptDigest, validateReviewOutput, REVIEWER_OUTPUT_SCHEMA } from "./reviewer.js";

const clip = (s, n) => { const t = String(s ?? ""); return t.length > n ? `${t.slice(0, n)}…` : t; };
const iso = () => new Date().toISOString();
const errInfo = (e) => ({ name: e?.name ?? "Error", code: e?.code ?? null, message: clip(e?.message ?? String(e), 1500) });

export class AutoAcceptCoordinator {
  constructor({ store, stateDir, journal, subagents, agents, spawn, clock = Date, recover = true, logger = console } = {}) {
    if (!store) throw new Error("AutoAcceptCoordinator 需要 store");
    this.store = store;
    this.stateDir = stateDir ?? store.stateDir;
    this.journal = journal ?? new ShadowJournal({ stateDir: this.stateDir });
    this.subagents = subagents;
    this.agents = agents;
    this.spawn = spawn;
    this.clock = clock;
    this.logger = logger;
    this.host = { pid: process.pid, startedAt: Math.round(Date.now() - process.uptime() * 1000) };
    this._active = new Map();
    this._tracked = new Set();
    this._disposed = false;
    this._runSeq = 0;
    if (recover) {
      try { this.journal.recoverInterrupted({ pid: this.host.pid, startedAt: this.host.startedAt }); }
      catch (e) { this.logger?.warn?.("superagent-mode: shadow recovery failed: %s", String(e?.message ?? e)); }
    }
  }

  canReview() { return !!this.subagents && typeof this.subagents.startActivation === "function"; }

  /** Called inside workitem open, before store.openWorkitem. Root only. */
  prepareOpen(autoAccept, exec) {
    try {
      if (!this.canReview()) return { ok: false, error: "autoAccept 影子 reviewer 服务不可用" };
      if (!autoAccept || typeof autoAccept !== "object" || Array.isArray(autoAccept)) return { ok: false, error: "autoAccept 必须是 {policyId }" };
      if (Object.keys(autoAccept).some((k) => k !== "policyId")) return { ok: false, error: "autoAccept 只接受 policyId" };
      const header = exec?.agent?.session?.header;
      const rootSessionId = exec?.agent?.session?.id;
      if (!header || !rootSessionId) return { ok: false, error: "仅 root 会话可绑定 autoAccept（缺少会话上下文）" };
      if (header.origin === "subagent" || header.parentSession || (header.delegationDepth ?? 0) > 0) {
        return { ok: false, error: "仅 root 会话可绑定 autoAccept（拒绝子会话委派）" };
      }
      const policy = resolvePolicy(this.stateDir, autoAccept.policyId);
      const cwd = header.cwd;
      if (typeof cwd !== "string" || !cwd) return { ok: false, error: "autoAccept 需要 root 会话 cwd" };
      const { repoRoot, baseHead } = captureBaseline(cwd);
      if (!isClean(repoRoot)) return { ok: false, error: "autoAccept 要求绑定基线时工作区干净（请先提交或清理未提交变更）" };
      const binding = {
        version: 1, policyId: policy.id, policyDigest: policy.digest, baseHead, repoRoot,
        rootSessionId, boundAt: iso(),
      };
      return { ok: true, binding };
    } catch (e) {
      return { ok: false, error: clip(e?.message ?? String(e), 1000), code: e?.code ?? null };
    }
  }

  _initialRecord(item) {
    const now = iso();
    const b = item.autoAccept;
    return {
      schema: 1, runId: crypto.randomUUID(), workitemId: item.id, itemRevision: item.revision,
      status: "pending", outcome: null, stage: "pending", reason: null,
      workitemTitle: item.title ?? "", policyId: b.policyId, policyDigest: b.policyDigest,
      baseHead: b.baseHead, repoRoot: b.repoRoot, rootSessionId: b.rootSessionId,
      host: this.host, createdAt: now, updatedAt: now, finishedAt: null, durationMs: null,
      criteria: null, materialSha256: null, material: null, checks: null, review: null,
      usage: null, reviewer: null, error: null,
    };
  }

  /** Fire-and-forget from workitem done. Returns the tracked promise (tests await it). */
  onDone(item, { exec } = {}) {
    if (!item?.autoAccept || item.status !== "done" || this._disposed) return null;
    let claim;
    try {
      claim = this.journal.claim({ workitemId: item.id, revision: item.revision, record: this._initialRecord(item) });
    } catch (e) {
      this.logger?.warn?.("superagent-mode: shadow claim failed: %s", String(e?.message ?? e));
      return null;
    }
    if (!claim.claimed) return null; // single attempt: never rerun this (item, revision)
    const rec = claim.record;
    const task = this._run(rec, { exec })
      .catch((e) => {
        try { this._finish(rec, { outcome: "error", reason: "internal_error", message: clip(e?.stack ?? e, 2000), error: errInfo(e) }); }
        catch (inner) { this.logger?.warn?.("superagent-mode: shadow finalize failed: %s", String(inner?.message ?? inner)); }
      });
    this._tracked.add(task);
    task.finally(() => this._tracked.delete(task)).catch(() => {});
    return task;
  }

  async whenIdle() { await Promise.all([...this._tracked]); }

  async dispose() {
    this._disposed = true;
    for (const a of this._active.values()) {
      if (!a.cancelled) a.cancelled = "disposed";
      try { await a.activation?.dispose?.(); } catch { /* best effort */ }
    }
    await this.whenIdle();
  }

  _write(rec, patch) {
    Object.assign(rec, patch, { updatedAt: iso() });
    return this.journal.update(rec);
  }

  _finish(rec, patch) {
    if (rec.status === "finished" || rec.status === "host_interrupted") return;
    const now = this.clock.now?.() ?? Date.now();
    const end = now;
    const dur = Math.max(0, end - Date.parse(rec.createdAt));
    Object.assign(rec, patch, { status: "finished", finishedAt: new Date(end).toISOString(), updatedAt: new Date(end).toISOString(), durationMs: dur });
    return this.journal.update(rec);
  }

  _resolveRoot(rec, exec) {
    const ex = exec?.agent;
    if (ex && ex.session?.id === rec.rootSessionId) return ex;
    try { return this.agents?.get?.(rec.rootSessionId) ?? null; } catch { return null; }
  }

  /** Subagent children can be removed as soon as their activation finishes;
   * capture the live handle while it is still registered so usage is readable
   * after the caller gets the result. */
  async _observeChild(activation) {
    if (!this.agents?.get || !activation?.childId) return null;
    let child = null;
    for (let i = 0; i < 20; i++) {
      try { child = this.agents.get(activation.childId); } catch { child = null; }
      if (child) return child;
      await new Promise((resolve) => setTimeout(resolve, 15));
    }
    return null;
  }

  async _readUsage(activation, observedChild = null) {
    try {
      const child = observedChild ?? this.agents?.get?.(activation.childId);
      if (!child?.session?.readEvents) return null;
      const events = await child.session.readEvents();
      if (!Array.isArray(events)) return null;
      const sum = { inputTokens: 0, outputTokens: 0, totalTokens: 0, cacheReadTokens: 0, steps: 0 };
      let found = false;
      for (const e of events) {
        const u = e?.data?.usage ?? e?.usage;
        if (!u || typeof u !== "object") continue;
        found = true; sum.steps += 1;
        for (const k of ["inputTokens", "outputTokens", "totalTokens", "cacheReadTokens"]) {
          if (Number.isFinite(u[k])) sum[k] += u[k];
        }
      }
      return found ? sum : null;
    } catch { return null; }
  }

  async _run(rec, { exec }) {
    if (this._disposed) { this._finish(rec, { outcome: "cancelled", reason: "disposed", stage: "pending" }); return; }
    this._write(rec, { status: "running", stage: "gate" });
    let live;
    try { live = this.store.getWorkitem(rec.workitemId); } catch { live = null; }
    if (!live || live.status !== "done" || live.revision !== rec.itemRevision || !live.autoAccept) {
      return this._finish(rec, { outcome: "cancelled", reason: "item_changed", stage: "gate" });
    }
    const binding = live.autoAccept;
    if (binding.policyId !== rec.policyId || binding.policyDigest !== rec.policyDigest || binding.baseHead !== rec.baseHead
      || binding.repoRoot !== rec.repoRoot || binding.rootSessionId !== rec.rootSessionId) {
      return this._finish(rec, { outcome: "cancelled", reason: "binding_changed", stage: "gate" });
    }
    let policy;
    try {
      policy = resolvePolicy(this.stateDir, rec.policyId);
    } catch (e) { return this._finish(rec, { outcome: "blocked", reason: e.code ?? "policy_unavailable", message: clip(e.message, 800), stage: "gate" }); }
    if (policy.digest !== rec.policyDigest) {
      return this._finish(rec, { outcome: "blocked", reason: "policy_changed", message: "策略在绑定后被修改", stage: "gate" });
    }
    try {
      const root = resolveRepo(binding.repoRoot);
      if (root !== binding.repoRoot) throw new Error("repo_changed");
      const current = resolveRepo(live.cwd);
      if (current !== binding.repoRoot) return this._finish(rec, { outcome: "cancelled", reason: "repo_changed", stage: "gate" });
    } catch { return this._finish(rec, { outcome: "cancelled", reason: "repo_changed", stage: "gate" }); }

    this._write(rec, { stage: "material", criteria: policy.criteria });
    let material;
    try { material = buildMaterial({ repoRoot: binding.repoRoot, baseHead: binding.baseHead, policy }); }
    catch (e) {
      const outcome = e.code === "base_not_ancestor" ? "cancelled" : "blocked";
      return this._finish(rec, { outcome, reason: e.code ?? "material_error", message: clip(e.message, 1000), stage: "material" });
    }
    this._write(rec, { stage: "checks", materialSha256: material.sha256, material,
      materialStats: { files: material.files.length, totalBytes: material.totalBytes, diffBytes: material.diffBytes } });

    const checks = runChecks({ repoRoot: binding.repoRoot, policy, ...(this.spawn ? { spawn: this.spawn } : {}) });
    const checksPassed = checks.every((c) => c.ok);
    this._write(rec, { checks, checksPassed });
    if (!checksPassed) {
      return this._finish(rec, { outcome: "fail", reason: "host_check_failed", stage: "checks" });
    }

    // Re-read policy and re-snapshot after host checks: any drift or check side
    // effect must never reach a "pass" path.
    let policy2;
    try { policy2 = resolvePolicy(this.stateDir, rec.policyId); }
    catch (e) { return this._finish(rec, { outcome: "blocked", reason: e.code ?? "policy_unavailable", message: clip(e.message, 800), stage: "checks" }); }
    if (policy2.digest !== rec.policyDigest) return this._finish(rec, { outcome: "blocked", reason: "policy_changed", message: "策略在复核期间被修改", stage: "checks" });
    let post;
    try { post = buildMaterial({ repoRoot: binding.repoRoot, baseHead: binding.baseHead, policy: policy2 }); }
    catch (e) { return this._finish(rec, { outcome: "cancelled", reason: "snapshot_changed", message: clip(e.message, 800), stage: "checks" }); }
    if (post.sha256 !== material.sha256) {
      return this._finish(rec, { outcome: "cancelled", reason: "snapshot_changed", message: "宿主 checks 或并发修改改变了快照", stage: "checks" });
    }

    const root = this._resolveRoot(rec, exec);
    if (!root) return this._finish(rec, { outcome: "error", reason: "root_unavailable", message: "root 会话已不存在，无法启动 reviewer", stage: "reviewing" });
    if (this._disposed) return this._finish(rec, { outcome: "cancelled", reason: "disposed", stage: "reviewing" });

    const prompt = buildReviewPrompt({ item: live, policy: policy2, material, checkResults: checks });
    const promptSha256 = reviewerPromptDigest(prompt);
    const timeoutMs = policy2.limits.maxReviewerMs;
    const label = `sam-shadow-${rec.workitemId}-r${rec.itemRevision}`;
    const controller = new AbortController();
    this._write(rec, { status: "running", stage: "reviewing", promptSha256,
      reviewer: { preset: policy2.reviewer.preset, provider: policy2.reviewer.provider ?? null,
        model: policy2.reviewer.model ?? null, reasoningEffort: policy2.reviewer.reasoningEffort ?? null,
        timeoutMs, label, promptSha256, childId: null } });

    const startedReview = Date.now();
    let activation;
    let timedOut = false;
    try {
      activation = await this.subagents.startActivation({
        provider: "spawn", label, prompt: [{ type: "text", text: prompt }], signal: controller.signal,
        parent: root, agentPreset: policy2.reviewer.preset, outputSchema: REVIEWER_OUTPUT_SCHEMA,
        inheritsParentContext: false, delivery: "caller", cwd: binding.repoRoot,
        ...(policy2.reviewer.provider ? { agentOptions: { provider: policy2.reviewer.provider, model: policy2.reviewer.model,
          ...(policy2.reviewer.reasoningEffort ? { reasoningEffort: policy2.reviewer.reasoningEffort } : {}) } } : {}),
      });
    } catch (e) {
      return this._finish(rec, { outcome: "error", reason: "reviewer_start_failed", message: clip(e?.message ?? String(e), 1200),
        error: errInfo(e), reviewDurationMs: Date.now() - startedReview, stage: "reviewing" });
    }

    const observedChild = await this._observeChild(activation);
    const active = { activation, cancelled: null };
    this._active.set(rec.runId, active);
    this._write(rec, { reviewer: { ...rec.reviewer, childId: activation.childId ?? null } });
    let timer;
    const timeoutPromise = new Promise((resolve) => {
      timer = setTimeout(() => {
        timedOut = true;
        Promise.resolve().then(() => activation.dispose?.()).catch(() => {});
        resolve({ kind: "timeout" });
      }, timeoutMs);
      timer.unref?.();
    });
    const resultPromise = Promise.resolve(activation.result).then((value) => ({ kind: "result", value }), (error) => ({ kind: "reject", error }));
    resultPromise.catch(() => {});
    const outcome = await Promise.race([resultPromise, timeoutPromise]);
    clearTimeout(timer);
    const usage = await this._readUsage(activation, observedChild);
    try { await activation.dispose?.(); } catch {}
    this._active.delete(rec.runId);
    const reviewDurationMs = Date.now() - startedReview;
    const base = { reviewDurationMs, ...(usage ? { usage } : {}) };

    if (timedOut) return this._finish(rec, { ...base, outcome: "error", reason: "reviewer_timeout", message: `reviewer 超过 ${timeoutMs}ms，已 dispose` });
    if (this._disposed || active.cancelled) return this._finish(rec, { ...base, outcome: "cancelled", reason: active.cancelled ?? "disposed", stage: "reviewing" });
    if (outcome.kind === "reject") return this._finish(rec, { ...base, outcome: "error", reason: "reviewer_failed", error: errInfo(outcome.error), message: clip(outcome.error?.message, 1200) });
    const result = outcome.value ?? {};
    if (result.stopReason !== "completed") {
      return this._finish(rec, { ...base, outcome: "error", reason: "reviewer_stopped", message: `stopReason=${result.stopReason ?? "unknown"} ${clip(result.diagnostic ?? "", 800)}`,
        error: { stopReason: result.stopReason ?? null, diagnostic: clip(result.diagnostic ?? "", 1200) } });
    }
    if (result.structured === undefined || result.structured === null) {
      return this._finish(rec, { ...base, outcome: "error", reason: "invalid_reviewer_output", message: "reviewer 未返回 structured output", stage: "reviewing" });
    }
    const checked = validateReviewOutput(result.structured, policy2, { expectedSha256: material.sha256 });
    if (!checked.ok) {
      return this._finish(rec, { ...base, outcome: "error", reason: "invalid_reviewer_output", message: checked.errors.join("; "),
        error: { errors: checked.errors, structured: result.structured }, stage: "reviewing" });
    }

    // Final drift checks: root may have archived or the tree/policy may have
    // changed while the reviewer was running.
    let nowItem;
    try { nowItem = this.store.getWorkitem(rec.workitemId); } catch { nowItem = null; }
    if (!nowItem || nowItem.status !== "done" || nowItem.revision !== rec.itemRevision) {
      return this._finish(rec, { ...base, outcome: "cancelled", reason: "item_changed", stage: "reviewing" });
    }
    if (this.agents?.get && !this.agents.get(rec.rootSessionId)) {
      return this._finish(rec, { ...base, outcome: "cancelled", reason: "root_disappeared", stage: "reviewing" });
    }
    let policy3;
    try { policy3 = resolvePolicy(this.stateDir, rec.policyId); }
    catch (e) { return this._finish(rec, { ...base, outcome: "blocked", reason: e.code ?? "policy_unavailable", message: clip(e.message, 800), stage: "reviewing" }); }
    if (policy3.digest !== rec.policyDigest) return this._finish(rec, { ...base, outcome: "blocked", reason: "policy_changed", stage: "reviewing" });
    let finalMaterial;
    try { finalMaterial = buildMaterial({ repoRoot: binding.repoRoot, baseHead: binding.baseHead, policy: policy3 }); }
    catch (e) { return this._finish(rec, { ...base, outcome: "cancelled", reason: "snapshot_changed", message: clip(e.message, 800), stage: "reviewing" }); }
    if (finalMaterial.sha256 !== material.sha256) {
      return this._finish(rec, { ...base, outcome: "cancelled", reason: "snapshot_changed", stage: "reviewing" });
    }

    const review = checked.review;
    return this._finish(rec, { ...base, outcome: review.verdict, reason: null, review, stage: "finished",
      verified: { itemUnchanged: true, snapshotUnchanged: true, policyUnchanged: true } });
  }
}

/** Convenience for tests/CLI: summarize shadow records without mutating them. */
export function summarizeShadow(records) {
  const counts = {};
  for (const r of records) { const k = r.outcome ?? r.status; counts[k] = (counts[k] ?? 0) + 1; }
  return { total: records.length, counts };
}
export { AutoAcceptError };
