/** 交付证据合同：done 的 result 规范化 + 锁外异步预哈希。 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { isPlainObject, nonEmptyText, contractError, artifactReference } from "./util.js";
import { RESULT_ARTIFACT_KINDS } from "./constants.js";

/**
 * Phase2 写入合同：done 的 result 必须是可核对的结构化回执，至少含一个 evidence。
 * 返回值不丢失调用方提供的字段；缺失的数组规范成 []，并检查路径存在性（可选校验 sha256）。
 */
export function normalizeDoneResult(input, { cwd, at, prehashedEvidence }) {
  if (!isPlainObject(input)) {
    throw contractError("done 必须提供 result 对象：{summary, artifacts[], checks[], limitations[]}");
  }
  const summary = typeof input.summary === "string" ? input.summary.trim() : "";
  if (!summary) throw contractError("done 必须提供非空的 result.summary");
  const list = (key) => {
    if (input[key] === undefined) return [];
    if (!Array.isArray(input[key])) throw contractError(`result.${key} 必须是数组`);
    return input[key];
  };

  const artifacts = list("artifacts").map((a, i) => {
    if (!isPlainObject(a)) throw contractError(`result.artifacts[${i}] 必须是对象`);
    const kind = a.kind == null ? "file" : String(a.kind);
    if (!RESULT_ARTIFACT_KINDS.has(kind)) {
      throw contractError(`result.artifacts[${i}].kind 必须是 file|url|commit|command`);
    }
    if (!artifactReference(a)) {
      throw contractError(`result.artifacts[${i}] 必须有非空 path/url/ref/command`);
    }
    if (kind === "file" && !nonEmptyText(a.path)) {
      throw contractError(`result.artifacts[${i}] file 证据必须有非空 path`);
    }
    return { ...a, kind };
  });

  const checks = list("checks").map((c, i) => {
    if (!isPlainObject(c)) throw contractError(`result.checks[${i}] 必须是对象`);
    if (!nonEmptyText(c.command)) throw contractError(`result.checks[${i}] 必须有非空 command`);
    if (!Number.isInteger(c.exitCode)) throw contractError(`result.checks[${i}].exitCode 必须是整数`);
    return { ...c, evidence: c.evidence == null ? "" : String(c.evidence) };
  });

  const references = list("references").map((r, i) => {
    if (nonEmptyText(r)) return r.trim();
    if (isPlainObject(r) && artifactReference(r)) return r;
    throw contractError(`result.references[${i}] 必须是非空字符串或带 path/url/ref/command 的对象`);
  });
  if (!artifacts.length && !checks.length && !references.length) {
    throw contractError("done 的 result 至少需要 1 个 evidence（artifact / check / reference）");
  }

  const limitations = list("limitations").map((x, i) => {
    if (!nonEmptyText(x)) throw contractError(`result.limitations[${i}] 必须是非空字符串`);
    return x.trim();
  });

  const evidence = artifacts.map((a, index) => {
    const ref = artifactReference(a);
    const row = { index, kind: a.kind, ref, exists: null };
    if (a.kind === "file") {
      const abs = path.resolve(cwd, a.path);
      row.path = abs;
      const pre = prehashedEvidence?.[index];
      row.exists = pre ? pre.exists : fs.existsSync(abs);
      if (row.exists && nonEmptyText(a.sha256)) {
        const claimed = a.sha256.trim().replace(/^sha256:/i, "").toLowerCase();
        if (pre && (pre.error || pre.sha256)) {
          // S-27：锁外异步预哈希结果，锁内只比较不读文件（缺失/不可读语义不变）
          if (pre.error) row.hashError = pre.error;
          else { row.sha256 = pre.sha256; row.hashMatches = pre.sha256 === claimed; }
        } else {
          // 旧同步路径兼容（未提供预哈希时逐文件 readFileSync + sha256）
          try {
            row.sha256 = crypto.createHash("sha256").update(fs.readFileSync(abs)).digest("hex");
            row.hashMatches = row.sha256 === claimed;
          } catch (e) {
            row.hashError = String(e.message || e);
          }
        }
      }
    }
    return row;
  });

  const result = { ...input, summary, artifacts, checks, limitations };
  if (input.references !== undefined) result.references = references;
  return { result, verification: { state: "unverified", checkedAt: at, evidence } };
}

/**
 * S-27：锁外异步预哈希 file 证据——在进入同步锁之前用 fs.promises + 有界并发计算文件 sha256，
 * 把结果作为可选入参传给 transitionWorkitem，使同步锁内只比较/写入、不再 readFileSync + 同步 sha256。
 *
 * S-27 follow-up：SHA-256 计算改用 WebCrypto `crypto.webcrypto.subtle.digest`，把哈希 CPU 从
 * 主线程移出（Node 在 threadpool 上完成），避免 20×1MiB 的同步 createHash 阻塞事件循环；
 * 带 sha256 的 file 证据直接 readFile，用读取结果判存在/可读，不再先额外 stat 一次。
 * 哈希算法/结果与旧同步路径（readFileSync + createHash）逐字节一致；缺失/不可读语义不变
 * （exists=false 或 error 记入，不抛错）。artifact 校验仍由 normalizeDoneResult 在锁内完成。
 *
 * @param {Array} artifacts result.artifacts
 * @param {{ cwd?: string, concurrency?: number }} opts cwd 用于相对路径解析；concurrency 有界并发（默认 4）
 */
async function sha256Hex(data) {
  const subtle = crypto.webcrypto && crypto.webcrypto.subtle;
  if (subtle) {
    const digest = await subtle.digest("SHA-256", data);
    return Buffer.from(digest).toString("hex");
  }
  // 旧 Node 无 WebCrypto 时保持兼容；现代 Node 不会走到这里。
  return crypto.createHash("sha256").update(data).digest("hex");
}

export async function prehashFileEvidence(artifacts, { cwd, concurrency = 4 } = {}) {
  const base = nonEmptyText(cwd) ? cwd : ".";
  const list = Array.isArray(artifacts) ? artifacts : [];
  const results = new Array(list.length).fill(null);
  const jobs = [];
  for (let i = 0; i < list.length; i++) {
    const a = list[i];
    if (!isPlainObject(a)) continue;
    const kind = a.kind == null ? "file" : String(a.kind);
    if (kind !== "file" || !nonEmptyText(a.path)) continue;
    jobs.push({ i, abs: path.resolve(base, a.path), claimed: a.sha256 });
  }
  if (!jobs.length) return results;
  const workers = Math.min(Math.max(1, Number(concurrency) || 1), jobs.length);
  let cursor = 0;
  const worker = async () => {
    while (cursor < jobs.length) {
      const job = jobs[cursor++];
      const r = { exists: false, sha256: null, error: null };
      if (nonEmptyText(job.claimed)) {
        // Hashed evidence: one read supplies both existence and bytes. ENOENT keeps
        // the old stat semantics (exists=false); other read errors mean the path
        // exists but is unreadable (exists=true + error, matching the old path).
        let data;
        try {
          data = await fs.promises.readFile(job.abs);
          r.exists = true;
        } catch (e) {
          if (e && e.code === "ENOENT") r.exists = false;
          else { r.exists = true; r.error = String(e.message || e); }
        }
        if (r.exists && r.error === null) {
          try { r.sha256 = await sha256Hex(data); } catch (e) { r.error = String(e.message || e); }
        }
      } else {
        // No claimed hash: only existence is needed; keep the stat (no read).
        try { await fs.promises.stat(job.abs); r.exists = true; } catch { r.exists = false; }
      }
      results[job.i] = r;
    }
  };
  await Promise.all(Array.from({ length: workers }, () => worker()));
  return results;
}
