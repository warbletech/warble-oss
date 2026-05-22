# Dex — OIDC federation for warble-oss platform apps

The Helm chart is sourced upstream by the ArgoCD Application at
[`platform/argocd/apps/dex.yaml`](../argocd/apps/dex.yaml). All Dex
config (issuer, connectors, static clients) lives inline in that file's
`helm.values` so a single PR review captures every change.

Issuer: `https://dex.frakma.io` (on the Frakma OSS domain — the
consumers are OSS platform apps, so the issuer URL stays decoupled
from customer-facing `warblecloud.ai` surfaces).

## One-time setup

### 1. Google OAuth client

At [console.cloud.google.com → APIs & Services → Credentials](https://console.cloud.google.com/apis/credentials):

- Application type: **Web application**
- Name: `Dex — warble-oss`
- Authorized redirect URI: `https://dex.frakma.io/callback`
- OAuth consent screen (internal): scopes `openid email profile`
  plus `https://www.googleapis.com/auth/admin.directory.group.readonly`
  for the group-claim path used in Phase 5 RBAC mapping.

Save the resulting client id + secret to AKV:

```bash
az keyvault secret set --vault-name warble-oss-kv \
  --name DEX-GOOGLE-CLIENT-ID --value '<client-id>.apps.googleusercontent.com'
az keyvault secret set --vault-name warble-oss-kv \
  --name DEX-GOOGLE-CLIENT-SECRET --value '<google-client-secret>'
```

### 2. Per-client secrets

Each static OIDC client needs a random shared secret stored both in AKV
(for Dex) and in the consuming app's own secret store. Generate once,
store in two places:

```bash
for app in COCKPIT ARGOCD GRAFANA MLFLOW AIRFLOW OPENFAAS; do
  v=$(openssl rand -hex 32)
  az keyvault secret set --vault-name warble-oss-kv \
    --name DEX-${app}-CLIENT-SECRET --value "$v" > /dev/null
done
```

The cockpit-side value also needs to land in reflexion-ai's
`frontend-secrets` AKS Secret as `DEX_COCKPIT_CLIENT_SECRET` — see the
cockpit PR (warble-platform/reflexion-ai#188).

### 3. Materialize the cluster Secret

ESO syncs `dex-secrets` from AKV automatically — see
[`external-secret.yaml`](./external-secret.yaml), reconciled by the
ArgoCD app [`dex-secrets`](../argocd/apps/dex-secrets.yaml). One-hour
refresh. To force an immediate pull after rotating a key in AKV:

```bash
kubectl -n dex annotate externalsecret dex-secrets \
  force-sync=$(date +%s) --overwrite
kubectl -n dex rollout restart deploy dex   # Dex reads at startup
```

If you add a new static client (see "Adding a new OIDC client" below),
add a matching `data:` entry to `external-secret.yaml` so ESO knows to
sync the new AKV key.

### 4. DNS

`*.frakma.io` is on Cloudflare. Add a **DNS-only (grey-cloud)** A record
`dex` → ingress-nginx external IP. Orange-cloud breaks OIDC because
Cloudflare terminates TLS with its own cert and rewrites the `Host`
header that Dex relies on.

```bash
kubectl -n ingress-nginx get svc ingress-nginx-controller \
  -o jsonpath='{.status.loadBalancer.ingress[0].ip}'
# create A record dex.frakma.io -> <that IP> at dash.cloudflare.com
# (or via the Cloudflare API if you have a token with Zone:DNS:Edit)
```

cert-manager will issue the TLS cert automatically once DNS resolves.

### 5. Smoke test

```bash
curl -sS https://dex.frakma.io/.well-known/openid-configuration \
  | jq '{issuer, authorization_endpoint, scopes_supported}'
# expect: "issuer": "https://dex.frakma.io"
```

## Adding a new OIDC client

1. Edit the `staticClients` list in [`platform/argocd/apps/dex.yaml`](../argocd/apps/dex.yaml).
2. Generate a secret + write to AKV: `DEX-<APP>-CLIENT-SECRET`.
3. Add a matching `data:` entry to [`external-secret.yaml`](./external-secret.yaml)
   (mapping `<APP>_CLIENT_SECRET` → `DEX-<APP>-CLIENT-SECRET`).
4. Wait for ArgoCD to apply, then force ESO to sync now:
   `kubectl -n dex annotate externalsecret dex-secrets force-sync=$(date +%s) --overwrite`
5. Restart Dex (or wait — `selfHeal: true` will reconcile).
6. Configure the app side to point at `https://dex.frakma.io` with its
   matching client id + secret.

## Refs

- Issue: [warble-platform/reflexion-ai#167](https://github.com/warble-platform/reflexion-ai/issues/167)
- Cockpit-side wire-up: [warble-platform/reflexion-ai#188](https://github.com/warble-platform/reflexion-ai/pull/188)
- ESO follow-up: [warble-platform/reflexion-ai#189](https://github.com/warble-platform/reflexion-ai/issues/189) (landed — see `external-secret.yaml` + `argocd/apps/dex-secrets.yaml`)
- Phase 3 (per-app OIDC client config): [warble-platform/reflexion-ai#190](https://github.com/warble-platform/reflexion-ai/issues/190)
- Phase 5 (group → role mapping): [warble-platform/reflexion-ai#191](https://github.com/warble-platform/reflexion-ai/issues/191)
