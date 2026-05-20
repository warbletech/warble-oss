# POC: KubeRay Functional Validation

**Status:** Successful
**Date:** 2026-05-01
**Component tested:** KubeRay / Ray (the "R" in FRAKMA)
**Predecessor POC:** [iris-validation.md](./iris-validation.md)
**Environment:** Local Linux laptop, 12 CPU cores, 16 GB RAM, no GPU

---

## Goal

Validate FRAKMA's **distributed compute layer** (Ray on Kubernetes — KubeRay) by exercising:

1. **Distributed model training** — multiple parallel actors training XGBoost on bootstrap samples (Ray-style bagging), with predictions ensembled.
2. **Hyperparameter optimization (HPO)** — Ray Tune running 12 parallel trials with the ASHA scheduler, automatically logging each trial as a separate MLflow run.

The Iris POC validated the *single-node* train/track/serve loop. This POC validates the *parallel/distributed* loop, which is KubeRay's core value proposition in production FRAKMA.

## Why This Dataset and Model

### Dataset: UCI Adult Income Census

Same dataset as Kaggle's **["Adult Income Dataset"](https://www.kaggle.com/datasets/wenruliu/adult-income-dataset)**, sourced from the UCI ML Repository (no Kaggle API authentication required for this POC).

- **Source:** https://archive.ics.uci.edu/ml/machine-learning-databases/adult/
- **Size:** 48,845 rows × 15 columns (32,562 train + 16,283 test)
- **Task:** Binary classification — predict whether income exceeds $50K/year
- **After preprocessing** (one-hot encoding, dropna): 30,162 train × 96 features, 15,060 test × 96 features
- **Class balance:** 24.9% positive (mild imbalance)

**Why this dataset:**
- Large enough that distributed training has meaningful runtime impact
- Tabular and CPU-friendly — no GPU needed
- Public, well-known, standard benchmark for tabular classification
- Class imbalance makes hyperparameter tuning genuinely useful

### Model: XGBoost (CPU-only build)

- `xgboost-cpu 3.2.0` (chosen over default `xgboost` to avoid pulling ~1 GB of unused NVIDIA CUDA libraries — see Cons below)
- Standard tabular classifier, native Python and Ray integration
- Rich hyperparameter space: `max_depth`, `learning_rate`, `subsample`, `colsample_bytree`, `min_child_weight`

## Setup

| Item | Value |
|------|-------|
| Python | 3.12.3 |
| Ray | 2.55.1 (`ray[default,tune]`) |
| XGBoost | 3.2.0 (`xgboost-cpu`) |
| MLflow | 3.11.1 (carried over from Iris POC) |
| Disk footprint added | ~600 MB |
| Compute | 8 Ray actors / CPUs (out of 12 available cores) |
| Cluster | Local Ray runtime (laptop) — same API as production KubeRay on K8s |

## Components Exercised

| Component | Role |
|-----------|------|
| **Ray Core** | `ray.remote` actors, distributed object store (`ray.put`/`ray.get`), zero-copy data sharing |
| **Ray Tune** | Hyperparameter sweep with `ASHAScheduler`, parallel trials, automatic early stopping |
| **MLflow Tracking** | Logged 12 HPO trials + 1 distributed bagging run as separate runs |
| **MLflow Artifact Store** | Best model artifacts retained per trial |

## Test 1 — Distributed Training (Ray-style Bagging)

### What we did

Trained 4 XGBoost models in parallel using `ray.remote(num_cpus=2)` actors, each on a bootstrap sample (sampling with replacement, different seeds). Predictions were averaged into an ensemble.

```python
@ray.remote(num_cpus=2)
def train_one_model(X, y, X_val, y_val, seed, params, n_rounds=100):
    # bootstrap sample, train xgboost, return predictions
```

This pattern mirrors how production KubeRay distributes work across worker pods on Kubernetes — same API, just running on local CPUs instead of remote nodes.

### Results

| Metric | Value |
|--------|-------|
| Distributed training time (4 actors × 100 rounds) | 4.87 s |
| Sequential baseline (1 model × 100 rounds) | 1.30 s |
| Effective speedup (4 models in parallel vs 4 sequential) | 1.07× |
| Ensemble accuracy | 0.8691 |
| Ensemble F1 | 0.7078 |
| Ensemble ROC AUC | 0.9256 |
| Ensemble precision | 0.7835 |
| Ensemble recall | 0.6454 |
| MLflow run ID | `244fb6ac5088427c8cfb2892f2580933` |

The 1.07× speedup vs running 4 models sequentially is real but modest — Ray's actor startup overhead is non-trivial at this dataset scale. On a Kubernetes cluster with multiple worker nodes, larger datasets, or longer training rounds, the speedup would be more pronounced.

## Test 2 — Hyperparameter Sweep (Ray Tune + ASHA)

### What we did

Ran **12 trials** across the search space below, with **4 concurrent trials**, ASHA early stopping, and MLflow logging from inside each trial:

```python
search_space = {
    "max_depth":         tune.choice([3, 5, 7, 9]),
    "learning_rate":     tune.loguniform(1e-3, 3e-1),
    "subsample":         tune.uniform(0.6, 1.0),
    "colsample_bytree":  tune.uniform(0.6, 1.0),
    "min_child_weight":  tune.choice([1, 3, 5]),
}
```

### Results

| Metric | Value |
|--------|-------|
| Total trials run | 12 (all `TERMINATED` cleanly, 0 failures) |
| Total wall time | 28.1 s |
| Concurrency | 4 trials in parallel |
| Best F1 | 0.7140 |
| Best ROC AUC | 0.9246 |
| Best `max_depth` | 5 |
| Best `learning_rate` | 0.180 |
| Best `subsample` | 0.685 |
| Best `colsample_bytree` | 0.774 |
| Best `min_child_weight` | 5 |
| MLflow runs created | 12 (one per trial) |

The HPO sweep correctly identified that **moderate `learning_rate` (~0.18) with `max_depth=5`** outperforms both very small and very large values — exactly the kind of insight that single-shot manual training would miss.

### Trial spread (selected)

| Trial | max_depth | learning_rate | F1 | ROC AUC |
|-------|-----------|---------------|------|---------|
| 0 | 9 | 0.0024 | 0.000 | 0.914 |
| 1 (best) | 5 | 0.180 | 0.714 | 0.925 |
| 4 | 9 | 0.076 | 0.713 | 0.927 |
| 6 | 7 | 0.0050 | 0.312 | 0.912 |

Trials with `learning_rate < 0.01` failed to converge in 100 rounds (F1 = 0), which the sweep correctly down-ranked.

## Mapping to Production FRAKMA

| Local POC | Production FRAKMA |
|-----------|-------------------|
| Local Ray runtime (laptop CPUs) | KubeRay-managed `RayCluster` (head + worker pods on K8s) |
| `@ray.remote` actor on a CPU | `@ray.remote` actor on a worker pod |
| `ray.init(num_cpus=8)` | `ray.init(address="auto")` connecting to the cluster |
| Local MLflow file backend | MLflow server with Azure Blob / S3 backend |
| `tune.Tuner.fit()` from CLI | Ray Job submitted via `RayJob` CRD or Airflow operator |
| Manual run | Argo CD-managed `RayCluster` lifecycle |

The Ray API is identical between local and Kubernetes. **Code does not change** between POC and production — only the cluster connection method.

## Pros Observed

1. **Trivial parallelization.** Decorating a Python function with `@ray.remote` is the entire change required to make it a distributed task. No multiprocessing boilerplate, no network code.
2. **Zero-copy data sharing via the object store.** `ray.put(X_train)` once, share the reference across all 4 actors. No re-serialization of the dataset per actor.
3. **Ray Tune integration is one-screen of code.** Defining the search space, scheduler, and concurrency took ~15 lines.
4. **MLflow logging from inside trials Just Works.** Each parallel trial logged its own MLflow run without contention or race conditions.
5. **ASHA scheduler is built-in.** Adaptive early-stopping comes for free — bad trials don't waste compute.
6. **All 12 trials terminated cleanly** with 0 failures, on the first run.
7. **The Ray dashboard** (port 8265) gave a real-time view of cluster utilization with no setup.

## Cons Observed

### Hit during this POC

1. **Default `xgboost` install pulls ~1 GB of NVIDIA CUDA libraries** even on CPU-only systems. Initial install ran for 35+ minutes on a modest connection before being killed and replaced with `xgboost-cpu`. The `xgboost-cpu` variant works identically for CPU-only use cases but is not the default and is not surfaced in the Ray docs.

2. **Speedup at small dataset scale is modest** (1.07× for 4 parallel actors). Ray's actor startup and serialization overhead dominate at this dataset size. For a 30K-row dataset, single-threaded XGBoost is competitive.

3. **`xgboost_ray` integration package** (the official Ray + XGBoost distributed boosting library) was *not* used in this POC — installation pulls the same CUDA chain. The plain `ray.remote` + bagging pattern was used instead, which works but is not the canonical "Ray Train + XGBoost" path.

4. **MLflow filesystem backend deprecation warning** carries over from the Iris POC — the same recommendation applies (move to SQLite or Postgres).

5. **Ray accelerator-env-var deprecation warning** appears on init — harmless but noisy for new users.

### Anticipated for production K8s migration

6. **Ray container images are heavy** — official `rayproject/ray` images are ~3 GB. First-time pulls on a kind cluster will be slow.
7. **Ray + Python + xgboost version compatibility is narrow.** A Python or wheel mismatch silently breaks worker pods.
8. **Ray dashboard has no auth by default.** Must not be exposed via Ingress without an auth proxy.
9. **Object store memory pressure** — at production scale, large datasets in `ray.put()` can OOM workers if `object_store_memory` isn't sized correctly.

## Reproduction

Artifacts live in `~/warble-test/kuberay-poc/`:
- `data/adult.data`, `data/adult.test` — UCI Adult dataset (~5.8 MB)
- `load_data.py` — preprocessing
- `train_distributed.py` — Ray distributed bagging script
- `tune_hpo.py` — Ray Tune sweep script
- `mlruns/` — MLflow tracking + artifacts
- `ray_results/adult_xgb_sweep/` — Ray Tune trial logs
- `sweep_summary.txt` — HPO summary

Steps to reproduce on a fresh Linux machine:

> ⚠️ **Install `xgboost-cpu`, not `xgboost`.** On a CPU-only machine the
> default `xgboost` wheel pulls ~1 GB of unused NVIDIA CUDA libraries as
> transitive dependencies (`nvidia-nccl-cu12`, `nvidia-cublas-cu12`,
> `nvidia-cudnn-cu12`, …) — a 35+ minute install on a modest connection.
> `xgboost-cpu` is a separate PyPI distribution that ships no CUDA deps and
> behaves identically for CPU-only use; the install drops to ~3 minutes. The
> `pip install` line below already uses it — do not substitute plain
> `xgboost`. Verify a clean environment with `pip list | grep nvidia`
> returning empty.

```bash
mkdir -p ~/warble-test/kuberay-poc/data && cd ~/warble-test/kuberay-poc
# Reuse venv from Iris POC, or create new
python3 -m venv ../venv && source ../venv/bin/activate
# xgboost-cpu (NOT xgboost) — avoids ~1 GB of unused NVIDIA CUDA wheels
pip install "ray[default,tune]" xgboost-cpu mlflow scikit-learn pandas

# Download dataset
cd data
curl -O https://archive.ics.uci.edu/ml/machine-learning-databases/adult/adult.data
curl -O https://archive.ics.uci.edu/ml/machine-learning-databases/adult/adult.test
cd ..

# Run distributed training
python train_distributed.py

# Run HPO sweep
python tune_hpo.py

# Inspect runs
mlflow ui --port 5000  # then browse http://localhost:5000
```

## Verdict

KubeRay's value proposition — **distributed training + parallel HPO with minimal code change** — was validated end-to-end. Both Ray Core and Ray Tune integrated cleanly with MLflow, trials ran reliably, and the same code is portable to a Kubernetes-deployed Ray cluster without modification.

The two material concerns from this POC are:

- **Default install pulls unnecessary CUDA dependencies** — production manifests should pin `xgboost-cpu` (or equivalent) for CPU-only worker pools. *Addressed:* `platform/kuberay/raycluster.yaml` now ships a default `cpu-workers` pool on the non-GPU `rayproject/ray-ml` image, confining the CUDA stack to `gpu-workers`.
- **Speedup is dataset-size-dependent** — Ray's overhead is real at small scales; benefit shows up at large datasets, long training runs, or wide HPO sweeps.

For FRAKMA's expected use cases (large training jobs, broad hyperparameter sweeps, distributed serving), KubeRay is appropriate and the integration is solid.

## References

- Predecessor POC: [iris-validation.md](./iris-validation.md)
- Roadmap: [next-steps-anomaly-qa.md](./next-steps-anomaly-qa.md)
- POC Plan (this POC): saved at `~/warble-test/POC_PLAN_KUBERAY.md`
- Ray docs: https://docs.ray.io/en/latest/
- KubeRay: https://docs.ray.io/en/latest/cluster/kubernetes/index.html
- Ray Tune: https://docs.ray.io/en/latest/tune/index.html
- ASHA scheduler: https://docs.ray.io/en/latest/tune/api/schedulers.html
- UCI Adult dataset: https://archive.ics.uci.edu/dataset/2/adult
- Kaggle Adult Income mirror: https://www.kaggle.com/datasets/wenruliu/adult-income-dataset
- xgboost-cpu wheel: https://pypi.org/project/xgboost-cpu/
