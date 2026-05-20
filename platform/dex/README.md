# Dex — OIDC federation for warble-oss

Helm chart is sourced upstream by the ArgoCD Application at
[`platform/argocd/apps/dex.yaml`](../argocd/apps/dex.yaml). All Dex
config (issuer, connectors, static clients) lives inline in that file's
`helm.values` so a single PR review shows every change.

This directory exists to host operator notes and any future supporting
manifests (NetworkPolicy, PodDisruptionBudget, etc.) that don't fit the
upstream chart.

## One-time setup

### 1. Google OAuth client

At [console.cloud.google.com → APIs & Services → Credentials](https://console.cloud.google.com/apis/credentials):

- Application type: **Web application**
- Name: `Dex — warble-oss`
- Authorized redirect URI: `https://dex.warblecloud.ai/callback`
- Scopes consented at OAuth consent screen (internal): `openid email profile`
  plus `https://www.googleapis.com/auth/admin.directory.group.readonly`
  for group claims (requires Workspace admin grant).

Save the resulting client ID + secret to AKV:

```bash
az keyvault secret set --vault-name warble-kv \
  --name DEX-GOOGLE-CLIENT-ID --value '<client-id>.apps.googleusercontent.com'
az keyvault secret set --vault-name warble-kv \
  --name DEX-GOOGLE-CLIENT-SECRET --value '<google-client-secret>'
```

### 2. Cockpit client secret

Generate a random secret and store both sides:

```bash
COCKPIT_SECRET=$(openssl rand -hex 32)
az keyvault secret set --vault-name warble-kv \
  --name DEX-COCKPIT-CLIENT-SECRET --value "$COCKPIT_SECRET"
```

The same value goes into reflexion-ai's `frontend-secrets` as
`DEX_COCKPIT_CLIENT_SECRET` (see reflexion-ai PR for the cockpit-side wiring).

### 3. Materialize the cluster Secret

ESO is not yet wired into warble-oss (filed as a follow-up). Until then,
populate by hand once per cluster:

```bash
kubectl create namespace dex --dry-run=client -o yaml | kubectl apply -f -
kubectl -n dex create secret generic dex-secrets \
  --from-literal=GOOGLE_CLIENT_ID=$(az keyvault secret show \
    --vault-name warble-kv --name DEX-GOOGLE-CLIENT-ID --query value -o tsv) \
  --from-literal=GOOGLE_CLIENT_SECRET=$(az keyvault secret show \
    --vault-name warble-kv --name DEX-GOOGLE-CLIENT-SECRET --query value -o tsv) \
  --from-literal=COCKPIT_CLIENT_SECRET=$(az keyvault secret show \
    --vault-name warble-kv --name DEX-COCKPIT-CLIENT-SECRET --query value -o tsv) \
  --dry-run=client -o yaml | kubectl apply -f -
```

### 4. DNS

Point `dex.warblecloud.ai` at the ingress-nginx external LB:

```bash
kubectl -n ingress-nginx get svc ingress-nginx-controller \
  -o jsonpath='{.status.loadBalancer.ingress[0].ip}'
# create A record dex.warblecloud.ai -> <that IP> at the DNS provider
```

cert-manager will issue the TLS cert automatically once DNS resolves.

### 5. Sync

```bash
kubectl -n argocd patch app dex --type merge \
  -p '{"operation":{"sync":{}}}'
```

Verify:

```bash
curl -sS https://dex.warblecloud.ai/.well-known/openid-configuration | jq .issuer
# expect: "https://dex.warblecloud.ai"
```

## Adding a new OIDC client

Edit the `staticClients` list in [`platform/argocd/apps/dex.yaml`](../argocd/apps/dex.yaml).
Each client needs a random `secretEnv` value materialized into `dex-secrets`
and shared with the consuming app. Commit + ArgoCD reconciles.

## Refs

- Issue: [warble-platform/reflexion-ai#167](https://github.com/warble-platform/reflexion-ai/issues/167)
- Phase 1 scope: this directory + cockpit NextAuth wire-up in reflexion-ai
- Phases 2-5 (ArgoCD/Grafana/MLFlow/oauth2-proxy clients, group→RBAC mapping)
  filed as sub-issues — track from #167.
