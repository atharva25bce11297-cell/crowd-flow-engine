import { HelpCircle, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useSimStore } from '../../store/useSimStore';

const SPEEDS = [0.25, 0.5, 1, 2, 4] as const;

const SHORTCUTS = [
  ['Space', 'Play / Pause 60Hz Simulation'],
  ['[ / ]', 'Decrease / Increase Speed (0.25x – 4x)'],
  ['1 – 6', 'Switch Orbit, Barrier Line, Beacon, Hazard, Gate, Area Tools'],
  ['M', 'Toggle Floor-Plane Distance Measure Tool'],
  ['U', 'Toggle Metric (m / m²) vs Imperial (ft / ft²) Units'],
  ['F', 'Zoom to Fit Venue Overview'],
  ['H', 'Toggle Thermal Density Heatmap'],
  ['Ctrl + Z', 'Undo Live Barrier / Beacon / Gate Edit'],
  ['Esc', 'Clear Measurement / Return to Orbit'],
  ['?', 'Toggle Keyboard Shortcut Reference'],
];

/**
 * 24px Quiet Monospace Keyboard Shortcut Footer + `?` Hotkey Modal + Global 3D Command Keylistener.
 */
export function ShortcutFooter() {
  const [modalOpen, setModalOpen] = useState(false);

  const fps = useSimStore((s) => s.fps);
  const togglePlaying = useSimStore((s) => s.togglePlaying);
  const timeScale = useSimStore((s) => s.timeScale);
  const setTimeScale = useSimStore((s) => s.setTimeScale);
  const setViewportTool = useSimStore((s) => s.setViewportTool);
  const setCameraPreset = useSimStore((s) => s.setCameraPreset);
  const toggleUnitSystem = useSimStore((s) => s.toggleUnitSystem);
  const toggleHeatmap = useSimStore((s) => s.toggleHeatmap);
  const undoSimEdit = useSimStore((s) => s.undoSimEdit);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        undoSimEdit();
        return;
      }

      if (e.key === ' ') {
        e.preventDefault();
        togglePlaying();
      } else if (e.key === '[') {
        const idx = SPEEDS.indexOf(timeScale as (typeof SPEEDS)[number]);
        if (idx > 0) setTimeScale(SPEEDS[idx - 1]);
      } else if (e.key === ']') {
        const idx = SPEEDS.indexOf(timeScale as (typeof SPEEDS)[number]);
        if (idx >= 0 && idx < SPEEDS.length - 1) setTimeScale(SPEEDS[idx + 1]);
      } else if (e.key === '1') {
        setViewportTool('ORBIT');
      } else if (e.key === '2') {
        setViewportTool('DRAW_BARRIER');
      } else if (e.key === '3') {
        setViewportTool('BEACON');
      } else if (e.key === '4') {
        setViewportTool('HAZARD');
      } else if (e.key === '5') {
        setViewportTool('SET_EXIT');
      } else if (e.key === '6') {
        setViewportTool('CROWD_ZONE');
      } else if (e.key.toLowerCase() === 'm') {
        const cur = useSimStore.getState().viewportTool;
        setViewportTool(cur === 'MEASURE' ? 'ORBIT' : 'MEASURE');
      } else if (e.key.toLowerCase() === 'u') {
        toggleUnitSystem();
      } else if (e.key.toLowerCase() === 'f') {
        setCameraPreset('OVERVIEW');
      } else if (e.key.toLowerCase() === 'h') {
        toggleHeatmap();
      } else if (e.key === '?') {
        setModalOpen((v) => !v);
      } else if (e.key === 'Escape') {
        setModalOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    timeScale,
    togglePlaying,
    setTimeScale,
    setViewportTool,
    setCameraPreset,
    toggleUnitSystem,
    toggleHeatmap,
    undoSimEdit,
  ]);

  return (
    <>
      <footer className="pointer-events-auto h-[26px] shrink-0 px-3.5 rounded-xl panel-concrete flex items-center justify-between text-[10.5px] font-mono text-[var(--text-muted)]">
        <div className="flex items-center gap-2 truncate">
          <span className="truncate">
            Space: Play/Pause · [ / ]: Speed · 1-6: Tools · M: Measure · U: m/ft · F: Fit · H: Heatmap · Ctrl+Z: Undo
          </span>
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="text-[var(--text-muted)] hover:text-[var(--text-primary)] inline-flex items-center gap-0.5 shrink-0"
            title="View All Keyboard Shortcuts (?)"
          >
            <HelpCircle className="w-3 h-3" />
          </button>
        </div>

        <div className="flex items-center gap-2 shrink-0 tabular-nums">
          <span className={fps >= 55 ? 'text-[var(--thermal-safe)]' : 'text-[var(--thermal-warn)]'}>
            {fps} FPS
          </span>
        </div>
      </footer>

      {modalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4 pointer-events-auto"
          role="dialog"
          aria-modal="true"
          aria-label="Command Center Keyboard Shortcuts"
        >
          <div className="max-w-md w-full rounded-xl panel-concrete p-5 space-y-3 text-[var(--text-primary)]">
            <div className="flex items-center justify-between border-b border-[var(--border-hairline)] pb-2.5">
              <span className="text-xs font-mono uppercase tracking-[0.08em] text-[var(--text-primary)]">
                Command Center Hotkeys
              </span>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-2">
              {SHORTCUTS.map(([key, desc]) => (
                <div key={key} className="flex items-center justify-between gap-4 text-xs">
                  <span className="px-2 py-0.5 rounded well-concrete font-mono text-[var(--text-primary)] shrink-0">
                    {key}
                  </span>
                  <span className="text-[var(--text-muted)] text-right">{desc}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
