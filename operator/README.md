# WarbleApp CRD Operator

The `warble-operator` watches `WarbleApp` custom resources and reconciles them into a `Deployment + Service + Ingress` trio on your cluster. It is the deployment primitive for every component in the Reflexion AI stack.

---

## CRD Spec Reference

```yaml
apiVersion: warble.io/v1alpha1
kind: WarbleApp
metadata:
  name: my-app
  namespace: warble-system
spec:
  # Stack identity — controls label warble.io/stack
  # Enum: reflexion | kestrel | frontend | api | custom
  stack: reflexion

  # Container image (required)
  image: warbleoss.azurecr.io/my-app:v1.2.3

  # Number of pod replicas (default: 2, min: 1, max: 50)
  replicas: 2

  # Port the container listens on (default: 8080)
  # Set to 8000 for FastAPI, 3000 for Next.js
  port: 8080

  resources:
    requests:
      cpu: 250m
      memory: 256Mi
    limits:
      cpu: "1"
      memory: 512Mi

  # Creates an nginx Ingress + cert-manager TLS certificate
  ingress:
    enabled: true
    host: my-app.frakma.io
    tlsEnabled: true          # uses letsencrypt-prod ClusterIssuer

  # Optional: create a KServe InferenceService alongside the Deployment
  mlServing:
    enabled: true
    modelUri: "https://warbleosstate.blob.core.windows.net/mlflow-artifacts/my-model/v1/"
    runtime: mlserver         # triton | mlserver | torchserve | ollama
    gpuEnabled: false

  # Env vars — plain value or secretKeyRef
  env:
    - name: LOG_LEVEL
      value: info
    - name: DATABASE_URL
      valueFrom:
        secretKeyRef:
          name: my-app-secrets
          key: DATABASE_URL

  # Optional: link an Airflow DAG (triggers dag on rollout events)
  airflow:
    dagId: my_retrain_dag
    scheduleInterval: "0 2 * * *"
```

### What the reconciler creates

| Resource | Name | Notes |
|----------|------|-------|
| `Deployment` | `<name>` | Image, replicas, env, containerPort, nodeSelector `warble.io/pool=workload` |
| `Service` | `<name>` | ClusterIP, port → `spec.port` (default 8080) |
| `Ingress` | `<name>` | nginx class, cert-manager letsencrypt-prod, TLS secret `<name>-tls` |
| `InferenceService` | `<name>-serving` | Only when `mlServing.enabled: true` |

### Status phases

```bash
kubectl get wapp -n warble-system

NAME                       STACK       REPLICAS   PHASE      AGE
reflexion-engine-vertex    reflexion   2          Running    5m
reflexion-ai-server        api         1          Deploying  30s
```

| Phase | Meaning |
|-------|---------|
| `Pending` | CR created, reconciler not yet processed |
| `Deploying` | Deployment created, 0 available replicas |
| `Running` | All desired replicas available |
| `Degraded` | Partial availability (some pods up) |
| `Failed` | Reconciler error — check operator logs |

---

## Build the Operator Image

```bash
cd operator/

# Build locally
docker build -t warbleoss.azurecr.io/warble-operator:latest .

# Push to ACR
az acr login --name warbleoss
docker push warbleoss.azurecr.io/warble-operator:latest

# Tag a release
docker tag warbleoss.azurecr.io/warble-operator:latest \
           warbleoss.azurecr.io/warble-operator:v0.1.0
docker push warbleoss.azurecr.io/warble-operator:v0.1.0
```

---

## Install the CRD and Operator

### 1. Install the CRD

```bash
kubectl apply -f operator/config/crd/warbleapp-crd.yaml
kubectl get crd warbleapps.warble.io
```

### 2. Apply RBAC

```bash
kubectl apply -f operator/config/rbac/role.yaml
```

### 3. Deploy the operator

```bash
# Edit operator/config/manager/manager.yaml to set the correct image tag first
kubectl apply -f operator/config/manager/manager.yaml

# Verify
kubectl get pods -n warble-system -l app=warble-operator
kubectl logs -n warble-system -l app=warble-operator --follow
```

### 4. Verify the CRD is live

```bash
kubectl api-resources --api-group=warble.io
# NAME          SHORTNAMES   APIVERSION            NAMESPACED   KIND
# warbleapps    wapp         warble.io/v1alpha1    true         WarbleApp
```

### Upgrade the operator

```bash
# Build + push new image
docker build -t warbleoss.azurecr.io/warble-operator:v0.2.0 .
docker push warbleoss.azurecr.io/warble-operator:v0.2.0

# Patch the manager deployment
kubectl set image deployment/warble-operator \
  manager=warbleoss.azurecr.io/warble-operator:v0.2.0 \
  -n warble-system

kubectl rollout status deployment/warble-operator -n warble-system
```

---

## Develop Locally (kubebuilder)

```bash
# Generate deepcopy + CRD manifests after changing types.go
controller-gen object:headerFile="hack/boilerplate.go.txt" paths="./..."
controller-gen crd paths="./..." output:crd:artifacts:config=config/crd

# Run the controller against your current kubeconfig (no cluster deploy needed)
go run ./cmd/main.go

# Run tests
go test ./...
```

For a local end-to-end check on the warble-harness Rancher Desktop / k3s stack, apply [`examples/reflexion-agent-local.yaml`](examples/reflexion-agent-local.yaml). [`examples/README.md`](examples/README.md) has the steps and the reconcile flow diagram.

---

## Troubleshooting

```bash
# Check operator logs
kubectl logs -n warble-system -l app=warble-operator

# Describe a WarbleApp for event trail
kubectl describe wapp reflexion-engine-vertex -n warble-system

# Force re-reconcile by annotating the CR
kubectl annotate wapp reflexion-engine-vertex -n warble-system \
  warble.io/reconcile-at="$(date -u +%FT%TZ)" --overwrite

# Check owned resources
kubectl get deploy,svc,ingress -n warble-system -l warble.io/app=reflexion-engine-vertex
```
