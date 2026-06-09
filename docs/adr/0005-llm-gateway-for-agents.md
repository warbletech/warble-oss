# ADR-0005: A governed LLM gateway for warblecloud.ai agents

- **Status:** Proposed
- **Date:** 2026-06-10
- **Deciders:** Platform / warblecloud.ai
- **Implementing PRs:** pending (depends on ADR-0001 mesh, ADR-0004 telemetry)

## Context

warblecloud.ai is an SRE/LLM control plane: the reflexion engine and its
agents call multiple model backends — **Vertex, Groq, Ollama** variants
already exist in the engine (per `docs/poc/next-steps-anomaly-qa.md`:
"LLM gateway — already in Reflexion AI … reuse"). Today that routing is
**in-process** in the engine. As agent use grows (cross-incident
learning, FinOps, suggested actions), in-process routing gives us no
shared control over:

- **Cost/usage** per agent, per tenant, per model (FinOps needs this).
- **Rate limiting / quotas** and backpressure to backends.
- **Caching** of identical/idempotent completions.
- **Failover** across providers (Vertex ↔ Groq ↔ Ollama).
- **Per-call telemetry** (tokens, latency, cost) as first-class spans.
- **AuthN/Z** — which agent identity may call which model.

ADR-0001 gives us an Envoy-based mesh; ADR-0004 gives us spans/metrics.
This ADR governs the LLM egress path.

## Decision

We will route all agent/engine LLM traffic through a **governed LLM
gateway** rather than direct in-process SDK calls:

1. **A gateway service** (Envoy-based — Istio `EnvoyFilter`/ext_proc or a
   dedicated **Envoy AI Gateway** behind the mesh) sits between agents and
   model backends. Agents call one stable internal endpoint; the gateway
   selects/röutes to Vertex/Groq/Ollama.
2. **Policy at the gateway:** per-identity (SPIFFE from ADR-0001) authz,
   per-tenant rate limits/quotas, provider failover, and an optional
   **completion cache** keyed by a hash of (model, normalized prompt,
   params) — guarded against caching non-idempotent/tool-calling turns.
3. **Telemetry (ADR-0004):** every LLM call is a span with
   `model`, `provider`, `tenant`, `tokens.in/out`, `cost`, `cache.hit`;
   metrics feed the **FinOps agent** and Grafana.
4. **Agent contract:** agents pass W3C `traceparent` and a tenant/identity
   header; the gateway never trusts a client-supplied cost/identity claim
   it can derive from the mesh identity.

This is deliberately staged: start as a **thin routing+telemetry shim**
that wraps today's in-engine logic, then graduate to a standalone Envoy
AI Gateway if its feature set (model-aware rate limiting, token
budgeting) outpaces what Istio filters give us.

## Consequences

### Positive
- Central cost/usage truth for FinOps; per-agent/per-tenant accounting.
- Provider failover + caching reduce spend and tail latency.
- Uniform LLM telemetry; agent identity-scoped access to models.

### Negative / accepted tradeoffs
- A new hop on the latency-critical LLM path; mitigated by caching and
  co-location, measured via ADR-0004.
- Caching correctness is subtle — must never serve a stale/incorrect
  completion for a tool-call or context-dependent turn; default to
  **no-cache** and opt specific request classes in.
- Another service to run/scale; justified by the governance it centralises.

### Rollout
- **Depends on ADR-0001 + ADR-0004.**
- Phase 1: shim in front of the engine's existing Vertex/Groq/Ollama
  routing; emit LLM spans/metrics only (no policy yet) — immediate FinOps
  value, zero behaviour change.
- Phase 2: rate limits + provider failover.
- Phase 3: completion cache (opt-in request classes) + Redis
  (coordinate with ADR-0006's Redis footprint).
- Phase 4: evaluate dedicated Envoy AI Gateway vs Istio filters.

## Alternatives considered

- **Keep in-process routing.** Simplest, but no shared cost/quota/cache
  control and no uniform telemetry — blocks FinOps accuracy. Rejected as
  the end state; it is the Phase-1 wrap target.
- **Third-party LLM gateway SaaS** (e.g. a hosted router). Fast, but cost,
  data-egress, and lock-in concerns for a control plane that already runs
  its own mesh. Revisit only if build cost dominates.

## References

- ADR-0001 (Envoy mesh), ADR-0004 (telemetry), ADR-0006 (Redis/caching)
- `docs/poc/next-steps-anomaly-qa.md` ("LLM gateway … reuse")
- FinOps agent (issues #81–85), cross-incident learning (#162)
- Envoy AI Gateway: https://gateway.envoyproxy.io/
