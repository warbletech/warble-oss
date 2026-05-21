# Grafana — warble-oss platform

Grafana ships as a subchart of `kube-prometheus-stack` (helmfile:
[../../infra/shared/k8s-bootstrap/helmfile.yaml](../../infra/shared/k8s-bootstrap/helmfile.yaml)).
The Grafana values block lives inside that helmfile under the
`kube-prometheus-stack` release; there is no separate Grafana Helm release.

## OIDC via Dex

Grafana federates Google Workspace logins via the **external** Dex deployed
at <https://dex.frakma.io> ([../argocd/apps/dex.yaml](../argocd/apps/dex.yaml))
using the pre-declared `grafana` static client. UI surfaces a **"Sign in
with Dex"** button on the Grafana login page once both sides are configured.

### One-time secret materialization

Grafana reads the Dex client secret from the env var
`GF_AUTH_GENERIC_OAUTH_CLIENT_SECRET`, sourced from the Kubernetes Secret
`grafana-oauth-secrets` in `monitoring`. Materialize it from AKV the same
way `dex-secrets` is populated:

```powershell
$secret = az keyvault secret show `
  --vault-name warble-oss-kv `
  --name DEX-GRAFANA-CLIENT-SECRET `
  --query value -o tsv

kubectl --context warble-oss -n monitoring create secret generic grafana-oauth-secrets `
  --from-literal=GF_AUTH_GENERIC_OAUTH_CLIENT_SECRET=$secret `
  --dry-run=client -o yaml | kubectl --context warble-oss apply -f -
```

The Secret name (`grafana-oauth-secrets`) is referenced from the helmfile via
`grafana.envFromSecret`; the chart wires it into the Grafana Deployment as
`envFrom`. Grafana's `grafana.ini` then interpolates `$__env{NAME}` to read
the value.

(ESO migration to drive this automatically from AKV is tracked as
follow-up issue #189 — same blocker as `dex-secrets` itself.)

### Applying the helmfile change

```powershell
cd c:\Users\avinash\projects\warble-tech\warble-oss\infra\shared\k8s-bootstrap
helmfile --kube-context warble-oss apply --selector name=kube-prometheus-stack
```

(Or run the equivalent `helm upgrade` if helmfile isn't on PATH:
`helm --kube-context warble-oss -n monitoring upgrade kube-prometheus-stack
prometheus-community/kube-prometheus-stack --version 65.1.1 --reuse-values
--set grafana.envFromSecret=grafana-oauth-secrets`. The cleanest path is
`helmfile apply` — it consumes the full values from helmfile.yaml.)

Grafana does **not** hot-reload grafana.ini changes; restart the pod:

```powershell
kubectl --context warble-oss -n monitoring rollout restart deploy/kube-prometheus-stack-grafana
```

### RBAC

The default mapping in [helmfile.yaml](../../infra/shared/k8s-bootstrap/helmfile.yaml):

- Members of `grafana-admins@warblecloud.com` → **Admin** (full read/write,
  user mgmt, plugin install)
- Other `@warblecloud.com` users → **Viewer** (read-only)

Edit `grafana.grafana.ini.auth.generic_oauth.role_attribute_path` to add
Editor mappings or per-team rules.

The built-in `admin` user (password from `GRAFANA_ADMIN_PASSWORD` env or
`warble-grafana` default) is preserved as a fallback — same pattern as
ArgoCD.

### Verifying the wire-up

```powershell
# 1. Confirm the secret exists
kubectl --context warble-oss -n monitoring get secret grafana-oauth-secrets

# 2. Confirm grafana.ini has the auth block (post-helm-apply)
kubectl --context warble-oss -n monitoring get cm kube-prometheus-stack-grafana `
  -o jsonpath='{.data.grafana\.ini}' | Select-String "generic_oauth" -Context 0,10

# 3. Confirm Grafana pod picked up the env var
kubectl --context warble-oss -n monitoring describe pod -l app.kubernetes.io/name=grafana `
  | Select-String "GF_AUTH_GENERIC_OAUTH"

# 4. Hit Grafana; login page should show "Sign in with Dex"
start https://grafana.frakma.io
```
