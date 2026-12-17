import { buildBomFromDirectives } from '../constants/hardwareCatalog';
import { runFourScenarioChaosAudit } from '../engine/chaosAudit';
import { buildRerouteCostMultiplierMap } from '../engine/flowField';
import {
  computeSafeCapacityThreshold,
  RolloutProgressInfo,
  runSingleHeadlessRollout,
} from '../engine/headlessRollout';
import {
  computeHardwareUpgradeDelta,
  OptimizerOptions,
  OptimizerResult,
  runAdaptiveOptimizer,
  stripBarricades,
} from '../engine/optimizer';
import {
  BudgetTier,
  ChaosAuditReport,
  HardwareBomLine,
  HardwareId,
  HardwareUpgradeDelta,
  ManualPlacementVerdict,
  OptimizerMode,
  RerouteDirective,
  SafeCapacityResult,
  VenueGrid,
} from '../types';

export type WorkerOptimizePayload = {
  grid: VenueGrid;
  liveDensity: Float32Array;
  liveSpeed: Float32Array;
  activePeople: number;
  peakDensity: number;
  incomingRatePerMin: number;
  throughputPerMin: number;
  options: Omit<OptimizerOptions, 'onProgress' | 'shouldCancel'>;
};

export type WorkerVerifyManualPayload = {
  currentGrid: VenueGrid;
  targetDemand: number;
  directives: RerouteDirective[];
  seed?: number;
};

export type WorkerSafeThresholdPayload = {
  grid: VenueGrid;
  liveDensity: Float32Array;
  liveSpeed: Float32Array;
  targetDemand: number;
  horizonSec: number;
  seed: number;
  activeTier: 0 | 1 | 2 | 3;
  rerouteZone: { x: number; z: number; vx: number; vz: number; multiplier: number } | null;
  budgetTier: BudgetTier;
  optimizerMode: OptimizerMode;
  availableInventory?: Partial<Record<HardwareId, number>>;
  computeUpgradeDelta: boolean;
};

export type WorkerChaosAuditPayload = {
  grid: VenueGrid;
  targetDemand: number;
  activeTier: 0 | 1 | 2 | 3;
  rerouteZone: { x: number; z: number; vx: number; vz: number; multiplier: number } | null;
  seed?: number;
};

export type OptimizerWorkerRequest =
  | { type: 'OPTIMIZE_SURGE'; jobId: number; payload: WorkerOptimizePayload }
  | { type: 'VERIFY_MANUAL_PLACEMENT'; jobId: number; payload: WorkerVerifyManualPayload }
  | { type: 'COMPUTE_SAFE_THRESHOLD'; jobId: number; payload: WorkerSafeThresholdPayload }
  | { type: 'RUN_CHAOS_AUDIT'; jobId: number; payload: WorkerChaosAuditPayload }
  | { type: 'CANCEL'; jobId: number };

export type WorkerVerifyManualResult = {
  verdict: ManualPlacementVerdict;
  bom: HardwareBomLine[];
  crushExposureSec: number;
  baselinePeakPplM2: number;
  placedPeakPplM2: number;
};

export type WorkerSafeThresholdResult = {
  safeCapacity: SafeCapacityResult;
  upgradeDelta: HardwareUpgradeDelta | null;
};

export type OptimizerWorkerResponse =
  | { type: 'PROGRESS'; jobId: number; progress: RolloutProgressInfo }
  | { type: 'OPTIMIZE_RESULT'; jobId: number; result: OptimizerResult }
  | { type: 'VERIFY_MANUAL_RESULT'; jobId: number; result: WorkerVerifyManualResult }
  | { type: 'SAFE_THRESHOLD_RESULT'; jobId: number; result: WorkerSafeThresholdResult }
  | { type: 'CHAOS_AUDIT_RESULT'; jobId: number; result: ChaosAuditReport }
  | { type: 'CANCELLED'; jobId: number }
  | { type: 'ERROR'; jobId: number; message: string };

const cancelledJobs = new Set<number>();

const ctx = self as unknown as {
  postMessage: (msg: OptimizerWorkerResponse) => void;
  onmessage: ((evt: MessageEvent<OptimizerWorkerRequest>) => void) | null;
};

ctx.onmessage = (evt: MessageEvent<OptimizerWorkerRequest>) => {
  const msg = evt.data;
  if (msg.type === 'CANCEL') {
    cancelledJobs.add(msg.jobId);
    return;
  }

  const { jobId } = msg;
  if (cancelledJobs.has(jobId)) {
    ctx.postMessage({ type: 'CANCELLED', jobId });
    return;
  }

  try {
    if (msg.type === 'OPTIMIZE_SURGE') {
      const p = msg.payload;
      const result = runAdaptiveOptimizer(
        p.grid,
        p.liveDensity,
        p.liveSpeed,
        p.activePeople,
        p.peakDensity,
        p.incomingRatePerMin,
        p.throughputPerMin,
        {
          ...p.options,
          skipCapacityThreshold: true,
          shouldCancel: () => cancelledJobs.has(jobId),
          onProgress: (progress) => {
            if (!cancelledJobs.has(jobId)) {
              ctx.postMessage({ type: 'PROGRESS', jobId, progress });
            }
          },
        }
      );

      if (cancelledJobs.has(jobId)) {
        ctx.postMessage({ type: 'CANCELLED', jobId });
        return;
      }

      ctx.postMessage({ type: 'OPTIMIZE_RESULT', jobId, result });
      return;
    }

    if (msg.type === 'VERIFY_MANUAL_PLACEMENT') {
      const { currentGrid, targetDemand, directives, seed = 1337 } = msg.payload;
      const cleanBaselineGrid = stripBarricades(currentGrid);
      const t0 = performance.now();

      ctx.postMessage({
        type: 'PROGRESS',
        jobId,
        progress: {
          phase: 'OPTIMIZE',
          candidateIndex: 0,
          candidateTotal: 2,
          label: 'Simulating clean baseline surge',
          percent: 22,
        },
      });

      const baseRollout = runSingleHeadlessRollout(cleanBaselineGrid, targetDemand, {
        horizonSec: 22.0,
        maxHorizonSec: 45.0,
        dynamicWindow: true,
        enableBypassBranches: true,
        congestionAlpha: 2.2,
        seed,
      });

      if (cancelledJobs.has(jobId)) {
        ctx.postMessage({ type: 'CANCELLED', jobId });
        return;
      }

      ctx.postMessage({
        type: 'PROGRESS',
        jobId,
        progress: {
          phase: 'OPTIMIZE',
          candidateIndex: 1,
          candidateTotal: 2,
          label: 'Testing manual barrier impact',
          percent: 65,
        },
      });

      const lockedHorizon = Math.min(45.0, Math.max(22.0, baseRollout.effectiveHorizonSec ?? 22.0));
      const manualDirectives = directives.filter((d) => d.id.startsWith('manual-'));
      const primaryManual = manualDirectives[manualDirectives.length - 1] ?? null;
      const manualRerouteMap = primaryManual
        ? buildRerouteCostMultiplierMap(
            currentGrid,
            primaryManual.gridX,
            primaryManual.gridZ,
            Math.cos(primaryManual.angleRad ?? 0),
            Math.sin(primaryManual.angleRad ?? 0),
            primaryManual.hardwareId === 'directional_marshal' ? 2.8 : 2.5
          )
        : null;

      const placedRollout = runSingleHeadlessRollout(currentGrid, targetDemand, {
        horizonSec: lockedHorizon,
        maxHorizonSec: lockedHorizon,
        dynamicWindow: false,
        enableBypassBranches: true,
        rerouteCostMap: manualRerouteMap,
        congestionAlpha: 2.6,
        seed,
      });

      if (cancelledJobs.has(jobId)) {
        ctx.postMessage({ type: 'CANCELLED', jobId });
        return;
      }

      const basePeak = baseRollout.peakDensity;
      const mitPeak = placedRollout.peakDensity;
      const peakDeltaPct =
        basePeak > 0.1
          ? Number((((basePeak - mitPeak) / basePeak) * 100).toFixed(1))
          : 0;

      let status: ManualPlacementVerdict['status'] = 'NEUTRAL';
      let headline = '';
      let guidance = '';
      if (mitPeak > basePeak + 0.05) {
        status = 'HARMFUL';
        headline = `Shifted crush downstream or pinched flow (Peak ${basePeak.toFixed(1)} → ${mitPeak.toFixed(1)} ppl/m²). Move 2.5m upstream or widen flank clearance.`;
        guidance = 'Move barriers 2.5 m further upstream or rotate angle to open relief wings.';
      } else if (placedRollout.trappedCount > 0) {
        status = 'HARMFUL';
        headline = `Pinched egress path (${placedRollout.trappedCount} agents trapped · Peak ${basePeak.toFixed(1)} → ${mitPeak.toFixed(1)} ppl/m²).`;
        guidance = 'Widen flank bypass clearance (>= 1.8 m) so no spawn cells are isolated.';
      } else if (mitPeak < basePeak && mitPeak >= 3.5) {
        status = 'PARTIAL';
        headline = `Partial Improvement (Peak ${basePeak.toFixed(1)} → ${mitPeak.toFixed(1)} ppl/m², -${Math.max(0, peakDeltaPct).toFixed(0)}%), but still above 3.5 ppl/m² safe ceiling. Add upstream metering or flank rerouting.`;
        guidance = 'Layer an upstream metering baffle or flank marshal to drive density below 3.5 ppl/m².';
      } else if (mitPeak < 3.5 && peakDeltaPct >= 10.0) {
        status = 'HELPFUL';
        headline = `Verified Safe Placement (Peak ${basePeak.toFixed(1)} → ${mitPeak.toFixed(1)} ppl/m², -${peakDeltaPct.toFixed(0)}%).`;
        guidance = 'Verified safe (< 3.5 ppl/m²) and synced directly into Itemized BOM & 6-Phase Field Sheet.';
      } else {
        status = 'NEUTRAL';
        headline = `Minimal relief: Peak ${basePeak.toFixed(1)} → ${mitPeak.toFixed(1)} ppl/m² (${peakDeltaPct >= 0 ? '-' : '+'}${Math.abs(peakDeltaPct).toFixed(0)}%).`;
        guidance = 'Shift 2.5 m upstream or angle 30°/45° to split incoming stream toward relief wings.';
      }

      const bom = buildBomFromDirectives(directives);
      const verdict: ManualPlacementVerdict = {
        status,
        baselinePeakPplM2: baseRollout.peakDensity,
        placedPeakPplM2: placedRollout.peakDensity,
        peakDeltaPct,
        trappedCount: placedRollout.trappedCount,
        rolloutMs: Number((performance.now() - t0).toFixed(1)),
        horizonSec: lockedHorizon,
        headline,
        guidance,
      };

      ctx.postMessage({
        type: 'VERIFY_MANUAL_RESULT',
        jobId,
        result: {
          verdict,
          bom,
          crushExposureSec: placedRollout.crushExposureSec,
          baselinePeakPplM2: baseRollout.peakDensity,
          placedPeakPplM2: placedRollout.peakDensity,
        },
      });
      return;
    }

    if (msg.type === 'COMPUTE_SAFE_THRESHOLD') {
      const p = msg.payload;
      ctx.postMessage({
        type: 'PROGRESS',
        jobId,
        progress: {
          phase: 'SAFE_THRESHOLD',
          candidateIndex: 0,
          candidateTotal: 1,
          label: 'Calculating safe capacity ceiling',
          percent: 90,
        },
      });

      const rerouteMap = p.rerouteZone
        ? buildRerouteCostMultiplierMap(
            p.grid,
            p.rerouteZone.x,
            p.rerouteZone.z,
            p.rerouteZone.vx,
            p.rerouteZone.vz,
            p.rerouteZone.multiplier
          )
        : null;

      const safeCapacity = computeSafeCapacityThreshold(p.grid, p.targetDemand, {
        horizonSec: p.horizonSec,
        seed: p.seed,
        enableBypassBranches: p.activeTier >= 2,
        enableEntryMetering: p.activeTier >= 3,
        rerouteCostMap: rerouteMap,
      });

      if (cancelledJobs.has(jobId)) {
        ctx.postMessage({ type: 'CANCELLED', jobId });
        return;
      }

      const upgradeDelta =
        p.computeUpgradeDelta &&
        safeCapacity.exceedsSafeThreshold &&
        (p.optimizerMode === 'byoi' || p.budgetTier === 'low_cost' || p.budgetTier === 'mid_venue')
          ? computeHardwareUpgradeDelta(
              stripBarricades(p.grid),
              p.liveDensity,
              p.liveSpeed,
              p.targetDemand,
              safeCapacity.maxSafeThreshold,
              p.availableInventory,
              p.seed
            )
          : null;

      if (cancelledJobs.has(jobId)) {
        ctx.postMessage({ type: 'CANCELLED', jobId });
        return;
      }

      ctx.postMessage({
        type: 'SAFE_THRESHOLD_RESULT',
        jobId,
        result: { safeCapacity, upgradeDelta },
      });
      return;
    }

    if (msg.type === 'RUN_CHAOS_AUDIT') {
      const p = msg.payload;
      const report = runFourScenarioChaosAudit(p.grid, {
        targetDemand: p.targetDemand,
        activeTier: p.activeTier,
        rerouteZone: p.rerouteZone,
        seed: p.seed,
        shouldCancel: () => cancelledJobs.has(jobId),
        onProgress: (progress) => {
          if (!cancelledJobs.has(jobId)) {
            ctx.postMessage({ type: 'PROGRESS', jobId, progress });
          }
        },
      });

      if (cancelledJobs.has(jobId)) {
        ctx.postMessage({ type: 'CANCELLED', jobId });
        return;
      }

      ctx.postMessage({
        type: 'CHAOS_AUDIT_RESULT',
        jobId,
        result: report,
      });
    }
  } catch (err) {
    ctx.postMessage({
      type: 'ERROR',
      jobId,
      message: err instanceof Error ? err.message : String(err),
    });
  }
};
