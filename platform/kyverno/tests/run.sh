#!/usr/bin/env bash
# Local / CI checks for platform/kyverno. No cluster, no image push, no KMS.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
TESTS="$(cd "$(dirname "$0")" && pwd)"
CHART="$ROOT/policies"
RENDER_DIR="$TESTS/.rendered"

need() {
  command -v "$1" >/dev/null 2>&1 || {
    echo "missing required command: $1" >&2
    exit 1
  }
}

need helm
need python3

echo "== helm lint"
helm lint "$CHART"

echo "== render tests"
python3 "$TESTS/render_test.py"

mkdir -p "$RENDER_DIR"
helm template warble-image-verify "$CHART" >"$RENDER_DIR/policy-keyless.yaml"
helm template warble-image-verify "$CHART" \
  --set signing.method=kms \
  --set signing.kms.uri='gcpkms://projects/example/locations/us-central1/keyRings/ring/cryptoKeys/key' \
  >"$RENDER_DIR/policy-kms.yaml"

if ! command -v kyverno >/dev/null 2>&1; then
  echo "kyverno CLI not on PATH; skipping CLI tests (install v1.20.0)"
  exit 0
fi

explain() {
  local policy="$1" pod="$2" ns="$3" log="$4"
  kyverno apply "$policy" \
    --resource "$TESTS/resources/$pod" \
    --resource "$TESTS/resources/$ns" \
    --continue-on-fail --explain >"$log" 2>&1 || true
  cat "$log"
}

# Guard against a schema change that makes the CLI silently drop the policy
# ("Applying 0 policy rule(s)") the way an unknown field used to.
echo "== kyverno apply (load + skip-scope checks)"
explain "$RENDER_DIR/policy-keyless.yaml" pod-third-party.yaml namespace-frakma.yaml "$RENDER_DIR/explain-third-party.log"
if ! grep -q 'Applying 1 policy rule' "$RENDER_DIR/explain-third-party.log"; then
  echo "kyverno CLI did not load ImageValidatingPolicy (schema mismatch?)" >&2
  exit 1
fi
if grep -q 'skipping invalid YAML file' "$RENDER_DIR/explain-third-party.log"; then
  echo "kyverno CLI rejected the rendered policy" >&2
  exit 1
fi
if ! grep -q 'VERDICT    PASS' "$RENDER_DIR/explain-third-party.log"; then
  echo "third-party image should PASS (not matched by image globs)" >&2
  exit 1
fi

explain "$RENDER_DIR/policy-keyless.yaml" pod-system.yaml namespace-kube-system.yaml "$RENDER_DIR/explain-system.log"
if ! grep -q 'namespace "kube-system" does not satisfy the policy'\''s namespaceSelector' "$RENDER_DIR/explain-system.log"; then
  echo "kube-system Pod should be skipped by namespaceSelector" >&2
  exit 1
fi

explain "$RENDER_DIR/policy-keyless.yaml" pod-breakglass.yaml namespace-frakma.yaml "$RENDER_DIR/explain-breakglass.log"
if ! grep -q 'match condition "not-breakglass-pod" did not pass' "$RENDER_DIR/explain-breakglass.log"; then
  echo "break-glass Pod should be skipped by matchConditions" >&2
  exit 1
fi

# KMS render must also load (no registry call: third-party only).
explain "$RENDER_DIR/policy-kms.yaml" pod-third-party.yaml namespace-frakma.yaml "$RENDER_DIR/explain-kms-third-party.log"
if grep -q 'skipping invalid YAML file' "$RENDER_DIR/explain-kms-third-party.log"; then
  echo "kyverno CLI rejected the KMS-rendered policy" >&2
  exit 1
fi
if ! grep -q 'Applying 1 policy rule' "$RENDER_DIR/explain-kms-third-party.log"; then
  echo "KMS-rendered policy did not load" >&2
  exit 1
fi

echo "== kyverno test"
kyverno test "$TESTS" --file-name kyverno-test.yaml

echo "Done."
