# r/devops — draft, not submitted

**Title:** How do you show a reconcile loop to a new teammate without a 40-page runbook?

**Flair:** Discussion

We drew two sheets and stopped. One is the cluster: three node pools, GitOps from GitHub through Argo CD, and the platform addons (ingress, cert-manager, KServe, KubeRay, Airflow, MLflow). The other is the loop: apply a WarbleApp, compare desired to actual, write the Deployment and Ingress, optionally the InferenceService, patch status, requeue in 30 seconds.

I am curious what you pin on the wall for a new person. A sequence diagram, a CRD printer column, or a single worked manifest with the status block filled in?

The drawings live in `docs/architecture/` at https://github.com/warbletech/warble-oss. The Azure names on the cluster sheet are the reference, not a requirement. If you have thrown away a diagram because it lied about status, I want that story more than a tool recommendation.
