# Wasm at the Front, GPUs Behind: Running an Agent Mesh with SpinKube and GPU Nodes on Managed Kubernetes
**Status:** Draft, not submitted · **Role:** Alternative (Akamai Cloud / LKE)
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
