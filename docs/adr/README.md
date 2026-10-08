# Architecture Decision Records — warblecloud.ai

This directory holds **Architecture Decision Records (ADRs)** for the
warblecloud.ai platform (the Reflexion cockpit, the LLM/agent control
plane, and the platform substrate that runs them on the `warble-oss`
AKS cluster).

An ADR captures a single significant decision: the context that forced
it, the decision itself, and the consequences we accept by taking it.
ADRs are immutable once **Accepted** — we don't edit history, we
supersede. A later ADR can flip an earlier one; mark the old one
`Superseded by ADR-NNNN` and the new one `Supersedes ADR-NNNN`.

## Status lifecycle

`Proposed` → `Accepted` → (`Superseded` | `Deprecated`)

A `Proposed` ADR records a decision the team has agreed *in principle*
but has not yet implemented. It becomes `Accepted` when the
implementation lands (or is committed to a dated phase).

## How we use them

- One decision per file, numbered `NNNN-kebab-title.md`.
- Copy [`0000-template.md`](./0000-template.md) for new records.
- Platform/auth/mesh/observability decisions live **here** (`warble-oss`,
  the GitOps source of truth that holds `platform/argocd/`, `dex.yaml`,
  ingress). Frontend/app-specific implementation lands in the
  `reflexion-ai` repo but should *reference* the governing ADR here.
- The PR that implements a decision links its ADR; the ADR links back
  to the implementing PR(s).

## Index

| ADR | Title | Status |
|-----|-------|--------|
| [0001](./0001-istio-service-mesh-substrate.md) | Adopt Istio as the warblecloud.ai mesh + edge substrate | Proposed |
| [0002](./0002-dex-sso-edge-enforcement.md) | Enforce Dex SSO at the mesh edge (RequestAuthentication + ext_authz) | Proposed |
| [0003](./0003-retire-credentials-breakglass.md) | Retire the credentials/admin break-glass login | Proposed |
| [0004](./0004-unified-observability-otel-lgtm.md) | Unified observability: OTel → Tempo / Loki / Mimir | Proposed |
| [0005](./0005-llm-gateway-for-agents.md) | A governed LLM gateway for warblecloud.ai agents | Proposed |
| [0006](./0006-entitlement-cache-invalidation.md) | Real-time entitlement cache invalidation + idempotent billing webhooks | Proposed |
| [0007](./0007-serving-time-model-monitoring.md) | Serving-time monitoring for classical models | Proposed |

## Phased rollout

These ADRs are sequenced, not simultaneous. See each record's
**Consequences → Rollout** section; the cross-cutting plan is summarised
at the bottom of [ADR-0001](./0001-istio-service-mesh-substrate.md).
