# Super Agent Mode — technical reference

The full contract: state store, schema, authorization, event chain, transactions, acceptance, and known limits. For the quickstart, installation, and screenshots, see [README.md](../README.md).

[中文技术参考](reference.zh-CN.md) · [Repository entry](../README.md)

## Validity (read first)

- Review baseline: **1 user, 2 working directories, an approximately 14.6-day run-in period, 92 of 291 work items retained, done:failed = 87:0.** This is not large-sample evidence of effectiveness.
- Recommended only for multi-step work with dependencies and an acceptance edge that resumes across turns. **Short tasks, read-only tasks, and one-shot tasks are net overhead**; do not use it just to use it.
- Do not claim broad applicability, multi-user support, team permissions, compliance auditing, or tamper resistance. `verified:false` means no host proof was obtained locally.
- SAM's **attention means human-action attention**; it is not Resido's context-budget attention.
- Ledger boundary: SAM work items do not absorb DSH todos, team tasks, or board tasks. v1.1.0 does not provide a unified ledger or automatic mirroring.

## What ships

| Part | Description |
|---|---|
| preset `superagent-mode` | **Super Agent Mode**, selected manually. Persona, tool surface, and the `core` child plugin. |
| preset `superagent-worker` | **Super Agent Executor**, used for delegated work and not offered for manual selection. |
| `superagent-mode-core` | Mounted within both preset scopes: registers four tools, injects the field-manual system-prompt section, and, when the host provides a `commands` service, registers the human `/sam-review` slash command. |
| package root `@ziyingzhishang/dsh-super-mode` | An intentionally no-op Host plugin (`index.js`). Its active Loader entry lets `dsh-client-modules` scan `dsh.client` and add `client.js` to the Web boot manifest. |
| tool `rules_check` | **Admission advice (advisory, not a gate).** `requested:true` + `quote` → `explicit`; no quote → `needs_human`; rule hit → `record-only`; miss or broken rule store → `deny`. Output always carries `enforced:false`, `verified:false`, and `selfReported:true`, and records a `decisionId` for later reference. |
| tool `workitem` | Public actions are `open`, `assign`, `progress`, `done`, `fail`, and `list`. The stored state machine is `open → assigned → working → blocked → done \| failed`, but the public tool cannot set `blocked`. `open` requires structured `authorization`; `assign` needs `assignee`; `done` needs structured evidence; `fail` needs a `reason`. `assign`/`progress`/`done`/`fail` require `expectedRevision`; `open` returns it. |
| tool `attention` | Human-action items: add, clear with a required receipt, and list. Items deduplicate and age; they are never auto-archived. |
| tool `mode_status` | One-screen health summary: work counts and focus, quality gaps, attention counts and aging, rule-store status, event-chain and state-digest status, schema version, state directory, paused state, and path warnings. |
| Web `client.js` | Registers the localised `SamWorkitemDock` in `conversation.input.dock` and reads the `samWorkitems` projection. The inbox groups items into **Open** / **Accepted** / **Legacy**, opens one at a time into a tabbed detail view (Summary, Evidence, Records) and keeps **Accept** / **Return for changes** plus an optional acceptance note in a fixed decision bar. It sends verdicts through the host command service and has no direct ledger or HTTP access. |
| host projection `samWorkitems` | A session-scoped pure fold of `workitem` tool results and `plugin:super-mode/sam-workitem` records. It feeds the dock without reading or writing the ledger. |

## SAM work-item projection and interactive dock

Both superagent presets mount `@deepseek-ai/dsh-tool-todo`, so the native Todo and `workitem` coexist. The todo list plans the current turn; work items are the session's durable delivery surface. Both enable the native reminder (`reminder.enabled: true`, `intervalSteps: 8`, with `maxReminderChars` at the default 16384): while the latest list still has unfinished items, after 8 assistant steps since the last Todo write or delivered reminder, one `todo-reminder` is injected before the next step; any Todo write or delivered reminder resets the count, and an empty or fully completed list disarms it. Rule 8 of the field manual asks for a whole-list refresh right after every milestone and a reconciliation on a reminder, clearing with `todos: []` when the list no longer helps. The dock does not mirror checklist items into SAM, and a completed todo is never evidence for a work-item verdict. `workitem` remains the task object for delivery.

### Projection contract

`createSamWorkitemsProjection()` contributes key `samWorkitems` with `stateVersion: 2`. `init(header)` scopes it to `header.id`. State is `{ownerSessionId, items, pending, asOfSeq, asOfAt}`; `wire.summary` is `false`, and `wire.view()` exposes only `{ownerSessionId, items, asOfSeq, asOfAt}`. The schemas are dependency-free objects with `.parse`; invalid states or views throw. Legacy `done` items whose `result` is a string are folded as `{summary, legacy: true}` with `verification.state: "legacy-unverified"`; the fold reads both `workitem` tool results and owner-session plugin records, and the state-version bump invalidates caches written before this normalization.

- `tool/call` with `name: "workitem"` records its `callId` in internal `pending`. A matching `tool/result` clears it, reads the first complete JSON value from message text, and accepts a single item, an `items[]` wrapper, or an `ok`/`item` envelope. Only items whose `sessionId` matches the owner are kept. Other calls, unrelated events, malformed text, and stale revisions are no-ops.
- A successful cross-session mutation cannot be seen in the owner's tool results, because it was logged in the worker session. The tool wrapper therefore publishes each changed foreign-owner item into the owner session with the host's `appendPluginRecord(session, "plugin:super-mode/sam-workitem", {item})` API. It does not use a normal session append or read another session's log. Publication failure is logged and does not turn a successful ledger write into a failed tool result.
- The fold accepts only that plugin type, only the owner's `sessionId`, items up to the latest revision (the same revision is a no-op), and otherwise skips malformed records. `pending` never enters the client view and cannot leak into the dock.
- Projection is reconstruction from this session's event log, not a second source of truth. The dock can be empty for a session with no matching events; the ledger remains authoritative and is read through `mode_status` and `workitem` after reload or in another session.

### Client contract

`package.json` declares `dsh.client` (`platform: "web"`, `immediately`, and injections for `slots` and `locale`), plus `./client` and `./icon` exports and bundle `meta.title` / `meta.description`. The patch also inserts the no-op package-root Host plugin so this metadata is discovered: `dsh-client-modules` scans `dsh.client` only on active package-root Loader entries. With that entry present, `client.js` registers the `zh`/`en` dictionaries and the slot entry `conversation.input.dock` / `sam-workitems`; `locale/zh.json` and `locale/en.json` supply bundle metadata. The client module's own `inject` list requests `remote` and `remote.commands`; the acceptance and end-task forms call `remote.commands.execute(sessionId, line, attachments)`. The client has no direct ledger or HTTP access.

- The dock is hidden when the view has no items. Otherwise one collapsible header sits above a three-tab inbox: **Open**, **Accepted** and **Legacy** (translated labels; `active`, `accepted`, `legacy` internally), each with its item count. Inside Open, rows are ordered by what needs attention: awaiting review, rejected, working, blocked, failed, then cancelled, with `updatedAt` descending inside a status (ID descending as the tie-breaker). Accepted and Legacy are their own tabs; legacy rows are read-only. Rows are native buttons (`data-sam-open`), not disclosure elements. Pending calls are not in the view and the dock does not read them.
- Opening a row replaces the list with one detail view; the dock keeps a single detail at a time. Its header shows the status badge, ID, update time, title and a contextual explanation (what is being handed over, why it was rejected, or the legacy/read-only note). Three tabs follow: **Summary** for the model's structured self-report (summary, artifacts, checks, limitations, references), **Evidence** for the host-observed snapshot, and **Records** for progress plus audit details (revision, session, update time, verification state, acceptance, host command ID). `.samx-detail-scroll` is the only content scroller; the tab bar stays above it and the decision bar below it.
- A file artifact opens in the right sidebar, and a URL artifact prefers the same sidebar; the detail stays open after either a successful or a failed attempt. Success adds an **Opened** badge only to the clicked artifact row, while failure puts the error beneath that same row. This feedback never uses the panel's top tip strip and never appears on another artifact row.
- Evidence keeps the store's host-observed facts (`exists`, `sha256`, `hashMatches`, `hashError` found at `done`) and never implies correctness of the work. The evidence badge always names the observed state: `Evidence checked · N` for a non-empty snapshot, `No evidence snapshot` for a submitted item without one, or `Legacy record · not verifiable` for an old record the host cannot check. Only a checked snapshot renders the explanatory note that evidence is not an acceptance verdict. `done` stays unverified until an independent acceptance record exists.
- A done item keeps its verification state visible (`unverified`, `accepted`, `rejected`, or legacy state). When an acceptance record exists, a banner above the tabs shows its verdict, note, author (`byType` user/host and name), time and basis revision; the Records audit shows the full acceptance details and host command ID, or says that none is recorded. Acceptance remains separate from self-report and evidence: a submitted item without one still says `done` is unverified.
- For an eligible `done` item that is awaiting review or was rejected (integer revision, object result, non-legacy verification, and evidence array), a fixed decision bar below the tabs shows **Accept** and **Return for changes**, the current revision the verdict will bind to, and a disclosure for the optional acceptance note (collapsed while empty). An empty note does not disable either button; the host still receives a valid verdict. While the call is in flight both buttons are locked and disabled. A failed or rejected command stays in the detail with its draft and shows the error inline; success closes the detail, clears the note, shows the host command text as feedback and returns to the list. Accept resets the Open list scroll to the top and focuses its first row (or the tab when none remain); reject restores the list position and focuses the rejected row. A rejected item can be reviewed again from its detail. An archived acceptance with an empty note says that no acceptance note was provided.
- The dock's width and centre follow the adjacent composer card. The list is content-height by default. Its top handle resizes it by pointer drag or keyboard (ArrowUp/ArrowDown step, Home/End jump to the limits, double-click restores automatic), with `role="separator"` and a hint. A manual height is stored under `superagent-mode:sam-panel-height.v1` in `localStorage` and survives reload; the visible cap is half the conversation scroller's height (`Math.floor(clientHeight * 0.5)`), so a shorter window clamps the view without erasing the stored preference. Opening a detail hides the resizer and lifts the budget to `min(610px, 70vh)` (`min(620px, 76vh)` at 700px and below), independent of the list cap; returning to the list restores its manual height. List scroll is remembered while a detail is open, the detail scroll resets when opening or changing tabs, and the tab's heading is parked at the top when that tab has enough content to scroll. The working status icon rotates linearly and infinitely at 1.6s, and stops under `prefers-reduced-motion: reduce`.
- The dock follows the host's theme state without a switch of its own: `.sam-panel` defaults to its light `--sam-*` palette, and `body[data-ds-dark-theme] .sam-panel` replaces it with the dark palette plus `color-scheme: dark`. The palette covers the shell, detail view, tabs, form controls, feedback and collapsed shadow. The audit checks the computed colors of live surfaces and 19 primary copy/control token pairs at 4.5:1 or better in both themes; faint and decorative tokens are outside that contrast guarantee.
- Keyboard and announcement contract: the inbox tablist and the detail tablist use `role="tab"` / `role="tabpanel"` with roving `tabIndex`; ArrowLeft/ArrowRight wrap, Home/End jump to the ends, and moving activates the destination tab. A row opens with Enter/Space, focus moves to **Back**, and Escape closes a detail and returns focus to the originating row with the list scroll position restored. The optional-note disclosure exposes `aria-expanded` and `aria-controls`; feedback is a polite `status` on success and an assertive `alert` on error. The layout audit requires every visible control to be at least 32px in each direction (44px at 700px and below), labels at least 12px and primary copy at least 14px.
- The header's collapse control carries `aria-expanded` and `aria-controls="sam-panel-body"` and toggles `.is-collapsed`. The expanded header shows a downward chevron (click to collapse), and the collapsed row shows an upward chevron (click to expand). The collapsed dock is 42px high, follows the composer's width and centre, and keeps the expanded panel's bottom edge exactly in place. It has `margin-bottom: 0` and no negative offset: the bottom-anchored composer absorbs the removed height as space above itself, so the row moves down and the normal stack gap is preserved with no overlap. It hides the body, `.samx-detail`, feedback and resizer while keeping the current list or detail mounted; the collapsed summary shows active and accepted counts. Counts are hidden in the collapsed row at 500px and below. The preference is stored as `"1"` under `superagent-mode:sam-panel-collapsed.v1` and removed on expansion. Collapsing and reopening in the same mount keeps the current view and scroll positions, while expanding after a reload starts in the list at automatic list height. The manual height preference remains separate under `superagent-mode:sam-panel-height.v1`.

### Human acceptance command

`/sam-review <workitem id> <accepted|rejected> <revision> [note]` is registered by `superagent-mode-core` only when the host exposes a `commands` service. The first three arguments are required. The note is optional and may contain multiple words; when omitted or whitespace-only it is recorded as `note: ""`. It is a host slash command, not an agent tool or an HTTP route. A button click and typing the command in the composer reach the same handler.

### Manual end command

`/sam-end <workitem id> [reason]` is registered alongside `/sam-review`. The reason is optional and may contain multiple words. It writes a terminal `cancelled` state through `store.endWorkitem()` with `endedBy: "local-user"` and the invocation's host-provided `commandId`; it needs no `expectedRevision` from the agent, creates no acceptance, and does not count as completed. An already-terminal item is left unchanged. The command publishes the updated item to the owner session and reports when that optional projection refresh fails without undoing the ledger write. The dock exposes the same path as **End task** for expanded `working` and `blocked` items. A command without a host `commandId` is rejected before writing.

The command reads the current item, requires `done`, a structured result, and the exact current `revision`. It writes `acceptance` with `verdict`, `byType: "user"`, `by: "local-user"`, `at`, `basedOnRevision`, `note`, and the invocation's host-provided `commandId`. It then publishes the updated item to the owner session so the projection can refresh. If the host provides no `commandId`, no acceptance is recorded; an invalid verdict, stale revision, legacy result, or read-only state is rejected without a write. If publishing the updated projection fails after the record is stored, the command says it was recorded but could not refresh. The command reports its own result; the store's validation and transaction rules remain authoritative. See [Write contract](#write-contract-v102-phase-2) for the persisted record.

## Install

Install `@ziyingzhishang/dsh-super-mode@1.1.0` from npm into the desktop profile's `~/.dsh/profiles/desktop/package.json`:

```jsonc
{
  "dependencies": { "@ziyingzhishang/dsh-super-mode": "^1.1.0" },
  "dsh": { "profile": { "bundles": ["@ziyingzhishang/dsh-super-mode"] } }
}
```

Then run `pnpm install` and restart DSH (Cmd+Q → reopen). For local development, clone the repository and use `link:/absolute/path/to/dsh-super-mode` instead of the version. `dsh.bundle.patch` points to `cordis.patch.yml`, which inserts the two presets and the no-op package-root Host entry needed for `dsh.client` discovery. The package's `dsh.client` metadata then loads `client.js` into the Web client.

The core read surface is exported from `@ziyingzhishang/dsh-super-mode/core`: `SCHEMA_VERSION`, `SNAPSHOT_API_VERSION`, `getPublicSnapshot()`, `resolveStateDir`, and related constants. `@resido/dsh` is an optional peer; not installing it does not affect use of the preset. Resido-side read-failure reporting lives in that other repository.

## State store

Resolution order (single implementation: `resolveStateDir`): **explicit `stateDir` → `SUPERAGENT_MODE_DIR` → `DSH_HOME/superagent-mode` → `~/.dsh/superagent-mode`**. If both environment variables exist but point to different directories, `mode_status` shows a path warning; the priority does not change. New directories are created with mode `0700`; permissions of pre-existing files are not changed.

| File | Contents |
|---|---|
| `workitems.json` | Work items, with a monotonic `seq`, and top-level `schemaVersion: 2`. |
| `attention.json` | Human-action attention items, with top-level `schemaVersion: 2`. |
| `rule-decisions.json` | Every `rules_check` admission recommendation (`RD-n`). This is a local self-report record, not user approval. |
| `rules.json` | **Optional** user-authored rule store. If absent, five bundled rules are used. It is outside the state-digest coverage. |
| `events.jsonl` | **Append-only hash-chained events** (`baseline`, `workitem.*`, `attention.*`, `rules.check`, `state.checkpoint`). Each new event carries a SHA-256 digest of the main state after the write. |
| `.state.lock/` | A short-lived directory lock during writes. A lock left by a crashed process is treated as stale and cleaned after 30 seconds. |
| `.state.txn/` | Backup and commit marker for one write transaction. Cleared after a normal write; the next write recovers a leftover from a crash. |
| `archive/workitems-YYYY-MM.json` | Terminal work items archived by month for later inspection. |
| `archive/attention-YYYY-MM.json` | Explicitly archived attention items, also available for later inspection. |

## Paths and schema contract (v1.0.2 Phase 4)

- `schemaVersion: 2`: an older file with a missing field or value `1` is read-only legacy-compatible and is upgraded to 2 on the next write. An invalid or greater-than-2 `schemaVersion` produces a **visible read error**; it is not read as empty and does not fail soft to "no unresolved items." Every write stamps the current `schemaVersion` (currently 2).
- `getPublicSnapshot(stateDir?)`: a read-only snapshot that creates no directory and has no read side effects. It returns a stable public summary (`apiVersion:"1"`, `schemaVersion`, `generatedAt`, `service.stateDir/paused/pathWarnings`, work-item counts/quality/focus, attention summary, rule-store status, event-chain and digest reconciliation status). It does not include full record bodies.
- `core` exports `SCHEMA_VERSION` and `SNAPSHOT_API_VERSION`. A reader must validate them first. On an unknown schema it should **visibly refuse** and write the reason into its own `gate_events`; it must not treat the state as empty. That Resido-side behavior belongs to another repository and is not a v1.0.2 blocker for this package.
- The read view remains read-only for valid older schemas: it does not rewrite old data. Schema upgrades happen on the next normal write.

## Rules and authorization (advisory, not a gate)

- If `rules.json` exists and parses, it is authoritative (`source:"file"`). If absent, the loader falls back to the **five bundled minimal rules** — investigate evidence, run tests, write documentation, clean up leftovers, and record a finding (`source:"bundled"`). If malformed, the result is `deny` with a fail-closed reason.
- **A rule hit is still `record-only`**: `admitted:false`. It is not automatic permission and does not mean the user approved it. It can justify opening a work item, but its `authorization` must cite this decision, and no work may begin before explicit user approval. Bundled rules are in `lib/rules.default.js`.
- **Every `rules_check` decision is written to `rule-decisions.json`** (an `RD-n` record) and appended to the event log as a `rules.check` event. The result includes `decisionId`; a rule-store decision also includes `rulesVersion` (and a hit adds `ruleId`/`source`). The `explicit` branch does not load the rule store, so it has no `rulesVersion`. If recording fails, the result says `decisionRecorded:false` with `decisionError`; no `decisionId` is fabricated.
- `requested:true` is only an agent claim. A user **verbatim `quote`** makes it an `explicit` self-report (`admitted:true`, still `verified:false` and `enforced:false`). Without a quote, the result is `needs_human`: ask the user first; do not auto-admit. This plugin cannot verify whether the user actually said it.
- `open` authorization must be an object:

  ```jsonc
  { "basis": "explicit", "quote": "a verbatim excerpt from the user", "ref": { "sessionId": "…", "messageId": "…" } }
  { "basis": "rule", "ruleId": "…", "rulesVersion": "…", "decisionId": "RD-…" }
  ```

  `explicit` requires a non-empty `quote`; for `rule`, `decisionId` must exist in the current state store, be `record-only`, and match both `ruleId` and `rulesVersion`. A successful check proves only that the record exists — **not that the user approved**. `authorization.verified` is always `false`, with `declaredBy:"agent-self-report"`.
- Old string authorization (for example `"explicit"`) is read-only compatible and appears as `basis:"legacy"`, `legacy:"explicit"`, `state:"legacy-unverified"`, `verified:false`. Writing a new record with a string is forbidden.
- In the review data there were **0 rule authorizations and 0 actual record-only admissions**, so v1.0.2 freezes expansion of the rules surface (no new keywords or DSL); revisit after 30 days whether to remove it.

## Attention lifecycle

- **Deduplication:** an unresolved item with the same `kind`, `question`, and `workitemId` returns the original record on repeated add instead of consuming a new number.
- **Aging:** an item unresolved for more than **72h** stays in the default list with `aging:true`; `mode_status` counts it separately under `stale`. `includeStale:false` is only an explicit filter.
- **Automatic archiving is disabled.** Since v1.0.2 Phase 0, `snapshot()`, `attention list`, and read paths never auto-archive; items older than 72h remain. `archiveStaleAttention()` remains an explicit internal store API, with no tool entry point.
- **Clear receipt:** `attention clear` requires `outcome` (one of `decided`, `approved`, `rejected`, `verified`, `answered`, `obsolete`), `note`, and `by`. `at` defaults to the current time. `source` defaults to `agent-report`; `user-message` or `host-confirm` requires a non-empty `quote`. `resolution` always carries `verification:"recorded_by_agent"` — an agent-recorded claim, not proof of the user's own confirmation. An old clear without a complete receipt appears as `legacy-unverified`; the disk record is not rewritten.
- **List text:** `attention list` first prints a summary line — "Attention N: active A / aging S (oldest Dd)" — then the entries as JSON.
- **Display cap:** `visible` in `mode_status` / `attention list` is capped at **8** entries.
- Constants: `ATTENTION_POLICY = { staleHours: 72, autoArchiveDays: false, manualArchiveDays: 7, maxVisible: 8 }` in `lib/store.js`.

## Event chain, state reconciliation, and write transactions (v1.0.2 Phase 1 / 5)

- **events.jsonl:** each state write appends one line `{schema, seq, at, actor:{sessionId,cwd}, activity, target, before, after, prevHash, hash, state}`. `seq` starts at 1 and is contiguous. `hash = sha256(prevHash + canonicalJson(event without hash))`, where canonical JSON sorts object keys and preserves array order. `state` is the post-write digest of the main state. Only writes are recorded; reads are not.
- **verify:** checks JSON/schema, contiguous `seq`, `prevHash` linkage, and hashes. It reports the **physical line number** of the first broken record. When the chain is broken, all later writes are refused (fail-closed); a human must inspect `verify` output and repair it.
- **State reconciliation `verify --state`:** after the chain passes, compare the latest event's `state` with the byte-level digests of the current `workitems.json`, `attention.json`, `rule-decisions.json`, and `archive/*.json` file by file. `ok/code` is `anchored` (match), `state_mismatch` (difference; changed/missing/extra files listed), `state_unanchored` (old chain without a digest; needs bootstrap), `events_invalid`, `transaction_pending`, or `empty`. This is a local consistency check, not tamper resistance, and it does not cover `rules.json`.
- **Write lock:** `seq` allocation, `expectedRevision` checking, state writes, and event appends all happen inside `.state.lock`, serialized across processes. Lock waiting has a timeout; a leftover lock is treated as stale only when its mtime is more than 30 seconds old.
- **Write transaction:** before each write, all main state and `events.jsonl` are backed up to `.state.txn/`. After every file is written, a `COMMITTED` marker is atomically placed and the backup is cleaned. A failed business check rolls back immediately. If the process dies before commit, the next write restores the old image and deletes archive files created by that transaction. `verify --state` reports `transaction_pending` and never recovers on its own. This is still a single-machine file transaction; it offers neither cross-machine mutual exclusion nor fsync-level power-loss guarantees.
- **Consistency gate:** when state differs from the latest event's digest, writes are **refused** and point to `verify --state`. For an old chain without a digest, use `npm run bootstrap` to append a `state.checkpoint` migration. Do not blindly re-anchor just to get past the gate.
- **Baseline:** after upgrading to 1.0.2, first run `npm run bootstrap` to store the current main-state digest as the first `baseline.import` event. If a matching digest already exists, it is idempotent and writes nothing. **No history is fabricated** (WI-1..199 remain absent); see [HISTORY-GAPS.md](../HISTORY-GAPS.md).
- **Revision / expectedRevision:** the new work-item field `revision` starts at 1 and increments on every state transition. `workitem` assign / progress / done / fail **must include** `expectedRevision` (take `revision` from a returned value or from list); a mismatch rejects the change without modifying data. An old item with no `revision` is treated as 0 and becomes 1 after its first successful transition.
- **Blocked is not a public action:** the store's transition table and `workitem list --status blocked` still understand `blocked`, and entering that state through the store automatically registers a help attention item. The public `workitem` action enum does not expose `blocked`; use `attention` when asking a person for help. Do not promise a state change the tool cannot make.
- **Commands:** `npm run verify -- [stateDir]` (read-only chain check; normal exit 0, broken chain exits 1), `npm run verify -- [stateDir] --state` (also reconcile main state), `npm run bootstrap -- [stateDir]`. The default state directory is as above. `--json` emits the complete result.
- **mode_status** shows `verify ok / verify fail (line N) / missing` and `state digest anchored / state_mismatch / ...`.
- **Verification limits:** without an external anchor, anyone with write access can recompute the whole chain and its digests. This detects non-malicious changes or changes whose hashes were not recomputed; it proves neither actor identity nor execution results. Do not call it tamper-proof.

## Write contract (v1.0.2 Phase 2)

- **done = submitted, not accepted.** `result` must be an object with a non-empty `summary` and at least one of `artifacts[]` (file/URL/commit/command references; file references have existence checked and a supplied sha256 compared), `checks[]` (`command`, `exitCode`, `evidence`), or `references[]`. An empty result or no evidence errors out without changing data.
- **cwd / assignee:** `assign` must include `assignee`. `done` must be able to obtain `cwd` from an argument or the execution scope. If unavailable, record a help item with `attention`; never invent one. The public `workitem` tool has no `blocked` action.
- **fail:** requires a non-empty `reason`, stored in a separate `reason` field with `result` left `null`. Failure cannot be recorded using `done`'s fields.
- **verification:** a new `done` stores `version:2`, `acceptance:null`, the evidence-check result, and `checkedAt`. Its view is `verification.state:"unverified"`. An old string-result or missing-version done appears only as `legacy-unverified`; it is neither rewritten nor auto-accepted.
- **acceptance is separate:** the store's `recordAcceptance()` accepts `{verdict: accepted|rejected, byType: user|host, by, at, basedOnRevision, note}` and binds the verdict to a revision. `note` may be omitted or empty and normalizes to `""`; a supplied non-string note is rejected. The verdict remains displayed as recorded even if the item's revision later changes. This API is **not registered as an agent tool**; the product path is the host `/sam-review` command documented above. The command fixes `byType:"user"`, `by:"local-user"`, and the host-provided `commandId`; the store API itself still does not authenticate a caller, so direct code could supply other annotations. Registration does not make the record a cryptographic signature or proof that the evidence is true.
- **quality:** the array returned by `listWorkitems()` carries `quality` (cwd/assignee coverage, unverified/legacy/accepted/rejected counts, and the count of unaccepted `done` items). `mode_status` prints a one-line quality summary. Old data is not backfilled.

## Automatic-accept shadow review (Phase 1 experiment, off by default)

Phase 1 only exercises "explicit binding → policy gate → snapshot/material → tool-less reviewer → structured shadow result". It **never writes `acceptance`, `reviews`, projections, or UI**. With no policy configured, existing work items are unaffected.

- **Configuration:** `${stateDir}/auto-accept.json` (default `~/.dsh/superagent-mode/auto-accept.json`), a 0600 regular file; a same-named file in the repository is never read. Shape: `{"version":1,"policies":{"docs":{"enabled":true,"mode":"shadow","allowPaths":["docs/**"],"criteria":[{"id":"c1","statement":"..."}],"checks":[{"id":"links","argv":["node","tools/check.mjs"],"timeoutMs":30000}],"limits":{"maxReviewerMs":120000},"reviewer":{"preset":"superagent-reviewer"}}}}`. At least one host-owned argv check is required (`shell:false`). `reviewer.provider` and `model` must appear together; when omitted they inherit the host default. The digest covers normalized policy content, so any policy change after binding blocks the shadow review.
- **Binding on open:** `workitem` `open` may accept only the additional `autoAccept:{policyId}` argument. Only a root session (no subagent origin, no parent, delegationDepth=0) may bind, and the working tree must be a clean Git checkout with a resolvable baseline HEAD. Unknown fields, disabled/invalid policies, non-Git directories, and dirty trees reject open.
- **Execution:** after `done`, the coordinator exclusively claims `(item id, revision)` in the 0600 journal under `auto-accept-shadow/`, writes `pending` first, then asynchronously starts `superagent-reviewer` (a tool-less preset that receives only the host-owned material pack, inherits no parent context, and is constrained by `outputSchema` plus a second validator). At most one attempt per revision: duplicate `done`/callbacks or a restart never rerun it. Leftover `pending` records after restart become `host_interrupted`.
- **Never-pass paths:** non-Git/dirty tree/invalid policy, path escapes, over-limit material, empty change, failing or side-effecting `checks`, reviewer timeout, missing/invalid evidence, snapshot/policy drift during review, and root loss/plugin disposal can only produce shadow outcomes (`blocked`/`cancelled`/`error`/`fail`). They never change `done`, human acceptance, or display.
- **Records:** each record keeps the item, revision, policy and material digests, outcome/reason, per-criterion results, duration, reviewer, and usage when readable from the host. Even `pass` is a shadow observation, not acceptance; a human verdict is still required. Phase 2 writes and UI are out of scope until a shadow report meets the gate and is separately approved.
- **Upgrade check:** `superagent-reviewer` relies on the host's internal `startActivation`, `outputSchema`, `agents.get`, and preset plugins (see `test/t0-probe/` and `docs/plans/2026-12-16-t0-probe-findings.md`). Re-run the T0 probe after host upgrades; on failure keep the feature disabled.

## Read-only switch

`SUPERAGENT_MODE_READ_ONLY=1`: every SAM state write entry point (work items, attention, rule decisions, acceptance, archives, bootstrap, and so on) fails immediately, and `mode_status` shows `paused (read-only)`. Read paths, `verify`, and the public snapshot remain available. **This only pauses ledger writes; it cannot stop the host from writing files through `write` / `bash`.** Real read-only requires the host permission policy.

## Known limits

- The state/event transaction is a single-machine directory lock plus backup/restore. Multiple processes serialize; separate machines do not. There is no fsync-level durability proof, and someone with write access can rewrite all history and digests.
- Events record only before/after digests for state transitions; they do not record rule-store edits, reads, or host behavior. Older states have no event-level before/after snapshot, and `rules.json` is outside digest coverage.
- The lock is a local single-machine filesystem lock. `actor.sessionId` comes from arguments or host context: it is a record, not authenticated identity.
- This is single-user write-conflict protection, not multi-tenant authorization. The only UI is the SAM work-item dock. It can record an acceptance verdict through the host command but cannot edit work-item fields or arbitrary ledger state; the package registers no HTTP route.
- The `/sam-review` command adds a host-invoked, user-controlled write path. Its value is local provenance: the command supplies `by:"local-user"` and a host `commandId` that the dock does not choose. There is still no messageId, authenticated user identity, or signature, and direct callers of `recordAcceptance()` are not identified. A recorded verdict is a claim by a local user, not proof that the evidence is accurate.
- `authorization.verified:false` and the receipt's `verification:"recorded_by_agent"` are deliberate honesty markers. Do not read the presence of `quote`, `decisionId`, `commandId`, or an `acceptance` field as proof that the claim is true or that a verified human identity signed it.

## Boundary (v1.0 de-duplication)

SAM's patch **no longer configures** `tool-result-pruner`'s `thresholdChars / headChars / tailChars`. Context-governance thresholds belong to Resido; SAM owns only the mode, work items, and attention.

## Development

```bash
npm test                         # smoke + projection/publication + dependency-free client render tests
node test/projection.mjs         # projection fold, publication and optional registration
node test/client.mjs             # dock rendering, acceptance submitter, and command wiring
npm run verify:ui                 # five-viewport layout + inbox detail/decision-bar audit + interaction, theme and collapse audit (needs chrome-headless-shell)
npm run verify -- <stateDir>      # read-only event-chain validation
npm run verify -- <stateDir> --state  # chain + byte-level current-state reconciliation
npm run bootstrap -- <stateDir>   # first migration / add a state.checkpoint to an old chain
```
