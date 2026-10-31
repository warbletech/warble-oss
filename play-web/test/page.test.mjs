// Run after `npm run build`. Checks the built static output.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
const dist = new URL("../dist/", import.meta.url);
const html = readFileSync(new URL("index.html", dist), "utf8");
const assets = readdirSync(new URL("assets/", dist));
const js = assets.filter((f) => f.endsWith(".js")).map((f) => readFileSync(new URL("assets/" + f, dist), "utf8")).join("\n");
const css = assets.filter((f) => f.endsWith(".css")).map((f) => readFileSync(new URL("assets/" + f, dist), "utf8")).join("\n");
const src = readFileSync(new URL("../src/data.js", import.meta.url), "utf8");

test("canonical and og:url are play.frakma.io", () => {
  assert.match(html, /<link rel="canonical" href="https:\/\/play\.frakma\.io\/"/);
  assert.match(html, /<meta property="og:url" content="https:\/\/play\.frakma\.io\/"/);
});
test("Arco CSS is bundled (no CDN)", () => {
  assert.match(css, /arco-/);
  assert.doesNotMatch(html + js + css, /(unpkg\.com|jsdelivr|cdnjs|unpkg)\b/);
  for (const [, u] of html.matchAll(/(?:src|href)="([^"]+)"/g)) assert.ok(!/^https?:/.test(u) || u === "https://play.frakma.io/", u);
});
test("status checks stay same-origin with unchanged paths", () => {
  for (const p of ["/status/qdrant", "/status/reflexion-engine", "/status/phoenix"]) assert.ok(js.includes(p), p);
});
test("install text uses ghcr.io, not registry.frakma.io", () => {
  assert.match(src, /oci:\/\/ghcr\.io\/warbletech\/charts\/starling-ex-ce/);
  assert.match(src, /oci:\/\/ghcr\.io\/warbletech\/charts\/project-sandbox/);
  assert.match(src, /ghcr\.io\/warbletech\/warble-linux:0\.4\.0/);
  assert.doesNotMatch(js + src, /registry\.frakma\.io/);
});
test("no second label under play.frakma.io", () => {
  assert.doesNotMatch(js + html, /[a-z0-9-]+\.play\.frakma\.io/);
});
