# Monitoring stack (warble-oss / AKS)

Adds Prometheus scrape targets + Grafana dashboards for the frakma stack.

## Files

| File | What |
|---|---|
| `ingress-nginx-servicemonitor.yaml` | Scrapes `nginx_ingress_controller_*` metrics from frakma's ingress-nginx |
| `warble-operator-servicemonitor.yaml` | Service + ServiceMonitor for `controller_runtime_reconcile_*` metrics |
| `warble-overview-dashboard.yaml` | Grafana dashboard ConfigMap (auto-imported via `grafana_dashboard=1` label) |

## Apply

```bash
kubectl --context warble-oss apply -f k8s/monitoring/
```

The Grafana sidecar (in `kube-prometheus-stack`) watches all namespaces for
ConfigMaps labeled `grafana_dashboard=1` and imports them within ~30s.

## What the "Warble Overview" dashboard shows

- **Frakma**: request rate per ingress host, p95 latency
- **warble-operator**: reconciles/min by controller, error rate over 1h
- **Reflexion**: agent pod CPU + engine memory usage
- **CRD inventory**: count of WarbleApp / ReflexionAgent / RAGPipeline

## Prereqs (one-time)

1. `kube-prometheus-stack` installed in `monitoring/` namespace (already done on warble-oss AKS).
2. CRD-info exporter for `kube_customresource_*_info` metrics — install
   [kube-state-metrics customResourceConfiguration](https://github.com/kubernetes/kube-state-metrics/blob/main/docs/metrics/extend/customresourcestate-metrics.md)
   pointing at warble.io group. Without it, panel #7 will say "No data".
