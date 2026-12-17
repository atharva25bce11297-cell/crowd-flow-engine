import {
  ChevronDown,
  Eraser,
  Minus,
  MousePointer2,
  PenTool,
  Redo2,
  Ruler,
  SlidersHorizontal,
  Undo2,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { DrawTool } from './types';

interface FloatingCadToolbarProps {
  activeTool: DrawTool;
  onSelectTool: (tool: DrawTool) => void;
  brushSize: 1 | 2;
  onBrushSizeChange: (size: 1 | 2) => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onClearEntries: () => void;
  onClearExits: () => void;
  onClearCrowd: () => void;
  onResetBlank: () => void;
}

/**
 * Single-row hairline CAD toolbar (CF-03):
 * Select, Wall, Door/Exit, Entry, Barricade, Turnstile, Measure, Crowd, Erase, 1x/2x, Undo/Redo, Clear.
 */
export function FloatingCadToolbar({
  activeTool,
  onSelectTool,
  brushSize,
  onBrushSizeChange,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onClearEntries,
  onClearExits,
  onClearCrowd,
  onResetBlank,
}: FloatingCadToolbarProps) {
  const [clearOpen, setClearOpen] = useState(false);
  const clearRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!clearOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (clearRef.current && !clearRef.current.contains(e.target as Node)) {
        setClearOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [clearOpen]);

  const paintButtons: Array<{
    id: DrawTool;
    label: string;
    dotColor?: string;
    icon?: typeof PenTool;
    shortcut: string;
  }> = [
    { id: 'SELECT', label: 'Select', icon: MousePointer2, shortcut: 'V' },
    { id: 'WALL', label: 'Wall', icon: PenTool, shortcut: '1' },
    { id: 'EXIT', label: 'Door/Exit', dotColor: 'var(--los-c)', shortcut: '4' },
    { id: 'ENTRY', label: 'Entry', dotColor: 'var(--los-d)', shortcut: '3' },
    { id: 'BARRICADE', label: 'Barricade', icon: Minus, shortcut: '6' },
    { id: 'TURNSTILE', label: 'Turnstile', icon: SlidersHorizontal, shortcut: '7' },
    { id: 'MEASURE', label: 'Measure', icon: Ruler, shortcut: 'M' },
    { id: 'CROWD', label: 'Crowd', dotColor: 'var(--los-f)', shortcut: '5' },
    { id: 'ERASE', label: 'Erase', icon: Eraser, shortcut: '2' },
  ];

  return (
    <div className="h-10 px-2 rounded-[4px] panel-concrete flex items-center gap-1 whitespace-nowrap overflow-x-auto w-fit max-w-full">
      <div className="flex items-center gap-0.5">
        {paintButtons.map((btn) => {
          const active = activeTool === btn.id;
          const Icon = btn.icon;
          return (
            <button
              key={btn.id}
              type="button"
              onClick={() => onSelectTool(btn.id)}
              aria-pressed={active}
              title={`${btn.label} (${btn.shortcut})`}
              className={`h-7 px-2 rounded-[4px] text-[11px] font-medium flex items-center gap-1 transition border shrink-0 ${
                active
                  ? 'bg-[var(--accent-primary)] border-[var(--accent-primary)] text-[var(--action-primary-text)]'
                  : 'bg-transparent border-transparent text-[var(--text-secondary)] hover:bg-[var(--bg-surface-subtle)] hover:text-[var(--text-primary)]'
              }`}
            >
              {btn.dotColor ? (
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: btn.dotColor }}
                />
              ) : Icon ? (
                <Icon className="w-3 h-3 shrink-0" />
              ) : null}
              <span>{btn.label}</span>
            </button>
          );
        })}
      </div>

      <div className="w-px h-5 bg-[var(--border-hairline)] mx-0.5 shrink-0" />

      <div
        role="group"
        aria-label="Brush size"
        className="flex items-center rounded-[2px] well-concrete p-0.5 shrink-0"
      >
        {([1, 2] as const).map((sz) => (
          <button
            key={sz}
            type="button"
            onClick={() => onBrushSizeChange(sz)}
            title={sz === 1 ? 'Single-cell 1x brush ([)' : 'Block 2x2 brush (])'}
            className={`px-2 py-0.5 rounded-[2px] text-[11px] font-mono transition ${
              brushSize === sz
                ? 'bg-[var(--accent-primary)] text-[var(--action-primary-text)]'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            {sz}x
          </button>
        ))}
      </div>

      <div className="w-px h-5 bg-[var(--border-hairline)] mx-0.5 shrink-0" />

      <div className="flex items-center gap-0.5 shrink-0">
        <button
          type="button"
          onClick={onUndo}
          disabled={!canUndo}
          title="Undo (Ctrl+Z)"
          aria-label="Undo"
          className="p-1.5 rounded-[4px] text-[var(--text-muted)] hover:bg-[var(--bg-surface-subtle)] hover:text-[var(--text-primary)] disabled:opacity-30 disabled:pointer-events-none transition"
        >
          <Undo2 className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={onRedo}
          disabled={!canRedo}
          title="Redo (Ctrl+Shift+Z)"
          aria-label="Redo"
          className="p-1.5 rounded-[4px] text-[var(--text-muted)] hover:bg-[var(--bg-surface-subtle)] hover:text-[var(--text-primary)] disabled:opacity-30 disabled:pointer-events-none transition"
        >
          <Redo2 className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="w-px h-5 bg-[var(--border-hairline)] mx-0.5 shrink-0" />

      <div className="relative shrink-0" ref={clearRef}>
        <button
          type="button"
          onClick={() => setClearOpen((v) => !v)}
          className="h-7 px-2.5 rounded-[4px] well-concrete hover:opacity-90 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] flex items-center gap-1 transition"
        >
          <span>Clear</span>
          <ChevronDown className="w-3 h-3" />
        </button>

        {clearOpen && (
          <div className="absolute right-0 top-9 w-48 rounded-[4px] panel-concrete py-1 z-50">
            <button
              type="button"
              onClick={() => {
                onClearEntries();
                setClearOpen(false);
              }}
              className="w-full px-3 py-1.5 text-left text-xs text-[var(--text-primary)] hover:bg-[var(--bg-surface-subtle)] transition"
            >
              Clear Entries
            </button>
            <button
              type="button"
              onClick={() => {
                onClearExits();
                setClearOpen(false);
              }}
              className="w-full px-3 py-1.5 text-left text-xs text-[var(--text-primary)] hover:bg-[var(--bg-surface-subtle)] transition"
            >
              Clear Door/Exits
            </button>
            <button
              type="button"
              onClick={() => {
                onClearCrowd();
                setClearOpen(false);
              }}
              className="w-full px-3 py-1.5 text-left text-xs text-[var(--text-primary)] hover:bg-[var(--bg-surface-subtle)] transition"
            >
              Clear Crowd Areas
            </button>
            <div className="my-1 border-t border-[var(--border-hairline)]" />
            <button
              type="button"
              onClick={() => {
                onResetBlank();
                setClearOpen(false);
              }}
              className="w-full px-3 py-1.5 text-left text-xs text-[var(--status-fail)] hover:bg-[var(--status-fail-bg)]/40 transition"
            >
              Reset to Blank Floor
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
