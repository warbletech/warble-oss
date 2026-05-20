---
name: Bug report
about: Something in the FRAKMA stack doesn't work as expected
labels: bug
---

**What is wrong?**

<!-- Describe the bug clearly. Include the component (operator, a specific
platform app, a CRD, a DAG, a Helm value, …) and the file path if known. -->

**Reproduction**

<!-- Minimal steps. Include the kubectl/helm commands you ran, the manifest
you applied, and the version of FRAKMA (commit SHA on main) you're on. -->

```bash
# example
kubectl apply -f ...
```

**Expected behavior**

<!-- What did you expect to happen? -->

**Actual behavior**

<!-- What happened instead? Logs, events, status conditions are useful. -->

```
# paste relevant output (kubectl describe / kubectl logs / argocd app get)
```

**Environment**

- FRAKMA commit / branch:
- Kubernetes version (`kubectl version --short`):
- Cluster type (AKS / GKE / EKS / k3d / kind / other):
- Component versions if relevant (operator image tag, MLflow chart version, …):

**Anything else?**

<!-- Workarounds you've tried, suspected root cause, links to related issues. -->
