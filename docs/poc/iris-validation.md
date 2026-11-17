# POC: Iris MLflow Validation

**Status:** Successful
**Date:** 2026-04-29
**Component tested:** MLflow tracking + serving (the "M" in FRAKMA)
**Environment:** Local Linux laptop, 16 GB RAM, no GPU

---

## Goal

Validate FRAKMA's core ML lifecycle (train → log → serve → predict) end-to-end using a minimal, well-known classification problem. This POC isolates the MLflow component to confirm that the same workflow used in production FRAKMA (on Kubernetes via KServe) works locally with identical APIs.

## Why Iris?

The Iris dataset is the canonical "Hello World" of classical ML: 150 rows, 4 numeric features, 3 well-separated classes. It is fast to train, simple to reason about, and isolates platform plumbing concerns from data complexity. This makes it ideal for validating MLOps tooling.

**External references:**
- scikit-learn Iris dataset docs: https://scikit-learn.org/stable/datasets/toy_dataset.html#iris-dataset
- Kaggle Iris dataset: https://www.kaggle.com/datasets/uciml/iris
- UCI ML Repository (original): https://archive.ics.uci.edu/dataset/53/iris

## Setup

| Item | Value |
|------|-------|
| Python | 3.12.3 |
| MLflow | 3.11.1 |
| scikit-learn | 1.8.0 |
| pandas | 2.3.3 |
| Serving runtime | uvicorn + FastAPI |
| Disk footprint | ~270 MB (isolated venv) |

Install time and memory for this venv are in [iris-quickstart-footprint.md](./iris-quickstart-footprint.md).

## Model

Random Forest Classifier
- `n_estimators = 100`
- `max_depth = 5`
- `random_state = 42`
- Train/test split: 80/20

## Components Exercised

| Component | Role in this POC |
|-----------|------------------|
| MLflow Tracking | Logged hyperparameters, accuracy metric, and trained model |
| MLflow Artifact Store | Saved model (pickled in the 2026-04-29 run; skops now, see [mlflow-skops.md](./mlflow-skops.md)), `MLmodel` metadata, `requirements.txt`, `python_env.yaml` |
| MLflow Serving | Wrapped model in HTTP service exposing `/invocations` (port 5001) |
| MLflow UI | Web dashboard on port 5000 for browsing experiments |

## Results

**Training:** Accuracy = 1.0 on test split (expected for this dataset).

**Inference (HTTP POST to `/invocations`):**

| Input Features | Predicted | Expected | Result |
|----------------|-----------|----------|--------|
| `[5.1, 3.5, 1.4, 0.2]` | 0 | Setosa | Correct |
| `[6.7, 3.0, 5.2, 2.3]` | 2 | Virginica | Correct |
| `[5.9, 3.0, 4.2, 1.5]` | 1 | Versicolor | Correct |

## Mapping to Production FRAKMA

The local components map directly onto FRAKMA's Kubernetes deployment:

| Local POC | Production FRAKMA |
|-----------|-------------------|
| `python train.py` | Airflow DAG task |
| SQLite tracking (`sqlite:///mlflow.db`) | MLflow server with Postgres tracking and Azure Blob artifacts |
| `mlflow models serve` | KServe `InferenceService` with MLServer runtime |
| `curl /invocations` | Same OpenAPI contract — production clients call identical endpoint |

This means a model trained and validated locally migrates to production with **no code changes** — only the deployment manifest changes.

## Pros Observed

- **Frictionless tracking** — single `mlflow.log_metric()` / `log_param()` calls capture full reproducibility context.
- **Self-contained artifacts** — model file, environment, dependencies, and metadata are bundled together at log time.
- **Standard serving contract** — `/invocations` matches KServe MLServer, so local-to-cloud migration is seamless.
- **Built-in UI** — `mlflow ui` provides experiment tracking dashboard with zero configuration.
- **Process separation mirrors production** — training, tracking, and serving run as independent processes locally just as they do as separate pods in production.

## Cons Observed

- **Hidden serving dependencies** — `uvicorn` and `fastapi` are required at runtime but not installed by `pip install mlflow`. First `mlflow models serve` attempt failed with exit code 127. The requirements pin installs both and checks for them before serve. See [mlflow-serving-deps.md](./mlflow-serving-deps.md).
- **PATH inheritance issue** — MLflow starts uvicorn by name, and that lookup missed the venv `bin` directory unless the shell had activated the venv. The quickstart puts that directory on `PATH` before serve. See [mlflow-serving-deps.md](./mlflow-serving-deps.md).
- **File-backend deprecation warning** — The 2026-04-29 run used `./mlruns` and MLflow emitted a `FutureWarning`. The quickstart now tracks to SQLite. See [mlflow-tracking-backend.md](./mlflow-tracking-backend.md).
- **MLflow UI defaults to GenAI Traces tab** — Classical ML runs require switching to "Training runs" tab manually. Confusing for traditional ML users. The two views are in [mlflow-training-runs.md](./mlflow-training-runs.md).
- **No serving-time monitoring** — MLflow captures training metrics but provides no built-in drift detection, prediction logging, or data quality monitoring. The decision to add that is [ADR-0007](../adr/0007-serving-time-model-monitoring.md).
- **Pickle security warning** — Models are serialized with Python pickle by default. The quickstart now logs with `skops`, refuses pickle models at serve time, and ships `frakma-model-check` to flag pickle models. Details and trade-offs are in [mlflow-skops.md](./mlflow-skops.md).

## Reproduction

The full reproducible POC artifacts live in a separate workspace (`~/warble-test/`) with:
- `train.py` — Training and logging script. The current version is in this repo as [`train_iris.py`](./train_iris.py).
- `predict.sh` — curl-based inference test
- `mlflow.db` — Tracking store for the current quickstart. Older runs may still be in `mlruns/` until migrated.
- `CLEANUP.sh` — Full teardown

To reproduce on any Linux machine:

```bash
mkdir -p ~/warble-test && cd ~/warble-test
python3 -m venv venv && source venv/bin/activate
pip install -r <warble-oss>/docs/poc/requirements-iris.txt
export MLFLOW_TRACKING_URI=sqlite:///mlflow.db
# Drop predict.sh from this POC, then:
python <warble-oss>/docs/poc/train_iris.py
RUN_ID=$(cat last_run_id.txt)
<warble-oss>/docs/poc/mlflow-models-serve.sh -m "runs:/$RUN_ID/model" -p 5001 --no-conda &
./predict.sh
```

## Verdict

The POC confirms FRAKMA's MLflow component is **production-credible**. The training-to-serving loop is clean, artifacts are portable, and the API contract matches what FRAKMA's KServe layer expects. Friction points hit during the test were all environment-plumbing related and addressable through documentation fixes and a fuller default dependency bundle.

This validation gives us confidence to move forward with the next phase: applying the same train/track/serve discipline to **observability data** (see [next-steps-anomaly-qa.md](./next-steps-anomaly-qa.md)).
