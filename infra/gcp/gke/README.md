# GCP / GKE deployment

```bash
gcloud auth application-default login
terraform init
terraform apply -var project_id=warble-tech
$(terraform output -raw kubeconfig_command)

# Deploy warble stack
helmfile -f ../../shared/k8s-bootstrap/helmfile.yaml sync
```

For a cheaper dev cluster, swap to **GKE Autopilot** by replacing
`google_container_cluster` block with `enable_autopilot = true`.
