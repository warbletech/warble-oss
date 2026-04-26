# FRAKMA: Solving the MLOps and LLMOps Problem

> **tl;dr** — Most ML platforms fail in production not because the models are bad, but because the infrastructure is fragmented, vendor-locked, or requires a six-figure platform team to maintain. FRAKMA is a composable, open-source answer to both classical MLOps and the newer LLMOps challenges — six battle-tested tools, one coherent platform, your cluster.

---

## The Problem Space

### Classical MLOps: still broken after a decade

The ML lifecycle — data ingestion, feature engineering, training, evaluation, deployment, monitoring, retraining — is well understood on paper. In practice, most teams still stitch it together with cron jobs, bash scripts, and hope.

**Root causes:**

| Pain | Why it persists |
|------|----------------|
| No standard deployment primitive | Kubernetes deployments don't understand "model" — every team rolls their own |
| Training and serving are disconnected | Models trained in notebooks, hand-deployed to APIs with no lineage |
| Experiment tracking bolted on | MLflow added late, not integrated with CI/CD or serving |
| Retraining is manual | Drift detected → Slack message → someone kicks off a notebook |
| Observability gaps | App metrics ≠ model metrics — p99 latency tracked, F1 score is not |
| Vendor lock-in | SageMaker Pipelines, Vertex AI Pipelines — fine until you need to leave |

### LLMOps: all the old problems, now with GPUs and hallucinations

LLMs introduce a new class of infrastructure challenge on top of classical MLOps:

| LLMOps Challenge | Description |
|-----------------|-------------|
| **Prompt versioning** | Prompts are code. Changing one silently can collapse a production system. |
| **Fine-tune → serve lifecycle** | Full-precision training, quantisation, adapter merging, runtime selection — too many steps, too many bespoke tools |
| **Cost explosion** | A single unguarded GPT-4 endpoint can burn a month's budget in hours |
| **Multi-provider sprawl** | OpenAI for reasoning, Groq for speed, Ollama for privacy — wiring these together is glue code |
| **Agentic workflow orchestration** | Actor/Critic loops, tool-use, retries — these are DAGs, not single API calls |
| **Evaluation as a CI gate** | LLM output correctness can't be tested with `assert` — needs automated eval pipelines |
| **Model drift without labels** | No ground truth → drift is detected via embedding distance, not accuracy |

---

## How FRAKMA Addresses Each Layer

### F — OpenFaaS: Serverless Inference Endpoints

**MLOps problem solved:** Deploying model inference logic is either too heavyweight (a full Deployment + Service + Ingress per model) or too fragile (a Lambda function with no GPU support).

**LLMOps problem solved:** LLM call routing — send to OpenAI, Groq, or Ollama based on latency budget — needs to be a function, not a microservice.

```
┌─────────────────────────────────────────────┐
│  OpenFaaS Function                           │
│                                              │
│  POST /function/llm-router                  │
│    → budget check → route to Groq/Vertex    │
│    → log token usage → return               │
└─────────────────────────────────────────────┘
```

- Functions scale to zero — GPU nodes idle when no inference traffic
- Async invocation for batch scoring jobs
- Built-in Prometheus metrics per function (invocations, duration, cold starts)
- Swap the model behind a function without changing the calling contract

---

### R — KubeRay: Distributed Training and Fine-Tuning

**MLOps problem solved:** Training a model on a single machine is a bottleneck. Spinning up a multi-node training cluster manually is ops overhead.

**LLMOps problem solved:** Fine-tuning LLMs (LoRA/QLoRA on Llama 3.1, Mistral, Phi-3) requires distributed GPU workloads that need to be scheduled, monitored, and torn down cleanly.

```
┌──────────────────────────────────────────────────────────┐
│  RayCluster (KubeRay)                                     │
│                                                           │
│  Head node (CPU)                                          │
│    └── Worker nodes (GPU spot) × N                       │
│                                                           │
│  RayJob: LoRA fine-tune on Llama 3.1                     │
│    → checkpoints → MLflow artifact store                 │
└──────────────────────────────────────────────────────────┘
```

- `RayCluster` scales GPU spot nodes in and out — cost per job, not per month
- `RayJob` CR: submit a Python training script, get back a model artifact URI
- Hyperparameter sweeps via Ray Tune — parallelised across the cluster
- Integrated with MLflow for automatic experiment logging

---

### A — Argo CD: GitOps Delivery

**MLOps problem solved:** Model configs, serving specs, Helm values, and infra drift silently out of sync with what's in Git.

**LLMOps problem solved:** Prompt templates, system prompts, RAG configs — these change frequently and need the same review/rollback guarantees as application code.

```
Git repo (single source of truth)
    │
    │  git push
    ▼
Argo CD watches → detects drift → reconciles cluster
    │
    ├── platform/airflow/values.yaml      (pipeline config)
    ├── platform/mlflow/values.yaml       (registry config)
    ├── k8s/reflexion/agents/*.yaml       (agent variants)
    └── operator/config/                  (CRD + RBAC)
```

- App-of-apps pattern: one `kubectl apply` bootstraps the entire platform
- Every deploy is a PR — full audit trail, rollback is `git revert`
- Sync waves control startup ordering (cert-manager before ingress, etc.)
- Health checks block promotion until all pods are healthy

---

### K — KServe: Kubernetes-Native Model Serving

**MLOps problem solved:** Serving a trained model with autoscaling, A/B testing, and canary rollouts is a multi-week project without a standard primitive.

**LLMOps problem solved:** Serving a quantised LLM (GGUF via Ollama, ONNX via Triton) with GPU affinity, scale-to-zero, and shadow traffic for A/B comparison.

```yaml
apiVersion: serving.kserve.io/v1beta1
kind: InferenceService
metadata:
  name: sentiment-v2-canary
spec:
  predictor:
    canaryTrafficPercent: 10      # 10% to new model, 90% to stable
    model:
      modelFormat: {name: mlserver}
      storageUri: azureblob://artifacts/mlflow/sentiment/v2
```

- `InferenceService` CRD: model URI, runtime, GPU request — one resource
- Scale to zero on GPU nodes (cold start ~30s for small models)
- Canary + shadow traffic: test new models against live traffic without risk
- WarbleApp `mlServing` field creates an InferenceService alongside the Deployment — no separate step

---

### M — MLflow: Experiment Tracking and Model Registry

**MLOps problem solved:** "Which model is in production and why?" is unanswerable without a registry. Experiment results live in researchers' notebooks.

**LLMOps problem solved:** Fine-tuned adapter weights, quantised checkpoints, evaluation scores, and token costs need to be tracked with the same rigour as classical model metrics.

```
Training run
  → MLflow autolog: params, metrics, artifacts
  → Artifact store: Azure Blob (warbleosstate/mlflow-artifacts)
  → Model registry: staging → production promotion gate
  → KServe: modelUri pulled from registry at serving time
```

- Every training run (KubeRay job or Airflow task) logs to MLflow automatically
- Model registry enforces staging → production promotion — no manual artifact copying
- Artifact store on Azure Blob: survives cluster teardown, shareable across teams
- Comparison view: run A vs run B — loss curves, eval metrics, hyperparams side by side

---

### A — Airflow: Pipeline Orchestration

**MLOps problem solved:** Retraining is still a manual process in most teams. Drift triggers a Slack message, not an automated pipeline.

**LLMOps problem solved:** Agentic workflows (retrieval, generation, evaluation, feedback) are DAGs — Airflow can orchestrate multi-step LLM pipelines with retries, branching, and SLA monitoring.

```
Airflow DAG: llm_retrain_on_drift

[detect_embedding_drift]
        │ drift score > threshold
        ▼
[prepare_finetune_dataset]
        │
        ▼
[submit_rayjob: lora_finetune]
        │
        ▼
[evaluate_model: automated_eval_suite]
        │ eval_score > baseline
        ▼
[promote_to_mlflow_registry]
        │
        ▼
[trigger_kserve_canary_rollout]
```

- GitSync: drop a DAG file in `dags/` → live in 60s, no Airflow restart
- KubernetesExecutor: each task runs in its own pod — isolated, scalable, no worker pool to maintain
- Sensors: wait on MLflow model registration, S3/Blob events, HTTP endpoints
- The closed loop: drift detected → retrain → evaluate → promote → serve — zero human in the critical path

---

## The Full Picture: Closed-Loop MLOps

```
                     ┌──────────────────────────────────────────────────┐
                     │                FRAKMA Platform                    │
                     │                                                   │
  New data ─────────▶│  Airflow DAG                                     │
                     │    [ingest] → [embed] → [drift_check]            │
                     │                              │                    │
                     │              drift detected  │                    │
                     │                              ▼                    │
                     │    [rayjob: finetune/retrain] (KubeRay GPU)      │
                     │                              │                    │
                     │                              ▼                    │
                     │    [mlflow: log + register + promote]            │
                     │                              │                    │
                     │                              ▼                    │
                     │    [kserve: canary rollout → shadow → promote]   │
                     │                              │                    │
  Inference ────────▶│  OpenFaaS function           │                    │
  requests           │    → routes to KServe        ◀────────────────── │
                     │    → logs token cost                             │
                     │    → Prometheus metrics                          │
                     │                              │                    │
                     │  Grafana + Prometheus        │                    │
                     │    → model metrics dashboard │                    │
                     │    → alert on drift / cost   │                    │
                     └──────────────────────────────────────────────────┘
                                      │
                          Git (single source of truth)
                          Argo CD (GitOps reconciler)
```

---

## FRAKMA vs Alternatives

| | FRAKMA | Kubeflow | SageMaker | Vertex AI Pipelines | MLflow (standalone) |
|---|--------|----------|-----------|--------------------|--------------------|
| **Open source** | ✅ Apache 2.0 | ✅ Apache 2.0 | ❌ Proprietary | ❌ Proprietary | ✅ Apache 2.0 |
| **Cloud-agnostic** | ✅ AKS, GKE, EKS | ✅ | ❌ AWS only | ❌ GCP only | ✅ |
| **GitOps native** | ✅ Argo CD first-class | ⚠️ manual | ❌ | ❌ | ❌ |
| **LLM fine-tune** | ✅ KubeRay + GPU spot | ✅ | ✅ | ✅ | ❌ |
| **Serverless inference** | ✅ OpenFaaS | ❌ | ✅ Lambda | ✅ Cloud Run | ❌ |
| **Scale to zero** | ✅ | ❌ | ✅ | ✅ | ❌ |
| **CRD operator** | ✅ WarbleApp | ✅ complex | ❌ | ❌ | ❌ |
| **Complexity** | Low–Medium | High | Medium | Medium | Low |
| **Time to first deploy** | ~30 min | ~4 hours | ~1 hour | ~2 hours | ~10 min (no k8s) |
| **Vendor lock-in** | None | None | High | High | None |

---

## LLMOps Patterns on FRAKMA

### Pattern 1: Multi-provider LLM routing

Route inference requests to different providers based on latency budget, cost, or task type — all behind a single OpenFaaS function endpoint.

```python
# OpenFaaS function: llm-router
def handle(req):
    task = req.get("task")           # classify | generate | embed
    budget = req.get("max_cost_ms")  # latency budget

    if task == "embed":
        return ollama_embed(req)     # local, free
    elif budget < 200:
        return groq_generate(req)    # fast, cheap
    else:
        return vertex_generate(req)  # best quality
```

### Pattern 2: LoRA fine-tune pipeline

```
Airflow DAG trigger (nightly or on drift)
    → KubeRay RayJob: QLoRA fine-tune on Llama 3.1 (GPU spot nodes)
    → Checkpoint every epoch → MLflow artifact store (Azure Blob)
    → Automated eval: ROUGE, BERTScore, task-specific metrics
    → If eval_score > baseline: promote to MLflow registry
    → Argo CD detects registry change → updates KServe InferenceService
```

### Pattern 3: RAG pipeline orchestration

```
Airflow DAG: rag_index_refresh
    [fetch_new_documents]
    [chunk_and_embed]  ← OpenFaaS function: embedding endpoint
    [upsert_qdrant]    ← Qdrant vector store
    [smoke_test_rag]   ← sample queries, assert recall@k > threshold
    [update_dag_config]
```

### Pattern 4: Agentic Actor/Critic loop (Reflexion AI)

```
Incident event →  reflexion-engine (WarbleApp)
    Actor LLM: generate hypothesis (Groq Llama or Gemini Flash)
    Critic LLM: validate SLO impact + blast radius (Vertex, temp=0.1)
    If approved: reflexion-executor → dry-run → guardrails check → apply
    MLflow: log hypothesis quality, resolution time, false positive rate
    Airflow: nightly DAG retrains on new incident/resolution pairs
```

---

## Why Not Build Your Own?

The common alternative is a bespoke internal platform — custom training scripts, a Flask model server, some Kubernetes YAML, and a Jenkins pipeline. This works until:

- The team grows and nobody knows which model is live
- A data scientist fine-tunes a model locally and can't reproduce it on the cluster
- The model drifts and nobody notices until customers complain
- You need to cut costs and have no visibility into GPU spend per model
- You want to adopt a new LLM provider and the routing is hardcoded everywhere

FRAKMA is the answer to "we need a platform but can't justify building one from scratch." Every component is a mature OSS project with its own community, security patches, and documentation. FRAKMA wires them together with sane defaults and a single deployment primitive — the `WarbleApp` CRD.

---

## Getting Started

```bash
# 1. Provision AKS
cd infra/azure/aks && tofu apply

# 2. Bootstrap FRAKMA (Argo CD takes over from here)
kubectl apply -f k8s/namespaces/namespaces.yaml
helm install argocd argo/argo-cd -n argocd -f platform/argocd/values.yaml
kubectl apply -f platform/argocd/app-of-apps.yaml -n argocd

# 3. Deploy your first agent
kubectl apply -f k8s/reflexion/agents/engine-vertex.yaml
```

Full guide: [`k8s/reflexion/README.md`](../k8s/reflexion/README.md)  
CRD reference: [`operator/README.md`](../operator/README.md)  
Website: [frakma.io](https://frakma.io)
