# warble-oss control plane

Index for the unified control plane and artifact supply chain tracked in
epic [#73](https://github.com/warbletech/warble-oss/issues/73). This page
records **what is in the repo today** and links each open workstream. It is
deliberately thin: sections for pieces that still wait on a decision are
placeholders until that decision is made, so this page never documents a
design nobody has agreed to.

Docs work for this page is tracked in
[#81](https://github.com/warbletech/warble-oss/issues/81).

## At a glance

| Area | Issue | State in this repo | Runbook |
|---|---|---|---|
| Rancher Manager at `rancher.frakma.io` | [#74](https://github.com/warbletech/warble-oss/issues/74) | Argo CD apps merged (`platform/argocd/apps/rancher*.yaml`) | [`platform/rancher/README.md`](../../platform/rancher/README.md) |
| Rancher login through Dex OIDC | [#75](https://github.com/warbletech/warble-oss/issues/75) | GitOps half merged (Dex `rancher` client, client-secret ExternalSecret, `authconfig.yaml`, `rbac.yaml`). Activation and group bindings need `rancher.frakma.io` DNS and cluster access | [`platform/rancher/README.md` → SSO](../../platform/rancher/README.md#sso--dex-oidc-75) |
| Import clusters into Rancher | [#76](https://github.com/warbletech/warble-oss/issues/76) | Not started; needs cluster access | — |
| Container images → GHCR (build, sign, SBOM, attest) | [#79](https://github.com/warbletech/warble-oss/issues/79) | Not started; **signing strategy undecided** | — |
| Helm charts as OCI on GHCR | [#78](https://github.com/warbletech/warble-oss/issues/78) | Not started; inherits #79 signing choice | — |
| Python wheels / Go binaries → GitHub Releases | [#83](https://github.com/warbletech/warble-oss/issues/83) | Not started; public/private split per package undecided | — |
| Image + dependency scanning gates | [#84](https://github.com/warbletech/warble-oss/issues/84) | Not started; **Trivy-only vs Trivy + Snyk undecided** | — |
| Admission-time signature verification | [#85](https://github.com/warbletech/warble-oss/issues/85) | Policy + manual Argo apps in repo (Kyverno `ImageValidatingPolicy`, Audit default, keyless/KMS parameterised). Not auto-synced. Live install and Enforce wait on #79 + review | [`platform/kyverno/README.md`](../../platform/kyverno/README.md) |
| Build cache for pipelines | [#86](https://github.com/warbletech/warble-oss/issues/86) | Image builds already use the buildx `type=gha` cache in `deploy-frakma-web.yml` / `deploy-play-web.yml` | — |
| Secure-by-design org baseline | [#87](https://github.com/warbletech/warble-oss/issues/87) | In progress (SHA-pinned actions, least-privilege workflow permissions, Dependabot) | — |
| Velero backups | [#80](https://github.com/warbletech/warble-oss/issues/80) | Not started; backend and scope to confirm | — |

## Identity (Dex)

Dex at `https://dex.frakma.io` is the single IdP for the fleet. Rancher is a
Dex static client (`rancher`, redirect `https://rancher.frakma.io/verify-auth`,
`groups` scope); Rancher layers its global roles and cluster role templates
on top of Dex groups. The group → role mapping and the one-time activation
steps live in the [Rancher runbook](../../platform/rancher/README.md#sso--dex-oidc-75).
Edge enforcement for the rest of the platform is covered by
[ADR-0002](../adr/0002-dex-sso-edge-enforcement.md).

## Open questions (do not document as decided)

These block the remaining runbooks; see the discussion on
[#73](https://github.com/warbletech/warble-oss/issues/73).

1. **Signing strategy** (#79): keyless cosign, KMS-keyed cosign, or
   GitHub-native private attestations. #78, #83 and #85 inherit it.
2. **Scanner** (#84): Trivy-only or Trivy + Snyk (`SNYK_TOKEN`).
3. **Target estate**: CI deploys are GCP/GKE-only since #140, while the
   Rancher placement in `platform/rancher/README.md` and parts of #76/#80
   still assume AKS. Confirm before writing cluster-import and backup runbooks.
4. **Registry / repo org**: the epic names `warble-platform`, but the repo
   lives at `github.com/warbletech/warble-oss` (`warble-tech/...` and
   `warble-platform/...` both redirect there).

## Still to write (#81)

- Architecture diagram for this page under `docs/architecture/`.
- Runbooks: cluster import (#76), GHCR registry + signing ops (#79/#78),
  Velero restore (#80).
- Publishing guide for images, charts, Python and Go artifacts, including the
  signature-verify flow (#79/#83).
- Argo CD `repoURL` values in `platform/argocd/` (and the Airflow git-sync
  repo in `platform/airflow/values.yaml`) use
  `https://github.com/warbletech/warble-oss.git`. Those Applications are
  manual: `syncPolicy.automated` is omitted until a human registers
  repository credentials for that exact URL and completes one sync.
  Argo matches credentials by URL. The previous `warble-tech/warble-oss`
  URL only redirects. Chart-only apps (cert-manager, Dex, ingress-nginx,
  and the others) keep automated sync.
