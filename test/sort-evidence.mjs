/**
 * S-16 sort evidence (differential, deterministic, dependency-free).
 *
 * The previous `sortedWorkitems` (791109c, client.js) re-parsed both
 * timestamps on every comparator call:
 *
 *   const leftAt = Date.parse(left && left.updatedAt ? left.updatedAt : "") || 0;
 *   const rightAt = Date.parse(right && right.updatedAt ? right.updatedAt : "") || 0;
 *   if (rightAt !== leftAt) return rightAt - leftAt;
 *   return String(right && right.id ? right.id : "").localeCompare(String(left && left.id ? left.id : ""));
 *
 * The current implementation decorates first (timestampKey per item) and then
 * sorts on the pre-computed `at` + `id` fields. This test proves three things
 * on 10,000 items, not just the three-item fixture in test/client.mjs:
 *
 *   1. the full ordering matches a reference comparator copied from 791109c,
 *      item-by-item and including every tie;
 *   2. the comparator hot path no longer calls Date.parse (call count == n,
 *      against ~2 per comparison for the old comparator);
 *   3. the old numeric/date semantics are preserved (missing, invalid, numeric
 *      epoch, "0", offsets, pre-epoch dates, special-character ids, stable
 *      ties for duplicate ids and canonically equivalent ids).
 *
 * `createSortEvidenceDataset`, `referenceSort` and `loadCurrentSortClient`
 * are exported for tools/bench-sort-order.mjs so the benchmark measures the
 * exact same 10,000-item fixture.
 */
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { pathToFileURL } from "node:url";

// Date.parse of local-form strings ("0", "2024-01-01 00:00:00") depends on TZ.
// Pin UTC so the transcript is identical on every machine; the old and the new
// comparator both run in this same process, so this only removes ambient drift.
process.env.TZ = "UTC";

export const SORT_EVIDENCE_SIZE = 10000;

const MINUTE = 60000;
const HOUR = 3600000;
const DAY = 86400000;
const PAD = (value, width = 5) => String(value).padStart(width, "0");

// IDs deliberately carry characters that stress the tie-break (localeCompare):
// slashes, quotes, backslashes, newlines, tabs, emoji, CJK, decomposed accents,
// zero-width joiners, angle brackets, percent escapes, ampersands, ...
const SPECIAL_ID_BUILDERS = [
  (i) => `wi/${i}/slash`,
  (i) => `wi:${i}:colon`,
  (i) => `wi#${i}#hash`,
  (i) => `wi?${i}=q`,
  (i) => `wi ${i} space`,
  (i) => `wi"${i}"quote`,
  (i) => `wi'${i}'apostrophe`,
  (i) => `wi\\${i}\\backslash`,
  (i) => `wi\n${i}\nnewline`,
  (i) => `wi\t${i}\ttab`,
  (i) => `wi-😀-${i}`,
  (i) => `wi-é-${i}`,
  (i) => `wi-中文-${i}`,
  (i) => `WI-UPPER-${i}`,
  (i) => `wi<${i}>angle`,
  (i) => `wi.${i}.dot`,
  (i) => `wi-${i}-e\u0301`,
  (i) => `wi-${i}-\u200bz`,
  (i) => `wi-${i}-%20`,
  (i) => `wi-${i}-&amp`,
];

function specialId(tag, i) {
  // The @tag suffix keeps ids unique across the dataset blocks while the
  // builder keeps the special characters in the localeCompare input.
  return `${SPECIAL_ID_BUILDERS[i % SPECIAL_ID_BUILDERS.length](i)}@${tag}`;
}

// Every string here is confirmed to make Date.parse return NaN under TZ=UTC.
const INVALID_TIMESTAMPS = [
  "not-a-date",
  "N/A",
  "undefined",
  "null",
  "NaN",
  "2024-99-99T99:99:99Z",
  "13/45/2024",
  "Infinity",
  "garbage",
  "hello world",
  "0xZZ",
  "2024-13-01T00:00:00Z",
];

// Boundary dates and non-ISO-but-parseable shapes. Several are ties with each
// other or with the invalid bucket (parsed === 0). Local-form values are
// deterministic because TZ is pinned to UTC.
const BOUNDARY_TIMESTAMPS = [
  "1970-01-01T00:00:00.000Z",
  "1970-01-01T00:00:00Z",
  "1969-12-31T23:59:59.999Z",
  "1969-12-31T23:59:59.000Z",
  "2024-02-29T23:59:59.999Z",
  "2023-02-28T23:59:59.999Z",
  "2023-12-31T23:59:59.999Z",
  "2025-01-01T00:00:00.000Z",
  "2024-01-01T00:00:00+14:00",
  "2024-01-01T00:00:00-12:00",
  "2024-01-01T00:00:00.000+00:00",
  "2024-01-01 00:00:00",
  "Thu, 01 Jan 2024 00:00:00 GMT",
  "2024-01-01",
  "2024-01",
  "2024",
  "0",
  " 2024-01-01T00:00:00Z ",
  "0019-01-01T00:00:00Z",
  "2024-06-01T08:00:00+08:00",
];

/**
 * Build the deterministic 10,000-item S-16 dataset. Composition:
 *
 *   4000 distinct ISO instants      (4000)
 *   20 tie groups x 100 items       (2000) - same instant, differing ids
 *   missing updatedAt (absent/undefined/null/"") (800)
 *   invalid timestamp strings       (800)
 *   numeric epochs (number + string; 0; "0")     (800)
 *   other valid formats, 4 per instant (800) - ties across formats
 *   boundary/edge timestamps        (400)
 *   duplicate-id / canonically-equal id ties (400)
 *                                                ----
 *                                                 10000
 */
export function createSortEvidenceDataset(size = SORT_EVIDENCE_SIZE) {
  if (size !== SORT_EVIDENCE_SIZE) {
    throw new RangeError(`S-16 dataset is fixed at ${SORT_EVIDENCE_SIZE} items (got ${size})`);
  }
  const items = [];
  let uid = 0;
  const add = (id, hasUpdatedAt = true, updatedAt = undefined) => {
    const item = { uid: uid++, id };
    if (hasUpdatedAt) item.updatedAt = updatedAt;
    items.push(item);
  };

  // 1) 4000 distinct parseable ISO instants, one minute apart.
  for (let i = 0; i < 4000; i += 1) {
    const id = i % 5 === 0 ? specialId("distinct", i) : `wi-distinct-${PAD(i)}`;
    add(id, true, new Date(Date.UTC(2024, 0, 1) + i * MINUTE).toISOString());
  }

  // 2) 20 groups of 100 items sharing one parsed instant (varying string forms
  //    for the same instant, so ties are on the parsed value, not the text).
  for (let g = 0; g < 20; g += 1) {
    const epoch = Date.UTC(2023, 0, 1) + g * DAY;
    const iso = new Date(epoch).toISOString();
    let ts = iso;
    if (g % 4 === 1) ts = new Date(epoch + 8 * HOUR).toISOString().replace("Z", "+08:00");
    else if (g % 4 === 2) ts = iso.replace(".000Z", "Z");
    else if (g % 4 === 3) ts = new Date(epoch - 5 * HOUR).toISOString().replace(".000Z", "-05:00");
    for (let j = 0; j < 100; j += 1) {
      let id;
      if (j < 2) id = `wi-tie-dup-${g}`; // same timestamp AND same id -> stability
      else if (j % 9 === 0) id = specialId("tie", g * 100 + j);
      else id = `wi-tie-${g}-${PAD(j, 3)}`;
      add(id, true, ts);
    }
  }

  // 3) missing updatedAt: absent property, explicit undefined, null, "".
  for (let i = 0; i < 800; i += 1) {
    const id = i % 11 === 0 ? specialId("missing", i) : `wi-missing-${PAD(i)}`;
    const mode = i % 4;
    if (mode === 0) add(id, false);
    else if (mode === 1) add(id, true, undefined);
    else if (mode === 2) add(id, true, null);
    else add(id, true, "");
  }

  // 4) invalid timestamp strings -> Date.parse NaN -> || 0 (tie at 0).
  for (let i = 0; i < 800; i += 1) {
    const id = i % 13 === 0 ? specialId("invalid", i) : `wi-invalid-${PAD(i)}`;
    add(id, true, INVALID_TIMESTAMPS[i % INVALID_TIMESTAMPS.length]);
  }

  // 5) numeric epoch semantics: numbers coerce to decimal strings, which V8
  //    Date.parse rejects (NaN -> 0) for 13-digit epochs; updatedAt:0 is falsy
  //    and the old comparator passed "" for it; the string "0" is a real date
  //    (2000-01-01T00:00:00Z under TZ=UTC).
  for (let i = 0; i < 800; i += 1) {
    const id = i % 17 === 0 ? specialId("numeric", i) : `wi-numeric-${PAD(i)}`;
    const epoch = Date.UTC(2021, 0, 1) + i * 1000;
    const mode = i % 4;
    if (mode === 0) add(id, true, epoch);
    else if (mode === 1) add(id, true, String(epoch));
    else if (mode === 2) add(id, true, 0);
    else add(id, true, "0");
  }

  // 6) other valid formats: 200 instants x 4 string forms, all the same epoch.
  for (let i = 0; i < 800; i += 1) {
    const group = Math.floor(i / 4);
    const epoch = Date.UTC(2022, 0, 1) + group * DAY;
    const form = i % 4;
    const iso = new Date(epoch).toISOString();
    const ts = [
      iso,
      iso.slice(0, 10),
      iso.slice(0, 19).replace("T", " "),
      new Date(epoch).toUTCString(),
    ][form];
    const id = i % 17 === 0 ? specialId("format", i) : `wi-format-${group}-${form}`;
    add(id, true, ts);
  }

  // 7) boundary dates (parsed 0, negatives, offsets, leap days, pre-epoch).
  for (let i = 0; i < 400; i += 1) {
    const id = i % 19 === 0 ? specialId("boundary", i) : `wi-boundary-${PAD(i)}`;
    add(id, true, BOUNDARY_TIMESTAMPS[i % BOUNDARY_TIMESTAMPS.length]);
  }

  // 8) tie-break under stability: 100 pairs with the same timestamp AND the
  //    same id; 100 pairs with canonically equivalent ids ("café" vs
  //    "cafe\u0301") that localeCompare treats as equal (comparator 0).
  for (let k = 0; k < 200; k += 1) {
    const epoch = Date.UTC(2020, 0, 1) + k * DAY;
    const ts = new Date(epoch).toISOString();
    if (k % 2 === 0) {
      add(`wi-dup-${k}`, true, ts);
      add(`wi-dup-${k}`, true, ts);
    } else {
      add(`café-${k}`, true, ts);
      add(`cafe\u0301-${k}`, true, ts);
    }
  }

  return items;
}

/** Pre-fix timestamp expression, copied from 791109c client.js (line ~883). */
export function legacyTimestamp(item) {
  return Date.parse(item && item.updatedAt ? item.updatedAt : "") || 0;
}

/**
 * Reference comparator copied from 791109c client.js `sortedWorkitems`
 * (only the `state.items` wrapper was removed). `counters`, when passed,
 * receives `comparisons` so the test can tie the parse count to it.
 */
export function referenceSort(items, counters) {
  return items.slice().sort((left, right) => {
    if (counters) counters.comparisons += 1;
    const leftAt = Date.parse(left && left.updatedAt ? left.updatedAt : "") || 0;
    const rightAt = Date.parse(right && right.updatedAt ? right.updatedAt : "") || 0;
    if (rightAt !== leftAt) return rightAt - leftAt;
    return String(right && right.id ? right.id : "")
      .localeCompare(String(left && left.id ? left.id : ""));
  });
}

/**
 * Load the CURRENT client.js through the same `window.__ModuleLoader__` stub
 * pattern used by test/client.mjs and test/state-source.mjs. A query string
 * bypasses the ESM module cache for repeated loads in one process.
 */
export async function loadCurrentSortClient() {
  const priorWindow = globalThis.window;
  let specification;
  globalThis.window = { __ModuleLoader__: { load(value) { specification = value; } } };
  try {
    const clientUrl = new URL("../client.js", import.meta.url);
    clientUrl.searchParams.set("sort-evidence", `${Date.now()}-${Math.random()}`);
    await import(clientUrl.href);
  } finally {
    if (priorWindow === undefined) delete globalThis.window;
    else globalThis.window = priorWindow;
  }
  assert.ok(specification && typeof specification === "object",
    "client.js registered a module specification with window.__ModuleLoader__.load");
  assert.equal(typeof specification.factory, "function", "client specification exposes a factory");
  const client = specification.factory((name) => {
    assert.equal(name, "react", "the bundle only requires react");
    return { createElement() {} };
  });
  return { client, specification };
}

const sha256 = (value) => crypto.createHash("sha256").update(value).digest("hex");

/** Statistics that prove the dataset really contains every required category. */
export function summarizeSortEvidenceDataset(items) {
  const byAt = new Map();
  const byAtId = new Map();
  let numericEpoch = 0;
  let numericEpochString = 0;
  let invalidStrings = 0;
  let missing = 0;
  let specialIds = 0;
  const uids = new Set();
  for (const item of items) {
    uids.add(item.uid);
    const at = legacyTimestamp(item);
    byAt.set(at, (byAt.get(at) || 0) + 1);
    const atId = `${at}\u0000${item.id}`;
    byAtId.set(atId, (byAtId.get(atId) || 0) + 1);
    if (item.updatedAt === undefined || item.updatedAt === null || item.updatedAt === "") missing += 1;
    if (typeof item.updatedAt === "number") numericEpoch += 1;
    if (typeof item.updatedAt === "string" && /^\d+$/.test(item.updatedAt)) numericEpochString += 1;
    if (typeof item.updatedAt === "string" && item.updatedAt !== ""
      && Number.isNaN(Date.parse(item.updatedAt))) invalidStrings += 1;
    if (/[^A-Za-z0-9_-]/.test(item.id)) specialIds += 1;
  }
  let tiedGroups = 0;
  let tiedItems = 0;
  let maxTieGroup = 0;
  for (const count of byAt.values()) {
    if (count > 1) { tiedGroups += 1; tiedItems += count; }
    if (count > maxTieGroup) maxTieGroup = count;
  }
  let duplicateIdTies = 0;
  for (const count of byAtId.values()) if (count > 1) duplicateIdTies += 1;
  let localeEquivalentTies = 0;
  for (let i = 0; i + 1 < items.length; i += 2) {
    const a = items[i];
    const b = items[i + 1];
    if (legacyTimestamp(a) === legacyTimestamp(b) && a.id !== b.id && a.id.localeCompare(b.id) === 0) {
      localeEquivalentTies += 1;
    }
  }
  return {
    size: items.length,
    uniqueUids: uids.size,
    sha256: sha256(JSON.stringify(items)),
    distinctParsedTimestamps: byAt.size,
    tiedTimestampGroups: tiedGroups,
    tiedItems,
    maxTieGroup,
    duplicateIdTies,
    localeEquivalentTies,
    missingUpdatedAt: missing,
    invalidTimestampStrings: invalidStrings,
    numericEpochValues: numericEpoch,
    numericEpochStrings: numericEpochString,
    specialCharacterIds: specialIds,
  };
}

/** Run `fn` with a counting Date.parse wrapper, restoring it in finally. */
function countDateParseCalls(fn) {
  const original = Date.parse;
  let calls = 0;
  Date.parse = function countingDateParse(...args) {
    calls += 1;
    return original.apply(Date, args);
  };
  let value;
  try {
    value = fn();
  } finally {
    Date.parse = original;
  }
  return { calls, value, restored: Date.parse === original };
}

export async function main() {
  let okCount = 0;
  const ok = (message) => { okCount += 1; console.log(`ok: ${message}`); };

  const { client, specification } = await loadCurrentSortClient();
  assert.equal(typeof client.timestampKey, "function", "timestampKey is exported");
  assert.equal(typeof client.sortedWorkitems, "function", "sortedWorkitems is exported");
  ok(`client.js loaded via window.__ModuleLoader__ (id=${specification.id}); timestampKey + sortedWorkitems exported`);

  const items = createSortEvidenceDataset();
  const stats = summarizeSortEvidenceDataset(items);
  assert.equal(items.length, SORT_EVIDENCE_SIZE);
  assert.equal(stats.uniqueUids, SORT_EVIDENCE_SIZE);
  assert.ok(stats.distinctParsedTimestamps >= 4000, "the dataset has thousands of distinct timestamps");
  assert.ok(stats.tiedTimestampGroups >= 20, "the dataset has equal-timestamp groups with differing ids");
  assert.ok(stats.duplicateIdTies >= 100, "the dataset has same-timestamp same-id ties");
  assert.equal(stats.localeEquivalentTies, 100, "the dataset has 100 canonical-equivalence comparator-zero ties");
  assert.ok(stats.missingUpdatedAt >= 600, "the dataset has missing updatedAt items");
  assert.ok(stats.invalidTimestampStrings >= 700, "the dataset has invalid timestamp strings");
  assert.ok(stats.numericEpochValues >= 200, "the dataset has numeric epoch values");
  assert.ok(stats.numericEpochStrings >= 200, "the dataset has numeric-epoch strings");
  assert.ok(stats.specialCharacterIds >= 500, "the dataset has special-character ids");
  assert.deepEqual(createSortEvidenceDataset(), items, "dataset generation is deterministic");
  ok(`deterministic 10,000-item dataset: sha256=${stats.sha256.slice(0, 16)}…; distinctAt=${stats.distinctParsedTimestamps}, tieGroups=${stats.tiedTimestampGroups} (max ${stats.maxTieGroup}), duplicateIdTies=${stats.duplicateIdTies}, localeEqTies=${stats.localeEquivalentTies}`);
  ok(`dataset coverage: missing=${stats.missingUpdatedAt}, invalid=${stats.invalidTimestampStrings}, numeric=${stats.numericEpochValues}, numericStrings=${stats.numericEpochStrings}, specialIds=${stats.specialCharacterIds}`);

  // --- timestampKey keeps the exact pre-fix numeric/date semantics ---------
  const timestampCases = [
    undefined, null, "", 0, "0", 1700000000000, "1700000000000", "not-a-date",
    "1970-01-01T00:00:00.000Z", "1969-12-31T23:59:59.000Z",
    "2024-01-01T00:00:00Z", "2024-06-01T08:00:00+08:00",
  ];
  for (const value of timestampCases) {
    assert.equal(client.timestampKey(value), Date.parse(value || "") || 0,
      `timestampKey(${JSON.stringify(value)}) matches Date.parse(value || "") || 0`);
  }
  for (const item of items) {
    assert.equal(client.timestampKey(item.updatedAt), legacyTimestamp(item),
      `timestampKey matches the pre-fix expression for uid ${item.uid}`);
  }
  // The old comparator's truthiness guard matters for updatedAt: 0.
  assert.equal(client.timestampKey(0), 0, "updatedAt 0 stays 0 (falsy -> empty string), not Date.parse(0)");
  assert.equal(client.timestampKey("0"), Date.parse("0"), 'string "0" keeps Date.parse("0") semantics');
  assert.equal(client.timestampKey(1700000000000), 0, "numeric epoch is NaN in Date.parse -> 0");
  ok(`timestampKey matches the pre-fix timestamp expression on all 10,000 items + ${timestampCases.length} edge cases (numeric epoch -> 0, "0" -> ${Date.parse("0")})`);

  // --- order is identical to the pre-fix comparator, ties included ---------
  const reference = referenceSort(items);
  const current = client.sortedWorkitems({ items });
  assert.equal(current.length, items.length, "sortedWorkitems returns every item");
  assert.deepEqual(current.map((item) => item.uid), reference.map((item) => item.uid),
    "order is identical item-by-item to the pre-fix comparator (uid identity, ties included)");
  assert.deepEqual(current.map((item) => item.id), reference.map((item) => item.id),
    "the sorted id sequence is identical to the pre-fix comparator");
  assert.deepEqual(items.map((item) => item.uid), Array.from({ length: items.length }, (_, i) => i),
    "sortedWorkitems does not mutate the input array");
  assert.deepEqual(client.sortedWorkitems(null), []);
  assert.deepEqual(client.sortedWorkitems({}), []);
  assert.deepEqual(client.sortedWorkitems({ items: [] }), []);
  const uidDigest = sha256(JSON.stringify(current.map((item) => item.uid)));
  ok(`sortedWorkitems({items}) is identical by uid to the 791109c reference comparator (order sha256=${uidDigest.slice(0, 16)}…, ${stats.tiedItems} tied items)`);
  ok("sortedWorkitems leaves the input array untouched; null/missing/empty state returns []");

  // --- Date.parse call count: O(n), not O(n log n) -------------------------
  const originalParse = Date.parse;
  let currentCalls;
  let currentValue;
  try {
    ({ calls: currentCalls, value: currentValue } = countDateParseCalls(
      () => client.sortedWorkitems({ items })));
    assert.equal(currentCalls, items.length,
      `Date.parse must be called once per item (expected ${items.length}, got ${currentCalls})`);
    assert.deepEqual(currentValue.map((item) => item.uid), current.map((item) => item.uid));
  } finally {
    assert.equal(Date.parse, originalParse, "Date.parse restored after the current-implementation count");
  }
  assert.equal(Date.parse, originalParse, "Date.parse restored after the current-implementation count");
  ok(`Date.parse calls for current sortedWorkitems = ${currentCalls} for ${items.length} items (exactly one parse per item; no parse inside the comparator)`);

  const counters = { comparisons: 0 };
  const oldRun = countDateParseCalls(() => referenceSort(items, counters));
  assert.equal(oldRun.restored, true, "Date.parse restored after the reference-comparator count");
  assert.equal(oldRun.calls, counters.comparisons * 2,
    "the old comparator parsed both sides on every comparison");
  assert.ok(oldRun.calls > currentCalls, "the old comparator called Date.parse more than n times");
  assert.ok(counters.comparisons >= items.length - 1, "sort comparison count is at least n-1");
  assert.deepEqual(oldRun.value.map((item) => item.uid), current.map((item) => item.uid));
  ok(`old comparator: ${oldRun.calls} Date.parse calls for ${counters.comparisons} comparisons (2 per comparison) vs ${currentCalls} now — ${(oldRun.calls / currentCalls).toFixed(1)}x fewer parses`);

  const emptyRun = countDateParseCalls(() => client.sortedWorkitems({ items: [] }));
  assert.equal(emptyRun.calls, 0, "empty input parses nothing");
  assert.equal(Date.parse, originalParse, "Date.parse restored after the empty-input count");
  ok("Date.parse call count for an empty list is 0; Date.parse is restored in every finally path");

  console.log(`\nsort evidence passed: ${okCount} ok checks, ${items.length} items`);
  return { okCount, size: items.length, stats, currentCalls, oldCalls: oldRun.calls, comparisons: counters.comparisons };
}

const invokedDirectly = process.argv[1]
  && import.meta.url === pathToFileURL(process.argv[1]).href;
if (invokedDirectly) {
  try {
    await main();
  } catch (error) {
    console.error("FAIL: S-16 sort evidence");
    console.error(error && error.stack ? error.stack : String(error));
    process.exitCode = 1;
  }
}
