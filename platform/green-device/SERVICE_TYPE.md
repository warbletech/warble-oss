# green-device service type policy

**Default:** every Service is `ClusterIP` (in-cluster only).

## Exceptions (may be `LoadBalancer` / public edge)

| Component | Why |
|-----------|-----|
| `ingress-nginx` / `ingress-nginx-marketing` controllers | Public HTTP edges (Lookout + marketing) |
| `agentgateway` Gateway / `AgentgatewayParameters` | Product edge (optional LB; currently ClusterIP behind nginx) |
| Istio ambient (`istiod`, `ztunnel`, `istio-cni`) | Mesh control/data plane — ClusterIP DaemonSets, no public LB |

## Must stay ClusterIP

Argo CD, Dex, OpenFaaS, MLflow, Airflow, KubeRay, KServe, Knative Kourier, cert-manager webhooks, FRAKMA app Services.

Enforced by:

- Helm values under `platform/green-device/*-values.yaml`
- `warble-gcp-v3.0/scripts/infra/enforce-clusterip.ps1`
- `deploy-frakma-us-green-device.ps1` (post-install)
