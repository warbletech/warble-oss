#!/usr/bin/env bash
# AKS → GCP Workload Identity Federation setup for warblecloud-engine.
#
# Run this ONCE from a shell where you can `gcloud auth login` interactively.
# Idempotent (uses `|| true` and `--quiet` where it matters) — safe to re-run.
#
# What it does:
#   1. Creates GCP service account reflexion-engine@warble-tech.iam.gserviceaccount.com
#   2. Grants BigQuery dataViewer + jobUser at project level (scope to dataset later if you want)
#   3. Creates Workload Identity Pool 'aks-warble-oss' + Provider 'aks-oidc'
#   4. Binds K8s SA system:serviceaccount:warble-system:reflexion-engine to impersonate the GCP SA
#   5. Prints the credential_configuration.json snippet I need to put in a ConfigMap
#
# After this completes successfully, paste the final OUTPUT block back to me
# and I'll apply the K8s side via the warble-oss PR.

set -euo pipefail

# ── Config (edit these only if names need to change) ────────────────────────
PROJECT_ID="warble-tech"
GSA_NAME="reflexion-engine"
GSA_EMAIL="${GSA_NAME}@${PROJECT_ID}.iam.gserviceaccount.com"
POOL_ID="aks-warble-oss"
PROVIDER_ID="aks-oidc"
KSA_NAMESPACE="warble-system"
KSA_NAME="reflexion-engine"

# AKS OIDC issuer URL — from `az aks show` (no trailing slash for issuer-uri)
AKS_ISSUER="https://eastus.oic.prod-aks.azure.com/04eeb672-a756-43a3-be31-5108feb66a7a/2ec1dbce-5e37-41f0-ae60-11592953bdd8"

# ── 0. Auth + project ───────────────────────────────────────────────────────
gcloud config set project "$PROJECT_ID"
PROJECT_NUMBER=$(gcloud projects describe "$PROJECT_ID" --format='value(projectNumber)')
echo "▶ Project: $PROJECT_ID (#$PROJECT_NUMBER)"

# ── 1. Enable required APIs (idempotent) ────────────────────────────────────
gcloud services enable \
  iam.googleapis.com \
  iamcredentials.googleapis.com \
  sts.googleapis.com \
  bigquery.googleapis.com

# ── 2. Service account ──────────────────────────────────────────────────────
gcloud iam service-accounts create "$GSA_NAME" \
  --display-name="Reflexion Engine (BigQuery billing reader)" \
  --description="Used by warblecloud-engine on AKS to read GCP billing export from BigQuery" \
  || echo "  (already exists)"

# ── 3. BigQuery roles ───────────────────────────────────────────────────────
# bigquery.dataViewer at project level reads any dataset. For least-privilege,
# scope to the billing-export dataset only (uncomment the dataset binding).
gcloud projects add-iam-policy-binding "$PROJECT_ID" \
  --member="serviceAccount:${GSA_EMAIL}" \
  --role="roles/bigquery.dataViewer" \
  --condition=None

gcloud projects add-iam-policy-binding "$PROJECT_ID" \
  --member="serviceAccount:${GSA_EMAIL}" \
  --role="roles/bigquery.jobUser" \
  --condition=None

# ── 4. Workload Identity Pool ───────────────────────────────────────────────
gcloud iam workload-identity-pools create "$POOL_ID" \
  --location="global" \
  --display-name="AKS warble-oss cluster" \
  --description="Trust pool for tokens issued by the warble-oss AKS cluster's OIDC issuer" \
  || echo "  (pool already exists)"

POOL_NAME=$(gcloud iam workload-identity-pools describe "$POOL_ID" \
  --location="global" --format='value(name)')
echo "▶ Pool: $POOL_NAME"

# ── 5. OIDC Provider trusting AKS issuer ────────────────────────────────────
# Attribute mapping pulls the K8s SA out of the JWT 'sub' claim:
#   sub: "system:serviceaccount:warble-system:reflexion-engine"
# We mirror that into google.subject + a custom attribute.k8s_sa for clarity.
gcloud iam workload-identity-pools providers create-oidc "$PROVIDER_ID" \
  --location="global" \
  --workload-identity-pool="$POOL_ID" \
  --display-name="AKS OIDC" \
  --issuer-uri="$AKS_ISSUER" \
  --attribute-mapping="google.subject=assertion.sub,attribute.k8s_sa=assertion.sub" \
  --attribute-condition="assertion.sub.startsWith('system:serviceaccount:${KSA_NAMESPACE}:${KSA_NAME}')" \
  || echo "  (provider already exists)"

PROVIDER_NAME="projects/${PROJECT_NUMBER}/locations/global/workloadIdentityPools/${POOL_ID}/providers/${PROVIDER_ID}"

# ── 6. Bind K8s SA → GCP SA ─────────────────────────────────────────────────
# This is the impersonation binding: tokens whose 'sub' matches the K8s SA
# above can mint access tokens AS the GCP SA.
gcloud iam service-accounts add-iam-policy-binding "$GSA_EMAIL" \
  --role="roles/iam.workloadIdentityUser" \
  --member="principal://iam.googleapis.com/${POOL_NAME}/subject/system:serviceaccount:${KSA_NAMESPACE}:${KSA_NAME}"

# ── 7. Discover the GCP billing export BigQuery table ──────────────────────
# Lists BQ datasets, finds one whose name suggests billing export, picks the
# most recently-modified gcp_billing_export_v1_* table. If none found, you
# need to enable billing export to BigQuery first:
#   GCP Console → Billing → Billing export → BigQuery export
echo ""
echo "▶ Searching for GCP billing-export table…"
BILLING_TABLE=""
for ds in $(bq ls --project_id="$PROJECT_ID" 2>/dev/null \
              | awk 'NR>2 {print $1}' \
              | grep -iE "billing|cost" || true); do
  table=$(bq ls --project_id="$PROJECT_ID" "$ds" 2>/dev/null \
            | awk 'NR>2 {print $1}' \
            | grep -E "^gcp_billing_export_v1_" \
            | head -1)
  if [ -n "$table" ]; then
    BILLING_TABLE="${PROJECT_ID}.${ds}.${table}"
    echo "   ✓ found: $BILLING_TABLE"
    break
  fi
done
if [ -z "$BILLING_TABLE" ]; then
  echo "   ✗ no gcp_billing_export_v1_* table found in any billing/cost dataset."
  echo "     If billing export to BigQuery isn't enabled yet, set it up at:"
  echo "       https://console.cloud.google.com/billing → Billing export → BigQuery export"
  echo "     Then re-run this script (idempotent) to capture the table name."
  BILLING_TABLE="<PASTE_TABLE_HERE_e.g._${PROJECT_ID}.billing_export.gcp_billing_export_v1_XXXXXX>"
fi

# ── 8. Print the values the K8s side needs ──────────────────────────────────
AUDIENCE="//iam.googleapis.com/${PROVIDER_NAME}"
SA_IMPERSONATION_URL="https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/${GSA_EMAIL}:generateAccessToken"

cat <<EOF

═══════════════════════════════════════════════════════════════
✓ DONE — paste the block below back to me:
═══════════════════════════════════════════════════════════════
PROJECT_NUMBER=${PROJECT_NUMBER}
GSA_EMAIL=${GSA_EMAIL}
AUDIENCE=${AUDIENCE}
SA_IMPERSONATION_URL=${SA_IMPERSONATION_URL}
BILLING_BQ_TABLE=${BILLING_TABLE}
═══════════════════════════════════════════════════════════════

These values are NOT secret — they're just identifiers; the actual trust
is enforced by the WIF provider's attribute-condition above.
EOF
