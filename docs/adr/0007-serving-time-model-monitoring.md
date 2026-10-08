# ADR-0007: Serving-time monitoring for classical models

- **Status:** Proposed
- **Date:** 2026-10-06
- **Deciders:** Platform / warblecloud.ai
- **Implementing PRs:** pending

## Context

FRAKMA's MLflow path records a model while it is trained and is silent
after it is served. The Iris validation
([docs/poc/iris-validation.md](../poc/iris-validation.md)) trained a
random forest (`n_estimators=100`, `max_depth=5`, `random_state=42`) on
the 150-row Iris set, logged accuracy 1.0 on an 80/20 split, and served
the model at `POST /invocations`. Three calls returned the expected
class. Nothing stored the request, the predicted label, the live
feature distribution, or a drift score.

That is the production gap. A model can keep a clean training metric
while the requests that reach `/invocations` move away from the
training split, and the tracking UI will not show it.

What exists today does not fill the gap:

- **MLflow tracking** stores parameters, metrics, and the artifact. On
  the cluster, `platform/mlflow/values.yaml` uses Postgres for the
  tracking store and Azure Blob for artifacts. That is training time.
- **Serving** (`mlflow models serve` locally, KServe `InferenceService`
  in the cluster) exposes `/invocations` and does not log predictions.
- **Grafana** under `k8s/monitoring/` shows ingress rate, operator
  reconcile errors, Reflexion CPU and memory, and CRD counts. It has no
  model-input or prediction panels.
- **The embedding-drift sketch** in `docs/solution.md` (Qdrant cosine
  distance, a nightly retrain) is a different loop, for retrieval and
  adapters. It is not implemented as a DAG, and it does not observe a
  sklearn model on `/invocations`.

Live Iris-style traffic has no ground-truth label, so accuracy cannot
be the first signal. Input drift against the training split can.

ADR-0004 is the trace, log, and metric substrate. This record is the
model-quality signal that substrate does not define.

## Decision

We will monitor served classical models at request time, on the
MLflow / KServe `/invocations` path, starting with the Iris model:

1. **Prediction log.** Each invocation records the four Iris features
   (sepal length, sepal width, petal length, petal width), the predicted
   class, the timestamp, and the MLflow run id that served it.
2. **Input drift.** On a schedule, compare the live feature
   distribution to the training-split baseline stored with that run.
   The library is **Evidently**. The implementing change pins one
   version. It does not also add Whylogs.
3. **Dashboard.** Publish the drift score, the row count, and a view of
   the recent prediction log on Grafana, as a ConfigMap beside
   `k8s/monitoring/warble-overview-dashboard.yaml`, labeled
   `grafana_dashboard=1` so the existing sidecar imports it. The
   threshold that raises an alert is written in that same change.
4. **No automatic retrain.** A drift alert does not start a training
   job. A later decision can attach a gated retrain. It needs a
   threshold, a cooldown, and an eval on a labeled set.

The first implementation lands on the local Iris server. KServe is
wired to the same log only after that path is visible on the dashboard.

## Consequences

### Positive

- A served model can be checked without reading pod logs: recent
  predictions, and whether live inputs still look like training.
- The signal matches the model the Iris validation actually served, so
  the dashboard can be judged against a known dataset.
- Evidently keeps the drift test and the report in one library, which
  is the shape Grafana needs for this first board.
- Retrain stays out of the alert, so a noisy score cannot start a
  training loop.

### Negative / accepted tradeoffs

- Another runtime dependency next to serving, and a store for the
  prediction log (retention has to be chosen in the implementing
  change).
- Input drift is not accuracy. A shift can be harmless, and a harmful
  change in the label boundary can be invisible until a labeled eval
  exists. We accept that for the first board because unlabeled serve
  traffic cannot support an accuracy alert.
- Evidently is heavier than a bare histogram. We accept that in
  exchange for a maintained drift test instead of a one-off statistic.

### Rollout

- Independent of ADR-0001. Does not wait on the mesh.
- Uses the Grafana already described in `k8s/monitoring/README.md`.
  ADR-0004's collector is not required for this board; if ADR-0004
  Phase 3 lands first, the same score may also be exported as an OTel
  metric, but the Grafana board remains the acceptance surface.
- Phase 1: log and drift on the local Iris server; dashboard shows
  both.
- Phase 2: the same log on the KServe `InferenceService` for this model.
- Phase 3, separate decision: a gated retrain. Not part of this record.

## Alternatives considered

- **Training metrics only (status quo).** MLflow already stores them.
  Rejected: they do not move when live requests drift.
- **Whylogs instead of Evidently.** Lighter profiles, a good fit for a
  high-volume pipeline. Rejected for this first board because the
  acceptance surface is a drift report a person can read, which is
  Evidently's shape. Whylogs stays available if volume outgrows the
  report.
- **Accuracy alerts on serve traffic.** Rejected until requests carry
  ground truth. The Iris serve path does not.
- **Reuse the embedding-drift loop in `docs/solution.md`.** Rejected.
  That design watches vector distance for retrieval and adapter
  training. It does not see tabular features on `/invocations`.
- **Do nothing.** Leaves the cons entry in the Iris POC as the only
  record. Rejected for any model we treat as served.

## References

- ADR-0004 (platform traces, logs, and metrics)
- Iris validation: `docs/poc/iris-validation.md`
- Current Grafana boards: `k8s/monitoring/README.md`
- MLflow model serving: https://mlflow.org/docs/latest/ml/model/
- Evidently: https://docs.evidentlyai.com/
