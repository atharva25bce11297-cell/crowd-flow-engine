import { analyzeStructuralThroat, ThroatAnalysis } from '../../engine/throatAnalyzer';
import { CellType, VenueGrid } from '../../types';

export interface LiveThroatReport {
  minThroat: ThroatAnalysis | null;
  walkableMask: Uint8Array;
  walkableCells: number;
  totalFloorAreaM2: number;
  walkableAreaM2: number;
  cellWidthM: number;
  perimeterEnclosed: boolean;
  allExitsReachable: boolean;
  scaleCalibrated: boolean;
  breachCell: { gx: number; gz: number } | null;
  unreachableCell: { gx: number; gz: number } | null;
  turnstileCount: number;
  estSafeCapacityPplMin: number;
  projectedRsetSec: number;
  asetTargetSec: number;
  scanTimeMs: number;
  calloutLabel: string | null;
}

/**
 * Forma-style < 2 ms static architectural scan:
 * Computes enclosure, breach coordinate, reachability, floor vs walkable area,
 * minimum structural throat, estimated safe flow (~70 ppl/m/min), and RSET vs configured ASET.
 */
export function analyzeLiveThroats(
  grid: VenueGrid,
  crowdSizeEstimate: number,
  asetTargetSec = 90
): LiveThroatReport {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const { cols, rows, cells, widthMeters, exteriorMask } = grid;
  const total = cols * rows;
  const cellWidthM = widthMeters / Math.max(1, cols);
  const cellAreaM2 = cellWidthM * cellWidthM;

  const exitSeeds: number[] = [];
  const spawnSeeds: number[] = [];
  let walkableCells = 0;
  let interiorFootprintCells = 0;
  let turnstileCount = 0;
  let breachCell: { gx: number; gz: number } | null = null;

  for (let z = 0; z < rows; z++) {
    for (let x = 0; x < cols; x++) {
      const idx = z * cols + x;
      if (exteriorMask && exteriorMask[idx] === 1) continue;
      interiorFootprintCells++;

      const c = cells[idx];
      if (c === CellType.WALL || c === CellType.BARRICADE || c === CellType.HAZARD) continue;

      walkableCells++;
      if (c === CellType.EXIT) exitSeeds.push(idx);
      else if (c === CellType.SPAWN) spawnSeeds.push(idx);
      else if (c === CellType.TURNSTILE) turnstileCount++;

      if (
        (c === CellType.FLOOR || c === CellType.TURNSTILE) &&
        (x === 0 || x === cols - 1 || z === 0 || z === rows - 1) &&
        !breachCell
      ) {
        breachCell = { gx: x, gz: z };
      }
    }
  }

  const walkableMask = new Uint8Array(total);
  const exitReachableMask = new Uint8Array(total);
  const queue = new Int32Array(total);

  const canPass = (n: number) =>
    cells[n] !== CellType.WALL &&
    cells[n] !== CellType.BARRICADE &&
    cells[n] !== CellType.HAZARD &&
    !(exteriorMask && exteriorMask[n]);

  const bfsFromSeeds = (seeds: number[], targetMask: Uint8Array) => {
    let head = 0;
    let tail = 0;
    for (let i = 0; i < seeds.length; i++) {
      const s = seeds[i];
      if (targetMask[s] === 0 && canPass(s)) {
        targetMask[s] = 1;
        queue[tail++] = s;
      }
    }
    while (head < tail) {
      const cur = queue[head++];
      const cx = cur % cols;
      const cz = (cur / cols) | 0;
      if (cx > 0 && !targetMask[cur - 1] && canPass(cur - 1)) {
        targetMask[cur - 1] = 1;
        queue[tail++] = cur - 1;
      }
      if (cx + 1 < cols && !targetMask[cur + 1] && canPass(cur + 1)) {
        targetMask[cur + 1] = 1;
        queue[tail++] = cur + 1;
      }
      if (cz > 0 && !targetMask[cur - cols] && canPass(cur - cols)) {
        targetMask[cur - cols] = 1;
        queue[tail++] = cur - cols;
      }
      if (cz + 1 < rows && !targetMask[cur + cols] && canPass(cur + cols)) {
        targetMask[cur + cols] = 1;
        queue[tail++] = cur + cols;
      }
    }
  };

  if (exitSeeds.length > 0) {
    bfsFromSeeds(exitSeeds, exitReachableMask);
    walkableMask.set(exitReachableMask);
  } else if (spawnSeeds.length > 0) {
    bfsFromSeeds(spawnSeeds, walkableMask);
  } else {
    for (let i = 0; i < total; i++) {
      if (canPass(i)) walkableMask[i] = 1;
    }
  }

  let allExitsReachable = exitSeeds.length > 0;
  let unreachableCell: { gx: number; gz: number } | null = null;
  if (allExitsReachable && spawnSeeds.length > 0) {
    for (let i = 0; i < spawnSeeds.length; i++) {
      const sIdx = spawnSeeds[i];
      if (!exitReachableMask[sIdx]) {
        allExitsReachable = false;
        unreachableCell = { gx: sIdx % cols, gz: (sIdx / cols) | 0 };
        break;
      }
    }
  } else if (!allExitsReachable && exitSeeds.length === 0) {
    unreachableCell = { gx: Math.floor(cols * 0.9), gz: Math.floor(rows * 0.5) };
  }

  const perimeterEnclosed = breachCell === null && walkableCells > 0;
  const minThroat = analyzeStructuralThroat(grid);
  const totalFloorAreaM2 = interiorFootprintCells * cellAreaM2;
  const walkableAreaM2 = walkableCells * cellAreaM2;

  const baseFlow = minThroat
    ? minThroat.estCapPplMin
    : Math.round(Math.max(120, Math.sqrt(walkableAreaM2) * 35));
  const estSafeCapacityPplMin =
    turnstileCount > 0 ? Math.min(baseFlow, turnstileCount * 36) : baseFlow;

  const flowPplPerSec = Math.max(1.5, estSafeCapacityPplMin / 60);
  const projectedRsetSec = Math.round(12 + crowdSizeEstimate / flowPplPerSec);

  const calloutLabel = minThroat
    ? `|<-- ${minThroat.minThroatMeters.toFixed(1)}m -->|  EST FLOW ~${estSafeCapacityPplMin} ppl/min${
        minThroat.minThroatMeters <= 5.5 ? ' · ⚠ BOTTLENECK' : ''
      }`
    : null;

  const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  return {
    minThroat,
    walkableMask,
    walkableCells,
    totalFloorAreaM2,
    walkableAreaM2,
    cellWidthM,
    perimeterEnclosed,
    allExitsReachable,
    scaleCalibrated: widthMeters >= 10 && widthMeters <= 300,
    breachCell,
    unreachableCell,
    turnstileCount,
    estSafeCapacityPplMin,
    projectedRsetSec,
    asetTargetSec,
    scanTimeMs: Math.max(0.05, Number((t1 - t0).toFixed(2))),
    calloutLabel,
  };
}
