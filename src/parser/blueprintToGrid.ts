import { CellType, VenueGrid, VenueVisualTheme } from '../types';

export interface BlueprintParseOptions {
  cols?: number;
  rows?: number;
  threshold: number; // 0..255 grayscale cutoff; darker pixels become WALL
  widthMeters: number;
  name: string;
  invert?: boolean;             // True for dark-background blueprints with white walls
  autoDetectPolarity?: boolean; // Automatically flip invert when wallRatio > 0.50
  noiseCleanup?: boolean;       // Prune disconnected text labels & isolated specks (default true)
}

/**
 * Flood-fills inward from non-wall perimeter border cells (row 0/rows-1, col 0/cols-1 BEFORE outer containment)
 * to identify outside parking-lot / margin cells (EXTERIOR_VOID) outside enclosed building walls.
 */
export function computeExteriorVoidMask(
  cells: Uint8Array,
  cols: number,
  rows: number,
  allowSecondRing = false
): Uint8Array {
  const n = cols * rows;
  const mask = new Uint8Array(n);
  const q = new Int32Array(n);
  let head = 0;
  let tail = 0;
  let totalFloor = 0;

  for (let i = 0; i < n; i++) {
    if (cells[i] !== CellType.WALL) totalFloor++;
  }
  if (totalFloor === 0) return mask;

  const trySeed = (x: number, z: number) => {
    const idx = z * cols + x;
    if (cells[idx] !== CellType.WALL && mask[idx] === 0) {
      mask[idx] = 1;
      q[tail++] = idx;
    }
  };

  for (let x = 0; x < cols; x++) {
    trySeed(x, 0);
    trySeed(x, rows - 1);
    if (allowSecondRing && rows > 4) {
      trySeed(x, 1);
      trySeed(x, rows - 2);
    }
  }
  for (let z = 0; z < rows; z++) {
    trySeed(0, z);
    trySeed(cols - 1, z);
    if (allowSecondRing && cols > 4) {
      trySeed(1, z);
      trySeed(cols - 2, z);
    }
  }

  while (head < tail) {
    const cur = q[head++];
    const cx = cur % cols;
    const cz = (cur / cols) | 0;
    if (cx > 0) {
      const ni = cur - 1;
      if (cells[ni] !== CellType.WALL && mask[ni] === 0) {
        mask[ni] = 1;
        q[tail++] = ni;
      }
    }
    if (cx < cols - 1) {
      const ni = cur + 1;
      if (cells[ni] !== CellType.WALL && mask[ni] === 0) {
        mask[ni] = 1;
        q[tail++] = ni;
      }
    }
    if (cz > 0) {
      const ni = cur - cols;
      if (cells[ni] !== CellType.WALL && mask[ni] === 0) {
        mask[ni] = 1;
        q[tail++] = ni;
      }
    }
    if (cz < rows - 1) {
      const ni = cur + cols;
      if (cells[ni] !== CellType.WALL && mask[ni] === 0) {
        mask[ni] = 1;
        q[tail++] = ni;
      }
    }
  }

  // If flood fill swept nearly every walkable tile (> 82%), the outer wall sits flush on the border (no yard)
  if (tail > totalFloor * 0.82) {
    mask.fill(0);
  }
  return mask;
}

export function loadImageFromFile(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = (err) => {
      URL.revokeObjectURL(url);
      reject(err);
    };
    img.src = url;
  });
}

export function loadImageFromDataUrl(dataUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = dataUrl;
  });
}

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  return (
    '#' +
    [clamp(r), clamp(g), clamp(b)]
      .map((x) => x.toString(16).padStart(2, '0'))
      .join('')
  );
}

/** Generate a subtle architectural terrazzo/stone pavement texture for clean CAD floorplans */
function createCleanCadFloorTexture(baseHex: string, cols: number, rows: number): string | undefined {
  const texW = cols * 10;
  const texH = rows * 10;
  const canvas = document.createElement('canvas');
  canvas.width = texW;
  canvas.height = texH;
  const ctx = canvas.getContext('2d');
  if (!ctx) return undefined;

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, texW, texH);

  // Subtle architectural stone aggregate speckling
  for (let i = 0; i < cols * rows * 3; i++) {
    const x = ((i * 73) % texW);
    const y = ((i * 137) % texH);
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.06)' : 'rgba(15,23,42,0.06)';
    ctx.fillRect(x, y, 2, 2);
  }

  // Tile joint grid lines
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.11)';
  ctx.lineWidth = 1;
  for (let x = 0; x <= texW; x += 20) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, texH);
    ctx.stroke();
  }
  for (let y = 0; y <= texH; y += 20) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(texW, y);
    ctx.stroke();
  }

  return canvas.toDataURL('image/png');
}

/**
 * Automatically detects and strips solid dark/border frames around scanned/exported drawings
 * so outer frame borders don't pollute wall detection or aspect bounds.
 */
function detectContentCropBox(
  data: Uint8ClampedArray,
  w: number,
  h: number
): { x0: number; y0: number; x1: number; y1: number } {
  const maxTrimX = Math.floor(w * 0.045);
  const maxTrimY = Math.floor(h * 0.045);

  const isUniformDarkRow = (y: number) => {
    let darkCount = 0;
    for (let x = maxTrimX; x < w - maxTrimX; x += 2) {
      const off = (y * w + x) * 4;
      const lum = 0.299 * data[off] + 0.587 * data[off + 1] + 0.114 * data[off + 2];
      if (lum < 95) darkCount++;
    }
    const samples = Math.max(1, Math.ceil((w - 2 * maxTrimX) / 2));
    return darkCount / samples > 0.78;
  };

  const isUniformDarkCol = (x: number) => {
    let darkCount = 0;
    for (let y = maxTrimY; y < h - maxTrimY; y += 2) {
      const off = (y * w + x) * 4;
      const lum = 0.299 * data[off] + 0.587 * data[off + 1] + 0.114 * data[off + 2];
      if (lum < 95) darkCount++;
    }
    const samples = Math.max(1, Math.ceil((h - 2 * maxTrimY) / 2));
    return darkCount / samples > 0.78;
  };

  let x0 = 0;
  let x1 = w;
  let y0 = 0;
  let y1 = h;

  while (y0 < maxTrimY && isUniformDarkRow(y0)) y0++;
  while (h - y1 < maxTrimY && y1 - 1 > y0 + 20 && isUniformDarkRow(y1 - 1)) y1--;
  while (x0 < maxTrimX && isUniformDarkCol(x0)) x0++;
  while (w - x1 < maxTrimX && x1 - 1 > x0 + 20 && isUniformDarkCol(x1 - 1)) x1--;

  return { x0, y0, x1, y1 };
}

/**
 * Converts any 2D floorplan / CAD blueprint / aerial / map image (PNG/JPG/SVG) into an
 * aspect-accurate VenueGrid, auto-detecting thin-line CAD blueprints vs colored maps,
 * extracting palette & floor textures, and placing connected SPAWN & EXIT gates.
 */
export function parseBlueprintImageToGrid(
  img: HTMLImageElement,
  options: BlueprintParseOptions
): VenueGrid {
  const natW = Math.max(1, img.naturalWidth || img.width || 800);
  const natH = Math.max(1, img.naturalHeight || img.height || 500);
  const aspect = natW / natH;

  const estCols = options.cols ? Math.min(80, options.cols) : aspect >= 1 ? 80 : Math.max(36, Math.min(80, Math.round(56 * aspect)));
  const estRows = options.rows ? Math.min(56, options.rows) : aspect >= 1 ? Math.max(36, Math.min(56, Math.round(80 / aspect))) : 56;

  // Sample at high native resolution (up to 1080px long side) so 1-2px CAD lines stay crisp
  const maxSampleDim = 1080;
  const scale = Math.min(1, maxSampleDim / Math.max(natW, natH));
  const rawW = Math.max(estCols * 5, Math.round(natW * scale));
  const rawH = Math.max(estRows * 5, Math.round(natH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = rawW;
  canvas.height = rawH;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    throw new Error('Could not initialize offscreen 2D canvas.');
  }

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, rawW, rawH);
  ctx.drawImage(img, 0, 0, rawW, rawH);

  const { data } = ctx.getImageData(0, 0, rawW, rawH);
  const frameCrop = detectContentCropBox(data, rawW, rawH);

  // Automatic polarity detection: check wallRatio = wallPixels / totalPixels; if > 0.50, auto-invert
  let invert = Boolean(options.invert);
  let autoInverted = false;
  const doCleanup = options.noiseCleanup !== false;
  const inkCutoff = Math.min(options.threshold, 178);

  const measurePolarity = (inv: boolean) => {
    let totalSampled = 0;
    let brightPaperPx = 0;
    let darkInkPx = 0;
    for (let py = frameCrop.y0; py < frameCrop.y1; py += 2) {
      for (let px = frameCrop.x0; px < frameCrop.x1; px += 2) {
        const off = (py * rawW + px) * 4;
        const r = data[off];
        const g = data[off + 1];
        const b = data[off + 2];
        const rawLum = 0.299 * r + 0.587 * g + 0.114 * b;
        const lum = inv ? 255 - rawLum : rawLum;
        const sat = Math.max(r, g, b) - Math.min(r, g, b);
        totalSampled++;
        if (lum > 208 && sat < 30) brightPaperPx++;
        if (lum < options.threshold) darkInkPx++;
      }
    }
    return {
      brightPaperRatio: brightPaperPx / Math.max(1, totalSampled),
      wallRatio: darkInkPx / Math.max(1, totalSampled),
    };
  };

  let pol = measurePolarity(invert);
  if (options.autoDetectPolarity && pol.wallRatio > 0.5) {
    invert = !invert;
    autoInverted = true;
    pol = measurePolarity(invert);
  }

  // Tight structural bounding-box auto-crop (pad by 2 cells so building fills 85%-90% of grid)
  const cropW0 = Math.max(1, frameCrop.x1 - frameCrop.x0);
  const cropH0 = Math.max(1, frameCrop.y1 - frameCrop.y0);
  const bCutoff = pol.brightPaperRatio > 0.52 ? Math.max(35, Math.min(218, options.threshold + 24)) : options.threshold;
  let bMinX = frameCrop.x1;
  let bMaxX = frameCrop.x0;
  let bMinY = frameCrop.y1;
  let bMaxY = frameCrop.y0;
  for (let py = frameCrop.y0; py < frameCrop.y1; py += 2) {
    let rowHits = 0;
    let rowFirstX = -1;
    let rowLastX = -1;
    for (let px = frameCrop.x0; px < frameCrop.x1; px += 2) {
      const off = (py * rawW + px) * 4;
      const rawLum = 0.299 * data[off] + 0.587 * data[off + 1] + 0.114 * data[off + 2];
      const lum = invert ? 255 - rawLum : rawLum;
      if (lum < bCutoff) {
        rowHits++;
        if (rowFirstX === -1) rowFirstX = px;
        rowLastX = px;
      }
    }
    if (rowHits >= 3) {
      if (rowFirstX < bMinX) bMinX = rowFirstX;
      if (rowLastX > bMaxX) bMaxX = rowLastX;
      if (py < bMinY) bMinY = py;
      if (py > bMaxY) bMaxY = py;
    }
  }

  let crop = { ...frameCrop };
  if (bMaxX - bMinX > cropW0 * 0.18 && bMaxY - bMinY > cropH0 * 0.18) {
    const padX = Math.max(4, Math.round(((bMaxX - bMinX) / 76) * 2));
    const padY = Math.max(4, Math.round(((bMaxY - bMinY) / 52) * 2));
    crop = {
      x0: Math.max(frameCrop.x0, bMinX - padX),
      y0: Math.max(frameCrop.y0, bMinY - padY),
      x1: Math.min(frameCrop.x1, bMaxX + padX),
      y1: Math.min(frameCrop.y1, bMaxY + padY),
    };
  }

  const cropW = Math.max(24, crop.x1 - crop.x0);
  const cropH = Math.max(24, crop.y1 - crop.y0);
  const cropAspect = cropW / cropH;

  // Clamp parsed grid strictly to max 80x56 for locked 60 FPS WebGL + Physics
  const cols = options.cols
    ? Math.min(80, Math.max(24, options.cols))
    : cropAspect >= 1
    ? 80
    : Math.max(36, Math.min(80, Math.round(56 * cropAspect)));
  const rows = options.rows
    ? Math.min(56, Math.max(24, options.rows))
    : cropAspect >= 1
    ? Math.max(36, Math.min(56, Math.round(80 / cropAspect)))
    : 56;

  // Re-evaluate CAD classification inside auto-cropped bounding box
  let totalSampled = 0;
  let brightPaperPx = 0;
  let darkInkPx = 0;

  for (let py = crop.y0; py < crop.y1; py += 2) {
    for (let px = crop.x0; px < crop.x1; px += 2) {
      const off = (py * rawW + px) * 4;
      const r = data[off];
      const g = data[off + 1];
      const b = data[off + 2];
      const rawLum = 0.299 * r + 0.587 * g + 0.114 * b;
      const lum = invert ? 255 - rawLum : rawLum;
      const sat = Math.max(r, g, b) - Math.min(r, g, b);
      totalSampled++;
      if (lum > 208 && sat < 30) brightPaperPx++;
      if (lum < inkCutoff) darkInkPx++;
    }
  }

  const brightPaperRatio = brightPaperPx / Math.max(1, totalSampled);
  const darkInkRatio = darkInkPx / Math.max(1, totalSampled);
  const isCadLineArt =
    brightPaperRatio > 0.56 && darkInkRatio > 0.005 && darkInkRatio < 0.34;
  // Include JPEG-antialiased dark-gray wall strokes while staying below paper/watermarks
  const cadInkCutoff = Math.max(35, Math.min(218, options.threshold + 24));

  // For CAD blueprints: build pixel-level structural ink mask (strips tiny disconnected text chars)
  let cadPixelMask: Uint8Array | null = null;
  if (isCadLineArt) {
    const pxCount = rawW * rawH;
    cadPixelMask = new Uint8Array(pxCount);
    for (let py = crop.y0; py < crop.y1; py++) {
      for (let px = crop.x0; px < crop.x1; px++) {
        const idx = py * rawW + px;
        const off = idx * 4;
        const a = data[off + 3] / 255;
        const effR = data[off] * a + 255 * (1 - a);
        const effG = data[off + 1] * a + 255 * (1 - a);
        const effB = data[off + 2] * a + 255 * (1 - a);
        const rawLum = 0.299 * effR + 0.587 * effG + 0.114 * effB;
        const lum = invert ? 255 - rawLum : rawLum;
        if (lum < cadInkCutoff) {
          cadPixelMask[idx] = 1;
        }
      }
    }

    if (doCleanup) {
      // Remove small isolated text characters & tiny ticks (< 46 pixels) at native resolution
      const pVisited = new Uint8Array(pxCount);
      const pQueue = new Int32Array(pxCount);
      for (let py = crop.y0; py < crop.y1; py++) {
        for (let px = crop.x0; px < crop.x1; px++) {
          const startIdx = py * rawW + px;
          if (cadPixelMask[startIdx] !== 1 || pVisited[startIdx]) continue;
          let head = 0;
          let tail = 0;
          pQueue[tail++] = startIdx;
          pVisited[startIdx] = 1;
          while (head < tail) {
            const cur = pQueue[head++];
            const cx = cur % rawW;
            const cy = (cur / rawW) | 0;
            for (let dy = -1; dy <= 1; dy++) {
              for (let dx = -1; dx <= 1; dx++) {
                if (dx === 0 && dy === 0) continue;
                const nx = cx + dx;
                const ny = cy + dy;
                if (nx < crop.x0 || nx >= crop.x1 || ny < crop.y0 || ny >= crop.y1) continue;
                const nIdx = ny * rawW + nx;
                if (cadPixelMask[nIdx] === 1 && !pVisited[nIdx]) {
                  pVisited[nIdx] = 1;
                  pQueue[tail++] = nIdx;
                }
              }
            }
          }
          if (tail < 46) {
            for (let k = 0; k < tail; k++) {
              cadPixelMask[pQueue[k]] = 0;
            }
          }
        }
      }
    }
  }

  const cells = new Uint8Array(cols * rows);
  const cellColors = new Uint8Array(cols * rows * 3);

  for (let gz = 0; gz < rows; gz++) {
    const py0 = crop.y0 + Math.floor((gz / rows) * cropH);
    const py1 = Math.max(py0 + 1, crop.y0 + Math.floor(((gz + 1) / rows) * cropH));
    const cellH = py1 - py0;

    for (let gx = 0; gx < cols; gx++) {
      const px0 = crop.x0 + Math.floor((gx / cols) * cropW);
      const px1 = Math.max(px0 + 1, crop.x0 + Math.floor(((gx + 1) / cols) * cropW));
      const cellW = px1 - px0;

      let darkPixels = 0;
      let totalPx = 0;
      let rSum = 0;
      let gSum = 0;
      let bSum = 0;
      let wallRSum = 0;
      let wallGSum = 0;
      let wallBSum = 0;

      // Track row & column coverage so orthogonal AND diagonal walls register cleanly
      const colHasInk = new Uint8Array(cellW);
      let rowInkHits = 0;

      for (let py = py0; py < py1; py++) {
        let rowHasInk = false;
        for (let px = px0; px < px1; px++) {
          const pIdx = py * rawW + px;
          const off = pIdx * 4;
          const a = data[off + 3] / 255;
          const effR = data[off] * a + 225 * (1 - a);
          const effG = data[off + 1] * a + 228 * (1 - a);
          const effB = data[off + 2] * a + 232 * (1 - a);

          rSum += effR;
          gSum += effG;
          bSum += effB;
          totalPx++;

          const rawLum = 0.299 * effR + 0.587 * effG + 0.114 * effB;
          const lum = invert ? 255 - rawLum : rawLum;
          const isInk = cadPixelMask ? cadPixelMask[pIdx] === 1 : lum < options.threshold;
          if (isInk) {
            darkPixels++;
            wallRSum += effR;
            wallGSum += effG;
            wallBSum += effB;
            rowHasInk = true;
            colHasInk[px - px0] = 1;
          }
        }
        if (rowHasInk) rowInkHits++;
      }

      let colInkHits = 0;
      for (let i = 0; i < cellW; i++) {
        if (colHasInk[i]) colInkHits++;
      }

      const darkFrac = darkPixels / Math.max(1, totalPx);
      const rowSpan = rowInkHits / Math.max(1, cellH);
      const colSpan = colInkHits / Math.max(1, cellW);
      const isDiagonalWall = rowSpan >= 0.52 && colSpan >= 0.52 && darkPixels >= 4;

      const isWall = isCadLineArt
        ? darkPixels >= 3 && (darkFrac >= 0.16 || rowSpan >= 0.58 || colSpan >= 0.58 || isDiagonalWall)
        : darkFrac >= 0.34;

      const cellIdx = gz * cols + gx;
      if (isWall) {
        cells[cellIdx] = CellType.WALL;
        cellColors[cellIdx * 3] = Math.round(wallRSum / Math.max(1, darkPixels));
        cellColors[cellIdx * 3 + 1] = Math.round(wallGSum / Math.max(1, darkPixels));
        cellColors[cellIdx * 3 + 2] = Math.round(wallBSum / Math.max(1, darkPixels));
      } else {
        cellColors[cellIdx * 3] = Math.round(rSum / Math.max(1, totalPx));
        cellColors[cellIdx * 3 + 1] = Math.round(gSum / Math.max(1, totalPx));
        cellColors[cellIdx * 3 + 2] = Math.round(bSum / Math.max(1, totalPx));
      }
    }
  }

  const cleaned = new Uint8Array(cells);

  if (isCadLineArt && doCleanup) {
    // Prune small isolated text labels, dimension ticks & watermark blobs (< 4 connected cells)
    // while keeping continuous structural walls intact across 8-connected components
    const visited = new Uint8Array(cols * rows);
    const queue = new Int32Array(cols * rows);
    for (let i = 0; i < cols * rows; i++) {
      if (cleaned[i] !== CellType.WALL || visited[i]) continue;
      let head = 0;
      let tail = 0;
      queue[tail++] = i;
      visited[i] = 1;
      while (head < tail) {
        const cur = queue[head++];
        const cx = cur % cols;
        const cz = (cur / cols) | 0;
        for (let dz = -1; dz <= 1; dz++) {
          for (let dx = -1; dx <= 1; dx++) {
            if (dx === 0 && dz === 0) continue;
            const nx = cx + dx;
            const nz = cz + dz;
            if (nx < 0 || nx >= cols || nz < 0 || nz >= rows) continue;
            const nIdx = nz * cols + nx;
            if (cleaned[nIdx] === CellType.WALL && !visited[nIdx]) {
              visited[nIdx] = 1;
              queue[tail++] = nIdx;
            }
          }
        }
      }
      if (tail < 4) {
        for (let k = 0; k < tail; k++) {
          cleaned[queue[k]] = CellType.FLOOR;
        }
      }
    }
  }

  // Gentle 1-cell speckle / pinhole pass (never seals doorways or corridors)
  for (let z = 1; z < rows - 1; z++) {
    for (let x = 1; x < cols - 1; x++) {
      const idx = z * cols + x;
      const wallNeighbors =
        (cleaned[(z - 1) * cols + x] === CellType.WALL ? 1 : 0) +
        (cleaned[(z + 1) * cols + x] === CellType.WALL ? 1 : 0) +
        (cleaned[z * cols + (x - 1)] === CellType.WALL ? 1 : 0) +
        (cleaned[z * cols + (x + 1)] === CellType.WALL ? 1 : 0);

      if (cleaned[idx] === CellType.WALL && wallNeighbors === 0) {
        cleaned[idx] = CellType.FLOOR;
      } else if (cleaned[idx] === CellType.FLOOR && wallNeighbors === 4) {
        cleaned[idx] = CellType.WALL;
      }
    }
  }

  // Exterior Flood-Fill Mask (from perimeter border inward before containment wall)
  const exteriorMask = computeExteriorVoidMask(cleaned, cols, rows, true);

  // Outer containment perimeter
  for (let x = 0; x < cols; x++) {
    cleaned[x] = CellType.WALL;
    cleaned[(rows - 1) * cols + x] = CellType.WALL;
    exteriorMask[x] = 0;
    exteriorMask[(rows - 1) * cols + x] = 0;
  }
  for (let z = 0; z < rows; z++) {
    cleaned[z * cols] = CellType.WALL;
    cleaned[z * cols + (cols - 1)] = CellType.WALL;
    exteriorMask[z * cols] = 0;
    exteriorMask[z * cols + (cols - 1)] = 0;
  }

  // Palette & ground texture derivation
  let pavementColor: string;
  let buildingColor: string;
  let rooftopColor: string;
  let floorTextureUrl: string | undefined;
  let finalCellColors: Uint8Array | undefined;

  if (isCadLineArt) {
    // Clean realistic architectural sandstone/concrete palette (no blinding paper white or CAD watermarks)
    pavementColor = '#A4ADB8';
    buildingColor = '#C4B9A8';
    rooftopColor = '#666E78';
    floorTextureUrl = createCleanCadFloorTexture(pavementColor, cols, rows);
    finalCellColors = undefined;
  } else {
    let bR = 0, bG = 0, bB = 0, bCount = 0;
    let pR = 0, pG = 0, pB = 0, pCount = 0;
    for (let i = 0; i < cols * rows; i++) {
      const r = cellColors[i * 3];
      const g = cellColors[i * 3 + 1];
      const b = cellColors[i * 3 + 2];
      if (cleaned[i] === CellType.WALL) {
        bR += r;
        bG += g;
        bB += b;
        bCount++;
      } else {
        pR += r;
        pG += g;
        pB += b;
        pCount++;
      }
    }
    const avgPave = pCount > 0 ? [pR / pCount, pG / pCount, pB / pCount] : [142, 150, 162];
    const avgBuild = bCount > 0 ? [bR / bCount, bG / bCount, bB / bCount] : [165, 150, 136];

    const buildLum = 0.299 * avgBuild[0] + 0.587 * avgBuild[1] + 0.114 * avgBuild[2];
    if (buildLum < 45) {
      avgBuild[0] = Math.min(255, avgBuild[0] + 64);
      avgBuild[1] = Math.min(255, avgBuild[1] + 72);
      avgBuild[2] = Math.min(255, avgBuild[2] + 84);
      for (let i = 0; i < cols * rows; i++) {
        if (cleaned[i] === CellType.WALL) {
          cellColors[i * 3] = Math.min(255, cellColors[i * 3] + 64);
          cellColors[i * 3 + 1] = Math.min(255, cellColors[i * 3 + 1] + 72);
          cellColors[i * 3 + 2] = Math.min(255, cellColors[i * 3 + 2] + 84);
        }
      }
    }

    pavementColor = rgbToHex(avgPave[0], avgPave[1], avgPave[2]);
    buildingColor = rgbToHex(avgBuild[0], avgBuild[1], avgBuild[2]);
    rooftopColor = rgbToHex(avgBuild[0] * 0.72, avgBuild[1] * 0.72, avgBuild[2] * 0.72);
    finalCellColors = cellColors;

    const texW = cols * 8;
    const texH = rows * 8;
    const floorCanvas = document.createElement('canvas');
    floorCanvas.width = texW;
    floorCanvas.height = texH;
    const fCtx = floorCanvas.getContext('2d');
    if (fCtx) {
      fCtx.fillStyle = pavementColor;
      fCtx.fillRect(0, 0, texW, texH);
      fCtx.drawImage(
        canvas,
        crop.x0,
        crop.y0,
        cropW,
        cropH,
        0,
        0,
        texW,
        texH
      );

      fCtx.fillStyle = pavementColor;
      for (let z = 0; z < rows; z++) {
        for (let x = 0; x < cols; x++) {
          if (cleaned[z * cols + x] === CellType.WALL) {
            fCtx.fillRect(x * 8, z * 8, 8, 8);
          }
        }
      }

      fCtx.strokeStyle = 'rgba(0, 0, 0, 0.08)';
      fCtx.lineWidth = 1;
      for (let x = 0; x <= texW; x += 16) {
        fCtx.beginPath();
        fCtx.moveTo(x, 0);
        fCtx.lineTo(x, texH);
        fCtx.stroke();
      }
      for (let y = 0; y <= texH; y += 16) {
        fCtx.beginPath();
        fCtx.moveTo(0, y);
        fCtx.lineTo(texW, y);
        fCtx.stroke();
      }
      floorTextureUrl = floorCanvas.toDataURL('image/png');
    }
  }

  // Find connected walkable regions so SPAWN & EXIT are always inside the same reachable zone
  const compId = new Int32Array(cols * rows).fill(-1);
  const compStats: Array<{
    id: number;
    size: number;
    interiorCount: number;
    cornersTouched: number;
    minX: number;
    maxX: number;
    minZ: number;
    maxZ: number;
  }> = [];

  // Exclude exteriorMask cells from floor components so SPAWN/EXIT stay strictly inside building walls
  const q = new Int32Array(cols * rows);
  let nextComp = 0;
  for (let i = 0; i < cols * rows; i++) {
    if (cleaned[i] !== CellType.FLOOR || exteriorMask[i] === 1 || compId[i] !== -1) continue;
    let head = 0;
    let tail = 0;
    q[tail++] = i;
    compId[i] = nextComp;

    let minX = cols, maxX = -1, minZ = rows, maxZ = -1;
    let interiorCount = 0;
    let cTL = false, cTR = false, cBL = false, cBR = false;

    while (head < tail) {
      const cur = q[head++];
      const cx = cur % cols;
      const cz = (cur / cols) | 0;
      if (cx < minX) minX = cx;
      if (cx > maxX) maxX = cx;
      if (cz < minZ) minZ = cz;
      if (cz > maxZ) maxZ = cz;

      if (cx > cols * 0.2 && cx < cols * 0.8 && cz > rows * 0.2 && cz < rows * 0.8) {
        interiorCount++;
      }
      if (cx <= 2 && cz <= 2) cTL = true;
      if (cx >= cols - 3 && cz <= 2) cTR = true;
      if (cx <= 2 && cz >= rows - 3) cBL = true;
      if (cx >= cols - 3 && cz >= rows - 3) cBR = true;

      const neighbors = [cur - 1, cur + 1, cur - cols, cur + cols];
      for (const nIdx of neighbors) {
        if (nIdx >= 0 && nIdx < cols * rows && cleaned[nIdx] === CellType.FLOOR && compId[nIdx] === -1) {
          compId[nIdx] = nextComp;
          q[tail++] = nIdx;
        }
      }
    }

    compStats.push({
      id: nextComp,
      size: tail,
      interiorCount,
      cornersTouched: (cTL ? 1 : 0) + (cTR ? 1 : 0) + (cBL ? 1 : 0) + (cBR ? 1 : 0),
      minX,
      maxX,
      minZ,
      maxZ,
    });
    nextComp++;
  }

  // Prefer the largest substantial interior building region if outer whitespace margin surrounds it
  let targetComp = compStats[0] ?? null;
  if (compStats.length > 0) {
    const interiorCandidates = compStats.filter(
      (c) => c.cornersTouched < 3 && c.interiorCount >= cols * rows * 0.06
    );
    if (interiorCandidates.length > 0) {
      interiorCandidates.sort((a, b) => b.interiorCount - a.interiorCount);
      targetComp = interiorCandidates[0];
    } else {
      const sorted = [...compStats].sort((a, b) => b.size - a.size);
      targetComp = sorted[0];
    }
  }

  if (targetComp && targetComp.size > 4) {
    const { id: cid, minX, maxX, minZ, maxZ } = targetComp;
    const spanX = maxX - minX;
    const spanZ = maxZ - minZ;

    if (spanX >= spanZ) {
      // Horizontal venue flow: pick contiguous opening on left vs right near structural concourse center
      const bandZMin = Math.max(minZ + 1, Math.floor(rows * 0.36));
      const bandZMax = Math.min(maxZ - 1, Math.ceil(rows * 0.64));
      const midZ = (bandZMin + bandZMax) / 2;

      const isEnclosedByWalls = (x: number, z: number) => {
        // Require building walls close above and below (excludes outer dimension-line margins)
        let up = false;
        let down = false;
        const maxLook = Math.max(8, Math.floor(rows * 0.18));
        for (let zz = Math.max(3, z - maxLook); zz < z; zz++) {
          if (cleaned[zz * cols + x] === CellType.WALL) {
            up = true;
            break;
          }
        }
        for (let zz = z + 1; zz <= Math.min(rows - 4, z + maxLook); zz++) {
          if (cleaned[zz * cols + x] === CellType.WALL) {
            down = true;
            break;
          }
        }
        return up && down;
      };

      const collectEndBand = (startX: number, endX: number, stepX: number) => {
        for (let x = startX; stepX > 0 ? x <= endX : x >= endX; x += stepX) {
          // Prefer contiguous interior walkable cells enclosed both above & below by structure walls
          const interiorCands: Array<{ idx: number; distMid: number }> = [];
          const anyCands: Array<{ idx: number; distMid: number }> = [];
          for (let z = bandZMin; z <= bandZMax; z++) {
            const idx = z * cols + x;
            if (compId[idx] === cid) {
              const adjWalkable =
                (z > 1 && compId[(z - 1) * cols + x] === cid ? 1 : 0) +
                (z < rows - 2 && compId[(z + 1) * cols + x] === cid ? 1 : 0);
              if (adjWalkable >= 1) {
                const entry = { idx, distMid: Math.abs(z - midZ) };
                anyCands.push(entry);
                if (isEnclosedByWalls(x, z)) interiorCands.push(entry);
              }
            }
          }
          if (interiorCands.length >= 2) {
            interiorCands.sort((a, b) => a.distMid - b.distMid);
            return interiorCands.slice(0, 6).map((c) => c.idx);
          }
          if (anyCands.length >= 2 && stepX === 0) {
            anyCands.sort((a, b) => a.distMid - b.distMid);
            return anyCands.slice(0, 6).map((c) => c.idx);
          }
        }
        // Fallback: any contiguous opening inside the structural band
        for (let x = startX; stepX > 0 ? x <= endX : x >= endX; x += stepX) {
          const fallback: Array<{ idx: number; distMid: number }> = [];
          for (let z = minZ + 1; z <= maxZ - 1; z++) {
            if (compId[z * cols + x] === cid) {
              fallback.push({ idx: z * cols + x, distMid: Math.abs(z - midZ) });
            }
          }
          if (fallback.length >= 2) {
            fallback.sort((a, b) => a.distMid - b.distMid);
            return fallback.slice(0, 6).map((c) => c.idx);
          }
        }
        return [];
      };

      const scanLeft = Math.max(minX + 2, Math.floor(cols * 0.06));
      const scanRight = Math.min(maxX - 2, Math.ceil(cols * 0.94));
      const spawnCells = collectEndBand(scanLeft, Math.min(maxX - 3, scanLeft + Math.floor(spanX * 0.35)), 1);
      const exitCells = collectEndBand(scanRight, Math.max(minX + 3, scanRight - Math.floor(spanX * 0.35)), -1);
      for (const idx of spawnCells) cleaned[idx] = CellType.SPAWN;
      for (const idx of exitCells) cleaned[idx] = CellType.EXIT;
    } else {
      const bandXMin = Math.max(minX + 1, Math.floor(cols * 0.2));
      const bandXMax = Math.min(maxX - 1, Math.ceil(cols * 0.8));
      const midX = (bandXMin + bandXMax) / 2;

      const collectZBand = (startZ: number, endZ: number, stepZ: number) => {
        for (let z = startZ; stepZ > 0 ? z <= endZ : z >= endZ; z += stepZ) {
          const candidates: Array<{ idx: number; distMid: number }> = [];
          for (let x = bandXMin; x <= bandXMax; x++) {
            const idx = z * cols + x;
            if (compId[idx] === cid) {
              const adjWalkable =
                (x > 1 && compId[z * cols + (x - 1)] === cid ? 1 : 0) +
                (x < cols - 2 && compId[z * cols + (x + 1)] === cid ? 1 : 0);
              if (adjWalkable >= 1) {
                candidates.push({ idx, distMid: Math.abs(x - midX) });
              }
            }
          }
          if (candidates.length >= 3) {
            candidates.sort((a, b) => a.distMid - b.distMid);
            return candidates.slice(0, 6).map((c) => c.idx);
          }
        }
        for (let z = startZ; stepZ > 0 ? z <= endZ : z >= endZ; z += stepZ) {
          const fallback: number[] = [];
          for (let x = minX + 1; x <= maxX - 1; x++) {
            if (compId[z * cols + x] === cid) fallback.push(z * cols + x);
          }
          if (fallback.length > 0) return fallback.slice(0, 5);
        }
        return [];
      };

      const scanTop = Math.max(minZ + 2, Math.floor(rows * 0.08));
      const scanBot = Math.min(maxZ - 2, Math.ceil(rows * 0.92));
      const spawnCells = collectZBand(scanTop, Math.min(maxZ - 3, scanTop + Math.floor(spanZ * 0.22)), 1);
      const exitCells = collectZBand(scanBot, Math.max(minZ + 3, scanBot - Math.floor(spanZ * 0.22)), -1);
      for (const idx of spawnCells) cleaned[idx] = CellType.SPAWN;
      for (const idx of exitCells) cleaned[idx] = CellType.EXIT;
    }
  } else {
    // Fallback open arena
    for (let z = Math.floor(rows * 0.35); z < Math.floor(rows * 0.65); z++) {
      cleaned[z * cols + 2] = CellType.FLOOR;
      cleaned[z * cols + 2] = CellType.SPAWN;
      cleaned[z * cols + (cols - 3)] = CellType.EXIT;
    }
  }

  const theme: VenueVisualTheme = {
    mode: 'CUSTOM_IMAGE',
    pavementColor,
    buildingColor,
    rooftopColor,
    floorTextureUrl,
    cellColors: finalCellColors,
  };

  return {
    id: `custom-${Date.now()}`,
    name: options.name || 'Custom Blueprint',
    cols,
    rows,
    widthMeters: Math.max(10, Math.min(250, options.widthMeters || 65)),
    cells: cleaned,
    exteriorMask,
    autoInverted,
    sourceCropFrac: {
      x: crop.x0 / rawW,
      y: crop.y0 / rawH,
      w: cropW / rawW,
      h: cropH / rawH,
    },
    theme,
  };
}
