# Next Steps: Observability-Driven Anomaly Q&A

**Status:** Proposal / Roadmap
**Author:** MLOps team
**Depends on:** [iris-validation.md](./iris-validation.md) (POC complete)

---

## Motivation

The Iris POC validated FRAKMA's ability to train, track, and serve classical ML models. The natural next step is to apply the same discipline to **operational data** — the metrics, logs, and traces emitted by the platform itself — and turn that data into actionable insight via anomaly detection and natural-language Q&A.

This aligns with Reflexion AI's autonomous incident resolution thesis but starts at the **data foundation** rather than the agent layer. Without high-quality, queryable observability data, anomaly detection and Q&A are both unreliable.

## Goals

1. Establish a **canonical observability dataset** sourced from Prometheus, kube-state-metrics, and centralized logs.
2. Build **anomaly detection models** that flag deviations from baseline behavior in real time.
3. Generate **natural-language Q&A pairs** from detected anomalies, enabling on-call engineers to ask questions like "why did latency spike at 14:32?" and get grounded answers.

## Architecture Overview

```
┌─────────────────────────────────────────────────────────────────┐
│                     FRAKMA Cluster                               │
│                                                                  │
│  Prometheus ──┐                                                  │
│  kube-state ──┼──▶ Metrics Pipeline ──▶ Feature Store           │
│  Loki/Fluent ─┘                              │                   │
│                                              ▼                   │
│  OpenTelemetry traces ──▶ Trace Pipeline ─▶ Feature Store       │
│                                              │                   │
│                                              ▼                   │
│                                    ┌──────────────────┐          │
│                                    │  Anomaly Models  │          │
│                                    │  (KubeRay train) │          │
│                                    │  (KServe serve)  │          │
│                                    └──────────────────┘          │
│                                              │                   │
│                                              ▼                   │
│                                    ┌──────────────────┐          │
│                                    │  Q&A Generator   │          │
│                                    │  (LLM + RAG)     │          │
│                                    └──────────────────┘          │
│                                              │                   │
│                                              ▼                   │
│                                       On-call engineer           │
└─────────────────────────────────────────────────────────────────┘
```

## Phase 1: Data Gathering

### 1.1 Metrics from Prometheus

Targets to scrape:
- **Application metrics** — request rate, error rate, p50/p95/p99 latency per service
- **Resource metrics** — CPU, memory, network IO, disk IO per pod and per node
- **JVM/runtime metrics** — GC pauses, heap usage (where applicable)
- **Custom business metrics** — model inference QPS, prediction latency, batch sizes

Storage: long-term retention via Thanos or Mimir (Prometheus alone won't keep months of history).

### 1.2 Kubernetes State

Sources:
- `kube-state-metrics` — pod phase, restarts, scheduling state, deployment rollout status
- Kubernetes events API — scheduling failures, OOMKilled, ImagePullBackOff, etc.
- Node conditions — disk pressure, memory pressure, network unavailable

### 1.3 Logs

Pipeline: Fluent Bit → Loki (or Elasticsearch) → labeled, indexed, queryable.

Critical fields to extract:
- Severity level (ERROR, WARN, INFO, DEBUG)
- Service / pod / namespace labels
- Trace ID for log-to-trace correlation
- Structured fields (where apps emit JSON logs)

### 1.4 Traces

OpenTelemetry collectors → Tempo or Jaeger.

Key spans:
- Inbound HTTP / gRPC requests
- Database queries
- External API calls
- Async job execution

### 1.5 Feature Store

A unified feature store (Feast or in-house) that exposes:
- **Time-series features** — rolling means, percentiles, rate of change, anomaly z-scores
- **Categorical features** — service, deployment, namespace, error category
- **Topology features** — service dependency graph features (in-degree, out-degree, criticality)

Features are computed in batch (Airflow DAGs) and online (streaming aggregations).

## Phase 2: Anomaly Detection

### 2.1 Approach

Start simple, then layer on complexity:

| Stage | Method | Rationale |
|-------|--------|-----------|
| 1 | **Threshold-based** (static) | Fast wins. Cover known SLO violations. |
| 2 | **Statistical** (z-score, EWMA, MAD) | Catch deviations without per-metric tuning. |
| 3 | **Seasonal decomposition** (Prophet, STL) | Account for daily/weekly business patterns. |
| 4 | **Multivariate ML** (Isolation Forest, autoencoders) | Detect anomalies invisible to single-metric thresholds. |
| 5 | **Causal models** (Granger, structural) | Distinguish symptoms from root causes. |

### 2.2 Training Pipeline

Reuse FRAKMA primitives:
- **Airflow DAGs** schedule periodic retraining (daily for fast-moving services, weekly for stable ones).
- **KubeRay** runs distributed training when models grow beyond single-node memory.
- **MLflow** tracks every retrain, models are registered with stages (Staging, Production).
- **KServe** serves anomaly scores as a low-latency HTTP API, called by the alerting layer.

### 2.3 Output

Each anomaly emits a structured event:
```json
{
  "anomaly_id": "abc-123",
  "timestamp": "2026-04-29T14:32:11Z",
  "service": "payment-api",
  "metric": "http_request_duration_p99",
  "observed": 2400,
  "expected_range": [80, 220],
  "severity": "high",
  "related_entities": ["pod/payment-api-7d8f", "deployment/payment-api"],
  "trace_ids": ["trace-xyz-789"],
  "log_query": "service=payment-api level=error 14:30:00..14:35:00"
}
```

## Phase 3: Anomaly → Q&A Generation

### 3.1 Vision

When an anomaly fires, automatically generate:
- A **plain-language summary** ("p99 latency on `payment-api` jumped 10x at 14:32, correlating with a DB connection pool exhaustion").
- A **set of probable Q&A pairs** the on-call engineer is likely to ask:
  - "Is this related to the deploy at 14:25?"
  - "Has this happened before?"
  - "Which downstream services are affected?"
  - "What runbook applies?"

These Q&A pairs become a **fine-tuning dataset** for a domain-specific assistant.

### 3.2 Q&A Generation Pipeline

1. **Retrieve context** — pull related metrics, traces, logs, recent deploys, past incidents (RAG over historical incident tickets).
2. **Summarize** — LLM produces a concise human-readable summary anchored in retrieved evidence.
3. **Generate Q&A** — LLM proposes likely follow-up questions and grounded answers.
4. **Validate** — automated checks reject Q&A pairs that contain hallucinated entities, wrong timestamps, or unsupported claims.
5. **Store** — Q&A dataset is versioned in the model registry alongside the source anomaly event.

### 3.3 Closing the loop

The Q&A dataset feeds two downstream uses:
- **Live assistance** — on-call engineers query a chat interface that retrieves over the Q&A corpus.
- **Reflexion AI training** — the autonomous incident agent uses the corpus as supervised fine-tuning data, improving its action-selection over time.

## Open Questions

1. **Label sourcing** — anomaly detection wants ground-truth labels (was this a real incident or noise?). Options: incident ticket history, post-mortem documents, manual labeling sprint. Which is fastest to bootstrap?
2. **Model latency budget** — is sub-second anomaly scoring required, or is 10–30s acceptable? This determines whether we serve via KServe (sync) or via streaming (Flink/Beam).
3. **Q&A grounding strategy** — strict RAG (refuse if no evidence) vs. softer LLM with citations? The first is safer; the second is more useful for novel incidents.
4. **Privacy / data classification** — logs may contain PII. We need a redaction pipeline before logs enter the training corpus.
5. **Multi-cluster scope** — does this run per-cluster or centrally? Multi-cluster gives more training data but introduces network and consent issues.

## Proposed Milestones

| Milestone | Target | Success Criteria |
|-----------|--------|------------------|
| M1: Metrics ingestion | Week 2 | Prometheus + kube-state-metrics flowing into a queryable feature store |
| M2: Logs + traces | Week 4 | Loki + Tempo wired up; sample queries return correlated data |
| M3: First anomaly model | Week 6 | Z-score baseline running on top-5 services; precision/recall measured |
| M4: ML anomaly model | Week 10 | Isolation Forest trained via KubeRay, served via KServe, beating baseline |
| M5: Q&A prototype | Week 14 | LLM-generated Q&A on 10 historical incidents reviewed by on-call team |
| M6: Closed-loop pilot | Week 18 | One service running end-to-end: detect → summarize → assist on-call live |

## Dependencies

- **Prometheus + kube-state-metrics** already in FRAKMA reference deploy.
- **Loki / Tempo** — additions; need Helm charts in `platform/`.
- **Feast or equivalent feature store** — new component; needs evaluation.
- **LLM gateway** — already in Reflexion AI (Vertex / Groq / Ollama variants); reuse.

## References

- Prometheus operator: https://prometheus-operator.dev/
- kube-state-metrics: https://github.com/kubernetes/kube-state-metrics
- Loki: https://grafana.com/oss/loki/
- OpenTelemetry: https://opentelemetry.io/
- Feast feature store: https://feast.dev/
- Anomaly detection survey (2021): https://arxiv.org/abs/2009.11732
- Iris POC (this repo): [iris-validation.md](./iris-validation.md)

---

## Discussion

Comments and pushback welcome on the issues linked from this PR. Top areas where input is most valuable:
- Phase 1 storage choices (Thanos vs Mimir, Loki vs Elastic)
- Phase 2 model selection — what's the right starting baseline?
- Phase 3 Q&A grounding strategy
- Privacy and data classification policies
