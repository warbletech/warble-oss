# AWS / EKS deployment

```bash
aws sso login   # or: aws configure
tofu init
tofu apply
$(tofu output -raw kubeconfig_command)

helmfile -f ../../shared/k8s-bootstrap/helmfile.yaml sync
```

EKS control plane is **$0.10/hr fixed** — destroy when not in use.
For long-lived dev, prefer GKE Autopilot or AKS Free tier.
