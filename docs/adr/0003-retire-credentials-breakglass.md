# ADR-0003: Retire the credentials/admin break-glass login

- **Status:** Proposed
- **Date:** 2026-06-10
- **Deciders:** Platform / warblecloud.ai
- **Implementing PRs:** pending (depends on ADR-0002 edge enforcement live)

## Context

The cockpit frontends expose two login paths
(`reflexion-ai/frontend/src/app/login/page.tsx`):

- **Beta tab** — "Continue with Google" via Dex SSO (the intended path).
- **Admin tab** — a NextAuth **`CredentialsProvider`** (email +
  bcrypt-hashed password) acting as a **break-glass** account
  (`admin@warblecloud.com`; hash in AKV `warble-oss-kv/ADMIN-PASSWORD-HASH`
  → `warblecloud-secrets`). The password was rotated 2026-06-10.

The directive is **"warble-only logins, remove admin-based route login"**:
Dex/Google SSO should be the *sole* way into warblecloud.ai. With
ADR-0002 moving enforcement to the edge, the in-app credentials path
becomes both redundant and a wider attack surface (a static credential
that bypasses the Workspace restriction).

## Decision

We will **remove the credentials/break-glass login entirely** once
ADR-0002 edge SSO is enforced and verified on both cockpit hosts:

1. Delete the `CredentialsProvider` from `auth.ts` and the **admin tab**
   from `login/page.tsx`. `dex` becomes the only NextAuth provider.
2. Remove `ADMIN_EMAIL` / `ADMIN_PASSWORD_HASH` from the
   `scratchpad-frontend` / `warblecloud-frontend` env and from AKV
   (`ADMIN-PASSWORD-HASH`, `ADMIN-EMAIL`), and drop them from
   `external-secret.yaml` so ESO stops syncing them.
3. Dex's Google connector (`hostedDomains: [warblecloud.com]`) is the
   single authorization gate. **`enablePasswordDB` stays `false`** in
   Dex — no static passwords anywhere.

## Consequences

### Positive
- One auth path, one place to reason about; no static credential to leak,
  rotate, or phish.
- Enforces "warble-only" by construction — every login is a Workspace
  identity.

### Negative / accepted tradeoffs — **lockout risk (accepted)**
- **If Dex or Google is unavailable, *no one* can log in.** There is no
  in-app recovery path after this change. The team has **explicitly
  accepted** this posture. The risk is mitigated *operationally*, not by
  a backdoor:
  - **Dex HA** (≥2 replicas, already configured) and Google Workspace's
    own SLA are the availability guarantees.
  - **Multiple Workspace super-admins** ensure no single-person lockout.
  - **Cluster-level break-glass remains** via `kubectl` (operators can
    reach the workload directly), so platform recovery never depends on
    the cockpit UI.
  - If a UI-level emergency path is ever needed, it returns as a
    **separate, sealed** ADR (e.g. an IP-restricted, time-boxed Dex
    static client) — not the always-on admin tab we are removing.
- The 2026-06-10 rotation is **not wasted**: it secured the account for
  the interim window before this removal lands.

### Rollout
- **Hard dependency on ADR-0002** being live and verified on
  `scratchpad.` *and* `cockpit.` Do **not** remove the credentials path
  before SSO is confirmed working end-to-end, or we self-inflict a
  lockout during the gap.
- Sequence: ADR-0002 Phase 2b green → remove admin tab from UI → remove
  provider + secrets → delete AKV keys last (so rollback is possible
  until the UI/provider removal is confirmed in prod).

## Alternatives considered

- **Keep a hardened/sealed break-glass** (IP-restricted credential or
  sealed Dex static-password client). Lower lockout risk, but the team
  chose the cleaner single-path posture; the sealed option is documented
  as the *future* recovery mechanism if ever required.
- **Hide the admin tab but keep the provider.** Security theatre — the
  credential endpoint still exists. Rejected.

## References

- ADR-0002 (edge SSO — hard prerequisite)
- `reflexion-ai/frontend/src/lib/auth.ts`, `.../app/login/page.tsx`
- `platform/dex/external-secret.yaml`, `platform/reflexion-frontend/README.md`
- Memory: scratchpad admin password rotated 2026-06-10
