import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { entrySizes, BUDGET } from "../scripts/size-budget.mjs";
const dist = new URL("../dist/", import.meta.url);
const html = readFileSync(new URL("index.html", dist), "utf8");
const assets = readdirSync(new URL("assets/", dist)).filter((f) => f.endsWith(".js"));
const entry = entrySizes(dist);
const entryFiles = entry.map((e) => e.file.replace(/^assets\//, ""));
const lazyFiles = assets.filter((f) => !entryFiles.includes(f));
const read = (f) => readFileSync(new URL("assets/" + f, dist), "utf8");

test("initial entry JS is within 180 KiB gzip", () => {
  const total = entry.reduce((a, s) => a + s.gzip, 0);
  assert.ok(entry.length >= 1);
  assert.ok(total <= BUDGET, `entry ${(total / 1024).toFixed(1)} KiB > 180 KiB`);
});
test("VChart lives in a lazy chunk, not the entry", () => {
  const entryJs = entryFiles.map(read).join("\n");
  assert.ok(lazyFiles.some((f) => /VChart|vchart/i.test(read(f))), "a lazy chunk contains VChart");
  assert.doesNotMatch(entryJs, /initVChartArcoTheme|@visactor/);
  assert.match(entryJs, /import\(/, "entry uses a dynamic import");
});
test("nothing fetches /status/metrics or a Prometheus path", () => {
  const src = ["App.jsx", "Charts.jsx", "poller.js", "data.js", "Gauges.js"].map((f) => readFileSync(new URL("../src/" + f, import.meta.url), "utf8"));
  const code = src.join("\n").replace(/\/\/.*$/gm, "").replace(/\/\*[\s\S]*?\*\//g, "");
  // Only the empty-state text may name the future feed; no fetch/URL use of it.
  assert.doesNotMatch(code, /fetch\([^)]*metrics/);
  assert.doesNotMatch(code, /["'`]\/status\/metrics["'`]/);
  assert.doesNotMatch(code, /prometheus|\/api\/v1\/query|:9090/i);
  const data = readFileSync(new URL("../src/data.js", import.meta.url), "utf8");
  assert.doesNotMatch(data, /metrics/);
  const built = assets.map(read).join("\n");
  assert.doesNotMatch(built, /fetch\(["'`]\/status\/metrics/);
  assert.doesNotMatch(built, /\/api\/v1\/query/);
});
test("charts use empty data and name the future feed", async () => {
  const src = readFileSync(new URL("../src/Charts.jsx", import.meta.url), "utf8");
  assert.match(src, /values: \[\]/);
  assert.match(src, /No data yet\. Metrics feed \(GET \/status\/metrics\) is not published\./);
  assert.match(src, /initVChartArcoTheme/);
  assert.match(src, /label: \{ visible: false \}/, "no default 0..1 tick numbers on the empty value axis");
});
