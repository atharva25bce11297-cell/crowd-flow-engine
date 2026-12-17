import { Lock } from 'lucide-react';
import { useEntitlementStore } from '../../store/useEntitlementStore';
import { useSimStore } from '../../store/useSimStore';

/**
 * Top-Center Always-Visible Decision KPI Strip (Stage 2: Simulate & Solve).
 * Auto-sizing horizontal segments with whitespace-nowrap & max 2 lines per KPI
 * so 1366×768 and 1920×1080 layouts never wrap awkwardly or collide.
 */
export function DecisionKpiStrip() {
  const telemetry = useSimStore((s) => s.telemetry);
  const crowdRange = useSimStore((s) => s.crowdRange);
  const rerouteActive = useSimStore((s) => s.rerouteActive);
  const baselinePeakBeforeFix = useSimStore((s) => s.baselinePeakBeforeFix);
  const optimizerSimulating = useSimStore((s) => s.optimizerSimulating);
  const optimizerProgress = useSimStore((s) => s.optimizerProgress);
  const safeThresholdLoading = useSimStore((s) => s.safeThresholdLoading);
  const chaosAuditLoading = useSimStore((s) => s.chaosAuditLoading);
  const runChaosAudit = useSimStore((s) => s.runChaosAudit);
  const manualVerification = useSimStore((s) => s.manualVerification);
  const setTwinInspectorTab = useSimStore((s) => s.setTwinInspectorTab);

  const currency = useEntitlementStore((s) => s.currency);
  const canUseFullByoiAndThreshold = useEntitlementStore(
    (s) => Boolean(s.limits.canUseFullByoiAndThreshold ?? s.limits.byoi_and_threshold ?? s.limits.neural_sfm)
  );
  const canRunChaosAudit = useEntitlementStore(
    (s) => Boolean(s.limits.canRunChaosAudit ?? s.limits.chaos_audit)
  );
  const maxAgents = useEntitlementStore((s) => s.limits.max_agents);
  const openUpgradeModal = useEntitlementStore((s) => s.openUpgradeModal);

  const realism = telemetry.realism;
  const targetDemand = Math.max(crowdRange[1], telemetry.activePeople);
  const peak = telemetry.peakDensity;
  const losGrade =
    peak < 0.7 ? 'A' : peak < 1.3 ? 'B' : peak < 2.2 ? 'C' : peak < 3.2 ? 'D' : peak < 4.2 ? 'E' : 'F';
  const densityStatus =
    peak >= 4.2
      ? { tag: `LOS ${losGrade} · CRUSH`, cls: 'bg-[var(--status-fail-bg)] text-[var(--status-fail)] border-[var(--status-fail)]/40' }
      : peak >= 2.8
      ? { tag: `LOS ${losGrade} · ELEVATED`, cls: 'bg-[#D99B26]/18 text-[#B45309] dark:text-[#FBBF24] border-[#D99B26]/45' }
      : { tag: `LOS ${losGrade} · SAFE`, cls: 'bg-[var(--status-pass-bg)] text-[var(--status-pass)] border-[var(--status-pass)]/40' };

  const baselineDisplay =
    realism?.baselinePeakPplM2 ??
    manualVerification?.baselinePeakPplM2 ??
    baselinePeakBeforeFix;
  const afterDisplay =
    realism?.verifiedPeakPplM2 ??
    manualVerification?.placedPeakPplM2 ??
    (rerouteActive ? peak : null);

  const safeCap = realism?.safeCapacity ?? null;
  const chaosAudit = realism?.chaosAudit ?? null;
  const bom = realism?.hardwareBom ?? [];
  const totalUnits = bom.reduce((acc, l) => acc + l.quantity, 0);
  const totalRentInr = bom.reduce((acc, l) => acc + (l.rentInrSubtotal ?? 0), 0);
  const totalRentUsd = bom.reduce((acc, l) => acc + (l.rentUsdSubtotal ?? 0), 0);
  const firstHardwareName = bom[0]?.name.split(' ')[0] ?? 'Gear';

  const gearSummary =
    totalUnits > 0
      ? `${totalUnits}× ${firstHardwareName} · ~${
          currency === 'INR' ? `₹${totalRentInr.toLocaleString()}` : `$${totalRentUsd.toLocaleString()}`
        }/d`
      : '0 gear needed';

  const workerBusy = optimizerSimulating || chaosAuditLoading;
  const statusText = workerBusy
    ? `${optimizerProgress?.label ?? 'Solving'} (${optimizerProgress?.percent ?? 0}%)`
    : manualVerification
    ? `MANUAL · ${manualVerification.status}`
    : rerouteActive
    ? `TIER ${telemetry.activeTier} ACTIVE`
    : 'BASELINE';

  return (
    <div
      aria-label="Live crowd decision KPI strip"
      className="pointer-events-auto max-w-[calc(100%-16px)] px-3 2xl:px-4 py-1.5 rounded-xl backdrop-blur-md bg-[var(--bg-panel)]/95 border border-[var(--border-hairline)] shadow-lg flex items-center gap-3 2xl:gap-4 text-[10.5px] 2xl:text-[11px] overflow-x-auto"
    >
      {/* 1. Peak Density + Fruin Grade */}
      <div className="shrink-0 whitespace-nowrap flex flex-col leading-tight">
        <span className="text-[9px] font-mono uppercase tracking-[0.06em] text-[var(--text-muted)]">
          Peak Density
        </span>
        <div className="flex items-center gap-1.5">
          <span className="font-mono font-semibold text-[var(--text-primary)] tabular-nums">
            {baselineDisplay != null && afterDisplay != null && Math.abs(baselineDisplay - afterDisplay) >= 0.1
              ? `${baselineDisplay.toFixed(1)} → ${afterDisplay.toFixed(1)}/m²`
              : `${peak.toFixed(1)} ppl/m²`}
          </span>
          <span className={`px-1.5 py-0.5 rounded-[3px] border font-mono text-[9px] font-semibold ${densityStatus.cls}`}>
            {densityStatus.tag}
          </span>
        </div>
      </div>

      <div className="h-6 w-px bg-[var(--border-hairline)] shrink-0" aria-hidden="true" />

      {/* 2. Safe Capacity Ceiling */}
      <button
        type="button"
        onClick={() =>
          canUseFullByoiAndThreshold
            ? setTwinInspectorTab('verdict')
            : openUpgradeModal(
                'Exact Safe Capacity Ceiling & BYOI Gate-Hold Redline unlock with Event Pass ($9 / ₹399) or Venue Pro.',
                'event_pass'
              )
        }
        title={
          canUseFullByoiAndThreshold
            ? 'Open Verdict & BOM for Safe Capacity details'
            : 'Locked on Free Explorer — click to unlock Safe Capacity Ceiling'
        }
        className="shrink-0 whitespace-nowrap flex flex-col leading-tight text-left hover:opacity-80 transition"
      >
        <span className="text-[9px] font-mono uppercase tracking-[0.06em] text-[var(--text-muted)]">
          Safe Capacity
        </span>
        {!canUseFullByoiAndThreshold ? (
          <span className="font-mono text-[10px] font-semibold text-[var(--accent-thermal)] inline-flex items-center gap-1">
            <Lock className="w-2.5 h-2.5 shrink-0" />
            <span className="blur-[3px] select-none" aria-hidden="true">
              1,420
            </span>
            <span>/ {maxAgents.toLocaleString()}</span>
          </span>
        ) : safeThresholdLoading ? (
          <span className="font-mono text-[10px] text-[var(--accent-thermal)] animate-pulse">
            Solving ceiling...
          </span>
        ) : (
          <span className="font-mono font-semibold text-[var(--text-primary)] tabular-nums">
            {safeCap
              ? `${safeCap.maxSafeThreshold.toLocaleString()} / ${targetDemand.toLocaleString()}`
              : `-- / ${targetDemand.toLocaleString()}`}
          </span>
        )}
      </button>

      <div className="h-6 w-px bg-[var(--border-hairline)] shrink-0" aria-hidden="true" />

      {/* 3. Gear & Est. */}
      <button
        type="button"
        onClick={() => setTwinInspectorTab('verdict')}
        className="shrink-0 whitespace-nowrap flex flex-col leading-tight text-left hover:opacity-80 transition"
      >
        <span className="text-[9px] font-mono uppercase tracking-[0.06em] text-[var(--text-muted)]">
          Gear &amp; Est.
        </span>
        <span className="font-mono font-semibold text-[var(--text-primary)] tabular-nums">
          {gearSummary}
        </span>
      </button>

      <div className="h-6 w-px bg-[var(--border-hairline)] shrink-0" aria-hidden="true" />

      {/* 4. Resilience */}
      <button
        type="button"
        onClick={() =>
          !canRunChaosAudit
            ? openUpgradeModal(
                '4-Scenario Chaos Audit & 0–100 Venue Resilience Score unlock with Event Pass ($9 / ₹399) or Venue Pro.',
                'event_pass'
              )
            : chaosAudit
            ? setTwinInspectorTab('verdict')
            : void runChaosAudit()
        }
        title={
          !canRunChaosAudit
            ? 'Unlock 4-Scenario Chaos Audit with Event Pass or Venue Pro'
            : chaosAudit
            ? chaosAudit.summary
            : 'Click to run 4-Scenario Chaos Audit'
        }
        className="shrink-0 whitespace-nowrap flex flex-col leading-tight text-left hover:opacity-80 transition"
      >
        <span className="text-[9px] font-mono uppercase tracking-[0.06em] text-[var(--text-muted)]">
          Resilience
        </span>
        {!canRunChaosAudit ? (
          <span className="font-mono text-[10px] font-semibold text-[var(--text-secondary)] inline-flex items-center gap-1">
            <Lock className="w-2.5 h-2.5 text-[var(--accent-thermal)]" />
            <span>Pro · 4-Shock</span>
          </span>
        ) : chaosAuditLoading ? (
          <span className="font-mono text-[10px] text-[var(--accent-thermal)] animate-pulse">
            Auditing 4 shocks...
          </span>
        ) : chaosAudit ? (
          <span className="font-mono font-semibold text-[var(--text-primary)] tabular-nums flex items-center gap-1">
            <span>{chaosAudit.resilienceScore}/100</span>
            <span
              className={`px-1 py-0.2 rounded-[2px] text-[9px] ${
                chaosAudit.resilienceScore >= 75
                  ? 'bg-[var(--status-pass-bg)] text-[var(--status-pass)]'
                  : chaosAudit.resilienceScore >= 55
                  ? 'bg-[#D99B26]/18 text-[#B45309] dark:text-[#FBBF24]'
                  : 'bg-[var(--status-fail-bg)] text-[var(--status-fail)]'
              }`}
            >
              {chaosAudit.grade}
            </span>
          </span>
        ) : (
          <span className="font-mono text-[10px] font-semibold text-[var(--accent-thermal)]">
            4-Shock Audit →
          </span>
        )}
      </button>

      <div className="h-6 w-px bg-[var(--border-hairline)] shrink-0" aria-hidden="true" />

      {/* 5. Solver Status */}
      <div className="shrink-0 whitespace-nowrap flex flex-col leading-tight min-w-[96px]">
        <span className="text-[9px] font-mono uppercase tracking-[0.06em] text-[var(--text-muted)]">
          Status
        </span>
        {workerBusy ? (
          <div className="space-y-0.5">
            <span className="font-mono text-[10px] font-semibold text-[#B45309] dark:text-[#FBBF24] truncate block max-w-[165px]">
              {statusText}
            </span>
            <div className="h-1 w-full rounded-full bg-[var(--bg-surface-subtle)] overflow-hidden">
              <div
                className="h-full bg-[var(--accent-thermal)] transition-all duration-150"
                style={{ width: `${Math.max(8, optimizerProgress?.percent ?? 12)}%` }}
              />
            </div>
          </div>
        ) : (
          <span
            className={`font-mono text-[10px] font-semibold ${
              rerouteActive ? 'text-[var(--status-pass)]' : 'text-[var(--text-secondary)]'
            }`}
          >
            {statusText}
          </span>
        )}
      </div>
    </div>
  );
}
