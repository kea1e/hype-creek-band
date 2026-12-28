#!/usr/bin/env python3
"""Public carousel copies of the officially sourced brand/venue marks (local preview only).

Inputs are the untouched official files in assets/source/logos-official-sol/ (gitignored;
URLs, bytes and SHA-256 recorded by the collector in docs/internal/brand-assets-sol/).
Outputs go to public/media/logos/. Nothing is recoloured, redrawn or stretched:
  - rasters: cropped to their visible (alpha) bounds, scaled uniformly, re-encoded to WebP
    with all metadata (XMP, DPI, EXIF) dropped
  - SVGs: XML prolog, comments, editor ids and data-* attributes removed; geometry, fills
    and viewBox kept byte-for-byte otherwise
Official artwork does not establish the relationship, endorsement or reuse rights.
Run: python3 scripts/build-logos-official.py
"""
from pathlib import Path
import re
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "assets" / "source" / "logos-official-sol"
OUT = ROOT / "public" / "media" / "logos"

RASTERS = {
    # output slug: (source file, output height px)
    "category-10": ("category-10.png", 160),
    "goodnight-nashville": ("goodnight-nashville.webp", 240),  # small round badge: keep detail
    "jason-aldeans-nashville": ("jason-aldeans-nashville.webp", 160),
    "lukes-32-bridge": ("lukes-32-bridge.png", 123),  # source is 123 px of visible art: no upscaling
    "moonshine-flats": ("moonshine-flats-wordmark.png", 160),
    "moonshine-beach": ("moonshine-beach-wordmark.png", 136),  # source height: no upscaling
}
SVGS = {
    "bmw": "bmw-dark.svg",  # official dark-surface roundel (white ring, BMW blue)
    "the-stage": "the-stage.svg",
    "dierks-bentley-whiskey-row": "dierks-bentley-whiskey-row.svg",
}


def raster(slug: str, src: str, height: int) -> None:
    im = Image.open(SRC / src).convert("RGBA")
    alpha = im.getchannel("A").point(lambda a: 255 if a > 8 else 0)
    box = alpha.getbbox()
    if box:
        im = im.crop(box)
    h = min(height, im.height)  # never upscale
    w = round(im.width * h / im.height)
    im = im.resize((w, h), Image.LANCZOS) if (w, h) != im.size else im
    clean = Image.new("RGBA", im.size)
    clean.paste(im)  # fresh image: no info/metadata carried over
    clean.save(OUT / f"{slug}.webp", "WEBP", quality=90, method=6)
    print(f"{slug}.webp {w}x{h} from {src} crop={box}")


def svg(slug: str, src: str) -> None:
    t = (SRC / src).read_text(encoding="utf-8")
    t = re.sub(r"<\?xml[^>]*\?>", "", t)
    t = re.sub(r"<!--.*?-->", "", t, flags=re.S)
    t = re.sub(r'\s(?:id="Layer_1"|data-[\w-]+="[^"]*")', "", t)
    assert not re.search(r"<script|<foreignObject|<image|\bon\w+=|href=\"(?!#)", t, re.I), f"unsafe SVG {src}"
    t = re.sub(r">\s+<", "><", t).strip() + "\n"
    # declare the viewBox size as the intrinsic size when missing, so <img> knows the ratio
    if not re.search(r"<svg[^>]*\swidth=", t):
        _, _, vw, vh = re.search(r'viewBox="([^"]+)"', t).group(1).split()
        t = t.replace("<svg ", f'<svg width="{vw}" height="{vh}" ', 1)
    (OUT / f"{slug}.svg").write_text(t, encoding="utf-8")
    vb = re.search(r'viewBox="([^"]+)"', t).group(1)
    print(f"{slug}.svg viewBox={vb} from {src}")


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    for slug, (src, h) in RASTERS.items():
        raster(slug, src, h)
    for slug, src in SVGS.items():
        svg(slug, src)
