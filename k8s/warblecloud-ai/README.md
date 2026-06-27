# warblecloud.ai on AKS (warble-oss)

Migration target for the marketing/SaaS site previously hosted on
GKE (`warble-tech/warblecloud-ai-cluster`, namespace `warblecloud-ai`).

## Layout
```
k8s/warblecloud-ai/
├── warblecloud-ai-website.yaml   # WarbleApp — apex host warblecloud.ai
├── www-redirect-ingress.yaml     # supplemental Ingress for www -> apex
├── secrets-template.yaml         # NEXTAUTH_SECRET, admin creds
└── README.md
```

The Reflexion engine, AI server, and executor are deployed via
[`../reflexion/`](../reflexion/) — the website talks to
`reflexion-ai-server.warble-system.svc.cluster.local:8000` in-cluster.

## Prerequisites

1. AKS cluster `warble-oss` bootstrapped (`infra/azure/aks`).
2. `warble-operator` running in `warble-system` (provides `WarbleApp` CRD).
3. `nginx-ingress` + `cert-manager` + `letsencrypt-prod` ClusterIssuer
   (already used by `frakma-web`).
4. ACR (`warbleoss.azurecr.io`) attached to AKS:
   `az aks update -n warble-oss -g warble-oss-rg --attach-acr warbleoss`

## Deploy

```bash
# 1. Build & push the website image (from reflexion-ai/frontend/)
docker build -t warbleoss.azurecr.io/warblecloud-ai-website:latest \
  /d/warbletech/reflexion-ai/frontend
az acr login -n warbleoss
docker push warbleoss.azurecr.io/warblecloud-ai-website:latest

# 2. Create secrets (fill template first, do NOT commit)
cp k8s/warblecloud-ai/secrets-template.yaml /tmp/wai-secrets.yaml
# edit /tmp/wai-secrets.yaml
kubectl apply -f /tmp/wai-secrets.yaml
rm /tmp/wai-secrets.yaml

# 3. Apply manifests
kubectl apply -f k8s/warblecloud-ai/warblecloud-ai-website.yaml
kubectl apply -f k8s/warblecloud-ai/www-redirect-ingress.yaml

# 4. Watch rollout
kubectl get wapp warblecloud-ai-website -n warble-system --watch
kubectl get ingress -n warble-system | grep warblecloud
```

## DNS cutover (Cloudflare zone warblecloud.ai)

1. Find the AKS ingress public IP:
   ```bash
   kubectl get svc -n ingress-nginx ingress-nginx-controller -o jsonpath='{.status.loadBalancer.ingress[0].ip}'
   ```
2. In Cloudflare dashboard for `warblecloud.ai`:
   - `A  warblecloud.ai      -> <AKS ingress IP>   (proxied)`
   - `A  www.warblecloud.ai  -> <AKS ingress IP>   (proxied)`
3. Wait for cert-manager to issue the LE cert:
   `kubectl describe cert -n warble-system warblecloud-ai-website-tls`
4. Verify: `curl -I https://warblecloud.ai`

## Rollback

DNS-level: flip Cloudflare A records back to the old GKE ingress
(`34.58.89.225`) — the GKE workloads will remain destroyed, so you must
either redeploy GCP first OR keep DNS pointed at AKS until verified.
