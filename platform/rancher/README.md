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

## Next

- **#75** — wire Rancher auth to Dex OIDC (replaces local admin for SSO).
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
