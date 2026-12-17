import { ArrowRight, Calculator, ExternalLink, Lock, ShieldAlert, ShieldCheck, Wrench } from 'lucide-react';
import { useMemo } from 'react';
import {
  BUDGET_TIER_META,
  buildBomFromDirectives,
  HARDWARE_CATALOG,
} from '../../constants/hardwareCatalog';
import {
  PROCUREMENT_DISCLOSURE,
  getVendorLinksForHardware,
  validateVendorUrl,
} from '../../constants/vendorCatalog';
import { useEntitlementStore } from '../../store/useEntitlementStore';
import { useProjectStore } from '../../store/useProjectStore';
import { simEngine, useSimStore } from '../../store/useSimStore';
import { BudgetTier, ByoiInventoryKey } from '../../types';
import { Button } from '../shared';

const BYOI_LABELS: Array<{ key: ByoiInventoryKey; label: string; rating: string }> = [
  { key: 'steel_barricade', label: '2.0m Steel Barricade', rating: '<= 4.5 ppl/m²' },
  { key: 'water_barrier', label: '1.5m Water Barrier', rating: '<= 4.5 ppl/m²' },
  { key: 'stanchion_belt', label: '2.0m Belt Stanchion', rating: '< 2.5 ppl/m²' },
  { key: 'cones_tape', label: 'Cones + Caution Tape', rating: '< 1.8 ppl/m²' },
  { key: 'tables_planters', label: '1.8m Tables / Planters', rating: '< 2.5 ppl/m²' },
  { key: 'directional_marshal', label: 'Human Marshal + Pole', rating: 'Any density' },
];

/**
 * Stage 3 (/app/gear): Gear & Budget Configurator
 * Dedicated BYOI inventory planner, Safe Capacity vs Target Crowd gauge,
 * Hardware Upgrade Delta, and allowlisted regional Buy/Rent procurement table.
 */
export function GearBudgetView() {
  const projects = useProjectStore((s) => s.projects);
  const activeProjectId = useProjectStore((s) => s.activeProjectId);

  const optimizerMode = useSimStore((s) => s.optimizerMode);
  const setOptimizerMode = useSimStore((s) => s.setOptimizerMode);
  const budgetTier = useSimStore((s) => s.budgetTier);
  const setBudgetTier = useSimStore((s) => s.setBudgetTier);
  const userInventory = useSimStore((s) => s.userInventory);
  const setUserInventoryCount = useSimStore((s) => s.setUserInventoryCount);
  const applyEmptyInventoryPreset = useSimStore((s) => s.applyEmptyInventoryPreset);
  const crowdRange = useSimStore((s) => s.crowdRange);
  const telemetry = useSimStore((s) => s.telemetry);
  const safeThresholdLoading = useSimStore((s) => s.safeThresholdLoading);
  const computeVenueSafeCapacity = useSimStore((s) => s.computeVenueSafeCapacity);
  const optimizeForFullSurgePredictive = useSimStore((s) => s.optimizeForFullSurgePredictive);
  const optimizerSimulating = useSimStore((s) => s.optimizerSimulating);
  const optimizerProgress = useSimStore((s) => s.optimizerProgress);
  const inventoryDirty = useSimStore((s) => s.inventoryDirty);
  const setPage = useSimStore((s) => s.setPage);

  const currency = useEntitlementStore((s) => s.currency);
  const setCurrency = useEntitlementStore((s) => s.setCurrency);
  const canUseFullByoiAndThreshold = useEntitlementStore(
    (s) => Boolean(s.limits.canUseFullByoiAndThreshold ?? s.limits.byoi_and_threshold ?? s.limits.neural_sfm)
  );
  const maxAgents = useEntitlementStore((s) => s.limits.max_agents);
  const openUpgradeModal = useEntitlementStore((s) => s.openUpgradeModal);

  const activeProject = projects.find((p) => p.id === activeProjectId) ?? projects[0];
  const realism = telemetry.realism;
  const safeCapacity = realism?.safeCapacity ?? null;
  const upgradeDelta = realism?.upgradeDelta ?? null;
  const targetDemand = Math.max(crowdRange[1], telemetry.activePeople, 600);

  const effectiveBom = useMemo(() => {
    if (realism?.hardwareBom && realism.hardwareBom.length > 0) return realism.hardwareBom;
    if (simEngine.directives.length > 0) return buildBomFromDirectives(simEngine.directives);
    return [];
  }, [realism?.hardwareBom, telemetry.directives.length]);

  const totals = useMemo(() => {
    return effectiveBom.reduce(
      (acc, l) => ({
        units: acc.units + l.quantity,
        rentUsd: acc.rentUsd + (l.rentUsdSubtotal ?? 0),
        rentInr: acc.rentInr + (l.rentInrSubtotal ?? 0),
        buyUsd: acc.buyUsd + (l.buyUsdSubtotal ?? 0),
        buyInr: acc.buyInr + (l.buyInrSubtotal ?? 0),
      }),
      { units: 0, rentUsd: 0, rentInr: 0, buyUsd: 0, buyInr: 0 }
    );
  }, [effectiveBom]);

  const comfortablePct = safeCapacity
    ? Math.min(100, Math.round((safeCapacity.comfortableCapacity / Math.max(1, targetDemand)) * 100))
    : 45;
  const safePct = safeCapacity
    ? Math.min(100, Math.round((safeCapacity.maxSafeThreshold / Math.max(1, targetDemand)) * 100))
    : 65;

  return (
    <div className="h-full overflow-y-auto bg-[var(--bg-canvas)] p-6 xl:p-8">
      <div className="max-w-[1380px] mx-auto space-y-6">
        <header className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--border-hairline)] pb-5">
          <div className="space-y-1">
            <div className="text-[11px] font-mono uppercase tracking-[0.10em] text-[var(--accent-thermal)]">
              STAGE 3 · GEAR, BYOI &amp; PROCUREMENT BUDGET
            </div>
            <h1 className="text-2xl sm:text-3xl font-semibold tracking-[-0.03em] text-[var(--text-primary)]">
              Hardware &amp; Safe Capacity — {activeProject?.name ?? simEngine.grid.name}
            </h1>
            <p className="text-xs sm:text-sm text-[var(--text-secondary)]">
              Configure equipment you already own (BYOI) or target budget, verify your Safe Capacity Ceiling, and compare regional Buy/Rent pricing.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex p-0.5 rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-surface-subtle)] text-[11px] font-mono">
              {(['USD', 'INR'] as const).map((cur) => (
                <button
                  key={cur}
                  type="button"
                  onClick={() => setCurrency(cur)}
                  className={`px-2.5 py-1 rounded-[3px] transition ${
                    currency === cur
                      ? 'bg-[var(--action-primary)] text-[var(--action-primary-text)] font-semibold'
                      : 'text-[var(--text-muted)]'
                  }`}
                >
                  {cur === 'INR' ? '₹ INR' : '$ USD'}
                </button>
              ))}
            </div>

            <Button
              intent="ghost"
              className="h-9 px-3.5 text-xs"
              onClick={() => {
                setPage('TWIN');
                void optimizeForFullSurgePredictive();
              }}
              disabled={optimizerSimulating}
            >
              <span>{optimizerSimulating ? 'Solving...' : 'Re-Solve in 3D Twin'}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Button>

            <Button intent="primary" className="h-9 px-4 text-xs" onClick={() => setPage('REPORTS')}>
              <span>Open 4. Crew Field Sheet</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Button>
          </div>
        </header>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left: Safe Capacity Gauge + Upgrade Delta + Mode/BYOI Configurator */}
          <section className="lg:col-span-5 space-y-4">
            {/* Safe Capacity vs Target Crowd Visual Gauge */}
            <div className="rounded-[6px] panel-concrete p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="text-[10.5px] font-mono uppercase tracking-[0.08em] text-[var(--text-muted)]">
                    SAFE CAPACITY CEILING VS. SURGE DEMAND
                  </div>
                  <h2 className="text-base font-semibold text-[var(--text-primary)] mt-0.5">
                    {!canUseFullByoiAndThreshold ? (
                      <span className="inline-flex items-center gap-1.5">
                        <Lock className="w-3.5 h-3.5 text-[var(--accent-thermal)]" />
                        <span className="blur-[3px] select-none" aria-hidden="true">
                          1,420
                        </span>
                        <span>/ {maxAgents.toLocaleString()} ppl (Free Cap)</span>
                      </span>
                    ) : safeThresholdLoading ? (
                      'Calculating safe ceiling...'
                    ) : safeCapacity ? (
                      `${safeCapacity.maxSafeThreshold.toLocaleString()} / ${targetDemand.toLocaleString()} ppl`
                    ) : (
                      `Target Surge: ${targetDemand.toLocaleString()} ppl`
                    )}
                  </h2>
                </div>
                {canUseFullByoiAndThreshold ? (
                  <button
                    type="button"
                    disabled={safeThresholdLoading}
                    onClick={() => void computeVenueSafeCapacity()}
                    className="px-2.5 py-1.5 rounded-[4px] well-concrete text-[11px] font-mono text-[var(--text-primary)] hover:opacity-85 flex items-center gap-1.5 disabled:opacity-50"
                  >
                    <Calculator className="w-3.5 h-3.5 text-[var(--accent-thermal)]" />
                    <span>{safeThresholdLoading ? 'Solving...' : 'Recalculate'}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() =>
                      openUpgradeModal(
                        'Exact Safe Capacity Ceiling & BYOI Gate-Hold Redline unlock with ₹399 Event Pass ($9) or ₹200/mo Venue Pro.',
                        'event_pass'
                      )
                    }
                    className="px-2.5 py-1.5 rounded-[4px] action-primary text-[11px] font-semibold flex items-center gap-1.5"
                  >
                    <Lock className="w-3 h-3" />
                    <span>Unlock Ceiling</span>
                  </button>
                )}
              </div>

              {/* Visual Progress Bar */}
              <div className="space-y-2">
                <div className="h-3.5 w-full rounded-full bg-[var(--bg-surface-subtle)] border border-[var(--border-hairline)] overflow-hidden relative">
                  <div
                    className="h-full bg-[var(--status-pass)]/80 transition-all duration-300"
                    style={{ width: `${comfortablePct}%` }}
                    title={`Comfortable (<=2.5 ppl/m²): ${safeCapacity?.comfortableCapacity ?? '--'}`}
                  />
                  <div
                    className="h-full bg-[#D99B26]/80 absolute top-0 transition-all duration-300"
                    style={{
                      left: `${comfortablePct}%`,
                      width: `${Math.max(0, safePct - comfortablePct)}%`,
                    }}
                    title={`Gate-Hold Redline (<3.5 ppl/m²): ${safeCapacity?.maxSafeThreshold ?? '--'}`}
                  />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-[10.5px] font-mono tabular-nums text-[var(--text-secondary)]">
                  <span className="flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-[var(--status-pass)]" />
                    Comfortable (≤2.5): {safeCapacity ? safeCapacity.comfortableCapacity.toLocaleString() : '--'}
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-[#D99B26]" />
                    Redline (&lt;3.5): {safeCapacity ? safeCapacity.maxSafeThreshold.toLocaleString() : '--'}
                  </span>
                  <span>Demand: {targetDemand.toLocaleString()}</span>
                </div>
              </div>

              {safeCapacity?.exceedsSafeThreshold ? (
                <div className="p-3 rounded-[4px] border border-[#D99B26]/50 bg-[#D99B26]/10 text-xs space-y-1">
                  <div className="font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
                    <ShieldAlert className="w-4 h-4 text-[#D99B26]" />
                    <span>
                      Exceeds Safe Threshold — Hold gates at {safeCapacity.maxSafeThreshold.toLocaleString()} ppl
                    </span>
                  </div>
                  <p className="text-[11px] text-[var(--text-secondary)]">
                    Zero-Cost Control ({currency === 'INR' ? '₹0' : '$0'}): Release crowd in staggered 3–5 min waves or add modular barriers below.
                  </p>
                </div>
              ) : safeCapacity ? (
                <div className="p-3 rounded-[4px] border border-[var(--status-pass)]/45 bg-[var(--status-pass-bg)]/45 text-xs text-[var(--status-pass)] flex items-center gap-2 font-medium">
                  <ShieldCheck className="w-4 h-4 shrink-0" />
                  <span>Active layout handles full {targetDemand.toLocaleString()} surge below 3.5 ppl/m².</span>
                </div>
              ) : (
                <p className="text-xs text-[var(--text-muted)]">
                  Click <strong>Recalculate</strong> or run <strong>Optimize for Full Surge</strong> in Stage 2 to solve your exact safe headcount threshold.
                </p>
              )}

              {/* Hardware Upgrade Delta */}
              {(upgradeDelta || !canUseFullByoiAndThreshold) && (
                <div className="relative rounded-[4px] border border-[var(--border-strong)] bg-[var(--bg-surface)] p-3 space-y-1.5 overflow-hidden">
                  <div className="text-[10px] font-mono uppercase tracking-[0.06em] text-[var(--accent-thermal)] font-semibold">
                    HARDWARE UPGRADE DELTA
                  </div>
                  {canUseFullByoiAndThreshold && upgradeDelta ? (
                    <>
                      <div className="text-xs text-[var(--text-primary)] font-medium">
                        Add +{upgradeDelta.additionalUnits} × {upgradeDelta.unitLengthM.toFixed(1)}m{' '}
                        {HARDWARE_CATALOG[upgradeDelta.hardwareId].shortName} → raises Safe Capacity{' '}
                        {upgradeDelta.previousSafeThreshold.toLocaleString()} →{' '}
                        <strong>{upgradeDelta.projectedSafeThreshold.toLocaleString()}</strong> ppl
                      </div>
                      <div className="text-[11px] font-mono text-[var(--text-secondary)]">
                        Est.{' '}
                        {currency === 'INR'
                          ? `₹${(upgradeDelta.rentInrSubtotal ?? 0).toLocaleString()}/day rent`
                          : `$${(upgradeDelta.rentUsdSubtotal ?? 0).toLocaleString()}/day rent`}
                      </div>
                    </>
                  ) : (
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-secondary)]">
                      <div className="flex items-center gap-2 min-w-0">
                        <Lock className="w-3.5 h-3.5 text-[var(--accent-thermal)] shrink-0" />
                        <span className="truncate">
                          <span className="blur-[2.5px] select-none mr-1" aria-hidden="true">
                            +4 × 2.0m Steel → 2,180 ppl
                          </span>
                          Exact missing gear ROI &amp; upgrade delta
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          openUpgradeModal(
                            'Unlock Hardware Upgrade Delta & exact ROI with ₹399 Event Pass ($9) or ₹200/mo Venue Pro.',
                            'event_pass'
                          )
                        }
                        className="px-2.5 py-1 rounded-[3px] action-primary text-[11px] font-semibold shrink-0"
                      >
                        Unlock Upgrade Delta
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Hardware Mode & BYOI Configurator */}
            <div className="rounded-[6px] panel-concrete p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                  Equipment Mode &amp; Budget Tier
                </h2>
                <div className="flex rounded-[4px] p-0.5 bg-[var(--bg-surface-subtle)] border border-[var(--border-hairline)] text-[11px]">
                  <button
                    type="button"
                    onClick={() => setOptimizerMode('recommended')}
                    className={`px-2.5 py-1 rounded-[3px] font-medium ${
                      optimizerMode === 'recommended'
                        ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                        : 'text-[var(--text-muted)]'
                    }`}
                  >
                    Auto-Recommend
                  </button>
                  <button
                    type="button"
                    onClick={() => setOptimizerMode('byoi')}
                    className={`px-2.5 py-1 rounded-[3px] font-medium inline-flex items-center gap-1 ${
                      optimizerMode === 'byoi'
                        ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                        : 'text-[var(--text-muted)]'
                    }`}
                  >
                    {!canUseFullByoiAndThreshold && (
                      <Lock className="w-3 h-3 text-[var(--accent-thermal)]" />
                    )}
                    <span>Use Owned Gear (BYOI)</span>
                  </button>
                </div>
              </div>

              {optimizerMode === 'recommended' ? (
                <div className="space-y-2">
                  {(['low_cost', 'mid_venue', 'high_capex'] as BudgetTier[]).map((tier) => {
                    const meta = BUDGET_TIER_META[tier];
                    const active = budgetTier === tier;
                    return (
                      <button
                        key={tier}
                        type="button"
                        onClick={() => setBudgetTier(tier)}
                        className={`w-full text-left p-3 rounded-[4px] border transition ${
                          active
                            ? 'border-[var(--accent-thermal)] bg-[var(--bg-surface-subtle)]'
                            : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)]'
                        }`}
                      >
                        <div className="flex items-center justify-between text-xs font-semibold text-[var(--text-primary)]">
                          <span>{meta.label}</span>
                          {active && (
                            <span className="text-[10px] font-mono text-[var(--accent-thermal)]">ACTIVE</span>
                          )}
                        </div>
                        <p className="text-[11px] text-[var(--text-secondary)] mt-0.5">{meta.summary}</p>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="relative">
                  <div
                    className={`space-y-3 ${
                      !canUseFullByoiAndThreshold ? 'blur-[2.5px] pointer-events-none select-none opacity-65' : ''
                    }`}
                    aria-hidden={!canUseFullByoiAndThreshold}
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-[var(--text-secondary)]">
                        Enter quantities already on site (solver enforces structural tip-over limits):
                      </span>
                      <button
                        type="button"
                        onClick={applyEmptyInventoryPreset}
                        className="px-2 py-1 rounded-[3px] border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[10.5px] font-mono text-[var(--text-primary)] shrink-0"
                      >
                        0 Gear / Empty Hall
                      </button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {BYOI_LABELS.map((item) => (
                        <label
                          key={item.key}
                          className="p-2.5 rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-medium text-[var(--text-primary)] truncate">
                              {item.label}
                            </div>
                            <div className="text-[10px] font-mono text-[var(--text-muted)]">{item.rating}</div>
                          </div>
                          <input
                            type="number"
                            min={0}
                            max={500}
                            disabled={!canUseFullByoiAndThreshold}
                            value={userInventory[item.key]}
                            onChange={(e) => setUserInventoryCount(item.key, Number(e.target.value))}
                            className="w-16 h-8 px-2 rounded-[3px] well-concrete text-right font-mono text-xs text-[var(--text-primary)] tabular-nums"
                          />
                        </label>
                      ))}
                    </div>

                    {inventoryDirty && (
                      <div className="px-2.5 py-1.5 rounded-[4px] border border-[#D99B26]/50 bg-[#D99B26]/12 text-[11px] font-medium text-[#B45309] dark:text-[#FBBF24]">
                        Inventory changed — re-optimize to update BOM &amp; ceiling
                      </div>
                    )}

                    <Button
                      intent="primary"
                      className="w-full h-9 text-xs"
                      disabled={optimizerSimulating || !canUseFullByoiAndThreshold}
                      onClick={() => void optimizeForFullSurgePredictive()}
                    >
                      <span>
                        {optimizerSimulating
                          ? optimizerProgress?.label ?? 'Re-optimizing with your gear...'
                          : 'Re-Optimize With My Gear'}
                      </span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </Button>
                  </div>

                  {!canUseFullByoiAndThreshold && (
                    <div className="absolute inset-0 flex items-center justify-center p-4">
                      <div className="max-w-sm w-full rounded-[6px] panel-concrete border border-[var(--accent-thermal)]/55 p-4 text-center space-y-2.5 shadow-xl">
                        <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-[3px] bg-[var(--accent-thermal)]/12 text-[var(--accent-thermal)] font-mono text-[10px] font-semibold uppercase">
                          <Lock className="w-3 h-3" />
                          <span>BYOI Storeroom Locked</span>
                        </div>
                        <p className="text-xs text-[var(--text-primary)] font-medium">
                          Dial in your exact steel barricades, stanchions &amp; marshals and solve strictly within stock on hand.
                        </p>
                        <Button
                          intent="primary"
                          className="w-full h-8 text-xs"
                          onClick={() =>
                            openUpgradeModal(
                              'BYOI Storeroom Sliders & Constrained Gear Solver unlock with ₹399 Event Pass ($9) or ₹200/mo Venue Pro.',
                              'event_pass'
                            )
                          }
                        >
                          <Lock className="w-3.5 h-3.5" />
                          <span>Unlock BYOI Storeroom</span>
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              )}
              {optimizerMode === 'recommended' && inventoryDirty && (
                <div className="pt-2 space-y-2 border-t border-[var(--border-hairline)]">
                  <div className="px-2.5 py-1.5 rounded-[4px] border border-[#D99B26]/50 bg-[#D99B26]/12 text-[11px] font-medium text-[#B45309] dark:text-[#FBBF24]">
                    Optimizer mode changed — re-optimize to update BOM &amp; ceiling
                  </div>
                  <Button
                    intent="primary"
                    className="w-full h-9 text-xs"
                    disabled={optimizerSimulating}
                    onClick={() => void optimizeForFullSurgePredictive()}
                  >
                    <span>
                      {optimizerSimulating
                        ? optimizerProgress?.label ?? 'Re-optimizing layout...'
                        : 'Re-Optimize Recommended Layout'}
                    </span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Button>
                </div>
              )}
            </div>
          </section>

          {/* Right: Allowlisted Buy/Rent BOM Table */}
          <section className="lg:col-span-7 rounded-[6px] panel-concrete p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-hairline)] pb-3">
              <div>
                <div className="text-[10.5px] font-mono uppercase tracking-[0.08em] text-[var(--text-muted)] flex items-center gap-1.5">
                  <Wrench className="w-3.5 h-3.5 text-[var(--accent-thermal)]" />
                  <span>ITEMIZED BILL OF MATERIALS &amp; ALLOWLISTED VENDORS</span>
                </div>
                <h2 className="text-base font-semibold text-[var(--text-primary)] mt-0.5">
                  {effectiveBom.length > 0
                    ? `${totals.units} Modular Units · Est. ${
                        currency === 'INR'
                          ? `₹${totals.rentInr.toLocaleString()}/day rent (₹${totals.buyInr.toLocaleString()} buy)`
                          : `$${totals.rentUsd.toLocaleString()}/day rent ($${totals.buyUsd.toLocaleString()} buy)`
                      }`
                    : 'Zero Modular Hardware Deployed Yet'}
                </h2>
              </div>
            </div>

            {effectiveBom.length === 0 ? (
              <div className="p-6 rounded-[4px] bg-[var(--bg-surface-subtle)] border border-[var(--border-hairline)] text-center space-y-2.5">
                <p className="text-sm font-medium text-[var(--text-primary)]">
                  Run optimization or place barriers manually in Stage 2 to populate your BOM
                </p>
                <p className="text-xs text-[var(--text-secondary)] max-w-md mx-auto">
                  Every physical barricade, water barrier, belt stanchion, and marshal station automatically generates modular counts and verified vendor links.
                </p>
                <Button
                  intent="primary"
                  className="h-8 px-3.5 text-xs"
                  onClick={() => setPage('TWIN')}
                >
                  <span>Go to 2. Simulate &amp; Solve</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Button>
              </div>
            ) : (
              <div className="space-y-3">
                {effectiveBom.map((line) => {
                  const spec = HARDWARE_CATALOG[line.hardwareId];
                  const links = getVendorLinksForHardware(line.hardwareId, currency).filter((l) =>
                    validateVendorUrl(l.url)
                  );
                  return (
                    <div
                      key={line.hardwareId}
                      className="p-3.5 rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] space-y-2.5"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <div className="text-sm font-semibold text-[var(--text-primary)]">
                            {line.quantity}× {spec.name}
                          </div>
                          <div className="text-[11px] font-mono text-[var(--text-muted)]">
                            Callouts: {line.calloutIds.join(', ') || 'Placed'} · Rating: {spec.structuralRatingLabel}
                          </div>
                        </div>
                        <div className="text-right font-mono text-xs tabular-nums">
                          <div className="font-semibold text-[var(--text-primary)]">
                            {currency === 'INR'
                              ? line.rentInrSubtotal !== null
                                ? `₹${line.rentInrSubtotal.toLocaleString()}/day`
                                : 'RFQ'
                              : line.rentUsdSubtotal !== null
                              ? `$${line.rentUsdSubtotal.toLocaleString()}/day`
                              : 'RFQ'}
                          </div>
                          <div className="text-[10.5px] text-[var(--text-muted)]">
                            {currency === 'INR' && line.buyInrSubtotal !== null
                              ? `Buy ~₹${line.buyInrSubtotal.toLocaleString()}`
                              : currency === 'USD' && line.buyUsdSubtotal !== null
                              ? `Buy ~$${line.buyUsdSubtotal.toLocaleString()}`
                              : 'Rental / Staffing'}
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {canUseFullByoiAndThreshold ? (
                          links.map((lk) => (
                            <a
                              key={lk.vendorName}
                              href={lk.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className={`px-2 py-1 rounded-[3px] border text-[11px] font-mono inline-flex items-center gap-1 transition ${
                                lk.kind === 'rental'
                                  ? 'border-[var(--accent-thermal)]/50 bg-[var(--accent-thermal)]/10 text-[var(--accent-thermal)] font-semibold hover:bg-[var(--accent-thermal)]/20'
                                  : 'border-[var(--border-strong)] bg-[var(--bg-surface-subtle)] text-[var(--text-primary)] hover:opacity-85'
                              }`}
                            >
                              <span>{lk.vendorName}</span>
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          ))
                        ) : (
                          <button
                            type="button"
                            onClick={() =>
                              openUpgradeModal(
                                'Verified Direct Vendor Buy & Rental Links unlock with ₹399 Event Pass ($9) or ₹200/mo Venue Pro.',
                                'event_pass'
                              )
                            }
                            className="w-full px-3 py-1.5 rounded-[3px] border border-[var(--border-strong)] bg-[var(--bg-surface-subtle)] hover:border-[var(--accent-thermal)] text-[11px] font-mono text-[var(--text-primary)] flex items-center justify-between gap-2 transition"
                          >
                            <span className="inline-flex items-center gap-1.5 text-[var(--text-secondary)]">
                              <Lock className="w-3 h-3 text-[var(--accent-thermal)]" />
                              <span>{links.length} Verified Buy / Rental Vendors</span>
                            </span>
                            <span className="text-[var(--accent-thermal)] font-semibold">
                              Unlock Vendor Links →
                            </span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            <p className="text-[11px] text-[var(--text-muted)] pt-2 border-t border-[var(--border-hairline)] leading-relaxed">
              {PROCUREMENT_DISCLOSURE}
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}
