var React = require("react");
var styles = require("./client.styles.js");
var BREAKPOINTS = styles.BREAKPOINTS;

    const PANEL_HEIGHT_STORAGE_KEY = "superagent-mode:sam-panel-height.v1";
    const PANEL_HEIGHT_MIN = 160;
    const PANEL_HEIGHT_STEP = 24;
    const PANEL_COLLAPSED_STORAGE_KEY = "superagent-mode:sam-panel-collapsed.v1";

    function readPanelHeightPreference(win) {
      try {
        const raw = win.localStorage.getItem(PANEL_HEIGHT_STORAGE_KEY);
        if (raw === null || raw === undefined || raw === "") return null;
        const value = Number(raw);
        return Number.isFinite(value) && value > 0 ? value : null;
      } catch (error) {
        return null;
      }
    }

    function writePanelHeightPreference(win, value) {
      try {
        if (value === null || value === undefined) win.localStorage.removeItem(PANEL_HEIGHT_STORAGE_KEY);
        else win.localStorage.setItem(PANEL_HEIGHT_STORAGE_KEY, String(Math.round(value)));
        return true;
      } catch (error) {
        return false;
      }
    }

    function readPanelCollapsedPreference(win) {
      try {
        return win.localStorage.getItem(PANEL_COLLAPSED_STORAGE_KEY) === "1";
      } catch (error) {
        return false;
      }
    }

    function writePanelCollapsedPreference(win, collapsed) {
      try {
        if (collapsed) win.localStorage.setItem(PANEL_COLLAPSED_STORAGE_KEY, "1");
        else win.localStorage.removeItem(PANEL_COLLAPSED_STORAGE_KEY);
        return true;
      } catch (error) {
        return false;
      }
    }

    // -----------------------------------------------------------------------
    // S-09 single source of truth for the panel's derived geometry. One pure
    // function maps a state snapshot to the three derived values (width,
    // height, drag-cap) the panel writes; the writers below never re-derive
    // the math themselves.
    // -----------------------------------------------------------------------
    function derivePanelGeometry(source) {
      const snapshot = source || {};
      const floorHalf = (height) => Math.max(0, Math.floor((Number(height) || 0) * 0.5));
      const pointerActive = Boolean(snapshot.pointerActive);
      const hasScroller = Boolean(snapshot.scroller);
      let capNumber = Number(snapshot.cap) || 0;
      let capVar = null;
      if (!pointerActive) {
        if (hasScroller) {
          capNumber = floorHalf(snapshot.scroller.clientHeight);
          capVar = capNumber + "px";
        } else {
          const cssMax = parseFloat(snapshot.cssMaxHeight);
          capNumber = Number.isFinite(cssMax) && cssMax > 0 ? Math.floor(cssMax) : floorHalf(snapshot.innerHeight);
        }
      }
      let width = null;
      if (snapshot.card && typeof snapshot.card.getBoundingClientRect === "function") {
        const rect = snapshot.card.getBoundingClientRect();
        const w = rect ? rect.width : 0;
        if (w > 0) width = Math.round(w * 100) / 100 + "px";
      }
      let height = null;
      const minHeight = Math.min(PANEL_HEIGHT_MIN, capNumber > 0 ? capNumber : PANEL_HEIGHT_MIN);
      if (snapshot.pointerActive && snapshot.pointerValue !== null && snapshot.pointerValue !== undefined) {
        height = Math.round(snapshot.pointerValue) + "px";
      } else if (snapshot.detailView) {
        const narrow = Boolean(snapshot.narrow);
        const maxHeight = narrow ? 620 : 610;
        const ratio = narrow ? 0.76 : 0.7;
        const viewport = snapshot.innerHeight > 0 ? Math.round(snapshot.innerHeight * ratio) : maxHeight;
        height = Math.max(minHeight, Math.min(maxHeight, viewport)) + "px";
      } else if (snapshot.manual !== null && snapshot.manual !== undefined) {
        height = Math.round(snapshot.manual) + "px";
      } else if (snapshot.pinned && snapshot.frozen !== null && snapshot.frozen !== undefined) {
        height = Math.round(snapshot.frozen) + "px";
      }
      return { capNumber, width, height, capVar };
    }

    // -----------------------------------------------------------------------
    // HostGeometryAdapter (S-02). Every host-private attribute name lives ONLY
    // in HOST_ANCHORS and the four semantic methods below; the geometry engine
    // never references the literal strings, so a host DOM-contract change only
    // touches this block. `root` is the panel element; doc/win derive from it.
    // -----------------------------------------------------------------------
    const HOST_ANCHORS = {
      composerCard: "data-composer-card",
      composerSeat: "data-composer-seat",
      chainOverlayFallback: "data-chain-overlay-fallback",
      conversationScroll: "data-conversation-scroll",
      phase: "data-phase",
      contentPhase: "data-content-phase",
    };

    function elementVisible(el, win) {
      if (!el || typeof el.getClientRects !== "function") return false;
      if (el.getClientRects().length === 0) return false;
      const style = win && typeof win.getComputedStyle === "function" ? win.getComputedStyle(el) : null;
      return !style || (style.visibility !== "hidden" && style.display !== "none");
    }

    const HostGeometryAdapter = {
      getCard(root) {
        const doc = root.ownerDocument;
        const win = doc && doc.defaultView ? doc.defaultView : null;
        let node = root.parentElement;
        while (node && doc && node !== doc.body && node !== doc.documentElement) {
          if (typeof node.querySelectorAll === "function") {
            const cards = Array.prototype.slice.call(node.querySelectorAll("[" + HOST_ANCHORS.composerCard + "]"));
            for (let index = 0; index < cards.length; index += 1) {
              if (cards[index] !== root && elementVisible(cards[index], win)) return cards[index];
            }
          }
          node = node.parentElement;
        }
        return null;
      },
      getObservedRoot(root) {
        const doc = root.ownerDocument;
        let node = root.parentElement;
        let stack = null;
        let chainFallback = null;
        while (node && doc && node !== doc.body && node !== doc.documentElement) {
          if (typeof node.hasAttribute === "function") {
            if (node.hasAttribute(HOST_ANCHORS.composerSeat)) return node;
            if (!chainFallback && node.hasAttribute(HOST_ANCHORS.chainOverlayFallback)) chainFallback = node;
          }
          if (!stack && typeof node.querySelector === "function" && node.querySelector("[" + HOST_ANCHORS.composerCard + "]")) stack = node;
          node = node.parentElement;
        }
        return chainFallback || stack || root.parentElement;
      },
      getScroller(root) {
        const doc = root.ownerDocument;
        let node = root.parentElement;
        while (node) {
          if (typeof node.hasAttribute === "function" && node.hasAttribute(HOST_ANCHORS.conversationScroll)) return node;
          if (doc && (node === doc.body || node === doc.documentElement)) break;
          node = node.parentElement;
        }
        return null;
      },
      getPhaseRoot(root) {
        const doc = root.ownerDocument;
        let node = root.parentElement;
        while (node && doc && node !== doc.body && node !== doc.documentElement) {
          if (typeof node.hasAttribute === "function"
            && (node.hasAttribute(HOST_ANCHORS.phase) || node.hasAttribute(HOST_ANCHORS.contentPhase))) return node;
          node = node.parentElement;
        }
        return null;
      },
    };

    // Host geometry lives in a child component so the dependency-free client
    // tests (which only provide React.useState) can still render the dock.
    // The DOM hooks read the real composer card and conversation scroller
    // instead of copying host CSS variables, and every listener is torn down
    // with the panel.
    function SamPanelGeometry(props) {
      const panelRef = props && props.panelRef ? props.panelRef : null;
      const attachedNode = props && props.node ? props.node : null;
      const api = props && props.api ? props.api : null;
      const t = props && typeof props.t === "function" ? props.t : (key) => key;
      const layoutEffect = typeof React.useLayoutEffect === "function" ? React.useLayoutEffect : React.useEffect;
      const adapter = props && props.geometryAdapter && typeof props.geometryAdapter === "object"
        ? props.geometryAdapter
        : HostGeometryAdapter;

      layoutEffect(() => {
        const panel = attachedNode || (panelRef && panelRef.current);
        if (!panel || !panel.style || typeof panel.getBoundingClientRect !== "function") return undefined;
        const doc = panel.ownerDocument || (typeof document !== "undefined" ? document : null);
        const win = doc && doc.defaultView ? doc.defaultView : (typeof window !== "undefined" ? window : null);
        if (!doc || !win) return undefined;
        const handle = typeof panel.querySelector === "function" ? panel.querySelector("[data-sam-panel-resize]") : null;

        let card = null;
        let cardObserver = null;
        let observedRoot = null;
        let domObserver = null;
        let phaseRoot = null;
        let phaseObserver = null;
        let scroller = null;
        let scrollerObserver = null;
        let scheduled = 0;
        let releaseScheduled = 0;
        let moveScheduled = 0;
        let destroyed = false;
        let pointer = null;
        // S-09: the single serializable panel state snapshot. Every source value
        // (manual/frozen/pinned/cap) and derived value (width/height/capVar)
        // lives here; syncPanel() is the only writer of the derived values and
        // the CSS vars. Transient drag state (pointer) stays a ref.
        const geometry = {
          width: null,
          height: null,
          cap: 0,
          capVar: null,
          manual: readPanelHeightPreference(win),
          frozen: null,
          pinned: false,
        };
        geometry.pinned = geometry.manual !== null;
        const warnedMissing = new Set();

        function reportMissingAnchor(name) {
          if (warnedMissing.has(name)) return;
          warnedMissing.add(name);
          if (typeof console !== "undefined" && typeof console.warn === "function") {
            console.warn("[sam] host geometry anchor missing: " + name + "; degrading to native layout");
          }
          try {
            if (win && win.__samHarness && Array.isArray(win.__samHarness.errors)) {
              win.__samHarness.errors.push("sam.geometry.missingAnchor:" + name);
            }
          } catch (error) { /* diagnostics are best effort */ }
        }

        function raf(callback) {
          if (typeof win.requestAnimationFrame === "function") return win.requestAnimationFrame(callback);
          return win.setTimeout(callback, 0);
        }

        function cancelRaf(id) {
          if (!id) return;
          if (typeof win.cancelAnimationFrame === "function") win.cancelAnimationFrame(id);
          else win.clearTimeout(id);
        }

        function minHeight() {
          return Math.min(PANEL_HEIGHT_MIN, geometry.cap > 0 ? geometry.cap : PANEL_HEIGHT_MIN);
        }

        function clampTo(limit, value) {
          const low = Math.min(PANEL_HEIGHT_MIN, limit > 0 ? limit : PANEL_HEIGHT_MIN);
          const high = Math.max(low, limit > 0 ? limit : low);
          return Math.round(Math.max(low, Math.min(high, value)));
        }

        function setPanelVar(name, value) {
          const current = panel.style.getPropertyValue(name);
          if (value === null || value === undefined) {
            if (current !== "") panel.style.removeProperty(name);
          } else if (current !== value) {
            panel.style.setProperty(name, value);
          }
        }

        function setWidth(value) {
          if (value === null || value === undefined) {
            if (panel.style.width !== "") panel.style.width = "";
            if (panel.style.marginInline !== "") panel.style.marginInline = "";
          } else {
            if (panel.style.width !== value) panel.style.width = value;
            if (panel.style.marginInline !== "auto") panel.style.marginInline = "auto";
          }
        }

        // The host hides the whole composer seat while a conversation is
        // settling by putting data-phase="settling" on an ancestor well
        // outside the seat. The card is present in the DOM but not visible,
        // so HostGeometryAdapter.getCard() skips it and there is no card
        // ResizeObserver to wait on. Watch that ancestor's phase switch so the
        // dock notices when the concrete card becomes available and binds to it
        // at last.

        // S-09: single sync function — one snapshot in, one-way write out. The
        // derived values are committed to `geometry` and then written to the
        // panel. `updateCap`'s original `if (pointer) return` becomes the
        // cap-var freeze below, and the drag preview height flows through
        // pointerValue so a card resize mid-drag never clobbers the live value.
        function syncPanel() {
          const derived = derivePanelGeometry({
            card,
            scroller,
            manual: geometry.manual,
            frozen: geometry.frozen,
            pinned: geometry.pinned,
            cap: geometry.cap,
            pointerActive: Boolean(pointer),
            pointerValue: pointer ? pointer.value : null,
            detailView: isDetailView(),
            narrow: win.innerWidth > 0 && win.innerWidth <= BREAKPOINTS.narrow,
            innerWidth: win.innerWidth,
            innerHeight: win.innerHeight,
            cssMaxHeight: typeof win.getComputedStyle === "function" ? win.getComputedStyle(panel).maxHeight : "none",
          });
          geometry.cap = derived.capNumber;
          geometry.width = derived.width;
          geometry.height = derived.height;
          if (!pointer) geometry.capVar = derived.capVar;
          setWidth(geometry.width);
          setPanelVar("--sam-panel-height", geometry.height);
          setPanelVar("--sam-panel-cap", geometry.capVar);
          updateHandle();
        }

        function applyWidth() { syncPanel(); }

        function updateHandle(knownHeight) {
          if (!handle) return;
          const low = minHeight();
          const high = Math.max(low, geometry.cap);
          // aria-valuenow is the rendered value. During a keyboard/reset sync
          // the CSS decides the height, so the DOM rect is the source; during
          // an S-10 drag rAF the clamped pointer value IS the height we just
          // wrote to --sam-panel-height, so reuse it and avoid another layout
          // read in the move window. The pointer-up sync still measures once.
          const rendered = Number.isFinite(knownHeight)
            ? Math.round(knownHeight)
            : Math.round(panel.getBoundingClientRect().height);
          handle.setAttribute("aria-valuemin", String(low));
          handle.setAttribute("aria-valuemax", String(high));
          if (Number.isFinite(rendered) && rendered > 0) {
            handle.setAttribute("aria-valuenow", String(Math.max(Math.min(low, high), Math.min(high, Math.max(low, rendered)))));
          }
        }

        function isDetailView() {
          return Boolean(panel.classList && typeof panel.classList.contains === "function"
            && panel.classList.contains("is-detail"));
        }

        function applyHeight() { syncPanel(); }

        function updateCap() {
          if (pointer) return;
          syncPanel();
        }

        function syncScroller() {
          const next = adapter.getScroller(panel);
          if (next !== scroller) {
            if (scrollerObserver) scrollerObserver.disconnect();
            scrollerObserver = null;
            scroller = next;
            if (scroller && typeof win.ResizeObserver === "function") {
              scrollerObserver = new win.ResizeObserver(() => { if (!destroyed && !pointer) updateCap(); });
              try { scrollerObserver.observe(scroller); } catch (error) { scrollerObserver = null; }
            }
          }
        }

        function scheduleAlign() {
          if (destroyed || scheduled) return;
          scheduled = raf(() => {
            scheduled = 0;
            if (!destroyed) alignAndObserve();
          });
        }

        // S-11: a geometry-relevant mutation must move or change the visible
        // structure — an element add/remove or a tracked attribute. Text-only
        // childList mutations (streaming input, live timestamps) are ignored
        // before scheduling, so unrelated content changes never force a layout
        // read (getBoundingClientRect) on the geometry hot path.
        // `is-resizing` only changes the handle's cursor/hover chrome; it never
        // moves panel geometry, so its class toggle must not schedule an align.
        // Without this, pointerdown's class add schedules an align rAF that lands
        // in the S-10 move window (+2 reads), and pointerup's class removal does
        // the same in the next S-11 window (+2 reads).
        function isResizingClassOnly(record) {
          if (!record || record.type !== "attributes" || record.attributeName !== "class") return false;
          const target = record.target;
          if (!target || typeof target.getAttribute !== "function") return false;
          const normalize = (value) => String(value || "")
            .split(/\s+/)
            .filter((name) => name && name !== "is-resizing")
            .join(" ");
          return normalize(record.oldValue) === normalize(target.getAttribute("class"));
        }

        function isRelevantMutation(records) {
          for (let i = 0; i < records.length; i += 1) {
            const record = records[i];
            if (!record) continue;
            if (record.type === "attributes") {
              if (isResizingClassOnly(record)) continue;
              // Ignore self-originated inline-style writes on our own panel:
              // each drag move writes --sam-panel-height (style.setProperty),
              // which would otherwise re-align every move and form a feedback
              // loop. Class toggles (is-resizing / is-collapsed) stay relevant
              // so collapse still re-syncs the resizer's aria-valuenow.
              if (record.attributeName === "style" && record.target && panel && panel.contains(record.target)) continue;
              return true;
            }
            if (record.type !== "childList") continue;
            const added = record.addedNodes;
            const removed = record.removedNodes;
            for (let j = 0; added && j < added.length; j += 1) {
              if (added[j] && added[j].nodeType === 1) return true;
            }
            for (let k = 0; removed && k < removed.length; k += 1) {
              if (removed[k] && removed[k].nodeType === 1) return true;
            }
          }
          return false;
        }

        function scheduleAlignIfRelevant(records) {
          if (isRelevantMutation(records)) scheduleAlign();
        }

        function alignAndObserve() {
          if (destroyed) return;
          const nextCard = adapter.getCard(panel);
          if (nextCard !== card) {
            if (cardObserver) cardObserver.disconnect();
            cardObserver = null;
            card = nextCard;
            if (card && typeof win.ResizeObserver === "function") {
              cardObserver = new win.ResizeObserver(() => { if (!destroyed && !pointer) applyWidth(); });
              try { cardObserver.observe(card); } catch (error) { cardObserver = null; }
            }
          }
          const nextRoot = adapter.getObservedRoot(panel) || panel;
          if (nextRoot !== observedRoot) {
            if (domObserver) domObserver.disconnect();
            domObserver = null;
            observedRoot = nextRoot;
            if (observedRoot && typeof win.MutationObserver === "function") {
              domObserver = new win.MutationObserver(scheduleAlignIfRelevant);
              try {
                domObserver.observe(observedRoot, {
                  childList: true,
                  subtree: true,
                  attributes: true,
                  attributeOldValue: true,
                  attributeFilter: ["class", "style", "hidden", "open"],
                });
              } catch (error) {
                domObserver = null;
              }
            }
          }
          const nextPhaseRoot = adapter.getPhaseRoot(panel);
          if (nextPhaseRoot !== phaseRoot) {
            if (phaseObserver) phaseObserver.disconnect();
            phaseObserver = null;
            phaseRoot = nextPhaseRoot;
            if (phaseRoot && typeof win.MutationObserver === "function") {
              phaseObserver = new win.MutationObserver((records) => {
                if (!records.every(isResizingClassOnly)) scheduleAlign();
              });
              try {
                phaseObserver.observe(phaseRoot, {
                  attributes: true,
                  attributeOldValue: true,
                  attributeFilter: [HOST_ANCHORS.phase, HOST_ANCHORS.contentPhase, "class", "style", "hidden"],
                });
              } catch (error) {
                phaseObserver = null;
              }
            }
          }
          syncScroller();
          syncPanel();
          // S-02 degradation diagnostics: warn once per mount per structurally
          // missing anchor. A null card while a phase root exists is a normal
          // settling transient (the phase observer binds the card later), so
          // card is only reported when no phase root can recover it.
          if (card === null && phaseRoot === null) reportMissingAnchor("card");
          if (phaseRoot === null) reportMissingAnchor("phaseRoot");
          if (scroller === null) reportMissingAnchor("scroller");
        }

        function pinCurrentHeight() {
          if (destroyed || geometry.pinned) return;
          const rect = panel.getBoundingClientRect();
          if (!(rect.height > 0)) return;
          geometry.frozen = Math.round(Math.max(minHeight(), Math.min(geometry.cap > 0 ? geometry.cap : rect.height, rect.height)));
          geometry.pinned = true;
          applyHeight();
        }

        function queueAutoRelease() {
          if (releaseScheduled) cancelRaf(releaseScheduled);
          releaseScheduled = raf(() => {
            releaseScheduled = 0;
            if (destroyed || pointer || geometry.manual !== null || !geometry.pinned) return;
            const isVisible = (element) => typeof element.getClientRects !== "function"
              || element.getClientRects().length > 0;
            const stillExpanded = typeof panel.querySelectorAll === "function"
              && (Array.from(panel.querySelectorAll('[data-sam-toggle][aria-expanded="true"]')).some((element) => isVisible(element)
                && (!element.closest || !element.closest("details:not([open])")))
                || Array.from(panel.querySelectorAll("details[open]")).some(isVisible));
            if (stillExpanded) return;
            geometry.pinned = false;
            geometry.frozen = null;
            applyHeight();
          });
        }

        function resetAuto() {
          geometry.manual = null;
          geometry.frozen = null;
          geometry.pinned = false;
          writePanelHeightPreference(win, null);
          applyHeight();
        }

        function releaseAutoHeight() {
          geometry.pinned = false;
          geometry.frozen = null;
          applyHeight();
        }

        function beginPointer(event) {
          if (!event || pointer) return;
          if (typeof event.button === "number" && event.button !== 0) return;
          if (event.pointerId === undefined || typeof event.clientY !== "number") return;
          if (handle && typeof handle.focus === "function") {
            try { handle.focus({ preventScroll: true }); } catch (error) { try { handle.focus(); } catch (ignored) {} }
          }
          updateCap();
          const rect = panel.getBoundingClientRect();
          const activeCap = geometry.cap > 0 ? geometry.cap : Math.max(PANEL_HEIGHT_MIN, Math.round(rect.height));
          pointer = {
            id: event.pointerId,
            startY: event.clientY,
            startHeight: rect.height,
            startManual: geometry.manual,
            startFrozen: geometry.frozen,
            startPinned: geometry.pinned,
            cap: activeCap,
            value: rect.height,
            changed: false,
          };
          try { if (handle && handle.setPointerCapture) handle.setPointerCapture(event.pointerId); } catch (error) {}
          if (panel.classList) panel.classList.add("is-resizing");
          updateHandle();
        }

        function movePointer(event) {
          if (!pointer || !event || event.pointerId !== pointer.id) return;
          if (typeof event.clientY !== "number") return;
          const low = Math.min(PANEL_HEIGHT_MIN, pointer.cap > 0 ? pointer.cap : PANEL_HEIGHT_MIN);
          const next = Math.round(Math.max(low, Math.min(pointer.cap, pointer.startHeight + pointer.startY - event.clientY)));
          // S-10: cache the latest value on `pointer` and flush at most once per
          // animation frame. A burst of pointermove events between two frames
          // collapses to one style write + one rect read instead of one per
          // event, removing the per-move layout thrash on the drag hot path.
          pointer.value = next;
          if (Math.abs(next - pointer.startHeight) >= 0.5) pointer.changed = true;
          if (!moveScheduled) {
            moveScheduled = raf(() => {
              moveScheduled = 0;
              if (destroyed || !pointer) return;
              geometry.height = pointer.value + "px";
              setPanelVar("--sam-panel-height", geometry.height);
              updateHandle(pointer.value);
            });
          }
        }

        function finishPointer(event, cancelled) {
          if (!pointer) return;
          if (event && event.pointerId !== undefined && event.pointerId !== pointer.id) return;
          const active = pointer;
          pointer = null;
          try { if (handle && handle.releasePointerCapture) handle.releasePointerCapture(active.id); } catch (error) {}
          if (panel.classList) panel.classList.remove("is-resizing");
          if (cancelled || !active.changed) {
            geometry.manual = active.startManual;
            geometry.frozen = active.startFrozen;
            geometry.pinned = active.startPinned;
            updateCap();
            applyHeight();
            return;
          }
          geometry.manual = clampTo(active.cap, active.value);
          geometry.frozen = null;
          geometry.pinned = true;
          writePanelHeightPreference(win, geometry.manual);
          updateCap();
          applyHeight();
        }

        function onPointerDown(event) {
          beginPointer(event);
        }

        function onWindowPointerMove(event) {
          movePointer(event);
        }

        function onWindowPointerUp(event) {
          finishPointer(event, false);
        }

        function onWindowPointerCancel(event) {
          finishPointer(event, true);
        }

        function onLostPointerCapture(event) {
          if (pointer && event && event.pointerId === pointer.id) finishPointer(event, true);
        }

        function onDoubleClick(event) {
          if (event && typeof event.preventDefault === "function") event.preventDefault();
          resetAuto();
        }

        function onWindowBlur() {
          if (pointer) finishPointer(null, true);
        }

        function onHandleKeyDown(event) {
          if (!event || !event.key) return;
          if (event.key === "Escape" && pointer) {
            if (typeof event.preventDefault === "function") event.preventDefault();
            finishPointer(null, true);
            return;
          }
          const keys = ["ArrowUp", "ArrowDown", "Home", "End"];
          if (keys.indexOf(event.key) < 0) return;
          if (typeof event.preventDefault === "function") event.preventDefault();
          if (pointer) finishPointer(null, true);
          updateCap();
          const rect = panel.getBoundingClientRect();
          const step = event.shiftKey ? PANEL_HEIGHT_STEP * 4 : PANEL_HEIGHT_STEP;
          const low = minHeight();
          const high = Math.max(low, geometry.cap);
          let next = rect.height;
          if (event.key === "Home") next = low;
          else if (event.key === "End") next = high;
          else if (event.key === "ArrowUp") next = rect.height + step;
          else next = rect.height - step;
          next = Math.round(Math.max(low, Math.min(high, next)));
          if (event.key !== "Home" && event.key !== "End" && Math.abs(next - rect.height) < 0.5) return;
          geometry.manual = next;
          geometry.frozen = null;
          geometry.pinned = true;
          writePanelHeightPreference(win, geometry.manual);
          applyHeight();
        }

        function onWindowKeyDown(event) {
          if (event && event.key === "Escape" && pointer) {
            if (typeof event.preventDefault === "function") event.preventDefault();
            finishPointer(null, true);
          }
        }

        function onWindowResize() {
          alignAndObserve();
        }

        if (handle) {
          handle.addEventListener("pointerdown", onPointerDown);
          handle.addEventListener("dblclick", onDoubleClick);
          handle.addEventListener("keydown", onHandleKeyDown);
          handle.addEventListener("lostpointercapture", onLostPointerCapture);
        }
        win.addEventListener("pointermove", onWindowPointerMove);
        win.addEventListener("pointerup", onWindowPointerUp);
        win.addEventListener("pointercancel", onWindowPointerCancel);
        win.addEventListener("keydown", onWindowKeyDown);
        win.addEventListener("blur", onWindowBlur);
        win.addEventListener("resize", onWindowResize);

        if (api) {
          api.pinCurrentHeight = pinCurrentHeight;
          api.queueAutoRelease = queueAutoRelease;
          api.releaseAutoHeight = releaseAutoHeight;
        }
        alignAndObserve();
        applyHeight();
        updateCap();

        return () => {
          destroyed = true;
          if (scheduled) cancelRaf(scheduled);
          if (releaseScheduled) cancelRaf(releaseScheduled);
          if (moveScheduled) cancelRaf(moveScheduled);
          if (cardObserver) cardObserver.disconnect();
          if (domObserver) domObserver.disconnect();
          if (phaseObserver) phaseObserver.disconnect();
          if (scrollerObserver) scrollerObserver.disconnect();
          if (handle) {
            handle.removeEventListener("pointerdown", onPointerDown);
            handle.removeEventListener("dblclick", onDoubleClick);
            handle.removeEventListener("keydown", onHandleKeyDown);
            handle.removeEventListener("lostpointercapture", onLostPointerCapture);
          }
          win.removeEventListener("pointermove", onWindowPointerMove);
          win.removeEventListener("pointerup", onWindowPointerUp);
          win.removeEventListener("pointercancel", onWindowPointerCancel);
          win.removeEventListener("keydown", onWindowKeyDown);
          win.removeEventListener("blur", onWindowBlur);
          win.removeEventListener("resize", onWindowResize);
          if (api && api.pinCurrentHeight === pinCurrentHeight) api.pinCurrentHeight = () => {};
          if (api && api.queueAutoRelease === queueAutoRelease) api.queueAutoRelease = () => {};
        };
      }, [attachedNode]);
      return null;
    }

module.exports = {
  SamPanelGeometry,
  derivePanelGeometry,
  HostGeometryAdapter,
  PANEL_HEIGHT_MIN,
  PANEL_HEIGHT_STORAGE_KEY,
  PANEL_COLLAPSED_STORAGE_KEY,
  readPanelHeightPreference,
  writePanelHeightPreference,
  readPanelCollapsedPreference,
  writePanelCollapsedPreference,
};
