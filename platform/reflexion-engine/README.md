# reflexion-engine (warble-system)

Reflexion engine WarbleApp + supporting wiring. ArgoCD-tracked via
`platform/argocd/apps/reflexion-engine.yaml`.

## What's here

| File | Purpose |
|---|---|
| `serviceaccount.yaml` | Dedicated K8s SA `reflexion-engine` — `sub` claim of every projected token; must match the GCP WIF attribute-condition. |
| `credential-configmap.yaml.tmpl` | Template for `gcp-wif-credential` ConfigMap. Holds the GCP "external account" credential JSON. Placeholders `__AUDIENCE__` and `__SA_IMPERSONATION_URL__` are filled in once `wif-setup.sh` is run. The materialised file (without `.tmpl`) is what ArgoCD applies. |
| `warbleapp.yaml` | The WarbleApp CR. Pod runs as `reflexion-engine` SA, mounts a projected SA-token volume with the WIF audience, mounts the credential ConfigMap, and sets `GOOGLE_APPLICATION_CREDENTIALS` + `BILLING_BQ_TABLE`. |
| `wif-setup.sh` | One-time GCP-side IAM/WIF setup script. Run interactively (needs `gcloud auth login`). Idempotent. Prints the values that go into the credential ConfigMap + the WarbleApp env. |

## Setup flow (one-time)

1. **GCP side — run `wif-setup.sh` interactively:**
   ```bash
   gcloud auth login         # opens browser
   bash platform/reflexion-engine/wif-setup.sh
   ```
   Script creates the GCP SA, grants BigQuery roles, sets up the
   Workload Identity Pool + OIDC Provider trusting the AKS issuer,
   binds the K8s SA to impersonate the GCP SA, and (if billing export
   is already enabled) discovers the BQ table.

2. **Substitute the printed values** into:
   - `credential-configmap.yaml` — replace `__AUDIENCE__` and `__SA_IMPERSONATION_URL__`
   - `warbleapp.yaml` — replace `__AUDIENCE__` (in `serviceAccountToken`) and `__BILLING_BQ_TABLE__`

3. **Commit + merge.** ArgoCD picks it up. The engine pod restarts and
   uses WIF for all GCP API calls (BigQuery first; Cloud Trace too if
   we re-enable it later).

## How the cross-cloud token flow works

```
┌──────────────┐  1. K8s projects SA token
│ AKS pod       │     ─ audience = WIF audience
│ (engine)      │     ─ sub = system:serviceaccount:warble-system:reflexion-engine
└──────┬───────┘
       │ 2. Go process reads /etc/gcp/credential_configuration.json
       │    → GOOGLE_APPLICATION_CREDENTIALS
       ▼
┌──────────────┐  3. POST sts.googleapis.com/v1/token
│ GCP STS       │     {token: projected-SA-token, audience: …}
│ (token        │     ← federated access token
│  exchange)    │
└──────┬───────┘
       │ 4. POST iamcredentials.generateAccessToken
       │    impersonate reflexion-engine@warble-tech.iam.gserviceaccount.com
       ▼
┌──────────────┐  5. Short-lived OAuth access token
│ GCP SA        │     used for BigQuery / Cloud Trace / Logging APIs.
└──────────────┘
```

Trust is enforced at step 3 by the WIF provider's `attribute-condition`,
which requires the K8s SA `sub` to be exactly the engine's SA. Other
pods on the same cluster can't impersonate the GCP SA even if they
somehow got hold of a projected token, because their `sub` won't match.

## Rotating creds

- **K8s SA token**: re-rolled automatically by the kubelet on the projection
  TTL (1 hour here). No action needed.
- **GCP SA**: never has a static key. To revoke access entirely, delete the
  WIF pool — that breaks the trust chain instantly; no key to leak.
