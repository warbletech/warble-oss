# ADR-0004: Unified observability — OpenTelemetry → Tempo / Loki / Mimir

- **Status:** Proposed
- **Date:** 2026-06-10
- **Deciders:** Platform / warblecloud.ai
- **Implementing PRs:** pending (depends on ADR-0001 mesh for propagation)

## Context

warblecloud.ai spans several hops per request: edge → cockpit frontend →
reflexion engine → LLM backend (Vertex/Groq/Ollama) → datastores/Redis.
Today telemetry is fragmented — `PodMonitoring`/Prometheus scrapes exist,
but there is **no distributed tracing** and **no trace↔log correlation**.
When a cockpit request is slow or an agent run fails, we cannot see
*where* the time went or *which* span emitted a given log line.

ADR-0001's Istio mesh propagates W3C `traceparent` across every hop for
free, which makes end-to-end tracing achievable. We already run Grafana
(`grafana.frakma.io`); the LGTM stack is the natural fit.

## Decision

We will standardise on **OpenTelemetry** as the instrumentation API and
the **Grafana LGTM** stack as the backend:

1. **Traces → Grafana Tempo.** Services emit OTLP spans to a collector;
   Tempo stores them (object storage, trace-ID lookup — no full index).
   Istio injects/propagates `traceparent`; app code starts child spans
   for engine calls, LLM calls (ADR-0005), Redis, and DB.
2. **Logs → Grafana Loki.** Structured JSON logs shipped to Loki, indexed
   by labels (`app`, `namespace`, `env`), **with the active `trace_id`
   injected into every log line** so Loki → Tempo correlation works via
   Grafana derived fields.
3. **Metrics → Prometheus / Mimir** (existing Managed Prometheus path
   continues; Mimir if/when we need long-term/HA storage). RED metrics
   per service + LLM-specific metrics (tokens, cost, latency — ADR-0005).
4. **Collection:** an **OpenTelemetry Collector** (Deployment, not
   per-pod sidecar by default — the mesh already adds a sidecar; avoid
   double-sidecar overhead) receives OTLP and fans out to Tempo/Loki/Mimir.
   `OTEL_EXPORTER_OTLP_ENDPOINT` points services at the collector service.
5. **Propagation contract:** W3C Trace Context (`traceparent`)
   end-to-end. Go/Python/TS services use the OTel SDK's propagator;
   outbound HTTP injects headers so the chain is unbroken across Istio.

## Consequences

### Positive
- One correlated workflow: metric alert → Loki logs (with `trace_id`) →
  click into Tempo waterfall → see the exact slow/failed span (incl.
  Istio circuit-breaker edges and LLM-backend latency).
- Vendor-neutral instrumentation (OTel); backends swappable.
- Cheap at scale: Tempo/Loki index minimally and lean on object storage.

### Negative / accepted tradeoffs
- Instrumentation effort across Go/Python/TS services.
- Trace sampling needed to control cost at volume (tail-based sampling in
  the collector for errors/slow traces).
- One more stateful platform concern (Tempo/Loki storage + retention).

### Rollout
- **Depends on ADR-0001** for propagation; can start instrumenting apps
  in parallel (spans are useful even before the mesh joins them).
- Phase 1: Collector + Tempo + Loki wired to Grafana; instrument the
  cockpit frontend + reflexion engine.
- Phase 2: `trace_id`-in-logs everywhere; derived-field correlation.
- Phase 3: LLM-call spans + cost/token metrics (joins ADR-0005); FinOps
  agent consumes these.

## Alternatives considered

- **Jaeger + ELK/OpenSearch.** Heavier/costlier indexing; we already run
  Grafana and prefer the LGTM cost profile. (Phoenix/Arize remains for
  *LLM-eval* observability — complementary, not a tracing backend.)
- **Vendor APM (Datadog/New Relic).** Fastest to value, but cost and
  lock-in; rejected for the platform baseline.
- **Metrics-only (status quo).** Cannot answer "where did the time go"
  across hops. Rejected.

## References

- ADR-0001 (mesh propagation), ADR-0005 (LLM metrics/spans)
- OpenTelemetry: https://opentelemetry.io/docs/
- Grafana Tempo / Loki: https://grafana.com/docs/tempo/, https://grafana.com/docs/loki/
- Existing: `grafana.frakma.io`, Managed Prometheus `PodMonitoring`
