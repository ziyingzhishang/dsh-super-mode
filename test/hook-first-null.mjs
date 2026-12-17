/**
 * S-33 补充回归：null 首帧 → 对象次帧的条件 hook 捕获。
 *
 * 独立于 test/client.mjs，也不改 client.js。它用自己的最小 fake React
 * （useState / useMemo / useRef）加载 client.js，并严格检查每一次 render 的 hook
 * 调用数量与顺序。场景：
 *
 *   - 第一帧：useProjection 返回 null / undefined（投影尚未注入）；
 *   - 第二帧：useProjection 返回含 items 的对象。
 *
 * 契约是 React 的 hook 规则：两次渲染必须调用相同数量、相同顺序的 hook。
 * 一个「首帧早退、跳过部分 hook」的条件 hook 组件会让第二帧多出若干 hook，
 * 从而被下面的数量/顺序断言抓住。断言本身不写死 useState/useMemo 的数量，
 * 只要求两帧一致，避免对实现细节的脆弱依赖。
 *
 * 运行：
 *   node test/hook-first-null.mjs              # 对工作树 client.js（修复后）
 *   CLIENT_JS=/tmp/client-prefix-head.js node test/hook-first-null.mjs   # 对预修复副本
 */
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";

const clientPath = process.env.CLIENT_JS
  ? resolve(process.cwd(), process.env.CLIENT_JS)
  : new URL("../client.js", import.meta.url).pathname;

// ---------------------------------------------------------------------------
// 加载 client.js（DSH 模块加载器 shim），与 test/client.mjs 同构。
// ---------------------------------------------------------------------------
const Fragment = Symbol("Fragment");
function createElement(type, props, ...children) {
  const next = { ...(props || {}) };
  if (children.length === 1) next.children = children[0];
  else if (children.length > 0) next.children = children;
  return { type, props: next };
}

let specification = null;
const priorWindow = globalThis.window;
globalThis.window = { __ModuleLoader__: { load(value) { specification = value; } } };
try {
  await import(`${pathToFileURL(clientPath).href}?test=${Date.now()}`);
} finally {
  if (priorWindow === undefined) delete globalThis.window;
  else globalThis.window = priorWindow;
}
assert.ok(specification, "client module registered with the DSH module loader");

// ---------------------------------------------------------------------------
// 最小 hooks runtime：记录每次 render 的 hook 类型序列，不写死具体数量。
// ---------------------------------------------------------------------------
const values = [];
let cursor = 0;
let log = [];
let lastLog = [];

const useState = (initial) => {
  const index = cursor++;
  log.push("useState");
  if (!(index in values)) values[index] = typeof initial === "function" ? initial() : initial;
  return [values[index], (update) => {
    values[index] = typeof update === "function" ? update(values[index]) : update;
  }];
};

const useMemo = (factory, deps) => {
  const index = cursor++;
  log.push("useMemo");
  const previous = values[index];
  const depsChanged = !previous
    || !Array.isArray(previous.deps)
    || !Array.isArray(deps)
    || previous.deps.length !== deps.length
    || previous.deps.some((dep, i) => dep !== deps[i]);
  if (depsChanged) values[index] = { deps: deps ? deps.slice() : deps, value: factory() };
  return values[index].value;
};

const useRef = (initial) => {
  const index = cursor++;
  log.push("useRef");
  if (!(index in values)) values[index] = { current: initial };
  return values[index];
};

// Only hook order is under test here; the departure timer effect is a no-op
// because this fixture never accepts a work item.
const useEffect = () => {
  cursor += 1;
  log.push("useEffect");
};

const React = { Fragment, createElement, useState, useMemo, useRef, useEffect };
const client = specification.factory((name) => {
  assert.equal(name, "react", "the client factory only asks for react");
  return React;
});

function render(component, props) {
  cursor = 0;
  log = [];
  const tree = component(props);
  lastLog = log.slice();
  return tree;
}
const sequence = () => lastLog.slice();

// ---------------------------------------------------------------------------
// 场景：null 首帧 → 对象次帧。
// ---------------------------------------------------------------------------
const minimalItem = {
  id: "WI-1",
  sessionId: "session-A",
  title: "minimal work item",
  status: "done",
  revision: 1,
  updatedAt: "2026-12-15T15:00:00.000Z",
  verification: { state: "unverified" },
};

let projectionCalls = 0;
const useProjection = () => {
  projectionCalls += 1;
  return projectionCalls === 1 ? null : { items: [minimalItem] };
};

const props = { useProjection };

// 第一帧：null 投影，dock 必须不留任何 chrome。
const firstTree = render(client.SamWorkitemDock, props);
const firstSequence = sequence();
assert.equal(firstTree, null, "a null first projection renders no dock chrome");

// 第二帧：对象投影，dock 必须渲染出内容。
const secondTree = render(client.SamWorkitemDock, props);
const secondSequence = sequence();
assert.notEqual(secondTree, null, "an object second projection renders the dock");
assert.ok(secondTree && typeof secondTree === "object", "the second render returns a virtual tree");

// 核心契约：两帧 hook 数量一致、顺序一致。这里不写死 15/19，但违反时
// 断言信息会直接暴露「首帧 N 个 hook、次帧 M 个 hook」的数量差。
assert.equal(
  secondSequence.length,
  firstSequence.length,
  `hook count must stay identical across renders (first render ${firstSequence.length} hooks, second render ${secondSequence.length} hooks)`,
);
assert.deepEqual(
  secondSequence,
  firstSequence,
  "null -> object projection must run the same hooks in the same order (no conditional hooks)",
);

console.log(`ok: null -> object projection keeps the hook sequence intact (${firstSequence.length} hooks per render)`);
