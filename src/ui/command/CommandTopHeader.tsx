import { Bookmark, Check, Download, Moon, Settings, Sun } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { stripBarricades } from '../../engine/optimizer';
import { analyzeStructuralThroat } from '../../engine/throatAnalyzer';
import { generateTacticalBriefPNG } from '../../export/tacticalBrief';
import { VENUE_PRESETS } from '../../presets/venues';
import { captureTwinCanvasSnapshot } from '../../scene/snapshotBus';
import { saveSimulationRun, saveVenueRevision } from '../../services/api';
import { isPaidPlanTier, planTierLabel, useEntitlementStore } from '../../store/useEntitlementStore';
import { useProjectStore } from '../../store/useProjectStore';
import { simEngine, useSimStore } from '../../store/useSimStore';
import { THEME_TOKENS } from '../../theme/warmConcrete';
import { FloorLens } from '../../types';
import { formatLengthCompact } from '../../utils/units';
import { IncidentPostureBadge } from '../CommandHUD';

function useSmoothValue(target: number, durationMs = 200): number {
  const [display, setDisplay] = useState(target);
  const currentRef = useRef(target);

  useEffect(() => {
    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduced || Math.abs(target - currentRef.current) < 0.01) {
      currentRef.current = target;
      setDisplay(target);
      return;
    }
    const startVal = currentRef.current;
    const startTime = performance.now();
    let raf = 0;
    const step = (now: number) => {
      const p = Math.max(0, Math.min(1, (now - startTime) / durationMs));
      const eased = 1 - Math.pow(1 - p, 3);
      const next = startVal + (target - startVal) * eased;
      currentRef.current = next;
      setDisplay(next);
      if (p < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target, durationMs]);

  return display;
}

function losFromDensity(rho: number): 'A' | 'B' | 'C' | 'D' | 'E' | 'F' {
  if (rho < 0.5) return 'A';
  if (rho < 1.0) return 'B';
  if (rho < 1.5) return 'C';
  if (rho < 2.2) return 'D';
  if (rho < 4.0) return 'E';
  return 'F';
}

function formatStopwatch(totalSec: number): string {
  const secs = Math.max(0, Math.floor(totalSec));
  const mm = String(Math.floor(secs / 60)).padStart(2, '0');
  const ss = String(secs % 60).padStart(2, '0');
  return `${mm}:${ss}`;
}

/**
 * Single 44px Dieter Rams Command Center Header:
 * Navigation, Inline Peak Density + Sparkline, Elapsed Time Stopwatch, Methodology, and Save.
 */
export function CommandTopHeader() {
  const activePresetId = useSimStore((s) => s.activePresetId);
  const selectPreset = useSimStore((s) => s.selectPreset);
  const setPage = useSimStore((s) => s.setPage);
  const telemetry = useSimStore((s) => s.telemetry);
  const behaviorMode = useSimStore((s) => s.behaviorMode);
  const densityHistory = useSimStore((s) => s.densityHistory);
  const rerouteActive = useSimStore((s) => s.rerouteActive);
  const baselinePeakBeforeFix = useSimStore((s) => s.baselinePeakBeforeFix);
  const incomingRatePerMin = useSimStore((s) => s.incomingRatePerMin);
  const arrivalMode = useSimStore((s) => s.arrivalMode);
  const user = useSimStore((s) => s.user);
  const openAuthModal = useSimStore((s) => s.openAuthModal);
  const activeSavedVenueId = useSimStore((s) => s.activeSavedVenueId);
  const setSavedVenueMeta = useSimStore((s) => s.setSavedVenueMeta);
  const originalBlueprintDataUrl = useSimStore((s) => s.originalBlueprintDataUrl);
  const uiTheme = useSimStore((s) => s.uiTheme);
  const setUiTheme = useSimStore((s) => s.setUiTheme);
  const unitSystem = useSimStore((s) => s.unitSystem);
  const showHeatmap = useSimStore((s) => s.showHeatmap);
  const toggleHeatmap = useSimStore((s) => s.toggleHeatmap);
  const floorLens = useSimStore((s) => s.floorLens);
  const setFloorLens = useSimStore((s) => s.setFloorLens);
  const neuralEnabled = useSimStore((s) => s.neuralEnabled);
  const setNeuralEnabled = useSimStore((s) => s.setNeuralEnabled);
  const selectedAgentIdx = useSimStore((s) => s.selectedAgentIdx);
  const setSelectedAgentIdx = useSimStore((s) => s.setSelectedAgentIdx);
  const neuralEntitled = useEntitlementStore((s) => s.limits.neural_sfm);
  const planTier = useEntitlementStore((s) => s.planTier);
  const openUpgradeModal = useEntitlementStore((s) => s.openUpgradeModal);
  const currency = useEntitlementStore((s) => s.currency);
  const setCurrency = useEntitlementStore((s) => s.setCurrency);
  const setLiveSnapshotDataUrl = useSimStore((s) => s.setLiveSnapshotDataUrl);
  const palette = THEME_TOKENS[uiTheme];

  const [engineSettingsOpen, setEngineSettingsOpen] = useState(false);

  const projects = useProjectStore((s) => s.projects);
  const activeProjectId = useProjectStore((s) => s.activeProjectId);
  const recordScenarioMetrics = useProjectStore((s) => s.recordScenarioMetrics);
  const attachScenarioSnapshot = useProjectStore((s) => s.attachScenarioSnapshot);
  const setSelectedReportScenarioId = useProjectStore((s) => s.setSelectedReportScenarioId);
  const activeProject = projects.find((p) => p.id === activeProjectId) ?? projects[0];
  const activeScenario =
    activeProject?.scenarios.find((sc) => sc.id === activeProject.activeScenarioId) ??
    activeProject?.scenarios[0];

  const [saving, setSaving] = useState(false);
  const [savedToast, setSavedToast] = useState(false);
  const [exporting, setExporting] = useState(false);

  const peak = telemetry.peakDensity;
  const smoothPeak = useSmoothValue(peak, 200);
  const peakColor =
    peak > 5.0
      ? 'text-[var(--thermal-crush)]'
      : peak >= 2.5
      ? 'text-[var(--thermal-warn)]'
      : 'text-[var(--thermal-safe)]';
  const strokeCol = rerouteActive
    ? palette.thermalSafe
    : peak > 5.0
    ? palette.thermalCrush
    : peak >= 2.5
    ? palette.thermalWarn
    : palette.thermalSafe;

  const sparkW = 84;
  const sparkH = 18;
  const maxD = Math.max(6.0, ...densityHistory.map((d) => d.density));
  const points = densityHistory
    .slice(-36)
    .map((pt, i, arr) => {
      const x = arr.length > 1 ? (i / (arr.length - 1)) * sparkW : sparkW;
      const y = sparkH - (pt.density / maxD) * (sparkH - 4) - 2;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  const syncLiveRunToProjectStore = (actionLabel: 'Saved' | 'Exported') => {
    const st = useSimStore.getState();
    const computedLos = losFromDensity(telemetry.peakDensity);
    const targetProject =
      projects.find((p) => p.presetId === activePresetId) ?? activeProject;
    const targetScenario =
      targetProject?.scenarios.find((sc) => sc.id === targetProject.activeScenarioId) ??
      targetProject?.scenarios[0];

    if (!targetProject || !targetScenario) return;

    const rawSeries = st.densityHistory.map((d) => Number(d.density.toFixed(2)));
    const sampledSeries =
      rawSeries.length >= 2
        ? Array.from({ length: 10 }, (_, idx) => {
            const pos = Math.min(
              rawSeries.length - 1,
              Math.round((idx / 9) * (rawSeries.length - 1))
            );
            return rawSeries[pos];
          })
        : [Number(telemetry.peakDensity.toFixed(2))];

    const throat = analyzeStructuralThroat(simEngine.grid);
    const liveRealism = st.telemetry.realism ?? telemetry.realism;

    recordScenarioMetrics(targetProject.id, targetScenario.id, {
      name:
        telemetry.activeTier > 0
          ? `${actionLabel} Tier-${telemetry.activeTier} Run`
          : st.failedExitId !== null
          ? `${actionLabel} Exit-#${st.failedExitId} Audit`
          : `${actionLabel} Live Twin Run`,
      isSampleBenchmark: false,
      interventionTier: telemetry.activeTier,
      failedExitId: st.failedExitId,
      demandRatePerMin: incomingRatePerMin,
      demandProfileLabel: `${incomingRatePerMin} ppl/min (${arrivalMode})`,
      solverKernel: telemetry.neuralReady
        ? 'Neural SFM ONNX WASM SIMD'
        : 'Analytical SFM',
      interventionTimestampSec: telemetry.elapsedSec > 0 ? Number(telemetry.elapsedSec.toFixed(1)) : null,
      minThroatMeters: throat ? throat.minThroatMeters : targetScenario.minThroatMeters,
      directives: simEngine.directives.map((d) => ({ ...d })),
      hardwareBom: liveRealism?.hardwareBom ? [...liveRealism.hardwareBom] : [],
      safeCapacity: liveRealism?.safeCapacity ? { ...liveRealism.safeCapacity } : null,
      upgradeDelta: liveRealism?.upgradeDelta ? { ...liveRealism.upgradeDelta } : null,
      budgetTier: st.budgetTier,
      optimizerMode: st.optimizerMode,
      eventTimeline: st.eventLog.slice(-12).map((evt) => ({
        simTime: evt.simTime,
        message: evt.message,
        level: evt.level,
      })),
      metrics: {
        peakDensity: Number(telemetry.peakDensity.toFixed(2)),
        worstLos: computedLos,
        crushExposureSec: Number(st.crushExposureSec.toFixed(1)),
        rsetSec: st.rsetSec !== null ? Math.round(st.rsetSec) : null,
        asetTargetSec: st.asetTargetSec,
        throughputPerMin: Math.round(telemetry.throughputPerMin),
        series: sampledSeries,
        status:
          telemetry.peakDensity >= 5.0 || computedLos === 'F'
            ? 'FAIL'
            : telemetry.peakDensity >= 3.0
            ? 'WARN'
            : 'PASS',
      },
    });
  };

  const handleSave = async () => {
    const st = useSimStore.getState();
    syncLiveRunToProjectStore('Saved');
    if (!user) {
      openAuthModal('TWIN', 'Sign in to save scenarios to your cloud workspace.');
      return;
    }
    setSaving(true);
    try {
      if (user) {
        const brief = await generateTacticalBriefPNG({
          grid: simEngine.grid,
          densityGrid: simEngine.densityGrid,
          telemetry,
          baselinePeakBeforeFix,
          incomingRatePerMin,
          rerouteActive,
          crushExposureSec: st.crushExposureSec,
          rsetSec: st.rsetSec,
          asetTargetSec: st.asetTargetSec,
          blockedExitTested: st.blockedExitTested,
          blockedExitPeakDuringTest: st.blockedExitPeakDuringTest,
          failedExitId: st.failedExitId,
          blockedExitMask: simEngine.blockedExitMask,
          eventLog: st.eventLog,
        });
        const cleanBase = stripBarricades(simEngine.grid);
        const savedVenue = await saveVenueRevision({
          name: simEngine.grid.name,
          cols: cleanBase.cols,
          rows: cleanBase.rows,
          width_meters: cleanBase.widthMeters,
          cells: Array.from(cleanBase.cells),
          parent_venue_id: activeSavedVenueId,
          original_blueprint_data_url: originalBlueprintDataUrl,
        });
        setSavedVenueMeta(savedVenue.id, savedVenue.version);

        const basePeak =
          baselinePeakBeforeFix !== null ? Math.max(baselinePeakBeforeFix, peak) : peak;
        const riskBefore = Math.min(99, Math.max(telemetry.crushRiskPct, Math.round((basePeak / 6.8) * 85)));

        await saveSimulationRun({
          venue_id: savedVenue.id,
          crowd_size: telemetry.activePeople,
          arrival_mode: arrivalMode,
          baseline_peak_density: basePeak,
          optimized_peak_density: peak,
          crush_risk_before: riskBefore,
          crush_risk_after: telemetry.crushRiskPct,
          avg_transit_sec: telemetry.avgTransitSec,
          active_tier: telemetry.activeTier,
          directives_json: telemetry.directives,
          dispatch_notes_json: brief.marshalNotes,
          output_image_data_url: brief.dataUrl,
        });
      }
      setSavedToast(true);
      setTimeout(() => setSavedToast(false), 2200);
    } finally {
      setSaving(false);
    }
  };

  const handleExportAudit = () => {
    setExporting(true);
    try {
      syncLiveRunToProjectStore('Exported');
      const snapshotDataUrl = captureTwinCanvasSnapshot();
      const targetProject =
        projects.find((p) => p.presetId === activePresetId) ?? activeProject;
      const targetScenario =
        targetProject?.scenarios.find((sc) => sc.id === targetProject.activeScenarioId) ??
        targetProject?.scenarios[0];
      if (snapshotDataUrl) {
        setLiveSnapshotDataUrl(snapshotDataUrl);
      }
      if (snapshotDataUrl && targetProject && targetScenario) {
        attachScenarioSnapshot(targetProject.id, targetScenario.id, snapshotDataUrl);
      }
      setSelectedReportScenarioId('__LIVE_TWIN__');
      setPage('REPORTS');
    } finally {
      setExporting(false);
    }
  };

  const inCrushOrPanic = peak >= 5.0 || behaviorMode === 'PANIC';
  const worstLos = losFromDensity(peak);
  const complianceStatus =
    peak >= 5.0 || worstLos === 'F'
      ? { label: 'LOS F CRITICAL', cls: 'border-[#E85D2A]/50 bg-[#E85D2A]/12 text-[#E85D2A]' }
      : peak >= 3.0 || worstLos === 'E'
      ? { label: `ELEVATED · LOS ${worstLos}`, cls: 'border-[#D99B26]/50 bg-[#D99B26]/12 text-[#D99B26]' }
      : { label: 'PASS · SAFE', cls: 'border-[#389E68]/50 bg-[#389E68]/12 text-[#389E68]' };

  return (
    <header
      className={`pointer-events-auto h-[44px] shrink-0 px-3 rounded-xl panel-concrete flex items-center justify-between gap-2.5 z-30 transition-colors ${
        inCrushOrPanic ? 'border-b border-b-[#E85D2A]' : ''
      }`}
    >
      {/* Left: Venue Switcher, Scenario Pill & Live Compliance Pill */}
      <div className="flex items-center gap-2 min-w-0">
        <select
          value={VENUE_PRESETS.some((p) => p.id === activePresetId) ? activePresetId : ''}
          onChange={(e) => {
            if (e.target.value) selectPreset(e.target.value);
          }}
          style={{ colorScheme: uiTheme === 'dark' ? 'dark' : 'light' }}
          className={`h-7 px-2 rounded text-xs font-medium focus:outline-none cursor-pointer w-full max-w-[196px] truncate ${
            uiTheme === 'dark'
              ? 'bg-[#16181D] text-[#E8E4DC] border border-[#2C303A]'
              : 'bg-[#FFFFFF] text-[#18181B] border border-[#DDD7CC]'
          }`}
          title="Switch Venue Map"
        >
          {!VENUE_PRESETS.some((p) => p.id === activePresetId) && (
            <option
              value=""
              className={uiTheme === 'dark' ? 'bg-[#16181D] text-[#E8E4DC]' : 'bg-[#FFFFFF] text-[#18181B]'}
            >
              {simEngine.grid.name}
            </option>
          )}
          {VENUE_PRESETS.map((p) => (
            <option
              key={p.id}
              value={p.id}
              className={uiTheme === 'dark' ? 'bg-[#16181D] text-[#E8E4DC]' : 'bg-[#FFFFFF] text-[#18181B]'}
            >
              {p.name} ({formatLengthCompact(p.widthMeters, unitSystem, 0)})
            </option>
          ))}
        </select>

        <button
          type="button"
          onClick={() => setPage('VENUES')}
          className="hidden sm:inline-flex items-center gap-1.5 h-7 px-2 rounded well-concrete text-[10.5px] font-mono text-[var(--text-primary)] hover:opacity-85 transition truncate max-w-[165px]"
          title="Open Venues Portfolio & Scenarios"
        >
          <span className="truncate">{activeScenario?.name ?? 'Live Run'}</span>
        </button>

        <span
          className={`hidden md:inline-flex items-center px-2 py-0.5 rounded border text-[10px] font-mono font-semibold uppercase tracking-[0.06em] whitespace-nowrap ${complianceStatus.cls}`}
        >
          {complianceStatus.label}
        </span>

        <button
          type="button"
          onClick={() => {
            if (!neuralEntitled) {
              openUpgradeModal(
                'Unlock FZ Jülich 50-D ONNX Neural SFM + 2,500+ agents with Event Pass or Venue Pro.',
                'pro_monthly'
              );
            } else {
              setEngineSettingsOpen((v) => !v);
            }
          }}
          title={
            neuralEntitled
              ? 'FZ Jülich 50-D Neural SFM active for this tier'
              : 'Free Explorer uses Analytical SFM (500-agent preview). Click to upgrade.'
          }
          className={`hidden lg:inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[10px] font-mono font-semibold whitespace-nowrap transition ${
            neuralEntitled && neuralEnabled
              ? 'border-[#389E68]/45 bg-[#389E68]/10 text-[#389E68]'
              : 'border-[var(--border-hairline)] well-concrete text-[var(--text-secondary)] hover:border-[var(--accent-thermal)]'
          }`}
        >
          <span>
            {neuralEntitled && neuralEnabled
              ? `Neural SFM · ${planTier === 'agency' ? 'Agency' : planTier === 'event_pass' ? 'Event Pass' : 'Pro'}`
              : isPaidPlanTier(planTier)
              ? `Analytical SFM · ${planTierLabel(planTier)}`
              : 'Analytical SFM · Free'}
          </span>
        </button>
      </div>

      {/* Center: Live Peak Density Sparkline + Stopwatch + Incident Posture */}
      <div className="flex items-center gap-2 shrink-0 min-w-0">
        <div className="flex items-center gap-2 px-2.5 py-1 rounded well-concrete">
          <span className="text-[10px] font-mono uppercase tracking-[0.08em] text-[var(--text-muted)]">
            PEAK
          </span>
          <span className={`text-xs font-mono font-semibold tabular-nums ${peakColor}`}>
            {smoothPeak.toFixed(1)} ppl/m²
          </span>
          <svg
            width={sparkW}
            height={sparkH}
            viewBox={`0 0 ${sparkW} ${sparkH}`}
            className="hidden sm:block overflow-visible"
            aria-hidden="true"
          >
            <line
              x1={0}
              y1={sparkH - (5.0 / maxD) * (sparkH - 4) - 2}
              x2={sparkW}
              y2={sparkH - (5.0 / maxD) * (sparkH - 4) - 2}
              stroke={palette.thermalCrush}
              strokeWidth={0.8}
              strokeDasharray="2 2"
              opacity={0.6}
            />
            {points && (
              <polyline
                fill="none"
                stroke={strokeCol}
                strokeWidth={1.6}
                strokeLinejoin="round"
                strokeLinecap="round"
                points={points}
              />
            )}
          </svg>
        </div>

        <div className="hidden md:flex items-center gap-1.5 text-xs font-mono tabular-nums">
          <span className="text-[10px] uppercase tracking-[0.08em] text-[var(--text-muted)]">TIME</span>
          <span className="text-[var(--text-primary)] font-medium">{formatStopwatch(telemetry.elapsedSec)}</span>
        </div>

        <IncidentPostureBadge />
      </div>

      {/* Right: Engine Settings Popover, Save Scenario & Export Audit */}
      <div className="flex items-center gap-1.5 shrink-0 relative">
        <button
          type="button"
          onClick={() => setEngineSettingsOpen((v) => !v)}
          aria-expanded={engineSettingsOpen}
          title="Engine & Visual Settings (Theme, Heatmap, Floor Lens, X-Ray, Seed)"
          className={`h-7 px-2 rounded well-concrete text-xs font-medium flex items-center gap-1 transition ${
            engineSettingsOpen
              ? 'border border-[var(--accent-thermal)] text-[var(--text-primary)]'
              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
          }`}
        >
          <Settings className="w-3.5 h-3.5" />
          <span className="hidden md:inline">Engine Settings</span>
        </button>

        {engineSettingsOpen && (
          <div
            role="dialog"
            aria-label="Engine settings"
            className="absolute right-0 top-9 w-72 rounded-[6px] panel-concrete p-3 shadow-2xl space-y-2.5 z-50 text-xs"
          >
            <div className="flex items-center justify-between border-b border-[var(--border-hairline)] pb-1.5">
              <span className="text-[10px] font-mono uppercase tracking-[0.08em] text-[var(--text-muted)]">
                ENGINE &amp; VISUAL SETTINGS
              </span>
              <span className="text-[10px] font-mono text-[var(--text-secondary)]">
                SEED #{telemetry.realism?.seedUsed ?? activeScenario?.seed ?? 1337}
              </span>
            </div>

            <div className="flex items-center justify-between">
              <span className="text-[var(--text-secondary)]">Viewport Lighting</span>
              <button
                type="button"
                onClick={() => setUiTheme(uiTheme === 'dark' ? 'print' : 'dark')}
                className="h-7 px-2 rounded-[3px] well-concrete flex items-center gap-1.5 text-[11px] font-medium"
              >
                {uiTheme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
                <span>{uiTheme === 'dark' ? 'Daylight' : 'Dark Studio'}</span>
              </button>
            </div>

            <div className="space-y-1">
              <span className="text-[10.5px] font-mono text-[var(--text-muted)]">Floor Lens</span>
              <div className="grid grid-cols-4 gap-1">
                {(['thermal', 'crush', 'flow', 'catchment'] as FloorLens[]).map((lens) => (
                  <button
                    key={lens}
                    type="button"
                    onClick={() => setFloorLens(lens)}
                    className={`h-6 rounded-[3px] text-[10px] font-mono capitalize ${
                      floorLens === lens
                        ? 'bg-[var(--action-primary)] text-[var(--action-primary-text)] font-semibold'
                        : 'well-concrete text-[var(--text-muted)]'
                    }`}
                  >
                    {lens}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between">
              <span className="text-[var(--text-secondary)]">Thermal Heatmap (H)</span>
              <button
                type="button"
                onClick={toggleHeatmap}
                className={`h-6 px-2.5 rounded-[3px] font-mono text-[10.5px] ${
                  showHeatmap
                    ? 'bg-[var(--status-pass-bg)] text-[var(--status-pass)] font-semibold'
                    : 'well-concrete text-[var(--text-muted)]'
                }`}
              >
                {showHeatmap ? 'ON' : 'OFF'}
              </button>
            </div>

            <div className="flex items-center justify-between">
              <span className="text-[var(--text-secondary)]">Agent Neural X-Ray</span>
              <button
                type="button"
                disabled={simEngine.buffer.activeCount === 0}
                onClick={() =>
                  setSelectedAgentIdx(
                    selectedAgentIdx !== null ? null : simEngine.buffer.activeCount > 0 ? 0 : null
                  )
                }
                className="h-6 px-2.5 rounded-[3px] well-concrete font-mono text-[10.5px] disabled:opacity-45"
              >
                {selectedAgentIdx !== null ? `Hide #${selectedAgentIdx}` : 'Inspect #0'}
              </button>
            </div>

            <div className="flex items-center justify-between">
              <span className="text-[var(--text-secondary)]">50-D Neural SFM</span>
              <button
                type="button"
                onClick={() => {
                  if (!neuralEntitled) {
                    openUpgradeModal('50-D ONNX Neural SFM unlocks with Pro ($3/mo · ₹200/mo).');
                    return;
                  }
                  setNeuralEnabled(!neuralEnabled);
                }}
                className="h-6 px-2.5 rounded-[3px] well-concrete font-mono text-[10.5px]"
              >
                {neuralEntitled ? (neuralEnabled ? 'ONNX Active' : 'Analytical') : 'Pro Only'}
              </button>
            </div>

            <div className="flex items-center justify-between pt-1 border-t border-[var(--border-hairline)]">
              <span className="text-[var(--text-secondary)]">Vendor Currency</span>
              <div className="flex rounded-[3px] well-concrete p-0.5 text-[10.5px] font-mono">
                {(['USD', 'INR'] as const).map((cur) => (
                  <button
                    key={cur}
                    type="button"
                    onClick={() => setCurrency(cur)}
                    className={`px-2 py-0.5 rounded-[2px] ${
                      currency === cur
                        ? 'bg-[var(--action-primary)] text-[var(--action-primary-text)] font-semibold'
                        : 'text-[var(--text-muted)]'
                    }`}
                  >
                    {cur === 'INR' ? '₹ INR' : '$ USD'}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        <button
          type="button"
          disabled={saving}
          onClick={handleSave}
          className="h-7 px-2.5 rounded well-concrete hover:opacity-90 text-xs font-medium text-[var(--text-primary)] flex items-center gap-1.5 transition disabled:opacity-50"
          title="Save current telemetry snapshot into Scenario"
        >
          {savedToast ? (
            <>
              <Check className="w-3.5 h-3.5 text-[var(--thermal-safe)]" />
              <span className="text-[var(--thermal-safe)]">Saved</span>
            </>
          ) : (
            <>
              <Bookmark className="w-3.5 h-3.5 text-[var(--text-muted)]" />
              <span>{saving ? 'Saving' : 'Save Scenario'}</span>
            </>
          )}
        </button>

        <button
          type="button"
          disabled={exporting}
          onClick={handleExportAudit}
          className="h-7 px-2.5 rounded bg-[var(--action-primary)] text-[var(--action-primary-text)] hover:opacity-92 text-xs font-medium flex items-center gap-1.5 transition disabled:opacity-50"
          title="Export verifiable Safety Audit Dossier PNG"
        >
          <Download className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">{exporting ? 'Exporting' : 'Export Audit'}</span>
        </button>
      </div>
    </header>
  );
}
