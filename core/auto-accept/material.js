/** Freeze the worktree changes into a bounded, path-gated review material. */
import { AutoAcceptError, digestValue, pathAllowed } from "./policy.js";
import {
  GitError, changedPaths, diffForPath, getHead, isAncestor, lstatRegular, resolveRepo,
} from "./git.js";
import fs from "node:fs";

const ALLOWED_STATUS = new Set(["A", "M", "D", "T"]);
const utf8 = new TextDecoder("utf-8", { fatal: true });

function limit(code, message) { throw new AutoAcceptError(code, message); }

/** Capture a clean git baseline for `open`. Throws AutoAcceptError. */
export function captureBaseline(cwd) {
  try {
    const repoRoot = resolveRepo(cwd);
    const baseHead = getHead(repoRoot);
    return { repoRoot, baseHead };
  } catch (e) {
    if (e instanceof GitError) throw new AutoAcceptError(e.code, e.message);
    throw e;
  }
}

/**
 * Build the material for baseHead..worktree. Every refusal is an AutoAcceptError
 * with a stable code; callers turn this into a blocked shadow record.
 */
export function buildMaterial({ repoRoot, baseHead, policy }) {
  const { limits } = policy;
  let head;
  try {
    head = getHead(repoRoot);
    if (!isAncestor(repoRoot, baseHead, head)) {
      limit("base_not_ancestor", "基线提交已不在当前 HEAD 的祖先链上（可能被 rebase/reset）");
    }
    const paths = changedPaths(repoRoot, baseHead);
    if (paths.length === 0) limit("no_changes", "基线之后没有任何变更可复核");
    if (paths.length > limits.maxFiles) {
      limit("material_too_many_files", `变更文件 ${paths.length} 个，超过上限 ${limits.maxFiles}`);
    }
    const files = [];
    let totalBytes = 0;
    let diffBytes = 0;
    for (const { status, path: rel } of paths) {
      if (!ALLOWED_STATUS.has(status)) {
        limit("unsupported_change", `不支持的 git 变更类型 ${status}：${rel}`);
      }
      if (!pathAllowed(rel, policy)) {
        limit("path_not_allowed", `变更路径不在策略 allowPaths 内（或被 denyPaths 拒绝）：${rel}`);
      }
      let content = null;
      if (status !== "D") {
        let info;
        try { info = lstatRegular(repoRoot, rel); }
        catch (e) { limit("file_unreadable", e.message); }
        if (info.st.isSymbolicLink()) limit("symlink_not_allowed", `策略不支持符号链接：${rel}`);
        if (!info.st.isFile()) limit("not_regular_file", `策略不支持非普通文件：${rel}`);
        if (info.st.size > limits.maxFileBytes) {
          limit("file_too_large", `文件 ${rel} 大小 ${info.st.size} 超过上限 ${limits.maxFileBytes}`);
        }
        const buf = fs.readFileSync(info.abs);
        if (buf.includes(0)) limit("binary_file", `策略不支持二进制文件：${rel}`);
        try { content = utf8.decode(buf); }
        catch { limit("binary_file", `策略不支持非 UTF-8 文本：${rel}`); }
        totalBytes += buf.byteLength;
      }
      let diff = "";
      if (status !== "A") {
        try { diff = diffForPath(repoRoot, baseHead, rel, Math.max(1024 * 1024, limits.maxDiffBytes * 2)); }
        catch (e) {
          if (e instanceof GitError && e.code === "git_output_too_large") limit("diff_too_large", `文件 ${rel} 的 diff 超过上限`);
          if (e instanceof GitError) limit("git_failed", e.message);
          throw e;
        }
        diffBytes += Buffer.byteLength(diff);
        if (diffBytes > limits.maxDiffBytes) {
          limit("diff_too_large", `累计 diff 超过上限 ${limits.maxDiffBytes} 字节`);
        }
        totalBytes += Buffer.byteLength(diff);
      }
      files.push({ path: rel, status, content, diff });
    }
    if (totalBytes > limits.maxTotalBytes) {
      limit("material_too_large", `材料总计 ${totalBytes} 字节，超过上限 ${limits.maxTotalBytes}`);
    }
    const material = { baseHead, head, files };
    return { ...material, sha256: digestValue(material), totalBytes, diffBytes };
  } catch (e) {
    if (e instanceof GitError) limit(e.code, e.message);
    throw e;
  }
}

/** Render a compact, human-readable diff view for the reviewer prompt/material. */
export function renderMaterial(material) {
  const parts = [];
  for (const f of material.files) {
    parts.push(`### ${f.status} ${f.path}`);
    parts.push("```diff\n" + f.diff.replace(/```/g, "``\u200b`") + "\n```");
  }
  return parts.join("\n");
}
