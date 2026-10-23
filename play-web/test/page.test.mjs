import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { render, SITE } from "../build.mjs";
const cfg = JSON.parse(readFileSync(new URL("../services.json", import.meta.url)));
const html = render(cfg);
test("canonical and og:url are play.frakma.io", () => {
  assert.match(html, /<link rel="canonical" href="https:\/\/play\.frakma\.io\/">/);
  assert.match(html, /<meta property="og:url" content="https:\/\/play\.frakma\.io\/">/);
});
test("no self-link", () => {
  for (const [, href] of html.matchAll(/<a href="([^"]+)"/g)) assert.notEqual(new URL(href).href, SITE);
});
test("statuses are valid and coming-soon entries have no link", () => {
  for (const s of cfg.services) {
    assert.ok(["live", "running", "coming-soon"].includes(s.status), s.id);
    if (s.status === "coming-soon") assert.equal(s.url, null);
  }
});
test("running-but-unrouted services are not linked unless ROUTES_LIVE=1", () => {
  assert.doesNotMatch(html, /href="https:\/\/(reflexion|phoenix)\.play\.frakma\.io/);
});
