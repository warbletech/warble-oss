## What does this PR do?

<!-- One or two sentences. What changed and why. -->

## Type of change

- [ ] Operator change (controller, CRD, RBAC)
- [ ] Platform component (Helm values, new ArgoCD app, version bump)
- [ ] Infrastructure-as-code (Terraform / OpenTofu)
- [ ] Reference DAG / workflow
- [ ] Documentation only
- [ ] CI / repo config
- [ ] Other (describe below)

## Test plan

<!-- How did you verify this works? Include:
     - kubectl/helm/argocd commands you ran
     - Output / status conditions you checked
     - Any local cluster (k3d/kind) test, or which staging env you tried it in
-->

## Checklist

- [ ] I have read [CONTRIBUTING.md](../CONTRIBUTING.md)
- [ ] The PR covers a single topic
- [ ] If touching the operator: unit tests added/updated and `make test` passes
- [ ] If touching a Helm values file: rendered with `helm template …` and reviewed the diff
- [ ] If touching an ArgoCD app: synced cleanly in a test cluster or scoped to `Synced/Healthy` after merge
- [ ] If touching IaC: `tofu plan` is clean and was reviewed in the PR
- [ ] Docs/README updated if behavior or interface changed

## Related issue

Closes #
