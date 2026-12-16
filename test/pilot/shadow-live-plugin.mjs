/** Live, isolated pilot for Phase 1: real host services + real reviewer model.
 *
 * Not part of `npm test`: it needs a DSH headless profile with a provider and
 * a token budget. It creates a throwaway Git repo and stateDir, opens a bound
 * workitem, makes a docs change, transitions to done through the same tool
 * handler production uses, then waits for the coordinator and writes a report.
 * No real acceptance is written and nothing under the user's stateDir is read.
 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { execFileSync } from "node:child_process";
import { createStore } from "../../lib/store.js";
import { buildTools } from "../../core/tools.js";
import { AutoAcceptCoordinator } from "../../core/auto-accept/coordinator.js";
import { ShadowJournal } from "../../core/auto-accept/journal.js";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const errInfo = (e) => ({ name: e?.name ?? "Error", message: String(e?.message ?? e).slice(0, 2000) });

export async function apply(ctx, config = {}) {
  const out = config.out;
  if (!out) throw new Error("shadow-live-plugin needs config.out");
  const nodeBin = config.node ?? process.env.SAM_PILOT_NODE;
  const report = { startedAt: new Date().toISOString(), steps: {}, checks: {} };
  const flush = () => { report.updatedAt = new Date().toISOString(); fs.writeFileSync(out, JSON.stringify(report, null, 2) + "\n"); };
  flush();

  void (async () => {
    let exitCode = 1;
    try {
      await ctx.get("loader")?.await();
      const agents = ctx.get("agents");
      const subagents = ctx.get("subagents");
      const selection = ctx.get("agentDefaultModel")?.currentSelection?.();
      if (!agents || !subagents) throw new Error("agents/subagents service unavailable");
      if (ctx.get("appExit") === undefined) throw new Error("appExit unavailable");
      report.services = { agents: true, subagents: true, selection: selection ?? null };

      const root = fs.mkdtempSync("/tmp/sam-shadow-pilot-");
      const repo = path.join(root, "repo");
      const stateDir = path.join(root, "state");
      fs.mkdirSync(repo, { recursive: true });
      fs.mkdirSync(stateDir, { recursive: true });
      const git = (...args) => execFileSync("git", args, { cwd: repo, stdio: "pipe" }).toString();
      git("init", "-q");
      git("config", "user.email", "pilot@example.invalid");
      git("config", "user.name", "Shadow Pilot");
      fs.writeFileSync(path.join(repo, "README.md"), "# Shadow pilot\n\nBaseline.\n");
      git("add", "README.md");
      git("commit", "-qm", "pilot baseline");

      const policyFile = path.join(stateDir, "auto-accept.json");
      fs.writeFileSync(policyFile, JSON.stringify({
        version: 1,
        policies: {
          pilot: {
            enabled: true, mode: "shadow", allowPaths: ["README.md"], denyPaths: [],
            criteria: [{ id: "c1", statement: "The README contains a note that the shadow pilot is complete." }],
            checks: [{ id: "note-present", argv: [nodeBin || process.execPath, "-e",
              "const s=require('fs').readFileSync('README.md','utf8'); process.exit(s.includes('The shadow pilot is complete')?0:1)"] }],
            limits: { maxReviewerMs: 120000 },
            reviewer: { preset: "superagent-reviewer" },
          },
        },
      }, null, 2));
      fs.chmodSync(policyFile, 0o600);
      report.paths = { root, repo, stateDir, policyFile };

      const parentHandle = await agents.create({
        sessionId: `sam-shadow-pilot-${crypto.randomUUID()}`,
        meta: { cwd: repo },
        agentOptions: { ...(selection ?? {}) },
      });
      const parent = parentHandle.agent;
      report.root = { id: parent.id, sessionId: parent.session?.id, cwd: parent.session?.header?.cwd };
      const exec = { agent: parent };
      const store = createStore(stateDir);
      const coordinator = new AutoAcceptCoordinator({ store, stateDir, subagents, agents, recover: true });
      const tools = buildTools(store, { autoAcceptCoordinator: coordinator });
      report.preflight = { canReview: coordinator.canReview(), stateDir };
      if (!coordinator.canReview()) throw new Error("coordinator.canReview() is false");

      const opened = await tools.workitem.execute({
        action: "open", title: "Live shadow-review pilot", request: "Add a short README note documenting that the shadow pilot is complete.",
        authorization: { basis: "explicit", quote: "run the isolated Phase 1 shadow-review pilot" },
        autoAccept: { policyId: "pilot" },
      }, exec);
      report.steps.open = opened;
      if (!opened.ok) throw new Error(`open failed: ${opened.error ?? JSON.stringify(opened)}`);

      fs.appendFileSync(path.join(repo, "README.md"), "\nThe shadow pilot is complete. This note documents the isolated Phase 1 review.\n");
      const working = store.transitionWorkitem(opened.item.id, { status: "working" }, { expectedRevision: opened.item.revision });
      report.steps.workingRevision = working.revision;
      const done = await tools.workitem.execute({
        action: "done", id: opened.item.id, expectedRevision: working.revision,
        result: { summary: "Added README note documenting the shadow pilot.", artifacts: [{ path: "README.md" }] },
      }, exec);
      report.steps.done = done;
      if (!done.ok) throw new Error(`done failed: ${done.error ?? JSON.stringify(done)}`);

      // The production tool handler starts the coordinator in the background.
      await Promise.race([
        coordinator.whenIdle(),
        sleep(150000).then(() => { throw new Error("shadow coordinator did not finish within 150s"); }),
      ]);
      const records = new ShadowJournal({ stateDir }).list();
      const itemAfter = store.getWorkitem(opened.item.id);
      report.records = records;
      report.after = {
        status: itemAfter.status, revision: itemAfter.revision, acceptance: itemAfter.acceptance ?? null,
        reviews: itemAfter.reviews ?? null, autoAccept: itemAfter.autoAccept ?? null,
      };
      const rec = records[0];
      report.checks.singleRecord = records.length === 1;
      report.checks.reviewerRan = !!rec?.reviewer?.childId;
      report.checks.reviewValidated = !!rec?.review && ["pass", "fail", "inconclusive"].includes(rec.outcome);
      report.checks.reviewerUsageCaptured = !!rec?.usage;
      report.checks.workitemStillUnaccepted = itemAfter.status === "done" && itemAfter.acceptance == null && itemAfter.reviews == null;
      report.checks.noGeneratedAcceptanceFile = !fs.existsSync(path.join(stateDir, "acceptances.json"));
      report.checks.doneRevisionBound = rec?.itemRevision === itemAfter.revision;
      exitCode = Object.values(report.checks).every(Boolean) ? 0 : 2;
      await coordinator.dispose();
    } catch (e) {
      report.fatal = errInfo(e);
    } finally {
      report.finishedAt = new Date().toISOString();
      flush();
      const exit = ctx.get("appExit");
      if (exit) exit(exitCode);
      else setTimeout(() => process.exit(exitCode), 50);
    }
  })();
}
