# Reflexion Cockpit Frontend — GitOps

Production deployment of the Reflexion cockpit (https://cockpit.warblecloud.ai)
running on the `warble-oss` AKS cluster, managed by ArgoCD + warble-operator.

## Architecture

```
        ┌────────────────────────────────────────────────────────────┐
        │  GitHub repo: warble-tech/warble-oss   (this dir)          │
        │    platform/reflexion-frontend/                            │
        │      ├── warbleapp.yaml      ← WarbleApp CR (the source)   │
        │      ├── ingress.yaml        ← cockpit.warblecloud.ai      │
        │      ├── externalsecret.yaml ← AKV → k8s Secret sync       │
        │      └── secretstore.yaml    ← AKV connection (workload ID)│
        └────────────────────────────────────────────────────────────┘
                                 │ (pull, every 3 min)
                                 ▼
        ┌────────────────────────────────────────────────────────────┐
        │  ArgoCD: Application "reflexion-frontend"                  │
        └────────────────────────────────────────────────────────────┘
                                 │
                                 ▼
        ┌────────────────────────────────────────────────────────────┐
        │  WarbleApp/warblecloud-frontend  ← created by ArgoCD       │
        └────────────────────────────────────────────────────────────┘
                                 │ (reconciled)
                                 ▼
        ┌────────────────────────────────────────────────────────────┐
        │  warble-operator                                            │
        │   creates Deployment + Service from WarbleApp spec          │
        └────────────────────────────────────────────────────────────┘
                                 │
                                 ▼
        ┌────────────────────────────────────────────────────────────┐
        │  Pod: warblecloud-frontend-* (Next.js 14, 3000)             │
        │   ↑ pulls image: warbleoss.azurecr.io/reflexion-frontend    │
        └────────────────────────────────────────────────────────────┘
                                 ▲
                                 │ pushed by CI on every merge
                                 │
        ┌────────────────────────────────────────────────────────────┐
        │  GitHub repo: warble-tech/reflexion-ai                     │
        │   .github/workflows/build-push-acr.yml                     │
        │     1. azure/login@v2 (federated OIDC)                     │
        │     2. Read Firebase config from Azure Key Vault           │
        │     3. az acr build with --build-arg NEXT_PUBLIC_FIREBASE_* │
        │     4. Tag :latest + :sha-<commit>                          │
        └────────────────────────────────────────────────────────────┘
```

**Two repos, two responsibilities:**

| Repo | Owns |
|---|---|
| `warble-tech/warble-oss` (this) | Runtime config: env vars, ingress, replicas, secrets wiring |
| `warble-tech/reflexion-ai` | App code + Docker image build pipeline |

ArgoCD does **not** manage the image tag — CI pushes `:latest` and the pod
pulls fresh on every restart. To force a new pull after CI push:

```bash
kubectl rollout restart deployment/warblecloud-frontend -n warble-system
```

## Secrets Flow (Azure Key Vault → Pod)

```
  Azure Key Vault: warble-oss-kv                  CI build args
  ┌────────────────────────────────┐              ┌─────────────────────────┐
  │ NEXT-PUBLIC-FIREBASE-API-KEY   │─────────────▶│ Docker build            │
  │ NEXT-PUBLIC-FIREBASE-*         │              │ (inlines into JS bundle)│
  │ NEXTAUTH-SECRET                │              └─────────────────────────┘
  │ ADMIN-EMAIL                    │
  │ ADMIN-PASSWORD-HASH            │              ExternalSecret sync (1h)
  │ DATABASE-URL                   │              ┌─────────────────────────┐
  │ GEMINI-API-KEY                 │─────────────▶│ k8s Secret              │
  └────────────────────────────────┘              │  - firebase-web-config  │
                                                  │  - warblecloud-secrets  │
                                                  └─────────────────────────┘
                                                            │
                                                            ▼
                                                  WarbleApp env →  Pod
```

For `NEXT_PUBLIC_*` Firebase vars, both paths matter:

1. **Build-time** — Next.js inlines these into the static JS bundle. CI must
   pull them from AKV and pass as `--build-arg` to `az acr build`.
2. **Runtime** — server-side rendering also reads them via `process.env.*`.
   ExternalSecret syncs AKV into `firebase-web-config` k8s Secret, which the
   WarbleApp env references.

Set them in **both** places or the cockpit will silently break.

## One-Time Setup (Azure Key Vault)

### 1. Create the vault

```bash
az keyvault create \
  --name warble-oss-kv \
  --resource-group warble-oss-rg \
  --location eastus \
  --sku standard \
  --enable-rbac-authorization true \
  --retention-days 7
```

### 2. Grant yourself write access

```bash
KV_SCOPE=$(az keyvault show -n warble-oss-kv --query id -o tsv)
MY_OID=$(az ad signed-in-user show --query id -o tsv)
az role assignment create \
  --role "Key Vault Secrets Officer" \
  --assignee $MY_OID \
  --scope $KV_SCOPE
```

### 3. Populate secrets from current values

Pull the current production values from GCP Secret Manager (where they
already live) and push them into AKV. The script below avoids printing
any value to terminal:

```bash
# Source: GCP Secret Manager in project warble-tech.
# Run after `gcloud auth login`.
KV=warble-oss-kv
GCP_PROJECT=warble-tech

sync_from_gcp() {
  local gcp_name="$1" akv_name="$2"
  local val
  val=$(gcloud secrets versions access latest --secret="$gcp_name" --project="$GCP_PROJECT")
  az keyvault secret set --vault-name "$KV" --name "$akv_name" --value "$val" --output none
  echo "synced: $gcp_name → $akv_name"
}

# Firebase web config (public client values)
sync_from_gcp NEXT_PUBLIC_FIREBASE_API_KEY              NEXT-PUBLIC-FIREBASE-API-KEY
sync_from_gcp NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN          NEXT-PUBLIC-FIREBASE-AUTH-DOMAIN
sync_from_gcp NEXT_PUBLIC_FIREBASE_PROJECT_ID           NEXT-PUBLIC-FIREBASE-PROJECT-ID
sync_from_gcp NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET       NEXT-PUBLIC-FIREBASE-STORAGE-BUCKET
sync_from_gcp NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID  NEXT-PUBLIC-FIREBASE-MESSAGING-SENDER-ID
sync_from_gcp NEXT_PUBLIC_FIREBASE_APP_ID               NEXT-PUBLIC-FIREBASE-APP-ID

# Firebase Admin SDK (server-side — used by NextAuth Credentials provider)
# Service-account JSON keys from console.firebase.google.com → Project settings →
# Service accounts → Generate new private key. The PRIVATE-KEY value is the
# raw PEM body with literal `\n` escapes preserved (do NOT real-newline it).
sync_from_gcp FIREBASE_ADMIN_PROJECT_ID    FIREBASE-ADMIN-PROJECT-ID
sync_from_gcp FIREBASE_ADMIN_CLIENT_EMAIL  FIREBASE-ADMIN-CLIENT-EMAIL
sync_from_gcp FIREBASE_ADMIN_PRIVATE_KEY   FIREBASE-ADMIN-PRIVATE-KEY

# reCAPTCHA Enterprise — same value as referenced in values.yaml; safe to embed
az keyvault secret set --vault-name $KV \
  --name NEXT-PUBLIC-RECAPTCHA-ENTERPRISE-SITE-KEY \
  --value "<copy-from-firebase-console-app-check>" --output none

# NextAuth + admin (rotate these — do not copy old values from history)
az keyvault secret set --vault-name $KV --name NEXTAUTH-SECRET     --value "$(openssl rand -base64 32)" --output none
az keyvault secret set --vault-name $KV --name ADMIN-EMAIL         --value "warble-admin" --output none
# Hash a new password with bcrypt (cost 12) before storing; never store plaintext.
# htpasswd -bnBC 12 "" "$NEW_PASS" | tr -d ':\n' | sed 's/^\$2y/$2b/'
az keyvault secret set --vault-name $KV --name ADMIN-PASSWORD-HASH --value "<bcrypt-hash>" --output none

# Backend secrets — pull from the existing k8s Secret rather than retyping
DB_URL=$(kubectl get secret warblecloud-secrets -n warble-system -o jsonpath='{.data.DATABASE_URL}' | base64 -d)
GEMINI=$(kubectl get secret warblecloud-secrets -n warble-system -o jsonpath='{.data.GEMINI_API_KEY}' | base64 -d)
AI_PRO=$(kubectl get secret warblecloud-secrets -n warble-system -o jsonpath='{.data.AI_PRO_KEY}' | base64 -d)
az keyvault secret set --vault-name $KV --name DATABASE-URL   --value "$DB_URL" --output none
az keyvault secret set --vault-name $KV --name GEMINI-API-KEY --value "$GEMINI" --output none
az keyvault secret set --vault-name $KV --name AI-PRO-KEY     --value "$AI_PRO" --output none
```

### 4. Set up Workload Identity for external-secrets-operator

Required for `ExternalSecret` CRs to authenticate to AKV at runtime.

```bash
# Enable OIDC + workload identity on the AKS cluster (if not done)
az aks update -g warble-oss-rg -n warble-oss \
  --enable-oidc-issuer --enable-workload-identity

OIDC_ISSUER=$(az aks show -g warble-oss-rg -n warble-oss --query oidcIssuerProfile.issuerUrl -o tsv)

# Create a managed identity for ESO
az identity create -g warble-oss-rg -n external-secrets-identity
ESO_CLIENT_ID=$(az identity show -g warble-oss-rg -n external-secrets-identity --query clientId -o tsv)

# Grant it read access on the vault
az role assignment create \
  --role "Key Vault Secrets User" \
  --assignee $ESO_CLIENT_ID \
  --scope $(az keyvault show -n warble-oss-kv --query id -o tsv)

# Federate with ESO ServiceAccount
az identity federated-credential create \
  --name eso-warble-oss \
  --identity-name external-secrets-identity \
  --resource-group warble-oss-rg \
  --issuer $OIDC_ISSUER \
  --subject system:serviceaccount:external-secrets:external-secrets \
  --audience api://AzureADTokenExchange

# Update the external-secrets ArgoCD app values with the client ID
# (set EXTERNAL_SECRETS_CLIENT_ID env var or hardcode in external-secrets.yaml)
echo "external-secrets client ID: $ESO_CLIENT_ID"
```

### 5. Set up Federated CI auth (GitHub Actions → Azure)

Required for `azure/login@v2` in `.github/workflows/build-push-acr.yml`.

```bash
# Create app registration for GitHub OIDC
APP_NAME="warble-tech-reflexion-ai-ci"
az ad app create --display-name $APP_NAME --query appId -o tsv
APP_ID=$(az ad app list --display-name $APP_NAME --query '[0].appId' -o tsv)
az ad sp create --id $APP_ID

# Grant it ACR push and Key Vault Secrets User
SUB_ID=$(az account show --query id -o tsv)
az role assignment create --role "AcrPush" --assignee $APP_ID \
  --scope "/subscriptions/$SUB_ID/resourceGroups/warble-oss-rg/providers/Microsoft.ContainerRegistry/registries/warbleoss"
az role assignment create --role "Key Vault Secrets User" --assignee $APP_ID \
  --scope $(az keyvault show -n warble-oss-kv --query id -o tsv)

# Federate with GitHub
az ad app federated-credential create --id $APP_ID --parameters '{
  "name": "github-reflexion-ai-main",
  "issuer": "https://token.actions.githubusercontent.com",
  "subject": "repo:warble-tech/reflexion-ai:ref:refs/heads/main",
  "audiences": ["api://AzureADTokenExchange"]
}'
# Also federate for workflow_dispatch (any branch)
az ad app federated-credential create --id $APP_ID --parameters '{
  "name": "github-reflexion-ai-dispatch",
  "issuer": "https://token.actions.githubusercontent.com",
  "subject": "repo:warble-tech/reflexion-ai:environment:production",
  "audiences": ["api://AzureADTokenExchange"]
}'

echo "Set these in reflexion-ai repo as GitHub Actions secrets:"
echo "  AZURE_CLIENT_ID=$APP_ID"
echo "  AZURE_TENANT_ID=$(az account show --query tenantId -o tsv)"
echo "  AZURE_SUBSCRIPTION_ID=$SUB_ID"
```

## Rotating Admin Password

```bash
# Generate new password + bcrypt hash
NEW_PASSWORD=$(openssl rand -base64 24)
NEW_HASH=$(htpasswd -bnBC 12 "" "$NEW_PASSWORD" | tr -d ':\n' | sed 's/^\$2y/$2b/')

# Push to AKV (ESO will sync to k8s within 1h, or trigger immediately)
az keyvault secret set --vault-name warble-oss-kv --name ADMIN-PASSWORD-HASH --value "$NEW_HASH"
kubectl annotate externalsecret/warblecloud-secrets force-sync="$(date +%s)" -n warble-system --overwrite

echo "New admin password: $NEW_PASSWORD"
echo "Save in 1Password. Pod restart will pick it up:"
echo "  kubectl rollout restart deployment/warblecloud-frontend -n warble-system"
```

## Manually Forcing a New Image Pull

ArgoCD doesn't manage the image tag (it's pinned to `:latest`). To pick up
the newest pushed image:

```bash
kubectl rollout restart deployment/warblecloud-frontend -n warble-system
```

Or use ArgoCD UI: select `reflexion-frontend` → Sync → enable "Replace" option.

## Troubleshooting

| Symptom | Likely cause | Fix |
|---|---|---|
| `FirebaseError: auth/invalid-api-key` in browser console | NEXT_PUBLIC_* missing from JS bundle (CI didn't pass build-args) | Trigger CI rebuild after confirming AKV has the values; bundle is regenerated |
| `JWT_SESSION_ERROR: decryption operation failed` | `NEXTAUTH_URL` mismatch with browser host | Verify WarbleApp env has `NEXTAUTH_URL=https://cockpit.warblecloud.ai` |
| ArgoCD shows OutOfSync after manual `kubectl set env` | warble-operator + ArgoCD both reconcile | Don't patch the Deployment — patch the WarbleApp CR (or git, preferred) |
| ExternalSecret stuck in `SecretSyncedError` | Workload identity not federated | Re-run step 4 of one-time setup |
