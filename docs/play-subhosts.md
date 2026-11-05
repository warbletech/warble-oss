# reflexion-play / phoenix-play.frakma.io (refs #135)

`play.frakma.io` resolves through Cloudflare. `reflexion-play.frakma.io` and
`phoenix-play.frakma.io` were NXDOMAIN as of 2026-11-05 (Cloudflare DNS
Status=3). play-web links those single-level hosts when `ROUTES_LIVE=1`
(warble-gcp-v3.0 #45; warble-oss #132). Nested names such as
`reflexion.play.frakma.io` are not used: Cloudflare free Universal SSL covers
`frakma.io` and `*.frakma.io` only.

## Chosen shape (match play.frakma.io; no new LB)

| Layer | Desired state in this repo | Live today |
|---|---|---|
| DNS | Proxied `A` -> `warble-demo-ip` (`8.233.78.16`), same as apex | NXDOMAIN |
| Edge TLS | Cloudflare Universal SSL (`*.frakma.io`) | N/A until DNS exists |
| Origin TLS | Existing `warble-demo-origin-tls` on Ingress `warble-demo` (SSL Full) | Unchanged |
| Ingress | Extra rules on `warbleoss/warble-demo` -> Service `play-frakma-proxy` | Only `play.frakma.io` (and warbleoss.org hosts) |
| Proxy | nginx `server_name` blocks in ConfigMap `play-frakma-proxy` | Apex `/` and `/status/*` only |
| Auth | Cloudflare Access + origin JWT validation (fail closed) | Not applied from this repo |

Gateway / HTTPRoute under `*.play.frakma.io` (warble-gcp-v3.0
`ingress-play-frakma`) is the paid alternative (extra LB + Advanced Certificate
Manager). It is **not** the path for #135.

Repo artifacts:

- `k8s/play-web/ingress-play-subhosts-patch.json` — JSON patch that adds the two
  Ingress rules onto `warble-demo`.
- `k8s/play-web/play-subhosts-proxy.yaml` — ConfigMap fragment with
  `play-subhosts.conf` (auth_request to a local access-jwt sidecar).
- `scripts/play/subhosts-dns.sh` — `plan` by default; `apply` is a live DNS write.

The access-jwt sidecar and Cloudflare Access app scripts live in
`warbletech/warble-gcp-v3.0` (`k8s/overlays/warble-byok/frontends`,
`scripts/play/cf-access-apps.sh`, docs in `docs/play-subhosts.md` there). Do not
expose Phoenix or reflexion-engine without that gate.

## Live steps (each needs approval; not done in #135)

1. **TODO (@warble-tech):** Confirm origin IP is still `8.233.78.16` /
   `warble-demo-ip`, and that Cloud Armor / Cloudflare-only policy status is
   acceptable before publishing the hosts.
2. **TODO (@warble-tech):** Create Cloudflare Access apps for both hosts
   (Zero Trust Free) and fill `TEAM_DOMAIN` / `AUD_BY_HOST` for the origin
   validator. Prefer the warble-gcp-v3.0 frontends overlay so auth is not skipped.
3. **TODO (@warble-tech):** Merge the proxy ConfigMap key and restart
   `deploy/play-frakma-proxy` in `warbleoss`; run `nginx -t` in the pod first.
4. **TODO (@warble-tech):** Patch Ingress `warble-demo`:
   `kubectl -n warbleoss patch ingress warble-demo --type json --patch-file k8s/play-web/ingress-play-subhosts-patch.json`
5. **TODO (@warble-tech):** `scripts/play/subhosts-dns.sh apply` (after Access
   exists so the hosts are not open on first resolve).
6. **TODO (@warble-tech):** Verify
   `curl -sI https://reflexion-play.frakma.io/` and
   `https://phoenix-play.frakma.io/` return 2xx/3xx with valid TLS (Access login
   redirect is expected). Keep play-web image `ROUTES_LIVE=0` until then; then
   flip `services.json` statuses to `live` and rebuild.

## Out of scope here

- No deploy, `kubectl apply`, Cloudflare dashboard, or DNS `apply` from CI.
- No `ROUTES_LIVE=1` in the published image until the hosts resolve and are gated.
- No product, pricing, or compliance claims beyond the free Universal SSL /
  Zero Trust Free notes already recorded in warble-gcp-v3.0 #45.

## Open questions for @warble-tech

1. Apply the warble-gcp-v3.0 `frontends` overlay as the single source of truth
   for proxy + Access JWT, and treat this repo's patch/ConfigMap as mirrors only?
2. Confirm whether Full (strict) origin TLS should be extended to the new hosts
   (today Full (strict) is documented for `play.frakma.io` only).
3. Any compliance or Access policy change required before the hosts are public
   DNS names (even behind Access)?
4. After DNS is live, should play-web ship with `ROUTES_LIVE=1` and
   `status: live`, or keep links dark until a separate approval?
