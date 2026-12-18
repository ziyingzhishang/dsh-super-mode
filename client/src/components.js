var React = require("react");
var h = React.createElement;
var useMemo = (factory, deps) => (typeof React.useMemo === "function" ? React.useMemo(factory, deps) : factory());
var useRef = (initial) => (typeof React.useRef === "function" ? React.useRef(initial) : { current: initial });
var i18n = require("./client.i18n.js");
var geometry = require("./client.geometry.js");
var asTranslator = i18n.asTranslator;
var timeText = i18n.timeText;
var clockText = i18n.clockText;
var SamPanelGeometry = geometry.SamPanelGeometry;
var PANEL_HEIGHT_MIN = geometry.PANEL_HEIGHT_MIN;
var readPanelCollapsedPreference = geometry.readPanelCollapsedPreference;
var writePanelCollapsedPreference = geometry.writePanelCollapsedPreference;

    // === BEGIN command-contract (generated from lib/command-contract.js; do not edit) ===
    /**
     * Single source of truth for the human-command text contract shared by the
     * browser dock (client.js) and the host command handlers (core/*-command.js).
     *
     * The dock serializes a verdict/end request into a plain command line; the host
     * parses it back. Both sides must stay byte-compatible, so the grammar, the
     * field lists, the required fields, the escaping rules (the trailing
     * note/reason is free text and may contain spaces and newlines) and the
     * parse/serialize functions all live here.
     *
     * Zero dependencies: this module imports nothing, so it loads unchanged in Node
     * and in a dependency-free browser bundle. core/*-command.js re-export these
     * functions; the browser dock reuses them through the same module or through a
     * generated copy (tools/generate-command-contract.mjs) when the client loader
     * cannot import a sibling file.
     */

    const ACCEPTANCE_COMMAND = "sam-review";
    const END_COMMAND = "sam-end";
    const REWORK_COMMAND = "sam-rework";

    const ACCEPTANCE_VERDICTS = ["accepted", "rejected"];

    /**
     * Declarative, machine-readable contract (one descriptor per command). The
     * runtime parse/format functions below are the authoritative implementation;
     * this descriptor is the same grammar expressed as data for generation,
     * validation tooling and the client-side copy.
     */
    const COMMAND_CONTRACT = {
      [ACCEPTANCE_COMMAND]: {
        name: ACCEPTANCE_COMMAND,
        grammar: "<workitem id> <accepted|rejected> <revision> [note]",
        fields: ["id", "verdict", "basedOnRevision", "note"],
        required: ["id", "verdict", "basedOnRevision"],
        verdicts: ACCEPTANCE_VERDICTS,
        trailingField: "note",
      },
      [END_COMMAND]: {
        name: END_COMMAND,
        grammar: "<workitem id> [reason]",
        fields: ["id", "reason"],
        required: ["id"],
        trailingField: "reason",
      },
      [REWORK_COMMAND]: {
        name: REWORK_COMMAND,
        grammar: "<workitem id>",
        fields: ["id"],
        required: ["id"],
      },
    };

    /**
     * Parse the raw input DSH hands the command handler. The note is optional;
     * when present it is the remainder of the line, so it may contain spaces and
     * newlines. The first three grammar tokens and any revision checks remain
     * strict.
     */
    function parseAcceptanceInput(rawInput) {
      const text = typeof rawInput === "string" ? rawInput.trim() : "";
      const match = /^(\S+)\s+(accepted|rejected)\s+(\d+)(?:\s+([\s\S]*))?$/.exec(text);
      if (!match) {
        throw new TypeError("需要 <工单 id> <accepted|rejected> <revision> [备注]；备注选填。");
      }
      const basedOnRevision = Number(match[3]);
      if (!Number.isSafeInteger(basedOnRevision)) {
        throw new TypeError("revision 必须是安全整数。");
      }
      const note = (match[4] ?? "").trim();
      return { id: match[1], verdict: match[2], basedOnRevision, note };
    }

    /** Build the argument text sent after `/sam-review` by the dock. */
    function formatAcceptanceInput(review) {
      if (!review || typeof review !== "object") throw new TypeError("缺少验收参数。");
      if (typeof review.id !== "string" || !review.id.trim() || /\s/.test(review.id)) {
        throw new TypeError("工单 id 不能为空，也不能含空白。");
      }
      const note = String(review.note ?? "").trim();
      const body = `${review.id} ${review.verdict} ${review.basedOnRevision}${note ? ` ${note}` : ""}`;
      const normalized = parseAcceptanceInput(body);
      return `${normalized.id} ${normalized.verdict} ${normalized.basedOnRevision}${normalized.note ? ` ${normalized.note}` : ""}`;
    }

    /**
     * Field-level validation for an acceptance payload, mirroring the dock's
     * inline checks. `formatAcceptanceInput` only validates the id and then relies
     * on the round-trip parse; this validator reports each field explicitly so the
     * dock can reuse one canonical check instead of duplicating it.
     */
    function validateAcceptancePayload(review) {
      if (!review || typeof review !== "object") throw new TypeError("缺少验收参数。");
      const id = typeof review.id === "string" ? review.id.trim() : "";
      if (!id || /\s/.test(id)) throw new TypeError("工单 id 不能为空，也不能含空白。");
      if (review.verdict !== "accepted" && review.verdict !== "rejected") {
        throw new TypeError("验收结论必须是 accepted 或 rejected。");
      }
      if (!Number.isSafeInteger(review.basedOnRevision) || review.basedOnRevision < 0) {
        throw new TypeError("验收 revision 必须是非负整数。");
      }
      if (review.note !== undefined && review.note !== null && typeof review.note !== "string") {
        throw new TypeError("验收备注必须是字符串。");
      }
      return review;
    }

    /** Parse `/sam-end` input: the id is one token, the optional reason is the remainder. */
    function parseEndInput(rawInput) {
      const text = typeof rawInput === "string" ? rawInput.trim() : "";
      const match = /^(\S+)(?:\s+([\s\S]+))?$/.exec(text);
      if (!match) {
        throw new TypeError("需要 <工单 id> [原因]；原因选填。");
      }
      return { id: match[1], reason: (match[2] ?? "").trim() };
    }

    /** Build the argument text sent after `/sam-end` by the dock. */
    function formatEndInput(request) {
      if (!request || typeof request !== "object") throw new TypeError("缺少结束参数。");
      const id = typeof request.id === "string" ? request.id.trim() : "";
      if (!id || /\s/.test(id)) {
        throw new TypeError("工单 id 不能为空，也不能含空白。");
      }
      const reason = String(request.reason ?? "").trim();
      const body = `${id}${reason ? ` ${reason}` : ""}`;
      const normalized = parseEndInput(body);
      return `${normalized.id}${normalized.reason ? ` ${normalized.reason}` : ""}`;
    }

    /** Field-level validation for an end payload, mirroring the dock's inline checks. */
    function validateEndPayload(request) {
      if (!request || typeof request !== "object") throw new TypeError("缺少结束参数。");
      const id = typeof request.id === "string" ? request.id.trim() : "";
      if (!id || /\s/.test(id)) throw new TypeError("工单 id 不能为空，也不能含空白。");
      if (request.reason !== undefined && request.reason !== null && typeof request.reason !== "string") {
        throw new TypeError("结束原因必须是字符串。");
      }
      return request;
    }

    /** Parse `/sam-rework` input: the source work-item id is the only argument. */
    function parseReworkInput(rawInput) {
      const text = typeof rawInput === "string" ? rawInput.trim() : "";
      const match = /^(\S+)$/.exec(text);
      if (!match) {
        throw new TypeError("需要 <工单 id>。");
      }
      return { id: match[1] };
    }

    /** Build the argument text sent after `/sam-rework` by the dock. */
    function formatReworkInput(request) {
      if (!request || typeof request !== "object") throw new TypeError("缺少返工参数。");
      const id = typeof request.id === "string" ? request.id.trim() : "";
      if (!id || /\s/.test(id)) throw new TypeError("工单 id 不能为空，也不能含空白。");
      return parseReworkInput(id).id;
    }

    /** Field-level validation for a rework payload, mirroring the dock's inline checks. */
    function validateReworkPayload(request) {
      if (!request || typeof request !== "object") throw new TypeError("缺少返工参数。");
      const id = typeof request.id === "string" ? request.id.trim() : "";
      if (!id || /\s/.test(id)) throw new TypeError("工单 id 不能为空，也不能含空白。");
      return request;
    }
    // === END command-contract ===

    // A verified acceptance first stays in its list slot with the accepted
    // state, then leaves in place. Hover and focus hold the countdown; the
    // absolute timestamps keep the remaining time accurate across pauses and
    // re-renders.
    const ACCEPTANCE_LEAVE_MS = 5000;

    const PROJECTION_KEY = "samWorkitems";

    const BUCKETS = ["review", "rejected", "blocked", "failed", "cancelled", "working", "legacy", "accepted"];
    const ARTIFACT_ERROR_KEYS = [
      "artifact.error.noCwd",
      "artifact.error.noSession",
      "artifact.error.invalidPath",
      "artifact.error.invalidUrl",
      "artifact.error.unsupported",
      "artifact.error.openFailed",
    ];
    const VERIFICATION_STATES = [
      "unverified",
      "legacy-unverified",
      "accepted",
      "rejected",
    ];


    // -----------------------------------------------------------------------
    // Pure projections shared by the dock and dependency-free tests.
    // -----------------------------------------------------------------------

    function workitemBucket(item) {
      if (!item || typeof item !== "object") return "working";
      const verification = item.verification && typeof item.verification === "object"
        ? item.verification
        : null;
      const state = verification ? verification.state : undefined;

      if (item.status === "cancelled") return "cancelled";
      if (state === "legacy-unverified") return "legacy";
      if (item.status === "blocked") return "blocked";
      if (item.status === "failed") return "failed";
      if (item.status === "open" || item.status === "assigned" || item.status === "working") {
        return "working";
      }
      if (item.status === "done" || item.status === undefined || item.status === null) {
        if (state === "accepted") return "accepted";
        if (state === "rejected") return "rejected";
        if (state === "legacy-unverified") return "legacy";
        if (!verification || state === undefined || state === null || state === "") {
          const acceptance = item.acceptance && typeof item.acceptance === "object"
            ? item.acceptance
            : null;
          if (acceptance && acceptance.verdict === "accepted") return "accepted";
          if (acceptance && acceptance.verdict === "rejected") return "rejected";
        }
        return "review";
      }
      // Unknown statuses remain visible as in-progress records instead of disappearing.
      if (state === "accepted") return "accepted";
      if (state === "rejected") return "rejected";
      return "working";
    }

    function timestampKey(value) {
      return Date.parse(value || "") || 0;
    }

    function sortedWorkitems(state) {
      if (!state || !Array.isArray(state.items)) return [];
      // Decorate-sort-undecorate (S-16): parse each timestamp once — O(n) —
      // instead of re-parsing it inside every comparator call (O(n log n)).
      return state.items
        .map((item) => ({
          item,
          at: timestampKey(item && item.updatedAt),
          id: String(item && item.id ? item.id : ""),
        }))
        .sort((left, right) => {
          if (right.at !== left.at) return right.at - left.at;
          return right.id.localeCompare(left.id);
        })
        .map((entry) => entry.item);
    }

    function dockSummary(state, t) {
      const translate = asTranslator(t);
      const items = state && Array.isArray(state.items) ? state.items : [];
      let review = 0;
      let accepted = 0;
      items.forEach((item) => {
        const bucket = workitemBucket(item);
        if (bucket === "review") review += 1;
        else if (bucket === "accepted") accepted += 1;
      });
      const parts = [];
      if (review > 0) parts.push(translate("count.review", { count: String(review) }));
      if (accepted > 0) parts.push(translate("count.accepted", { count: String(accepted) }));
      if (parts.length > 0) return parts.join(" · ");
      return translate("panel.count", { count: String(items.length) });
    }

    function effectiveItems(items, localDecisions, localEnds) {
      if (!Array.isArray(items)) return [];
      const hasDecisions = Boolean(localDecisions && typeof localDecisions === "object");
      const hasEnds = Boolean(localEnds && typeof localEnds === "object");
      if (!hasDecisions && !hasEnds) return items.slice();
      return items.map((item) => {
        let next = item;
        const decision = hasDecisions && item && item.id !== undefined ? localDecisions[item.id] : null;
        // The local acceptance is only an optimistic placeholder until the
        // host publishes the same command. Once that projection carries the
        // same commandId it is authoritative: it has the receipt and any later
        // recheck/void state that the local copy can never invent.
        const localAcceptance = decision && decision.acceptance;
        const submittedCommandId = localAcceptance && localAcceptance.commandId
          ? String(localAcceptance.commandId)
          : "";
        const projectedAcceptance = item && item.acceptance && typeof item.acceptance === "object"
          ? item.acceptance
          : null;
        const hostCaughtUp = Boolean(submittedCommandId)
          && Boolean(projectedAcceptance)
          && String(projectedAcceptance.commandId || "") === submittedCommandId;
        if (decision && decision.revision === item.revision && !hostCaughtUp) {
          const verification = item.verification && typeof item.verification === "object"
            ? item.verification
            : {};
          next = {
            ...item,
            acceptance: decision.acceptance,
            verification: { ...verification, state: decision.verdict },
          };
        }
        const ended = hasEnds && item && item.id !== undefined ? localEnds[item.id] : null;
        if (ended && ended.revision === item.revision) {
          next = {
            ...next,
            status: "cancelled",
            reason: ended.reason,
            result: null,
            acceptance: null,
          };
        }
        return next;
      });
    }

    // -----------------------------------------------------------------------
    // File address and artifact opening helpers.
    // -----------------------------------------------------------------------

    function encodeAddressSegment(value) {
      return encodeURIComponent(String(value)).replace(/%3A/gi, ":");
    }

    function isAbsoluteFilePath(value) {
      return value.startsWith("/") || /^[A-Za-z]:\//.test(value);
    }

    function normalizeJoinedPath(value) {
      const leading = value.startsWith("/") ? "/" : "";
      const output = [];
      value.split("/").forEach((part) => {
        if (part === "" || part === ".") return;
        if (part === "..") {
          if (output.length > 0 && output[output.length - 1] !== "..") output.pop();
          else if (!leading) output.push("..");
          return;
        }
        output.push(part);
      });
      return leading + output.join("/");
    }

    function joinWorkspacePath(cwd, relativePath) {
      const baseRaw = String(cwd === undefined || cwd === null ? "" : cwd).replace(/\\/g, "/");
      const relativeRaw = String(relativePath === undefined || relativePath === null ? "" : relativePath).replace(/\\/g, "/");
      if (isAbsoluteFilePath(relativeRaw)) return normalizeJoinedPath(relativeRaw);
      const base = baseRaw.replace(/\/+$/, "");
      const rel = relativeRaw.replace(/^\.\//, "");
      if (relativeRaw.startsWith("./")) {
        const rest = relativeRaw.slice(2);
        return normalizeJoinedPath(base + "/" + rest);
      }
      if (base === "") return normalizeJoinedPath(rel);
      return normalizeJoinedPath(base + "/" + rel);
    }

    function fileAddressFor(sessionId, cwd, relativePath) {
      const merged = joinWorkspacePath(cwd, relativePath);
      const encodedPath = merged.split("/").map(encodeAddressSegment).join("/");
      return "dsh-resource://file/session/" + encodeAddressSegment(sessionId) + "/" + encodedPath;
    }

    function artifactTarget(item, artifact, sessionId) {
      if (!artifact || typeof artifact !== "object") {
        return { ok: false, errorKey: "artifact.error.unsupported" };
      }
      if (artifact.kind === "file") {
        const path = typeof artifact.path === "string" ? artifact.path.trim() : "";
        if (!path) return { ok: false, errorKey: "artifact.error.invalidPath" };
        const cwd = item && typeof item.cwd === "string" ? item.cwd : "";
        if (!cwd) return { ok: false, errorKey: "artifact.error.noCwd" };
        const ownerSession = item && typeof item.sessionId === "string" && item.sessionId
          ? item.sessionId
          : (typeof sessionId === "string" ? sessionId : "");
        if (!ownerSession) return { ok: false, errorKey: "artifact.error.noSession" };
        return { ok: true, kind: "file", target: fileAddressFor(ownerSession, cwd, path) };
      }
      if (artifact.kind === "url") {
        const raw = typeof artifact.url === "string" ? artifact.url.trim() : "";
        try {
          const parsed = new URL(raw);
          if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
            return { ok: false, errorKey: "artifact.error.invalidUrl" };
          }
          return { ok: true, kind: "url", target: raw };
        } catch (error) {
          return { ok: false, errorKey: "artifact.error.invalidUrl" };
        }
      }
      return { ok: false, errorKey: "artifact.error.unsupported" };
    }

    function defaultOpenUrl(url, target) {
      try {
        if (typeof window === "undefined" || !window || typeof window.open !== "function") return false;
        window.open(url, target, "noopener,noreferrer");
        return true;
      } catch (error) {
        return false;
      }
    }

    function createArtifactOpener(options) {
      const config = options && typeof options === "object" ? options : {};
      const getSidebarRight = typeof config.getSidebarRight === "function" ? config.getSidebarRight : () => null;
      const canOpenUrlInSidebar = typeof config.canOpenUrlInSidebar === "function"
        ? config.canOpenUrlInSidebar
        : () => true;
      const openUrl = typeof config.openUrl === "function" ? config.openUrl : defaultOpenUrl;
      const sessionId = typeof config.sessionId === "string" ? config.sessionId : "";

      return async function openArtifact(item, artifact) {
        const target = artifactTarget(item, artifact, sessionId);
        if (!target.ok) return { ok: false, errorKey: target.errorKey };
        if (target.kind === "url") {
          // URL artifacts follow file artifacts into the right sidebar's Browser tab.
          // If that tab is unavailable (or the host refuses it), keep a
          // window-open fallback so a valid http(s) link is never a dead end.
          let sidebar = null;
          try {
            sidebar = getSidebarRight();
          } catch (error) {
            sidebar = null;
          }
          let sidebarAvailable = false;
          try {
            sidebarAvailable = Boolean(canOpenUrlInSidebar());
          } catch (error) {
            sidebarAvailable = false;
          }
          if (sidebar && typeof sidebar.openTab === "function" && sidebarAvailable) {
            try {
              await sidebar.openTab("browser", { params: { url: target.target } });
              return { ok: true, kind: "url", target: target.target };
            } catch (error) {
              // fall through to the host window fallback
            }
          }
          let opened;
          try {
            opened = await openUrl(target.target, "_blank");
          } catch (error) {
            return { ok: false, errorKey: "artifact.error.openFailed" };
          }
          if (opened === false || opened === null || opened === undefined) {
            return { ok: false, errorKey: "artifact.error.openFailed" };
          }
          return { ok: true, kind: "url", target: target.target };
        }
        if (target.kind === "file") {
          let sidebar;
          try {
            sidebar = getSidebarRight();
          } catch (error) {
            return { ok: false, errorKey: "artifact.error.openFailed" };
          }
          if (!sidebar || typeof sidebar.openResource !== "function") {
            return { ok: false, errorKey: "artifact.error.openFailed" };
          }
          try {
            await sidebar.openResource(target.target);
          } catch (error) {
            return { ok: false, errorKey: "artifact.error.openFailed" };
          }
          return { ok: true, kind: "file", target: target.target };
        }
        return { ok: false, errorKey: "artifact.error.unsupported" };
      };
    }

    // -----------------------------------------------------------------------
    // Acceptance command bridge. The host command parser remains the authority
    // for the line grammar; this only preserves the bounded review payload.
    // -----------------------------------------------------------------------

    function createAcceptanceSubmitter(execute, sessionId) {
      if (typeof execute !== "function") throw new TypeError("createAcceptanceSubmitter requires execute(sessionId, line, attachments)");
      if (typeof sessionId !== "string" || sessionId === "") throw new TypeError("createAcceptanceSubmitter requires a session id");

      const failureText = (failure) => {
        if (typeof failure === "string" && failure) return failure;
        if (failure && typeof failure === "object") {
          if (typeof failure.message === "string" && failure.message) return failure.message;
          if (typeof failure.code === "string" && failure.code) return failure.code;
        }
        return "";
      };

      return async function submitAcceptance(review) {
        let line;
        try {
          // S-12b: the command name, field validation and serialization all
          // come from the shared contract (inlined above), not from a local
          // copy — the line stays byte-identical to the host parser's format.
          validateAcceptancePayload(review);
          line = "/" + ACCEPTANCE_COMMAND + " " + formatAcceptanceInput(review);
        } catch (error) {
          return { ok: false, error: error && error.message ? String(error.message) : String(error) };
        }

        let response;
        try {
          response = await execute(sessionId, line, []);
        } catch (error) {
          return { ok: false, error: error && error.message ? String(error.message) : String(error) };
        }
        if (!response || typeof response !== "object") {
          return { ok: false, error: "The host returned no command response." };
        }
        if (response.ok !== true) {
          return { ok: false, error: failureText(response.error) || "The host command failed." };
        }
        const envelope = response.value;
        if (!envelope || typeof envelope !== "object" || !envelope.result || typeof envelope.result !== "object") {
          return { ok: false, error: "The host returned no command result." };
        }
        const text = typeof envelope.result.text === "string" ? envelope.result.text : "";
        if (envelope.result.kind !== "success") {
          return { ok: false, error: text || "The host rejected the acceptance." };
        }
        const commandId = typeof envelope.commandId === "string" ? envelope.commandId : "";
        if (!commandId) return { ok: false, error: "The host returned no commandId." };
        const sourceEventSeq = envelope.result.sourceEventSeq;
        return {
          ok: true,
          commandId,
          text,
          // Forward the host's authoritative projection refresh marker. The
          // panel must not guess an in-place departure from the free-form text.
          ...(typeof sourceEventSeq === "number" && Number.isFinite(sourceEventSeq)
            ? { sourceEventSeq }
            : {}),
        };
      };
    }

    // Manual end uses the same host command seam, with no revision: a person
    // must be able to stop a working item even when its revision moved on.
    function createEndSubmitter(execute, sessionId) {
      if (typeof execute !== "function") throw new TypeError("createEndSubmitter requires execute(sessionId, line, attachments)");
      if (typeof sessionId !== "string" || sessionId === "") throw new TypeError("createEndSubmitter requires a session id");

      const failureText = (failure) => {
        if (typeof failure === "string" && failure) return failure;
        if (failure && typeof failure === "object") {
          if (typeof failure.message === "string" && failure.message) return failure.message;
          if (typeof failure.code === "string" && failure.code) return failure.code;
        }
        return "";
      };

      return async function submitEnd(request) {
        let line;
        try {
          // S-12b: the shared contract drives the end command too.
          validateEndPayload(request);
          line = "/" + END_COMMAND + " " + formatEndInput(request);
        } catch (error) {
          return { ok: false, error: error && error.message ? String(error.message) : String(error) };
        }

        let response;
        try {
          response = await execute(sessionId, line, []);
        } catch (error) {
          return { ok: false, error: error && error.message ? String(error.message) : String(error) };
        }
        if (!response || typeof response !== "object") {
          return { ok: false, error: "The host returned no command response." };
        }
        if (response.ok !== true) {
          return { ok: false, error: failureText(response.error) || "The host command failed." };
        }
        const envelope = response.value;
        if (!envelope || typeof envelope !== "object" || !envelope.result || typeof envelope.result !== "object") {
          return { ok: false, error: "The host returned no command result." };
        }
        const text = typeof envelope.result.text === "string" ? envelope.result.text : "";
        if (envelope.result.kind !== "success") {
          return { ok: false, error: text || "The host rejected the end request." };
        }
        const commandId = typeof envelope.commandId === "string" ? envelope.commandId : "";
        if (!commandId) return { ok: false, error: "The host returned no commandId." };
        return { ok: true, commandId, text };
      };
    }

    // Rework is a separate explicit trigger from acceptance: it creates a
    // linked work item and wakes the current session. The note is not sent from
    // here; the host reads the recorded acceptance note so the client cannot
    // drift from the ledger.
    function createReworkSubmitter(execute, sessionId) {
      if (typeof execute !== "function") throw new TypeError("createReworkSubmitter requires execute(sessionId, line, attachments)");
      if (typeof sessionId !== "string" || sessionId === "") throw new TypeError("createReworkSubmitter requires a session id");

      const failureText = (failure) => {
        if (typeof failure === "string" && failure) return failure;
        if (failure && typeof failure === "object") {
          if (typeof failure.message === "string" && failure.message) return failure.message;
          if (typeof failure.code === "string" && failure.code) return failure.code;
        }
        return "";
      };

      return async function submitRework(request) {
        let line;
        try {
          validateReworkPayload(request);
          line = "/" + REWORK_COMMAND + " " + formatReworkInput(request);
        } catch (error) {
          return { ok: false, error: error && error.message ? String(error.message) : String(error) };
        }

        let response;
        try {
          response = await execute(sessionId, line, []);
        } catch (error) {
          return { ok: false, error: error && error.message ? String(error.message) : String(error) };
        }
        if (!response || typeof response !== "object") {
          return { ok: false, error: "The host returned no command response." };
        }
        if (response.ok !== true) {
          return { ok: false, error: failureText(response.error) || "The host command failed." };
        }
        const envelope = response.value;
        if (!envelope || typeof envelope !== "object" || !envelope.result || typeof envelope.result !== "object") {
          return { ok: false, error: "The host returned no command result." };
        }
        const text = typeof envelope.result.text === "string" ? envelope.result.text : "";
        if (envelope.result.kind !== "success") {
          return { ok: false, error: text || "The host rejected the rework request." };
        }
        const commandId = typeof envelope.commandId === "string" ? envelope.commandId : "";
        if (!commandId) return { ok: false, error: "The host returned no commandId." };
        return { ok: true, commandId, text };
      };
    }

    // R1 receipt actions are id-only host commands. The client never
    // fabricates a receipt or toggles acceptance locally: it submits the
    // shared-grammar line and waits for the host projection to describe the
    // authoritative recheck/void result.
    function createReceiptCommandSubmitter(execute, sessionId, kind) {
      if (typeof execute !== "function") throw new TypeError("createReceiptCommandSubmitter requires execute(sessionId, line, attachments)");
      if (typeof sessionId !== "string" || sessionId === "") throw new TypeError("createReceiptCommandSubmitter requires a session id");
      if (kind !== "recheck" && kind !== "void") throw new TypeError("createReceiptCommandSubmitter requires recheck or void");
      const command = kind === "recheck" ? RECHECK_COMMAND : VOID_COMMAND;
      const validate = kind === "recheck" ? validateRecheckPayload : validateVoidPayload;
      const format = kind === "recheck" ? formatRecheckInput : formatVoidInput;
      const rejected = kind === "recheck" ? "The host rejected the recheck." : "The host rejected the void.";

      const failureText = (failure) => {
        if (typeof failure === "string" && failure) return failure;
        if (failure && typeof failure === "object") {
          if (typeof failure.message === "string" && failure.message) return failure.message;
          if (typeof failure.code === "string" && failure.code) return failure.code;
        }
        return "";
      };

      return async function submitReceipt(request) {
        let line;
        try {
          validate(request);
          line = "/" + command + " " + format(request);
        } catch (error) {
          return { ok: false, error: error && error.message ? String(error.message) : String(error) };
        }
        let response;
        try {
          response = await execute(sessionId, line, []);
        } catch (error) {
          return { ok: false, error: error && error.message ? String(error.message) : String(error) };
        }
        if (!response || typeof response !== "object") {
          return { ok: false, error: "The host returned no command response." };
        }
        if (response.ok !== true) {
          return { ok: false, error: failureText(response.error) || "The host command failed." };
        }
        const envelope = response.value;
        if (!envelope || typeof envelope !== "object" || !envelope.result || typeof envelope.result !== "object") {
          return { ok: false, error: "The host returned no command result." };
        }
        const text = typeof envelope.result.text === "string" ? envelope.result.text : "";
        if (envelope.result.kind !== "success") return { ok: false, error: text || rejected };
        const commandId = typeof envelope.commandId === "string" ? envelope.commandId : "";
        if (!commandId) return { ok: false, error: "The host returned no commandId." };
        const sourceEventSeq = envelope.result.sourceEventSeq;
        return {
          ok: true,
          commandId,
          text,
          ...(typeof sourceEventSeq === "number" && Number.isFinite(sourceEventSeq)
            ? { sourceEventSeq }
            : {}),
        };
      };
    }

    function createRecheckSubmitter(execute, sessionId) {
      return createReceiptCommandSubmitter(execute, sessionId, "recheck");
    }

    function createVoidSubmitter(execute, sessionId) {
      return createReceiptCommandSubmitter(execute, sessionId, "void");
    }

    // -----------------------------------------------------------------------
    // Rendering helpers.
    // -----------------------------------------------------------------------

    function safeDomId(value) {
      return String(value === undefined || value === null ? "" : value).replace(/[^A-Za-z0-9_-]/g, "-");
    }

    function artifactName(artifact) {
      if (!artifact || typeof artifact !== "object") return "artifact";
      if (artifact.kind === "file") {
        const path = typeof artifact.path === "string" ? artifact.path : "";
        const segments = path.split(/[\\/]/).filter((part) => part !== "");
        return segments.length > 0 ? segments[segments.length - 1] : (path || "file");
      }
      if (artifact.kind === "url") {
        return typeof artifact.url === "string" ? artifact.url.trim().replace(/^https?:\/\//i, "") : "url";
      }
      if (artifact.kind === "command") {
        return typeof artifact.command === "string" && artifact.command ? artifact.command : "command";
      }
      if (artifact.kind === "commit") {
        return typeof artifact.ref === "string" && artifact.ref ? artifact.ref : (artifact.sha || "commit");
      }
      return String(artifact.name || artifact.kind || "artifact");
    }

    function artifactMeta(artifact) {
      if (!artifact || typeof artifact !== "object") return "artifact";
      if (artifact.kind === "file") return "file" + (artifact.path ? " · " + String(artifact.path) : "");
      if (artifact.kind === "url") return "url" + (artifact.url ? " · " + String(artifact.url) : "");
      if (artifact.kind === "command") return "command";
      if (artifact.kind === "commit") return "commit";
      return String(artifact.kind || "artifact");
    }

    function artifactIcon(artifact) {
      if (!artifact || typeof artifact !== "object") return "DOC";
      if (artifact.kind === "url") return "URL";
      if (artifact.kind === "command") return "CMD";
      if (artifact.kind === "commit") return "SHA";
      if (artifact.kind === "file") {
        const name = artifactName(artifact);
        const dot = name.lastIndexOf(".");
        if (dot > 0 && dot < name.length - 1) return name.slice(dot + 1).toUpperCase().slice(0, 4);
        return "FILE";
      }
      return "DOC";
    }

    function sectionLabel(number, text) {
      return h("p", { className: "section-label" },
        h("span", { className: "number" }, String(number).padStart(2, "0")),
        h("span", null, text));
    }

    function statusMark(bucket) {
      const stroke = { stroke: "currentColor", strokeWidth: 1.5, strokeLinecap: "round", strokeLinejoin: "round" };
      const circle = (extra) => h("circle", { key: "c", cx: 10, cy: 10, r: 7.25, ...stroke, ...(extra || {}) });
      let shapes;
      if (bucket === "accepted") {
        shapes = [circle(), h("path", { key: "p", d: "M6.3 10.2l2.4 2.4 5-5.1", ...stroke })];
      } else if (bucket === "rejected" || bucket === "failed") {
        shapes = [circle(), h("path", { key: "p", d: "M7.1 7.1l5.8 5.8M12.9 7.1l-5.8 5.8", ...stroke })];
      } else if (bucket === "blocked") {
        shapes = [circle(), h("path", { key: "p", d: "M6.8 10h6.4", ...stroke })];
      } else if (bucket === "cancelled") {
        shapes = [circle(), h("path", { key: "p", d: "M6.8 10h6.4", ...stroke })];
      } else if (bucket === "legacy") {
        shapes = [circle({ strokeDasharray: "2.2 2.2" }), h("path", { key: "p", d: "M7.2 10h5.6", ...stroke })];
      } else if (bucket === "working") {
        shapes = [h("path", { key: "p", d: "M10 4.2a5.8 5.8 0 1 1-5.4 3.7", ...stroke }), h("path", { key: "q", d: "M4.4 5.2v2.9h2.9", ...stroke })];
      } else {
        shapes = [circle(), h("path", { key: "p", d: "M10 6.1v4.2l2.8 1.7", ...stroke })];
      }
      // [data-state="ongoing"] is the host's loading convention; dsh-codex-style's
      // reduced-motion layer explicitly exempts it (and its descendants).
      return h("span", { className: "status-mark", "aria-hidden": "true", ...(bucket === "working" ? { "data-state": "ongoing" } : {}) },
        h("svg", { viewBox: "0 0 20 20", width: 19, height: 19, fill: "none", focusable: "false" }, shapes));
    }

    function samIcon() {
      const stroke = { stroke: "currentColor", strokeWidth: 1.2, strokeLinecap: "round", strokeLinejoin: "round" };
      return h("svg", { className: "sam-icon", viewBox: "0 0 16 16", fill: "none", "aria-hidden": "true", focusable: "false" },
        h("path", { d: "M2.8 3.2h6.3a1.8 1.8 0 0 1 1.8 1.8v6.3H4.6a1.8 1.8 0 0 1-1.8-1.8V3.2Z", ...stroke }),
        h("path", { d: "M5.1 5.7h3.6M5.1 7.5h2.4", ...stroke }),
        h("path", { d: "M10.9 5.2h1.2a1.5 1.5 0 0 1 1.5 1.5v6.1H6.9", ...stroke }));
    }

    function rowStatusLabel(bucket, t) {
      return t("row." + bucket);
    }

    function artifactFeedbackKey(item, index) {
      const id = item && item.id !== undefined && item.id !== null ? String(item.id) : "";
      const revision = item && item.revision !== undefined && item.revision !== null ? String(item.revision) : "";
      return id + "\u0000" + revision + "\u0000" + String(index);
    }

    function renderArtifactRow(artifact, index, item, view) {
      const t = view.t;
      const kind = artifact && artifact.kind;
      const openable = kind === "file" || kind === "url";
      const icon = h("span", { className: "file-icon", "aria-hidden": "true" }, artifactIcon(artifact));
      const copy = h("span", { className: "artifact-copy" },
        h("span", { className: "artifact-name" }, artifactName(artifact)),
        h("span", { className: "artifact-meta" }, artifactMeta(artifact)));
      if (!openable) {
        return h("div", { className: "artifact artifact-static", key: "static-" + index }, icon, copy);
      }
      const action = kind === "url" ? t("artifact.open") : t("artifact.preview");
      const status = view.artifactStatusFor ? view.artifactStatusFor(item, index) : null;
      const opening = Boolean(status && status.state === "opening");
      const opened = Boolean(status && status.state === "opened");
      const error = status && status.state === "error" ? String(status.text || "") : "";
      const badge = opened
        ? h("span", {
          className: "artifact-badge",
          role: "status",
          "data-sam-artifact-badge": "opened",
        },
        h("span", { className: "artifact-badge-mark", "aria-hidden": "true" }, "✓"),
        t("artifact.opened"))
        : null;
      return h("div", {
        key: "open-" + index,
        className: "artifact-entry",
        "data-sam-artifact-row": String(index),
        "data-sam-artifact-state": status && status.state ? status.state : "idle",
      },
      h("button", {
        type: "button",
        className: "artifact",
        "data-sam-artifact": kind,
        disabled: !view.canOpenArtifacts || opening,
        "aria-busy": opening ? "true" : undefined,
        onClick: () => view.openArtifact(item, artifact, index),
      }, icon, copy, h("span", { className: "artifact-actions" }, badge, h("span", { className: "artifact-open" }, action))),
      error
        ? h("p", { className: "artifact-feedback", role: "alert", "data-sam-artifact-feedback": "" }, error)
        : null);
    }

    function renderSelfReport(item, view, startNumber) {
      const t = view.t;
      const result = item && item.result && typeof item.result === "object" ? item.result : null;
      const sections = [];
      let number = Number.isInteger(startNumber) && startNumber > 0 ? startNumber : 1;

      sections.push(h("div", { className: "detail-section", key: "self-summary" },
        sectionLabel(number++, t("detail.selfLabel")),
        result && result.summary
          ? h("p", { className: "summary-copy" }, String(result.summary))
          : h("p", { className: "empty" }, t("self.empty"))));

      if (result) {
        const artifacts = Array.isArray(result.artifacts) ? result.artifacts : [];
        if (artifacts.length > 0) {
          sections.push(h("div", { className: "detail-section", key: "self-artifacts" },
            sectionLabel(number++, t("self.artifacts")),
            h("div", { className: "artifacts" }, artifacts.map((artifact, index) => renderArtifactRow(artifact, index, item, view)))));
        }

        const checks = Array.isArray(result.checks) ? result.checks : [];
        if (checks.length > 0) {
          sections.push(h("div", { className: "detail-section", key: "self-checks" },
            sectionLabel(number++, t("self.checks")),
            h("ul", { className: "checks" }, checks.map((check, index) => {
              const failed = Boolean(check && check.exitCode !== undefined && check.exitCode !== null && Number(check.exitCode) !== 0);
              const command = check && check.command !== undefined && check.command !== null ? String(check.command) : "";
              const evidence = check && check.evidence ? " · " + String(check.evidence) : "";
              const exit = check && check.exitCode !== undefined && check.exitCode !== null
                ? " (" + t("self.exit", { code: String(check.exitCode) }) + ")"
                : "";
              return h("li", { key: "check-" + index, className: failed ? "is-fail" : undefined }, command + evidence + exit);
            }))));
        }

        const limitations = Array.isArray(result.limitations) ? result.limitations : [];
        if (limitations.length > 0) {
          sections.push(h("div", { className: "detail-section", key: "self-limitations" },
            sectionLabel(number++, t("self.limitations")),
            h("ul", { className: "limitations" }, limitations.map((limitation, index) => (
              h("li", { className: "limitation", key: "limit-" + index }, String(limitation))
            )))));
        }

        const references = Array.isArray(result.references) ? result.references : [];
        if (references.length > 0) {
          sections.push(h("div", { className: "detail-section", key: "self-references" },
            sectionLabel(number++, t("self.references")),
            h("ul", { className: "references" }, references.map((reference, index) => (
              h("li", { key: "ref-" + index }, String(reference))
            )))));
        }
      }

      return sections;
    }

    function renderProgressSection(item, view, number) {
      const t = view.t;
      const entries = item && Array.isArray(item.progress) ? item.progress.slice().reverse() : [];
      return h("div", { className: "detail-section", key: "progress" },
        sectionLabel(Number.isInteger(number) && number > 0 ? number : 6, t("progress.label")),
        entries.length > 0
          ? h("ol", { className: "timeline" }, entries.map((entry, index) => (
            h("li", { key: "progress-" + index },
              h("time", { dateTime: entry && entry.at ? String(entry.at) : undefined }, clockText(entry && entry.at)),
              h("span", null, entry && entry.note ? String(entry.note) : "—"))
          )))
          : h("p", { className: "empty" }, t("progress.empty")));
    }

    function renderEvidenceSection(item, view, number) {
      const t = view.t;
      const bucket = workitemBucket(item);
      if (bucket !== "review" && bucket !== "rejected" && bucket !== "accepted" && bucket !== "legacy") {
        return null;
      }
      const verification = item && item.verification && typeof item.verification === "object"
        ? item.verification
        : null;
      const evidence = verification && Array.isArray(verification.evidence)
        ? verification.evidence.filter((row) => row && typeof row === "object")
        : [];
      const checked = evidence.length > 0;
      const rows = evidence.map((row, index) => {
        const kind = typeof row.kind === "string" && row.kind ? row.kind : t("evidence.noKind");
        const ref = row.ref || row.path || row.url || row.command || "—";
        const facts = [];
        if (row.exists === true) facts.push(t("evidence.exists"));
        else if (row.exists === false) facts.push(t("evidence.missing"));
        if (row.hashMatches === true) facts.push(t("evidence.hashMatch"));
        else if (row.hashMatches === false) facts.push(t("evidence.hashMismatch"));
        if (row.hashError) facts.push(t("evidence.hashError", { error: String(row.hashError) }));
        return h("li", { key: "evidence-" + index, className: "evidence-row" },
          h("span", { className: "evidence-kind" }, kind),
          h("span", { className: "evidence-ref", title: String(ref) }, String(ref)),
          facts.length > 0 ? h("span", { className: "evidence-fact" }, facts.join(" · ")) : null);
      });
      const badge = checked
        ? t("evidence.badge.checked", { count: String(evidence.length) })
        : t("evidence.badge.empty");
      return h("div", {
        className: "detail-section evidence-section",
        key: "evidence",
        "data-sam-evidence": checked ? "checked" : "empty",
      },
      h("div", { className: "section-head" },
        sectionLabel(Number.isInteger(number) && number > 0 ? number : 1, t("evidence.label")),
        h("span", {
          className: "evidence-badge " + (checked ? "is-checked" : "is-empty"),
          "data-sam-evidence-badge": "",
        }, badge)),
      checked
        ? h("ul", { className: "evidence-list", "data-sam-evidence-list": "" }, rows)
        : h("p", { className: "empty" }, bucket === "legacy" ? t("evidence.legacyMissing") : t("evidence.missingSnapshot")),
      checked ? h("p", { className: "evidence-note", "data-sam-evidence-note": "" }, t("evidence.note")) : null,
      verification && verification.checkedAt
        ? h("p", { className: "evidence-meta" }, t("evidence.checkedAt", { time: timeText(verification.checkedAt) }))
        : null);
    }

    function renderMainSections(item, view) {
      const report = renderSelfReport(item, view, 1);
      const progress = renderProgressSection(item, view, report.length + 1);
      const evidence = renderEvidenceSection(item, view, report.length + 2);
      return evidence ? report.concat([progress, evidence]) : report.concat([progress]);
    }

    function verificationText(item, t) {
      const state = item && item.verification && typeof item.verification === "object"
        ? item.verification.state
        : undefined;
      if (state === undefined || state === null || state === "") return t("verification.unverified");
      if (VERIFICATION_STATES.indexOf(state) !== -1) return t("verification." + state);
      return String(state);
    }

    function acceptanceAuditText(acceptance, t) {
      if (!acceptance || typeof acceptance !== "object") return t("accept.none");
      const verdict = acceptance.verdict === "accepted"
        ? t("accept.verdict.accepted")
        : acceptance.verdict === "rejected"
          ? t("accept.verdict.rejected")
          : String(acceptance.verdict || "—");
      const pieces = [verdict];
      if (acceptance.voided && typeof acceptance.voided === "object") {
        const voided = acceptance.voided;
        pieces.unshift(t("receipt.voided"));
        const rawType = voided.byType === "user" || voided.byType === "host"
          ? t("accept.byType." + voided.byType)
          : String(voided.byType || "—");
        pieces.push(t("receipt.voidedBy", {
          byType: rawType,
          by: voided.by ? String(voided.by) : "—",
          time: timeText(voided.at),
        }));
      }
      if (Number.isInteger(acceptance.basedOnRevision)) {
        pieces.push(t("accept.basedOn", { revision: String(acceptance.basedOnRevision) }));
      }
      if (acceptance.byType || acceptance.by) {
        const rawType = typeof acceptance.byType === "string" ? acceptance.byType : "";
        const byType = rawType === "user" || rawType === "host" ? t("accept.byType." + rawType) : (rawType || "—");
        pieces.push(t("accept.by", {
          byType,
          by: acceptance.by ? String(acceptance.by) : "—",
          at: timeText(acceptance.at),
        }));
      }
      pieces.push(acceptance.note ? t("accept.note", { note: String(acceptance.note) }) : t("accept.noteEmpty"));
      return pieces.join(" · ");
    }

    function renderAudit(item, view) {
      const t = view.t;
      const state = view.state || {};
      const acceptance = item && item.acceptance && typeof item.acceptance === "object"
        ? item.acceptance
        : null;
      const revision = item && item.revision !== undefined && item.revision !== null
        ? "r" + String(item.revision)
        : "—";
      const session = item && (item.sessionId || state.ownerSessionId)
        ? String(item.sessionId || state.ownerSessionId)
        : "—";
      const rows = [
        [t("audit.revision"), revision],
        [t("audit.session"), session],
        [t("audit.updated"), timeText(item && item.updatedAt)],
        [t("audit.verification"), verificationText(item, t)],
        [t("audit.acceptance"), acceptanceAuditText(acceptance, t)],
        [t("audit.command"), acceptance && acceptance.commandId ? String(acceptance.commandId) : "—"],
      ];
      const body = [];
      rows.forEach((row, index) => {
        body.push(h(React.Fragment, { key: "audit-" + index },
          h("dt", null, row[0]),
          h("dd", null, row[1])));
      });
      return h("details", { className: "audit" },
        h("summary", null, t("audit.toggle")),
        h("dl", { className: "audit-body" }, body));
    }

    function renderDecisionResult(acceptance, t) {
      const accepted = acceptance && acceptance.verdict === "accepted";
      const voided = acceptance && acceptance.voided && typeof acceptance.voided === "object"
        ? acceptance.voided
        : null;
      const originalVerdict = accepted ? t("accept.verdict.accepted") : t("accept.verdict.rejected");
      const verdict = voided ? t("receipt.voided") : originalVerdict;
      const note = acceptance && acceptance.note ? t("accept.note", { note: String(acceptance.note) }) : t("accept.noteEmpty");
      const pieces = [];
      if (voided) pieces.push(t("receipt.voidedOriginal", { verdict: originalVerdict }));
      if (acceptance && (acceptance.byType || acceptance.by)) {
        const rawType = acceptance.byType === "user" || acceptance.byType === "host"
          ? t("accept.byType." + acceptance.byType)
          : String(acceptance.byType || "—");
        pieces.push(t("accept.by", {
          byType: rawType,
          by: acceptance.by ? String(acceptance.by) : "—",
          at: timeText(acceptance.at),
        }));
      }
      if (acceptance && Number.isInteger(acceptance.basedOnRevision)) {
        pieces.push(t("accept.basedOn", { revision: String(acceptance.basedOnRevision) }));
      }
      return h("div", { className: "decision-result " + (voided ? "voided" : accepted ? "accepted" : "rejected") },
        h("span", { className: "result-mark", "aria-hidden": "true" }, voided ? "∅" : accepted ? "✓" : "↩"),
        h("div", null,
          h("strong", null, verdict),
          h("p", null, note),
          pieces.length > 0 ? h("p", null, pieces.join(" · ")) : null));
    }

    function renderReviewForm(item, view) {
      const t = view.t;
      const busy = view.busyId === item.id;
      const unavailable = busy || !view.canSubmit;
      const raw = view.drafts[item.id] === undefined || view.drafts[item.id] === null
        ? ""
        : String(view.drafts[item.id]);
      const trimmed = raw.trim();
      const noteOpen = view.noteOpenId === item.id || trimmed.length > 0;
      const id = "sam-review-note-" + safeDomId(item.id);
      return h("form", {
        className: "review-form samx-review-form" + (busy ? " is-busy" : "") + (noteOpen ? " is-note-open" : ""),
        "data-sam-review-form": item.id,
        "data-note-open": noteOpen ? "true" : "false",
        onSubmit: (event) => {
          if (event && typeof event.preventDefault === "function") event.preventDefault();
        },
      },
      h("div", { className: "samx-review-context" },
        h("p", { className: "samx-eyebrow" }, t("review.eyebrow")),
        h("div", { className: "samx-review-context-line" },
          noteOpen ? h("label", { htmlFor: id }, t("accept.noteLabel")) : null,
          h("button", {
            type: "button",
            className: "samx-note-toggle",
            "data-sam-note-toggle": item.id,
            "aria-expanded": noteOpen ? "true" : "false",
            "aria-controls": id,
            onClick: () => view.setNoteOpenId(noteOpen ? null : item.id),
          }, noteOpen ? t("accept.noteHide") : t("accept.noteToggle")))),
      h("textarea", {
        id,
        rows: 2,
        value: trimmed,
        placeholder: t("accept.notePlaceholder"),
        disabled: unavailable,
        "data-sam-review-note": item.id,
        onChange: (event) => view.setDraft(item.id, event && event.target ? event.target.value : ""),
      }, trimmed),
      h("div", { className: "form-actions" },
        h("button", {
          type: "button",
          className: "btn-reject",
          "data-sam-review-verdict": "rejected",
          disabled: unavailable,
          onClick: () => view.submitReview(item, "rejected"),
        }, busy ? t("review.submitting") : t("review.reject")),
        h("button", {
          type: "button",
          className: "btn-accept",
          "data-sam-review-verdict": "accepted",
          disabled: unavailable,
          onClick: () => view.submitReview(item, "accepted"),
        }, busy ? t("review.submitting") : t("review.accept"))),
      h("p", { className: "samx-review-meta" },
        h("span", { className: "review-bound" }, t("accept.boundTo", { revision: String(item.revision) })),
        h("span", { className: "form-hint" }, t("accept.help"))));
    }

    // -----------------------------------------------------------------------
    // Main dock component. React.useState is called unconditionally at the top
    // so the dependency-free hooks runtime and the real host both agree.
    // -----------------------------------------------------------------------

    // -----------------------------------------------------------------------
    // Direction A · native inbox helpers.
    // -----------------------------------------------------------------------
    function inboxTone(bucket) {
      if (bucket === "accepted") return "ok";
      if (bucket === "rejected" || bucket === "blocked" || bucket === "failed") return "danger";
      if (bucket === "working" || bucket === "legacy" || bucket === "cancelled") return "muted";
      return "review";
    }

    function inboxBackIcon() {
      return h("svg", { className: "sam-icon", viewBox: "0 0 16 16", fill: "none", "aria-hidden": "true", focusable: "false" },
        h("path", { d: "M9.8 3.4L5.2 8l4.6 4.6", stroke: "currentColor", strokeWidth: 1.6, strokeLinecap: "round", strokeLinejoin: "round" }));
    }

    function inboxChevronRight() {
      return h("svg", { className: "sam-icon", viewBox: "0 0 16 16", fill: "none", "aria-hidden": "true", focusable: "false" },
        h("path", { d: "M6.2 3.4L10.8 8l-4.6 4.6", stroke: "currentColor", strokeWidth: 1.6, strokeLinecap: "round", strokeLinejoin: "round" }));
    }

    function inboxChevronDown() {
      return h("svg", { className: "sam-icon", viewBox: "0 0 16 16", fill: "none", "aria-hidden": "true", focusable: "false" },
        h("path", { d: "M3.4 6.2L8 10.8l4.6-4.6", stroke: "currentColor", strokeWidth: 1.6, strokeLinecap: "round", strokeLinejoin: "round" }));
    }

    function inboxChevronUp() {
      return h("svg", { className: "sam-icon", viewBox: "0 0 16 16", fill: "none", "aria-hidden": "true", focusable: "false" },
        h("path", { d: "M3.4 9.8L8 5.2l4.6 4.6", stroke: "currentColor", strokeWidth: 1.6, strokeLinecap: "round", strokeLinejoin: "round" }));
    }

    function inboxInfoIcon() {
      return h("svg", { className: "sam-icon", viewBox: "0 0 16 16", fill: "none", "aria-hidden": "true", focusable: "false" },
        h("circle", { cx: 8, cy: 8, r: 6.1, stroke: "currentColor", strokeWidth: 1.35 }),
        h("path", { d: "M8 7.3v3.4M8 5.1v.15", stroke: "currentColor", strokeWidth: 1.5, strokeLinecap: "round" }));
    }

    function inboxBucketKey(bucket) {
      if (bucket === "legacy") return "legacy";
      if (bucket === "accepted") return "accepted";
      return "active";
    }

    function inboxDetailHelp(item, bucket, t) {
      if (bucket === "review") return t("review.ready");
      if (bucket === "rejected") return t("review.rejectedHelp");
      if (bucket === "blocked" && item.blockedReason) return t("blocked.label", { reason: String(item.blockedReason) });
      if (bucket === "failed" && item.reason) return t("failed.label", { reason: String(item.reason) });
      if (bucket === "cancelled") {
        const reason = item.reason ? t("cancelled.label", { reason: String(item.reason) }) + " · " : "";
        return reason + t("end.endedTitle") + " · " + t("end.endedHelp");
      }
      if (bucket === "accepted") return t("accept.disclaimer");
      if (bucket === "legacy") return t("legacy.note");
      return t("review.notReadyHelp");
    }

    // One scan-friendly "why is this here" line under the title. Review rows
    // lead with what is being handed to the human (submitted time, artifacts,
    // checks); archived rows lead with the verdict note or why they are read-only.
    function inboxRowMeta(item, bucket, t) {
      const pieces = [String(item.id)];
      if (item && item.reworkOf && item.reworkOf.id) {
        pieces.push(t("inbox.reworkFrom", { id: String(item.reworkOf.id) }));
      }
      if (item && Array.isArray(item.reworkIds) && item.reworkIds.length > 0) {
        pieces.push(t("inbox.reworkCount", { count: String(item.reworkIds.length) }));
      }
      const result = item && item.result && typeof item.result === "object" ? item.result : null;
      const acceptance = item && item.acceptance && typeof item.acceptance === "object" ? item.acceptance : null;
      const artifacts = result && Array.isArray(result.artifacts) ? result.artifacts.length : 0;
      const checks = result && Array.isArray(result.checks) ? result.checks.length : 0;
      const updated = item && item.updatedAt !== undefined && item.updatedAt !== null && item.updatedAt !== ""
        ? timeText(item.updatedAt)
        : "";
      if (bucket === "review") {
        if (updated) pieces.push(t("inbox.submitted", { time: updated }));
        if (result) {
          pieces.push(t("inbox.artifactCount", { count: String(artifacts) }));
          pieces.push(t("inbox.checkCount", { count: String(checks) }));
        }
        return pieces.join(" · ");
      }
      if (bucket === "accepted") {
        const at = acceptance && acceptance.at ? timeText(acceptance.at) : updated;
        if (at) pieces.push(t("inbox.acceptedAt", { time: at }));
        pieces.push(acceptance && acceptance.note ? String(acceptance.note) : t("inbox.noteEmpty"));
        return pieces.join(" · ");
      }
      if (bucket === "rejected") {
        pieces.push(t("inbox.whyRejected"));
        pieces.push(t("inbox.artifactCount", { count: String(artifacts) }));
        return pieces.join(" · ");
      }
      if (bucket === "legacy") {
        if (updated) pieces.push(t("inbox.updated", { time: updated }));
        pieces.push(t("inbox.whyLegacy"));
        return pieces.join(" · ");
      }
      if (updated) pieces.push(t("inbox.updated", { time: updated }));
      if (bucket === "blocked") pieces.push(t("inbox.whyBlocked"));
      else if (bucket === "failed") pieces.push(t("inbox.whyFailed"));
      else if (bucket === "cancelled") pieces.push(t("inbox.whyCancelled"));
      else pieces.push(t("inbox.whyWorking"));
      return pieces.join(" · ");
    }

    function SamWorkitemDock(props) {
      const input = props && typeof props === "object" ? props : {};
      const t = asTranslator(input.t);
      const useProjection = input.useProjection;
      const submitAcceptance = input.submitAcceptance;
      const submitEnd = input.submitEnd;
      const submitRework = input.submitRework;
      const submitRecheck = input.submitRecheck;
      const submitVoid = input.submitVoid;
      const openArtifact = input.openArtifact;

      const [filter, setFilter] = React.useState("active");
      const [openId, setOpenId] = React.useState(null);
      const [detailTab, setDetailTab] = React.useState("summary");
      const [decisions, setDecisions] = React.useState({});
      const [ended, setEnded] = React.useState({});
      const [drafts, setDrafts] = React.useState({});
      const [busyId, setBusyId] = React.useState(null);
      const [reworkIssuedFor, setReworkIssuedFor] = React.useState(null);
      const [feedback, setFeedback] = React.useState(null);
      const [voidConfirmId, setVoidConfirmId] = React.useState(null);
      // A receipt action stays busy until the host projection carries the
      // commandId that the command response named. Nothing here mutates the
      // receipt, acceptance or void state locally.
      const [receiptPending, setReceiptPending] = React.useState(null);
      const [leaving, setLeaving] = React.useState([]);
      // Artifact open feedback lives next to the clicked artifact row: the
      // panel-level feedback strip is reserved for acceptance/end actions.
      const [artifactStatuses, setArtifactStatuses] = React.useState({});
      const [noteOpenId, setNoteOpenId] = React.useState(null);
      const [collapsed, setCollapsed] = React.useState(() => (
        readPanelCollapsedPreference(typeof window !== "undefined" ? window : null)
      ));
      const panelRef = useRef(null);
      // A ref callback runs before a child layout effect can read the node.
      // Mirror the committed panel into state so geometry mounts on the next
      // render with a stable, real element.
      const [panelNode, setPanelNode] = React.useState(null);
      const attachPanel = useRef((node) => {
        panelRef.current = node;
        setPanelNode((current) => (current === node ? current : node));
      }).current;
      const geometryApi = useRef({ pinCurrentHeight() {}, queueAutoRelease() {}, releaseAutoHeight() {} }).current;
      const scrollMemory = useRef({ listTop: 0, detailTop: 0 }).current;
      // S-24: O(1) row lookup keyed by the exact `data-sam-open` id. Rows
      // register themselves through one stable ref callback, so ids containing
      // any characters (slashes, quotes, spaces, control chars) stay exact keys
      // and are never interpolated into a CSS selector. A stale entry only
      // points at a detached element and is overwritten when its id remounts.
      const rowIndex = useRef(null);
      if (rowIndex.current === null) rowIndex.current = new Map();
      const registerRow = useRef((node) => {
        if (node && typeof node.getAttribute === "function") {
          rowIndex.current.set(node.getAttribute("data-sam-open"), node);
        }
      }).current;
      const geometryEnabled = typeof window !== "undefined" && typeof document !== "undefined"
        && (typeof React.useLayoutEffect === "function" || typeof React.useEffect === "function");

      const rawState = typeof useProjection === "function" ? useProjection(PROJECTION_KEY) : null;
      // S-33: keep every hook unconditional. A null first projection must run
      // the same hook sequence as a later object projection, so the empty-state
      // early return happens only after the
      // last hook below.
      const state = rawState && typeof rawState === "object" ? rawState : {};
      const sourceItems = Array.isArray(state.items) ? state.items : [];
      // S-05: pure derived data is memoized by its real inputs. Typing a note
      // (setDrafts) changes neither items/decisions/ended nor openId, so the
      // sort + map + bucketing + second sort + find + findIndex skip recompute.
      const displayItems = useMemo(
        () => effectiveItems(sortedWorkitems(state), decisions, ended),
        [sourceItems, decisions, ended],
      );
      const buckets = useMemo(() => {
        const next = { active: [], accepted: [], legacy: [] };
        displayItems.forEach((item) => {
          const bucket = inboxBucketKey(workitemBucket(item));
          next[bucket].push(item);
        });
        // "Open" keeps the updatedAt order inside a status, but what is waiting
        // on the human (fresh review) comes first.
        // Other active states follow so blocked/working/failed items never push
        // an actionable review below the fold.
        const activeWeight = { review: 0, rejected: 1, working: 2, blocked: 3, failed: 4, cancelled: 5 };
        next.active.sort((left, right) => (
          (activeWeight[workitemBucket(left)] ?? 9) - (activeWeight[workitemBucket(right)] ?? 9)
        ));
        return next;
      }, [displayItems]);
      const openItem = useMemo(
        () => (openId === null || openId === undefined
          ? null
          : (displayItems.find((item) => item.id === openId) || null)),
        [displayItems, openId],
      );
      const detailBucket = openItem ? workitemBucket(openItem) : null;
      const detailIndex = useMemo(
        () => (openItem ? (buckets[inboxBucketKey(detailBucket)] || []).findIndex((item) => item.id === openItem.id) : -1),
        [openItem, buckets, detailBucket],
      );
      React.useEffect(() => {
        if (!receiptPending) return undefined;
        const pending = receiptPending;
        if (!pending.commandId) return undefined;
        const projected = displayItems.find((candidate) => candidate && candidate.id === pending.id);
        const acceptance = projected && projected.acceptance && typeof projected.acceptance === "object"
          ? projected.acceptance
          : null;
        const receipt = acceptance && acceptance.receipt && typeof acceptance.receipt === "object"
          ? acceptance.receipt
          : null;
        const observed = pending.kind === "recheck"
          ? Boolean(receipt && receipt.lastCheck && String(receipt.lastCheck.commandId || "") === pending.commandId)
          : Boolean(acceptance && acceptance.voided && String(acceptance.voided.commandId || "") === pending.commandId);
        if (observed) {
          setFeedback({ ok: true, text: pending.text || t(pending.kind === "recheck" ? "receipt.recheckRecorded" : "receipt.voidRecorded") });
          setReceiptPending(null);
          setBusyId((current) => (current === pending.id ? null : current));
          return undefined;
        }
        const timer = setTimeout(() => {
          setFeedback({ ok: false, text: t("receipt.projectionTimeout") });
          setReceiptPending(null);
          setBusyId((current) => (current === pending.id ? null : current));
        }, 4000);
        return () => clearTimeout(timer);
      }, [receiptPending, displayItems]);
      // In-place departure: only verified acceptances enter `leaving`. Each
      // timer is derived from the entry's absolute deadline segments, so a
      // hover/focus pause does not consume time and resuming neither resets
      // nor restarts the five seconds. The cleanup closes the window between
      // re-renders, and paused entries deliberately schedule no timer.
      React.useEffect(() => {
        if (leaving.length === 0) return undefined;
        const now = Date.now();
        const timers = [];
        leaving.forEach((entry) => {
          if (entry.hovering || entry.focused) return;
          const startedAt = typeof entry.startedAt === "number" ? entry.startedAt : now;
          const elapsed = Math.max(0, now - startedAt);
          const wait = Math.max(0, entry.remainingMs - elapsed);
          timers.push(setTimeout(() => {
            setLeaving((previous) => previous.flatMap((current) => {
              if (current.id !== entry.id) return [current];
              if (current.hovering || current.focused) return [current];
              const currentStart = typeof current.startedAt === "number" ? current.startedAt : Date.now();
              const remaining = current.remainingMs - Math.max(0, Date.now() - currentStart);
              if (remaining <= 0) return [];
              return [{ ...current, remainingMs: remaining, startedAt: Date.now() }];
            }));
          }, wait));
        });
        return () => {
          timers.forEach((timer) => clearTimeout(timer));
        };
      }, [leaving]);
      // WI-314 / S-33: with nothing to show (or no projection yet) the dock
      // must leave no chrome at all. Both early returns live after the last
      // unconditional hook so a null -> object projection re-renders the full
      // panel through the same hook order/count.
      if (!rawState || typeof rawState !== "object") return null;
      if (displayItems.length === 0 && leaving.length === 0) return null;

      const counts = { active: buckets.active.length, accepted: buckets.accepted.length, legacy: buckets.legacy.length };
      const canSubmit = typeof submitAcceptance === "function";
      const canEnd = typeof submitEnd === "function";
      const canRework = typeof submitRework === "function";
      const canRecheck = typeof submitRecheck === "function";
      const canVoid = typeof submitVoid === "function";
      const canOpenArtifacts = typeof openArtifact === "function";
      const tabKeys = ["active", "accepted", "legacy"];
      const detailKeys = ["summary", "evidence", "records"];
      const safeFilter = tabKeys.indexOf(filter) !== -1 ? filter : "active";
      const viewMode = openItem ? "detail" : "list";
      const detailList = openItem ? (buckets[inboxBucketKey(detailBucket)] || []) : [];

      function afterRender(work) {
        if (typeof window === "undefined" || typeof document === "undefined" || !panelNode) return;
        const win = window;
        const run = () => {
          if (!panelNode || (typeof panelNode.isConnected === "boolean" && !panelNode.isConnected)) return;
          try { work(panelNode); } catch (error) { /* focus helpers are best effort */ }
        };
        if (typeof win.requestAnimationFrame === "function") {
          win.requestAnimationFrame(() => win.requestAnimationFrame(run));
        } else if (typeof win.setTimeout === "function") {
          win.setTimeout(run, 0);
        }
      }

      // S-24: look rows up through the index populated by registerRow instead
      // of a querySelectorAll linear scan; isConnected filters stale (detached)
      // entries whose id has not yet remounted.
      function findRow(id) {
        const found = rowIndex.current.get(String(id));
        if (found && (typeof found.isConnected !== "boolean" || found.isConnected)) return found;
        return null;
      }

      function findTab(root, key, detail) {
        const selector = detail
          ? '[data-sam-detail-tab="' + key + '"]'
          : '[data-sam-tab="' + key + '"]';
        return root.querySelector(selector);
      }

      function focusListTarget(root, preferredId, scrollTop) {
        const scroller = root.querySelector("[data-sam-list-scroll]");
        if (scroller) scroller.scrollTop = scrollTop;
        let target = preferredId !== null && preferredId !== undefined ? findRow(preferredId) : null;
        if (!target) target = root.querySelector("[data-sam-open]");
        if (!target) target = findTab(root, filter, false);
        if (target && typeof target.focus === "function") target.focus({ preventScroll: true });
      }

      function openItemDetail(id) {
        const root = panelRef.current || panelNode;
        if (root) {
          const scroller = root.querySelector("[data-sam-list-scroll]");
          if (scroller) scrollMemory.listTop = scroller.scrollTop;
        }
        setFeedback(null);
        setArtifactStatuses({});
        setNoteOpenId(null);
        setReworkIssuedFor(null);
        setOpenId(id);
        setDetailTab("summary");
        scrollMemory.detailTop = 0;
        afterRender((node) => {
          const back = node.querySelector("[data-sam-back]");
          if (back && typeof back.focus === "function") back.focus({ preventScroll: true });
        });
      }

      // S-25: one delegated opener for the whole list instead of a per-row
      // closure. A fixed `[data-sam-open]` attribute selector is safe — the
      // id is never interpolated into it; the raw id is read off the element.
      function openRowByEvent(event) {
        const target = event && event.target;
        const row = target && typeof target.closest === "function"
          ? target.closest("[data-sam-open]")
          : null;
        if (row) {
          const id = row.getAttribute && row.getAttribute("data-sam-open");
          if (id !== null && id !== undefined) openItemDetail(id);
        }
      }

      function closeDetail() {
        const lastId = openId;
        const restoreTop = scrollMemory.listTop;
        setFeedback(null);
        setArtifactStatuses({});
        setNoteOpenId(null);
        setReworkIssuedFor(null);
        setOpenId(null);
        setDetailTab("summary");
        scrollMemory.detailTop = 0;
        afterRender((node) => focusListTarget(node, lastId, restoreTop));
      }

      function selectFilter(next) {
        if (next === filter || tabKeys.indexOf(next) === -1) return;
        scrollMemory.listTop = 0;
        scrollMemory.detailTop = 0;
        setFeedback(null);
        setArtifactStatuses({});
        // Leaving rows belong to the old list's slot. Switching tabs ends the
        // in-place departure instead of carrying ghosts into another bucket.
        setLeaving([]);
        setFilter(next);
        afterRender((node) => {
          const scroller = node.querySelector("[data-sam-list-scroll]");
          if (scroller) scroller.scrollTop = 0;
        });
      }

      function selectDetailTab(next) {
        if (next === detailTab || detailKeys.indexOf(next) === -1) return;
        scrollMemory.detailTop = 0;
        setDetailTab(next);
        afterRender((node) => {
          const scroller = node.querySelector("[data-sam-detail-scroll]");
          const tabs = node.querySelector(".samx-detail-tabs");
          // The short detail viewport has to spend its pixels on the report,
          // not on a repeated title block. Align the sticky tab strip with the
          // top of the scroller so the chosen section starts in view.
          if (scroller && tabs && typeof tabs.getBoundingClientRect === "function"
            && typeof scroller.getBoundingClientRect === "function") {
            const delta = tabs.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
            const maxScroll = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
            // Only park the tabs at the top when the chosen tab actually has
            // enough content to scroll there. Otherwise a clamped scroll would
            // leave a half-sliced title peeking above an almost-empty tab.
            scroller.scrollTop = maxScroll >= delta + 1
              ? Math.max(0, Math.round(scroller.scrollTop + delta))
              : 0;
          } else if (scroller) {
            scroller.scrollTop = 0;
          }
          const tab = findTab(node, next, true);
          if (tab && typeof tab.focus === "function") tab.focus({ preventScroll: true });
        });
      }

      function moveTabFocus(event, keys, current, activate, detail) {
        if (!event || !event.key) return;
        const index = keys.indexOf(current);
        if (index < 0) return;
        let nextIndex = index;
        if (event.key === "ArrowRight") nextIndex = (index + 1) % keys.length;
        else if (event.key === "ArrowLeft") nextIndex = (index - 1 + keys.length) % keys.length;
        else if (event.key === "Home") nextIndex = 0;
        else if (event.key === "End") nextIndex = keys.length - 1;
        else return;
        if (typeof event.preventDefault === "function") event.preventDefault();
        const next = keys[nextIndex];
        activate(next);
        afterRender((node) => {
          const tab = findTab(node, next, detail);
          if (tab && typeof tab.focus === "function") tab.focus({ preventScroll: true });
        });
      }

      function toggleCollapsed() {
        const next = !collapsed;
        if (!collapsed) {
          const root = panelRef.current || panelNode;
          if (root) {
            const listScroller = root.querySelector("[data-sam-list-scroll]");
            if (listScroller) scrollMemory.listTop = listScroller.scrollTop;
            const detailScroller = root.querySelector("[data-sam-detail-scroll]");
            if (detailScroller) scrollMemory.detailTop = detailScroller.scrollTop;
          }
        }
        const expanding = collapsed;
        setCollapsed(next);
        writePanelCollapsedPreference(typeof window !== "undefined" ? window : null, next);
        afterRender((node) => {
          if (expanding) {
            const listScroller = node.querySelector("[data-sam-list-scroll]");
            if (listScroller) listScroller.scrollTop = scrollMemory.listTop;
            const detailScroller = node.querySelector("[data-sam-detail-scroll]");
            if (detailScroller) detailScroller.scrollTop = scrollMemory.detailTop;
          }
          const button = node.querySelector("[data-sam-panel-collapse]");
          if (button && typeof button.focus === "function") button.focus({ preventScroll: true });
        });
      }

      function setDraft(id, value) {
        setDrafts((previous) => ({ ...previous, [id]: value }));
      }

      // Hover and focus are independent holds on one countdown. Only the
      // transition into/out of the paused state adjusts the remaining segment;
      // a second hold entering or one of two holds leaving changes nothing.
      function setLeavingHold(id, field, value) {
        setLeaving((previous) => previous.map((entry) => {
          if (entry.id !== id || entry[field] === value) return entry;
          const wasPaused = entry.hovering || entry.focused;
          const next = { ...entry, [field]: value };
          const isPaused = next.hovering || next.focused;
          if (!wasPaused && isPaused) {
            const now = Date.now();
            const startedAt = typeof entry.startedAt === "number" ? entry.startedAt : now;
            next.remainingMs = Math.max(0, entry.remainingMs - Math.max(0, now - startedAt));
            next.startedAt = null;
          } else if (wasPaused && !isPaused) {
            next.startedAt = Date.now();
          }
          return next;
        }));
      }

      function artifactStatusFor(item, index) {
        return artifactStatuses[artifactFeedbackKey(item, index)] || null;
      }

      async function handleDiagnosticOpen(item, artifact, index) {
        const statusKey = artifactFeedbackKey(item, index);
        if (!canOpenArtifacts) {
          const errorKey = "artifact.error.openFailed";
          setArtifactStatuses((previous) => ({
            ...previous,
            [statusKey]: { state: "error", text: t(errorKey) },
          }));
          return { ok: false, errorKey };
        }
        setFeedback(null);
        setArtifactStatuses((previous) => ({
          ...previous,
          [statusKey]: { state: "opening" },
        }));
        let result;
        try {
          result = await openArtifact(item, artifact);
        } catch (error) {
          result = { ok: false, errorKey: "artifact.error.openFailed" };
        }
        if (result && result.ok === true) {
          setArtifactStatuses((previous) => ({
            ...previous,
            [statusKey]: { state: "opened" },
          }));
        } else {
          const key = result && ARTIFACT_ERROR_KEYS.indexOf(result.errorKey) !== -1
            ? result.errorKey
            : "artifact.error.openFailed";
          setArtifactStatuses((previous) => ({
            ...previous,
            [statusKey]: { state: "error", text: t(key) },
          }));
        }
        return result;
      }

      async function submitReview(item, verdict) {
        if (!canSubmit) return { ok: false, error: "No host submit seam is available." };
        const raw = drafts[item.id] === undefined || drafts[item.id] === null ? "" : String(drafts[item.id]);
        const review = {
          id: item.id,
          verdict,
          basedOnRevision: item.revision,
          note: raw.trim(),
        };
        setBusyId(item.id);
        setFeedback(null);
        let result;
        try {
          result = await submitAcceptance(review);
        } catch (error) {
          result = { ok: false, error: error && error.message ? String(error.message) : String(error) };
        }
        if (result && result.ok === true) {
          const acceptance = {
            verdict,
            byType: "user",
            by: t("accept.localBy"),
            basedOnRevision: item.revision,
            note: review.note,
            at: new Date().toISOString(),
            commandId: typeof result.commandId === "string" ? result.commandId : undefined,
          };
          setDecisions((previous) => ({ ...previous, [item.id]: { revision: item.revision, verdict, acceptance } }));
          setDrafts((previous) => {
            if (!(item.id in previous)) return previous;
            const next = { ...previous };
            delete next[item.id];
            return next;
          });
          // The host only returns `sourceEventSeq` after it has refreshed the
          // owner's authoritative projection. That is the narrow contract for
          // an in-place verified acceptance: the row keeps its slot, shows the
          // accepted state with a strikethrough, and leaves after five
          // pauseable seconds. A missing seq means the old projection warning
          // path must stay visible; we never guess from the free-form text.
          const acceptedInPlace = verdict === "accepted"
            && typeof result.sourceEventSeq === "number"
            && Number.isFinite(result.sourceEventSeq);
          if (acceptedInPlace) {
            const sourceList = buckets[safeFilter] || [];
            const sourceIndex = sourceList.findIndex((candidate) => candidate.id === item.id);
            const neighbor = sourceList[sourceIndex + 1] || sourceList[sourceIndex - 1] || null;
            setLeaving((previous) => [
              ...previous.filter((entry) => entry.id !== item.id),
              {
                id: item.id,
                filter: safeFilter,
                index: sourceIndex >= 0 ? sourceIndex : sourceList.length,
                durationMs: ACCEPTANCE_LEAVE_MS,
                remainingMs: ACCEPTANCE_LEAVE_MS,
                startedAt: Date.now(),
                hovering: false,
                focused: false,
                // The local decision is already reflected in displayItems; this
                // snapshot only keeps the row coherent if a projection drops
                // the item before the departure finishes.
                item: {
                  ...item,
                  verification: { ...(item.verification || {}), state: "accepted" },
                  acceptance,
                },
              },
            ]);
            setOpenId(null);
            setDetailTab("summary");
            afterRender((node) => focusListTarget(node, neighbor ? neighbor.id : null, scrollMemory.listTop));
          } else {
            // Both verdicts return to the list. Fallback accept (host has not
            // published a verified refresh) resets to the top and keeps the
            // projection warning banner; reject restores the original scroll.
            const restoreTop = verdict === "accepted" ? 0 : scrollMemory.listTop;
            scrollMemory.listTop = restoreTop;
            setFeedback({
              ok: true,
              text: typeof result.text === "string" && result.text ? result.text : t("accept.recorded"),
            });
            setOpenId(null);
            setDetailTab("summary");
            afterRender((node) => focusListTarget(node, verdict === "accepted" ? null : item.id, restoreTop));
          }
        } else {
          let message = t("accept.unknownError");
          if (result && typeof result.error === "string" && result.error) message = result.error;
          else if (result && result.errorKey) message = t(result.errorKey);
          setFeedback({ ok: false, text: t("accept.failed", { error: message }) });
        }
        setBusyId(null);
        return result;
      }

      async function endWorkitem(item) {
        if (!canEnd) {
          setFeedback({ ok: false, text: t("end.noHost") });
          return { ok: false, error: "No host end seam is available." };
        }
        setBusyId(item.id);
        setFeedback(null);
        let result;
        try {
          result = await submitEnd({ id: item.id, reason: t("end.defaultReason") });
        } catch (error) {
          result = { ok: false, error: error && error.message ? String(error.message) : String(error) };
        }
        if (result && result.ok === true) {
          setEnded((previous) => ({
            ...previous,
            [item.id]: { revision: item.revision, reason: t("end.defaultReason") },
          }));
          setFeedback({
            ok: true,
            text: typeof result.text === "string" && result.text ? result.text : t("end.recorded"),
          });
          afterRender((node) => {
            const back = node.querySelector("[data-sam-back]");
            if (back && typeof back.focus === "function") back.focus({ preventScroll: true });
          });
        } else {
          let message = t("accept.unknownError");
          if (result && typeof result.error === "string" && result.error) message = result.error;
          else if (result && result.errorKey) message = t(result.errorKey);
          else if (!canEnd) message = t("end.noHost");
          setFeedback({ ok: false, text: t("end.failed", { error: message }) });
        }
        setBusyId(null);
        return result;
      }

      async function reworkWorkitem(item) {
        if (!canRework) {
          setFeedback({ ok: false, text: t("rework.noHost") });
          return { ok: false, error: "No host rework seam is available." };
        }
        const note = item && item.acceptance && typeof item.acceptance.note === "string"
          ? item.acceptance.note.trim()
          : "";
        if (!note) {
          setFeedback({ ok: false, text: t("rework.needNote") });
          return { ok: false, error: "No review comment is available for rework." };
        }
        setBusyId(item.id);
        setFeedback(null);
        let result;
        try {
          result = await submitRework({ id: item.id });
        } catch (error) {
          result = { ok: false, error: error && error.message ? String(error.message) : String(error) };
        }
        if (result && result.ok === true) {
          const basis = String(
            (item.acceptance && (item.acceptance.commandId || item.acceptance.at))
            || item.revision
            || ""
          );
          setReworkIssuedFor(String(item.id) + "|" + basis);
          setFeedback({
            ok: true,
            text: typeof result.text === "string" && result.text ? result.text : t("rework.recorded"),
          });
        } else {
          let message = t("accept.unknownError");
          if (result && typeof result.error === "string" && result.error) message = result.error;
          else if (result && result.errorKey) message = t(result.errorKey);
          setFeedback({ ok: false, text: t("rework.failed", { error: message }) });
        }
        setBusyId(null);
        return result;
      }

      async function receiptWorkitem(item, kind) {
        const submitter = kind === "recheck" ? submitRecheck : submitVoid;
        const noHostKey = kind === "recheck" ? "receipt.recheckNoHost" : "receipt.voidNoHost";
        if (typeof submitter !== "function") {
          setFeedback({ ok: false, text: t(noHostKey) });
          return { ok: false, error: "No host receipt seam is available." };
        }
        if (kind === "recheck" && !(item && item.acceptance && item.acceptance.receipt)) {
          setFeedback({ ok: false, text: t("receipt.recheckHasNoReceipt") });
          return { ok: false, error: "No receipt is available to recheck." };
        }
        setVoidConfirmId(null);
        setReceiptPending({ id: item.id, kind, commandId: "", text: "" });
        setBusyId(item.id);
        setFeedback(null);
        let result;
        try {
          result = await submitter({ id: item.id });
        } catch (error) {
          result = { ok: false, error: error && error.message ? String(error.message) : String(error) };
        }
        if (result && result.ok === true) {
          const text = typeof result.text === "string" && result.text
            ? result.text
            : t(kind === "recheck" ? "receipt.recheckRecorded" : "receipt.voidRecorded");
          // With a host projection refresh, keep the busy state until the
          // authoritative item actually contains this commandId. Without one
          // the command succeeded but no projection is coming: say so now.
          if (typeof result.sourceEventSeq === "number" && Number.isFinite(result.sourceEventSeq) && result.commandId) {
            setReceiptPending({
              id: item.id,
              kind,
              commandId: String(result.commandId),
              text,
            });
            return result;
          }
          setReceiptPending(null);
          setFeedback({ ok: true, text });
        } else {
          setReceiptPending(null);
          let message = t("accept.unknownError");
          if (result && typeof result.error === "string" && result.error) message = result.error;
          else if (result && result.errorKey) message = t(result.errorKey);
          setFeedback({
            ok: false,
            text: t(kind === "recheck" ? "receipt.recheckFailed" : "receipt.voidFailed", { error: message }),
          });
        }
        setBusyId(null);
        return result;
      }

      function recheckWorkitem(item) {
        return receiptWorkitem(item, "recheck");
      }

      function voidWorkitem(item) {
        return receiptWorkitem(item, "void");
      }

      function handleKeyDown(event) {
        if (!event || event.key !== "Escape") return;
        if (viewMode !== "detail" || collapsed) return;
        if (event.defaultPrevented) return;
        if (typeof event.preventDefault === "function") event.preventDefault();
        closeDetail();
      }

      // The translator/view object is shared with the existing self-report,
      // evidence and audit renderers so their markup stays byte-for-byte the
      // same after moving under the new tabs.
      const view = {
        t,
        state,
        drafts,
        busyId,
        noteOpenId,
        setNoteOpenId,
        canSubmit,
        canEnd,
        canOpenArtifacts,
        startReview: () => {},
        setDraft,
        submitReview,
        endWorkitem,
        openArtifact: handleDiagnosticOpen,
        artifactStatusFor,
      };

      const collapseButton = h("button", {
        type: "button",
        className: "samx-collapse",
        "data-sam-panel-collapse": "",
        "aria-controls": "sam-panel-body",
        "aria-expanded": collapsed ? "false" : "true",
        "aria-label": t(collapsed ? "panel.expand" : "panel.collapse"),
        title: t(collapsed ? "panel.expandHint" : "panel.collapseHint"),
        onClick: toggleCollapsed,
      }, collapsed ? inboxChevronUp() : inboxChevronDown());

      const brand = h("div", { className: "samx-brand" },
        h("span", { className: "samx-mark", "aria-hidden": "true" }, samIcon()),
        h("h2", { className: "samx-title" }, t("panel.title")));

      const collapsedHeader = collapsed
        ? h("header", { className: "samx-head samx-head-collapsed" },
          brand,
          h("span", { className: "samx-collapsed-counts" },
            t("inbox.collapsedSummary", { active: String(counts.active), accepted: String(counts.accepted) })),
          collapseButton)
        : null;

      if (viewMode === "list") {
        const listHeader = h("header", { className: "samx-head samx-head-list" },
          brand,
          h("div", {
            className: "samx-tabs",
            role: "tablist",
            "aria-label": t("inbox.tabsLabel"),
            onKeyDown: (event) => moveTabFocus(event, tabKeys, safeFilter, selectFilter, false),
          }, tabKeys.map((key) => {
            const selected = safeFilter === key;
            return h("button", {
              key,
              type: "button",
              role: "tab",
              id: "sam-inbox-tab-" + key,
              className: "samx-tab",
              "data-sam-tab": key,
              "aria-selected": selected ? "true" : "false",
              "aria-controls": "sam-panel-body",
              tabIndex: selected ? 0 : -1,
              onClick: () => { if (!selected) selectFilter(key); },
            },
            h("span", null, t("inbox.tab." + key)),
            h("span", { className: "samx-tab-n" }, String(counts[key] || 0)));
          })),
          collapseButton);

        const currentList = buckets[safeFilter] || [];
        const leavingRows = leaving
          .filter((entry) => entry.filter === safeFilter && !currentList.some((item) => item.id === entry.id))
          .slice()
          .sort((left, right) => left.index - right.index);
        const rowModels = currentList.map((item) => ({ item, entry: null, bucket: workitemBucket(item) }));
        leavingRows.forEach((entry) => {
          const item = displayItems.find((candidate) => candidate.id === entry.id) || entry.item;
          if (!item) return;
          const at = Math.min(Math.max(0, entry.index), rowModels.length);
          rowModels.splice(at, 0, { item, entry, bucket: "accepted" });
        });
        const leavingHint = t("inbox.leavingHint", { seconds: String(ACCEPTANCE_LEAVE_MS / 1000) });
        const leavingAria = (entry) => t("inbox.acceptedAria", { id: String(entry.id) }) + " · "
          + (entry.hovering || entry.focused ? t("inbox.leavingPaused") : leavingHint);
        const rows = rowModels.map(({ item, entry, bucket }) => {
          const tone = inboxTone(bucket);
          if (entry) {
            const paused = Boolean(entry.hovering || entry.focused);
            return h("div", {
              key: item.id,
              className: "samx-row status-accepted is-leaving",
              "data-sam-workitem": item.id,
              "data-sam-leaving": item.id,
              "data-sam-leaving-paused": paused ? "true" : "false",
              role: "group",
              tabIndex: 0,
              "aria-label": leavingAria(entry),
              title: paused ? t("inbox.leavingPaused") : leavingHint,
              onMouseEnter: () => setLeavingHold(entry.id, "hovering", true),
              onMouseLeave: () => setLeavingHold(entry.id, "hovering", false),
              onFocus: () => setLeavingHold(entry.id, "focused", true),
              onBlur: () => setLeavingHold(entry.id, "focused", false),
            },
            h("span", { className: "samx-status " + tone }, statusMark("accepted")),
            h("span", { className: "samx-row-main" },
              h("span", { className: "samx-row-title" }, item.title ? String(item.title) : String(item.id)),
              h("span", { className: "samx-row-meta" }, inboxRowMeta(item, "accepted", t))),
            h("span", { className: "samx-pill " + tone }, t("inbox.leavingLabel")),
            h("span", {
              className: "samx-leaving-bar",
              "aria-hidden": "true",
              style: {
                animationDuration: String(entry.durationMs) + "ms",
                animationPlayState: paused ? "paused" : "running",
              },
            }));
          }
          return h("button", {
            key: item.id,
            type: "button",
            className: "samx-row status-" + bucket,
            "data-sam-workitem": item.id,
            "data-sam-open": item.id,
            // S-24: self-registers in the row index; S-25: no per-row closure —
            // opening is delegated to one handler on the list section.
            ref: registerRow,
          },
          h("span", { className: "samx-status " + tone }, statusMark(bucket)),
          h("span", { className: "samx-row-main" },
            h("span", { className: "samx-row-title" }, item.title ? String(item.title) : String(item.id)),
            h("span", { className: "samx-row-meta" }, inboxRowMeta(item, bucket, t))),
          h("span", { className: "samx-pill " + tone }, rowStatusLabel(bucket, t)),
          h("span", { className: "samx-chev", "aria-hidden": "true" }, inboxChevronRight()));
        });

        let empty = null;
        if (rowModels.length === 0) {
          empty = h("div", { className: "samx-empty", role: "status" },
            h("span", { className: "samx-empty-icon" }, statusMark(safeFilter === "legacy" ? "legacy" : "accepted")),
            h("h3", null, t("inbox.empty." + safeFilter)),
            h("p", null, t("inbox.emptyHint")));
        }

        return h("section", {
          ref: attachPanel,
          className: "sam-panel is-list" + (collapsed ? " is-collapsed" : ""),
          "data-sam-panel": "",
          "data-view": "list",
          "data-sam-collapsed": collapsed ? "true" : "false",
          role: "region",
          "aria-label": t("panel.title"),
          onKeyDown: handleKeyDown,
          onClick: openRowByEvent,
        },
        h("div", {
          className: "sam-resizer",
          "data-sam-resizer": "",
          "data-sam-panel-resize": "",
          role: "separator",
          "aria-orientation": "horizontal",
          tabIndex: 0,
          "aria-label": t("resize.label"),
          title: t("resize.hint"),
          "aria-valuemin": PANEL_HEIGHT_MIN,
          "aria-valuemax": PANEL_HEIGHT_MIN,
          "aria-valuenow": PANEL_HEIGHT_MIN,
        }),
        collapsed ? collapsedHeader : listHeader,
        feedback ? h("div", {
          className: "samx-feedback" + (feedback.ok ? "" : " error"),
          role: feedback.ok ? "status" : "alert",
          "data-sam-feedback": "",
        }, feedback.text) : null,
        h("div", {
          className: "samx-list",
          id: "sam-panel-body",
          "data-sam-list-scroll": "",
          role: "tabpanel",
          "aria-labelledby": "sam-inbox-tab-" + safeFilter,
        },
        h("div", {
          className: "samx-sr-only",
          role: "status",
          "aria-live": "polite",
          "aria-atomic": "true",
          "data-sam-leaving-status": "",
        }, leavingRows.length > 0 ? leavingRows.map(leavingAria).join(" ") : ""),
        safeFilter === "legacy" && currentList.length > 0
          ? h("div", { className: "samx-banner", role: "note" }, inboxInfoIcon(), h("span", null, t("inbox.legacyBanner")))
          : null,
        rows.length > 0 ? rows : empty),
        geometryEnabled && panelNode
          ? h(SamPanelGeometry, { node: panelNode, panelRef, t, api: geometryApi })
          : null);
      }

      // ----- detail view -----
      const branchKey = inboxBucketKey(detailBucket);
      const acceptance = openItem.acceptance && typeof openItem.acceptance === "object" ? openItem.acceptance : null;
      const recordBanner = acceptance
        ? h("div", {
          className: "samx-record " + (acceptance.voided ? "muted" : detailBucket === "accepted" ? "" : detailBucket === "rejected" ? "danger" : "muted"),
          "data-sam-acceptance-record": acceptance.voided ? "voided" : detailBucket === "accepted" ? "accepted" : String(acceptance.verdict || ""),
        }, renderDecisionResult(acceptance, t))
        : null;
      const reworkOf = openItem.reworkOf && typeof openItem.reworkOf === "object" ? openItem.reworkOf : null;
      const linkedReworks = openItem
        ? displayItems.filter((other) => other && other.id !== openItem.id
          && other.reworkOf && other.reworkOf.id === openItem.id)
        : [];
      const sourceItem = reworkOf && reworkOf.id
        ? (displayItems.find((other) => other && other.id === reworkOf.id) || null)
        : null;
      const currentAcceptanceCommandId = acceptance && acceptance.commandId ? String(acceptance.commandId) : "";
      const currentAcceptanceAt = acceptance && acceptance.at ? String(acceptance.at) : "";
      const isCurrentRework = (child) => {
        const link = child && child.reworkOf;
        if (!link) return false;
        if (currentAcceptanceCommandId && link.acceptanceCommandId) return String(link.acceptanceCommandId) === currentAcceptanceCommandId;
        return Boolean(currentAcceptanceAt) && String(link.acceptanceAt || "") === currentAcceptanceAt;
      };
      const currentRework = detailBucket === "rejected" ? (linkedReworks.find(isCurrentRework) || null) : null;
      const reworkNote = acceptance && typeof acceptance.note === "string" ? acceptance.note.trim() : "";
      const reworkBasisKey = String((acceptance && (acceptance.commandId || acceptance.at)) || openItem.revision || "");
      const reworkPending = reworkIssuedFor !== null
        && reworkIssuedFor === String(openItem.id) + "|" + reworkBasisKey
        && !currentRework;

      const detailHeader = h("header", { className: "samx-head samx-head-detail" },
        h("button", { type: "button", className: "samx-back", "data-sam-back": "", onClick: closeDetail },
          inboxBackIcon(), h("span", null, t("inbox.back"))),
        h("span", { className: "samx-position" },
          detailIndex >= 0
            ? t("inbox.position", { index: String(detailIndex + 1), total: String(detailList.length) })
            : t("inbox.tab." + branchKey)),
        collapseButton);

      const detailTabs = h("nav", {
        className: "samx-detail-tabs",
        role: "tablist",
        "aria-label": t("inbox.detailTabsLabel"),
        onKeyDown: (event) => moveTabFocus(event, detailKeys, detailTab, selectDetailTab, true),
      },
        detailKeys.map((key) => {
          const selected = detailTab === key;
          return h("button", {
            key,
            type: "button",
            role: "tab",
            id: "sam-inbox-dtab-" + key,
            className: "samx-detail-tab",
            "data-sam-detail-tab": key,
            "aria-selected": selected ? "true" : "false",
            "aria-controls": "sam-inbox-detail-panel",
            tabIndex: selected ? 0 : -1,
            onClick: () => { if (!selected) selectDetailTab(key); },
          }, t("inbox.detail." + key));
        }));

      let panelContent;
      if (detailTab === "evidence") {
        const evidence = renderEvidenceSection(openItem, view, 1);
        panelContent = evidence || h("p", { className: "empty samx-note" }, t("inbox.evidencePending"));
      } else if (detailTab === "records") {
        const progress = renderProgressSection(openItem, view, 1);
        panelContent = h(React.Fragment, null, progress, renderAudit(openItem, view));
      } else {
        panelContent = renderSelfReport(openItem, view, 1);
      }

      const detailScroller = h("div", { className: "samx-detail-scroll", "data-sam-detail-scroll": "" },
        h("article", { className: "samx-detail-inner" },
          h("header", { className: "samx-detail-heading" },
            h("div", { className: "samx-kicker" },
              h("span", { className: "samx-badge " + inboxTone(detailBucket) }, rowStatusLabel(detailBucket, t)),
              h("span", { className: "samx-id" }, String(openItem.id)),
              openItem.updatedAt
                ? h(React.Fragment, null,
                  h("span", { className: "samx-dot", "aria-hidden": "true" }, "·"),
                  h("span", { className: "samx-updated" }, t("inbox.updated", { time: timeText(openItem.updatedAt) })))
                : null),
            h("h2", { className: "samx-detail-title", id: "sam-inbox-detail-title" }, openItem.title ? String(openItem.title) : String(openItem.id)),
            h("p", { className: "samx-detail-meta" }, inboxDetailHelp(openItem, detailBucket, t))),
          recordBanner,
          renderReceiptSection(),
          renderReworkSection(),
          detailTabs,
          h("div", {
            className: "samx-tabpanel",
            id: "sam-inbox-detail-panel",
            role: "tabpanel",
            "aria-labelledby": "sam-inbox-dtab-" + detailTab,
            "data-sam-detail-panel": detailTab,
          }, panelContent))

      );

      function renderEndBar() {
        const activeBucket = detailBucket === "working" || detailBucket === "blocked";
        if (!activeBucket) return null;
        return h("footer", { className: "samx-foot", "data-sam-decision": "end" },
          h("div", { className: "samx-foot-inner" },
            h("div", { className: "samx-foot-info" },
              h("p", { className: "samx-eyebrow" }, t("end.eyebrow")),
              h("p", { className: "samx-foot-title" }, t("end.title")),
              h("p", { className: "samx-foot-help" }, t("end.help")),
              detailBucket === "blocked" && openItem.blockedReason
                ? h("p", { className: "samx-foot-reason" }, t("blocked.label", { reason: String(openItem.blockedReason) }))
                : null,
              !canEnd ? h("p", { className: "samx-foot-help" }, t("end.noHost")) : null),
            h("div", { className: "samx-foot-actions" },
              h("button", {
                type: "button",
                className: "samx-btn samx-btn-end",
                "data-sam-end": openItem.id,
                disabled: !canEnd || Boolean(busyId),
                onClick: () => endWorkitem(openItem),
              }, busyId === openItem.id ? t("end.ending") : t("end.button")))));
      }

      function renderReworkSection() {
        if (!reworkOf && linkedReworks.length === 0 && !(detailBucket === "rejected" && !currentRework)) return null;
        const relation = reworkOf
          ? h("div", { className: "samx-rework-source", "data-sam-rework-source": String(reworkOf.id) },
            h("div", { className: "samx-rework-line" },
              h("span", { className: "samx-eyebrow" }, t("rework.fromLabel")),
              sourceItem
                ? h("button", {
                  type: "button",
                  className: "samx-related-link",
                  "data-sam-rework-source-open": reworkOf.id,
                  onClick: () => openItemDetail(reworkOf.id),
                }, t("rework.openSource", { id: String(reworkOf.id) }))
                : h("span", { className: "samx-related-link-text" }, String(reworkOf.id))),
            h("p", { className: "samx-related-meta" },
              t("rework.basis", { revision: String(reworkOf.revision ?? "—") }),
              sourceItem && sourceItem.title ? " · " + String(sourceItem.title) : ""),
            h("blockquote", { className: "samx-related-note" },
              h("span", { className: "samx-related-note-label" }, t("rework.reviewNote") + "："),
              String(reworkOf.note || "")))
          : h("div", { className: "samx-rework-source", "data-sam-rework-history": String(linkedReworks.length) },
            h("p", { className: "samx-eyebrow" }, t("rework.historyTitle", { count: String(linkedReworks.length) })),
            h("ul", { className: "samx-related-list" },
              linkedReworks.map((child) => {
                const childBucket = workitemBucket(child);
                const link = child.reworkOf || {};
                return h("li", { key: child.id, className: "samx-related-item" },
                  h("button", {
                    type: "button",
                    className: "samx-related-link",
                    "data-sam-rework-link": child.id,
                    onClick: () => openItemDetail(child.id),
                  },
                  h("span", { className: "samx-related-link-text" }, t("rework.openRework", { id: String(child.id) })),
                  h("span", { className: "samx-badge " + inboxTone(childBucket) }, rowStatusLabel(childBucket, t))),
                  h("span", { className: "samx-related-meta" },
                    t("rework.basis", { revision: String(link.revision ?? "—") }),
                    child.createdAt ? " · " + t("rework.startedAt", { time: timeText(child.createdAt) }) : ""));
              })));

        const action = detailBucket === "rejected" && !currentRework
          ? h("div", { className: "samx-rework-action", "data-sam-rework-action": "" },
            h("div", { className: "samx-rework-copy" },
              h("p", { className: "samx-eyebrow" }, t("rework.eyebrow")),
              h("p", { className: "samx-rework-title" }, t("rework.title")),
              h("p", { className: "samx-rework-help" }, reworkNote ? t("rework.help") : t("rework.needNote")),
              !canRework ? h("p", { className: "samx-rework-help" }, t("rework.noHost")) : null),
            h("div", { className: "samx-rework-actions" },
              h("button", {
                type: "button",
                className: "samx-btn samx-btn-primary samx-btn-rework",
                "data-sam-rework": openItem.id,
                disabled: !canRework || Boolean(busyId) || !reworkNote || reworkPending,
                onClick: () => reworkWorkitem(openItem),
              }, busyId === openItem.id ? t("rework.working") : reworkPending ? t("rework.pending") : t("rework.button"))))
          : null;

        if (!relation && !action) return null;
        return h("section", {
          className: "samx-rework",
          "data-sam-rework-relations": "",
          "aria-label": t("rework.relationTitle"),
        }, relation, action);
      }

      // R1 receipt: the summary is always available without opening the
      // raw JSON. Recheck is reproducible only when a snapshot exists; void
      // is a two-step action for every active acceptance (legacy included).
      function renderReceiptSection() {
        if (!acceptance) return null;
        const receipt = acceptance.receipt && typeof acceptance.receipt === "object"
          ? acceptance.receipt
          : null;
        const snapshot = receipt && receipt.snapshot && typeof receipt.snapshot === "object"
          ? receipt.snapshot
          : null;
        const lastCheck = receipt && receipt.lastCheck && typeof receipt.lastCheck === "object"
          ? receipt.lastCheck
          : null;
        const voided = acceptance.voided && typeof acceptance.voided === "object"
          ? acceptance.voided
          : null;
        const pending = receiptPending && String(receiptPending.id) === String(openItem.id)
          ? receiptPending
          : null;
        const actionBusy = Boolean(busyId) || Boolean(receiptPending);
        const coverage = snapshot && ["full", "partial", "none"].indexOf(snapshot.coverage) !== -1
          ? snapshot.coverage
          : "none";
        const outcome = lastCheck && ["clean", "partial", "changed", "unavailable"].indexOf(lastCheck.outcome) !== -1
          ? lastCheck.outcome
          : "unavailable";
        const receiptState = voided ? "voided" : !snapshot ? "legacy" : lastCheck ? outcome : "captured";
        const chip = voided
          ? t("receipt.voided")
          : !snapshot
            ? t("receipt.fileStatus.unverifiable")
            : lastCheck
              ? t("receipt.outcome." + outcome)
              : t("receipt.coverage." + coverage);
        const count = (value) => (typeof value === "number" && Number.isFinite(value) ? String(value) : "0");
        const snapshotCounts = snapshot && snapshot.counts && typeof snapshot.counts === "object" ? snapshot.counts : {};
        const labelForByType = (value) => (value === "user" || value === "host"
          ? t("accept.byType." + value)
          : String(value || "—"));

        const body = [];
        body.push(h("div", { className: "samx-receipt-head" },
          h("p", { className: "samx-eyebrow" }, t("receipt.label")),
          h("span", {
            className: "samx-receipt-chip is-" + receiptState,
            "data-sam-receipt-chip": receiptState,
          }, chip)));

        if (snapshot) {
          body.push(h("p", { className: "samx-receipt-summary", "data-sam-receipt-summary": "" },
            t("receipt.snapshotSummary", {
              bound: count(snapshotCounts.bound),
              unverifiable: count(snapshotCounts.unverifiable),
              skipped: count(snapshotCounts.skipped),
              total: count(Array.isArray(snapshot.items) ? snapshot.items.length : 0),
            })));
          body.push(h("p", { className: "samx-receipt-meta" },
            t("receipt.captured", { time: timeText(snapshot.capturedAt) }),
            receipt && receipt.id ? " · " + t("receipt.id", { id: String(receipt.id) }) : ""));
          if (lastCheck) {
            const c = lastCheck.counts && typeof lastCheck.counts === "object" ? lastCheck.counts : {};
            body.push(h("p", {
              className: "samx-receipt-last",
              "data-sam-receipt-last-check": outcome,
            }, t("receipt.lastCheck", {
              time: timeText(lastCheck.at),
              outcome: t("receipt.outcome." + outcome),
              same: count(c.same),
              tracked: count(c.tracked),
              changed: count(c.changed),
              missing: count(c.missing),
              unstable: count(c.unstable),
              unavailable: count(c.unavailable),
            })));
            if (count(c.tracked) === "0") {
              body.push(h("p", { className: "samx-receipt-note" }, t("receipt.trackedNone")));
            }
          } else {
            body.push(h("p", { className: "samx-receipt-note", "data-sam-receipt-no-check": "" }, t("receipt.noCheck")));
          }
        } else {
          body.push(h("p", {
            className: "samx-receipt-note",
            "data-sam-receipt-legacy": "",
          }, t("receipt.old")));
        }

        if (voided) {
          body.push(h("div", { className: "samx-receipt-voided", "data-sam-receipt-voided": "" },
            h("p", null,
              h("strong", null, t("receipt.voided")),
              " · ",
              t("receipt.voidedBy", {
                byType: labelForByType(voided.byType),
                by: voided.by ? String(voided.by) : "—",
                time: timeText(voided.at),
              })),
            voided.note ? h("p", null, t("receipt.voidNote", { note: String(voided.note) })) : null,
            h("p", { className: "samx-receipt-note" }, t("receipt.voidedHint"))));
        } else {
          const confirmingVoid = voidConfirmId === openItem.id;
          if (snapshot) {
            const recheckBusy = Boolean(pending && pending.kind === "recheck");
            body.push(h("button", {
              type: "button",
              className: "samx-btn",
              "data-sam-receipt-recheck": openItem.id,
              "aria-busy": recheckBusy ? "true" : undefined,
              disabled: !canRecheck || actionBusy || confirmingVoid,
              onClick: () => recheckWorkitem(openItem),
            }, recheckBusy ? t("receipt.recheckWorking") : t("receipt.recheck")));
            if (!canRecheck) {
              body.push(h("p", { className: "samx-receipt-note" }, t("receipt.recheckNoHost")));
            }
          }
          const voidBusy = Boolean(pending && pending.kind === "void");
          if (!canVoid) {
            body.push(h("p", { className: "samx-receipt-note" }, t("receipt.voidNoHost")));
          } else if (confirmingVoid) {
            body.push(h("div", {
              className: "samx-receipt-confirm",
              "data-sam-receipt-void-confirm-box": "",
              role: "group",
            },
              h("p", null, t("receipt.voidConfirm")),
              h("div", { className: "samx-receipt-actions" },
                h("button", {
                  type: "button",
                  className: "samx-btn samx-btn-danger",
                  "data-sam-receipt-void-confirm": openItem.id,
                  "aria-busy": voidBusy ? "true" : undefined,
                  disabled: actionBusy,
                  onClick: () => voidWorkitem(openItem),
                }, voidBusy ? t("receipt.voidWorking") : t("receipt.voidConfirmButton")),
                h("button", {
                  type: "button",
                  className: "samx-btn",
                  "data-sam-receipt-void-cancel": openItem.id,
                  disabled: actionBusy,
                  onClick: () => setVoidConfirmId(null),
                }, t("receipt.voidCancel")))));
          } else {
            body.push(h("button", {
              type: "button",
              className: "samx-btn samx-btn-danger",
              "data-sam-receipt-void": openItem.id,
              "aria-busy": voidBusy ? "true" : undefined,
              disabled: actionBusy,
              onClick: () => setVoidConfirmId(openItem.id),
            }, voidBusy ? t("receipt.voidWorking") : t("receipt.void")));
          }
        }

        if (receipt) {
          body.push(h("details", {
            className: "samx-receipt-details",
            "data-sam-receipt-details": "",
          },
            h("summary", null, t("receipt.details")),
            h("pre", { className: "samx-receipt-raw", "data-sam-receipt-raw": "" }, JSON.stringify(receipt, null, 2))));
        }

        return h("section", {
          className: "samx-receipt",
          "data-sam-receipt": "",
          "data-sam-receipt-id": receipt && receipt.id ? String(receipt.id) : "",
          "data-sam-receipt-state": receiptState,
          "data-sam-receipt-busy": pending ? pending.kind : "false",
          "aria-label": t("receipt.label"),
        }, ...body);
      }

      function renderReviewBar() {
        if (detailBucket !== "review" && detailBucket !== "rejected") return null;
        return h("footer", { className: "samx-foot samx-foot-review", "data-sam-decision": "review" },
          renderReviewForm(openItem, view));
      }

      const footer = renderReviewBar() || renderEndBar();

      return h("section", {
        ref: attachPanel,
        className: "sam-panel is-detail status-" + detailBucket
          + (collapsed ? " is-collapsed" : ""),
        "data-sam-panel": "",
        "data-view": "detail",
        "data-sam-collapsed": collapsed ? "true" : "false",
        "data-sam-detail": openItem.id,
        role: "region",
        "aria-label": t("panel.title"),
        onKeyDown: handleKeyDown,
      },
      feedback ? h("div", {
        className: "samx-feedback" + (feedback.ok ? "" : " error"),
        role: feedback.ok ? "status" : "alert",
        "data-sam-feedback": "",
      }, feedback.text) : null,
      collapsed ? collapsedHeader : detailHeader,
      h("div", { className: "samx-detail", id: "sam-panel-body" }, detailScroller, footer),
      geometryEnabled && panelNode
        ? h(SamPanelGeometry, { node: panelNode, panelRef, t, api: geometryApi })
        : null);
    }

    function SamWorkitemDetails(props) {
      const input = props && typeof props === "object" ? props : {};
      const t = asTranslator(input.t);
      const item = input.item;
      if (!item || typeof item !== "object") return null;
      const bucket = workitemBucket(item);
      return h("section", { className: "sam-panel" },
        h("div", { className: "detail" },
          h("div", { className: "detail-main" }, renderMainSections(item, {
            t,
            canOpenArtifacts: false,
            openArtifact: () => Promise.resolve({ ok: false, errorKey: "artifact.error.openFailed" }),
          })),
          renderAudit(item, { t, state: input.state || {} })));
    }

module.exports = {
  PROJECTION_KEY,
  workitemBucket,
  timestampKey,
  sortedWorkitems,
  dockSummary,
  SamWorkitemDock,
  SamWorkitemDetails,
  createAcceptanceSubmitter,
  createEndSubmitter,
  createReworkSubmitter,
  createRecheckSubmitter,
  createVoidSubmitter,
  createArtifactOpener,
  artifactTarget,
  fileAddressFor,
};
