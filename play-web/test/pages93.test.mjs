import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const { makePages93, TRACES_EMPTY } = await import("../src/Pages93.js");
const { REMEDIATION_SAMPLES } = await import("../src/remediation-samples.js");
const { TracesPage, RemediationPage } = makePages93(require("@arco-design/web-react"));
const traces = renderToStaticMarkup(React.createElement(TracesPage));
const rem = renderToStaticMarkup(React.createElement(RemediationPage));
const srcDir = new URL("../src/", import.meta.url);
const src = readdirSync(srcDir).filter((f) => /\.(js|jsx)$/.test(f)).map((f) => readFileSync(new URL(f, srcDir), "utf8")).join("\n");

test("traces page is an empty state only", () => {
  assert.match(traces, new RegExp(TRACES_EMPTY.replace(".", "\\.")));
  assert.match(traces, /arco-empty/);
  assert.doesNotMatch(traces, /<table|<tr/);
});
test("all remediation rows are state proposal and source sample", () => {
  assert.ok(REMEDIATION_SAMPLES.length >= 3);
  for (const r of REMEDIATION_SAMPLES) { assert.equal(r.state, "proposal"); assert.equal(r.source, "sample"); }
  assert.equal((rem.match(/data-state="proposal"/g) || []).length, REMEDIATION_SAMPLES.length);
  assert.equal((rem.match(/data-source="sample"/g) || []).length, REMEDIATION_SAMPLES.length);
  assert.match(rem, /sample data/i);
});
test("no apply control, no links, no manifest bodies", () => {
  assert.doesNotMatch(rem, /<button|<a |<form|<input/i);
  assert.doesNotMatch(rem, /\b(Apply|Approve)\b/); // button/link-style labels; the info text only says "applied"/"approved"
  for (const r of REMEDIATION_SAMPLES) assert.deepEqual(Object.keys(r).sort(), ["finding", "generator", "id", "source", "state", "targetKind", "targetName"]);
  assert.doesNotMatch(rem, /apiVersion|kind:|spec:|patch/i);
});
test("no POST or other mutating methods anywhere in src", () => {
  assert.doesNotMatch(src, /method\s*:\s*["'`](POST|PUT|PATCH|DELETE)["'`]/i);
  assert.doesNotMatch(src, /\.(post|put|patch|delete)\(/);
  assert.doesNotMatch(src, /sendBeacon|XMLHttpRequest|<form/);
});
test("traces and remediation code never fetches", () => {
  for (const f of ["Pages93.js", "remediation-samples.js"]) assert.doesNotMatch(readFileSync(new URL(f, srcDir), "utf8"), /fetch\(|import\(/);
  const fetches = [...src.matchAll(/fetch(Impl)?\(/g)].length;
  assert.ok(fetches <= 3, "only the status poller fetches");
});
