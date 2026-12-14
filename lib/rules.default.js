/**
 * 内置最小规则库：用户尚未写 ~/.dsh/superagent-mode/rules.json 时生效。
 * 只覆盖「只读取证 / 测试复现 / 写文档 / 清理残留 / 记录发现」五类低风险工作。
 * 命中规则仍为 record-only（不自动放行），必须开单并等人批准后才执行。
 * 用户自建 rules.json 时以用户文件为准（source=file）。
 */
export const DEFAULT_RULES = Object.freeze({
  version: 1,
  rules: Object.freeze([
    {
      id: "R-READ",
      describe: "只读取证：读代码、查日志、定位问题",
      keywords: ["排查", "定位", "读一下", "看下代码", "review", "investigate", "diagnose"],
    },
    {
      id: "R-TEST",
      describe: "跑测试 / 复现验证",
      keywords: ["跑测试", "测试一下", "复现", "验证一下", "smoke test", "npm test"],
    },
    {
      id: "R-DOC",
      describe: "写文档 / 总结 / 说明",
      keywords: ["写文档", "写个说明", "总结一下", "整理成文档", "readme"],
    },
    {
      id: "R-CLEAN",
      describe: "清理死代码 / 残留",
      keywords: ["死代码", "清理残留", "无用代码", "dead code", "unused"],
    },
    {
      id: "R-NOTE",
      describe: "记录发现 / 登记问题",
      keywords: ["记一下", "登记", "记录一下", "备注一下"],
    },
  ]),
});
