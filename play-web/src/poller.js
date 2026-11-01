// Status poller for the three same-origin health paths (warble-gcp-v3.0#89).
//
// Rules:
// - Only HTTP 200 is "up". 3xx/4xx/5xx, network errors and timeouts are "down".
// - redirect: "manual": a redirect comes back as an opaqueredirect response (status 0), so a
//   redirect to some 200 page (e.g. a login page) can never count as up.
// - cache: "no-store"; AbortController timeout (default 10s, under the 15s interval).
// - The body is never read: no .json()/.text(); the stream is cancelled.
// - One cycle at a time: a tick is skipped while the previous cycle is still in flight.
// - Paused while the document is hidden; refreshes immediately when it becomes visible.
// - "degraded" = 200 but slower than slowMs. It is still up, shown as an "up (slow)" warning.

export const INTERVAL_MS = 15000;
export const TIMEOUT_MS = 10000;
export const SLOW_MS = 3000;

export async function checkOnce(path, { fetchImpl = fetch, timeoutMs = TIMEOUT_MS, slowMs = SLOW_MS, now = () => performance.now() } = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  const t0 = now();
  try {
    const res = await fetchImpl(path, { cache: "no-store", redirect: "manual", signal: ctrl.signal });
    const latencyMs = Math.round(now() - t0);
    try { res.body && res.body.cancel && res.body.cancel(); } catch {}
    const code = res.type === "opaqueredirect" ? 0 : res.status;
    const up = code === 200;
    return { code, up, state: !up ? "down" : latencyMs > slowMs ? "degraded" : "up", latencyMs };
  } catch (e) {
    return { code: null, up: false, state: "down", latencyMs: null, error: ctrl.signal.aborted ? "timeout" : "network" };
  } finally {
    clearTimeout(timer);
  }
}

export function createPoller({ checks, onResult, fetchImpl = fetch, intervalMs = INTERVAL_MS, timeoutMs = TIMEOUT_MS, slowMs = SLOW_MS,
  doc = typeof document !== "undefined" ? document : null, clock = () => new Date(), now } = {}) {
  let inFlight = false, timer = null, stopped = false;
  const runCycle = async () => {
    if (inFlight || stopped) return false; // skip: no overlapping requests
    inFlight = true;
    try {
      await Promise.all(checks.map(async (c) => {
        const r = await checkOnce(c.path, { fetchImpl, timeoutMs, slowMs, ...(now ? { now } : {}) });
        if (!stopped) onResult(c.id, { ...r, checkedAt: clock() });
      }));
    } finally { inFlight = false; }
    return true;
  };
  const hidden = () => !!(doc && doc.hidden);
  const start = () => { if (!timer) timer = setInterval(() => { if (!hidden()) runCycle(); }, intervalMs); };
  const halt = () => { if (timer) { clearInterval(timer); timer = null; } };
  const onVis = () => { if (hidden()) halt(); else { runCycle(); start(); } };
  if (doc) doc.addEventListener("visibilitychange", onVis);
  if (!hidden()) { runCycle(); start(); }
  return {
    refresh: runCycle,
    get inFlight() { return inFlight; },
    stop() { stopped = true; halt(); if (doc) doc.removeEventListener("visibilitychange", onVis); },
  };
}
