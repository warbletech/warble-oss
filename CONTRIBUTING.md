# Contributing to FRAKMA

Thanks for considering a contribution. FRAKMA is built and maintained by [Warble Cloud](https://warblecloud.com), but the platform belongs to the community — every component is Apache 2.0, every roadmap item is open, every design decision is reviewable in a PR.

## Ways to contribute

- **File an issue** — bug reports, feature requests, doc gaps. Use the templates in `.github/ISSUE_TEMPLATE/` if they exist; otherwise a clear title + reproduction is enough.
- **Improve the docs** — the fastest way to land a first PR. README clarifications, missing prereqs, broken links, draw.io diagram polish.
- **Add a platform component** — propose a new Argo CD app under `platform/<component>/` (e.g. swapping in W&B for MLflow, adding Dask alongside Ray). Discuss in an issue first so we can agree on the scope.
- **Extend the operator** — new fields on the `WarbleApp` CRD, additional reconcilers, status condition improvements. See `operator/README.md` for the controller layout.
- **Reference DAGs** — drop a useful Airflow DAG in `dags/` with a short comment block explaining the use case.

## Local setup

You need:

- A Kubernetes cluster (k3d / kind for local). The production reference is AKS (`infra/azure/aks`). GKE and EKS modules are skeletons, not the only deploy target.
- `kubectl`, `helm`, `tofu` (or `terraform`)
- `go` ≥ 1.22 if you're touching the operator
- `python` ≥ 3.10 if you're touching DAGs

Bootstrap a local stack:

```bash
k3d cluster create frakma-dev --servers 1 --agents 2
kubectl apply -f k8s/namespaces/namespaces.yaml
helm install argocd argo/argo-cd -n argocd --create-namespace -f platform/argocd/values.yaml
kubectl apply -f platform/argocd/app-of-apps.yaml -n argocd
```

Operator dev loop:

```bash
cd operator
make manifests           # regenerate CRD YAML from Go types
make generate            # regenerate deepcopy
make run                 # run the controller locally against your kubeconfig
```

## Pull request guidelines

- One logical change per PR. Bundle related commits, don't bundle unrelated ones.
- Title format: `<type>(<scope>): <summary>` — e.g. `feat(operator): add HPA reconciler`, `docs(readme): clarify GPU pool autoscaling`.
- Conventional types we use: `feat`, `fix`, `docs`, `chore`, `refactor`, `test`, `ci`.
- For operator changes: run `make manifests generate test` and commit any regenerated files.
- For platform component changes: include the Argo CD `Application` manifest and explain the values you set.
- Link the issue you're closing in the PR description — `Closes #123`.

## Review expectations

Maintainers aim to triage new PRs within 3 business days. Larger changes (new components, CRD additions) may take longer because they need a design discussion first. If a PR sits idle for >2 weeks, ping in the issue thread — it's almost certainly a maintainer dropping the ball, not a rejection.

## Code of conduct

Be excellent. Disagree about technical decisions, never about people. We follow the [Contributor Covenant 2.1](https://www.contributor-covenant.org/version/2/1/code_of_conduct/).


## Developer Certificate of Origin (DCO)

Contributions are accepted under the
[Developer Certificate of Origin 1.1](https://developercertificate.org/).
Sign off every commit to certify it:

```bash
git commit -s -m "docs: describe the change"
# adds: Signed-off-by: Your Name <you@example.com>
```

If you forgot, run `git commit --amend -s` (or `git rebase --signoff main`) and
force-push your branch. There is no CLA. Sign-off is separate from commit
*signing* (GPG/SSH). Automated sign-off checks may not be enabled in every
repository yet; maintainers will still ask for it in review.

## Governance

See [GOVERNANCE.md](GOVERNANCE.md), [MAINTAINERS.md](MAINTAINERS.md) and [ROADMAP.md](ROADMAP.md).

## License

By submitting a contribution you certify the DCO above and agree it will be released under the [Apache License 2.0](LICENSE) that covers the rest of the repository.

## Where to find us

- **Issues:** https://github.com/warbletech/warble-oss/issues
- **Discussions:** https://github.com/warbletech/warble-oss/discussions (enable via repo settings if not yet on)
- **Email:** contact@warblecloud.com (slow but read)
