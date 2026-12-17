# ADR-0004: client.js 单体拆分构建方案 — 加载器 chunk 协议取证与零依赖装配

**状态:** 已接受（Accepted）
**日期:** 2026-12-17
**决策者:** arch（架构 ADR 与几何适配重构）
**关联发现:** S-03（client.js 3119 行单体拆分，前置）· 走查基线 `791109c9eaff0514d2598c91fdfba7863f7bfed4`
**相关 ADR:** ADR-0001（`geometry.js` 落点与之协同）、ADR-0002/0003

## 背景

`client.js` 是一个无构建步骤的 3119 行单文件：顶部 `window.__ModuleLoader__.load({ id, factory })`
注册，`factory(require)` 内仅 `require("react")`，把 i18n 字典（L20–413）、样式与断点（L416–914）、
几何引擎 `SamPanelGeometry`（L1773–2406）、主组件与桥接（L2406–3119）全部塞进一个闭包。

拆分前必须回答一个前置问题：**DSH 宿主浏览器端的 client 模块加载器，除了单入口 `client.js` 之外，
是否支持同包多个文件（相对/子路径加载）？** 若支持，则拆成多文件 chunk；否则零依赖构建仍须拼回单文件。

## 取证结论：加载器支持多文件，但机制是「命名 chunk」而非任意相对导入

### 结论

**支持多文件。** 宿主 `@deepseek-ai/dsh-client-modules` 实现了一个惰性 CJS 模块表
（`ClientModuleSystem`），同包多文件走**命名 chunk**协议，不是 Node/打包器那种任意相对路径解析。

### 硬约束（可复验）

1. **chunk 文件名必须匹配** `client.<name>.js`：

   `src/chunks.ts:14`
   ```ts
   export const CLIENT_CHUNK_FILE = /^client\.[A-Za-z0-9][A-Za-z0-9._-]*\.js$/
   ```

2. **相对 specifier 只识别 `./client.<name>.js`**，其它任何 specifier 都不是 chunk：

   `src/client/system.ts:57-61`
   ```ts
   function chunkFileOf(specifier) {
     const fileName = specifier.slice(2)
     return specifier.startsWith('./') && CLIENT_CHUNK_FILE.test(fileName) ? fileName : undefined
   }
   ```

3. **同步 `require("./client.x.js")` 只解析「已注册的同包 chunk」**，不是加载动作：

   `src/client/system.ts:488-503`
   ```ts
   // A synchronous `./client.<name>.js` request resolves only a chunk of the
   // same package that is already registered.
   const resolve = (spec) => {
     if (spec.startsWith('./')) return this.requireChunk(ownerId, spec)
     const id = this.resolveModuleId(spec)
     ...
   }
   ```

   真正的「下载 + 注册」由两条路径触发：
   - **入口 eager**：入口注册对象的 `deps` 列表 → `arriveChunks`（`system.ts:332-344`）在入口
     factory 物化**之前**把每个 chunk 脚本下载并注册，于是入口里同步 `require("./client.x.js")` 命中。
   - **惰性**：`require.async("./client.x.js", { deps: [...] })` → `importChunk`（`system.ts:540-560`）。

4. **chunk 的 HTTP 地址**由入口的 one-resource URL 派生：`/{packageId}/{fileName}?rev=...`，
   即宿主按 `/{id}/client.<name>.js` 直接服务包目录下的 chunk 文件：

   `src/client/system.ts:95-108`
   ```ts
   function chunkUrl(row, fileName, rev) {
     // resource must be `${row.id}/client.js`; chunk → `${url.slice(0, resourceStart)}/${row.id}/${fileName}?...`
   }
   ```

5. **注册形态**（每个 chunk 是独立脚本，自注册一次；重复执行抛「duplicate factory registration」）：

   `src/client/system.ts:252-282`，字段：`id`（包 id）、`chunk`（`client.<name>.js`）、
   `deps`（`./client.<name>.js` 列表）、`factory(require)`、可选 `provides`（仅 `immediately` 层入口可提供，
   `system.ts:293-300`）、可选 `meta`。

### 实例证据：宿主内置 `dsh-client-ui-primitives` 已用此机制

`~/Documents/deepseek-harness/default-workspace/.host-cache/dsh-client-ui-primitives/lib/`
下有入口 `client.js` 与数十个 `client.<lang>.js` chunk（`client.sql.js`、`client.python.js`…）。
`client.sql.js` 的真实注册：

```js
window.__ModuleLoader__.load({
  id: `@deepseek-ai/dsh-client-ui-primitives`,
  chunk: `client.sql.js`,
  deps: [`./client.rolldown-runtime.js`],
  factory: require => {
    var module = { exports: {} };
    var exports = module.exports;
    const require_rolldown_runtime = require("./client.rolldown-runtime.js");
    var sql_exports = require_rolldown_runtime.n({ default: () => sql_default });
    ...
    return module.exports;
  },
});
//# sourceMappingURL=client.sql.js.map
```

其入口用 `require.async('./client.python.js', { deps: ['./client.c.js', ...] })` 惰性拉取按需 chunk。
该插件由 rolldown 的 client 预设构建（证据：`require_rolldown_runtime`、`sourceMappingURL`、`n`/`t` getter）。
`src/chunks.ts` 注释确认「client build preset / host chunk route / closure check / worker packer」四方共享
`CLIENT_CHUNK_FILE` 这一命名约定。

## 决策

### 选定方案：多文件 chunk（加载器原生）+ 单文件拼接作为同源回退

1. **目标形态 = 多文件 chunk**：入口 `client.js` + 四个 `client.<name>.js` chunk。这是宿主原生的、
   被内置插件验证过的机制，无需打包器。
2. **零依赖装配**：不引入 rolldown/任何依赖，用一个纯 Node `.mjs` 脚本把拆分后的源码模块
   顺序装配成「入口 + chunk」各文件，注入上述注册样板。
3. **单文件拼接 = 强制回退模式**：当前 `test/client.mjs:36-39` 的 mock require 断言 factory 只被
   以 `"react"` 调用：

   ```js
   const client = specification.factory((name) => {
     assert.equal(name, "react");
     return React;
   });
   ```

   多文件入口会先 `require("./client.i18n.js")`，该断言即失败。因此：
   - **本前置任务不改 test/client.mjs**（S-05/S-12b 正在用它），多文件形态落地前必须先做两件事——
     (a) S-03 正式实施时把测试的 require mock 升级为「相对 chunk 也解析」的解析器；(b) 把 chunk 文件加入
     `package.json#files`（宿主按 `/{id}/client.<name>.js` 服务，需打包进 npm 包）。
   - 在此之前，构建脚本默认产出**单文件 `client.js`**（拼接模式，`require("react")` 仍是唯一外部依赖），
     保证 `npm test` 与 `verify:ui` 全绿且可回退。两种形态共享同一份拆分源码。

### 模块边界

拆分后源码目录（`client/src/`，由构建脚本装配；`client.js` 与 chunk 均为产物）：

| 模块 | 源文件 | 内容（对应现 client.js 行段） | 暴露给其它模块的导出 |
| --- | --- | --- | --- |
| i18n | `client.i18n.mjs` | MESSAGES/EXTRA_MESSAGES/INBOX_MESSAGES、`resolveLocale`、`formatterCache`、`fallbackTranslator`（L20–413、L915–1000） | `MESSAGES`、`resolveLocale` |
| styles | `client.styles.mjs` | `STYLE_TEXT`、`INBOX_STYLE`、`BREAKPOINTS`（L416–914） | `STYLE_TEXT`、`INBOX_STYLE`、`BREAKPOINTS` |
| geometry | `client.geometry.mjs` | `SamPanelGeometry` + DOM 遍历/测量（L1773–2406；落点对齐 ADR-0001） | `SamPanelGeometry` |
| components | `client.components.mjs` | `SamWorkitemDock`、`SamWorkitemDetails`、`workitemBucket`、`sortedWorkitems`、`dockSummary`、`timestampKey`、`createAcceptanceSubmitter`、`createEndSubmitter`、`createArtifactOpener`、`artifactTarget`、`fileAddressFor`、`PROJECTION_KEY`（L2406–3119 去 `apply`） | 上述符号 |
| entry | `client.entry.mjs` → 产出 `client.js` | 注册 `__ModuleLoader__.load({ id, deps, factory })`；factory 内 `require("./client.*.js")`（chunk 模式）或内联（拼接模式）后装配 `exports`；`apply(ctx)` + `inject` | 与现状完全一致的 `exports` |

**导出契约（不可破坏）**：入口 factory 必须返回与现状逐字段相同的 `exports`。定稿契约共 31 项
（ADR 成文时基线为 19 项，S-05 几何适配、S-12b 命令契约内联、S-09 派生几何落地后扩充至 30 项；
rework 特性并发合入后增 `createReworkSubmitter`，共 31 项）：

`inject`、`apply`、`MESSAGES`、`PROJECTION_KEY`、`STYLE_TEXT`、`INBOX_STYLE`、`BREAKPOINTS`、
`resolveLocale`、`timeText`、`clockText`、`timestampKey`、`workitemBucket`、`sortedWorkitems`、
`dockSummary`、`SamWorkitemDock`、`SamWorkitemDetails`、`createAcceptanceSubmitter`、
`createEndSubmitter`、`createReworkSubmitter`、`createArtifactOpener`、`artifactTarget`、`fileAddressFor`、
`HostGeometryAdapter`、`SamPanelGeometry`、`derivePanelGeometry`、`PANEL_HEIGHT_STORAGE_KEY`、
`PANEL_COLLAPSED_STORAGE_KEY`、`readPanelHeightPreference`、`writePanelHeightPreference`、
`readPanelCollapsedPreference`、`writePanelCollapsedPreference`。

DSH 运行时只用 `inject`/`apply`，其余供 `test/client.mjs` 与 `tools/build-client.mjs --check` 断言。

### 构建脚本接口（零依赖）

新文件 `tools/build-client.mjs`，纯 Node ESM，无任何 npm 依赖：

```text
node tools/build-client.mjs [--mode chunks|single] [--check] [--manifest client/client.manifest.json]
```

- 输入：`client/src/*.mjs`（拆分源码）+ `client/client.manifest.json`（模块名 → 文件名/排序/所属 chunk）。
- 输出：
  - `single`（默认）：把各模块按序拼接进 `client.js` 入口 factory，模块间以「模块表 + 局部命名」传递，
    **不产生任何 `./` 相对 require**；`require("react")` 保持唯一外部。
  - `chunks`：产出 `client.js`（入口，`deps` 列全部 chunk）+ 每个 `client.<name>.js`
    （`__ModuleLoader__.load({ id, chunk, deps, factory })` 样板，末尾 `return module.exports`）。
- `--check`：解析现有 `client.js` 的注册形态（`id`、`factory`、是否仅 `require("react")`），用于
  在改造前锁定现状契约，防止拆分静默改变导出。

样板（chunk 模式，与宿主内置一致）：

```js
// client.i18n.js（产物）
window.__ModuleLoader__.load({
  id: `@ziyingzhishang/dsh-super-mode`,
  chunk: `client.i18n.js`,
  factory: require => { /* 内联 client.i18n.mjs 体 */ return module.exports; },
});

// client.js（入口，产物）
window.__ModuleLoader__.load({
  id: `@ziyingzhishang/dsh-super-mode`,
  deps: [`./client.i18n.js`, `./client.styles.js`, `./client.geometry.js`, `./client.components.js`],
  factory: require => {
    const React = require("react");
    const i18n = require("./client.i18n.js");
    /* …装配 exports，含 apply/inject … */
    return exports;
  },
});
```

### 校验与回退

1. **导出/行为不变**：`npm test` 全绿（`test/client.mjs` 逐字段断言导出与渲染行为）。
   - 拼接模式下当前 `test/client.mjs` 无需改动即可通过（`require("react")` 唯一外部）。
   - chunk 模式下，需在 S-03 正式实施时同步把 `test/client.mjs:36-39` 的 require mock 升级为
     「`./client.*.js` 也返回对应 chunk 导出、其余仍是 `react`」的解析器——这一步与本 ADR 一起
     作为 S-03 的验收项，而非本前置任务。
2. **npm pack 清单**：chunk 模式必须把 `client.*.js` 纳入 `package.json#files`；用
   `npm pack --dry-run` 断言产物含入口与全部 chunk。
3. **`verify:ui` 回归**：`npm run verify:ui`（离线 CDP 布局 1440/375）无回归；DOM 渲染完整性按既定
   「先确认 palcards/swatches 数量正常、无 console error」门禁（不做单一静态截图断言）。
4. **可回退**：`--mode single` 产出与拆分前行为等价的单文件 `client.js`；git 仅改动 `client.js`（产物）
   与 `client/src`、`tools/build-client.mjs`，回退即还原 `client.js` 单文件即可。

## 实施注记（2026-12-17 · S-03 前置装配器已落地）

`tools/build-client.mjs` 已从「计划原型」升级为真实装配器，`test/build-client.mjs` 用合成 fixture 验证。
落地时对装配协议做了两处收紧，正式拆分（S-03）以此为准：

1. **源文件为 CommonJS 模块体（`.js`），非 ESM `.mjs`**。理由：宿主 chunk 的既有样板（ADR 证据里的
   `rolldown` 产物）就是 CJS 体——`var module={exports:{}}; var exports=module.exports;` 包一层、
   末尾 `return module.exports`。零依赖装配器把源码体**逐字节包裹**即可，无需 ESM→CJS 转译器。源文件约定：
   - 对外 API 用 `module.exports = { … }`；
   - 跨模块引用用 `require("./client.<name>.js")`（固定 chunk specifier）；
   - 外部依赖只有 `require("react")`；
   - **模块体仅声明、无顶层副作用**（因为 `--check`/契约校验会用 node `Function` 求值每个模块体）。
2. **single 模式的跨模块接线 = 本地 `__samRequire` shim + 模块 IIFE 表**，不产生任何 `./` 相对 require：
   `__samRequire = (spec) => (spec === "react" ? require("react") : __samChunks[spec])`，每个模块按拓扑序
   求值为 `__samChunks["./client.x.js"]`，入口也作为末位 IIFE 求值并 `return __samEntry`。外层 factory 的
   `require` 因此**只被 "react" 命中**，`test/client.mjs` 的既有断言无需改动即可通过。
3. **导出契约校验是硬门禁**：发射前用 node 内置 `Function` 按拓扑序求值每个模块体，逐模块比对
   manifest 声明的 `exports`，缺一个导出即报 `export contract violation`（合成 fixture 已覆盖）。
4. **确定性**：产物不含时间戳/随机数，模块按 manifest 拓扑序发射，重复构建字节一致。

## 实施完成（2026-12-17 · S-03/S-07 正式拆分落地）

拆分已实施，`client.js` 由 `--mode single` 重新生成（禁手改产物），拆分源码落 `client/src/*.js`：

| 模块 | 源文件 | 最终导出（manifest 锁定） |
| --- | --- | --- |
| i18n | `client/src/i18n.js` | `MESSAGES`、`resolveLocale`、`asTranslator`、`timeText`、`clockText`、`setHostLocaleId` |
| styles | `client/src/styles.js` | `STYLE_TEXT`、`INBOX_STYLE`、`BREAKPOINTS` |
| geometry | `client/src/geometry.js` | `SamPanelGeometry`、`derivePanelGeometry`、`HostGeometryAdapter`、`PANEL_HEIGHT_MIN`、`PANEL_HEIGHT_STORAGE_KEY`、`PANEL_COLLAPSED_STORAGE_KEY`、`readPanelHeightPreference`、`writePanelHeightPreference`、`readPanelCollapsedPreference`、`writePanelCollapsedPreference` |
| components | `client/src/components.js` | `SamWorkitemDock`、`SamWorkitemDetails`、`workitemBucket`、`sortedWorkitems`、`dockSummary`、`timestampKey`、`createAcceptanceSubmitter`、`createEndSubmitter`、`createReworkSubmitter`、`createArtifactOpener`、`artifactTarget`、`fileAddressFor`、`PROJECTION_KEY` |
| entry | `client/src/entry.js` → `client.js` | 上方「导出契约」31 项 |

依赖方向：`entry → {i18n, styles, geometry, components}`、`components → {i18n, geometry}`、
`geometry → {styles}`、`i18n/styles` 无依赖。entry 只保留 `apply`/`inject` 装配与对外导出，`i18n`/`styles`/
`geometry`/`components` 体各自独立，跨模块引用仅 `require("./client.<name>.js")`（chunk 模式）或本地
`__samRequire`（single 模式），外部依赖仍仅 `require("react")`。

发射修正：模块体**逐字节原样包裹、不重缩进**（`bodyLines`），否则 `INBOX_STYLE` 多行模板字面量的
CSS 行会被整体右移、注入样式字节漂移。`test/build-client.mjs` 新增真实 `client/src` 构建 + 目录契约 +
与已提交 `client.js` 的 `STYLE_TEXT`/`INBOX_STYLE`/`BREAKPOINTS` 字节等价断言，作为防回归门禁。

**发布形态**：默认 `single` 模式，运行时产物仅 `client.js`（已在 `package.json#files`）；源码
`client/src/` 仅仓库内（构建时输入），不随包发布。切换 `chunks` 模式时须按上文把 `client.<name>.js`
纳入 `files` 并用 `npm pack --dry-run` 断言含入口与全部 chunk。

**验证（S6 全绿）**：`node test/build-client.mjs`、`node tools/build-client.mjs --check`、`npm test`
（含 `test/client.mjs` 逐字段导出断言）、`npm run verify:ui`（64/64）、`npm pack --dry-run`（136 文件）。

### WI-338 差分复核（2026-12-17 续）

按 GAP-ANALYSIS 的 S-03 要求补做一次冻结基线差分：`node tools/verify-split-equivalence.mjs`
用 `git archive` 取 `75a53a0`（拆分前）与 `64dc421`（拆分提交）并双跑行为脚本，结果落
`docs/benchmarks/s03-split-equivalence.json`（13 区 73 检：58 过 / 15 差，**exit 1，不判等价**）。

- 一致部分：双方共有的 30 个导出的类型/元数、`STYLE_TEXT`、`BREAKPOINTS`、storage keys、全部纯函数
  transcript、preferences/locale/geometry/bridges、acceptance/end 行为；列表快照（6 组）与
  pending/accepted/legacy 详情快照一致。
- 差异全部来自**同一提交混入了 `/sam-rework` 的客户端半边**（post `client.js` 中 rework 202 次，
  pre 0 次）：新增 `createReworkSubmitter`、每 locale 20 个 `rework.*` 文案与 `INBOX_STYLE` 规则、
  inlined `REWORK_COMMAND` 契约、拒绝/混合详情的返工 UI 与多出的一个 hook。该提交的 host 半边
  （`core/rework-command.js`、`lib/command-contract.js` 重生成、i18n snapshot）到 `f489b6b` 才补齐。
- 因此 **`64dc421` 本身 `npm test` 有 2 项红**（`test/client.mjs` 的 inlined-contract 断言与
  `test/i18n-keys.mjs` 的 key 快照）；不是拆分导致的行为回归，但说明该提交不是「只做等价重构」的
  可 bisect 提交。当前 HEAD 已全部绿，本轮不擅自重写历史；`tools/verify-split-equivalence.mjs`
  是一次性人工证据工具（默认 exit 1），不接入 `npm test` 门禁。

## 相关决策

- S-03 正式实施 = 按本 ADR 落地拆分 + 构建脚本 + 测试 require mock 升级 + `files` 增补 chunk。
- ADR-0001（`HostGeometryAdapter`）——`geometry.mjs` 的落点与之协同，geometry 拆出后 adapter 归属该模块。
- S-05 / S-12b 正在并发改动 `client.js`，本 ADR 的拆分以二者定稿后的 `client.js` 为基线执行。
- S-31（CDP 验证套件不在 `npm test`）——回归门依赖 `npm run verify:ui`。
