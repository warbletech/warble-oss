# From Drift to Redeploy: Closed-Loop ML on GPU Kubernetes with Argo CD, KubeRay, and KServe
**Status:** Draft, not submitted · **Role:** Primary
**Track:** End User Stories (fallback: Interoperability + Portability) · **Format:** 25-min presentation · **Level:** Intermediate

> Text carried over from the former docs/CFP.md Draft 1 (originally titled "One Git Repo, Many GPU Clouds"), which was rebuilt from frakma.io. Replace with approved text if available.

**Description:** We run an open-source MLOps loop where everything is declared in Git. Argo CD
app-of-apps deploys Airflow, KubeRay, MLflow, KServe, and Prometheus/Grafana. Drift detected by
Airflow triggers retraining on KubeRay; MLflow promotes the model; KServe serves it. This talk covers
what happened when we split the control plane from GPU work and burst training and serving to
neocloud GPU clusters: [clusters/providers actually used], how we registered clusters with Argo CD,
where artifacts lived, and what broke ([actual incidents]). We share [actual GPU utilisation/cost
result] and [actual time to bring up a new GPU cluster], and the gaps we still see.

**Benefits:** A reproducible, vendor-neutral pattern built only from CNCF/LF/Apache projects.

**Missing:** all [placeholders]; final approved wording.
