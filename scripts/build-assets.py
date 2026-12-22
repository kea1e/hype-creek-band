#!/usr/bin/env python3
"""Regenerate optimized public media from local, git-ignored originals.

Inputs (local only, never committed):
  assets/source/                      originals copied from hypecreekband.com uploads
  docs/internal/opus-build/media-work/ muted loop cut from the band's own website reel MP4

Outputs (committed, deployable): public/media/*
Run: python3 scripts/build-assets.py   (needs Pillow; ffmpeg only for the video step)
"""
import json, shutil, subprocess
from pathlib import Path
from PIL import Image, ImageOps, ImageChops

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "assets" / "source"
SIMON = ROOT / "assets" / "simon-imessage"   # band-supplied photos (Dec 2026); originals never modified
WORK = ROOT / "docs" / "internal" / "opus-build" / "media-work"
OUT = ROOT / "public" / "media"
OUT.mkdir(parents=True, exist_ok=True)

# name -> (source file, widths, optional crop box as fractions l,t,r,b)
PHOTOS = {
    "stage-red": ("hypecreekband5.jpg", [640, 1200], None),
    "stage-blue": ("DSC07127-scaled.jpg", [640, 1200, 1920], None),
    "crowd-screen": ("IMG_4860.jpeg", [640, 1200, 1920], None),
    "portrait-guitar": ("hypecreekband3.jpg", [480, 900], None),
    "wedding-stage": ("Poinsett_Club_Wedding_KAH-1253.jpg", [640, 1200], None),
}

# Band-supplied photos take priority over older site uploads.
SIMON_PHOTOS = {
    "live-bass": ("01-stage-bass.jpg", [480, 720]),
    "live-drums": ("02-drummer-live.jpg", [640, 1200, 1920]),
    "stage-mono": ("03-band-monochrome.jpg", [960, 1600, 2560]),
    "stage-blue-wide": ("04-band-blue-stage.jpg", [640, 1200, 1920, 2560]),
}

manifest = {}

def save_photo(name, src, widths, crop, folder=None):
    im = ImageOps.exif_transpose(Image.open((folder or SRC) / src)).convert("RGB")  # re-encode drops EXIF/GPS
    if crop:
        w, h = im.size
        im = im.crop((int(crop[0]*w), int(crop[1]*h), int(crop[2]*w), int(crop[3]*h)))
    entry = {"source": src, "w": im.width, "h": im.height, "files": []}
    for w in widths:
        if w > im.width:
            w = im.width
        r = im.resize((w, round(im.height * w / im.width)), Image.LANCZOS)
        p = OUT / f"{name}-{w}.webp"
        r.save(p, "WEBP", quality=74, method=6)
        entry["files"].append({"w": w, "file": p.name, "bytes": p.stat().st_size})
    manifest[name] = entry

def wordmark():
    """White outlined HYPE CREEK wordmark: key the white strokes off the band's banner art."""
    im = Image.open(SRC / "Untitled-design-14.png").convert("RGB")
    r, g, b = im.split()
    lo = ImageChops.darker(ImageChops.darker(r, g), b)  # whiteness = min channel
    a = lo.point(lambda v: max(0, min(255, int((v - 150) * 255 / 90))))
    box = a.getbbox()
    a = a.crop(box)
    white = Image.new("RGBA", a.size, (255, 255, 255, 0))
    white.putalpha(a)
    for w in (640, 1400):
        r = white.resize((w, round(white.height * w / white.width)), Image.LANCZOS)
        r.save(OUT / f"wordmark-{w}.webp", "WEBP", quality=90, method=6)
        r.save(OUT / f"wordmark-{w}.png", optimize=True)
    # Split rows for the hero's parting title: HYPE (top) and CREEK (bottom)
    full = white.resize((1400, round(white.height * 1400 / white.width)), Image.LANCZOS)
    a2 = full.split()[3]
    rows = [sum(a2.crop((0, y, full.width, y + 1)).getdata()) for y in range(full.height)]
    lo, hi = int(full.height * .35), int(full.height * .65)
    gap = [y for y in range(lo, hi) if rows[y] == 0] or [min(range(lo, hi), key=lambda y: rows[y])]
    cut = gap[len(gap) // 2]
    for nm, box in (("hype", (0, 0, full.width, cut)), ("creek", (0, cut, full.width, full.height))):
        part = full.crop(box)
        part = part.crop(part.split()[3].getbbox())
        part.save(OUT / f"wordmark-{nm}.webp", "WEBP", quality=90, method=6)
        manifest[f"wordmark-{nm}"] = {"w": part.width, "h": part.height}
    manifest["wordmark"] = {"source": "Untitled-design-14.png (keyed to alpha)", "w": white.width, "h": white.height}

def video():
    for f in ("reel-1280.mp4", "reel-640.mp4", "reel-1280.webm", "reel-640.webm"):
        if (WORK / f).exists():
            shutil.copy2(WORK / f, OUT / f)
    master = WORK / "master.mp4"
    if master.exists():
        for w in (1280, 640):
            subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(master), "-frames:v", "1",
                            "-vf", f"scale={w}:-2", "-q:v", "4", str(WORK / f"poster-{w}.jpg")], check=True)
            Image.open(WORK / f"poster-{w}.jpg").save(OUT / f"reel-poster-{w}.webp", "WEBP", quality=72, method=6)
    manifest["reel"] = {"source": "https://hypecreekband.com/wp-content/uploads/2025/03/HCwebsitereel.mp4 (media id 409)",
                        "cut": "4 x 4.5s segments at 4s, 24s, 52s, 140s; audio removed"}

if __name__ == "__main__":
    for n, (s, ws, c) in PHOTOS.items():
        save_photo(n, s, ws, c)
    for n, (s, ws) in SIMON_PHOTOS.items():
        if (SIMON / s).exists():
            save_photo(n, s, ws, None, SIMON)
            manifest[n]["source"] = f"band-supplied photo ({s})"
    wordmark()
    video()
    # Favicon from the band's square logo tile
    Image.open(SRC / "cropped-images-1.jpg").resize((180, 180), Image.LANCZOS).save(ROOT / "public" / "apple-touch-icon.png")
    Image.open(SRC / "cropped-images-1.jpg").resize((64, 64), Image.LANCZOS).save(ROOT / "public" / "favicon.png")
    Image.open(OUT / "stage-blue-1200.webp").convert("RGB").save(ROOT / "public" / "og.jpg", quality=80)
    (ROOT / "src" / "data").mkdir(parents=True, exist_ok=True)
    (ROOT / "src" / "data" / "media-manifest.json").write_text(json.dumps(manifest, indent=1))
    total = sum(p.stat().st_size for p in OUT.iterdir())
    print(f"wrote {len(list(OUT.iterdir()))} files, {total/1e6:.1f} MB")
