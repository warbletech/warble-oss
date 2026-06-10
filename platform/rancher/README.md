# Rancher Manager — control-plane install (#74)

Unified multi-cluster management + IAM portal for the Warble/FRAKMA fleet.
Part of epic [#73](https://github.com/warble-platform/warble-oss/issues/73).

- **URL:** https://rancher.frakma.io
- **Namespace:** `cattle-system`
- **Chart:** `rancher` 2.14.2 (appVersion v2.14.2) from
  `https://releases.rancher.com/server-charts/stable`
- **Placement:** co-located on the AKS `warble-oss` cluster (see decision note below)

## Files

| File | Purpose |
|---|---|
| `../argocd/apps/rancher.yaml` | Rancher Helm `Application` (sync-wave 0) |
| `../argocd/apps/rancher-secrets.yaml` | `Application` for the two pre-req Secrets (sync-wave -1) |
| `authconfig.yaml` | Dex OIDC `AuthConfig` reference (activated via `testAndApply`, #75) |
| `rbac.yaml` | Dex group → Rancher role bindings template (#75) |
| `certificate.yaml` | cert-manager `Certificate` → `tls-rancher-ingress` |
| `external-secret.yaml` | ESO `ExternalSecret` → `bootstrap-secret` |

## Prerequisites

1. **cert-manager** (v1.15.0, present) + the `letsencrypt-prod` ClusterIssuer.
2. **external-secrets** operator + `azure-kv` ClusterSecretStore (present).
3. **ingress-nginx** (present) — Rancher ingress uses `ingressClassName: nginx`.
4. **AKV bootstrap secret** — create once before first sync:
   ```bash
   az keyvault secret set --vault-name warble-oss-kv \
       --name RANCHER-BOOTSTRAP-PASSWORD --value "$(openssl rand -base64 24)"
   ```
5. **DNS** — point `rancher.frakma.io` at the ingress-nginx LoadBalancer IP
   (Cloudflare). DNS01 issuance covers TLS regardless.

## Rollout (GitOps)

The app-of-apps root (`platform/argocd/app-of-apps.yaml`) auto-discovers
the two new `Application`s under `platform/argocd/apps/`. On merge to
`main`, Argo CD:

1. (wave -1) issues `tls-rancher-ingress` and materializes `bootstrap-secret`,
2. (wave 0) installs the Rancher chart.

Rancher pods CrashLoop until both Secrets exist — expected on first sync,
self-heals once they land.

Retrieve the bootstrap password and log in:
```bash
kubectl -n cattle-system get secret bootstrap-secret \
  -o jsonpath='{.data.bootstrapPassword}' | base64 -d; echo
```

## Smoke test

- `https://rancher.frakma.io` loads over a valid (non-self-signed) cert.
- Bootstrap login succeeds; set the server URL to `https://rancher.frakma.io`.
- `kubectl -n cattle-system get pods` all Running.

## SSO — Dex OIDC (#75)

Wires Rancher login to the existing Dex IdP (`dex.frakma.io`) so the fleet
has one IdP; Rancher layers cluster RBAC on top. No local-admin SSO.

**GitOps (merged with this PR):**

- Dex static client `rancher` — `platform/argocd/apps/dex.yaml`
  (redirect `https://rancher.frakma.io/verify-auth`, `groups` scope).
- ESO key `RANCHER_CLIENT_SECRET` ← AKV `DEX-RANCHER-CLIENT-SECRET` —
  `platform/dex/external-secret.yaml`.

**One-time manual steps (require `rancher.frakma.io` DNS live + cluster
access — NOT yet done, tracked on #75):**

1. **Provision the shared client secret** (one value, both sides):
   ```bash
   az keyvault secret set --vault-name warble-oss-kv \
       --name DEX-RANCHER-CLIENT-SECRET --value "$(openssl rand -base64 32)"
   # pull into Dex immediately (or wait the 1h refresh):
   kubectl -n dex annotate externalsecret dex-secrets \
       force-sync=$(date +%s) --overwrite
   kubectl -n dex rollout restart deploy/dex   # Dex reads clients at boot
   ```

2. **Point DNS** — `rancher.frakma.io` → ingress-nginx LB IP (Cloudflare).
   Confirm: `curl -sI https://rancher.frakma.io` returns the Rancher UI
   over a valid cert.

3. **Activate OIDC** (the `testAndApply` round-trip — cannot be a plain
   `kubectl apply`, see `authconfig.yaml` header). In the Rancher UI as
   the bootstrap admin: **☰ → Users & Authentication → Auth Provider →
   Keycloak (OIDC)**, and fill in the values recorded in
   `authconfig.yaml`:
   - Client ID `rancher`, Client Secret = the AKV value from step 1
   - Issuer `https://dex.frakma.io`
   - Rancher URL `https://rancher.frakma.io/verify-auth`
   - Scopes `openid profile email groups`
   Click **Enable** — Rancher opens a Dex login popup; a successful
   round-trip validates and activates the provider (and stores the secret
   in `cattle-global-data/keycloakoidcconfig-clientsecret`).

4. **Bind groups → roles** — replace the placeholder group emails in
   `rbac.yaml` with the real Workspace groups, confirm the
   `keycloakoidc_group://` principal from a test login, then:
   ```bash
   kubectl apply -f platform/rancher/rbac.yaml
   ```

### Group → role mapping

| Dex group (Workspace) | Rancher global role | Cluster role (`local`) |
|---|---|---|
| `platform-admins@warblecloud.com` | `admin` (global admin) | `cluster-owner` |
| `platform-engineering@warblecloud.com` | `user` | `cluster-member` |
| `platform-readonly@warblecloud.com` | `user` | `read-only` (project; cluster-wide needs a custom RoleTemplate) |

### Verification (#75 task 4 — deferred until DNS + cluster access)

- Log in via Dex (not local admin) at `https://rancher.frakma.io`.
- A `platform-admins` member lands as global admin.
- A non-admin group member sees only their scoped cluster access
  (no global admin, no other clusters).

## Next

- **#75** — Dex OIDC: GitOps half done; manual activation + RBAC binding +
  round-trip verification pending DNS/cluster access (steps above).
- **#76** — import GKE / AKS / EKS downstream clusters.

## Decision — placement (epic #73)

Rancher runs **on the cluster it also manages** (AKS `warble-oss`). Rancher's
documented best practice is a *dedicated* management cluster so a Rancher
upgrade can't disrupt managed workloads. We co-locate for now to avoid a
fourth cluster; the coupling (Rancher upgrade ↔ FinOps/reflexion blast
radius) is the accepted trade-off. Revisit before GA / as the fleet grows.

## Upgrades

Bump `targetRevision` in `rancher.yaml`. **Do not skip minor versions** —
Rancher requires sequential minor upgrades. Check cert-manager compatibility
for the target Rancher version before bumping.
