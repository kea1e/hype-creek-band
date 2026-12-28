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
# band-supplied photos (Dec 2026): public name -> widths; originals via the private manifest
BAND_PHOTOS = {
    "live-bass": [480, 720],
    "live-drums": [640, 1200, 1920],
    "stage-mono": [960, 1600, 2560],
    "stage-blue-wide": [640, 1200, 1920, 2560],
}


# Private input mapping. The local originals and which file feeds which public ID live in ONE
# git-ignored manifest (see INPUTS_HELP); public code only knows the public-safe IDs below.
# GitHub Pages never runs this generator: it ships the committed public/media derivatives.
INPUTS = ROOT / "assets" / "source" / "local-photo-inputs.json"
INPUTS_HELP = (
    "Missing or invalid private input manifest assets/source/local-photo-inputs.json (git-ignored).\n"
    "Expected: {\"version\": 1, \"lanes\": {\"<lane>\": \"<repo-relative folder>\"},\n"
    "  \"%s\": {\"<public id>\": {\"lane\": \"<lane>\", \"file\": \"<basename>\"}}}\n"
    "Only needed to regenerate derivatives; the committed public/media files are unaffected."
)


def load_inputs(section, required_ids):
    """Return {public id: Path} from the private manifest, validating its shape."""
    try:
        data = json.loads(INPUTS.read_text(encoding="utf-8"))
        assert data.get("version") == 1
        lanes, entries = data["lanes"], data[section]
        out = {}
        for pid in required_ids:
            e = entries[pid]
            folder = lanes[e["lane"]]
            name = e["file"]
            assert isinstance(folder, str) and not Path(folder).is_absolute() and ".." not in Path(folder).parts
            assert isinstance(name, str) and name == Path(name).name
            out[pid] = ROOT / folder / name
        return out
    except (OSError, ValueError, KeyError, TypeError, AssertionError) as err:
        raise SystemExit((INPUTS_HELP % section) + f"\n({type(err).__name__}: {err})")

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
    """Hero loop, re-encoded from the best local source (2026-12-28 refinement).

    Source facts (checked with ffprobe/framemd5, see docs/receipts/local-refinement-2026-12-28.md):
    master.mp4 is a stream-copy concat of seg0..seg3 (decoded frames are identical), and the
    segments are x264 CRF 16 cuts of the band's website reel at its native 1280x720, 24 fps,
    no audio stream. So master.mp4 is the least-lossy local input and adds no generation.
    Nothing here upscales: every output is at or below the source's own pixel grid.
      reel-1280      desktop, full 16:9 frame
      reel-640       small screens held landscape
      reel-portrait  small screens held portrait: a 540x720 centre crop at native resolution,
                     which holds every pixel the phone stage ever shows (3:4 start frame
                     through the tall full-screen frame), instead of a 640x360 scale-down
                     stretched to fill the screen.
    """
    master = WORK / "master.mp4"
    if not master.exists():
        print("video: master.mp4 missing, skipped")
        return
    x264 = ["-an", "-c:v", "libx264", "-preset", "veryslow", "-tune", "film", "-crf", "25",
            "-profile:v", "high", "-pix_fmt", "yuv420p", "-g", "48", "-movflags", "+faststart"]
    vp9 = ["-an", "-c:v", "libvpx-vp9", "-crf", "38", "-b:v", "0", "-row-mt", "1", "-deadline", "good",
           "-cpu-used", "1", "-g", "48", "-pix_fmt", "yuv420p"]
    cuts = {
        "reel-1280": (None, "3.1"),
        "reel-640": ("scale=640:-2:flags=lanczos", "3.0"),
        "reel-portrait": ("crop=540:720:370:0", "3.0"),
    }
    for name, (vf, level) in cuts.items():
        filt = ["-vf", vf] if vf else []
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(master), *filt, *x264, "-level:v", level,
                        str(OUT / f"{name}.mp4")], check=True)
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(master), *filt, *vp9,
                        str(OUT / f"{name}.webm")], check=True)
    # Posters: the same first frame the loop starts on, same geometry as each cut.
    posters = {"1280": "scale=1280:-2", "640": "scale=640:-2:flags=lanczos", "portrait": "crop=540:720:370:0"}
    for key, vf in posters.items():
        jpg = WORK / f"poster-{key}.png"
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(master), "-frames:v", "1", "-vf", vf, str(jpg)], check=True)
        Image.open(jpg).convert("RGB").save(OUT / f"reel-poster-{key}.webp", "WEBP", quality=80, method=6)
    manifest["reel"] = {"source": "https://hypecreekband.com/wp-content/uploads/2025/03/HCwebsitereel.mp4 (media id 409)",
                        "cut": "4 x 4.5s segments at 4s, 24s, 52s, 140s; audio removed",
                        "encode": "2026-12-28: from master.mp4 (stream-copy concat of CRF 16 segments), x264 CRF 25 veryslow film; VP9 CRF 38"}


# Client and venue marks. Only files from the band's own old site whose identity matches the
# supplied name with certainty. Kenwood (file on hand) and Odies stay text until Simon confirms
# which entity is meant. Local preview only: public use of any mark needs the band's approval.
LOGOS = {
    "spacex": "spacex2.jpg",
    "morgan-stanley": "morgan-stan.png",
    "taco-bell": "taco-bell-logo-black-and-white.webp",
    "barstool-sports": "Barstool-Sports-Logo.png",
    "stallion-express": "stallion.png",
}

def logos():
    """Single-colour white marks on transparent ground, for the night stage."""
    out = OUT / "logos"
    out.mkdir(parents=True, exist_ok=True)
    for slug, src in LOGOS.items():
        im = Image.open(SRC / src).convert("RGBA")
        r, g, b, a = im.split()
        lum = Image.merge("RGB", (r, g, b)).convert("L")
        corners = [im.getpixel((x, y)) for x in (0, im.width - 1) for y in (0, im.height - 1)]
        if all(c[3] == 0 for c in corners):
            alpha = a                                   # transparent ground: keep the mark's own alpha
        else:
            bg = sum(sum(c[:3]) / 3 for c in corners) / len(corners)
            # dark ink on a light ground: stretch so the darkest ink is fully opaque (faint JPEG marks)
            ink = sorted(max(0, bg - v) for v in lum.getdata())
            top = max(40, ink[int(len(ink) * 0.997)])
            alpha = lum.point(lambda v: max(0, min(255, int((bg - 10 - v) * 255 / (top - 10)))))
        alpha = alpha.point(lambda v: 0 if v < 24 else v)
        box = alpha.point(lambda v: 255 if v >= 96 else 0).getbbox()   # trim to the mark, not JPEG speckle
        alpha = alpha.crop(box)
        mark = Image.new("RGBA", alpha.size, (255, 255, 255, 0))
        mark.putalpha(alpha)
        h = 160
        w = round(mark.width * h / mark.height)
        if w > 520:
            w, h = 520, round(mark.height * 520 / mark.width)
        mark = mark.resize((w, h), Image.LANCZOS)
        p = out / f"{slug}.webp"
        mark.save(p, "WEBP", quality=90, method=6)
        manifest[f"logo-{slug}"] = {"source": f"old hypecreekband.com upload ({src}), keyed to white", "w": w, "h": h,
                                    "file": f"logos/{slug}.webp", "bytes": p.stat().st_size}

if __name__ == "__main__":
    import sys
    steps = set(sys.argv[1:]) or {"photos", "video", "logos"}
    mpath = ROOT / "src" / "data" / "media-manifest.json"
    if mpath.exists():
        manifest.update(json.loads(mpath.read_text()))   # partial runs keep the other entries
    if "photos" in steps:
        for n, (s, ws, c) in PHOTOS.items():
            save_photo(n, s, ws, c)
        try:
            band = load_inputs("band_photos", list(BAND_PHOTOS))
        except SystemExit as guidance:  # private manifest absent: keep the committed derivatives
            print(f"skipping band photos: {guidance}")
            band = {}
        for n, src in band.items():
            if src.exists():
                save_photo(n, src.name, BAND_PHOTOS[n], None, src.parent)
                manifest[n]["source"] = f"band-supplied photo ({n})"  # public ID only, never the original's name
            else:
                print(f"skipping {n}: its original is not present locally")
        wordmark()
        # Favicon from the band's square logo tile
        Image.open(SRC / "cropped-images-1.jpg").resize((180, 180), Image.LANCZOS).save(ROOT / "public" / "apple-touch-icon.png")
        Image.open(SRC / "cropped-images-1.jpg").resize((64, 64), Image.LANCZOS).save(ROOT / "public" / "favicon.png")
        Image.open(OUT / "stage-blue-1200.webp").convert("RGB").save(ROOT / "public" / "og.jpg", quality=80)
    if "video" in steps:
        video()
    if "logos" in steps:
        logos()
    (ROOT / "src" / "data").mkdir(parents=True, exist_ok=True)
    mpath.write_text(json.dumps(manifest, indent=1))
    files = [p for p in OUT.rglob("*") if p.is_file()]
    print(f"steps={sorted(steps)}; public/media holds {len(files)} files, {sum(p.stat().st_size for p in files)/1e6:.1f} MB")
