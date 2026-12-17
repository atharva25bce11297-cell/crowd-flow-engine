import {
  BudgetTier,
  CellType,
  HardwareBomLine,
  HardwareId,
  HardwareUpgradeDelta,
  InterventionMode,
  MarshalBeacon,
  OptimizerDecisionMode,
  OptimizerMode,
  RerouteDirective,
  SafeCapacityResult,
  SolverDiagnosticEntry,
  VenueGrid,
} from '../types';
import { HARDWARE_CATALOG } from '../constants/hardwareCatalog';
import { buildRerouteCostMultiplierMap } from './flowField';
import {
  computeSafeCapacityThreshold,
  evaluateCounterfactualTournament,
  RolloutProgressInfo,
} from './headlessRollout';
import {
  analyzeHotspotAndApproach,
  buildAssemblyCandidate,
  buildDefaultConfigForTier,
  generateCandidateConfigs,
  isConnectivityPreservedLocal,
  RerouteCostZone,
  zoneNameForCoord,
} from './optimizerAssemblies';

export type { RerouteCostZone };

export interface OptimizerOptions {
  /** True when staging physical architecture from t = 0 counterfactual rerun */
  counterfactualFromStart?: boolean;
  /** True when explicitly running predictive full-surge optimization from t = 0 */
  predictiveSurge?: boolean;
  /** Deterministic seed for headless rollout verification */
  seed?: number;
  /** Configured target crowd demand envelope (e.g. 2,100 agents) */
  targetPeople?: number;
  /** Simulated counterfactual rollout horizon in seconds (default 24.0s) */
  horizonSec?: number;
  /** Legacy tick option mapped smoothly if provided */
  rolloutTicks?: number;
  /** Mandatory minimum navigable gap in meters (default 1.5 m) */
  minClearanceM?: number;
  /** Set false only when pre-computing layout descriptors without rollout gate */
  enableRolloutGate?: boolean;
  /** Hardware budget constraint tier (default 'mid_venue') */
  budgetTier?: BudgetTier;
  /** Recommended hardware mode vs user's BYOI inventory */
  optimizerMode?: OptimizerMode;
  /** On-hand inventory counts in BYOI mode */
  availableInventory?: Partial<Record<HardwareId, number>>;
  /** Internal flag to skip nested threshold computation during upgrade probes */
  skipCapacityThreshold?: boolean;
  /** Optional worker progress callback per candidate */
  onProgress?: (info: RolloutProgressInfo) => void;
  /** Optional cancellation check between candidate rollouts */
  shouldCancel?: () => boolean;
}

export interface OptimizerResult {
  gridWithBarricades: VenueGrid;
  activeTier: 0 | 1 | 2 | 3;
  bypassSplitRatio: number;
  directives: RerouteDirective[];
  dispatchOrders: string[];
  diagnosisSummary: string;
  interventionMode: InterventionMode;
  marshalBeacons: MarshalBeacon[];
  stagedPhysicalGrid: VenueGrid | null;
  verifiedDeltaPct: number | null;
  rolloutMs: number | null;
  fallbackReason: string | null;
  clearanceVerifiedM: number;
  nominalFlow: boolean;
  rerouteCostMultiplier: number;
  rerouteZone: RerouteCostZone | null;
  candidatesEvaluated?: number;
  rolloutHorizonSec?: number;
  seedUsed?: number;
  assemblyName?: string | null;
  barrierCount?: number;
  gantryCount?: number;
  baselinePeakPplM2?: number | null;
  verifiedPeakPplM2?: number | null;
  crushExposureDeltaPct?: number | null;
  budgetTier?: BudgetTier;
  optimizerMode?: OptimizerMode;
  hardwareBom?: HardwareBomLine[];
  placedHardwareCounts?: Partial<Record<HardwareId, number>>;
  safetyWarnings?: string[];
  safeCapacity?: SafeCapacityResult | null;
  upgradeDelta?: HardwareUpgradeDelta | null;
  decisionMode?: OptimizerDecisionMode;
  diagnostics?: SolverDiagnosticEntry[];
}

/**
 * Finds the smallest incremental hardware upgrade that increases maxSafeThreshold
 * when current gear/budget falls short of targetDemand.
 */
export function computeHardwareUpgradeDelta(
  baseGrid: VenueGrid,
  liveDensity: Float32Array,
  liveSpeed: Float32Array,
  targetDemand: number,
  currentSafeThreshold: number,
  currentInventory: Partial<Record<HardwareId, number>> | undefined,
  seed = 1337
): HardwareUpgradeDelta | null {
  if (currentSafeThreshold >= targetDemand) return null;

  const probeUpgrades: Array<{ hwId: HardwareId; extraUnits: number }> = [
    { hwId: 'steel_barricade', extraUnits: 4 },
    { hwId: 'steel_barricade', extraUnits: 8 },
    { hwId: 'anti_crush_stage', extraUnits: 8 },
  ];

  let bestDelta: HardwareUpgradeDelta | null = null;
  const baseInv: Partial<Record<HardwareId, number>> = { ...(currentInventory ?? {}) };

  for (const probe of probeUpgrades) {
    const augInv: Partial<Record<HardwareId, number>> = {
      ...baseInv,
      [probe.hwId]: (baseInv[probe.hwId] ?? 0) + probe.extraUnits,
      directional_marshal: Math.max(2, baseInv.directional_marshal ?? 0),
    };
    const res = runAdaptiveOptimizer(
      baseGrid,
      liveDensity,
      liveSpeed,
      targetDemand,
      Math.max(4.6, targetDemand / 350),
      Math.max(1200, targetDemand),
      520,
      {
        counterfactualFromStart: true,
        predictiveSurge: true,
        targetPeople: targetDemand,
        optimizerMode: currentInventory ? 'byoi' : 'recommended',
        budgetTier: probe.hwId === 'anti_crush_stage' ? 'high_capex' : 'low_cost',
        availableInventory: currentInventory ? augInv : undefined,
        seed,
        skipCapacityThreshold: true,
      }
    );
    if (res.activeTier === 0) continue;

    const rm = res.rerouteZone
      ? buildRerouteCostMultiplierMap(
          res.gridWithBarricades,
          res.rerouteZone.x,
          res.rerouteZone.z,
          res.rerouteZone.vx,
          res.rerouteZone.vz,
          res.rerouteZone.multiplier
        )
      : null;

    const cap = computeSafeCapacityThreshold(res.gridWithBarricades, targetDemand, {
      seed,
      enableBypassBranches: res.activeTier >= 2,
      enableEntryMetering: res.activeTier >= 3,
      rerouteCostMap: rm,
    });

    if (cap.maxSafeThreshold > currentSafeThreshold) {
      const addedQty = Math.max(
        1,
        currentInventory
          ? res.placedHardwareCounts?.[probe.hwId]
            ? Math.max(1, res.placedHardwareCounts[probe.hwId]! - (baseInv[probe.hwId] ?? 0))
            : probe.extraUnits
          : res.placedHardwareCounts?.[probe.hwId] ?? probe.extraUnits
      );
      const spec = HARDWARE_CATALOG[probe.hwId];
      const deltaObj: HardwareUpgradeDelta = {
        hardwareId: probe.hwId,
        name: spec.name,
        additionalUnits: addedQty,
        unitLengthM: spec.unitLengthM,
        rentUsdSubtotal: spec.rentUsdPerDay !== null ? spec.rentUsdPerDay * addedQty : null,
        rentInrSubtotal: spec.rentInrPerDay !== null ? spec.rentInrPerDay * addedQty : null,
        buyUsdSubtotal: spec.buyUsd !== null ? spec.buyUsd * addedQty : null,
        buyInrSubtotal: spec.buyInr !== null ? spec.buyInr * addedQty : null,
        projectedSafeThreshold: cap.maxSafeThreshold,
        previousSafeThreshold: currentSafeThreshold,
        reachesTargetDemand: cap.maxSafeThreshold >= targetDemand,
      };
      if (!bestDelta || deltaObj.projectedSafeThreshold > bestDelta.projectedSafeThreshold) {
        bestDelta = deltaObj;
      }
      if (deltaObj.reachesTargetDemand) {
        return deltaObj;
      }
    }
  }

  return bestDelta;
}

export function stripBarricades(grid: VenueGrid): VenueGrid {
  const cells = new Uint8Array(grid.cells);
  for (let i = 0; i < cells.length; i++) {
    if (cells[i] === CellType.BARRICADE) {
      cells[i] = CellType.FLOOR;
    }
  }
  return { ...grid, cells };
}

export function isConnectivityPreserved(grid: VenueGrid): boolean {
  return isConnectivityPreservedLocal(grid);
}

/**
 * Telemetry-Gated, Simulation-in-the-Loop Counterfactual Optimizer:
 * 1. Inspects live telemetry and strictly refuses to drop barriers on nominal/empty floors.
 * 2. Generates 4-6 parameterized Tier 1/2/3 multi-element assemblies (staggered metering chicanes,
 *    angled chevron flow splitters, arch-breakers, and bypass gantries) with >= 1.5m clearance & 100% BFS connectivity.
 * 3. Evaluates every candidate against the exact same deterministic headless rollout (~24s simulated time)
 *    and requires >= 12% Peak Density reduction & zero trapped agents before deploying.
 */
export function runAdaptiveOptimizer(
  currentGrid: VenueGrid,
  liveDensity: Float32Array,
  liveSpeed: Float32Array,
  activePeople: number,
  peakDensity: number,
  incomingRatePerMin: number,
  throughputPerMin = 0,
  options: OptimizerOptions = {}
): OptimizerResult {
  const tStart = performance.now();
  const minClearanceM = options.minClearanceM ?? 1.5;
  const horizonSec = options.horizonSec ?? (options.rolloutTicks ? Math.max(18, options.rolloutTicks / 12) : 22.0);
  const counterfactualFromStart = options.counterfactualFromStart ?? false;
  const predictiveSurge = options.predictiveSurge ?? false;
  const enableRolloutGate = options.enableRolloutGate ?? true;
  const seedUsed = options.seed ?? 1337;
  const budgetTier: BudgetTier = options.budgetTier ?? 'mid_venue';
  const optimizerMode: OptimizerMode = options.optimizerMode ?? 'recommended';
  const availableInventory = options.availableInventory;

  const baseGrid = stripBarricades(currentGrid);
  const { cols, rows } = baseGrid;
  const directives: RerouteDirective[] = [];
  const dispatchOrders: string[] = [];

  // Strict live telemetry inspection (Milestone 1)
  let maxGridDensity = 0;
  let congestedCellCount = 0;
  let activeCorridorCells = 0;
  for (let i = 0; i < liveDensity.length; i++) {
    const rho = liveDensity[i];
    if (rho > maxGridDensity) maxGridDensity = rho;
    if (rho >= 2.2) congestedCellCount++;
    if (rho > 0.1) activeCorridorCells++;
  }
  const livePeakDensity = Math.max(peakDensity, maxGridDensity);

  const analysis = analyzeHotspotAndApproach(baseGrid, liveDensity, liveSpeed);
  const { hotspotX, hotspotZ, throat, walkableAreaM2, hazardCount } = analysis;
  const hotspotZone = zoneNameForCoord(hotspotX, hotspotZ, cols, rows);

  // Strict Telemetry Gate: never place barriers, bollards, or gantries when live floor is empty or nominal
  if (
    !counterfactualFromStart &&
    !predictiveSurge &&
    livePeakDensity < 2.0 &&
    congestedCellCount === 0 &&
    hazardCount === 0
  ) {
    const nominalMsg = 'Flow Nominal (LOS A/B) — No live intervention required.';
    return {
      gridWithBarricades: baseGrid,
      activeTier: 0,
      bypassSplitRatio: 0,
      directives: [],
      dispatchOrders: [
        `${nominalMsg} (Peak ${livePeakDensity.toFixed(1)} ppl/m², ${activeCorridorCells} occupied cells across ${walkableAreaM2} m²).`,
      ],
      diagnosisSummary: nominalMsg,
      interventionMode: 'NONE',
      marshalBeacons: [],
      stagedPhysicalGrid: null,
      verifiedDeltaPct: null,
      rolloutMs: Number((performance.now() - tStart).toFixed(2)),
      fallbackReason: null,
      clearanceVerifiedM: minClearanceM,
      nominalFlow: true,
      rerouteCostMultiplier: 1.0,
      rerouteZone: null,
      candidatesEvaluated: 0,
      rolloutHorizonSec: horizonSec,
      seedUsed,
      assemblyName: null,
      barrierCount: 0,
      gantryCount: 0,
      baselinePeakPplM2: null,
      verifiedPeakPplM2: null,
      crushExposureDeltaPct: null,
      budgetTier,
      optimizerMode,
      hardwareBom: [],
      placedHardwareCounts: {},
      safetyWarnings: [],
      safeCapacity: null,
      upgradeDelta: null,
      decisionMode: 'NOMINAL',
      diagnostics: [],
    };
  }

  const avgAreaPerPersonSafe = 0.4;
  const safeOccupancyEnvelope = Math.round(walkableAreaM2 / avgAreaPerPersonSafe);
  const demandEnvelope = Math.max(activePeople, options.targetPeople ?? 0);
  const loadRatio = Math.max(
    demandEnvelope / Math.max(200, safeOccupancyEnvelope * 0.45),
    incomingRatePerMin / 650
  );
  const inflowSurplus = incomingRatePerMin - throughputPerMin;

  let activeTier: 1 | 2 | 3 = 1;
  if (
    livePeakDensity >= 4.5 ||
    (incomingRatePerMin >= 1100 && inflowSurplus > 180) ||
    demandEnvelope >= 750
  ) {
    activeTier = 3;
  } else if (
    livePeakDensity >= 3.2 ||
    (inflowSurplus > 140 && demandEnvelope >= 160) ||
    demandEnvelope >= 300 ||
    hazardCount > 0
  ) {
    activeTier = 2;
  }

  const candidateConfigs = enableRolloutGate
    ? generateCandidateConfigs(activeTier, { isCounterflow: baseGrid.isCounterflow })
    : [buildDefaultConfigForTier(activeTier)];

  const builtCandidates = candidateConfigs.map((cfg) =>
    buildAssemblyCandidate(baseGrid, analysis, cfg, liveDensity, activePeople, {
      counterfactualFromStart,
      minClearanceM,
      budgetTier,
      availableInventory,
    })
  );

  // Fast headless counterfactual rollout tournament (Arrival-aware dynamic window)
  if (enableRolloutGate) {
    const evalDemand = Math.max(24, demandEnvelope || activePeople);
    const tournament = evaluateCounterfactualTournament(baseGrid, builtCandidates, evalDemand, {
      horizonSec,
      seed: seedUsed,
      onProgress: options.onProgress,
      shouldCancel: options.shouldCancel,
    });

    const rolloutMs = Number((performance.now() - tStart).toFixed(2));
    const diagnostics: SolverDiagnosticEntry[] = tournament.evaluations
      .slice()
      .sort((a, b) => {
        if (a.candidate.config.id === tournament.best?.candidate.config.id) return -1;
        if (b.candidate.config.id === tournament.best?.candidate.config.id) return 1;
        return b.compositeScore - a.compositeScore;
      })
      .map((ev) => {
        const isWinner =
          ev.passed && ev.candidate.config.id === tournament.best?.candidate.config.id;
        return {
          id: ev.candidate.config.id,
          name: ev.candidate.config.name,
          status: isWinner ? 'SELECTED' : 'REJECTED',
          baselinePeakPplM2: tournament.baseline.peakDensity,
          candidatePeakPplM2: ev.metrics.peakDensity,
          peakDropPct: ev.peakDropPct,
          crushDropPct: ev.crushDropPct,
          reason:
            ev.passed && !isWinner
              ? `Valid alternate (-${ev.peakDropPct.toFixed(0)}%, outscored by winner): ${tournament.baseline.peakDensity.toFixed(1)} → ${ev.metrics.peakDensity.toFixed(1)} ppl/m².`
              : ev.rejectionReason,
        };
      });

    // Hard Acceptance Gate: baseline stayed < 2.0 ppl/m² OR no candidate achieved acceptance threshold
    if (tournament.baseline.peakDensity < 2.0 && hazardCount === 0 && livePeakDensity < 2.0) {
      const nominalMsg = `Flow Nominal (LOS A/B) — Predictive surge peak (${tournament.baseline.peakDensity.toFixed(1)} ppl/m²) stays below 2.0 ppl/m²; zero barriers required.`;
      return {
        gridWithBarricades: baseGrid,
        activeTier: 0,
        bypassSplitRatio: 0,
        directives: [],
        dispatchOrders: [nominalMsg],
        diagnosisSummary: nominalMsg,
        interventionMode: 'NONE',
        marshalBeacons: [],
        stagedPhysicalGrid: null,
        verifiedDeltaPct: 0,
        rolloutMs,
        fallbackReason: null,
        clearanceVerifiedM: minClearanceM,
        nominalFlow: true,
        rerouteCostMultiplier: 1.0,
        rerouteZone: null,
        candidatesEvaluated: tournament.candidatesEvaluated,
        rolloutHorizonSec: tournament.rolloutHorizonSec,
        seedUsed: tournament.seedUsed,
        assemblyName: null,
        barrierCount: 0,
        gantryCount: 0,
        baselinePeakPplM2: tournament.baseline.peakDensity,
        verifiedPeakPplM2: tournament.baseline.peakDensity,
        crushExposureDeltaPct: 0,
        budgetTier,
        optimizerMode,
        hardwareBom: [],
        placedHardwareCounts: {},
        safetyWarnings: [],
        decisionMode: tournament.decisionMode,
        diagnostics,
      };
    }

    if (!tournament.best) {
      const bestRejected = [...tournament.evaluations].sort((a, b) => b.peakDropPct - a.peakDropPct)[0] ?? null;
      const warningsSet = new Set<string>();
      for (const c of builtCandidates) {
        for (const w of c.safetyWarnings) warningsSet.add(w);
      }
      const safetyWarnings = Array.from(warningsSet);
      const gatePctLabel = `${tournament.minPeakDropThresholdPct.toFixed(0)}%`;
      const reason = bestRejected
        ? `Counterfactual check across ${tournament.candidatesEvaluated} assemblies found max relief Δ ${bestRejected.peakDropPct.toFixed(1)}% (< ${gatePctLabel} threshold) — 0 barriers placed.`
        : `No valid physical assembly passed ≥${minClearanceM.toFixed(1)}m clearance & BFS connectivity — 0 barriers placed.`;
      const safeCapacity = options.skipCapacityThreshold
        ? null
        : computeSafeCapacityThreshold(baseGrid, evalDemand, {
            horizonSec,
            seed: seedUsed,
          });
      const upgradeDelta =
        !options.skipCapacityThreshold &&
        safeCapacity &&
        safeCapacity.exceedsSafeThreshold &&
        (optimizerMode === 'byoi' || budgetTier === 'low_cost' || budgetTier === 'mid_venue')
          ? computeHardwareUpgradeDelta(
              baseGrid,
              liveDensity,
              liveSpeed,
              evalDemand,
              safeCapacity.maxSafeThreshold,
              availableInventory,
              seedUsed
            )
          : null;

      return {
        gridWithBarricades: baseGrid,
        activeTier: 0,
        bypassSplitRatio: 0,
        directives: [],
        dispatchOrders: [reason, ...safetyWarnings],
        diagnosisSummary: reason,
        interventionMode: 'NONE',
        marshalBeacons: [],
        stagedPhysicalGrid: null,
        verifiedDeltaPct: bestRejected ? bestRejected.peakDropPct : 0,
        rolloutMs,
        fallbackReason: reason,
        clearanceVerifiedM: minClearanceM,
        nominalFlow: tournament.baseline.peakDensity < 2.0,
        rerouteCostMultiplier: 1.0,
        rerouteZone: null,
        candidatesEvaluated: tournament.candidatesEvaluated,
        rolloutHorizonSec: tournament.rolloutHorizonSec,
        seedUsed: tournament.seedUsed,
        assemblyName: null,
        barrierCount: 0,
        gantryCount: 0,
        baselinePeakPplM2: tournament.baseline.peakDensity,
        verifiedPeakPplM2: bestRejected?.metrics.peakDensity ?? tournament.baseline.peakDensity,
        crushExposureDeltaPct: bestRejected?.crushDropPct ?? 0,
        budgetTier,
        optimizerMode,
        hardwareBom: [],
        placedHardwareCounts: {},
        safetyWarnings,
        safeCapacity,
        upgradeDelta,
        decisionMode: tournament.decisionMode,
        diagnostics,
      };
    }

    const winner = tournament.best;
    const cand = winner.candidate;
    const winningTier = cand.config.tier;
    const usePhysicalNow =
      cand.barrierCount > 0 && (!cand.occupiedByLiveCrowd || counterfactualFromStart);
    const interventionMode: InterventionMode = usePhysicalNow ? 'PHYSICAL' : 'BEACON_FALLBACK';
    const stagedPhysicalGrid = cand.grid;
    const bypassSplitRatio =
      interventionMode === 'PHYSICAL'
        ? Math.max(0.55, Math.min(0.85, 0.52 + loadRatio * 0.25))
        : Math.max(0.35, Math.min(0.5, 0.35 + loadRatio * 0.12));

    const diagnosisSummary =
      `${hotspotZone} bottleneck (throat ${throat.widthMeters.toFixed(1)}m / approach ${analysis.approachWidthM.toFixed(1)}m) · ` +
      `Verified ${winner.peakDropPct.toFixed(1)}% peak relief (${tournament.baseline.peakDensity.toFixed(1)} → ${winner.metrics.peakDensity.toFixed(1)} ppl/m²)`;
    dispatchOrders.push(diagnosisSummary);

    if (usePhysicalNow) {
      directives.push(...cand.physicalDirectives, ...cand.signageDirectives);
      dispatchOrders.push(
        `[VERIFIED TIER ${winningTier}] ${cand.config.name} (${cand.barrierCount} barrier assemblies, ${cand.gantryCount} gantries) · ` +
          `Evaluated ${tournament.candidatesEvaluated} candidates (${tournament.rolloutHorizonSec}s, Seed #${tournament.seedUsed}) · ≥${cand.clearanceVerifiedM.toFixed(1)}m gap.`
      );
    } else {
      if (cand.stagedDirectives.length > 0) {
        directives.push(...cand.stagedDirectives);
      }
      directives.push(...cand.signageDirectives);
      dispatchOrders.push(
        `[LIVE STAGED + REROUTE] Live crowd occupies optimal zone — physical barriers staged as decals for t=0 rerun; ` +
          `${cand.gantryCount} flank gantries (${cand.config.rerouteCostMultiplier.toFixed(1)}× throat penalty) active now.`
      );
    }
    const winnerWarnings = [...cand.safetyWarnings];
    if (
      (budgetTier === 'low_cost' || budgetTier === 'mid_venue') &&
      Math.max(livePeakDensity, tournament.baseline.peakDensity) > 4.5 &&
      (cand.placedHardwareCounts.anti_crush_stage ?? 0) === 0
    ) {
      const advisory = `Throat peak (${Math.max(livePeakDensity, tournament.baseline.peakDensity).toFixed(1)} ppl/m²) exceeds ${budgetTier === 'low_cost' ? 'Low Cost' : 'Mid Venue'} 4.5 ppl/m² structural rating — rigid barriers placed upstream; upgrade to High Load (5 kN/m Stage Barriers) for direct throat containment.`;
      if (!winnerWarnings.includes(advisory)) {
        winnerWarnings.push(advisory);
      }
    }
    for (const w of winnerWarnings) {
      dispatchOrders.push(`[SAFETY GATE] ${w}`);
    }

    const winRerouteMap = buildRerouteCostMultiplierMap(
      cand.grid,
      cand.rerouteZone.x,
      cand.rerouteZone.z,
      cand.rerouteZone.vx,
      cand.rerouteZone.vz,
      cand.rerouteZone.multiplier
    );
    const safeCapacity = options.skipCapacityThreshold
      ? null
      : computeSafeCapacityThreshold(cand.grid, evalDemand, {
          horizonSec,
          seed: seedUsed,
          enableBypassBranches: winningTier >= 2,
          enableEntryMetering: winningTier >= 3,
          rerouteCostMap: winRerouteMap,
        });
    const upgradeDelta =
      !options.skipCapacityThreshold &&
      safeCapacity &&
      safeCapacity.exceedsSafeThreshold &&
      (optimizerMode === 'byoi' || budgetTier === 'low_cost' || budgetTier === 'mid_venue')
        ? computeHardwareUpgradeDelta(
            baseGrid,
            liveDensity,
            liveSpeed,
            evalDemand,
            safeCapacity.maxSafeThreshold,
            availableInventory,
            seedUsed
          )
        : null;

    return {
      gridWithBarricades: usePhysicalNow ? cand.grid : baseGrid,
      activeTier: winningTier,
      bypassSplitRatio,
      directives,
      dispatchOrders,
      diagnosisSummary,
      interventionMode,
      marshalBeacons: cand.marshalBeacons,
      stagedPhysicalGrid,
      verifiedDeltaPct: winner.peakDropPct,
      rolloutMs,
      fallbackReason: usePhysicalNow
        ? null
        : 'Live crowd occupies optimal splitter zone — physical barriers staged as floor decals until Apply at t=0; corridor cost-field rerouting active now.',
      clearanceVerifiedM: cand.clearanceVerifiedM,
      nominalFlow: false,
      rerouteCostMultiplier: cand.config.rerouteCostMultiplier,
      rerouteZone: cand.rerouteZone,
      candidatesEvaluated: tournament.candidatesEvaluated,
      rolloutHorizonSec: tournament.rolloutHorizonSec,
      seedUsed: tournament.seedUsed,
      assemblyName: cand.config.name,
      barrierCount: cand.barrierCount,
      gantryCount: cand.gantryCount,
      baselinePeakPplM2: tournament.baseline.peakDensity,
      verifiedPeakPplM2: winner.metrics.peakDensity,
      crushExposureDeltaPct: winner.crushDropPct,
      budgetTier,
      optimizerMode,
      hardwareBom: cand.hardwareBom,
      placedHardwareCounts: cand.placedHardwareCounts,
      safetyWarnings: winnerWarnings,
      safeCapacity,
      upgradeDelta,
      decisionMode: tournament.decisionMode,
      diagnostics,
    };
  }

  // Non-rollout descriptor mode
  const cand = builtCandidates[0];
  const rolloutMs = Number((performance.now() - tStart).toFixed(2));
  const usePhysicalNow = cand.barrierCount > 0 && (!cand.occupiedByLiveCrowd || counterfactualFromStart);
  if (usePhysicalNow) {
    directives.push(...cand.physicalDirectives, ...cand.signageDirectives);
  } else {
    directives.push(...cand.stagedDirectives, ...cand.signageDirectives);
  }

  return {
    gridWithBarricades: usePhysicalNow ? cand.grid : baseGrid,
    activeTier,
    bypassSplitRatio: usePhysicalNow ? 0.72 : 0.45,
    directives,
    dispatchOrders: [`Descriptor: ${cand.config.name}`, ...cand.safetyWarnings],
    diagnosisSummary: `${hotspotZone} ${cand.config.name}`,
    interventionMode: usePhysicalNow ? 'PHYSICAL' : 'BEACON_FALLBACK',
    marshalBeacons: cand.marshalBeacons,
    stagedPhysicalGrid: cand.grid,
    verifiedDeltaPct: null,
    rolloutMs,
    fallbackReason: null,
    clearanceVerifiedM: cand.clearanceVerifiedM,
    nominalFlow: false,
    rerouteCostMultiplier: cand.config.rerouteCostMultiplier,
    rerouteZone: cand.rerouteZone,
    candidatesEvaluated: 1,
    rolloutHorizonSec: horizonSec,
    seedUsed,
    assemblyName: cand.config.name,
    barrierCount: cand.barrierCount,
    gantryCount: cand.gantryCount,
    baselinePeakPplM2: null,
    verifiedPeakPplM2: null,
    crushExposureDeltaPct: null,
    budgetTier,
    optimizerMode,
    hardwareBom: cand.hardwareBom,
    placedHardwareCounts: cand.placedHardwareCounts,
    safetyWarnings: cand.safetyWarnings,
  };
}
