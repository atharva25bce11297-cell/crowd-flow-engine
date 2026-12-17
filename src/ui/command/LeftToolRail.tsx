import {
  Activity,
  DoorOpen,
  Flame,
  LogIn,
  LogOut,
  Move,
  PencilRuler,
  Radar,
  Radio,
  SquareDashedMousePointer,
  Trash2,
  Undo2,
} from 'lucide-react';
import { useSimStore } from '../../store/useSimStore';

/**
 * 44px Floating Left Vertical Tool Rail on the 3D Viewport.
 * Supports 1-5 hotkeys, click-drag barrier drawing, Marshal Beacons, Hazards, Gate editing, Heatmap, and Undo.
 */
export function LeftToolRail() {
  const viewportTool = useSimStore((s) => s.viewportTool);
  const setViewportTool = useSimStore((s) => s.setViewportTool);
  const showHeatmap = useSimStore((s) => s.showHeatmap);
  const toggleHeatmap = useSimStore((s) => s.toggleHeatmap);
  const dynamicHazardActive = useSimStore((s) => s.dynamicHazardActive);
  const toggleDynamicHazard = useSimStore((s) => s.toggleDynamicHazard);
  const clearAllHazards = useSimStore((s) => s.clearAllHazards);
  const hazardCount = useSimStore((s) => s.telemetry.hazardCount);
  const undoSimEdit = useSimStore((s) => s.undoSimEdit);
  const canUndo = useSimStore((s) => s.simUndoStack.length > 0);

  const isGateTool = viewportTool === 'SET_SPAWN' || viewportTool === 'SET_EXIT';
  const isHazardTool = viewportTool === 'HAZARD' || viewportTool === 'DYNAMIC_HAZARD';

  const bannerText =
    viewportTool === 'MEASURE'
      ? 'Click Point A & Point B on floor to measure distance · Esc to clear'
      : viewportTool === 'DRAW_BARRIER'
      ? 'Click & drag across 3D floor to place continuous barricade line'
      : viewportTool === 'BEACON'
      ? 'Click walkable floor to deploy/remove Marshal Beacon attractor'
      : viewportTool === 'HAZARD'
      ? 'Click floor to drop obstacle barrier · Click existing hazard to remove'
      : viewportTool === 'DYNAMIC_HAZARD'
      ? 'Click anywhere on field to deploy moving service vehicle hazard'
      : viewportTool === 'SET_SPAWN'
      ? 'Click floor to place/remove Entry Gate'
      : viewportTool === 'SET_EXIT'
      ? 'Click floor to place/remove Exit Portal'
      : viewportTool === 'CROWD_ZONE'
      ? 'Click & drag rectangular floor zone to evacuate existing crowd only'
      : null;

  return (
    <div className="absolute top-0 left-0 z-20 flex items-start gap-2.5 pointer-events-none">
      {/* 44px Crisp Vertical Floating Concrete Tool Rail */}
      <div className="pointer-events-auto w-[44px] py-1.5 rounded-xl panel-concrete flex flex-col items-center gap-1">
        <button
          type="button"
          onClick={() => setViewportTool('ORBIT')}
          className={`w-8 h-8 rounded flex items-center justify-center transition ${
            viewportTool === 'ORBIT'
              ? 'bg-[var(--action-primary)] text-[var(--action-primary-text)]'
              : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-black/10'
          }`}
          title="Orbit Camera (1)"
          aria-label="Orbit Camera (1)"
        >
          <Move className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={() =>
            setViewportTool(viewportTool === 'DRAW_BARRIER' ? 'ORBIT' : 'DRAW_BARRIER')
          }
          className={`w-8 h-8 rounded flex items-center justify-center transition ${
            viewportTool === 'DRAW_BARRIER'
              ? 'bg-[var(--thermal-warn)] text-[#141311]'
              : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-black/10'
          }`}
          title="Draw Barrier Line — Click & Drag (2)"
          aria-label="Draw Barrier Line (2)"
        >
          <PencilRuler className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={() => setViewportTool(viewportTool === 'BEACON' ? 'ORBIT' : 'BEACON')}
          className={`w-8 h-8 rounded flex items-center justify-center transition ${
            viewportTool === 'BEACON'
              ? 'bg-[var(--thermal-safe)] text-[#FAF8F3]'
              : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-black/10'
          }`}
          title="Marshal Beacon / Attractor (3)"
          aria-label="Marshal Beacon (3)"
        >
          <Radio className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={() => setViewportTool(viewportTool === 'HAZARD' ? 'ORBIT' : 'HAZARD')}
          className={`w-8 h-8 rounded flex items-center justify-center transition ${
            isHazardTool
              ? 'bg-[var(--thermal-crush)]/20 text-[var(--thermal-crush)] border border-[var(--thermal-crush)]/50'
              : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-black/10'
          }`}
          title="Drop Hazard / Moving Incident (4)"
          aria-label="Drop Hazard (4)"
        >
          <Flame className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={() =>
            setViewportTool(
              viewportTool === 'SET_SPAWN'
                ? 'SET_EXIT'
                : viewportTool === 'SET_EXIT'
                ? 'ORBIT'
                : 'SET_SPAWN'
            )
          }
          className={`w-8 h-8 rounded flex items-center justify-center transition ${
            isGateTool
              ? 'bg-[var(--thermal-safe)]/20 text-[var(--thermal-safe)] border border-[var(--thermal-safe)]/50'
              : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-black/10'
          }`}
          title="Entry / Exit Gate Edit (5)"
          aria-label="Entry Exit Edit (5)"
        >
          <DoorOpen className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={() =>
            setViewportTool(viewportTool === 'CROWD_ZONE' ? 'ORBIT' : 'CROWD_ZONE')
          }
          className={`w-8 h-8 rounded flex items-center justify-center transition ${
            viewportTool === 'CROWD_ZONE'
              ? 'bg-[var(--action-primary)] text-[var(--action-primary-text)]'
              : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-black/10'
          }`}
          title="Paint Area Crowd Zone (6)"
          aria-label="Area Crowd Zone (6)"
        >
          <SquareDashedMousePointer className="w-4 h-4" />
        </button>

        <div className="w-5 h-px bg-[var(--border-hairline)] my-0.5" />

        <button
          type="button"
          onClick={toggleHeatmap}
          className={`w-8 h-8 rounded flex items-center justify-center transition ${
            showHeatmap
              ? 'bg-[var(--thermal-safe)]/20 text-[var(--thermal-safe)] border border-[var(--thermal-safe)]/45'
              : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-black/10'
          }`}
          title="Toggle Thermal Isobar Projection (H)"
          aria-label="Toggle Heatmap (H)"
        >
          <Activity className="w-4 h-4" />
        </button>

        <button
          type="button"
          disabled={!canUndo}
          onClick={undoSimEdit}
          className="w-8 h-8 rounded flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-black/10 disabled:opacity-30 disabled:pointer-events-none transition"
          title="Undo Barrier / Gate Edit (Ctrl+Z)"
          aria-label="Undo Edit"
        >
          <Undo2 className="w-4 h-4" />
        </button>
      </div>

      {/* Contextual Secondary Sub-Pills beside Active Tool */}
      <div className="flex flex-col gap-1.5 items-start">
        {bannerText && (
          <div className="pointer-events-auto px-2.5 py-1.5 rounded-xl panel-concrete text-[11px] font-mono text-[var(--text-primary)] flex items-center gap-2">
            <span>{bannerText}</span>
            {isGateTool && (
              <div className="flex rounded well-concrete p-0.5">
                <button
                  type="button"
                  onClick={() => setViewportTool('SET_SPAWN')}
                  className={`px-2 py-0.5 rounded-[2px] text-[10px] font-medium flex items-center gap-1 ${
                    viewportTool === 'SET_SPAWN'
                      ? 'bg-[var(--thermal-warn)] text-[#141311]'
                      : 'text-[var(--text-muted)]'
                  }`}
                >
                  <LogIn className="w-3 h-3" /> Entry
                </button>
                <button
                  type="button"
                  onClick={() => setViewportTool('SET_EXIT')}
                  className={`px-2 py-0.5 rounded-[2px] text-[10px] font-medium flex items-center gap-1 ${
                    viewportTool === 'SET_EXIT'
                      ? 'bg-[var(--thermal-safe)] text-[#FAF8F3]'
                      : 'text-[var(--text-muted)]'
                  }`}
                >
                  <LogOut className="w-3 h-3" /> Exit
                </button>
              </div>
            )}
            {isHazardTool && (
              <button
                type="button"
                onClick={() =>
                  setViewportTool(
                    viewportTool === 'DYNAMIC_HAZARD' ? 'HAZARD' : 'DYNAMIC_HAZARD'
                  )
                }
                className={`px-2 py-0.5 rounded text-[10px] font-medium flex items-center gap-1 ${
                  viewportTool === 'DYNAMIC_HAZARD' || dynamicHazardActive
                    ? 'bg-[var(--thermal-warn)] text-[#141311]'
                    : 'well-concrete text-[var(--text-muted)]'
                }`}
              >
                <Radar className="w-3 h-3" />
                {viewportTool === 'DYNAMIC_HAZARD' ? 'Click Field' : 'Moving Rig'}
              </button>
            )}
          </div>
        )}

        {(hazardCount > 0 || dynamicHazardActive) && (
          <div className="pointer-events-auto flex items-center gap-1.5">
            {hazardCount > 0 && (
              <button
                type="button"
                onClick={clearAllHazards}
                className="px-2.5 py-1 rounded-xl panel-concrete border-[var(--thermal-safe)]/45 text-[var(--thermal-safe)] text-[11px] font-mono font-medium flex items-center gap-1.5 transition"
              >
                <Trash2 className="w-3 h-3" />
                <span>Remove Hazards ({hazardCount})</span>
              </button>
            )}
            {dynamicHazardActive && (
              <button
                type="button"
                onClick={toggleDynamicHazard}
                className="px-2.5 py-1 rounded-xl panel-concrete border-[var(--thermal-warn)]/45 text-[var(--thermal-warn)] text-[11px] font-mono font-medium transition"
              >
                Stop Moving Rig
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
