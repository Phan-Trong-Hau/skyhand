# PyInstaller: the server and its page, with Python, as the directory dist/sidecar/skyhand,
# and the licences of all that as dist/THIRD_PARTY_NOTICES.txt.
import importlib
import sys
import sysconfig
from pathlib import Path

root = Path(SPECPATH).parent
sys.path.insert(0, SPECPATH)
import notices  # noqa: E402


def anonymous_sysconfig(folder: Path) -> Path:
    """uv writes the folder of its Python, in the user's home, into the module of build settings.
    Zoneinfo and others read that module, so the package gets it with another folder."""
    name = sysconfig._get_sysconfigdata_name()
    text = repr(importlib.import_module(name).build_time_vars)
    for private in (sys.base_prefix, str(Path.home())):
        text = text.replace(private, "/usr")
    folder.mkdir(parents=True, exist_ok=True)
    (folder / f"{name}.py").write_text(f"build_time_vars = {text}\n")
    return folder


# What installing leaves next to a package's METADATA: direct_url.json has the build's folder.
def is_installers(name: str) -> bool:
    path = Path(name)
    return path.parent.suffix == ".dist-info" and path.name not in {"METADATA", "entry_points.txt"}


# Every Linux desktop has these, and Python packages are built to use the system's. Copies would
# come from the build machine, and libstdc++ under the GPL.
SYSTEM = {"libstdc++.so.6", "libgcc_s.so.1", "libz.so.1"}

analysis = Analysis(
    [str(root / "packaging" / "sidecar.py")],
    pathex=[str(anonymous_sysconfig(Path(workpath) / "sysconfig")), str(root / "src")],
    datas=[(str(root / "web" / "dist"), "web/dist")],
    # server_options() names it in a string only.
    hiddenimports=["uvicorn.protocols.websockets.websockets_sansio_impl"],
    # _dbm is Berkeley DB, whose licence asks for the source of every program that uses it.
    # From pytest on: only there for the tests.
    excludes=["tkinter", "setuptools", "pygments", "_dbm", "_gdbm"]
    + ["pytest", "_pytest", "httpx", "httpcore"],
)
analysis.datas = [entry for entry in analysis.datas if not is_installers(entry[0])]
analysis.binaries = [entry for entry in analysis.binaries if entry[0] not in SYSTEM]
(root / "dist" / "THIRD_PARTY_NOTICES.txt").write_text(
    notices.for_app(entry[0] for entry in [*analysis.pure, *analysis.binaries]), encoding="utf-8"
)
exe = EXE(
    PYZ(analysis.pure),
    analysis.scripts,
    exclude_binaries=True,
    name="skyhand",
    console=True,
    upx=False,
)
COLLECT(exe, analysis.binaries, analysis.datas, name="skyhand", upx=False)
