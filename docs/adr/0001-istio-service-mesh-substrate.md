# ADR-0001: Adopt Istio as the warblecloud.ai mesh + edge substrate

- **Status:** Proposed
- **Date:** 2026-06-10
- **Deciders:** Platform / warblecloud.ai
- **Implementing PRs:** pending (Phase 1)

## Context

warblecloud.ai today runs on the **Azure `warble-oss` AKS** cluster with
a patchwork edge:

- **ingress-nginx** fronts `scratchpad.warblecloud.ai`,
  `cockpit.warblecloud.ai` / `warblecloud.ai`, `app.reflexion.frakma.io`,
  and the `*.frakma.io` platform apps.
- SSO is enforced **inconsistently**: some apps sit behind a per-namespace
  **oauth2-proxy** + Dex (`openfaas`, `warble-docs`), while the cockpit
  frontends enforce auth **inside the app** (NextAuth in
  `reflexion-ai/frontend/src/lib/auth.ts`). The edge itself is open.
- There is **no service mesh**: no mTLS between services, no uniform
  east-west authz, no consistent trace propagation. The `reflexion-ai`
  Helm chart declares a `warblecloud-ai-gateway` of
  `gatewayClassName: cilium`, but that targets a *GKE* deployment and is
  not what runs live on AKS.
- LLM/agent traffic (engine → Vertex/Groq/Ollama, agent → engine) has no
  common policy or telemetry plane.

We want a single substrate that gives us: edge TLS + routing, uniform
**Dex SSO enforcement at the edge** (ADR-0002), **mTLS** east-west,
per-route **authz**, and **first-class trace context propagation** for
the LLM/agent paths (ADR-0004, ADR-0005). Istio's data plane is Envoy,
which also reconciles the earlier informal "envoy-ai gateway" framing —
the Envoy proxies arrive as Istio sidecars and the ingress/waypoint
gateway, managed declaratively rather than hand-rolled.

## Decision

We will adopt **Istio** as the network substrate for warblecloud.ai on
the `warble-oss` AKS cluster:

1. Install Istio (sidecar mode initially; **ambient/waypoint** evaluated
   in a later phase) via a GitOps-managed ArgoCD Application under
   `platform/argocd/apps/`, consistent with how `dex` and the other
   platform apps are managed.
2. Replace the warblecloud.ai edge (`scratchpad`, `cockpit`/`warblecloud.ai`)
   with an **Istio ingress gateway** + `Gateway`/`VirtualService`,
   terminating the existing `warblecloud-ai-tls` / per-host certs.
3. Enforce **STRICT mTLS** (`PeerAuthentication`) within the
   `warble-system` and `dex` namespaces once all workloads are meshed.
4. Standardise on Istio's W3C `traceparent` propagation so every hop —
   ingress → frontend → engine → LLM backend — shares one trace
   (ADR-0004).

nginx remains for the `*.frakma.io` internal platform apps until a later
phase migrates them; this ADR scopes the **warblecloud.ai customer
surfaces** only.

## Consequences

### Positive
- One declarative place for edge routing, TLS, SSO (ADR-0002), and authz.
- mTLS by default; service identity (SPIFFE) for east-west authz.
- Uniform trace propagation unlocks ADR-0004's correlated observability.
- Envoy-based: rate-limit / ext_authz / WASM hooks available for the LLM
  gateway (ADR-0005) without bespoke proxies.

### Negative / accepted tradeoffs
- **Net-new, heavy substrate.** Istio is operationally non-trivial
  (control plane upgrades, sidecar lifecycle, resource overhead). We
  accept this for the uniformity it buys across auth + observability +
  LLM governance; a lighter option (keep nginx + oauth2-proxy) was
  considered and rejected below.
- Migration risk at the edge: cutover from nginx to the Istio gateway is
  customer-facing. Mitigated by running both and shifting DNS per-host.
- Added latency per hop (sidecar). Budgeted; measured via ADR-0004.

### Rollout
- **Phase 1 — Mesh in, no enforcement.** Install Istio; inject sidecars
  in `warble-system`; PERMISSIVE mTLS; Istio gateway parallel to nginx
  on a test host. No user-visible change.
- **Phase 2 — Edge SSO (ADR-0002).** Move `scratchpad` then `cockpit`
  hosts onto the Istio gateway with Dex enforcement.
- **Phase 3 — STRICT mTLS + east-west authz.**
- **Phase 4 — LLM gateway (ADR-0005)** and **frakma.io app migration.**

Prerequisite for ADR-0002/0004/0005. Independent of ADR-0003.

## Alternatives considered

- **Keep nginx + extend oauth2-proxy to the cockpit hosts.** Cheapest,
  ships immediately, reuses the `openfaas`/`warble-docs` pattern.
  Rejected as the *strategic* substrate because it gives no mTLS, no
  east-west authz, and no uniform LLM-traffic policy/telemetry plane —
  though it remains a viable **interim** for ADR-0002 if Istio Phase 1
  slips (recorded there as the fallback).
- **Cilium Gateway API** (matches the `reflexion-ai` chart's
  `warblecloud-ai-gateway`). Lighter than Istio and Gateway-API-native,
  but the live cluster is not Cilium-meshed and it lacks Istio's mature
  ext_authz/JWT/authz policy surface we need for ADR-0002/0005.
- **Envoy Gateway / Envoy AI Gateway standalone.** Closest to the literal
  "envoy-ai gateway" ask and purpose-built for LLM traffic, but a second
  control plane alongside the mesh we'd still want for mTLS. Istio gives
  us the Envoy data plane *and* the mesh in one. Revisit for ADR-0005 if
  the AI-gateway features outpace Istio's.
- **Do nothing.** Leaves auth enforcement split between edge and app and
  blocks ADR-0003's "SSO is the only door" posture. Rejected.

## References

- ADR-0002 (edge SSO), ADR-0004 (observability), ADR-0005 (LLM gateway)
- `platform/argocd/apps/dex.yaml`, `platform/dex/README.md`
- `reflexion-ai/charts/reflexion-ai/values.yaml` (`gateway:` block)
- Istio: https://istio.io/latest/docs/
