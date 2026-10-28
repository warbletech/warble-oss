# NeoCloudCon (KubeCon + CloudNativeCon Europe 2027 co-located) — CFP drafts

CFP: https://sessionize.com/cncf-hosted-co-located-events-europe-2027 — closes 30 Nov 2026 23:59 CET.
Event 15 Mar 2027, Barcelona. Rules: no vendor pitches, real experience only. **All [placeholders]
must be replaced with measured results before submitting. Nothing has been submitted.**

---
## Draft 1 — FRAKMA: GitOps MLOps with GPU burst to neoclouds
> The original FRAKMA drafts were written in an earlier session and could not be recovered here.
> This version is rebuilt from frakma.io. Replace it with the approved text if you have it.

**Title:** One Git Repo, Many GPU Clouds: Running an Open MLOps Loop with Argo CD, KubeRay and KServe
**Track:** End User Stories (fallback: Interoperability + Portability) · **Format:** 25-min presentation · **Level:** Intermediate

**Description:** We run an open-source MLOps loop where everything is declared in Git. Argo CD
app-of-apps deploys Airflow, KubeRay, MLflow, KServe, and Prometheus/Grafana. Drift detected by
Airflow triggers retraining on KubeRay; MLflow promotes the model; KServe serves it. This talk covers
what happened when we split the control plane from GPU work and burst training and serving to
neocloud GPU clusters: [clusters/providers actually used], how we registered clusters with Argo CD,
where artifacts lived, and what broke ([actual incidents]). We share [actual GPU utilisation/cost
result] and [actual time to bring up a new GPU cluster], and the gaps we still see.

**Benefits:** A reproducible, vendor-neutral pattern built only from CNCF/LF/Apache projects.

---
## Draft 2 — Wasm at the Front, GPUs Behind (warble-nextgen)
**Title:** Wasm at the Front, GPUs Behind: Running an Agent Mesh with SpinKube and GPU Nodes on Managed Kubernetes
**Track:** End User Stories (fallback: Interoperability + Portability) · **Format:** 25-min presentation · **Level:** Intermediate

**Description:** Our agent mesh started on a laptop: workers handing off tasks through a durable queue,
a Rust skill compiled to WebAssembly, and a small local model doing summarisation. Moving it to
production meant two very different runtimes. Lightweight Wasm components handle routing and
pre/post-processing, while GPU nodes run the inference. This talk is the story of that move: Spin
apps on Kubernetes with SpinKube and containerd-shim-spin, next to a GPU node pool serving
[actual model / serving stack]. We cover how the Wasm tier calls GPU inference, how we kept task
handoffs idempotent through crashes and retries, and why failures must be terminal, not requeued
forever. We share real numbers and incidents: [actual Wasm cold-start measurement], [actual GPU
utilisation or cost result], [actual failure we hit], and [actual portability test on another cluster].

**Benefits:** A real adopter story for the Spin/SpinKube CNCF Sandbox project in a GPU AI context.

**Fit risk:** warble-nextgen is currently single-machine (Extism + local Ollama). See its
docs/NEOCLOUD_ROADMAP.md; submit only once the deployment and measurements are real.
