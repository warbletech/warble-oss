import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const { makeGauges, uptimeText, GAUGE } = await import("../src/Gauges.js");
const { HealthGauges, QuotaCard } = makeGauges(require("@arco-design/web-react"));

const rows = [
  { id: "qdrant", name: "Qdrant", state: "up", history: [true, true, true] },
  { id: "reflexion-engine", name: "reflexion-engine", state: "degraded", history: [true, true] },
  { id: "phoenix", name: "Arize Phoenix", state: "down", history: [true, false, false] },
];
const html = renderToStaticMarkup(React.createElement(React.Fragment, null,
  React.createElement(HealthGauges, { rows }), React.createElement(QuotaCard)));
const quota = renderToStaticMarkup(React.createElement(QuotaCard));
const gaugeOf = (id) => html.split(`data-gauge="${id}"`)[1].split("arco-progress-circle-text")[0];

test("exactly 3 circle gauges, one per probe", () => {
  assert.equal((html.match(/arco-progress-circle"/g) || html.match(/arco-progress-circle /g) || []).length, 3);
  for (const id of ["qdrant", "reflexion-engine", "phoenix"]) assert.ok(html.includes(`data-gauge="${id}"`), id);
});
test("no % anywhere in the rendered output", () => {
  const text = html.replace(/<[^>]+>/g, " ");
  assert.doesNotMatch(text, /%/);
});
test("quota shows Not published and no digits", () => {
  const text = quota.replace(/<[^>]+>/g, " ");
  assert.match(text, /Quota/);
  assert.match(text, /Not published/);
  assert.doesNotMatch(text, /\d/);
  assert.doesNotMatch(quota, /arco-progress/);
});
test("gauges reflect up, slow and down via Arco status (no hex)", () => {
  assert.match(gaugeOf("qdrant"), /arco-progress-is-success/);
  assert.match(gaugeOf("reflexion-engine"), /arco-progress-is-warning/);
  assert.match(gaugeOf("phoenix"), /arco-progress-is-error/);
  const t = (id) => html.split(`data-gauge="${id}"`)[1].split("arco-progress-circle-text\">")[1].split("<")[0];
  assert.deepEqual([t("qdrant"), t("reflexion-engine"), t("phoenix")], ["up", "up (slow)", "down"]);
  assert.doesNotMatch(readFileSync(new URL("../src/Gauges.js", import.meta.url), "utf8"), /#[0-9a-fA-F]{3,8}\b/);
});
test("checking state renders an empty ring with a label", () => {
  assert.equal(GAUGE.checking.percent, 0);
  const m = renderToStaticMarkup(React.createElement(HealthGauges, { rows: [{ id: "q", name: "Q", state: "checking", history: [] }] }));
  assert.match(m, /checking/);
  assert.match(m, /no checks yet/);
});
test("uptime is a fraction, not a percent", () => {
  assert.equal(uptimeText([true, false, true]), "2/3 checks up");
  assert.equal(uptimeText([]), "no checks yet");
});
