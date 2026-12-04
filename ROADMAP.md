# WarbleApp operator roadmap

A living document for the reusable Kubernetes operator in [`operator/`](operator/) (the `WarbleApp` CRD and controller). Items move between sections as they ship. If something here matters to you, open an issue.

Last reviewed: 2026-12-04.

The GitOps platform stack under `k8s/`, `platform/`, and similar paths is example and integration material. It is not the subject of this roadmap.

## Now

- Keep the operator independently buildable, testable, and installable (Makefile, Helm chart, and the Operator CI workflow).
- Finish documenting portable install: any container registry, optional `spec.nodeSelector`, optional IngressClass and cert-manager ClusterIssuer. Callers who still need the old `warble.io/pool=workload` selector or a `letsencrypt-prod` issuer must set those on the `WarbleApp`.
- Add more controller tests beyond the current unit tests and the KServe helper tests.
- Publish a versioned Helm chart and operator image to a public registry (planned; not done yet).

## Next

- Helm chart release process and tagged operator releases on a predictable cadence.
- Optional, documented integration with KServe `InferenceService` and Airflow (already in the API; needs clearer examples that do not assume Warble-internal infrastructure).
- Multi-namespace examples and a tightening of RBAC defaults.

## Later (under consideration, no commitment)

- Wider workload types if users ask for them, without turning the operator into a bundled platform.

## Not in this roadmap

Commercial Warble products and hosted services (including FRAKMA-X, hosted Warble Cloud, and commercial Reflexion offerings) are out of scope. They are not part of this open-source project.
