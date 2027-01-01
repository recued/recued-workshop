"""Unpack verified binary wheels into Workshop's private, relocatable Python.
Runs with -I -S before enabling any third-party imports. No pip or build scripts.
"""
from pathlib import Path
import shutil
import sys
import sysconfig
import tarfile
import zipfile

root = Path(sys.executable).resolve().parents[0 if sys.platform == "win32" else 1]
site = Path(sysconfig.get_path("platlib")).resolve()
if not site.is_relative_to(root):
    raise RuntimeError("Expected a private Python")
site.mkdir(parents=True, exist_ok=True)
for package in sys.argv[1:]:
    if package.endswith(".whl"):
        with zipfile.ZipFile(package) as wheel:
            wheel.extractall(site)
        # A wheel can keep some of its files apart that belong here, too. On Windows that is a library without which nothing starts.
        for apart in [*site.glob("*.data/platlib"), *site.glob("*.data/purelib")]:
            shutil.copytree(apart, site, dirs_exist_ok=True)
            shutil.rmtree(apart)
    else:
        # The models package is distributed as a source archive. Its package
        # directory already contains the trained weights and their path helpers.
        with tarfile.open(package, "r:gz") as archive:
            for member in archive:
                if not member.isfile():
                    continue
                parts = Path(member.name).parts[1:]
                if not parts or parts[0] not in ("face_recognition_models", "LICENSE", "README.rst"):
                    continue
                target = site.joinpath(*parts) if len(parts) > 1 else site / "face_recognition_models" / parts[0]
                if not target.resolve().is_relative_to(site):
                    raise RuntimeError("Invalid model path")
                target.parent.mkdir(parents=True, exist_ok=True)
                with archive.extractfile(member) as source, target.open("wb") as output:
                    shutil.copyfileobj(source, output)
