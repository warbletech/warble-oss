"""Flag MLflow models that would be loaded with pickle.

Loading a pickle (or cloudpickle, or joblib) file runs whatever code the
file contains. Run this on a model before it crosses a trust boundary:
before registering it, before promoting a version, or before serving a
model somebody else trained.

    frakma-model-check runs:/<run_id>/model
    frakma-model-check models:/iris/3
    frakma-model-check ./mlruns/1/<run_id>/artifacts/model

It also flags skops models whose MLmodel trusts types outside a short
allowlist, because MLflow passes that list to skops when it loads the
model.

Exit status 0 means nothing was found, 1 means at least one finding,
2 means the model could not be read.
"""

import argparse
import os
import sys

PICKLE_FORMATS = {"pickle", "cloudpickle"}
PICKLE_SUFFIXES = (".pkl", ".pickle", ".joblib", ".cloudpickle")

# skops types the quickstart accepts in a model's MLmodel. MLflow passes the
# model's own skops_trusted_types list to skops at load time, so a model file
# can widen what it trusts. Extend this with FRAKMA_SKOPS_TRUSTED_TYPES
# (comma-separated) after reviewing a type.
DEFAULT_SKOPS_ALLOWLIST = {"sklearn.tree._tree.Tree"}


def skops_allowlist():
    extra = os.environ.get("FRAKMA_SKOPS_TRUSTED_TYPES", "")
    return DEFAULT_SKOPS_ALLOWLIST | {t.strip() for t in extra.split(",") if t.strip()}


def _local_model_dir(model_uri):
    if os.path.isdir(model_uri):
        return model_uri
    from mlflow.artifacts import download_artifacts

    return download_artifacts(artifact_uri=model_uri)


def _read_mlmodel(model_dir):
    import yaml

    path = os.path.join(model_dir, "MLmodel")
    with open(path, encoding="utf-8") as handle:
        return yaml.safe_load(handle) or {}


def find_pickle(model_dir):
    """Return a list of human-readable findings for one local model directory."""
    findings = []
    flavors = _read_mlmodel(model_dir).get("flavors", {})
    for name, conf in flavors.items():
        fmt = (conf or {}).get("serialization_format")
        if fmt in PICKLE_FORMATS:
            findings.append(f"flavor '{name}' uses serialization_format={fmt}")
        trusted = set((conf or {}).get("skops_trusted_types") or [])
        unreviewed = sorted(trusted - skops_allowlist())
        if unreviewed:
            findings.append(
                f"flavor '{name}' trusts skops types outside the allowlist: {', '.join(unreviewed)}"
            )
        if name == "python_function" and (conf or {}).get("python_model"):
            findings.append(
                "flavor 'python_function' stores a custom python_model "
                f"({conf['python_model']}), which MLflow loads with cloudpickle"
            )
    for root, _dirs, files in os.walk(model_dir):
        for filename in files:
            if filename.lower().endswith(PICKLE_SUFFIXES):
                rel = os.path.relpath(os.path.join(root, filename), model_dir)
                findings.append(f"artifact {rel} is a pickle-family file")
    return findings


def check(model_uri):
    return find_pickle(_local_model_dir(model_uri))


def main(argv=None):
    parser = argparse.ArgumentParser(
        prog="frakma-model-check",
        description="Exit 1 if an MLflow model would be deserialized with pickle.",
    )
    parser.add_argument("model_uri", nargs="+", help="runs:/, models:/ or a local model directory")
    args = parser.parse_args(argv)

    status = 0
    for uri in args.model_uri:
        try:
            findings = check(uri)
        except Exception as exc:  # noqa: BLE001 - report and keep going
            print(f"{uri}: cannot read model: {exc}", file=sys.stderr)
            status = max(status, 2)
            continue
        if findings:
            status = max(status, 1)
            print(f"{uri}: PICKLE")
            for finding in findings:
                print(f"  - {finding}")
            print("  Re-log the model with serialization_format='skops' (docs/poc/mlflow-skops.md).")
        else:
            print(f"{uri}: ok (no pickle)")
    return status


if __name__ == "__main__":
    sys.exit(main())
