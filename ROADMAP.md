# FRAKMA Roadmap

A living document. Items move between sections as they ship, slip, or get rethought. If something on this list matters to you, comment on the linked issue — priority is informed by community signal.

Last reviewed: 2026-04-30.

---

## Now (in flight — 0–6 weeks)

- **Reflexion Engine A2A loop hardening** — Critic agent rejection rate is currently above target. Tightening the precedent-citation contract and adding richer rejection telemetry. ([reflexion-ai#tracking](https://github.com/warble-tech/reflexion-ai))
- **`WarbleApp` CRD v1alpha2** — split `mlServing` into a discrete sub-resource so KServe and bring-your-own-runtime workloads stop fighting over the same fields.
- **GPU spot resilience** — Knative + KubeRay handlers for AKS spot eviction events, including in-flight request draining.
- **One-command local stack** — `frakma up` script that wraps `k3d` + Argo CD bootstrap so first-time contributors get a working cluster in < 5 minutes.
- **Unified control plane + artifact supply chain** — Rancher with Dex IAM, signed images and charts on GHCR, scanning and admission verification, Velero backups. Epic [#73](https://github.com/warbletech/warble-oss/issues/73); status in [`docs/control-plane/README.md`](docs/control-plane/README.md).

## Next (committed — 6–16 weeks)

- **EKS reference IaC** — pair to the existing AKS module under `infra/aws/eks/`. Nodepool layout, IAM roles, IRSA wiring.
- **GKE reference IaC** — same shape, GCP-flavoured.
- **Helm chart for the operator** — replacing the raw kustomize-style manifests in `operator/config/` with a versioned chart on `oci://ghcr.io/warble-tech/charts/warble-operator`.
- **Hosted MLflow alternative path** — pluggable backend so teams can swap MLflow for Weights & Biases without forking the platform.
- **Policy gate** — OPA Gatekeeper bundle that enforces "every WarbleApp must declare resource requests, ingress TLS, and an owner label."
- **Starling MCP integration** — make Reflexion's incident memory queryable over MCP from any compatible LLM client. Tracked in [warble-marketing#7](https://github.com/warble-tech/warble-marketing/issues/7).

## Later (under consideration — no commitment yet)

- **Multi-cluster federation** — Argo CD ApplicationSets across cluster fleets, with WarbleApp CRs reconciling per-cluster.
- **Air-gapped install profile** — fully offline bundle with mirrored container images and Helm charts for regulated environments.
- **Vertex AI / SageMaker bridge connectors** — for teams migrating off proprietary stacks who need to dual-run during the cutover window.
- **Built-in feature store** — likely Feast-based, behind a feature flag while we see if the demand is real.
- **Web console** — a thin operator dashboard so SREs can observe `WarbleApp` reconciliation without `kubectl get wapp`. Currently unconvinced this beats Argo CD's existing UI.
- **Native vLLM serving runtime** — KServe `InferenceService` predictor that targets vLLM directly, for teams running open-weight LLMs in-cluster.

## Recently shipped

- **RAGPipeline + ReflexionAgent CRDs** ([47efc85](../../commit/47efc85), [c95bedd](../../commit/c95bedd))
- **Operator deepcopy + leader election** ([5924fa6](../../commit/5924fa6), [47efc85](../../commit/47efc85))
- **Blog paywall gate + index page** ([97ed36b](../../commit/97ed36b))

---

## How priorities are set

We weight three signals roughly equally:

1. **Community demand** — issue 👍 reactions, discussion threads, and direct asks from teams running FRAKMA in production.
2. **Warble Cloud's commercial roadmap** — features needed by the hosted product. We try not to let this dominate the OSS roadmap, but it does keep development funded.
3. **Platform health** — reliability, security, and reducing the time-to-first-success for new adopters. This is the bucket that gets prioritised when there's any conflict.

If you'd like to argue for moving something between sections, open a discussion thread or a PR against this file. Both are read.
