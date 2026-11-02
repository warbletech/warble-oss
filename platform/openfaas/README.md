# OpenFaaS — warble-oss platform

OpenFaaS CE (Helm chart `openfaas/openfaas`) is the serverless runtime.
Hosted on two public hostnames with very different access control:

| Hostname              | Purpose                            | Auth                       |
| --------------------- | ---------------------------------- | -------------------------- |
| `faas.frakma.io`      | Admin UI, function deploy/delete   | **Dex (Google Workspace)** via oauth2-proxy + injected gateway basic-auth |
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

# 4. Gateway Authorization header Secret (derived from `basic-auth`;
#    see "Gateway basic-auth" below) + two ingresses
kubectl --context warble-oss apply -f oauth2-proxy/gateway-auth-externalsecret.yaml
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

## Gateway basic-auth (two gates)

Since warbletech/aviika-llm#5 the gateway enforces basic-auth again
(`generateBasicAuth: true`, `basic_auth: true` in [values.yaml](values.yaml)):

- **Humans** (`faas.frakma.io`): Dex via oauth2-proxy. After a valid Dex
  session, oauth2-proxy injects `Authorization: Basic ...` on the upstream
  request (alpha config `injectRequestHeaders`, see
  [oauth2-proxy/values.yaml](oauth2-proxy/values.yaml)). Unauthenticated
  requests never reach the gateway, and any client-sent `Authorization`
  header is stripped. No password prompt in the browser.
- **In-cluster callers** (`gateway.openfaas:8080`): must present basic-auth;
  anonymous `/system/*` calls get 401.
- `functions.frakma.io` (`/function/*`, `/async-function/*`) is unaffected —
  OpenFaaS doesn't apply basic-auth to invocation paths.

The header value comes from Secret `openfaas-gateway-authz`, which
external-secrets derives from the existing `basic-auth` Secret
([oauth2-proxy/gateway-auth-externalsecret.yaml](oauth2-proxy/gateway-auth-externalsecret.yaml),
`kubernetes` provider, RBAC limited to that one Secret). No secret values in git.

### Rollout runbook (one-time)

Order matters — enforce basic-auth on the gateway LAST.

```bash
CTX=warble-oss
# 0. basic-auth Secret must exist. The chart only creates it on a FRESH
#    install (pre-install hook); the live release was installed with it off.
kubectl --context $CTX -n openfaas get secret basic-auth \
  || kubectl --context $CTX -n openfaas create secret generic basic-auth \
       --from-literal=basic-auth-user=admin \
       --from-literal=basic-auth-password="$(openssl rand -hex 24)"

# 1. Derived header Secret (SA + Role + SecretStore + ExternalSecret)
kubectl --context $CTX apply -f oauth2-proxy/gateway-auth-externalsecret.yaml
kubectl --context $CTX -n openfaas get externalsecret openfaas-gateway-authz  # STATUS SecretSynced

# 2. oauth2-proxy -> alpha config + header injection (gateway still open, so harmless)
helm --kube-context $CTX upgrade --install oauth2-proxy oauth2-proxy/oauth2-proxy \
  -n openfaas --version '7.7.*' -f oauth2-proxy/values.yaml
kubectl --context $CTX -n openfaas rollout status deploy/oauth2-proxy
#    Check https://faas.frakma.io/ui/ still works BEFORE step 3.

# 3. Enforce basic-auth on the gateway
helm --kube-context $CTX upgrade openfaas openfaas/openfaas -n openfaas -f values.yaml
kubectl --context $CTX -n openfaas rollout status deploy/gateway
```

### Verify (acceptance criteria)

```bash
# Browser: https://faas.frakma.io/ui/ -> Dex/Google sign-in -> UI, no password prompt.

# In-cluster anonymous call -> expect 401
kubectl --context $CTX -n openfaas-fn run authz-probe --rm -i --restart=Never \
  --image=curlimages/curl -- -s -o /dev/null -w '%{http_code}\n' \
  http://gateway.openfaas.svc.cluster.local:8080/system/functions

# Public invocation still open -> expect 200
curl -s -o /dev/null -w '%{http_code}\n' https://functions.frakma.io/function/<fn>
```

### Rollback

Set `basic_auth: false` in [values.yaml](values.yaml) and re-run step 3.
oauth2-proxy injecting a header the gateway ignores is harmless, so steps
1–2 can stay. If oauth2-proxy itself fails to start, `helm rollback
oauth2-proxy -n openfaas`.

### Password rotation

Update `basic-auth`, then force-sync the ExternalSecret (see comment in
gateway-auth-externalsecret.yaml), `rollout restart deploy/oauth2-proxy`,
and restart gateway/queue-worker so they re-read the mounted Secret.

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
