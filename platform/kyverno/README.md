# Admission-time signature + provenance verification (#85)

Kyverno `ImageValidatingPolicy` that verifies Cosign signatures and a
signed SLSA provenance attestation on **first-party images only**. Part of
epic [#73](https://github.com/warbletech/warble-oss/issues/73).

This directory is **GitOps material, not a live install**. Nothing here is
under `platform/argocd/apps/`, so merging it does not install a controller
or apply a policy. Do not `kubectl apply`, `helm install`, or Argo-sync
these files until a reviewer agrees to the live step.

## Why Kyverno

[#85](https://github.com/warbletech/warble-oss/issues/85) asked for
Sigstore policy-controller, Kyverno, or Ratify + Gatekeeper, matching the
#79 signing strategy. Kyverno 1.20 fits the existing Argo CD Helm
app-of-apps pattern, ships `ImageValidatingPolicy` (the 1.20 replacement
for `ClusterPolicy` `verifyImages`), and has a CLI we can run on
GitHub-hosted runners without a cluster.

The attestor is parameterised for the two Cosign options still open on
#79: **keyless** and **KMS-keyed**. GitHub-native artifact attestations
are not wired here — they need GitHub Enterprise Cloud for this private
repo (the org is on Team; see the note on #79). If that path is chosen,
this policy will need a follow-up.

## Files

| Path | Purpose |
|---|---|
| `values.yaml` | Upstream Kyverno chart values (chart 3.10.0 / app v1.20.0) |
| `policies/` | Helm chart that renders `ImageValidatingPolicy` |
| `policies/values.yaml` | Policy defaults: Audit, keyless template, image globs, exclusions |
| `applications/kyverno.yaml` | Argo `Application` for the controller (**manual sync**) |
| `applications/kyverno-policies.yaml` | Argo `Application` for the policy chart (**manual sync**) |
| `breakglass/policyexception.yaml` | Emergency `PolicyException` template — do not apply yet |
| `imagepullsecret/external-secret.yaml` | GHCR pull-secret shape — do not apply, no token is created |
| `tests/` | Render tests + optional `kyverno` CLI checks |

## Defaults (intentionally conservative)

- `validationActions: [Audit]` — failures are reported, Pods are not blocked.
- `failurePolicy: Ignore` — a Kyverno outage does not block the API server.
- `mutateDigest: false` — Audit will not rewrite image tags on live Pods.
- First-party image globs only:
  - `ghcr.io/warble-platform/*` (target registry in #73 / #79)
  - `ghcr.io/warbletech/*` (org the repo actually lives under)
  - `us-central1-docker.pkg.dev/green-device-505513-k4/warble/*` (images in tree today)
- System / control-plane namespaces excluded (`kube-system`, `kyverno`,
  `argocd`, `cattle-*`, `cert-manager`, `ingress-nginx`, and others listed
  in `policies/values.yaml`). Application namespaces (`frakma`, `mlflow`,
  `reflexion`, …) are in scope.
- Break-glass: label a Pod or Namespace `warble.io/admission-exempt=true`.

`signing.method` defaults to `keyless` so the chart can be rendered and
tested without a KMS key. **That is a template default, not a #79
decision.** Do not treat it as the production signing choice.

## Switching attestor after #79

Keyless (no KMS key, signs through Sigstore Fulcio; entries go to the
**public** Rekor log — the metadata-leak concern on #79):

```bash
# already the chart default; tighten subjectRegExp to the chosen org/repo/workflow
helm template warble-image-verify platform/kyverno/policies \
  --set signing.method=keyless
```

KMS (private, but needs a key that is **not** created by this PR):

```bash
helm template warble-image-verify platform/kyverno/policies \
  --set signing.method=kms \
  --set signing.kms.uri='gcpkms://projects/PROJECT/locations/LOCATION/keyRings/RING/cryptoKeys/KEY'
```

Set the same values in `policies/values.yaml` (or as Helm parameters on
the `kyverno-policies` Application) in a follow-up PR once the URI exists.

## Switching Audit → Enforce (Deny)

Do this only after all of: #79 is decided, first-party images are signed
and carry provenance, the controller + policy have run in Audit on the
target namespaces, and PolicyReports are clean.

1. Confirm Audit is quiet for the images you are about to enforce.
2. In a follow-up PR, set in `policies/values.yaml`:
   - `validationActions: [Deny]`
   - `mutateDigest: true` (pin admitted images to digests)
   - consider `failurePolicy: Fail` (a Kyverno outage then fails closed)
3. Roll out **namespace by namespace**, as #85 asks: Audit (done by
   default) → `frakma.io` plane (`frakma`, `frakma-frontend`, …) →
   reflexion / FinOps namespaces → cluster-wide. The simplest way is a
   second, namespaced copy of the policy, or a temporary extra
   `excludeNamespaces` entry that you shrink over time. Do not flip the
   cluster-wide policy to Deny on day one.
4. Keep the break-glass path documented below ready.

## Break-glass

While the policy is in Audit, exemptions are unnecessary (nothing is
blocked). Once it is in Deny:

- **Preferred:** `kubectl label pod -n <ns> <pod> warble.io/admission-exempt=true`
  (or label the Namespace). Remove the label when the incident is over.
- **Named object:** copy `breakglass/policyexception.yaml`, fill in the
  namespace and Pod name, apply, then delete the exception when done.

A standing exemption is a hole in admission verification.

## Private GHCR pull

Private packages need a pull credential in workload namespaces **and** a
copy in `kyverno` (ImageValidatingPolicy does not read a Pod's
`imagePullSecrets`). `imagepullsecret/external-secret.yaml` is the shape
for an ExternalSecret; it is not applied, and this PR does not create a
GitHub App, PAT, or store entry. Wire it in a later PR after the token
and secret store are agreed.

If Kyverno must fetch from private GHCR or Artifact Registry, set on the
policy chart:

```yaml
credentials:
  providers: [github, google]
  secrets: [ghcr-pull]
```

Secrets must live in the `kyverno` namespace.

## Live install (later, needs an explicit yes)

Cost / blast radius, so this is not done in this PR:

1. Copy `applications/kyverno.yaml` into `platform/argocd/apps/` **without**
   enabling automated sync. Sync once by hand. Kyverno runs a few
   controller replicas on `warble.io/pool: workload`. There is no extra
   cloud SKU, but the workload pool has been tight (other components were
   scaled to 0 to save CPU).
2. Sync `applications/kyverno-policies.yaml` after the CRDs are present.
   Leave Audit in place.
3. Watch PolicyReports. Unsigned first-party images will fail Audit until
   #79 signs them — expected.
4. Only then consider Enforce, per the section above.

## Local checks

```bash
# render tests (helm + Python; no cluster)
python3 -m pip install pyyaml
platform/kyverno/tests/run.sh

# optional: same tests plus kyverno CLI skip-scope checks
# (install https://github.com/kyverno/kyverno/releases tag v1.20.0)
```

These run on GitHub-hosted runners in `.github/workflows/ci.yml`.
