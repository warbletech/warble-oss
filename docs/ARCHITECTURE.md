# Architecture

## Loop
1. Data ingest — Airflow DAG
2. Embeddings — Ollama (e.g. nomic) on GPU nodes
3. Train / tune — KubeRay RayJob
4. Registry — MLflow (S3-compatible or Azure Blob artifacts)
5. Serve — KServe InferenceService (autoscaling, canary, shadow traffic)
6. Monitor — Prometheus + Grafana; drift triggers the Airflow retrain DAG

## Delivery
Argo CD app-of-apps: `gitops/bootstrap/app-of-apps.yaml` points at `gitops/apps/`, where each
file is an Argo CD Application for one Helm release. Infra (clusters, node pools, DNS) is OpenTofu.
TLS via cert-manager (e.g. DNS-01).

## Home cluster vs GPU burst (roadmap)
```
 home cluster (control plane)            neocloud GPU cluster(s)
 ┌───────────────────────────┐           ┌─────────────────────────┐
 │ Argo CD  Airflow  MLflow  │──GitOps──▶│ KubeRay workers         │
 │ Prometheus  Grafana       │           │ KServe predictors (GPU) │
 └───────────────────────────┘◀─metrics──└─────────────────────────┘
```
Open design questions: Argo CD multi-cluster registration vs ApplicationSet cluster generator;
artifact locality (MLflow store vs GPU region); identity/secrets across providers; egress cost.
