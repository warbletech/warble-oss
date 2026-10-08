#!/usr/bin/env bash
# Preflight for `mlflow models serve`, then exec it.
# uvicorn and fastapi are not installed by `pip install mlflow`.
# Exit 127 matches the missing-command failure from the Iris validation,
# with a message that names the packages.
missing=()
if ! command -v uvicorn >/dev/null 2>&1; then
  missing+=(uvicorn)
fi
if ! python -c "import fastapi" >/dev/null 2>&1; then
  missing+=(fastapi)
fi
if [[ ${#missing[@]} -gt 0 ]]; then
  echo "mlflow models serve needs uvicorn and fastapi." >&2
  echo "'pip install mlflow' does not install them." >&2
  echo "From this activated venv run: pip install uvicorn fastapi" >&2
  echo "Or install the Iris pin: pip install -r docs/poc/requirements-iris.txt" >&2
  echo "Missing: ${missing[*]}" >&2
  exit 127
fi
exec mlflow models serve "$@"
