import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  Camera,
  Compass,
  Crosshair,
  Download,
  Eye,
  Flame,
  FolderOpen,
  LogIn,
  LogOut,
  Map as MapIcon,
  Move,
  Pause,
  Play,
  Radar,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  SquareDashedMousePointer,
  Trash2,
  Upload,
} from 'lucide-react';
import { useState } from 'react';
import { stripBarricades } from '../engine/optimizer';
import { generateTacticalBriefPNG, triggerBlobDownload } from '../export/tacticalBrief';
import { VENUE_PRESETS } from '../presets/venues';
import { saveSimulationRun, saveVenueRevision } from '../services/api';
import { simEngine, useSimStore } from '../store/useSimStore';
import { FloorLens } from '../types';
import { BrandLogo } from './BrandLogo';

const FLOOR_LENS_OPTIONS: Array<{ id: Exclude<FloorLens, 'none'>; label: string }> = [
  { id: 'thermal', label: 'LIVE THERMAL' },
  { id: 'crush', label: 'CUMULATIVE CRUSH' },
  { id: 'flow', label: 'FLOW VECTORS' },
  { id: 'catchment', label: 'EXIT CATCHMENT' },
];

/**
 * Floating 4-lens floor instrument switcher (Dieter Rams Warm Concrete pill).
 * Clicking an already-active lens toggles it off ('none') for pure CAD concrete.
 */
export function FloorLensSwitcher() {
  const floorLens = useSimStore((s) => s.floorLens);
  const setFloorLens = useSimStore((s) => s.setFloorLens);

  return (
    <div
      role="group"
      aria-label="Analytical floor lens"
      className="pointer-events-auto inline-flex items-center gap-0.5 p-1 rounded-lg panel-concrete"
    >
      {FLOOR_LENS_OPTIONS.map((opt) => {
        const active = floorLens === opt.id;
        return (
          <button
            key={opt.id}
            type="button"
            aria-pressed={active}
            onClick={() => setFloorLens(active ? 'none' : opt.id)}
            className={`px-2.5 py-1 rounded-[5px] text-[10px] font-mono uppercase tracking-[0.07em] transition whitespace-nowrap ${
              active
                ? opt.id === 'thermal' || opt.id === 'crush'
                  ? 'bg-[#E85D2A] text-[#F4F1EA] font-semibold shadow-sm'
                  : 'bg-[var(--action-primary)] text-[var(--action-primary-text)] font-semibold shadow-sm'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-black/10'
            }`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

function formatExposureClock(sec: number): string {
  const clamped = Math.max(0, sec);
  const mins = String(Math.floor(clamped / 60)).padStart(2, '0');
  const rem = (clamped % 60).toFixed(1).padStart(4, '0');
  return `${mins}:${rem}`;
}

/**
 * Predictive Horizon & Crush Exposure Stopwatch pill for the Top Telemetry Bar.
 */
export function IncidentPostureBadge() {
  const peakDensity = useSimStore((s) => s.telemetry.peakDensity);
  const behaviorMode = useSimStore((s) => s.behaviorMode);
  const timeToCrushSec = useSimStore((s) => s.timeToCrushSec);
  const crushExposureSec = useSimStore((s) => s.crushExposureSec);

  const inCrushOrPanic = peakDensity >= 5.0 || behaviorMode === 'PANIC';

  if (inCrushOrPanic) {
    return (
      <div
        aria-label="Crush exposure stopwatch"
        className="hidden sm:flex items-center gap-1.5 px-2.5 py-1 rounded border border-[#E85D2A]/65 bg-[#E85D2A]/15 text-[#E85D2A] text-[10.5px] font-mono font-semibold tabular-nums whitespace-nowrap"
      >
        <span className="inline-block w-1.5 h-1.5 rounded-full bg-[#E85D2A] animate-pulse" aria-hidden="true" />
        <span>CRUSH EXPOSURE {formatExposureClock(crushExposureSec)}</span>
      </div>
    );
  }

  if (timeToCrushSec !== null) {
    return (
      <div
        aria-label="Predictive crush horizon"
        className="hidden sm:flex items-center gap-1.5 px-2.5 py-1 rounded border border-[#D99B26]/65 bg-[#D99B26]/15 text-[#D99B26] text-[10.5px] font-mono font-semibold tabular-nums whitespace-nowrap"
      >
        <span className="inline-block w-1.5 h-1.5 rounded-full bg-[#D99B26]" aria-hidden="true" />
        <span>PROJECTED LOS F IN {timeToCrushSec}s</span>
      </div>
    );
  }

  return null;
}

export function TopStatusBar() {
  const activePresetId = useSimStore((s) => s.activePresetId);
  const selectPreset = useSimStore((s) => s.selectPreset);
  const setPage = useSimStore((s) => s.setPage);
  const user = useSimStore((s) => s.user);
  const openAuthModal = useSimStore((s) => s.openAuthModal);
  const telemetry = useSimStore((s) => s.telemetry);
  const fps = useSimStore((s) => s.fps);

  const threatStatus =
    telemetry.peakDensity > 5.0
      ? {
          label: 'CRUSH CRITICAL',
          cls: 'bg-[#EF4444]/15 text-[#EF4444] border-[#EF4444]',
        }
      : telemetry.peakDensity >= 2.5
      ? {
          label: 'ELEVATED FLOW',
          cls: 'bg-[#F59E0B]/15 border-[#F59E0B] text-[#F59E0B]',
        }
      : {
          label: 'NOMINAL',
          cls: 'bg-[#22D3EE]/15 border-[#22D3EE] text-[#22D3EE]',
        };

  return (
    <header className="h-14 shrink-0 px-4 border-b border-[#1E232E] bg-[#0B0D11] flex items-center justify-between gap-3 z-20">
      <div className="flex items-center gap-3">
        <button
          onClick={() => setPage('INTRO')}
          className="p-1.5 rounded-md border border-[#2D3545] hover:bg-[#161B24] text-[#9CA3AF] hover:text-[#F3F4F6] transition"
          title="Back to Front Page"
        >
          <ArrowLeft className="w-4 h-4" />
        </button>

        <div className="flex items-center gap-2.5">
          <BrandLogo size={32} />
          <div>
            <div className="flex items-center gap-2">
              <span className="font-semibold text-xs sm:text-sm tracking-[0.14em] text-[#F3F4F6] uppercase">
                CROWD FLOW ENGINE
              </span>
              <span className="px-1.5 py-0.5 rounded bg-[#11141B] text-[10px] font-mono text-[#10B981] border border-[#1E232E] tabular-nums">
                {fps} FPS
              </span>
              {telemetry.densityScale > 1 && (
                <span className="px-1.5 py-0.5 rounded bg-[#11141B] text-[10px] font-mono text-[#22D3EE] border border-[#1E232E] tabular-nums">
                  1:{telemetry.densityScale} Scale
                </span>
              )}
            </div>
            <p className="text-[10px] font-mono text-[#6B7280] leading-none hidden sm:block">
              Cyan: &lt;2.5 Safe · Amber: 2.5–5.0 Elevated · Vermilion: &gt;5.0 Crush
            </p>
          </div>
        </div>
      </div>

      <div className="flex items-center gap-2">
        {/* Always-Visible 6-Map Selector */}
        <select
          value={VENUE_PRESETS.some((p) => p.id === activePresetId) ? activePresetId : ''}
          onChange={(e) => {
            if (e.target.value) selectPreset(e.target.value);
          }}
          className="px-2.5 py-1.5 rounded-md bg-[#11141B] border border-[#2D3545] text-xs font-medium text-[#F3F4F6] focus:outline-none focus:border-[#22D3EE] cursor-pointer"
          title="Switch Venue Map"
        >
          {!VENUE_PRESETS.some((p) => p.id === activePresetId) && (
            <option value="">Custom Blueprint ({simEngine.grid.name})</option>
          )}
          {VENUE_PRESETS.map((preset) => (
            <option key={preset.id} value={preset.id}>
              Map: {preset.name} ({preset.widthMeters}m)
            </option>
          ))}
        </select>

        <button
          onClick={() => setPage('SETUP')}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#11141B] hover:bg-[#161B24] border border-[#2D3545] text-xs font-medium text-[#F3F4F6] transition"
        >
          <Upload className="w-3.5 h-3.5" />
          <span className="hidden md:inline">Blueprint &amp; Range</span>
        </button>

        <button
          onClick={() => (user ? setPage('DASHBOARD') : openAuthModal())}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#11141B] hover:bg-[#161B24] border border-[#2D3545] text-xs font-medium text-[#9CA3AF] hover:text-[#F3F4F6] transition"
          title={user ? 'Open Saved Venue Archive' : 'Sign in to archive layouts & briefs'}
        >
          <FolderOpen className="w-3.5 h-3.5 text-[#22D3EE]" />
          <span className="hidden lg:inline">{user ? 'My Venues' : 'Sign In'}</span>
        </button>

        <IncidentPostureBadge />

        <div
          className={`flex items-center gap-1.5 px-3 py-1 rounded border text-[11px] font-mono font-semibold tracking-wider ${threatStatus.cls}`}
        >
          <span className="w-2 h-2 rounded-full bg-current" />
          {threatStatus.label}
        </div>
      </div>
    </header>
  );
}

export function CameraViewBar() {
  const cameraPreset = useSimStore((s) => s.cameraPreset);
  const setCameraPreset = useSimStore((s) => s.setCameraPreset);

  return (
    <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-1 p-1 rounded-lg bg-[#11141B]/95 backdrop-blur-md border border-[#1E232E] shadow-lg max-w-full">
      <button
        onClick={() => setCameraPreset('FREE_VIEW')}
        className={`flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium transition ${
          cameraPreset === 'FREE_VIEW'
            ? 'bg-[#10B981] text-[#0B0D11] font-semibold'
            : 'text-[#9CA3AF] hover:bg-[#1E232E] hover:text-[#F3F4F6]'
        }`}
        title="Free 3D orbit, pan, and zoom camera"
      >
        <Move className="w-3.5 h-3.5" /> Free View
      </button>
      <button
        onClick={() => setCameraPreset('OVERVIEW')}
        className={`flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium transition ${
          cameraPreset === 'OVERVIEW'
            ? 'bg-[#1E232E] text-[#F3F4F6] border border-[#2D3545]'
            : 'text-[#9CA3AF] hover:bg-[#1E232E] hover:text-[#F3F4F6]'
        }`}
      >
        <Camera className="w-3.5 h-3.5" /> Drone Overview
      </button>
      <button
        onClick={() => setCameraPreset('STREET_LEVEL')}
        className={`flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium transition ${
          cameraPreset === 'STREET_LEVEL'
            ? 'bg-[#1E232E] text-[#F3F4F6] border border-[#2D3545]'
            : 'text-[#9CA3AF] hover:bg-[#1E232E] hover:text-[#F3F4F6]'
        }`}
      >
        <Compass className="w-3.5 h-3.5" /> Street Level
      </button>
      <button
        onClick={() => setCameraPreset('SIDE_PROFILE')}
        className={`flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium transition ${
          cameraPreset === 'SIDE_PROFILE'
            ? 'bg-[#1E232E] text-[#F3F4F6] border border-[#2D3545]'
            : 'text-[#9CA3AF] hover:bg-[#1E232E] hover:text-[#F3F4F6]'
        }`}
      >
        <Eye className="w-3.5 h-3.5" /> Side Profile
      </button>
      <button
        onClick={() => setCameraPreset('LOCK_ON')}
        className={`flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium transition ${
          cameraPreset === 'LOCK_ON'
            ? 'bg-[#F3F4F6] text-[#0B0D11] font-semibold'
            : 'text-[#9CA3AF] hover:bg-[#1E232E] hover:text-[#F3F4F6]'
        }`}
      >
        <Crosshair className="w-3.5 h-3.5" /> Hotspot Lock-On
      </button>
      <button
        onClick={() => setCameraPreset('TOP_DOWN')}
        className={`flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium transition ${
          cameraPreset === 'TOP_DOWN'
            ? 'bg-[#22D3EE]/20 text-[#22D3EE] border border-[#22D3EE]/50'
            : 'text-[#9CA3AF] hover:bg-[#1E232E] hover:text-[#F3F4F6]'
        }`}
      >
        <MapIcon className="w-3.5 h-3.5" /> Top-Down Map
      </button>
    </div>
  );
}

export function ViewportOverlayTools() {
  const viewportTool = useSimStore((s) => s.viewportTool);
  const setViewportTool = useSimStore((s) => s.setViewportTool);
  const dynamicHazardActive = useSimStore((s) => s.dynamicHazardActive);
  const toggleDynamicHazard = useSimStore((s) => s.toggleDynamicHazard);
  const clearAllHazards = useSimStore((s) => s.clearAllHazards);
  const hazardCount = useSimStore((s) => s.telemetry.hazardCount);
  const showHeatmap = useSimStore((s) => s.showHeatmap);
  const toggleHeatmap = useSimStore((s) => s.toggleHeatmap);
  const isPlaying = useSimStore((s) => s.isPlaying);
  const togglePlaying = useSimStore((s) => s.togglePlaying);
  const resetSimulation = useSimStore((s) => s.resetSimulation);

  return (
    <div className="absolute top-3 left-3 z-10 flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-[#11141B]/95 backdrop-blur-md border border-[#1E232E] shadow-lg">
        <button
          onClick={() => setViewportTool('ORBIT')}
          className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded text-xs font-medium transition ${
            viewportTool === 'ORBIT'
              ? 'bg-[#1E232E] text-[#F3F4F6] border border-[#2D3545]'
              : 'text-[#9CA3AF] hover:bg-[#1E232E] hover:text-[#F3F4F6]'
          }`}
        >
          <Eye className="w-3.5 h-3.5" /> Orbit
        </button>

        <button
          onClick={() => setViewportTool(viewportTool === 'SET_SPAWN' ? 'ORBIT' : 'SET_SPAWN')}
          className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded text-xs font-medium transition ${
            viewportTool === 'SET_SPAWN'
              ? 'bg-[#22D3EE] text-[#0B0D11] font-semibold'
              : 'text-[#9CA3AF] hover:bg-[#1E232E] hover:text-[#F3F4F6]'
          }`}
          title="Click floor to place or remove Entry Points"
        >
          <LogIn className="w-3.5 h-3.5" /> Entry Point
        </button>

        <button
          onClick={() => setViewportTool(viewportTool === 'SET_EXIT' ? 'ORBIT' : 'SET_EXIT')}
          className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded text-xs font-medium transition ${
            viewportTool === 'SET_EXIT'
              ? 'bg-[#10B981] text-[#0B0D11] font-semibold'
              : 'text-[#9CA3AF] hover:bg-[#1E232E] hover:text-[#F3F4F6]'
          }`}
          title="Click floor to place or remove Exit Points"
        >
          <LogOut className="w-3.5 h-3.5" /> Exit Point
        </button>

        <button
          onClick={() => setViewportTool(viewportTool === 'CROWD_ZONE' ? 'ORBIT' : 'CROWD_ZONE')}
          className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded text-xs font-medium transition ${
            viewportTool === 'CROWD_ZONE'
              ? 'bg-[#F3F4F6] text-[#0B0D11] font-semibold'
              : 'text-[#9CA3AF] hover:bg-[#1E232E] hover:text-[#F3F4F6]'
          }`}
          title="Click or drag a zone on the floor to spawn a crowd inside it and simulate only their exit"
        >
          <SquareDashedMousePointer className="w-3.5 h-3.5" /> Crowd Area
        </button>

        <button
          onClick={() => setViewportTool(viewportTool === 'HAZARD' ? 'ORBIT' : 'HAZARD')}
          className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded text-xs font-medium transition ${
            viewportTool === 'HAZARD'
              ? 'bg-[#F59E0B] text-[#0B0D11] font-semibold'
              : 'text-[#9CA3AF] hover:bg-[#1E232E] hover:text-[#F3F4F6]'
          }`}
        >
          <Flame className="w-3.5 h-3.5" /> Drop Barrier
        </button>

        <button
          onClick={() =>
            setViewportTool(viewportTool === 'DYNAMIC_HAZARD' ? 'ORBIT' : 'DYNAMIC_HAZARD')
          }
          className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded text-xs font-medium transition ${
            viewportTool === 'DYNAMIC_HAZARD' || dynamicHazardActive
              ? 'bg-[#22D3EE] text-[#0B0D11] font-semibold'
              : 'text-[#9CA3AF] hover:bg-[#1E232E] hover:text-[#F3F4F6]'
          }`}
          title="Click anywhere on the pavement to drop or relocate a moving service vehicle hazard"
        >
          <Radar className="w-3.5 h-3.5" />
          {viewportTool === 'DYNAMIC_HAZARD'
            ? 'Click Field to Drop'
            : dynamicHazardActive
            ? 'Move Dynamic Hazard'
            : 'Dynamic Hazard'}
        </button>

        {hazardCount > 0 && (
          <button
            onClick={clearAllHazards}
            className="flex items-center gap-1 px-2.5 py-1.5 rounded bg-[#10B981]/15 hover:bg-[#10B981]/25 border border-[#10B981]/50 text-[#10B981] text-xs font-medium transition"
            title="Remove all placed static barriers and dynamic hazards"
          >
            <Trash2 className="w-3.5 h-3.5" /> Remove Hazards ({hazardCount})
          </button>
        )}

        <button
          onClick={toggleHeatmap}
          className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded text-xs font-medium transition ${
            showHeatmap
              ? 'bg-[#10B981]/15 text-[#10B981] border border-[#10B981]/50'
              : 'text-[#6B7280] hover:bg-[#1E232E] hover:text-[#F3F4F6]'
          }`}
        >
          <Activity className="w-3.5 h-3.5" /> Heatmap
        </button>

        <div className="w-px h-5 bg-[#1E232E] mx-0.5" />

        <button
          onClick={togglePlaying}
          className="p-1.5 rounded text-[#9CA3AF] hover:bg-[#1E232E] hover:text-[#F3F4F6] transition"
          title={isPlaying ? 'Pause Simulation' : 'Resume Simulation'}
        >
          {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
        </button>

        <button
          onClick={resetSimulation}
          className="p-1.5 rounded text-[#9CA3AF] hover:bg-[#1E232E] hover:text-[#F3F4F6] transition"
          title="Reset Simulation & Clear All Obstacles"
        >
          <RotateCcw className="w-4 h-4" />
        </button>
      </div>

      {viewportTool === 'HAZARD' && (
        <div className="px-3 py-1.5 rounded bg-[#F59E0B] text-[#0B0D11] text-xs font-semibold shadow-md w-fit">
          Click pavement to place roadblock barrier · Click an existing barrier to remove it
        </div>
      )}

      {viewportTool === 'SET_SPAWN' && (
        <div className="px-3 py-1.5 rounded bg-[#22D3EE] text-[#0B0D11] text-xs font-semibold shadow-md w-fit">
          Click floor to place a 2×2 Entry Point · Click an existing cyan Entry pad to remove it
        </div>
      )}

      {viewportTool === 'SET_EXIT' && (
        <div className="px-3 py-1.5 rounded bg-[#10B981] text-[#0B0D11] text-xs font-semibold shadow-md w-fit">
          Click floor to place a 2×2 Exit Point · Click an existing green Exit pad to adjust/remove it
        </div>
      )}

      {viewportTool === 'CROWD_ZONE' && (
        <div className="px-3 py-1.5 rounded bg-[#F3F4F6] text-[#0B0D11] text-xs font-semibold shadow-md w-fit">
          Click &amp; drag (or single-click) on floor to drop a crowd within that area and simulate ONLY their exit
        </div>
      )}

      {viewportTool === 'DYNAMIC_HAZARD' && (
        <div className="px-3 py-1.5 rounded bg-[#22D3EE] text-[#0B0D11] text-xs font-semibold shadow-md flex items-center gap-2 w-fit">
          <span>Click anywhere on the pavement/field to deploy the moving Dynamic Hazard</span>
          <button
            onClick={toggleDynamicHazard}
            className="px-2 py-0.5 rounded bg-[#0B0D11] text-[#F3F4F6] text-[11px] hover:bg-[#161B24] transition"
          >
            {dynamicHazardActive ? 'Stop' : 'Quick Center Drop'}
          </button>
        </div>
      )}
    </div>
  );
}

export function RightCommandPanel() {
  const rerouteActive = useSimStore((s) => s.rerouteActive);
  const optimizedAtRate = useSimStore((s) => s.optimizedAtRate);
  const deployAdaptiveRerouting = useSimStore((s) => s.deployAdaptiveRerouting);
  const reoptimizeRerouting = useSimStore((s) => s.reoptimizeRerouting);
  const resetBaseline = useSimStore((s) => s.resetBaseline);
  const telemetry = useSimStore((s) => s.telemetry);
  const incomingRatePerMin = useSimStore((s) => s.incomingRatePerMin);
  const arrivalMode = useSimStore((s) => s.arrivalMode);
  const baselinePeakBeforeFix = useSimStore((s) => s.baselinePeakBeforeFix);
  const diagnosisSummary = useSimStore((s) => s.diagnosisSummary);
  const densityHistory = useSimStore((s) => s.densityHistory);
  const dispatchLog = useSimStore((s) => s.dispatchLog);
  const user = useSimStore((s) => s.user);
  const openAuthModal = useSimStore((s) => s.openAuthModal);
  const setPage = useSimStore((s) => s.setPage);
  const activeSavedVenueId = useSimStore((s) => s.activeSavedVenueId);
  const setSavedVenueMeta = useSimStore((s) => s.setSavedVenueMeta);
  const originalBlueprintDataUrl = useSimStore((s) => s.originalBlueprintDataUrl);

  const [exportStatus, setExportStatus] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  const handleDownloadBriefOnly = async () => {
    setExporting(true);
    setExportStatus(null);
    try {
      const brief = await generateTacticalBriefPNG({
        grid: simEngine.grid,
        densityGrid: simEngine.densityGrid,
        telemetry,
        baselinePeakBeforeFix,
        incomingRatePerMin,
        rerouteActive,
      });
      triggerBlobDownload(brief.blob, brief.fileName);
      setExportStatus(`Downloaded ${brief.fileName}`);
    } catch {
      setExportStatus('Failed to generate Tactical Brief PNG.');
    } finally {
      setExporting(false);
    }
  };

  const handleExportAndSaveProfile = async () => {
    if (!user) {
      openAuthModal();
      return;
    }
    setExporting(true);
    setExportStatus(null);
    try {
      const brief = await generateTacticalBriefPNG({
        grid: simEngine.grid,
        densityGrid: simEngine.densityGrid,
        telemetry,
        baselinePeakBeforeFix,
        incomingRatePerMin,
        rerouteActive,
      });
      triggerBlobDownload(brief.blob, brief.fileName);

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

      const baselinePeak =
        baselinePeakBeforeFix !== null
          ? Math.max(baselinePeakBeforeFix, telemetry.peakDensity)
          : telemetry.peakDensity;
      const riskBefore = Math.min(
        99,
        Math.max(telemetry.crushRiskPct, Math.round((baselinePeak / 6.8) * 85))
      );

      await saveSimulationRun({
        venue_id: savedVenue.id,
        crowd_size: telemetry.activePeople,
        arrival_mode: arrivalMode,
        baseline_peak_density: baselinePeak,
        optimized_peak_density: telemetry.peakDensity,
        crush_risk_before: riskBefore,
        crush_risk_after: telemetry.crushRiskPct,
        avg_transit_sec: telemetry.avgTransitSec,
        active_tier: telemetry.activeTier,
        directives_json: telemetry.directives,
        dispatch_notes_json: brief.marshalNotes,
        output_image_data_url: brief.dataUrl,
      });

      setExportStatus(`Saved "${savedVenue.name}" (v${savedVenue.version}) + Brief PNG`);
    } catch (err) {
      setExportStatus(err instanceof Error ? err.message : 'Profile export failed.');
    } finally {
      setExporting(false);
    }
  };

  const rateChanged =
    rerouteActive &&
    optimizedAtRate !== null &&
    Math.abs(incomingRatePerMin - optimizedAtRate) >= 120;

  const needsReopt = rateChanged || (rerouteActive && telemetry.peakDensity > 3.6);

  const densityColor =
    telemetry.peakDensity > 5.0
      ? 'text-[#EF4444]'
      : telemetry.peakDensity >= 2.5
      ? 'text-[#F59E0B]'
      : 'text-[#22D3EE]';

  const riskColor =
    telemetry.crushRiskPct >= 65
      ? 'text-[#EF4444]'
      : telemetry.crushRiskPct >= 35
      ? 'text-[#F59E0B]'
      : 'text-[#22D3EE]';

  const width = 280;
  const height = 74;
  const maxY = Math.max(7.5, ...densityHistory.map((d) => d.density));
  const thresholdY = height - (5.0 / maxY) * (height - 10) - 5;

  const points = densityHistory
    .map((pt, idx) => {
      const x =
        densityHistory.length > 1
          ? (idx / (densityHistory.length - 1)) * width
          : width;
      const y = height - (pt.density / maxY) * (height - 10) - 5;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  const deltaPct =
    rerouteActive && baselinePeakBeforeFix && baselinePeakBeforeFix > 0.1
      ? Math.round(
          ((baselinePeakBeforeFix - telemetry.peakDensity) / baselinePeakBeforeFix) * 100
        )
      : null;

  return (
    <aside className="w-full lg:w-[30%] min-w-[330px] max-w-[440px] h-full border-l border-[#1E232E] bg-[#0B0D11] flex flex-col p-4 gap-3 overflow-y-auto z-20">
      <div className="space-y-2">
        <div className="flex items-center justify-between text-[11px] font-mono">
          <span className="text-[#6B7280] uppercase tracking-wider truncate">
            {simEngine.grid.name}
          </span>
          <span
            className={`px-2 py-0.5 rounded font-semibold shrink-0 tabular-nums ${
              rerouteActive
                ? 'bg-[#10B981]/15 text-[#10B981] border border-[#10B981]/40'
                : 'bg-[#11141B] text-[#9CA3AF] border border-[#1E232E]'
            }`}
          >
            {rerouteActive ? `TIER ${telemetry.activeTier} ACTIVE` : 'BASELINE FLOW'}
          </span>
        </div>

        {!rerouteActive ? (
          <button
            onClick={deployAdaptiveRerouting}
            className="w-full py-2.5 px-4 rounded-md bg-[#10B981] hover:bg-[#34D399] text-[#0B0D11] font-semibold text-sm flex items-center justify-center gap-2 transition"
          >
            <Sparkles className="w-4 h-4" />
            Deploy Adaptive Re-Routing
          </button>
        ) : (
          <div className="space-y-1.5">
            <button
              onClick={reoptimizeRerouting}
              className={`w-full py-2.5 px-4 rounded-md font-semibold text-xs flex items-center justify-center gap-2 transition ${
                needsReopt
                  ? 'bg-[#10B981] text-[#0B0D11]'
                  : 'bg-[#10B981]/15 hover:bg-[#10B981]/25 border border-[#10B981]/50 text-[#10B981]'
              }`}
            >
              <RefreshCw className="w-3.5 h-3.5" />
              {needsReopt
                ? 'Re-Analyze & Re-Route New Load'
                : 'Re-Analyze & Re-Route Current State'}
            </button>
            <button
              onClick={resetBaseline}
              className="w-full py-2 px-4 rounded-md bg-[#11141B] hover:bg-[#161B24] border border-[#2D3545] text-[#F3F4F6] font-medium text-xs flex items-center justify-center gap-2 transition"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset Baseline (Restore Original Walls)
            </button>
          </div>
        )}

        {/* FR-3: Tactical Field Brief PNG Export & Cloud Revision Archive */}
        <div className="grid grid-cols-2 gap-1.5 pt-1">
          <button
            type="button"
            disabled={exporting}
            onClick={handleDownloadBriefOnly}
            className="py-2 px-2.5 rounded-md bg-[#11141B] hover:bg-[#161B24] border border-[#2D3545] text-[#F3F4F6] text-[11px] font-medium flex items-center justify-center gap-1.5 transition disabled:opacity-60"
            title="Download print-ready 2400x1600 Tactical Field Brief PNG (works in Guest Mode)"
          >
            <Download className="w-3.5 h-3.5 text-[#22D3EE]" />
            <span>Field Brief (.png)</span>
          </button>
          <button
            type="button"
            disabled={exporting}
            onClick={handleExportAndSaveProfile}
            className="py-2 px-2.5 rounded-md bg-[#F3F4F6] hover:bg-white text-[#0B0D11] text-[11px] font-semibold flex items-center justify-center gap-1.5 transition disabled:opacity-60"
            title="Download Field Brief PNG and save venue revision to your operator profile"
          >
            <Save className="w-3.5 h-3.5" />
            <span>Save Brief &amp; Layout</span>
          </button>
        </div>

        {exportStatus && (
          <div className="px-2.5 py-1.5 rounded bg-[#11141B] border border-[#1E232E] text-[10px] font-mono text-[#10B981] flex items-center justify-between gap-2">
            <span className="truncate">{exportStatus}</span>
            {user && (
              <button
                type="button"
                onClick={() => setPage('DASHBOARD')}
                className="text-[#F3F4F6] underline shrink-0"
              >
                Dashboard
              </button>
            )}
          </div>
        )}
      </div>

      {/* Live Environment Diagnosis Box */}
      <div className="p-2.5 rounded-lg bg-[#11141B] border border-[#1E232E] text-[11px] leading-relaxed text-[#9CA3AF]">
        <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-wider text-[#22D3EE] mb-1">
          <span>Live Environment Analysis</span>
          {rateChanged && (
            <span className="text-[#10B981] font-semibold">Inflow Changed</span>
          )}
        </div>
        <span className="text-[#F3F4F6]">
          {rerouteActive
            ? diagnosisSummary
            : telemetry.simulationMode === 'ZONE_EXIT_ONLY'
            ? `Area Evacuation (Exit Only): ${telemetry.activePeople.toLocaleString()} remaining inside · ${telemetry.exitedCount.toLocaleString()} exited in ${telemetry.elapsedSec.toFixed(1)}s.`
            : `${telemetry.activePeople.toLocaleString()} ppl active @ ${incomingRatePerMin.toLocaleString()} ppl/min inflow vs ${telemetry.throughputPerMin.toLocaleString()} ppl/min exit rate. ${
                telemetry.peakDensity > 5.0
                  ? 'Bottleneck overload detected — deploy Adaptive Re-Routing.'
                  : telemetry.peakDensity >= 2.5
                  ? 'Elevated corridor load — optimization recommended.'
                  : 'Flow currently laminar within safe envelope.'
              }`}
        </span>
      </div>

      {/* Live KPI Cards */}
      <div className="grid grid-cols-2 gap-2.5">
        <div className="p-3 rounded-lg bg-[#11141B] border border-[#1E232E]">
          <div className="text-[11px] text-[#9CA3AF]">Peak Density</div>
          <div className={`text-xl font-mono font-semibold mt-0.5 tabular-nums ${densityColor}`}>
            {telemetry.peakDensity.toFixed(2)}{' '}
            <span className="text-xs font-normal text-[#6B7280]">ppl/m²</span>
          </div>
        </div>

        <div className="p-3 rounded-lg bg-[#11141B] border border-[#1E232E]">
          <div className="text-[11px] text-[#9CA3AF]">Crush Risk</div>
          <div className={`text-xl font-mono font-semibold mt-0.5 tabular-nums ${riskColor}`}>
            {telemetry.crushRiskPct}%
          </div>
        </div>

        <div className="p-3 rounded-lg bg-[#11141B] border border-[#1E232E]">
          <div className="text-[11px] text-[#9CA3AF]">Exit Flow vs Inflow</div>
          <div className="text-sm font-mono font-semibold mt-1 text-[#22D3EE] tabular-nums">
            {telemetry.throughputPerMin.toLocaleString()}
            <span className="text-[11px] font-normal text-[#6B7280]">
              {' '}
              / {incomingRatePerMin.toLocaleString()} /min
            </span>
          </div>
        </div>

        <div className="p-3 rounded-lg bg-[#11141B] border border-[#1E232E]">
          <div className="text-[11px] text-[#9CA3AF]">Safe Capacity Delta</div>
          {rerouteActive && baselinePeakBeforeFix ? (
            <div className="mt-0.5">
              <div className="text-sm font-mono font-semibold text-[#10B981] tabular-nums">
                {baselinePeakBeforeFix.toFixed(1)} → {telemetry.peakDensity.toFixed(1)}
              </div>
              <div className="text-[10px] font-mono text-[#9CA3AF] tabular-nums">
                {deltaPct !== null && deltaPct > 0
                  ? `${deltaPct}% pressure drop`
                  : 'Draining bottleneck'}
              </div>
            </div>
          ) : (
            <div className="text-xs font-mono text-[#9CA3AF] mt-1.5 tabular-nums">
              {telemetry.activePeople.toLocaleString()} inside venue
            </div>
          )}
        </div>
      </div>

      {/* Peak Density Sparkline */}
      <div className="p-3 rounded-lg bg-[#11141B] border border-[#1E232E]">
        <div className="flex items-center justify-between mb-1.5">
          <span className="text-xs font-medium text-[#F3F4F6]">Peak Density Telemetry</span>
          <span className="text-[10px] font-mono text-[#6B7280] tabular-nums">
            Crush Limit: 5.0 ppl/m²
          </span>
        </div>
        <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-[74px] overflow-visible">
          <line
            x1={0}
            y1={thresholdY}
            x2={width}
            y2={thresholdY}
            stroke="#EF4444"
            strokeWidth="1.1"
            strokeDasharray="4 4"
            opacity={0.75}
          />
          {points && (
            <polyline
              fill="none"
              stroke={
                rerouteActive
                  ? '#10B981'
                  : telemetry.peakDensity > 5.0
                  ? '#EF4444'
                  : '#22D3EE'
              }
              strokeWidth="2.2"
              strokeLinejoin="round"
              strokeLinecap="round"
              points={points}
            />
          )}
        </svg>
      </div>

      {/* Operator Dispatch Feed */}
      <div className="flex-1 min-h-[140px] flex flex-col rounded-lg bg-[#11141B] border border-[#1E232E] overflow-hidden">
        <div className="px-3.5 py-2 border-b border-[#1E232E] flex items-center justify-between bg-[#0B0D11]">
          <span className="text-xs font-medium text-[#F3F4F6] flex items-center gap-1.5">
            {telemetry.peakDensity > 5.0 ? (
              <ShieldAlert className="w-3.5 h-3.5 text-[#EF4444]" />
            ) : (
              <ShieldCheck className="w-3.5 h-3.5 text-[#10B981]" />
            )}
            Operator Dispatch Feed
          </span>
          <span className="text-[10px] font-mono text-[#22D3EE] tabular-nums">
            {telemetry.directives.length} props active
          </span>
        </div>

        <div className="p-3 space-y-2.5 overflow-y-auto flex-1 text-xs">
          {dispatchLog.map((entry) => (
            <div
              key={entry.id}
              className="p-2.5 rounded-md bg-[#0B0D11] border border-[#1E232E] space-y-1.5"
            >
              <div className="flex items-center justify-between text-[10px] font-mono text-[#6B7280] tabular-nums">
                <span>{entry.time}</span>
                <span
                  className={
                    entry.tier > 0 ? 'text-[#10B981] font-semibold' : 'text-[#22D3EE]'
                  }
                >
                  {entry.tier > 0 ? `ADAPTIVE TIER ${entry.tier}` : 'COMMAND LOG'}
                </span>
              </div>
              <ol className="space-y-1 text-[#9CA3AF] leading-relaxed">
                {entry.orders.map((order, idx) => (
                  <li key={idx} className="flex gap-1.5">
                    <span className="text-[#10B981] font-mono shrink-0">{idx + 1}.</span>
                    <span>{order}</span>
                  </li>
                ))}
              </ol>
            </div>
          ))}
        </div>
      </div>

      {telemetry.breakingPointPeople !== null && (
        <div className="px-3 py-2 rounded-md bg-[#EF4444]/15 text-[#EF4444] border border-[#EF4444]/50 flex items-center justify-between text-xs font-semibold">
          <span className="flex items-center gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5" />
            Baseline Breaking Point
          </span>
          <span className="font-mono tabular-nums">
            {telemetry.breakingPointPeople.toLocaleString()} inside
          </span>
        </div>
      )}
    </aside>
  );
}
