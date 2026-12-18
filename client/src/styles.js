    // Single source of truth for responsive breakpoints (S-08): both the JS
    // width check and the CSS media queries read these values so a breakpoint
    // change lands in one place only.
    const BREAKPOINTS = { narrow: 700, medium: 760, compact: 620, small: 500, tiny: 360 };

    const STYLE_TEXT = ".sam-panel, .sam-panel *, .sam-panel *::before, .sam-panel *::after { box-sizing: border-box; }\n\n    /* ------------ the prototype: SAM workitems ------------- */\n\n.sam-panel {\n      font-family: -apple-system, BlinkMacSystemFont, \"SF Pro Text\", \"PingFang SC\", \"Hiragino Sans GB\", \"Microsoft YaHei\", sans-serif;\n      font-size: 14px;\n      line-height: 1.45;\n      color: var(--sam-ink);\n      text-align: left;\n      width: 100%;\n      max-width: none;\n      margin-inline: auto;\n      height: var(--sam-panel-height, auto);\n      max-height: var(--sam-panel-cap, calc(100dvh - 300px));\n      /* A host flex column (hero phase) must never squeeze the bar below its\n         own height; scrolling belongs to the scroller, not to this item. */\n      flex: 0 0 auto;\n      display: flex;\n      flex-direction: column;\n      overflow: hidden;\n      border: 1px solid var(--sam-border);\n      /* Semantic radius aliases: live host tokens, with host defaults as fallbacks. */\n      --sam-r-dock: var(--dsw-radius-lg, 16px);\n      --sam-r-block: var(--dsw-radius-md, 12px);\n      --sam-r-action: var(--dsw-radius-md, 12px);\n      --sam-r-control: var(--dsw-radius-sm, 8px);\n      --sam-r-chip: var(--dsw-radius-xs, 4px);\n      border-radius: var(--sam-r-dock);\n      background: var(--sam-bg);\n      box-shadow: 0 12px 36px var(--sam-shadow), 0 1px 0 var(--sam-highlight) inset;\n      color-scheme: light;\n      /* Every dock color resolves through this palette; dark overrides only these tokens. */\n      --sam-bg: #fffdf6;\n      --sam-surface: #f8f2e5;\n      --sam-surface-soft: #f8f3e8;\n      --sam-archive-bg: #f8f3e8;\n      --sam-head-start: #fbf6e9;\n      --sam-head-mid: #f8f1e3;\n      --sam-head-end: #f8f0e0;\n      --sam-input-bg: #fffdf7;\n      --sam-file-bg: #fdf9ed;\n      --sam-hover: #f9f4e8;\n      --sam-hover-strong: #efe6d4;\n      --sam-highlight: #fff;\n      --sam-border: #c6b9a3;\n      --sam-border-soft: #e2d9c8;\n      --sam-border-strong: #ddcfb9;\n      --sam-input-border: #c7b79e;\n      --sam-button-border: #c4b59e;\n      --sam-file-border: #cbbda7;\n      --sam-scroll-thumb: #cbbfa9;\n      --sam-grip: #d8cbb6;\n      --sam-grip-hover: #aa7d50;\n      --sam-dot: #bcb09c;\n      --sam-ink: #2b2721;\n      --sam-ink-strong: #2e2921;\n      --sam-input-ink: #27231d;\n      --sam-body: #3f382d;\n      --sam-body-2: #51493c;\n      --sam-label: #7b705f;\n      --sam-label-strong: #5e5242;\n      --sam-muted: #706658;\n      --sam-muted-2: #807563;\n      --sam-note: #7e7362;\n      --sam-note-strong: #736756;\n      --sam-faint: #99907e;\n      --sam-placeholder: #938774;\n      --sam-empty: #8a7e6d;\n      --sam-ghost: #786c5a;\n      --sam-hint: #8a7f6e;\n      --sam-icon-muted: #948875;\n      --sam-file-ink: #6e604c;\n      --sam-accent: #a8482e;\n      --sam-accent-bright: #a84a31;\n      --sam-eyebrow: #a0452d;\n      --sam-link: #8c4d37;\n      --sam-review: #a4452d;\n      --sam-danger: #9b3e33;\n      --sam-rejected: #8e4941;\n      --sam-working: #65614f;\n      --sam-success: #4a6353;\n      --sam-success-strong: #3d6853;\n      --sam-success-mark: #558167;\n      --sam-tick: #4d7760;\n      --sam-result-strong: #37644f;\n      --sam-focus: #1d61d0;\n      --sam-primary: #2e2922;\n      --sam-on-primary: #fffaf0;\n      --sam-primary-hover: #433a2f;\n      --sam-accept: #315542;\n      --sam-on-accept: #f7faf2;\n      --sam-accept-hover: #3d6752;\n      --sam-button-ink: #635644;\n      --sam-ok-border: #c9d6c5;\n      --sam-ok-bg: #eef4ec;\n      --sam-ok-ink: #315542;\n      --sam-err-border: #ddc0b5;\n      --sam-err-bg: #f8ebe5;\n      --sam-err-ink: #8e3d31;\n      --sam-shadow: rgba(72, 49, 17, .105);\n      --sam-collapsed-shadow: 0 16px 34px rgba(72, 49, 17, .18), 0 1px 0 var(--sam-highlight) inset;\n      --sam-collapsed-height: 42px;\n\n    }\n\n    body[data-ds-dark-theme] .sam-panel {\n      color-scheme: dark;\n      --sam-bg: #221e1a;\n      --sam-surface: #2b261f;\n      --sam-surface-soft: #26221d;\n      --sam-archive-bg: #27221d;\n      --sam-head-start: #2e2821;\n      --sam-head-mid: #2a251f;\n      --sam-head-end: #29241e;\n      --sam-input-bg: #1b1815;\n      --sam-file-bg: #2c2721;\n      --sam-hover: #312b23;\n      --sam-hover-strong: #3c3429;\n      --sam-highlight: #3a3128;\n      --sam-border: #574c3f;\n      --sam-border-soft: #3b342c;\n      --sam-border-strong: #4c4236;\n      --sam-input-border: #554b3e;\n      --sam-button-border: #51463a;\n      --sam-file-border: #4f463a;\n      --sam-scroll-thumb: #5a4e3e;\n      --sam-grip: #574c3d;\n      --sam-grip-hover: #d4a26d;\n      --sam-dot: #706352;\n      --sam-ink: #f0e9dc;\n      --sam-ink-strong: #f5eee1;\n      --sam-input-ink: #f0e9dc;\n      --sam-body: #ddd3c2;\n      --sam-body-2: #c9bda9;\n      --sam-label: #c2b4a0;\n      --sam-label-strong: #d4c7b2;\n      --sam-muted: #b8ab98;\n      --sam-muted-2: #b2a590;\n      --sam-note: #b6a995;\n      --sam-note-strong: #bfb19c;\n      --sam-faint: #a69984;\n      --sam-placeholder: #9d907c;\n      --sam-empty: #a79a86;\n      --sam-ghost: #b5a893;\n      --sam-hint: #a99c88;\n      --sam-icon-muted: #a99c89;\n      --sam-file-ink: #c3b59f;\n      --sam-accent: #f09c77;\n      --sam-accent-bright: #f2a27d;\n      --sam-eyebrow: #f1a07b;\n      --sam-link: #eaa486;\n      --sam-review: #f3a17e;\n      --sam-danger: #f29e92;\n      --sam-rejected: #eaa69c;\n      --sam-working: #cdc6ad;\n      --sam-success: #a0cdb6;\n      --sam-success-strong: #86c9a5;\n      --sam-success-mark: #88c8a4;\n      --sam-tick: #8bcaa7;\n      --sam-result-strong: #93d1b3;\n      --sam-focus: #7db2ff;\n      --sam-primary: #ede4d6;\n      --sam-on-primary: #241f19;\n      --sam-primary-hover: #f8f1e4;\n      --sam-accept: #2c6a4e;\n      --sam-on-accept: #f7fbf7;\n      --sam-accept-hover: #347a5b;\n      --sam-button-ink: #d6c9b6;\n      --sam-ok-border: #405a4a;\n      --sam-ok-bg: #22322a;\n      --sam-ok-ink: #a6d8be;\n      --sam-err-border: #5e3e35;\n      --sam-err-bg: #38241f;\n      --sam-err-ink: #f2a89b;\n      --sam-shadow: rgba(0, 0, 0, .38);\n      --sam-collapsed-shadow: 0 18px 38px rgba(0, 0, 0, .55), 0 1px 0 var(--sam-highlight) inset;\n      --sam-collapsed-height: 42px;\n    }\n\n.sam-panel .sam-resizer {\n      flex: 0 0 12px;\n      height: 12px;\n      position: relative;\n      cursor: ns-resize;\n      touch-action: none;\n      user-select: none;\n    }\n\n.sam-panel .sam-resizer::before {\n      content: \"\";\n      position: absolute;\n      left: 50%;\n      top: 50%;\n      width: 36px;\n      height: 3px;\n      margin: -1.5px 0 0 -18px;\n      border-radius: 999px; corner-shape: round;\n      background: var(--sam-grip);\n      transition: background-color 150ms ease, width 150ms ease;\n    }\n\n.sam-panel .sam-resizer:hover::before,\n.sam-panel.is-resizing .sam-resizer::before {\n      width: 48px;\n      background: var(--sam-grip-hover);\n    }\n\n.sam-panel .sam-resizer:focus-visible {\n      outline: 2px solid var(--sam-focus);\n      outline-offset: -2px;\n      border-radius: var(--sam-r-control);\n    }\n\n.sam-panel.is-resizing { cursor: ns-resize; user-select: none; }\n\n.sam-panel .sam-head {\n      flex: 0 0 auto;\n      min-height: 43px;\n      display: flex;\n      align-items: center;\n      gap: 12px;\n      padding: 7px 15px 7px 16px;\n      border-bottom: 1px solid var(--sam-border-soft);\n      background: linear-gradient(100deg, var(--sam-head-start), var(--sam-head-mid) 58%, var(--sam-head-end));\n    }\n\n.sam-panel .sam-title {\n      display: inline-flex;\n      align-items: center;\n      gap: 8px;\n      white-space: nowrap;\n      font-size: 14px;\n      font-weight: 700;\n      letter-spacing: .01em;\n      color: var(--sam-ink-strong);\n    }\n\n.sam-panel .sam-icon {\n      width: 16px;\n      height: 16px;\n      color: var(--sam-accent);\n    }\n\n.sam-panel .sam-title .scope {\n      color: var(--sam-hint);\n      font-size: 11.5px;\n      font-weight: 400;\n      letter-spacing: 0;\n    }\n\n.sam-panel .sam-counts {\n      margin-left: auto;\n      display: flex;\n      align-items: center;\n      gap: 4px 15px;\n      flex-wrap: wrap;\n      justify-content: flex-end;\n      color: var(--sam-muted);\n      font-size: 12px;\n      white-space: nowrap;\n    }\n\n.sam-panel .sam-count {\n      display: inline-flex;\n      align-items: center;\n      gap: 5px;\n    }\n\n.sam-panel .sam-count::before {\n      content: \"\";\n      width: 5px;\n      height: 5px;\n      border-radius: 50%; corner-shape: round;\n      background: currentColor;\n      opacity: .9;\n    }\n\n.sam-panel .sam-count.review { color: var(--sam-review); }\n.sam-panel .sam-count.blocked { color: var(--sam-danger); }\n.sam-panel .sam-count.working { color: var(--sam-working); }\n.sam-panel .sam-count.rejected { color: var(--sam-rejected); }\n\n.sam-panel .sam-body {\n      flex: 1 1 auto;\n      min-height: 0;\n      overflow-y: auto;\n      overscroll-behavior: contain;\n      scrollbar-width: thin;\n      scrollbar-color: var(--sam-scroll-thumb) transparent;\n    }\n\n.sam-panel .sam-list {\n      min-height: 0;\n    }\n\n.sam-panel .status-mark {\n      width: 19px;\n      height: 19px;\n      display: block;\n    }\n\n.sam-panel .status-mark svg { display: block; width: 19px; height: 19px; transform-origin: 50% 50%; }\n.sam-panel .status-working .status-mark svg { animation: sam-status-spin 1.6s linear infinite; }\n\n.sam-panel .detail {\n      padding: 1px 16px 12px 46px;\n      background: var(--sam-surface);\n    }\n\n.sam-panel .summary-copy {\n      max-width: 66ch;\n      margin: 0 0 14px;\n      color: var(--sam-body);\n      font-size: 14px;\n      line-height: 1.65;\n    }\n\n.sam-panel .detail-section + .detail-section { margin-top: 14px; } .sam-panel .section-head { display: flex; align-items: center; justify-content: space-between; gap: 6px 10px; flex-wrap: wrap; margin-bottom: 6px; } .sam-panel .section-head .section-label { margin: 0; } .sam-panel .evidence-badge { display: inline-flex; align-items: center; padding: 1px 8px; border: 1px solid transparent; border-radius: 999px; corner-shape: round; font-size: 10.5px; font-weight: 600; line-height: 1.6; letter-spacing: .01em; white-space: nowrap; } .sam-panel .evidence-badge.is-checked { color: var(--sam-ok-ink); background: var(--sam-ok-bg); border-color: var(--sam-ok-border); } .sam-panel .evidence-badge.is-empty { color: var(--sam-note-strong); background: var(--sam-archive-bg); border-color: var(--sam-border); } .sam-panel .evidence-list { display: grid; gap: 5px; margin: 0; padding: 0; list-style: none; } .sam-panel .evidence-row { display: flex; flex-wrap: wrap; align-items: baseline; gap: 3px 7px; padding: 5px 8px; border: 1px solid var(--sam-border-soft); border-radius: var(--sam-r-control); background: var(--sam-surface-soft); font-size: 11.5px; line-height: 1.5; } .sam-panel .evidence-kind { flex: 0 0 auto; padding: 0 5px; border-radius: var(--sam-r-chip); background: var(--sam-file-bg); color: var(--sam-file-ink); font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 10px; } .sam-panel .evidence-ref { flex: 1 1 160px; min-width: 0; color: var(--sam-body); overflow-wrap: anywhere; } .sam-panel .evidence-fact { flex: 0 0 auto; color: var(--sam-muted); font-size: 10.5px; } .sam-panel .evidence-note, .sam-panel .evidence-meta { margin: 5px 0 0; color: var(--sam-faint); font-size: 10.5px; line-height: 1.5; }\n\n.sam-panel .section-label {\n      display: flex;\n      align-items: center;\n      gap: 6px;\n      margin: 0 0 6px;\n      color: var(--sam-label);\n      font-size: 12px;\n      font-weight: 650;\n      letter-spacing: .04em;\n    }\n\n.sam-panel .section-label .number {\n      color: var(--sam-faint);\n      font-family: \"SFMono-Regular\", \"SF Mono\", ui-monospace, Menlo, Consolas, monospace;\n      font-size: 11px;\n      font-weight: 400;\n      letter-spacing: 0;\n    }\n\n.sam-panel .timeline {\n      margin: 0;\n      padding: 0;\n      list-style: none;\n      display: flex;\n      flex-direction: column;\n      gap: 5px;\n    }\n\n.sam-panel .timeline li {\n      display: grid;\n      grid-template-columns: 6px 42px minmax(0, 1fr);\n      align-items: baseline;\n      gap: 8px;\n      color: var(--sam-body-2);\n      font-size: 13px;\n      line-height: 1.55;\n    }\n\n.sam-panel .timeline li::before {\n      content: \"\";\n      width: 5px;\n      height: 5px;\n      border-radius: 50%; corner-shape: round;\n      background: var(--sam-dot);\n    }\n\n.sam-panel .timeline li:first-child::before { background: var(--sam-accent-bright); }\n.sam-panel .timeline time { color: var(--sam-muted-2); font-family: \"SFMono-Regular\", \"SF Mono\", ui-monospace, Menlo, Consolas, monospace; font-size: 11.5px; }\n\n.sam-panel .checks {\n      display: flex;\n      flex-wrap: wrap;\n      gap: 4px 14px;\n      margin: 8px 0 0;\n      padding: 0;\n      list-style: none;\n      color: var(--sam-success);\n      font-size: 12px;\n    }\n\n.sam-panel .checks li::before { content: \"✓\"; margin-right: 4px; color: var(--sam-success-mark); }\n\n.sam-panel .limitation {\n      margin: 7px 0 0;\n      color: var(--sam-note);\n      font-size: 12px;\n      line-height: 1.5;\n    }\n\n.sam-panel .artifacts {\n      display: flex;\n      flex-direction: column;\n      gap: 1px;\n      margin: 0 -8px;\n    }\n\n.sam-panel .artifact {\n      display: flex;\n      align-items: center;\n      gap: 10px;\n      width: 100%;\n      padding: 6px 8px;\n      border: 0;\n      border-radius: var(--sam-r-block);\n      background: transparent;\n      text-align: left;\n      cursor: pointer;\n    }\n\n.sam-panel .artifact:hover { background: var(--sam-hover-strong); }\n\n.sam-panel .file-icon {\n      width: 28px;\n      height: 28px;\n      flex: 0 0 28px;\n      display: grid;\n      place-items: center;\n      border: 1px solid var(--sam-file-border);\n      border-radius: var(--sam-r-control);\n      background: var(--sam-file-bg);\n      color: var(--sam-file-ink);\n      font-family: \"SFMono-Regular\", \"SF Mono\", ui-monospace, Menlo, Consolas, monospace;\n      font-size: 8.5px;\n      letter-spacing: -.02em;\n    }\n\n.sam-panel .artifact-copy { min-width: 0; flex: 1; display: flex; flex-direction: column; gap: 1px; }\n.sam-panel .artifact-name { color: var(--sam-ink); font-size: 13.5px; font-weight: 550; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }\n.sam-panel .artifact-meta { color: var(--sam-muted-2); font-size: 11.5px; }\n.sam-panel .artifact-open { color: var(--sam-link); font-size: 11.5px; white-space: nowrap; }\n.sam-panel .artifact-open::after { content: \" ↗\"; }\n\n.sam-panel .empty {\n      padding: 7px 0 1px;\n      color: var(--sam-empty);\n      font-size: 12.5px;\n    }\n\n.sam-panel .review-form { margin-top: 1px; }\n\n.sam-panel .review-form label {\n      display: block;\n      margin: 0 0 5px;\n      color: var(--sam-label-strong);\n      font-size: 12px;\n      font-weight: 600;\n    }\n\n.sam-panel .review-form label .optional { margin-left: 4px; color: var(--sam-hint); font-weight: 500; }\n\n.sam-panel .review-form textarea {\n      width: 100%;\n      min-height: 72px;\n      resize: vertical;\n      padding: 8px 9px;\n      border: 1px solid var(--sam-input-border);\n      border-radius: var(--sam-r-block);\n      background: var(--sam-input-bg);\n      color: var(--sam-input-ink);\n      font-size: 13px;\n      line-height: 1.55;\n    }\n\n.sam-panel .review-form textarea::placeholder { color: var(--sam-placeholder); }\n\n.sam-panel .form-hint { margin: 5px 0 8px; color: var(--sam-hint); font-size: 11.5px; line-height: 1.45; }\n\n.sam-panel .form-actions { display: flex; align-items: center; gap: 6px; }\n\n.sam-panel .btn-accept, .sam-panel .btn-reject, .sam-panel .btn-ghost {\n      min-height: 32px;\n      padding: 0 10px;\n      border-radius: var(--sam-r-action);\n      font-size: 12px;\n      cursor: pointer;\n    }\n\n.sam-panel .btn-accept { flex: 1; border: 1px solid var(--sam-accept); background: var(--sam-accept); color: var(--sam-on-accept); font-weight: 600; }\n.sam-panel .btn-accept:hover { background: var(--sam-accept-hover); }\n.sam-panel .btn-reject { border: 1px solid var(--sam-button-border); background: transparent; color: var(--sam-button-ink); }\n.sam-panel .btn-reject:hover { background: var(--sam-hover-strong); }\n.sam-panel .btn-ghost { border: 0; background: transparent; color: var(--sam-ghost); padding: 0 4px; }\n\n.sam-panel .decision-result {\n      display: flex;\n      align-items: flex-start;\n      gap: 9px;\n      padding-top: 2px;\n    }\n\n.sam-panel .decision-result .result-mark {\n      width: 23px;\n      height: 23px;\n      flex: 0 0 23px;\n      display: grid;\n      place-items: center;\n      border: 1px solid currentColor;\n      border-radius: 50%; corner-shape: round;\n      font-size: 13px;\n      line-height: 1;\n    }\n\n.sam-panel .decision-result.accepted { color: var(--sam-result-strong); }\n.sam-panel .decision-result.rejected { color: var(--sam-danger); }\n.sam-panel .decision-result strong { display: block; margin: 1px 0 4px; font-size: 13.5px; font-weight: 650; }\n.sam-panel .decision-result p { margin: 0 0 8px !important; color: var(--sam-note-strong) !important; font-size: 12.5px !important; }\n\n.sam-panel .audit {\n      margin-top: 13px;\n      border-top: 1px solid var(--sam-border-soft);\n      color: var(--sam-muted-2);\n      font-size: 11.5px;\n    }\n\n.sam-panel .audit > summary {\n      width: fit-content;\n      padding: 10px 3px 1px 0;\n      cursor: pointer;\n      list-style: none;\n      color: var(--sam-muted-2);\n      font-size: 11.5px;\n      user-select: none;\n    }\n\n.sam-panel .audit > summary::-webkit-details-marker { display: none; }\n.sam-panel .audit > summary::before { content: \"＋\"; display: inline-block; width: 17px; color: var(--sam-faint); }\n.sam-panel .audit[open] > summary::before { content: \"－\"; }\n.sam-panel .audit-body {\n      display: grid;\n      grid-template-columns: repeat(4, minmax(0, 1fr));\n      gap: 8px 20px;\n      padding: 9px 0 2px;\n      line-height: 1.45;\n    }\n\n.sam-panel .audit-body dt { margin: 0; color: var(--sam-faint); font-size: 10.5px; }\n.sam-panel .audit-body dd { margin: 1px 0 0; color: var(--sam-body-2); font-family: \"SFMono-Regular\", \"SF Mono\", ui-monospace, Menlo, Consolas, monospace; font-size: 11px; overflow-wrap: anywhere; }\n\n.sam-panel .archive {\n      flex: 0 0 auto;\n      border-top: 1px solid var(--sam-border-soft);\n      background: var(--sam-archive-bg);\n    }\n\n.sam-panel .archive > summary {\n      display: flex;\n      align-items: center;\n      width: 100%;\n      padding: 10px 16px;\n      cursor: pointer;\n      list-style: none;\n      color: var(--sam-muted-2);\n      font-size: 12px;\n      user-select: none;\n    }\n\n.sam-panel .archive > summary::-webkit-details-marker { display: none; }\n.sam-panel .archive > summary::before { content: \"›\"; margin-right: 7px; font-size: 15px; line-height: 1; transform: translateY(-1px); }\n.sam-panel .archive[open] > summary::before { transform: rotate(90deg) translateX(1px); }\n.sam-panel .archive-count { margin-left: 4px; color: var(--sam-faint); }\n\n.sam-panel .archived-list { padding: 0 16px 9px; }\n\n.sam-panel .archived-row {\n      display: flex;\n      align-items: flex-start;\n      gap: 8px;\n      padding: 6px 0;\n      color: var(--sam-note);\n      font-size: 12.5px;\n      line-height: 1.4;\n    }\n\n.sam-panel .archived-row + .archived-row { border-top: 1px solid var(--sam-border-soft); }\n.sam-panel .archived-row .tick { color: var(--sam-tick); font-family: \"SFMono-Regular\", \"SF Mono\", ui-monospace, Menlo, Consolas, monospace; font-size: 13px; line-height: 1.15; }\n.sam-panel .archived-row small { display: block; color: var(--sam-icon-muted); font-size: 11px; line-height: 1.45; }\n.sam-panel .archived-empty { padding: 2px 0 6px; color: var(--sam-faint); font-size: 12px; }\n\n    .sam-panel .detail { animation: sam-detail-in 180ms ease-out; }\n\n    .sam-panel .sam-feedback {\n      flex: 0 0 auto;\n      margin: 7px 16px 0;\n      padding: 7px 10px;\n      border: 1px solid var(--sam-ok-border);\n      border-radius: var(--sam-r-block);\n      background: var(--sam-ok-bg);\n      color: var(--sam-ok-ink);\n      font-size: 12px;\n      line-height: 1.45;\n      overflow-wrap: anywhere;\n    }\n    .sam-panel .sam-feedback.error { border-color: var(--sam-err-border); background: var(--sam-err-bg); color: var(--sam-err-ink); }\n    .sam-panel .review-bound { margin: 6px 0 0 !important; color: var(--sam-hint) !important; font-size: 11px !important; }\n    .sam-panel .checks li.is-fail { color: var(--sam-danger); }\n    .sam-panel .checks li.is-fail::before { content: \"×\"; color: var(--sam-danger); }\n    \n    .sam-panel .sam-count.failed { color: var(--sam-danger); }\n    .sam-panel .sam-count.legacy { color: var(--sam-hint); }\n    .sam-panel .sam-count.accepted { color: var(--sam-success-strong); }\n    \n    \n    .sam-panel .status-cancelled .status-mark { color: var(--sam-muted-2); }\n    .sam-panel .sam-count.cancelled { color: var(--sam-muted-2); }\n    \n    \n    .sam-panel .archived-row .archived-copy { min-width: 0; flex: 1; }\n    .sam-panel .archived-row .archived-title { display: block; }\n    .sam-panel .artifact:disabled { opacity: .55; cursor: default; }\n    .sam-panel button:focus-visible { outline: 2px solid var(--sam-focus); outline-offset: 2px; }\n    .sam-panel .sam-feedback:focus { outline: none; }\n    .sam-panel .empty { margin: 0; }\n\n        @keyframes sam-detail-in {\n      from { opacity: 0; transform: translateY(-4px); }\n      to { opacity: 1; transform: translateY(0); }\n    }\n\n    @keyframes sam-status-spin {\n      to { transform: rotate(360deg); }\n    }\n\n    /* ------------ one-line surface; keeps the expanded bottom edge instead of covering the composer ------------ */\n    .sam-panel .sam-collapse {\n      flex: 0 0 28px;\n      width: 28px;\n      height: 28px;\n      display: inline-flex;\n      align-items: center;\n      justify-content: center;\n      padding: 0;\n      border: 1px solid transparent;\n      border-radius: var(--sam-r-control);\n      background: transparent;\n      color: var(--sam-icon-muted);\n      cursor: pointer;\n      transition: background-color 150ms ease, border-color 150ms ease, color 150ms ease;\n    }\n\n    .sam-panel .sam-collapse:hover {\n      border-color: var(--sam-border-soft);\n      background: var(--sam-hover-strong);\n      color: var(--sam-ink);\n    }\n\n    .sam-panel .sam-collapse:active { transform: translateY(1px); }\n    .sam-panel .sam-collapse svg { display: block; width: 16px; height: 16px; }\n\n    .sam-panel .sam-title-copy {\n      min-width: 0;\n      overflow: hidden;\n      text-overflow: ellipsis;\n      white-space: nowrap;\n    }\n\n    .sam-panel.is-collapsed {\n      height: var(--sam-collapsed-height) !important;\n      max-height: var(--sam-collapsed-height) !important;\n      /* No negative offset: the bottom-anchored composer seat absorbs the missing height as extra space above it, so the header moves down while the bottom edge stays exactly where the expanded panel's bottom edge was. */\n      margin-bottom: 0;\n      position: relative;\n      z-index: 5;\n      box-shadow: var(--sam-collapsed-shadow);\n    }\n\n    .sam-panel.is-collapsed .sam-resizer,\n    .sam-panel.is-collapsed .sam-body,\n    .sam-panel.is-collapsed .sam-feedback { display: none; }\n\n    .sam-panel.is-collapsed .sam-head {\n      height: 100%;\n      min-height: 0;\n      flex-wrap: nowrap;\n      align-items: center;\n      gap: 8px;\n      padding: 6px 8px 6px 14px;\n      border-bottom: 0;\n    }\n\n    .sam-panel.is-collapsed .sam-title {\n      order: 1;\n      flex: 1 1 auto;\n      min-width: 0;\n      gap: 7px;\n    }\n\n    .sam-panel.is-collapsed .sam-title .scope { display: none; }\n\n    .sam-panel.is-collapsed .sam-counts {\n      order: 2;\n      flex: 0 1 auto;\n      min-width: 0;\n      width: auto;\n      margin-left: 0;\n      flex-wrap: nowrap;\n      justify-content: flex-end;\n      gap: 4px 12px;\n      overflow: hidden;\n      font-size: 11.5px;\n    }\n\n    .sam-panel.is-collapsed .sam-collapse {\n      order: 3;\n      margin-left: 0;\n    }\n\n    @media (max-width: __SAM_BREAKPOINT_MEDIUM__) {\n      .sam-panel { max-height: var(--sam-panel-cap, none); }\n      .sam-panel .sam-head { align-items: center; flex-wrap: wrap; gap: 5px 8px; padding: 8px 12px; }\n      .sam-panel .sam-collapse { order: 2; margin-left: auto; }\n      .sam-panel .sam-counts { order: 3; margin-left: 0; width: 100%; justify-content: flex-start; gap: 4px 12px; font-size: 11.5px; }\n      \n      \n      \n      \n      .sam-panel .detail { padding: 0 12px 12px 39px; }\n      \n      \n      .sam-panel .audit-body { grid-template-columns: repeat(2, minmax(0, 1fr)); }\n      .sam-panel .archive > summary { padding-left: 12px; padding-right: 12px; }\n      .sam-panel .archived-list { padding-left: 12px; padding-right: 12px; }\n      .sam-panel .sam-feedback { margin-left: 12px; margin-right: 12px; }\n    }\n\n    @media (max-width: __SAM_BREAKPOINT_COMPACT__) {\n      .sam-panel.is-collapsed .sam-counts { display: none; }\n      .sam-panel.is-collapsed .sam-head { padding-left: 12px; }\n    }\n\n    @media (prefers-reduced-motion: reduce) {\n      .sam-panel .status-working .status-mark svg { animation: none !important; }\n      .sam-panel *, .sam-panel *::before, .sam-panel *::after {\n        scroll-behavior: auto !important;\n        transition-duration: .01ms !important;\n        animation-duration: .01ms !important;\n        animation-iteration-count: 1 !important;\n      }\n    }\n".replace("@media (max-width: __SAM_BREAKPOINT_MEDIUM__)", `@media (max-width: ${BREAKPOINTS.medium}px)`).replace("@media (max-width: __SAM_BREAKPOINT_COMPACT__)", `@media (max-width: ${BREAKPOINTS.compact}px)`);

    // -----------------------------------------------------------------------
    // Direction A: native inbox surface. Appended after STYLE_TEXT so these
    // rules win the cascade without deleting the legacy prototype styles
    // that the rest of the detail renderers still rely on.
    // -----------------------------------------------------------------------
    const INBOX_STYLE = `
/* ---------- Direction A · native inbox ---------- */
.sam-panel[data-view="detail"] {
  height: var(--sam-panel-height, min(610px, 70vh));
  max-height: min(610px, 70vh);
}
.sam-panel[data-view="detail"] .sam-resizer { display: none; }
.sam-panel.is-collapsed .samx-list,
.sam-panel.is-collapsed .samx-detail,
.sam-panel.is-collapsed .samx-feedback { display: none; }

/* header */
.sam-panel .samx-head {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  gap: 0 10px;
  min-height: 50px;
  padding: 0 10px 0 16px;
  border-bottom: 1px solid var(--sam-border-soft);
  background: var(--sam-bg);
}
.sam-panel .samx-head-list { flex-wrap: wrap; }
.sam-panel .samx-brand {
  display: flex; align-items: center; gap: 8px; min-width: 0;
  flex: 0 1 auto; height: 46px;
}
.sam-panel .samx-mark {
  flex: 0 0 26px; width: 26px; height: 26px; display: grid; place-items: center;
  border-radius: var(--sam-r-control);
  background: color-mix(in srgb, var(--sam-accent) 13%, var(--sam-bg));
  color: var(--sam-accent);
}
.sam-panel .samx-mark .sam-icon { width: 15px; height: 15px; color: inherit; display: block; }
.sam-panel .samx-title {
  margin: 0; color: var(--sam-ink-strong);
  font-size: 13.5px; font-weight: 650; letter-spacing: .005em; white-space: nowrap;
}
.sam-panel .samx-scope { color: var(--sam-hint); font-size: 12px; white-space: nowrap; }
.sam-panel .samx-tabs {
  display: flex; align-self: stretch; gap: 2px; margin-left: auto; min-width: 0;
}
.sam-panel .samx-tab {
  appearance: none; position: relative;
  display: inline-flex; align-items: center; gap: 6px;
  height: 49px; padding: 0 9px; border: 0; background: transparent;
  color: var(--sam-body-2); font-family: inherit; font-size: 12.5px; font-weight: 550;
  white-space: nowrap; cursor: pointer; border-radius: var(--sam-r-action) var(--sam-r-action) 0 0;
}
.sam-panel .samx-tab:hover { color: var(--sam-ink); background: var(--sam-hover); }
.sam-panel .samx-tab[aria-selected="true"] { color: var(--sam-ink-strong); font-weight: 650; }
.sam-panel .samx-tab[aria-selected="true"]::after {
  content: ""; position: absolute; left: 9px; right: 9px; bottom: 0; height: 2px;
  border-radius: 2px 2px 0 0; background: var(--sam-accent);
}
.sam-panel .samx-tab:focus-visible { outline: 2px solid var(--sam-focus); outline-offset: -2px; }
.sam-panel .samx-tab-n {
  display: inline-flex; align-items: center; justify-content: center;
  min-width: 18px; height: 18px; padding: 0 5px; border-radius: 999px; corner-shape: round;
  background: var(--sam-surface); color: var(--sam-body-2);
  font-size: 12px; font-variant-numeric: tabular-nums; line-height: 1;
}
.sam-panel .samx-tab[aria-selected="true"] .samx-tab-n {
  background: color-mix(in srgb, var(--sam-accent) 15%, var(--sam-bg));
  color: var(--sam-accent);
}
.sam-panel .samx-collapse {
  appearance: none; flex: 0 0 32px; width: 32px; height: 32px;
  display: inline-flex; align-items: center; justify-content: center; padding: 0;
  border: 1px solid transparent; border-radius: var(--sam-r-control);
  background: transparent; color: var(--sam-icon-muted); cursor: pointer;
}
.sam-panel .samx-collapse:hover { background: var(--sam-hover-strong); border-color: var(--sam-border-soft); color: var(--sam-ink); }
.sam-panel .samx-collapse:focus-visible { outline: 2px solid var(--sam-focus); outline-offset: 1px; }
.sam-panel .samx-collapse svg { display: block; width: 15px; height: 15px; }

/* detail header */
.sam-panel .samx-head-detail { min-height: 48px; padding: 0 10px 0 6px; }
.sam-panel .samx-back {
  appearance: none; display: inline-flex; align-items: center; gap: 4px;
  height: 34px; padding: 0 9px 0 6px; border: 0; border-radius: var(--sam-r-control);
  background: transparent; color: var(--sam-body-2);
  font-family: inherit; font-size: 12.5px; font-weight: 550; cursor: pointer;
}
.sam-panel .samx-back:hover { background: var(--sam-hover); color: var(--sam-ink); }
.sam-panel .samx-back:focus-visible { outline: 2px solid var(--sam-focus); outline-offset: 1px; }
.sam-panel .samx-back svg { width: 14px; height: 14px; }
.sam-panel .samx-position { margin-left: auto; color: var(--sam-hint); font-size: 12px; font-variant-numeric: tabular-nums; white-space: nowrap; }

/* collapsed bar */
.sam-panel.is-collapsed .samx-head {
  flex-wrap: nowrap; height: 100%; min-height: 0; gap: 8px;
  padding: 0 8px 0 14px; border-bottom: 0;
}
.sam-panel.is-collapsed .samx-brand { order: 1; flex: 1 1 auto; height: auto; }
.sam-panel.is-collapsed .samx-scope { display: none; }
.sam-panel.is-collapsed .samx-collapsed-counts {
  order: 2; min-width: 0; overflow: hidden; white-space: nowrap; text-overflow: ellipsis;
  color: var(--sam-hint); font-size: 11.5px; font-variant-numeric: tabular-nums;
}
.sam-panel.is-collapsed .samx-collapse { order: 3; }
.sam-panel .samx-collapsed-counts { display: none; }
.sam-panel.is-collapsed .samx-collapsed-counts { display: inline; }

/* feedback */
.sam-panel .samx-feedback {
  flex: 0 0 auto; margin: 8px 14px 0; padding: 8px 10px;
  border: 1px solid var(--sam-ok-border); border-radius: var(--sam-r-block);
  background: var(--sam-ok-bg); color: var(--sam-ok-ink);
  font-size: 12px; line-height: 1.45; overflow-wrap: anywhere;
}
.sam-panel .samx-feedback.error { border-color: var(--sam-err-border); background: var(--sam-err-bg); color: var(--sam-err-ink); }

/* list */
.sam-panel .samx-list {
  flex: 1 1 auto; min-height: 0; overflow-y: auto; overscroll-behavior: contain;
  padding: 3px 8px 9px; scrollbar-width: thin; scrollbar-color: var(--sam-scroll-thumb) transparent;
}
.sam-panel .samx-list::-webkit-scrollbar,
.sam-panel .samx-detail-scroll::-webkit-scrollbar { width: 9px; }
.sam-panel .samx-list::-webkit-scrollbar-thumb,
.sam-panel .samx-detail-scroll::-webkit-scrollbar-thumb {
  background: var(--sam-scroll-thumb); border-radius: 999px; border: 2px solid transparent; background-clip: padding-box;
}
.sam-panel .samx-banner {
  display: flex; align-items: flex-start; gap: 8px;
  margin: 6px 6px 7px; padding: 9px 11px; border: 1px solid var(--sam-border-soft); border-radius: var(--sam-r-block);
  background: var(--sam-surface); color: var(--sam-body-2); font-size: 12px; line-height: 1.55;
}
.sam-panel .samx-banner svg { flex: 0 0 14px; width: 14px; height: 14px; margin-top: 2px; color: var(--sam-hint); }
.sam-panel .samx-row {
  appearance: none; width: 100%; display: grid;
  grid-template-columns: 30px minmax(0, 1fr) auto 14px; align-items: center;
  gap: 0 11px; min-height: 58px; padding: 8px 10px 8px 11px;
  border: 0; border-radius: var(--sam-r-block); background: transparent; color: inherit;
  font-family: inherit; text-align: left; cursor: pointer;
}
.sam-panel .samx-row + .samx-row { box-shadow: inset 0 1px 0 var(--sam-border-soft); border-top-left-radius: 0; border-top-right-radius: 0; }
.sam-panel .samx-row:hover { background: var(--sam-hover); }
.sam-panel .samx-row:focus-visible { outline: 2px solid var(--sam-focus); outline-offset: -2px; }
.sam-panel .samx-status {
  width: 26px; height: 26px; display: grid; place-items: center; border-radius: 50%; corner-shape: round;
  background: color-mix(in srgb, var(--sam-accent) 12%, var(--sam-bg)); color: var(--sam-accent);
}
.sam-panel .samx-status .status-mark { width: 18px; height: 18px; }
.sam-panel .samx-status .status-mark svg { width: 18px; height: 18px; }
.sam-panel .samx-status.ok { background: var(--sam-ok-bg); color: var(--sam-ok-ink); }
.sam-panel .samx-status.danger { background: var(--sam-err-bg); color: var(--sam-danger); }
.sam-panel .samx-status.muted { background: var(--sam-surface); color: var(--sam-muted); }
.sam-panel .samx-row-main { min-width: 0; display: flex; flex-direction: column; gap: 2px; }
.sam-panel .samx-row-title {
  display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  color: var(--sam-ink); font-size: 14px; font-weight: 600; line-height: 1.4; letter-spacing: .002em;
}
.sam-panel .samx-row-meta {
  display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  color: var(--sam-hint); font-size: 12px; line-height: 1.45; font-variant-numeric: tabular-nums;
}
.sam-panel .samx-pill, .sam-panel .samx-badge {
  display: inline-flex; align-items: center; white-space: nowrap;
  height: 22px; padding: 0 8px; border-radius: 999px; corner-shape: round; font-size: 12px; font-weight: 600; line-height: 1;
}
.sam-panel .samx-pill.review, .sam-panel .samx-badge.review {
  color: var(--sam-review); background: color-mix(in srgb, var(--sam-accent) 13%, var(--sam-bg));
}
.sam-panel .samx-pill.ok, .sam-panel .samx-badge.ok { color: var(--sam-ok-ink); background: var(--sam-ok-bg); }
.sam-panel .samx-pill.danger, .sam-panel .samx-badge.danger { color: var(--sam-err-ink); background: var(--sam-err-bg); }
.sam-panel .samx-pill.muted, .sam-panel .samx-badge.muted { color: var(--sam-muted); background: var(--sam-surface); }
.sam-panel .samx-chev { display: grid; place-items: center; color: var(--sam-icon-muted); }
.sam-panel .samx-chev svg { display: block; width: 14px; height: 14px; }
.sam-panel .samx-row:hover .samx-chev { color: var(--sam-accent); }
/* verified acceptance: keep the slot, show the accepted state in place */
.sam-panel .samx-row.is-leaving {
  position: relative; overflow: hidden; cursor: default;
  grid-template-columns: 30px minmax(0, 1fr) auto;
  background: var(--sam-surface); border-radius: var(--sam-r-block);
  box-shadow: inset 0 0 0 1px var(--sam-ok-border);
}
.sam-panel .samx-row.is-leaving:hover,
.sam-panel .samx-row.is-leaving:focus-visible,
.sam-panel .samx-row.is-leaving[data-sam-leaving-paused="true"] { background: var(--sam-hover); }
.sam-panel .samx-row.is-leaving .samx-row-title {
  text-decoration: line-through;
  text-decoration-thickness: 1.5px;
  text-decoration-color: var(--sam-ok-ink);
}
.sam-panel .samx-row.is-leaving .samx-row-meta { color: var(--sam-body-2); }
.sam-panel .samx-leaving-bar {
  position: absolute; left: 0; right: 0; bottom: 0; height: 2px;
  border-radius: 0 0 var(--sam-r-block) var(--sam-r-block); background: var(--sam-ok-ink);
  transform-origin: left center; pointer-events: none;
  animation-name: samx-leaving-bar;
  animation-timing-function: linear;
  animation-fill-mode: forwards;
}
.sam-panel .samx-row.is-leaving[data-sam-leaving-paused="true"] .samx-leaving-bar { opacity: .55; }
@keyframes samx-leaving-bar {
  from { transform: scaleX(1); }
  to { transform: scaleX(0); }
}
.sam-panel .samx-sr-only {
  position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px;
  overflow: hidden; clip: rect(0 0 0 0); clip-path: inset(50%);
  white-space: nowrap; border: 0;
}
.sam-panel .samx-empty { padding: 38px 22px 34px; text-align: center; }
.sam-panel .samx-empty-icon {
  width: 40px; height: 40px; margin: 0 auto 11px; display: grid; place-items: center;
  border-radius: 50%; corner-shape: round; background: var(--sam-ok-bg); color: var(--sam-ok-ink);
}
.sam-panel .samx-empty-icon .status-mark { width: 20px; height: 20px; }
.sam-panel .samx-empty-icon .status-mark svg { width: 20px; height: 20px; }
.sam-panel .samx-empty h3 { margin: 0 0 4px; color: var(--sam-ink); font-size: 14.5px; font-weight: 600; line-height: 1.45; }
.sam-panel .samx-empty p { margin: 0; color: var(--sam-hint); font-size: 12.5px; line-height: 1.55; }

/* detail reading surface */
.sam-panel .samx-detail { flex: 1 1 auto; min-height: 0; display: flex; flex-direction: column; }
.sam-panel .samx-detail-scroll {
  flex: 1 1 auto; min-height: 0; overflow-y: auto; overscroll-behavior: contain;
  scrollbar-width: thin; scrollbar-color: var(--sam-scroll-thumb) transparent;
}
.sam-panel .samx-detail-inner { width: 100%; max-width: 760px; margin: 0 auto; padding: 19px 24px 26px; }
.sam-panel .samx-kicker { display: flex; flex-wrap: wrap; align-items: center; gap: 5px 8px; margin: 0 0 7px; }
.sam-panel .samx-id {
  color: var(--sam-hint); font-family: "SFMono-Regular", "SF Mono", ui-monospace, Menlo, Consolas, monospace;
  font-size: 12px; letter-spacing: .01em; white-space: nowrap;
}
.sam-panel .samx-dot { color: var(--sam-faint); }
.sam-panel .samx-updated { color: var(--sam-hint); font-size: 12px; font-variant-numeric: tabular-nums; }
.sam-panel .samx-detail-title {
  margin: 0 0 5px; color: var(--sam-ink-strong);
  font-size: 20px; line-height: 1.38; font-weight: 650; letter-spacing: -.012em; text-wrap: pretty;
}
.sam-panel .samx-detail-meta { margin: 0; color: var(--sam-hint); font-size: 12px; line-height: 1.5; }
.sam-panel .samx-record {
  margin: 13px 0 0; padding: 9px 11px; border-radius: var(--sam-r-block);
  border: 1px solid var(--sam-ok-border); background: var(--sam-ok-bg); color: var(--sam-ok-ink);
}
.sam-panel .samx-record.danger { border-color: var(--sam-err-border); background: var(--sam-err-bg); color: var(--sam-err-ink); }
.sam-panel .samx-record.muted { border-color: var(--sam-border-soft); background: var(--sam-surface); color: var(--sam-body-2); }
.sam-panel .samx-record .decision-result { padding-top: 0; gap: 7px; }
.sam-panel .samx-record .decision-result .result-mark { width: 19px; height: 19px; flex-basis: 19px; font-size: 11px; }
.sam-panel .samx-record .decision-result strong { margin: 1px 0 2px; font-size: 12.5px; }
.sam-panel .samx-record .decision-result p { margin: 0 !important; font-size: 11.5px !important; line-height: 1.5 !important; }
.sam-panel .samx-detail-tabs {
  position: sticky; top: 0; z-index: 2;
  display: flex; gap: 2px; margin: 15px 0 14px;
  border-bottom: 1px solid var(--sam-border-soft);
  background: var(--sam-bg);
}
.sam-panel .samx-detail-tab {
  appearance: none; position: relative; height: 36px; padding: 0 11px;
  border: 0; border-radius: var(--sam-r-action) var(--sam-r-action) 0 0; background: transparent;
  color: var(--sam-body-2); font-family: inherit; font-size: 12.5px; font-weight: 550;
  white-space: nowrap; cursor: pointer;
}
.sam-panel .samx-detail-tab:hover { color: var(--sam-ink); background: var(--sam-hover); }
.sam-panel .samx-detail-tab[aria-selected="true"] { color: var(--sam-ink-strong); font-weight: 650; }
.sam-panel .samx-detail-tab[aria-selected="true"]::after {
  content: ""; position: absolute; left: 11px; right: 11px; bottom: 0; height: 2px;
  border-radius: 2px 2px 0 0; background: var(--sam-accent);
}
.sam-panel .samx-detail-tab:focus-visible { outline: 2px solid var(--sam-focus); outline-offset: -2px; }
.sam-panel .samx-tabpanel { padding-bottom: 6px; }
.sam-panel .samx-tabpanel > .detail-section:first-child { margin-top: 0; }
.sam-panel .samx-tabpanel .summary-copy { margin-top: 0; font-size: 15px; line-height: 1.7; }
.sam-panel .samx-tabpanel > .empty.samx-note { padding: 8px 0; color: var(--sam-note); font-size: 12.5px; line-height: 1.65; }
.sam-panel .samx-tabpanel .audit { margin-top: 16px; }

/* fixed decision bar */
.sam-panel .samx-foot {
  flex: 0 0 auto; position: relative; z-index: 1;
  padding: 11px 18px 12px; border-top: 1px solid var(--sam-border);
  background: var(--sam-bg);
  box-shadow: 0 -12px 26px -22px var(--sam-shadow);
}
.sam-panel .samx-foot-inner { display: flex; align-items: center; gap: 12px; }
.sam-panel .samx-foot-info { flex: 1 1 auto; min-width: 0; }
.sam-panel .samx-eyebrow {
  margin: 0 0 2px; color: var(--sam-eyebrow); font-size: 12px; font-weight: 650; letter-spacing: .055em;
}
.sam-panel .samx-foot-title { margin: 0; color: var(--sam-ink-strong); font-size: 13.5px; font-weight: 650; line-height: 1.4; }
.sam-panel .samx-foot-help { margin: 2px 0 0; color: var(--sam-note-strong); font-size: 12px; line-height: 1.45; }
.sam-panel .samx-foot-reason { margin: 3px 0 0; color: var(--sam-body-2); font-size: 12px; line-height: 1.5; overflow-wrap: anywhere; }
.sam-panel .samx-foot-actions { flex: 0 0 auto; display: flex; align-items: center; gap: 7px; }
.sam-panel .samx-btn {
  appearance: none; display: inline-flex; align-items: center; justify-content: center;
  min-height: 34px; padding: 0 13px; border: 1px solid var(--sam-button-border); border-radius: var(--sam-r-action);
  background: transparent; color: var(--sam-button-ink);
  font-family: inherit; font-size: 12.5px; font-weight: 550; white-space: nowrap; cursor: pointer;
}
.sam-panel .samx-btn:hover:not(:disabled) { background: var(--sam-hover-strong); }
.sam-panel .samx-btn:focus-visible { outline: 2px solid var(--sam-focus); outline-offset: 1px; }
.sam-panel .samx-btn:disabled { opacity: .55; cursor: default; }
.sam-panel .samx-btn-primary { border-color: var(--sam-primary); background: var(--sam-primary); color: var(--sam-on-primary); font-weight: 600; }
.sam-panel .samx-btn-primary:hover:not(:disabled) { background: var(--sam-primary-hover); }
.sam-panel .samx-btn-end { border-color: var(--sam-err-border); color: var(--sam-err-ink); }
.sam-panel .samx-btn-end:hover:not(:disabled) { background: var(--sam-err-bg); }
.sam-panel .samx-foot-result { margin-top: 6px; }
.sam-panel .samx-foot-result .decision-result { padding-top: 0; gap: 7px; }
.sam-panel .samx-foot-result .decision-result .result-mark { width: 19px; height: 19px; flex-basis: 19px; font-size: 11px; }
.sam-panel .samx-foot-result .decision-result strong { margin: 1px 0 2px; font-size: 12px; }
.sam-panel .samx-foot-result .decision-result p { margin: 0 !important; font-size: 11px !important; line-height: 1.45 !important; }
.sam-panel .samx-foot .samx-foot-form { display: flex; flex-direction: column; }
.sam-panel .samx-foot-review { padding: 9px 16px 8px; }
.sam-panel .samx-foot .review-form { margin: 0; }
.sam-panel .samx-foot .samx-review-form {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  grid-template-areas: "context note actions" "meta meta meta";
  align-items: center;
  gap: 5px 10px;
}
.sam-panel .samx-review-context { grid-area: context; min-width: 0; }
.sam-panel .samx-review-context .samx-eyebrow { margin: 0 0 1px; }
.sam-panel .samx-foot .samx-review-context label { display: block; margin: 0; font-size: 12px; line-height: 1.4; white-space: nowrap; }
.sam-panel .samx-review-context-line { display: flex; align-items: center; gap: 8px; min-width: 0; }
.sam-panel .samx-note-toggle {
  appearance: none; display: inline-flex; align-items: center; justify-content: center;
  min-height: 32px; margin: 0; padding: 0 6px; border: 0; border-radius: var(--sam-r-control);
  background: transparent; color: var(--sam-link); font-family: inherit; font-size: 12px;
  font-weight: 600; white-space: nowrap; cursor: pointer;
}
.sam-panel .samx-note-toggle:hover { background: var(--sam-hover); }
.sam-panel .samx-note-toggle:focus-visible { outline: 2px solid var(--sam-focus); outline-offset: 1px; }
.sam-panel .samx-review-form[data-note-open="false"] {
  grid-template-columns: auto minmax(0, 1fr) auto;
  grid-template-areas: "context meta actions";
  align-items: center; gap: 0 10px;
}
.sam-panel .samx-review-form[data-note-open="false"] textarea,
.sam-panel .samx-review-form[data-note-open="false"] .form-hint { display: none; }
.sam-panel .samx-foot .samx-review-form textarea { grid-area: note; min-height: 54px; max-height: 132px; font-size: 12.5px; line-height: 1.5; }
.sam-panel .samx-foot .samx-review-form .form-actions { grid-area: actions; justify-content: flex-end; gap: 7px; }
.sam-panel .samx-foot .samx-review-form .review-bound,
.sam-panel .samx-foot .samx-review-form .form-hint { margin: 0; font-size: 12px; line-height: 1.5; color: var(--sam-hint); }

/* Metadata and labels stay at 12px or above at every breakpoint. */
.sam-panel .artifact-meta, .sam-panel .artifact-open { font-size: 12px; }
.sam-panel .artifact-name { font-size: 14px; }
.sam-panel .section-label .number { font-size: 12px; }
.sam-panel .samx-review-meta .review-bound { font-size: 12px !important; }
.sam-panel .file-icon { font-size: 12px; }
.sam-panel .samx-review-meta {
  grid-area: meta; display: flex; flex-wrap: wrap; gap: 0 12px;
  min-width: 0; margin: 0; font-size: 12px; line-height: 1.5; color: var(--sam-hint);
}
.sam-panel .samx-foot .review-form .btn-accept,
.sam-panel .samx-foot .review-form .btn-reject {
  flex: 0 0 auto; min-height: 34px; padding: 0 13px; border-radius: var(--sam-r-action);
  font-family: inherit; font-size: 12.5px; font-weight: 550; white-space: nowrap;
}
.sam-panel .samx-foot .review-form .btn-accept { border-color: var(--sam-accept); background: var(--sam-accept); color: var(--sam-on-accept); font-weight: 600; }
.sam-panel .samx-foot .review-form .btn-accept:hover:not(:disabled) { background: var(--sam-accept-hover); }
.sam-panel .samx-foot .review-form .btn-reject { border-color: var(--sam-button-border); background: transparent; color: var(--sam-button-ink); }
.sam-panel .samx-foot .review-form .btn-reject:hover:not(:disabled) { background: var(--sam-hover-strong); }
.sam-panel .samx-foot .review-form .btn-accept:focus-visible,
.sam-panel .samx-foot .review-form .btn-reject:focus-visible { outline: 2px solid var(--sam-focus); outline-offset: 1px; }
.sam-panel .samx-foot .review-form textarea:focus-visible { outline: 2px solid var(--sam-focus); outline-offset: 1px; }

/* narrow widths */
.sam-panel .samx-rework {
  margin: 11px 0 0; padding: 10px 12px;
  display: flex; flex-direction: column; gap: 9px;
  border: 1px solid var(--sam-border-soft); border-radius: var(--sam-r-block);
  background: var(--sam-surface);
}
.sam-panel .samx-rework-source { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
.sam-panel .samx-rework-line { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 8px; }
.sam-panel .samx-rework .samx-eyebrow { margin: 0; }
.sam-panel .samx-related-link {
  appearance: none; display: inline-flex; align-items: baseline; flex-wrap: wrap; gap: 4px 7px;
  max-width: 100%; padding: 0; border: 0; border-radius: var(--sam-r-chip); background: transparent;
  color: var(--sam-link); font-family: inherit; font-size: 12.5px; font-weight: 600;
  line-height: 1.45; text-align: left; cursor: pointer;
}
.sam-panel .samx-related-link:hover .samx-related-link-text { text-decoration: underline; }
.sam-panel .samx-related-link-text { overflow-wrap: anywhere; }
.sam-panel .samx-related-meta { margin: 0; color: var(--sam-hint); font-size: 12px; line-height: 1.5; overflow-wrap: anywhere; }
.sam-panel .samx-related-list { list-style: none; margin: 2px 0 0; padding: 0; display: flex; flex-direction: column; gap: 7px; }
.sam-panel .samx-related-item { display: flex; flex-direction: column; align-items: flex-start; gap: 2px; min-width: 0; }
.sam-panel .samx-related-note {
  margin: 4px 0 0; padding: 7px 9px; border-left: 2px solid var(--sam-border);
  border-radius: 0 var(--sam-r-control) var(--sam-r-control) 0; background: var(--sam-bg); color: var(--sam-body);
  font-size: 12px; line-height: 1.55; white-space: pre-wrap; overflow-wrap: anywhere;
}
.sam-panel .samx-related-note-label { color: var(--sam-hint); }
.sam-panel .samx-rework-action {
  display: flex; flex-wrap: wrap; align-items: center; gap: 9px 12px;
  padding-top: 9px; border-top: 1px solid var(--sam-border-soft);
}
.sam-panel .samx-rework-copy { flex: 1 1 260px; min-width: 0; }
.sam-panel .samx-rework-title { margin: 2px 0 0; color: var(--sam-ink-strong); font-size: 13px; font-weight: 650; line-height: 1.4; }
.sam-panel .samx-rework-help { margin: 2px 0 0; color: var(--sam-note-strong); font-size: 12px; line-height: 1.5; }
.sam-panel .samx-rework-actions { flex: 0 0 auto; display: flex; align-items: center; gap: 7px; }
.sam-panel .samx-rework-actions .samx-btn { min-height: 32px; }
.sam-panel .samx-btn-rework[disabled] { opacity: .6; cursor: default; }

@media (max-width: ${BREAKPOINTS.narrow}px) {
  .sam-panel .samx-collapse { flex-basis: 44px; width: 44px; height: 44px; }
  .sam-panel .samx-rework-actions { width: 100%; }
  .sam-panel .samx-rework-actions .samx-btn { flex: 1 1 0; min-height: 44px; }
  .sam-panel .samx-back { height: 44px; }
  .sam-panel .samx-detail-tab { height: 44px; }
  .sam-panel .artifact { min-height: 44px; }
  .sam-panel .samx-head-list { padding: 0 8px 0 12px; gap: 0 7px; }
  .sam-panel .samx-brand { gap: 7px; height: 44px; }
  .sam-panel .samx-mark { flex-basis: 24px; width: 24px; height: 24px; }
  .sam-panel .samx-tab { padding: 0 7px; height: 44px; gap: 4px; font-size: 12px; }
  .sam-panel .samx-tab[aria-selected="true"]::after { left: 7px; right: 7px; }
  .sam-panel .samx-detail-inner { padding: 16px 16px 22px; }
  .sam-panel .samx-detail-title { font-size: 18px; }
  .sam-panel .samx-foot-review { padding: 8px 12px 7px; }
  .sam-panel .samx-foot .samx-review-form {
    grid-template-columns: minmax(0, 1fr);
    grid-template-areas: "context" "note" "actions" "meta";
    gap: 6px 8px;
  }
  .sam-panel .samx-review-form[data-note-open="false"] {
    grid-template-columns: minmax(0, 1fr) auto;
    grid-template-areas: "context actions";
    gap: 0 8px;
  }
  .sam-panel .samx-review-form[data-note-open="false"] .samx-review-context { display: flex; align-items: center; }
  .sam-panel .samx-review-form[data-note-open="false"] .samx-review-context .samx-eyebrow,
  .sam-panel .samx-review-form[data-note-open="false"] .samx-review-meta { display: none; }
  .sam-panel .samx-note-toggle { min-height: 44px; font-size: 13px; }
  .sam-panel .samx-review-context { display: flex; align-items: baseline; gap: 8px; }
  .sam-panel .samx-review-context .samx-eyebrow { margin: 0; white-space: nowrap; }
  .sam-panel .samx-foot .samx-review-form .form-actions { justify-content: stretch; }
  .sam-panel .samx-foot .samx-review-form .btn-accept,
  .sam-panel .samx-foot .samx-review-form .btn-reject { flex: 1 1 0; min-height: 44px; }
  .sam-panel[data-view="detail"] {
    height: var(--sam-panel-height, min(620px, 76vh));
    max-height: min(620px, 76vh);
  }
}
@media (max-width: ${BREAKPOINTS.small}px) {
  .sam-panel .samx-scope { display: none; }
  .sam-panel .samx-head-list { padding: 4px 8px 0 10px; row-gap: 0; }
  .sam-panel .samx-head-list .samx-brand { flex: 1 1 auto; height: 38px; }
  .sam-panel .samx-head-list .samx-collapse { order: 2; }
  .sam-panel .samx-tabs { order: 3; flex: 1 1 100%; height: 44px; margin-left: -2px; }
  .sam-panel .samx-tab { height: 44px; }
  .sam-panel .samx-detail-inner { padding: 14px 12px 20px; }
  .sam-panel .samx-detail-title { font-size: 17px; }
  .sam-panel .samx-row { grid-template-columns: 28px minmax(0, 1fr) auto 12px; gap: 0 8px; padding: 8px 7px 8px 8px; min-height: 56px; }
  .sam-panel .samx-row.is-leaving { grid-template-columns: 28px minmax(0, 1fr) auto; }
  .sam-panel .samx-status { width: 24px; height: 24px; }
  .sam-panel .samx-pill, .sam-panel .samx-badge { padding: 0 7px; font-size: 12px; }
  .sam-panel .samx-row-title { font-size: 14px; }
  .sam-panel .samx-foot { padding: 10px 12px 12px; }
  .sam-panel .samx-foot-review { padding: 8px 12px 7px; }
  .sam-panel .samx-foot-inner { flex-wrap: wrap; align-items: flex-start; gap: 8px; }
  .sam-panel .samx-foot-actions { width: 100%; }
  .sam-panel .samx-foot-actions .samx-btn { flex: 1 1 0; min-height: 44px; }
  .sam-panel .samx-foot .review-form .form-actions { width: 100%; }
  .sam-panel .samx-foot .review-form .btn-accept,
  .sam-panel .samx-foot .review-form .btn-reject { flex: 1 1 0; min-height: 44px; }
  .sam-panel.is-collapsed .samx-collapsed-counts { display: none; }
  .sam-panel.is-collapsed .samx-head { padding-left: 12px; }
}
@media (max-width: ${BREAKPOINTS.tiny}px) {
  .sam-panel .samx-tab { padding: 0 5px; font-size: 12px; gap: 3px; }
  .sam-panel .samx-tab-n { min-width: 16px; padding: 0 4px; font-size: 12px; }
  .sam-panel .samx-row { grid-template-columns: 26px minmax(0, 1fr) auto 10px; gap: 0 6px; }
  .sam-panel .samx-row.is-leaving { grid-template-columns: 26px minmax(0, 1fr) auto; }
  .sam-panel .samx-row-title { font-size: 14px; }
  .sam-panel .samx-pill { padding: 0 6px; font-size: 12px; }
  .sam-panel .samx-detail-inner { padding-left: 10px; padding-right: 10px; }
}

  @media (forced-colors: active) {
    .sam-panel {
      border: 1px solid CanvasText;
      background: Canvas;
      color: CanvasText;
      box-shadow: none;
    }
    .sam-panel .samx-head,
    .sam-panel .samx-foot,
    .sam-panel .samx-tabs,
    .sam-panel .samx-detail-tabs,
    .sam-panel .samx-list,
    .sam-panel .samx-detail,
    .sam-panel .samx-detail-scroll {
      background: Canvas;
      color: CanvasText;
      border-color: CanvasText;
    }
    .sam-panel .samx-row,
    .sam-panel .samx-record,
    .sam-panel .samx-banner,
    .sam-panel .samx-feedback,
    .sam-panel .samx-empty,
    .sam-panel .samx-status,
    .sam-panel .samx-pill,
    .sam-panel .samx-badge {
      border: 1px solid CanvasText;
      background: Canvas;
      color: CanvasText;
    }
    .sam-panel .samx-row[aria-selected="true"],
    .sam-panel .samx-tab[aria-selected="true"] {
      background: Highlight;
      color: HighlightText;
    }
    .sam-panel .sam-resizer {
      background: ButtonText;
    }
    .sam-panel button:focus-visible,
    .sam-panel .samx-row:focus-visible,
    .sam-panel .samx-tab:focus-visible,
    .sam-panel .sam-resizer:focus-visible {
      outline: 2px solid Highlight;
      outline-offset: 2px;
    }
  }

  @media (prefers-contrast: more) {
    .sam-panel {
      border: 2px solid CanvasText;
    }
    /* Highlight resolves to a translucent system accent outside forced-colors
       (1.48:1 on the panel); keep the project's high-contrast focus token. */
    .sam-panel button:focus-visible,
    .sam-panel .samx-row:focus-visible,
    .sam-panel .sam-resizer:focus-visible {
      outline: 2px solid var(--sam-focus);
      outline-offset: 2px;
    }
  }

  /* Artifact feedback is row-local: a badge on the opened artifact row and
     an inline error beneath a failed row. It never uses the panel tip strip. */
  .sam-panel .artifact-entry { display: flex; flex-direction: column; min-width: 0; }
  .sam-panel .artifact-actions {
    flex: 0 0 auto;
    display: inline-flex;
    align-items: center;
    gap: 7px;
    min-width: 0;
  }
  .sam-panel .artifact-badge {
    display: inline-flex;
    align-items: center;
    gap: 3px;
    padding: 1px 6px;
    border: 1px solid var(--sam-ok-border);
    border-radius: 999px; corner-shape: round;
    background: var(--sam-ok-bg);
    color: var(--sam-ok-ink);
    font-size: 12px;
    font-weight: 600;
    line-height: 1.5;
    white-space: nowrap;
  }
  .sam-panel .artifact-badge-mark { color: var(--sam-tick); font-size: 12px; line-height: 1; }
  .sam-panel .artifact-feedback {
    margin: -1px 8px 4px 46px;
    padding: 4px 7px;
    border: 1px solid var(--sam-err-border);
    border-radius: var(--sam-r-control);
    background: var(--sam-err-bg);
    color: var(--sam-err-ink);
    font-size: 12px;
    line-height: 1.45;
    overflow-wrap: anywhere;
  }
  .sam-panel .artifact[aria-busy="true"] { opacity: .55; cursor: progress; }

  /* R1 receipt: summary first, raw JSON only on demand. Starts after the
     verdict banner and does not steal the review footer. */
  .sam-panel .decision-result.voided { color: var(--sam-muted); }
  .sam-panel .samx-receipt {
    display: flex;
    flex-direction: column;
    gap: 6px;
    margin: 10px 0 0;
    padding: 10px 11px;
    border: 1px solid var(--sam-border-soft);
    border-radius: var(--sam-r-block);
    background: var(--sam-surface-soft);
    color: var(--sam-body-2);
  }
  .sam-panel .samx-receipt-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; }
  .sam-panel .samx-receipt-head .samx-eyebrow { margin: 0; }
  .sam-panel .samx-receipt-chip {
    display: inline-flex;
    align-items: center;
    align-self: flex-start;
    padding: 1px 8px;
    border: 1px solid var(--sam-border-soft);
    border-radius: 999px; corner-shape: round;
    background: var(--sam-bg);
    color: var(--sam-body-2);
    font-size: 11px;
    font-weight: 600;
    line-height: 1.6;
    white-space: nowrap;
  }
  .sam-panel .samx-receipt-chip.is-clean,
  .sam-panel .samx-receipt-chip.is-captured { border-color: var(--sam-ok-border); background: var(--sam-ok-bg); color: var(--sam-ok-ink); }
  .sam-panel .samx-receipt-chip.is-changed,
  .sam-panel .samx-receipt-chip.is-unavailable { border-color: var(--sam-err-border); background: var(--sam-err-bg); color: var(--sam-err-ink); }
  .sam-panel .samx-receipt-chip.is-partial { border-color: var(--sam-border-strong); background: var(--sam-surface); color: var(--sam-label-strong); }
  .sam-panel .samx-receipt-summary { margin: 0; color: var(--sam-body); font-size: 12.5px; line-height: 1.5; overflow-wrap: anywhere; }
  .sam-panel .samx-receipt-meta { margin: 0; color: var(--sam-hint); font-size: 11px; line-height: 1.5; overflow-wrap: anywhere; }
  .sam-panel .samx-receipt-last { margin: 0; color: var(--sam-body-2); font-size: 12px; line-height: 1.5; overflow-wrap: anywhere; }
  .sam-panel .samx-receipt-note { margin: 0; color: var(--sam-muted); font-size: 11.5px; line-height: 1.5; overflow-wrap: anywhere; }
  .sam-panel .samx-receipt > .samx-btn { align-self: flex-start; }
  .sam-panel .samx-receipt-actions { display: flex; align-items: center; gap: 7px; flex-wrap: wrap; }
  .sam-panel .samx-receipt-confirm {
    margin-top: 2px;
    padding: 8px 9px;
    border: 1px solid var(--sam-err-border);
    border-radius: var(--sam-r-control);
    background: var(--sam-err-bg);
    color: var(--sam-err-ink);
    font-size: 12px;
    line-height: 1.5;
  }
  .sam-panel .samx-receipt-confirm > p { margin: 0 0 7px; overflow-wrap: anywhere; }
  .sam-panel .samx-receipt-voided { display: flex; flex-direction: column; gap: 3px; color: var(--sam-body-2); font-size: 12px; line-height: 1.5; }
  .sam-panel .samx-receipt-voided p { margin: 0; overflow-wrap: anywhere; }
  .sam-panel .samx-receipt-details { margin-top: 1px; color: var(--sam-muted-2); font-size: 11.5px; }
  .sam-panel .samx-receipt-details > summary { width: fit-content; cursor: pointer; user-select: none; }
  .sam-panel .samx-receipt-raw {
    max-height: 220px;
    margin: 7px 0 0;
    padding: 8px;
    overflow: auto;
    border: 1px solid var(--sam-border-soft);
    border-radius: var(--sam-r-control);
    background: var(--sam-bg);
    color: var(--sam-body-2);
    font-family: "SFMono-Regular", "SF Mono", ui-monospace, Menlo, Consolas, monospace;
    font-size: 10.5px;
    line-height: 1.5;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
  .sam-panel .samx-btn-danger { border-color: var(--sam-err-border); color: var(--sam-err-ink); }
  .sam-panel .samx-btn-danger:hover:not(:disabled) { background: var(--sam-err-bg); }
`;

module.exports = { STYLE_TEXT, INBOX_STYLE, BREAKPOINTS };
