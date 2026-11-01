import { test, mock } from "node:test";
import assert from "node:assert/strict";
import { checkOnce, createPoller, INTERVAL_MS, TIMEOUT_MS } from "../src/poller.js";

const flush = async () => { for (let i = 0; i < 10; i++) await Promise.resolve(); };
// Response stub whose body must never be read.
function res(status, type = "basic") {
  const r = { status, type, bodyCancelled: false,
    body: { cancel() { r.bodyCancelled = true; } },
    json() { throw new Error("body read: json"); }, text() { throw new Error("body read: text"); },
    arrayBuffer() { throw new Error("body read"); }, blob() { throw new Error("body read"); } };
  return r;
}
const fakeDoc = () => { const l = {}; return { hidden: false, addEventListener: (e, f) => (l[e] = f), removeEventListener: () => {}, fire() { l.visibilitychange(); } }; };
const CHECKS = [{ id: "a", path: "/status/qdrant" }];

test("constants: 15s interval, timeout under 15s", () => {
  assert.equal(INTERVAL_MS, 15000);
  assert.ok(TIMEOUT_MS < INTERVAL_MS);
});

test("only 200 is up; 3xx/4xx/5xx/opaqueredirect are down; body cancelled, never read", async () => {
  for (const [s, type, up] of [[200, "basic", true], [204, "basic", false], [301, "basic", false], [0, "opaqueredirect", false], [404, "basic", false], [503, "basic", false]]) {
    const r = res(s, type);
    const out = await checkOnce("/status/x", { fetchImpl: async () => r });
    assert.equal(out.up, up, `${s} ${type}`);
    assert.equal(out.state, up ? "up" : "down");
    assert.ok(r.bodyCancelled);
  }
});

test("fetch options: same-origin path, no-store, redirect manual, abort signal", async () => {
  let seen;
  await checkOnce("/status/phoenix", { fetchImpl: async (p, o) => { seen = { p, o }; return res(200); } });
  assert.equal(seen.p, "/status/phoenix");
  assert.equal(seen.o.cache, "no-store");
  assert.equal(seen.o.redirect, "manual");
  assert.ok(seen.o.signal);
});

test("network error -> down", async () => {
  const out = await checkOnce("/x", { fetchImpl: async () => { throw new TypeError("fail"); } });
  assert.deepEqual([out.up, out.state, out.error], [false, "down", "network"]);
});

test("timeout aborts and -> down", async () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  try {
    const hang = (p, o) => new Promise((_, rej) => o.signal.addEventListener("abort", () => rej(new Error("aborted"))));
    const pr = checkOnce("/x", { fetchImpl: hang, timeoutMs: 10000 });
    mock.timers.tick(10000);
    const out = await pr;
    assert.deepEqual([out.up, out.state, out.error], [false, "down", "timeout"]);
  } finally { mock.timers.reset(); }
});

test("200 but slow is degraded (still up)", async () => {
  let t = 0;
  const out = await checkOnce("/x", { fetchImpl: async () => { t = 5000; return res(200); }, now: () => t, slowMs: 3000 });
  assert.deepEqual([out.up, out.state, out.latencyMs], [true, "degraded", 5000]);
});

test("polls every 15s", async () => {
  mock.timers.enable({ apis: ["setInterval", "setTimeout"] });
  try {
    let calls = 0;
    const p = createPoller({ checks: CHECKS, doc: fakeDoc(), onResult: () => {}, fetchImpl: async () => { calls++; return res(200); } });
    await flush(); assert.equal(calls, 1);
    mock.timers.tick(14999); await flush(); assert.equal(calls, 1);
    mock.timers.tick(1); await flush(); assert.equal(calls, 2);
    mock.timers.tick(15000); await flush(); assert.equal(calls, 3);
    p.stop();
  } finally { mock.timers.reset(); }
});

test("no overlap: a tick is skipped while the previous request is in flight", async () => {
  mock.timers.enable({ apis: ["setInterval", "setTimeout"] });
  try {
    let calls = 0, release;
    const fetchImpl = () => { calls++; return new Promise((r) => (release = () => r(res(200)))); };
    const p = createPoller({ checks: CHECKS, doc: fakeDoc(), onResult: () => {}, fetchImpl, timeoutMs: 60000 });
    await flush(); assert.equal(calls, 1); assert.ok(p.inFlight);
    mock.timers.tick(15000); await flush(); assert.equal(calls, 1, "tick skipped");
    assert.equal(await p.refresh(), false, "manual re-check also skipped while in flight");
    release(); await flush(); assert.equal(p.inFlight, false);
    mock.timers.tick(15000); await flush(); assert.equal(calls, 2);
    release(); p.stop();
  } finally { mock.timers.reset(); }
});

test("paused while hidden, immediate refresh when visible", async () => {
  mock.timers.enable({ apis: ["setInterval", "setTimeout"] });
  try {
    let calls = 0; const doc = fakeDoc();
    const p = createPoller({ checks: CHECKS, doc, onResult: () => {}, fetchImpl: async () => { calls++; return res(200); } });
    await flush(); assert.equal(calls, 1);
    doc.hidden = true; doc.fire();
    mock.timers.tick(60000); await flush(); assert.equal(calls, 1, "no polling while hidden");
    doc.hidden = false; doc.fire(); await flush(); assert.equal(calls, 2, "immediate refresh");
    mock.timers.tick(15000); await flush(); assert.equal(calls, 3);
    p.stop();
  } finally { mock.timers.reset(); }
});

test("results carry code, up, latency and checkedAt only (no body)", async () => {
  const got = [];
  const p = createPoller({ checks: CHECKS, doc: fakeDoc(), onResult: (id, r) => got.push(r), fetchImpl: async () => res(503), intervalMs: 1e9 });
  await flush(); p.stop();
  assert.equal(got.length, 1);
  assert.deepEqual(Object.keys(got[0]).sort(), ["checkedAt", "code", "latencyMs", "state", "up"]);
  assert.equal(got[0].code, 503);
});

test("source never reads response bodies", async () => {
  const { readFileSync } = await import("node:fs");
  for (const f of ["../src/poller.js", "../src/App.jsx"]) {
    const s = readFileSync(new URL(f, import.meta.url), "utf8").replace(/\/\/.*$/gm, "");
    assert.doesNotMatch(s, /\.(json|text|blob|arrayBuffer|formData)\(/, f);
  }
});
