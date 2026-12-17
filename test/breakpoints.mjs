/**
 * S-08 responsive-breakpoint contract tests.
 *
 * The five breakpoint numbers must live only in `BREAKPOINTS` in
 * client/src/styles.js. Both generated stylesheets must take their media-query
 * widths from that object, and the geometry controller must read the same
 * object. Changing the constants in a sandboxed copy must change every
 * generated media query, proving no stale literal remains in the CSS source.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const stylesPath = path.join(root, "client/src/styles.js");
const geometryPath = path.join(root, "client/src/geometry.js");
const source = fs.readFileSync(stylesPath, "utf8");

const EXPECTED = { narrow: 700, medium: 760, compact: 620, small: 500, tiny: 360 };
const BREAKPOINTS_DECL = /const BREAKPOINTS = \{[^}]+\};/;

function evaluateStyles(js) {
  const module = { exports: {} };
  vm.runInNewContext(js, { module, exports: module.exports }, { filename: stylesPath });
  return module.exports;
}

function mediaWidths(css) {
  return [...css.matchAll(/@media\s*\(max-width:\s*(\d+)px\)/g)].map((match) => Number(match[1])).sort((a, b) => a - b);
}

const exported = evaluateStyles(source);
assert.deepEqual({ ...exported.BREAKPOINTS }, EXPECTED, "BREAKPOINTS keeps the five documented values");
const combined = `${exported.STYLE_TEXT}\n${exported.INBOX_STYLE}`;
assert.deepEqual(
  mediaWidths(combined),
  Object.values(EXPECTED).sort((a, b) => a - b),
  "generated CSS media queries cover exactly the five BREAKPOINTS values",
);
assert.equal(/__SAM_BREAKPOINT_[A-Z]+__/.test(combined), false, "no unresolved breakpoint placeholder reaches the generated CSS");

// Source-level guard: every max-width media token in styles.js must be either a
// template expression referencing BREAKPOINTS or an internal placeholder that
// is replaced from BREAKPOINTS before export. A bare numeric literal would be
// a second source of truth and is rejected.
const sourceTokens = [...source.matchAll(/@media\s*\(max-width:\s*([^)]+)\)/g)].map((match) => match[1].trim());
assert.ok(sourceTokens.length >= 5, "source contains the expected responsive media queries");
for (const token of sourceTokens) {
  assert.ok(
    /^\$\{BREAKPOINTS\.(narrow|medium|compact|small|tiny)\}px$/.test(token) || /^__SAM_BREAKPOINT_[A-Z]+__$/.test(token),
    `media breakpoint token must come from BREAKPOINTS, got: ${token}`,
  );
}

// Mutation check: changing only the constant declaration must regenerate every
// media query, so the stylesheets cannot silently keep an old width.
const changed = { narrow: 711, medium: 771, compact: 631, small: 511, tiny: 371 };
assert.ok(BREAKPOINTS_DECL.test(source), "BREAKPOINTS declaration is recognizable");
const mutatedSource = source.replace(
  BREAKPOINTS_DECL,
  `const BREAKPOINTS = { narrow: ${changed.narrow}, medium: ${changed.medium}, compact: ${changed.compact}, small: ${changed.small}, tiny: ${changed.tiny} };`,
);
const mutated = evaluateStyles(mutatedSource);
assert.deepEqual({ ...mutated.BREAKPOINTS }, changed, "mutated constants are exported as-is");
assert.deepEqual(
  mediaWidths(`${mutated.STYLE_TEXT}\n${mutated.INBOX_STYLE}`),
  Object.values(changed).sort((a, b) => a - b),
  "every generated media query follows a changed BREAKPOINTS constant",
);
assert.ok(mutated.STYLE_TEXT.includes(`@media (max-width: ${changed.medium}px)`), "STYLE_TEXT medium query follows the constant");
assert.ok(mutated.STYLE_TEXT.includes(`@media (max-width: ${changed.compact}px)`), "STYLE_TEXT compact query follows the constant");
assert.ok(mutated.INBOX_STYLE.includes(`@media (max-width: ${changed.narrow}px)`), "INBOX_STYLE narrow query follows the constant");
assert.ok(mutated.INBOX_STYLE.includes(`@media (max-width: ${changed.small}px)`), "INBOX_STYLE small query follows the constant");
assert.ok(mutated.INBOX_STYLE.includes(`@media (max-width: ${changed.tiny}px)`), "INBOX_STYLE tiny query follows the constant");

// The JS narrow-screen branch must share the constant, not duplicate 700.
const geometrySource = fs.readFileSync(geometryPath, "utf8");
assert.match(geometrySource, /innerWidth[^\n]*BREAKPOINTS\.narrow/, "geometry controller reads BREAKPOINTS.narrow");
assert.equal(/innerWidth[^\n]*<=\s*\d+/.test(geometrySource), false, "geometry controller has no hardcoded narrow-screen number");

console.log("breakpoint checks passed: CSS media queries + geometry share the single BREAKPOINTS source");
