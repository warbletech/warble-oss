# MLflow tracking store: SQLite locally, Postgres on the cluster

**Status:** Current quickstart
**Component:** MLflow tracking for the Iris quickstart and the cluster chart
**Companion:** [iris-validation.md](./iris-validation.md)

## What warned

The 2026-04-29 Iris run stored experiments in `./mlruns`. On MLflow 3.11
that filesystem tracking store emits a `FutureWarning`. Run metadata
does not belong there. Artifact files may still sit on local disk.

## Laptop quickstart

The quickstart package sets this when `MLFLOW_TRACKING_URI` is empty:

```bash
export MLFLOW_TRACKING_URI=sqlite:///mlflow.db
```

`sqlite:///mlflow.db` is a file in the current directory. Train and
`mlflow ui` both read that variable, so the UI shows the same runs the
script logged. A shell that already exported a tracking URI is left
alone.

The cluster chart does not use this file. `platform/mlflow/values.yaml`
(image tag 3.7.0) stores tracking in Postgres database `mlflow` on
`postgresql.warble-system.svc.cluster.local`, and stores artifacts in
the Azure Blob container `mlflow-artifacts`.

## One-line move off `mlruns/`

MLflow 3.11.1 can copy an existing file store into a new SQLite file.
Stop `mlflow ui` first. The target database must be empty; if
`mlflow.db` already exists the command asks before replacing it.

```bash
mlflow migrate-filestore --source ./mlruns --target sqlite:///mlflow.db
```

`--source` may be `./mlruns` or the directory that contains it. The
command writes SQLite only. It does not load the laptop store into the
cluster Postgres database.
