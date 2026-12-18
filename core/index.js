/** core 子插件：随 preset 作用域注册模式工具与手册。 */
import { createStore, defaultStateDir } from "../lib/store.js";
import { registerTools } from "./tools.js";
import { registerPrompt } from "./prompt.js";
import { resolveLocale } from "./i18n.js";
import { createAcceptanceCommand } from "./acceptance-command.js";
import { createEndCommand } from "./end-command.js";
import { createReworkCommand } from "./rework-command.js";
import { createRecheckCommand, createVoidCommand } from "./receipt-command.js";
import { appendSamWorkitemEvent, installSamWorkitemsProjection } from "./projection.js";
import { AutoAcceptCoordinator } from "./auto-accept/coordinator.js";
export { SCHEMA_VERSION, getPublicSnapshot, SNAPSHOT_API_VERSION } from "./contract.js";
export { resolveStateDir, defaultStateDir, stateDirWarnings } from "./paths.js";
export { LOCALES, normalizeLocale, resolveLocale } from "./i18n.js";

export const inject = ["tools", "systemPrompt"];

export function apply(ctx, config) {
  const locale = resolveLocale(config?.locale, ctx);
  // One store per plugin instance, shared by the model tools and the host
  // slash command. Creating two stores would give each its own writer lock;
  // createStore itself does no I/O, so lifting it out of the effect is safe.
  const store = createStore(config?.stateDir ?? defaultStateDir());
  // Phase 1 shadow coordinator: root-only binding, no acceptance writes. The
  // services are injected optionally so CLI hosts without them still load.
  const autoAcceptCoordinator = new AutoAcceptCoordinator({ store, stateDir: config?.stateDir ?? defaultStateDir() });
  for (const serviceName of ["subagents", "agents"]) {
    ctx.inject([serviceName], (scope) => {
      autoAcceptCoordinator[serviceName] = scope[serviceName];
      scope.effect(() => () => {
        if (autoAcceptCoordinator[serviceName] === scope[serviceName]) autoAcceptCoordinator[serviceName] = null;
      }, `superagent-mode: autoAccept ${serviceName} bridge`);
    });
  }
  // Optional: the CLI host can load the core tools without a projection
  // service. Its inject callback then never runs and the tools behave as before.
  installSamWorkitemsProjection(ctx);
  // Optional too: without a sessions service we cannot copy a cross-session
  // worker mutation to its owner, and the owner simply keeps its tool-result
  // projection until the service becomes available.
  let sessions = null;
  ctx.inject(["sessions"], (scope) => {
    sessions = scope.sessions;
    scope.effect(() => () => {
      if (sessions === scope.sessions) sessions = null;
    }, "superagent-mode: work-item owner session bridge");
  });
  // The human acceptance path is a host slash command, never an agent tool:
  // only a person typing it in the composer can submit a verdict. Like the
  // projection, this service is optional on CLI hosts.
  ctx.inject(["commands"], (scope) => {
    scope.effect(() => {
      const disposeAcceptance = scope.commands.register(createAcceptanceCommand(store, {
        locale,
        publishItem: (item) => appendSamWorkitemEvent(sessions, item),
      }));
      const disposeEnd = scope.commands.register(createEndCommand(store, {
        locale,
        publishItem: (item) => appendSamWorkitemEvent(sessions, item),
      }));
      const disposeRework = scope.commands.register(createReworkCommand(store, {
        locale,
        publishItem: (item) => appendSamWorkitemEvent(sessions, item),
      }));
      const disposeRecheck = scope.commands.register(createRecheckCommand(store, {
        locale,
        publishItem: (item) => appendSamWorkitemEvent(sessions, item),
      }));
      const disposeVoid = scope.commands.register(createVoidCommand(store, {
        locale,
        publishItem: (item) => appendSamWorkitemEvent(sessions, item),
      }));
      return () => {
        if (typeof disposeAcceptance === "function") disposeAcceptance();
        if (typeof disposeEnd === "function") disposeEnd();
        if (typeof disposeRework === "function") disposeRework();
        if (typeof disposeRecheck === "function") disposeRecheck();
        if (typeof disposeVoid === "function") disposeVoid();
      };
    }, "superagent-mode: human commands");
  });
  ctx.effect(() => {
    const disposeTools = registerTools(ctx, store, {
      locale,
      onProjectionItem: (item) => appendSamWorkitemEvent(sessions, item),
      autoAcceptCoordinator,
    });
    const disposePrompt = registerPrompt(ctx, { locale });
    return () => {
      disposeTools();
      disposePrompt();
      try { void autoAcceptCoordinator.dispose(); } catch { /* best effort */ }
    };
  }, "superagent-mode/core");
}
