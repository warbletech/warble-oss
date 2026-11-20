# One GitOps Loop, Two GPU Clouds: Bursting Kubernetes-Native ML Pipelines to a Neocloud
**Status:** Draft, not submitted · **Role:** Alternative (RunPod as the neocloud)
**Track:** End User Stories (fallback: Interoperability + Portability) · **Format:** 25-min presentation · **Level:** Intermediate

**Description:** Our FRAKMA control plane (Argo CD, Airflow, MLflow) stays on a home cluster, while
GPU-heavy KubeRay jobs and KServe predictors run on a second GPU cloud, RunPod. One Argo CD
app-of-apps drives both. We cover how the second cluster is registered and secured, how artifacts and
models move between clouds, how a drift-triggered retrain lands on the remote GPUs, and what broke:
[actual incidents]. Results: [actual GPU utilisation/cost comparison], [actual time to add the GPU cloud].

**Benefits:** A portable, vendor-neutral burst pattern using only open-source projects.

**Missing:** RunPod integration is roadmap only (not validated); all [placeholders].
