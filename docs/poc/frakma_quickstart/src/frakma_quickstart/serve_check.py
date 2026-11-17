"""Fail `mlflow models serve` with an install hint when uvicorn or fastapi is missing.

Imported from frakma_quickstart.pth at interpreter startup. The hook only
runs when MLflow loads its models CLI, so other Python commands are unchanged.
"""

import importlib.machinery
import importlib.util
import os
import shutil
import sys
import sysconfig

_MESSAGE = (
    "mlflow models serve needs uvicorn and fastapi.\n"
    "'pip install mlflow' does not install them.\n"
    "From this activated venv run: pip install uvicorn fastapi\n"
    "Or install the Iris pin: pip install -r docs/poc/requirements-iris.txt\n"
)


def ensure_interpreter_bin_on_path():
    """Put this interpreter's bin directory on PATH.

    ``venv/bin/mlflow`` runs with the venv Python even when the shell
    never activated the venv. MLflow then starts ``uvicorn`` by name.
    That lookup uses PATH, which still omits ``venv/bin`` until the
    shell is activated. Adding the directory here lets the subprocess
    see the same executables as this interpreter.
    """
    bindir = sysconfig.get_path("scripts") or os.path.dirname(os.path.abspath(sys.executable))
    current = os.environ.get("PATH", "")
    parts = [part for part in current.split(os.pathsep) if part]
    if bindir not in parts:
        os.environ["PATH"] = bindir if not parts else bindir + os.pathsep + current
    return bindir


def missing_serve_dependencies():
    """Return the serving packages that `mlflow models serve` cannot launch.

    MLflow runs the ``uvicorn`` executable from ``PATH``. A package that is
    installed in this interpreter but absent from ``PATH`` still exits 127.
    """
    missing = []
    if shutil.which("uvicorn") is None:
        if importlib.util.find_spec("uvicorn") is not None:
            missing.append("uvicorn (installed, but not on PATH; activate the virtualenv)")
        else:
            missing.append("uvicorn")
    if importlib.util.find_spec("fastapi") is None:
        missing.append("fastapi")
    return missing


def refuse_pickle_by_default():
    """Make `mlflow models serve` refuse pickle-format sklearn models.

    MLflow loads pickle and cloudpickle models only while
    MLFLOW_ALLOW_PICKLE_DESERIALIZATION is true, which is its default.
    The quickstart logs skops models, so it turns that default off.
    Set the variable to true yourself to serve an old pickle model.
    """
    os.environ.setdefault("MLFLOW_ALLOW_PICKLE_DESERIALIZATION", "false")
    return os.environ["MLFLOW_ALLOW_PICKLE_DESERIALIZATION"]


def report_missing(missing):
    sys.stderr.write(_MESSAGE)
    sys.stderr.write("Missing: " + " ".join(missing) + "\n")
    raise SystemExit(127)


class _ModelsCliHook:
    """Wrap the serve command after mlflow.models.cli has defined it."""

    def find_spec(self, fullname, path, target=None):
        if fullname != "mlflow.models.cli":
            return None
        sys.meta_path.remove(self)
        spec = importlib.machinery.PathFinder.find_spec(fullname, path)
        if spec is None or spec.loader is None:
            return None
        original_exec = spec.loader.exec_module

        def exec_module(module):
            original_exec(module)
            _install_serve_check(module)

        spec.loader.exec_module = exec_module
        return spec


def _install_serve_check(module):
    try:
        serve_cmd = module.commands.commands["serve"]
    except (AttributeError, KeyError):
        return
    original = serve_cmd.callback

    def serve_with_check(*args, **kwargs):
        ensure_interpreter_bin_on_path()
        refuse_pickle_by_default()
        if not kwargs.get("enable_mlserver"):
            missing = missing_serve_dependencies()
            if missing:
                report_missing(missing)
        return original(*args, **kwargs)

    serve_cmd.callback = serve_with_check


def install_hook():
    if any(isinstance(hook, _ModelsCliHook) for hook in sys.meta_path):
        return
    sys.meta_path.insert(0, _ModelsCliHook())


install_hook()
