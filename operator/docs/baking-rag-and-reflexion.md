# Baking RAG & Reflexion into the FRAKMA Controller

This guide explains how the Warble operator turns three custom resources —
`WarbleApp`, `RAGPipeline`, `ReflexionAgent` — into a working RAG + agentic
runtime on top of the FRAKMA stack (OpenFaaS · KubeRay · Argo CD · KServe ·
MLflow · Airflow).

---

## 1. The three CRDs

| CRD              | Job                                          | Owns                                       |
| ---------------- | -------------------------------------------- | ------------------------------------------ |
| `WarbleApp`      | Deploy any container as Deploy+Svc+Ingress.  | Deployment, Service, Ingress, InferenceService (when `mlServing.enabled`). |
| `RAGPipeline`    | Embedder + vector store + retriever + generator. | InferenceService(s), WarbleApp gateway, triggers Airflow ingestion DAGs. |
| `ReflexionAgent` | Self-critique loop with episodic memory.     | WarbleApp runtime carrying agent config as env. |

Why three not one: pod-rollout cadence, re-indexing cadence, and eval-loop
cadence are independent. Splitting CRDs lets each reconcile on its own clock.

---

## 2. Reconciliation flow

### `WarbleApp`
```
Deployment ── Service ── (Ingress) ── (InferenceService) ── (Airflow trigger)
```
- `mlServing.enabled: true` creates a sibling KServe `InferenceService`
  named `<app>-serving` via unstructured client (no kserve module dep).
- `airflow.dagId` triggers a DAG run on every reconcile (idempotent on the
  Airflow side via deterministic `dag_run_id`). Failures are non-fatal.

### `RAGPipeline`
```
validate VectorStore secret
  └─▶ KServe InferenceService for embedder    (when servingMode=kserve)
  └─▶ KServe InferenceService for generator   (when servingMode=kserve)
  └─▶ WarbleApp gateway (FastAPI orchestrator) when serveAs is set
  └─▶ Airflow DAG per knowledgeBase           (default DAG: rag_ingest)
```
The gateway image receives connection info as env: `EMBEDDER_REF`,
`GENERATOR_REF`, `VECTOR_STORE_PROVIDER`, `VECTOR_STORE_COLLECTION`,
`RETRIEVER_TOPK`, `RETRIEVER_MODE`, `SYSTEM_PROMPT`. It uses these to wire
its retrieve→rerank→generate chain at startup.

### `ReflexionAgent`
```
WarbleApp runtime (stack=reflexion)
  env: ACTOR_*, EVALUATOR_*, REFLECTOR_*, MEMORY_*, RAG_PIPELINE,
       AGENT_POLICY, AGENT_MAX_ITERATIONS, TRACE_SINK
```
The agent image implements the loop: actor → evaluator (score + critique)
→ reflector (writes to memory) → repeat until score ≥ `successThreshold` or
`maxIterations` reached. `RAGPipelineRef` is opaque to the reconciler — the
runtime image looks up the gateway service by name in the same namespace.

---

## 3. Wiring decisions baked in

- **KServe-native model serving.** Embedder/generator/reranker are all
  `InferenceService`s when `servingMode=kserve`. External APIs (Anthropic,
  OpenAI) use `servingMode=external` + `apiKeyRef`.
- **External vector store.** Provider + collection + dim are spec'd; the
  connection lives in a Secret. Operator validates the secret exists; it
  does not provision databases. Bring your own pgvector / qdrant / weaviate.
- **Airflow drives ingestion, not the controller.** `RAGPipelineReconciler`
  builds an Airflow client from `AIRFLOW_BASE_URL` (same variables as
  `WarbleAppReconciler`). It triggers `rag_ingest` (or a per-KB override)
  once per metadata generation, stores `lastIngestionRunId`, and does not
  mark the pipeline Ready when the trigger fails. The DAG in `dags/rag_ingest.py`
  chunks an `https://` source, embeds via the KServe predictor, and upserts
  into pgvector. `azureblob://` URIs are rejected.
- **Memory is a Secret-backed URL.** `MEMORY_URL` is injected via
  `secretKeyRef.key=url`. The agent runtime owns schema.
- **Ray runtime is reserved.** `runtime: rayservice` falls back to
  deployment runtime today; the RBAC and CRD shape are ready, but
  reconciliation against `RayService` is the next milestone.

---

## 4. End-to-end: bake a RAG model

```bash
# 0. Provision FRAKMA (cluster, KServe, MLflow, Airflow, OpenFaaS) per top-level README.

# 1. Install the operator
cd operator
make manifests   # generates CRDs + RBAC from kubebuilder markers
make generate    # generates deepcopy methods (zz_generated_deepcopy.go)
make docker-build docker-push IMG=warbleoss.azurecr.io/warble-operator:v0.2.0

kubectl apply -f config/crd/
kubectl apply -f config/rbac/role.yaml
kubectl apply -f config/manager/manager.yaml

# 2. Create the vector store secret (out of band)
kubectl -n warble-system create secret generic pgvector-connection \
  --from-literal=url='postgres://user:pass@pg.svc:5432/warble?sslmode=require'

# 3. Create the API key secret
kubectl -n warble-system create secret generic warble-secrets \
  --from-literal=anthropic-api-key='sk-ant-...'

# 4. Apply the RAGPipeline
kubectl apply -f operator/api/v1alpha1/example-ragpipeline.yaml

# 5. Watch it light up
kubectl -n warble-system get rag warble-docs -w
kubectl -n warble-system get inferenceservices,wapp -l warble.io/rag=warble-docs
kubectl -n warble-system get dagruns  # if you have airflow-on-k8s exposing CRDs
```

## 5. End-to-end: bake the Reflexion engine

```bash
kubectl -n warble-system create secret generic redis-connection \
  --from-literal=url='redis://:pass@redis.svc:6379/0'

kubectl apply -f operator/api/v1alpha1/example-reflexionagent.yaml

kubectl -n warble-system get ragent reflexion-engine
kubectl -n warble-system logs deploy/reflexion-engine-runtime -f
```

Because the agent runtime points at `ragPipelineRef: warble-docs`, every
actor turn calls the gateway service `warble-docs-gateway.warble-system.svc`
for retrieval. Traces ship to MLflow (`TRACE_SINK=mlflow`) — runs appear
under the experiment named after the agent.

---

## 6. Extending the controller

To add a new capability (e.g. evaluation harness CRD):

1. Add `<kind>_types.go` under `api/v1alpha1/` with `+kubebuilder:` markers.
   Register the kind in `groupversion_info.go`'s `init()`.
2. Run `make generate` to regenerate deepcopy.
3. Add a reconciler under `controllers/<kind>_controller.go`. Use unstructured
   for any third-party CRD you don't want to take a Go-module dep on
   (see `pkg/kserve` for the pattern).
4. Add `+kubebuilder:rbac:` markers on the reconciler. Run `make manifests`
   to regenerate `config/rbac/role.yaml`.
5. Wire it in `cmd/main.go`'s `SetupWithManager` chain.
6. Add a CRD manifest under `config/crd/<kind>-crd.yaml` for `kubectl apply`
   bootstrapping (also regenerated by `make manifests`).

---

## 7. What's stubbed vs. wired

| Capability                          | State                                  |
| ----------------------------------- | -------------------------------------- |
| WarbleApp Deploy/Svc/Ingress        | Wired                                  |
| WarbleApp KServe InferenceService   | Wired (was stub in v0.1.0)             |
| WarbleApp Airflow trigger           | Wired (best-effort, non-fatal)         |
| RAGPipeline embedder/generator/gateway | Wired                               |
| RAGPipeline ingestion DAG trigger   | Wired                                  |
| RAGPipeline status.indexedDocuments | Wired — operator polls Airflow `GET /api/v1/dags/{id}/dagRuns/{runId}` every 30 s; parses `indexed_documents` from run `note` JSON on `state=success`. |
| ReflexionAgent deployment runtime   | Wired                                  |
| ReflexionAgent rayservice runtime   | Wired — `pkg/ray` reconciles an unstructured `ray.io/v1 RayService`; RBAC was already present. |
| Reranker InferenceService           | Wired — reconciled as `<rag>-reranker` when `spec.retriever.reranker` is set; `RERANKER_REF` injected into gateway env. |
| Status conditions (typed)           | Wired — all three CRDs use `meta.SetStatusCondition` with `Ready`, `Progressing`, `Degraded` types; Phase is derived from conditions. |
