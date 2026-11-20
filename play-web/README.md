# play-web: play.frakma.io landing page (warble-gcp-v3.0#28)

A static page rendered from `services.json`. It replaces the frakma.io homepage build that play.frakma.io served before this image was rolled out.

- `npm test`: checks canonical/og:url, that there are no self-links, and that the statuses are valid.
- `npm run build` writes `dist/index.html`. With `ROUTES_LIVE=1`, `running` services link to their single-level host (`reflexion-play.frakma.io`, `phoenix-play.frakma.io`; warble-gcp-v3.0#45). Only set it, or flip status to `live`, once the Access-protected hosts are rolled out. The image build leaves `ROUTES_LIVE` unset (`0`).
- The image serves on :80 with `/healthz`, which matches the live Deployment (container `web`, containerPort 80, readiness probe `/healthz`).

The statuses come from a hand check of the cluster. Update `services.json` when a service changes state.

The public host is `https://play.frakma.io`.

## Image build

From `play-web/`:

```bash
npm test
docker build --build-arg ROUTES_LIVE=0 -t play-web:local .
```

The Dockerfile runs `npm test` and `npm run build` before copying `dist/` into `nginx:alpine`. The container listens on port 80. `GET /healthz` returns `ok`. HTML is sent with `Cache-Control: no-cache`.

`npm test` is only the page checks. The workflow also runs `node --test test/verify-live.test.mjs` on the runner. That file is not part of `npm test`: the image build runs `npm test` inside `node:20-alpine`, which has no bash, and a missing shell must not hang the build.

A local check:

```bash
docker run --rm -p 8080:80 play-web:local
curl -fsS http://127.0.0.1:8080/healthz
curl -fsS http://127.0.0.1:8080/ | grep 'play.frakma.io: FRAKMA demo stack'
```

## Registry and tags

Images are published to Artifact Registry, which is the registry the `warble-byok` nodes already pull from:

```text
us-central1-docker.pkg.dev/green-device-505513-k4/warble/play-web:<git-sha>
```

`<git-sha>` is the full 40-character commit SHA (`github.sha`). That tag is the only tag the workflow pushes. Deploys do not use a floating `latest` tag.

This registry is `warble` in project `green-device-505513-k4`, location `us-central1`. The live Deployment `play-frakma/play-frakma-web` already runs images from that repository, and the cluster node service account has `roles/artifactregistry.reader` on the project. `frakma-web` (`.github/workflows/deploy-frakma-web.yml`) publishes to the same repository and deploys to the same GKE cluster. There are no Azure (ACR/AKS) deploy paths.

## GitHub Actions

Workflow: `.github/workflows/deploy-play-web.yml` (`Deploy play-web`).

| Trigger | What runs |
|---|---|
| Pull request touching `play-web/**`, `k8s/play-web/**`, or the workflow | Syntax check, `npm test`, Docker build. Nothing is pushed or deployed. |
| Push to `main` on those paths, or `workflow_dispatch` on `main` | The same checks, then publish the SHA tag, then deploy. |

Publish and deploy are separate jobs. Deploy starts only after publish succeeds, and publish starts only after tests and the image build succeed. A failed test or build does not publish and does not change the cluster.

Authentication is Workload Identity Federation. The workflow does not use a service-account JSON key and does not print tokens. `google-github-actions/auth` writes a short-lived credentials file; `gha-creds-*.json` is gitignored and excluded from the image.

## GKE deployment

Cluster: `warble-byok` (`us-central1-a`, project `green-device-505513-k4`).

The workflow updates the existing Deployment only:

```bash
kubectl set image deployment/play-frakma-web \
  web=us-central1-docker.pkg.dev/green-device-505513-k4/warble/play-web:<git-sha> \
  -n play-frakma
kubectl rollout status deployment/play-frakma-web -n play-frakma --timeout=5m
```

It then checks that ready replicas match the desired count and that the pod template image is the SHA that was just pushed.

Before `kubectl set image`, the job reads the live container image. A name of `play-web` is updated. Any other image, including an Arco `play-frakma-demo` digest, makes the job exit before it changes the Deployment. A manual run can pass `overwrite=true` to replace that image on purpose. `overwrite` does not change the container port. Push events cannot set it.

Routing is already in place and is not recreated:

- GCE Ingress `warble-demo` in namespace `warbleoss` has the only `play.frakma.io` rule.
- That rule sends traffic to Service `play-frakma-proxy` (port 80).
- The proxy serves `/healthz` and `/status/qdrant`, `/status/reflexion-engine`, and `/status/phoenix` itself, and proxies `/` to `play-frakma-web.play-frakma.svc.cluster.local`.

`k8s/play-web/deployment.yaml` records the Namespace, Deployment, and Service. It does not contain an Ingress. The image field in that file is the placeholder `play-web:git-sha`. Do not `kubectl apply` that placeholder over the live Deployment. The workflow never applies an Ingress.

The Deployment rolling update is `maxSurge: 25%` and `maxUnavailable: 25%`. With one replica that is one extra pod and zero unavailable, so the new pod becomes Ready before the previous pod is removed.

## Permissions and secrets

No new GitHub Actions secrets are required. Names only:

| Name | Use |
|---|---|
| Workload Identity Provider `projects/625038861541/locations/global/workloadIdentityPools/github-pool/providers/github-provider` | GitHub OIDC trust for `repository_owner == warbletech` |
| Service account `github-deployer@green-device-505513-k4.iam.gserviceaccount.com` | Identity the workflow impersonates |
| `roles/iam.workloadIdentityUser` on that service account for principal `principalSet://iam.googleapis.com/projects/625038861541/locations/global/workloadIdentityPools/github-pool/attribute.repository/warbletech/warble-oss` | Allows this repository to impersonate the deployer |
| `roles/artifactregistry.writer` on the deployer | Push to Artifact Registry |
| `roles/container.developer` on the deployer | `get-credentials` and `kubectl set image` |
| `roles/artifactregistry.reader` on `625038861541-compute@developer.gserviceaccount.com` | Node pull of the image. The Deployment has no `imagePullSecrets`. |
| GitHub environment `production` | Deploy job environment. It has no required reviewers in this repo. |

These existing repo secrets belong to the Azure workflow and are not read by this one: `ACR_USERNAME`, `ACR_PASSWORD`, `AZURE_CREDENTIALS`, `AZURE_CLIENT_ID`, `AZURE_TENANT_ID`, `AZURE_SUBSCRIPTION_ID`, `AKS_RESOURCE_GROUP`, `AKS_CLUSTER_NAME`, `KUBECONFIG_B64`.

## Rollback

List ReplicaSets, then point the container back at a previous immutable tag:

```bash
kubectl rollout history deployment/play-frakma-web -n play-frakma
kubectl rollout undo deployment/play-frakma-web -n play-frakma
kubectl rollout status deployment/play-frakma-web -n play-frakma --timeout=5m
```

Or set a known-good image explicitly. The page that was live before the play-web rollout used:

```text
us-central1-docker.pkg.dev/green-device-505513-k4/warble/play-frakma-demo:v2
```

```bash
kubectl set image deployment/play-frakma-web \
  web=us-central1-docker.pkg.dev/green-device-505513-k4/warble/play-frakma-demo:v2 \
  -n play-frakma
```

Do not change Ingress `warble-demo` or the Cloudflare record for `play.frakma.io` as part of a rollback.

## Verify the live page

```bash
curl -fsSI https://play.frakma.io/
curl -fsS https://play.frakma.io/healthz
curl -fsS https://play.frakma.io/ | grep 'play.frakma.io: FRAKMA demo stack'
curl -fsS -o /dev/null -w 'tls=%{ssl_verify_result} http=%{http_code}\n' https://play.frakma.io/
curl -s -o /dev/null -w '%{http_code}\n' https://play.frakma.io/status/qdrant
curl -s -o /dev/null -w '%{http_code}\n' https://play.frakma.io/status/reflexion-engine
curl -s -o /dev/null -w '%{http_code}\n' https://play.frakma.io/status/phoenix
```

`tls=0` means the certificate verified. The HTML title is `play.frakma.io: FRAKMA demo stack`. `/healthz` returns `ok`. The three `/status/` routes stay on the proxy and should stay HTTP 200.

The deploy workflow does not use that public curl as a gate. GitHub-hosted runners receive HTTP 403 from Cloudflare, which is not an application failure. The gate port-forwards Service `play-frakma-proxy` in namespace `warbleoss` (service port 80, container port 8080) and sends `Host: play.frakma.io`. That Service is the backend of GCE Ingress `warble-demo`. The cluster has no `ingress-nginx` controller Service. A failed port-forward prints its full log, the Service, and the endpoints. For a few seconds after rollout, kube-proxy may not yet program the `play-frakma-web` ClusterIP, and the proxy answers `GET /` with HTTP 502. The gate retries 502, 503, and 504. HTTP 200 with any other page fails on the first response.

In-cluster:

```bash
kubectl get deploy play-frakma-web -n play-frakma
kubectl get pods -n play-frakma -l app=play-frakma-web
kubectl get ingress warble-demo -n warbleoss
```

## reflexion-play / phoenix-play hosts (#135)

`services.json` points reflexion-engine and Phoenix at
`https://reflexion-play.frakma.io/` and `https://phoenix-play.frakma.io/`.
Those names stay NXDOMAIN until Cloudflare DNS, the `warble-demo` Ingress
rules, and the `play-frakma-proxy` server blocks are applied (live steps; not
part of the image deploy). Nested `*.play.frakma.io` names are not used: free
Universal SSL only covers `*.frakma.io`.

Repo-side artifacts (not applied by this workflow):

- `k8s/play-web/ingress-play-subhosts-patch.json`
- `k8s/play-web/play-subhosts-proxy.yaml`
- `scripts/play/subhosts-dns.sh` (`plan` by default)
- `docs/play-subhosts.md`

Keep `ROUTES_LIVE=0` in the image build until those hosts resolve behind
Cloudflare Access. `ROUTES_LIVE=1 npm test` already covers the link markup (#132).
