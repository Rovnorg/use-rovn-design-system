#!/usr/bin/env python3
"""Rebuild assets/fonts/allo-static from the vendored Allo variable font.

Chromium embeds a variable font in a PDF as Type 3 outlines, which a print
shop's preflight may flag. A static TrueType instance embeds as TrueType. Needs
fonttools and brotli. Normal rendering does not run this script."""
import hashlib
import sys
from pathlib import Path

import fontTools
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

root = Path(__file__).resolve().parent.parent
source = root / "assets/fonts/allo/AlloVariableFriendly.woff2"
target = Path(sys.argv[1]) if len(sys.argv) > 1 else root / "assets/fonts/allo-static"
target.mkdir(parents=True, exist_ok=True)
for weight, style in [(400, "Regular"), (500, "Medium"), (600, "SemiBold")]:
    font = instancer.instantiateVariableFont(TTFont(source, recalcTimestamp=False), {"opsz": 12, "wght": weight})
    for record in list(font["name"].names):
        text = {1: "Allo", 2: style, 3: f"Allo {style}, static instance", 4: f"Allo {style}", 6: f"Allo-{style}", 16: "Allo", 17: style}.get(record.nameID)
        if text:
            font["name"].setName(text, record.nameID, record.platformID, record.platEncID, record.langID)
    if "STAT" in font:
        del font["STAT"]
    font.flavor = "woff2"
    file = target / f"Allo-{style}.woff2"
    font.save(file)
    print(hashlib.sha256(file.read_bytes()).hexdigest(), "", file.name)
print("fonttools", fontTools.version)
