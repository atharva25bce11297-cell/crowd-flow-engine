import * as THREE from 'three';

const TEX_SIZE = 512;

export interface SharedMaquettePbrMaps {
  floorAlbedoLight: THREE.CanvasTexture;
  floorAlbedoDark: THREE.CanvasTexture;
  concreteRoughness: THREE.CanvasTexture;
  concreteNormal: THREE.CanvasTexture;
  wallNormal: THREE.CanvasTexture;
  brushedAluminumAlbedo: THREE.CanvasTexture;
  brushedAluminumRoughness: THREE.CanvasTexture;
  bollardAlbedoLight: THREE.CanvasTexture;
  bollardAlbedoDark: THREE.CanvasTexture;
}

let cachedMaps: SharedMaquettePbrMaps | null = null;
let dropInProbeStarted = false;
const dropInOverrides: {
  albedo?: THREE.Texture;
  roughness?: THREE.Texture;
  normal?: THREE.Texture;
} = {};
const overrideListeners = new Set<() => void>();

function seededNoise(i: number, salt: number): number {
  const x = Math.sin(i * 12.9898 + salt * 78.233) * 43758.5453;
  return x - Math.floor(x);
}

function makeRepeatCanvasTex(
  canvas: HTMLCanvasElement,
  repeatX: number,
  repeatY: number,
  srgb: boolean
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 4;
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function buildTerrazzoConcreteAlbedo(baseHex: string, darkMode: boolean): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = TEX_SIZE;
  canvas.height = TEX_SIZE;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);

  // Fine mineral plaster & concrete pore variation
  for (let i = 0; i < 6500; i++) {
    const x = Math.floor(seededNoise(i, 1) * TEX_SIZE);
    const y = Math.floor(seededNoise(i, 2) * TEX_SIZE);
    const sz = i % 7 === 0 ? 2 : 1;
    const isLight = i % 2 === 0;
    ctx.fillStyle = darkMode
      ? isLight
        ? 'rgba(255,255,255,0.032)'
        : 'rgba(0,0,0,0.055)'
      : isLight
      ? 'rgba(255,252,245,0.12)'
      : 'rgba(65,58,48,0.045)';
    ctx.fillRect(x, y, sz, sz);
  }

  // Subtle terrazzo mineral flecks
  for (let i = 0; i < 420; i++) {
    const x = Math.floor(seededNoise(i, 5) * TEX_SIZE);
    const y = Math.floor(seededNoise(i, 6) * TEX_SIZE);
    const r = 0.8 + seededNoise(i, 7) * 1.4;
    ctx.fillStyle = darkMode
      ? i % 3 === 0
        ? 'rgba(148,163,184,0.07)'
        : 'rgba(15,23,42,0.10)'
      : i % 3 === 0
      ? 'rgba(120,113,108,0.08)'
      : 'rgba(255,255,255,0.16)';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Faint architectural slab expansion joints
  ctx.strokeStyle = darkMode ? 'rgba(0,0,0,0.16)' : 'rgba(100,92,80,0.08)';
  ctx.lineWidth = 1.5;
  for (let p = 0; p < TEX_SIZE; p += 128) {
    ctx.beginPath();
    ctx.moveTo(p + 0.5, 0);
    ctx.lineTo(p + 0.5, TEX_SIZE);
    ctx.moveTo(0, p + 0.5);
    ctx.lineTo(TEX_SIZE, p + 0.5);
    ctx.stroke();
  }

  return makeRepeatCanvasTex(canvas, 8, 6, true);
}

function buildConcreteRoughnessMap(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = TEX_SIZE;
  canvas.height = TEX_SIZE;
  const ctx = canvas.getContext('2d')!;

  // High roughness base (~0.88 -> grayscale ~224) for authentic matte stone
  ctx.fillStyle = 'rgb(224,224,224)';
  ctx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);

  for (let i = 0; i < 7000; i++) {
    const x = Math.floor(seededNoise(i, 11) * TEX_SIZE);
    const y = Math.floor(seededNoise(i, 12) * TEX_SIZE);
    const v = 198 + Math.floor(seededNoise(i, 13) * 52);
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.fillRect(x, y, i % 4 === 0 ? 3 : 2, 2);
  }

  return makeRepeatCanvasTex(canvas, 8, 6, false);
}

function buildMicroNormalMap(strength = 18, repeatX = 8, repeatY = 6): THREE.CanvasTexture {
  const size = 256;
  const height = new Float32Array(size * size);
  for (let i = 0; i < size * size; i++) {
    height[i] = seededNoise(i, 21) * 0.65 + seededNoise(i >> 1, 23) * 0.35;
  }

  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const data = img.data;

  for (let y = 0; y < size; y++) {
    const yPrev = (y - 1 + size) % size;
    const yNext = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xPrev = (x - 1 + size) % size;
      const xNext = (x + 1) % size;
      const dx = (height[y * size + xNext] - height[y * size + xPrev]) * strength;
      const dy = (height[yNext * size + x] - height[yPrev * size + x]) * strength;
      const nx = -dx;
      const ny = -dy;
      const nz = 1.0;
      const invLen = 1 / Math.hypot(nx, ny, nz);
      const o = (y * size + x) * 4;
      data[o] = Math.round((nx * invLen * 0.5 + 0.5) * 255);
      data[o + 1] = Math.round((ny * invLen * 0.5 + 0.5) * 255);
      data[o + 2] = Math.round((nz * invLen * 0.5 + 0.5) * 255);
      data[o + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return makeRepeatCanvasTex(canvas, repeatX, repeatY, false);
}

function buildBrushedAluminumAlbedo(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#C9CFD6';
  ctx.fillRect(0, 0, size, size);
  for (let y = 0; y < size; y++) {
    const shade = Math.floor(seededNoise(y, 31) * 26) - 13;
    ctx.fillStyle = shade >= 0 ? `rgba(255,255,255,${shade / 255})` : `rgba(15,23,42,${-shade / 255})`;
    ctx.fillRect(0, y, size, 1);
  }
  return makeRepeatCanvasTex(canvas, 2, 2, true);
}

function buildBrushedAluminumRoughness(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = 'rgb(76,76,76)';
  ctx.fillRect(0, 0, size, size);
  for (let y = 0; y < size; y++) {
    const v = 58 + Math.floor(seededNoise(y, 37) * 44);
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.fillRect(0, y, size, 1);
  }
  return makeRepeatCanvasTex(canvas, 2, 2, false);
}

function buildBollardConcreteAlbedo(baseHex: string, darkMode: boolean): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 2400; i++) {
    const x = Math.floor(seededNoise(i, 41) * size);
    const y = Math.floor(seededNoise(i, 42) * size);
    ctx.fillStyle = darkMode
      ? i % 2 === 0
        ? 'rgba(255,255,255,0.05)'
        : 'rgba(0,0,0,0.09)'
      : i % 2 === 0
      ? 'rgba(255,255,255,0.12)'
      : 'rgba(40,36,30,0.07)';
    ctx.fillRect(x, y, 2, 2);
  }
  return makeRepeatCanvasTex(canvas, 2, 2, true);
}

async function probeImageTexture(
  url: string,
  srgb: boolean,
  repeatX: number,
  repeatY: number
): Promise<THREE.Texture | null> {
  try {
    const res = await fetch(url, { method: 'HEAD' });
    const ct = (res.headers.get('content-type') || '').toLowerCase();
    if (!res.ok || !ct.startsWith('image/')) return null;
    return await new Promise((resolve) => {
      const loader = new THREE.TextureLoader();
      loader.load(
        url,
        (tex) => {
          tex.wrapS = THREE.RepeatWrapping;
          tex.wrapT = THREE.RepeatWrapping;
          tex.repeat.set(repeatX, repeatY);
          tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
          tex.anisotropy = 4;
          resolve(tex);
        },
        undefined,
        () => resolve(null)
      );
    });
  } catch {
    return null;
  }
}

/**
 * Returns singleton procedural PBR textures with automatic drop-in CC0 .webp upgrade support
 * (public/textures/concrete_albedo.webp, concrete_roughness.webp, concrete_normal.webp).
 */
export function getSharedMaquetteMaps(): SharedMaquettePbrMaps {
  if (!cachedMaps) {
    cachedMaps = {
      floorAlbedoLight: buildTerrazzoConcreteAlbedo('#EAE5DA', false),
      floorAlbedoDark: buildTerrazzoConcreteAlbedo('#1D2128', true),
      concreteRoughness: buildConcreteRoughnessMap(),
      concreteNormal: buildMicroNormalMap(0.65, 8, 6),
      wallNormal: buildMicroNormalMap(0.5, 4, 2),
      brushedAluminumAlbedo: buildBrushedAluminumAlbedo(),
      brushedAluminumRoughness: buildBrushedAluminumRoughness(),
      bollardAlbedoLight: buildBollardConcreteAlbedo('#CCC6BA', false),
      bollardAlbedoDark: buildBollardConcreteAlbedo('#43403A', true),
    };
  }

  if (!dropInProbeStarted && typeof window !== 'undefined') {
    dropInProbeStarted = true;
    void Promise.all([
      probeImageTexture('/textures/concrete_albedo.webp', true, 8, 6),
      probeImageTexture('/textures/concrete_roughness.webp', false, 8, 6),
      probeImageTexture('/textures/concrete_normal.webp', false, 8, 6),
    ]).then(([albedo, roughness, normal]) => {
      let changed = false;
      if (albedo) {
        dropInOverrides.albedo = albedo;
        changed = true;
      }
      if (roughness) {
        dropInOverrides.roughness = roughness;
        changed = true;
      }
      if (normal) {
        dropInOverrides.normal = normal;
        changed = true;
      }
      if (changed) {
        overrideListeners.forEach((cb) => cb());
      }
    });
  }

  return cachedMaps;
}

export function getEffectiveConcreteMaps() {
  const base = getSharedMaquetteMaps();
  return {
    ...base,
    dropInAlbedo: dropInOverrides.albedo ?? null,
    effectiveRoughness: dropInOverrides.roughness ?? base.concreteRoughness,
    effectiveNormal: dropInOverrides.normal ?? base.concreteNormal,
  };
}

export function subscribeConcreteMapOverrides(cb: () => void): () => void {
  overrideListeners.add(cb);
  return () => {
    overrideListeners.delete(cb);
  };
}
