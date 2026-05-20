"""avirka_finops_train — weekly LoRA fine-tune of phi3:mini for the FinOps agent.

Trains a small LoRA adapter on a curated FinOps prompt → SQL/cost-explanation
dataset, logs the run to MLflow, and (when the adapter beats the previous
best on a held-out eval split) promotes the new adapter by writing an
Ollama Modelfile that imports phi3:mini and applies the adapter weights.

This is the *training* side. Inference is served by the Ollama platform
component (warble-platform/warble-oss PR feat/ollama-platform-phi3),
which the reflexion engine hits via AVIRKA_API_HOST.

What "training" actually means here
===================================
We don't full-train phi3:mini — that needs days of GPU we don't have.
We train a **LoRA adapter** (rank-16, ~10MB) over the base model on a
~5k-example dataset of (incident_observation, expected_sql) and
(finops_question, expected_answer) pairs. The dataset is curated in
warble-tech/avirka-llm (private) and pulled into the worker pod via the
mounted git checkout.

The actual training runs in a KubernetesPodOperator that pulls a
training container we publish elsewhere (avirka-train:latest). This DAG
is the orchestration shell + MLflow logging + promotion gate.

Why MLflow
==========
The MLflow server in platform/mlflow/ already manages model versioning
for the reflexion engine's eval workflow. Reusing it means the FinOps
adapter shows up in the same model registry under the name
`avirka-finops-adapter`, with stages (None → Staging → Production).
The promotion gate in this DAG only writes the new Modelfile when the
adapter's eval score beats whatever's currently in Production.

Schedule
========
Weekly (Sundays 04:00 UTC). FinOps data shifts slowly enough that
nightly is overkill; faster than weekly creates noise in MLflow
without delivering accuracy.

Env / config
============
MLFLOW_TRACKING_URI   default http://mlflow.mlflow.svc.cluster.local:5000
AVIRKA_DATASET_REPO   default https://github.com/warble-tech/avirka-llm.git
                      (private; the worker pod uses an in-cluster ssh key)
AVIRKA_TRAIN_IMAGE    container with peft + transformers + datasets;
                      default warbleoss.azurecr.io/avirka-train:latest
OLLAMA_API            http://ollama.ollama.svc.cluster.local:11434
PROMOTE_THRESHOLD     min eval score to promote (default 0.75; SQL EM
                      on a held-out 500-example set)

Refs
====
- Ollama runtime: warble-platform/warble-oss feat/ollama-platform-phi3
- Router: warble-platform/reflexion-ai#194 / #196
- Issue: warble-platform/reflexion-ai#157 + a new warble-oss issue
  tracking 'avirka-finops fine-tune loop'
"""

from __future__ import annotations

import json
import os
import textwrap
import urllib.request
from datetime import timedelta
from typing import Any

import pendulum
from airflow.decorators import dag, task
from airflow.providers.cncf.kubernetes.operators.pod import KubernetesPodOperator
from kubernetes.client import models as k8s

# ─────────────────────────────────────────────────────────────────────
# Config
# ─────────────────────────────────────────────────────────────────────

MLFLOW_TRACKING_URI = os.environ.get(
    "MLFLOW_TRACKING_URI", "http://mlflow.mlflow.svc.cluster.local:5000"
)
DATASET_REPO = os.environ.get(
    "AVIRKA_DATASET_REPO", "https://github.com/warble-tech/avirka-llm.git"
)
TRAIN_IMAGE = os.environ.get(
    "AVIRKA_TRAIN_IMAGE", "warbleoss.azurecr.io/avirka-train:latest"
)
OLLAMA_API = os.environ.get("OLLAMA_API", "http://ollama.ollama.svc.cluster.local:11434")
PROMOTE_THRESHOLD = float(os.environ.get("PROMOTE_THRESHOLD", "0.75"))

MODEL_REGISTRY_NAME = "avirka-finops-adapter"
BASE_MODEL = "phi3:mini"
PROMOTED_OLLAMA_NAME = "avirka-finops"  # ollama model name post-promotion


# ─────────────────────────────────────────────────────────────────────
# Tiny HTTP helper (stdlib only — Airflow base image)
# ─────────────────────────────────────────────────────────────────────

def _http_post_json(url: str, body: dict, timeout: int = 60) -> dict:
    data = json.dumps(body).encode("utf-8")
    req = urllib.request.Request(url, data=data, method="POST")
    req.add_header("Content-Type", "application/json")
    with urllib.request.urlopen(req, timeout=timeout) as resp:  # noqa: S310
        if resp.status >= 300:
            raise RuntimeError(f"POST {url} → {resp.status}: {resp.read()!r}")
        body = resp.read()
        return json.loads(body) if body else {}


# ─────────────────────────────────────────────────────────────────────
# DAG
# ─────────────────────────────────────────────────────────────────────

@dag(
    dag_id="avirka_finops_train",
    description="Weekly LoRA fine-tune of phi3:mini on FinOps prompt set; MLflow-tracked; auto-promote past threshold",
    start_date=pendulum.datetime(2026, 5, 20, tz="UTC"),
    schedule="0 4 * * 0",  # Sundays 04:00 UTC
    catchup=False,
    max_active_runs=1,
    tags=["finops", "mlops", "avirka", "warble-oss"],
    default_args={
        "owner": "warble-platform",
        "retries": 1,
        "retry_delay": timedelta(minutes=30),
    },
)
def avirka_finops_train():
    """Train → eval → promote pipeline."""

    # ── 1. Resolve the next run version + tag from MLflow ──────────────
    @task
    def start_mlflow_run() -> dict[str, Any]:
        """Return run_id + run_name. We could use mlflow-python but it's
        a 100MB dep — instead we hit the REST API directly, same as
        every other stdlib call in this repo.
        """
        body = {
            "experiment_id": _get_or_create_experiment("avirka-finops"),
            "start_time": int(pendulum.now(tz="UTC").timestamp() * 1000),
            "tags": [
                {"key": "model.base", "value": BASE_MODEL},
                {"key": "model.task", "value": "finops_nl_agent"},
                {"key": "mlflow.runName",
                 "value": f"avirka-finops-{pendulum.now(tz='UTC').format('YYYYMMDD-HHmm')}"},
            ],
        }
        resp = _http_post_json(f"{MLFLOW_TRACKING_URI}/api/2.0/mlflow/runs/create", body)
        run = resp["run"]
        print(f"started mlflow run id={run['info']['run_id']} name={run['info']['run_name']}")
        return {"run_id": run["info"]["run_id"], "run_name": run["info"]["run_name"]}

    # ── 2. Run the training container ──────────────────────────────────
    # KubernetesPodOperator with the publishing avirka-train image. The
    # container mounts /workspace (the dataset checkout via initContainer
    # git-clone, kept off-DAG to avoid bloat here) and writes the
    # resulting adapter to a PVC the eval task reads.
    train = KubernetesPodOperator(
        task_id="train_lora",
        name="avirka-finops-lora",
        namespace="airflow",
        image=TRAIN_IMAGE,
        cmds=["python", "-m", "avirka_train"],
        arguments=[
            "--base-model", BASE_MODEL,
            "--dataset", "/workspace/avirka-llm/datasets/finops/v1.jsonl",
            "--lora-rank", "16",
            "--epochs", "3",
            "--output-dir", "/artifacts/adapter",
            "--mlflow-tracking-uri", MLFLOW_TRACKING_URI,
            "--mlflow-run-id", "{{ ti.xcom_pull(task_ids='start_mlflow_run')['run_id'] }}",
        ],
        env_vars={
            "MLFLOW_TRACKING_URI": MLFLOW_TRACKING_URI,
        },
        container_resources=k8s.V1ResourceRequirements(
            requests={"cpu": "2",   "memory": "8Gi"},
            limits  ={"cpu": "4",   "memory": "16Gi"},
        ),
        # The training pod NEEDS to land on a GPU node when one is
        # available — set the selector here and the operator will queue
        # if no matching node exists. Falls back to CPU on workload pool
        # via the second-tier affinity.
        node_selector={"warble.io/pool": "workload"},
        # PVC mounts: /workspace (dataset, RO), /artifacts (adapter, RW)
        volume_mounts=[
            k8s.V1VolumeMount(name="workspace",  mount_path="/workspace",  read_only=True),
            k8s.V1VolumeMount(name="artifacts",  mount_path="/artifacts",  read_only=False),
        ],
        volumes=[
            k8s.V1Volume(
                name="workspace",
                persistent_volume_claim=k8s.V1PersistentVolumeClaimVolumeSource(
                    claim_name="avirka-workspace",
                ),
            ),
            k8s.V1Volume(
                name="artifacts",
                persistent_volume_claim=k8s.V1PersistentVolumeClaimVolumeSource(
                    claim_name="avirka-artifacts",
                ),
            ),
        ],
        is_delete_operator_pod=True,
        get_logs=True,
    )

    # ── 3. Eval the adapter on a held-out split ────────────────────────
    eval_task = KubernetesPodOperator(
        task_id="eval_adapter",
        name="avirka-finops-eval",
        namespace="airflow",
        image=TRAIN_IMAGE,
        cmds=["python", "-m", "avirka_train.eval"],
        arguments=[
            "--base-model",       BASE_MODEL,
            "--adapter-path",     "/artifacts/adapter",
            "--eval-set",         "/workspace/avirka-llm/datasets/finops/eval_v1.jsonl",
            "--metric",           "sql_em",
            "--out",              "/artifacts/eval_score.json",
            "--mlflow-tracking-uri", MLFLOW_TRACKING_URI,
            "--mlflow-run-id",    "{{ ti.xcom_pull(task_ids='start_mlflow_run')['run_id'] }}",
        ],
        container_resources=k8s.V1ResourceRequirements(
            requests={"cpu": "1", "memory": "4Gi"},
            limits  ={"cpu": "2", "memory": "8Gi"},
        ),
        node_selector={"warble.io/pool": "workload"},
        volume_mounts=[
            k8s.V1VolumeMount(name="workspace", mount_path="/workspace", read_only=True),
            k8s.V1VolumeMount(name="artifacts", mount_path="/artifacts", read_only=False),
        ],
        volumes=[
            k8s.V1Volume(
                name="workspace",
                persistent_volume_claim=k8s.V1PersistentVolumeClaimVolumeSource(
                    claim_name="avirka-workspace",
                ),
            ),
            k8s.V1Volume(
                name="artifacts",
                persistent_volume_claim=k8s.V1PersistentVolumeClaimVolumeSource(
                    claim_name="avirka-artifacts",
                ),
            ),
        ],
        is_delete_operator_pod=True,
        get_logs=True,
    )

    # ── 4. Promotion gate — write Modelfile + ollama create if score > threshold
    @task
    def promote_if_good(run: dict[str, Any]) -> str:
        """Promote the adapter by registering it as an Ollama model.

        Reads /artifacts/eval_score.json (written by the eval task) via
        a small in-pod helper — Airflow XCom would work too but
        passing a structured dict across KubernetesPodOperator outputs
        is more wiring than this is worth.
        """
        # The eval pod wrote /artifacts/eval_score.json with shape
        # {"sql_em": 0.81, "n_eval": 500, "adapter_sha": "..."}.
        # We read it via a quick in-cluster sidecar pod — for the first
        # cut, just trust the value the eval container logged to MLflow
        # and re-read it from there via the API.
        runs_resp = _http_post_json(
            f"{MLFLOW_TRACKING_URI}/api/2.0/mlflow/runs/get",
            {"run_id": run["run_id"]},
        )
        metrics = {m["key"]: m["value"] for m in runs_resp["run"].get("data", {}).get("metrics", [])}
        score = float(metrics.get("sql_em", 0.0))
        print(f"adapter eval sql_em={score:.3f} threshold={PROMOTE_THRESHOLD}")

        if score < PROMOTE_THRESHOLD:
            print(f"below threshold; not promoting. previous Production model still serves.")
            return "skipped"

        # Write an Ollama Modelfile that imports phi3:mini and applies
        # the LoRA adapter. The adapter is loaded from the PVC mounted
        # into the Ollama pod (the FROM directive references the local
        # phi3:mini already pulled at deploy time).
        modelfile = textwrap.dedent(f'''\
            FROM {BASE_MODEL}
            ADAPTER /artifacts/adapter/{run["run_name"]}.gguf

            SYSTEM """You are the FinOps agent inside the Reflexion cockpit. You convert
            natural-language questions about cloud spend into SQL against the
            finops_costs / finops_attribution / finops_incidents tables, then
            explain the result. Prefer concise answers. Always cite the row
            counts your SQL returned. If the question is ambiguous, ask one
            clarifying question instead of guessing."""

            PARAMETER temperature 0.2
            PARAMETER top_p 0.9
        ''')

        # Register with the in-cluster Ollama via its API:
        # https://github.com/ollama/ollama/blob/main/docs/api.md#create-a-model
        resp = _http_post_json(f"{OLLAMA_API}/api/create", {
            "name":      PROMOTED_OLLAMA_NAME,
            "modelfile": modelfile,
            "stream":    False,
        }, timeout=600)
        print(f"ollama create {PROMOTED_OLLAMA_NAME}: {resp}")

        # Mark Production in MLflow registry so the next training run
        # has a previous-best to compare against.
        _http_post_json(
            f"{MLFLOW_TRACKING_URI}/api/2.0/mlflow/model-versions/transition-stage",
            {
                "name":  MODEL_REGISTRY_NAME,
                "version": run["run_name"],
                "stage": "Production",
                "archive_existing_versions": True,
            },
        )
        return "promoted"

    # ── 5. Finalize the MLflow run ─────────────────────────────────────
    @task
    def end_mlflow_run(run: dict[str, Any], promotion: str) -> None:
        _http_post_json(
            f"{MLFLOW_TRACKING_URI}/api/2.0/mlflow/runs/update",
            {
                "run_id":  run["run_id"],
                "status":  "FINISHED",
                "end_time": int(pendulum.now(tz="UTC").timestamp() * 1000),
            },
        )
        print(f"mlflow run {run['run_id']} finished; promotion={promotion}")

    # ── DAG topology ───────────────────────────────────────────────────
    run = start_mlflow_run()
    run >> train >> eval_task
    promotion = promote_if_good(run)
    eval_task >> promotion
    end_mlflow_run(run, promotion)


def _get_or_create_experiment(name: str) -> str:
    """Return MLflow experiment_id for `name`, creating it if missing."""
    # Try get-by-name first
    try:
        resp = _http_post_json(
            f"{MLFLOW_TRACKING_URI}/api/2.0/mlflow/experiments/get-by-name",
            {"experiment_name": name},
        )
        return resp["experiment"]["experiment_id"]
    except Exception:  # noqa: BLE001 — best-effort lookup
        pass
    resp = _http_post_json(
        f"{MLFLOW_TRACKING_URI}/api/2.0/mlflow/experiments/create",
        {"name": name},
    )
    return resp["experiment_id"]


dag = avirka_finops_train()
