# Super Agent Mode

**A self-disciplined ledger and advisory checks for long, single-user tasks in DeepSeek Harness.** Two agent presets, four governance tools, one interactive work-item dock, and one field manual — all kept in readable local files.

[简体中文](README.zh-CN.md) · [Technical reference](docs/reference.md) · [中文技术参考](docs/reference.zh-CN.md)

## Read this first

- **Advisory, not a gate.** `rules_check` returns advice; it never blocks a host write. `requested`, `authorization`, and `verified` are agent self-reports. Only the host can enforce permission before a tool call.
- **A receipt, not acceptance.** `workitem done` submits a structured claim and its evidence and remains `unverified` until a person records a verdict. The dock sends **Accept** / **Reject** through the host `/sam-review` command with an optional acceptance note, bound to the current revision. That records a local user verdict; it is not a cryptographic signature or proof that the evidence is true.
- **A single-user local tool.** Not multi-tenant, not a compliance control, not tamper-proof. Its conversation dock records human verdicts only through that host command, and the package registers no HTTP routes.

## At a glance

| Surface | What it does |
|---|---|
| preset `superagent-mode` | The manually selected **Super Agent Mode** preset: persona, tool surface, and the `core` child plugin. |
| preset `superagent-worker` | The executor preset used for delegated work; not offered for manual selection. |
| `rules_check` | Advisory admission check. An explicit request with a verbatim `quote` becomes `explicit`; a request without a quote becomes `needs_human`; a rule hit becomes `record-only`; a miss or broken rule store becomes `deny`. It always reports `enforced:false`, `verified:false`, and `selfReported:true`. |
| `workitem` | Ledger actions: `open`, `assign`, `progress`, `done`, `fail`, `list`. The stored state machine is `open → assigned → working → blocked → done \| failed`, but the public tool has no action that sets `blocked`; only stored or legacy records carry it. `assign`/`progress`/`done`/`fail` require `expectedRevision`; `open` needs structured `authorization` and returns the first revision. `done` needs structured evidence; `fail` needs a `reason`. |
| `attention` | Human-action attention items: add, clear with a required receipt, and list. Items deduplicate and age, but never auto-archive. |
| `mode_status` | A one-screen health summary: work counts and focus, quality gaps, attention counts and aging, rule-store state, event-chain and state-digest status, schema version, state directory, paused state, and path warnings. |
| SAM work-item dock | A collapsible `conversation.input.dock` panel fed by the `samWorkitems` session projection. It distinguishes host-observed evidence, the model's self-report, and independent acceptance. Eligible `done` items show **Accept** / **Reject** with an optional acceptance note; the action submits `/sam-review` through the host command service. |

## Architecture

![Super Agent Mode component architecture: DSH host presets, the core child plugin with four governance tools, the local ledger, and the interactive SAM work-item dock](docs/architecture.svg)

The bundle inserts two presets. `superagent-mode` is the manual mode; `superagent-worker` is its delegate executor. Both mount the same `superagent-mode-core` child plugin, which registers four governance tools and injects the field manual, and both mount `@deepseek-ai/dsh-tool-todo` so the native task list can plan the current turn alongside the durable `workitem` ledger, with `reminder: { enabled: true, intervalSteps: 8 }` enabled so a stale list gets a `todo-reminder` before the next step. The patch also activates the package root as an intentionally no-op Host plugin: DSH scans `dsh.client` metadata only on active package-root Loader entries, and this entry lets the Web client load `client.js`. The ledger is local JSON files; the Web client adds one dock whose review actions call the host `/sam-review` command. The package registers no HTTP route. Host tools such as `bash`, `read` / `write`, and `subagent` remain a separate tool surface. The optional `@resido/dsh` peer is not part of this loop.

## One loop, five moves

![Super Agent Mode operating loop: orient, check, open, advance, close](docs/flow.svg)

1. **Orient** — `mode_status` shows what is in flight, what needs a person, and whether the ledger is healthy. Start from the local ledger rather than reconstructing state from chat.
2. **Check** — `rules_check` leaves an admission recommendation with a `decisionId`. A rule hit is still only `record-only`: open a work item, but do not act before explicit human approval.
3. **Open** — `workitem open` records the request and a structured authorization basis, with a verbatim quote for `explicit`.
4. **Advance** — `workitem progress` records what happened and what comes next. From the first transition after `open`, send the item's current `expectedRevision`.
5. **Close** — `workitem done` takes a non-empty summary plus artifacts, checks, or references. It means submitted for review, not accepted. `workitem fail` records a reason instead.

`workitem list` and `verify --state` sit outside the loop. `list` is read-only and needs no `expectedRevision`. `verify --state` is a read-only CLI diagnostic that reconciles the hash-chained event log with the current state; it is not a review or acceptance step. A fresh session reads the ledger, not the conversation history.

The arrows show a common path, not an enforced sequence. `mode_status` and `rules_check` are optional, and `open` may go directly to `done` or `fail`. `open` does not take an `expectedRevision`; each later `assign` / `progress` / `done` / `fail` takes the current revision. Agents ask for help with `attention`; the public tool cannot set `blocked`.

`attention` carries interruptions for a human: a decision, review, help, or approval. Ask one specific question at a time, and clear the item with an evidence-backed receipt once it is answered. The field manual asks the agent to follow this discipline; it does not enforce it.

## SAM work items are the task surface

Both superagent presets mount `@deepseek-ai/dsh-tool-todo`, so the native Todo and `workitem` coexist. They serve different layers: the todo list plans the current turn, while work items are the session's durable delivery surface. Both presets enable the native reminder with `reminder.enabled: true` and `intervalSteps: 8` (`maxReminderChars` keeps the host default of 16384). While the latest list still has unfinished items, after 8 assistant steps without a Todo write or a delivered reminder, one `todo-reminder` is injected before the next step; any Todo write or delivered reminder resets the count, and an empty or fully completed list disarms it. The reminder is advisory: rule 8 of the field manual asks multi-step work to rewrite the whole list right after every milestone and, on a reminder, reconcile it with actual progress (use `todos: []` when the list no longer helps) without repeating the reminder text to the user. A checklist item is not mirrored as a work item, and marking a todo complete is never evidence for `workitem done` or acceptance.

The dock renders the current session's `samWorkitems` projection. Its input is the session event log, not `workitems.json`: matching `workitem` tool calls/results feed same-session work, and a successful cross-session mutation is appended to the owner's session as the host plugin record `plugin:super-mode/sam-workitem`. Only items whose `sessionId` matches the owner session are shown. Pending calls stay internal and never reach the view.

Open a work item to see progress, the evidence snapshot, independent acceptance (if present), and the model's structured self-report. Those layers remain separate: host-observed evidence proves only what the host checked (for example file existence or a SHA-256 match), and `workitem done` still means submitted and `unverified` until a person reviews it. The evidence badge names the observed state: **Evidence checked · N** for a checked snapshot, **No evidence snapshot** when the host left none, or **Legacy record · not verifiable** for an old record the host cannot check. None of these badges is acceptance; a submitted item remains **Awaiting human review** until an independent verdict is recorded. The explanatory note appears only for a checked snapshot.

For an eligible `done` item, expand it, optionally enter an acceptance note, and choose **Accept** or **Reject**. The note is optional: leaving it empty still records the verdict, and the archived view shows that no note was provided. The dock calls `remote.commands.execute(sessionId, '/sam-review <id> <verdict> <revision> [note]')`. The command creates an acceptance record with `by:"local-user"` and the host-provided `commandId`, then refreshes the session projection. A missing command ID or a rejected command leaves the record unchanged and the dock shows the error inline. The verdict stays bound to the revision; later changes make it `stale-acceptance`. This is the human host path, not an agent tool. The ledger remains authoritative after a reload and is read through the tools.

## Automatic-accept shadow review (Phase 1, experimental, off by default)

Phase 1 is shadow-only: after a root session explicitly binds `autoAccept:{policyId}` on `workitem open`, `done` gathers host-selected material, runs mechanical checks, and starts a tool-less `superagent-reviewer` for a structured review. Results go only to separate 0600 logs under `${stateDir}/auto-accept-shadow/`; it **never writes human acceptance, `reviews`, projections, or UI**, and `done` remains **Awaiting human review**. The default `policies:{}` enables nothing; use it only in trusted repositories. See the [technical reference](docs/reference.md#automatic-accept-shadow-review-phase-1-experiment-off-by-default) for the policy file, binding rules, fail-closed paths, and upgrade checks.

## See it

These are **synthetic, illustrative renderings**, not screenshots of a real account. The first shows `mode_status` in English; the same view is also [available in 简体中文](docs/effect-mode-status.zh-CN.png). Both mode_status images render text produced by the real `renderSnapshot()` and are reproducible with `node tools/render-mode-status.mjs`; page height comes from the live DOM's `scrollHeight` measured over CDP.

![A mode_status health summary in English](docs/effect-mode-status.en.png)

`workitem done` returns a receipt: a summary, evidence references and check results. Its state stays `unverified`, and the independent acceptance field stays `null`.

![A structured workitem done receipt with evidence and an unverified state](docs/effect-workitem-receipt.en.png)

The dock is fed by the session projection, not `workitems.json`. Its expanded view keeps host-observed evidence, agent self-report, and independent acceptance separate, and shows the acceptance form for an eligible `done` item. Synthetic data: [English](docs/effect-workitem-dock.en.png) · [简体中文](docs/effect-workitem-dock.zh-CN.png).

The dock matches the composer card's width and centre. Its top handle resizes the height by drag (arrow keys also work; double-click returns to content-fitted auto), and the chosen height survives a reload up to half the conversation scroller. Expanding a record pins the panel's top edge and puts new content in the dock's own scroll area; collapsing the last record releases the pin and restores the effective height from before expansion (content-fitted auto when no manual height was chosen). Accepted and legacy records are grouped as 34px compact rows. A legacy row always carries its not-acceptable badge, while its explanation and empty evidence snapshot appear only when expanded. The working status icon spins by default and stops under `prefers-reduced-motion`.

An **in progress** or **blocked** item also offers **End task** in its expanded view. It submits `/sam-end <workitem id> [reason]` through the host command service and records a terminal `cancelled` state with `endedBy: "local-user"` and the host command ID. Unlike `done`, this needs no revision from the agent and never creates an acceptance or counts as completed. The action takes effect immediately, and the dock says so if the session projection could not be refreshed; the ledger remains authoritative. A repeated request for an already-terminal item is a no-op. The width observer lives above the composer's approval fallback wrapper, so hiding that wrapper for a pending approval no longer leaves the dock stuck at its old width.

The dock follows the host theme: its light palette is the default, and `body[data-ds-dark-theme]` switches the panel, expanded detail, acceptance form and collapsed header to the matching dark palette. The header's collapse button turns the dock into a single 42px row that keeps the title, counts where width allows and the expand control. Its bottom edge stays exactly where the expanded panel's bottom edge was: the row moves down as the bottom-anchored composer absorbs the change, so it never covers the composer. It hides its body, resizer and feedback. The `superagent-mode:sam-panel-collapsed.v1` preference survives reload. Collapsing and reopening in the same mount also keeps the open row and pinned height, while reopening after a reload clears the preference and returns to automatic height. Counts are hidden in the collapsed row at 620px and below.

The synthetic-data CDP audit keeps 80 dynamic checks, including both computed palettes, contrast, collapsed bottom-edge geometry at six widths, persisted state, the cold-boot settling-phase realignment, the approval-takeover hide/restore/reconnect sequence, and the three evidence badge states with their conditional note, in [ui-workitem-dock-report.json](docs/ui-workitem-dock-report.json).

![The SAM work-item dock, expanded to show evidence, self-report, and the acceptance form](docs/effect-workitem-dock.en.png)

Diagrams (SVG): [architecture](docs/architecture.svg) · [workflow](docs/flow.svg) · [中文架构图](docs/architecture.zh-CN.svg) · [中文运行流程](docs/flow.zh-CN.svg). PNG renders: [English architecture](docs/architecture.png) · [English workflow](docs/flow.png) · [中文架构图](docs/architecture.zh-CN.png) · [中文运行流程](docs/flow.zh-CN.png).

## Install

Install `@ziyingzhishang/dsh-super-mode@1.1.0` from npm into the desktop profile.

1. In `~/.dsh/profiles/desktop/package.json`, add the dependency and register the bundle. Keep the profile's existing keys:

   ```jsonc
   {
     "dependencies": {
       "@ziyingzhishang/dsh-super-mode": "^1.1.0"
     },
     "dsh": {
       "profile": {
         "bundles": ["@ziyingzhishang/dsh-super-mode"]
       }
     }
   }
   ```

2. From the desktop profile directory, run `pnpm install`, then fully quit and reopen DSH (Cmd+Q → reopen).
3. Create a new session and select `超级智能体模式` (the mode preset) manually. The second preset, `超级智能体执行器`, is reserved for delegation.

For local development, clone the repository and use an absolute `link:` path instead of the version: `"@ziyingzhishang/dsh-super-mode": "link:/absolute/path/to/dsh-super-mode"`, then run `pnpm install`.

`dsh.bundle.patch` points at `cordis.patch.yml`, which inserts the two presets plus the no-op package-root Host entry that enables `dsh.client` discovery. The core read surface is exported from `@ziyingzhishang/dsh-super-mode/core`. `@resido/dsh` is an optional peer; not installing it does not affect use of the preset. `@deepseek-ai/dsh-session-store` is also an optional peer: it declares that the host provides this module, allowing DSH's linked-import runtime to resolve the bare import for `appendPluginRecord`. Without the peer declaration the acceptance verdict is still saved, but the owner-session projection is not refreshed.

## Language and locale

English and 简体中文 ship in the same package: tool descriptions, the injected field manual, package metadata, and the documentation. Locale resolution is:

1. an explicit `locale` in the core plugin's `config` (`"en"` or `"zh"`);
2. the DSH host locale preference;
3. the OS locale;
4. English.

`zh-*` and `en-*` tags normalize to their base locale. To pin the language in a profile you control, set `locale` on the `superagent-mode-core` child in **both** presets:

```yaml
- id: superagent-mode-core
  name: '@ziyingzhishang/dsh-super-mode/core'
  config: { locale: en }
```

This localizes the agent-facing prose. Stored JSON keys, tool names, and status tokens remain stable contract values.

## Is it for you?

- The review baseline is **1 user, 2 working directories, ~14.6 days, 92 of 291 work items retained, and done:failed = 87:0.** This is not large-sample evidence of effectiveness.
- It is for multi-step work with dependencies and an acceptance edge that resumes across turns. For short, read-only, or one-shot tasks it is pure overhead; do not use it just to use it.
- `attention` means **human-action attention**, a different object from Resido's context "attention budget".
- The SAM work ledger does not absorb DSH todos, team tasks, or board tasks. v1.1.0 does not provide a unified ledger or automatic mirroring.
- Do not describe this as broadly applicable, multi-user, a team-permission system, a compliance audit, or tamper-proof. `verified:false` means no host proof was obtained locally.

## Verify and develop

```bash
npm test                                             # smoke + projection/publication + client render tests
npm run verify:ui                                    # dynamic DOM checks: six-viewport layout + dock interaction, theme, collapse, persistence and motion
npm run verify -- ~/.dsh/superagent-mode            # read-only event-chain validation
npm run verify -- ~/.dsh/superagent-mode --state    # chain + byte-level state-digest reconciliation
npm run bootstrap -- ~/.dsh/superagent-mode         # one-time migration for an older chain
```

`verify` is read-only and exits non-zero on a broken chain. Only run `bootstrap` after reading the documented migration contract. The full schemas, failure modes, and guarantees are in the [technical reference](docs/reference.md).

## Documentation

- [English technical reference](docs/reference.md) · [中文技术参考](docs/reference.zh-CN.md)
- [English architecture diagram](docs/architecture.svg) · [English workflow](docs/flow.svg) · [中文架构图](docs/architecture.zh-CN.svg) · [中文运行流程](docs/flow.zh-CN.svg)
- [Changelog](CHANGELOG.md) · [History gaps](HISTORY-GAPS.md) · [License (MIT)](LICENSE)
