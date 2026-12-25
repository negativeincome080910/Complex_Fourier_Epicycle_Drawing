"""Regenerate Illinois data and cache keys with python scripts/generate_examples.py.

Install requirements.txt first. Pass --check to verify without writing files.
"""
import argparse
import hashlib
from pathlib import Path
import re
import struct
import sys

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from browser_pipeline import Drawing

N, K = 1024, 64


def encode(image):
    drawing = Drawing()
    drawing.load(image)
    outlines = drawing.detect("detailed", 200, 16)
    rows = drawing.compute(N, K, [True] * len(outlines))
    # Little-endian header, followed by fixed-size rows in Drawing.compute order.
    data = bytearray(struct.pack("<4sIII", b"EPI1", N, K, len(rows)))
    for x, y, length, values in rows:
        data.extend(struct.pack("<ddd", x, y, length))
        data.extend(values[:3*K].astype("<f8").tobytes())
        data.extend(values[3*K:].astype("<f4").tobytes())
    return bytes(data)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    check = parser.parse_args().check
    with Image.open(ROOT / "illinois.png") as source:
        assets = {ROOT / "web/presets/Illinois.bin": encode(np.array(source.convert("RGBA")))}
    digest = hashlib.sha256()
    for name in ["browser_pipeline.py", "fourier.py", "image_processing.py",
                 "sampling_contour.py", "illinois.png", "web/compute.js", "web/app.js"]:
        digest.update((ROOT / name).read_bytes())
    for data in assets.values():
        digest.update(data)
    index = ROOT / "index.html"
    version = digest.hexdigest()[:16]
    html, count = re.subn(r'(web/(?:app.js|presets/Illinois.bin)\?v=)[\w-]+',
                          lambda m: m[1]+version, index.read_text())
    if count != 2:
        raise ValueError("Expected a versioned app script and Illinois preload")
    assets[index] = html.encode()
    for path, data in assets.items():
        if check:
            if not path.exists() or path.read_bytes() != data:
                raise SystemExit(f"Outdated: {path}")
        else:
            path.parent.mkdir(exist_ok=True)
            path.write_bytes(data)
        print(path.relative_to(ROOT), len(data))


if __name__ == "__main__":
    main()
