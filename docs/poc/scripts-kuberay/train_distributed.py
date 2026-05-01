"""
Distributed XGBoost training using Ray.
Demonstrates KubeRay's value: parallel training of an ensemble of XGBoost
models on bootstrap samples (Ray-style distributed bagging), then averaging
predictions. Each ray.remote actor runs on a separate process — exactly
what KubeRay does across worker pods on Kubernetes.
"""
import time
import numpy as np
import ray
import mlflow
import mlflow.sklearn
import xgboost as xgb
from sklearn.metrics import accuracy_score, f1_score, roc_auc_score, precision_score, recall_score

from load_data import get_train_test


@ray.remote(num_cpus=2)
def train_one_model(X, y, X_val, y_val, seed: int, params: dict, n_rounds: int = 100):
    """Train a single XGBoost model on a bootstrap sample. Runs on a Ray worker."""
    rng = np.random.default_rng(seed)
    n = len(X)
    idx = rng.integers(0, n, size=n)  # bootstrap sample
    X_boot = X.iloc[idx]
    y_boot = y[idx]

    dtrain = xgb.DMatrix(X_boot, label=y_boot)
    dval = xgb.DMatrix(X_val, label=y_val)
    bst = xgb.train(
        params, dtrain, num_boost_round=n_rounds,
        evals=[(dval, "val")], verbose_eval=False,
    )
    val_pred = bst.predict(dval)
    return {"seed": seed, "model": bst.save_raw(), "val_pred": val_pred}


def main():
    mlflow.set_tracking_uri("file:./mlruns")
    mlflow.set_experiment("kuberay-adult-distributed")

    print("Loading dataset...")
    train_df, test_df = get_train_test()
    print(f"  Train: {train_df.shape}, positives: {train_df['income'].mean():.3f}")
    print(f"  Test:  {test_df.shape}")

    X_train = train_df.drop(columns=["income"])
    y_train = train_df["income"].values
    X_test = test_df.drop(columns=["income"])
    y_test = test_df["income"].values

    print("\nStarting Ray cluster (local, 8 CPUs)...")
    if ray.is_initialized():
        ray.shutdown()
    ray.init(num_cpus=8, log_to_driver=False)
    print(f"  Ray cluster: {ray.cluster_resources()}")

    params = {
        "tree_method": "hist",
        "objective": "binary:logistic",
        "eval_metric": "auc",
        "max_depth": 6,
        "learning_rate": 0.1,
        "subsample": 0.8,
        "colsample_bytree": 0.8,
        "nthread": 1,  # let Ray do the parallelism, not xgboost
    }

    NUM_ACTORS = 4
    N_ROUNDS = 100

    with mlflow.start_run(run_name="ray-distributed-bagging") as run:
        mlflow.log_params({**params, "num_actors": NUM_ACTORS, "n_rounds": N_ROUNDS,
                           "training_mode": "ray_distributed_bagging"})

        # ---- Distributed: 4 actors training in parallel ----
        print(f"\nDistributed training: {NUM_ACTORS} parallel Ray actors...")
        # Put data once in object store, share across actors (zero-copy)
        X_ref = ray.put(X_train)
        y_ref = ray.put(y_train)
        Xv_ref = ray.put(X_test)
        yv_ref = ray.put(y_test)

        t0 = time.time()
        futures = [
            train_one_model.remote(X_ref, y_ref, Xv_ref, yv_ref,
                                   seed=42 + i, params=params, n_rounds=N_ROUNDS)
            for i in range(NUM_ACTORS)
        ]
        results = ray.get(futures)
        elapsed_distributed = time.time() - t0
        print(f"  {NUM_ACTORS} actors finished in {elapsed_distributed:.2f}s")

        # ---- Ensemble predictions (mean) ----
        ensemble_prob = np.mean([r["val_pred"] for r in results], axis=0)
        ensemble_pred = (ensemble_prob > 0.5).astype(int)

        # ---- Metrics ----
        metrics = {
            "accuracy": accuracy_score(y_test, ensemble_pred),
            "f1": f1_score(y_test, ensemble_pred),
            "roc_auc": roc_auc_score(y_test, ensemble_prob),
            "precision": precision_score(y_test, ensemble_pred),
            "recall": recall_score(y_test, ensemble_pred),
            "training_time_sec": elapsed_distributed,
            "num_actors": NUM_ACTORS,
        }
        mlflow.log_metrics(metrics)

        # ---- Sequential baseline for comparison ----
        print("\nSequential baseline (1 model, single thread)...")
        t0 = time.time()
        dtrain = xgb.DMatrix(X_train, label=y_train)
        dtest = xgb.DMatrix(X_test, label=y_test)
        baseline = xgb.train(params, dtrain, num_boost_round=N_ROUNDS,
                             evals=[(dtest, "val")], verbose_eval=False)
        baseline_prob = baseline.predict(dtest)
        elapsed_baseline = time.time() - t0

        speedup = (elapsed_baseline * NUM_ACTORS) / elapsed_distributed
        mlflow.log_metric("baseline_time_sec", elapsed_baseline)
        mlflow.log_metric("speedup_vs_sequential", speedup)

        print(f"\n{'='*55}")
        print(f"  Ray Distributed Training Complete")
        print(f"{'='*55}")
        for k, v in metrics.items():
            if isinstance(v, float):
                print(f"  {k:25s} = {v:.4f}")
            else:
                print(f"  {k:25s} = {v}")
        print(f"  baseline_time_sec        = {elapsed_baseline:.2f}")
        print(f"  speedup_vs_sequential    = {speedup:.2f}x")
        print(f"  Run ID:                    {run.info.run_id}")
        print(f"{'='*55}\n")

    ray.shutdown()


if __name__ == "__main__":
    main()
