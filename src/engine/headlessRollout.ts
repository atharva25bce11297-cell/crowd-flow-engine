import { CellType, SafeCapacityResult, VenueGrid } from '../types';
import {
  buildRerouteCostMultiplierMap,
  computeFlowFields,
  createFlowFieldSet,
  FlowFieldSet,
  isWalkableCell,
} from './flowField';
import {
  BuiltAssemblyCandidate,
  isConnectivityPreservedLocal,
} from './optimizerAssemblies';

export interface HeadlessRolloutMetrics {
  peakDensity: number;
  crushExposureSec: number;
  exitedCount: number;
  trappedCount: number;
  peakCell?: { x: number; z: number };
  firstCongestionSec?: number | null;
  effectiveHorizonSec?: number;
}

export interface CandidateEvaluation {
  candidate: BuiltAssemblyCandidate;
  metrics: HeadlessRolloutMetrics;
  peakDropPct: number;
  crushDropPct: number;
  compositeScore: number;
  passed: boolean;
  rejectionReason: string;
}

export interface RolloutProgressInfo {
  phase: 'OPTIMIZE' | 'SAFE_THRESHOLD' | 'CHAOS_AUDIT';
  candidateIndex: number;
  candidateTotal: number;
  label: string;
  percent: number;
}

export interface CounterfactualTournamentResult {
  baseline: HeadlessRolloutMetrics;
  best: CandidateEvaluation | null;
  evaluations: CandidateEvaluation[];
  candidatesEvaluated: number;
  rolloutHorizonSec: number;
  seedUsed: number;
  rolloutMs: number;
  decisionMode: 'NOMINAL' | 'ADVISORY_SMOOTHING' | 'FULL_SAFETY';
  minPeakDropThresholdPct: number;
}

const MAX_MACRO_AGENTS = 240;
const simAx = new Float32Array(MAX_MACRO_AGENTS);
const simAz = new Float32Array(MAX_MACRO_AGENTS);
const simVx = new Float32Array(MAX_MACRO_AGENTS);
const simVz = new Float32Array(MAX_MACRO_AGENTS);
const simActive = new Uint8Array(MAX_MACRO_AGENTS);
const simGroup = new Uint8Array(MAX_MACRO_AGENTS);
const simSpawnTick = new Int32Array(MAX_MACRO_AGENTS);
const simSpawned = new Uint8Array(MAX_MACRO_AGENTS);
const simSpawnX = new Float32Array(MAX_MACRO_AGENTS);
const simSpawnZ = new Float32Array(MAX_MACRO_AGENTS);
const simNext = new Int32Array(MAX_MACRO_AGENTS);

let simCellHead = new Int32Array(0);
let simCounts = new Uint16Array(0);
let simDensity = new Float32Array(0);
let simDensityTmp = new Float32Array(0);
let simDensitySmooth = new Float32Array(0);
let cachedRolloutFields: FlowFieldSet | null = null;
let cachedCounterFields: FlowFieldSet | null = null;
let preparedSignature = '';

function getRolloutFieldSet(cols: number, rows: number): FlowFieldSet {
  if (!cachedRolloutFields || cachedRolloutFields.cols !== cols || cachedRolloutFields.rows !== rows) {
    cachedRolloutFields = createFlowFieldSet(cols, rows);
  }
  return cachedRolloutFields;
}

function getCounterFieldSet(cols: number, rows: number): FlowFieldSet {
  if (!cachedCounterFields || cachedCounterFields.cols !== cols || cachedCounterFields.rows !== rows) {
    cachedCounterFields = createFlowFieldSet(cols, rows);
  }
  return cachedCounterFields;
}

function createRng(seed: number) {
  let state = seed | 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Computes deterministic spawn positions & release schedule from baseline shortest paths
 * so baseline and every candidate assembly experience the exact same arrival wave.
 */
function prepareDeterministicAgents(
  grid: VenueGrid,
  macroCount: number,
  totalTicks: number,
  seed: number
): boolean {
  const { cols, rows, cells } = grid;
  const spawnCells: number[] = [];
  for (let i = 0; i < cols * rows; i++) {
    if (cells[i] === CellType.SPAWN) {
      spawnCells.push(i);
    }
  }
  if (spawnCells.length === 0) {
    for (let i = 0; i < cols * rows; i++) {
      if (cells[i] === CellType.FLOOR) {
        spawnCells.push(i);
      }
    }
  }
  if (spawnCells.length === 0) return false;

  // Trace static baseline flow once so an initial vanguard wave already fills the upstream concourse
  const staticFields = getRolloutFieldSet(cols, rows);
  const midX = cols >> 1;
  computeFlowFields(grid, staticFields, {
    enableBypassBranches: false,
    exitFilter: grid.isCounterflow ? (ex) => ex >= midX : undefined,
  });
  let staticCounterFields: FlowFieldSet | null = null;
  if (grid.isCounterflow) {
    staticCounterFields = getCounterFieldSet(cols, rows);
    computeFlowFields(grid, staticCounterFields, {
      enableBypassBranches: false,
      exitFilter: (ex) => ex < midX,
    });
  }

  const rng = createRng(seed);
  // 25% vanguard already upstream in concourse (4..18 steps ahead), remaining 75% arrive smoothly across [0..80%]
  const vanguardCount = macroCount > 45 ? Math.floor(macroCount * 0.25) : 0;
  const waveEndTick = Math.max(40, Math.floor(totalTicks * 0.80));

  for (let i = 0; i < macroCount; i++) {
    const sIdx = spawnCells[i % spawnCells.length];
    const sx = sIdx % cols;
    const sz = (sIdx / cols) | 0;
    const grp = grid.isCounterflow && sx >= midX ? 1 : 0;
    simGroup[i] = grp;
    const activeField = grp === 1 && staticCounterFields ? staticCounterFields : staticFields;
    if (i < vanguardCount) {
      let px = sx + 0.5;
      let pz = sz + 0.5;
      const advanceSteps = 4 + Math.floor(rng() * 14);
      for (let st = 0; st < advanceSteps; st++) {
        const cx = Math.max(1, Math.min(cols - 2, px | 0));
        const cz = Math.max(1, Math.min(rows - 2, pz | 0));
        const cIdx = cz * cols + cx;
        if (!isWalkableCell(cells[cIdx]) || cells[cIdx] === CellType.EXIT) break;
        const vx = activeField.dirX[0][cIdx];
        const vz = activeField.dirZ[0][cIdx];
        if (vx === 0 && vz === 0) break;
        const nx = px + vx * 0.85;
        const nz = pz + vz * 0.85;
        const nIdx = Math.max(0, Math.min(cols * rows - 1, (nz | 0) * cols + (nx | 0)));
        if (!isWalkableCell(cells[nIdx]) || cells[nIdx] === CellType.EXIT) break;
        px = nx;
        pz = nz;
      }
      simSpawnX[i] = px + (rng() - 0.5) * 0.35;
      simSpawnZ[i] = pz + (rng() - 0.5) * 0.35;
      simSpawnTick[i] = 0;
    } else {
      simSpawnX[i] = sx + 0.2 + rng() * 0.6;
      simSpawnZ[i] = sz + 0.2 + rng() * 0.6;
      const idxWave = i - vanguardCount;
      const denom = Math.max(1, macroCount - vanguardCount);
      simSpawnTick[i] = Math.min(
        totalTicks - 10,
        Math.floor(((idxWave + rng() * 0.45) / denom) * waveEndTick)
      );
    }
  }
  preparedSignature = `${grid.id}:${cols}x${rows}:${macroCount}:${totalTicks}:${seed}`;
  return true;
}

export function runSingleHeadlessRollout(
  grid: VenueGrid,
  demandPeople: number,
  options: {
    horizonSec?: number;
    maxHorizonSec?: number;
    dynamicWindow?: boolean;
    dt?: number;
    enableBypassBranches?: boolean;
    enableEntryMetering?: boolean;
    rerouteCostMap?: Float32Array | null;
    congestionAlpha?: number;
    seed?: number;
    emergencyCounterflow?: boolean;
  } = {}
): HeadlessRolloutMetrics {
  const horizonSec = options.horizonSec ?? 22.0;
  const maxHorizonSec = Math.max(horizonSec, options.maxHorizonSec ?? 45.0);
  const dynamicWindow = options.dynamicWindow ?? false;
  const dt = options.dt ?? 1 / 8;
  const baseTicks = Math.max(160, Math.round(horizonSec / dt));
  const maxTicks = dynamicWindow ? Math.max(baseTicks, Math.round(maxHorizonSec / dt)) : baseTicks;
  const enableBypassBranches = options.enableBypassBranches ?? false;
  const enableEntryMetering = options.enableEntryMetering ?? false;
  const rerouteCostMap = options.rerouteCostMap ?? null;
  const congestionAlpha = options.congestionAlpha ?? (enableBypassBranches ? 2.8 : 1.0);
  const seed = options.seed ?? 1337;
  const emergencyCounterflow = options.emergencyCounterflow ?? false;

  const { cols, rows, cells, widthMeters } = grid;
  const n = cols * rows;
  const cellMeters = widthMeters / Math.max(1, cols);
  const cellAreaM2 = cellMeters * cellMeters;
  const freeSpeedCells = (emergencyCounterflow ? 1.68 : 1.34) / cellMeters;
  const minSepCells = 0.56 / cellMeters;
  const midX = cols >> 1;

  const macroCount = Math.max(
    12,
    Math.min(MAX_MACRO_AGENTS, Math.round(Math.min(demandPeople, MAX_MACRO_AGENTS)))
  );
  const sig = `${grid.id}:${cols}x${rows}:${macroCount}:${baseTicks}:${seed}`;
  if (preparedSignature !== sig) {
    prepareDeterministicAgents(grid, macroCount, baseTicks, seed);
  }

  // Scale particle density to realistic simultaneous concourse surge load (~64% active simultaneously in hall)
  const effectiveHorizonEnvelope = demandPeople <= 180 ? demandPeople : demandPeople * 0.64;
  const densityScale = Math.max(1.0, effectiveHorizonEnvelope / Math.max(1, macroCount));
  const minSepCellsScaled = Math.min(1.42, minSepCells * Math.sqrt(densityScale));
  const minSepSqScaled = minSepCellsScaled * minSepCellsScaled;

  if (simCellHead.length < n) {
    simCellHead = new Int32Array(n);
    simCounts = new Uint16Array(n);
    simDensity = new Float32Array(n);
    simDensityTmp = new Float32Array(n);
    simDensitySmooth = new Float32Array(n);
  } else {
    simDensity.fill(0, 0, n);
  }

  const fields = getRolloutFieldSet(cols, rows);
  computeFlowFields(grid, fields, {
    enableBypassBranches,
    congestionAlpha,
    rerouteCostMultiplierMap: rerouteCostMap,
    exitFilter: grid.isCounterflow ? (ex) => ex >= midX : undefined,
  });
  let counterFields: FlowFieldSet | null = null;
  if (grid.isCounterflow) {
    counterFields = getCounterFieldSet(cols, rows);
    computeFlowFields(grid, counterFields, {
      enableBypassBranches,
      congestionAlpha,
      rerouteCostMultiplierMap: rerouteCostMap,
      exitFilter: (ex) => ex < midX,
    });
  }

  // Pre-compute non-spawn corridor mask so firstCongestionSec triggers when flow reaches downstream bottlenecks (not at spawn lip)
  const nonSpawnCorridor = new Uint8Array(n);
  let hasAnyNonSpawn = false;
  for (let z = 1; z < rows - 1; z++) {
    for (let x = 1; x < cols - 1; x++) {
      const idx = z * cols + x;
      if (cells[idx] !== CellType.FLOOR) continue;
      let nearSpawn = false;
      for (let dz = -2; dz <= 2 && !nearSpawn; dz++) {
        const nz = z + dz;
        if (nz < 0 || nz >= rows) continue;
        for (let dx = -2; dx <= 2; dx++) {
          const nx = x + dx;
          if (nx < 0 || nx >= cols) continue;
          if (cells[nz * cols + nx] === CellType.SPAWN) {
            nearSpawn = true;
            break;
          }
        }
      }
      if (!nearSpawn) {
        nonSpawnCorridor[idx] = 1;
        hasAnyNonSpawn = true;
      }
    }
  }

  simActive.fill(0, 0, macroCount);
  simSpawned.fill(0, 0, macroCount);
  let exitedCount = 0;
  let peakDensity = 0;
  let lastFramePeak = 0;
  let peakX = 0;
  let peakZ = 0;
  let crushExposureSec = 0;
  let firstCongestionSec: number | null = null;
  let lastStepExecuted = 0;
  const warmupTick = Math.floor(4.5 / dt);

  let prevSampleTopAvg = 0;
  let hasPrevSample = false;

  // Under Tier 3 Entry Metering, gate turnstiles hold surplus surge arrivals cleanly while bottleneck drains (matches CrowdSimulation line 1398)
  for (let step = 0; step < maxTicks; step++) {
    lastStepExecuted = step + 1;
    let releasedThisTick = 0;
    const isMeteredHold = enableEntryMetering && (lastFramePeak > 2.05 || (step < 18 && macroCount > 45));
    const maxReleasesUnderThrottle = enableEntryMetering ? (isMeteredHold ? 0 : 1) : 999;
    for (let i = 0; i < macroCount; i++) {
      if (simSpawned[i] || simSpawnTick[i] > step) continue;
      if (simSpawnTick[i] > 0 && releasedThisTick >= maxReleasesUnderThrottle) continue;
      simSpawned[i] = 1;
      releasedThisTick++;
      let px = simSpawnX[i];
      let pz = simSpawnZ[i];
      let cx = Math.max(1, Math.min(cols - 2, px | 0));
      let cz = Math.max(1, Math.min(rows - 2, pz | 0));
      // If counterfactual barricade happens to land under a vanguard coordinate, shift upstream along walkable floor
      for (let sh = 0; sh < 6 && !isWalkableCell(cells[cz * cols + cx]); sh++) {
        cx = Math.max(1, cx - 1);
        px = cx + 0.5;
      }
      if (!isWalkableCell(cells[cz * cols + cx])) {
        cx = 2;
        px = 2.5;
      }
      const sIdx = cz * cols + cx;
      const agentField = grid.isCounterflow && simGroup[i] === 1 && counterFields ? counterFields : fields;
      simAx[i] = px;
      simAz[i] = pz;
      const speedFactor = enableEntryMetering ? 0.55 : 0.65;
      simVx[i] = agentField.dirX[0][sIdx] * freeSpeedCells * speedFactor;
      simVz[i] = agentField.dirZ[0][sIdx] * freeSpeedCells * speedFactor;
      simActive[i] = 1;
    }

    simCellHead.fill(-1, 0, n);
    simCounts.fill(0, 0, n);
    for (let i = 0; i < macroCount; i++) {
      if (!simActive[i]) continue;
      const cx = Math.max(0, Math.min(cols - 1, simAx[i] | 0));
      const cz = Math.max(0, Math.min(rows - 1, simAz[i] | 0));
      const cIdx = cz * cols + cx;
      simNext[i] = simCellHead[cIdx];
      simCellHead[cIdx] = i;
      simCounts[cIdx]++;
    }

    if (step % 4 === 0) {
      for (let z = 1; z < rows - 1; z++) {
        for (let x = 1; x < cols - 1; x++) {
          const idx = z * cols + x;
          if (!isWalkableCell(cells[idx])) {
            simDensity[idx] = 0;
            continue;
          }
          let wSum = 0;
          let areaW = 0;
          for (let dz = -1; dz <= 1; dz++) {
            for (let dx = -1; dx <= 1; dx++) {
              const nIdx = (z + dz) * cols + (x + dx);
              if (!isWalkableCell(cells[nIdx])) continue;
              const w = dx === 0 && dz === 0 ? 1.0 : dx === 0 || dz === 0 ? 0.65 : 0.35;
              wSum += simCounts[nIdx] * w;
              areaW += w;
            }
          }
          simDensity[idx] = (wSum * densityScale) / Math.max(cellAreaM2 * 3.8, areaW * cellAreaM2);
        }
      }

      // Separable [0.25, 0.5, 0.25] Fruin observation-zone smoothing (~1.5m radius = 5x5 effective support)
      for (let z = 1; z < rows - 1; z++) {
        const rowOff = z * cols;
        for (let x = 1; x < cols - 1; x++) {
          const idx = rowOff + x;
          if (!isWalkableCell(cells[idx])) {
            simDensityTmp[idx] = 0;
            continue;
          }
          let sum = simDensity[idx] * 0.5;
          let w = 0.5;
          if (isWalkableCell(cells[idx - 1])) {
            sum += simDensity[idx - 1] * 0.25;
            w += 0.25;
          }
          if (isWalkableCell(cells[idx + 1])) {
            sum += simDensity[idx + 1] * 0.25;
            w += 0.25;
          }
          simDensityTmp[idx] = sum / w;
        }
      }

      let stepCrushCells = 0;
      let stepBottleneckCongested = 0;
      let top1 = 0;
      let top2 = 0;
      let top3 = 0;
      let top1X = 0;
      let top1Z = 0;
      let corridorPeak = 0;
      for (let z = 1; z < rows - 1; z++) {
        const rowOff = z * cols;
        for (let x = 1; x < cols - 1; x++) {
          const idx = rowOff + x;
          if (!isWalkableCell(cells[idx])) {
            simDensitySmooth[idx] = 0;
            continue;
          }
          let sum = simDensityTmp[idx] * 0.5;
          let w = 0.5;
          if (isWalkableCell(cells[idx - cols])) {
            sum += simDensityTmp[idx - cols] * 0.25;
            w += 0.25;
          }
          if (isWalkableCell(cells[idx + cols])) {
            sum += simDensityTmp[idx + cols] * 0.25;
            w += 0.25;
          }
          const rho = sum / w;
          simDensitySmooth[idx] = rho;
          const isBottleneckCell = !hasAnyNonSpawn || nonSpawnCorridor[idx] === 1;
          if (step >= warmupTick && cells[idx] === CellType.FLOOR) {
            if (rho > top1) {
              top3 = top2;
              top2 = top1;
              top1 = rho;
              top1X = x;
              top1Z = z;
            } else if (rho > top2) {
              top3 = top2;
              top2 = rho;
            } else if (rho > top3) {
              top3 = rho;
            }
            if (rho >= 4.0) stepCrushCells++;
          }
          if (isBottleneckCell) {
            if (rho > corridorPeak) corridorPeak = rho;
            if (rho >= 2.2) stepBottleneckCongested++;
          }
        }
      }
      if (step >= warmupTick) {
        lastFramePeak = Math.max(top1, (top1 + top2 + top3) / 3);
        if (firstCongestionSec === null && (corridorPeak >= 2.0 || stepBottleneckCongested >= 2)) {
          firstCongestionSec = Number((step * dt).toFixed(2));
        }
      }
      if (step >= warmupTick) {
        const curTopAvg = (top1 + top2 + top3) / 3;
        if (hasPrevSample) {
          const sustainedPeak = (prevSampleTopAvg + curTopAvg) * 0.5;
          if (sustainedPeak > peakDensity) {
            peakDensity = sustainedPeak;
            peakX = top1X;
            peakZ = top1Z;
          }
        } else {
          peakDensity = curTopAvg;
          peakX = top1X;
          peakZ = top1Z;
          hasPrevSample = true;
        }
        prevSampleTopAvg = curTopAvg;
        if (stepCrushCells > 0) {
          crushExposureSec += stepCrushCells * dt * 4;
        }
      }
      if (step === 64 || (step === 144 && maxTicks > 200)) {
        computeFlowFields(grid, fields, {
          enableBypassBranches,
          liveDensityGrid: simDensitySmooth,
          congestionAlpha,
          rerouteCostMultiplierMap: rerouteCostMap,
          exitFilter: grid.isCounterflow ? (ex) => ex >= midX : undefined,
        });
        if (counterFields) {
          computeFlowFields(grid, counterFields, {
            enableBypassBranches,
            liveDensityGrid: simDensitySmooth,
            congestionAlpha,
            rerouteCostMultiplierMap: rerouteCostMap,
            exitFilter: (ex) => ex < midX,
          });
        }
      }
    }

    let activeAgentsInTick = 0;
    for (let i = 0; i < macroCount; i++) {
      if (!simActive[i]) continue;
      activeAgentsInTick++;
      const px = simAx[i];
      const pz = simAz[i];
      const cx = Math.max(0, Math.min(cols - 1, px | 0));
      const cz = Math.max(0, Math.min(rows - 1, pz | 0));
      const cIdx = cz * cols + cx;

      const agentFields = grid.isCounterflow && simGroup[i] === 1 && counterFields ? counterFields : fields;
      const exitMatches =
        !grid.isCounterflow || (simGroup[i] === 0 ? cx >= midX : cx < midX);
      if (cells[cIdx] === CellType.EXIT && exitMatches) {
        exitedCount++;
        simActive[i] = 0;
        continue;
      }

      const rho = simDensitySmooth[cIdx];
      let fxDir = agentFields.dirX[0][cIdx];
      let fzDir = agentFields.dirZ[0][cIdx];

      if (enableBypassBranches && rho > (grid.isCounterflow ? 0.35 : 0.65)) {
        let bestB = 0;
        const b0x = fxDir;
        const b0z = fzDir;
        const curNear =
          simDensitySmooth[
            Math.max(0, Math.min(rows - 1, Math.round(pz + b0z * 3.0))) * cols +
              Math.max(0, Math.min(cols - 1, Math.round(px + b0x * 3.0)))
          ];
        const curFar =
          simDensitySmooth[
            Math.max(0, Math.min(rows - 1, Math.round(pz + b0z * 7.5))) * cols +
              Math.max(0, Math.min(cols - 1, Math.round(px + b0x * 7.5)))
          ];
        let bestAheadD = Math.max(rho, curNear, curFar);

        for (let b = 1; b <= 2; b++) {
          if (agentFields.dist[b][cIdx] >= 1e8) continue;
          const bvx = agentFields.dirX[b][cIdx];
          const bvz = agentFields.dirZ[b][cIdx];
          if (bvx * b0x + bvz * b0z < -0.35) continue;
          const dNear =
            simDensitySmooth[
              Math.max(0, Math.min(rows - 1, Math.round(pz + bvz * 3.0))) * cols +
                Math.max(0, Math.min(cols - 1, Math.round(px + bvx * 3.0)))
            ];
          const dFar =
            simDensitySmooth[
              Math.max(0, Math.min(rows - 1, Math.round(pz + bvz * 7.5))) * cols +
                Math.max(0, Math.min(cols - 1, Math.round(px + bvx * 7.5)))
            ];
          const aheadD = Math.max(dNear, dFar);
          if (aheadD + 0.15 < bestAheadD) {
            bestAheadD = aheadD;
            bestB = b;
          }
        }
        if (bestB > 0) {
          fxDir = agentFields.dirX[bestB][cIdx] || fxDir;
          fzDir = agentFields.dirZ[bestB][cIdx] || fzDir;
        }
      }

      const damp = rho <= 1.8 ? 1.0 : Math.max(0.2, 1.0 - (rho - 1.8) / 5.2);
      // Sudden panic / opposing counterflow pulse during active surge window
      const inCounterPulse =
        emergencyCounterflow && i % 5 === 0 && step >= warmupTick && step < warmupTick + 96;
      const driveX = inCounterPulse ? -fxDir : fxDir;
      const driveZ = inCounterPulse ? -fzDir : fzDir;
      const pushGain = emergencyCounterflow ? 22.5 : 18.5;

      let ax = (driveX * freeSpeedCells * damp - simVx[i]) * 3.5;
      let az = (driveZ * freeSpeedCells * damp - simVz[i]) * 3.5;

      for (let dz = -1; dz <= 1; dz++) {
        const nz = cz + dz;
        if (nz < 0 || nz >= rows) continue;
        for (let dx = -1; dx <= 1; dx++) {
          const nx = cx + dx;
          if (nx < 0 || nx >= cols) continue;
          let other = simCellHead[nz * cols + nx];
          while (other !== -1) {
            if (other !== i) {
              const rx = px - simAx[other];
              const rz = pz - simAz[other];
              const dSq = rx * rx + rz * rz;
              if (dSq < minSepSqScaled && dSq > 1e-6) {
                const dist = Math.sqrt(dSq);
                const ov = (minSepCellsScaled - dist) / minSepCellsScaled;
                ax += (rx / dist) * ov * pushGain;
                az += (rz / dist) * ov * pushGain;
              }
            }
            other = simNext[other];
          }
        }
      }

      let vx = simVx[i] + ax * dt;
      let vz = simVz[i] + az * dt;
      const sp = Math.hypot(vx, vz);
      const maxSp = freeSpeedCells * 1.15;
      if (sp > maxSp) {
        vx = (vx / sp) * maxSp;
        vz = (vz / sp) * maxSp;
      }

      let nx = px + vx * dt;
      let nz = pz + vz * dt;
      const ncx = Math.max(0, Math.min(cols - 1, nx | 0));
      const ncz = Math.max(0, Math.min(rows - 1, nz | 0));
      if (!isWalkableCell(cells[ncz * cols + ncx])) {
        if (isWalkableCell(cells[cz * cols + ncx])) {
          nz = pz;
          vz = 0;
        } else if (isWalkableCell(cells[ncz * cols + cx])) {
          nx = px;
          vx = 0;
        } else {
          nx = px;
          nz = pz;
          vx = -vx * 0.25;
          vz = -vz * 0.25;
        }
      }

      simAx[i] = nx;
      simAz[i] = nz;
      simVx[i] = vx;
      simVz[i] = vz;
    }

    if (dynamicWindow && step >= baseTicks) {
      const elapsed = (step + 1) * dt;
      const targetPostContact =
        firstCongestionSec !== null
          ? Math.min(maxHorizonSec, firstCongestionSec + 20.0)
          : Math.min(maxHorizonSec, horizonSec + 6.0);
      if (elapsed >= targetPostContact || (activeAgentsInTick === 0 && step >= baseTicks)) {
        break;
      }
    }
  }

  let trappedCount = 0;
  for (let i = 0; i < macroCount; i++) {
    if (!simActive[i]) continue;
    const cx = Math.max(0, Math.min(cols - 1, simAx[i] | 0));
    const cz = Math.max(0, Math.min(rows - 1, simAz[i] | 0));
    const cIdx = cz * cols + cx;
    const agentFields = grid.isCounterflow && simGroup[i] === 1 && counterFields ? counterFields : fields;
    if (agentFields.dist[0][cIdx] >= 1e8 || !isWalkableCell(cells[cIdx])) {
      trappedCount++;
    }
  }

  return {
    peakDensity: Number(peakDensity.toFixed(2)),
    crushExposureSec: Number(crushExposureSec.toFixed(1)),
    exitedCount,
    trappedCount,
    peakCell: { x: peakX, z: peakZ },
    firstCongestionSec,
    effectiveHorizonSec: Number((lastStepExecuted * dt).toFixed(1)),
  };
}

/**
 * Evaluates a baseline rollout plus multiple parameterized candidate assemblies against the exact same
 * deterministic seed, using an arrival-aware dynamic rollout window (>= 20s post-contact, capped at 45s)
 * and clear Nominal (<2.0) / Advisory (2.0..2.8, >=8%) / Full Safety (>=2.8, >=10%) gates.
 */
export function evaluateCounterfactualTournament(
  baseGrid: VenueGrid,
  candidates: BuiltAssemblyCandidate[],
  demandPeople: number,
  options: {
    horizonSec?: number;
    maxHorizonSec?: number;
    seed?: number;
    minPeakDropPct?: number;
    onProgress?: (info: RolloutProgressInfo) => void;
    shouldCancel?: () => boolean;
  } = {}
): CounterfactualTournamentResult {
  const t0 = performance.now();
  const baseHorizonSec = options.horizonSec ?? 22.0;
  const maxHorizonSec = Math.max(baseHorizonSec, options.maxHorizonSec ?? 45.0);
  const seedUsed = options.seed ?? 1337;
  const dt = 1 / 8;
  const baseTicks = Math.max(160, Math.round(baseHorizonSec / dt));
  const macroCount = Math.max(
    12,
    Math.min(MAX_MACRO_AGENTS, Math.round(Math.min(demandPeople, MAX_MACRO_AGENTS)))
  );

  const okPrep = prepareDeterministicAgents(baseGrid, macroCount, baseTicks, seedUsed);
  if (!okPrep) {
    return {
      baseline: { peakDensity: 0, crushExposureSec: 0, exitedCount: 0, trappedCount: 0 },
      best: null,
      evaluations: [],
      candidatesEvaluated: 0,
      rolloutHorizonSec: baseHorizonSec,
      seedUsed,
      rolloutMs: Number((performance.now() - t0).toFixed(2)),
      decisionMode: 'NOMINAL',
      minPeakDropThresholdPct: 0,
    };
  }

  // Run arrival-aware dynamic baseline rollout first (tracks firstCongestionSec + >=20s post-contact up to 45s)
  options.onProgress?.({
    phase: 'OPTIMIZE',
    candidateIndex: 0,
    candidateTotal: candidates.length,
    label: 'Simulating arrival-aware baseline',
    percent: 8,
  });
  const baseline = runSingleHeadlessRollout(baseGrid, demandPeople, {
    horizonSec: baseHorizonSec,
    maxHorizonSec,
    dynamicWindow: true,
    dt,
    enableBypassBranches: false,
    enableEntryMetering: false,
    rerouteCostMap: null,
    congestionAlpha: 0.9,
    seed: seedUsed,
  });

  const lockedHorizonSec = Math.min(
    maxHorizonSec,
    Math.max(baseHorizonSec, baseline.effectiveHorizonSec ?? baseHorizonSec)
  );

  const decisionMode: 'NOMINAL' | 'ADVISORY_SMOOTHING' | 'FULL_SAFETY' =
    baseline.peakDensity < 2.0
      ? 'NOMINAL'
      : baseline.peakDensity < 2.8
      ? 'ADVISORY_SMOOTHING'
      : 'FULL_SAFETY';

  const minPeakDropPct =
    options.minPeakDropPct ??
    (decisionMode === 'NOMINAL' ? 0 : decisionMode === 'ADVISORY_SMOOTHING' ? 8.0 : 10.0);

  const evaluations: CandidateEvaluation[] = [];
  let best: CandidateEvaluation | null = null;

  for (let cIdx = 0; cIdx < candidates.length; cIdx++) {
    if (options.shouldCancel?.()) break;
    const cand = candidates[cIdx];
    options.onProgress?.({
      phase: 'OPTIMIZE',
      candidateIndex: cIdx + 1,
      candidateTotal: candidates.length,
      label: cand.config.name,
      percent: Math.min(96, Math.round(12 + ((cIdx + 1) / Math.max(1, candidates.length)) * 84)),
    });
    if (!isConnectivityPreservedLocal(cand.grid)) {
      evaluations.push({
        candidate: cand,
        metrics: { peakDensity: baseline.peakDensity, crushExposureSec: baseline.crushExposureSec, exitedCount: 0, trappedCount: macroCount },
        peakDropPct: 0,
        crushDropPct: 0,
        compositeScore: -999,
        passed: false,
        rejectionReason: 'Rejected — broke BFS exit connectivity.',
      });
      continue;
    }

    const candRerouteMap = buildRerouteCostMultiplierMap(
      cand.grid,
      cand.rerouteZone.x,
      cand.rerouteZone.z,
      cand.rerouteZone.vx,
      cand.rerouteZone.vz,
      cand.rerouteZone.multiplier
    );

    const metrics = runSingleHeadlessRollout(cand.grid, demandPeople, {
      horizonSec: lockedHorizonSec,
      maxHorizonSec: lockedHorizonSec,
      dynamicWindow: false,
      dt,
      enableBypassBranches: true,
      enableEntryMetering: cand.config.includeMeteringChicanes,
      rerouteCostMap: candRerouteMap,
      congestionAlpha: Math.min(4.2, Math.max(2.4, cand.rerouteZone.multiplier * 0.8)),
      seed: seedUsed,
    });

    const peakDropPct =
      baseline.peakDensity > 0.1
        ? ((baseline.peakDensity - metrics.peakDensity) / baseline.peakDensity) * 100
        : 0;
    const crushDropPct =
      baseline.crushExposureSec > 0.2
        ? ((baseline.crushExposureSec - metrics.crushExposureSec) / baseline.crushExposureSec) * 100
        : peakDropPct > 0
          ? peakDropPct
          : 0;

    const noTrapped = metrics.trappedCount === 0;
    const minExitFraction = cand.config.includeMeteringChicanes ? 0.62 : 0.72;
    const exitFlowOk =
      baseline.exitedCount < 20
        ? metrics.exitedCount >= Math.min(baseline.exitedCount, 2)
        : metrics.exitedCount >= Math.floor(baseline.exitedCount * minExitFraction);
    const noDownstreamSpike = metrics.peakDensity <= baseline.peakDensity + 0.05;
    const passed =
      decisionMode !== 'NOMINAL' &&
      noTrapped &&
      exitFlowOk &&
      noDownstreamSpike &&
      peakDropPct >= minPeakDropPct;

    let rejectionReason = '';
    if (decisionMode === 'NOMINAL') {
      rejectionReason = `Flow Nominal (${baseline.peakDensity.toFixed(1)} ppl/m² < 2.0) — 0 hardware needed.`;
    } else if (!noTrapped) {
      rejectionReason = `Rejected — trapped ${metrics.trappedCount} agents behind barrier.`;
    } else if (!noDownstreamSpike || peakDropPct < 0) {
      rejectionReason = `Rejected — shifted crush downstream (${baseline.peakDensity.toFixed(1)} → ${metrics.peakDensity.toFixed(1)} ppl/m²).`;
    } else if (!exitFlowOk) {
      rejectionReason = `Rejected — reduced throughput (${metrics.exitedCount} exits vs ${baseline.exitedCount} baseline).`;
    } else if (peakDropPct < minPeakDropPct) {
      rejectionReason = `Rejected — relief +${Math.max(0, peakDropPct).toFixed(1)}% (< ${minPeakDropPct.toFixed(0)}% threshold): ${baseline.peakDensity.toFixed(1)} → ${metrics.peakDensity.toFixed(1)} ppl/m².`;
    } else {
      rejectionReason = `Selected — ${baseline.peakDensity.toFixed(1)} → ${metrics.peakDensity.toFixed(1)} ppl/m² (-${peakDropPct.toFixed(0)}%).`;
    }

    const compositeScore = 0.65 * peakDropPct + 0.35 * crushDropPct;

    const ev: CandidateEvaluation = {
      candidate: cand,
      metrics,
      peakDropPct: Number(peakDropPct.toFixed(1)),
      crushDropPct: Number(crushDropPct.toFixed(1)),
      compositeScore,
      passed,
      rejectionReason,
    };
    evaluations.push(ev);

    if (passed && (!best || ev.compositeScore > best.compositeScore)) {
      best = ev;
    }
  }

  return {
    baseline,
    best,
    evaluations,
    candidatesEvaluated: evaluations.length,
    rolloutHorizonSec: lockedHorizonSec,
    seedUsed,
    rolloutMs: Number((performance.now() - t0).toFixed(2)),
    decisionMode,
    minPeakDropThresholdPct: minPeakDropPct,
  };
}

/**
 * Runs a fast 5-6 iteration deterministic binary search using the pure SoA headless simulator
 * to compute:
 * - Comfortable Capacity (LOS C/D): max crowd keeping Peak Density <= 2.5 ppl/m²
 * - Maximum Safe Threshold (LOS E Ceiling / Gate-Hold Redline): max crowd keeping Peak Density < 3.5 ppl/m²
 */
export function computeSafeCapacityThreshold(
  grid: VenueGrid,
  targetDemand: number,
  options: {
    horizonSec?: number;
    seed?: number;
    enableBypassBranches?: boolean;
    enableEntryMetering?: boolean;
    rerouteCostMap?: Float32Array | null;
    congestionAlpha?: number;
  } = {}
): SafeCapacityResult {
  const t0 = performance.now();
  const horizonSec = options.horizonSec ?? 22.0;
  const seed = options.seed ?? 1337;
  const dt = 1 / 8;
  const minCap = Math.min(80, Math.max(30, Math.round(targetDemand)));
  const maxCap = Math.max(minCap, Math.round(targetDemand));

  const evalAt = (count: number) =>
    runSingleHeadlessRollout(grid, count, {
      horizonSec,
      dt,
      seed,
      enableBypassBranches: options.enableBypassBranches ?? false,
      enableEntryMetering: options.enableEntryMetering ?? false,
      rerouteCostMap: options.rerouteCostMap ?? null,
      congestionAlpha: options.congestionAlpha ?? (options.enableBypassBranches ? 2.8 : 0.9),
    });

  // 1) Binary search for Maximum Safe Threshold (< 3.5 ppl/m²) — 6 iterations
  let loSafe = minCap;
  let hiSafe = maxCap;
  let bestSafe = minCap;
  let bestSafePeak = 0;

  const topEval = evalAt(maxCap);
  if (topEval.peakDensity < 3.5) {
    bestSafe = maxCap;
    bestSafePeak = topEval.peakDensity;
  } else {
    for (let iter = 0; iter < 6 && loSafe <= hiSafe; iter++) {
      const mid = Math.round((loSafe + hiSafe) * 0.5);
      const m = evalAt(mid);
      if (m.peakDensity < 3.5) {
        bestSafe = mid;
        bestSafePeak = m.peakDensity;
        loSafe = mid + 1;
      } else {
        hiSafe = mid - 1;
      }
    }
    if (bestSafePeak === 0) {
      bestSafePeak = evalAt(bestSafe).peakDensity;
    }
  }

  // 2) Binary search for Comfortable Capacity (<= 2.5 ppl/m²) — 5 iterations
  let loComf = minCap;
  let hiComf = Math.max(minCap, bestSafe);
  let bestComf = minCap;
  let bestComfPeak = 0;

  if (bestSafe === maxCap && topEval.peakDensity <= 2.5) {
    bestComf = maxCap;
    bestComfPeak = topEval.peakDensity;
  } else {
    for (let iter = 0; iter < 5 && loComf <= hiComf; iter++) {
      const mid = Math.round((loComf + hiComf) * 0.5);
      const m = evalAt(mid);
      if (m.peakDensity <= 2.5) {
        bestComf = mid;
        bestComfPeak = m.peakDensity;
        loComf = mid + 1;
      } else {
        hiComf = mid - 1;
      }
    }
    if (bestComfPeak === 0) {
      bestComfPeak = evalAt(bestComf).peakDensity;
    }
  }

  return {
    comfortableCapacity: bestComf,
    maxSafeThreshold: bestSafe,
    targetDemand: maxCap,
    comfortablePeakPplM2: Number(bestComfPeak.toFixed(2)),
    maxSafePeakPplM2: Number(bestSafePeak.toFixed(2)),
    exceedsSafeThreshold: maxCap > bestSafe,
    evalMs: Number((performance.now() - t0).toFixed(2)),
  };
}
