// Click-time entry for the band sphere. Imported ONLY via a dynamic import() from the
// "Load 3D gallery" handler, so Three.js and the kit stay out of the first page load.
import * as THREE from './three-subset.js';
import { mountFloatingImageSphere } from './floating-sphere.js';
import type { SphereBlock } from './blocks';

// `base` is the site's BASE_URL; photo paths are base-relative so a project-subpath build works.
export function mount(stage: HTMLElement, items: SphereBlock[], hooks: { onStateChange?: (s: string) => void; onContextLost?: () => void; onContextRestored?: () => void } = {}, base = '/') {
  return mountFloatingImageSphere(stage, {
    THREE,
    // Slightly under the kit's 2.55 so the widest landscape tiles never clip the stage edge;
    // matches the still fallback's 40%-of-stage framing (BandSphere.astro).
    radius: 2.3,
    items: items.map(({ id, fallbackColor, width, height, photo }) => ({ id, fallbackColor, width, height, ...(photo ? { imageUrl: `${base}${photo}` } : {}) })),
    ...hooks,
  });
}
