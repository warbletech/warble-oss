# Reflexion AI — Deployment Guide

This directory contains `WarbleApp` custom resources for every component of the Reflexion AI agentic stack. Each agent manifest is a standalone, swappable deployment unit managed by the `warble-operator`.

```
k8s/reflexion/
├── agents/
│   ├── engine-vertex.yaml    # Gemini 2.5 Flash Actor + Critic  (production default)
│   ├── engine-groq.yaml      # Llama 3.1 Actor + Vertex Critic  (cost-optimised)
│   ├── engine-ollama.yaml    # Local Ollama Actor + Vertex Critic (air-gapped)
│   ├── ai-server.yaml        # FastAPI hypothesis / healing service
│   ├── executor.yaml         # Dry-run action executor + guardrails
│   └── frontend.yaml         # Next.js dashboard
├── qdrant.yaml               # Qdrant vector DB (raw k8s — infrastructure tier)
└── secrets-template.yaml     # Secret keys reference (fill in, never commit)
```

---

## Prerequisites

| Requirement | Check |
|-------------|-------|
| FRAKMA cluster bootstrapped | `kubectl get nodes` returns Ready nodes |
| `warble-operator` running | `kubectl get pods -n warble-system -l app=warble-operator` |
| CRD installed | `kubectl api-resources --api-group=warble.io` |
| ACR image pull secret created | See step 1 below |
| `reflexion-secrets` Secret created | See step 2 below |

---

## Step 1 — Create the ACR image pull secret

```bash
kubectl create secret docker-registry acr-pull-secret \
  --docker-server=warbleoss.azurecr.io \
  --docker-username=<ACR_SERVICE_PRINCIPAL_ID> \
  --docker-password=<ACR_SERVICE_PRINCIPAL_SECRET> \
  -n warble-system
```

> **AKS + ACR shortcut:** attach ACR to the cluster and skip the pull secret entirely.
> ```bash
> az aks update -n warble-oss -g warble-oss-rg \
>   --attach-acr warbleoss
> ```

---

## Step 2 — Create the secrets

Copy `secrets-template.yaml`, fill in real values, and apply. **Never commit the filled file.**

```bash
cp k8s/reflexion/secrets-template.yaml /tmp/reflexion-secrets.yaml
# Edit /tmp/reflexion-secrets.yaml — fill in DATABASE_URL, GROQ_API_KEY, etc.
kubectl apply -f /tmp/reflexion-secrets.yaml
rm /tmp/reflexion-secrets.yaml
```

Key secrets by agent variant:

| Agent | Required secrets |
|-------|-----------------|
| `engine-vertex` | `DATABASE_URL`, `QDRANT_HOST`, `QDRANT_PORT`, `GOOGLE_CLOUD_PROJECT` |
| `engine-groq` | + `GROQ_API_KEY` |
| `engine-ollama` | `DATABASE_URL`, `QDRANT_HOST`, `QDRANT_PORT`, `GOOGLE_CLOUD_PROJECT` (Ollama runs in-cluster) |
| `ai-server` | `DATABASE_URL`, `GOOGLE_CLOUD_PROJECT` |
| `executor` | `DATABASE_URL`, `GOOGLE_CLOUD_PROJECT` |

---

## Step 3 — Deploy supporting infrastructure

Qdrant (vector DB for semantic recipe search) is a raw k8s manifest, not a WarbleApp.  
It must be deployed once before any engine variant.

```bash
kubectl apply -f k8s/reflexion/qdrant.yaml
kubectl rollout status deployment/qdrant -n warble-system
```

> **Production note:** the Qdrant manifest uses `emptyDir` for storage.  
> For persistence, replace with a PVC:
> ```yaml
> volumes:
>   - name: qdrant-storage
>     persistentVolumeClaim:
>       claimName: qdrant-pvc
> ```

---

## Step 4 — Choose and deploy an agent

Apply exactly one engine variant at a time. All three use the same image — only the `LLM_PROVIDER` env and resource profile differ.

### Option A — Vertex AI (production)
Best reasoning quality. Requires GCP Workload Identity or a service account JSON key.
```bash
kubectl apply -f k8s/reflexion/agents/engine-vertex.yaml
```

### Option B — Groq (cost-optimised)
Llama 3.1-8b as Actor via Groq Cloud (~10× cheaper). Critic stays on Vertex for safety.
```bash
kubectl apply -f k8s/reflexion/agents/engine-groq.yaml
```

### Option C — Ollama (air-gapped / fully local)
Actor runs on in-cluster Ollama (GPU spot nodes). No external API calls for inference.
```bash
# Ollama must already be deployed on warble.io/pool=gpu nodes
kubectl apply -f k8s/reflexion/agents/engine-ollama.yaml
```

### Deploy remaining components

```bash
kubectl apply -f k8s/reflexion/agents/ai-server.yaml
kubectl apply -f k8s/reflexion/agents/executor.yaml
kubectl apply -f k8s/reflexion/agents/frontend.yaml
```

---

## Step 5 — Verify

```bash
# Check WarbleApp phases
kubectl get wapp -n warble-system

# NAME                       STACK       REPLICAS   PHASE     AGE
# reflexion-engine-vertex    reflexion   2          Running   3m
# reflexion-ai-server        api         1          Running   2m
# reflexion-executor         reflexion   1          Running   2m
# reflexion-frontend         frontend    1          Running   1m

# Check ingress
kubectl get ingress -n warble-system

# Tail engine logs
kubectl logs -n warble-system -l warble.io/app=reflexion-engine-vertex --follow

# Test health endpoint
curl https://reflexion.frakma.io/health
curl https://app.reflexion.frakma.io/ready
```

---

## Switching agent variants

Only one engine variant should be active at a time (all share the same ingress host `reflexion.frakma.io`).

```bash
# Delete current engine
kubectl delete wapp reflexion-engine-vertex -n warble-system

# Apply the new variant
kubectl apply -f k8s/reflexion/agents/engine-groq.yaml

# Watch rollout
kubectl get wapp -n warble-system --watch
```

---

## Build and push a new image

Images are built by the GitHub Actions workflow in the `reflexion-ai` repo.

**Manual trigger (GitHub UI):**
1. Go to `reflexion-ai` → Actions → **Build & Push to ACR**
2. Click **Run workflow**
3. Set `images` = `engine` (or `all`)
4. Set `tag` = your version (e.g. `v0.3.1`) or leave blank for git SHA
5. Click **Run workflow**

**From CLI (requires `gh` CLI):**
```bash
gh workflow run build-push-acr.yml \
  --repo warble-tech/reflexion-ai \
  --field images=engine \
  --field tag=v0.3.1
```

Once the build completes, update the image tag in the agent manifest and re-apply:
```bash
# Edit the image line in the manifest
sed -i 's|image: warbleoss.azurecr.io/reflexion-engine:.*|image: warbleoss.azurecr.io/reflexion-engine:v0.3.1|' \
  k8s/reflexion/agents/engine-vertex.yaml

kubectl apply -f k8s/reflexion/agents/engine-vertex.yaml
kubectl rollout status deployment/reflexion-engine-vertex -n warble-system
```

Or use the **Deploy Agent** workflow — it handles the tag patch for you:
1. Go to `reflexion-ai` → Actions → **Deploy Agent (manual)**
2. Choose `agent = engine-vertex`, `image_tag = v0.3.1`, `dry_run = false`

---

## Teardown

```bash
# Remove all Reflexion WarbleApps
kubectl delete wapp --all -n warble-system

# Remove supporting infra
kubectl delete -f k8s/reflexion/qdrant.yaml

# Remove secrets
kubectl delete secret reflexion-secrets -n warble-system
kubectl delete secret acr-pull-secret -n warble-system
```
