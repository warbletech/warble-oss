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
