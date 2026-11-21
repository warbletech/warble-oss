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
const withRoutesLive = (v, fn) => {
  const prev = process.env.ROUTES_LIVE;
  if (v === undefined) delete process.env.ROUTES_LIVE; else process.env.ROUTES_LIVE = v;
  try { return fn(); } finally {
    if (prev === undefined) delete process.env.ROUTES_LIVE; else process.env.ROUTES_LIVE = prev;
  }
};
test("running-but-unrouted services are not linked unless ROUTES_LIVE=1", () => {
  const unrouted = withRoutesLive(undefined, () => render(cfg));
  assert.doesNotMatch(unrouted, /href="https:\/\/(reflexion|phoenix)-play\.frakma\.io/);
});
test("ROUTES_LIVE=1 links running services at their single-level -play hosts", () => {
  const live = withRoutesLive("1", () => render(cfg));
  assert.match(live, /href="https:\/\/reflexion-play\.frakma\.io\/"/);
  assert.match(live, /href="https:\/\/phoenix-play\.frakma\.io\/"/);
});

test("trust footer states membership and frames CNCF as a plan", () => {
  assert.match(html, /Silver Member of the Linux Foundation/);
  assert.match(html, /Core Tech Member of the AAIF working groups/);
  assert.match(html, /Agentic Commerce/);
  assert.match(html, /AAIF Tech Speaker/);
  assert.match(html, /href="https:\/\/aaif\.io\/members\/"/);
  assert.match(html, /plan to file for the CNCF Sandbox/);
  assert.doesNotMatch(html, /is a CNCF (Sandbox )?project/);
  assert.match(html, /<meta property="og:description"/);
});
