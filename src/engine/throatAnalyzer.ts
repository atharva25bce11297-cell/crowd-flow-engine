import { CellType, VenueGrid } from '../types';
import { isWalkableCell } from './flowField';

export interface ThroatAnalysis {
  minThroatCells: number;
  minThroatMeters: number;
  estCapPplMin: number;
  orientation: 'V' | 'H';
  x0: number;
  z0: number;
  x1: number;
  z1: number;
}

/**
 * Deterministic structural bottleneck scanner across connected Entry -> Exit corridors.
 * Measures true minimum navigable opening width along active spawn-to-exit corridors
 * (ignoring wall-interior cells, exterior padding, and dead-end alcoves)
 * and estimates SFPE capacity (~68 ppl/m/min).
 */
export function analyzeStructuralThroat(grid: VenueGrid): ThroatAnalysis | null {
  const { cols, rows, widthMeters, cells, exteriorMask } = grid;
  const total = cols * rows;
  if (total === 0 || cols < 3 || rows < 3 || widthMeters <= 0) return null;

  const isOpen = (idx: number) =>
    isWalkableCell(cells[idx]) && !(exteriorMask && exteriorMask[idx] === 1);

  const isSolidBarrier = (idx: number) =>
    cells[idx] === CellType.WALL ||
    cells[idx] === CellType.BARRICADE ||
    cells[idx] === CellType.HAZARD ||
    Boolean(exteriorMask && exteriorMask[idx] === 1);

  // 1. Dual BFS reachability from SPAWN and EXIT so only real transit corridors are measured
  const reachSpawn = new Uint8Array(total);
  const reachExit = new Uint8Array(total);
  const q = new Int32Array(total);

  const runReach = (seedType: CellType, out: Uint8Array) => {
    let head = 0;
    let tail = 0;
    for (let i = 0; i < total; i++) {
      if (cells[i] === seedType && !(exteriorMask && exteriorMask[i] === 1)) {
        out[i] = 1;
        q[tail++] = i;
      }
    }
    while (head < tail) {
      const cur = q[head++];
      const x = cur % cols;
      const z = (cur / cols) | 0;
      if (x > 0) {
        const n = cur - 1;
        if (!out[n] && isOpen(n)) {
          out[n] = 1;
          q[tail++] = n;
        }
      }
      if (x + 1 < cols) {
        const n = cur + 1;
        if (!out[n] && isOpen(n)) {
          out[n] = 1;
          q[tail++] = n;
        }
      }
      if (z > 0) {
        const n = cur - cols;
        if (!out[n] && isOpen(n)) {
          out[n] = 1;
          q[tail++] = n;
        }
      }
      if (z + 1 < rows) {
        const n = cur + cols;
        if (!out[n] && isOpen(n)) {
          out[n] = 1;
          q[tail++] = n;
        }
      }
    }
  };

  runReach(CellType.SPAWN, reachSpawn);
  runReach(CellType.EXIT, reachExit);

  const hasBoth = reachSpawn.some(Boolean) && reachExit.some(Boolean);
  const inCorridor = (idx: number) =>
    hasBoth ? reachSpawn[idx] === 1 && reachExit[idx] === 1 : isOpen(idx);

  let bestSpanAll = Infinity;
  let bestAll: ThroatAnalysis | null = null;
  let bestSpanTouch = Infinity;
  let bestTouch: ThroatAnalysis | null = null;

  const cellMeters = widthMeters / Math.max(1, cols);
  const maxSpan = Math.floor(Math.min(cols, rows) * 0.48);

  const buildCandidate = (
    span: number,
    orientation: 'V' | 'H',
    x0: number,
    z0: number,
    x1: number,
    z1: number
  ): ThroatAnalysis => {
    const meters = Math.max(0.5, Number((span * cellMeters).toFixed(1)));
    return {
      minThroatCells: span,
      minThroatMeters: meters,
      estCapPplMin: Math.max(30, Math.round(meters * 68)),
      orientation,
      x0,
      z0,
      x1,
      z1,
    };
  };

  // 2. Vertical corridor cuts (barriers above & below constrain horizontal flow)
  for (let x = 1; x < cols - 1; x++) {
    let z = 1;
    while (z < rows - 1) {
      const startIdx = z * cols + x;
      if (isSolidBarrier(startIdx - cols) && isOpen(startIdx)) {
        let span = 0;
        let touchesCorridor = false;
        let allInCorridor = true;
        while (z + span < rows - 1 && isOpen((z + span) * cols + x)) {
          const cellIdx = (z + span) * cols + x;
          if (inCorridor(cellIdx)) touchesCorridor = true;
          else allInCorridor = false;
          span++;
        }
        const endZ = z + span;
        const closedBottom = endZ < rows && isSolidBarrier(endZ * cols + x);
        if (closedBottom && touchesCorridor && span >= 2 && span <= maxSpan) {
          if (allInCorridor && span < bestSpanAll) {
            bestSpanAll = span;
            bestAll = buildCandidate(span, 'V', x + 0.5, z, x + 0.5, z + span);
          }
          if (span < bestSpanTouch) {
            bestSpanTouch = span;
            bestTouch = buildCandidate(span, 'V', x + 0.5, z, x + 0.5, z + span);
          }
        }
        z = endZ + 1;
      } else {
        z++;
      }
    }
  }

  // 3. Horizontal corridor cuts (barriers left & right constrain vertical flow)
  for (let z = 1; z < rows - 1; z++) {
    let x = 1;
    while (x < cols - 1) {
      const startIdx = z * cols + x;
      if (isSolidBarrier(startIdx - 1) && isOpen(startIdx)) {
        let span = 0;
        let touchesCorridor = false;
        let allInCorridor = true;
        while (x + span < cols - 1 && isOpen(z * cols + (x + span))) {
          const cellIdx = z * cols + (x + span);
          if (inCorridor(cellIdx)) touchesCorridor = true;
          else allInCorridor = false;
          span++;
        }
        const endX = x + span;
        const closedRight = endX < cols && isSolidBarrier(z * cols + endX);
        if (closedRight && touchesCorridor && span >= 2 && span <= maxSpan) {
          if (allInCorridor && span < bestSpanAll) {
            bestSpanAll = span;
            bestAll = buildCandidate(span, 'H', x, z + 0.5, x + span, z + 0.5);
          }
          if (span < bestSpanTouch) {
            bestSpanTouch = span;
            bestTouch = buildCandidate(span, 'H', x, z + 0.5, x + span, z + 0.5);
          }
        }
        x = endX + 1;
      } else {
        x++;
      }
    }
  }

  return bestAll ?? bestTouch;
}
