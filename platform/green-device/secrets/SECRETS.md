# Frakma green-device secrets component (MKT-010)

Bootstrap admin identities for FRAKMA stacks into **GCP Secret Manager**, then sync into cluster Secrets / Dex.

## Policy

- Never commit plaintext passwords.
- GSM is source of truth; values are JSON with **base64-encoded password**.
- Dex gets bcrypt hashes derived at apply time (not stored in git).

## Secret naming (`project: green-device-505513-k4`)

| GSM secret | Purpose |
|------------|---------|
| `frakma-admin-dex-ops` | Dex + cockpit platform admin |
| `frakma-admin-dex-mlops` | Dex MLOps operator |
| `frakma-admin-dex-readonly` | Dex read-only |
| `frakma-admin-airflow` | Airflow webserver admin |
| `frakma-admin-mlflow` | MLflow basic/admin (future oauth2-proxy) |
| `frakma-admin-argocd` | Argo CD local admin password |
| `frakma-admin-openfaas` | OpenFaaS gateway basic-auth |
| `frakma-admin-avirka` | Avirka API admin / future UI |

## JSON payload shape

```json
{
  "username": "ops",
  "email": "ops@warblecloud.com",
  "password_b64": "<base64 utf-8 password>",
  "role": "admin"
}
```

## Run

```powershell
# From warble-gcp-v3.0 or any cwd with gcloud/kubectl:
.\scripts\infra\bootstrap-frakma-secrets.ps1
.\scripts\infra\bootstrap-frakma-secrets.ps1 -Rotate   # regenerate passwords
.\scripts\infra\bootstrap-frakma-secrets.ps1 -DryRun
```

Maps to stories: **MKT-010**, **MKT-011** (Dex multi-user).
