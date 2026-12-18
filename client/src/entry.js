var i18n = require("./client.i18n.js");
var styles = require("./client.styles.js");
var geometry = require("./client.geometry.js");
var components = require("./client.components.js");

var MESSAGES = i18n.MESSAGES;
var setHostLocaleId = i18n.setHostLocaleId;
var resolveLocale = i18n.resolveLocale;
var timeText = i18n.timeText;
var clockText = i18n.clockText;
var STYLE_TEXT = styles.STYLE_TEXT;
var INBOX_STYLE = styles.INBOX_STYLE;
var BREAKPOINTS = styles.BREAKPOINTS;
var PROJECTION_KEY = components.PROJECTION_KEY;
var SamWorkitemDock = components.SamWorkitemDock;
var SamWorkitemDetails = components.SamWorkitemDetails;
var createAcceptanceSubmitter = components.createAcceptanceSubmitter;
var createEndSubmitter = components.createEndSubmitter;
var createReworkSubmitter = components.createReworkSubmitter;
var createRecheckSubmitter = components.createRecheckSubmitter;
var createVoidSubmitter = components.createVoidSubmitter;
var createArtifactOpener = components.createArtifactOpener;
var timestampKey = components.timestampKey;
var workitemBucket = components.workitemBucket;
var sortedWorkitems = components.sortedWorkitems;
var dockSummary = components.dockSummary;
var artifactTarget = components.artifactTarget;
var fileAddressFor = components.fileAddressFor;
var HostGeometryAdapter = geometry.HostGeometryAdapter;
var SamPanelGeometry = geometry.SamPanelGeometry;
var derivePanelGeometry = geometry.derivePanelGeometry;
var PANEL_HEIGHT_STORAGE_KEY = geometry.PANEL_HEIGHT_STORAGE_KEY;
var PANEL_COLLAPSED_STORAGE_KEY = geometry.PANEL_COLLAPSED_STORAGE_KEY;
var readPanelHeightPreference = geometry.readPanelHeightPreference;
var writePanelHeightPreference = geometry.writePanelHeightPreference;
var readPanelCollapsedPreference = geometry.readPanelCollapsedPreference;
var writePanelCollapsedPreference = geometry.writePanelCollapsedPreference;

const NS = "superagent-mode";
// S-19: host-facing slot/inject string keys live as frozen named constants so
// the registration contract has a single source of truth. They are module
// internal (not added to `exports`); tests assert the literal values through
// apply()/inject, keeping the export surface unchanged.
const HOST_KEYS = Object.freeze({
  slotConversationInputDock: "conversation.input.dock",
  slotIdSamWorkitems: "sam-workitems",
  serviceSidebarRight: "sidebarRight",
  serviceSidebarRightTabs: "sidebarRightTabs",
  sidebarBrowserTab: "browser",
  depSlots: "slots",
  depLocale: "locale",
  depRemote: "remote",
  depRemoteCommands: "remote.commands",
});

    function apply(ctx) {
      // S-17: capture the host UI locale from the locale service (fail-open) so
      // Intl date formatting follows the host language, not document/navigator.
      if (ctx && typeof ctx.get === "function") {
        try {
          const localeService = ctx.get(HOST_KEYS.depLocale, false);
          const snapshot = localeService && typeof localeService.getSnapshot === "function"
            ? localeService.getSnapshot()
            : (localeService && typeof localeService.getLocale === "function" ? localeService.getLocale() : undefined);
          setHostLocaleId(snapshot && typeof snapshot === "object" && typeof snapshot.active === "string" && snapshot.active
            ? snapshot.active
            : "");
        } catch (_error) {
          setHostLocaleId("");
        }
      }
      ctx.effect(() => ctx.locale.register(NS, MESSAGES), "superagent-mode: client dictionaries");

      let sidebarRight = null;
      if (ctx && typeof ctx.inject === "function") {
        ctx.inject([HOST_KEYS.serviceSidebarRight], (services) => {
          sidebarRight = services && services.sidebarRight ? services.sidebarRight : null;
        });
      }
      let sidebarRightTabs = null;
      if (ctx && typeof ctx.inject === "function") {
        ctx.inject([HOST_KEYS.serviceSidebarRightTabs], (services) => {
          sidebarRightTabs = services && services.sidebarRightTabs ? services.sidebarRightTabs : null;
        });
      }

      ctx.effect(() => {
        if (typeof document === "undefined" || !document || !document.head) return () => {};
        const style = document.createElement("style");
        style.textContent = STYLE_TEXT + "\n" + INBOX_STYLE;
        document.head.appendChild(style);
        return () => {
          if (style && typeof style.remove === "function") style.remove();
        };
      }, "superagent-mode: styles");

      ctx.slots.inject(HOST_KEYS.slotConversationInputDock, () =>
        ctx.slots.register({
          name: HOST_KEYS.slotConversationInputDock,
          id: HOST_KEYS.slotIdSamWorkitems,
          order: 10,
          locale: NS,
          inject: (sessionId) => ({
            submitAcceptance: createAcceptanceSubmitter(
              (sid, line, attachments) => ctx.remote.commands.execute(sid, line, attachments),
              sessionId,
            ),
            submitEnd: createEndSubmitter(
              (sid, line, attachments) => ctx.remote.commands.execute(sid, line, attachments),
              sessionId,
            ),
            submitRework: createReworkSubmitter(
              (sid, line, attachments) => ctx.remote.commands.execute(sid, line, attachments),
              sessionId,
            ),
            submitRecheck: createRecheckSubmitter(
              (sid, line, attachments) => ctx.remote.commands.execute(sid, line, attachments),
              sessionId,
            ),
            submitVoid: createVoidSubmitter(
              (sid, line, attachments) => ctx.remote.commands.execute(sid, line, attachments),
              sessionId,
            ),
            openArtifact: createArtifactOpener({
              getSidebarRight: () => sidebarRight,
              canOpenUrlInSidebar: () => Boolean(
                sidebarRightTabs && typeof sidebarRightTabs.get === "function" && sidebarRightTabs.get(HOST_KEYS.sidebarBrowserTab),
              ),
              sessionId,
            }),
          }),
        }, SamWorkitemDock));
    }

module.exports = {
  inject: [HOST_KEYS.depSlots, HOST_KEYS.depLocale, HOST_KEYS.depRemote, HOST_KEYS.depRemoteCommands],
  apply,
  MESSAGES,
  PROJECTION_KEY,
  STYLE_TEXT,
  INBOX_STYLE,
  BREAKPOINTS,
  resolveLocale,
  timeText,
  clockText,
  timestampKey,
  workitemBucket,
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
  HostGeometryAdapter,
  SamPanelGeometry,
  derivePanelGeometry,
  PANEL_HEIGHT_STORAGE_KEY,
  PANEL_COLLAPSED_STORAGE_KEY,
  readPanelHeightPreference,
  writePanelHeightPreference,
  readPanelCollapsedPreference,
  writePanelCollapsedPreference,
};
