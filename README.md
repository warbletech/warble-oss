# FRAKMA Stack — by Warble OSS

> **F**aaS · **R**ay · **A**rgo · **K**Serve · **M**Lflow · **A**irflow

A production-grade, GitOps-native MLOps platform for Kubernetes.  
Open source. Apache 2.0. Built and maintained by [Warble Cloud](https://warblecloud.com).

[![License](https://img.shields.io/badge/license-Apache%202.0-blue.svg)](LICENSE)
[![Stack](https://img.shields.io/badge/stack-FRAKMA-emerald.svg)](https://frakma.io)
[![Cloud](https://img.shields.io/badge/cloud-AKS%20%7C%20GKE-blue.svg)](https://frakma.io/docs)
[![GitOps](https://img.shields.io/badge/gitops-Argo%20CD-orange.svg)](https://argoproj.github.io)

---

## What is FRAKMA?

FRAKMA is the open-source MLOps platform stack extracted from [Warble Cloud's](https://warblecloud.com) production infrastructure. It gives you a complete, self-hostable AI/ML platform on any Kubernetes cluster in under 30 minutes.

| Letter | Component | Role |
|--------|-----------|------|
| **F** | [OpenFaaS](https://openfaas.com) | Serverless functions — model inference endpoints, webhooks, triggers |
| **R** | [KubeRay](https://ray.io) | Distributed training, hyperparameter tuning, Ray Serve |
| **A** | [Argo CD](https://argoproj.github.io/cd) | GitOps continuous delivery — app-of-apps pattern |
| **K** | [KServe](https://kserve.github.io) | Kubernetes-native model serving (InferenceService CRD) |
| **M** | [MLflow](https://mlflow.org) | Experiment tracking, model registry, artifact store |
| **A** | [Airflow](https://airflow.apache.org) | Pipeline orchestration — training, promotion, data ingestion |

**Also included:** cert-manager · NGINX Ingress · Prometheus/Grafana · OpenTofu IaC · WarbleApp CRD operator

---

## Why FRAKMA?

|  | **FRAKMA** | Kubeflow | SageMaker | Vertex AI |
|---|---|---|---|---|
| **License** | Apache 2.0 | Apache 2.0 | Proprietary | Proprietary |
| **Self-hosted** | ✅ Any K8s | ✅ Any K8s | ❌ AWS only | ❌ GCP only |
| **Cloud lock-in** | None — runs on AKS, GKE, EKS, k3s | None | AWS | GCP |
| **GitOps-native** | ✅ Argo CD app-of-apps | ⚠️ DIY | ❌ Console / SDK | ❌ Console / SDK |
| **Composable** | ✅ Swap any component (Ray ↔ Dask, MLflow ↔ W&B) | ⚠️ Tightly coupled | ❌ AWS-native only | ❌ GCP-native only |
| **GPU autoscaling** | ✅ Spot, scale-to-zero | ⚠️ Manual config | ✅ Per-endpoint | ✅ Per-endpoint |
| **Cost model** | Your cluster + your LLM bill | Your cluster | Per-instance-hour + per-request | Per-instance-hour + per-request |
| **Time-to-platform** | < 30 min (one `kubectl apply`) | Hours–days | Account setup + config | Account setup + config |
| **Data residency** | Your VPC | Your VPC | AWS-managed | GCP-managed |
| **Operator pattern** | `WarbleApp` CRD reconciles whole stack | Per-component CRDs | N/A | N/A |

**TL;DR:** FRAKMA is what you'd get if Kubeflow had been designed for GitOps from day one and didn't ship a half-dozen overlapping CRDs to learn. If you're a platform team that already runs Kubernetes, you can be serving models in under 30 minutes without writing a single Helm chart.

---

## Architecture

```
                        ┌─────────────────────────────────────────┐
                        │              FRAKMA Platform             │
                        │                                          │
  Git Push ────────────▶│  Argo CD (GitOps)                       │
                        │      │                                   │
                        │      ├──▶ OpenFaaS   (F) ─ Functions    │
                        │      ├──▶ KubeRay    (R) ─ Training     │
                        │      ├──▶ KServe     (K) ─ Serving      │
                        │      ├──▶ MLflow     (M) ─ Registry     │
                        │      └──▶ Airflow    (A) ─ Pipelines    │
                        │                                          │
                        │  WarbleApp CRD ──▶ Reconciler           │
                        └─────────────────────────────────────────┘
                                       │
                        ┌──────────────▼──────────────┐
                        │   Grafana · Prometheus       │
                        │   cert-manager · NGINX       │
                        └──────────────────────────────┘
```

Full draw.io diagrams: [`docs/architecture/`](docs/architecture/)

---

## Quick Start

> **Want to try FRAKMA's ML lifecycle without a Kubernetes cluster?**
> See [`docs/poc/iris-validation.md`](docs/poc/iris-validation.md) for a reproducible local POC using the Iris dataset (about 270 MB of disk, no GPU required).

### Prerequisites

- Kubernetes cluster (AKS, GKE, EKS, or local k3s)
- `kubectl`, `helm`, `tofu` installed
- Azure CLI or gcloud (depending on cloud target)

### 1. Provision infrastructure (AKS)

```bash
# Bootstrap remote state
cd infra/azure/storage && tofu init && tofu apply

# Provision AKS cluster
cd infra/azure/aks
tofu init
tofu plan -out=tfplan && tofu apply tfplan

# Get kubeconfig
az aks get-credentials --resource-group warble-oss-rg --name warble-oss --overwrite-existing
kubectl get nodes
```

### 2. Bootstrap namespaces + Argo CD

```bash
kubectl apply -f k8s/namespaces/namespaces.yaml

helm repo add argo https://argoproj.github.io/argo-helm
helm install argocd argo/argo-cd \
  -n argocd --create-namespace \
  -f platform/argocd/values.yaml

kubectl wait --for=condition=available deployment/argocd-server -n argocd --timeout=120s

# One command — Argo CD takes over from here
kubectl apply -f platform/argocd/app-of-apps.yaml -n argocd
```

Access Argo CD:
```bash
kubectl port-forward svc/argocd-server -n argocd 8080:443
# https://localhost:8080
kubectl -n argocd get secret argocd-initial-admin-secret \
  -o jsonpath="{.data.password}" | base64 -d
```

### 3. Create required secrets

```bash
# GitHub PAT for Airflow GitSync
kubectl create secret generic airflow-git-secret -n airflow \
  --from-literal=username=<GITHUB_USER> \
  --from-literal=password=<GITHUB_PAT>

# MLflow Azure blob storage
kubectl create secret generic mlflow-azure-secret -n mlflow \
  --from-literal=AZURE_STORAGE_ACCESS_KEY=<STORAGE_KEY>

# Warble platform secrets
kubectl create secret generic warble-secrets -n warble-system \
  --from-literal=anthropic-api-key=<KEY> \
  --from-literal=database-url=<URL>
```

### 4. Deploy a model with the WarbleApp CRD

```yaml
# kubectl apply -f this
apiVersion: warble.io/v1alpha1
kind: WarbleApp
metadata:
  name: my-model
  namespace: warble-system
spec:
  stack: reflexion
  image: myregistry/my-model:v1.0.0
  replicas: 2
  ingress:
    enabled: true
    host: my-model.example.com
    tlsEnabled: true
  mlServing:
    enabled: true
    modelUri: "https://warbleosstate.blob.core.windows.net/mlflow-artifacts/my-model/v1/"
    runtime: mlserver
```

The operator reconciles: `Deployment → Service → Ingress → InferenceService → status`

It does not create an HPA. `spec.resources` is stored on the CRD and is not copied onto the container. Service and Ingress are created once; later port or host edits are not written back. Every pod gets `nodeSelector: warble.io/pool: workload`.

---

## Repository Structure

```
warble-oss/
├── infra/
│   └── azure/
│       ├── aks/          # OpenTofu — AKS cluster + node pools
│       └── storage/      # OpenTofu — remote state + blob containers
├── platform/
│   ├── argocd/
│   │   ├── values.yaml
│   │   ├── app-of-apps.yaml
│   │   └── apps/         # One Argo CD Application per component
│   ├── openfaas/
│   ├── airflow/
│   ├── mlflow/
│   ├── kserve/
│   └── kuberay/
├── operator/             # WarbleApp CRD operator  →  operator/README.md
│   ├── api/v1alpha1/     # CRD types + example manifests
│   ├── controllers/      # Reconciler (Deployment + Service + Ingress)
│   └── config/           # CRD manifest, RBAC, manager deployment
├── k8s/
│   ├── namespaces/
│   └── reflexion/        # Reflexion AI agent manifests  →  k8s/reflexion/README.md
│       ├── agents/       # WarbleApp CRs — one file per agent variant
│       └── qdrant.yaml   # Vector DB (infrastructure tier)
├── dags/                 # Airflow DAGs (GitSync)
└── docs/
    └── architecture/     # draw.io diagrams
```

---

## Node Pools (AKS reference)

| Pool | VM | Count | Purpose |
|------|----|-------|---------|
| `system` | Standard_DC4as_v5 | 3 (fixed) | kube-system, cert-manager, ingress |
| `workload` | Standard_DC8as_v5 | 2–10 (autoscale) | Argo CD, Airflow, MLflow, OpenFaaS |
| `gpu` | Standard_NC4as_T4_v3 | 0–4 (spot) | KServe, Ollama, KubeRay — scales to zero |

GPU spot cost: ~$0.52/hr per node when active.

---

## Platform Endpoints (post-install)

| Service | URL | Auth |
|---------|-----|------|
| Argo CD | `https://argocd.your-domain.com` | Secret: `argocd-initial-admin-secret` |
| Airflow | `https://airflow.your-domain.com` | Default: admin/admin — change immediately |
| MLflow | `https://mlflow.your-domain.com` | Basic auth via nginx annotation |
| OpenFaaS | `https://faas.your-domain.com` | Generated on install |
| Grafana | `https://grafana.your-domain.com` | Default: admin/admin |

---

## Deploying Reflexion AI (Agentic MLOps Stack)

Reflexion AI is Warble Cloud's autonomous incident resolution platform, built on top of FRAKMA and managed via the `WarbleApp` CRD. It ships three engine variants — swap between them by applying a single manifest:

| Variant | LLM Actor | LLM Critic | Use case |
|---------|-----------|------------|----------|
| `engine-vertex` | Gemini 2.5 Flash | Gemini 2.5 Flash | Production — best reasoning |
| `engine-groq` | Llama 3.1-8b (Groq) | Gemini 2.5 Flash | Cost-optimised |
| `engine-ollama` | Ollama (in-cluster) | Gemini 2.5 Flash | Air-gapped / private cloud |

```bash
# 1. Deploy supporting infra (once)
kubectl apply -f k8s/reflexion/qdrant.yaml

# 2. Create secrets (see k8s/reflexion/README.md)
kubectl apply -f /tmp/reflexion-secrets.yaml

# 3. Choose and apply an agent variant
kubectl apply -f k8s/reflexion/agents/engine-vertex.yaml
kubectl apply -f k8s/reflexion/agents/ai-server.yaml
kubectl apply -f k8s/reflexion/agents/executor.yaml
kubectl apply -f k8s/reflexion/agents/frontend.yaml

# 4. Check status
kubectl get wapp -n warble-system
```

Full deploy guide: [`k8s/reflexion/README.md`](k8s/reflexion/README.md)  
CRD spec + operator docs: [`operator/README.md`](operator/README.md)  
CI/CD workflows: [`reflexion-ai/.github/workflows/README.md`](https://github.com/warble-tech/reflexion-ai/blob/main/.github/workflows/README.md)

---

## Adding a DAG

Drop DAG files in `dags/` — Airflow GitSync picks them up within 60s, no restart needed.

```
dags/
├── avirka_finops_train.py
└── finops_ingest.py
```

GitSync loads every Python file in that directory. Those two are the DAGs in the tree today.

---

## Control plane

Rancher, Dex IAM, the artifact supply chain and backups are tracked in [#73](https://github.com/warbletech/warble-oss/issues/73); start at [`docs/control-plane/README.md`](docs/control-plane/README.md).

---

## Foundation

A CNCF Sandbox application for this repository was submitted on 4 December 2026:

https://github.com/cncf/sandbox/issues/562

This is **not** a CNCF project and **not** an LF AI & Data project. An automated pre-review on that issue applied the `Postponed` label, citing the reference-architecture concern disclosed in the application. The TOC has not voted to accept it, and no Contribution Agreement has been signed. Do not describe it as donated, contributed, or hosted by the CNCF or LF AI & Data.

## Built by Warble Cloud

FRAKMA is the open-source foundation of [Warble Cloud's](https://warblecloud.com) commercial MLOps and AIOps platform.

- **Starling MCP** — AI agent observability for Kubernetes → [warblecloud.com/starling](https://warblecloud.com/starling)
- **Reflexion AI** — Autonomous incident resolution → [warblecloud.com/reflexion](https://warblecloud.com/reflexion)
- **Murmuration Advisory** — Engineering consultancy → [warblecloud.com/murmuration](https://warblecloud.com/murmuration)

**Website:** [frakma.io](https://frakma.io) · **Docs:** [frakma.io/docs](https://frakma.io/docs)  
**GitHub:** [github.com/warbletech/warble-oss](https://github.com/warbletech/warble-oss)  
**License:** Apache 2.0
