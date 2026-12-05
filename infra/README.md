# warble-oss / infra

OpenTofu IaC for deploying the warble-oss stack across the three majors.
Keep cloud-specific detail under `azure/`, `aws/`, `gcp/`. Anything that runs
*inside* the cluster (CRDs, operator chart, helmfile releases) lives in
`shared/k8s-bootstrap/` and is consumed identically from every cloud.

```
infra/
├── shared/
│   └── k8s-bootstrap/         # Helmfile + manifests applied to ANY cluster
├── azure/
│   └── aks/                   # AKS cluster + ACR + NetworkSecurity + Cilium-ready
├── aws/
│   └── eks/                   # EKS cluster + ECR + VPC + IRSA + EBS CSI
├── gcp/
│   └── gke/                   # GKE Autopilot/Standard + Artifact Registry + Workload Identity
└── README.md
```

## Module conventions

Each cloud module exposes the same outputs so downstream code (ArgoCD, helmfile)
doesn't care which cloud it ran on:

| Output                | Type   | Notes                                       |
|-----------------------|--------|---------------------------------------------|
| `cluster_name`        | string |                                             |
| `cluster_endpoint`    | string |                                             |
| `cluster_ca_cert`     | string | base64                                      |
| `kubeconfig_command`  | string | one-liner the dev runs to fetch credentials |
| `container_registry`  | string | ACR / ECR / Artifact Registry URL           |
| `oidc_provider_url`   | string | for Workload Identity / IRSA                |

## Deployment order

1. `tofu apply` in the chosen cloud module → cluster + registry up.
2. Run `kubeconfig_command` from output → kubectl context set.
3. From `infra/shared/k8s-bootstrap`: `helmfile sync`
   → ingress-nginx, Argo CD, kube-prometheus-stack, and Loki. The helmfile
   does not install the warble-operator or reflexion-ai. Those are applied
   from `operator/` and `k8s/reflexion/` (or Argo CD) after this bootstrap.
4. ArgoCD takes over for app-level syncs (warble-brain agents).

## Module maturity

| Cloud | Status | Notes |
|---|---|---|
| **Azure / AKS** | ✅ Production | Multi-pool (system/workload/GPU spot T4), Workload Identity, ACR Premium, Log Analytics, remote state in Azure Storage. Reference implementation. |
| **GCP / GKE**   | 🟡 Skeleton  | Single autoscaling pool + Artifact Registry + Workload Identity. Bring up to AKS parity (GPU pool, log routing, remote state in GCS). |
| **AWS / EKS**   | 🟡 Skeleton  | Community modules (terraform-aws-modules/eks). Bring up to AKS parity (GPU node group via Karpenter, IRSA per workload, remote state in S3+DynamoDB). |

## Cost notes

- **Azure AKS**: free control plane on Free tier, ~$0.10/hr node SKU baseline.
- **AWS EKS**: $0.10/hr control plane fixed + node costs.
- **GCP GKE Autopilot**: pay-per-pod, no node management. Standard ~$0.10/hr cp.

For PoC dev, prefer **GKE Autopilot** or **AKS Free tier** — both are cheaper
than EKS for low-traffic clusters.
