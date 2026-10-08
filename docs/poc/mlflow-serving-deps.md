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

`docs/poc/frakma_quickstart` is installed by that requirements file. It
depends on uvicorn and fastapi, and it registers a startup hook. After
the install, `mlflow models serve` checks that the `uvicorn` executable
is on `PATH` and that `fastapi` imports. If either is missing it prints
the install line and exits 127. If both are present it serves as MLflow
does.

MLflow starts uvicorn by name. On the 2026-04-29 run that lookup missed
the venv `bin` directory unless the shell had run `source venv/bin/activate`.
The quickstart hook now puts the directory of the running interpreter
on `PATH` before that lookup. `venv/bin/mlflow models serve` finds
`venv/bin/uvicorn` without a second activate. If uvicorn is not
installed in that interpreter, the command still exits 127 and prints
the install line.

`docs/poc/mlflow-models-serve.sh` does the same PATH fix and check for a
shell that has not installed the quickstart package. With the
requirements file installed, call `mlflow models serve` directly.
