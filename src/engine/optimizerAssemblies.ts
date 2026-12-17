import {
  BudgetTier,
  CellType,
  HardwareBomLine,
  HardwareId,
  MarshalBeacon,
  RerouteDirective,
  VenueGrid,
} from '../types';
import {
  HARDWARE_CATALOG,
  isHardwareSafeAtDensity,
  selectSafeBarrierForZone,
  snapSpanToModularUnits,
} from '../constants/hardwareCatalog';
import {
  computeFlowFields,
  createFlowFieldSet,
  FlowFieldSet,
  isWalkableCell,
} from './flowField';
import { analyzeStructuralThroat } from './throatAnalyzer';

export interface RerouteCostZone {
  x: number;
  z: number;
  vx: number;
  vz: number;
  multiplier: number;
}

export interface HotspotApproachAnalysis {
  fields: FlowFieldSet;
  trafficMap: Float32Array;
  hotspotX: number;
  hotspotZ: number;
  crushCentroidX: number;
  crushCentroidZ: number;
  flowVx: number;
  flowVz: number;
  throat: { throatX: number; throatZ: number; widthCells: number; widthMeters: number };
  approachMouthX: number;
  approachMouthZ: number;
  approachWidthCells: number;
  approachWidthM: number;
  walkableAreaM2: number;
  hazardCount: number;
  hasLeftBypass: boolean;
  hasRightBypass: boolean;
  routeA: {
    portal: { x: number; z: number; vx: number; vz: number } | null;
    waypoints: Array<{ x: number; z: number; vx: number; vz: number }>;
  };
  routeB: {
    portal: { x: number; z: number; vx: number; vz: number } | null;
    waypoints: Array<{ x: number; z: number; vx: number; vz: number }>;
  };
}

export interface AssemblyConfig {
  id: string;
  name: string;
  tier: 1 | 2 | 3;
  variantKind?: 'single_splitter' | 'chevron' | 'counterflow_divider' | 'staggered_metering';
  singleSplitterWidthM?: number;
  /** Upstream distance of primary splitter/divider from throat (meters) */
  upstreamOffsetM: number;
  /** Target fraction of approach width covered by splitter chevron (0.28 .. 0.45) */
  splitterSpanRatio: number;
  /** Whether to place staggered upstream metering chicanes (Tier 3) */
  includeMeteringChicanes: boolean;
  /** Upstream offset for staggered metering chicanes (meters, 7..10m) */
  meteringOffsetM: number;
  /** Whether to try placing an offset throat arch-breaker ahead of the throat */
  includeArchBreaker: boolean;
  /** Congestion traversal cost multiplier across congested central throat (2.5 .. 4.5) */
  rerouteCostMultiplier: number;
}

export interface BuiltAssemblyCandidate {
  config: AssemblyConfig;
  grid: VenueGrid;
  physicalDirectives: RerouteDirective[];
  signageDirectives: RerouteDirective[];
  stagedDirectives: RerouteDirective[];
  marshalBeacons: MarshalBeacon[];
  barrierCount: number;
  gantryCount: number;
  clearanceVerifiedM: number;
  occupiedByLiveCrowd: boolean;
  rerouteZone: RerouteCostZone;
  budgetTier: BudgetTier;
  hardwareBom: HardwareBomLine[];
  placedHardwareCounts: Partial<Record<HardwareId, number>>;
  safetyWarnings: string[];
}

const cachedAnalysisFields: Array<FlowFieldSet | null> = [null, null];

export function getAnalysisFieldSet(slot: number, cols: number, rows: number): FlowFieldSet {
  const existing = cachedAnalysisFields[slot];
  if (!existing || existing.cols !== cols || existing.rows !== rows) {
    cachedAnalysisFields[slot] = createFlowFieldSet(cols, rows);
  }
  return cachedAnalysisFields[slot]!;
}

export function zoneNameForCoord(x: number, z: number, cols: number, rows: number): string {
  const rx = x / Math.max(1, cols);
  const rz = z / Math.max(1, rows);
  const ns = rz < 0.36 ? 'North' : rz > 0.64 ? 'South' : 'Central';
  const ew = rx < 0.34 ? 'West Wing' : rx > 0.66 ? 'East Corridor' : 'Concourse';
  if (ns === 'Central' && ew === 'Concourse') return 'Central Concourse';
  return `${ns} ${ew}`;
}

export function cardinalDirection(vx: number, vz: number): string {
  if (Math.abs(vx) >= Math.abs(vz)) {
    return vx >= 0 ? 'Eastbound' : 'Westbound';
  }
  return vz >= 0 ? 'Southbound' : 'Northbound';
}

/**
 * Computes minimum clear navigable distance (meters) from cell (x, z) to nearby non-walkable walls,
 * hazards, spawns, exits, or other separate prop structures, ensuring >= 1.5 m clearance.
 */
export function computeLocalMinGapMeters(
  grid: VenueGrid,
  x: number,
  z: number,
  minClearanceM = 1.5,
  samePropMask?: Uint8Array
): number {
  const { cols, rows, cells, widthMeters } = grid;
  const cellMeters = widthMeters / Math.max(1, cols);
  const scanCells = Math.max(3, Math.ceil((minClearanceM + 0.6) / cellMeters));
  let smallestGapM = Infinity;

  for (let dz = -scanCells; dz <= scanCells; dz++) {
    const nz = z + dz;
    if (nz < 0 || nz >= rows) continue;
    for (let dx = -scanCells; dx <= scanCells; dx++) {
      if (dx === 0 && dz === 0) continue;
      const nx = x + dx;
      if (nx < 0 || nx >= cols) continue;
      const nIdx = nz * cols + nx;
      if (samePropMask && samePropMask[nIdx] === 1) continue;

      const cell = cells[nIdx];
      const distCentersM = Math.hypot(dx, dz) * cellMeters;
      if (cell === CellType.EXIT || cell === CellType.SPAWN) {
        if (distCentersM < minClearanceM + cellMeters * 0.9) {
          return 0;
        }
        continue;
      }

      if (!isWalkableCell(cell)) {
        const gapM = distCentersM - cellMeters;
        if (gapM > 1e-3 && gapM < smallestGapM) {
          smallestGapM = gapM;
        }
        if (gapM <= 1e-3 && !samePropMask) {
          return 0;
        }
      }
    }
  }

  return Number.isFinite(smallestGapM) ? smallestGapM : minClearanceM * 2;
}

export function isAreaOccupiedByLiveCrowd(
  grid: VenueGrid,
  cellsToCheck: Array<[number, number]>,
  liveDensity?: Float32Array,
  activePeople = 0
): boolean {
  if (!liveDensity || activePeople <= 12) return false;
  const { cols, rows } = grid;
  for (let k = 0; k < cellsToCheck.length; k++) {
    const [cx, cz] = cellsToCheck[k];
    for (let dz = -1; dz <= 1; dz++) {
      const nz = cz + dz;
      if (nz < 0 || nz >= rows) continue;
      for (let dx = -1; dx <= 1; dx++) {
        const nx = cx + dx;
        if (nx < 0 || nx >= cols) continue;
        if (liveDensity[nz * cols + nx] >= 1.0) {
          return true;
        }
      }
    }
  }
  return false;
}

export function isConnectivityPreservedLocal(grid: VenueGrid): boolean {
  const { cols, rows, cells } = grid;
  const n = cols * rows;
  const visited = new Uint8Array(n);
  const queue = new Int32Array(n);
  let head = 0;
  let tail = 0;

  for (let i = 0; i < n; i++) {
    if (cells[i] === CellType.EXIT) {
      visited[i] = 1;
      queue[tail++] = i;
    }
  }
  if (tail === 0) return false;

  const DX = [1, -1, 0, 0];
  const DZ = [0, 0, 1, -1];
  while (head < tail) {
    const curr = queue[head++];
    const cx = curr % cols;
    const cz = (curr / cols) | 0;
    for (let d = 0; d < 4; d++) {
      const nx = cx + DX[d];
      const nz = cz + DZ[d];
      if (nx < 0 || nx >= cols || nz < 0 || nz >= rows) continue;
      const nIdx = nz * cols + nx;
      if (visited[nIdx] || !isWalkableCell(cells[nIdx])) continue;
      visited[nIdx] = 1;
      queue[tail++] = nIdx;
    }
  }

  for (let i = 0; i < n; i++) {
    if (cells[i] === CellType.SPAWN && !visited[i]) {
      return false;
    }
  }
  return true;
}

/**
 * Validates and commits a contiguous structural assembly group, enforcing >= 1.5m clearance
 * to walls/exits/spawns/other separate assembly elements and 100% BFS exit reachability.
 */
export function tryPlaceArchetypeGroup(
  grid: VenueGrid,
  candidateCells: Array<[number, number]>,
  minClearanceM = 1.5,
  allowWallTouchAnchor = false
): { ok: boolean; minGapM: number } {
  const { cols, rows, cells } = grid;
  const n = cols * rows;
  if (candidateCells.length === 0) return { ok: false, minGapM: 0 };

  const propMask = new Uint8Array(n);
  for (let i = 0; i < candidateCells.length; i++) {
    const [x, z] = candidateCells[i];
    if (x <= 2 || x >= cols - 3 || z <= 2 || z >= rows - 3) {
      return { ok: false, minGapM: 0 };
    }
    const idx = z * cols + x;
    if (cells[idx] !== CellType.FLOOR) {
      return { ok: false, minGapM: 0 };
    }
    propMask[idx] = 1;
  }

  let measuredMinGap = Infinity;
  for (let i = 0; i < candidateCells.length; i++) {
    const [x, z] = candidateCells[i];
    const gapM = computeLocalMinGapMeters(
      grid,
      x,
      z,
      minClearanceM,
      allowWallTouchAnchor ? undefined : propMask
    );
    if (!allowWallTouchAnchor) {
      let touchingOtherObstacle = false;
      for (let dz = -1; dz <= 1; dz++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dz === 0) continue;
          const nIdx = (z + dz) * cols + (x + dx);
          if (propMask[nIdx] === 1) continue;
          if (!isWalkableCell(cells[nIdx])) touchingOtherObstacle = true;
        }
      }
      if (touchingOtherObstacle) return { ok: false, minGapM: 0 };
    }
    if (gapM < minClearanceM - 1e-3) {
      return { ok: false, minGapM: gapM };
    }
    if (gapM < measuredMinGap) measuredMinGap = gapM;
  }

  for (let i = 0; i < candidateCells.length; i++) {
    const [x, z] = candidateCells[i];
    cells[z * cols + x] = CellType.BARRICADE;
  }

  if (!isConnectivityPreservedLocal(grid)) {
    for (let i = 0; i < candidateCells.length; i++) {
      const [x, z] = candidateCells[i];
      cells[z * cols + x] = CellType.FLOOR;
    }
    return { ok: false, minGapM: 0 };
  }

  return { ok: true, minGapM: measuredMinGap };
}

export function measureThroatWidth(
  grid: VenueGrid,
  cx: number,
  cz: number,
  flowVx: number,
  flowVz: number
): { widthCells: number; widthMeters: number; midX: number; midZ: number } {
  const { cols, rows, cells, widthMeters } = grid;
  const cellMeters = widthMeters / Math.max(1, cols);
  const perpX = -flowVz;
  const perpZ = flowVx;

  let posSpan = 0;
  let negSpan = 0;
  for (let step = 1; step <= 26; step++) {
    const px = Math.round(cx + perpX * step);
    const pz = Math.round(cz + perpZ * step);
    if (px < 0 || px >= cols || pz < 0 || pz >= rows || !isWalkableCell(cells[pz * cols + px])) break;
    posSpan++;
  }
  for (let step = 1; step <= 26; step++) {
    const px = Math.round(cx - perpX * step);
    const pz = Math.round(cz - perpZ * step);
    if (px < 0 || px >= cols || pz < 0 || pz >= rows || !isWalkableCell(cells[pz * cols + px])) break;
    negSpan++;
  }
  const widthCells = posSpan + negSpan + 1;
  const shift = (posSpan - negSpan) * 0.5;
  return {
    widthCells,
    widthMeters: widthCells * cellMeters,
    midX: Math.round(cx + perpX * shift),
    midZ: Math.round(cz + perpZ * shift),
  };
}

export function findStructuralThroat(
  grid: VenueGrid,
  hotspotX: number,
  hotspotZ: number,
  flowVx: number,
  flowVz: number
): { throatX: number; throatZ: number; widthCells: number; widthMeters: number } {
  const { cols, rows, cells } = grid;
  let bestX = hotspotX;
  let bestZ = hotspotZ;
  let bestWidth = measureThroatWidth(grid, hotspotX, hotspotZ, flowVx, flowVz);
  let bestScore = bestWidth.widthCells <= 10 ? bestWidth.widthCells : 999;

  let curX = hotspotX;
  let curZ = hotspotZ;
  for (let step = 0; step <= 16; step++) {
    const px = Math.round(curX + flowVx * step);
    const pz = Math.round(curZ + flowVz * step);
    if (px <= 2 || px >= cols - 3 || pz <= 2 || pz >= rows - 3) break;
    if (!isWalkableCell(cells[pz * cols + px])) continue;
    const w = measureThroatWidth(grid, px, pz, flowVx, flowVz);
    if (w.widthCells <= 12 && w.widthCells < bestScore) {
      bestScore = w.widthCells;
      bestX = w.midX;
      bestZ = w.midZ;
      bestWidth = w;
    }
  }

  return {
    throatX: bestX,
    throatZ: bestZ,
    widthCells: bestWidth.widthCells,
    widthMeters: bestWidth.widthMeters,
  };
}

function hasPortalFlankWalls(
  grid: VenueGrid,
  cx: number,
  cz: number,
  vx: number,
  vz: number,
  maxHalfWidthM = 2.6
): boolean {
  const { cols, rows, cells, widthMeters } = grid;
  const cellMeters = widthMeters / Math.max(1, cols);
  const maxStep = Math.max(1, Math.round(maxHalfWidthM / cellMeters));
  const perpX = -vz;
  const perpZ = vx;
  let hitPos = false;
  let hitNeg = false;
  for (let s = 1; s <= maxStep; s++) {
    const x1 = Math.round(cx + perpX * s);
    const z1 = Math.round(cz + perpZ * s);
    if (x1 < 0 || x1 >= cols || z1 < 0 || z1 >= rows || !isWalkableCell(cells[z1 * cols + x1])) {
      hitPos = true;
      break;
    }
  }
  for (let s = 1; s <= maxStep; s++) {
    const x2 = Math.round(cx - perpX * s);
    const z2 = Math.round(cz - perpZ * s);
    if (x2 < 0 || x2 >= cols || z2 < 0 || z2 >= rows || !isWalkableCell(cells[z2 * cols + x2])) {
      hitNeg = true;
      break;
    }
  }
  return hitPos && hitNeg;
}

export function traceBypassRoute(
  grid: VenueGrid,
  baseX: Float32Array,
  baseZ: Float32Array,
  bypassX: Float32Array,
  bypassZ: Float32Array
): {
  portal: { x: number; z: number; vx: number; vz: number } | null;
  waypoints: Array<{ x: number; z: number; vx: number; vz: number }>;
} {
  const { cols, rows, cells } = grid;
  const waypoints: Array<{ x: number; z: number; vx: number; vz: number }> = [];
  let portal: { x: number; z: number; vx: number; vz: number } | null = null;

  let seedX = -1;
  let seedZ = -1;
  let bestDiv = -1;

  for (let z = 2; z < rows - 2; z++) {
    for (let x = 2; x < cols - 2; x++) {
      const idx = z * cols + x;
      if (!isWalkableCell(cells[idx])) continue;
      const b0x = baseX[idx];
      const b0z = baseZ[idx];
      const b1x = bypassX[idx];
      const b1z = bypassZ[idx];
      if ((b0x === 0 && b0z === 0) || (b1x === 0 && b1z === 0)) continue;
      const dot = b0x * b1x + b0z * b1z;
      const div = 1 - dot;
      if (div > 0.24 && x < cols * 0.7 && div > bestDiv) {
        bestDiv = div;
        seedX = x;
        seedZ = z;
      }
    }
  }

  if (seedX === -1) return { portal, waypoints };

  let px = seedX + 0.5;
  let pz = seedZ + 0.5;
  for (let step = 0; step < 34; step++) {
    const cx = Math.max(1, Math.min(cols - 2, px | 0));
    const cz = Math.max(1, Math.min(rows - 2, pz | 0));
    const idx = cz * cols + cx;
    if (cells[idx] === CellType.EXIT) break;
    const vx = bypassX[idx] || baseX[idx];
    const vz = bypassZ[idx] || baseZ[idx];
    if (vx === 0 && vz === 0) break;

    if (!portal && step >= 5 && isWalkableCell(cells[idx]) && hasPortalFlankWalls(grid, cx, cz, vx, vz, 3.0)) {
      portal = { x: cx, z: cz, vx, vz };
    }
    if (step >= 5 && step % 8 === 0 && isWalkableCell(cells[idx])) {
      waypoints.push({ x: cx, z: cz, vx, vz });
    }
    px += vx * 0.95;
    pz += vz * 0.95;
  }

  return { portal, waypoints };
}

/**
 * Detects whether navigable parallel bypass corridors exist on the left (-perp) or right (+perp) flanks
 * relative to the main structural throat.
 */
function detectFlankBypassPortals(
  grid: VenueGrid,
  fields: FlowFieldSet,
  throatX: number,
  throatZ: number,
  throatWidthCells: number,
  flowVx: number,
  flowVz: number
): {
  hasLeftBypass: boolean;
  hasRightBypass: boolean;
  leftPortal: { x: number; z: number; vx: number; vz: number } | null;
  rightPortal: { x: number; z: number; vx: number; vz: number } | null;
} {
  const { cols, rows, cells } = grid;
  const perpX = -flowVz;
  const perpZ = flowVx;
  const halfT = Math.max(2, Math.ceil(throatWidthCells * 0.5) + 1);
  const maxScan = Math.max(cols, rows);

  const scanSide = (sign: -1 | 1) => {
    let sawWall = false;
    for (let s = halfT; s < maxScan; s++) {
      const sx = Math.round(throatX + perpX * s * sign);
      const sz = Math.round(throatZ + perpZ * s * sign);
      if (sx <= 1 || sx >= cols - 2 || sz <= 1 || sz >= rows - 2) break;
      const idx = sz * cols + sx;
      if (!isWalkableCell(cells[idx])) {
        sawWall = true;
        continue;
      }
      if (sawWall && fields.dist[0][idx] < 1e8) {
        // Found a separate walkable parallel bypass corridor connected to an exit!
        const vx = fields.dirX[0][idx] || flowVx;
        const vz = fields.dirZ[0][idx] || flowVz;
        return { x: sx, z: sz, vx, vz };
      }
    }
    return null;
  };

  const rightPortal = scanSide(1);
  const leftPortal = scanSide(-1);
  return {
    hasLeftBypass: leftPortal !== null,
    hasRightBypass: rightPortal !== null,
    leftPortal,
    rightPortal,
  };
}

/**
 * Measures crush centroid (over cells >= 2.2 ppl/m²), dominant incoming flow vector,
 * structural throat dimensions, upstream approach width, and parallel flank bypass corridors.
 */
export function analyzeHotspotAndApproach(
  grid: VenueGrid,
  liveDensity: Float32Array,
  liveSpeed: Float32Array
): HotspotApproachAnalysis {
  const { cols, rows, cells, widthMeters } = grid;
  const n = cols * rows;
  // Compute static shortest-path structural flow fields (unaffected by temporary live density distortion)
  const fields = getAnalysisFieldSet(0, cols, rows);
  computeFlowFields(grid, fields, {
    enableBypassBranches: false,
    exitFilter: grid.isCounterflow ? (ex) => ex >= (cols >> 1) : undefined,
  });

  const trafficMap = new Float32Array(n);
  let walkableCount = 0;
  let hazardCount = 0;
  let hazardXSum = 0;
  let hazardZSum = 0;

  for (let z = 0; z < rows; z++) {
    for (let x = 0; x < cols; x++) {
      const idx = z * cols + x;
      if (isWalkableCell(cells[idx])) walkableCount++;
      if (cells[idx] === CellType.HAZARD) {
        hazardCount++;
        hazardXSum += x;
        hazardZSum += z;
      }
      if (cells[idx] === CellType.SPAWN) {
        let px = x + 0.5;
        let pz = z + 0.5;
        for (let step = 0; step < cols + rows; step++) {
          const cx = Math.max(0, Math.min(cols - 1, px | 0));
          const cz = Math.max(0, Math.min(rows - 1, pz | 0));
          const cIdx = cz * cols + cx;
          if (cells[cIdx] === CellType.EXIT) break;
          trafficMap[cIdx] += 1;
          const vx = fields.dirX[0][cIdx];
          const vz = fields.dirZ[0][cIdx];
          if (vx === 0 && vz === 0) break;
          px += vx * 0.9;
          pz += vz * 0.9;
        }
      }
    }
  }

  const cellMeters = widthMeters / Math.max(1, cols);
  const cellAreaM2 = cellMeters * cellMeters;
  const walkableAreaM2 = Math.round(walkableCount * cellAreaM2);
  const freeSpeed = 1.34 / cellMeters;

  let bestScore = -1;
  let hotspotX = Math.floor(cols * 0.5);
  let hotspotZ = Math.floor(rows * 0.5);
  let structBestScore = -1;
  let structX = hotspotX;
  let structZ = hotspotZ;

  let crushW = 0;
  let crushXSum = 0;
  let crushZSum = 0;
  let crushVxSum = 0;
  let crushVzSum = 0;

  for (let z = 2; z < rows - 2; z++) {
    for (let x = 2; x < cols - 2; x++) {
      const idx = z * cols + x;
      if (cells[idx] !== CellType.FLOOR) continue;
      if (fields.dist[0][idx] >= 1e8) continue;

      const d = liveDensity[idx];
      if (d >= 2.2) {
        crushW += d;
        crushXSum += x * d;
        crushZSum += z * d;
        crushVxSum += fields.dirX[0][idx] * d;
        crushVzSum += fields.dirZ[0][idx] * d;
      }

      const stagnation =
        d > 1.5 ? Math.max(0, 1.0 - liveSpeed[idx] / Math.max(0.2, freeSpeed)) : 0;
      const liveScore = d > 2.0 ? d * (1.2 + stagnation * 2.0) : 0;
      const structuralScore = trafficMap[idx] * 0.55;
      const total = liveScore * 3.0 + structuralScore;

      if (structuralScore > structBestScore) {
        structBestScore = structuralScore;
        structX = x;
        structZ = z;
      }
      if (total > bestScore) {
        bestScore = total;
        hotspotX = x;
        hotspotZ = z;
      }
    }
  }

  if (hotspotX < cols * 0.22 && structX > cols * 0.28) {
    hotspotX = structX;
    hotspotZ = structZ;
  }
  if (crushW === 0 && hazardCount === 0) {
    const detectedThroat = analyzeStructuralThroat(grid);
    if (detectedThroat && detectedThroat.minThroatMeters <= 7.0) {
      const tx = Math.max(2, Math.min(cols - 3, Math.round((detectedThroat.x0 + detectedThroat.x1) * 0.5)));
      const tz = Math.max(2, Math.min(rows - 3, Math.round((detectedThroat.z0 + detectedThroat.z1) * 0.5)));
      if (isWalkableCell(cells[tz * cols + tx]) && fields.dist[0][tz * cols + tx] < 1e8) {
        hotspotX = tx;
        hotspotZ = tz;
      }
    }
  }
  if (hazardCount > 0 && liveDensity[hotspotZ * cols + hotspotX] < 2.2) {
    hotspotX = Math.round(hazardXSum / hazardCount);
    hotspotZ = Math.round(hazardZSum / hazardCount);
  }

  const crushCentroidX = crushW > 0 ? Math.round(crushXSum / crushW) : hotspotX;
  const crushCentroidZ = crushW > 0 ? Math.round(crushZSum / crushW) : hotspotZ;

  const hIdx = Math.max(0, Math.min(n - 1, hotspotZ * cols + hotspotX));
  let flowVx = fields.dirX[0][hIdx];
  let flowVz = fields.dirZ[0][hIdx];
  if (flowVx === 0 && flowVz === 0) {
    flowVx = crushW > 0 && Math.hypot(crushVxSum, crushVzSum) > 1e-3 ? crushVxSum : 1;
    flowVz = crushW > 0 && Math.hypot(crushVxSum, crushVzSum) > 1e-3 ? crushVzSum : 0;
  }
  const fLen = Math.hypot(flowVx, flowVz) || 1;
  flowVx /= fLen;
  flowVz /= fLen;

  const throat = findStructuralThroat(grid, hotspotX, hotspotZ, flowVx, flowVz);
  // Refine flow direction along the structural throat axis itself
  const tIdx = Math.max(0, Math.min(n - 1, throat.throatZ * cols + throat.throatX));
  if (fields.dirX[0][tIdx] !== 0 || fields.dirZ[0][tIdx] !== 0) {
    const tfLen = Math.hypot(fields.dirX[0][tIdx], fields.dirZ[0][tIdx]) || 1;
    flowVx = fields.dirX[0][tIdx] / tfLen;
    flowVz = fields.dirZ[0][tIdx] / tfLen;
  }
  // Walk upstream to locate the outer concourse bifurcation mouth BEFORE lateral corridor divider walls lock crowds into the throat pocket
  let approachMouthX = throat.throatX;
  let approachMouthZ = throat.throatZ;
  let lastW = throat.widthMeters;
  let foundOuterMouth = false;
  const maxUpstreamScan = Math.round(18.0 / cellMeters);
  for (let step = 1; step <= maxUpstreamScan; step++) {
    const px = Math.round(throat.throatX - flowVx * step);
    const pz = Math.round(throat.throatZ - flowVz * step);
    if (px <= 6 || px >= cols - 7 || pz <= 6 || pz >= rows - 7) break;
    const cell = cells[pz * cols + px];
    if (!isWalkableCell(cell) || cell === CellType.SPAWN) break;
    const w = measureThroatWidth(grid, px, pz, flowVx, flowVz);
    if (w.widthMeters >= Math.max(22.0, throat.widthMeters * 3.2) && w.widthMeters >= lastW + 6.0) {
      approachMouthX = px;
      approachMouthZ = pz;
      foundOuterMouth = true;
      break;
    }
    if (!foundOuterMouth && w.widthMeters >= lastW + 6.0 && w.widthMeters >= throat.widthMeters * 2.2) {
      approachMouthX = px;
      approachMouthZ = pz;
    }
    lastW = w.widthMeters;
  }
  const upCheckCells = foundOuterMouth ? 2 : Math.max(4, Math.round(5.0 / cellMeters));
  const upX = Math.max(3, Math.min(cols - 4, Math.round(approachMouthX - flowVx * upCheckCells)));
  const upZ = Math.max(3, Math.min(rows - 4, Math.round(approachMouthZ - flowVz * upCheckCells)));
  const approachWidth = measureThroatWidth(grid, upX, upZ, flowVx, flowVz);

  const diverseFields = getAnalysisFieldSet(1, cols, rows);
  computeFlowFields(grid, diverseFields, {
    enableBypassBranches: true,
    liveDensityGrid: liveDensity,
    congestionAlpha: 3.2,
    exitFilter: grid.isCounterflow ? (ex) => ex >= (cols >> 1) : undefined,
  });

  const routeA = traceBypassRoute(
    grid,
    diverseFields.dirX[0],
    diverseFields.dirZ[0],
    diverseFields.dirX[1],
    diverseFields.dirZ[1]
  );
  const routeB = traceBypassRoute(
    grid,
    diverseFields.dirX[0],
    diverseFields.dirZ[0],
    diverseFields.dirX[2],
    diverseFields.dirZ[2]
  );

  const flanks = detectFlankBypassPortals(
    grid,
    diverseFields,
    throat.throatX,
    throat.throatZ,
    throat.widthCells,
    flowVx,
    flowVz
  );

  if (!routeA.portal && flanks.leftPortal) {
    routeA.portal = flanks.leftPortal;
  }
  if (!routeB.portal && flanks.rightPortal) {
    routeB.portal = flanks.rightPortal;
  }

  return {
    fields,
    trafficMap,
    hotspotX,
    hotspotZ,
    crushCentroidX,
    crushCentroidZ,
    flowVx,
    flowVz,
    throat,
    approachMouthX,
    approachMouthZ,
    approachWidthCells: approachWidth.widthCells,
    approachWidthM: approachWidth.widthMeters,
    walkableAreaM2,
    hazardCount,
    hasLeftBypass: flanks.hasLeftBypass || routeA.portal !== null,
    hasRightBypass: flanks.hasRightBypass || routeB.portal !== null,
    routeA,
    routeB,
  };
}

function deduplicateCells(raw: Array<[number, number]>, cols: number, rows: number): Array<[number, number]> {
  const seen = new Set<number>();
  const out: Array<[number, number]> = [];
  for (let i = 0; i < raw.length; i++) {
    const x = Math.round(raw[i][0]);
    const z = Math.round(raw[i][1]);
    if (x <= 2 || x >= cols - 3 || z <= 2 || z >= rows - 3) continue;
    const key = z * cols + x;
    if (!seen.has(key)) {
      seen.add(key);
      out.push([x, z]);
    }
  }
  return out;
}

function buildRasterLine(
  x0: number,
  z0: number,
  x1: number,
  z1: number,
  cols: number,
  rows: number
): Array<[number, number]> {
  const steps = Math.max(1, Math.ceil(Math.hypot(x1 - x0, z1 - z0) * 1.4));
  const raw: Array<[number, number]> = [];
  for (let s = 0; s <= steps; s++) {
    const t = s / steps;
    raw.push([x0 + (x1 - x0) * t, z0 + (z1 - z0) * t]);
  }
  return deduplicateCells(raw, cols, rows);
}

/**
 * Generates candidate AssemblyConfigs scaled cleanly to hotspot severity and corridor topology.
 */
export function buildDefaultConfigForTier(tier: 1 | 2 | 3): AssemblyConfig {
  if (tier === 1) {
    return {
      id: 'tier1-lane-divider',
      name: 'Lane Divider + Gantry',
      tier: 1,
      upstreamOffsetM: 2.5,
      splitterSpanRatio: 0.16,
      includeMeteringChicanes: false,
      meteringOffsetM: 0,
      includeArchBreaker: false,
      rerouteCostMultiplier: 2.7,
    };
  }
  if (tier === 2) {
    return {
      id: 'tier2-chevron-splitter',
      name: 'Chevron Flow Splitter + Dual Gantries',
      tier: 2,
      upstreamOffsetM: 4.8,
      splitterSpanRatio: 0.36,
      includeMeteringChicanes: false,
      meteringOffsetM: 0,
      includeArchBreaker: true,
      rerouteCostMultiplier: 3.4,
    };
  }
  return {
    id: 'tier3-multistage-separation',
    name: 'Staggered Metering + Dual-Wing Splitters',
    tier: 3,
    upstreamOffsetM: 4.8,
    splitterSpanRatio: 0.38,
    includeMeteringChicanes: true,
    meteringOffsetM: 8.5,
    includeArchBreaker: true,
    rerouteCostMultiplier: 4.2,
  };
}

/**
 * Generates diverse parameterized candidate configurations for counterfactual rollout tournament:
 * includes lightweight single upstream splitters (2.5m, 4.5m, 6.5m), centerline divider,
 * angled V-splitters, and multi-stage staggered metering baffles.
 */
export function generateCandidateConfigs(
  tier: 1 | 2 | 3,
  options: { isCounterflow?: boolean } = {}
): AssemblyConfig[] {
  const simpleSplitters: AssemblyConfig[] = [
    {
      id: 'simple-splitter-25',
      name: 'Single Upstream Splitter (2.0m @ 2.5m)',
      tier: tier === 1 ? 1 : 2,
      variantKind: 'single_splitter',
      singleSplitterWidthM: 2.0,
      upstreamOffsetM: 2.5,
      splitterSpanRatio: 0.22,
      includeMeteringChicanes: false,
      meteringOffsetM: 0,
      includeArchBreaker: false,
      rerouteCostMultiplier: 2.8,
    },
    {
      id: 'simple-splitter-45',
      name: 'Single Upstream Splitter (3.0m @ 4.5m)',
      tier: tier === 1 ? 1 : 2,
      variantKind: 'single_splitter',
      singleSplitterWidthM: 3.0,
      upstreamOffsetM: 4.5,
      splitterSpanRatio: 0.26,
      includeMeteringChicanes: false,
      meteringOffsetM: 0,
      includeArchBreaker: false,
      rerouteCostMultiplier: 3.0,
    },
    {
      id: 'simple-splitter-65',
      name: 'Single Upstream Splitter (3.0m @ 6.5m)',
      tier: 2,
      variantKind: 'single_splitter',
      singleSplitterWidthM: 3.0,
      upstreamOffsetM: 6.5,
      splitterSpanRatio: 0.26,
      includeMeteringChicanes: false,
      meteringOffsetM: 0,
      includeArchBreaker: false,
      rerouteCostMultiplier: 3.1,
    },
  ];

  const centerlineDivider: AssemblyConfig = {
    id: 't1-lane-divider',
    name: options.isCounterflow ? 'Counterflow Center Divider + Gantries' : 'Lane Divider + Gantry',
    tier: 1,
    variantKind: 'counterflow_divider',
    upstreamOffsetM: options.isCounterflow ? 4.0 : 2.5,
    splitterSpanRatio: 0.16,
    includeMeteringChicanes: false,
    meteringOffsetM: 0,
    includeArchBreaker: false,
    rerouteCostMultiplier: options.isCounterflow ? 3.2 : 2.6,
  };

  const multiStageAndChevrons: AssemblyConfig[] = [
    {
      id: 't2-chevron-compact',
      name: 'Compact Chevron Splitter + Dual Gantries',
      tier: 2,
      variantKind: 'chevron',
      upstreamOffsetM: 4.0,
      splitterSpanRatio: 0.22,
      includeMeteringChicanes: false,
      meteringOffsetM: 0,
      includeArchBreaker: false,
      rerouteCostMultiplier: 2.8,
    },
    {
      id: 't2-chevron-wide',
      name: 'Swept Chevron Splitter + Arch Breaker',
      tier: 2,
      variantKind: 'chevron',
      upstreamOffsetM: 4.8,
      splitterSpanRatio: 0.26,
      includeMeteringChicanes: false,
      meteringOffsetM: 0,
      includeArchBreaker: true,
      rerouteCostMultiplier: 4.2,
    },
    {
      id: 't3-stage-close',
      name: 'Metering Chicane + Wing Splitters',
      tier: 3,
      variantKind: 'staggered_metering',
      upstreamOffsetM: 4.2,
      splitterSpanRatio: 0.24,
      includeMeteringChicanes: true,
      meteringOffsetM: 9.0,
      includeArchBreaker: false,
      rerouteCostMultiplier: 4.6,
    },
    {
      id: 't3-stage-deep',
      name: 'Deep Surge Chicanes + Balanced Wing Flow',
      tier: 3,
      variantKind: 'staggered_metering',
      upstreamOffsetM: 5.0,
      splitterSpanRatio: 0.28,
      includeMeteringChicanes: true,
      meteringOffsetM: 10.8,
      includeArchBreaker: true,
      rerouteCostMultiplier: 5.4,
    },
  ];

  if (tier === 1) {
    return options.isCounterflow
      ? [centerlineDivider, ...simpleSplitters, multiStageAndChevrons[0]]
      : [...simpleSplitters, centerlineDivider, multiStageAndChevrons[0]];
  }
  return options.isCounterflow
    ? [centerlineDivider, ...simpleSplitters, ...multiStageAndChevrons]
    : [...simpleSplitters, centerlineDivider, ...multiStageAndChevrons];
}

/**
 * Measures maximum observed/predictive pedestrian density around a candidate barrier placement.
 */
function measureZonePeakDensity(
  grid: VenueGrid,
  cellsGroup: Array<[number, number]>,
  liveDensity: Float32Array,
  throatX: number,
  throatZ: number,
  activePeople: number
): number {
  const { cols, rows, widthMeters } = grid;
  const cellMeters = widthMeters / Math.max(1, cols);
  let maxRho = 0;

  for (let i = 0; i < cellsGroup.length; i++) {
    const [cx, cz] = cellsGroup[i];
    for (let dz = -2; dz <= 2; dz++) {
      const nz = cz + dz;
      if (nz < 0 || nz >= rows) continue;
      for (let dx = -2; dx <= 2; dx++) {
        const nx = cx + dx;
        if (nx < 0 || nx >= cols) continue;
        const r = liveDensity[nz * cols + nx];
        if (r > maxRho) maxRho = r;
      }
    }
    const distToThroatM = Math.hypot(cx - throatX, cz - throatZ) * cellMeters;
    // Apply conservative predictive load envelope near structural throats on high-demand surges
    if (activePeople >= 900) {
      if (distToThroatM <= 3.5) {
        maxRho = Math.max(maxRho, 4.7);
      } else if (distToThroatM <= 8.5) {
        maxRho = Math.max(maxRho, 3.0);
      } else {
        maxRho = Math.max(maxRho, activePeople >= 1600 ? 2.1 : 1.7);
      }
    } else if (activePeople >= 450 && distToThroatM <= 5.0) {
      maxRho = Math.max(maxRho, 2.7);
    }
  }
  return Number(maxRho.toFixed(2));
}

function buildModularRasterSegment(
  x0: number,
  z0: number,
  x1: number,
  z1: number,
  hwId: HardwareId,
  minUnits: number,
  cols: number,
  rows: number,
  cellMeters: number,
  maxUnitsCap?: number
): { cells: Array<[number, number]>; unitCount: number; modularLengthM: number } {
  const dx = x1 - x0;
  const dz = z1 - z0;
  const rawDistCells = Math.hypot(dx, dz) || 1;
  const ux = dx / rawDistCells;
  const uz = dz / rawDistCells;
  const spec = HARDWARE_CATALOG[hwId];
  const { unitCount: rawUnits } = snapSpanToModularUnits(
    rawDistCells * cellMeters,
    spec.unitLengthM,
    minUnits
  );
  const unitCount =
    maxUnitsCap !== undefined ? Math.max(0, Math.min(rawUnits, maxUnitsCap)) : rawUnits;
  if (unitCount < minUnits) {
    return { cells: [], unitCount: 0, modularLengthM: 0 };
  }
  const modularLengthM = Number((unitCount * spec.unitLengthM).toFixed(2));
  const targetCellsLen = modularLengthM / Math.max(0.25, cellMeters);
  const mx1 = x0 + ux * targetCellsLen;
  const mz1 = z0 + uz * targetCellsLen;
  return {
    cells: buildRasterLine(x0, z0, mx1, mz1, cols, rows),
    unitCount,
    modularLengthM,
  };
}

/**
 * Builds a single parameterized demand-scaled multi-element crowd-control assembly,
 * enforcing real-world hardware load limits, modular snapping (1.0/1.5/1.8/2.0m),
 * >= 1.5 m clearance, optional BYOI inventory constraints, and 100% BFS exit connectivity.
 */
export function buildAssemblyCandidate(
  baseGrid: VenueGrid,
  analysis: HotspotApproachAnalysis,
  config: AssemblyConfig,
  liveDensity: Float32Array,
  activePeople: number,
  options: {
    counterfactualFromStart?: boolean;
    minClearanceM?: number;
    budgetTier?: BudgetTier;
    availableInventory?: Partial<Record<HardwareId, number>>;
  } = {}
): BuiltAssemblyCandidate {
  const counterfactualFromStart = options.counterfactualFromStart ?? false;
  const minClearanceM = Math.max(1.5, options.minClearanceM ?? 1.5);
  const budgetTier: BudgetTier = options.budgetTier ?? 'mid_venue';
  const inventoryRemaining: Partial<Record<HardwareId, number>> | undefined = options.availableInventory
    ? { ...options.availableInventory }
    : undefined;

  const { cols, rows, widthMeters } = baseGrid;
  const cellMeters = widthMeters / Math.max(1, cols);

  const candidateGrid: VenueGrid = {
    ...baseGrid,
    cells: new Uint8Array(baseGrid.cells),
  };

  const { throat, approachMouthX, approachMouthZ, flowVx, flowVz, approachWidthM, routeA, routeB } = analysis;
  const perpX = -flowVz;
  const perpZ = flowVx;
  const flowHeadingRad = Math.atan2(flowVz, flowVx);

  // Anchor upstream assemblies cleanly ahead of the open bifurcation mouth (never behind divider walls!)
  const hasSeparateMouth =
    Math.hypot(approachMouthX - throat.throatX, approachMouthZ - throat.throatZ) > 2.5;
  const anchorXBase = hasSeparateMouth ? approachMouthX : throat.throatX;
  const anchorZBase = hasSeparateMouth ? approachMouthZ : throat.throatZ;
  const mouthOffsetAdjustM = hasSeparateMouth ? 2.2 : 0;

  const physicalDirectives: RerouteDirective[] = [];
  const signageDirectives: RerouteDirective[] = [];
  const stagedDirectives: RerouteDirective[] = [];
  const marshalBeacons: MarshalBeacon[] = [];
  const safetyWarnings: string[] = [];
  const placedHardwareCounts: Partial<Record<HardwareId, number>> = {};
  const bomCallouts = new Map<HardwareId, Set<string>>();

  const recordHardware = (hwId: HardwareId, qty: number, calloutId: string) => {
    if (qty <= 0) return;
    placedHardwareCounts[hwId] = (placedHardwareCounts[hwId] ?? 0) + qty;
    if (inventoryRemaining) {
      inventoryRemaining[hwId] = Math.max(0, (inventoryRemaining[hwId] ?? 0) - qty);
    }
    let set = bomCallouts.get(hwId);
    if (!set) {
      set = new Set<string>();
      bomCallouts.set(hwId, set);
    }
    set.add(calloutId);
  };

  let barrierCount = 0;
  let gantryCount = 0;
  let smallestVerifiedGapM = minClearanceM * 2;
  let occupiedBlocked = false;

  const checkLiveOccupancy = (cellsGroup: Array<[number, number]>, directive: RerouteDirective) => {
    if (!counterfactualFromStart && isAreaOccupiedByLiveCrowd(candidateGrid, cellsGroup, liveDensity, activePeople)) {
      occupiedBlocked = true;
      stagedDirectives.push(directive);
      return true;
    }
    return false;
  };

  // Strictly prohibit stanchion_belt / light barriers in Recommended mode on high-surge crushes (>= 3.0 ppl/m²)
  let maxLiveObserved = 0;
  for (let i = 0; i < liveDensity.length; i++) {
    if (liveDensity[i] > maxLiveObserved) maxLiveObserved = liveDensity[i];
  }
  const forbidLightBarriers =
    inventoryRemaining === undefined &&
    (maxLiveObserved >= 3.0 || activePeople >= 750 || counterfactualFromStart);

  const pickSafeHardwareWithUpstreamFallback = (
    probeCells: Array<[number, number]>,
    zoneLabel: string,
    preferLightGuide = false,
    minUnits = 1
  ): { hwId: HardwareId | null; zoneRho: number; extraUpCells: number } => {
    let zoneRho = measureZonePeakDensity(
      baseGrid,
      probeCells,
      liveDensity,
      throat.throatX,
      throat.throatZ,
      activePeople
    );
    let hwId = selectSafeBarrierForZone(zoneRho, {
      budgetTier,
      preferLightGuide: forbidLightBarriers ? false : preferLightGuide,
      forbidLightBarriers,
      availableInventory: inventoryRemaining,
      requiredUnits: minUnits,
    });
    if (hwId) {
      return { hwId, zoneRho, extraUpCells: 0 };
    }

    // Tight budget / >4.5 ppl/m² throat or light BYOI gear (<2.5 ppl/m²):
    // shift metering upstream until zone density fits rated structural capacity
    const densityCeilingForShift = inventoryRemaining !== undefined ? 2.2 : 4.5;
    for (const shiftM of [2.0, 3.8, 6.5]) {
      const shiftC = Math.round(shiftM / cellMeters);
      const shiftedProbe: Array<[number, number]> = probeCells.map(([px, pz]) => [
        Math.max(3, Math.min(cols - 4, Math.round(px - flowVx * shiftC))),
        Math.max(3, Math.min(rows - 4, Math.round(pz - flowVz * shiftC))),
      ]);
      const shiftedRho = measureZonePeakDensity(
        baseGrid,
        shiftedProbe,
        liveDensity,
        throat.throatX,
        throat.throatZ,
        activePeople
      );
      if (shiftedRho <= densityCeilingForShift) {
        const upHw = selectSafeBarrierForZone(shiftedRho, {
          budgetTier,
          preferLightGuide: false,
          forbidLightBarriers,
          availableInventory: inventoryRemaining,
          requiredUnits: minUnits,
        });
        if (upHw) {
          return { hwId: upHw, zoneRho: shiftedRho, extraUpCells: shiftC };
        }
      }
    }

    const msg =
      inventoryRemaining !== undefined
        ? `${zoneLabel}: No available BYOI hardware rated safely for ${zoneRho.toFixed(1)} ppl/m² — placement refused to prevent barrier tip-over.`
        : `${zoneLabel}: ${zoneRho.toFixed(1)} ppl/m² exceeds ${budgetTier === 'low_cost' ? 'Low Cost' : 'Mid Venue'} barrier structural rating — upgrade to High Load Stadium CapEx (5 kN/m) or relocate metering upstream.`;
    if (!safetyWarnings.includes(msg)) {
      safetyWarnings.push(msg);
    }
    return { hwId: null, zoneRho, extraUpCells: 0 };
  };

  const safeSideBufferM = Math.max(minClearanceM + 0.8, 2.8);
  const maxAllowedSpanM = Math.max(1.5, Math.min(12.0, approachWidthM - safeSideBufferM * 2));
  const targetSpanM = Math.min(maxAllowedSpanM, Math.max(1.5, approachWidthM * config.splitterSpanRatio));

  // ---------------------------------------------------------------------------
  // Stage A: Primary Flow Control Element (Single Splitter, Center Divider, OR Chevron Splitter)
  // Placed BEFORE upstream metering chicanes so Tier-3 always retains its prominent V-splitter.
  // ---------------------------------------------------------------------------
  if (config.variantKind === 'single_splitter') {
    const effOffsetM = Math.max(2.0, config.upstreamOffsetM - mouthOffsetAdjustM * 0.5);
    const upCells = Math.max(2, Math.round(effOffsetM / cellMeters));
    const spanM = Math.min(maxAllowedSpanM, config.singleSplitterWidthM ?? 2.5);
    const halfSpanC = Math.max(1.2, Math.round((spanM * 0.5) / cellMeters));
    const cx = anchorXBase - flowVx * upCells;
    const cz = anchorZBase - flowVz * upCells;
    const x0 = cx - perpX * halfSpanC;
    const z0 = cz - perpZ * halfSpanC;
    const x1 = cx + perpX * halfSpanC;
    const z1 = cz + perpZ * halfSpanC;
    const probe = buildRasterLine(x0, z0, x1, z1, cols, rows);

    if (probe.length > 0) {
      const { hwId, zoneRho, extraUpCells } = pickSafeHardwareWithUpstreamFallback(
        probe,
        'Single Splitter A1',
        false,
        1
      );
      if (hwId && isHardwareSafeAtDensity(hwId, zoneRho)) {
        const effCx = cx - flowVx * extraUpCells;
        const effCz = cz - flowVz * extraUpCells;
        const maxAvail = inventoryRemaining ? (inventoryRemaining[hwId] ?? 0) : undefined;
        const modularSeg = buildModularRasterSegment(
          effCx - perpX * halfSpanC,
          effCz - perpZ * halfSpanC,
          effCx + perpX * halfSpanC,
          effCz + perpZ * halfSpanC,
          hwId,
          1,
          cols,
          rows,
          cellMeters,
          maxAvail
        );
        const actualRho =
          modularSeg.cells.length > 0
            ? measureZonePeakDensity(
                baseGrid,
                modularSeg.cells,
                liveDensity,
                throat.throatX,
                throat.throatZ,
                activePeople
              )
            : zoneRho;
        if (modularSeg.cells.length >= 2 && isHardwareSafeAtDensity(hwId, actualRho)) {
          const anchor = modularSeg.cells[Math.floor(modularSeg.cells.length / 2)];
          const dirAngle = Math.atan2(perpZ, perpX);
          checkLiveOccupancy(modularSeg.cells, {
            id: `staged-single-splitter-${anchor[0]}-${anchor[1]}`,
            calloutId: 'A1',
            type: 'STAGED_BAFFLE',
            gridX: anchor[0] + 0.5,
            gridZ: anchor[1] + 0.5,
            angleRad: dirAngle,
            label: `STAGED A1 (${modularSeg.unitCount}× ${HARDWARE_CATALOG[hwId].shortName})`,
            hardwareId: hwId,
            unitCount: modularSeg.unitCount,
            modularLengthM: modularSeg.modularLengthM,
            zonePeakDensity: zoneRho,
          });
          const res = tryPlaceArchetypeGroup(candidateGrid, modularSeg.cells, minClearanceM, false);
          if (res.ok) {
            barrierCount++;
            smallestVerifiedGapM = Math.min(smallestVerifiedGapM, res.minGapM);
            recordHardware(hwId, modularSeg.unitCount, 'A1');
            physicalDirectives.push({
              id: `single-splitter-${anchor[0]}-${anchor[1]}`,
              calloutId: 'A1',
              type: 'SPLITTER',
              gridX: anchor[0] + 0.5,
              gridZ: anchor[1] + 0.5,
              angleRad: dirAngle,
              label: `[A1] ${modularSeg.unitCount}× ${HARDWARE_CATALOG[hwId].shortName} (${modularSeg.modularLengthM.toFixed(1)}m)`,
              hardwareId: hwId,
              unitCount: modularSeg.unitCount,
              modularLengthM: modularSeg.modularLengthM,
              zonePeakDensity: zoneRho,
            });
          }
        }
      }
    }
  } else if (config.tier === 1 || config.variantKind === 'counterflow_divider') {
    // Tier 1: Center longitudinal lane-divider (2-3m upstream of structural throat, modular snapped)
    const distCells = Math.max(3, Math.round(config.upstreamOffsetM / cellMeters));
    const lenCells = Math.max(2, Math.min(4, Math.round(2.4 / cellMeters)));
    const sx = throat.throatX - flowVx * distCells;
    const sz = throat.throatZ - flowVz * distCells;
    const probe = buildRasterLine(
      sx - flowVx * (lenCells * 0.5),
      sz - flowVz * (lenCells * 0.5),
      sx + flowVx * (lenCells * 0.5),
      sz + flowVz * (lenCells * 0.5),
      cols,
      rows
    );
    if (probe.length > 0) {
      const { hwId, zoneRho, extraUpCells } = pickSafeHardwareWithUpstreamFallback(
        probe,
        'Lane Divider D1',
        false,
        1
      );
      if (hwId && isHardwareSafeAtDensity(hwId, zoneRho)) {
        const effSx = sx - flowVx * extraUpCells;
        const effSz = sz - flowVz * extraUpCells;
        const maxAvail = inventoryRemaining ? (inventoryRemaining[hwId] ?? 0) : undefined;
        const modularSeg = buildModularRasterSegment(
          effSx - flowVx * (lenCells * 0.5),
          effSz - flowVz * (lenCells * 0.5),
          effSx + flowVx * (lenCells * 0.5),
          effSz + flowVz * (lenCells * 0.5),
          hwId,
          1,
          cols,
          rows,
          cellMeters,
          maxAvail
        );
        const actualRho =
          modularSeg.cells.length > 0
            ? measureZonePeakDensity(
                baseGrid,
                modularSeg.cells,
                liveDensity,
                throat.throatX,
                throat.throatZ,
                activePeople
              )
            : zoneRho;
        if (modularSeg.cells.length >= 2 && isHardwareSafeAtDensity(hwId, actualRho)) {
          const anchor = modularSeg.cells[0];
          checkLiveOccupancy(modularSeg.cells, {
            id: `staged-divider-${anchor[0]}-${anchor[1]}`,
            calloutId: 'D1',
            type: 'STAGED_BAFFLE',
            gridX: anchor[0] + 0.5,
            gridZ: anchor[1] + 0.5,
            angleRad: flowHeadingRad,
            label: `STAGED D1 (${modularSeg.unitCount}× ${HARDWARE_CATALOG[hwId].shortName})`,
            hardwareId: hwId,
            unitCount: modularSeg.unitCount,
            modularLengthM: modularSeg.modularLengthM,
            zonePeakDensity: zoneRho,
          });
          const res = tryPlaceArchetypeGroup(candidateGrid, modularSeg.cells, minClearanceM, false);
          if (res.ok) {
            barrierCount++;
            smallestVerifiedGapM = Math.min(smallestVerifiedGapM, res.minGapM);
            recordHardware(hwId, modularSeg.unitCount, 'D1');
            physicalDirectives.push({
              id: `lane-divider-core-${anchor[0]}-${anchor[1]}`,
              calloutId: 'D1',
              type: 'LANE_DIVIDER',
              gridX: anchor[0] + 0.5,
              gridZ: anchor[1] + 0.5,
              angleRad: flowHeadingRad,
              label: `[D1] ${modularSeg.unitCount}× ${HARDWARE_CATALOG[hwId].shortName} (${modularSeg.modularLengthM.toFixed(1)}m)`,
              hardwareId: hwId,
              unitCount: modularSeg.unitCount,
              modularLengthM: modularSeg.modularLengthM,
              zonePeakDensity: zoneRho,
            });
          }
        }
      }
    }
  } else {
    // Tier 2 / Tier 3: Angled Upstream Chevron / Dual-Wing Flow Splitter (modular snapped wings)
    const effUpOffsetM = Math.max(2.0, config.upstreamOffsetM - mouthOffsetAdjustM);
    const upDistCells = Math.max(2, Math.round(effUpOffsetM / cellMeters));
    const wingHalfSpanM = targetSpanM * 0.5;
    const wingHalfCells = Math.max(2, Math.min(8, Math.round(wingHalfSpanM / cellMeters)));
    const sweepBackCells = Math.max(2, Math.round(wingHalfCells * 0.8));

    // Keep trailing chevron tips >= 3.6m upstream of the structural throat (safe for mid_venue <= 4.5 ppl/m²)
    const minTipDistCells = Math.ceil(3.6 / cellMeters);
    const mouthLeadCells = Math.max(
      0,
      (throat.throatX - anchorXBase) * flowVx + (throat.throatZ - anchorZBase) * flowVz
    );
    const apexBackCells = Math.max(
      upDistCells + sweepBackCells * 0.45,
      minTipDistCells - mouthLeadCells + sweepBackCells
    );
    const baseApexX = anchorXBase - flowVx * apexBackCells;
    const baseApexZ = anchorZBase - flowVz * apexBackCells;
    const chevronProbe = deduplicateCells(
      [
        [baseApexX, baseApexZ],
        [baseApexX + flowVx * sweepBackCells - perpX * 2, baseApexZ + flowVz * sweepBackCells - perpZ * 2],
        [baseApexX + flowVx * sweepBackCells + perpX * 2, baseApexZ + flowVz * sweepBackCells + perpZ * 2],
      ],
      cols,
      rows
    );

    const { hwId: chevHw, zoneRho: chevRho, extraUpCells } = pickSafeHardwareWithUpstreamFallback(
      chevronProbe.length > 0 ? chevronProbe : [[Math.round(baseApexX), Math.round(baseApexZ)]],
      'Flow Splitter A1',
      false,
      2
    );

    if (chevHw && isHardwareSafeAtDensity(chevHw, chevRho)) {
      const apexX = baseApexX - flowVx * extraUpCells;
      const apexZ = baseApexZ - flowVz * extraUpCells;
      const maxAvailPerWing = inventoryRemaining
        ? Math.floor((inventoryRemaining[chevHw] ?? 0) / 2)
        : undefined;

      const tryBuildChevron = (halfSpanC: number): boolean => {
        const leftEndX = apexX + flowVx * sweepBackCells - perpX * halfSpanC;
        const leftEndZ = apexZ + flowVz * sweepBackCells - perpZ * halfSpanC;
        const rightEndX = apexX + flowVx * sweepBackCells + perpX * halfSpanC;
        const rightEndZ = apexZ + flowVz * sweepBackCells + perpZ * halfSpanC;

        const leftSeg = buildModularRasterSegment(
          apexX,
          apexZ,
          leftEndX,
          leftEndZ,
          chevHw,
          1,
          cols,
          rows,
          cellMeters,
          maxAvailPerWing
        );
        const rightSeg = buildModularRasterSegment(
          apexX,
          apexZ,
          rightEndX,
          rightEndZ,
          chevHw,
          1,
          cols,
          rows,
          cellMeters,
          maxAvailPerWing
        );
        const chevronCells = deduplicateCells([...leftSeg.cells, ...rightSeg.cells], cols, rows);

        if (chevronCells.length < 2 || leftSeg.unitCount === 0 || rightSeg.unitCount === 0) {
          return false;
        }
        const actualChevRho = measureZonePeakDensity(
          baseGrid,
          chevronCells,
          liveDensity,
          throat.throatX,
          throat.throatZ,
          activePeople
        );
        if (!isHardwareSafeAtDensity(chevHw, actualChevRho)) {
          return false;
        }
        const totalUnits = leftSeg.unitCount + rightSeg.unitCount;
        const totalLenM = Number((leftSeg.modularLengthM + rightSeg.modularLengthM).toFixed(2));
        const anchorX = Math.round(apexX);
        const anchorZ = Math.round(apexZ);
        checkLiveOccupancy(chevronCells, {
          id: `staged-chevron-${anchorX}-${anchorZ}`,
          calloutId: 'A1',
          type: 'STAGED_BAFFLE',
          gridX: anchorX + 0.5,
          gridZ: anchorZ + 0.5,
          angleRad: flowHeadingRad,
          label: `STAGED A1 (${totalUnits}× ${HARDWARE_CATALOG[chevHw].shortName})`,
          hardwareId: chevHw,
          unitCount: totalUnits,
          modularLengthM: totalLenM,
          zonePeakDensity: chevRho,
        });

        const res = tryPlaceArchetypeGroup(candidateGrid, chevronCells, minClearanceM, false);
        if (res.ok) {
          barrierCount++;
          smallestVerifiedGapM = Math.min(smallestVerifiedGapM, res.minGapM);
          recordHardware(chevHw, totalUnits, 'A1');
          const zone = zoneNameForCoord(anchorX, anchorZ, cols, rows);
          physicalDirectives.push({
            id: `splitter-chevron-${anchorX}-${anchorZ}`,
            calloutId: 'A1',
            type: 'SPLITTER',
            gridX: anchorX + 0.5,
            gridZ: anchorZ + 0.5,
            angleRad: flowHeadingRad,
            label: `[A1] ${zone} Splitter · ${totalUnits}× ${HARDWARE_CATALOG[chevHw].shortName} (${totalLenM.toFixed(1)}m)`,
            hardwareId: chevHw,
            unitCount: totalUnits,
            modularLengthM: totalLenM,
            zonePeakDensity: chevRho,
          });
          return true;
        }
        return false;
      };

      let placedChevron = false;
      for (let h = wingHalfCells; h >= 2 && !placedChevron; h--) {
        placedChevron = tryBuildChevron(h);
      }
      if (!placedChevron) {
        const ax = Math.round(apexX);
        const az = Math.round(apexZ);
        const maxAvail = inventoryRemaining ? (inventoryRemaining[chevHw] ?? 0) : undefined;
        const compactSeg = buildModularRasterSegment(
          ax,
          az,
          ax + perpX,
          az + perpZ,
          chevHw,
          1,
          cols,
          rows,
          cellMeters,
          maxAvail
        );
        if (compactSeg.cells.length > 0 && compactSeg.unitCount > 0) {
          checkLiveOccupancy(compactSeg.cells, {
            id: `staged-compact-${ax}-${az}`,
            calloutId: 'A1',
            type: 'STAGED_BAFFLE',
            gridX: ax + 0.5,
            gridZ: az + 0.5,
            angleRad: flowHeadingRad,
            label: `STAGED A1 (${compactSeg.unitCount}× ${HARDWARE_CATALOG[chevHw].shortName})`,
            hardwareId: chevHw,
            unitCount: compactSeg.unitCount,
            modularLengthM: compactSeg.modularLengthM,
            zonePeakDensity: chevRho,
          });
          const res = tryPlaceArchetypeGroup(candidateGrid, compactSeg.cells, minClearanceM, false);
          if (res.ok) {
            barrierCount++;
            smallestVerifiedGapM = Math.min(smallestVerifiedGapM, res.minGapM);
            recordHardware(chevHw, compactSeg.unitCount, 'A1');
            physicalDirectives.push({
              id: `splitter-compact-${ax}-${az}`,
              calloutId: 'A1',
              type: 'SPLITTER',
              gridX: ax + 0.5,
              gridZ: az + 0.5,
              angleRad: flowHeadingRad,
              label: `[A1] Upstream Pressure Breaker · ${compactSeg.unitCount}× ${HARDWARE_CATALOG[chevHw].shortName}`,
              hardwareId: chevHw,
              unitCount: compactSeg.unitCount,
              modularLengthM: compactSeg.modularLengthM,
              zonePeakDensity: chevRho,
            });
          }
        }
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Stage B (Tier 3): Upstream Staggered Oblique Metering Chicanes (clear upstream of Splitter A1)
  // ---------------------------------------------------------------------------
  if (config.includeMeteringChicanes) {
    const effMeterOffsetM = Math.max(7.2, config.meteringOffsetM - mouthOffsetAdjustM * 0.5);
    const mOffsetCells = Math.max(6, Math.round(effMeterOffsetM / cellMeters));
    const chicaneArmCells = Math.max(
      2,
      Math.min(3, Math.round((targetSpanM * 0.25) / cellMeters))
    );
    const staggerLongCells = Math.max(3, Math.round(2.8 / cellMeters));
    const latOffsetCells = Math.max(2, Math.round(1.6 / cellMeters));

    const chicanes: Array<{ sign: -1 | 1; shiftBack: number; idTag: 'M1' | 'M2' }> = [
      { sign: -1, shiftBack: mOffsetCells + staggerLongCells, idTag: 'M1' },
      { sign: 1, shiftBack: mOffsetCells, idTag: 'M2' },
    ];

    for (const ch of chicanes) {
      const baseCx = anchorXBase - flowVx * ch.shiftBack + perpX * latOffsetCells * ch.sign;
      const baseCz = anchorZBase - flowVz * ch.shiftBack + perpZ * latOffsetCells * ch.sign;
      const probe = buildRasterLine(
        baseCx - perpX * ch.sign * (chicaneArmCells * 0.45),
        baseCz - perpZ * ch.sign * (chicaneArmCells * 0.45),
        baseCx + perpX * ch.sign * (chicaneArmCells * 0.55),
        baseCz + perpZ * ch.sign * (chicaneArmCells * 0.55),
        cols,
        rows
      );
      if (probe.length === 0) continue;

      const { hwId, zoneRho, extraUpCells } = pickSafeHardwareWithUpstreamFallback(
        probe,
        `Chicane ${ch.idTag}`,
        false,
        1
      );
      if (!hwId || !isHardwareSafeAtDensity(hwId, zoneRho)) continue;

      const cx = baseCx - flowVx * extraUpCells;
      const cz = baseCz - flowVz * extraUpCells;
      const innerX = cx - perpX * ch.sign * (chicaneArmCells * 0.45) - flowVx * (chicaneArmCells * 0.35);
      const innerZ = cz - perpZ * ch.sign * (chicaneArmCells * 0.45) - flowVz * (chicaneArmCells * 0.35);
      const outerX = cx + perpX * ch.sign * (chicaneArmCells * 0.55) + flowVx * (chicaneArmCells * 0.55);
      const outerZ = cz + perpZ * ch.sign * (chicaneArmCells * 0.55) + flowVz * (chicaneArmCells * 0.55);

      const maxAvail = inventoryRemaining ? (inventoryRemaining[hwId] ?? 0) : undefined;
      const modularSeg = buildModularRasterSegment(
        innerX,
        innerZ,
        outerX,
        outerZ,
        hwId,
        1,
        cols,
        rows,
        cellMeters,
        maxAvail
      );
      const actualRho =
        modularSeg.cells.length > 0
          ? measureZonePeakDensity(
              baseGrid,
              modularSeg.cells,
              liveDensity,
              throat.throatX,
              throat.throatZ,
              activePeople
            )
          : zoneRho;

      if (modularSeg.cells.length >= 2 && isHardwareSafeAtDensity(hwId, actualRho)) {
        const anchor = modularSeg.cells[Math.floor(modularSeg.cells.length / 2)];
        const dirAngle = Math.atan2(perpZ * ch.sign, perpX * ch.sign);
        checkLiveOccupancy(modularSeg.cells, {
          id: `staged-${ch.idTag}-${anchor[0]}-${anchor[1]}`,
          calloutId: ch.idTag,
          type: 'STAGED_BAFFLE',
          gridX: anchor[0] + 0.5,
          gridZ: anchor[1] + 0.5,
          angleRad: flowHeadingRad,
          label: `STAGED ${ch.idTag} (${modularSeg.unitCount}× ${HARDWARE_CATALOG[hwId].shortName})`,
          hardwareId: hwId,
          unitCount: modularSeg.unitCount,
          modularLengthM: modularSeg.modularLengthM,
          zonePeakDensity: zoneRho,
        });

        const res = tryPlaceArchetypeGroup(candidateGrid, modularSeg.cells, minClearanceM, false);
        if (res.ok) {
          barrierCount++;
          smallestVerifiedGapM = Math.min(smallestVerifiedGapM, res.minGapM);
          recordHardware(hwId, modularSeg.unitCount, ch.idTag);
          physicalDirectives.push({
            id: `metering-baffle-${ch.idTag}-${anchor[0]}-${anchor[1]}`,
            calloutId: ch.idTag,
            type: 'METERING_BAFFLE',
            gridX: anchor[0] + 0.5,
            gridZ: anchor[1] + 0.5,
            angleRad: dirAngle,
            label: `[${ch.idTag}] ${modularSeg.unitCount}× ${HARDWARE_CATALOG[hwId].shortName} (${modularSeg.modularLengthM.toFixed(1)}m)`,
            hardwareId: hwId,
            unitCount: modularSeg.unitCount,
            modularLengthM: modularSeg.modularLengthM,
            zonePeakDensity: zoneRho,
          });
        }
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Stage C: Offset Throat Arch-Breaker (Tier 2+ when >= 1.5m gap & hardware rated for zone density)
  // ---------------------------------------------------------------------------
  if (config.includeArchBreaker) {
    const archDistCells = Math.max(2, Math.round(2.4 / cellMeters));
    const ax = Math.round(throat.throatX - flowVx * archDistCells);
    const az = Math.round(throat.throatZ - flowVz * archDistCells);
    const archCells = deduplicateCells([[ax, az]], cols, rows);
    if (archCells.length === 1) {
      const archRho = measureZonePeakDensity(
        baseGrid,
        archCells,
        liveDensity,
        throat.throatX,
        throat.throatZ,
        activePeople
      );
      const archHw = selectSafeBarrierForZone(archRho, {
        budgetTier,
        forbidLightBarriers,
        availableInventory: inventoryRemaining,
        requiredUnits: 1,
      });
      if (!archHw || !isHardwareSafeAtDensity(archHw, archRho)) {
        const msg = `Arch-Breaker A2 withheld at throat (${archRho.toFixed(1)} ppl/m²): active ${
          inventoryRemaining ? 'BYOI inventory' : budgetTier === 'low_cost' ? 'Low Cost' : 'Mid Venue'
        } hardware cannot safely bear > 4.5 ppl/m² sustained load.`;
        if (!safetyWarnings.includes(msg)) safetyWarnings.push(msg);
      } else {
        const res = tryPlaceArchetypeGroup(candidateGrid, archCells, minClearanceM, false);
        if (res.ok) {
          barrierCount++;
          smallestVerifiedGapM = Math.min(smallestVerifiedGapM, res.minGapM);
          recordHardware(archHw, 1, 'A2');
          const spec = HARDWARE_CATALOG[archHw];
          physicalDirectives.push({
            id: `arch-breaker-${ax}-${az}`,
            calloutId: 'A2',
            type: 'SPLITTER',
            gridX: ax + 0.5,
            gridZ: az + 0.5,
            angleRad: flowHeadingRad,
            label: `[A2] Throat Arch-Breaker · 1× ${spec.shortName} (${spec.unitLengthM.toFixed(1)}m)`,
            hardwareId: archHw,
            unitCount: 1,
            modularLengthM: spec.unitLengthM,
            zonePeakDensity: archRho,
          });
        }
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Stage D: Flank Bypass Gantries / Overhead Trusses / Human Marshals
  // ---------------------------------------------------------------------------
  const canUseOverheadTruss =
    !inventoryRemaining && (budgetTier === 'mid_venue' || budgetTier === 'high_capex');

  const addPortalGantry = (
    portal: { x: number; z: number; vx: number; vz: number } | null,
    tag: 'G1' | 'G2'
  ) => {
    if (!portal) return;
    const zone = zoneNameForCoord(portal.x, portal.z, cols, rows);
    const dirAngle = Math.atan2(portal.vz, portal.vx);

    let portalHw: HardwareId | null = canUseOverheadTruss ? 'overhead_truss' : 'directional_marshal';
    if (inventoryRemaining) {
      portalHw = (inventoryRemaining.directional_marshal ?? 0) >= 1 ? 'directional_marshal' : null;
    }

    marshalBeacons.push({
      id: `beacon-${tag}-${portal.x}-${portal.z}`,
      x: portal.x + 0.5,
      z: portal.z + 0.5,
      dirAngleRad: dirAngle,
      active: true,
    });
    signageDirectives.push({
      id: `gantry-${tag}-${portal.x}-${portal.z}`,
      calloutId: tag,
      type: 'BYPASS_GANTRY',
      gridX: portal.x + 0.5,
      gridZ: portal.z + 0.5,
      angleRad: dirAngle,
      label: `[${tag}] ${zone} (${cardinalDirection(portal.vx, portal.vz)})`,
      hardwareId: portalHw ?? undefined,
      unitCount: portalHw ? 1 : 0,
      modularLengthM: portalHw === 'overhead_truss' ? HARDWARE_CATALOG.overhead_truss.unitLengthM : 0,
    });
    if (portalHw) {
      recordHardware(portalHw, 1, tag);
    }
    gantryCount++;
  };

  addPortalGantry(routeA.portal, 'G1');
  if (config.tier >= 2) {
    addPortalGantry(routeB.portal, 'G2');
  }

  // Place directional floor guidance waypoints along bypass routes (floor markings)
  let guideCount = 0;
  const addRouteGuides = (wps: Array<{ x: number; z: number; vx: number; vz: number }>, prefix: string) => {
    for (let i = 0; i < wps.length && guideCount < 6; i += 2) {
      const wp = wps[i];
      if (!isWalkableCell(baseGrid.cells[wp.z * cols + wp.x])) continue;
      signageDirectives.push({
        id: `guide-${prefix}-${i}-${wp.x}-${wp.z}`,
        type: 'LANE_DIVIDER',
        gridX: wp.x + 0.5,
        gridZ: wp.z + 0.5,
        angleRad: Math.atan2(wp.vz, wp.vx),
        label: 'Bypass Floor Wayfinding Chevron',
      });
      guideCount++;
    }
  };
  addRouteGuides(routeA.waypoints, 'A');
  if (config.tier >= 2) {
    addRouteGuides(routeB.waypoints, 'B');
  }

  // Upstream marshal guidance beacon ahead of diversion zone if none placed yet
  if (marshalBeacons.length === 0) {
    const mx = Math.max(2, Math.min(cols - 3, Math.round(throat.throatX - flowVx * 5)));
    const mz = Math.max(2, Math.min(rows - 3, Math.round(throat.throatZ - flowVz * 5)));
    if (isWalkableCell(baseGrid.cells[mz * cols + mx])) {
      marshalBeacons.push({
        id: `beacon-main-${mx}-${mz}`,
        x: mx + 0.5,
        z: mz + 0.5,
        dirAngleRad: flowHeadingRad,
        active: true,
      });
      if (!inventoryRemaining || (inventoryRemaining.directional_marshal ?? 0) >= 1) {
        recordHardware('directional_marshal', 1, 'B1');
      }
    }
  }

  // Spawn entry metering marshal / throttle gate for Tier 3
  if (config.tier >= 3) {
    for (let z = 2; z < rows - 2; z++) {
      let placed = false;
      for (let x = 2; x < cols - 2; x++) {
        const idx = z * cols + x;
        if (baseGrid.cells[idx] !== CellType.FLOOR || liveDensity[idx] >= 2.0) continue;
        const adjSpawn =
          baseGrid.cells[idx - 1] === CellType.SPAWN ||
          baseGrid.cells[idx + 1] === CellType.SPAWN ||
          baseGrid.cells[idx - cols] === CellType.SPAWN ||
          baseGrid.cells[idx + cols] === CellType.SPAWN;
        if (adjSpawn && computeLocalMinGapMeters(candidateGrid, x, z, minClearanceM) >= minClearanceM) {
          const hasMarshal = !inventoryRemaining || (inventoryRemaining.directional_marshal ?? 0) >= 1;
          if (hasMarshal) {
            recordHardware('directional_marshal', 1, 'M0');
          }
          signageDirectives.push({
            id: `entry-meter-${x}-${z}`,
            calloutId: 'M0',
            type: 'ENTRY_METERING',
            gridX: x + 0.5,
            gridZ: z + 0.5,
            angleRad: flowHeadingRad,
            label: '[M0] Spawn Entry Gate-Hold Station',
            hardwareId: hasMarshal ? 'directional_marshal' : undefined,
            unitCount: hasMarshal ? 1 : 0,
            modularLengthM: 0,
          });
          placed = true;
          break;
        }
      }
      if (placed) break;
    }
  }

  // Build itemized Bill of Materials (BOM)
  const hardwareBom: HardwareBomLine[] = [];
  for (const [hwId, qty] of bomCallouts.size ? Object.entries(placedHardwareCounts) : []) {
    const id = hwId as HardwareId;
    const count = qty ?? 0;
    if (count <= 0) continue;
    const spec = HARDWARE_CATALOG[id];
    const callouts = Array.from(bomCallouts.get(id) ?? []);
    hardwareBom.push({
      hardwareId: id,
      name: spec.name,
      unitLengthM: spec.unitLengthM,
      quantity: count,
      structuralRatingLabel: spec.structuralRatingLabel,
      calloutIds: callouts,
      rentUsdSubtotal: spec.rentUsdPerDay !== null ? spec.rentUsdPerDay * count : null,
      rentInrSubtotal: spec.rentInrPerDay !== null ? spec.rentInrPerDay * count : null,
      buyUsdSubtotal: spec.buyUsd !== null ? spec.buyUsd * count : null,
      buyInrSubtotal: spec.buyInr !== null ? spec.buyInr * count : null,
    });
  }

  const rerouteZone: RerouteCostZone = {
    x: throat.throatX,
    z: throat.throatZ,
    vx: flowVx,
    vz: flowVz,
    multiplier: config.rerouteCostMultiplier,
  };

  return {
    config,
    grid: candidateGrid,
    physicalDirectives,
    signageDirectives,
    stagedDirectives,
    marshalBeacons,
    barrierCount,
    gantryCount,
    clearanceVerifiedM: Number(Math.min(smallestVerifiedGapM, minClearanceM * 2).toFixed(2)),
    occupiedByLiveCrowd: occupiedBlocked,
    rerouteZone,
    budgetTier,
    hardwareBom,
    placedHardwareCounts,
    safetyWarnings,
  };
}
