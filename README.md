# @ziyingzhishang/dsh-super-mode

「超级智能体模式」DSH 插件：两个 agent preset（模式 / 执行器）+ 4 个治理工具 + 一份工作手册。

> 只保留 preset 面。**没有 UI 面板，也不注册宿主路由**（原 `/api/sam/*` 数据源与页面已于 2026-11-22 删除，v1.0 补齐清理）。

## 装了什么

| 部件 | 说明 |
|---|---|
| preset `superagent-mode` | 「超级智能体模式」，手动选择。persona + 工具面 + `core` 子插件 |
| preset `superagent-worker` | 「超级智能体执行器」，派工给子代理用，不供手动选择 |
| `superagent-mode-core` | 挂在两个 preset 作用域内：注册 4 个工具 + 注入《工作手册》system prompt 段 |
| 工具 `rules_check` | 准入判定：explicit 放行 / 命中规则 record-only（待批）/ 未命中或规则库损坏 deny |
| 工具 `workitem` | 工单状态机 `open→assigned→working→blocked→done|failed`（终态不可回退） |
| 工具 `attention` | 待人关注项：登记 / 销账 / 列表（去重、老化、自动归档） |
| 工具 `mode_status` | 一屏健康度摘要：工单计数与焦点、关注项计数、规则库状态 |

## 安装

桌面 profile 的 `~/.dsh/profiles/desktop/package.json`：

```jsonc
{
  "dependencies": { "@ziyingzhishang/dsh-super-mode": "link:/Users/xudong/Documents/dsh-super-mode" },
  "dsh": { "profile": { "bundles": ["@ziyingzhishang/dsh-super-mode"] } }
}
```

然后 `pnpm install` 并重启 DSH（Cmd+Q → 重开）。`dsh.bundle.patch` 指向 `cordis.patch.yml`，只插入两个 preset 行。

## 状态库

默认目录 `$DSH_HOME/superagent-mode`，否则 `~/.dsh/superagent-mode`：

| 文件 | 内容 |
|---|---|
| `workitems.json` | 工单（seq 单调） |
| `attention.json` | 待关注项 |
| `rules.json` | **可选**，用户书面规则库（缺省用内置 5 条） |
| `archive/workitems-YYYY-MM.json` | 终态工单按月归档（可回查） |
| `archive/attention-YYYY-MM.json` | 已销账 / 老化归档的 attention（可回查） |

## attention 生命周期

- **去重**：同 `kind` + 同 `question` + 同 `workitemId` 的未销账项，重复登记返回原条目，不占新号。
- **老化**：> **72h** 未销账 → 不进默认列表（`attention list` 默认只回活跃项；`includeStale:true` 可取回，`mode_status` 里以 `stale` 计数呈现）。
- **自动归档**：> **7 天** 未销账 → 记一条 `resolution.action = "stale-archive"` 回执后迁入 `archive/`，不再回列表。
- **销账回执**：`attention clear` 可带 `outcome`（如 decided / verified / approved）、`note`、`sessionRef`，写入 `resolution.{action,note,sessionRef}`；不带则字段为 null。
- **列表文本**：`attention list` 先给一行「关注 N 条：活跃 A / 老化 S（最老 D 天）」，再给条目 JSON。
- **展示上限**：`mode_status` / `attention list` 的 `visible` 最多 **8** 条。
- 常量：`lib/store.js` 的 `ATTENTION_POLICY = { staleHours: 72, autoArchiveDays: 7, maxVisible: 8 }`。

## 规则库

- `rules.json` 存在且能解析 → 以用户文件为准（`source: "file"`）。
- 缺失 → 回退**内置最小规则库**（5 条只读/沉淀类：排查取证、跑测试、写文档、清理残留、记录发现；`source: "bundled"`）。
- **命中规则仍是 record-only**（不自动放行），必须开单 `authorization=规则号` 并等人批准。
- 损坏 → `deny`，理由写明 fail-closed。
- 内置规则见 `lib/rules.default.js`。

## 边界（v1.0 去重）

SAM 的 patch **不再配置** `tool-result-pruner` 的 `thresholdChars / headChars / tailChars` —— 上下文治理阈值归 Resido 所有，SAM 只管模式/工单/关注项。

## 开发

```bash
node test/smoke.mjs   # 自包含，无依赖，不碰真实状态库
```
