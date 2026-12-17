/** 纯工具函数：字符串/对象/路径/时间解析（无副作用，不依赖 stateDir）。 */
import path from "node:path";

export function normCwd(v) {
  if (v == null) return null;
  const s = String(v).trim();
  if (!s) return null;
  try {
    const resolved = path.resolve(s);
    return resolved.length > 1 ? resolved.replace(/[\\/]+$/, "") : resolved;
  } catch {
    return s.replace(/[\\/]+$/, "") || null;
  }
}

export function parseIsoMs(v) {
  const ms = Date.parse(String(v || ""));
  return Number.isFinite(ms) ? ms : 0;
}

/** 归档月份分区：可解析 ISO 时间戳（YYYY-MM 前缀且月份 01–12）返回其年月；否则确定性归入 `unknown`（不回退「当前月」，避免归档边界随运行日期漂移）。 */
export function monthBucket(iso) {
  const s = String(iso ?? "");
  const m = /^(\d{4})-(\d{2})/.exec(s);
  if (!m) return "unknown";
  const month = Number(m[2]);
  if (month < 1 || month > 12) return "unknown";
  return m[0];
}

export function isPlainObject(v) {
  return v !== null && typeof v === "object" && !Array.isArray(v);
}

export function nonEmptyText(v) {
  return typeof v === "string" && v.trim().length > 0;
}

export function contractError(message) {
  return new Error(`superagent-mode: ${message}`);
}

export function artifactReference(a) {
  for (const key of ["path", "url", "ref", "command"]) {
    if (nonEmptyText(a?.[key])) return a[key].trim();
  }
  return null;
}
