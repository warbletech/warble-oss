# Neocloud provider matrix

Researched Oct 2026 from public provider/CNCF pages. Verify before relying on any item.

| Provider | Managed K8s | GPUs (as published) | CNCF | Startup / credits | Notes |
|---|---|---|---|---|---|
| Akamai Cloud (Linode) | LKE / LKE-E | RTX 4000 Ada, RTX PRO 6000 Blackwell on LKE; HGX B300 VMs | Gold member (since 2023); $1M/yr cloud credits to CNCF+LF projects | – | Acquired Fermyon (Dec 2025); maintains Spin/SpinKube (CNCF Sandbox); Akamai Inference Cloud (Oct 2025) |
| OVHcloud | Managed Kubernetes Service | see provider site | Platinum member (announced 7 Oct 2026) | Startup Program | Kubernetes AI Conformance reported |
| RunPod | None found (pods, serverless, Instant Clusters) | see provider site | No membership found | – | Burst target via VM/pod API rather than K8s |
| Scaleway | Kapsule | see provider site | verify | Startup program | – |
| Nebius | Managed Kubernetes | see provider site | verify | Startup program | – |

Sources:
- https://techdocs.akamai.com/cloud-computing/docs/gpus-on-lke
- https://www.cncf.io/blog/2025/11/05/akamai-builds-cloud-native-resilience-cloud-credits-to-power-cncf-projects/
- https://www.akamai.com/newsroom/press-release/akamai-announces-acquisition-of-function-as-a-service-company-fermyon
- https://us.ovhcloud.com/startup-program/
- https://www.runpod.io/blog/instant-clusters-runpod
