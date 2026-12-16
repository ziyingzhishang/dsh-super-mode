/** Read-only git helpers for the auto-accept shadow pipeline.
 * No shell, no hooks, no external diff/textconv, no optional index refresh.
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

export class GitError extends Error {
  constructor(code, message) { super(message); this.name = "GitError"; this.code = code; }
}

const GIT_ENV = {
  ...process.env,
  GIT_CONFIG_NOSYSTEM: "1",
  GIT_TERMINAL_PROMPT: "0",
  GIT_OPTIONAL_LOCKS: "0",
  GIT_PAGER: "cat",
  LC_ALL: "C",
};

export function runGit(cwd, args, { timeoutMs = 20000, maxBuffer = 8 * 1024 * 1024 } = {}) {
  const r = spawnSync("git", [
    "-C", cwd,
    "-c", "core.fsmonitor=false",
    "-c", "diff.renames=false",
    "-c", "core.hooksPath=/dev/null",
    "--no-pager",
    ...args,
  ], { env: GIT_ENV, timeout: timeoutMs, maxBuffer, encoding: "buffer" });
  if (r.error) {
    if (r.error.code === "ENOBUFS") throw new GitError("git_output_too_large", "git 输出超过上限");
    if (r.error.code === "ETIMEDOUT") throw new GitError("git_timeout", "git 命令超时");
    throw new GitError("git_spawn_failed", `git ${args[0]} 无法启动：${r.error.message}`);
  }
  const decode = (b) => new TextDecoder("utf-8", { fatal: true }).decode(b ?? Buffer.alloc(0));
  let stdout, stderr;
  try { stdout = decode(r.stdout); stderr = decode(r.stderr); }
  catch { throw new GitError("git_output_not_utf8", "git 输出不是合法 UTF-8"); }
  return { status: r.status ?? -1, signal: r.signal ?? null, stdout, stderr };
}

function ok(res, what) {
  if (res.status !== 0) throw new GitError("git_failed", `${what} 失败：${res.stderr.trim().slice(0, 500)}`);
  return res.stdout;
}

export function resolveRepo(cwd) {
  if (typeof cwd !== "string" || !cwd) throw new GitError("cwd_missing", "缺少工单 cwd");
  let stat;
  try { stat = fs.statSync(cwd); } catch { throw new GitError("cwd_missing", `cwd 不存在：${cwd}`); }
  if (!stat.isDirectory()) throw new GitError("cwd_missing", `cwd 不是目录：${cwd}`);
  const root = ok(runGit(cwd, ["rev-parse", "--show-toplevel"]), "解析 git 仓库").trim();
  if (!root) throw new GitError("not_git", "cwd 不在 git 仓库中");
  return fs.realpathSync(root);
}

export function getHead(root) {
  const head = ok(runGit(root, ["rev-parse", "--verify", "HEAD^{commit}"]), "读取 HEAD").trim();
  if (!/^[0-9a-f]{40,64}$/.test(head)) throw new GitError("bad_head", "无法解析 HEAD");
  return head;
}

/** `git status --porcelain` index+worktree+untracked; empty means a clean baseline. */
export function isClean(root) {
  const porcelain = ok(runGit(root, ["status", "--porcelain=v1", "-z", "--untracked-files=all"]), "读取工作区状态");
  return porcelain.length === 0;
}

export function isAncestor(root, base, head) {
  const r = runGit(root, ["merge-base", "--is-ancestor", base, head]);
  if (r.status === 0) return true;
  if (r.status === 1) return false;
  throw new GitError("git_failed", `基线祖先检查失败：${r.stderr.trim().slice(0, 500)}`);
}

function parseNameStatusZ(stdout) {
  const tokens = stdout.split("\0");
  const out = [];
  for (let i = 0; i < tokens.length; ) {
    if (!tokens[i]) { i++; continue; }
    const code = tokens[i++];
    const rel = tokens[i++];
    if (!rel) throw new GitError("git_output_invalid", "git name-status 输出不完整");
    out.push({ status: code[0], path: rel });
  }
  return out;
}

/** Changed paths across base..worktree (committed + staged + unstaged), plus untracked. */
export function changedPaths(root, base) {
  const diff = ok(runGit(root, ["diff", "--name-status", "-z", "--no-renames", base, "--"]), "读取变更路径");
  const changes = parseNameStatusZ(diff);
  const untracked = ok(runGit(root, ["ls-files", "--others", "--exclude-standard", "-z"]), "读取未跟踪文件");
  for (const rel of untracked.split("\0")) {
    if (rel) changes.push({ status: "A", path: rel });
  }
  // The same path can only come from one side, but be defensive about odd git versions.
  const byPath = new Map();
  for (const c of changes) byPath.set(c.path, c);
  return [...byPath.values()].sort((a, b) => a.path.localeCompare(b.path));
}

/** Diff for exactly one path (untracked paths simply return ""). */
export function diffForPath(root, base, rel, maxBuffer) {
  const r = runGit(root, [
    "diff", "--no-ext-diff", "--no-textconv", "--no-color", "--no-renames",
    "--unified=3", base, "--", rel,
  ], { maxBuffer });
  if (r.status !== 0) throw new GitError("git_failed", `生成 diff 失败（${rel}）：${r.stderr.trim().slice(0, 300)}`);
  return r.stdout;
}

export function lstatRegular(root, rel) {
  const abs = path.resolve(root, rel);
  const realRoot = fs.realpathSync(root);
  if (abs !== path.join(realRoot, rel)) throw new GitError("path_escape", `路径越界：${rel}`);
  let st;
  try { st = fs.lstatSync(abs); } catch (e) { throw new GitError("file_unreadable", `无法读取 ${rel}：${e.message}`); }
  return { abs, st };
}
