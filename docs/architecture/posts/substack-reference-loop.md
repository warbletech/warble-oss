# The reference loop: one manifest, then a person

**Channel:** Substack draft. Not published.
**Source:** `docs/architecture/01-cluster-topology` and `03-crd-reconciliation`.

Avirka thinks. Phronix decides. Warble speaks. Frakma builds.

The diagrams in this folder are a reference layout, not a customer deployment and not a claim about every cluster we run. The picture is an AKS cluster named `warble-oss` on Kubernetes 1.29. Three node pools sit under it: a system pool, a workload pool that scales, and a GPU spot pool that can scale to zero. GitHub is the GitOps source. Argo CD syncs the platform. The Warble operator, `warble.io/v1alpha1`, watches a `WarbleApp`.

What the operator reconciles from that one manifest:

- a Deployment
- a Service and an Ingress
- a KServe InferenceService, only when `mlServing` is enabled
- an Airflow DAG trigger, only when `airflow.dagId` is set
- status back on the WarbleApp: `Running` or `Degraded`, plus `availableReplicas`

The reconcile step is a comparison. If desired matches actual, it patches status and requeues after 30 seconds. If not, it creates or updates the owned objects. Owned resources use `SetControllerReference`, so the operator can see what it created.

The platform layer drawn around that loop is the usual open set: cert-manager, ingress-nginx, KubeRay, KServe, Airflow, MLflow, and Ollama for local model weights. Azure Container Registry and Blob Storage are in the drawing because that sheet is the Azure reference. A design partner who already runs GKE or EKS keeps their own registry and their own bucket. We do not ask them to move.

This is design-partner access. The loop does not apply a change until a person approves it. Shadow stays the default. Warble is a Linux Foundation and AAIF Silver member, and a Core Tech Member of the AAIF working groups: Taxonomy & Landscape; Observability & Tracing (Agent State, Context, and Reasoning); Identity & Trust; Governance, Risk & Regulatory; and Agentic Commerce. AAIF Tech Speaker.

If you want the next essay, it should stay on the same constraint: one file, one reconcile, one human gate. No prices, no customer logos, no uptime promise.
