# KubeRay — warble-oss platform

- `values.yaml`: values for the upstream `kuberay/kuberay-operator` chart.
- `raycluster.yaml`: the standing `RayCluster` `warble-ray` in namespace `kuberay`, with a GPU worker group and a `tiny-workers` group.
- `deploy-tiny-kuberay.sh`: one-shot `kubectl apply` of `raycluster.yaml` (default namespace `kuberay`).

## Tiny-LLM workers (Avirka critic-tiny, #67)

`tiny-workers` is a CPU-first worker group for small models (SmolLM-360M, Qwen 0.5B/1.5B, Phi-3.5-mini and similar, under ~4B parameters):

| Setting | Value |
|---|---|
| Replicas | 0 by default, autoscaled up to 3 (`enableInTreeAutoscaling`) |
| Image | `rayproject/ray-ml:2.20.0` (matches `rayVersion`) |
| Requests / limits | 2 CPU, 8 Gi / 4 CPU, 12 Gi |
| GPUs | `num-gpus: "0"`. For 1–3B models on a small GPU (L4/T4), set it to `"1"`, uncomment the `nvidia.com/gpu` lines and add the GPU node selector and taint toleration |
| Node pool | `warble.io/pool: workload` |

Training runs from `warbletech/warble-brain` (`avirka_train` DAG with `tiny=true`, configs such as `avirka_critic_tiny_v1.yaml`) submit a `RayJob` with their own reduced inline cluster spec, so they don't depend on this group. Use the standing group for ad-hoc tiny batch jobs against `warble-ray`.

Apply or update:

```bash
platform/kuberay/deploy-tiny-kuberay.sh            # namespace kuberay
platform/kuberay/deploy-tiny-kuberay.sh my-ns      # another namespace
```

The script only applies `raycluster.yaml`. The KubeRay operator itself must already be installed (see `values.yaml`).
