#!/usr/bin/env python3
"""Small photo textures for a handful of band-sphere panes (loaded only when the sphere section
nears the viewport; the 3D view auto-mounts there, never on the first page load).

Sources: band photos documented in MEDIA-PROVENANCE.md. Originals stay local and untouched; the
mapping from each pane ID to its original is read from a private, git-ignored manifest.

Each texture is cropped (cover, never stretched) to the EXACT width/height ratio of its pane
in src/lib/sphere/blocks.ts, so the unit plaque face maps it 1:1. Longest side <= 512 px, no
upscaling, sRGB, re-encoded to WebP from a fresh image so no EXIF/XMP/ICC/GPS ships.
Panes were picked by ratio so every crop is small: the bassist keeps head, raised bass and
feet; the drummer keeps face and kit; stage-mono keeps the band's own HYPE CREEK sign and the
band (parent direction 2026-12-28); blue-stage keeps the centre singer and players. Run: python3 scripts/build-sphere-photos.py
"""
import json
import os
import subprocess
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
OUT = Path(os.environ["HC_SPHERE_OUT"]) if os.environ.get("HC_SPHERE_OUT") else ROOT / "public" / "media" / "sphere"  # override for isolated repro
MAX_SIDE = 512
QUALITY = 78

# pane id -> crop centre as fractions of the source (source files: private manifest)
PHOTOS = {
    # Panes chosen so each photo's own ratio fits with the least crop (mixed geometry kept).
    "b45": (0.6, 0.5),   # live-bass, portrait pane: head, raised bass, feet
    "b24": (0.5, 0.5),   # live-drums, landscape pane: face and kit
    "b26": (0.0, 0.5),   # stage-mono, wide pane: HYPE CREEK sign and band
    "b30": (0.5, 0.5),   # stage-blue-wide, landscape pane: centre singer, players
    # Release extras (band-site uploads; loaded on normal connections only)
    "b6": (0.5, 0.5),    # portrait-guitar, portrait pane: head, hands, guitar
    "b42": (0.5, 0.45),  # stage-red, landscape pane: vocalist and microphone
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


def pane_ratios():
    js = "import { sphereBlocks } from './src/lib/sphere/blocks.ts'; console.log(JSON.stringify(sphereBlocks()));"
    out = subprocess.run(["node", "--input-type=module", "-e", js], cwd=ROOT, capture_output=True, text=True, check=True).stdout
    return {b["id"]: b["width"] / b["height"] for b in json.loads(out)}


def build():
    OUT.mkdir(parents=True, exist_ok=True)
    ratios = pane_ratios()
    sources = load_inputs("sphere", list(PHOTOS))
    total = 0
    for pid, (cx, cy) in PHOTOS.items():
        im = Image.open(sources[pid]).convert("RGB")
        W, H = im.size
        r = ratios[pid]
        cw, ch = (W, round(W / r)) if W / H < r else (round(H * r), H)
        x0 = min(max(0, round(cx * W - cw / 2)), W - cw)
        y0 = min(max(0, round(cy * H - ch / 2)), H - ch)
        crop = im.crop((x0, y0, x0 + cw, y0 + ch))
        scale = min(1.0, MAX_SIDE / max(cw, ch))  # never upscale
        size = (max(1, round(cw * scale)), max(1, round(ch * scale)))
        crop = crop.resize(size, Image.LANCZOS)
        clean = Image.new("RGB", crop.size)
        clean.paste(crop)  # fresh image: no metadata carried over
        dst = OUT / f"{pid}.webp"
        clean.save(dst, "WEBP", quality=QUALITY, method=6)
        n = dst.stat().st_size
        total += n
        print(f"{pid}.webp {size[0]}x{size[1]} ratio {size[0]/size[1]:.3f} (pane {r:.3f}) {n} B crop {x0},{y0},{cw}x{ch}")
    print(f"total {total} B ({total/1024:.1f} KiB)")


if __name__ == "__main__":
    build()
