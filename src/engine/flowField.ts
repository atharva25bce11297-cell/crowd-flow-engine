import { CellType, VenueGrid } from '../types';

export interface FlowFieldWorkspace {
  n: number;
  heap: MinHeap;
  baseExtra: Float32Array;
  branch1Extra: Float32Array;
  branch2Extra: Float32Array;
  spineMask: Uint8Array;
  smoothTmpX: Float32Array;
  smoothTmpZ: Float32Array;
  hazardX: Int16Array;
  hazardZ: Int16Array;
}

export interface FlowFieldSet {
  cols: number;
  rows: number;
  // 3 geometry-agnostic fields:
  // 0 = Shortest baseline path, 1 = Diverse Bypass A, 2 = Diverse Bypass B
  dirX: [Float32Array, Float32Array, Float32Array];
  dirZ: [Float32Array, Float32Array, Float32Array];
  dist: [Float32Array, Float32Array, Float32Array];
  reachMask: Uint8Array;
  workspace?: FlowFieldWorkspace;
}

export function isWalkableCell(cell: number): boolean {
  return (
    cell === CellType.FLOOR ||
    cell === CellType.SPAWN ||
    cell === CellType.EXIT ||
    cell === CellType.TURNSTILE
  );
}

class MinHeap {
  private indices: Int32Array;
  private costs: Float32Array;
  public size = 0;

  constructor(capacity: number) {
    this.indices = new Int32Array(capacity * 4);
    this.costs = new Float32Array(capacity * 4);
  }

  clear(): void {
    this.size = 0;
  }

  push(idx: number, cost: number): void {
    let i = this.size++;
    this.indices[i] = idx;
    this.costs[i] = cost;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (this.costs[parent] <= this.costs[i]) break;
      const tmpI = this.indices[parent];
      const tmpC = this.costs[parent];
      this.indices[parent] = this.indices[i];
      this.costs[parent] = this.costs[i];
      this.indices[i] = tmpI;
      this.costs[i] = tmpC;
      i = parent;
    }
  }

  pop(): number {
    const top = this.indices[0];
    this.size--;
    if (this.size > 0) {
      this.indices[0] = this.indices[this.size];
      this.costs[0] = this.costs[this.size];
      let i = 0;
      while (true) {
        const left = (i << 1) + 1;
        const right = left + 1;
        let smallest = i;
        if (left < this.size && this.costs[left] < this.costs[smallest]) smallest = left;
        if (right < this.size && this.costs[right] < this.costs[smallest]) smallest = right;
        if (smallest === i) break;
        const tmpI = this.indices[smallest];
        const tmpC = this.costs[smallest];
        this.indices[smallest] = this.indices[i];
        this.costs[smallest] = this.costs[i];
        this.indices[i] = tmpI;
        this.costs[i] = tmpC;
        i = smallest;
      }
    }
    return top;
  }
}

const DX = [1, -1, 0, 0, 1, 1, -1, -1];
const DZ = [0, 0, 1, -1, 1, -1, 1, -1];
const STEP_COST = [1, 1, 1, 1, Math.SQRT2, Math.SQRT2, Math.SQRT2, Math.SQRT2];

export interface FlowFieldOptions {
  /** Live cell density (ppl/m^2) used to steer fields away from congested areas */
  liveDensityGrid?: Float32Array;
  /** Congestion sensitivity alpha in [1.8, 4.5], default 2.2 */
  congestionAlpha?: number;
  /** Optional soft bias map from live Marshal Beacons / Flow Signage */
  beaconPenaltyMap?: Float32Array | null;
  /** Traversal cost multiplier map (1.0 .. 4.5) across jammed throat when REROUTE directives are active */
  rerouteCostMultiplierMap?: Float32Array | null;
  /** Whether multi-route diverse bypass fields (1 & 2) should be computed */
  enableBypassBranches?: boolean;
  /** Optional exit cell filter (used by Counterflow scenarios to match West/East goals) */
  exitFilter?: (x: number, z: number) => boolean;
  /** Optional mask of temporarily sealed EXIT cells (1 = sealed barrier) */
  blockedExitMask?: Uint8Array | null;
}

function createWorkspace(n: number): FlowFieldWorkspace {
  return {
    n,
    heap: new MinHeap(n),
    baseExtra: new Float32Array(n),
    branch1Extra: new Float32Array(n),
    branch2Extra: new Float32Array(n),
    spineMask: new Uint8Array(n),
    smoothTmpX: new Float32Array(n),
    smoothTmpZ: new Float32Array(n),
    hazardX: new Int16Array(256),
    hazardZ: new Int16Array(256),
  };
}

export function createFlowFieldSet(cols: number, rows: number): FlowFieldSet {
  const n = cols * rows;
  return {
    cols,
    rows,
    dirX: [new Float32Array(n), new Float32Array(n), new Float32Array(n)],
    dirZ: [new Float32Array(n), new Float32Array(n), new Float32Array(n)],
    dist: [new Float32Array(n), new Float32Array(n), new Float32Array(n)],
    reachMask: new Uint8Array(n),
    workspace: createWorkspace(n),
  };
}

function runSingleDijkstra(
  grid: VenueGrid,
  heap: MinHeap,
  extraCost: Float32Array,
  distOut: Float32Array,
  dirXOut: Float32Array,
  dirZOut: Float32Array,
  reachOut?: Uint8Array,
  exitFilter?: (x: number, z: number) => boolean,
  blockedExitMask?: Uint8Array | null,
  costMultiplierMap?: Float32Array | null
): void {
  const { cols, rows, cells } = grid;
  const n = cols * rows;
  distOut.fill(1e9);
  dirXOut.fill(0);
  dirZOut.fill(0);
  heap.clear();

  for (let i = 0; i < n; i++) {
    if (cells[i] === CellType.EXIT) {
      if (blockedExitMask?.[i]) continue;
      const ex = i % cols;
      const ez = (i / cols) | 0;
      if (exitFilter && !exitFilter(ex, ez)) continue;
      distOut[i] = 0;
      heap.push(i, 0);
    }
  }

  while (heap.size > 0) {
    const curr = heap.pop();
    const currCost = distOut[curr];
    const cx = curr % cols;
    const cz = (curr / cols) | 0;

    for (let d = 0; d < 8; d++) {
      const nx = cx + DX[d];
      const nz = cz + DZ[d];
      if (nx < 0 || nx >= cols || nz < 0 || nz >= rows) continue;
      const nIdx = nz * cols + nx;
      if (!isWalkableCell(cells[nIdx]) || blockedExitMask?.[nIdx]) continue;

      if (d >= 4) {
        if (
          !isWalkableCell(cells[cz * cols + nx]) ||
          blockedExitMask?.[cz * cols + nx] ||
          !isWalkableCell(cells[nz * cols + cx]) ||
          blockedExitMask?.[nz * cols + cx]
        ) {
          continue;
        }
      }

      const mult = costMultiplierMap ? Math.max(1.0, costMultiplierMap[nIdx]) : 1.0;
      const nextCost = currCost + STEP_COST[d] * mult + extraCost[nIdx];
      if (nextCost < distOut[nIdx]) {
        distOut[nIdx] = nextCost;
        heap.push(nIdx, nextCost);
      }
    }
  }

  for (let z = 0; z < rows; z++) {
    for (let x = 0; x < cols; x++) {
      const idx = z * cols + x;
      if (reachOut) {
        reachOut[idx] = distOut[idx] < 1e8 ? 1 : 0;
      }
      if (!isWalkableCell(cells[idx]) || cells[idx] === CellType.EXIT || distOut[idx] >= 1e8) {
        continue;
      }

      let bestVx = 0;
      let bestVz = 0;
      for (let d = 0; d < 8; d++) {
        const nx = x + DX[d];
        const nz = z + DZ[d];
        if (nx < 0 || nx >= cols || nz < 0 || nz >= rows) continue;
        const nIdx = nz * cols + nx;
        if (!isWalkableCell(cells[nIdx])) continue;
        if (d >= 4) {
          if (!isWalkableCell(cells[z * cols + nx]) || !isWalkableCell(cells[nz * cols + x])) {
            continue;
          }
        }
        const nd = distOut[nIdx];
        if (nd < distOut[idx]) {
          const drop = (distOut[idx] - nd) / STEP_COST[d];
          bestVx += (DX[d] / STEP_COST[d]) * drop;
          bestVz += (DZ[d] / STEP_COST[d]) * drop;
        }
      }

      const len = Math.hypot(bestVx, bestVz);
      if (len > 1e-5) {
        dirXOut[idx] = bestVx / len;
        dirZOut[idx] = bestVz / len;
      }
    }
  }
}

/**
 * Traces paths from SPAWN cells along a given vector field and paints a spatial
 * penalty halo around those paths so subsequent Dijkstra runs automatically discover
 * distinct alternative corridors in ANY 2D floorplan geometry.
 */
function paintRouteUsagePenalty(
  grid: VenueGrid,
  dirX: Float32Array,
  dirZ: Float32Array,
  targetPenalty: Float32Array,
  weight: number,
  radius: number,
  spineMask: Uint8Array
): void {
  const { cols, rows, cells } = grid;
  spineMask.fill(0);

  for (let z = 0; z < rows; z++) {
    for (let x = 0; x < cols; x++) {
      const sIdx = z * cols + x;
      if (cells[sIdx] !== CellType.SPAWN) continue;

      let px = x + 0.5;
      let pz = z + 0.5;
      for (let step = 0; step < cols + rows + 20; step++) {
        const cx = Math.max(0, Math.min(cols - 1, px | 0));
        const cz = Math.max(0, Math.min(rows - 1, pz | 0));
        const cIdx = cz * cols + cx;
        if (cells[cIdx] === CellType.EXIT) break;
        // Skip first 12 steps near spawn so bypass penalty ridges never push flow backward into spawn walls
        if (step >= 12) {
          spineMask[cIdx] = 1;
        }
        const vx = dirX[cIdx];
        const vz = dirZ[cIdx];
        if (vx === 0 && vz === 0) break;
        px += vx * 0.85;
        pz += vz * 0.85;
      }
    }
  }

  const rSq = radius * radius;
  for (let z = 0; z < rows; z++) {
    for (let x = 0; x < cols; x++) {
      const idx = z * cols + x;
      if (!spineMask[idx]) continue;
      for (let dz = -radius; dz <= radius; dz++) {
        const nz = z + dz;
        if (nz <= 1 || nz >= rows - 2) continue;
        for (let dx = -radius; dx <= radius; dx++) {
          const nx = x + dx;
          if (nx <= 1 || nx >= cols - 2) continue;
          const d2 = dx * dx + dz * dz;
          if (d2 <= rSq) {
            const nIdx = nz * cols + nx;
            if (!isWalkableCell(cells[nIdx]) || cells[nIdx] === CellType.EXIT || cells[nIdx] === CellType.SPAWN) {
              continue;
            }
            // Never spill bypass penalty adjacent to any SPAWN cell (prevents backing agents against perimeter behind spawn)
            let nearSpawn = false;
            for (let sz = -4; sz <= 4 && !nearSpawn; sz++) {
              const cz = nz + sz;
              if (cz < 0 || cz >= rows) continue;
              for (let sx = -4; sx <= 4; sx++) {
                const cx = nx + sx;
                if (cx >= 0 && cx < cols && cells[cz * cols + cx] === CellType.SPAWN) {
                  nearSpawn = true;
                  break;
                }
              }
            }
            if (!nearSpawn) {
              targetPenalty[nIdx] += weight * Math.exp(-d2 / (rSq * 0.45));
            }
          }
        }
      }
    }
  }
}

/**
 * 3x3 separable [0.25, 0.5, 0.25] smoothing pass over (dirX, dirZ)
 * with renormalization so flow bends smoothly around congestion pockets
 * without bleeding into walls or blurring exit sinks.
 */
function smoothFlowField3x3(
  grid: VenueGrid,
  dirX: Float32Array,
  dirZ: Float32Array,
  tmpX: Float32Array,
  tmpZ: Float32Array
): void {
  const { cols, rows, cells } = grid;

  // Horizontal pass
  for (let z = 0; z < rows; z++) {
    const rowOff = z * cols;
    for (let x = 0; x < cols; x++) {
      const idx = rowOff + x;
      const cell = cells[idx];
      if (!isWalkableCell(cell) || cell === CellType.EXIT) {
        tmpX[idx] = dirX[idx];
        tmpZ[idx] = dirZ[idx];
        continue;
      }
      let sx = dirX[idx] * 0.5;
      let sz = dirZ[idx] * 0.5;
      let w = 0.5;
      if (x > 0 && isWalkableCell(cells[idx - 1])) {
        sx += dirX[idx - 1] * 0.25;
        sz += dirZ[idx - 1] * 0.25;
        w += 0.25;
      }
      if (x < cols - 1 && isWalkableCell(cells[idx + 1])) {
        sx += dirX[idx + 1] * 0.25;
        sz += dirZ[idx + 1] * 0.25;
        w += 0.25;
      }
      tmpX[idx] = sx / w;
      tmpZ[idx] = sz / w;
    }
  }

  // Vertical pass + unit renormalization
  for (let z = 0; z < rows; z++) {
    const rowOff = z * cols;
    for (let x = 0; x < cols; x++) {
      const idx = rowOff + x;
      const cell = cells[idx];
      if (!isWalkableCell(cell) || cell === CellType.EXIT) continue;
      let sx = tmpX[idx] * 0.5;
      let sz = tmpZ[idx] * 0.5;
      let w = 0.5;
      if (z > 0 && isWalkableCell(cells[idx - cols])) {
        sx += tmpX[idx - cols] * 0.25;
        sz += tmpZ[idx - cols] * 0.25;
        w += 0.25;
      }
      if (z < rows - 1 && isWalkableCell(cells[idx + cols])) {
        sx += tmpX[idx + cols] * 0.25;
        sz += tmpZ[idx + cols] * 0.25;
        w += 0.25;
      }
      const vx = sx / w;
      const vz = sz / w;
      const len = Math.hypot(vx, vz);
      if (len > 1e-4) {
        dirX[idx] = vx / len;
        dirZ[idx] = vz / len;
      }
    }
  }
}

/**
 * Geometry-agnostic multi-route Dijkstra solver (zero-GC using pre-allocated workspace):
 * - Branch 0: Congestion-weighted shortest path: cost(x,y) = 1 + alpha * max(0, rho - 1.5)^2
 * - Branch 1: Alternative bypass route around Branch 0 & live congestion
 * - Branch 2: Second alternative bypass route around Branch 0 & Branch 1
 */
export function computeFlowFields(
  grid: VenueGrid,
  out: FlowFieldSet,
  options: FlowFieldOptions = {}
): void {
  const { cols, rows, cells } = grid;
  const n = cols * rows;
  if (!out.workspace || out.workspace.n !== n) {
    out.workspace = createWorkspace(n);
  }
  const ws = out.workspace;
  const heap = ws.heap;
  const baseExtra = ws.baseExtra;
  baseExtra.fill(0);

  let hazardCount = 0;
  for (let z = 0; z < rows; z++) {
    for (let x = 0; x < cols; x++) {
      const idx = z * cols + x;
      if (cells[idx] === CellType.HAZARD) {
        if (hazardCount < ws.hazardX.length) {
          ws.hazardX[hazardCount] = x;
          ws.hazardZ[hazardCount] = z;
          hazardCount++;
        }
        continue;
      }
      if (!isWalkableCell(cells[idx])) continue;
      let adjWalls = 0;
      for (let d = 0; d < 4; d++) {
        const nx = x + DX[d];
        const nz = z + DZ[d];
        if (nx < 0 || nx >= cols || nz < 0 || nz >= rows || !isWalkableCell(cells[nz * cols + nx])) {
          adjWalls++;
        }
      }
      baseExtra[idx] = adjWalls * 0.85;
    }
  }

  // Wide avoidance halo around dropped live hazards
  if (hazardCount > 0) {
    for (let z = 0; z < rows; z++) {
      for (let x = 0; x < cols; x++) {
        const idx = z * cols + x;
        if (!isWalkableCell(cells[idx])) continue;
        for (let h = 0; h < hazardCount; h++) {
          const dx = x - ws.hazardX[h];
          const dz = z - ws.hazardZ[h];
          const dSq = dx * dx + dz * dz;
          if (dSq <= 20) {
            baseExtra[idx] += Math.exp(-dSq / 6.0) * 18.0;
          }
        }
      }
    }
  }

  // Soft guidance penalty from live Marshal Routing Beacons / Flow Signage
  if (options.beaconPenaltyMap) {
    const bMap = options.beaconPenaltyMap;
    for (let i = 0; i < n; i++) {
      baseExtra[i] += bMap[i];
    }
  }

  // Congestion-penalized multi-exit routing: cost(x,y) = mult * step + alpha * max(0, rho - 1.5)^2
  // alpha in [1.8, 4.5], default 2.2
  if (options.liveDensityGrid) {
    const alphaRaw = options.congestionAlpha ?? 2.2;
    const alpha = Math.max(1.8, Math.min(4.5, alphaRaw));
    const rhoGrid = options.liveDensityGrid;
    for (let z = 0; z < rows; z++) {
      for (let x = 0; x < cols; x++) {
        const i = z * cols + x;
        if (!isWalkableCell(cells[i])) continue;
        const overload = Math.max(0, rhoGrid[i] - 1.5);
        if (overload <= 0) continue;
        // Skip density penalty within 3 cells of any SPAWN so crowds never detour behind spawn portals
        let adjSpawn = false;
        for (let sz = -3; sz <= 3 && !adjSpawn; sz++) {
          const cz = z + sz;
          if (cz < 0 || cz >= rows) continue;
          for (let sx = -3; sx <= 3; sx++) {
            const cx = x + sx;
            if (cx >= 0 && cx < cols && cells[cz * cols + cx] === CellType.SPAWN) {
              adjSpawn = true;
              break;
            }
          }
        }
        if (!adjSpawn) {
          baseExtra[i] += Math.min(54.0, alpha * overload * overload);
        }
      }
    }
  }

  // Branch 0: Shortest congestion-weighted path + 3x3 smoothing
  runSingleDijkstra(
    grid,
    heap,
    baseExtra,
    out.dist[0],
    out.dirX[0],
    out.dirZ[0],
    out.reachMask,
    options.exitFilter,
    options.blockedExitMask,
    options.rerouteCostMultiplierMap
  );
  smoothFlowField3x3(grid, out.dirX[0], out.dirZ[0], ws.smoothTmpX, ws.smoothTmpZ);

  if (!options.enableBypassBranches) {
    out.dist[1].set(out.dist[0]);
    out.dirX[1].set(out.dirX[0]);
    out.dirZ[1].set(out.dirZ[0]);
    out.dist[2].set(out.dist[0]);
    out.dirX[2].set(out.dirX[0]);
    out.dirZ[2].set(out.dirZ[0]);
    return;
  }

  // Branch 1: Softly bias away from Branch 0's spine (+1.15/cell, never creating backward walls)
  const branch1Extra = ws.branch1Extra;
  branch1Extra.set(baseExtra);
  paintRouteUsagePenalty(grid, out.dirX[0], out.dirZ[0], branch1Extra, 1.15, 3, ws.spineMask);

  if (options.liveDensityGrid) {
    const rhoGrid = options.liveDensityGrid;
    for (let i = 0; i < n; i++) {
      const overload = Math.max(0, rhoGrid[i] - 1.5);
      if (overload > 0) {
        branch1Extra[i] += Math.min(18.0, 1.25 * overload * overload);
      }
    }
  }

  runSingleDijkstra(
    grid,
    heap,
    branch1Extra,
    out.dist[1],
    out.dirX[1],
    out.dirZ[1],
    undefined,
    options.exitFilter,
    options.blockedExitMask,
    options.rerouteCostMultiplierMap
  );
  smoothFlowField3x3(grid, out.dirX[1], out.dirZ[1], ws.smoothTmpX, ws.smoothTmpZ);

  // Branch 2: Softly bias away from Branch 0 + Branch 1 (+1.25/cell) to discover Branch 2 corridor
  const branch2Extra = ws.branch2Extra;
  branch2Extra.set(branch1Extra);
  paintRouteUsagePenalty(grid, out.dirX[1], out.dirZ[1], branch2Extra, 1.25, 3, ws.spineMask);

  runSingleDijkstra(
    grid,
    heap,
    branch2Extra,
    out.dist[2],
    out.dirX[2],
    out.dirZ[2],
    undefined,
    options.exitFilter,
    options.blockedExitMask,
    options.rerouteCostMultiplierMap
  );
  smoothFlowField3x3(grid, out.dirX[2], out.dirZ[2], ws.smoothTmpX, ws.smoothTmpZ);
}

export function sampleFlowVector(
  fields: FlowFieldSet,
  branch: number,
  gx: number,
  gz: number
): { vx: number; vz: number } {
  const b = branch >= 0 && branch <= 2 ? branch : 0;
  const cx = Math.max(0, Math.min(fields.cols - 1, Math.floor(gx)));
  const cz = Math.max(0, Math.min(fields.rows - 1, Math.floor(gz)));
  const idx = cz * fields.cols + cx;

  let vx = fields.dirX[b][idx];
  let vz = fields.dirZ[b][idx];

  if (vx === 0 && vz === 0 && b !== 0) {
    vx = fields.dirX[0][idx];
    vz = fields.dirZ[0][idx];
  }
  return { vx, vz };
}

/**
 * Builds a traversal cost multiplier map (1.0 .. multiplier in [2.5, 4.5]) centered across
 * the jammed central throat & immediate upstream funnel so REROUTE directives divert flow
 * into underutilized left/right bypass corridors.
 */
export function buildRerouteCostMultiplierMap(
  grid: VenueGrid,
  throatX: number,
  throatZ: number,
  flowVx: number,
  flowVz: number,
  multiplier = 3.2,
  outMap?: Float32Array
): Float32Array {
  const { cols, rows, cells, widthMeters } = grid;
  const n = cols * rows;
  const map = outMap && outMap.length === n ? outMap : new Float32Array(n);
  map.fill(1.0);

  const clampedMult = Math.max(2.5, Math.min(6.0, multiplier));
  const cellMeters = widthMeters / Math.max(1, cols);
  const fLen = Math.hypot(flowVx, flowVz) || 1;
  const ux = flowVx / fLen;
  const uz = flowVz / fLen;
  const px = -uz;
  const pz = ux;

  // Confine throat traversal penalty across central pinch jaw (~5m along flow, ~2.8m lateral)
  const alongSigma = Math.max(3.6, 4.8 / Math.max(0.25, cellMeters));
  const perpSigma = Math.max(2.0, 2.8 / Math.max(0.25, cellMeters));
  const cx = throatX + ux * (3.8 / Math.max(0.25, cellMeters));
  const cz = throatZ + uz * (3.8 / Math.max(0.25, cellMeters));
  const scanR = Math.ceil(Math.max(alongSigma, perpSigma) * 1.9);

  for (let dz = -scanR; dz <= scanR; dz++) {
    const nz = Math.round(cz + dz);
    if (nz <= 1 || nz >= rows - 2) continue;
    for (let dx = -scanR; dx <= scanR; dx++) {
      const nx = Math.round(cx + dx);
      if (nx <= 1 || nx >= cols - 2) continue;
      const idx = nz * cols + nx;
      if (!isWalkableCell(cells[idx]) || cells[idx] === CellType.EXIT || cells[idx] === CellType.SPAWN) {
        continue;
      }
      const along = dx * ux + dz * uz;
      const perp = dx * px + dz * pz;
      const d2 = (along * along) / (alongSigma * alongSigma) + (perp * perp) / (perpSigma * perpSigma);
      if (d2 <= 3.2) {
        const w = Math.exp(-d2 * 0.9);
        map[idx] = Math.max(map[idx], 1.0 + (clampedMult - 1.0) * w);
      }
    }
  }

  return map;
}
