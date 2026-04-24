# warble-oss

Warble open-source cloud platform — AKS-based MLOps + serverless stack with a Kubernetes operator for deploying Warble products via the `warble.io/v1alpha1` CRD.

**License:** Apache 2.0 | **Cloud:** Azure East US | **K8s:** 1.29 | **GitOps:** Argo CD

---

## Architecture

| Diagram | Description |
|---------|-------------|
| [01-cluster-topology.drawio](docs/architecture/01-cluster-topology.drawio) | AKS node pools, namespaces, Azure services |
| [02-ml-pipeline.drawio](docs/architecture/02-ml-pipeline.drawio) | Data → Training → Serving → Monitoring |
| [03-crd-reconciliation.drawio](docs/architecture/03-crd-reconciliation.drawio) | WarbleApp operator reconciliation loop |

Open `.drawio` files with [diagrams.net](https://app.diagrams.net) or the VS Code Draw.io extension.

---

## Stack

| Layer | Technology |
|-------|-----------|
| Cloud | Azure AKS (East US) |
| GitOps | Argo CD (app-of-apps) |
| Serverless | OpenFaaS CE |
| Orchestration | Apache Airflow (KubernetesExecutor) |
| ML Tracking | MLflow + Azure Blob artifacts |
| ML Serving | KServe (InferenceService CRD) |
| Distributed Training | KubeRay (Ray 2.20) |
| Local LLM | Ollama on GPU spot nodes |
| IaC | OpenTofu (Terraform OSS fork) |
| Container Registry | Azure Container Registry (ACR) |
| Operator | warble.io/v1alpha1 WarbleApp CRD |

---

## Quick Start

### 1. Bootstrap remote state (run once)

```bash
cd infra/azure/storage
tofu init
tofu apply
```

### 2. Provision AKS cluster

```bash
az login
cd infra/azure/aks
tofu init
tofu plan -out=tfplan
tofu apply tfplan
```

Get kubeconfig:
```bash
az aks get-credentials --resource-group warble-oss-rg --name warble-oss --overwrite-existing
kubectl get nodes
```

### 3. Install namespaces

```bash
kubectl apply -f k8s/namespaces/namespaces.yaml
```

### 4. Bootstrap Argo CD

```bash
helm repo add argo https://argoproj.github.io/argo-helm
helm install argocd argo/argo-cd \
  -n argocd --create-namespace \
  -f platform/argocd/values.yaml

# Wait for Argo CD to be ready
kubectl wait --for=condition=available deployment/argocd-server -n argocd --timeout=120s

# Apply the app-of-apps — Argo CD takes over from here
kubectl apply -f platform/argocd/app-of-apps.yaml -n argocd
```

Access Argo CD UI:
```bash
kubectl port-forward svc/argocd-server -n argocd 8080:443
# https://localhost:8080
# Get initial password:
kubectl -n argocd get secret argocd-initial-admin-secret -o jsonpath="{.data.password}" | base64 -d
```

### 5. Apply cert-manager ClusterIssuers

```bash
# Wait for cert-manager to sync from Argo CD first
kubectl apply -f k8s/ingress/cluster-issuer.yaml
```

### 6. Create required secrets

```bash
# Airflow — GitHub token for GitSync (private repo)
kubectl create secret generic airflow-git-secret \
  -n airflow \
  --from-literal=username=warble-tech \
  --from-literal=password=<GITHUB_PAT>

# MLflow — Azure storage key
kubectl create secret generic mlflow-azure-secret \
  -n mlflow \
  --from-literal=AZURE_STORAGE_ACCESS_KEY=<STORAGE_KEY>

# Warble platform secrets
kubectl create secret generic warble-secrets \
  -n warble-system \
  --from-literal=anthropic-api-key=<KEY> \
  --from-literal=database-url=<URL>
```

### 7. Deploy a WarbleApp

```bash
# Install the CRD first (Argo CD syncs this automatically)
kubectl apply -f operator/config/crd/warbleapp-crd.yaml

# Deploy an example app
kubectl apply -f operator/api/v1alpha1/example-warbleapp.yaml

# Check status
kubectl get warbleapp -n warble-system
kubectl describe warbleapp reflexion-engine -n warble-system
```

---

## Repository Structure

```
warble-oss/
├── infra/
│   └── azure/
│       ├── aks/                    # OpenTofu — AKS cluster + ACR
│       │   ├── main.tf
│       │   ├── variables.tf
│       │   ├── outputs.tf
│       │   └── terraform.tfvars
│       └── storage/                # OpenTofu — remote state + blob containers
├── platform/
│   ├── argocd/
│   │   ├── values.yaml             # Argo CD Helm values
│   │   ├── app-of-apps.yaml        # Root Application (bootstrap this first)
│   │   └── apps/                   # One Application per platform component
│   │       ├── ingress-nginx.yaml
│   │       ├── cert-manager.yaml
│   │       ├── openfaas.yaml
│   │       ├── airflow.yaml
│   │       ├── mlflow.yaml
│   │       ├── kuberay.yaml
│   │       └── warble-operator.yaml
│   ├── openfaas/values.yaml
│   ├── airflow/values.yaml
│   ├── mlflow/values.yaml
│   ├── kserve/
│   │   ├── values.yaml
│   │   └── sample-inference-service.yaml
│   └── kuberay/
│       ├── values.yaml
│       └── raycluster.yaml
├── operator/
│   ├── api/v1alpha1/
│   │   ├── types.go                # WarbleApp CRD Go types
│   │   └── example-warbleapp.yaml
│   ├── controllers/
│   │   └── warbleapp_controller.go # Reconciler implementation
│   └── config/
│       ├── crd/warbleapp-crd.yaml  # CRD manifest
│       ├── rbac/role.yaml          # ClusterRole + binding
│       └── manager/manager.yaml    # Operator Deployment
├── k8s/
│   ├── namespaces/namespaces.yaml
│   └── ingress/cluster-issuer.yaml
├── dags/                           # Airflow DAGs (GitSync pulls from here)
└── docs/
    └── architecture/               # draw.io diagrams
```

---

## Node Pools

| Pool | VM Size | Count | Purpose |
|------|---------|-------|---------|
| `system` | Standard_D4s_v5 | 3 (fixed, zones 1-2-3) | kube-system, cert-manager, ingress |
| `workload` | Standard_D8s_v5 | 2–10 (autoscale) | Argo CD, Airflow, MLflow, OpenFaaS |
| `gpu` | Standard_NC4as_T4_v3 | 0–4 (spot, scale-to-zero) | KServe, Ollama, KubeRay workers |

GPU spot cost: ~$0.52/hr per node when active. Scales to zero when idle.

---

## WarbleApp CRD — `warble.io/v1alpha1`

```yaml
apiVersion: warble.io/v1alpha1
kind: WarbleApp
metadata:
  name: my-service
  namespace: warble-system
spec:
  stack: reflexion          # reflexion | kestrel | frontend | api | custom
  image: warbleoss.azurecr.io/my-service:v1.0.0
  replicas: 2
  ingress:
    enabled: true
    host: my-service.warblecloud.ai
    tlsEnabled: true
  mlServing:
    enabled: true           # creates a KServe InferenceService
    modelUri: "azureblob://warbleosstate/mlflow-artifacts/..."
    runtime: mlserver
    gpuEnabled: false
  airflow:
    dagId: my_retrain_dag   # triggers DAG on rollout
```

The operator reconciles: `Deployment → Service → Ingress → InferenceService → HPA → status`.

---

## Adding a DAG

Place DAG files in the `dags/` directory. Airflow GitSync picks them up within 60 seconds (no restart needed).

```bash
# Example structure
dags/
├── data_ingest.py
├── feature_pipeline.py
├── model_train.py
└── model_promote.py
```

---

## Auth

| Service | URL | Notes |
|---------|-----|-------|
| Argo CD | https://argocd.warblecloud.ai | Admin password in secret |
| Airflow | https://airflow.warblecloud.ai | Default: admin/admin (change immediately) |
| MLflow | https://mlflow.warblecloud.ai | Basic auth via nginx annotation |
| OpenFaaS | https://faas.warblecloud.ai | Basic auth generated on install |
