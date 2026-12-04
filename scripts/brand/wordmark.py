# Outlines the "Morado" wordmark in Fraunces (SIL OFL) so the logo SVGs need no font.
# Usage: python3 scripts/brand/wordmark.py  -> brand/wordmark-path.json
import json, sys
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.boundsPen import BoundsPen

SRC = "site/node_modules/@fontsource-variable/fraunces/files/fraunces-latin-full-normal.woff2"
font = TTFont(SRC)
axes = {a.axisTag: a for a in font["fvar"].axes}
loc = {"wght": 380, "opsz": 144, "SOFT": 50, "WONK": 0}
font = instantiateVariableFont(font, {k: v for k, v in loc.items() if k in axes})
gs = font.getGlyphSet()
cmap = font.getBestCmap()
upm = font["head"].unitsPerEm
text = "Morado"
x = 0
parts = []
kern = -0.012 * upm  # tracking -0.012em
for ch in text:
    g = cmap[ord(ch)]
    pen = SVGPathPen(gs)
    gs[g].draw(pen)
    parts.append({"d": pen.getCommands(), "x": x})
    x += gs[g].width + kern
bp = BoundsPen(gs)
ymin, ymax = 0, 0
for ch in text:
    b = BoundsPen(gs); gs[cmap[ord(ch)]].draw(b)
    if b.bounds: ymin, ymax = min(ymin, b.bounds[1]), max(ymax, b.bounds[3])
json.dump({"upm": upm, "advance": x - kern, "ymin": ymin, "ymax": ymax, "capHeight": getattr(font["OS/2"], "sCapHeight", 0), "glyphs": parts}, open("brand/wordmark-path.json", "w"))
print("ok", upm, x, ymin, ymax, getattr(font["OS/2"], "sCapHeight", 0))
