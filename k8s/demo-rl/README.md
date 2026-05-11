# demo-rl — synthetic failing workloads for Reflexion RL data

This namespace deliberately runs broken pods so that Prometheus fires a variety of alerts. The `avirka-incident-handler` picks each alert up, asks Avirka-EN for a remediation, executes (when gated thresholds pass), and writes a ShareGPT trace to `/data/incident_traces.jsonl` for future training.

## Workloads + the alerts they fire

| File | Workload | Fires |
|------|----------|-------|
| `01-crashloop.yaml`     | `crashloop-flapper` exits with code 1 every 5s | `KubePodCrashLooping` |
| `02-oom.yaml`           | `oom-eater` allocates 80MiB against a 64MiB limit | `KubeContainerOOMKilled`, `KubePodNotReady` |
| `03-imagepull.yaml`     | `bad-image` references a non-existent tag | `KubePodImagePullBackOff` |
| `04-readiness-fail.yaml`| `never-ready` readiness probe targets a 404 path | `KubeDeploymentReplicasMismatch`, `KubePodNotReady` |
| `05-cpu-throttle.yaml`  | `cpu-saturator` two `yes` loops vs 100m CPU limit | `CPUThrottlingHigh` (custom rule) |
| `06-http-error-rate.yaml` | `flaky-api` nginx returns 500 ~70% of the time | `HighHTTPErrorRate` (custom rule) |
| `07-alert-rules.yaml`   | Custom `PrometheusRule` for the two synthetic alerts | — |

## Apply

```bash
kubectl apply -f k8s/demo-rl/
```

The kube-prometheus-stack rules ship with the cluster — `KubePodCrashLooping`, `KubePodImagePullBackOff`, `KubePodNotReady`, `KubeDeploymentReplicasMismatch`, `KubeContainerOOMKilled` will fire automatically as the demo workloads degrade. Alertmanager routes severity `warning|high|critical` to `avirka-incident-handler.avirka.svc.cluster.local:8081/webhook` (see `warble-brain/serving/incident/alertmanager-webhook.yaml`).

## Verify alerts are firing

```bash
# Wait ~5 minutes after apply for the for: clauses to elapse
kubectl port-forward -n monitoring svc/kube-prometheus-stack-alertmanager 9093:9093 &
curl -s http://localhost:9093/api/v2/alerts | jq '.[] | select(.labels.namespace=="demo-rl") | {name: .labels.alertname, state: .status.state}'
```

Expected output:

```json
{ "name": "KubePodCrashLooping",            "state": "active" }
{ "name": "KubePodImagePullBackOff",        "state": "active" }
{ "name": "KubeDeploymentReplicasMismatch", "state": "active" }
{ "name": "HighHTTPErrorRate",              "state": "active" }
{ "name": "CPUThrottlingHigh",              "state": "active" }
```

## Verify traces are being collected

```bash
kubectl exec -n avirka deploy/avirka-incident-handler -- tail -1 /data/incident_traces.jsonl | jq .
```

Each line is a ShareGPT-format record:

```json
{
  "id": "...",
  "source": "alertmanager",
  "domain": "incident_resolution",
  "severity": "warning",
  "conversations": [
    { "from": "system", "value": "You are Avirka-EN..." },
    { "from": "human",  "value": "Alert: KubePodCrashLooping..." },
    { "from": "gpt",    "value": "Avirka-EN's remediation reasoning" }
  ],
  "metadata": {
    "alertname": "KubePodCrashLooping",
    "namespace": "demo-rl",
    "action_executed": true,
    ...
  }
}
```

The `avirka_data_ingest` Airflow DAG (weekly) promotes traces with `metadata.action_executed=true` into the training corpus on its next run.

## Tear down

```bash
kubectl delete namespace demo-rl
kubectl delete prometheusrule demo-rl-rules -n monitoring
```

**Why these specific failures?** Each one exercises a distinct remediation pattern Avirka-EN must learn:

- **CrashLoop** → restart-pod / fix-config
- **OOM** → bump memory limit / scale horizontally
- **ImagePull** → fix image tag / fix imagePullSecret
- **NotReady** → fix probe path / check service dependency
- **CPU throttle** → bump CPU limit / scale horizontally
- **HTTP 5xx** → roll back / restart / scale

Together they cover the FRAKMA stack's most common failure modes, giving the reinforcement learning loop a balanced trace distribution per training cycle.
