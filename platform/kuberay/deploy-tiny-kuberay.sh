#!/usr/bin/env bash
set -euo pipefail

# deploy-tiny-kuberay.sh
# Deploys/updates the KubeRay cluster with support for Avirka tiny-LLM training (tiny-workers group, reduced resources for critic-tiny etc.)
# Can be run from any directory.
#
# Usage: platform/kuberay/deploy-tiny-kuberay.sh [namespace]

NS=${1:-kuberay}
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

echo "=== Deploying KubeRay for Avirka Tiny-LLM (critic-tiny etc.) ==="
echo "Namespace: $NS"

# Apply the raycluster with tiny support (assumes raycluster.yaml is updated with tiny-workers)
kubectl apply -f "$HERE/raycluster.yaml" -n "$NS"

echo "KubeRay cluster applied/updated with tiny-workers profile."
echo "See raycluster.yaml comments for tiny config usage with warble-brain avirka_train DAG."
echo "For full platform, also apply other yamls in platform/ as needed."
echo "Done."
