"""Draw the PNGs from the SVGs, and the ring on its own, which the site uses as a mask.

uv run --no-project --with resvg-py python assets/logo/render.py
"""

import re
from pathlib import Path

import resvg_py

HERE = Path(__file__).parent


def png(svg: str, size: int, name: str) -> None:
    image = resvg_py.svg_to_bytes(svg_string=svg, width=size, height=size)
    (HERE / f"{name}-{size}.png").write_bytes(bytes(image))


logo = (HERE / "skyhand.svg").read_text()
for size in (16, 32, 64, 128, 256, 512, 1024):
    png(logo, size, "skyhand")
mono = (HERE / "skyhand-mono.svg").read_text()
for name in ("black", "white"):
    for size in (16, 32, 64):
        png(mono.replace("currentColor", name), size, f"skyhand-mono-{name}")
bare = re.sub(r"<(rect|circle)[^>]*/>", "", logo).replace("0 0 512 512", "70 72 384 384")
ring = resvg_py.svg_to_bytes(svg_string=bare, width=768, height=768)
(HERE.parents[1] / "site/src/img/ring.png").write_bytes(bytes(ring))
