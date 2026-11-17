# MLflow models without pickle (skops)

MLflow's scikit-learn flavor saves models with **cloudpickle** by default. Loading a pickle runs any code the file contains, so a model that comes from someone else is a code-execution risk. That covers a registry pull, a tenant's model, or an artifact copied between clusters. The Iris validation ([iris-validation.md](./iris-validation.md)) hit MLflow's warning about this.

The quickstart now uses [skops](https://skops.readthedocs.io/) instead. skops stores the model as data and only rebuilds types on a trusted list. It never calls arbitrary code on load.

## What the quickstart does

| Step | File | Behaviour |
|------|------|-----------|
| Train and log | [`train_iris.py`](./train_iris.py) | `mlflow.sklearn.log_model(..., serialization_format="skops", skops_trusted_types=["sklearn.tree._tree.Tree"])` |
| Check before it crosses a trust boundary | `frakma-model-check <model-uri>` (from `frakma_quickstart`) | Exits 1 for pickle/cloudpickle flavors, `.pkl`/`.joblib` artifacts, custom pyfunc `python_model`s, or skops trusted types outside the allowlist |
| Serve | [`mlflow-models-serve.sh`](./mlflow-models-serve.sh), and `mlflow models serve` in the quickstart venv | Sets `MLFLOW_ALLOW_PICKLE_DESERIALIZATION=false` unless you set it, so a pickle sklearn model fails to load |

```bash
pip install -r docs/poc/requirements-iris.txt     # adds skops==0.16.0
export MLFLOW_TRACKING_URI=sqlite:///mlflow.db
python docs/poc/train_iris.py
RUN_ID=$(cat last_run_id.txt)
frakma-model-check "runs:/$RUN_ID/model"           # ok (no pickle)
docs/poc/mlflow-models-serve.sh -m "runs:/$RUN_ID/model" -p 5001 --env-manager local
```

Checked on 17 Nov 2026 with MLflow 3.11.1, scikit-learn 1.8.0 and skops 0.16.0. The skops model served `{"predictions": [0, 2, 1]}` for the three Iris rows in the validation. A cloudpickle model of the same kind failed `frakma-model-check` and failed to load under the serve script with MLflow's "Deserializing model using pickle is disallowed" error. It served again with `MLFLOW_ALLOW_PICKLE_DESERIALIZATION=true`.

## Trade-offs

- **Trusted types are explicit.** skops refuses types it does not know are safe. For tree models (`RandomForest*`, `DecisionTree*`, `ExtraTrees*`, `GradientBoosting*`), that includes `sklearn.tree._tree.Tree`. A crafted file can give that type out-of-range node indices. The result is a crash or an out-of-bounds read in `.predict()`, not code execution. We trust it for models we trained ourselves. MLflow writes the list into `MLmodel` and uses it at load time, so a model file can widen its own list. `frakma-model-check` therefore flags any type outside its allowlist. After reviewing a type, add it with `FRAKMA_SKOPS_TRUSTED_TYPES=a.B,c.D`.
- **scikit-learn only.** This covers the sklearn flavor. PyTorch, LangChain, DSPy and custom `pyfunc` models still use pickle-family formats. MLflow honours `MLFLOW_ALLOW_PICKLE_DESERIALIZATION=false` for several of them, but the safe save formats differ per flavor. `frakma-model-check` flags them so they get a review before promotion.
- **One more dependency.** `skops` is added to the model's `requirements.txt` and to the quickstart pin. The serving image must install it.
- **Same version on both sides.** skops files, like pickles, expect the same scikit-learn version at save and load time.
- **Old models.** Existing cloudpickle models still load if you set `MLFLOW_ALLOW_PICKLE_DESERIALIZATION=true`. Re-log them with skops when you can.

## Registry and cluster

On the golden path, `frakma-model-check` belongs in the step that registers or promotes a model version, for example an Airflow task before `transition-stage`. Its exit code can gate the promotion. Serving pods that load MLflow models should set `MLFLOW_ALLOW_PICKLE_DESERIALIZATION=false`. Neither is wired into the cluster charts yet. Both need a change to the deployed MLflow and serving setup, which this quickstart does not touch.
