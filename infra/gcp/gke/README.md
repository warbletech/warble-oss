# GCP / GKE deployment

```bash
gcloud auth application-default login
tofu init
tofu apply -var project_id=warble-tech
$(tofu output -raw kubeconfig_command)

# Deploy warble stack
helmfile -f ../../shared/k8s-bootstrap/helmfile.yaml sync
```

For a cheaper dev cluster, swap to **GKE Autopilot** by replacing
`google_container_cluster` block with `enable_autopilot = true`.
