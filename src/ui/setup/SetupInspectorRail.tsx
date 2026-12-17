import { motion } from 'framer-motion';
import { AlertTriangle, ArrowRight, ChevronDown, Lock, ShieldAlert, X } from 'lucide-react';
import { useState } from 'react';
import { useEntitlementStore } from '../../store/useEntitlementStore';
import { useSimStore } from '../../store/useSimStore';
import { formatArea, formatDimensions, formatLength, lengthUnitLabel, toDisplayArea, toDisplayLength } from '../../utils/units';
import { InfoTooltip } from '../shared/InfoTooltip';
import { LiveThroatReport } from './LiveThroatAnalyzer';
import { DrawTool, FlowScenario, SetupValidationState, WavePattern } from './types';

const SPRING_PILL = { type: 'spring' as const, stiffness: 420, damping: 32 };

interface SetupInspectorRailProps {
  cols: number;
  rows: number;
  widthMeters: number;
  onWidthMetersChange: (w: number) => void;
  asetTargetSec: number;
  onAsetTargetChange: (sec: number) => void;
  minCrowd: number;
  maxCrowd: number;
  onMinCrowdChange: (v: number) => void;
  onMaxCrowdChange: (v: number) => void;
  flowScenario: FlowScenario;
  onFlowScenarioChange: (scenario: FlowScenario) => void;
  arrivalRatePerMin: number;
  onArrivalRateChange: (rate: number) => void;
  wavePattern: WavePattern;
  onWavePatternChange: (pattern: WavePattern) => void;
  onFillAllWalkableFloor: () => void;
  onSelectTool: (tool: DrawTool) => void;
  validation: SetupValidationState;
  liveAnalysis?: LiveThroatReport;
  scaleInputRef?: React.RefObject<HTMLInputElement>;
  mobileOpen?: boolean;
  onCloseMobile?: () => void;
  onLaunch: () => void;
}

const ENVELOPE_PRESETS = [
  { label: 'Off-Peak', min: 200, max: 500, rate: 360 },
  { label: 'Rush', min: 400, max: 1200, rate: 780 },
  { label: 'Surge', min: 1000, max: 3000, rate: 1450 },
];

/**
 * Locked 320px Precision Studio Inspector Rail (Revision 2 §4 & §5.1):
 * Order: 1. Geometry & Preflight (Scale, Floor vs Walkable Area, Min Throat, Est. Flow, Editable ASET)
 *        2. Demand Profile (Crowd Envelope, Flow Scenario, Expandable Advanced Demand)
 * Sticky footer with first actionable blocking failure beside Launch CTA.
 */
export function SetupInspectorRail({
  cols,
  rows,
  widthMeters,
  onWidthMetersChange,
  asetTargetSec,
  onAsetTargetChange,
  minCrowd,
  maxCrowd,
  onMinCrowdChange,
  onMaxCrowdChange,
  flowScenario,
  onFlowScenarioChange,
  arrivalRatePerMin,
  onArrivalRateChange,
  wavePattern,
  onWavePatternChange,
  onFillAllWalkableFloor,
  onSelectTool,
  validation,
  liveAnalysis,
  scaleInputRef,
  mobileOpen = false,
  onCloseMobile,
  onLaunch,
}: SetupInspectorRailProps) {
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const unitSystem = useSimStore((s) => s.unitSystem);
  const toggleUnitSystem = useSimStore((s) => s.toggleUnitSystem);
  const maxAgents = useEntitlementStore((s) => s.limits.max_agents);
  const openUpgradeModal = useEntitlementStore((s) => s.openUpgradeModal);

  const cellWidthM = widthMeters / Math.max(1, cols);
  const cellAreaM2 = cellWidthM * cellWidthM;
  const depthMeters = widthMeters * (rows / Math.max(1, cols));
  const lenUnit = lengthUnitLabel(unitSystem);

  const matchedPreset = ENVELOPE_PRESETS.find(
    (p) => p.min === minCrowd && p.max === maxCrowd
  );

  const resolvedMinThroat = validation.minThroat ?? liveAnalysis?.minThroat ?? null;

  // Explicit Engineering Warnings (non-blocking) vs Blocking Preflight failures (§4 Blueprint Studio)
  const warnings: string[] = [];
  if (
    resolvedMinThroat &&
    resolvedMinThroat.minThroatMeters > 0 &&
    resolvedMinThroat.minThroatMeters <= 5.5
  ) {
    warnings.push(
      `Bottleneck warning: narrowest corridor is ${formatLength(resolvedMinThroat.minThroatMeters, unitSystem, 1)} (widen walls with Erase tool or plan bypass).`
    );
  }
  if (liveAnalysis && liveAnalysis.projectedRsetSec > asetTargetSec) {
    warnings.push(
      `Clearance warning: projected RSET (~${liveAnalysis.projectedRsetSec}s) exceeds ${asetTargetSec}s ASET target (add Exits or reduce peak envelope).`
    );
  }
  if (flowScenario === 'AREA_CROWD' && validation.crowdCellCount === 0) {
    warnings.push(
      'Area Crowd has no painted zone yet — whole walkable floor will auto-populate unless you paint a Crowd Zone.'
    );
  }

  return (
    <aside
      aria-label="Studio Geometry and Demand Inspector"
      className={`${
        mobileOpen
          ? 'fixed inset-y-0 right-0 z-50 flex w-[320px] max-w-[92vw] shadow-2xl'
          : 'hidden xl:flex xl:w-[320px]'
      } shrink-0 bg-[var(--bg-surface)] border-l border-[var(--border-hairline)] flex-col justify-between min-h-0`}
    >
      {/* Scrollable Inspector Sections strictly divided by 1px hairlines */}
      <div className="flex-1 min-h-0 overflow-y-auto divide-y divide-[var(--border-hairline)]">
        {/* SECTION 1: GEOMETRY & PREFLIGHT FIRST */}
        <section className="p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-xs font-semibold uppercase tracking-[0.06em] text-[var(--text-secondary)]">
              1. Geometry &amp; Preflight
            </h2>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={toggleUnitSystem}
                title="Switch Metric (m) and Imperial (ft) units"
                className="px-1.5 py-0.5 rounded-[3px] well-concrete text-[10px] font-mono text-[var(--text-primary)] hover:opacity-85 transition"
              >
                {unitSystem === 'metric' ? 'm' : 'ft'}
              </button>
              <span className="text-[11px] font-mono text-[var(--text-muted)] tabular-nums">
                {cols}×{rows}
              </span>
              {mobileOpen && onCloseMobile && (
                <button
                  type="button"
                  onClick={onCloseMobile}
                  aria-label="Close inspector"
                  className="xl:hidden p-1 rounded-[4px] well-concrete text-[var(--text-primary)]"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          <div className="flex items-center justify-between gap-3">
            <label
              htmlFor="cfe-venue-width-input"
              className="text-xs text-[var(--text-secondary)] shrink-0"
            >
              Calibrated Width
            </label>
            <div className="relative w-28">
              <input
                ref={scaleInputRef}
                id="cfe-venue-width-input"
                type="number"
                min={10}
                max={300}
                value={widthMeters}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  if (!Number.isNaN(val)) {
                    onWidthMetersChange(Math.max(10, Math.min(300, val)));
                  }
                }}
                className="w-full h-8 pl-3 pr-7 rounded-[2px] well-concrete text-xs font-mono text-[var(--text-primary)] text-right tabular-nums"
              />
              <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] font-mono text-[var(--text-muted)]">
                m
              </span>
            </div>
          </div>

          <div className="flex items-center justify-between text-[11px] font-mono text-[var(--text-secondary)] tabular-nums">
            <span>
              {toDisplayLength(cellWidthM, unitSystem).toFixed(2)} {lenUnit}/cell ({toDisplayArea(cellAreaM2, unitSystem).toFixed(2)} {unitSystem === 'imperial' ? 'ft²' : 'm²'})
            </span>
            <span>{formatDimensions(widthMeters, depthMeters, unitSystem, 1)}</span>
          </div>

          {liveAnalysis && (
            <div className="space-y-2 pt-1">
              <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-[0.08em]">
                <span className="text-[var(--text-muted)]">PREFLIGHT SCORECARD</span>
                <span className="text-[var(--los-c)] tabular-nums">
                  Scan {liveAnalysis.scanTimeMs.toFixed(2)} ms
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2 text-[11px] font-mono tabular-nums">
                <div className="p-2 rounded-[2px] well-concrete">
                  <div className="text-[9px] text-[var(--text-muted)] uppercase">Total Floor</div>
                  <div className="text-xs font-semibold text-[var(--text-primary)] mt-0.5">
                    {formatArea(liveAnalysis.totalFloorAreaM2, unitSystem)}
                  </div>
                </div>
                <div className="p-2 rounded-[2px] well-concrete">
                  <div className="text-[9px] text-[var(--text-muted)] uppercase">Walkable Net</div>
                  <div className="text-xs font-semibold text-[var(--text-primary)] mt-0.5">
                    {formatArea(liveAnalysis.walkableAreaM2, unitSystem)}
                  </div>
                </div>
                <div className="p-2 rounded-[2px] well-concrete">
                  <div className="text-[9px] text-[var(--text-muted)] uppercase">Min Throat</div>
                  <div className="text-xs font-semibold text-[var(--accent-thermal)] mt-0.5">
                    {resolvedMinThroat && resolvedMinThroat.minThroatMeters > 0
                      ? formatLength(resolvedMinThroat.minThroatMeters, unitSystem, 1)
                      : 'Open Floor'}
                  </div>
                </div>
                <div className="p-2 rounded-[2px] well-concrete">
                  <div className="text-[9px] text-[var(--text-muted)] uppercase">Est. Flow Cap</div>
                  <div className="text-xs font-semibold text-[var(--text-primary)] mt-0.5">
                    ~{liveAnalysis.estSafeCapacityPplMin} ppl/min
                  </div>
                </div>
              </div>

              <div className="p-2 rounded-[2px] well-concrete flex items-center justify-between gap-2 text-[10.5px] font-mono tabular-nums">
                <div>
                  <div className="text-[9px] text-[var(--text-muted)] uppercase flex items-center gap-1">
                    <span>Proj. RSET vs Config ASET</span>
                    <InfoTooltip
                      label="Explain RSET vs ASET"
                      text="RSET (Required Safe Egress Time) is projected clearance time based on bottleneck flow capacity; ASET is your target available safe egress window."
                    />
                  </div>
                  <div
                    className={`font-semibold ${
                      liveAnalysis.projectedRsetSec <= asetTargetSec
                        ? 'text-[var(--status-pass)]'
                        : 'text-[var(--status-fail)]'
                    }`}
                  >
                    ~{liveAnalysis.projectedRsetSec}s / {asetTargetSec}s
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  <label htmlFor="cfe-aset-input" className="text-[9px] text-[var(--text-muted)]">
                    ASET(s):
                  </label>
                  <input
                    id="cfe-aset-input"
                    type="number"
                    min={30}
                    max={600}
                    step={5}
                    value={asetTargetSec}
                    onChange={(e) =>
                      onAsetTargetChange(Math.max(30, Math.min(600, Number(e.target.value) || 90)))
                    }
                    className="w-14 h-6 px-1.5 rounded-[2px] bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-right text-[var(--text-primary)]"
                  />
                </div>
              </div>
            </div>
          )}
        </section>

        {/* SECTION 2: DEMAND PROFILE */}
        <section className="p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-[11px] font-mono uppercase tracking-[0.10em] text-[var(--text-muted)]">
              2. DEMAND PROFILE
            </h2>
            <span className="text-[10.5px] font-mono text-[var(--text-secondary)] tabular-nums">
              {minCrowd.toLocaleString()} – {Math.min(maxCrowd, maxAgents).toLocaleString()} ppl
            </span>
          </div>

          {maxAgents <= 500 && (
            <button
              type="button"
              onClick={() =>
                openUpgradeModal(
                  'Preview capped at 500 agents on Free Explorer. Unlock 2,500–5,000 scale with Event Pass or Venue Pro.',
                  'event_pass'
                )
              }
              className="w-full px-2.5 py-1.5 rounded-[4px] border border-[var(--accent-thermal)]/45 bg-[var(--accent-thermal)]/10 text-[10.5px] font-medium text-[var(--accent-thermal)] flex items-center justify-center gap-1.5 hover:bg-[var(--accent-thermal)]/20 transition"
            >
              <Lock className="w-3 h-3 shrink-0" />
              <span>Preview capped at 500 agents · Unlock 2,500+ scale</span>
            </button>
          )}

          <div className="grid grid-cols-3 gap-1.5">
            {ENVELOPE_PRESETS.map((preset) => {
              const locked = preset.max > maxAgents;
              const active = matchedPreset?.label === preset.label && !locked;
              return (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => {
                    if (locked) {
                      openUpgradeModal(
                        `${preset.label} (${preset.max.toLocaleString()} agents) exceeds your ${maxAgents.toLocaleString()}-agent cap. Unlock 2,500–5,000 scale.`,
                        preset.max > 2500 ? 'agency_monthly' : 'event_pass'
                      );
                      return;
                    }
                    onMinCrowdChange(preset.min);
                    onMaxCrowdChange(preset.max);
                    onArrivalRateChange(preset.rate);
                  }}
                  className={`h-7 rounded-[4px] border text-[11px] font-medium inline-flex items-center justify-center gap-1 transition ${
                    active
                      ? 'bg-[var(--accent-primary)] border-[var(--accent-primary)] text-[var(--action-primary-text)]'
                      : 'well-concrete text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {locked && <Lock className="w-2.5 h-2.5 text-[var(--accent-thermal)]" />}
                  <span>{preset.label}</span>
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label
                htmlFor="cfe-min-crowd-input"
                className="block text-[10px] font-mono text-[var(--text-muted)] mb-1"
              >
                Min Expected
              </label>
              <input
                id="cfe-min-crowd-input"
                type="number"
                min={10}
                max={maxAgents}
                step={10}
                value={Math.min(minCrowd, maxAgents)}
                onChange={(e) => {
                  const val = Math.max(10, Math.min(maxAgents, Number(e.target.value) || 10));
                  onMinCrowdChange(val);
                  if (val > maxCrowd) onMaxCrowdChange(val);
                }}
                className="w-full h-8 px-2.5 rounded-[2px] well-concrete text-xs font-mono text-[var(--text-primary)] tabular-nums"
              />
            </div>

            <div>
              <label
                htmlFor="cfe-max-crowd-input"
                className="block text-[10px] font-mono text-[var(--text-muted)] mb-1"
              >
                Max Envelope (≤{maxAgents.toLocaleString()})
              </label>
              <input
                id="cfe-max-crowd-input"
                type="number"
                min={10}
                max={maxAgents}
                step={10}
                value={Math.min(maxCrowd, maxAgents)}
                onChange={(e) => {
                  const raw = Number(e.target.value) || 10;
                  if (raw > maxAgents) {
                    openUpgradeModal(
                      `Crowd sizes above ${maxAgents.toLocaleString()} unlock with ${
                        maxAgents >= 2500 ? 'Agency ($39/mo)' : 'Event Pass ($9 / ₹399) or Venue Pro'
                      }.`,
                      maxAgents >= 2500 ? 'agency_monthly' : 'event_pass'
                    );
                  }
                  const val = Math.max(10, Math.min(maxAgents, raw));
                  onMaxCrowdChange(val);
                  if (val < minCrowd) onMinCrowdChange(val);
                }}
                className="w-full h-8 px-2.5 rounded-[2px] well-concrete text-xs font-mono text-[var(--text-primary)] tabular-nums"
              />
            </div>
          </div>

          <div
            role="group"
            aria-label="Flow Scenario Switch"
            className="grid grid-cols-2 p-0.5 rounded-[2px] well-concrete"
          >
            <button
              type="button"
              onClick={() => onFlowScenarioChange('CONTINUOUS_INFLOW')}
              className={`relative h-7 rounded-[2px] text-[11px] font-medium transition ${
                flowScenario === 'CONTINUOUS_INFLOW'
                  ? 'text-[var(--action-primary-text)] font-semibold'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {flowScenario === 'CONTINUOUS_INFLOW' && (
                <motion.span
                  layoutId="setup-flow-scenario-pill"
                  transition={SPRING_PILL}
                  className="absolute inset-0 rounded-[2px] bg-[var(--accent-primary)]"
                />
              )}
              <span className="relative z-10">Continuous Inflow</span>
            </button>

            <button
              type="button"
              onClick={() => {
                onFlowScenarioChange('AREA_CROWD');
                onSelectTool('CROWD');
              }}
              className={`relative h-7 rounded-[2px] text-[11px] font-medium transition ${
                flowScenario === 'AREA_CROWD'
                  ? 'text-[var(--action-primary-text)] font-semibold'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {flowScenario === 'AREA_CROWD' && (
                <motion.span
                  layoutId="setup-flow-scenario-pill"
                  transition={SPRING_PILL}
                  className="absolute inset-0 rounded-[2px] bg-[var(--accent-primary)]"
                />
              )}
              <span className="relative z-10">Area Crowd</span>
            </button>
          </div>

          {flowScenario === 'AREA_CROWD' && (
            <button
              type="button"
              onClick={onFillAllWalkableFloor}
              className="w-full h-8 rounded-[4px] well-concrete hover:opacity-90 text-xs font-medium text-[var(--text-primary)] transition"
            >
              Fill All Walkable Floor
            </button>
          )}

          {/* Expandable Advanced Demand Controls (§5.1 Studio) */}
          <div className="pt-1 border-t border-[var(--border-hairline)]">
            <button
              type="button"
              onClick={() => setAdvancedOpen((v) => !v)}
              aria-expanded={advancedOpen}
              className="w-full flex items-center justify-between py-1 text-[10.5px] font-mono uppercase tracking-[0.06em] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              <span>Advanced Demand Settings</span>
              <ChevronDown
                className={`w-3.5 h-3.5 transition-transform ${advancedOpen ? 'rotate-180' : ''}`}
              />
            </button>

            {advancedOpen && (
              <div className="pt-2 space-y-2.5">
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-[var(--text-secondary)]">Arrival Rate</span>
                    <span className="font-mono text-[var(--text-primary)] tabular-nums">
                      {arrivalRatePerMin} ppl/min ({(arrivalRatePerMin / 60).toFixed(1)}/s)
                    </span>
                  </div>
                  <input
                    aria-label="Arrival Rate per minute"
                    type="range"
                    min={60}
                    max={2400}
                    step={30}
                    value={arrivalRatePerMin}
                    onChange={(e) => onArrivalRateChange(Number(e.target.value))}
                    className="w-full cursor-pointer"
                  />
                </div>

                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs text-[var(--text-secondary)]">Wave Pattern</span>
                  <div className="grid grid-cols-2 p-0.5 rounded-[2px] well-concrete w-40">
                    {(['STEADY', 'PULSE_BURST'] as const).map((wp) => (
                      <button
                        key={wp}
                        type="button"
                        onClick={() => onWavePatternChange(wp)}
                        className={`h-6 rounded-[2px] text-[10.5px] font-medium transition ${
                          wavePattern === wp
                            ? 'bg-[var(--accent-primary)] text-[var(--action-primary-text)] font-semibold'
                            : 'text-[var(--text-secondary)]'
                        }`}
                      >
                        {wp === 'STEADY' ? 'Steady' : 'Pulse Burst'}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Sticky Pre-Flight Readiness Footer separating Blocking vs Warnings */}
      <footer className="shrink-0 border-t border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 space-y-2.5">
        {!validation.isValid ? (
          <div
            role="alert"
            className="p-2.5 rounded-[4px] bg-[var(--status-fail-bg)] text-[var(--status-fail)] border border-[var(--status-fail)]/50 text-xs flex items-start gap-2 leading-snug"
          >
            <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
            <div>
              <span className="font-semibold">Blocking issue:</span> {validation.blockingReason}
            </div>
          </div>
        ) : warnings.length > 0 ? (
          <div className="p-2.5 rounded-[4px] bg-[#D99B26]/15 text-[var(--thermal-warn)] border border-[#D99B26]/45 text-xs flex items-start gap-2 leading-snug">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <div>
              <span className="font-semibold">Warning ({warnings.length}):</span> {warnings[0]}
            </div>
          </div>
        ) : (
          <div className="flex items-center gap-2 text-xs font-medium text-[var(--status-pass)]">
            <span className="w-2 h-2 rounded-full bg-[var(--status-pass)] shrink-0" />
            <span className="truncate font-mono tabular-nums text-[11px]">
              Preflight Passed · {validation.entryCount} Entries · {validation.exitCount} Exits
            </span>
          </div>
        )}

        <button
          type="button"
          disabled={!validation.isValid}
          onClick={onLaunch}
          title={validation.blockingReason ?? 'Launch calibrated geometry into 3D Twin'}
          className="w-full h-10 px-4 rounded-[4px] action-primary disabled:opacity-40 disabled:cursor-not-allowed text-xs font-semibold flex items-center justify-center gap-2 transition"
        >
          <span>Launch 3D Simulation</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </footer>
    </aside>
  );
}
