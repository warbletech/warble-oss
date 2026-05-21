# OpenFaaS — warble-oss platform

OpenFaaS CE (Helm chart `openfaas/openfaas`) is the serverless runtime.
Hosted on two public hostnames with very different access control:

| Hostname              | Purpose                            | Auth                       |
| --------------------- | ---------------------------------- | -------------------------- |
| `faas.frakma.io`      | Admin UI, function deploy/delete   | **Dex (Google Workspace)** via oauth2-proxy |
| `functions.frakma.io` | Public function invocation         | None — `/function/*` only |

Plus an internal Kubernetes-only `gateway.openfaas:8080` Service for any
in-cluster caller.

```
                ┌──────────────────────────────┐
                │  faas.frakma.io (admin UI)    │
                │  → oauth2-proxy → Dex auth   │
                └────────────┬─────────────────┘
                             │ authenticated traffic
                             ▼
                   ┌─────────────────┐
                   │ gateway:8080    │
                   └────────┬────────┘
                            ▲
                            │ /function/<name>
                            │ /async-function/<name>
                ┌───────────┴─────────────────┐
                │ functions.frakma.io (public)│
                └─────────────────────────────┘
```

## Why this layout

OpenFaaS's gateway serves both the **admin surface** (UI, function deploy/
delete via REST) and the **invocation surface** (`/function/<name>` for sync,
`/async-function/<name>` for async). The Helm chart's default ingress
exposes the whole gateway with a single hostname — which leaks function
deploy/delete to the public internet.

Splitting the two surfaces onto two hostnames lets us:

- Lock the admin surface behind Google Workspace SSO (Dex)
- Keep function invocation publicly callable (the whole point of a
  serverless platform)

## Install

```powershell
# 1. OpenFaaS itself (Helm chart, no built-in ingress)
helm repo add openfaas https://openfaas.github.io/faas-netes/
helm --kube-context warble-oss upgrade --install openfaas openfaas/openfaas `
  -n openfaas --create-namespace -f values.yaml

# 2. oauth2-proxy secret (one-time, from AKV + locally generated cookie)
$client = az keyvault secret show `
  --vault-name warble-oss-kv --name DEX-OPENFAAS-CLIENT-SECRET `
  --query value -o tsv

$cookie = [Convert]::ToBase64String((1..32 | ForEach-Object { Get-Random -Maximum 256 }))

kubectl --context warble-oss -n openfaas create secret generic oauth2-proxy `
  --from-literal=client-id=openfaas `
  --from-literal=client-secret=$client `
  --from-literal=cookie-secret=$cookie `
  --dry-run=client -o yaml | kubectl --context warble-oss apply -f -

# 3. oauth2-proxy chart
helm repo add oauth2-proxy https://oauth2-proxy.github.io/manifests
helm --kube-context warble-oss upgrade --install oauth2-proxy `
  oauth2-proxy/oauth2-proxy -n openfaas -f oauth2-proxy/values.yaml

# 4. Two ingresses
kubectl --context warble-oss apply -f oauth2-proxy/ingress.yaml
kubectl --context warble-oss apply -f ingress-functions.yaml
```

## DNS

Both hostnames must point at the nginx-ingress LB IP. From Cloudflare
dashboard → frakma.io zone → DNS → Add record:

| Type | Name        | Value          | Proxy    |
| ---- | ----------- | -------------- | -------- |
| A    | `faas`      | 134.33.206.17  | DNS only |
| A    | `functions` | 134.33.206.17  | DNS only |

Use **DNS-only** (gray cloud) — cert-manager HTTP-01 challenges need to land
on our LB directly. Flip to proxied AFTER both certs are issued, if you want.

## ⚠️ Operator is DISABLED in this install

The live `openfaas` Helm release has `operator.create: false` (despite what
[values.yaml](values.yaml) says — the live install used different flags at
install time and hasn't been re-helmed). This means:

- **Creating a `Function` (openfaas.com/v1) CRD object does nothing.** No
  controller is watching them. They sit as orphan objects.
- Functions are deployed via the `faas-netes` REST API on the gateway,
  which `faas-cli` does for you. The API creates plain Kubernetes
  `Deployment` + `Service` objects in `openfaas-fn`, labelled
  `faas_function: <name>`.
- For testing without `faas-cli` (e.g. smoke-testing the pipeline with a
  public image), apply a plain Deployment + Service manually:

```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: <fn-name>
  namespace: openfaas-fn
  labels:
    faas_function: <fn-name>
spec:
  replicas: 1
  selector: { matchLabels: { faas_function: <fn-name> } }
  template:
    metadata: { labels: { faas_function: <fn-name> } }
    spec:
      containers:
        - name: <fn-name>
          image: <image>
          ports: [{ name: http, containerPort: 8080 }]
          env: [{ name: fprocess, value: <binary-the-watchdog-runs> }]
          readinessProbe: { httpGet: { path: /_/ready,  port: 8080 } }
          livenessProbe:  { httpGet: { path: /_/health, port: 8080 } }
---
apiVersion: v1
kind: Service
metadata:
  name: <fn-name>
  namespace: openfaas-fn
  labels: { faas_function: <fn-name> }
spec:
  selector: { faas_function: <fn-name> }
  ports: [{ port: 8080, targetPort: 8080 }]
```

Verified pattern: `ghcr.io/openfaas/figlet:latest` deployed this way and
invoked via `https://functions.frakma.io/function/figlet` returns 200 in
<1s. See session log 2026-05-20.

If you need the Function CRD pattern (declarative GitOps friendly), enable
the operator by re-helming with `operator.create: true` and re-running the
install. That's a larger change — punt until needed.

## Why no gateway basic-auth

The chart's default `generateBasicAuth: true` puts an `Authorization: Basic`
gate on the gateway itself — including the UI, function deploy/delete, and
the system endpoints. That fights with oauth2-proxy: after Dex login, the
gateway STILL returns 401 because oauth2-proxy doesn't inject the basic-auth
header.

We resolved this 2026-05-20 by setting `generateBasicAuth: false` in
[values.yaml](values.yaml). **oauth2-proxy is now the sole admin gate**.
This is safe because:

- Only `@warblecloud.com` Google Workspace accounts pass Dex's hostedDomains
  filter.
- The gateway's ClusterIP service is internal-only; no public exposure
  without oauth2-proxy in front.
- The `openfaas-fn` namespace is read-only to all functions (they can't
  reach the gateway's admin paths).

If you ever want both Dex AND basic-auth (defence-in-depth), the missing
piece is wiring oauth2-proxy to inject `Authorization: Basic ...` on every
upstream request after successful Dex authn. That requires the
`inject_request_headers` config-file syntax in oauth2-proxy v7.7+. Not
worth the complexity for v0.

## Deploying a function

The OpenFaaS CLI talks to the **admin** hostname (auth-gated) but functions
deploy into the cluster and are invoked via the **public** hostname.

```powershell
# Login as the admin user (basic auth fallback; or use OIDC if your CLI
# supports it)
$pw = kubectl --context warble-oss -n openfaas get secret basic-auth `
  -o jsonpath='{.data.basic-auth-password}' | base64 -d

faas-cli login --gateway https://faas.frakma.io --username admin --password $pw

# Build + deploy
cd functions/distill-enrich-data
faas-cli up --gateway https://faas.frakma.io

# Invoke (public)
curl https://functions.frakma.io/function/distill-enrich-data `
  -H "Content-Type: application/json" `
  -d '{"text": "hello world"}'
```

See [../../../functions/distill-enrich-data/](../../../functions/distill-enrich-data/)
for the first scaffolded function.

## Verifying the wire-up

```powershell
# 1. oauth2-proxy pods Running
kubectl --context warble-oss -n openfaas get pods -l app.kubernetes.io/name=oauth2-proxy

# 2. Both ingresses bound
kubectl --context warble-oss -n openfaas get ingress

# 3. Dex round-trip — should land at Google account picker
start https://faas.frakma.io/oauth2/start

# 4. Public function reachable (after deploying any function)
curl https://functions.frakma.io/function/<your-fn-name>
```
