# Rancher Manager — control-plane install (#74)

Unified multi-cluster management + IAM portal for the Warble/FRAKMA fleet.
Part of epic [#73](https://github.com/warbletech/warble-oss/issues/73).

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
| `rbac.yaml` | Dex group → Rancher role bindings **template** (#75); placeholders only |
| `groups.env.example` | Parameter file for confirmed Dex group claim values |
| `render-rbac.sh` | Renders `rbac.yaml` from a filled `groups.env` (refuses placeholders) |
| `tests/run.sh` | Local lint / schema / structural checks (no cluster access) |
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

**Already in git (from [#92](https://github.com/warbletech/warble-oss/pull/92),
refined in this template):**

- Dex static client `rancher` — `platform/argocd/apps/dex.yaml`
  (redirect `https://rancher.frakma.io/verify-auth`, `groups` scope).
- ESO key `RANCHER_CLIENT_SECRET` ← AKV `DEX-RANCHER-CLIENT-SECRET` —
  `platform/dex/external-secret.yaml`. The secret value is never in git.
- `authconfig.yaml` — source-of-truth field record for the Keycloak
  (OIDC) provider. **Not** Argo-synced (see the file header).
- `rbac.yaml` — parameterized group → role template, including a custom
  cluster-context `dex-cluster-read-only` RoleTemplate. Not Argo-synced.

The `rancher-secrets` Argo app only reconciles `certificate.yaml` and
`external-secret.yaml`. Merging this tree does **not** enable OIDC or
bind any groups.

**One-time live steps** (need `rancher.frakma.io` DNS, AKS/`warble-oss`
cluster access, and an explicit OK — none of these have been run from
this PR):

1. **Provision the shared client secret** (one value, both sides). This
   writes a new secret in Azure Key Vault `warble-oss-kv` (standard AKV
   secret storage; no extra cluster or compute cost). Confirm it exists
   later with `az keyvault secret show --vault-name warble-oss-kv --name
   DEX-RANCHER-CLIENT-SECRET --query 'name' -o tsv` — do not print the
   value.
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
   over a valid cert. DNS itself is not a new paid product if the zone
   and wildcard already exist; changing the record is still a live change.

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
   Use a login that is already in at least one Dex group, so the `groups`
   claim is present. If the user authenticates but shows no groups in
   Rancher, `kubectl edit authconfigs.management.cattle.io keycloakoidc`
   and set `groupSearchEnabled: true`. If that makes Rancher call a
   Keycloak-style group API that Dex does not expose, revert it: the
   bindings below still work from the token claim once you have the
   exact principal string.
   Do **not** switch the provider to Generic OIDC without planning a
   new `testAndApply` and re-rendering bindings (`genericoidc_group://`
   is a different principal prefix).

4. **Bind groups → roles** — after one test login, read the exact
   principal from the user (Rancher UI → principalIDs, or
   `kubectl get users.management.cattle.io -o yaml`). Copy
   `groups.env.example` to `groups.env` and set the three `DEX_GROUP_*`
   values to the `<group>` part only (no `keycloakoidc_group://` prefix).
   Do not invent Workspace group names; leave a slot empty and skip that
   binding if the group is not confirmed.
   ```bash
   ./render-rbac.sh > rbac.rendered.yaml   # refuses leftover placeholders
   kubectl apply -f rbac.rendered.yaml     # after OIDC is active and CRDs exist
   ```
   `groups.env` and `rbac.rendered.yaml` are gitignored. For downstream
   clusters imported under #76, repeat the `ClusterRoleTemplateBinding`
   objects with that cluster's id as `clusterName` and namespace. Do not
   invent a project id for project-scoped bindings — list
   `projects.management.cattle.io` in the cluster namespace first.

### Group → role mapping

| Parameter (Dex `groups` claim) | Rancher global role | Cluster role (`local`) |
|---|---|---|
| `DEX_GROUP_ADMINS` | `admin` (global admin) | `cluster-owner` |
| `DEX_GROUP_ENGINEERING` | `user` | `cluster-member` |
| `DEX_GROUP_READONLY` | `user` | `dex-cluster-read-only` (custom cluster-context RoleTemplate: get/list/watch) |

PR #92 used provisional emails such as `platform-admins@warblecloud.com`
as examples. Those names are **unconfirmed** and are no longer hardcoded
in `rbac.yaml`.

### Verification (#75 task 4 — deferred until DNS + cluster access)

- Log in via Dex (not local admin) at `https://rancher.frakma.io`.
- An admins-group member lands as global admin.
- A non-admin group member sees only their scoped cluster access
  (no global admin, no other clusters).
- A readonly-group member can view the `local` cluster and cannot
  mutate it.

## Next

- **#75** — Dex OIDC: GitOps template is in the repo; manual secret
  provision, DNS, `testAndApply` activation, rendered RBAC apply, and
  login verification still need cluster access and an explicit OK.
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
