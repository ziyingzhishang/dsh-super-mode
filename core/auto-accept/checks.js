/** Host-owned mechanical checks, executed without a shell and with a scrubbed env. */
import { spawnSync } from "node:child_process";

export function safeCheckEnv(extra = {}) {
  const env = {
    PATH: process.env.PATH ?? "/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin",
    HOME: process.env.HOME ?? "/tmp",
    TMPDIR: process.env.TMPDIR ?? "/tmp",
    LANG: "C.UTF-8",
    LC_ALL: "C.UTF-8",
    CI: "1",
    NO_COLOR: "1",
    GIT_TERMINAL_PROMPT: "0",
    GIT_OPTIONAL_LOCKS: "0",
    GIT_CONFIG_NOSYSTEM: "1",
  };
  return { ...env, ...extra };
}

function truncate(buf, limit) {
  if (!buf) return "";
  const s = buf.length > limit ? buf.subarray(0, limit).toString("utf8") : buf.toString("utf8");
  return s;
}

/** Run each configured check sequentially. Returns result rows; never throws for check failure. */
export function runChecks({ repoRoot, policy, spawn = spawnSync }) {
  const results = [];
  for (const check of policy.checks) {
    const timeoutMs = Math.min(check.timeoutMs ?? policy.limits.maxCheckTimeMs, policy.limits.maxCheckTimeMs);
    const startedAt = Date.now();
    const maxBuffer = Math.max(1024 * 1024, policy.limits.maxCheckOutputBytes * 4);
    let r;
    try {
      r = spawn(check.argv[0], check.argv.slice(1), {
        cwd: repoRoot,
        env: safeCheckEnv(),
        shell: false,
        timeout: timeoutMs,
        maxBuffer,
        encoding: "buffer",
      });
    } catch (e) {
      r = { error: e, status: null, stdout: Buffer.alloc(0), stderr: Buffer.alloc(0) };
    }
    const err = r.error;
    const timedOut = !!err && (err.code === "ETIMEDOUT" || err.signal === "SIGTERM" && err.code !== "ENOENT");
    const overflow = !!err && err.code === "ENOBUFS";
    const launchFailed = !!err && err.code === "ENOENT";
    const exitCode = typeof r.status === "number" ? r.status : null;
    const limit = policy.limits.maxCheckOutputBytes;
    const stdout = truncate(r.stdout, limit);
    const stderr = truncate(r.stderr, limit);
    results.push({
      id: check.id,
      argv: check.argv,
      ok: exitCode === 0 && !timedOut && !overflow && !launchFailed,
      exitCode,
      signal: r.signal ?? null,
      timedOut,
      outputOverflow: overflow,
      launchFailed,
      durationMs: Date.now() - startedAt,
      stdout,
      stderr,
    });
  }
  return results;
}
