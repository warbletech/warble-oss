"""
Ray Tune hyperparameter optimization sweep with parallel trials.
Demonstrates KubeRay's headline feature: parallel HPO across cluster.
Each trial logged as a separate MLflow run.
"""
import os
import time
import ray
from ray import tune
from ray.tune.schedulers import ASHAScheduler
import mlflow
import xgboost as xgb
from sklearn.metrics import f1_score, roc_auc_score

from load_data import get_train_test

MLRUNS_PATH = os.path.abspath("./mlruns")
EXPERIMENT_NAME = "kuberay-adult-tune"


def train_one(config, train_df=None, test_df=None):
    """Single trial — invoked in parallel by Ray Tune."""
    mlflow.set_tracking_uri(f"file:{MLRUNS_PATH}")
    mlflow.set_experiment(EXPERIMENT_NAME)

    X_train = train_df.drop(columns=["income"])
    y_train = train_df["income"].values
    X_test = test_df.drop(columns=["income"])
    y_test = test_df["income"].values

    dtrain = xgb.DMatrix(X_train, label=y_train)
    dtest = xgb.DMatrix(X_test, label=y_test)

    params = {
        "tree_method": "hist",
        "objective": "binary:logistic",
        "eval_metric": "auc",
        "max_depth": int(config["max_depth"]),
        "learning_rate": config["learning_rate"],
        "subsample": config["subsample"],
        "colsample_bytree": config["colsample_bytree"],
        "min_child_weight": config["min_child_weight"],
    }

    with mlflow.start_run(nested=False):
        mlflow.log_params(params)
        mlflow.log_param("num_boost_round", 100)
        bst = xgb.train(params, dtrain, num_boost_round=100,
                        evals=[(dtest, "test")], verbose_eval=False)
        y_prob = bst.predict(dtest)
        y_pred = (y_prob > 0.5).astype(int)
        f1 = f1_score(y_test, y_pred)
        auc = roc_auc_score(y_test, y_prob)
        mlflow.log_metrics({"f1": f1, "roc_auc": auc})
        # Report to Ray Tune
        tune.report({"f1": f1, "roc_auc": auc})


def main():
    print("Loading dataset...")
    train_df, test_df = get_train_test()
    print(f"  Train: {train_df.shape}, Test: {test_df.shape}")

    if ray.is_initialized():
        ray.shutdown()
    ray.init(num_cpus=8, log_to_driver=False)
    print(f"\nRay cluster: {ray.cluster_resources()}")

    search_space = {
        "max_depth": tune.choice([3, 5, 7, 9]),
        "learning_rate": tune.loguniform(1e-3, 3e-1),
        "subsample": tune.uniform(0.6, 1.0),
        "colsample_bytree": tune.uniform(0.6, 1.0),
        "min_child_weight": tune.choice([1, 3, 5]),
    }

    scheduler = ASHAScheduler(
        metric="f1",
        mode="max",
        max_t=100,
        grace_period=10,
        reduction_factor=2,
    )

    print("\nStarting hyperparameter sweep — 12 trials, 4 concurrent...")
    t0 = time.time()
    tuner = tune.Tuner(
        tune.with_parameters(train_one, train_df=train_df, test_df=test_df),
        param_space=search_space,
        tune_config=tune.TuneConfig(
            num_samples=12,
            scheduler=scheduler,
            max_concurrent_trials=4,
        ),
        run_config=tune.RunConfig(
            name="adult_xgb_sweep",
            storage_path=os.path.abspath("./ray_results"),
            verbose=1,
        ),
    )
    results = tuner.fit()
    elapsed = time.time() - t0

    best = results.get_best_result(metric="f1", mode="max")
    print(f"\n{'='*55}")
    print(f"  HPO Sweep Complete in {elapsed:.1f}s")
    print(f"{'='*55}")
    print(f"  Total trials:   {len(results)}")
    print(f"  Best F1:        {best.metrics['f1']:.4f}")
    print(f"  Best ROC AUC:   {best.metrics['roc_auc']:.4f}")
    print(f"  Best params:    {best.config}")
    print(f"{'='*55}\n")

    # Save sweep summary
    summary_path = os.path.abspath("./sweep_summary.txt")
    with open(summary_path, "w") as f:
        f.write(f"trials={len(results)}\n")
        f.write(f"elapsed_sec={elapsed:.2f}\n")
        f.write(f"best_f1={best.metrics['f1']:.6f}\n")
        f.write(f"best_roc_auc={best.metrics['roc_auc']:.6f}\n")
        f.write(f"best_config={best.config}\n")
    print(f"Summary saved to {summary_path}")

    ray.shutdown()


if __name__ == "__main__":
    main()
