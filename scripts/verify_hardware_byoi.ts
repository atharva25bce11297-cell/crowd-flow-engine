import { HARDWARE_CATALOG } from '../src/constants/hardwareCatalog';
import {
  getAllRegisteredVendorUrls,
  getVendorLinksForHardware,
  validateVendorUrl,
} from '../src/constants/vendorCatalog';
import { buildGroundCrewDeploymentPlan } from '../src/engine/deploymentPlan';
import { computeSafeCapacityThreshold } from '../src/engine/headlessRollout';
import {
  computeHardwareUpgradeDelta,
  isConnectivityPreserved,
  runAdaptiveOptimizer,
  stripBarricades,
} from '../src/engine/optimizer';
import { VENUE_PRESETS } from '../src/presets/venues';
import { HardwareId, VenueGrid } from '../src/types';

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

function buildHotspotMaps(grid: VenueGrid, peak = 5.2): { density: Float32Array; speed: Float32Array } {
  const n = grid.cols * grid.rows;
  const density = new Float32Array(n);
  const speed = new Float32Array(n);
  speed.fill(1.2);
  for (let z = Math.floor(grid.rows * 0.42); z <= Math.ceil(grid.rows * 0.56); z++) {
    for (let x = Math.floor(grid.cols * 0.45); x <= Math.ceil(grid.cols * 0.63); x++) {
      density[z * grid.cols + x] = peak;
      speed[z * grid.cols + x] = 0.35;
    }
  }
  return { density, speed };
}

let failed = false;
console.log('=== CrowdFlow Hardware, BYOI, Safe Capacity & Procurement Verification ===');

// Check 1: Structural Safety Load Gate (only stanchions + cones in >= 3.5 ppl/m² surge)
{
  const grid = clonePresetGrid('central-pinch');
  const { density, speed } = buildHotspotMaps(grid, 4.9);

  const res = runAdaptiveOptimizer(grid, density, speed, 2100, 4.9, 2100, 520, {
    counterfactualFromStart: true,
    predictiveSurge: true,
    targetPeople: 2100,
    optimizerMode: 'byoi',
    availableInventory: {
      stanchion_belt: 20,
      cones_tape: 20,
      steel_barricade: 0,
      water_barrier: 0,
      tables_planters: 0,
      directional_marshal: 4,
    },
    seed: 1337,
  });

  // Ensure ZERO stanchion_belt or cones_tape placed in high-density zones (>= 2.5 ppl/m²)
  let illegalPlacementCount = 0;
  for (const d of res.directives) {
    if (d.hardwareId === 'stanchion_belt' || d.hardwareId === 'cones_tape') {
      const idx = Math.round(d.gridZ) * grid.cols + Math.round(d.gridX);
      const cellD = d.zonePeakDensity ?? density[idx] ?? 0;
      if (cellD >= 2.5) {
        illegalPlacementCount++;
      }
    }
  }

  // Also ensure zero rigid hardware was fabricated beyond inventory
  const placedStanchions = res.directives
    .filter((d) => d.hardwareId === 'stanchion_belt')
    .reduce((acc, d) => acc + (d.unitCount ?? 1), 0);
  const placedSteel = res.directives
    .filter((d) => d.hardwareId === 'steel_barricade')
    .reduce((acc, d) => acc + (d.unitCount ?? 1), 0);

  const pass =
    illegalPlacementCount === 0 &&
    placedSteel === 0 &&
    placedStanchions <= 20 &&
    isConnectivityPreserved(res.gridWithBarricades);

  if (!pass) failed = true;
  console.log(
    `${pass ? 'PASS' : 'FAIL'} | safety-load-gate    | illegal>=2.5=${illegalPlacementCount} | stanchions=${placedStanchions} | steel=${placedSteel} | warnings=${res.safetyWarnings?.length ?? 0}`
  );
}

// Check 2: BYOI Inventory Conservation
{
  const grid = clonePresetGrid('central-pinch');
  const { density, speed } = buildHotspotMaps(grid, 5.1);
  const limitInv: Partial<Record<HardwareId, number>> = {
    steel_barricade: 2,
    water_barrier: 0,
    stanchion_belt: 1,
    cones_tape: 0,
    tables_planters: 0,
    directional_marshal: 2,
  };

  const res = runAdaptiveOptimizer(grid, density, speed, 1500, 5.1, 1500, 520, {
    counterfactualFromStart: true,
    predictiveSurge: true,
    targetPeople: 1500,
    optimizerMode: 'byoi',
    availableInventory: limitInv,
    seed: 1337,
  });

  const used: Partial<Record<HardwareId, number>> = {};
  for (const d of res.directives) {
    const hw = d.hardwareId;
    if (!hw) continue;
    used[hw] = (used[hw] ?? 0) + (d.unitCount ?? 1);
  }
  // Check BOM quantities against inventory too
  let overLimit = false;
  for (const [k, v] of Object.entries(used)) {
    const cap = limitInv[k as HardwareId] ?? 0;
    if ((v ?? 0) > cap) overLimit = true;
  }
  for (const line of res.hardwareBom ?? []) {
    const cap = limitInv[line.hardwareId] ?? 0;
    if (line.quantity > cap) overLimit = true;
  }

  const pass = !overLimit && isConnectivityPreserved(res.gridWithBarricades);
  if (!pass) failed = true;
  console.log(
    `${pass ? 'PASS' : 'FAIL'} | byoi-conservation   | steel=${used.steel_barricade ?? 0}/2 | marshals=${used.directional_marshal ?? 0}/2 | stanchion=${used.stanchion_belt ?? 0}/1 | overLimit=${overLimit}`
  );
}

// Check 3: Safe Capacity Threshold (0 gear) & Steel Barricade Upgrade Delta on central-pinch @ 2,100
{
  const grid = stripBarricades(clonePresetGrid('central-pinch'));
  const { density, speed } = buildHotspotMaps(grid, 5.4);

  const safeBaseline = computeSafeCapacityThreshold(grid, 2100, {
    seed: 1337,
    horizonSec: 22.0,
    enableBypassBranches: false,
    enableEntryMetering: false,
  });

  const upgrade = computeHardwareUpgradeDelta(
    grid,
    density,
    speed,
    2100,
    safeBaseline.maxSafeThreshold,
    {
      steel_barricade: 0,
      water_barrier: 0,
      stanchion_belt: 0,
      cones_tape: 0,
      tables_planters: 0,
      directional_marshal: 0,
    },
    1337
  );

  const pass =
    safeBaseline.maxSafeThreshold > 200 &&
    safeBaseline.maxSafeThreshold < 2100 &&
    safeBaseline.comfortableCapacity <= safeBaseline.maxSafeThreshold &&
    upgrade !== null &&
    upgrade.projectedSafeThreshold > safeBaseline.maxSafeThreshold;

  if (!pass) failed = true;
  console.log(
    `${pass ? 'PASS' : 'FAIL'} | safe-cap-&-upgrade  | zeroGearSafe=${safeBaseline.maxSafeThreshold} | comfort=${safeBaseline.comfortableCapacity} | upgradedSafe=${upgrade?.projectedSafeThreshold ?? 'null'} (+${upgrade?.additionalUnits ?? 0} ${upgrade?.hardwareId ?? 'none'})`
  );
}

// Check 4: Strictly Allowlisted Regional Vendor URLs (100% INR & USD coverage)
{
  const allEntries = getAllRegisteredVendorUrls();
  const hardwareIds = Object.keys(HARDWARE_CATALOG) as HardwareId[];
  let checkedCount = 0;
  let invalidUrls: string[] = [];

  for (const entry of allEntries) {
    checkedCount++;
    if (!validateVendorUrl(entry.url)) invalidUrls.push(entry.url);
  }
  for (const cur of ['INR', 'USD'] as const) {
    for (const hw of hardwareIds) {
      const links = getVendorLinksForHardware(hw, cur);
      for (const link of links) {
        checkedCount++;
        if (!validateVendorUrl(link.url)) invalidUrls.push(link.url);
      }
    }
  }
  // Adversarial allowlist reject tests
  const rejectedBad =
    !validateVendorUrl('https://evil-phish.example.com/steel-barrier') &&
    !validateVendorUrl('http://amazon.in/unencrypted') &&
    !validateVendorUrl('javascript:alert(1)');

  const pass = allEntries.length > 0 && invalidUrls.length === 0 && rejectedBad;
  if (!pass) failed = true;
  console.log(
    `${pass ? 'PASS' : 'FAIL'} | vendor-allowlist    | checked=${checkedCount} | invalid=${invalidUrls.length} | rejectedAdversarial=${rejectedBad}`
  );
}

// Check 5: Ground Crew Plan Integrity (Anchor Datum, non-NaN distances, callouts & 6 phases)
{
  const grid = clonePresetGrid('central-pinch');
  const { density, speed } = buildHotspotMaps(grid, 5.4);

  const optRes = runAdaptiveOptimizer(grid, density, speed, 2100, 5.4, 2100, 520, {
    counterfactualFromStart: true,
    predictiveSurge: true,
    targetPeople: 2100,
    budgetTier: 'mid_venue',
    seed: 1337,
  });

  const planMetric = buildGroundCrewDeploymentPlan({
    grid: optRes.gridWithBarricades,
    directives: optRes.directives,
    bom: optRes.hardwareBom ?? [],
    safeCapacity: optRes.safeCapacity ?? null,
    targetDemand: 2100,
    unitSystem: 'metric',
    budgetTier: 'mid_venue',
  });

  const planImperial = buildGroundCrewDeploymentPlan({
    grid: optRes.gridWithBarricades,
    directives: optRes.directives,
    bom: optRes.hardwareBom ?? [],
    safeCapacity: optRes.safeCapacity ?? null,
    targetDemand: 2100,
    unitSystem: 'imperial',
    budgetTier: 'mid_venue',
  });

  const hasAllPhases =
    planMetric.phases.length === 6 &&
    planMetric.phases.map((p) => p.phaseNumber).join(',') === '1,2,3,4,5,6';
  const rowsValid =
    planMetric.layoutRows.length >= 1 &&
    planMetric.layoutRows.every(
      (r) =>
        /^[AMG]\d+$/.test(r.calloutId) &&
        Number.isFinite(r.minFlankClearanceM) &&
        r.minFlankClearanceM >= 1.5 &&
        !r.anchorOffsetDesc.includes('NaN') &&
        !r.wallClearanceDesc.includes('NaN')
    );
  const imperialHasFeet =
    planImperial.layoutRows.length >= 1 &&
    planImperial.layoutRows.every((r) => r.anchorOffsetDesc.includes('ft'));

  const pass = hasAllPhases && rowsValid && imperialHasFeet && planMetric.bom.length >= 1;
  if (!pass) failed = true;
  console.log(
    `${pass ? 'PASS' : 'FAIL'} | ground-crew-plan    | rows=${planMetric.layoutRows.length} | bomLines=${planMetric.bom.length} | phases=${planMetric.phases.length} | ftUnits=${imperialHasFeet} | datum="${planMetric.anchorDatum.label}"`
  );
}

// Check 6: Flagship Presets (Railway Platform FOB & Political Rally Ground) >= 4.0 baseline & >= 25% peak drop + Shrine & Concourse >= 4.0
{
  const flagships: Array<{ id: string; demand: number; minDropPct: number }> = [
    { id: 'railway-platform-fob', demand: 1400, minDropPct: 25.0 },
    { id: 'political-rally-ground', demand: 1800, minDropPct: 25.0 },
    { id: 'festival-shrine-turn', demand: 1100, minDropPct: 12.0 },
    { id: 'central-pinch', demand: 1850, minDropPct: 15.0 },
  ];

  for (const cfg of flagships) {
    const grid = clonePresetGrid(cfg.id);
    const n = grid.cols * grid.rows;
    const density = new Float32Array(n);
    const speed = new Float32Array(n);
    speed.fill(1.2);
    // Simulate predictive surge from t=0 using preset's default demand
    const opt = runAdaptiveOptimizer(grid, density, speed, cfg.demand, 4.5, Math.round(cfg.demand * 0.8), 520, {
      counterfactualFromStart: true,
      predictiveSurge: true,
      targetPeople: cfg.demand,
      budgetTier: 'mid_venue',
      seed: 1337,
    });
    const basePeak = opt.baselinePeakPplM2 ?? 0;
    const afterPeak = opt.verifiedPeakPplM2 ?? 0;
    const dropPct = opt.verifiedDeltaPct ?? 0;
    const hasDiags = (opt.diagnostics?.length ?? 0) >= 4;
    const ok =
      basePeak >= 4.0 &&
      opt.activeTier > 0 &&
      dropPct >= cfg.minDropPct &&
      hasDiags &&
      isConnectivityPreserved(opt.gridWithBarricades);
    if (!ok) failed = true;
    console.log(
      `${ok ? 'PASS' : 'FAIL'} | flagship-${cfg.id.padEnd(22)} | base=${basePeak.toFixed(2)} -> ${afterPeak.toFixed(2)} ppl/m² (Δ -${dropPct.toFixed(1)}%) | tier=${opt.activeTier} | diags=${opt.diagnostics?.length ?? 0} | "${opt.assemblyName ?? 'none'}"`
    );
  }
}

if (failed) {
  console.error('\nOne or more Hardware / BYOI / Procurement / Deployment checks FAILED.');
  process.exit(1);
} else {
  console.log('\nAll Hardware, BYOI, Safe Capacity Threshold, Vendor & Deployment checks passed.');
}
