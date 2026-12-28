# Media provenance

All shipped media is in `public/media/`. Each file was re-encoded to WebM, WebP, or MP4, which strips EXIF and GPS metadata. Source originals stay local and are never committed.

| Public file(s) | Source | Notes |
|---|---|---|
| `reel-1280/640.(mp4/webm)`, `reel-poster-*` | Band website reel `HCwebsitereel.mp4` (hypecreekband.com media id 409) | Four 4.5 s segments (4 s, 24 s, 52 s, 140 s), audio removed. Get the original file from the band before production. |
| `stage-blue-wide-*` | Band-supplied photo (Dec 2026, "band blue stage") | Corporate scene |
| `stage-mono-*` | Band-supplied photo (Dec 2026, "band monochrome") | Wide strip |
| `live-drums-*` | Band-supplied photo (Dec 2026, "drummer live") | Story |
| `live-bass-*` | Band-supplied photo (Dec 2026, "stage bass") | Shows |
| `stage-red-*`, `portrait-guitar-*`, `stage-blue-*`, `crowd-screen-*` | hypecreekband.com uploads (hypecreekband5, hypecreekband3, DSC07127, IMG_4860) | Band-owned site media |
| `wedding-stage-*` | hypecreekband.com upload "Poinsett Club Wedding", credited to Noveli Photography | Credited on page as Noveli Photography. Confirm the photographer's usage terms. |
| `wordmark-*` | Band banner art (Untitled design 14), white strokes keyed to alpha | Genuine outlined HYPE CREEK mark |
| `favicon.png`, `apple-touch-icon.png` | Band square logo tile (cropped-images-1) | |
| `reel-portrait.(mp4/webm)`, `reel-poster-portrait` | Same website reel segments | 540x720 centre crop at native resolution for phones held portrait (no upscaling), audio removed |
| `sphere/b24, b26, b30, b45.webp` | The four band-supplied Dec 2026 photos (drummer live, band monochrome, band blue stage, stage bass) | Band-sphere textures (core set, also used on Save-Data/slow links). Cover-cropped to each pane's ratio, ≤512 px, no upscaling, metadata-free WebP (`scripts/build-sphere-photos.py`) |
| `sphere/b6, b42.webp` | Band-owned hypecreekband.com uploads `hypecreekband3` (guitarist) and `hypecreekband5` (red-lit vocalist), the same originals as `portrait-guitar-*` / `stage-red-*` | Release extras, normal connections only. Same processing. All six photo textures total 108,604 B |
| `logos/spacex, morgan-stanley, taco-bell, barstool-sports, stallion-express` | Old hypecreekband.com uploads, keyed to white (scripts/build-assets.py) | "Played for" carousel, local preview only; public use awaits band approval. Not endorsements |
| `logos/ergodyne` | Ergodyne official site header badge (ergodyne.com, fetched Dec 2026), resized only | Same approval gate |
| `logos/bmw.svg` | BMW Group official dark roundel, bmwgroup.com `BMW_dark.svg` | Comments/ids stripped only; colours and geometry untouched |
| `logos/the-stage.svg` | The Stage on Broadway official SVG (thestageonbroadway.com asset host) | Comments/ids stripped; intrinsic size from its viewBox |
| `logos/dierks-bentley-whiskey-row.svg` | dierkswhiskeyrow.com `Dierks-Bentley-Whiskey-Row.svg` | Same treatment |
| `logos/category-10.webp` | category10.com `C10_LogoPrimary_Horizontal_Color.png` | Resized, metadata dropped |
| `logos/goodnight-nashville.webp` | goodnightnashville.com `GNN-yellow-white-logo.png` (served as WebP) | Resized; captioned with the full supplied name |
| `logos/moonshine-flats.webp`, `logos/moonshine-beach.webp` | moonshineflats.com `logo.png` and `moonshine-beach-footer.png` | Nested inside the single supplied "Moonshine Flats & Beach" entry; official sites place these venues in San Diego, pending Simon |
| `logos/jason-aldeans-nashville.webp`, `logos/lukes-32-bridge.webp` | jasonaldeansbar.com Nashville white logo; lukes32bridge.com white logo | Nested inside the single supplied "Jason Aldeans/Postys/Luke Bryan's" entry; Posty's stays typeset (year-round mark is black at 50% alpha, the other is seasonal) |
| YouTube thumbnails and players | Official Hype Creek channel, loaded from YouTube at view time | Never downloaded |

Not used: old-site logo files whose identity is unconfirmed (Kenwood), the old EPK pricing, testimonials, YouTube-derived stills, guest dance-floor stills (clearance pending), and the Drive folder (not retrieved).

Officially sourced marks are built by `scripts/build-logos-official.py` from untouched originals kept locally (gitignored): transparent padding cropped, uniform scaling only, never recoloured. Official artwork does not establish the relationship, endorsement or any reuse right; every mark stays local-preview only until the band approves public display.
