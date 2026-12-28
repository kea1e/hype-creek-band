// Placeholder tiles for the band-photo sphere. They stand in for future photos of mixed
// proportions (squares, wide landscapes, tall portraits), each nudged a little so the wall
// never reads as one shape. Colours come from the stage: magentas, plum, amber spill, blue
// wash. No text or marks, ever.
//
// A handful of stable panes (PHOTO_PANES) also carry a small band photo, cropped by
// scripts/build-sphere-photos.py to that pane's exact ratio. Photos load ONLY inside the
// click-loaded 3D view; the static fallback stays colour-only and the pane keeps its colour
// until (and unless) its photo decodes.
// Deterministic, so every build and the 3D view share the same tiles.
export interface SphereBlock { id: string; fallbackColor: string; width: number; height: number; ratio: number; photo?: string }

// pane id -> texture path relative to the site base (user-supplied Dec 2026 band photos;
// MEDIA-PROVENANCE.md). Spread around the sphere, never neighbours.
export const PHOTO_PANES: Record<string, string> = {
  b24: 'media/sphere/b24.webp', // live-drums (landscape)
  b26: 'media/sphere/b26.webp', // stage-mono, the band under its own HYPE CREEK sign (wide)
  b30: 'media/sphere/b30.webp', // stage-blue-wide (landscape)
  b45: 'media/sphere/b45.webp', // live-bass (portrait)
  b6: 'media/sphere/b6.webp', // portrait-guitar (portrait), band-site upload
  b42: 'media/sphere/b42.webp', // stage-red (landscape), band-site upload
};
// Save-Data or a known slow link (slow-2g/2g/3g) loads only these four.
export const CORE_PHOTO_IDS = ['b24', 'b26', 'b30', 'b45'];

export const SPHERE_COUNT = 64;
const TONES = ['#ff2d8a', '#ff6aa9', '#b0195e', '#5c0f33', '#ffb547', '#c9733a', '#3d4fd6', '#27307a', '#7d1745', '#ff8fbd', '#4a1a3d', '#e0466f'];
const RATIOS = [1, 1, 1.5, 1.33, 1.78, 2.1, 0.75, 0.67, 0.56, 0.8]; // width / height
const AREA = 0.36; // world units squared, close to the kit's 0.56 x 0.68 default plaque
const rand = (i: number) => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

export function sphereBlocks(count = SPHERE_COUNT): SphereBlock[] {
  return Array.from({ length: count }, (_, i) => {
    const ratio = RATIOS[Math.floor(rand(i) * RATIOS.length)] * (0.92 + rand(i + 99) * 0.16);
    const area = AREA * (0.85 + rand(i + 7) * 0.3);
    return {
      id: `b${i}`,
      fallbackColor: TONES[Math.floor(rand(i + 31) * TONES.length)],
      width: +Math.sqrt(area * ratio).toFixed(3),
      height: +Math.sqrt(area / ratio).toFixed(3),
      ratio: +ratio.toFixed(3),
      ...(PHOTO_PANES[`b${i}`] ? { photo: PHOTO_PANES[`b${i}`] } : {}),
    };
  });
}
