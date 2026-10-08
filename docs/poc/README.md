# FRAKMA Proof-of-Concepts

This directory contains hands-on validation work and roadmap documents for FRAKMA components.

## Index

- [iris-validation.md](./iris-validation.md) — End-to-end MLflow train/track/serve POC using the Iris dataset. Status: **Successful**.
- [iris-quickstart-footprint.md](./iris-quickstart-footprint.md) — Disk, memory, and first-run time for that Iris quickstart.
- [mlflow-training-runs.md](./mlflow-training-runs.md) — Training runs versus Traces in the MLflow UI for that quickstart.
- [mlflow-serving-deps.md](./mlflow-serving-deps.md) — uvicorn and fastapi for `mlflow models serve`, with the Iris requirements pin.
- [mlflow-tracking-backend.md](./mlflow-tracking-backend.md) — SQLite for the laptop quickstart, Postgres on the cluster, and the `mlruns/` migration.
- [next-steps-anomaly-qa.md](./next-steps-anomaly-qa.md) — Roadmap proposal for observability-driven anomaly detection and Q&A generation. Status: **Proposal**.

## Conventions

Each POC document should answer:
1. **Goal** — what we're validating and why.
2. **Setup** — environment, versions, dependencies.
3. **Components exercised** — which FRAKMA modules participated.
4. **Results** — what worked, with evidence.
5. **Pros / Cons** — honest assessment.
6. **Reproduction** — how someone else can re-run it.
7. **Verdict** — recommendation for production use.
