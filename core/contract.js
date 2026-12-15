/** 跨仓公共读面：只读、无全量正文、带契约版本；未知 schema 的拒绝由读取方承担。 */
import { createStore, resolveStateDir } from "../lib/store.js";
import { SCHEMA_VERSION } from "../lib/schema.js";

export { SCHEMA_VERSION };

export const SNAPSHOT_API_VERSION = "1";

export function getPublicSnapshot(stateDir = resolveStateDir()) {
  // 纯读面：不能因为调用 snapshot 就在不存在的目录里创建 stateDir。
  const snapshot = createStore(stateDir, { readOnly: true }).snapshot();
  return {
    ...snapshot,
    apiVersion: SNAPSHOT_API_VERSION,
    schemaVersion: SCHEMA_VERSION,
  };
}
