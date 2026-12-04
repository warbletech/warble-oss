# Operator examples

## `reflexion-agent-local.yaml`

A `ReflexionAgent` for the local Rancher Desktop / k3s stack from [warble-harness](https://github.com/warbletech/warble-harness) `bootstrap.sh`. Its actor and evaluator use the in-cluster Ollama (`ollama.warble-system.svc.cluster.local:11434`, model `avirka-en:latest`). The runtime uses the same reflexion engine image that the harness runs as `reflexion-engine-ollama`. It needs no secrets, Redis, MLflow or ingress.

### Flow

```mermaid
flowchart LR
  user["kubectl apply<br/>reflexion-agent-local.yaml"] --> ra["ReflexionAgent<br/>reflexion-local"]
  subgraph op["warble-operator (make run or chart)"]
    rar["ReflexionAgent reconciler"]
    war["WarbleApp reconciler"]
  end
  ra --> rar
  rar -- "creates (owner ref)" --> wa["WarbleApp<br/>reflexion-local-runtime"]
  rar -- "status.phase = Ready" --> ra
  wa --> war
  war --> dep["Deployment + Service<br/>reflexion-local-runtime :8080"]
  dep -- "ACTOR_ENDPOINT / EVALUATOR_ENDPOINT" --> ollama["Ollama<br/>warble-system:11434"]
```

### Run it

On a cluster from the harness bootstrap, with `kubectl` pointed at it, from the `warble-oss` checkout:

```bash
kubectl apply -f operator/config/crd/warble.io_warbleapps.yaml \
              -f operator/config/crd/warble.io_ragpipelines.yaml \
              -f operator/config/crd/warble.io_reflexionagents.yaml
(cd operator && make run)            # leave running in another terminal
kubectl apply -f operator/examples/reflexion-agent-local.yaml
kubectl get ragent -n warble-system reflexion-local
kubectl get warbleapp,deploy,svc -n warble-system reflexion-local-runtime
```

`PHASE` reads `Ready` once the operator has created the `reflexion-local-runtime` WarbleApp. `Ready` means the runtime is provisioned. It does not wait for the pod to pass its probes. Check the Deployment for that.

Clean up:

```bash
kubectl delete -f operator/examples/reflexion-agent-local.yaml   # owner refs remove the WarbleApp and Deployment
```

### Known gap

The operator passes the models to the runtime as `ACTOR_MODEL`, `ACTOR_ENDPOINT`, `EVALUATOR_MODEL` and `EVALUATOR_ENDPOINT`. The reflexion engine image in the harness (`k8s/reflexion-engine.yaml`) is configured with `ACTOR_PROVIDER`, `ACTOR_BASE_URL`, `CRITIC_PROVIDER`, `CRITIC_MODEL`, `CRITIC_BASE_URL` and `POSTGRES_DSN`. Until the operator and the engine agree on those names, the operator-created runtime does not reach Ollama the way the harness Deployment does.
