/**
 * SAM dock radius-token contract.
 *
 * The dock surface takes the host --dsw-radius-lg token (through a semantic
 * --sam-r-dock alias), while internal pieces consume the smaller semantic
 * aliases. Full-round pills and dots opt out of the host's superellipse shape
 * with corner-shape: round; the 2px tab indicator and the 0-radius row seam
 * keep their existing geometry.
 *
 * All 46 radius-bearing rules are locked by selector + declaration below, so a
 * new hardcoded radius cannot slip in. The host defaults are fallback values in
 * the alias declarations; live --dsw-radius-* values always win.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const stylesPath = path.join(root, "client/src/styles.js");
const source = fs.readFileSync(stylesPath, "utf8");

function evaluateStyles(js) {
  const module = { exports: {} };
  vm.runInNewContext(js, { module, exports: module.exports }, { filename: stylesPath });
  return module.exports;
}

function stripComments(text) {
  return text.replace(/\/\*[\s\S]*?\*\//g, "");
}

/**
 * Tiny CSS reader: enough to walk style rules, at-rules and nested @media
 * blocks while skipping comments, quoted strings and escaped characters.
 */
function parseRules(css) {
  const roots = [];
  const stack = [];
  let preludeStart = 0;
  let i = 0;
  while (i < css.length) {
    const c = css[i];
    if (c === "/" && css[i + 1] === "*") {
      const end = css.indexOf("*/", i + 2);
      i = end < 0 ? css.length : end + 2;
      continue;
    }
    if (c === '"' || c === "'") {
      const quote = c;
      i += 1;
      while (i < css.length && css[i] !== quote) {
        if (css[i] === "\\") i += 1;
        i += 1;
      }
      i += 1;
      continue;
    }
    if (c === "{") {
      const node = { prelude: css.slice(preludeStart, i), contentStart: i + 1, children: [] };
      if (stack.length > 0) stack[stack.length - 1].children.push(node);
      else roots.push(node);
      stack.push(node);
      preludeStart = i + 1;
      i += 1;
      continue;
    }
    if (c === "}") {
      const node = stack.pop();
      assert(node, "balanced braces in SAM styles");
      node.contentEnd = i;
      preludeStart = i + 1;
      i += 1;
      continue;
    }
    if (c === ";" && stack.length === 0) {
      preludeStart = i + 1;
      i += 1;
      continue;
    }
    i += 1;
  }
  assert.equal(stack.length, 0, "balanced braces in SAM styles");

  const rules = [];
  function visit(nodes) {
    for (const node of nodes) {
      if (node.children.length > 0) {
        visit(node.children);
        continue;
      }
      const selector = stripComments(node.prelude).replace(/\s+/g, " ").trim();
      if (!selector || selector.startsWith("@")) continue;
      const body = stripComments(css.slice(node.contentStart, node.contentEnd));
      const declarations = [];
      for (const chunk of body.split(";")) {
        const part = chunk.trim();
        if (!part) continue;
        const colon = part.indexOf(":");
        assert(colon > 0, "declaration has a colon: " + part);
        declarations.push({
          property: part.slice(0, colon).trim(),
          value: part.slice(colon + 1).trim().replace(/\s+/g, " "),
        });
      }
      rules.push({ selector, declarations });
    }
  }
  visit(roots);
  return rules;
}

const RADIUS_PROPS = new Set([
  "border-radius",
  "border-top-left-radius",
  "border-top-right-radius",
  "border-bottom-left-radius",
  "border-bottom-right-radius",
]);
const isRadius = (declaration) => RADIUS_PROPS.has(declaration.property);

function allowedRadiusValue(value) {
  if (value === "2px 2px 0 0" || value === "999px" || value === "50%") return true;
  return value
    .split(/\s+/)
    .every((part) => part === "0" || /^var\(--sam-r-(dock|block|action|control|chip)\)$/.test(part));
}

const styleModule = evaluateStyles(source);
const styleText = styleModule.STYLE_TEXT;
const inboxStyle = styleModule.INBOX_STYLE;
assert.equal(typeof styleText, "string", "STYLE_TEXT export");
assert.equal(typeof inboxStyle, "string", "INBOX_STYLE export");

const rules = [...parseRules(styleText), ...parseRules(inboxStyle)];

// --- Semantic aliases: one source of truth for every internal radius. -------
const ALIASES = {
  "--sam-r-dock": ["--dsw-radius-lg", "16px"],
  "--sam-r-block": ["--dsw-radius-md", "12px"],
  "--sam-r-action": ["--dsw-radius-md", "12px"],
  "--sam-r-control": ["--dsw-radius-sm", "8px"],
  "--sam-r-chip": ["--dsw-radius-xs", "4px"],
};
const aliasDeclarations = rules.flatMap((rule) =>
  rule.declarations
    .filter((declaration) => declaration.property.startsWith("--sam-r-"))
    .map((declaration) => ({ selector: rule.selector, ...declaration })),
);
assert.deepEqual(
  aliasDeclarations.map((declaration) => declaration.property).sort(),
  Object.keys(ALIASES).sort(),
  "exactly the five semantic radius aliases are declared",
);
assert.ok(
  aliasDeclarations.every((declaration) => declaration.selector === ".sam-panel"),
  "semantic radius aliases live on the .sam-panel base rule and are inherited by every internal piece",
);
for (const declaration of aliasDeclarations) {
  const [token, fallback] = ALIASES[declaration.property];
  assert.equal(
    declaration.value,
    `var(${token}, ${fallback})`,
    `${declaration.property} follows the host token with its matching fallback`,
  );
}
assert.equal(/--dsw-radius-panel/.test(`${styleText}\n${inboxStyle}`), false, "the dock uses --dsw-radius-lg, not --dsw-radius-panel");

// --- All radius-bearing rules, by semantic role. ----------------------------
const BLOCK = [
  ".sam-panel .artifact",
  ".sam-panel .review-form textarea",
  ".sam-panel .sam-feedback",
  ".sam-panel .samx-feedback",
  ".sam-panel .samx-banner",
  ".sam-panel .samx-row",
  ".sam-panel .samx-row.is-leaving",
  ".sam-panel .samx-record",
  ".sam-panel .samx-rework",
  ".sam-panel .samx-receipt",
];
const ACTION = [
  ".sam-panel .btn-accept, .sam-panel .btn-reject, .sam-panel .btn-ghost",
  ".sam-panel .samx-btn",
  ".sam-panel .samx-foot .review-form .btn-accept, .sam-panel .samx-foot .review-form .btn-reject",
];
const CONTROL = [
  ".sam-panel .sam-resizer:focus-visible",
  ".sam-panel .evidence-row",
  ".sam-panel .file-icon",
  ".sam-panel .sam-collapse",
  ".sam-panel .samx-mark",
  ".sam-panel .samx-collapse",
  ".sam-panel .samx-back",
  ".sam-panel .samx-note-toggle",
  ".sam-panel .artifact-feedback",
  ".sam-panel .samx-receipt-confirm",
  ".sam-panel .samx-receipt-raw",
];
const CHIP = [".sam-panel .evidence-kind", ".sam-panel .samx-related-link"];
const FULL_ROUND = {
  ".sam-panel .sam-resizer::before": "999px",
  ".sam-panel .sam-count::before": "50%",
  ".sam-panel .evidence-badge": "999px",
  ".sam-panel .timeline li::before": "50%",
  ".sam-panel .decision-result .result-mark": "50%",
  ".sam-panel .samx-tab-n": "999px",
  ".sam-panel .samx-status": "50%",
  ".sam-panel .samx-pill, .sam-panel .samx-badge": "999px",
  ".sam-panel .samx-empty-icon": "50%",
  ".sam-panel .artifact-badge": "999px",
  ".sam-panel .samx-receipt-chip": "999px",
};
const INDICATORS = [
  '.sam-panel .samx-tab[aria-selected="true"]::after',
  '.sam-panel .samx-detail-tab[aria-selected="true"]::after',
];
const SCROLLBARS = [
  ".sam-panel .samx-list::-webkit-scrollbar-thumb, .sam-panel .samx-detail-scroll::-webkit-scrollbar-thumb",
];

const expected = new Map();
for (const selector of BLOCK) expected.set(selector, { radii: ["border-radius: var(--sam-r-block)"], round: false });
for (const selector of ACTION) expected.set(selector, { radii: ["border-radius: var(--sam-r-action)"], round: false });
for (const selector of CONTROL) expected.set(selector, { radii: ["border-radius: var(--sam-r-control)"], round: false });
for (const selector of CHIP) expected.set(selector, { radii: ["border-radius: var(--sam-r-chip)"], round: false });
expected.set(".sam-panel", { radii: ["border-radius: var(--sam-r-dock)"], round: false });
expected.set(".sam-panel .samx-leaving-bar", {
  radii: ["border-radius: 0 0 var(--sam-r-block) var(--sam-r-block)"],
  round: false,
});
expected.set(".sam-panel .samx-tab", {
  radii: ["border-radius: var(--sam-r-action) var(--sam-r-action) 0 0"],
  round: false,
});
expected.set(".sam-panel .samx-detail-tab", {
  radii: ["border-radius: var(--sam-r-action) var(--sam-r-action) 0 0"],
  round: false,
});
expected.set(".sam-panel .samx-related-note", {
  radii: ["border-radius: 0 var(--sam-r-control) var(--sam-r-control) 0"],
  round: false,
});
expected.set(".sam-panel .samx-row + .samx-row", {
  radii: ["border-top-left-radius: 0", "border-top-right-radius: 0"],
  round: false,
});
for (const [selector, value] of Object.entries(FULL_ROUND)) {
  expected.set(selector, { radii: [`border-radius: ${value}`], round: true });
}
for (const selector of [...INDICATORS, ...SCROLLBARS]) {
  expected.set(selector, {
    radii: [`border-radius: ${selector.includes("scrollbar") ? "999px" : "2px 2px 0 0"}`],
    round: false,
  });
}

const actualRadiusRules = rules.filter((rule) => rule.declarations.some(isRadius));
assert.equal(actualRadiusRules.length, 46, "46 rules carry border-radius declarations");
assert.equal(
  actualRadiusRules.reduce(
    (count, rule) => count + rule.declarations.filter(isRadius).length,
    0,
  ),
  47,
  "45 shorthand radii plus the two zero longhands on the adjacent-row seam",
);
assert.deepEqual(
  actualRadiusRules.map((rule) => rule.selector).sort(),
  [...expected.keys()].sort(),
  "every radius-bearing rule is classified; new raw radii fail this contract",
);

for (const rule of actualRadiusRules) {
  const target = expected.get(rule.selector);
  assert(target, `unclassified radius rule: ${rule.selector}`);
  const radii = rule.declarations.filter(isRadius).map((declaration) => `${declaration.property}: ${declaration.value}`);
  assert.deepEqual(radii, target.radii, `radius declarations for ${rule.selector}`);
  assert.ok(
    rule.declarations.filter(isRadius).every((declaration) => allowedRadiusValue(declaration.value)),
    `${rule.selector} uses only a semantic token, 0, the 2px indicator line, or a full-round value`,
  );

  const cornerShapes = rule.declarations
    .filter((declaration) => declaration.property === "corner-shape")
    .map((declaration) => declaration.value);
  assert.deepEqual(
    cornerShapes,
    target.round ? ["round"] : [],
    `${rule.selector} ${target.round ? "opts out with corner-shape: round" : "keeps the host's default superellipse shape"}`,
  );
}

// The once-hardcoded dock radius and its collapsed-state override are gone.
assert.equal(/(?:15|14)px/.test(actualRadiusRules.flatMap((rule) => rule.declarations.filter(isRadius)).map((declaration) => declaration.value).join(" ")), false, "no leftover 15px/14px raw dock radii");
const collapsedRules = rules.filter((rule) => rule.selector.includes(".sam-panel.is-collapsed"));
assert.ok(collapsedRules.length > 0, "collapsed-state rules are present");
assert.ok(collapsedRules.some((rule) => rule.selector === ".sam-panel.is-collapsed"), "the collapsed root rule exists");
assert.ok(
  collapsedRules.every((rule) => rule.declarations.every((declaration) => !isRadius(declaration))),
  "collapsed state never overrides the dock radius, so its corners stay aligned with the expanded state",
);

console.log(
  `radius-token checks passed: 5 aliases, 46 radius rules / 47 declarations, ${Object.keys(FULL_ROUND).length} full-round exceptions, no collapsed override`,
);
