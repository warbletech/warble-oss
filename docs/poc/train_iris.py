"""Train the Iris quickstart model and log it to MLflow in skops format.

MLflow's sklearn flavor saves with cloudpickle by default. Loading a
pickle runs arbitrary code, so a model file from another person or
registry is a code-execution risk. skops stores the model as data and
refuses to load types that are not on its trusted list.

Usage (from the activated quickstart venv):

    python docs/poc/train_iris.py            # writes last_run_id.txt
    frakma-model-check "runs:/$(cat last_run_id.txt)/model"

See docs/poc/mlflow-skops.md for the trade-offs.
"""

import mlflow
import mlflow.sklearn
from mlflow.models import infer_signature
from sklearn.datasets import load_iris
from sklearn.ensemble import RandomForestClassifier
from sklearn.metrics import accuracy_score
from sklearn.model_selection import train_test_split

PARAMS = {"n_estimators": 100, "max_depth": 5, "random_state": 42}

# skops does not trust the tree node storage of tree ensembles by default:
# a crafted file could make .predict() read out of bounds. We trained this
# model ourselves, so we trust that one type. It is written into MLmodel and
# used at load time; frakma-model-check flags any type outside its allowlist.
SKOPS_TRUSTED_TYPES = ["sklearn.tree._tree.Tree"]


def main():
    X, y = load_iris(return_X_y=True, as_frame=True)
    X_train, X_test, y_train, y_test = train_test_split(
        X, y, test_size=0.2, random_state=42
    )

    mlflow.set_experiment("iris-quickstart")
    with mlflow.start_run() as run:
        model = RandomForestClassifier(**PARAMS).fit(X_train, y_train)
        accuracy = accuracy_score(y_test, model.predict(X_test))
        mlflow.log_params(PARAMS)
        mlflow.log_metric("accuracy", accuracy)
        mlflow.sklearn.log_model(
            model,
            name="model",
            serialization_format=mlflow.sklearn.SERIALIZATION_FORMAT_SKOPS,
            skops_trusted_types=SKOPS_TRUSTED_TYPES,
            signature=infer_signature(X_train, model.predict(X_train)),
            input_example=X_train.head(3),
        )
        print(f"run_id={run.info.run_id} accuracy={accuracy:.3f}")

    with open("last_run_id.txt", "w", encoding="utf-8") as handle:
        handle.write(run.info.run_id + "\n")


if __name__ == "__main__":
    main()
