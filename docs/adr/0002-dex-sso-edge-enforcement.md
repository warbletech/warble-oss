# ADR-0002: Enforce Dex SSO at the mesh edge

- **Status:** Proposed
- **Date:** 2026-06-10
- **Deciders:** Platform / warblecloud.ai
- **Implementing PRs:** warble-tech/warble-oss#82 (redirect-URI groundwork); mesh enforcement pending

## Context

Authentication for the cockpit surfaces (`scratchpad.warblecloud.ai`,
`cockpit.warblecloud.ai`) is enforced **inside the Next.js app** via
NextAuth, with Dex (`https://dex.frakma.io`) as the OIDC provider and a
Google connector restricted to the `warblecloud.com` Workspace
(`hostedDomains`). The **edge is unauthenticated** — any request reaches
the app, which then decides. This means:

- Every protected surface must re-implement auth correctly in-app.
- Non-Next.js or static surfaces (engine APIs, future agents) have no
  shared enforcement.
- A bug in app-level gating exposes the surface; there is no defence in
  depth.

ADR-0001 introduces an Istio edge. With Dex already issuing OIDC tokens
and PR #82 registering `scratchpad`'s callback on the `cockpit` static
client, we can move enforcement to the edge.

## Decision

We will **enforce Dex SSO at the Istio ingress gateway** for the
warblecloud.ai cockpit surfaces, defence-in-depth with the app:

1. **`RequestAuthentication`** on the gateway validating Dex-issued JWTs
   (`issuer: https://dex.frakma.io`, JWKS from its `.well-known`).
2. **`AuthorizationPolicy`** requiring a valid principal and the
   `warblecloud.com` hosted-domain claim — denying by default.
3. For the **interactive browser login** (OIDC code flow, not a bearer
   token), front the gateway with **oauth2-proxy in ext_authz mode**
   (Istio `extensionProvider` → `CUSTOM` action), reusing the existing
   oauth2-proxy+Dex pattern already proven for `openfaas`/`warble-docs`.
   oauth2-proxy performs the code exchange and sets the session; Istio
   authorizes on the result.
4. The app keeps its NextAuth `dex` provider as the **inner** layer
   (defence in depth), but the edge is the primary gate. The Google
   connector's `hostedDomains: [warblecloud.com]` remains the single
   source of "who is allowed" — satisfying "warble-only logins".

## Consequences

### Positive
- Single, uniform enforcement point for all cockpit surfaces and future
  engine/agent APIs behind the mesh.
- Defence in depth: edge + app both verify.
- Reuses Dex, the existing Google Workspace restriction, and the
  oauth2-proxy pattern — minimal new concepts.

### Negative / accepted tradeoffs
- oauth2-proxy becomes edge-critical infra (HA: ≥2 replicas, as today).
- Session/cookie domain and `NEXTAUTH_URL` must align per host
  (`scratchpad.` vs `cockpit.`) or callbacks break — see the
  `JWT_SESSION_ERROR` note in `platform/reflexion-frontend/README.md`.
- Bearer/API clients (agents) need a token path distinct from the
  browser cookie path; handled by the `RequestAuthentication` JWT rule.

### Rollout
- **Depends on ADR-0001 Phase 1.**
- Land PR #82 (Dex client redirect URIs) — done as groundwork.
- Phase 2a: enforce on `scratchpad.` (internal preview — safe blast
  radius) and validate.
- Phase 2b: enforce on `cockpit.` / `warblecloud.ai`.
- Coordinate with **ADR-0003**: once the edge is the sole gate, the
  in-app credentials provider can be retired.

### Interim fallback
If Istio Phase 1 slips, enforce the same Dex SSO on the **existing nginx
ingress** via `auth-url`/`auth-signin` annotations pointing at a
`warble-system` oauth2-proxy. Same security outcome, lifted to the mesh
later. This keeps the SSO rollout independent of the mesh timeline.

## Alternatives considered

- **Keep app-level-only enforcement.** No defence in depth; every new
  surface re-implements auth. Rejected.
- **Istio JWT-only (no oauth2-proxy).** Works for bearer-token API
  clients but not for an interactive browser login (no code-flow / UI).
  We need both, so oauth2-proxy stays for the human path.

## References

- ADR-0001 (mesh), ADR-0003 (break-glass retirement)
- `platform/argocd/apps/dex.yaml` (Google connector, `cockpit` client)
- `reflexion-ai/frontend/src/lib/auth.ts` (in-app `dex` provider)
- Istio ext_authz: https://istio.io/latest/docs/tasks/security/authorization/authz-custom/
