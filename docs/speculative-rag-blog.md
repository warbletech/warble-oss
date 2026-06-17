# Supercharging RAG with Speculative Drafting: How Warble Cloud Orchestrates Agentic Retrieval on Kubernetes

Retrieval-Augmented Generation (RAG) has become the de facto architecture for anchoring Large Language Models (LLMs) to custom enterprise data. But as organisations scale RAG workloads to support production SRE, customer service, or knowledge hubs, they quickly run into three operational walls:
1. **Context Overload:** Shoving dozens of pages of retrieved documents into a single prompt degrades reasoning accuracy—a phenomenon often referred to as LLMs getting "lost in the middle."
2. **Latency Spikes:** Large flagship models (e.g., Claude 3.5 Sonnet or Gemini Pro) processing massive context windows yield slow time-to-first-token, blocking real-time interactivity.
3. **Exploding Token Costs:** Ingestion of redundant or noisy document context by high-tier models is financially unsustainable at scale.

To solve this, **Speculative RAG** has emerged as a state-of-the-art framework that optimizes both latency and factual grounding. 

In this post, we'll dive into how **Warble Cloud** makes production-ready Speculative RAG possible by combining **Reflexion AI** agents with our open-source Kubernetes ML stack, [**FRAKMA**](docs/solution.md).

---

## What is Speculative RAG?

Speculative RAG is a collaborative framework inspired by *speculative decoding*. It splits the traditional retrieval-generation workflow into two distinct phases, leveraging a handshake between a small, fast **Specialist** (the Drafter) and a large, high-reasoning **Generalist** (the Verifier):

```
                       ┌──────────────────────┐
                       │   Query & Context    │
                       └──────────┬───────────┘
                                  │
                                  ▼
                 ┌─────────────────────────────────┐
                 │       Clustered Evidence        │
                 └──────┬───────────────────┬──────┘
                        │                   │
                        ▼                   ▼
             ┌─────────────────────┐┌─────────────────────┐
             │ Specialist Draft 1  ││ Specialist Draft N  │ (Fast, cheap drafting)
             └──────────┬──────────┘└──────────┬──────────┘
                        │                      │
                        └──────────┬───────────┘
                                   │  (Consolidate & Verify)
                                   ▼
                 ┌─────────────────────────────────┐
                 │   Generalist Verifier/Critic    │ (High-reasoning validation)
                 └─────────────────┬───────────────┘
                                   │
                                   ▼
                       ┌──────────────────────┐
                       │    Final Answer      │
                       └──────────────────────┘
```

1. **The Drafting Phase (The Specialist):** A smaller, highly efficient model (e.g., Llama 3.1-8B or Gemini 2.5 Flash) runs in parallel over different subsets or clusters of retrieved documents. Instead of reading all documents in one giant prompt, the specialist generates several alternative "draft" answers, each based on a highly focused slice of context.
2. **The Verification Phase (The Generalist):** A flagship model acts as the judge. It reviews the generated drafts, evaluates their factual alignment against the source documents, and selects or synthesizes the final response. 

Because the verifier only processes condensed drafts rather than thousands of lines of raw retrieved documents, token ingestion drops significantly, latency decreases by 50% or more, and accuracy increases by avoiding context noise.

---

## Bringing Speculative RAG to Kubernetes: The FRAKMA Stack

Running agentic architectures like Speculative RAG in production requires solid infrastructure. Most ML teams spend weeks stitching together custom APIs, databases, and cron jobs. At Warble Cloud, we built [**FRAKMA**](docs/solution.md)—a composable, open-source MLOps and LLMOps stack designed to run anywhere.

FRAKMA integrates six battle-tested open-source components into a single Kubernetes platform:
*   **F** — **OpenFaaS:** Routes LLM calls and executes serverless helper functions that scale to zero.
*   **R** — **KubeRay:** Runs distributed fine-tuning (e.g., QLoRA) on GPU spot instances.
*   **A** — **Argo CD:** Enforces GitOps for declarative templates and agent manifests.
*   **K** — **KServe:** Manages low-latency model serving, autoscaling, and canary rollouts.
*   **M** — **MLflow:** Tracks agent reasoning traces, metrics, and model lineages.
*   **A** — **Airflow 3:** Orchestrates scheduled data ingestion, chunking, and evaluation DAGs.

To deploy agents and pipelines natively on this substrate, we created the **Warble Operator**, which reconciles custom resources directly inside Kubernetes.

---

## Declarative Speculative RAG with Custom Resources

With the Warble Operator, we define our retrieval infrastructure and agent loops declaratively using two custom resource definitions (CRDs): `RAGPipeline` and `ReflexionAgent`.

### 1. Defining the Grounding Context: `RAGPipeline`

The `RAGPipeline` CRD defines how data is embedded, where it's stored, and how it's retrieved. It orchestrates the connection to vector databases (like Qdrant or Pgvector) and sets up the serverless gateways to manage inference.

Here is an example manifest ([example-ragpipeline.yaml](operator/api/v1alpha1/example-ragpipeline.yaml)):

```yaml
apiVersion: warble.io/v1alpha1
kind: RAGPipeline
metadata:
  name: warble-docs
  namespace: warble-system
spec:
  embedder:
    servingMode: kserve
    runtime: huggingface
    modelUri: "https://warbleosstate.blob.core.windows.net/models/nomic-embed-text-v1.5/"
    model: nomic-embed-text
  vectorStore:
    provider: pgvector
    collection: warble_docs
    embeddingDim: 768
    connectionSecretRef:
      name: pgvector-connection
  retriever:
    topK: 8
    mode: hybrid
    hybridAlpha: "0.7"
  knowledgeBases:
    - name: warble-handbook
      sourceType: azureblob
      uri: "azureblob://warblecontent/handbook/"
      airflowDag: rag_ingest
      chunkSize: 512
      chunkOverlap: 64
  generator:
    servingMode: external
    endpoint: "https://api.anthropic.com"
    model: claude-opus-4-7
    apiKeyRef:
      name: warble-secrets
      key: anthropic-api-key
```

### 2. Orchestrating the Agent Loop: `ReflexionAgent`

The `ReflexionAgent` CRD mounts onto the `RAGPipeline` to establish the Actor-Critic feedback loop. This elevates Speculative RAG from a one-shot process into a self-critiquing, iterative incident resolution or Q&A engine.

Here is an example configuration ([example-reflexionagent.yaml](operator/api/v1alpha1/example-reflexionagent.yaml)):

```yaml
apiVersion: warble.io/v1alpha1
kind: ReflexionAgent
metadata:
  name: reflexion-engine
  namespace: warble-system
spec:
  policy: self-critique-v2
  maxIterations: 4
  successThreshold: "0.85"
  actor:
    servingMode: external
    endpoint: "https://api.anthropic.com"
    model: claude-sonnet-4-6  # The Specialist (Fast Speculative Drafter)
    apiKeyRef:
      name: warble-secrets
      key: anthropic-api-key
  evaluator:
    servingMode: external
    endpoint: "https://api.anthropic.com"
    model: claude-opus-4-7    # The Generalist (High-Reasoning Critic/Verifier)
    apiKeyRef:
      name: warble-secrets
      key: anthropic-api-key
  memory:
    backend: redis
    namespace: reflexion-engine
    connectionSecretRef:
      name: redis-connection
  ragPipelineRef:
    name: warble-docs
  tools:
    - name: web-search
      type: openfaas
      target: search-fn
    - name: code-exec
      type: openfaas
      target: pyrunner-fn
  traceSink: mlflow
```

---

## Under the Hood: A Query's Journey

When a query hit the Reflexion Engine deployed on FRAKMA, the agent orchestrates the Speculative RAG process using a five-step loop:

```
                       ┌───────────────────────────────┐
                       │ 1. INCOMING QUERY / INCIDENT  │
                       └───────────────┬───────────────┘
                                       │
                                       ▼
                       ┌───────────────────────────────┐
                       │ 2. HYBRID RETRIEVAL (QDRANT)  │
                       └───────────────┬───────────────┘
                                       │
                                       ▼
                       ┌───────────────────────────────┐
                       │ 3. SPECULATIVE DRAFTS (ACTOR) │◀────────────────┐
                       └───────────────┬───────────────┘                 │
                                       │                                 │
                                       ▼                                 │
                       ┌───────────────────────────────┐                 │ Iteration 
                       │    4. VERIFICATION (CRITIC)   │                 │ Loop
                       └───────────────┬───────────────┘                 │ (If score
                                       │                                 │ < threshold)
                                       ├─────────────────┐               │
                                       │ Score >= 0.85   │ Score < 0.85  │
                                       ▼                 ▼               │
                            ┌───────────────────┐ ┌────────────────────┐ │
                            │ 5a. LOG & OUTPUT  │ │ 5b. WRITE TO REDIS │─┘
                            │     (MLFLOW/USER) │ │     (EPISODIC MEM) │
                            └───────────────────┘ └────────────────────┘
```

### 1. Hybrid Retrieval
The `RAGPipeline` fetches the top 8 context chunks using hybrid retrieval (combining keyword BM25 and vector similarity scoring) from pgvector or Qdrant.

### 2. Parallel Speculative Drafting (Actor)
The `actor` (acting as the Specialist Drafter) runs. It is typically a smaller model optimized for low-latency and cost. If configured to run locally (e.g., in an air-gapped environment using `engine-ollama.yaml`), it runs inside the cluster on GPU spot pools. The actor generates drafts by analyzing partitioned subsets of the retrieved chunks.

### 3. Factual Verification (Evaluator)
The `evaluator` (acting as the Generalist Verifier) intercepts the drafts. It reviews the proposed hypotheses against the primary grounding documents. It outputs:
*   A quantitative verification score (0.0 to 1.0).
*   A structured critique pointing out any factual hallucinations or missed details.

### 4. Episodic Memory (Redis)
If the verification score satisfies the `successThreshold` (e.g., `0.85`), the loop exits immediately and delivers the answer, saving valuable computation.
If the score falls short, the evaluator's critique is stored in the Redis memory backend. The actor is re-invoked with the prior draft, the critique, and the context, executing another speculation round.

### 5. Lineage Tracking (MLflow)
Throughout the iterations, all prompt structures, scores, and intermediate traces are pushed to **MLflow** via the `traceSink`. This allows engineering teams to audit the agent's logic, monitor cost drift, and collect datasets for offline fine-tuning.

---

## Swappable Engines: Groq, Vertex AI, and Local Ollama

Because the infrastructure is declared as code, switching models or moving from public cloud APIs to local hosting is a single command. 

Reflexion AI ships three pre-configured engine profiles:
*   **Production Standard (`engine-vertex.yaml`):** Uses Gemini 2.5 Flash on Vertex AI for both drafting and verification.
*   **Cost-Optimized (`engine-groq.yaml`):** Routes drafting tasks to Llama 3.1-8B on Groq (ultra-fast and cheap) while keeping verification anchored to Vertex AI. This drops operational costs by 10× for low-stakes queries.
*   **Air-Gapped / Local (`engine-ollama.yaml`):** Runs the specialist drafter completely in-cluster using Ollama scheduled on `warble.io/pool=gpu` nodes, preserving data privacy.

To swap from a Vertex AI setup to a Groq-accelerated drafting setup, developers simply swap the applied manifests:
```bash
# Tear down production engine
kubectl delete wapp reflexion-engine-vertex -n warble-system

# Roll out cost-optimised Groq Speculative RAG engine
kubectl apply -f k8s/reflexion/agents/engine-groq.yaml
```

---

## Conclusion: Production-Grade Agentic RAG

Speculative RAG bridges the gap between RAG's accuracy requirements and production latency constraints. However, running these systems in the wild requires more than just Python code—it requires container orchestration, model serving scales, lifecycle tracing, and GitOps controls.

By leveraging **FRAKMA** as the open-source infrastructure substrate and **Reflexion AI** for declarative agent orchestration, Warble Cloud provides a blueprint for running high-efficiency, cost-optimized agentic loops on Kubernetes.

If you are looking to deploy or manage this stack in your own environment:
*   Explore the open-source operator code: [warble-oss on GitHub](https://github.com/warble-tech/warble-oss)
*   Deploy the manifests yourself: Follow the [`k8s/reflexion/README.md`](k8s/reflexion/README.md) deployment guide.
*   Interested in enterprise setups? Let us manage the stack for you. Reach out to our team at **avinash@warblecloud.com** or book a call at [cal.com/frakma.io](https://cal.com/frakma.io).
