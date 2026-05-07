# Azure / AKS deployment

```bash
az login
terraform init
terraform apply
$(terraform output -raw kubeconfig_command)

helmfile -f ../../shared/k8s-bootstrap/helmfile.yaml sync
```

`sku_tier = "Free"` keeps the AKS control plane free.
Workload Identity is enabled for OIDC-federated pod-to-Azure auth.
