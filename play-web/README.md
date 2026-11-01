# play-web: play.frakma.io (warble-gcp-v3.0#86)

A small React + [Arco Design](https://arco.design/react) (`@arco-design/web-react`, MIT) app built by Vite into static
assets in `dist/`. Arco is installed from npm (pinned in `package.json` + `package-lock.json`); no Arco source is vendored
and nothing is loaded from a CDN at runtime.

Pages (Arco Layout / Menu / Card / Tag / Table / Typography):
- **Status**: same-origin `fetch` of `/status/qdrant`, `/status/reflexion-engine`, `/status/phoenix` (proxied by the
  `play-frakma-proxy` nginx in warble-gcp-v3.0), shown as an `ok` / `error` Tag.
- **Charts**: `helm pull oci://ghcr.io/warbletech/charts/{starling-ex-ce,project-sandbox} --version 0.1.0` (Apache-2.0).
- **Image**: `ghcr.io/warbletech/warble-linux:0.4.0` (GPL-2.0-only).

```sh
npm ci && npm run build && npm test     # tests check the built dist/
node scripts/mock-status.mjs &          # local mock for /status/* on :8099 (MOCK_FAIL=phoenix to force a 503)
npm run preview                         # http://localhost:4173, /status proxied to the mock
```

The `Dockerfile` serves `dist/` with nginx on :80 with `/healthz`, matching the live `play-frakma-web` Deployment.
License notes: `THIRD_PARTY_NOTICES.md`; the image also ships Arco's LICENSE under `/licenses/`.

## Status polling (warble-gcp-v3.0#89)

`src/poller.js` checks `/status/qdrant`, `/status/reflexion-engine` and `/status/phoenix` (same origin, paths unchanged):
- **Every 15 s.** No requests overlap: a tick, or a Re-check click, is skipped while the previous round is still in flight.
- **Timeout:** each request is aborted after 10 s by an AbortController.
- **Hidden tab:** polling pauses while the tab is hidden and refreshes immediately when it's visible again.
- **Only HTTP 200 is up.** 3xx, 4xx, 5xx, network errors and timeouts all count as down.
- **Request options:** `cache: "no-store"` and `redirect: "manual"`. With manual redirects, a redirect comes back as an `opaqueredirect` response (shown as "redirect"), so a redirect to some 200 page can never count as up.
- **Response bodies are never read.** The stream is cancelled, and the page shows only the HTTP code, up/down, latency and last-checked time.
- **`up (slow)`** (Arco warning color) means a 200 that took more than 3 s. It's still up.

Local demo: `MOCK_FAIL=phoenix MOCK_SLOW=reflexion-engine node scripts/mock-status.mjs & npm run preview`.

| Light | Dark |
| --- | --- |
| ![status, light](docs/screenshots/status-light.png) | ![status, dark](docs/screenshots/status-dark.png) |

## Health gauges and quota (warble-gcp-v3.0#90)

`src/Gauges.js` shows one Arco circle `<Progress type="circle">` for each of the three probes (qdrant, reflexion-engine, phoenix). The gauges are driven only by the poller results above, never by a response body.
- **Ring color:** the ring is full once a service has been checked, and its Arco `status` shows the state: up is `success`, up (slow) is `warning`, down is `error` (danger). While the first check is still running, the ring is empty.
- **Text:** `formatText` shows the state label (up / up (slow) / down), so the circle never contains a number or "%".
- **Under each circle:** a fraction over the last 10 polls, for example "9/10 checks up". It's never a percent.
- **Quota card:** shows only the text "Not published". There's no gauge, percent or spend figure.

| Light | Dark |
| --- | --- |
| ![gauges, light](docs/screenshots/gauges-light.png) | ![gauges, dark](docs/screenshots/gauges-dark.png) |

## Graphs (warble-gcp-v3.0#91)

The **Graphs** menu item shows two empty VChart line charts, Requests and Latency.
- **Loading:** they're loaded with `React.lazy` from `src/Charts.jsx`. The chart code is a separate chunk that's fetched only when Graphs is opened, and an Arco Skeleton shows while it loads.
- **Smaller chunk:** VChart is loaded on demand, registering only the core, the line chart and two axes. That makes the chunk about 323 KiB gzip instead of about 567 KiB.
- **Theme:** `@visactor/vchart-arco-theme` reads the Arco tokens and follows `body[arco-theme]`, so the charts switch with the light/dark toggle.
- **Empty data:** the value axis has no tick labels, so no default 0..1 scale is drawn. The empty state reads "No data yet. Metrics feed (GET /status/metrics) is not published."
- **Future feed:** `GET /status/metrics` is not implemented. Nothing fetches it, and Prometheus isn't proxied.
- **Budget:** `npm run size` (also checked in `npm test` and CI) fails if the initial entry JS, not counting lazy chunks, is over 180 KiB gzip.

| Light | Dark |
| --- | --- |
| ![graphs, light](docs/screenshots/graphs-light.png) | ![graphs, dark](docs/screenshots/graphs-dark.png) |

## Traces and Remediation (warble-gcp-v3.0#93)

- **Traces:** an empty Arco state, "No traces published yet." The page makes no requests.
- **Remediation:** a read-only Arco Table of sample proposals from `src/remediation-samples.js`. It's labelled "sample data" and has these columns: finding, target kind/name (text only), generator (rules or LLM), state `proposal`, and source `sample`.
  - It has no manifests or patch bodies and no apply, approve or other buttons or links.
  - It sends no requests. Nothing in `src/` sends POST, PUT, PATCH or DELETE.
- **Menu icons:** these are stock Arco icons (`@arco-design/web-react/icon`). They'll be replaced by the custom Trace and Remediation icons from warble-gcp-v3.0#88 (`src/icons/`) once that lands.

### Registry scan (`npm run scan`, also in `npm test` and CI)
`scripts/scan-registry.mjs` scans `src/`, `dist/`, `docs/`, this README, `index.html` and `THIRD_PARTY_NOTICES.md`. It fails on any of these:
1. **Pulls:** a `docker`, `podman`, `nerdctl`, `helm`, `oras` or `crane` `pull`, with or without `oci://`, from the frakma registry host or any host nested under it.
2. **Nested registry hostnames, anywhere in the text:** a host that ends in the registry host as a suffix, or a host under the frakma domain with a label starting with "registry" that isn't the registry host itself.
3. **Any other mention of the registry host,** unless the line says it fails TLS.

Hostnames are written out in the comment at the top of the script and in `test/scan.test.mjs`. They're left out of this README because the README is scanned too.

The one sentence the scan allows: registry.frakma.io fails the TLS certificate check, so pull images and charts from ghcr.io instead.

| Traces | Remediation (light) | Remediation (dark) |
| --- | --- | --- |
| ![traces](docs/screenshots/traces-light.png) | ![remediation, light](docs/screenshots/remediation-light.png) | ![remediation, dark](docs/screenshots/remediation-dark.png) |
