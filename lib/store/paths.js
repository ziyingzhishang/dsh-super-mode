/** 状态目录唯一解析器（纯函数，便于测试与跨仓复用）。 */
import os from "node:os";
import path from "node:path";

/** 唯一目录解析器：显式参数 > SUPERAGENT_MODE_DIR > DSH_HOME/superagent-mode > ~/.dsh/superagent-mode（便于测试与跨仓复用）。 */
export function resolveStateDir(...args) {
  let override, env = process.env, home = os.homedir();
  if (typeof args[0] === "string") override = args[0];
  else if (args[0] && typeof args[0] === "object") {
    override = args[0].stateDir;
    env = args[0].env ?? env;
    home = args[0].home ?? home;
  }
  if (override) return path.resolve(String(override));
  if (env.SUPERAGENT_MODE_DIR) return path.resolve(String(env.SUPERAGENT_MODE_DIR));
  if (env.DSH_HOME) return path.resolve(String(env.DSH_HOME), "superagent-mode");
  return path.resolve(home, ".dsh", "superagent-mode");
}

export function defaultStateDir(env = process.env, home = os.homedir()) {
  return resolveStateDir({ env, home });
}

/** 两个环境变量都设却指向不同目录时可见提示；优先级仍按 resolveStateDir 执行。 */
export function stateDirWarnings(env = process.env) {
  const warnings = [];
  if (env.SUPERAGENT_MODE_DIR && env.DSH_HOME) {
    const explicit = path.resolve(String(env.SUPERAGENT_MODE_DIR));
    const derived = path.resolve(String(env.DSH_HOME), "superagent-mode");
    if (explicit !== derived) {
      warnings.push(`SUPERAGENT_MODE_DIR=${explicit} 覆盖了 DSH_HOME 推导目录 ${derived}`);
    }
  }
  return warnings;
}
