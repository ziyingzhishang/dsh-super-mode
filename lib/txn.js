/** 状态写事务（备份 + 前后镜像）。崩溃时下一次写前恢复旧镜像；成功操作先提交通知再清理。 */
import fs from "node:fs";
import path from "node:path";
import { listStateFiles } from "./eventlog.js";

export const TXN_DIR = ".state.txn";
const MANIFEST = "manifest.json";
const COMMITTED = "COMMITTED";
const inside = (root, rel) => {
  if (typeof rel !== "string" || !rel || path.isAbsolute(rel)) throw new Error("txn: 非法相对路径");
  const abs = path.resolve(root, rel);
  if (abs !== root && !abs.startsWith(root + path.sep)) throw new Error(`txn: 路径越界 ${rel}`);
  return abs;
};
const txnDir = (stateDir) => path.join(stateDir, TXN_DIR);
const manifestPath = (stateDir) => path.join(txnDir(stateDir), MANIFEST);
export const hasPendingTransaction = (stateDir) => fs.existsSync(txnDir(stateDir));

function transactionFiles(stateDir) {
  return [...listStateFiles(stateDir), "events.jsonl"];
}

function readManifest(stateDir) {
  try {
    const v = JSON.parse(fs.readFileSync(manifestPath(stateDir), "utf8"));
    if (!v || v.version !== 1 || !Array.isArray(v.files) || v.files.some((f) => typeof f !== "string")) {
      throw new Error("结构不符合 version=1");
    }
    return v;
  } catch (e) {
    if (e.code === "ENOENT") return null;
    throw new Error(`superagent-mode: 事务日志损坏，拒绝猜测恢复：${e.message}`);
  }
}

/** 清理残留临时文件（rename 前崩溃留下的 .tmp，不属于已提交状态）。 */
function removeStateTemps(stateDir) {
  for (const rel of transactionFiles(stateDir)) {
    const tmp = path.join(stateDir, rel + ".tmp");
    if (fs.existsSync(tmp)) fs.rmSync(tmp, { force: true });
  }
}

/** 必须在持有 state lock 时调用。无 manifest = 在备份前崩溃，没有状态改动，可安全丢弃。 */
export function recoverTransaction(stateDir) {
  const dir = txnDir(stateDir);
  if (!fs.existsSync(dir)) return { recovered: false };
  if (fs.existsSync(path.join(dir, COMMITTED))) {
    fs.rmSync(dir, { recursive: true, force: true });
    return { recovered: true, disposed: "committed" };
  }
  const manifest = readManifest(stateDir);
  if (!manifest) {
    fs.rmSync(dir, { recursive: true, force: true });
    return { recovered: true, disposed: "incomplete" };
  }
  const backup = new Set(manifest.files);
  const current = new Set(transactionFiles(stateDir));
  for (const rel of manifest.files) {
    const src = inside(path.join(dir, "files"), rel);
    const dst = inside(stateDir, rel);
    if (!fs.existsSync(src)) throw new Error(`superagent-mode: 事务备份缺文件 ${rel}`);
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    const tmp = dst + ".rollback.tmp";
    fs.copyFileSync(src, tmp);
    fs.renameSync(tmp, dst);
  }
  for (const rel of current) {
    if (!backup.has(rel)) fs.rmSync(inside(stateDir, rel), { force: true });
  }
  // 归档目录里由失败事务新建、备份时还不存在的文件也要撤掉。
  const ad = path.join(stateDir, "archive");
  try {
    for (const n of fs.readdirSync(ad)) {
      const rel = `archive/${n}`;
      if (n.endsWith(".json") && !backup.has(rel)) fs.rmSync(inside(stateDir, rel), { force: true });
      if (n.endsWith(".tmp")) fs.rmSync(inside(stateDir, rel), { force: true });
    }
  } catch (e) { if (e.code !== "ENOENT") throw e; }
  removeStateTemps(stateDir);
  fs.rmSync(dir, { recursive: true, force: true });
  return { recovered: true, restored: manifest.files.length, removedNew: [...current].filter((r) => !backup.has(r)).length };
}

/** 在 withFileLock 内调用；在任何状态写入之前拍下全部主状态和事件日志。 */
export function beginTransaction(stateDir) {
  const dir = txnDir(stateDir);
  if (fs.existsSync(dir)) {
    const r = recoverTransaction(stateDir);
    if (r.recovered) { /* 清理上一次崩溃窗口，继续新事务 */ }
  }
  fs.mkdirSync(path.join(dir, "files"), { recursive: true });
  // 首次写入时事件/主状态可能尚不存在：只备份实际存在者；恢复时按当前集合删除新生成文件。
  const files = transactionFiles(stateDir).filter((rel) => fs.existsSync(inside(stateDir, rel)));
  for (const rel of files) {
    const src = inside(stateDir, rel);
    const dst = inside(path.join(dir, "files"), rel);
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    fs.copyFileSync(src, dst);
  }
  const manifest = { version: 1, createdAt: new Date().toISOString(), pid: process.pid, files };
  const tmp = manifestPath(stateDir) + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(manifest, null, 2));
  fs.renameSync(tmp, manifestPath(stateDir));
  return manifest;
}

/** 提交点：COMMITTED 原子出现后，即使清目录失败，下次恢复也必须保留新状态。 */
export function commitTransaction(stateDir) {
  const dir = txnDir(stateDir);
  if (!fs.existsSync(dir)) return;
  const tmp = path.join(dir, COMMITTED + ".tmp");
  fs.writeFileSync(tmp, JSON.stringify({ at: new Date().toISOString(), pid: process.pid }));
  fs.renameSync(tmp, path.join(dir, COMMITTED));
  try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* 下次 recover 看到 COMMITTED 只清理，不回滚 */ }
}

/** 调用方已捕获业务异常；恢复失败会抛错，并把事务目录留在原地供人工检查。 */
export function rollbackTransaction(stateDir) {
  if (!fs.existsSync(txnDir(stateDir))) return { recovered: false };
  return recoverTransaction(stateDir);
}
