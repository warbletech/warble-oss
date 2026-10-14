# One WarbleApp manifest, and the objects it is allowed to own

**Channel:** Medium draft. Not published.
**Source:** `docs/architecture/03-crd-reconciliation`.

Most platform diagrams hide the reconcile function. This one does not.

A developer, or Argo CD, applies a `WarbleApp` from `warble.io/v1alpha1`. The operator watches the API server through controller-runtime. `Reconcile()` asks one question: does desired match actual?

When the answer is no, the controller writes only the objects that manifest asked for. A Deployment always. A Service and an Ingress always. A KServe `InferenceService` only if machine-learning serving is enabled. An Airflow DAG only if a DAG id is set. Each object is owned by the WarbleApp, so garbage collection follows the manifest, not a side folder of Helm releases.

When the answer is yes, the controller patches status. Phase is `Running` or `Degraded`. `availableReplicas` is a number, not a slogan. It watches Deployment events and requeues after 30 seconds.

That is the whole public story of the CRD. The cluster drawing next to it shows where those objects land: system pool, workload pool, GPU pool that can scale to zero, and an ingress in front. The drawing is the Azure reference. The contract is the CRD.

Design-partner access means you try this on a cluster you already run. The simulation and the playground apply nothing until you promote them. Avirka thinks. Phronix decides. Warble speaks. Frakma builds.
