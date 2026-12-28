// Isolated 3D floating color-plaque Fibonacci sphere (host-injected Three.js).
// Color blocks; HC: optional same-origin photo on a few panes' front faces (see below).
//
// Source: Neon kit, Gemini agent job a8e749be (floating-sphere.js, 21,590 bytes), integrated
// 2026-12-28. Local changes, all marked "HC:":
//   - per-item proportions: items may carry width/height (world units); the shared geometry is
//     a unit plaque scaled per mesh, so rest, depth and focus scaling keep each tile's ratio
//   - Enter focuses the plaque nearest the front (keyboard parity with click-to-focus); Space is
//     left to the host page, which uses it to stop/restart rotation
//   - brighter lights for current Three.js lighting units; getPlaques() test readback
//   - optional item.imageUrl (same-origin only): fetched after mount, decoded off the main
//     path, applied to the FRONT face only (sides/back keep the colour). The plaque shows its
//     colour until the photo decodes; errors/timeouts leave the colour. Late results after
//     destroy are dropped; textures/materials/bitmaps are disposed on destroy.
// Loaded only through src/lib/sphere/mount.ts, which is dynamically imported on click.

const MAX_ITEMS = 64, CAMERA_FOV = 42, CAMERA_Z = 7.4;
const DRAG_SENSITIVITY = 0.0055, INERTIA_DAMPING = 0.94, IDLE_VELOCITY_THRESHOLD = 0.00025;
const IDLE_ROT_X = 0.0004, IDLE_ROT_Y = 0.0018;
const MIN_OPACITY = 0.25, MAX_OPACITY = 1, MIN_SCALE = 0.72, MAX_SCALE = 1;
const FOCUS_LERP = 0.085, DRAG_THRESHOLD_PX = 6, MAX_VELOCITY = 0.18, KEY_STEP = 0.14;
const DEFAULT_COLOR = '#ff2d8a';

const smoothstep = (e0, e1, x) => {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};

export function computeFibonacciNormals(count) {
  const n = Math.max(0, Math.min(MAX_ITEMS, Math.floor(count || 0)));
  if (n === 0) return [];
  if (n === 1) return [{ x: 0, y: 0, z: 1 }];
  const goldenAngle = Math.PI * (3 - Math.sqrt(5)), denom = n - 1, out = new Array(n);
  for (let i = 0; i < n; i++) {
    const y = 1 - (i / denom) * 2;
    const r = Math.sqrt(Math.max(0, 1 - y * y));
    const theta = goldenAngle * i;
    out[i] = { x: Math.cos(theta) * r, y, z: Math.sin(theta) * r };
  }
  return out;
}

function makeSafeColor(THREE, value) {
  const color = new THREE.Color();
  try { color.set((typeof value === 'string' && value.trim()) || DEFAULT_COLOR); }
  catch { color.set(DEFAULT_COLOR); }
  return color;
}

function isPhoneViewport() {
  if (typeof window === 'undefined') return false;
  return Boolean(window.matchMedia?.('(pointer: coarse) and (max-width: 767px)').matches || window.innerWidth <= 640);
}

const quatAngle = (q1, q2) => 2 * Math.acos(Math.min(1, Math.abs(q1.dot(q2))));

export function mountFloatingImageSphere(container, options = {}) {
  if (!container || !(container instanceof Element)) {
    throw new Error('mountFloatingImageSphere requires a valid DOM container.');
  }
  const {
    THREE, items = [], radius = 2.55, tileWidth = 0.56, tileHeight = 0.68, tileDepth = 0.036,
    autoRotate: autoRotateOpt = true, focusScale = 2.15, foldStrength = 0.85,
    onSelectItem, onStateChange, onContextLost, onContextRestored,
  } = options;

  if (!THREE || typeof THREE.WebGLRenderer !== 'function') {
    throw new Error('mountFloatingImageSphere requires an injected Three.js module.');
  }

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'default' });
  } catch (err) {
    throw new Error(`WebGL initialization failed: ${err?.message || 'unsupported'}`);
  }
  if (!renderer.getContext?.()) {
    renderer.dispose();
    throw new Error('WebGL context unavailable.');
  }

  renderer.setClearColor(0x000000, 0);
  if ('outputColorSpace' in renderer && THREE.SRGBColorSpace) {
    renderer.outputColorSpace = THREE.SRGBColorSpace;
  }

  const canvas = renderer.domElement;
  canvas.className = 'fs-canvas';
  canvas.setAttribute('aria-hidden', 'true');
  canvas.style.touchAction = 'pan-y';

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(CAMERA_FOV, 1, 0.1, 100);
  camera.position.set(0, 0, CAMERA_Z);

  // HC: intensities raised for Three.js physically based lighting (r155+), so the plaques keep
  // the stage colours of the still fallback instead of rendering muddy.
  const keyLight = new THREE.DirectionalLight(0xffffff, 1.5);
  keyLight.position.set(3.5, 4.5, 6.0);
  const fillLight = new THREE.DirectionalLight(0xf7f1f3, 0.5);
  fillLight.position.set(-4.0, -2.5, 3.0);
  scene.add(new THREE.AmbientLight(0xf7f1f3, 2.1), keyLight, fillLight);

  const orbGroup = new THREE.Group();
  scene.add(orbGroup);

  // Shared BoxGeometry with subtle per-face vertex shade (no textures, no tile text).
  // HC: unit footprint; each mesh scales x/y to its own width/height.
  const sharedGeometry = new THREE.BoxGeometry(1, 1, tileDepth);
  const normalAttr = sharedGeometry.getAttribute('normal');
  const shadeBuffer = new Float32Array(normalAttr.count * 3);
  for (let i = 0; i < normalAttr.count; i++) {
    const nz = normalAttr.getZ(i);
    const shade = nz > 0.5 ? 1.0 : nz < -0.5 ? 0.68 : 0.78;
    shadeBuffer[i * 3] = shadeBuffer[i * 3 + 1] = shadeBuffer[i * 3 + 2] = shade;
  }
  sharedGeometry.setAttribute('color', new THREE.BufferAttribute(shadeBuffer, 3));

  const safeItems = Array.isArray(items) ? items.slice(0, MAX_ITEMS) : [];
  const rawNormals = computeFibonacciNormals(safeItems.length);
  const plaques = [], meshes = [];

  for (let i = 0; i < safeItems.length; i++) {
    const item = safeItems[i] || { id: String(i), fallbackColor: DEFAULT_COLOR };
    const n = rawNormals[i];
    const normal = new THREE.Vector3(n.x, n.y, n.z);
    // Intentionally ignore item.imageUrl in this placeholder color-block build.
    const material = new THREE.MeshStandardMaterial({
      color: makeSafeColor(THREE, item.fallbackColor),
      vertexColors: true, roughness: 0.84, metalness: 0.02, transparent: true, opacity: 1,
    });
    const mesh = new THREE.Mesh(sharedGeometry, material);
    mesh.position.copy(normal).multiplyScalar(radius);
    mesh.userData = { index: i, id: item.id };
    orbGroup.add(mesh);
    // HC: per-item proportions, falling back to the kit's default plaque.
    const w = Number(item.width) > 0 ? Number(item.width) : tileWidth;
    const h = Number(item.height) > 0 ? Number(item.height) : tileHeight;
    plaques.push({ item, normal, mesh, material, focusMix: 0, w, h, photo: null, photoMaterial: null });
    meshes.push(mesh);
  }

  // HC: photo textures. Loaded only here, i.e. after the visitor opted in to the 3D view.
  const PHOTO_TIMEOUT_MS = 12000;
  const photoJobs = new Set(); // AbortControllers of in-flight loads
  let photoStats = { requested: 0, loaded: 0, failed: 0 };
  const sameOrigin = (url) => { try { return new URL(url, location.href).origin === location.origin; } catch { return false; } };
  async function decodePhoto(url, signal) {
    const res = await fetch(url, { signal, credentials: 'same-origin' });
    if (!res.ok || !/^image\//.test(res.headers.get('content-type') || '')) throw new Error('bad image response');
    const blob = await res.blob();
    if (typeof createImageBitmap === 'function') {
      return createImageBitmap(blob, { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'default' });
    }
    const img = new Image();
    const src = URL.createObjectURL(blob);
    try { img.src = src; await img.decode(); return img; } finally { URL.revokeObjectURL(src); }
  }
  function loadPhoto(p) {
    const url = p.item.imageUrl;
    if (typeof url !== 'string' || !url || !sameOrigin(url)) return;
    p.photo = 'pending';
    photoStats.requested++;
    const ctrl = new AbortController();
    photoJobs.add(ctrl);
    const timer = setTimeout(() => ctrl.abort(), PHOTO_TIMEOUT_MS);
    decodePhoto(url, ctrl.signal).then((image) => {
      if (state === 'destroyed' || ctrl.signal.aborted) { image.close?.(); return; }
      const texture = new THREE.Texture(image);
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.flipY = !(typeof ImageBitmap !== 'undefined' && image instanceof ImageBitmap); // bitmaps arrive pre-flipped
      texture.minFilter = THREE.LinearMipmapLinearFilter;
      texture.magFilter = THREE.LinearFilter;
      texture.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy?.() || 1);
      texture.needsUpdate = true;
      const photoMaterial = new THREE.MeshStandardMaterial({
        map: texture, color: 0xd8d8d8, vertexColors: true, roughness: 0.9, metalness: 0,
        transparent: true, opacity: p.material.opacity,
      });
      // BoxGeometry groups: +x, -x, +y, -y, +z (front), -z (back). Photo on +z only.
      const m = p.material;
      p.mesh.material = [m, m, m, m, photoMaterial, m];
      p.photoMaterial = photoMaterial;
      p.photo = 'loaded';
      photoStats.loaded++;
      needsRender = true;
      wake();
    }).catch(() => {
      if (state === 'destroyed') return;
      p.photo = 'failed'; // the plaque simply keeps its colour
      photoStats.failed++;
    }).finally(() => { clearTimeout(timer); photoJobs.delete(ctrl); });
  }

  // Reusable math scratchpad.
  const UP = new THREE.Vector3(0, 1, 0), RIGHT = new THREE.Vector3(1, 0, 0);
  const FRONT = new THREE.Vector3(0, 0, 1), BACK = new THREE.Vector3(0, 0, -1);
  const qUpright = new THREE.Quaternion(), qDeltaX = new THREE.Quaternion(), qDeltaY = new THREE.Quaternion();
  const qTangent = new THREE.Quaternion(), qWorld = new THREE.Quaternion(), invOrbQuat = new THREE.Quaternion();
  const targetOrbQuat = new THREE.Quaternion(), qToFront = new THREE.Quaternion();
  const vWorldNormal = new THREE.Vector3(), vXAxis = new THREE.Vector3(), vYAxis = new THREE.Vector3();
  const vFocusNormal = new THREE.Vector3(), mBasis = new THREE.Matrix4();
  const raycaster = new THREE.Raycaster(), ndc = new THREE.Vector2();

  // State machine: 'active' | 'idle' | 'suspended' | 'context-lost' | 'destroyed'
  const autoRotate = Boolean(autoRotateOpt);
  let state = 'idle', paused = false, reducedMotion = false, inViewport = true;
  let documentHidden = typeof document !== 'undefined' && document.hidden === true;
  let contextLost = false, rafId = 0, lastTime = 0, needsRender = true;
  let focusedIndex = -1, globalFocusMix = 0, velX = 0, velY = 0;
  let lastWidth = 0, lastHeight = 0, lastDpr = 0;
  let activePointerId = null, activePointerType = '', gestureMode = 'idle', isDragging = false;
  let startX = 0, startY = 0, lastX = 0, lastY = 0, lastMoveTime = 0;

  const motionMql = typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  if (motionMql) reducedMotion = motionMql.matches;

  function setState(next) {
    if (state === next) return;
    state = next;
    onStateChange?.(next);
  }

  function cancelLoop() {
    if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
    lastTime = 0;
  }

  function applyOrbDelta(rotX, rotY) {
    if (rotY !== 0) orbGroup.quaternion.premultiply(qDeltaY.setFromAxisAngle(UP, rotY));
    if (rotX !== 0) orbGroup.quaternion.premultiply(qDeltaX.setFromAxisAngle(RIGHT, rotX));
    orbGroup.quaternion.normalize();
  }

  function updatePlaques(dtFrames, snap = false) {
    const lerpAlpha = snap || reducedMotion ? 1 : 1 - Math.pow(1 - FOCUS_LERP, dtFrames);
    invOrbQuat.copy(orbGroup.quaternion).invert();
    let animating = false;

    const targetGlobalFocus = focusedIndex !== -1 ? 1 : 0;
    if (lerpAlpha >= 1 || Math.abs(targetGlobalFocus - globalFocusMix) <= 0.001) {
      globalFocusMix = targetGlobalFocus;
    } else {
      globalFocusMix += (targetGlobalFocus - globalFocusMix) * lerpAlpha;
      animating = true;
    }

    for (let i = 0; i < plaques.length; i++) {
      const p = plaques[i];
      vWorldNormal.copy(p.normal).applyQuaternion(orbGroup.quaternion).normalize();

      // Tangential sphere basis with polar cross-product fallback.
      const refAxis = Math.abs(vWorldNormal.y) > 0.995 ? (vWorldNormal.y >= 0 ? BACK : FRONT) : UP;
      vXAxis.crossVectors(refAxis, vWorldNormal);
      if (vXAxis.lengthSq() < 1e-6) vXAxis.crossVectors(RIGHT, vWorldNormal);
      vXAxis.normalize();
      vYAxis.crossVectors(vWorldNormal, vXAxis).normalize();
      mBasis.makeBasis(vXAxis, vYAxis, vWorldNormal);
      qTangent.setFromRotationMatrix(mBasis);

      const isFocused = i === focusedIndex;
      const targetFocusMix = isFocused ? 1 : 0;
      if (lerpAlpha >= 1 || Math.abs(targetFocusMix - p.focusMix) <= 0.001) {
        p.focusMix = targetFocusMix;
      } else {
        p.focusMix += (targetFocusMix - p.focusMix) * lerpAlpha;
        animating = true;
      }

      const depthT = smoothstep(-0.85, 0.9, vWorldNormal.z);
      const baseOpacity = MIN_OPACITY + (MAX_OPACITY - MIN_OPACITY) * depthT;
      const baseScale = MIN_SCALE + (MAX_SCALE - MIN_SCALE) * depthT;
      const restScale = baseScale * (1 - 0.06 * globalFocusMix);
      const restOpacity = baseOpacity * (1 - 0.66 * globalFocusMix);
      const scale = restScale + (focusScale - restScale) * p.focusMix;
      const opacity = restOpacity + (1 - restOpacity) * p.focusMix;

      const foldT = smoothstep(0.95, -0.25, vWorldNormal.z) * foldStrength * (1 - p.focusMix);
      qWorld.copy(qUpright).slerp(qTangent, foldT);
      p.mesh.quaternion.copy(invOrbQuat).multiply(qWorld);

      const r = radius + 0.32 * p.focusMix;
      p.mesh.position.set(p.normal.x * r, p.normal.y * r, p.normal.z * r);
      p.mesh.scale.set(p.w * scale, p.h * scale, 1); // HC: keep the tile's own ratio
      p.material.opacity = opacity;
      p.material.depthWrite = opacity > 0.9;
      if (p.photoMaterial) { p.photoMaterial.opacity = opacity; p.photoMaterial.depthWrite = opacity > 0.9; }
      p.mesh.renderOrder = isFocused ? 20 : Math.round((vWorldNormal.z + 1) * 5);
    }
    return animating;
  }

  function tick(now) {
    rafId = 0;
    if (state === 'destroyed' || state === 'suspended' || state === 'context-lost') return;

    const dtSec = lastTime ? Math.min(0.1, Math.max(0.001, (now - lastTime) / 1000)) : 1 / 60;
    lastTime = now;
    const dtFrames = dtSec * 60;
    let stillActive = isDragging || needsRender;
    needsRender = false;

    if (focusedIndex !== -1) {
      if (reducedMotion) {
        orbGroup.quaternion.copy(targetOrbQuat);
      } else {
        orbGroup.quaternion.slerp(targetOrbQuat, 1 - Math.pow(1 - FOCUS_LERP, dtFrames));
        if (quatAngle(orbGroup.quaternion, targetOrbQuat) > 0.0005) stillActive = true;
        else orbGroup.quaternion.copy(targetOrbQuat);
      }
    } else if (!isDragging) {
      if (reducedMotion) {
        velX = velY = 0;
      } else if (Math.hypot(velX, velY) >= IDLE_VELOCITY_THRESHOLD) {
        applyOrbDelta(velX * dtFrames, velY * dtFrames);
        const damp = Math.pow(INERTIA_DAMPING, dtFrames);
        velX *= damp;
        velY *= damp;
        if (Math.hypot(velX, velY) < IDLE_VELOCITY_THRESHOLD) {
          velX = velY = 0;
          if (autoRotate && !paused) stillActive = true;
        } else {
          stillActive = true;
        }
      } else {
        velX = velY = 0;
        if (autoRotate && !paused) {
          applyOrbDelta(IDLE_ROT_X * dtFrames, IDLE_ROT_Y * dtFrames);
          stillActive = true;
        }
      }
    }

    if (updatePlaques(dtFrames)) stillActive = true;
    renderer.render(scene, camera);

    if (stillActive) {
      setState('active');
      rafId = requestAnimationFrame(tick);
    } else {
      lastTime = 0;
      setState('idle');
    }
  }

  function wake() {
    if (state === 'destroyed' || state === 'context-lost') return;
    if (documentHidden || !inViewport) { cancelLoop(); setState('suspended'); return; }
    needsRender = true;
    if (!rafId) {
      setState('active');
      lastTime = 0;
      rafId = requestAnimationFrame(tick);
    }
  }

  function syncVisibility() {
    if (state === 'destroyed' || state === 'context-lost') return;
    if (documentHidden || !inViewport) { cancelLoop(); setState('suspended'); }
    else if (state === 'suspended') wake();
  }

  function focusByIndex(index) {
    if (state === 'destroyed') return;
    const nextIndex = index >= 0 && index < plaques.length ? index : -1;
    if (nextIndex === focusedIndex) return;
    focusedIndex = nextIndex;
    velX = velY = 0;

    if (focusedIndex !== -1) {
      vFocusNormal.copy(plaques[focusedIndex].normal).applyQuaternion(orbGroup.quaternion).normalize();
      if (vFocusNormal.dot(FRONT) < -0.9999) qToFront.setFromAxisAngle(UP, Math.PI);
      else qToFront.setFromUnitVectors(vFocusNormal, FRONT);
      targetOrbQuat.copy(qToFront).multiply(orbGroup.quaternion).normalize();
      if (reducedMotion) orbGroup.quaternion.copy(targetOrbQuat);
    }
    onSelectItem?.(focusedIndex === -1 ? null : plaques[focusedIndex].item);
    wake();
  }

  function resize(force = false, shouldWake = true) {
    if (state === 'destroyed') return;
    const rect = container.getBoundingClientRect();
    const w = Math.max(1, Math.round(rect.width)), h = Math.max(1, Math.round(rect.height));
    const dpr = Math.min(window.devicePixelRatio || 1, isPhoneViewport() ? 1.5 : 2);
    if (!force && w === lastWidth && h === lastHeight && dpr === lastDpr) return;

    lastWidth = w; lastHeight = h; lastDpr = dpr;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(dpr);
    renderer.setSize(w, h, false);
    if (shouldWake && state !== 'suspended' && state !== 'context-lost') wake();
  }

  function raycastAt(clientX, clientY) {
    if (meshes.length === 0) return -1;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return -1;
    ndc.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    const hits = raycaster.intersectObjects(meshes, false);
    return hits.length > 0 ? hits[0].object.userData.index : -1;
  }

  function onPointerDown(e) {
    if (state === 'destroyed' || contextLost || activePointerId !== null) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    activePointerId = e.pointerId;
    activePointerType = e.pointerType || 'mouse';
    gestureMode = 'pending';
    isDragging = false;
    startX = lastX = e.clientX;
    startY = lastY = e.clientY;
    lastMoveTime = performance.now();
  }

  function onPointerMove(e) {
    if (e.pointerId !== activePointerId) return;
    if (gestureMode === 'pending') {
      const totalDx = e.clientX - startX, totalDy = e.clientY - startY;
      if (Math.hypot(totalDx, totalDy) < DRAG_THRESHOLD_PX) return;
      if (activePointerType === 'touch' && Math.abs(totalDy) > Math.abs(totalDx) * 1.15) {
        gestureMode = 'scroll';
        activePointerId = null;
        return;
      }
      gestureMode = 'drag';
      isDragging = true;
      canvas.setPointerCapture?.(e.pointerId);
      if (focusedIndex !== -1) focusByIndex(-1);
      lastX = e.clientX; lastY = e.clientY; lastMoveTime = performance.now();
      velX = velY = 0;
      wake();
      return;
    }
    if (gestureMode !== 'drag') return;

    const now = performance.now();
    const dx = e.clientX - lastX, dy = e.clientY - lastY;
    const moveFrames = Math.max(0.25, Math.min(4, (now - lastMoveTime) / (1000 / 60)));
    lastX = e.clientX; lastY = e.clientY; lastMoveTime = now;

    const rotY = dx * DRAG_SENSITIVITY, rotX = dy * DRAG_SENSITIVITY;
    applyOrbDelta(rotX, rotY);

    if (reducedMotion) {
      velX = velY = 0;
    } else {
      velX = velX * 0.35 + Math.max(-MAX_VELOCITY, Math.min(MAX_VELOCITY, rotX / moveFrames)) * 0.65;
      velY = velY * 0.35 + Math.max(-MAX_VELOCITY, Math.min(MAX_VELOCITY, rotY / moveFrames)) * 0.65;
    }
    wake();
  }

  function finishPointer(e, isCancel) {
    if (e.pointerId !== activePointerId) return;
    const wasPending = gestureMode === 'pending';
    if (gestureMode === 'drag') {
      try { if (canvas.hasPointerCapture?.(e.pointerId)) canvas.releasePointerCapture(e.pointerId); }
      catch { /* ignore */ }
    }
    activePointerId = null; activePointerType = ''; gestureMode = 'idle'; isDragging = false;

    if (!isCancel && wasPending) {
      const hitIndex = raycastAt(e.clientX, e.clientY);
      if (hitIndex !== -1) focusByIndex(hitIndex === focusedIndex ? -1 : hitIndex);
      else if (focusedIndex !== -1) focusByIndex(-1);
    } else {
      wake();
    }
  }

  const onPointerUp = (e) => finishPointer(e, false);
  const onPointerCancel = (e) => finishPointer(e, true);

  function nudge(rotX, rotY) {
    if (state === 'destroyed' || contextLost) return;
    if (focusedIndex !== -1) focusByIndex(-1);
    velX = velY = 0;
    applyOrbDelta(rotX, rotY);
    wake();
  }

  function onKeyDown(e) {
    if (state === 'destroyed' || contextLost || e.target !== container) return;
    if (e.key === 'ArrowLeft') { e.preventDefault(); nudge(0, -KEY_STEP); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); nudge(0, KEY_STEP); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); nudge(-KEY_STEP, 0); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); nudge(KEY_STEP, 0); }
    else if (e.key === 'Escape' && focusedIndex !== -1) { e.preventDefault(); focusByIndex(-1); }
    else if (e.key === 'Enter') { // HC: Space is the host's rotation stop/start (BandSphere.astro)
      // HC: keyboard focus of the plaque nearest the camera (or release if one is focused)
      e.preventDefault();
      if (focusedIndex !== -1) { focusByIndex(-1); return; }
      let best = -1, bestZ = -Infinity;
      for (let i = 0; i < plaques.length; i++) {
        const z = vWorldNormal.copy(plaques[i].normal).applyQuaternion(orbGroup.quaternion).z;
        if (z > bestZ) { bestZ = z; best = i; }
      }
      focusByIndex(best);
    }
  }

  const onVisibilityChange = () => { documentHidden = document.hidden === true; syncVisibility(); };
  const onMotionChange = (e) => { reducedMotion = Boolean(e.matches); if (reducedMotion) velX = velY = 0; wake(); };

  function onWebGLContextLost(e) {
    e.preventDefault();
    contextLost = true;
    cancelLoop();
    setState('context-lost');
    onContextLost?.();
  }

  function onWebGLContextRestored() {
    contextLost = false;
    for (let i = 0; i < plaques.length; i++) {
      plaques[i].material.needsUpdate = true;
      if (plaques[i].photoMaterial) { plaques[i].photoMaterial.needsUpdate = true; plaques[i].photoMaterial.map.needsUpdate = true; }
    }
    resize(true, false);
    setState('idle');
    onContextRestored?.();
    wake();
  }

  const hadTabIndex = container.hasAttribute('tabindex');
  if (!hadTabIndex) container.setAttribute('tabindex', '0');
  container.appendChild(canvas);

  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('pointercancel', onPointerCancel);
  canvas.addEventListener('webglcontextlost', onWebGLContextLost);
  canvas.addEventListener('webglcontextrestored', onWebGLContextRestored);
  container.addEventListener('keydown', onKeyDown);
  document.addEventListener('visibilitychange', onVisibilityChange);
  motionMql?.addEventListener ? motionMql.addEventListener('change', onMotionChange) : motionMql?.addListener?.(onMotionChange);

  let resizeObserver = typeof ResizeObserver === 'function' ? new ResizeObserver(() => resize(false)) : null;
  resizeObserver?.observe(container);

  let intersectionObserver = typeof IntersectionObserver === 'function'
    ? new IntersectionObserver((entries) => {
        const entry = entries[entries.length - 1];
        if (!entry) return;
        inViewport = entry.isIntersecting;
        syncVisibility();
      }, { threshold: 0.01 })
    : null;
  intersectionObserver?.observe(container);

  resize(true, false);
  updatePlaques(1, true);
  if (documentHidden || !inViewport) {
    setState('suspended');
  } else {
    renderer.render(scene, camera);
    if (autoRotate && !paused && !reducedMotion) wake();
    else setState('idle');
  }

  // HC: photos start loading only now, after the opt-in mount, and never block the scene.
  for (let i = 0; i < plaques.length; i++) loadPhoto(plaques[i]);

  function pause() {
    if (state === 'destroyed') return;
    paused = true;
    velX = velY = 0;
    if (state === 'active' && !isDragging && focusedIndex === -1 && globalFocusMix === 0) {
      cancelLoop();
      setState('idle');
    }
  }

  function resume() {
    if (state === 'destroyed') return;
    paused = false;
    wake();
  }

  function setFocus(idOrNull) {
    if (idOrNull === null || idOrNull === undefined) { focusByIndex(-1); return; }
    focusByIndex(plaques.findIndex((p) => p.item.id === idOrNull));
  }

  function getState() {
    const q = orbGroup.quaternion;
    return {
      state, paused, autoRotate, reducedMotion,
      focusedId: focusedIndex === -1 ? null : plaques[focusedIndex].item.id,
      focusedIndex, inViewport, documentHidden, contextLost,
      rafActive: rafId !== 0, itemCount: plaques.length, photos: { ...photoStats, pending: photoJobs.size },
      rotation: { x: q.x, y: q.y, z: q.z, w: q.w },
      velocity: { x: velX, y: velY },
    };
  }

  function destroy() {
    if (state === 'destroyed') return;
    cancelLoop();
    setState('destroyed');

    canvas.removeEventListener('pointerdown', onPointerDown);
    canvas.removeEventListener('pointermove', onPointerMove);
    canvas.removeEventListener('pointerup', onPointerUp);
    canvas.removeEventListener('pointercancel', onPointerCancel);
    canvas.removeEventListener('webglcontextlost', onWebGLContextLost);
    canvas.removeEventListener('webglcontextrestored', onWebGLContextRestored);
    container.removeEventListener('keydown', onKeyDown);
    document.removeEventListener('visibilitychange', onVisibilityChange);
    motionMql?.removeEventListener ? motionMql.removeEventListener('change', onMotionChange) : motionMql?.removeListener?.(onMotionChange);

    resizeObserver?.disconnect();
    resizeObserver = null;
    intersectionObserver?.disconnect();
    intersectionObserver = null;

    for (const ctrl of photoJobs) ctrl.abort(); // late photo results are dropped
    photoJobs.clear();
    for (let i = 0; i < plaques.length; i++) {
      orbGroup.remove(plaques[i].mesh);
      plaques[i].material.dispose();
      const pm = plaques[i].photoMaterial;
      if (pm) { pm.map?.image?.close?.(); pm.map?.dispose(); pm.dispose(); plaques[i].photoMaterial = null; }
    }
    plaques.length = meshes.length = 0;
    sharedGeometry.dispose();
    renderer.dispose();
    try { renderer.forceContextLoss?.(); } catch { /* ignore */ }
    if (canvas.parentNode === container) container.removeChild(canvas);
    if (!hadTabIndex) container.removeAttribute('tabindex');
  }

  // HC: test readback of each plaque's world-space footprint (proportions, focus scale)
  function getPlaques() {
    return plaques.map((p) => ({
      id: p.item.id, w: p.w, h: p.h, sx: p.mesh.scale.x, sy: p.mesh.scale.y, photo: p.photo,
      tex: p.photoMaterial ? { w: p.photoMaterial.map.image.width, h: p.photoMaterial.map.image.height, colorSpace: p.photoMaterial.map.colorSpace } : null,
    }));
  }

  return { pause, resume, destroy, getState, nudge, setFocus, getPlaques };
}
