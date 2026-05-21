"""finops_ingest — every 3h, pull cost data into the FinOps cockpit.

For each Prometheus data source registered in the Reflexion cockpit, the
DAG scrapes a small set of cost-relevant rate queries (container CPU
seconds, container memory bytes, network egress bytes) and converts
them to USD using a published price table. It also pulls a fake GCP
BigQuery cost feed so demos and dashboard development have realistic
numbers even before the real GCP Billing Export pipeline is wired.

Everything is POSTed to the cockpit's batch ingest endpoint
(`POST /api/finops/ingest`) — the cockpit owns dedup + tenant stamping.

Refs:
  - Issue: warble-platform/reflexion-ai#62 (incident cost enrichment),
    warble-platform/reflexion-ai#157 (FinOps cost ingest)
  - Cockpit handler: cmd/engine/finops_http.go::ingest
  - Storage table: migrations/008_finops.sql::finops_costs
  - Demo seed (BQ-shaped sample rows): migrations/018_finops_seed_demo.sql

Why 3h, not daily: Prometheus retention is short and the cockpit's
anomaly-detection (FIN-014) wants intra-day deltas. Daily granularity
loses the "spike at lunch" signal we use in demos. The fake BQ feed
echoes the same cadence so the two streams line up in the UI.

Why one DAG instead of two: the user-facing artifact is "FinOps cost
data is fresh." Splitting across DAGs makes "is it fresh" harder to
read in the Airflow UI without delivering separate value.
"""

from __future__ import annotations

import json
import os
import random
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone

import pendulum
from airflow.decorators import dag, task

# Cockpit base URL (in-cluster). Override per-env via Airflow Variable
# `cockpit_base_url` once Variables are wired into our Airflow.
COCKPIT_BASE_URL = os.environ.get(
    "COCKPIT_BASE_URL", "http://warblecloud-engine.warble-system.svc.cluster.local:8080"
)

# Service-account bearer for cockpit auth. When unset, the DAG runs in
# the cockpit's "default tenant" mode (cockpit_http_auth.go falls back
# to a static tenant when no Authorization header arrives) — fine for
# dev / demo clusters, NOT fine in multi-tenant prod.
COCKPIT_TOKEN = os.environ.get("COCKPIT_INGEST_TOKEN", "")

# Whether to emit the fake GCP BigQuery feed alongside the real
# Prometheus pull. Default True for demo / dev clusters; set
# `FINOPS_INCLUDE_FAKE_BQ=false` once a real GCP Billing Export
# pipeline lands.
INCLUDE_FAKE_BQ = os.environ.get("FINOPS_INCLUDE_FAKE_BQ", "true").lower() == "true"


# ─────────────────────────────────────────────────────────────────────
# Tiny HTTP helpers (no httpx / requests dep — Airflow's base image is
# stdlib-only by default; pulling extra deps means a custom image).
# ─────────────────────────────────────────────────────────────────────

def _http_get_json(url: str, token: str | None = None, timeout: int = 30):
    req = urllib.request.Request(url, method="GET")
    if token:
        req.add_header("Authorization", f"Bearer {token}")
    with urllib.request.urlopen(req, timeout=timeout) as resp:  # noqa: S310
        return json.loads(resp.read())


def _http_post_json(url: str, body: dict, token: str | None = None, timeout: int = 60):
    data = json.dumps(body).encode("utf-8")
    req = urllib.request.Request(url, data=data, method="POST")
    req.add_header("Content-Type", "application/json")
    if token:
        req.add_header("Authorization", f"Bearer {token}")
    with urllib.request.urlopen(req, timeout=timeout) as resp:  # noqa: S310
        return json.loads(resp.read())


# ─────────────────────────────────────────────────────────────────────
# Pricing — back-of-envelope GCP on-demand prices. Replaced by real
# BigQuery rate-card lookups once we wire google-cloud-billing.
# ─────────────────────────────────────────────────────────────────────

# USD per vCPU-second; e2-medium pricing approximation.
PRICE_CPU_SECOND = 0.0000094

# USD per GiB-hour for container memory; e2-medium approximation.
PRICE_MEM_GIB_HOUR = 0.0000125

# USD per GiB egress for inter-region GCP transfer.
PRICE_NET_EGRESS_GIB = 0.01


# ─────────────────────────────────────────────────────────────────────
# DAG
# ─────────────────────────────────────────────────────────────────────

@dag(
    dag_id="finops_ingest",
    description="Scrape Prometheus + emit fake GCP BQ cost rows every 3h",
    start_date=pendulum.datetime(2026, 5, 20, tz="UTC"),
    schedule="0 */3 * * *",   # every 3 hours, on the hour
    catchup=False,
    max_active_runs=1,         # never overlap; the cockpit dedup handles this but be polite
    tags=["finops", "cost", "prometheus", "warble-oss"],
    default_args={
        "owner": "warble-platform",
        "retries": 2,
        "retry_delay": timedelta(minutes=5),
    },
)
def finops_ingest():
    """One DAG, three tasks: list data sources, scrape each, ingest batch."""

    @task
    def list_prometheus_sources() -> list[dict]:
        """Returns the prometheus-typed data sources registered in the cockpit.

        The cockpit's GET /api/datasources is tenant-scoped via the bearer
        token — without a token, it returns the default tenant's sources
        (dev / demo only). Each item carries `id`, `name`, `type`,
        `config.url`. We pass `config.url` to the next task; the cockpit
        owns the bearer-token secret for the source itself (we don't need it
        — we hit Prometheus over the cluster network, anonymously).
        """
        url = f"{COCKPIT_BASE_URL}/api/datasources"
        resp = _http_get_json(url, token=COCKPIT_TOKEN)
        items = resp.get("data_sources") or resp.get("items") or []
        prom = [
            {"id": item["id"], "name": item.get("name", ""),
             "url": (item.get("config") or {}).get("url", "")}
            for item in items
            if item.get("type") == "prometheus"
        ]
        print(f"found {len(prom)} prometheus data source(s)")
        return prom

    @task
    def scrape_one(source: dict) -> list[dict]:
        """Scrape one Prometheus and return CostRecord-shaped dicts.

        Three rate queries cover ~95% of platform spend on a typical
        cluster — CPU + memory + egress. We sum across namespaces and
        attribute by `workload` label so the cockpit's per-team
        attribution (FIN-002) lands the rows correctly.
        """
        prom_url = source["url"]
        if not prom_url:
            print(f"source {source['name']} has no config.url; skipping")
            return []
        # 3h window — matches DAG cadence. Prometheus `_sum` deltas
        # give us total resource consumption over the interval.
        queries = {
            # Total container CPU seconds consumed in the last 3h, per workload.
            "cpu_seconds": (
                'sum by (workload) ('
                'increase(container_cpu_usage_seconds_total{container!="POD",container!=""}[3h])'
                ')'
            ),
            # Average container memory bytes over the last 3h, per workload.
            "memory_bytes_avg": (
                'avg_over_time('
                '(sum by (workload) (container_memory_working_set_bytes{container!="POD",container!=""}))[3h:5m]'
                ')'
            ),
            # Total network egress bytes in the last 3h, per workload.
            "egress_bytes": (
                'sum by (workload) ('
                'increase(container_network_transmit_bytes_total[3h])'
                ')'
            ),
        }

        # Run all three queries; tolerate per-query failure rather than
        # losing the whole source.
        results: dict[str, list[dict]] = {}
        for key, q in queries.items():
            try:
                qs = urllib.parse.urlencode({"query": q})
                data = _http_get_json(f"{prom_url}/api/v1/query?{qs}", timeout=20)
                results[key] = (data.get("data") or {}).get("result") or []
            except Exception as e:  # noqa: BLE001 — best-effort scrape
                print(f"  query {key} failed: {e}")
                results[key] = []

        # Roll up to per-workload CostRecord rows.
        per_workload: dict[str, dict] = {}
        for key, rows in results.items():
            for r in rows:
                workload = (r.get("metric") or {}).get("workload") or "unknown"
                try:
                    val = float(r["value"][1])
                except (KeyError, IndexError, TypeError, ValueError):
                    continue
                d = per_workload.setdefault(workload, {"cpu_s": 0.0, "mem_b": 0.0, "egress_b": 0.0})
                if key == "cpu_seconds":
                    d["cpu_s"] += val
                elif key == "memory_bytes_avg":
                    d["mem_b"] = max(d["mem_b"], val)  # peak over window
                elif key == "egress_bytes":
                    d["egress_b"] += val

        today = datetime.now(timezone.utc).date().isoformat()
        records: list[dict] = []
        for workload, m in per_workload.items():
            # Hours = 3 for this window; mem is a peak in bytes.
            mem_gib_hours = (m["mem_b"] / 1_073_741_824) * 3
            egress_gib = m["egress_b"] / 1_073_741_824
            cpu_cost = m["cpu_s"] * PRICE_CPU_SECOND
            mem_cost = mem_gib_hours * PRICE_MEM_GIB_HOUR
            egress_cost = egress_gib * PRICE_NET_EGRESS_GIB
            total = round(cpu_cost + mem_cost + egress_cost, 4)
            if total <= 0:
                continue
            records.append({
                "Provider": "gcp",
                "ServiceName": workload,
                "SKU": "k8s-compute-rollup",
                "CostUSD": total,
                "UsageAmount": round(m["cpu_s"], 2),
                "UsageUnit": "vcpu_seconds",
                "RecordedDate": f"{today}T00:00:00Z",
                "ProjectID": "warble-oss",
                "Region": "eastus",  # AKS warble-oss is in eastus; revisit when multi-region
                "RawLabels": {
                    "workload": workload,
                    "source": source["name"],
                    "ingest_path": "prometheus",
                },
            })
        print(f"  source {source['name']}: produced {len(records)} cost record(s)")
        return records

    @task
    def fake_bq_costs() -> list[dict]:
        """Synthetic GCP BigQuery-shaped cost rows for demo / dashboards.

        Mimics what `bq query` against `cloud_billing_export_*` produces:
        one row per (service, sku, project, region) per day. The values
        are random but bounded so dashboards never go flat or absurd
        between runs. Drops everything when FINOPS_INCLUDE_FAKE_BQ=false.

        Footprint: 5 services × 1 day = 5 rows per run. Multiple runs
        per day are absorbed by the cockpit's UPSERT (unique on
        tenant_id+provider+service_name+recorded_date+sku via
        009_finops_unique_cost.sql).
        """
        if not INCLUDE_FAKE_BQ:
            return []
        today = datetime.now(timezone.utc).date().isoformat()
        rng = random.Random(today)  # deterministic per-day so reruns idempotent
        services = [
            ("Compute Engine",      "GCE-VM-CORE-N1",  220.0, 480.0),
            ("Cloud Storage",       "GCS-STD-STORAGE",  35.0,  85.0),
            ("BigQuery",            "BQ-ANALYSIS",      90.0, 240.0),
            ("Cloud SQL",           "CLOUD-SQL-CPU",    60.0, 130.0),
            ("Networking",          "NET-INTER-REGION", 18.0,  55.0),
        ]
        records = []
        for name, sku, low, high in services:
            cost = round(rng.uniform(low, high), 4)
            records.append({
                "Provider": "gcp",
                "ServiceName": name,
                "SKU": sku,
                "CostUSD": cost,
                "UsageAmount": round(cost / rng.uniform(0.02, 0.20), 2),
                "UsageUnit": "vcpu_hours" if "Compute" in name else "GiB",
                "RecordedDate": f"{today}T00:00:00Z",
                "ProjectID": "warble-tech",
                "Region": "us-central1",
                "RawLabels": {
                    "team": rng.choice(["platform", "ml", "frontend"]),
                    "env": "prod",
                    "ingest_path": "fake_bq",
                },
            })
        print(f"fake_bq_costs: emitted {len(records)} synthetic row(s)")
        return records

    @task(trigger_rule="none_failed")
    def ingest(**context) -> int:
        """POST the merged batch to the cockpit. Returns rows inserted.

        XCom-pulled explicitly rather than task-flow-parameter-passed
        because the parameter form drops bq_records to empty when
        scrape_one.expand([]) produces zero mapped tasks (Airflow 3
        + KubernetesExecutor quirk — see warble-platform/warble-oss#50).
        Explicit ti.xcom_pull bypasses the edge case.

        trigger_rule='none_failed' lets the task run even when
        scrape_one was skipped (which happens when no prometheus
        data sources are registered — list_prometheus_sources
        returns []).
        """
        ti = context["ti"]

        # scrape_one is a mapped task; xcom_pull returns a list-of-lists
        # (one list per mapped instance). Default to [] when no instances
        # ran (Prometheus-less environment) — explicit-or-empty guard so
        # downstream concat is safe.
        prom_batches = ti.xcom_pull(task_ids="scrape_one") or []
        bq_records = ti.xcom_pull(task_ids="fake_bq_costs") or []

        records: list[dict] = []
        for batch in prom_batches:
            if batch:
                records.extend(batch)
        if bq_records:
            records.extend(bq_records)

        print(f"ingest: prom_batches={len(prom_batches)} bq_records={len(bq_records)} → {len(records)} total")
        if not records:
            print("nothing to ingest")
            return 0
        url = f"{COCKPIT_BASE_URL}/api/finops/ingest"
        resp = _http_post_json(url, {"records": records}, token=COCKPIT_TOKEN)
        n = int(resp.get("inserted", 0))
        print(f"cockpit accepted {n} record(s)")
        return n

    sources = list_prometheus_sources()
    prom_batches = scrape_one.expand(source=sources)
    bq = fake_bq_costs()
    # Explicit dependency wiring: ingest depends on both upstreams but
    # reads their values via ti.xcom_pull (not as parameters). Using
    # set_upstream because the @task wrapper would otherwise treat the
    # **context kwarg signature as "no upstreams" and run ingest first.
    ingest_task = ingest()
    ingest_task.set_upstream([prom_batches, bq])


dag = finops_ingest()
