# r/kubernetes — draft, not submitted

**Title:** One CRD that owns Deployment, Service, Ingress, and an optional InferenceService — is the fat manifest a mistake?

**Flair:** Discussion

We published the reconcile diagram for `warble.io/v1alpha1` `WarbleApp` in the warble-oss docs. `Reconcile()` compares desired and actual. On a diff it creates or updates a Deployment, a Service, an Ingress, a KServe InferenceService only when serving is enabled, and an Airflow trigger only when a DAG id is set. On a match it patches status (`Running` or `Degraded`, plus available replicas) and requeues after 30 seconds. Owned objects use `SetControllerReference`.

The cluster sheet next to it is an AKS reference: system pool, autoscaled workload pool, GPU spot pool that can scale to zero, Argo CD from GitHub, cert-manager, ingress-nginx, KubeRay, KServe, Airflow, MLflow. It is a reference layout, not a claim that this is the only cloud we touch.

What I want from this sub:

1. Is one manifest the right v1, or should serving and the DAG trigger have been separate CRDs from the start?
2. Where has a 30-second requeue hidden a status bug for you?
3. Finalizer order when the InferenceService and the Ingress both have their own cleanup. What failed first?

Repo path for the drawings: `docs/architecture/` in https://github.com/warbletech/warble-oss

No product pitch in the comments from me beyond this: design-partner access, and nothing is applied until a person approves it.
