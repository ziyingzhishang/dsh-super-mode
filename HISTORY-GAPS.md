# HISTORY-GAPS — 无法恢复的工单历史

> v1.0.2 Phase1 的诚实声明：以下缺口不会被补造。

## 缺口

- 审计时（2026-12-14）`workitems.json` 的 `seq=291`，但现存记录（当前文件 + 归档）只有 92 条。
- 因此 **WI-1 .. WI-199 共 199 条永久缺失**；编号不是时间线，无法从现有文件还原标题、状态、结果或 before/after。
- 写 `HISTORY-GAPS.md` 时的只读核对：`seq=292`，当前 + `archive/workitems-*.json` 去重后 93 条（比审计时多出的 WI-292 是审计后的新工单），缺口仍为 199 条。
- 旧 attention 的销账 / 归档历史同样没有事件级 before/after；只有迁移时的文件快照摘要。

## 迁移能锚定什么

`npm run bootstrap` 会写**一条** `baseline.import` 事件，内容包括当时 `workitems.json` / `attention.json` 的 SHA-256、字节数、seq、count。

- 它只能证明「迁移时的这两个文件长得是这样」。
- 它不是逐条旧工单事件，不能恢复缺失的 199 条，也不能证明旧状态此前如何变化、由谁变更。
- 已有事件时 bootstrap 幂等，不会覆盖原 baseline、不会新增补造工单。
- 没有外部锚点时，持写权限者可连同哈希链一起重算，因此链也只是有限的 tamper-evident 工具（详见 README）。

## 缺口之后的记录

从 baseline 之后，`workitem.open` / 状态迁移 / `attention.open` / clear / archive 会追加到 `events.jsonl`，带 `seq`、`actor`、`activity`、`target`、`before`、`after`、`prevHash`、`hash`。查询方法：

```bash
npm run verify -- ~/.dsh/superagent-mode
```

已知限制（包括状态写入与事件追加之间崩溃的间隙）见 README「事件链与写一致性」。
