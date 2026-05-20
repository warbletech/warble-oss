# Ollama — local LLM runtime for the FRAKMA stack

The Helm chart is sourced upstream by the ArgoCD Application at
[`platform/argocd/apps/ollama.yaml`](../argocd/apps/ollama.yaml).
Values live inline there so a single PR review captures every change.

Default model: **phi3:mini** (3.8B, MIT-licensed, Microsoft). Pulled
on first pod start; cached on a 20GiB PVC so restarts don't re-download.

## Why this is here

The Reflexion engine's `LLM_PROVIDER=ollama` path expects an Ollama
HTTP endpoint reachable at `AVIRKA_API_HOST`. Until this app landed,
that endpoint was an out-of-band deploy in `warble-system` — not
GitOps-managed and not part of the FRAKMA stack you advertise to OSS
adopters. Now it's a proper Argo CD app under `platform/ollama/`,
reconciled like everything else.

## Wiring

After this app reaches `Synced / Healthy`, point the engine at it:

```bash
kubectl -n warble-system set env deploy/reflexion-engine \
  AVIRKA_API_HOST=http://ollama.ollama.svc.cluster.local:11434 \
  OLLAMA_MODEL=phi3:mini
kubectl -n warble-system rollout restart deploy/reflexion-engine
```

When `LLM_ROUTER=true` is also set, the router treats Ollama as tier-0
(fast + free) and falls through to Vertex / Groq on timeout, budget
veto, or error.

## Adding a model

Either edit the `ollama.models.pull` list in
[`platform/argocd/apps/ollama.yaml`](../argocd/apps/ollama.yaml) — the
helm init container will pull on next sync — or `kubectl exec` into a
pod for an ad-hoc pull (the PVC keeps it across restarts):

```bash
POD=$(kubectl -n ollama get pod -l app.kubernetes.io/name=ollama -o name | head -1)
kubectl -n ollama exec "$POD" -- ollama pull qwen2.5:0.5b
```

## Why not GPU?

The current `warble.io/pool: workload` AKS nodes are CPU-only. phi3:mini
is small enough that CPU inference is workable for the FinOps agent's
NL→SQL use case (~3-8 tokens/s on a workload pod). When a GPU pool is
added, flip `ollama.gpu.enabled: true` in the values and add the
appropriate `nodeSelector` / `runtimeClassName`.

## Refs

- LLM router: warble-platform/reflexion-ai#194 (interface) + #196 (persistence)
- Issue: warble-platform/reflexion-ai#157
- Companion training DAG: [`dags/avirka_finops_train.py`](../../dags/avirka_finops_train.py) (separate PR)
