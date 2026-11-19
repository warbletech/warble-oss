#!/usr/bin/env bash
# Preflight for `mlflow models serve`, then exec it.
# uvicorn and fastapi are not installed by `pip install mlflow`.
# Exit 127 matches the missing-command failure from the Iris validation,
# with a message that names the packages.
# venv/bin/mlflow can run without `source venv/bin/activate`. The uvicorn
# subprocess only searches PATH, so put this interpreter's bin first.
if command -v python >/dev/null 2>&1; then
  pybin=$(python -c 'import os, sys, sysconfig; print(sysconfig.get_path("scripts") or os.path.dirname(os.path.abspath(sys.executable)))')
  case ":$PATH:" in
    *":$pybin:"*) ;;
    *) PATH="$pybin${PATH:+:$PATH}"; export PATH ;;
  esac
fi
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
# Refuse pickle-format models unless the caller opted in. MLflow reads this
# variable when it loads an sklearn model saved as pickle or cloudpickle.
# Models logged by train_iris.py use skops and are not affected.
export MLFLOW_ALLOW_PICKLE_DESERIALIZATION="${MLFLOW_ALLOW_PICKLE_DESERIALIZATION:-false}"
exec mlflow models serve "$@"
