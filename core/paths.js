/** 公开路径解析入口；唯一实现留在 store.js，避免两套 stateDir 规则漂移。 */
export { resolveStateDir, defaultStateDir, stateDirWarnings } from "../lib/store.js";
