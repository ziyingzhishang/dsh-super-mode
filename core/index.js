/** core 子插件：随 preset 作用域注册模式工具与手册。 */
import { createStore, defaultStateDir } from "../lib/store.js";
import { registerTools } from "./tools.js";
import { registerPrompt } from "./prompt.js";

export const inject = ["tools", "systemPrompt"];

export function apply(ctx, config) {
  ctx.effect(() => {
    const store = createStore(config?.stateDir ?? defaultStateDir());
    const disposeTools = registerTools(ctx, store);
    const disposePrompt = registerPrompt(ctx);
    return () => {
      disposeTools();
      disposePrompt();
    };
  }, "superagent-mode/core");
}
