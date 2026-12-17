import { VENUE_PRESETS } from '../src/presets/venues';
import { CellType, VenueGrid } from '../src/types';
import {
  isConnectivityPreserved,
  runAdaptiveOptimizer,
  stripBarricades,
} from '../src/engine/optimizer';

function clonePresetGrid(presetId: string): VenueGrid {
  const preset = VENUE_PRESETS.find((p) => p.id === presetId);
  if (!preset) {
    throw new Error(`Missing preset ${presetId}`);
  }
  return {
    ...preset,
    cells: new Uint8Array(preset.cells),
  };
}

function countBarricades(grid: VenueGrid): number {
  let count = 0;
  for (let i = 0; i < grid.cells.length; i++) {
    if (grid.cells[i] === CellType.BARRICADE) count++;
  }
  return count;
}

let failed = false;
console.log('=== CrowdFlow Counterfactual Optimizer Regression Verification ===');

// Test 1: Empty / Low-density nominal scenario (30 agents) -> 0 barriers (Flow Nominal)
{
  const grid = clonePresetGrid('central-pinch');
  const n = grid.cols * grid.rows;
  const density = new Float32Array(n);
  const speed = new Float32Array(n);
  density[25 * grid.cols + 20] = 0.9;
  speed.fill(1.3);

  const res = runAdaptiveOptimizer(grid, density, speed, 30, 0.9, 180, 180, {
    targetPeople: 30,
  });

  const barCount = countBarricades(res.gridWithBarricades);
  const pass =
    res.nominalFlow === true &&
    res.activeTier === 0 &&
    barCount === 0 &&
    (res.barrierCount ?? 0) === 0 &&
    res.diagnosisSummary.includes('Flow Nominal');

  if (!pass) failed = true;
  console.log(
    `${pass ? 'PASS' : 'FAIL'} | low-density-30        | tier=${res.activeTier} | nominal=${res.nominalFlow} | barricades=${barCount} | "${res.diagnosisSummary}"`
  );

  // Predictive rollout on low-density 30 agents -> baseline stays < 2.0 ppl/m² -> 0 barriers
  const resPred30 = runAdaptiveOptimizer(stripBarricades(grid), density, speed, 30, 0.9, 180, 180, {
    predictiveSurge: true,
    counterfactualFromStart: true,
    targetPeople: 30,
    seed: 1337,
  });
  const barPred30 = countBarricades(resPred30.gridWithBarricades);
  const passPred = resPred30.activeTier === 0 && barPred30 === 0;
  if (!passPred) failed = true;
  console.log(
    `${passPred ? 'PASS' : 'FAIL'} | predictive-low-30     | tier=${resPred30.activeTier} | basePeak=${resPred30.baselinePeakPplM2 ?? 'n/a'} | barricades=${barPred30}`
  );
}

// Test 2: High-density 2,100-agent surge on Grand Terminal Concourse (central-pinch)
{
  const grid = clonePresetGrid('central-pinch');
  const n = grid.cols * grid.rows;
  const density = new Float32Array(n);
  const speed = new Float32Array(n);
  for (let z = 23; z <= 28; z++) {
    for (let x = 28; x <= 38; x++) {
      density[z * grid.cols + x] = 5.4;
      speed[z * grid.cols + x] = 0.35;
    }
  }

  const res = runAdaptiveOptimizer(grid, density, speed, 2100, 5.4, 2100, 520, {
    counterfactualFromStart: true,
    predictiveSurge: true,
    targetPeople: 2100,
    budgetTier: 'high_capex',
    seed: 1337,
  });

  const barCells = countBarricades(res.gridWithBarricades);
  const bfsOk = isConnectivityPreserved(res.gridWithBarricades);
  const deltaPct = res.verifiedDeltaPct ?? 0;
  const multiElement = (res.barrierCount ?? 0) >= 2 && (res.gantryCount ?? 0) >= 1;
  const pass =
    res.activeTier >= 2 &&
    res.interventionMode === 'PHYSICAL' &&
    barCells >= 4 &&
    multiElement &&
    deltaPct >= 20.0 &&
    bfsOk;

  if (!pass) failed = true;
  console.log(
    `${pass ? 'PASS' : 'FAIL'} | surge-2100-central    | tier=${res.activeTier} | assembly="${res.assemblyName}" | barriers=${res.barrierCount} (${barCells} cells) | gantries=${res.gantryCount} | peak=${res.baselinePeakPplM2}->${res.verifiedPeakPplM2} ppl/m² (Δ -${deltaPct.toFixed(1)}%, crush Δ -${res.crushExposureDeltaPct?.toFixed(1)}%) | bfs=${bfsOk} | ${res.rolloutMs}ms`
  );

  // Verify low_cost budget enforces <= 4.5 ppl/m² safety gate warning at > 4.5 ppl/m² throat
  const resLow = runAdaptiveOptimizer(clonePresetGrid('central-pinch'), density, speed, 2100, 5.4, 2100, 520, {
    counterfactualFromStart: true,
    predictiveSurge: true,
    targetPeople: 2100,
    budgetTier: 'low_cost',
    seed: 1337,
  });
  const lowSafePass = (resLow.safetyWarnings?.length ?? 0) >= 1 && (resLow.placedHardwareCounts?.anti_crush_stage ?? 0) === 0;
  if (!lowSafePass) failed = true;
  console.log(
    `${lowSafePass ? 'PASS' : 'FAIL'} | low-cost-load-gate    | warnings=${resLow.safetyWarnings?.length ?? 0} | antiCrush=${resLow.placedHardwareCounts?.anti_crush_stage ?? 0}`
  );
}

// Test 3: Live congested t > 0 deployment -> safe BEACON_FALLBACK staging + immediate reroute cost multiplier
{
  const grid = clonePresetGrid('central-pinch');
  const n = grid.cols * grid.rows;
  const density = new Float32Array(n);
  const speed = new Float32Array(n);
  for (let z = 18; z <= 32; z++) {
    for (let x = 10; x <= 36; x++) {
      density[z * grid.cols + x] = 4.8;
      speed[z * grid.cols + x] = 0.4;
    }
  }

  const res = runAdaptiveOptimizer(grid, density, speed, 1800, 4.8, 1800, 520, {
    counterfactualFromStart: false,
    targetPeople: 1800,
    budgetTier: 'high_capex',
    seed: 1337,
  });

  const liveBarCells = countBarricades(res.gridWithBarricades);
  const stagedBarCells = res.stagedPhysicalGrid ? countBarricades(res.stagedPhysicalGrid) : 0;
  const hasStagedDecals = res.directives.some((d) => d.type === 'STAGED_BAFFLE');
  const hasGantries = res.directives.some((d) => d.type === 'BYPASS_GANTRY');
  const pass =
    res.activeTier >= 2 &&
    res.interventionMode === 'BEACON_FALLBACK' &&
    liveBarCells === 0 &&
    stagedBarCells >= 4 &&
    hasStagedDecals &&
    hasGantries &&
    res.rerouteCostMultiplier >= 2.5;

  if (!pass) failed = true;
  console.log(
    `${pass ? 'PASS' : 'FAIL'} | live-staged-reroute   | mode=${res.interventionMode} | liveBars=${liveBarCells} | stagedBars=${stagedBarCells} | reroute=${res.rerouteCostMultiplier.toFixed(1)}x | delta=-${(res.verifiedDeltaPct ?? 0).toFixed(1)}%`
  );
}

if (failed) {
  console.error('Optimizer counterfactual regression verification FAILED.');
  process.exit(1);
}

console.log('All optimizer telemetry gate & counterfactual rollout checks passed.');
