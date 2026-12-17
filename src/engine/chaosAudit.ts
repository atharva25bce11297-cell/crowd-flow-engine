import {
  CellType,
  ChaosAuditReport,
  ChaosScenarioId,
  ChaosScenarioResult,
  VenueGrid,
} from '../types';
import { buildRerouteCostMultiplierMap } from './flowField';
import { RolloutProgressInfo, runSingleHeadlessRollout } from './headlessRollout';

function cloneGridWithCells(grid: VenueGrid, cellsCopy?: Uint8Array): VenueGrid {
  return {
    ...grid,
    cells: cellsCopy ?? new Uint8Array(grid.cells),
    exteriorMask: grid.exteriorMask ? new Uint8Array(grid.exteriorMask) : undefined,
  };
}

/**
 * Finds 8-connected EXIT clusters and returns a grid simulating a blocked primary gate
 * (sealing the largest/central exit cluster when >= 2 clusters exist, or half of a lone gate leaf).
 */
function buildBlockedPrimaryExitGrid(grid: VenueGrid): {
  blockedGrid: VenueGrid;
  note: string;
} {
  const { cols, rows, cells } = grid;
  const visited = new Uint8Array(cols * rows);
  const clusters: Array<{ cells: number[]; score: number }> = [];
  const midX = cols * 0.5;
  const midZ = rows * 0.5;

  for (let z = 0; z < rows; z++) {
    for (let x = 0; x < cols; x++) {
      const idx = z * cols + x;
      if (cells[idx] !== CellType.EXIT || visited[idx]) continue;
      const queue = [idx];
      visited[idx] = 1;
      const group: number[] = [];
      let sumX = 0;
      let sumZ = 0;

      for (let q = 0; q < queue.length; q++) {
        const cur = queue[q];
        group.push(cur);
        const cx = cur % cols;
        const cz = (cur / cols) | 0;
        sumX += cx;
        sumZ += cz;
        for (let dz = -1; dz <= 1; dz++) {
          for (let dx = -1; dx <= 1; dx++) {
            const nx = cx + dx;
            const nz = cz + dz;
            if (nx < 0 || nx >= cols || nz < 0 || nz >= rows) continue;
            const nIdx = nz * cols + nx;
            if (!visited[nIdx] && cells[nIdx] === CellType.EXIT) {
              visited[nIdx] = 1;
              queue.push(nIdx);
            }
          }
        }
      }

      const cx = sumX / Math.max(1, group.length);
      const cz = sumZ / Math.max(1, group.length);
      const centerDist = Math.hypot(cx - midX, cz - midZ);
      // Prefer central wide gates as the "primary" exit
      const score = group.length * 100 - centerDist;
      clusters.push({ cells: group, score });
    }
  }

  const nextCells = new Uint8Array(cells);
  if (clusters.length >= 2) {
    clusters.sort((a, b) => b.score - a.score);
    const primary = clusters[0];
    for (const cIdx of primary.cells) {
      nextCells[cIdx] = CellType.BARRICADE;
    }
    return {
      blockedGrid: cloneGridWithCells(grid, nextCells),
      note: `Primary exit gate sealed (${clusters.length - 1} relief exit cluster${clusters.length > 2 ? 's' : ''} active)`,
    };
  }

  if (clusters.length === 1 && clusters[0].cells.length >= 2) {
    const sorted = [...clusters[0].cells].sort((a, b) => a - b);
    const half = Math.max(1, Math.floor(sorted.length * 0.5));
    for (let i = 0; i < half; i++) {
      nextCells[sorted[i]] = CellType.BARRICADE;
    }
    return {
      blockedGrid: cloneGridWithCells(grid, nextCells),
      note: 'Single exit leaf 50% jammed mid-surge',
    };
  }

  return {
    blockedGrid: cloneGridWithCells(grid, nextCells),
    note: 'Single-cell exit retained (minimum egress geometry)',
  };
}

function scoreScenario(
  peakDensity: number,
  crushExposureSec: number,
  trappedCount: number
): { score: number; status: 'PASS' | 'WARN' | 'FAIL' } {
  let raw = 100;
  if (peakDensity > 2.2) {
    raw -= (peakDensity - 2.2) * 13.5;
  }
  if (peakDensity >= 4.0) {
    raw -= 10;
  }
  raw -= Math.min(18, crushExposureSec * 1.2);
  raw -= Math.min(28, trappedCount * 2.5);

  const score = Math.max(0, Math.min(100, Math.round(raw)));
  const status: 'PASS' | 'WARN' | 'FAIL' =
    peakDensity >= 4.0 || trappedCount >= 5
      ? 'FAIL'
      : peakDensity >= 2.8 || crushExposureSec >= 4.0 || trappedCount > 0
      ? 'WARN'
      : 'PASS';
  return { score, status };
}

function recommendationForWeakest(
  weakest: ChaosScenarioResult
): string | null {
  if (weakest.status === 'PASS') return null;
  const peak = weakest.peakDensityPplM2.toFixed(1);
  if (weakest.id === 'blocked_primary_exit') {
    return `Primary exit restriction pushes density to ${peak} ppl/m². Add upstream V-splitters + Overhead Truss signs routing crowd to secondary relief exits.`;
  }
  if (weakest.id === 'approach_backlog') {
    return `A 1.35x outer surge backlog spikes corridors to ${peak} ppl/m². Deploy +2 to 4 × 2.0m Steel Barricades for an upstream metering chicane or enforce Gate-Hold.`;
  }
  if (weakest.id === 'emergency_counterflow') {
    return `Sudden panic counterflow drives shear to ${peak} ppl/m². Deploy a centerline 2.0m Steel Barricade divider and +2 Human Marshals at the throat.`;
  }
  return `Nominal surge already reaches ${peak} ppl/m². Upgrade to High-Capex (5 kN/m Stage Barriers) or hold entry turnstiles at the Safe Capacity Ceiling.`;
}

export function runFourScenarioChaosAudit(
  activeGrid: VenueGrid,
  options: {
    targetDemand: number;
    activeTier: 0 | 1 | 2 | 3;
    rerouteZone?: { x: number; z: number; vx: number; vz: number; multiplier: number } | null;
    seed?: number;
    onProgress?: (progress: RolloutProgressInfo) => void;
    shouldCancel?: () => boolean;
  }
): ChaosAuditReport {
  const t0 = performance.now();
  const seed = options.seed ?? 1337;
  const baseDemand = Math.max(80, Math.round(options.targetDemand));
  const enableBypass = options.activeTier >= 2;
  const enableMetering = options.activeTier >= 3;

  const rerouteMap = options.rerouteZone
    ? buildRerouteCostMultiplierMap(
        activeGrid,
        options.rerouteZone.x,
        options.rerouteZone.z,
        options.rerouteZone.vx,
        options.rerouteZone.vz,
        options.rerouteZone.multiplier
      )
    : null;

  const { blockedGrid, note: blockedNote } = buildBlockedPrimaryExitGrid(activeGrid);
  const blockedRerouteMap = options.rerouteZone
    ? buildRerouteCostMultiplierMap(
        blockedGrid,
        options.rerouteZone.x,
        options.rerouteZone.z,
        options.rerouteZone.vx,
        options.rerouteZone.vz,
        options.rerouteZone.multiplier
      )
    : null;

  const scenariosSpec: Array<{
    id: ChaosScenarioId;
    title: string;
    shockSummary: string;
    weight: number;
    run: () => ReturnType<typeof runSingleHeadlessRollout>;
  }> = [
    {
      id: 'normal_surge',
      title: '1. Full Surge Baseline',
      shockSummary: `${baseDemand.toLocaleString()} configured peak surge through active layout`,
      weight: 0.25,
      run: () =>
        runSingleHeadlessRollout(activeGrid, baseDemand, {
          horizonSec: 22.0,
          maxHorizonSec: 45.0,
          dynamicWindow: true,
          enableBypassBranches: enableBypass,
          enableEntryMetering: enableMetering,
          rerouteCostMap: rerouteMap,
          seed,
        }),
    },
    {
      id: 'blocked_primary_exit',
      title: '2. Blocked Primary Exit',
      shockSummary: blockedNote,
      weight: 0.30,
      run: () =>
        runSingleHeadlessRollout(blockedGrid, baseDemand, {
          horizonSec: 22.0,
          maxHorizonSec: 45.0,
          dynamicWindow: true,
          enableBypassBranches: true,
          enableEntryMetering: enableMetering,
          rerouteCostMap: blockedRerouteMap,
          seed: seed + 17,
        }),
    },
    {
      id: 'approach_backlog',
      title: '3. 1.35× Approach Backlog',
      shockSummary: `Concentrated ${Math.round(baseDemand * 1.35).toLocaleString()} arrival wave hitting outer approaches`,
      weight: 0.25,
      run: () =>
        runSingleHeadlessRollout(activeGrid, Math.round(baseDemand * 1.35), {
          horizonSec: 24.0,
          maxHorizonSec: 45.0,
          dynamicWindow: true,
          enableBypassBranches: enableBypass,
          enableEntryMetering: enableMetering,
          rerouteCostMap: rerouteMap,
          seed: seed + 31,
        }),
    },
    {
      id: 'emergency_counterflow',
      title: '4. Emergency Counterflow Pulse',
      shockSummary: 'Sudden panic speed surge (1.25×) with opposing crowd shockwave',
      weight: 0.20,
      run: () =>
        runSingleHeadlessRollout(activeGrid, Math.round(baseDemand * 1.1), {
          horizonSec: 22.0,
          maxHorizonSec: 45.0,
          dynamicWindow: true,
          enableBypassBranches: enableBypass,
          enableEntryMetering: enableMetering,
          rerouteCostMap: rerouteMap,
          emergencyCounterflow: true,
          seed: seed + 47,
        }),
    },
  ];

  const results: ChaosScenarioResult[] = [];
  let weightedSum = 0;

  for (let i = 0; i < scenariosSpec.length; i++) {
    if (options.shouldCancel?.()) break;
    const spec = scenariosSpec[i];
    options.onProgress?.({
      phase: 'CHAOS_AUDIT',
      candidateIndex: i + 1,
      candidateTotal: scenariosSpec.length,
      label: `Testing shock ${i + 1}/4: ${spec.title.replace(/^\d+\.\s*/, '')}...`,
      percent: Math.round(((i + 0.35) / scenariosSpec.length) * 100),
    });

    const metrics = spec.run();
    const { score, status } = scoreScenario(
      metrics.peakDensity,
      metrics.crushExposureSec,
      metrics.trappedCount
    );
    weightedSum += score * spec.weight;
    results.push({
      id: spec.id,
      title: spec.title,
      shockSummary: spec.shockSummary,
      peakDensityPplM2: metrics.peakDensity,
      crushExposureSec: metrics.crushExposureSec,
      trappedCount: metrics.trappedCount,
      exitedCount: metrics.exitedCount,
      status,
      score,
    });
  }

  const resilienceScore = Math.max(0, Math.min(100, Math.round(weightedSum)));
  const grade: ChaosAuditReport['grade'] =
    resilienceScore >= 85
      ? 'A'
      : resilienceScore >= 70
      ? 'B'
      : resilienceScore >= 55
      ? 'C'
      : resilienceScore >= 40
      ? 'D'
      : 'F';

  const sortedByWeakness = [...results].sort((a, b) =>
    a.score !== b.score ? a.score - b.score : b.peakDensityPplM2 - a.peakDensityPplM2
  );
  const weakest = sortedByWeakness[0] ?? {
    id: 'normal_surge' as const,
    title: '1. Full Surge Baseline',
    shockSummary: '',
    peakDensityPplM2: 0,
    crushExposureSec: 0,
    trappedCount: 0,
    exitedCount: 0,
    status: 'PASS' as const,
    score: 100,
  };

  const passCount = results.filter((r) => r.status === 'PASS').length;
  const summary =
    passCount === 4
      ? `Venue Resilience ${resilienceScore}/100 (Grade ${grade}) — Passed all 4 failure shocks with zero crush.`
      : `Venue Resilience ${resilienceScore}/100 (Grade ${grade}) — ${passCount}/4 shocks clear; weakest under ${weakest.title.replace(/^\d+\.\s*/, '')} (${weakest.peakDensityPplM2.toFixed(1)} ppl/m²).`;

  return {
    resilienceScore,
    grade,
    weakestScenarioId: weakest.id,
    weakestScenarioTitle: weakest.title,
    summary,
    recommendation: recommendationForWeakest(weakest),
    evaluatedMs: Number((performance.now() - t0).toFixed(1)),
    scenarios: results,
  };
}
