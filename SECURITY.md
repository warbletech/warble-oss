# Security Policy

## Scope

This repository (`warble-oss`) contains the FRAKMA platform stack —
the Argo CD app-of-apps manifests, Helm values for upstream components
(Airflow, MLflow, KServe, KubeRay, OpenFaaS, Argo CD, cert-manager,
ingress-nginx), the `WarbleApp` operator and CRDs, reference DAGs, and
the OpenTofu/Terraform IaC under `infra/`.

It does **not** contain the closed-source Reflexion engine, the
cockpit frontend, or any production secrets. Vulnerabilities in those
should be reported privately to the same address below.

## Reporting a vulnerability

**Do not open a public GitHub issue for security vulnerabilities.**

Email **[security@warblecloud.com](mailto:security@warblecloud.com)**
with subject line `[SECURITY] warble-oss — <brief description>` and:

- Description of the vulnerability and the component affected
  (operator / a specific platform app / CRD / Helm values, etc.)
- Reproduction steps, ideally with a minimal manifest or PoC
- Impact assessment (information disclosure, RCE, privilege escalation, …)
- Your name + affiliation if you want credit in the advisory

If you'd prefer encrypted email, request our PGP key at the same address
and we'll respond with the public key.

## What to expect

| When                             | What                                                                  |
| -------------------------------- | --------------------------------------------------------------------- |
| Within 2 business days           | Acknowledgement that we received your report                          |
| Within 5 business days           | Initial triage — severity assessment + whether we accept the finding  |
| Within 30 days (Critical / High) | Fix released + advisory published                                     |
| Within 90 days (Medium / Low)    | Fix released + advisory published                                     |

We follow [coordinated disclosure][cd]: please give us time to ship a
fix before publishing details. If you don't hear back within the SLA,
escalate to [legal@warblecloud.com](mailto:legal@warblecloud.com).

[cd]: https://en.wikipedia.org/wiki/Coordinated_disclosure

## Supported versions

FRAKMA is delivered as a GitOps stack — versions track the upstream
component releases pinned in each `platform/<component>/values.yaml`.
The repo's `main` branch is the only "supported" branch; we don't backport
fixes to older revisions.

If you're running a pinned older commit and want a security fix backported,
say so in the report and we'll consider it case-by-case.

## What's in scope

- The operator (`operator/`) and its CRDs (`operator/api/`)
- Helm values pinned in `platform/<component>/` (we own the configuration;
  vulnerabilities in upstream components themselves should also be reported
  to their projects)
- Reference DAGs in `dags/`
- Terraform / OpenTofu modules in `infra/`
- ArgoCD app manifests in `platform/argocd/apps/`

## What's out of scope

- Vulnerabilities in upstream projects (Airflow, MLflow, KServe, Ray,
  OpenFaaS, Argo CD, etc.) — report those to the respective projects
- Issues that require the attacker to already have cluster-admin
- DoS via legitimate-but-resource-intensive workloads (configure quotas)
- Findings from automated scanners without a working PoC

## Hall of fame

Researchers who report valid findings will be credited in the
[security advisories](https://github.com/warble-platform/warble-oss/security/advisories)
unless they request anonymity.
