/** Phase 1 auto-accept policy loader and canonical binding digest.
 *
 * The policy file is host-owned: `${stateDir}/auto-accept.json` (0600, never a
 * symlink, never read from the reviewed repository). Phase 1 only accepts
 * `mode: "shadow"`; any other mode is rejected rather than silently downgraded.
 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

export const POLICY_FILE = "auto-accept.json";
export const REVIEWER_PRESET = "superagent-reviewer";
export const POLICY_MODE = "shadow";
export const MAX_POLICY_FILE_BYTES = 128 * 1024;

export const DEFAULT_LIMITS = Object.freeze({
  maxFiles: 50,
  maxFileBytes: 100000,
  maxTotalBytes: 250000,
  maxDiffBytes: 120000,
  maxCheckOutputBytes: 65536,
  maxCheckTimeMs: 120000,
  maxReviewerMs: 300000,
});

export class AutoAcceptError extends Error {
  constructor(code, message) {
    super(message);
    this.name = "AutoAcceptError";
    this.code = code;
  }
}

const ID_RE = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/;
const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const str = (v) => typeof v === "string" ? v.trim() : "";

function fail(code, message) { throw new AutoAcceptError(code, message); }

/** Deterministic JSON: object keys sorted recursively, array order preserved. */
export function canonicalJson(value) {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (isObject(value)) {
    return `{${Object.keys(value).sort().map((k) => `${JSON.stringify(k)}:${canonicalJson(value[k])}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

export function digestValue(value) {
  return `sha256:${crypto.createHash("sha256").update(canonicalJson(value)).digest("hex")}`;
}

function stringList(v, field, { required = false } = {}) {
  if (v === undefined) {
    if (required) fail("invalid_policy", `${field} 必须是非空字符串数组`);
    return [];
  }
  if (!Array.isArray(v) || v.some((x) => typeof x !== "string" || !x.length)) {
    fail("invalid_policy", `${field} 必须是非空字符串数组`);
  }
  if (required && v.length === 0) fail("invalid_policy", `${field} 不能为空`);
  return [...new Set(v.map((x) => x.trim()).filter(Boolean))];
}

function positiveInt(v, fallback, field) {
  if (v === undefined) return fallback;
  if (!Number.isInteger(v) || v <= 0) fail("invalid_policy", `${field} 必须是正整数`);
  return v;
}

/** Validate one raw policy and return a normalized copy with limits filled. */
export function normalizePolicy(raw, id) {
  if (!isObject(raw)) fail("invalid_policy", `策略 ${id} 必须是对象`);
  if (raw.enabled !== true) fail("disabled", `策略 ${id} 未启用`);
  if (raw.mode !== POLICY_MODE) {
    fail("mode_not_supported", `Phase 1 只允许 mode: "shadow"（得到 ${JSON.stringify(raw.mode)}）`);
  }
  const allowPaths = stringList(raw.allowPaths, "allowPaths", { required: true });
  const denyPaths = stringList(raw.denyPaths, "denyPaths");
  for (const p of [...allowPaths, ...denyPaths]) {
    if (p.startsWith("/") || p.includes("\\") || p.includes("\0")) {
      fail("invalid_policy", `路径模式必须是不含反斜杠/绝对路径的仓库相对 glob：${p}`);
    }
  }
  if (!Array.isArray(raw.criteria) || raw.criteria.length === 0 || raw.criteria.length > 50) {
    fail("invalid_policy", "criteria 必须是 1..50 项数组");
  }
  const criterionIds = new Set();
  const criteria = raw.criteria.map((c, i) => {
    if (!isObject(c) || !ID_RE.test(str(c.id))) fail("invalid_policy", `criteria[${i}].id 非法`);
    if (criterionIds.has(c.id)) fail("invalid_policy", `criteria id 重复：${c.id}`);
    criterionIds.add(c.id);
    const statement = str(c.statement);
    if (!statement || statement.length > 4000) fail("invalid_policy", `criteria[${i}].statement 必须是 1..4000 字`);
    return { id: c.id, statement };
  });

  if (!Array.isArray(raw.checks) || raw.checks.length === 0 || raw.checks.length > 20) {
    fail("invalid_policy", "checks 必须是 1..20 项数组（Phase 1 要求至少一个宿主拥有的机械检查）");
  }
  const checkIds = new Set();
  const checks = raw.checks.map((c, i) => {
    if (!isObject(c) || !ID_RE.test(str(c.id))) fail("invalid_policy", `checks[${i}].id 非法`);
    if (checkIds.has(c.id)) fail("invalid_policy", `checks id 重复：${c.id}`);
    checkIds.add(c.id);
    if (!Array.isArray(c.argv) || c.argv.length === 0 || c.argv.length > 64
      || c.argv.some((a) => typeof a !== "string" || !a.length || a.includes("\0"))) {
      fail("invalid_policy", `checks[${i}].argv 必须是非空字符串数组（不经 shell）`);
    }
    return {
      id: c.id,
      argv: [...c.argv],
      timeoutMs: positiveInt(c.timeoutMs, undefined, `checks[${i}].timeoutMs`),
    };
  });

  const rawLimits = isObject(raw.limits) ? raw.limits : {};
  const limits = {};
  for (const [k, def] of Object.entries(DEFAULT_LIMITS)) {
    limits[k] = positiveInt(rawLimits[k], def, `limits.${k}`);
  }
  const reviewerRaw = isObject(raw.reviewer) ? raw.reviewer : {};
  if (reviewerRaw.preset !== undefined && reviewerRaw.preset !== REVIEWER_PRESET) {
    fail("invalid_policy", `Phase 1 reviewer preset 固定为 ${REVIEWER_PRESET}`);
  }
  const reviewer = { preset: REVIEWER_PRESET };
  for (const k of ["provider", "model", "reasoningEffort"]) {
    if (reviewerRaw[k] !== undefined) {
      if (typeof reviewerRaw[k] !== "string" || !reviewerRaw[k].trim()) fail("invalid_policy", `reviewer.${k} 必须是非空字符串`);
      reviewer[k] = reviewerRaw[k].trim();
    }
  }
  if (!!reviewer.provider !== !!reviewer.model) fail("invalid_policy", "reviewer.provider 与 reviewer.model 必须同时出现");

  return { enabled: true, mode: POLICY_MODE, allowPaths, denyPaths, criteria, checks, limits, reviewer };
}

/** Convert a simple repository glob to RegExp. `**` crosses directories. */
export function globToRegExp(glob) {
  let out = "";
  for (let i = 0; i < glob.length; i++) {
    const ch = glob[i];
    if (ch === "*") {
      if (glob[i + 1] === "*") {
        i++;
        if (glob[i + 1] === "/") { i++; out += "(?:.*/)?"; }
        else out += ".*";
      } else out += "[^/]*";
    } else if (ch === "?") out += "[^/]";
    else out += ch.replace(/[.+^${}()|[\]\\]/g, "\\$&");
  }
  return new RegExp(`^${out}$`);
}

export function pathAllowed(rel, policy) {
  const p = String(rel);
  if (!p || p.startsWith("/") || p.includes("\\") || p.split("/").includes("..")) return false;
  if (policy.denyPaths.some((g) => globToRegExp(g).test(p))) return false;
  return policy.allowPaths.some((g) => globToRegExp(g).test(p));
}

/** Read and validate the host-owned policy set. Absence means "disabled". */
export function loadPolicySet(stateDir, { fsImpl = fs } = {}) {
  const file = path.join(stateDir, POLICY_FILE);
  let stat;
  try { stat = fsImpl.lstatSync(file); }
  catch (e) {
    if (e.code === "ENOENT") return { present: false, file, policies: {} };
    throw new AutoAcceptError("policy_unreadable", `无法读取 auto-accept 策略：${e.message}`);
  }
  if (stat.isSymbolicLink()) throw new AutoAcceptError("policy_insecure", "auto-accept 策略文件不能是符号链接");
  if (!stat.isFile()) throw new AutoAcceptError("policy_insecure", "auto-accept 策略必须是普通文件");
  if ((stat.mode & 0o077) !== 0) throw new AutoAcceptError("policy_insecure", "auto-accept 策略文件权限必须为 0600（或更严）");
  if (stat.size > MAX_POLICY_FILE_BYTES) throw new AutoAcceptError("invalid_policy", "auto-accept 策略文件过大");
  let raw;
  try { raw = JSON.parse(fsImpl.readFileSync(file, "utf8")); }
  catch (e) { throw new AutoAcceptError("invalid_policy", `auto-accept 策略不是合法 JSON：${e.message}`); }
  if (!isObject(raw) || raw.version !== 1 || !isObject(raw.policies)) {
    throw new AutoAcceptError("invalid_policy", "auto-accept 策略文件必须是 {version:1, policies:{...}}");
  }
  const policies = {};
  for (const [id, value] of Object.entries(raw.policies)) {
    if (!ID_RE.test(id)) throw new AutoAcceptError("invalid_policy", `策略 id 非法：${id}`);
    let normalized;
    try { normalized = normalizePolicy(value, id); }
    catch (e) { if (e.code === "disabled") continue; throw e; }
    policies[id] = { ...normalized, id, digest: digestValue(normalized) };
  }
  return { present: true, file, policies };
}

/** Resolve one enabled policy or throw AutoAcceptError. */
export function resolvePolicy(stateDir, policyId, opts) {
  if (typeof policyId !== "string" || !ID_RE.test(policyId)) {
    throw new AutoAcceptError("invalid_policy_id", "autoAccept.policyId 缺失或非法");
  }
  const set = loadPolicySet(stateDir, opts);
  if (!set.present) throw new AutoAcceptError("not_configured", "未配置 auto-accept 策略");
  const policy = set.policies[policyId];
  if (!policy) throw new AutoAcceptError("policy_unavailable", `auto-accept 策略不存在或未启用：${policyId}`);
  return policy;
}
