# WarbleApp operator

The `warble-operator` is a reusable Kubernetes operator. It watches `WarbleApp` custom resources and reconciles each one into a `Deployment`, `Service`, and (optionally) an `Ingress`. When `spec.mlServing.enabled` is set, it can also create a KServe `InferenceService`.

It is designed to run on a generic cluster: you provide the container image, and you can set scheduling and ingress options on the CR. You do not need the rest of the FRAKMA / warble-oss GitOps stack (`k8s/`, `platform/`, and similar paths in this repository). Those trees are example and integration material, not a required dependency of the operator.

The same operator binary also contains experimental `RAGPipeline` and `ReflexionAgent` controllers. They are not required to use `WarbleApp`.

**Breaking change for existing WarbleApp objects:** earlier operator versions always set `nodeSelector: warble.io/pool=workload` on application pods and always annotated Ingresses with `cert-manager.io/cluster-issuer: letsencrypt-prod`. Those defaults have been removed so the operator can be used outside Warble's clusters. If you still need them, set `spec.nodeSelector` and `spec.ingress.clusterIssuer` (and `spec.ingress.ingressClassName` if you want a specific IngressClass) on each `WarbleApp`.

---

## CRD Spec Reference

```yaml
apiVersion: warble.io/v1alpha1
kind: WarbleApp
metadata:
  name: my-app
  namespace: warble-system
spec:
  # Label warble.io/stack. Use "custom" for a generic application.
  # Historical enum values also include reflexion, kestrel, frontend, api.
  stack: custom

  # Container image (required)
  image: example.registry.example/my-app:v1.2.3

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

  # Optional. If omitted, no nodeSelector is set.
  # nodeSelector:
  #   disktype: ssd

  # Optional Ingress. Class and cert-manager issuer are unset unless you set them.
  ingress:
    enabled: true
    host: my-app.example.com
    tlsEnabled: true
    ingressClassName: nginx     # optional
    clusterIssuer: letsencrypt-prod  # optional; omitted means no cert-manager annotation

  # Optional: create a KServe InferenceService alongside the Deployment
  mlServing:
    enabled: true
    modelUri: "https://warbleosstate.blob.core.windows.net/mlflow-artifacts/my-model/v1/"
    runtime: mlserver         # triton | mlserver | torchserve | ollama
    modelFormat: sklearn      # KServe model format; defaults from runtime (mlserver→sklearn)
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
| `Deployment` | `<name>` | Image, replicas, env, containerPort; `nodeSelector` only if `spec.nodeSelector` is set |
| `Service` | `<name>` | ClusterIP, port → `spec.port` (default 8080) |
| `Ingress` | `<name>` | Optional. IngressClass and cert-manager issuer only if you set them; TLS secret `<name>-tls` when `tlsEnabled` is true |
| `InferenceService` | `<name>-serving` | Only when `mlServing.enabled: true` |

### Accepted by the API, not applied

| Input | What the reconciler does |
|-------|--------------------------|
| `spec.resources` | Accepted on the CRD. Not copied onto the container. |
| Service and Ingress updates | Created if missing. A later change to the port or Ingress host is not written back. |
| `nodeSelector` | Always `warble.io/pool: workload`. Not configurable. |
| `WATCH_NAMESPACE` | Set on the operator Deployment and chart. `cmd/main.go` does not read it. The manager watches every namespace (controller-runtime's default). An empty value in the manifest matches that behavior; a non-empty value would be ignored. |
| HorizontalPodAutoscaler | Not created. |

`spec.resources` is left unapplied on purpose in this change: copying it would roll every WarbleApp that set it. The field stays in the CRD so manifests do not need to drop it.

### Status phases

```bash
kubectl get wapp -n warble-system

NAME                       STACK       REPLICAS   PHASE      AGE
reflexion-engine-vertex    reflexion   2          Running    5m
reflexion-ai-server        api         1          Deploying  30s
```

| Phase | Meaning |
|-------|---------|
| `Pending` | Declared on the CRD. This reconciler does not set it. |
| `Deploying` | The Deployment has zero available replicas |
| `Running` | Available replicas equal the desired count |
| `Degraded` | Some but not all replicas are available |
| `Failed` | Declared on the CRD. This reconciler does not set it. |

When `status.inferenceServiceRef` is set, the reconciler overwrites the Ready condition to True even if the phase is Degraded. Pending and Failed are part of the CRD enum and are not written.

---

## Build the operator

The operator is a Go module in this directory. It builds without the rest of the repository.

```bash
cd operator/
go test ./...
go build -o bin/manager ./cmd

# Container image (use any registry you control)
docker build -t <registry>/warble-operator:v0.1.0 .
docker push <registry>/warble-operator:v0.1.0
```

---

## Install the CRD and Operator

### 1. Install the CRD

```bash
kubectl apply -f operator/config/crd/warble.io_warbleapps.yaml   # generated by `make manifests`
kubectl get crd warbleapps.warble.io
```

### 2. Apply RBAC

```bash
kubectl apply -f operator/config/rbac/role.yaml
```

### 3. Deploy the operator

```bash
# Edit operator/config/manager/manager.yaml and set image to the image you pushed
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
# Build + push a new image to your registry
docker build -t <registry>/warble-operator:v0.2.0 .
docker push <registry>/warble-operator:v0.2.0

# Patch the manager deployment
kubectl set image deployment/warble-operator \
  manager=<registry>/warble-operator:v0.2.0 \
  -n warble-system

kubectl rollout status deployment/warble-operator -n warble-system
```

### Install with Helm, or adopt an existing install

The chart in `operator/config/local/chart` deploys the operator Deployment, ServiceAccount, ClusterRole and ClusterRoleBinding. Key values: `image.*`, `replicaCount` (leader election is on, so >1 is safe), `nodeSelector`, `tolerations`, `affinity`, `watchNamespace`, `resources`, and `cockpit.url` / `cockpit.tokenSecret` (#29).

Fresh install:

```bash
helm upgrade --install warble-operator operator/config/local/chart \
  -n warble-system --create-namespace \
  --set image.repository=<registry>/warble-operator --set image.tag=<tag>
```

**Adopting an operator that was applied with `kubectl`** (#27). Helm refuses to install over objects it doesn't own. Label and annotate them for the release first, then run the same `helm upgrade --install`. The pod is updated in place, not recreated, as long as the rendered spec matches what is running.

```bash
NS=warble-system; REL=warble-operator
for obj in deployment/warble-operator serviceaccount/warble-operator; do
  kubectl -n "$NS" label    "$obj" app.kubernetes.io/managed-by=Helm --overwrite
  kubectl -n "$NS" annotate "$obj" meta.helm.sh/release-name="$REL" meta.helm.sh/release-namespace="$NS" --overwrite
done
for obj in clusterrole/warble-operator-role clusterrolebinding/warble-operator-rolebinding; do
  kubectl label    "$obj" app.kubernetes.io/managed-by=Helm --overwrite
  kubectl annotate "$obj" meta.helm.sh/release-name="$REL" meta.helm.sh/release-namespace="$NS" --overwrite
done

# Render first and compare with the live objects. Set the values (image,
# resources, scheduling) to match what is running so the upgrade is a no-op.
helm template "$REL" operator/config/local/chart -n "$NS" -f my-values.yaml | kubectl diff -f - || true
helm upgrade --install "$REL" operator/config/local/chart -n "$NS" -f my-values.yaml
helm -n "$NS" status "$REL"
```

The chart's object names (`warble-operator`, `warble-operator-role`, `warble-operator-rolebinding`) must match the live ones. If they differ, adjust the chart templates rather than deleting live objects.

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
