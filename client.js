window.__ModuleLoader__.load({
  id: `@ziyingzhishang/dsh-super-mode`,
  factory: (require) => {
    var __samChunks = Object.create(null);
    var __samRequire = (spec) => (spec === "react" ? require("react") : __samChunks[spec]);

    __samChunks[`./client.i18n.js`] = (function () {
      var module = { exports: {} };
      var exports = module.exports;
      var require = __samRequire;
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
        "accept.disclaimer": "验收由宿主命令记录，并绑定记录时的修订。",
        "accept.noteLabel": "验收意见（选填）",
        "accept.noteToggle": "添加意见（选填）",
        "accept.noteHide": "收起意见",
        "accept.notePlaceholder": "可以补充验收意见，例如：说明与示例一致，引用核对通过。",
        "accept.accept": "通过",
        "accept.reject": "不通过",
        "accept.busy": "记录中…",
        "accept.help": "验收意见选填。提交只记录验收结论，不会自动通知 AI；不通过后需点「让 AI 按意见修改」才会创建返工单并唤醒当前会话。",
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
        "accept.disclaimer": "Acceptance is recorded by the host command and bound to the revision at recording time.",
        "accept.noteLabel": "Acceptance note (optional)",
        "accept.noteToggle": "Add note (optional)",
        "accept.noteHide": "Hide note",
        "accept.notePlaceholder": "Optionally add context for this verdict, for example which evidence you checked.",
        "accept.accept": "Accept",
        "accept.reject": "Reject",
        "accept.busy": "Recording…",
        "accept.help": "The note is optional. Submitting only records the verdict and never wakes the AI; after a rejection, use “Ask AI to apply comments” to create a rework item and message this session.",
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
        "detail.selfLabel": "执行者自报 · 未独立验证",
        "review.eyebrow": "人工验收",
        "review.start": "验收这项",
        "review.restart": "重新验收",
        "review.accept": "接受",
        "review.reject": "退回修改",
        "review.submitting": "提交中…",
        "review.awaiting": "等待人工验收",
        "review.ready": "请对照执行者自报与宿主观测证据，给出验收结论。",
        "review.rejectedTitle": "已退回，等待修改",
        "review.rejectedHelp": "修改后可重新验收；下一次结论会绑定当前修订。",
        "review.notReadyTitle": "暂不可验收",
        "review.notReadyHelp": "只有已完成的工单才能进行人工验收。",
        "review.failed": "提交失败：{error}",
        "rework.eyebrow": "返工",
        "rework.title": "按验收意见修改",
        "rework.help": "将新建一张关联返工单，并把上面的验收意见发给当前会话的 AI；不会改动原验收记录。",
        "rework.needNote": "这次验收没有填写修改意见，无法按意见返工。请先重新验收并写明意见。",
        "rework.button": "让 AI 按意见修改",
        "rework.working": "正在创建返工单…",
        "rework.pending": "已提交，等待关联单…",
        "rework.recorded": "返工请求已提交。",
        "rework.failed": "发起返工失败：{error}",
        "rework.noHost": "当前宿主没有提供返工能力。",
        "rework.relationTitle": "返工关系",
        "rework.historyTitle": "关联返工 · {count}",
        "rework.fromLabel": "原单",
        "rework.basis": "基于修订 {revision}",
        "rework.startedAt": "发起于 {time}",
        "rework.reviewNote": "验收意见",
        "rework.openSource": "查看原单 {id}",
        "rework.openRework": "查看返工单 {id}",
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
        "artifact.opened": "已打开",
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
        "detail.selfLabel": "Executor self-report · not independently verified",
        "review.eyebrow": "Human review",
        "review.start": "Review this item",
        "review.restart": "Review again",
        "review.accept": "Accept",
        "review.reject": "Return for changes",
        "review.submitting": "Submitting…",
        "review.awaiting": "Awaiting human review",
        "review.ready": "Compare the executor self-report with the host-observed evidence, then decide.",
        "review.rejectedTitle": "Returned for changes",
        "review.rejectedHelp": "After changes, review again; the next verdict binds the current revision.",
        "review.notReadyTitle": "Not ready for review",
        "review.notReadyHelp": "Only a completed work item can be reviewed.",
        "review.failed": "Submission failed: {error}",
        "rework.eyebrow": "Rework",
        "rework.title": "Apply the review comments",
        "rework.help": "Creates a linked rework item and sends the acceptance comments above to this session's AI; the existing acceptance record is left unchanged.",
        "rework.needNote": "This rejection has no comment to apply. Review again and add a comment first.",
        "rework.button": "Ask AI to apply comments",
        "rework.working": "Creating rework item…",
        "rework.pending": "Submitted; waiting for the linked item…",
        "rework.recorded": "Rework request submitted.",
        "rework.failed": "Rework request failed: {error}",
        "rework.noHost": "This host does not provide rework.",
        "rework.relationTitle": "Rework links",
        "rework.historyTitle": "Linked rework · {count}",
        "rework.fromLabel": "Source",
        "rework.basis": "Based on revision {revision}",
        "rework.startedAt": "Started {time}",
        "rework.reviewNote": "Review comment",
        "rework.openSource": "Open source {id}",
        "rework.openRework": "Open rework {id}",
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
        "artifact.opened": "Opened",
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

    // Direction A (native inbox) copy. Kept in a separate table and merged
    // into MESSAGES so the large legacy dictionaries stay untouched.
    const INBOX_MESSAGES = {
      zh: {
        "inbox.tab.active": "待处理",
        "inbox.tab.accepted": "已验收",
        "inbox.tab.legacy": "旧记录",
        "inbox.tabsLabel": "按状态查看工作项",
        "inbox.back": "返回列表",
        "inbox.position": "第 {index} 项 · 共 {total} 项",
        "inbox.updated": "更新于 {time}",
        "inbox.reworkFrom": "返工自 {id}",
        "inbox.reworkCount": "关联返工 {count} 张",
        "inbox.submitted": "提交于 {time}",
        "inbox.acceptedAt": "验收于 {time}",
        "inbox.artifactCount": "{count} 项产物",
        "inbox.checkCount": "{count} 项检查",
        "inbox.noteEmpty": "未填写验收意见",
        "inbox.whyRejected": "已退回，等待执行者修改",
        "inbox.whyBlocked": "待决定",
        "inbox.whyWorking": "执行中",
        "inbox.whyFailed": "执行失败",
        "inbox.whyCancelled": "已取消",
        "inbox.whyLegacy": "只读旧记录",
        "inbox.empty.active": "没有待处理的工作项",
        "inbox.empty.accepted": "还没有已验收的工作项",
        "inbox.empty.legacy": "没有旧版记录",
        "inbox.emptyHint": "新的执行结果会自动出现在这里。",
        "inbox.legacyBanner": "旧记录只读：缺少可对比的验收依据，不能在这里验收。",
        "inbox.evidencePending": "还没有主机验证快照。执行器自述不能替代宿主观测证据。",
        "inbox.detailTabsLabel": "工作项详情分区",
        "inbox.fieldsLabel": "工作项关键信息",
        "inbox.collapsedSummary": "{active} 待处理 · {accepted} 已验收",
        "inbox.detail.summary": "摘要",
        "inbox.detail.evidence": "证据",
        "inbox.detail.records": "记录",
        "inbox.reviewUnavailable": "当前宿主没有提供验收提交通道，这里只能查看。",
        "inbox.acceptedAria": "已验收工作项 {id}",
        "inbox.leavingLabel": "已验收",
        "inbox.leavingHint": "{seconds} 秒后移出列表 · 悬停或聚焦可暂停",
        "inbox.leavingPaused": "移出已暂停 · 移开指针或离开焦点后继续",
        "receipt.label": "验收回执",
        "receipt.old": "旧验收没有回执快照，无法复核；仍可作废后重新验收。",
        "receipt.id": "回执 {id}",
        "receipt.captured": "快照采集于 {time}",
        "receipt.snapshotSummary": "绑定 {bound} 个本地文件 · 另有 {unverifiable} 项仅登记、{skipped} 项未纳入 · 共 {total} 项证据",
        "receipt.coverage.full": "覆盖全部证据",
        "receipt.coverage.partial": "部分覆盖",
        "receipt.coverage.none": "没有可核对的本地文件",
        "receipt.noCheck": "尚未复核。文件可能在验收后发生变化；复核只重算已绑定文件，不重跑声明检查。",
        "receipt.outcome.clean": "全部一致",
        "receipt.outcome.partial": "已核对部分项目，范围不完整",
        "receipt.outcome.changed": "发现变更或缺失",
        "receipt.outcome.unavailable": "无法核对",
        "receipt.lastCheck": "最近复核 {time} · {outcome} · 一致 {same}/{tracked} · 变更 {changed} · 缺失 {missing} · 未稳定读取 {unstable} · 无法核对 {unavailable}",
        "receipt.trackedNone": "这次核对没有可用于比对的绑定文件；检查、引用与非本地证据不会自动重跑。",
        "receipt.recheck": "复核本地文件",
        "receipt.recheckWorking": "复核中…",
        "receipt.recheckNoHost": "当前宿主没有提供复核入口。",
        "receipt.void": "作废验收",
        "receipt.voidWorking": "作废中…",
        "receipt.voidNoHost": "当前宿主没有提供作废入口。",
        "receipt.voidConfirm": "作废后当前验收回到未验证（工单仍为 done）；原裁决与回执保留供审计。确认作废？",
        "receipt.voidConfirmButton": "确认作废",
        "receipt.voidCancel": "取消",
        "receipt.voided": "验收已作废",
        "receipt.voidedOriginal": "原裁决：{verdict}",
        "receipt.voidedBy": "{byType} {by} · {time}",
        "receipt.voidNote": "作废原因：{note}",
        "receipt.voidedHint": "已作废，当前状态回到未验证；可以重新验收这个修订。",
        "receipt.details": "查看回执原文",
        "receipt.fileStatus.bound": "已绑定",
        "receipt.fileStatus.unverifiable": "无法核对",
        "receipt.fileStatus.skipped": "未纳入",
        "receipt.checkStatus.same": "一致",
        "receipt.checkStatus.changed": "已变更",
        "receipt.checkStatus.missing": "缺失",
        "receipt.checkStatus.unstable": "未稳定读取",
        "receipt.checkStatus.unavailable": "无法核对",
        "receipt.source.artifact": "产物",
        "receipt.source.check": "检查",
        "receipt.source.reference": "引用",
        "receipt.reason.not_a_local_file": "非本地文件",
        "receipt.reason.outside_cwd": "超出工作区",
        "receipt.reason.symlink": "符号链接，不跟随",
        "receipt.reason.not_regular_file": "不是普通文件",
        "receipt.reason.missing": "文件不存在",
        "receipt.reason.unreadable": "无法读取",
        "receipt.reason.cwd_unavailable": "验收时没有可用工作区路径",
        "receipt.reason.too_large": "超过单文件上限",
        "receipt.reason.file_limit": "超过文件数上限",
        "receipt.reason.total_limit": "超过总字节上限",
        "receipt.reason.changing": "读取时仍在变化",
        "receipt.reason.checks_not_rerun": "声明检查不重跑",
        "receipt.reason.reference_only": "引用不核对",
        "receipt.reason.size_limit": "复核时超过大小上限",
        "receipt.sha": "SHA-256 {hash}",
        "receipt.bytes": "{bytes} 字节",
        "receipt.recheckFailed": "复核失败：{error}",
        "receipt.voidFailed": "作废失败：{error}",
        "receipt.recheckRecorded": "已提交复核。",
        "receipt.voidRecorded": "已提交作废。",
        "receipt.projectionTimeout": "操作已提交，但等待宿主投影刷新超时；请重新打开工作项确认最新状态。",
        "receipt.recheckHasNoReceipt": "这份旧验收没有可复核的回执快照。",
      },
      en: {
        "inbox.tab.active": "Open",
        "inbox.tab.accepted": "Accepted",
        "inbox.tab.legacy": "Legacy",
        "inbox.tabsLabel": "View work items by status",
        "inbox.back": "Back to list",
        "inbox.position": "Item {index} of {total}",
        "inbox.updated": "Updated {time}",
        "inbox.reworkFrom": "Rework of {id}",
        "inbox.reworkCount": "{count} linked rework",
        "inbox.submitted": "Submitted {time}",
        "inbox.acceptedAt": "Accepted {time}",
        "inbox.artifactCount": "{count} artifact(s)",
        "inbox.checkCount": "{count} check(s)",
        "inbox.noteEmpty": "No acceptance note",
        "inbox.whyRejected": "Returned for changes",
        "inbox.whyBlocked": "Awaiting a decision",
        "inbox.whyWorking": "In progress",
        "inbox.whyFailed": "Execution failed",
        "inbox.whyCancelled": "Cancelled",
        "inbox.whyLegacy": "Read-only legacy record",
        "inbox.empty.active": "No open work items",
        "inbox.empty.accepted": "Nothing has been accepted yet",
        "inbox.empty.legacy": "No legacy records",
        "inbox.emptyHint": "New executor results will appear here automatically.",
        "inbox.legacyBanner": "Legacy records are read-only: no comparable acceptance evidence exists, so they cannot be accepted here.",
        "inbox.evidencePending": "No host verification snapshot yet. The executor self-report is not host-observed evidence.",
        "inbox.detailTabsLabel": "Work item detail sections",
        "inbox.fieldsLabel": "Work item key facts",
        "inbox.collapsedSummary": "{active} open · {accepted} accepted",
        "inbox.detail.summary": "Summary",
        "inbox.detail.evidence": "Evidence",
        "inbox.detail.records": "Records",
        "inbox.reviewUnavailable": "This host exposes no review submission channel, so this view is read-only.",
        "inbox.acceptedAria": "Accepted work item {id}",
        "inbox.leavingLabel": "Accepted",
        "inbox.leavingHint": "Leaves the list in {seconds} s · hover or focus to pause",
        "inbox.leavingPaused": "Removal paused · move away or blur to resume",
        "receipt.label": "Acceptance receipt",
        "receipt.old": "This older acceptance has no receipt snapshot, so it cannot be rechecked. It can still be voided and accepted again.",
        "receipt.id": "Receipt {id}",
        "receipt.captured": "Snapshot captured {time}",
        "receipt.snapshotSummary": "{bound} local file(s) bound · {unverifiable} item(s) recorded only, {skipped} excluded · {total} evidence item(s) in total",
        "receipt.coverage.full": "Covers all evidence",
        "receipt.coverage.partial": "Partial coverage",
        "receipt.coverage.none": "No local file could be checked",
        "receipt.noCheck": "Not rechecked yet. Files may have changed since acceptance; a recheck only hashes bound files and never reruns declared checks.",
        "receipt.outcome.clean": "all match",
        "receipt.outcome.partial": "checkable items match; scope is incomplete",
        "receipt.outcome.changed": "changes or missing files found",
        "receipt.outcome.unavailable": "unavailable",
        "receipt.lastCheck": "Last recheck {time} · {outcome} · same {same}/{tracked} · changed {changed} · missing {missing} · unstable {unstable} · unavailable {unavailable}",
        "receipt.trackedNone": "There were no bound files to compare in this check; checks, references and non-local evidence are never rerun automatically.",
        "receipt.recheck": "Recheck local files",
        "receipt.recheckWorking": "Rechecking…",
        "receipt.recheckNoHost": "This host provides no recheck entry point.",
        "receipt.void": "Void acceptance",
        "receipt.voidWorking": "Voiding…",
        "receipt.voidNoHost": "This host provides no void entry point.",
        "receipt.voidConfirm": "Voiding returns this acceptance to unverified (the item stays done); the original verdict and receipt remain for audit. Void it?",
        "receipt.voidConfirmButton": "Confirm void",
        "receipt.voidCancel": "Cancel",
        "receipt.voided": "Acceptance voided",
        "receipt.voidedOriginal": "Original verdict: {verdict}",
        "receipt.voidedBy": "{byType} {by} · {time}",
        "receipt.voidNote": "Void reason: {note}",
        "receipt.voidedHint": "Voided. The item is unverified again and this revision can be accepted anew.",
        "receipt.details": "View receipt source",
        "receipt.fileStatus.bound": "Bound",
        "receipt.fileStatus.unverifiable": "Unverifiable",
        "receipt.fileStatus.skipped": "Excluded",
        "receipt.checkStatus.same": "same",
        "receipt.checkStatus.changed": "changed",
        "receipt.checkStatus.missing": "missing",
        "receipt.checkStatus.unstable": "unstable read",
        "receipt.checkStatus.unavailable": "unavailable",
        "receipt.source.artifact": "Artifact",
        "receipt.source.check": "Check",
        "receipt.source.reference": "Reference",
        "receipt.reason.not_a_local_file": "not a local file",
        "receipt.reason.outside_cwd": "outside the workspace",
        "receipt.reason.symlink": "symlink, not followed",
        "receipt.reason.not_regular_file": "not a regular file",
        "receipt.reason.missing": "file not found",
        "receipt.reason.unreadable": "unreadable",
        "receipt.reason.cwd_unavailable": "no workspace path at acceptance time",
        "receipt.reason.too_large": "over the per-file limit",
        "receipt.reason.file_limit": "over the file-count limit",
        "receipt.reason.total_limit": "over the total byte limit",
        "receipt.reason.changing": "changed while reading",
        "receipt.reason.checks_not_rerun": "declared checks are not rerun",
        "receipt.reason.reference_only": "references are not checked",
        "receipt.reason.size_limit": "over the size limit at recheck",
        "receipt.sha": "SHA-256 {hash}",
        "receipt.bytes": "{bytes} bytes",
        "receipt.recheckFailed": "Recheck failed: {error}",
        "receipt.voidFailed": "Void failed: {error}",
        "receipt.recheckRecorded": "Recheck submitted.",
        "receipt.voidRecorded": "Void submitted.",
        "receipt.projectionTimeout": "The action was submitted but the host projection did not refresh in time. Reopen the work item to confirm its latest state.",
        "receipt.recheckHasNoReceipt": "This older acceptance has no receipt snapshot to recheck.",
      },
    };
    Object.keys(INBOX_MESSAGES).forEach((locale) => {
      Object.assign(MESSAGES[locale], INBOX_MESSAGES[locale]);
    });

    function interpolate(template, vars) {
      return String(template).replace(/\{(\w+)\}/g, (_, name) => (
        vars && vars[name] !== undefined && vars[name] !== null ? String(vars[name]) : "{" + name + "}"
      ));
    }

    // S-17: the host UI locale, captured by apply() from the host locale
    // service, outranks document/navigator — which can disagree with the
    // interface (Node test process, webview first paint). An explicit
    // `preferred` still wins; the slot defaults to "" (fall through).
    let hostLocaleId = "";
    function resolveLocale(preferred) {
      const raw = preferred
        || hostLocaleId
        || (typeof document !== "undefined" && document.documentElement && document.documentElement.lang)
        || (typeof navigator !== "undefined" && navigator.language)
        || "";
      return String(raw).toLowerCase().startsWith("en") ? "en" : "zh";
    }

    // Cached Intl formatters keyed by locale (S-16): avoid re-parsing the
    // locale and re-allocating a formatter on every rendered row.
    const formatterCache = { locale: null, date: null, time: null };
    function dateTimeFormatter(kind) {
      const locale = resolveLocale();
      if (formatterCache.locale !== locale) {
        formatterCache.locale = locale;
        formatterCache.date = new Intl.DateTimeFormat(locale, {
          year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false,
        });
        formatterCache.time = new Intl.DateTimeFormat(locale, { hour: "2-digit", minute: "2-digit", hour12: false });
      }
      return kind === "time" ? formatterCache.time : formatterCache.date;
    }

    function fallbackTranslator(key, vars, locale) {
      const loc = resolveLocale(locale);
      const table = MESSAGES[loc] || MESSAGES.zh;
      const template = table[key] !== undefined ? table[key] : (MESSAGES.zh ? MESSAGES.zh[key] : undefined);
      return interpolate(typeof template === "string" ? template : key, vars);
    }

    function asTranslator(t) {
      return typeof t === "function" ? t : fallbackTranslator;
    }

    function timeText(value) {
      if (value === undefined || value === null || value === "") return "—";
      const date = new Date(value);
      if (Number.isNaN(date.getTime())) return String(value);
      return dateTimeFormatter("date").format(date);
    }

    function clockText(value) {
      if (value === undefined || value === null || value === "") return "—";
      const date = new Date(value);
      if (Number.isNaN(date.getTime())) return String(value);
      return dateTimeFormatter("time").format(date);
    }

function setHostLocaleId(id) { hostLocaleId = id; }

module.exports = {
  MESSAGES,
  resolveLocale,
  asTranslator,
  timeText,
  clockText,
  setHostLocaleId,
};
      return module.exports;
    })();

    __samChunks[`./client.styles.js`] = (function () {
      var module = { exports: {} };
      var exports = module.exports;
      var require = __samRequire;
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
      return module.exports;
    })();

    __samChunks[`./client.geometry.js`] = (function () {
      var module = { exports: {} };
      var exports = module.exports;
      var require = __samRequire;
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
      return module.exports;
    })();

    __samChunks[`./client.components.js`] = (function () {
      var module = { exports: {} };
      var exports = module.exports;
      var require = __samRequire;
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
    const RECHECK_COMMAND = "sam-recheck";
    const VOID_COMMAND = "sam-void";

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
      [RECHECK_COMMAND]: {
        name: RECHECK_COMMAND,
        grammar: "<workitem id>",
        fields: ["id"],
        required: ["id"],
      },
      [VOID_COMMAND]: {
        name: VOID_COMMAND,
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

    /** Parse `/sam-recheck` or `/sam-void`: the work-item id is the only argument. */
    function parseReceiptIdInput(rawInput) {
      const text = typeof rawInput === "string" ? rawInput.trim() : "";
      const match = /^(\S+)$/.exec(text);
      if (!match) throw new TypeError("需要 <工单 id>。");
      return { id: match[1] };
    }

    /** Build the argument text sent after `/sam-recheck` by the dock. */
    function formatRecheckInput(request) {
      if (!request || typeof request !== "object") throw new TypeError("缺少复核参数。");
      const id = typeof request.id === "string" ? request.id.trim() : "";
      if (!id || /\s/.test(id)) throw new TypeError("工单 id 不能为空，也不能含空白。");
      return parseReceiptIdInput(id).id;
    }

    /** Field-level validation for a recheck payload, mirroring the dock's inline checks. */
    function validateRecheckPayload(request) {
      if (!request || typeof request !== "object") throw new TypeError("缺少复核参数。");
      const id = typeof request.id === "string" ? request.id.trim() : "";
      if (!id || /\s/.test(id)) throw new TypeError("工单 id 不能为空，也不能含空白。");
      return request;
    }

    /** Build the argument text sent after `/sam-void` by the dock. */
    function formatVoidInput(request) {
      if (!request || typeof request !== "object") throw new TypeError("缺少作废参数。");
      const id = typeof request.id === "string" ? request.id.trim() : "";
      if (!id || /\s/.test(id)) throw new TypeError("工单 id 不能为空，也不能含空白。");
      return parseReceiptIdInput(id).id;
    }

    /** Field-level validation for a void payload, mirroring the dock's inline checks. */
    function validateVoidPayload(request) {
      if (!request || typeof request !== "object") throw new TypeError("缺少作废参数。");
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
      return module.exports;
    })();

    var __samEntry = (function () {
      var module = { exports: {} };
      var exports = module.exports;
      var require = __samRequire;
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
      return module.exports;
    })();
    return __samEntry;
  },
});
