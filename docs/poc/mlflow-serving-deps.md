# MLflow serve: uvicorn and fastapi

**Status:** Recorded
**Date:** 2026-04-29
**Component:** Local `mlflow models serve` (the Iris validation)
**Environment:** Linux laptop, MLflow 3.11.1
**Companion:** [iris-validation.md](./iris-validation.md)

## What failed

The first `mlflow models serve` in the Iris validation exited **127**.
MLflow starts uvicorn in a subprocess, and uvicorn was not on `PATH`.
`pip install mlflow` does not install uvicorn or fastapi. FastAPI is the
serving app. Uvicorn is the process the CLI launches. Both have to be
in the same activated virtualenv as `mlflow`.

The traceback from that failure does not say to install those two
packages.

## Install that can serve

From the repository root, with the virtualenv activated:

```bash
pip install -r docs/poc/requirements-iris.txt
```

That file pins the versions the validation recorded (MLflow 3.11.1,
scikit-learn 1.8.0, pandas 2.3.3) and adds uvicorn and fastapi. Those
two had no pinned version on the 2026-04-29 run. Disk and install time
for this set are in [iris-quickstart-footprint.md](./iris-quickstart-footprint.md).

## Check before serve

`docs/poc/mlflow-models-serve.sh` checks for uvicorn on `PATH` and for
`import fastapi`. If either is missing it prints the install line and
exits 127. If both are present it runs `mlflow models serve` with the
same arguments.

```bash
docs/poc/mlflow-models-serve.sh -m "runs:/$RUN_ID/model" -p 5001 --no-conda
```

Calling `mlflow models serve` directly still uses MLflow's own error.
The check runs only through this quickstart script. Activate the venv
in the shell that launches it. The uvicorn subprocess uses that venv
only when the parent shell has activated it.
