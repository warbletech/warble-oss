"""Install a site hook so `mlflow models serve` checks for uvicorn and fastapi."""

import os
from sysconfig import get_paths

from setuptools import setup
from setuptools.command.develop import develop
from setuptools.command.install_lib import install_lib

PTH_NAME = "frakma_quickstart.pth"
PTH_BODY = (
    "import frakma_quickstart.serve_check\n"
    "import frakma_quickstart.tracking_default\n"
)


def _write_pth(directory: str) -> None:
    os.makedirs(directory, exist_ok=True)
    with open(os.path.join(directory, PTH_NAME), "w", encoding="utf-8") as handle:
        handle.write(PTH_BODY)


class InstallLib(install_lib):
    def run(self):
        super().run()
        _write_pth(self.install_dir)


class Develop(develop):
    def run(self):
        super().run()
        _write_pth(get_paths()["purelib"])


setup(cmdclass={"install_lib": InstallLib, "develop": Develop})
