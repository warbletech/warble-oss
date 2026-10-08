# Iris quickstart: footprint and first-run time

**Status:** Recorded
**Date:** 2026-04-29
**Component:** Local MLflow train and serve (the Iris validation)
**Environment:** Linux laptop, 16 GB RAM, no GPU
**Companion:** [iris-validation.md](./iris-validation.md)

## What the wait is

The Iris set is 150 rows and 4 numeric features. On the 2026-04-29
validation, a random forest (`n_estimators=100`, `max_depth=5`,
`random_state=42`) reached accuracy 1.0 on an 80/20 split. Training was
the short part. Building the virtualenv was the long part.

## Measured on that run

| Item | Figure |
|------|--------|
| Python | 3.12.3 |
| Packages | MLflow 3.11.1, scikit-learn 1.8.0, pandas 2.3.3, plus uvicorn and fastapi for serving |
| `mlflow` + `scikit-learn` + `pandas` | ~190 MB, most of it pyarrow and numpy |
| Isolated venv, serving packages included | ~270 MB disk |
| Process memory while the model is served | ~200 MB RAM |
| First `pip install` of that set | more than 5 minutes |

The Iris validation setup table records the ~270 MB venv. The ~190 MB
package pull, the ~200 MB serving RAM, and the install time are from
the same hands-on run.

## Install that produces this footprint

From the repository root:

```bash
python3 -m venv venv && source venv/bin/activate
pip install -r docs/poc/requirements-iris.txt
```

That pin is mlflow, scikit-learn, pandas, uvicorn, and fastapi.
`pip install mlflow` leaves out uvicorn and fastapi. Why serving needs
both is in [mlflow-serving-deps.md](./mlflow-serving-deps.md). Activate
the venv in the shell that launches serve. The CLI starts uvicorn in a
subprocess, and that subprocess uses the venv only when the parent
shell has activated it.

Train, serve, and predict steps are in
[iris-validation.md](./iris-validation.md).

## Scope of this path

The quickstart installs the one set in `requirements-iris.txt`. This
repo does not ship a second, lighter requirements file for the demo,
and it does not ship an image that already contains these packages.
The figures on this page are the laptop path that the Iris validation
ran.

Cluster MLflow is a different install. `platform/mlflow/` runs a
tracking server with Postgres and Azure Blob artifacts. That chart is
not the laptop venv measured here.
