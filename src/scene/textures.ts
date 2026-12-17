import * as THREE from 'three';

/** Tiled cement/concrete pavement texture with aggregate grain & expansion joints */
export function createCementPavementTexture(baseHex: string): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 2800; i++) {
    const x = (i * 73) % size;
    const y = (i * 137) % size;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.09)' : 'rgba(0,0,0,0.09)';
    ctx.fillRect(x, y, 2, 2);
  }

  ctx.strokeStyle = 'rgba(15, 23, 42, 0.24)';
  ctx.lineWidth = 2;
  for (let p = 0; p <= size; p += 64) {
    ctx.beginPath();
    ctx.moveTo(p, 0);
    ctx.lineTo(p, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, p);
    ctx.lineTo(size, p);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(16, 11);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Surrounding urban asphalt & street lane texture outside the venue perimeter */
export function createSurroundingAsphaltTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#1E242D';
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 3200; i++) {
    const x = (i * 91) % size;
    const y = (i * 151) % size;
    ctx.fillStyle = i % 3 === 0 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.18)';
    ctx.fillRect(x, y, 2, 2);
  }

  ctx.fillStyle = 'rgba(226, 232, 240, 0.22)';
  for (let y = 8; y < size; y += 48) {
    ctx.fillRect(size / 2 - 2, y, 4, 24);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(14, 14);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Architectural building facade texture with window bays, mullions & concrete courses */
export function createBuildingFacadeTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 600; i++) {
    ctx.fillStyle = i % 2 === 0 ? 'rgba(0,0,0,0.04)' : 'rgba(255,255,255,0.05)';
    ctx.fillRect((i * 43) % size, (i * 89) % size, 2, 2);
  }

  for (let y = 14; y < size - 12; y += 32) {
    for (let x = 10; x < size - 10; x += 28) {
      ctx.fillStyle = 'rgba(15, 23, 42, 0.28)';
      ctx.fillRect(x, y, 16, 17);
      ctx.fillStyle = 'rgba(186, 230, 253, 0.22)';
      ctx.fillRect(x + 2, y + 2, 5, 13);
    }
  }

  ctx.strokeStyle = 'rgba(0, 0, 0, 0.14)';
  ctx.lineWidth = 2;
  for (let y = 32; y < size; y += 32) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(size, y);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Textured concrete gravel / parapet surface for building rooftops */
export function createRooftopTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 1100; i++) {
    ctx.fillStyle = i % 2 === 0 ? 'rgba(0,0,0,0.12)' : 'rgba(255,255,255,0.08)';
    ctx.fillRect((i * 53) % size, (i * 101) % size, 2, 2);
  }
  ctx.strokeStyle = 'rgba(0,0,0,0.18)';
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, size - 4, size - 4);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Crosswalk / threshold stripe texture for Entry (Blue) and Exit (Green) zones */
export function createThresholdStripeTexture(primaryHex: string): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = primaryHex;
  ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
  for (let x = 8; x < size; x += 28) {
    ctx.fillRect(x, 10, 14, size - 20);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Diagonal safety-stripe chevron texture for roadblock hazards, diversion boards & gate arms */
export function createHazardChevronTexture(
  bgHex: string,
  stripeHex: string
): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = bgHex;
  ctx.fillRect(0, 0, size, size);

  ctx.fillStyle = stripeHex;
  for (let offset = -size; offset < size * 2; offset += 32) {
    ctx.beginPath();
    ctx.moveTo(offset, 0);
    ctx.lineTo(offset + 16, 0);
    ctx.lineTo(offset + 16 - size, size);
    ctx.lineTo(offset - size, size);
    ctx.closePath();
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Rough weathered concrete texture */
export function createRoughConcreteTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#CBD5E1';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 1400; i++) {
    ctx.fillStyle = i % 2 === 0 ? 'rgba(0,0,0,0.1)' : 'rgba(255,255,255,0.12)';
    ctx.fillRect((i * 37) % size, (i * 83) % size, 2, 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** LED Overhead Gantry Signboard texture (`<<< BYPASS GATE >>>`) */
export function createGantrySignTexture(): THREE.CanvasTexture {
  const w = 256;
  const h = 64;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#05080F';
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = '#22C55E';
  ctx.lineWidth = 4;
  ctx.strokeRect(3, 3, w - 6, h - 6);

  ctx.fillStyle = '#22C55E';
  ctx.font = 'bold 20px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('<<< BYPASS GATE >>>', w / 2, h / 2);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Realistic human head texture with warm skin tone, hair crown & subtle facial features */
export function createHumanHeadTexture(): THREE.CanvasTexture {
  const w = 128;
  const h = 128;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#E8BE9E';
  ctx.fillRect(0, 0, w, h);

  const skinGrad = ctx.createLinearGradient(0, 0, 0, h);
  skinGrad.addColorStop(0, 'rgba(0,0,0,0.08)');
  skinGrad.addColorStop(0.5, 'rgba(255,255,255,0.06)');
  skinGrad.addColorStop(1, 'rgba(120,60,30,0.14)');
  ctx.fillStyle = skinGrad;
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = '#1E1B18';
  ctx.fillRect(0, 0, w, 46);
  ctx.fillRect(0, 46, 36, 48);
  ctx.fillRect(w - 36, 46, 36, 48);

  ctx.fillStyle = '#1E293B';
  ctx.beginPath();
  ctx.arc(w * 0.43, h * 0.56, 3.2, 0, Math.PI * 2);
  ctx.arc(w * 0.57, h * 0.56, 3.2, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Galvanized perforated steel crowd-control barricade mesh texture */
export function createSteelMeshBarricadeTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#94A3B8';
  ctx.fillRect(0, 0, size, size);

  ctx.fillStyle = '#CBD5E1';
  ctx.fillRect(0, 0, size, 12);
  ctx.fillRect(0, size - 12, size, 12);
  ctx.fillRect(0, 0, 10, size);
  ctx.fillRect(size - 10, 0, 10, size);

  ctx.fillStyle = '#475569';
  for (let x = 16; x < size - 12; x += 14) {
    ctx.fillRect(x, 12, 6, size - 24);
  }

  ctx.fillStyle = '#16A34A';
  ctx.fillRect(10, size / 2 - 10, size - 20, 20);
  ctx.fillStyle = '#FFFFFF';
  for (let x = 14; x < size - 16; x += 22) {
    ctx.fillRect(x, size / 2 - 7, 10, 14);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Procedural Jersey-barrier poured concrete CanvasTexture (aggregate grain, formwork seams & tie-rod dimples) */
export function createConcreteBarrierTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 0, size);
  grad.addColorStop(0, '#B5B0A6');
  grad.addColorStop(0.55, '#9F998E');
  grad.addColorStop(1, '#857F75');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 3400; i++) {
    const x = (i * 73) % size;
    const y = (i * 139) % size;
    const sz = i % 5 === 0 ? 2 : 1;
    ctx.fillStyle =
      i % 3 === 0
        ? 'rgba(255, 250, 240, 0.12)'
        : i % 3 === 1
        ? 'rgba(24, 24, 27, 0.14)'
        : 'rgba(120, 113, 108, 0.10)';
    ctx.fillRect(x, y, sz, sz);
  }

  ctx.strokeStyle = 'rgba(24, 24, 27, 0.18)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, size * 0.5);
  ctx.lineTo(size, size * 0.5);
  ctx.stroke();

  ctx.fillStyle = 'rgba(24, 24, 27, 0.28)';
  for (const tx of [48, 128, 208]) {
    for (const ty of [64, 192]) {
      ctx.beginPath();
      ctx.arc(tx, ty, 3, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 1);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
