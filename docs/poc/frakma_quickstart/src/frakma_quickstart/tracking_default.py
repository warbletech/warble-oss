"""Point a fresh quickstart at SQLite unless a tracking URI is already set.

The filesystem store (./mlruns) warns on MLflow 3.11. The cluster chart
uses Postgres. This module only fills the gap for the laptop quickstart.
"""

import os

SQLITE_URI = "sqlite:///mlflow.db"


def use_sqlite_when_unset():
    """Set MLFLOW_TRACKING_URI to the local SQLite file when it is empty."""
    if os.environ.get("MLFLOW_TRACKING_URI"):
        return os.environ["MLFLOW_TRACKING_URI"]
    os.environ["MLFLOW_TRACKING_URI"] = SQLITE_URI
    return SQLITE_URI


use_sqlite_when_unset()
