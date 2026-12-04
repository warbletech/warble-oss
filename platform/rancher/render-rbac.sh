#!/usr/bin/env bash
# Render platform/rancher/rbac.yaml by substituting confirmed Dex group
# names from groups.env (see groups.env.example). Prints the manifest
# to stdout. Refuses to emit leftover placeholders or empty values.
#
# Usage:
#   ./render-rbac.sh                 # reads ./groups.env
#   ./render-rbac.sh path/to.env     # explicit env file
#   ./render-rbac.sh > rbac.rendered.yaml
set -euo pipefail

dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
template="${dir}/rbac.yaml"
env_file="${1:-${dir}/groups.env}"

if [[ ! -f "${template}" ]]; then
  echo "render-rbac: missing template ${template}" >&2
  exit 1
fi
if [[ ! -f "${env_file}" ]]; then
  echo "render-rbac: missing ${env_file}" >&2
  echo "Copy groups.env.example to groups.env and fill the three DEX_GROUP_* values from a test login." >&2
  exit 1
fi

# shellcheck disable=SC1090
set -a
# shellcheck source=/dev/null
source "${env_file}"
set +a

missing=0
for var in DEX_GROUP_ADMINS DEX_GROUP_ENGINEERING DEX_GROUP_READONLY; do
  val="${!var-}"
  if [[ -z "${val}" ]]; then
    echo "render-rbac: ${var} is empty in ${env_file}" >&2
    missing=1
  elif [[ "${val}" == *__DEX_GROUP_* ]]; then
    echo "render-rbac: ${var} still looks like a placeholder: ${val}" >&2
    missing=1
  elif [[ "${val}" == *://* ]]; then
    echo "render-rbac: ${var} should be the group claim only, without a principal prefix (got ${val})" >&2
    missing=1
  fi
done
if [[ "${missing}" -ne 0 ]]; then
  exit 1
fi

# Substitute only the three placeholders; leave the rest of the file intact.
python3 - "${template}" << 'PY'
import os, sys
path = sys.argv[1]
text = open(path, encoding="utf-8").read()
replacements = {
    "__DEX_GROUP_ADMINS__": os.environ["DEX_GROUP_ADMINS"],
    "__DEX_GROUP_ENGINEERING__": os.environ["DEX_GROUP_ENGINEERING"],
    "__DEX_GROUP_READONLY__": os.environ["DEX_GROUP_READONLY"],
}
for token, value in replacements.items():
    text = text.replace(token, value)
leftover = [tok for tok in replacements if tok in text]
if leftover:
    sys.stderr.write("render-rbac: leftover placeholders: " + ", ".join(leftover) + "\n")
    sys.exit(1)
if any(v in text for v in ("__DEX_GROUP_",)):
    # Catch any typo'd fourth placeholder.
    sys.stderr.write("render-rbac: unresolved __DEX_GROUP_* placeholder remains\n")
    sys.exit(1)
sys.stdout.write(text)
PY
