# PyInstaller: the server and its page, with Python, as the directory dist/sidecar/skyhand.
from pathlib import Path

root = Path(SPECPATH).parent

analysis = Analysis(
    [str(root / "packaging" / "sidecar.py")],
    pathex=[str(root / "src")],
    datas=[(str(root / "web" / "dist"), "web/dist")],
    # server_options() names it in a string only.
    hiddenimports=["uvicorn.protocols.websockets.websockets_sansio_impl"],
    excludes=["tkinter", "setuptools", "pygments"],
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
