/* Plain-JS DSH client for SAM work items. No bundler or compile step. */
window.__ModuleLoader__.load({
  id: "@ziyingzhishang/dsh-super-mode",
  factory(require) {
    const React = require("react");
    const h = React.createElement;

    const NS = "superagent-mode";
    const PROJECTION_KEY = "samWorkitems";

    const MESSAGES = {
      zh: {
        "panel.title": "SAM 工作项",
        "panel.count": "{count} 项",
        "panel.accepted": "验收通过 {count}",
        "panel.hint": "会话投影 · 展开工作项看证据与验收",
        "status.open": "待开工",
        "status.assigned": "已指派",
        "status.working": "进行中",
        "status.blocked": "受阻",
        "status.done": "已提交 · 待验收",
        "status.done.accepted": "已提交 · 验收通过",
        "status.done.rejected": "已提交 · 验收未通过",
        "status.done.stale-acceptance": "已提交 · 验收已过期",
        "status.done.legacy-unverified": "旧记录 · 不可验收",
        "status.failed": "失败",
        "meta.unassigned": "未指派",
        "meta.assignee": "负责人：{assignee}",
        "meta.revision": "修订 {revision}",
        "meta.updated": "更新于 {time}",
        "blocked.label": "受阻原因：{reason}",
        "progress.label": "最新进度 · Agent 自述",
        "progress.empty": "暂无进度记录。",
        "self.label": "模型自报 · 未独立验证",
        "self.summary": "结果摘要",
        "self.empty": "没有结果摘要。",
        "self.artifacts": "自报产物",
        "self.checks": "自报检查（未复跑）",
        "self.limitations": "自报局限",
        "self.references": "引用",
        "self.exit": "exit {code}",
        "evidence.label": "证据快照 · 宿主观测",
        "evidence.badge.checked": "证据已核对 {count} 项",
        "evidence.badge.empty": "尚无证据快照",
        "evidence.empty": "没有宿主观测证据。",
        "evidence.missingSnapshot": "宿主尚未留下可核对的证据快照。",
        "evidence.legacyMissing": "旧记录没有宿主可核验的证据快照，不可补写或验收，只能用于追溯。",
        "evidence.note": "这是自动取证结果，不是验收结论；「证据已核对」与「验收通过」是两枚不同的徽章。",
        "evidence.checkedAt": "检查于 {time}",
        "evidence.state": "证据判定：{state}",
        "evidence.exists": "存在",
        "evidence.missing": "不存在",
        "evidence.hashMatch": "SHA-256 一致",
        "evidence.hashMismatch": "SHA-256 不一致",
        "evidence.hashError": "哈希检查出错：{error}",
        "evidence.noKind": "证据",
        "verification.unverified": "unverified · 尚未独立验收",
        "verification.legacy-unverified": "legacy-unverified · 旧格式无证据快照",
        "verification.accepted": "accepted · 独立验收通过",
        "verification.rejected": "rejected · 独立验收未通过",
        "verification.stale-acceptance": "stale-acceptance · 验收已过期",
        "accept.label": "独立验收",
        "accept.none": "尚无独立验收。done 仍是 unverified。",
        "accept.verdict.accepted": "验收通过",
        "accept.verdict.rejected": "验收未通过",
        "accept.byType.user": "用户",
        "accept.byType.host": "宿主",
        "accept.by": "{byType} {by} · {at}",
        "accept.basedOn": "基于修订 {revision}",
        "accept.note": "备注：{note}",
        "accept.noteEmpty": "未填写验收意见。",
        "accept.stale": "验收记录已过期：工单在验收后发生了变更。",
        "accept.disclaimer": "验收由宿主命令记录，并绑定记录时的修订。",
        "accept.noteLabel": "验收意见（选填）",
        "accept.notePlaceholder": "可以补充验收意见，例如：说明与示例一致，引用核对通过。",
        "accept.accept": "通过",
        "accept.reject": "不通过",
        "accept.busy": "记录中…",
        "accept.help": "验收意见选填；留空也可以接受或退回。提交后由宿主命令直接记账。",
        "accept.boundTo": "本次验收将绑定当前修订 {revision}。",
        "accept.failed": "验收失败：{error}",
        "accept.command": "宿主命令 {commandId}",
        "accept.recorded": "验收已记录。",
        "accept.unknownError": "未知错误",
        "footer.asOf": "事件日志 #{seq} · {time}",
        "footer.empty": "尚未捕获到本会话的 workitem 结果。",
        "footer.owner": "仅本会话的 workitems",
        "footer.readOnly": "会话投影",
      },
      en: {
        "panel.title": "SAM work items",
        "panel.count": "{count} items",
        "panel.accepted": "accepted {count}",
        "panel.hint": "session projection · expand an item for evidence and acceptance",
        "status.open": "open",
        "status.assigned": "assigned",
        "status.working": "working",
        "status.blocked": "blocked",
        "status.done": "submitted · awaiting review",
        "status.done.accepted": "submitted · accepted",
        "status.done.rejected": "submitted · returned",
        "status.done.stale-acceptance": "submitted · acceptance stale",
        "status.done.legacy-unverified": "legacy · not verifiable",
        "status.failed": "failed",
        "meta.unassigned": "unassigned",
        "meta.assignee": "assignee: {assignee}",
        "meta.revision": "revision {revision}",
        "meta.updated": "updated {time}",
        "blocked.label": "Blocked: {reason}",
        "progress.label": "Latest progress · agent self-report",
        "progress.empty": "No progress recorded.",
        "self.label": "Model self-report · not independently verified",
        "self.summary": "Result summary",
        "self.empty": "No result summary.",
        "self.artifacts": "Self-reported artifacts",
        "self.checks": "Self-reported checks (not re-run)",
        "self.limitations": "Self-reported limitations",
        "self.references": "References",
        "self.exit": "exit {code}",
        "evidence.label": "Evidence snapshot · host-observed",
        "evidence.badge.checked": "Evidence checked · {count}",
        "evidence.badge.empty": "No evidence snapshot",
        "evidence.empty": "No host-observed evidence.",
        "evidence.missingSnapshot": "The host has not recorded an evidence snapshot to check yet.",
        "evidence.legacyMissing": "Legacy records have no host-verifiable evidence snapshot; the host cannot backfill or accept them, so they remain traceable only.",
        "evidence.note": "These are automated evidence facts, not an acceptance verdict. Evidence checked and Accepted are separate badges.",
        "evidence.checkedAt": "Checked at {time}",
        "evidence.state": "Evidence state: {state}",
        "evidence.exists": "exists",
        "evidence.missing": "missing",
        "evidence.hashMatch": "SHA-256 matches",
        "evidence.hashMismatch": "SHA-256 differs",
        "evidence.hashError": "Hash check error: {error}",
        "evidence.noKind": "evidence",
        "verification.unverified": "unverified · not independently accepted",
        "verification.legacy-unverified": "legacy-unverified · old format, no evidence snapshot",
        "verification.accepted": "accepted · independent acceptance passed",
        "verification.rejected": "rejected · independent acceptance rejected",
        "verification.stale-acceptance": "stale-acceptance · acceptance is stale",
        "accept.label": "Independent acceptance",
        "accept.none": "No independent acceptance. done is still unverified.",
        "accept.verdict.accepted": "accepted",
        "accept.verdict.rejected": "rejected",
        "accept.byType.user": "user",
        "accept.byType.host": "host",
        "accept.by": "{byType} {by} · {at}",
        "accept.basedOn": "based on revision {revision}",
        "accept.note": "Note: {note}",
        "accept.noteEmpty": "No acceptance note was provided.",
        "accept.stale": "This acceptance is stale: the work item changed after it was recorded.",
        "accept.disclaimer": "Acceptance is recorded by the host command and bound to the revision at recording time.",
        "accept.noteLabel": "Acceptance note (optional)",
        "accept.notePlaceholder": "Optionally add context for this verdict, for example which evidence you checked.",
        "accept.accept": "Accept",
        "accept.reject": "Reject",
        "accept.busy": "Recording…",
        "accept.help": "The acceptance note is optional; accept or reject with it left blank. The host command records the verdict directly.",
        "accept.boundTo": "This acceptance will be bound to the current revision {revision}.",
        "accept.failed": "Acceptance failed: {error}",
        "accept.command": "host command {commandId}",
        "accept.recorded": "Acceptance recorded.",
        "accept.unknownError": "unknown error",
        "footer.asOf": "Event log #{seq} · {time}",
        "footer.empty": "No workitem result has been captured for this session yet.",
        "footer.owner": "This session's work items only",
        "footer.readOnly": "session projection",
      },
    };

    const EXTRA_MESSAGES = {
      zh: {
        "panel.empty": "还没有可展示的工作项。",
        "failed.label": "失败原因：{reason}",
        "count.review": "{count} 待人工验收",
        "count.rejected": "{count} 已退回",
        "count.blocked": "{count} 受阻",
        "count.failed": "{count} 失败",
        "count.working": "{count} 进行中",
        "count.legacy": "{count} 旧记录不可验收",
        "count.accepted": "{count} 验收通过",
        "group.legacy": "旧记录不可验收",
        "group.accepted": "验收通过记录",
        "row.review": "待人工验收",
        "row.rejected": "已退回",
        "row.blocked": "受阻",
        "row.failed": "失败",
        "row.working": "进行中",
        "row.legacy": "旧记录不可验收",
        "row.accepted": "验收通过",
        "row.stale": "需复验",
        "detail.selfLabel": "执行者自报 · 未独立验证",
        "review.eyebrow": "人工验收",
        "review.start": "验收这项",
        "review.restart": "重新验收",
        "review.accept": "接受",
        "review.reject": "退回修改",
        "review.submitting": "提交中…",
        "review.awaiting": "等待人工验收",
        "review.ready": "请对照执行者自报与宿主观测证据，给出验收结论。",
        "review.staleTitle": "验收已过期，需要复验",
        "review.rejectedTitle": "已退回，等待修改",
        "review.rejectedHelp": "修改后可重新验收；下一次结论会绑定当前修订。",
        "review.notReadyTitle": "暂不可验收",
        "review.notReadyHelp": "只有已完成的工单才能进行人工验收。",
        "review.failed": "提交失败：{error}",
        "legacy.blocked": "旧记录不可验收",
        "legacy.note": "旧记录缺少宿主可核验的证据快照，只能用于追溯，不能写入人工验收。",
        "resize.label": "调整工作项面板高度",
        "resize.hint": "上下拖动调整高度；也可用 ↑/↓ 步进、Home/End 到最小/最大，双击恢复自动高度。",
        "panel.collapse": "折叠工作项面板",
        "panel.collapseHint": "折叠为单行，保持底边位置不变",
        "panel.expand": "展开工作项面板",
        "panel.expandHint": "恢复完整工作项面板",
        "audit.toggle": "审计信息",
        "audit.revision": "当前修订",
        "audit.session": "会话",
        "audit.updated": "更新时间",
        "audit.verification": "验收状态",
        "audit.acceptance": "人工验收",
        "audit.command": "宿主命令",
        "count.cancelled": "{count} 已结束",
        "row.cancelled": "已手动结束",
        "cancelled.label": "结束原因：{reason}",
        "end.eyebrow": "人工操作",
        "end.button": "手动结束",
        "end.ending": "正在结束…",
        "end.defaultReason": "用户手动结束",
        "end.title": "结束这项任务",
        "end.help": "直接写入 cancelled，不会记为完成，也不会生成验收。",
        "end.endedTitle": "任务已手动结束",
        "end.endedHelp": "已写入终态 cancelled，不计为完成，也不需要验收；可展开查看保留的进度。",
        "end.recorded": "任务已手动结束。",
        "end.failed": "结束失败：{error}",
        "end.noHost": "当前宿主没有提供手动结束能力。",
        "accept.localBy": "本机",
        "artifact.opened": "已打开 {name}",
        "artifact.preview": "预览",
        "artifact.open": "打开",
        "artifact.error.noCwd": "缺少工作目录，无法定位这个文件产物。",
        "artifact.error.noSession": "缺少会话信息，无法定位这个文件产物。",
        "artifact.error.invalidPath": "文件产物缺少有效路径。",
        "artifact.error.invalidUrl": "只支持 http 或 https 链接。",
        "artifact.error.unsupported": "这类产物不能在侧栏中打开。",
        "artifact.error.openFailed": "无法打开这个产物，请稍后重试。",
      },
      en: {
        "panel.empty": "No work items to show yet.",
        "failed.label": "Failure reason: {reason}",
        "count.review": "{count} awaiting review",
        "count.rejected": "{count} returned",
        "count.blocked": "{count} blocked",
        "count.failed": "{count} failed",
        "count.working": "{count} in progress",
        "count.legacy": "{count} legacy not verifiable",
        "count.accepted": "{count} accepted",
        "group.legacy": "Legacy records · not verifiable",
        "group.accepted": "Accepted records",
        "row.review": "Awaiting human review",
        "row.rejected": "Returned",
        "row.blocked": "Blocked",
        "row.failed": "Failed",
        "row.working": "In progress",
        "row.legacy": "Not verifiable",
        "row.accepted": "Accepted",
        "row.stale": "Re-review",
        "detail.selfLabel": "Executor self-report · not independently verified",
        "review.eyebrow": "Human review",
        "review.start": "Review this item",
        "review.restart": "Review again",
        "review.accept": "Accept",
        "review.reject": "Return for changes",
        "review.submitting": "Submitting…",
        "review.awaiting": "Awaiting human review",
        "review.ready": "Compare the executor self-report with the host-observed evidence, then decide.",
        "review.staleTitle": "Acceptance is stale — re-review needed",
        "review.rejectedTitle": "Returned for changes",
        "review.rejectedHelp": "After changes, review again; the next verdict binds the current revision.",
        "review.notReadyTitle": "Not ready for review",
        "review.notReadyHelp": "Only a completed work item can be reviewed.",
        "review.failed": "Submission failed: {error}",
        "legacy.blocked": "Legacy records cannot be accepted",
        "legacy.note": "This legacy record has no host-verifiable evidence snapshot. It is read-only and cannot receive a human acceptance.",
        "resize.label": "Resize the work-item panel",
        "resize.hint": "Drag up or down to resize. Arrow keys step the height, Home/End jump to the limits, and a double-click restores auto height.",
        "panel.collapse": "Collapse the work-item panel",
        "panel.collapseHint": "Collapse to one line, keeping its bottom edge in place",
        "panel.expand": "Expand the work-item panel",
        "panel.expandHint": "Restore the full work-item panel",
        "audit.toggle": "Audit details",
        "audit.revision": "Current revision",
        "audit.session": "Session",
        "audit.updated": "Updated",
        "audit.verification": "Acceptance state",
        "audit.acceptance": "Human acceptance",
        "audit.command": "Host command",
        "count.cancelled": "{count} ended",
        "row.cancelled": "Manually ended",
        "cancelled.label": "End reason: {reason}",
        "end.eyebrow": "Human action",
        "end.button": "End task",
        "end.ending": "Ending…",
        "end.defaultReason": "Ended manually by the user",
        "end.title": "End this task",
        "end.help": "Writes cancelled directly. It is not recorded as done and does not create a review.",
        "end.endedTitle": "Task ended manually",
        "end.endedHelp": "Terminal cancelled is saved. It is not counted as done and needs no acceptance; expand to see the retained progress.",
        "end.recorded": "Task ended manually.",
        "end.failed": "End failed: {error}",
        "end.noHost": "This host does not provide manual end.",
        "accept.localBy": "local user",
        "artifact.opened": "Opened {name}",
        "artifact.preview": "Preview",
        "artifact.open": "Open",
        "artifact.error.noCwd": "The file artifact has no workspace directory to resolve.",
        "artifact.error.noSession": "The session is missing, so the file artifact cannot be resolved.",
        "artifact.error.invalidPath": "The file artifact has no valid path.",
        "artifact.error.invalidUrl": "Only http(s) links can be opened.",
        "artifact.error.unsupported": "This artifact kind cannot be opened from the sidebar.",
        "artifact.error.openFailed": "The artifact could not be opened. Try again.",
      },
    };
    Object.keys(EXTRA_MESSAGES).forEach((locale) => {
      Object.assign(MESSAGES[locale], EXTRA_MESSAGES[locale]);
    });

    const STYLE_TEXT = ".sam-panel, .sam-panel *, .sam-panel *::before, .sam-panel *::after { box-sizing: border-box; }\n\n    /* ------------ the prototype: SAM workitems ------------- */\n\n.sam-panel {\n      font-family: -apple-system, BlinkMacSystemFont, \"SF Pro Text\", \"PingFang SC\", \"Hiragino Sans GB\", \"Microsoft YaHei\", sans-serif;\n      font-size: 14px;\n      line-height: 1.45;\n      color: var(--sam-ink);\n      text-align: left;\n      width: 100%;\n      max-width: none;\n      margin-inline: auto;\n      height: var(--sam-panel-height, auto);\n      max-height: var(--sam-panel-cap, calc(100dvh - 300px));\n      /* A host flex column (hero phase) must never squeeze the bar below its\n         own height; scrolling belongs to the scroller, not to this item. */\n      flex: 0 0 auto;\n      display: flex;\n      flex-direction: column;\n      overflow: hidden;\n      border: 1px solid var(--sam-border);\n      border-radius: 15px;\n      background: var(--sam-bg);\n      box-shadow: 0 12px 36px var(--sam-shadow), 0 1px 0 var(--sam-highlight) inset;\n      color-scheme: light;\n      /* Every dock color resolves through this palette; dark overrides only these tokens. */\n      --sam-bg: #fffdf6;\n      --sam-surface: #f8f2e5;\n      --sam-surface-soft: #f8f3e8;\n      --sam-archive-bg: #f8f3e8;\n      --sam-head-start: #fbf6e9;\n      --sam-head-mid: #f8f1e3;\n      --sam-head-end: #f8f0e0;\n      --sam-input-bg: #fffdf7;\n      --sam-file-bg: #fdf9ed;\n      --sam-hover: #f9f4e8;\n      --sam-hover-strong: #efe6d4;\n      --sam-highlight: #fff;\n      --sam-border: #c6b9a3;\n      --sam-border-soft: #e2d9c8;\n      --sam-border-strong: #ddcfb9;\n      --sam-input-border: #c7b79e;\n      --sam-button-border: #c4b59e;\n      --sam-file-border: #cbbda7;\n      --sam-scroll-thumb: #cbbfa9;\n      --sam-grip: #d8cbb6;\n      --sam-grip-hover: #aa7d50;\n      --sam-dot: #bcb09c;\n      --sam-ink: #2b2721;\n      --sam-ink-strong: #2e2921;\n      --sam-input-ink: #27231d;\n      --sam-body: #3f382d;\n      --sam-body-2: #51493c;\n      --sam-label: #7b705f;\n      --sam-label-strong: #5e5242;\n      --sam-muted: #706658;\n      --sam-muted-2: #807563;\n      --sam-note: #7e7362;\n      --sam-note-strong: #736756;\n      --sam-faint: #99907e;\n      --sam-placeholder: #938774;\n      --sam-empty: #8a7e6d;\n      --sam-ghost: #786c5a;\n      --sam-hint: #8a7f6e;\n      --sam-icon-muted: #948875;\n      --sam-file-ink: #6e604c;\n      --sam-accent: #a8482e;\n      --sam-accent-bright: #a84a31;\n      --sam-eyebrow: #a0452d;\n      --sam-link: #8c4d37;\n      --sam-review: #a4452d;\n      --sam-danger: #9b3e33;\n      --sam-rejected: #8e4941;\n      --sam-working: #65614f;\n      --sam-success: #4a6353;\n      --sam-success-strong: #3d6853;\n      --sam-success-mark: #558167;\n      --sam-tick: #4d7760;\n      --sam-result-strong: #37644f;\n      --sam-focus: #1d61d0;\n      --sam-primary: #2e2922;\n      --sam-on-primary: #fffaf0;\n      --sam-primary-hover: #433a2f;\n      --sam-accept: #315542;\n      --sam-on-accept: #f7faf2;\n      --sam-accept-hover: #3d6752;\n      --sam-button-ink: #635644;\n      --sam-ok-border: #c9d6c5;\n      --sam-ok-bg: #eef4ec;\n      --sam-ok-ink: #315542;\n      --sam-err-border: #ddc0b5;\n      --sam-err-bg: #f8ebe5;\n      --sam-err-ink: #8e3d31;\n      --sam-shadow: rgba(72, 49, 17, .105);\n      --sam-collapsed-shadow: 0 16px 34px rgba(72, 49, 17, .18), 0 1px 0 var(--sam-highlight) inset;\n      --sam-collapsed-height: 42px;\n\n    }\n\n    body[data-ds-dark-theme] .sam-panel {\n      color-scheme: dark;\n      --sam-bg: #221e1a;\n      --sam-surface: #2b261f;\n      --sam-surface-soft: #26221d;\n      --sam-archive-bg: #27221d;\n      --sam-head-start: #2e2821;\n      --sam-head-mid: #2a251f;\n      --sam-head-end: #29241e;\n      --sam-input-bg: #1b1815;\n      --sam-file-bg: #2c2721;\n      --sam-hover: #312b23;\n      --sam-hover-strong: #3c3429;\n      --sam-highlight: #3a3128;\n      --sam-border: #574c3f;\n      --sam-border-soft: #3b342c;\n      --sam-border-strong: #4c4236;\n      --sam-input-border: #554b3e;\n      --sam-button-border: #51463a;\n      --sam-file-border: #4f463a;\n      --sam-scroll-thumb: #5a4e3e;\n      --sam-grip: #574c3d;\n      --sam-grip-hover: #d4a26d;\n      --sam-dot: #706352;\n      --sam-ink: #f0e9dc;\n      --sam-ink-strong: #f5eee1;\n      --sam-input-ink: #f0e9dc;\n      --sam-body: #ddd3c2;\n      --sam-body-2: #c9bda9;\n      --sam-label: #c2b4a0;\n      --sam-label-strong: #d4c7b2;\n      --sam-muted: #b8ab98;\n      --sam-muted-2: #b2a590;\n      --sam-note: #b6a995;\n      --sam-note-strong: #bfb19c;\n      --sam-faint: #a69984;\n      --sam-placeholder: #9d907c;\n      --sam-empty: #a79a86;\n      --sam-ghost: #b5a893;\n      --sam-hint: #a99c88;\n      --sam-icon-muted: #a99c89;\n      --sam-file-ink: #c3b59f;\n      --sam-accent: #f09c77;\n      --sam-accent-bright: #f2a27d;\n      --sam-eyebrow: #f1a07b;\n      --sam-link: #eaa486;\n      --sam-review: #f3a17e;\n      --sam-danger: #f29e92;\n      --sam-rejected: #eaa69c;\n      --sam-working: #cdc6ad;\n      --sam-success: #a0cdb6;\n      --sam-success-strong: #86c9a5;\n      --sam-success-mark: #88c8a4;\n      --sam-tick: #8bcaa7;\n      --sam-result-strong: #93d1b3;\n      --sam-focus: #7db2ff;\n      --sam-primary: #ede4d6;\n      --sam-on-primary: #241f19;\n      --sam-primary-hover: #f8f1e4;\n      --sam-accept: #2c6a4e;\n      --sam-on-accept: #f7fbf7;\n      --sam-accept-hover: #347a5b;\n      --sam-button-ink: #d6c9b6;\n      --sam-ok-border: #405a4a;\n      --sam-ok-bg: #22322a;\n      --sam-ok-ink: #a6d8be;\n      --sam-err-border: #5e3e35;\n      --sam-err-bg: #38241f;\n      --sam-err-ink: #f2a89b;\n      --sam-shadow: rgba(0, 0, 0, .38);\n      --sam-collapsed-shadow: 0 18px 38px rgba(0, 0, 0, .55), 0 1px 0 var(--sam-highlight) inset;\n      --sam-collapsed-height: 42px;\n    }\n\n\n.sam-panel .sam-resizer {\n      flex: 0 0 12px;\n      height: 12px;\n      position: relative;\n      cursor: ns-resize;\n      touch-action: none;\n      user-select: none;\n    }\n\n.sam-panel .sam-resizer::before {\n      content: \"\";\n      position: absolute;\n      left: 50%;\n      top: 50%;\n      width: 36px;\n      height: 3px;\n      margin: -1.5px 0 0 -18px;\n      border-radius: 999px;\n      background: var(--sam-grip);\n      transition: background-color 150ms ease, width 150ms ease;\n    }\n\n.sam-panel .sam-resizer:hover::before,\n.sam-panel.is-resizing .sam-resizer::before {\n      width: 48px;\n      background: var(--sam-grip-hover);\n    }\n\n.sam-panel .sam-resizer:focus-visible {\n      outline: 2px solid var(--sam-focus);\n      outline-offset: -2px;\n      border-radius: 6px;\n    }\n\n.sam-panel.is-resizing { cursor: ns-resize; user-select: none; }\n\n.sam-panel .sam-head {\n      flex: 0 0 auto;\n      min-height: 43px;\n      display: flex;\n      align-items: center;\n      gap: 12px;\n      padding: 7px 15px 7px 16px;\n      border-bottom: 1px solid var(--sam-border-soft);\n      background: linear-gradient(100deg, var(--sam-head-start), var(--sam-head-mid) 58%, var(--sam-head-end));\n    }\n\n.sam-panel .sam-title {\n      display: inline-flex;\n      align-items: center;\n      gap: 8px;\n      white-space: nowrap;\n      font-size: 14px;\n      font-weight: 700;\n      letter-spacing: .01em;\n      color: var(--sam-ink-strong);\n    }\n\n.sam-panel .sam-icon {\n      width: 16px;\n      height: 16px;\n      color: var(--sam-accent);\n    }\n\n.sam-panel .sam-title .scope {\n      color: var(--sam-hint);\n      font-size: 11.5px;\n      font-weight: 400;\n      letter-spacing: 0;\n    }\n\n.sam-panel .sam-counts {\n      margin-left: auto;\n      display: flex;\n      align-items: center;\n      gap: 4px 15px;\n      flex-wrap: wrap;\n      justify-content: flex-end;\n      color: var(--sam-muted);\n      font-size: 12px;\n      white-space: nowrap;\n    }\n\n.sam-panel .sam-count {\n      display: inline-flex;\n      align-items: center;\n      gap: 5px;\n    }\n\n.sam-panel .sam-count::before {\n      content: \"\";\n      width: 5px;\n      height: 5px;\n      border-radius: 50%;\n      background: currentColor;\n      opacity: .9;\n    }\n\n.sam-panel .sam-count.review { color: var(--sam-review); }\n.sam-panel .sam-count.blocked { color: var(--sam-danger); }\n.sam-panel .sam-count.working { color: var(--sam-working); }\n.sam-panel .sam-count.rejected { color: var(--sam-rejected); }\n\n.sam-panel .workitem + .workitem { border-top: 1px solid var(--sam-border-soft); }\n\n.sam-panel .sam-body {\n      flex: 1 1 auto;\n      min-height: 0;\n      overflow-y: auto;\n      overscroll-behavior: contain;\n      scrollbar-width: thin;\n      scrollbar-color: var(--sam-scroll-thumb) transparent;\n    }\n\n.sam-panel .sam-list {\n      min-height: 0;\n    }\n\n.sam-panel .workitem-head {\n      width: 100%;\n      display: grid;\n      grid-template-columns: 19px minmax(0, 1fr) auto 14px;\n      align-items: center;\n      column-gap: 11px;\n      min-height: 54px;\n      padding: 9px 15px 9px 16px;\n      border: 0;\n      background: transparent;\n      color: inherit;\n      text-align: left;\n      cursor: pointer;\n    }\n\n.sam-panel .workitem-head:hover { background: var(--sam-hover); }\n.sam-panel .workitem-head[aria-expanded=\"true\"] { background: var(--sam-surface); }\n.sam-panel .workitem-head:focus-visible { outline-offset: -3px; border-radius: 6px; }\n\n.sam-panel .workitem-head.is-compact {\n      height: 34px;\n      min-height: 34px;\n      padding-top: 5px;\n      padding-bottom: 5px;\n    }\n\n.sam-panel .workitem-head.is-compact .row-copy { gap: 0; }\n\n.sam-panel .status-mark {\n      width: 19px;\n      height: 19px;\n      display: block;\n    }\n\n.sam-panel .status-mark svg { display: block; width: 19px; height: 19px; transform-origin: 50% 50%; }\n.sam-panel .status-working .status-mark svg { animation: sam-status-spin 1.6s linear infinite; }\n\n.sam-panel .row-copy {\n      min-width: 0;\n      display: flex;\n      flex-direction: column;\n      gap: 2px;\n    }\n\n.sam-panel .row-title {\n      overflow: hidden;\n      text-overflow: ellipsis;\n      white-space: nowrap;\n      color: var(--sam-ink);\n      font-size: 14.5px;\n      font-weight: 650;\n      line-height: 1.35;\n      letter-spacing: .002em;\n    }\n\n.sam-panel .row-note {\n      overflow: hidden;\n      text-overflow: ellipsis;\n      white-space: nowrap;\n      color: var(--sam-muted-2);\n      font-size: 12.5px;\n      line-height: 1.35;\n    }\n\n.sam-panel .row-status {\n      white-space: nowrap;\n      font-size: 12.5px;\n      font-weight: 600;\n      letter-spacing: .01em;\n    }\n\n.sam-panel .status-review .row-status { color: var(--sam-review); }\n.sam-panel .status-blocked .row-status { color: var(--sam-danger); }\n.sam-panel .status-working .row-status { color: var(--sam-working); }\n.sam-panel .status-rejected .row-status { color: var(--sam-rejected); }\n.sam-panel .status-accepted .row-status { color: var(--sam-success-strong); }\n\n.sam-panel .chevron {\n      width: 14px;\n      height: 14px;\n      color: var(--sam-icon-muted);\n      transition: transform 170ms ease;\n    }\n\n.sam-panel .workitem-head[aria-expanded=\"true\"] .chevron { transform: rotate(180deg); }\n\n.sam-panel .detail {\n      padding: 1px 16px 12px 46px;\n      background: var(--sam-surface);\n    }\n\n.sam-panel .detail-grid {\n      display: grid;\n      grid-template-columns: minmax(0, 1fr) 212px;\n      gap: 25px;\n      align-items: start;\n    }\n\n.sam-panel .summary-copy {\n      max-width: 66ch;\n      margin: 0 0 14px;\n      color: var(--sam-body);\n      font-size: 14px;\n      line-height: 1.65;\n    }\n\n.sam-panel .detail-section + .detail-section { margin-top: 14px; } .sam-panel .section-head { display: flex; align-items: center; justify-content: space-between; gap: 6px 10px; flex-wrap: wrap; margin-bottom: 6px; } .sam-panel .section-head .section-label { margin: 0; } .sam-panel .evidence-badge { display: inline-flex; align-items: center; padding: 1px 8px; border: 1px solid transparent; border-radius: 999px; font-size: 10.5px; font-weight: 600; line-height: 1.6; letter-spacing: .01em; white-space: nowrap; } .sam-panel .evidence-badge.is-checked { color: var(--sam-ok-ink); background: var(--sam-ok-bg); border-color: var(--sam-ok-border); } .sam-panel .evidence-badge.is-empty { color: var(--sam-note-strong); background: var(--sam-archive-bg); border-color: var(--sam-border); } .sam-panel .evidence-list { display: grid; gap: 5px; margin: 0; padding: 0; list-style: none; } .sam-panel .evidence-row { display: flex; flex-wrap: wrap; align-items: baseline; gap: 3px 7px; padding: 5px 8px; border: 1px solid var(--sam-border-soft); border-radius: 6px; background: var(--sam-surface-soft); font-size: 11.5px; line-height: 1.5; } .sam-panel .evidence-kind { flex: 0 0 auto; padding: 0 5px; border-radius: 4px; background: var(--sam-file-bg); color: var(--sam-file-ink); font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 10px; } .sam-panel .evidence-ref { flex: 1 1 160px; min-width: 0; color: var(--sam-body); overflow-wrap: anywhere; } .sam-panel .evidence-fact { flex: 0 0 auto; color: var(--sam-muted); font-size: 10.5px; } .sam-panel .evidence-note, .sam-panel .evidence-meta { margin: 5px 0 0; color: var(--sam-faint); font-size: 10.5px; line-height: 1.5; }\n\n.sam-panel .section-label {\n      display: flex;\n      align-items: center;\n      gap: 6px;\n      margin: 0 0 6px;\n      color: var(--sam-label);\n      font-size: 12px;\n      font-weight: 650;\n      letter-spacing: .04em;\n    }\n\n.sam-panel .section-label .number {\n      color: var(--sam-faint);\n      font-family: \"SFMono-Regular\", \"SF Mono\", ui-monospace, Menlo, Consolas, monospace;\n      font-size: 11px;\n      font-weight: 400;\n      letter-spacing: 0;\n    }\n\n.sam-panel .timeline {\n      margin: 0;\n      padding: 0;\n      list-style: none;\n      display: flex;\n      flex-direction: column;\n      gap: 5px;\n    }\n\n.sam-panel .timeline li {\n      display: grid;\n      grid-template-columns: 6px 42px minmax(0, 1fr);\n      align-items: baseline;\n      gap: 8px;\n      color: var(--sam-body-2);\n      font-size: 13px;\n      line-height: 1.55;\n    }\n\n.sam-panel .timeline li::before {\n      content: \"\";\n      width: 5px;\n      height: 5px;\n      border-radius: 50%;\n      background: var(--sam-dot);\n    }\n\n.sam-panel .timeline li:first-child::before { background: var(--sam-accent-bright); }\n.sam-panel .timeline time { color: var(--sam-muted-2); font-family: \"SFMono-Regular\", \"SF Mono\", ui-monospace, Menlo, Consolas, monospace; font-size: 11.5px; }\n\n.sam-panel .checks {\n      display: flex;\n      flex-wrap: wrap;\n      gap: 4px 14px;\n      margin: 8px 0 0;\n      padding: 0;\n      list-style: none;\n      color: var(--sam-success);\n      font-size: 12px;\n    }\n\n.sam-panel .checks li::before { content: \"✓\"; margin-right: 4px; color: var(--sam-success-mark); }\n\n.sam-panel .limitation {\n      margin: 7px 0 0;\n      color: var(--sam-note);\n      font-size: 12px;\n      line-height: 1.5;\n    }\n\n.sam-panel .artifacts {\n      display: flex;\n      flex-direction: column;\n      gap: 1px;\n      margin: 0 -8px;\n    }\n\n.sam-panel .artifact {\n      display: flex;\n      align-items: center;\n      gap: 10px;\n      width: 100%;\n      padding: 6px 8px;\n      border: 0;\n      border-radius: 8px;\n      background: transparent;\n      text-align: left;\n      cursor: pointer;\n    }\n\n.sam-panel .artifact:hover { background: var(--sam-hover-strong); }\n\n.sam-panel .file-icon {\n      width: 28px;\n      height: 28px;\n      flex: 0 0 28px;\n      display: grid;\n      place-items: center;\n      border: 1px solid var(--sam-file-border);\n      border-radius: 7px;\n      background: var(--sam-file-bg);\n      color: var(--sam-file-ink);\n      font-family: \"SFMono-Regular\", \"SF Mono\", ui-monospace, Menlo, Consolas, monospace;\n      font-size: 8.5px;\n      letter-spacing: -.02em;\n    }\n\n.sam-panel .artifact-copy { min-width: 0; flex: 1; display: flex; flex-direction: column; gap: 1px; }\n.sam-panel .artifact-name { color: var(--sam-ink); font-size: 13.5px; font-weight: 550; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }\n.sam-panel .artifact-meta { color: var(--sam-muted-2); font-size: 11.5px; }\n.sam-panel .artifact-open { color: var(--sam-link); font-size: 11.5px; white-space: nowrap; }\n.sam-panel .artifact-open::after { content: \" ↗\"; }\n\n.sam-panel .empty {\n      padding: 7px 0 1px;\n      color: var(--sam-empty);\n      font-size: 12.5px;\n    }\n\n.sam-panel .decision {\n      min-height: 134px;\n      padding: 1px 0 0 22px;\n      border-left: 1px solid var(--sam-border-strong);\n    }\n\n.sam-panel .eyebrow {\n      margin: 0 0 5px;\n      color: var(--sam-eyebrow);\n      font-size: 11.5px;\n      font-weight: 650;\n      letter-spacing: .06em;\n    }\n\n.sam-panel .decision h3 {\n      margin: 0 0 5px;\n      color: var(--sam-ink-strong);\n      font-size: 14px;\n      font-weight: 650;\n      line-height: 1.45;\n    }\n\n.sam-panel .decision p:not(.eyebrow) {\n      margin: 0 0 12px;\n      color: var(--sam-note-strong);\n      font-size: 12.5px;\n      line-height: 1.55;\n    }\n\n.sam-panel .decision .primary {\n      min-height: 34px;\n      width: 100%;\n      padding: 0 12px;\n      border: 1px solid var(--sam-primary);\n      border-radius: 8px;\n      background: var(--sam-primary);\n      color: var(--sam-on-primary);\n      font-size: 13px;\n      font-weight: 600;\n      cursor: pointer;\n    }\n\n.sam-panel .decision .primary:hover { background: var(--sam-primary-hover); }\n\n.sam-panel .review-form { margin-top: 1px; }\n\n.sam-panel .review-form label {\n      display: block;\n      margin: 0 0 5px;\n      color: var(--sam-label-strong);\n      font-size: 12px;\n      font-weight: 600;\n    }\n\n.sam-panel .review-form label .optional { margin-left: 4px; color: var(--sam-hint); font-weight: 500; }\n\n.sam-panel .review-form textarea {\n      width: 100%;\n      min-height: 72px;\n      resize: vertical;\n      padding: 8px 9px;\n      border: 1px solid var(--sam-input-border);\n      border-radius: 8px;\n      background: var(--sam-input-bg);\n      color: var(--sam-input-ink);\n      font-size: 13px;\n      line-height: 1.55;\n    }\n\n.sam-panel .review-form textarea::placeholder { color: var(--sam-placeholder); }\n\n.sam-panel .form-hint { margin: 5px 0 8px; color: var(--sam-hint); font-size: 11.5px; line-height: 1.45; }\n\n.sam-panel .form-actions { display: flex; align-items: center; gap: 6px; }\n\n.sam-panel .btn-accept, .sam-panel .btn-reject, .sam-panel .btn-ghost {\n      min-height: 32px;\n      padding: 0 10px;\n      border-radius: 7px;\n      font-size: 12px;\n      cursor: pointer;\n    }\n\n.sam-panel .btn-accept { flex: 1; border: 1px solid var(--sam-accept); background: var(--sam-accept); color: var(--sam-on-accept); font-weight: 600; }\n.sam-panel .btn-accept:hover { background: var(--sam-accept-hover); }\n.sam-panel .btn-reject { border: 1px solid var(--sam-button-border); background: transparent; color: var(--sam-button-ink); }\n.sam-panel .btn-reject:hover { background: var(--sam-hover-strong); }\n.sam-panel .btn-ghost { border: 0; background: transparent; color: var(--sam-ghost); padding: 0 4px; }\n\n.sam-panel .decision-result {\n      display: flex;\n      align-items: flex-start;\n      gap: 9px;\n      padding-top: 2px;\n    }\n\n.sam-panel .decision-result .result-mark {\n      width: 23px;\n      height: 23px;\n      flex: 0 0 23px;\n      display: grid;\n      place-items: center;\n      border: 1px solid currentColor;\n      border-radius: 50%;\n      font-size: 13px;\n      line-height: 1;\n    }\n\n.sam-panel .decision-result.accepted { color: var(--sam-result-strong); }\n.sam-panel .decision-result.rejected { color: var(--sam-danger); }\n.sam-panel .decision-result strong { display: block; margin: 1px 0 4px; font-size: 13.5px; font-weight: 650; }\n.sam-panel .decision-result p { margin: 0 0 8px !important; color: var(--sam-note-strong) !important; font-size: 12.5px !important; }\n\n.sam-panel .audit {\n      margin-top: 13px;\n      border-top: 1px solid var(--sam-border-soft);\n      color: var(--sam-muted-2);\n      font-size: 11.5px;\n    }\n\n.sam-panel .audit > summary {\n      width: fit-content;\n      padding: 10px 3px 1px 0;\n      cursor: pointer;\n      list-style: none;\n      color: var(--sam-muted-2);\n      font-size: 11.5px;\n      user-select: none;\n    }\n\n.sam-panel .audit > summary::-webkit-details-marker { display: none; }\n.sam-panel .audit > summary::before { content: \"＋\"; display: inline-block; width: 17px; color: var(--sam-faint); }\n.sam-panel .audit[open] > summary::before { content: \"－\"; }\n.sam-panel .audit-body {\n      display: grid;\n      grid-template-columns: repeat(4, minmax(0, 1fr));\n      gap: 8px 20px;\n      padding: 9px 0 2px;\n      line-height: 1.45;\n    }\n\n.sam-panel .audit-body dt { margin: 0; color: var(--sam-faint); font-size: 10.5px; }\n.sam-panel .audit-body dd { margin: 1px 0 0; color: var(--sam-body-2); font-family: \"SFMono-Regular\", \"SF Mono\", ui-monospace, Menlo, Consolas, monospace; font-size: 11px; overflow-wrap: anywhere; }\n\n.sam-panel .archive {\n      flex: 0 0 auto;\n      border-top: 1px solid var(--sam-border-soft);\n      background: var(--sam-archive-bg);\n    }\n\n.sam-panel .archive > summary {\n      display: flex;\n      align-items: center;\n      width: 100%;\n      padding: 10px 16px;\n      cursor: pointer;\n      list-style: none;\n      color: var(--sam-muted-2);\n      font-size: 12px;\n      user-select: none;\n    }\n\n.sam-panel .archive > summary::-webkit-details-marker { display: none; }\n.sam-panel .archive > summary::before { content: \"›\"; margin-right: 7px; font-size: 15px; line-height: 1; transform: translateY(-1px); }\n.sam-panel .archive[open] > summary::before { transform: rotate(90deg) translateX(1px); }\n.sam-panel .archive-count { margin-left: 4px; color: var(--sam-faint); }\n\n.sam-panel .archived-list { padding: 0 16px 9px; }\n\n.sam-panel .archived-row {\n      display: flex;\n      align-items: flex-start;\n      gap: 8px;\n      padding: 6px 0;\n      color: var(--sam-note);\n      font-size: 12.5px;\n      line-height: 1.4;\n    }\n\n.sam-panel .archived-row + .archived-row { border-top: 1px solid var(--sam-border-soft); }\n.sam-panel .archived-row .tick { color: var(--sam-tick); font-family: \"SFMono-Regular\", \"SF Mono\", ui-monospace, Menlo, Consolas, monospace; font-size: 13px; line-height: 1.15; }\n.sam-panel .archived-row small { display: block; color: var(--sam-icon-muted); font-size: 11px; line-height: 1.45; }\n.sam-panel .archived-empty { padding: 2px 0 6px; color: var(--sam-faint); font-size: 12px; }\n\n    .sam-panel .detail { animation: sam-detail-in 180ms ease-out; }\n\n    .sam-panel .sam-feedback {\n      flex: 0 0 auto;\n      margin: 7px 16px 0;\n      padding: 7px 10px;\n      border: 1px solid var(--sam-ok-border);\n      border-radius: 8px;\n      background: var(--sam-ok-bg);\n      color: var(--sam-ok-ink);\n      font-size: 12px;\n      line-height: 1.45;\n      overflow-wrap: anywhere;\n    }\n    .sam-panel .sam-feedback.error { border-color: var(--sam-err-border); background: var(--sam-err-bg); color: var(--sam-err-ink); }\n    .sam-panel .review-bound { margin: 6px 0 0 !important; color: var(--sam-hint) !important; font-size: 11px !important; }\n    .sam-panel .checks li.is-fail { color: var(--sam-danger); }\n    .sam-panel .checks li.is-fail::before { content: \"×\"; color: var(--sam-danger); }\n    .sam-panel .row-note.is-stale { color: var(--sam-danger); }\n    .sam-panel .sam-count.failed { color: var(--sam-danger); }\n    .sam-panel .sam-count.legacy { color: var(--sam-hint); }\n    .sam-panel .sam-count.accepted { color: var(--sam-success-strong); }\n    .sam-panel .status-failed .row-status { color: var(--sam-danger); }\n    .sam-panel .status-cancelled .row-status { color: var(--sam-muted-2); }\n    .sam-panel .status-cancelled .status-mark { color: var(--sam-muted-2); }\n    .sam-panel .sam-count.cancelled { color: var(--sam-muted-2); }\n    .sam-panel .btn-end { width: 100%; min-height: 34px; }\n    .sam-panel .status-legacy .row-status { color: var(--sam-hint); }\n    .sam-panel .archived-row .archived-copy { min-width: 0; flex: 1; }\n    .sam-panel .archived-row .archived-title { display: block; }\n    .sam-panel .artifact:disabled { opacity: .55; cursor: default; }\n    .sam-panel button:focus-visible { outline: 2px solid var(--sam-focus); outline-offset: 2px; }\n    .sam-panel .sam-feedback:focus { outline: none; }\n    .sam-panel .empty { margin: 0; }\n\n        @keyframes sam-detail-in {\n      from { opacity: 0; transform: translateY(-4px); }\n      to { opacity: 1; transform: translateY(0); }\n    }\n\n\n\n    @keyframes sam-status-spin {\n      to { transform: rotate(360deg); }\n    }\n\n\n\n    /* ------------ one-line surface; keeps the expanded bottom edge instead of covering the composer ------------ */\n    .sam-panel .sam-collapse {\n      flex: 0 0 28px;\n      width: 28px;\n      height: 28px;\n      display: inline-flex;\n      align-items: center;\n      justify-content: center;\n      padding: 0;\n      border: 1px solid transparent;\n      border-radius: 8px;\n      background: transparent;\n      color: var(--sam-icon-muted);\n      cursor: pointer;\n      transition: background-color 150ms ease, border-color 150ms ease, color 150ms ease;\n    }\n\n    .sam-panel .sam-collapse:hover {\n      border-color: var(--sam-border-soft);\n      background: var(--sam-hover-strong);\n      color: var(--sam-ink);\n    }\n\n    .sam-panel .sam-collapse:active { transform: translateY(1px); }\n    .sam-panel .sam-collapse svg { display: block; width: 16px; height: 16px; }\n\n    .sam-panel .sam-title-copy {\n      min-width: 0;\n      overflow: hidden;\n      text-overflow: ellipsis;\n      white-space: nowrap;\n    }\n\n    .sam-panel.is-collapsed {\n      height: var(--sam-collapsed-height) !important;\n      max-height: var(--sam-collapsed-height) !important;\n      /* No negative offset: the bottom-anchored composer seat absorbs the missing height as extra space above it, so the header moves down while the bottom edge stays exactly where the expanded panel's bottom edge was. */\n      margin-bottom: 0;\n      border-radius: 14px;\n      position: relative;\n      z-index: 5;\n      box-shadow: var(--sam-collapsed-shadow);\n    }\n\n    .sam-panel.is-collapsed .sam-resizer,\n    .sam-panel.is-collapsed .sam-body,\n    .sam-panel.is-collapsed .sam-feedback { display: none; }\n\n    .sam-panel.is-collapsed .sam-head {\n      height: 100%;\n      min-height: 0;\n      flex-wrap: nowrap;\n      align-items: center;\n      gap: 8px;\n      padding: 6px 8px 6px 14px;\n      border-bottom: 0;\n    }\n\n    .sam-panel.is-collapsed .sam-title {\n      order: 1;\n      flex: 1 1 auto;\n      min-width: 0;\n      gap: 7px;\n    }\n\n    .sam-panel.is-collapsed .sam-title .scope { display: none; }\n\n    .sam-panel.is-collapsed .sam-counts {\n      order: 2;\n      flex: 0 1 auto;\n      min-width: 0;\n      width: auto;\n      margin-left: 0;\n      flex-wrap: nowrap;\n      justify-content: flex-end;\n      gap: 4px 12px;\n      overflow: hidden;\n      font-size: 11.5px;\n    }\n\n    .sam-panel.is-collapsed .sam-collapse {\n      order: 3;\n      margin-left: 0;\n    }\n\n    @media (max-width: 760px) {\n      .sam-panel { max-height: var(--sam-panel-cap, none); }\n      .sam-panel .sam-head { align-items: center; flex-wrap: wrap; gap: 5px 8px; padding: 8px 12px; }\n      .sam-panel .sam-collapse { order: 2; margin-left: auto; }\n      .sam-panel .sam-counts { order: 3; margin-left: 0; width: 100%; justify-content: flex-start; gap: 4px 12px; font-size: 11.5px; }\n      .sam-panel .workitem-head { padding-left: 12px; padding-right: 11px; grid-template-columns: 19px minmax(0, 1fr) auto 12px; column-gap: 8px; min-height: 56px; }\n      .sam-panel .row-title { font-size: 14px; }\n      .sam-panel .row-note { font-size: 12px; }\n      .sam-panel .row-status { font-size: 11.5px; }\n      .sam-panel .detail { padding: 0 12px 12px 39px; }\n      .sam-panel .detail-grid { grid-template-columns: minmax(0, 1fr); gap: 12px; }\n      .sam-panel .decision { min-height: 0; padding: 12px 0 0; border-left: 0; border-top: 1px solid var(--sam-border-strong); }\n      .sam-panel .audit-body { grid-template-columns: repeat(2, minmax(0, 1fr)); }\n      .sam-panel .archive > summary { padding-left: 12px; padding-right: 12px; }\n      .sam-panel .archived-list { padding-left: 12px; padding-right: 12px; }\n      .sam-panel .sam-feedback { margin-left: 12px; margin-right: 12px; }\n    }\n\n    @media (max-width: 620px) {\n      .sam-panel.is-collapsed .sam-counts { display: none; }\n      .sam-panel.is-collapsed .sam-head { padding-left: 12px; }\n    }\n\n    @media (prefers-reduced-motion: reduce) {\n      .sam-panel .status-working .status-mark svg { animation: none !important; }\n      .sam-panel *, .sam-panel *::before, .sam-panel *::after {\n        scroll-behavior: auto !important;\n        transition-duration: .01ms !important;\n        animation-duration: .01ms !important;\n        animation-iteration-count: 1 !important;\n      }\n    }\n";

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
      "stale-acceptance",
    ];

    function interpolate(template, vars) {
      return String(template).replace(/\{(\w+)\}/g, (_, name) => (
        vars && vars[name] !== undefined && vars[name] !== null ? String(vars[name]) : "{" + name + "}"
      ));
    }

    function fallbackTranslator(key, vars) {
      const template = MESSAGES.zh[key];
      return interpolate(typeof template === "string" ? template : key, vars);
    }

    function asTranslator(t) {
      return typeof t === "function" ? t : fallbackTranslator;
    }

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

    function sortedWorkitems(state) {
      if (!state || !Array.isArray(state.items)) return [];
      return state.items.slice().sort((left, right) => {
        const leftAt = Date.parse(left && left.updatedAt ? left.updatedAt : "") || 0;
        const rightAt = Date.parse(right && right.updatedAt ? right.updatedAt : "") || 0;
        if (rightAt !== leftAt) return rightAt - leftAt;
        return String(right && right.id ? right.id : "").localeCompare(String(left && left.id ? left.id : ""));
      });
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
        if (decision && decision.revision === item.revision) {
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
          if (!review || typeof review !== "object") throw new TypeError("An acceptance review is required.");
          const id = typeof review.id === "string" ? review.id.trim() : "";
          if (!id || /\s/.test(id)) throw new TypeError("Work item id must be non-empty and contain no whitespace.");
          if (review.verdict !== "accepted" && review.verdict !== "rejected") {
            throw new TypeError("The acceptance verdict must be accepted or rejected.");
          }
          if (!Number.isSafeInteger(review.basedOnRevision) || review.basedOnRevision < 0) {
            throw new TypeError("The acceptance revision must be a non-negative integer.");
          }
          const note = review.note === undefined || review.note === null ? "" : review.note;
          if (typeof note !== "string") throw new TypeError("The acceptance note must be a string when provided.");
          const trimmed = note.trim();
          line = "/sam-review " + id + " " + review.verdict + " " + review.basedOnRevision + (trimmed ? " " + trimmed : "");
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
        return { ok: true, commandId, text };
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
          if (!request || typeof request !== "object") throw new TypeError("An end request is required.");
          const id = typeof request.id === "string" ? request.id.trim() : "";
          if (!id || /\s/.test(id)) throw new TypeError("Work item id must be non-empty and contain no whitespace.");
          const reason = request.reason === undefined || request.reason === null ? "" : request.reason;
          if (typeof reason !== "string") throw new TypeError("The end reason must be a string when provided.");
          const trimmed = reason.trim();
          line = "/sam-end " + id + (trimmed ? " " + trimmed : "");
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

    // -----------------------------------------------------------------------
    // Rendering helpers.
    // -----------------------------------------------------------------------

    function timeText(value) {
      if (value === undefined || value === null || value === "") return "—";
      const date = new Date(value);
      if (Number.isNaN(date.getTime())) return String(value);
      return date.toLocaleString();
    }

    function clockText(value) {
      if (value === undefined || value === null || value === "") return "—";
      const date = new Date(value);
      if (Number.isNaN(date.getTime())) return String(value);
      return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false });
    }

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
      return h("span", { className: "status-mark", "aria-hidden": "true" },
        h("svg", { viewBox: "0 0 20 20", width: 19, height: 19, fill: "none", focusable: "false" }, shapes));
    }

    function chevronIcon() {
      return h("svg", { className: "chevron", viewBox: "0 0 16 16", fill: "none", "aria-hidden": "true", focusable: "false" },
        h("path", { d: "M3.5 5.8L8 10.3l4.5-4.5", stroke: "currentColor", strokeWidth: 1.6, strokeLinecap: "round", strokeLinejoin: "round" }));
    }

    function samIcon() {
      const stroke = { stroke: "currentColor", strokeWidth: 1.2, strokeLinecap: "round", strokeLinejoin: "round" };
      return h("svg", { className: "sam-icon", viewBox: "0 0 16 16", fill: "none", "aria-hidden": "true", focusable: "false" },
        h("path", { d: "M2.8 3.2h6.3a1.8 1.8 0 0 1 1.8 1.8v6.3H4.6a1.8 1.8 0 0 1-1.8-1.8V3.2Z", ...stroke }),
        h("path", { d: "M5.1 5.7h3.6M5.1 7.5h2.4", ...stroke }),
        h("path", { d: "M10.9 5.2h1.2a1.5 1.5 0 0 1 1.5 1.5v6.1H6.9", ...stroke }));
    }

    function rowStatusLabel(item, bucket, t) {
      if (bucket === "review" && item && item.verification && item.verification.state === "stale-acceptance") {
        return t("row.stale");
      }
      return t("row." + bucket);
    }

    function rowNoteText(item, bucket, t) {
      const acceptance = item && item.acceptance && typeof item.acceptance === "object"
        ? item.acceptance
        : null;
      if (bucket === "stale") return "";
      if (item && item.verification && item.verification.state === "stale-acceptance") {
        return t("accept.stale");
      }
      if (bucket === "rejected" && acceptance) {
        return acceptance.note ? String(acceptance.note) : t("accept.noteEmpty");
      }
      if (bucket === "accepted" && acceptance) {
        return acceptance.note ? String(acceptance.note) : t("accept.noteEmpty");
      }
      if (bucket === "blocked" && item && item.blockedReason) return String(item.blockedReason);
      if (bucket === "failed" && item && item.reason) return String(item.reason);
      if (bucket === "cancelled" && item && item.reason) return String(item.reason);
      if (bucket === "legacy") return "";
      const progress = item && Array.isArray(item.progress) ? item.progress : [];
      for (let index = progress.length - 1; index >= 0; index -= 1) {
        const entry = progress[index];
        if (entry && entry.note) return String(entry.note);
      }
      if (item && item.result && typeof item.result === "object" && item.result.summary) {
        return String(item.result.summary);
      }
      return "";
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
      return h("button", {
        type: "button",
        key: "open-" + index,
        className: "artifact",
        "data-sam-artifact": kind,
        disabled: !view.canOpenArtifacts,
        onClick: () => view.openArtifact(item, artifact),
      }, icon, copy, h("span", { className: "artifact-open" }, action));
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
      const verdict = accepted ? t("accept.verdict.accepted") : t("accept.verdict.rejected");
      const note = acceptance && acceptance.note ? t("accept.note", { note: String(acceptance.note) }) : t("accept.noteEmpty");
      const pieces = [];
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
      return h("div", { className: "decision-result " + (accepted ? "accepted" : "rejected") },
        h("span", { className: "result-mark", "aria-hidden": "true" }, accepted ? "✓" : "↩"),
        h("div", null,
          h("strong", null, verdict),
          h("p", null, note),
          pieces.length > 0 ? h("p", null, pieces.join(" · ")) : null));
    }

    function renderReviewForm(item, view) {
      const t = view.t;
      const busy = view.busyId === item.id;
      const raw = view.drafts[item.id] === undefined || view.drafts[item.id] === null
        ? ""
        : String(view.drafts[item.id]);
      const trimmed = raw.trim();
      const id = "sam-review-note-" + safeDomId(item.id);
      return h("form", {
        className: "review-form" + (busy ? " is-busy" : ""),
        "data-sam-review-form": item.id,
        onSubmit: (event) => {
          if (event && typeof event.preventDefault === "function") event.preventDefault();
        },
      },
      h("label", { htmlFor: id }, t("accept.noteLabel")),
      h("textarea", {
        id,
        rows: 3,
        value: trimmed,
        placeholder: t("accept.notePlaceholder"),
        disabled: busy,
        "data-sam-review-note": item.id,
        onChange: (event) => view.setDraft(item.id, event && event.target ? event.target.value : ""),
      }, trimmed),
      h("p", { className: "review-bound" }, t("accept.boundTo", { revision: String(item.revision) })),
      h("p", { className: "form-hint" }, t("accept.help")),
      h("div", { className: "form-actions" },
        h("button", {
          type: "button",
          className: "btn-accept",
          "data-sam-review-verdict": "accepted",
          disabled: busy,
          onClick: () => view.submitReview(item, "accepted"),
        }, busy ? t("review.submitting") : t("review.accept")),
        h("button", {
          type: "button",
          className: "btn-reject",
          "data-sam-review-verdict": "rejected",
          disabled: busy,
          onClick: () => view.submitReview(item, "rejected"),
        }, busy ? t("review.submitting") : t("review.reject"))));
    }

    function renderDecision(item, bucket, view) {
      const t = view.t;
      const acceptance = item && item.acceptance && typeof item.acceptance === "object"
        ? item.acceptance
        : null;
      const stale = Boolean(item && item.verification && item.verification.state === "stale-acceptance");
      const editable = view.reviewId === item.id && view.canSubmit && (bucket === "review" || bucket === "rejected");

      if (bucket === "legacy") {
        return h("aside", { className: "decision" },
          h("p", { className: "eyebrow" }, t("review.eyebrow")),
          h("h3", null, t("legacy.blocked")),
          h("p", { className: "legacy-note" }, t("legacy.note")));
      }

      if (bucket === "cancelled") {
        const children = [h("p", { className: "eyebrow", key: "eyebrow" }, t("end.eyebrow"))];
        if (item.reason) {
          children.push(h("p", { key: "reason" }, t("cancelled.label", { reason: String(item.reason) })));
        }
        children.push(h("h3", { key: "title" }, t("end.endedTitle")));
        children.push(h("p", { key: "help" }, t("end.endedHelp")));
        return h("aside", { className: "decision" }, children);
      }

      if (editable) {
        return h("aside", { className: "decision" },
          h("p", { className: "eyebrow" }, t("review.eyebrow")),
          renderReviewForm(item, view));
      }

      if (bucket === "review" || bucket === "rejected") {
        const children = [h("p", { className: "eyebrow", key: "eyebrow" }, t("review.eyebrow"))];
        if (acceptance) children.push(h("div", { key: "result" }, renderDecisionResult(acceptance, t)));
        if (bucket === "review") {
          children.push(h("h3", { key: "title" }, stale ? t("review.staleTitle") : t("review.awaiting")));
          children.push(h("p", { key: "help" }, stale ? t("accept.stale") : t("review.ready")));
        } else {
          children.push(h("h3", { key: "title" }, t("review.rejectedTitle")));
          children.push(h("p", { key: "help" }, t("review.rejectedHelp")));
        }
        children.push(h("button", {
          key: "start",
          type: "button",
          className: "primary",
          "data-sam-review-start": item.id,
          disabled: !view.canSubmit || Boolean(view.busyId),
          onClick: () => view.startReview(item.id),
        }, t(acceptance ? "review.restart" : "review.start")));
        return h("aside", { className: "decision" }, children);
      }

      if (bucket === "accepted") {
        const children = [h("p", { className: "eyebrow", key: "eyebrow" }, t("review.eyebrow"))];
        if (stale) {
          children.push(h("p", { className: "legacy-note", key: "stale" }, t("accept.stale")));
        }
        if (acceptance) {
          children.push(h("div", { key: "result" }, renderDecisionResult(acceptance, t)));
        } else {
          children.push(h("h3", { key: "title" }, t("row.accepted")));
          children.push(h("p", { key: "help" }, t("accept.none")));
        }
        return h("aside", { className: "decision" }, children);
      }

      const active = bucket === "working" || bucket === "blocked";
      const children = [h("p", { className: "eyebrow", key: "eyebrow" }, t(active ? "end.eyebrow" : "review.eyebrow"))];
      if (bucket === "blocked" && item.blockedReason) {
        children.push(h("p", { key: "reason" }, t("blocked.label", { reason: String(item.blockedReason) })));
      } else if (bucket === "failed" && item.reason) {
        children.push(h("p", { key: "reason" }, t("failed.label", { reason: String(item.reason) })));
      }
      children.push(h("h3", { key: "title" }, t("review.notReadyTitle")));
      children.push(h("p", { key: "help" }, t("review.notReadyHelp")));
      if (active) {
        children.push(h("h3", { key: "end-title" }, t("end.title")));
        children.push(h("p", { key: "end-help" }, t("end.help")));
        children.push(h("div", { className: "form-actions", key: "end-actions" },
          h("button", {
            type: "button",
            className: "btn-end btn-reject",
            "data-sam-end": item.id,
            disabled: !view.canEnd || Boolean(view.busyId),
            onClick: () => view.endWorkitem(item),
          }, view.busyId === item.id ? t("end.ending") : t("end.button"))));
        if (!view.canEnd) {
          children.push(h("p", { key: "end-unavailable", className: "form-hint" }, t("end.noHost")));
        }
      }
      return h("aside", { className: "decision" }, children);
    }

    function renderWorkitem(item, bucket, view) {
      const t = view.t;
      const expanded = Boolean(view.expanded[item.id]);
      const note = rowNoteText(item, bucket, t);
      const compact = bucket === "legacy" || bucket === "accepted";
      const stale = Boolean(item.verification && item.verification.state === "stale-acceptance");
      const detailId = "sam-detail-" + safeDomId(item.id);
      const head = h("button", {
        type: "button",
        className: "workitem-head" + (compact ? " is-compact" : ""),
        "data-sam-toggle": item.id,
        "aria-expanded": expanded,
        "aria-controls": expanded ? detailId : undefined,
        onClick: () => view.toggleItem(item.id),
      },
      statusMark(bucket),
      h("span", { className: "row-copy" },
        h("span", { className: "row-title" }, item.title ? String(item.title) : String(item.id || "—")),
        note && !compact ? h("span", { className: "row-note" + (stale ? " is-stale" : "") }, note) : null),
      h("span", { className: "row-status" }, rowStatusLabel(item, bucket, t)),
      chevronIcon());

      const article = [head];
      if (expanded) {
        article.push(h("div", {
          className: "detail",
          id: detailId,
          key: "detail",
          style: { animation: "sam-detail-in 160ms ease both" },
        },
        h("div", { className: "detail-grid" },
          h("div", { className: "detail-main" }, renderMainSections(item, view)),
          renderDecision(item, bucket, view)),
        renderAudit(item, view)));
      }
      return h("article", {
        key: item.id,
        className: "workitem status-" + bucket,
        "data-sam-workitem": item.id,
      }, article);
    }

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
        let destroyed = false;
        let pointer = null;
        let cap = 0;
        let manual = readPanelHeightPreference(win);
        let frozen = null;
        let pinned = manual !== null;

        function raf(callback) {
          if (typeof win.requestAnimationFrame === "function") return win.requestAnimationFrame(callback);
          return win.setTimeout(callback, 0);
        }

        function cancelRaf(id) {
          if (!id) return;
          if (typeof win.cancelAnimationFrame === "function") win.cancelAnimationFrame(id);
          else win.clearTimeout(id);
        }

        function floorHalf(height) {
          return Math.max(0, Math.floor((Number(height) || 0) * 0.5));
        }

        function minHeight() {
          return Math.min(PANEL_HEIGHT_MIN, cap > 0 ? cap : PANEL_HEIGHT_MIN);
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

        function isVisible(el) {
          if (!el || typeof el.getClientRects !== "function") return false;
          if (el.getClientRects().length === 0) return false;
          const style = typeof win.getComputedStyle === "function" ? win.getComputedStyle(el) : null;
          return !style || (style.visibility !== "hidden" && style.display !== "none");
        }

        function findCard() {
          let node = panel.parentElement;
          while (node && node !== doc.body && node !== doc.documentElement) {
            if (typeof node.querySelectorAll === "function") {
              const cards = Array.prototype.slice.call(node.querySelectorAll("[data-composer-card]"));
              for (let index = 0; index < cards.length; index += 1) {
                if (cards[index] !== panel && isVisible(cards[index])) return cards[index];
              }
            }
            node = node.parentElement;
          }
          return null;
        }

        function findObservedRoot() {
          let node = panel.parentElement;
          let stack = null;
          let chainFallback = null;
          while (node && node !== doc.body && node !== doc.documentElement) {
            if (typeof node.hasAttribute === "function") {
              if (node.hasAttribute("data-composer-seat")) return node;
              if (!chainFallback && node.hasAttribute("data-chain-overlay-fallback")) chainFallback = node;
            }
            if (!stack && typeof node.querySelector === "function" && node.querySelector("[data-composer-card]")) stack = node;
            node = node.parentElement;
          }
          return chainFallback || stack || panel.parentElement;
        }

        function findScroller() {
          let node = panel.parentElement;
          while (node) {
            if (typeof node.hasAttribute === "function" && node.hasAttribute("data-conversation-scroll")) return node;
            if (node === doc.body || node === doc.documentElement) break;
            node = node.parentElement;
          }
          return null;
        }

        // The host hides the whole composer seat while a conversation is
        // settling by putting data-phase="settling" on an ancestor well
        // outside the seat. The card is present in the DOM but not visible,
        // so findCard() skips it and there is no card ResizeObserver to wait
        // on. Watch that ancestor's phase switch so the dock notices when the
        // concrete card becomes available and binds to it at last.
        function findPhaseRoot() {
          let node = panel.parentElement;
          while (node && node !== doc.body && node !== doc.documentElement) {
            if (typeof node.hasAttribute === "function"
              && (node.hasAttribute("data-phase") || node.hasAttribute("data-content-phase"))) return node;
            node = node.parentElement;
          }
          return null;
        }

        function applyWidth() {
          if (!card) {
            setWidth(null);
            return;
          }
          const rect = card.getBoundingClientRect();
          const width = rect ? rect.width : 0;
          if (width > 0) setWidth(Math.round(width * 100) / 100 + "px");
          else setWidth(null);
        }

        function updateHandle() {
          if (!handle) return;
          const low = minHeight();
          const high = Math.max(low, cap);
          const rect = panel.getBoundingClientRect();
          const rendered = Math.round(rect.height);
          handle.setAttribute("aria-valuemin", String(low));
          handle.setAttribute("aria-valuemax", String(high));
          if (Number.isFinite(rendered) && rendered > 0) {
            handle.setAttribute("aria-valuenow", String(Math.max(Math.min(low, high), Math.min(high, Math.max(low, rendered)))));
          }
        }

        function applyHeight() {
          let value = null;
          if (manual !== null) value = Math.round(manual) + "px";
          else if (pinned && frozen !== null) value = Math.round(frozen) + "px";
          setPanelVar("--sam-panel-height", value);
          updateHandle();
        }

        function updateCap() {
          if (pointer) return;
          if (scroller) {
            cap = floorHalf(scroller.clientHeight);
            setPanelVar("--sam-panel-cap", cap + "px");
          } else {
            setPanelVar("--sam-panel-cap", null);
            const cssMax = typeof win.getComputedStyle === "function" ? parseFloat(win.getComputedStyle(panel).maxHeight) : NaN;
            cap = Number.isFinite(cssMax) && cssMax > 0 ? Math.floor(cssMax) : floorHalf(win.innerHeight);
          }
          updateHandle();
        }

        function syncScroller() {
          const next = findScroller();
          if (next !== scroller) {
            if (scrollerObserver) scrollerObserver.disconnect();
            scrollerObserver = null;
            scroller = next;
            if (scroller && typeof win.ResizeObserver === "function") {
              scrollerObserver = new win.ResizeObserver(() => { if (!destroyed && !pointer) updateCap(); });
              try { scrollerObserver.observe(scroller); } catch (error) { scrollerObserver = null; }
            }
          }
          updateCap();
        }

        function scheduleAlign() {
          if (destroyed || scheduled) return;
          scheduled = raf(() => {
            scheduled = 0;
            if (!destroyed) alignAndObserve();
          });
        }

        function alignAndObserve() {
          if (destroyed) return;
          const nextCard = findCard();
          if (nextCard !== card) {
            if (cardObserver) cardObserver.disconnect();
            cardObserver = null;
            card = nextCard;
            if (card && typeof win.ResizeObserver === "function") {
              cardObserver = new win.ResizeObserver(() => { if (!destroyed) applyWidth(); });
              try { cardObserver.observe(card); } catch (error) { cardObserver = null; }
            }
          }
          applyWidth();
          const nextRoot = findObservedRoot();
          if (nextRoot !== observedRoot) {
            if (domObserver) domObserver.disconnect();
            domObserver = null;
            observedRoot = nextRoot;
            if (observedRoot && typeof win.MutationObserver === "function") {
              domObserver = new win.MutationObserver(scheduleAlign);
              try {
                domObserver.observe(observedRoot, {
                  childList: true,
                  subtree: true,
                  attributes: true,
                  attributeFilter: ["class", "style", "hidden", "open"],
                });
              } catch (error) {
                domObserver = null;
              }
            }
          }
          const nextPhaseRoot = findPhaseRoot();
          if (nextPhaseRoot !== phaseRoot) {
            if (phaseObserver) phaseObserver.disconnect();
            phaseObserver = null;
            phaseRoot = nextPhaseRoot;
            if (phaseRoot && typeof win.MutationObserver === "function") {
              phaseObserver = new win.MutationObserver(scheduleAlign);
              try {
                phaseObserver.observe(phaseRoot, {
                  attributes: true,
                  attributeFilter: ["data-phase", "data-content-phase", "class", "style", "hidden"],
                });
              } catch (error) {
                phaseObserver = null;
              }
            }
          }
          syncScroller();
        }

        function pinCurrentHeight() {
          if (destroyed || pinned) return;
          const rect = panel.getBoundingClientRect();
          if (!(rect.height > 0)) return;
          frozen = Math.round(Math.max(minHeight(), Math.min(cap > 0 ? cap : rect.height, rect.height)));
          pinned = true;
          applyHeight();
        }

        function queueAutoRelease() {
          if (releaseScheduled) cancelRaf(releaseScheduled);
          releaseScheduled = raf(() => {
            releaseScheduled = 0;
            if (destroyed || pointer || manual !== null || !pinned) return;
            const isVisible = (element) => typeof element.getClientRects !== "function"
              || element.getClientRects().length > 0;
            const stillExpanded = typeof panel.querySelectorAll === "function"
              && (Array.from(panel.querySelectorAll('[data-sam-toggle][aria-expanded="true"]')).some((element) => isVisible(element)
                && (!element.closest || !element.closest("details:not([open])")))
                || Array.from(panel.querySelectorAll("details[open]")).some(isVisible));
            if (stillExpanded) return;
            pinned = false;
            frozen = null;
            applyHeight();
          });
        }

        function resetAuto() {
          manual = null;
          frozen = null;
          pinned = false;
          writePanelHeightPreference(win, null);
          applyHeight();
        }

        function releaseAutoHeight() {
          pinned = false;
          frozen = null;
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
          const activeCap = cap > 0 ? cap : Math.max(PANEL_HEIGHT_MIN, Math.round(rect.height));
          pointer = {
            id: event.pointerId,
            startY: event.clientY,
            startHeight: rect.height,
            startManual: manual,
            startFrozen: frozen,
            startPinned: pinned,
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
          pointer.value = next;
          if (Math.abs(next - pointer.startHeight) >= 0.5) pointer.changed = true;
          setPanelVar("--sam-panel-height", next + "px");
          updateHandle();
        }

        function finishPointer(event, cancelled) {
          if (!pointer) return;
          if (event && event.pointerId !== undefined && event.pointerId !== pointer.id) return;
          const active = pointer;
          pointer = null;
          try { if (handle && handle.releasePointerCapture) handle.releasePointerCapture(active.id); } catch (error) {}
          if (panel.classList) panel.classList.remove("is-resizing");
          if (cancelled || !active.changed) {
            manual = active.startManual;
            frozen = active.startFrozen;
            pinned = active.startPinned;
            updateCap();
            applyHeight();
            return;
          }
          manual = clampTo(active.cap, active.value);
          frozen = null;
          pinned = true;
          writePanelHeightPreference(win, manual);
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
          const high = Math.max(low, cap);
          let next = rect.height;
          if (event.key === "Home") next = low;
          else if (event.key === "End") next = high;
          else if (event.key === "ArrowUp") next = rect.height + step;
          else next = rect.height - step;
          next = Math.round(Math.max(low, Math.min(high, next)));
          if (event.key !== "Home" && event.key !== "End" && Math.abs(next - rect.height) < 0.5) return;
          manual = next;
          frozen = null;
          pinned = true;
          writePanelHeightPreference(win, manual);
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

    // -----------------------------------------------------------------------
    // Main dock component. React.useState is called unconditionally at the top
    // so the dependency-free hooks runtime and the real host both agree.
    // -----------------------------------------------------------------------

    function SamWorkitemDock(props) {
      const input = props && typeof props === "object" ? props : {};
      const t = asTranslator(input.t);
      const useProjection = input.useProjection;
      const submitAcceptance = input.submitAcceptance;
      const submitEnd = input.submitEnd;
      const openArtifact = input.openArtifact;

      const [expanded, setExpanded] = React.useState({});
      const [legacyOpen, setLegacyOpen] = React.useState(false);
      const [acceptedOpen, setAcceptedOpen] = React.useState(false);
      const [decisions, setDecisions] = React.useState({});
      const [ended, setEnded] = React.useState({});
      const [reviewId, setReviewId] = React.useState(null);
      const [drafts, setDrafts] = React.useState({});
      const [busyId, setBusyId] = React.useState(null);
      const [feedback, setFeedback] = React.useState(null);
      const [collapsed, setCollapsed] = React.useState(() => (
        readPanelCollapsedPreference(typeof window !== "undefined" ? window : null)
      ));
      const [panelRef] = React.useState(() => ({ current: null }));
      // A ref callback runs before the panel node can be read by a child's
      // layout effect (the host section's ref is committed after its child
      // layout effects). Keep the committed node in state so geometry mounts
      // on the next render with a real, stable panel element.
      const [panelNode, setPanelNode] = React.useState(null);
      const [attachPanel] = React.useState(() => (node) => {
        panelRef.current = node;
        setPanelNode((current) => (current === node ? current : node));
      });
      const [geometryApi] = React.useState(() => ({ pinCurrentHeight() {}, queueAutoRelease() {}, releaseAutoHeight() {} }));
      const geometryEnabled = typeof window !== "undefined" && typeof document !== "undefined"
        && (typeof React.useLayoutEffect === "function" || typeof React.useEffect === "function");

      const rawState = typeof useProjection === "function" ? useProjection(PROJECTION_KEY) : null;
      if (!rawState || typeof rawState !== "object") return null;
      const state = rawState;
      const sourceItems = Array.isArray(state.items) ? state.items : [];
      const displayItems = effectiveItems(sortedWorkitems(state), decisions, ended);
      // WI-314: with nothing to show the dock must leave no chrome at all. Keep
      // every hook above this point unconditional so a later 0 -> 1 projection
      // re-renders the full panel through the same hook order.
      if (displayItems.length === 0) return null;

      const buckets = { active: [], legacy: [], accepted: [] };
      const counts = {};
      BUCKETS.forEach((bucket) => { counts[bucket] = 0; });
      displayItems.forEach((item) => {
        const bucket = workitemBucket(item);
        counts[bucket] = (counts[bucket] || 0) + 1;
        if (bucket === "legacy") buckets.legacy.push(item);
        else if (bucket === "accepted") buckets.accepted.push(item);
        else buckets.active.push(item);
      });

      const canSubmit = typeof submitAcceptance === "function";
      const canEnd = typeof submitEnd === "function";
      const canOpenArtifacts = typeof openArtifact === "function";

      function toggleItem(id) {
        if (expanded[id]) geometryApi.queueAutoRelease();
        else geometryApi.pinCurrentHeight();
        setExpanded((previous) => ({ ...previous, [id]: !previous[id] }));
      }

      function toggleCollapsed() {
        const next = !collapsed;
        setCollapsed(next);
        writePanelCollapsedPreference(typeof window !== "undefined" ? window : null, next);
      }

      function startReview(id) {
        if (!canSubmit) return;
        setFeedback(null);
        setDrafts((previous) => ({ ...previous, [id]: "" }));
        setReviewId(id);
      }

      function setDraft(id, value) {
        setDrafts((previous) => ({ ...previous, [id]: value }));
      }

      async function handleDiagnosticOpen(item, artifact) {
        if (!canOpenArtifacts) return { ok: false, errorKey: "artifact.error.openFailed" };
        let result;
        try {
          result = await openArtifact(item, artifact);
        } catch (error) {
          result = { ok: false, errorKey: "artifact.error.openFailed" };
        }
        if (result && result.ok === true) {
          setFeedback({ ok: true, text: t("artifact.opened", { name: artifactName(artifact) }) });
        } else {
          const key = result && ARTIFACT_ERROR_KEYS.indexOf(result.errorKey) !== -1
            ? result.errorKey
            : "artifact.error.openFailed";
          setFeedback({ ok: false, text: t(key) });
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
          setReviewId((current) => (current === item.id ? null : current));
          setDrafts((previous) => {
            if (!(item.id in previous)) return previous;
            const next = { ...previous };
            delete next[item.id];
            return next;
          });
          if (verdict === "accepted") {
            geometryApi.releaseAutoHeight();
            setExpanded((previous) => {
              if (!(item.id in previous)) return previous;
              const next = { ...previous };
              delete next[item.id];
              return next;
            });
            setAcceptedOpen(true);
          }
          setFeedback({
            ok: true,
            text: typeof result.text === "string" && result.text ? result.text : t("accept.recorded"),
          });
        } else {
          let message = t("accept.unknownError");
          if (result && typeof result === "object") {
            if (typeof result.error === "string" && result.error) message = result.error;
            else if (typeof result.message === "string" && result.message) message = result.message;
          }
          setFeedback({ ok: false, text: t("review.failed", { error: message }) });
        }
        setBusyId(null);
        return result;
      }

      async function endWorkitem(item) {
        if (!canEnd) {
          setFeedback({ ok: false, text: t("end.noHost") });
          return { ok: false, error: "No host end seam is available." };
        }
        const reason = t("end.defaultReason");
        setBusyId(item.id);
        setFeedback(null);
        let result;
        try {
          result = await submitEnd({ id: item.id, reason });
        } catch (error) {
          result = { ok: false, error: error && error.message ? String(error.message) : String(error) };
        }
        if (result && result.ok === true) {
          // The host write is authoritative; mirror it locally so the row moves
          // to the cancelled bucket immediately while the projection catches up.
          setEnded((previous) => ({ ...previous, [item.id]: { revision: item.revision, reason } }));
          setReviewId((current) => (current === item.id ? null : current));
          setDrafts((previous) => {
            if (!(item.id in previous)) return previous;
            const next = { ...previous };
            delete next[item.id];
            return next;
          });
          setFeedback({
            ok: true,
            text: typeof result.text === "string" && result.text ? result.text : t("end.recorded"),
          });
        } else {
          let message = t("end.noHost");
          if (result && typeof result === "object") {
            if (typeof result.error === "string" && result.error) message = result.error;
            else if (typeof result.message === "string" && result.message) message = result.message;
          }
          setFeedback({ ok: false, text: t("end.failed", { error: message }) });
        }
        setBusyId(null);
        return result;
      }

      const view = {
        t, state, expanded, reviewId, drafts, busyId, canSubmit, canEnd, canOpenArtifacts,
        toggleItem, startReview, setDraft, submitReview, endWorkitem,
        openArtifact: handleDiagnosticOpen,
      };

      const activeGroup = h("div", { className: "sam-list", "data-sam-group": "active" },
        buckets.active.length > 0
          ? buckets.active.map((item) => renderWorkitem(item, workitemBucket(item), view))
          : h("div", { className: "empty" }, t("panel.empty")));

      const legacyGroup = buckets.legacy.length > 0
        ? h("details", {
          className: "archive",
          "data-sam-group": "legacy",
          open: legacyOpen,
          onClick: (event) => {
            if (event && event.target && typeof event.target.closest === "function"
              && !event.target.closest("summary")) return;
            if (event && typeof event.preventDefault === "function") event.preventDefault();
            if (legacyOpen) geometryApi.queueAutoRelease();
            else geometryApi.pinCurrentHeight();
            setLegacyOpen((open) => !open);
          },
        },
        h("summary", null,
          h("span", null, t("group.legacy")),
          h("span", { className: "archive-count" }, String(buckets.legacy.length))),
        h("div", { className: "archived-list" },
          buckets.legacy.map((item) => renderWorkitem(item, "legacy", view))))
        : null;

      const acceptedGroup = buckets.accepted.length > 0
        ? h("details", {
          className: "archive",
          "data-sam-group": "accepted",
          open: acceptedOpen,
          onClick: (event) => {
            if (event && event.target && typeof event.target.closest === "function"
              && !event.target.closest("summary")) return;
            if (event && typeof event.preventDefault === "function") event.preventDefault();
            if (acceptedOpen) geometryApi.queueAutoRelease();
            else geometryApi.pinCurrentHeight();
            setAcceptedOpen((open) => !open);
          },
        },
        h("summary", null,
          h("span", null, t("group.accepted")),
          h("span", { className: "archive-count" }, String(buckets.accepted.length))),
        h("div", { className: "archived-list" }, buckets.accepted.map((item) => renderWorkitem(item, "accepted", view))))
        : null;

      const countNodes = BUCKETS
        .filter((bucket) => counts[bucket] > 0)
        .map((bucket) => h("span", {
          key: bucket,
          className: "sam-count " + bucket,
          "data-sam-count": bucket,
        }, t("count." + bucket, { count: String(counts[bucket]) })));

      return h("section", {
        className: "sam-panel" + (collapsed ? " is-collapsed" : ""),
        "data-sam-panel": "",
        "data-sam-collapsed": collapsed ? "true" : "false",
        role: "region",
        "aria-label": t("panel.title"),
        ref: attachPanel,
      },
      geometryEnabled && panelNode ? h(SamPanelGeometry, { key: "geometry", panelRef, node: panelNode, api: geometryApi }) : null,
      h("div", {
        className: "sam-resizer",
        "data-sam-panel-resize": "",
        role: "separator",
        tabIndex: 0,
        "aria-label": t("resize.label"),
        "aria-orientation": "horizontal",
        title: t("resize.hint"),
      }),
      h("header", { className: "sam-head" },
        h("span", { className: "sam-title" },
          samIcon(),
          h("span", { className: "sam-title-copy" }, t("panel.title")),
          h("span", { className: "scope" }, t("footer.readOnly"))),
        h("span", { className: "sam-counts" }, countNodes),
        h("button", {
          type: "button",
          className: "sam-collapse",
          "data-sam-panel-collapse": "",
          "aria-controls": "sam-panel-body",
          "aria-expanded": collapsed ? "false" : "true",
          "aria-label": t(collapsed ? "panel.expand" : "panel.collapse"),
          title: t(collapsed ? "panel.expandHint" : "panel.collapseHint"),
          onClick: toggleCollapsed,
        }, h("svg", {
          viewBox: "0 0 16 16",
          width: "16",
          height: "16",
          "aria-hidden": "true",
          focusable: "false",
        }, h("path", {
          d: collapsed ? "M4 9.5l4-4 4 4" : "M4 6.5l4 4 4-4",
          fill: "none",
          stroke: "currentColor",
          strokeWidth: "1.7",
          strokeLinecap: "round",
          strokeLinejoin: "round",
        })))),
      feedback
        ? h("div", {
          className: "sam-feedback " + (feedback.ok ? "ok" : "error"),
          role: "status",
          "aria-live": "polite",
        }, feedback.text)
        : null,
      h("div", { className: "sam-body", "data-sam-scroll": "", id: "sam-panel-body" },
        activeGroup,
        legacyGroup,
        acceptedGroup));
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

    // -----------------------------------------------------------------------
    // DSH slot registration and style installation.
    // -----------------------------------------------------------------------

    function apply(ctx) {
      ctx.effect(() => ctx.locale.register(NS, MESSAGES), "superagent-mode: client dictionaries");

      let sidebarRight = null;
      if (ctx && typeof ctx.inject === "function") {
        ctx.inject(["sidebarRight"], (services) => {
          sidebarRight = services && services.sidebarRight ? services.sidebarRight : null;
        });
      }
      let sidebarRightTabs = null;
      if (ctx && typeof ctx.inject === "function") {
        ctx.inject(["sidebarRightTabs"], (services) => {
          sidebarRightTabs = services && services.sidebarRightTabs ? services.sidebarRightTabs : null;
        });
      }

      ctx.effect(() => {
        if (typeof document === "undefined" || !document || !document.head) return () => {};
        const style = document.createElement("style");
        style.textContent = STYLE_TEXT;
        document.head.appendChild(style);
        return () => {
          if (style && typeof style.remove === "function") style.remove();
        };
      }, "superagent-mode: styles");

      ctx.slots.inject("conversation.input.dock", () =>
        ctx.slots.register({
          name: "conversation.input.dock",
          id: "sam-workitems",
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
            openArtifact: createArtifactOpener({
              getSidebarRight: () => sidebarRight,
              canOpenUrlInSidebar: () => Boolean(
                sidebarRightTabs && typeof sidebarRightTabs.get === "function" && sidebarRightTabs.get("browser"),
              ),
              sessionId,
            }),
          }),
        }, SamWorkitemDock));
    }

    const exports = {
      inject: ["slots", "locale", "remote", "remote.commands"],
      apply,
      // Exported for dependency-free client tests; DSH itself only uses inject/apply.
      MESSAGES,
      PROJECTION_KEY,
      STYLE_TEXT,
      workitemBucket,
      sortedWorkitems,
      dockSummary,
      SamWorkitemDock,
      SamWorkitemDetails,
      createAcceptanceSubmitter,
      createEndSubmitter,
      createArtifactOpener,
      artifactTarget,
      fileAddressFor,
    };
    return exports;
  },
});
