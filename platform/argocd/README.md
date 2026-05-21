# Argo CD — warble-oss platform

Chart: `argo/argo-cd` (Helm). Release: `argocd` in namespace `argocd`.

```powershell
helm repo add argo https://argoproj.github.io/argo-helm
helm upgrade --install argocd argo/argo-cd `
  -n argocd --create-namespace `
  -f values.yaml
```

## OIDC via Dex

ArgoCD federates Google Workspace logins via the **external** Dex deployed
at <https://dex.frakma.io> ([apps/dex.yaml](apps/dex.yaml)) using the
pre-declared `argocd` static client. UI surfaces a **"Log in via Dex"** button
once both sides are configured.

The chart's bundled `argocd-dex-server` sidecar is explicitly **disabled**
(`dex.enabled: false` in [values.yaml](values.yaml)) — we use the standalone
Dex instance, not the embedded one. The chart ships the sidecar by default
and leaving it on means an idle pod that does nothing.

ArgoCD reads OIDC via `configs.cm.oidc.config` (external-provider mode), not
`configs.cm.dex.config` (which would configure the embedded sidecar). The two
keys are mutually exclusive in practice.

### One-time secret materialization

ArgoCD reads the Dex client secret from the `argocd-secret` Secret under the
key `oidc.dex.clientSecret`. Populate it from AKV the same way `dex-secrets`
is populated:

```powershell
$secret = az keyvault secret show `
  --vault-name warble-oss-kv `
  --name DEX-ARGOCD-CLIENT-SECRET `
  --query value -o tsv

kubectl -n argocd patch secret argocd-secret --type=merge `
  -p ('{"stringData":{"oidc.dex.clientSecret":"' + $secret + '"}}')

# Restart argocd-server so it re-reads argocd-cm and argocd-secret.
kubectl -n argocd rollout restart deploy/argocd-server
```

(ESO migration to drive this automatically from AKV is tracked as
follow-up issue #189 — same blocker as `dex-secrets` itself.)

### RBAC

`values.yaml` ships a conservative default:

- Domain users → `role:readonly`
- Members of Google group `argocd-admins@warblecloud.com` → `role:admin`

Edit `configs.rbac.policy.csv` in [values.yaml](values.yaml) to add per-team
or per-project rules.

### Verifying the wire-up

```powershell
# 1. Confirm oidc.config landed in argocd-cm
kubectl -n argocd get cm argocd-cm -o jsonpath='{.data.oidc\.config}'

# 2. Confirm the client secret landed
kubectl -n argocd get secret argocd-secret -o jsonpath='{.data.oidc\.dex\.clientSecret}' | base64 -d | wc -c
# (should print a small positive integer, not 0)

# 3. Confirm the bundled Dex sidecar is gone (post-disable)
kubectl -n argocd get pods | grep -i dex
# (should print nothing — argocd-dex-server should not be running)

# 4. Confirm /api/v1/settings advertises oidcConfig (NOT dexConfig)
curl -s https://argocd.frakma.io/api/v1/settings | jq '{dexConfig, oidcConfig}'

# 5. Hit ArgoCD; UI should show "Log in via Dex"
start https://argocd.frakma.io
```
