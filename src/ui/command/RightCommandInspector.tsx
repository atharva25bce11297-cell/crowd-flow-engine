import {
  ArrowRight,
  ChevronDown,
  Flame,
  HelpCircle,
  Lock,
  PencilRuler,
  Play,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Unlock,
  Wrench,
  X,
} from 'lucide-react';
import { useState } from 'react';
import { BUDGET_TIER_META, HARDWARE_CATALOG } from '../../constants/hardwareCatalog';
import { getVendorLinksForHardware, validateVendorUrl } from '../../constants/vendorCatalog';
import { isPaidPlanTier, useEntitlementStore } from '../../store/useEntitlementStore';
import { useSimStore } from '../../store/useSimStore';
import {
  BudgetTier,
  ByoiInventoryKey,
  ManualBarrierHardwareId,
  TwinInspectorTab,
} from '../../types';

const MANUAL_CARDS: Array<{
  id: ManualBarrierHardwareId;
  title: string;
  spec: string;
  rating: string;
  safeBadge: string;
  safeTone: 'high' | 'light';
}> = [
  {
    id: 'steel_barricade',
    title: '2.0m Steel Barricade',
    spec: 'Interlocking bridge-foot panel',
    rating: '<= 4.5 ppl/m²',
    safeBadge: 'High-Load <= 4.5',
    safeTone: 'high',
  },
  {
    id: 'water_barrier',
    title: '1.5m Water Barrier',
    spec: 'Ballasted LLDPE/HDPE jersey shell',
    rating: '<= 4.5 ppl/m²',
    safeBadge: 'High-Load <= 4.5',
    safeTone: 'high',
  },
  {
    id: 'stanchion_belt',
    title: '2.0m Belt Stanchion',
    spec: 'Retractable Q-Manager post',
    rating: '< 2.5 ppl/m²',
    safeBadge: 'Light < 2.5 only',
    safeTone: 'light',
  },
  {
    id: 'directional_marshal',
    title: 'Human Marshal',
    spec: 'High-vis wayfinding pole station',
    rating: 'Any density · 0 m',
    safeBadge: 'All zones',
    safeTone: 'high',
  },
];

const BYOI_FIELDS: Array<[ByoiInventoryKey, string]> = [
  ['steel_barricade', 'Steel (2.0m)'],
  ['water_barrier', 'Water (1.5m)'],
  ['stanchion_belt', 'Belts (<2.5)'],
  ['cones_tape', 'Cones (<1.8)'],
  ['tables_planters', 'Tables (1.8m)'],
  ['directional_marshal', 'Marshals'],
];

/**
 * Decluttered 340px 3-Tab Progressive Disclosure Right Inspector:
 * [Solve] | [Place Gear] | [Verdict & BOM]
 */
export function RightCommandInspector({
  mobileOpen = false,
  onCloseMobile,
}: {
  mobileOpen?: boolean;
  onCloseMobile?: () => void;
}) {
  const twinInspectorTab = useSimStore((s) => s.twinInspectorTab);
  const setTwinInspectorTab = useSimStore((s) => s.setTwinInspectorTab);
  const rerouteActive = useSimStore((s) => s.rerouteActive);
  const optimizerSimulating = useSimStore((s) => s.optimizerSimulating);
  const optimizerProgress = useSimStore((s) => s.optimizerProgress);
  const safeThresholdLoading = useSimStore((s) => s.safeThresholdLoading);
  const chaosAuditLoading = useSimStore((s) => s.chaosAuditLoading);
  const runChaosAudit = useSimStore((s) => s.runChaosAudit);
  const optimizeForFullSurgePredictive = useSimStore((s) => s.optimizeForFullSurgePredictive);
  const deployAdaptiveRerouting = useSimStore((s) => s.deployAdaptiveRerouting);
  const reoptimizeRerouting = useSimStore((s) => s.reoptimizeRerouting);
  const applyCounterfactualReroute = useSimStore((s) => s.applyCounterfactualReroute);
  const resetBaseline = useSimStore((s) => s.resetBaseline);
  const stagedPhysicalGrid = useSimStore((s) => s.stagedPhysicalGrid);
  const nominalVerdict = useSimStore((s) => s.nominalVerdict);
  const diagnosisSummary = useSimStore((s) => s.diagnosisSummary);

  const optimizerMode = useSimStore((s) => s.optimizerMode);
  const setOptimizerMode = useSimStore((s) => s.setOptimizerMode);
  const budgetTier = useSimStore((s) => s.budgetTier);
  const setBudgetTier = useSimStore((s) => s.setBudgetTier);
  const userInventory = useSimStore((s) => s.userInventory);
  const setUserInventoryCount = useSimStore((s) => s.setUserInventoryCount);
  const applyEmptyInventoryPreset = useSimStore((s) => s.applyEmptyInventoryPreset);

  const viewportTool = useSimStore((s) => s.viewportTool);
  const setViewportTool = useSimStore((s) => s.setViewportTool);
  const selectedManualHardware = useSimStore((s) => s.selectedManualHardware);
  const setSelectedManualHardware = useSimStore((s) => s.setSelectedManualHardware);
  const manualBarrierAngleDeg = useSimStore((s) => s.manualBarrierAngleDeg);
  const cycleManualBarrierAngle = useSimStore((s) => s.cycleManualBarrierAngle);
  const manualSafetyWarning = useSimStore((s) => s.manualSafetyWarning);
  const manualVerification = useSimStore((s) => s.manualVerification);
  const verifyManualPlacement = useSimStore((s) => s.verifyManualPlacement);
  const clearManualPlacements = useSimStore((s) => s.clearManualPlacements);

  const failedExitId = useSimStore((s) => s.failedExitId);
  const failPrimaryExit = useSimStore((s) => s.failPrimaryExit);
  const restoreFailedExits = useSimStore((s) => s.restoreFailedExits);
  const clearAllHazards = useSimStore((s) => s.clearAllHazards);

  const telemetry = useSimStore((s) => s.telemetry);
  const crowdRange = useSimStore((s) => s.crowdRange);
  const setPage = useSimStore((s) => s.setPage);

  const planTier = useEntitlementStore((s) => s.planTier);
  const currency = useEntitlementStore((s) => s.currency);
  const canUseFullByoiAndThreshold = useEntitlementStore(
    (s) => Boolean(s.limits.canUseFullByoiAndThreshold ?? s.limits.byoi_and_threshold ?? s.limits.neural_sfm)
  );
  const canRunChaosAudit = useEntitlementStore(
    (s) => Boolean(s.limits.canRunChaosAudit ?? s.limits.chaos_audit)
  );
  const freeOptimizePreviewUsed = useSimStore((s) => s.freeOptimizePreviewUsed);
  const markFreeOptimizePreviewUsed = useSimStore((s) => s.markFreeOptimizePreviewUsed);
  const openUpgradeModal = useEntitlementStore((s) => s.openUpgradeModal);

  const [diagPopoverOpen, setDiagPopoverOpen] = useState(false);

  const realism = telemetry.realism;
  const diagnostics = realism?.diagnostics ?? [];
  const chaosAudit = realism?.chaosAudit ?? null;
  const manualCount = telemetry.directives.filter((d) => d.id.startsWith('manual-')).length;
  const targetDemand = Math.max(crowdRange[1], telemetry.activePeople);
  const bom = realism?.hardwareBom ?? [];

  const handleSolveFullSurge = () => {
    if (!canUseFullByoiAndThreshold) {
      if (optimizerMode === 'byoi') {
        openUpgradeModal(
          'Use Existing Gear (BYOI) constrained solver unlocks with ₹399 Event Pass ($9) or ₹200/mo Venue Pro.',
          'event_pass'
        );
        return;
      }
      if (freeOptimizePreviewUsed) {
        openUpgradeModal(
          '1 Free Optimization Preview used — Unlock unlimited 2,500+ scale optimization & Chaos Audit with ₹399 Event Pass or ₹200/mo Pro.',
          'event_pass'
        );
        return;
      }
      markFreeOptimizePreviewUsed();
    }
    void optimizeForFullSurgePredictive();
  };

  const tabs: Array<{ id: TwinInspectorTab; label: string; badge?: string }> = [
    { id: 'solve', label: 'Solve' },
    { id: 'place', label: 'Place Gear', badge: manualCount > 0 ? String(manualCount) : undefined },
    {
      id: 'verdict',
      label: 'Verdict & BOM',
      badge: bom.length > 0 ? String(bom.reduce((a, b) => a + b.quantity, 0)) : undefined,
    },
  ];

  return (
    <aside
      aria-label="Live Twin Engineering Inspector"
      className={`pointer-events-auto ${
        mobileOpen
          ? 'fixed inset-y-2 right-2 z-50 flex w-[340px] max-w-[94vw] shadow-2xl'
          : 'hidden xl:flex xl:w-[340px] relative'
      } shrink-0 h-full rounded-[6px] panel-concrete flex-col z-20 overflow-hidden`}
    >
      {/* Mobile Drawer Close */}
      {mobileOpen && onCloseMobile && (
        <div className="px-3.5 py-2 border-b border-[var(--border-hairline)] flex items-center justify-between bg-[var(--bg-surface)] shrink-0">
          <span className="text-xs font-semibold text-[var(--text-primary)]">Engineering Inspector</span>
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close Inspector"
            className="p-1 rounded-[4px] well-concrete text-[var(--text-primary)]"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* 3-Tab Switcher */}
      <div
        role="tablist"
        aria-label="Inspector workflow tabs"
        className="p-1.5 border-b border-[var(--border-hairline)] bg-[var(--bg-surface-subtle)] grid grid-cols-3 gap-1 shrink-0"
      >
        {tabs.map((t) => {
          const active = twinInspectorTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => {
                setTwinInspectorTab(t.id);
                if (t.id === 'place') {
                  if (viewportTool !== 'PLACE_CUSTOM_BARRIER') {
                    setViewportTool('PLACE_CUSTOM_BARRIER');
                  }
                } else if (viewportTool === 'PLACE_CUSTOM_BARRIER') {
                  setViewportTool('ORBIT');
                }
              }}
              className={`h-8 px-2 rounded-[4px] text-[11px] font-medium flex items-center justify-center gap-1.5 transition ${
                active
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] font-semibold shadow-sm border border-[var(--border-strong)]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              <span>{t.label}</span>
              {t.badge && (
                <span className="px-1.5 py-0.2 rounded-full bg-[var(--accent-thermal)]/15 text-[var(--accent-thermal)] font-mono text-[9.5px] font-semibold">
                  {t.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Tab Body (Fits cleanly without infinite scrolling) */}
      <div className="flex-1 min-h-0 overflow-y-auto p-3.5 space-y-3">
        {/* TAB 1: SOLVE */}
        {twinInspectorTab === 'solve' && (
          <>
            {/* 2-Option Mode Card Switch */}
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => setOptimizerMode('recommended')}
                className={`p-2.5 rounded-[5px] border text-left transition ${
                  optimizerMode === 'recommended'
                    ? 'border-[var(--accent-thermal)] bg-[var(--bg-surface-subtle)]'
                    : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)]'
                }`}
              >
                <div className="text-[11px] font-semibold text-[var(--text-primary)]">
                  Auto-Recommend Gear
                </div>
                <div className="text-[10px] text-[var(--text-muted)] mt-0.5 leading-snug">
                  Pick safest modular barriers for budget
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  if (!canUseFullByoiAndThreshold) {
                    openUpgradeModal(
                      'Use Existing Gear (BYOI) unlocks with ₹399 Event Pass ($9) or ₹200/mo Venue Pro.',
                      'event_pass'
                    );
                    return;
                  }
                  setOptimizerMode('byoi');
                }}
                className={`p-2.5 rounded-[5px] border text-left transition ${
                  optimizerMode === 'byoi' && canUseFullByoiAndThreshold
                    ? 'border-[var(--accent-thermal)] bg-[var(--bg-surface-subtle)]'
                    : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)]'
                }`}
              >
                <div className="text-[11px] font-semibold text-[var(--text-primary)] flex items-center justify-between gap-1">
                  <span>Use Existing Gear (BYOI)</span>
                  {!canUseFullByoiAndThreshold && (
                    <Lock className="w-3 h-3 text-[var(--accent-thermal)] shrink-0" />
                  )}
                </div>
                <div className="text-[10px] text-[var(--text-muted)] mt-0.5 leading-snug">
                  {canUseFullByoiAndThreshold
                    ? 'Solve strictly within gear on hand'
                    : 'Pro / Event Pass feature'}
                </div>
              </button>
            </div>

            {optimizerMode === 'recommended' ? (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-[0.06em] text-[var(--text-muted)]">
                  <span>Budget Tier</span>
                  <span className="text-[var(--text-primary)]">
                    {BUDGET_TIER_META[budgetTier].shortLabel}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-1 p-0.5 rounded-[4px] bg-[var(--bg-surface-subtle)] border border-[var(--border-hairline)]">
                  {(['low_cost', 'mid_venue', 'high_capex'] as BudgetTier[]).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setBudgetTier(t)}
                      title={BUDGET_TIER_META[t].summary}
                      className={`h-7 rounded-[3px] text-[10.5px] font-medium transition ${
                        budgetTier === t
                          ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] font-semibold shadow-sm border border-[var(--border-strong)]'
                          : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {BUDGET_TIER_META[t].shortLabel}
                    </button>
                  ))}
                </div>
                <p className="text-[10px] text-[var(--text-muted)] leading-snug">
                  {BUDGET_TIER_META[budgetTier].summary}
                </p>
              </div>
            ) : (
              <div className="p-2.5 rounded-[5px] bg-[var(--bg-surface-subtle)] border border-[var(--border-hairline)] space-y-2">
                <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-[0.05em] text-[var(--text-muted)]">
                  <span>On-Site Gear Counts</span>
                  <button
                    type="button"
                    onClick={applyEmptyInventoryPreset}
                    className="px-1.5 py-0.5 rounded-[2px] border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[9.5px] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  >
                    0 Gear
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {BYOI_FIELDS.map(([key, shortLabel]) => (
                    <label
                      key={key}
                      className="flex items-center justify-between gap-1 px-2 py-1 rounded-[3px] bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-[10.5px]"
                      title={HARDWARE_CATALOG[key].structuralRatingLabel}
                    >
                      <span className="truncate text-[var(--text-secondary)]">{shortLabel}</span>
                      <input
                        type="number"
                        min={0}
                        max={500}
                        value={userInventory[key]}
                        onChange={(e) => setUserInventoryCount(key, Number(e.target.value))}
                        className="w-11 text-right font-mono text-[10.5px] bg-transparent text-[var(--text-primary)] focus:outline-none tabular-nums"
                      />
                    </label>
                  ))}
                </div>
              </div>
            )}

            {/* Primary CTA */}
            <button
              type="button"
              disabled={optimizerSimulating}
              onClick={handleSolveFullSurge}
              className="w-full h-11 px-3 rounded-[5px] action-primary text-xs font-semibold flex items-center justify-center gap-2 transition disabled:opacity-55 shadow-sm"
            >
              {optimizerSimulating ? (
                <>
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  <span>
                    {optimizerProgress?.label ?? 'Simulating candidates...'} ({optimizerProgress?.percent ?? 0}%)
                  </span>
                </>
              ) : (
                <>
                  <span>
                    {!canUseFullByoiAndThreshold
                      ? freeOptimizePreviewUsed
                        ? 'Unlock Unlimited Full-Surge Solver'
                        : 'Optimize for Full Surge (1 Free Preview)'
                      : 'Optimize for Full Surge'}
                  </span>
                  {!canUseFullByoiAndThreshold && freeOptimizePreviewUsed ? (
                    <Lock className="w-3.5 h-3.5" />
                  ) : (
                    <ArrowRight className="w-3.5 h-3.5" />
                  )}
                </>
              )}
            </button>

            {optimizerSimulating && optimizerProgress && (
              <div className="space-y-1">
                <div className="h-1.5 w-full rounded-full bg-[var(--bg-surface-subtle)] overflow-hidden">
                  <div
                    className="h-full bg-[var(--accent-thermal)] transition-all duration-150"
                    style={{ width: `${Math.max(8, optimizerProgress.percent)}%` }}
                  />
                </div>
                <div className="flex justify-between text-[9.5px] font-mono text-[var(--text-muted)]">
                  <span>
                    Candidate {optimizerProgress.candidateIndex}/{optimizerProgress.candidateTotal}
                  </span>
                  <span>60 FPS Non-Blocking Worker</span>
                </div>
              </div>
            )}

            {/* Secondary Live Actions */}
            <div className="grid grid-cols-2 gap-1.5">
              {telemetry.realism?.interventionMode === 'BEACON_FALLBACK' && stagedPhysicalGrid ? (
                <button
                  type="button"
                  disabled={optimizerSimulating}
                  onClick={() => void applyCounterfactualReroute()}
                  className="h-8 px-2 rounded-[4px] border border-[var(--accent-thermal)]/50 bg-[var(--accent-thermal)]/10 text-[10.5px] font-semibold text-[var(--text-primary)]"
                >
                  Apply from t=0
                </button>
              ) : (
                <button
                  type="button"
                  disabled={optimizerSimulating}
                  onClick={() => void (rerouteActive ? reoptimizeRerouting() : deployAdaptiveRerouting())}
                  className="h-8 px-2 rounded-[4px] well-concrete text-[10.5px] font-medium text-[var(--text-primary)] hover:opacity-90"
                >
                  {rerouteActive ? 'Re-Analyze Live' : 'Solve Live Frame'}
                </button>
              )}

              <button
                type="button"
                onClick={failedExitId !== null ? restoreFailedExits : failPrimaryExit}
                className={`h-8 px-2 rounded-[4px] border text-[10.5px] font-mono font-semibold flex items-center justify-center gap-1 transition ${
                  failedExitId !== null
                    ? 'bg-[#E85D2A] text-[#FFFFFF] border-[#E85D2A]'
                    : 'border-[#E85D2A]/55 text-[#E85D2A] hover:bg-[#E85D2A]/10'
                }`}
              >
                {failedExitId !== null ? <Unlock className="w-3 h-3" /> : <Lock className="w-3 h-3" />}
                <span>{failedExitId !== null ? 'Restore Exit' : 'Fail Primary Exit'}</span>
              </button>
            </div>

            {/* 4-Scenario Chaos & Resilience Audit CTA */}
            {canRunChaosAudit ? (
              <button
                type="button"
                disabled={optimizerSimulating || chaosAuditLoading}
                onClick={() => void runChaosAudit()}
                className="w-full h-9 px-3 rounded-[4px] border border-[var(--border-strong)] bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-subtle)] text-[11px] font-semibold text-[var(--text-primary)] flex items-center justify-between gap-2 disabled:opacity-50"
              >
                <span>
                  {chaosAuditLoading
                    ? optimizerProgress?.label ?? 'Auditing 4 failure shocks...'
                    : 'Run Chaos Audit (4 Shocks)'}
                </span>
                <span className="font-mono text-[10px] text-[var(--accent-thermal)]">
                  {chaosAuditLoading
                    ? `${optimizerProgress?.percent ?? 0}%`
                    : chaosAudit
                    ? `${chaosAudit.resilienceScore}/100`
                    : '0–100'}
                </span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() =>
                  openUpgradeModal(
                    'Run Chaos Audit (4 Shocks: Blocked Primary Exit, 1.35× Backlog, Panic Counterflow) unlocks with Event Pass ($9 / ₹399) or Venue Pro.',
                    'event_pass'
                  )
                }
                className="w-full px-3 py-2 rounded-[4px] border border-[var(--border-strong)] bg-[var(--bg-surface-subtle)] hover:border-[var(--accent-thermal)] text-left flex items-center justify-between gap-2 transition"
              >
                <div className="min-w-0">
                  <div className="text-[11px] font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
                    <Lock className="w-3 h-3 text-[var(--accent-thermal)] shrink-0" />
                    <span>Run Chaos Audit (4 Shocks)</span>
                  </div>
                  <div className="text-[9.5px] text-[var(--text-muted)]">
                    Unlock Resilience Score &amp; exit-failure test
                  </div>
                </div>
                <span className="px-2 py-0.5 rounded-[2px] action-primary text-[9.5px] font-semibold shrink-0">
                  Unlock
                </span>
              </button>
            )}

            {rerouteActive && (
              <button
                type="button"
                onClick={resetBaseline}
                className="w-full h-7 rounded-[4px] border border-[var(--border-hairline)] text-[10.5px] font-mono text-[var(--text-muted)] hover:text-[var(--text-primary)] flex items-center justify-center gap-1.5"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Clear Deployed Barriers (Return to Baseline)</span>
              </button>
            )}

            {/* 1-Click "Why these barriers?" Popover */}
            <div className="pt-2 border-t border-[var(--border-hairline)] space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10.5px] text-[var(--text-secondary)] truncate">
                  {nominalVerdict ?? diagnosisSummary}
                </span>
                {diagnostics.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setDiagPopoverOpen((v) => !v)}
                    className="px-2 py-1 rounded-[3px] well-concrete text-[10px] font-mono text-[var(--accent-thermal)] inline-flex items-center gap-1 shrink-0"
                  >
                    <HelpCircle className="w-3 h-3" />
                    <span>Why these barriers?</span>
                  </button>
                )}
              </div>

              {diagPopoverOpen && diagnostics.length > 0 && (
                <div className="p-2 rounded-[4px] bg-[var(--bg-surface-subtle)] border border-[var(--border-strong)] space-y-1.5">
                  <div className="flex items-center justify-between text-[9.5px] font-mono text-[var(--text-muted)]">
                    <span>SOLVER DIAGNOSTICS ({diagnostics.length} TESTED)</span>
                    <button
                      type="button"
                      onClick={() => setDiagPopoverOpen(false)}
                      className="text-[var(--text-primary)]"
                    >
                      Close
                    </button>
                  </div>
                  {diagnostics.slice(0, 4).map((d) => (
                    <div
                      key={d.id}
                      className={`p-1.5 rounded-[3px] border text-[9.5px] ${
                        d.status === 'SELECTED'
                          ? 'border-[var(--status-pass)]/45 bg-[var(--status-pass-bg)]/35'
                          : 'border-[var(--border-hairline)] bg-[var(--bg-surface)]'
                      }`}
                    >
                      <div className="flex items-center justify-between font-medium text-[var(--text-primary)]">
                        <span className="truncate">{d.name}</span>
                        <span
                          className={`font-mono text-[8.5px] uppercase ${
                            d.status === 'SELECTED' ? 'text-[var(--status-pass)] font-semibold' : 'text-[var(--text-muted)]'
                          }`}
                        >
                          {d.status}
                        </span>
                      </div>
                      <div className="font-mono text-[8.5px] text-[var(--text-secondary)] mt-0.5">
                        {d.reason}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </>
        )}

        {/* TAB 2: PLACE GEAR */}
        {twinInspectorTab === 'place' && (
          <>
            <div className="flex items-center justify-between text-[10.5px]">
              <span className="text-[var(--text-secondary)]">
                Select gear &amp; click walkable floor to snap:
              </span>
              <button
                type="button"
                onClick={cycleManualBarrierAngle}
                title="Rotate orientation (R key)"
                className="h-6 px-2 rounded-[3px] well-concrete font-mono text-[10px] inline-flex items-center gap-1 text-[var(--text-primary)]"
              >
                <RotateCw className="w-3 h-3" />
                <span>{manualBarrierAngleDeg}° (R)</span>
              </button>
            </div>

            {/* 4 Miniature Hardware Cards */}
            <div className="grid grid-cols-2 gap-2">
              {MANUAL_CARDS.map((card) => {
                const active =
                  selectedManualHardware === card.id && viewportTool === 'PLACE_CUSTOM_BARRIER';
                return (
                  <button
                    key={card.id}
                    type="button"
                    onClick={() => {
                      setSelectedManualHardware(card.id);
                      setViewportTool('PLACE_CUSTOM_BARRIER');
                    }}
                    className={`p-2.5 rounded-[5px] border text-left space-y-1 transition ${
                      active
                        ? 'border-[var(--accent-thermal)] bg-[var(--accent-thermal)]/10 shadow-sm'
                        : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)]'
                    }`}
                  >
                    <div className="text-[11px] font-semibold text-[var(--text-primary)] leading-tight">
                      {card.title}
                    </div>
                    <div className="text-[9.5px] text-[var(--text-muted)] leading-snug">
                      {card.spec}
                    </div>
                    <span
                      className={`inline-block px-1.5 py-0.5 rounded-[2px] font-mono text-[9px] font-semibold ${
                        card.safeTone === 'high'
                          ? 'bg-[var(--status-pass-bg)]/60 text-[var(--status-pass)]'
                          : 'bg-[#D99B26]/18 text-[#B45309] dark:text-[#FBBF24]'
                      }`}
                    >
                      {card.safeBadge}
                    </span>
                  </button>
                );
              })}
            </div>

            {manualSafetyWarning && (
              <div className="p-2 rounded-[4px] border border-[#D99B26]/50 bg-[#D99B26]/12 text-[10px] font-mono text-[#B45309] dark:text-[#FBBF24]">
                {manualSafetyWarning}
              </div>
            )}

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={manualCount === 0 || optimizerSimulating}
                onClick={() => void verifyManualPlacement()}
                className="flex-1 h-10 px-3 rounded-[5px] action-primary text-xs font-semibold flex items-center justify-center gap-1.5 disabled:opacity-45"
              >
                <Play className="w-3.5 h-3.5" />
                <span>
                  {optimizerSimulating
                    ? `Testing (${optimizerProgress?.percent ?? 0}%)...`
                    : `Test My Placement (${manualCount})`}
                </span>
              </button>
              {manualCount > 0 && (
                <button
                  type="button"
                  onClick={clearManualPlacements}
                  className="h-10 px-2.5 rounded-[5px] well-concrete text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                >
                  Clear
                </button>
              )}
            </div>

            {manualVerification && (
              <div
                className={`p-2.5 rounded-[4px] border text-[10.5px] space-y-1 ${
                  manualVerification.status === 'HELPFUL'
                    ? 'border-[var(--status-pass)]/50 bg-[var(--status-pass-bg)]/50 text-[var(--status-pass)]'
                    : manualVerification.status === 'PARTIAL'
                    ? 'border-[#D99B26]/55 bg-[#D99B26]/12 text-[#B45309] dark:text-[#FBBF24]'
                    : manualVerification.status === 'HARMFUL'
                    ? 'border-[var(--status-fail)]/50 bg-[var(--status-fail-bg)]/50 text-[var(--status-fail)]'
                    : 'border-[var(--border-strong)] bg-[var(--bg-surface-subtle)] text-[var(--text-primary)]'
                }`}
              >
                <div className="font-semibold">{manualVerification.headline}</div>
                <div className="opacity-90">{manualVerification.guidance}</div>
              </div>
            )}

            {/* Quick Floor Authoring Shortcuts (replaces removed LeftToolRail) */}
            <div className="pt-2 border-t border-[var(--border-hairline)] space-y-1.5">
              <span className="text-[9.5px] font-mono uppercase tracking-[0.06em] text-[var(--text-muted)]">
                Additional Floor Tools
              </span>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    setViewportTool(viewportTool === 'DRAW_BARRIER' ? 'ORBIT' : 'DRAW_BARRIER')
                  }
                  className={`h-7 px-2 rounded-[4px] border text-[10.5px] flex items-center justify-center gap-1 ${
                    viewportTool === 'DRAW_BARRIER'
                      ? 'border-[var(--accent-thermal)] bg-[var(--accent-thermal)]/15 text-[var(--text-primary)] font-semibold'
                      : 'border-[var(--border-hairline)] well-concrete text-[var(--text-secondary)]'
                  }`}
                >
                  <PencilRuler className="w-3 h-3" />
                  <span>Draw Line</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    telemetry.hazardCount > 0
                      ? clearAllHazards()
                      : setViewportTool(viewportTool === 'HAZARD' ? 'ORBIT' : 'HAZARD')
                  }
                  className={`h-7 px-2 rounded-[4px] border text-[10.5px] flex items-center justify-center gap-1 ${
                    viewportTool === 'HAZARD'
                      ? 'border-[var(--status-fail)] bg-[var(--status-fail-bg)] text-[var(--status-fail)] font-semibold'
                      : 'border-[var(--border-hairline)] well-concrete text-[var(--text-secondary)]'
                  }`}
                >
                  <Flame className="w-3 h-3" />
                  <span>{telemetry.hazardCount > 0 ? `Clear Hazards (${telemetry.hazardCount})` : 'Drop Hazard'}</span>
                </button>
              </div>
            </div>
          </>
        )}

        {/* TAB 3: VERDICT & BOM */}
        {twinInspectorTab === 'verdict' && (
          <>
            {manualVerification && (
              <div
                className={`p-2.5 rounded-[5px] border text-[10.5px] space-y-1 ${
                  manualVerification.status === 'HELPFUL'
                    ? 'border-[var(--status-pass)]/50 bg-[var(--status-pass-bg)]/50 text-[var(--status-pass)]'
                    : manualVerification.status === 'PARTIAL'
                    ? 'border-[#D99B26]/55 bg-[#D99B26]/12 text-[#B45309] dark:text-[#FBBF24]'
                    : manualVerification.status === 'HARMFUL'
                    ? 'border-[var(--status-fail)]/50 bg-[var(--status-fail-bg)]/50 text-[var(--status-fail)]'
                    : 'border-[var(--border-strong)] bg-[var(--bg-surface-subtle)] text-[var(--text-primary)]'
                }`}
              >
                <div className="font-semibold">{manualVerification.headline}</div>
                <div className="opacity-90">{manualVerification.guidance}</div>
              </div>
            )}

            {/* Operational Verdict Card */}
            <div className="p-3 rounded-[5px] border border-[var(--border-hairline)] bg-[var(--bg-surface-subtle)] space-y-2 text-[11px]">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[9.5px] uppercase tracking-[0.06em] text-[var(--text-muted)]">
                  OPERATIONAL VERDICT
                </span>
                {realism?.verifiedPeakPplM2 != null && (
                  <span
                    className={`px-1.5 py-0.5 rounded-[2px] font-mono text-[9px] font-semibold uppercase ${
                      realism.verifiedPeakPplM2 < 3.5 && !(realism.safeCapacity?.exceedsSafeThreshold ?? false)
                        ? 'bg-[var(--status-pass-bg)] text-[var(--status-pass)]'
                        : 'bg-[#D99B26]/18 text-[#B45309] dark:text-[#FBBF24]'
                    }`}
                  >
                    {realism.verifiedPeakPplM2 < 3.5 && !(realism.safeCapacity?.exceedsSafeThreshold ?? false)
                      ? 'PASS'
                      : 'GATE-HOLD NEEDED'}
                  </span>
                )}
              </div>

              <div className="font-medium text-[var(--text-primary)]">
                {rerouteActive
                  ? (() => {
                      const totalBomUnits = bom.reduce((a, l) => a + l.quantity, 0);
                      const supportIds = new Set(['overhead_truss', 'directional_marshal']);
                      const barrierUnits = bom
                        .filter((l) => !supportIds.has(l.hardwareId))
                        .reduce((a, l) => a + l.quantity, 0);
                      const supportUnits = totalBomUnits - barrierUnits;
                      const unitSummary =
                        totalBomUnits === 0
                          ? `${telemetry.directives.length} markers`
                          : supportUnits > 0
                          ? `${barrierUnits} barrier${barrierUnits === 1 ? '' : 's'} · ${supportUnits} support (${totalBomUnits} units)`
                          : `${barrierUnits} barrier${barrierUnits === 1 ? '' : 's'} (${totalBomUnits} units)`;
                      return `${realism?.assemblyName ?? 'Manual / Adaptive Layout'} — ${unitSummary}`;
                    })()
                  : 'Baseline Flow — Run Solve or Place Gear'}
              </div>

              {realism?.baselinePeakPplM2 != null && realism.verifiedPeakPplM2 != null && (
                <div className="font-mono text-[10.5px] text-[var(--status-pass)] tabular-nums">
                  Peak {realism.baselinePeakPplM2.toFixed(1)} → {realism.verifiedPeakPplM2.toFixed(1)} ppl/m² (-
                  {Math.abs(realism.verifiedDeltaPct ?? 0).toFixed(0)}%)
                </div>
              )}

              {/* Safe Capacity Redline */}
              <div className="pt-2 border-t border-[var(--border-hairline)] space-y-1">
                <div className="flex items-center justify-between font-mono text-[10.5px] tabular-nums">
                  <span className="text-[var(--text-secondary)]">Safe Capacity Ceiling:</span>
                  {!canUseFullByoiAndThreshold ? (
                    <button
                      type="button"
                      onClick={() =>
                        openUpgradeModal(
                          'Exact Safe Capacity Ceiling & BYOI Gate-Hold Redline unlock with Event Pass ($9 / ₹399) or Venue Pro.',
                          'event_pass'
                        )
                      }
                      className="inline-flex items-center gap-1 font-semibold text-[var(--accent-thermal)] hover:underline"
                    >
                      <Lock className="w-2.5 h-2.5" />
                      <span className="blur-[3px] select-none" aria-hidden="true">
                        1,420
                      </span>
                      <span>Unlock</span>
                    </button>
                  ) : safeThresholdLoading ? (
                    <span className="text-[var(--accent-thermal)] animate-pulse">
                      Calculating safe ceiling...
                    </span>
                  ) : (
                    <span className="font-semibold text-[var(--text-primary)]">
                      {realism?.safeCapacity
                        ? `${realism.safeCapacity.maxSafeThreshold.toLocaleString()} / ${targetDemand.toLocaleString()}`
                        : '--'}
                    </span>
                  )}
                </div>

                {canUseFullByoiAndThreshold && realism?.safeCapacity?.exceedsSafeThreshold && (
                  <div className="p-2 rounded-[3px] bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-[10px] space-y-1">
                    <div className="font-semibold text-[var(--text-primary)]">
                      Zero-Cost Gate-Hold ({currency === 'INR' ? '₹0' : '$0'})
                    </div>
                    <div className="text-[var(--text-secondary)]">
                      Hold outer turnstiles at {realism.safeCapacity.maxSafeThreshold.toLocaleString()} ppl; release in 3–5 min waves.
                    </div>
                  </div>
                )}

                {realism?.upgradeDelta && (
                  <div className="p-2 rounded-[3px] bg-[var(--bg-surface)] border border-[var(--border-strong)] text-[10px] space-y-1">
                    <div className="font-semibold text-[var(--accent-thermal)]">Hardware Upgrade Delta</div>
                    {isPaidPlanTier(planTier) ? (
                      <div className="text-[var(--text-secondary)]">
                        +{realism.upgradeDelta.additionalUnits} ×{' '}
                        {HARDWARE_CATALOG[realism.upgradeDelta.hardwareId].shortName} →{' '}
                        <strong>{realism.upgradeDelta.projectedSafeThreshold.toLocaleString()}</strong> safe ppl
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => openUpgradeModal('Unlock exact Hardware Upgrade Delta with Pro')}
                        className="text-[var(--accent-thermal)] font-semibold hover:underline"
                      >
                        Unlock Pro for exact upgrade delta →
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* 4-Scenario Chaos & Resilience Audit Table */}
            <div className="p-2.5 rounded-[5px] border border-[var(--border-hairline)] bg-[var(--bg-surface-subtle)] space-y-2 text-[10.5px]">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[9.5px] uppercase tracking-[0.06em] text-[var(--text-muted)]">
                  4-SCENARIO CHAOS AUDIT
                </span>
                {!canRunChaosAudit ? (
                  <button
                    type="button"
                    onClick={() =>
                      openUpgradeModal(
                        'Run Chaos Audit (4 Shocks: Blocked Primary Exit, 1.35× Backlog, Panic Counterflow) unlocks with Event Pass ($9 / ₹399) or Venue Pro.',
                        'event_pass'
                      )
                    }
                    className="px-2 py-0.5 rounded-[3px] well-concrete font-mono text-[9.5px] text-[var(--accent-thermal)] inline-flex items-center gap-1"
                  >
                    <Lock className="w-2.5 h-2.5" />
                    <span>Unlock Audit</span>
                  </button>
                ) : chaosAudit ? (
                  <span
                    className={`px-1.5 py-0.5 rounded-[2px] font-mono text-[9.5px] font-semibold ${
                      chaosAudit.resilienceScore >= 75
                        ? 'bg-[var(--status-pass-bg)] text-[var(--status-pass)]'
                        : chaosAudit.resilienceScore >= 55
                        ? 'bg-[#D99B26]/18 text-[#B45309] dark:text-[#FBBF24]'
                        : 'bg-[var(--status-fail-bg)] text-[var(--status-fail)]'
                    }`}
                  >
                    RESILIENCE {chaosAudit.resilienceScore}/100 ({chaosAudit.grade})
                  </span>
                ) : (
                  <button
                    type="button"
                    disabled={chaosAuditLoading || optimizerSimulating}
                    onClick={() => void runChaosAudit()}
                    className="px-2 py-0.5 rounded-[3px] well-concrete font-mono text-[9.5px] text-[var(--accent-thermal)]"
                  >
                    {chaosAuditLoading ? 'Running...' : 'Run Audit'}
                  </button>
                )}
              </div>

              {chaosAudit ? (
                <div className="space-y-1.5">
                  <div className="space-y-1">
                    {chaosAudit.scenarios.map((sc) => (
                      <div
                        key={sc.id}
                        className="px-2 py-1 rounded-[3px] bg-[var(--bg-surface)] border border-[var(--border-hairline)] flex items-center justify-between gap-2 text-[10px]"
                      >
                        <div className="min-w-0">
                          <div className="font-medium text-[var(--text-primary)] truncate">
                            {sc.title}
                          </div>
                          <div className="text-[9px] text-[var(--text-muted)] truncate">
                            {sc.shockSummary}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0 font-mono tabular-nums">
                          <span className="text-[var(--text-primary)]">
                            {sc.peakDensityPplM2.toFixed(1)}
                          </span>
                          <span
                            className={`px-1 py-0.2 rounded-[2px] text-[8.5px] font-semibold ${
                              sc.status === 'PASS'
                                ? 'bg-[var(--status-pass-bg)] text-[var(--status-pass)]'
                                : sc.status === 'WARN'
                                ? 'bg-[#D99B26]/18 text-[#B45309] dark:text-[#FBBF24]'
                                : 'bg-[var(--status-fail-bg)] text-[var(--status-fail)]'
                            }`}
                          >
                            {sc.status}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className="text-[9.5px] text-[var(--text-secondary)]">
                    <strong>Weakest Shock:</strong> {chaosAudit.weakestScenarioTitle}
                  </div>
                  {chaosAudit.recommendation && (
                    <div className="p-1.5 rounded-[3px] border border-[#D99B26]/45 bg-[#D99B26]/10 text-[9.5px] text-[#B45309] dark:text-[#FBBF24]">
                      {chaosAudit.recommendation}
                    </div>
                  )}
                  <button
                    type="button"
                    disabled={chaosAuditLoading || optimizerSimulating}
                    onClick={() => void runChaosAudit()}
                    className="w-full h-7 rounded-[3px] well-concrete font-mono text-[9.5px] text-[var(--text-primary)]"
                  >
                    {chaosAuditLoading ? optimizerProgress?.label ?? 'Re-running shocks...' : 'Re-Run 4-Shock Chaos Audit'}
                  </button>
                </div>
              ) : (
                <div className="text-[10px] text-[var(--text-muted)]">
                  Stress-test this layout against a blocked primary exit, 1.35× backlog, and panic counterflow.
                </div>
              )}
            </div>

            {/* Itemized BOM Summary */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-[0.06em] text-[var(--text-muted)]">
                <span className="flex items-center gap-1">
                  <Wrench className="w-3 h-3 text-[var(--accent-thermal)]" />
                  <span>Modular Hardware BOM</span>
                </span>
                <span>
                  {(() => {
                    const totalBomUnits = bom.reduce((a, l) => a + l.quantity, 0);
                    if (totalBomUnits === 0) return '0 units';
                    const supportIds = new Set(['overhead_truss', 'directional_marshal']);
                    const barrierUnits = bom
                      .filter((l) => !supportIds.has(l.hardwareId))
                      .reduce((a, l) => a + l.quantity, 0);
                    const supportUnits = totalBomUnits - barrierUnits;
                    return supportUnits > 0
                      ? `${barrierUnits} barriers · ${supportUnits} support (${totalBomUnits} units)`
                      : `${totalBomUnits} units`;
                  })()}
                </span>
              </div>

              {bom.length === 0 ? (
                <div className="p-2.5 rounded-[4px] bg-[var(--bg-surface-subtle)] border border-[var(--border-hairline)] text-[10.5px] text-[var(--text-muted)]">
                  No barriers deployed yet. Run Solve or Place Gear to generate your BOM.
                </div>
              ) : (
                <div className="space-y-1">
                  {bom.map((line) => {
                    const rentalLink = getVendorLinksForHardware(line.hardwareId, currency).find(
                      (l) => l.kind === 'rental' && validateVendorUrl(l.url)
                    );
                    return (
                      <div
                        key={line.hardwareId}
                        className="p-2 rounded-[4px] bg-[var(--bg-surface)] border border-[var(--border-hairline)] flex items-center justify-between gap-2 text-[10.5px]"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold text-[var(--text-primary)] truncate">
                            {line.quantity}× {HARDWARE_CATALOG[line.hardwareId].shortName}
                          </div>
                          <div className="font-mono text-[9.5px] text-[var(--text-muted)]">
                            {currency === 'INR'
                              ? line.rentInrSubtotal !== null
                                ? `~₹${line.rentInrSubtotal.toLocaleString()}/day`
                                : 'RFQ'
                              : line.rentUsdSubtotal !== null
                              ? `~$${line.rentUsdSubtotal.toLocaleString()}/day`
                              : 'RFQ'}
                          </div>
                        </div>
                        {rentalLink &&
                          (canUseFullByoiAndThreshold ? (
                            <a
                              href={rentalLink.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="px-2 py-1 rounded-[3px] well-concrete text-[9.5px] font-mono text-[var(--accent-thermal)] hover:opacity-85 shrink-0"
                            >
                              Rentals
                            </a>
                          ) : (
                            <button
                              type="button"
                              onClick={() =>
                                openUpgradeModal(
                                  'Verified Vendor Buy/Rental Links unlock with ₹399 Event Pass ($9) or ₹200/mo Venue Pro.',
                                  'event_pass'
                                )
                              }
                              className="px-2 py-1 rounded-[3px] well-concrete text-[9.5px] font-mono text-[var(--accent-thermal)] inline-flex items-center gap-1 shrink-0"
                            >
                              <Lock className="w-2.5 h-2.5" />
                              <span>Rentals</span>
                            </button>
                          ))}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* 1-Click Pipeline Handoffs */}
            <div className="space-y-1.5 pt-1">
              <button
                type="button"
                onClick={() => setPage('GEAR')}
                className="w-full h-8 px-3 rounded-[4px] border border-[var(--border-strong)] bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-subtle)] text-[11px] font-semibold text-[var(--text-primary)] flex items-center justify-center gap-1.5"
              >
                <span>Compare Lowest Prices &amp; Local Rentals</span>
              </button>
              <button
                type="button"
                onClick={() => setPage('REPORTS')}
                className="w-full h-9 px-3 rounded-[4px] action-primary text-xs font-semibold flex items-center justify-center gap-1.5"
              >
                <span>Open Full Crew Sheet</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Collapsible Solver Diagnostics */}
            {diagnostics.length > 0 && (
              <div className="pt-1 border-t border-[var(--border-hairline)]">
                <button
                  type="button"
                  onClick={() => setDiagPopoverOpen((v) => !v)}
                  className="w-full flex items-center justify-between text-[10px] font-mono text-[var(--text-muted)] hover:text-[var(--text-primary)] py-1"
                >
                  <span>Solver Diagnostics ({diagnostics.length} candidates)</span>
                  <ChevronDown
                    className={`w-3 h-3 transition-transform ${diagPopoverOpen ? 'rotate-180' : ''}`}
                  />
                </button>
                {diagPopoverOpen && (
                  <div className="mt-1 space-y-1">
                    {diagnostics.slice(0, 4).map((d) => (
                      <div
                        key={d.id}
                        className="p-1.5 rounded-[3px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[9px]"
                      >
                        <div className="flex justify-between font-medium text-[var(--text-primary)]">
                          <span className="truncate">{d.name}</span>
                          <span className="font-mono uppercase">{d.status}</span>
                        </div>
                        <div className="font-mono text-[var(--text-secondary)]">{d.reason}</div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </aside>
  );
}
