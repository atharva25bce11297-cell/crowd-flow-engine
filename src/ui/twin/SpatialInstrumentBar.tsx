import {
  Box,
  Camera,
  Check,
  Layers,
  Maximize2,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  Ruler,
  Tag,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { HARDWARE_CATALOG } from '../../constants/hardwareCatalog';
import { subscribeCompassAzimuth } from '../../scene/compassBus';
import { captureTwinCanvasSnapshot } from '../../scene/snapshotBus';
import { useProjectStore } from '../../store/useProjectStore';
import { simEngine as liveSimEngine, useSimStore } from '../../store/useSimStore';
import { formatLength } from '../../utils/units';

export function PlacingModeBanner() {
  const viewportTool = useSimStore((s) => s.viewportTool);
  const setViewportTool = useSimStore((s) => s.setViewportTool);
  const selectedManualHardware = useSimStore((s) => s.selectedManualHardware);
  const manualBarrierAngleDeg = useSimStore((s) => s.manualBarrierAngleDeg);
  const cycleManualBarrierAngle = useSimStore((s) => s.cycleManualBarrierAngle);
  const verifyManualPlacement = useSimStore((s) => s.verifyManualPlacement);
  const telemetryDirectives = useSimStore((s) => s.telemetry.directives);
  const optimizerSimulating = useSimStore((s) => s.optimizerSimulating);

  if (viewportTool !== 'PLACE_CUSTOM_BARRIER') return null;
  const manualCount = telemetryDirectives.filter((d) => d.id.startsWith('manual-')).length;

  return (
    <div className="pointer-events-auto px-3 py-1.5 rounded-lg backdrop-blur-md bg-[var(--bg-panel)]/95 border border-[var(--accent-thermal)]/55 text-[10.5px] font-mono text-[var(--text-primary)] flex items-center gap-2 shadow-md whitespace-nowrap">
      <span>
        Placing: <strong>{HARDWARE_CATALOG[selectedManualHardware].shortName}</strong> ·{' '}
        {manualBarrierAngleDeg}° · Esc to cancel
      </span>
      <button
        type="button"
        onClick={cycleManualBarrierAngle}
        className="px-1.5 py-0.5 rounded-[3px] well-concrete inline-flex items-center gap-1 text-[10px]"
        title="Rotate orientation (R)"
      >
        <RotateCw className="w-3 h-3" />
        <span>R</span>
      </button>
      {manualCount > 0 && (
        <button
          type="button"
          disabled={optimizerSimulating}
          onClick={() => void verifyManualPlacement()}
          className="px-2 py-0.5 rounded-[3px] action-primary text-[10px] font-semibold"
        >
          Test ({manualCount})
        </button>
      )}
      <button
        type="button"
        onClick={() => setViewportTool('ORBIT')}
        className="text-[var(--text-muted)] hover:text-[var(--text-primary)]"
        title="Cancel placing mode (Esc)"
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  );
}

/**
 * Single Unified Bottom-Center Architectural Spatial Instrument Dock:
 * Consolidates Playback (Play/Pause, Reset, 1x/2x), View (2D Plan / 3D),
 * Spatial Tools (Measure (M), m / ft, Fit (F), Labels), Compass, and Snapshot.
 */
export function SpatialInstrumentBar() {
  const isPlaying = useSimStore((s) => s.isPlaying);
  const togglePlaying = useSimStore((s) => s.togglePlaying);
  const resetSimulation = useSimStore((s) => s.resetSimulation);
  const timeScale = useSimStore((s) => s.timeScale);
  const setTimeScale = useSimStore((s) => s.setTimeScale);

  const cameraPreset = useSimStore((s) => s.cameraPreset);
  const setCameraPreset = useSimStore((s) => s.setCameraPreset);
  const viewportTool = useSimStore((s) => s.viewportTool);
  const setViewportTool = useSimStore((s) => s.setViewportTool);
  const unitSystem = useSimStore((s) => s.unitSystem);
  const toggleUnitSystem = useSimStore((s) => s.toggleUnitSystem);
  const measurePoints = useSimStore((s) => s.measurePoints);
  const clearMeasurePoints = useSimStore((s) => s.clearMeasurePoints);
  const showCalloutLabels = useSimStore((s) => s.showCalloutLabels);
  const toggleCalloutLabels = useSimStore((s) => s.toggleCalloutLabels);
  const setPage = useSimStore((s) => s.setPage);

  const projects = useProjectStore((s) => s.projects);
  const activeProjectId = useProjectStore((s) => s.activeProjectId);
  const attachScenarioSnapshot = useProjectStore((s) => s.attachScenarioSnapshot);
  const setLiveSnapshotDataUrl = useSimStore((s) => s.setLiveSnapshotDataUrl);

  const compassNeedleRef = useRef<SVGSVGElement>(null);
  const [snapshotToast, setSnapshotToast] = useState<'idle' | 'saved' | 'error'>('idle');

  useEffect(() => {
    return subscribeCompassAzimuth((azimuthRad) => {
      if (!compassNeedleRef.current) return;
      const deg = -(azimuthRad * 180) / Math.PI;
      compassNeedleRef.current.style.transform = `rotate(${deg.toFixed(1)}deg)`;
    });
  }, []);

  const is2D = cameraPreset === 'TOP_DOWN';
  const isMeasure = viewportTool === 'MEASURE';

  const metersPerCell =
    liveSimEngine.grid.widthMeters / Math.max(1, liveSimEngine.grid.cols);
  const measuredMeters =
    measurePoints.a && measurePoints.b
      ? Math.hypot(
          measurePoints.b.wx - measurePoints.a.wx,
          measurePoints.b.wz - measurePoints.a.wz
        ) * metersPerCell
      : null;

  const handleSnapshotToReport = () => {
    const dataUrl = captureTwinCanvasSnapshot();
    if (!dataUrl) {
      setSnapshotToast('error');
      window.setTimeout(() => setSnapshotToast('idle'), 2200);
      return;
    }
    const activeProject =
      projects.find((p) => p.id === activeProjectId) ?? projects[0];
    const activeScenario =
      activeProject?.scenarios.find(
        (sc) => sc.id === activeProject.activeScenarioId
      ) ?? activeProject?.scenarios[0];
    setLiveSnapshotDataUrl(dataUrl);
    if (activeProject && activeScenario) {
      attachScenarioSnapshot(activeProject.id, activeScenario.id, dataUrl);
    }
    setSnapshotToast('saved');
    window.setTimeout(() => setSnapshotToast('idle'), 3200);
  };

  return (
    <div className="pointer-events-auto flex flex-col items-center gap-1.5 max-w-full">
      {/* Slim contextual helper pills above unified dock */}
      {measuredMeters !== null && (
        <div className="px-2.5 py-1 rounded-md backdrop-blur-md bg-[var(--bg-panel)]/90 border border-[var(--thermal-safe)]/55 text-[10.5px] font-mono text-[var(--text-primary)] tabular-nums flex items-center gap-2 shadow-sm">
          <span className="text-[var(--thermal-safe)] font-semibold">DIST</span>
          <span>{formatLength(measuredMeters, unitSystem, 1)}</span>
          <button
            type="button"
            onClick={() => clearMeasurePoints()}
            aria-label="Clear measurement"
            title="Clear measurement (Esc)"
            className="text-[var(--text-muted)] hover:text-[var(--text-primary)]"
          >
            <X className="w-3 h-3" strokeWidth={1.5} />
          </button>
        </div>
      )}

      {snapshotToast === 'saved' && (
        <div className="px-2.5 py-1 rounded-md backdrop-blur-md bg-[var(--bg-panel)]/95 border border-[var(--status-pass)]/50 text-[10.5px] font-mono text-[var(--status-pass)] flex items-center gap-2 shadow-sm">
          <Check className="w-3 h-3" strokeWidth={1.5} />
          <span>Snapshot attached</span>
          <button
            type="button"
            onClick={() => setPage('REPORTS')}
            className="underline font-semibold text-[var(--text-primary)]"
          >
            Open Crew Sheet →
          </button>
        </div>
      )}

      {/* Unified Bottom-Center Spatial Instrument Dock */}
      <div
        role="toolbar"
        aria-label="Spatial viewport and playback dock"
        className="flex flex-wrap items-center justify-center gap-1 p-1 rounded-xl backdrop-blur-md bg-[var(--bg-panel)]/92 border border-[var(--border-hairline)] shadow-lg text-[10.5px] font-mono"
      >
        {/* 1. Playback: Play/Pause, Reset, 1x/2x */}
        <button
          type="button"
          onClick={togglePlaying}
          title={isPlaying ? 'Pause simulation (Space)' : 'Play simulation (Space)'}
          aria-label={isPlaying ? 'Pause simulation' : 'Play simulation'}
          className="h-7 px-2 rounded-[5px] bg-[var(--action-primary)] text-[var(--action-primary-text)] font-semibold flex items-center gap-1 transition"
        >
          {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
          <span className="hidden sm:inline">{isPlaying ? 'Pause' : 'Play'}</span>
        </button>

        <button
          type="button"
          onClick={resetSimulation}
          title="Reset simulation to t=0"
          aria-label="Reset simulation"
          className="h-7 px-2 rounded-[5px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-black/10 flex items-center gap-1 transition"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span className="hidden md:inline">Reset</span>
        </button>

        <div className="flex rounded-[5px] well-concrete p-0.5">
          {([1, 2] as const).map((spd) => (
            <button
              key={spd}
              type="button"
              onClick={() => setTimeScale(spd)}
              title={`Set simulation speed to ${spd}x`}
              className={`h-6 px-1.5 rounded-[3px] text-[10px] tabular-nums transition ${
                timeScale === spd
                  ? 'bg-[var(--action-primary)] text-[var(--action-primary-text)] font-semibold'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              {spd}x
            </button>
          ))}
        </div>

        <div className="w-px h-4 bg-[var(--border-hairline)]" />

        {/* 2. View: 2D Plan / 3D */}
        <button
          type="button"
          onClick={() => setCameraPreset(is2D ? 'OVERVIEW' : 'TOP_DOWN')}
          aria-pressed={is2D}
          title={is2D ? 'Switch to 3D Maquette view' : 'Switch to 2D Top-Down CAD Plan'}
          className={`h-7 px-2 rounded-[5px] flex items-center gap-1 transition ${
            is2D
              ? 'bg-[var(--action-primary)] text-[var(--action-primary-text)] font-semibold'
              : 'text-[var(--text-primary)] hover:bg-black/10'
          }`}
        >
          {is2D ? <Layers className="w-3.5 h-3.5" /> : <Box className="w-3.5 h-3.5" />}
          <span>{is2D ? '2D Plan' : '3D'}</span>
        </button>

        {/* 3. Spatial Tools: Measure (M), m / ft (U), Fit (F), Labels */}
        <button
          type="button"
          onClick={() => setViewportTool(isMeasure ? 'ORBIT' : 'MEASURE')}
          aria-pressed={isMeasure}
          title="Measure floor distance (M) · Esc to clear"
          className={`h-7 px-2 rounded-[5px] flex items-center gap-1 transition ${
            isMeasure
              ? 'bg-[var(--thermal-safe)]/20 text-[var(--thermal-safe)] border border-[var(--thermal-safe)]/50 font-semibold'
              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-black/10'
          }`}
        >
          <Ruler className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Measure</span>
          <kbd className="text-[9px] opacity-65">M</kbd>
        </button>

        <button
          type="button"
          onClick={toggleUnitSystem}
          title="Toggle Metric (m) / Imperial (ft) units (U)"
          className="h-7 px-2 rounded-[5px] well-concrete text-[var(--text-primary)] flex items-center gap-1 tabular-nums transition"
        >
          <span className={unitSystem === 'metric' ? 'font-bold text-[var(--accent-thermal)]' : 'opacity-55'}>
            m
          </span>
          <span className="opacity-35">/</span>
          <span className={unitSystem === 'imperial' ? 'font-bold text-[var(--accent-thermal)]' : 'opacity-55'}>
            ft
          </span>
        </button>

        <button
          type="button"
          onClick={() => setCameraPreset('OVERVIEW')}
          title="Zoom to fit venue (F)"
          className="h-7 px-2 rounded-[5px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-black/10 flex items-center gap-1 transition"
        >
          <Maximize2 className="w-3.5 h-3.5" />
          <span className="hidden md:inline">Fit</span>
        </button>

        <button
          type="button"
          onClick={toggleCalloutLabels}
          aria-pressed={showCalloutLabels}
          title="Toggle 3D hardware callout labels (A1, M1, G1)"
          className={`h-7 px-2 rounded-[5px] flex items-center gap-1 transition ${
            showCalloutLabels
              ? 'bg-[var(--accent-thermal)]/15 text-[var(--accent-thermal)] border border-[var(--accent-thermal)]/45 font-semibold'
              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-black/10'
          }`}
        >
          <Tag className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Labels</span>
        </button>

        {/* True North Compass */}
        <button
          type="button"
          onClick={() => setCameraPreset('OVERVIEW')}
          title="True North orientation"
          aria-label="True North compass indicator"
          className="w-7 h-7 rounded-[5px] text-[var(--text-primary)] hover:bg-black/10 flex items-center justify-center transition relative"
        >
          <svg
            ref={compassNeedleRef}
            viewBox="0 0 24 24"
            className="w-4 h-4 transition-transform duration-75"
            aria-hidden="true"
          >
            <circle
              cx="12"
              cy="12"
              r="9.5"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.2"
              strokeOpacity="0.32"
            />
            <polygon points="12,3.5 14.8,12 12,10.3 9.2,12" fill="#E85D2A" />
            <polygon points="12,20.5 14.5,12.8 12,14.2 9.5,12.8" fill="currentColor" fillOpacity="0.45" />
          </svg>
          <span className="absolute -top-0.5 right-0.5 text-[7px] font-bold text-[#E85D2A] leading-none">
            N
          </span>
        </button>

        <div className="w-px h-4 bg-[var(--border-hairline)]" />

        {/* 4. Snapshot to Crew Field Sheet */}
        <button
          type="button"
          onClick={handleSnapshotToReport}
          title="Capture 3D viewport PNG and attach to Crew Field Sheet"
          className="h-7 px-2.5 rounded-[5px] bg-[var(--action-primary)] text-[var(--action-primary-text)] hover:opacity-90 flex items-center gap-1.5 font-medium transition"
        >
          <Camera className="w-3.5 h-3.5" />
          <span>Snapshot</span>
        </button>
      </div>
    </div>
  );
}
