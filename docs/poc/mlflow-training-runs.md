# MLflow UI: Training runs and Traces

**Status:** Recorded
**Date:** 2026-04-29
**Component:** MLflow tracking UI (the Iris validation)
**Environment:** Local Linux laptop, MLflow 3.11.1
**Companion:** [iris-validation.md](./iris-validation.md)

## What opens first

`mlflow ui` in the Iris validation listens on port 5000 and opens on
**Traces**. Traces is MLflow's GenAI view: one row per span tree for a
prompt, a tool call, or a retrieval step. The Iris run logged
parameters, an accuracy metric, and a model. It did not log spans, so
the Traces table for that experiment is empty.

The random forest from that validation is a **training run**. Accuracy,
hyperparameters, and the model artifact appear after the experiment is
switched to **Training runs**.

## Where the Iris run is

1. Start the UI from the environment that trained the model, with the
   same tracking URI. The quickstart uses `sqlite:///mlflow.db`
   ([mlflow-tracking-backend.md](./mlflow-tracking-backend.md)):
   `MLFLOW_TRACKING_URI=sqlite:///mlflow.db mlflow ui` (port 5000 in the
   validation).
2. Open the experiment that `train.py` logged.
3. Select **Training runs**.
4. Open the run. It records `n_estimators=100`, `max_depth=5`,
   `random_state=42`, accuracy 1.0 on the 80/20 split, and the logged
   model.

Use Traces when a workload logs spans. The Iris quickstart does not.

## Landing page

The local command is plain `mlflow ui`. The cluster chart
(`platform/mlflow/`, image tag 3.7.0) does not set a landing page
either. Both show MLflow's own default, which is Traces. Reaching the
Iris run is the tab switch above.
