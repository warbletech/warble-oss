# FRAKMA OSS

**A GitOps-native, Apache-2.0 MLOps stack for Kubernetes.** Open-source tools assembled into one
coherent platform, managed declaratively from Git with an Argo CD app-of-apps.

> Neoclouds are the future edge. FRAKMA keeps the control plane yours and lets GPU work burst
> to whichever neocloud has the right accelerator, region, and price, with no lock-in.

## Stack
| Layer | Project |
|---|---|
| GitOps delivery | Argo CD (app-of-apps) |
| Pipeline orchestration | Apache Airflow (GitSync DAGs) |
| Distributed training | KubeRay (RayCluster / RayJob) |
| Experiment tracking & registry | MLflow |
| Model serving | KServe (InferenceService) |
| Serverless functions | OpenFaaS |
| Observability | Prometheus, Grafana |
| TLS / ingress | cert-manager, NGINX Ingress |
| Infrastructure as code | OpenTofu |

## Principles (from frakma.io)
- **Everything is code.** If it isn't in a PR, it doesn't exist.
- **Closed loop.** Drift detected → Airflow retrain → MLflow promotes → KServe serves.
- **Kubernetes-native.** CRD-first (InferenceService, RayCluster, WarbleApp).
- **Open source, forever.** Apache-2.0; every component can be forked and run on-prem.
- **Composable.** Each component is a Helm release; use all or a few.
- **Cloud-agnostic.** frakma.io lists AKS and GKE as tested; neocloud targets are on the roadmap below.

## Neocloud vision: GPU burst
The control plane (Argo CD, Airflow, MLflow) stays on your home cluster. GPU-heavy work (KubeRay
jobs, KServe predictors) is scheduled to GPU clusters at neoclouds such as Akamai Cloud (LKE),
OVHcloud, RunPod, Scaleway, and Nebius. See [docs/NEOCLOUD_PROVIDERS.md](docs/NEOCLOUD_PROVIDERS.md).
Status: **roadmap**. No neocloud integration is validated yet and no performance or cost results are claimed.

## Layout
```
gitops/
  bootstrap/app-of-apps.yaml   # root Argo CD Application
  apps/                        # one Argo CD Application per component
  clusters/example/            # per-cluster values (home + GPU burst)
docs/  ARCHITECTURE.md  NEOCLOUD_PROVIDERS.md  CFP.md
```

## Quick start (outline)
```bash
helm repo add argo https://argoproj.github.io/argo-helm
helm install argocd argo/argo-cd -n argocd --create-namespace
kubectl apply -n argocd -f gitops/bootstrap/app-of-apps.yaml
```

## License
Apache-2.0. See [LICENSE](LICENSE). Contributions welcome; see [CONTRIBUTING.md](CONTRIBUTING.md).

## Conference proposals
CFP drafts (all unsubmitted) are in [cfp/](cfp/README.md).
