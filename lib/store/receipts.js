/** R1 acceptance receipts: bounded host-side snapshots and explicit rechecks.
 *
 * The snapshot never executes declared checks, never trusts an executor-supplied
 * hash, and never reads outside the work item's cwd. Unsupported evidence is
 * retained as an explicit "unverifiable"/"skipped" row instead of blocking a
 * human verdict. A receipt is an audit aid, not a quality or authenticity proof.
 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { digestValue } from "../../core/auto-accept/policy.js";
import { artifactReference, isPlainObject, nonEmptyText } from "./util.js";

export const RECEIPT_VERSION = 1;
export const RECEIPT_LIMITS = Object.freeze({
  maxFiles: 50,
  maxFileBytes: 512 * 1024,
  maxTotalBytes: 2 * 1024 * 1024,
});

export const RECHECK_OUTCOMES = new Set(["clean", "partial", "changed", "unavailable"]);

/** Deterministic JSON is not exported here; digests use the existing policy helper. */
export function newReceiptId() {
  return "R-" + crypto.randomBytes(6).toString("hex");
}

function insideRoot(root, target) {
  const rel = path.relative(root, target);
  return rel === "" || (rel !== ".." && !rel.startsWith(".." + path.sep) && !path.isAbsolute(rel));
}

function ioReason(error) {
  const code = error && typeof error === "object" ? error.code : "";
  if (code === "ENOENT" || code === "ENOTDIR") return "missing";
  if (code === "EACCES" || code === "EPERM") return "unreadable";
  if (code === "ELOOP") return "symlink";
  if (code === "EISDIR") return "not_regular_file";
  return "unreadable";
}

function sameBig(a, b) {
  return a === b;
}

function sameStat(before, after) {
  return sameBig(before.dev, after.dev)
    && sameBig(before.ino, after.ino)
    && sameBig(before.size, after.size)
    && sameBig(before.mtimeNs, after.mtimeNs)
    && sameBig(before.ctimeNs, after.ctimeNs);
}

/**
 * Read one regular local file inside root and return a durable byte snapshot.
 * The lstat/open/fstat/read/fstat dance detects replacement, truncation and
 * concurrent edits whenever the filesystem exposes them. This is a best-effort
 * observation, not a lock against a writer changing the file after the read.
 */
function readLocalFile({ root, ref, maxBytes, remainingBytes = maxBytes, allowMissing = true }) {
  if (!nonEmptyText(root)) return { status: "unverifiable", reason: "cwd_unavailable" };
  if (!nonEmptyText(ref)) return { status: "unverifiable", reason: "missing" };
  const abs = path.resolve(root, ref);
  if (!insideRoot(root, abs)) return { status: "skipped", reason: "outside_cwd" };

  let real;
  try {
    real = fs.realpathSync(abs);
  } catch (error) {
    return { status: "unverifiable", reason: ioReason(error) };
  }
  if (!insideRoot(root, real)) return { status: "skipped", reason: "outside_cwd" };

  let before;
  try {
    before = fs.lstatSync(abs, { bigint: true });
  } catch (error) {
    return { status: "unverifiable", reason: ioReason(error) };
  }
  if (before.isSymbolicLink()) return { status: "unverifiable", reason: "symlink" };
  if (!before.isFile()) return { status: "unverifiable", reason: "not_regular_file" };
  if (before.size > BigInt(maxBytes)) return { status: "skipped", reason: "too_large" };
  if (before.size > BigInt(remainingBytes)) return { status: "skipped", reason: "total_limit" };

  let fd;
  try {
    fd = fs.openSync(real, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0));
  } catch (error) {
    return { status: "unverifiable", reason: ioReason(error) };
  }
  try {
    let opened;
    try {
      opened = fs.fstatSync(fd, { bigint: true });
    } catch (error) {
      return { status: "unverifiable", reason: ioReason(error) };
    }
    if (!opened.isFile()) return { status: "unverifiable", reason: "not_regular_file" };
    if (opened.size > BigInt(maxBytes)) return { status: "skipped", reason: "too_large" };
    if (opened.size > BigInt(remainingBytes)) return { status: "skipped", reason: "total_limit" };
    if (!sameStat(before, opened)) return { status: "unverifiable", reason: "changing" };

    const buffer = Buffer.allocUnsafe(maxBytes + 1);
    let total = 0;
    try {
      while (total < buffer.length) {
        const read = fs.readSync(fd, buffer, total, buffer.length - total, null);
        if (read === 0) break;
        total += read;
      }
    } catch (error) {
      return { status: "unverifiable", reason: ioReason(error) };
    }
    if (total > maxBytes) return { status: "skipped", reason: "too_large" };

    let afterFd;
    let afterPath;
    try {
      afterFd = fs.fstatSync(fd, { bigint: true });
      afterPath = fs.lstatSync(abs, { bigint: true });
    } catch (error) {
      return { status: "unverifiable", reason: ioReason(error) };
    }
    if (!sameStat(before, afterFd) || !sameStat(afterFd, afterPath)) {
      return { status: "unverifiable", reason: "changing" };
    }
    const resolvedNow = (() => {
      try { return fs.realpathSync(abs); } catch { return null; }
    })();
    if (resolvedNow !== real) return { status: "unverifiable", reason: "changing" };
    if (BigInt(total) !== afterFd.size) return { status: "unverifiable", reason: "changing" };

    const data = buffer.subarray(0, total);
    return {
      status: "bound",
      sha256: crypto.createHash("sha256").update(data).digest("hex"),
      bytes: total,
    };
  } finally {
    try { fs.closeSync(fd); } catch { /* best effort */ }
  }
}

function artifactKind(artifact) {
  return artifact && artifact.kind != null ? String(artifact.kind) : "file";
}

function addSnapshotItem(items, row) {
  items.push(row);
  return row;
}

/**
 * Build the immutable-at-capture receipt for a done item. File problems are
 * classified row by row and never throw out of this function, so they cannot
 * block a human acceptance. Only a programming/internal error escapes.
 */
export function captureReceipt({ item, at }) {
  const result = isPlainObject(item && item.result) ? item.result : {};
  const artifacts = Array.isArray(result.artifacts) ? result.artifacts : [];
  const checks = Array.isArray(result.checks) ? result.checks : [];
  const references = Array.isArray(result.references) ? result.references : [];

  let root = null;
  if (nonEmptyText(item && item.cwd)) {
    try { root = fs.realpathSync(path.resolve(item.cwd)); } catch { root = null; }
  }

  const items = [];
  let fileCount = 0;
  let usedBytes = 0;
  for (let index = 0; index < artifacts.length; index += 1) {
    const artifact = artifacts[index];
    const kind = artifactKind(artifact);
    const ref = (kind === "file" && nonEmptyText(artifact && artifact.path))
      ? artifact.path.trim()
      : (artifactReference(artifact) || "").trim();
    if (kind !== "file") {
      addSnapshotItem(items, { index, source: "artifact", kind, ref, status: "unverifiable", reason: "not_a_local_file" });
      continue;
    }
    if (!root) {
      addSnapshotItem(items, { index, source: "artifact", kind, ref, status: "unverifiable", reason: "cwd_unavailable" });
      continue;
    }
    if (fileCount >= RECEIPT_LIMITS.maxFiles) {
      addSnapshotItem(items, { index, source: "artifact", kind, ref, status: "skipped", reason: "file_limit" });
      continue;
    }
    fileCount += 1;
    const probe = readLocalFile({
      root, ref,
      maxBytes: RECEIPT_LIMITS.maxFileBytes,
      remainingBytes: Math.max(0, RECEIPT_LIMITS.maxTotalBytes - usedBytes),
    });
    if (probe.status === "bound") {
      usedBytes += probe.bytes;
      addSnapshotItem(items, {
        index, source: "artifact", kind: "file", ref,
        status: "bound", sha256: probe.sha256, bytes: probe.bytes,
      });
    } else {
      addSnapshotItem(items, {
        index, source: "artifact", kind: "file", ref, status: probe.status, reason: probe.reason,
      });
    }
  }

  for (let index = 0; index < checks.length; index += 1) {
    const check = checks[index] || {};
    addSnapshotItem(items, {
      index, source: "check", kind: "check", ref: String(check.command || ""),
      status: "unverifiable", reason: "checks_not_rerun",
    });
  }
  for (let index = 0; index < references.length; index += 1) {
    const reference = references[index];
    const ref = typeof reference === "string"
      ? reference.trim()
      : (artifactReference(reference) || "").trim();
    addSnapshotItem(items, {
      index, source: "reference", kind: "reference", ref,
      status: "unverifiable", reason: "reference_only",
    });
  }

  const bound = items.filter((row) => row.status === "bound").length;
  const unverifiable = items.filter((row) => row.status === "unverifiable").length;
  const skipped = items.filter((row) => row.status === "skipped").length;
  const coverage = items.length === 0 || bound === 0
    ? "none"
    : (bound === items.length ? "full" : "partial");

  return {
    version: RECEIPT_VERSION,
    id: newReceiptId(),
    snapshot: {
      version: RECEIPT_VERSION,
      capturedAt: at,
      root,
      resultDigest: digestValue(result),
      checksDigest: digestValue(checks),
      evidenceDigest: digestValue({ artifacts, references }),
      coverage,
      items,
      counts: {
        artifacts: artifacts.length,
        checks: checks.length,
        references: references.length,
        bound,
        unverifiable,
        skipped,
      },
    },
    lastCheck: null,
  };
}

/**
 * Rehash only the files that were durably bound at acceptance. The snapshot is
 * read but never rewritten; the returned check is the only new mutable state.
 */
export function recheckReceipt({ receipt, at, byType, by, commandId }) {
  const snapshot = receipt && receipt.snapshot;
  const boundItems = Array.isArray(snapshot && snapshot.items)
    ? snapshot.items.filter((row) => row && row.source === "artifact" && row.kind === "file" && row.status === "bound")
    : [];
  const files = [];
  for (const item of boundItems) {
    const probe = readLocalFile({
      root: snapshot.root, ref: item.ref,
      maxBytes: RECEIPT_LIMITS.maxFileBytes,
      remainingBytes: RECEIPT_LIMITS.maxTotalBytes,
    });
    let status;
    let actualSha256 = null;
    let bytes = null;
    let reason = null;
    if (probe.status === "bound") {
      actualSha256 = probe.sha256;
      bytes = probe.bytes;
      status = probe.sha256 === item.sha256 && probe.bytes === item.bytes ? "same" : "changed";
    } else if (probe.reason === "missing") {
      status = "missing";
    } else if (probe.reason === "changing") {
      status = "unstable";
      reason = "changing";
    } else if (probe.reason === "too_large" || probe.reason === "total_limit") {
      // The file was inside the bound budget at capture and is now larger.
      status = "changed";
      reason = "size_limit";
    } else if (probe.reason === "outside_cwd" || probe.reason === "symlink" || probe.reason === "not_regular_file" || probe.reason === "unreadable" || probe.reason === "cwd_unavailable") {
      status = "unavailable";
      reason = probe.reason;
    } else {
      status = "unstable";
      reason = probe.reason || "unavailable";
    }
    const row = {
      index: item.index,
      ref: item.ref,
      status,
      expectedSha256: item.sha256,
      expectedBytes: item.bytes,
    };
    if (actualSha256 !== null) {
      row.sha256 = actualSha256;
      row.bytes = bytes;
    }
    if (reason) row.reason = reason;
    files.push(row);
  }

  const count = (status) => files.filter((row) => row.status === status).length;
  let outcome;
  if (boundItems.length === 0) outcome = "unavailable";
  else if (count("changed") + count("missing") > 0) outcome = "changed";
  else if (count("unstable") + count("unavailable") > 0) outcome = count("same") > 0 ? "partial" : "unavailable";
  else outcome = snapshot.coverage === "full" ? "clean" : "partial";

  return {
    at,
    byType,
    by,
    ...(commandId === undefined ? {} : { commandId }),
    outcome,
    files,
    counts: {
      tracked: boundItems.length,
      same: count("same"),
      changed: count("changed"),
      missing: count("missing"),
      unstable: count("unstable"),
      unavailable: count("unavailable"),
    },
  };
}
