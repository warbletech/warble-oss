# KServe — RawDeployment install on AKS

KServe runs in **RawDeployment** mode (no Istio, no Knative). Inbound traffic is
served by `ingress-nginx`, TLS is issued by `cert-manager` via the
`letsencrypt-prod` ClusterIssuer, and model artefacts live in Azure Blob Storage
accessed via AKS workload identity.

## Files

| File | Purpose |
|---|---|
| `values.yaml` | Helm values + install order reference |
| `inferenceservice-config-patch.yaml` | Patches the controller ConfigMap so raw-deployment ingresses get the right class and cert-manager annotations |
| `serving-runtimes.yaml` | `ClusterServingRuntime`s for `huggingface`, `mlserver` (sklearn/xgboost/lightgbm/mlflow), and `sklearn` |
| `storage-azure.yaml` | `ClusterStorageContainer` for Azure Blob + `kserve-storage` SA wired for workload identity |
| `smoke-test-nomic-embed.yaml` | HuggingFace `nomic-embed-text-v1.5` `InferenceService` used to verify the install |
| `sample-inference-service.yaml` | Pre-existing Ollama example (kept for reference) |

## Install / re-apply

```sh
# 1. Patch controller config (runs against the live cluster; controller hot-reloads)
kubectl apply -f inferenceservice-config-patch.yaml

# 2. Register the default runtimes
kubectl apply -f serving-runtimes.yaml

# 3. Wire Azure Blob storage. EDIT storage-azure.yaml first to set the UAMI clientId.
kubectl apply -f storage-azure.yaml
```

## Storage URI convention

KServe's storage-initializer (`kserve/storage-initializer:v0.13.0`) understands:

- `https://<account>.blob.core.windows.net/<container>/<path>/`  ← **use this for Azure**
- `s3://...`, `gs://...`, `pvc://...`, `https://...` (generic)

The legacy `azureblob://<account>/<container>/<path>` shorthand seen in older
fixtures is **not** parsed by the initializer. The `ClusterStorageContainer` in
`storage-azure.yaml` registers regexes for the HTTPS form and the `azure://`
prefix; if you must keep `azureblob://`, add a regex there and ship a
sidecar/initializer that rewrites it — easier to just standardize on HTTPS.

`operator/api/v1alpha1/example-ragpipeline.yaml` has been updated. Audit any
other manifests under `k8s/`, `dags/`, or downstream consumers before assuming
Azure Blob URIs resolve.

## Workload identity setup (one-time)

```sh
RG=warble-oss-rg
AKS=warble-oss-aks
SA_NS=warble-models
SA_NAME=kserve-storage
SUB=$(az account show --query id -o tsv)

# 1. UAMI
az identity create -g "$RG" -n kserve-storage-id
CLIENT_ID=$(az identity show -g "$RG" -n kserve-storage-id --query clientId -o tsv)

# 2. RBAC on the storage account
az role assignment create \
  --assignee "$CLIENT_ID" --role "Storage Blob Data Reader" \
  --scope "/subscriptions/$SUB/resourceGroups/$RG/providers/Microsoft.Storage/storageAccounts/warbleosstate"

# 3. Federated credential mapping the K8s SA to the UAMI
ISSUER=$(az aks show -g "$RG" -n "$AKS" --query oidcIssuerProfile.issuerUrl -o tsv)
az identity federated-credential create -g "$RG" --identity-name kserve-storage-id \
  --name kserve-storage-fed --issuer "$ISSUER" \
  --subject "system:serviceaccount:${SA_NS}:${SA_NAME}" \
  --audiences api://AzureADTokenExchange

# 4. Patch storage-azure.yaml with $CLIENT_ID, then apply.
```

Repeat the federated credential step for every namespace that hosts
`InferenceService`s (the subject must match the SA's namespace).

## TLS through ingress-nginx + cert-manager

The patched `ingress` block in `inferenceservice-config-patch.yaml` injects:

- `kubernetes.io/ingress.class: nginx` (via `ingressClassName`)
- `cert-manager.io/cluster-issuer: letsencrypt-prod`
- `nginx.ingress.kubernetes.io/force-ssl-redirect: "true"`

Verification on a deployed `InferenceService`:

```sh
kubectl -n <ns> get ingress <isvc-name>          # check tls section is populated
kubectl -n <ns> get certificate                  # READY=True, no failure events
kubectl -n <ns> describe ingress <isvc-name> | grep -i cert-manager
```

If `cert-manager` does not pick up the ingress, confirm the `frakma.io`
wildcard cert in `k8s/ingress/cluster-issuer.yaml` is not satisfying the host
ahead of the per-isvc cert (look at the ingress's TLS host list).

## Smoke test

```sh
kubectl apply -f smoke-test-nomic-embed.yaml
kubectl -n warble-models get isvc nomic-embed-text -w   # wait READY=True
URL=$(kubectl -n warble-models get isvc nomic-embed-text -o jsonpath='{.status.url}')

curl -sS "$URL/v1/models/nomic-embed-text" \
  -H 'Content-Type: application/json' \
  -d '{"instances": ["hello world"]}' | jq '.predictions | length'
# expect: 1
```

If the storage-initializer fails, check:

```sh
kubectl -n warble-models describe pod -l serving.kserve.io/inferenceservice=nomic-embed-text
kubectl -n warble-models logs <pod> -c storage-initializer
```

Common failures and fixes:

- `403 AuthorizationPermissionMismatch` → UAMI missing `Storage Blob Data Reader`
- `subject not found` in token request → federated credential subject doesn't match `system:serviceaccount:<ns>:kserve-storage`
- `unsupported uri scheme` → manifest still uses `azureblob://`; switch to the HTTPS form
