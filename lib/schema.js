/** 状态文件版本握手。只读旧版（缺字段）与明确拒绝未知 major，是同一份实现。 */
export const SCHEMA_VERSION = 2;

export function assertSchemaSupported(value, label = "state") {
  if (!value || typeof value !== "object" || value.schemaVersion == null) return "legacy";
  const v = value.schemaVersion;
  if (!Number.isInteger(v) || v < 1 || v > SCHEMA_VERSION) {
    throw new Error(`superagent-mode: ${label} schemaVersion=${JSON.stringify(v)} 不受支持（本版支持 1..${SCHEMA_VERSION}）`);
  }
  return v === SCHEMA_VERSION ? "current" : "legacy";
}

export function withSchema(value) {
  return { ...value, schemaVersion: SCHEMA_VERSION };
}
