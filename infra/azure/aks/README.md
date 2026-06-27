# Azure / AKS deployment

```bash
az login
tofu init
tofu apply
$(tofu output -raw kubeconfig_command)

helmfile -f ../../shared/k8s-bootstrap/helmfile.yaml sync
```

`sku_tier = "Free"` keeps the AKS control plane free.
Workload Identity is enabled for OIDC-federated pod-to-Azure auth.
