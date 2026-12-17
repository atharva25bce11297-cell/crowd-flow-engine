import { ArrowLeft, Bookmark, Check, ChevronDown, Download, Upload } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { PRESET_META, VENUE_PRESETS } from '../../presets/venues';
import { CellType, VenueGrid } from '../../types';
import { handleSheenMove } from '../sheen';

interface WorkbenchHeaderProps {
  venueName: string;
  onVenueNameChange: (name: string) => void;
  revisionLabel: string;
  selectedPresetId: string | null;
  onSelectPreset: (idx: number) => void;
  onDownloadPresetPng: (idx: number) => void;
  onTriggerUpload: () => void;
  onOpenImportWizard?: () => void;
  onBackToLanding: () => void;
  onSaveLayout: () => Promise<void>;
  savingLayout: boolean;
  justSaved: boolean;
  isSignedIn: boolean;
  onOpenMyVenues: () => void;
}

/** Tiny monochrome architectural silhouette preview inside Presets popover rows */
function PresetSilhouette({ grid }: { grid: VenueGrid }) {
  const { cols, rows, cells } = grid;
  const rects: string[] = [];
  for (let z = 0; z < rows; z += 3) {
    for (let x = 0; x < cols; x += 3) {
      if (cells[z * cols + x] === CellType.WALL) {
        rects.push(`M${x},${z}h2v2h-2z`);
      }
    }
  }
  return (
    <svg
      viewBox={`0 0 ${cols} ${rows}`}
      className="w-9 h-6 rounded-[3px] bg-[#0A0C10] border border-[#1E232E] shrink-0"
      aria-hidden="true"
    >
      <path d={rects.join('')} fill="#C8CDD6" fillOpacity="0.72" />
    </svg>
  );
}

/**
 * Locked 52px CAD Workbench Top Bar (Nav, Inline Editable Title, Unified Presets Popover, Upload & Save).
 */
export function WorkbenchHeader({
  venueName,
  onVenueNameChange,
  revisionLabel,
  selectedPresetId,
  onSelectPreset,
  onDownloadPresetPng,
  onTriggerUpload,
  onOpenImportWizard,
  onBackToLanding,
  onSaveLayout,
  savingLayout,
  justSaved,
}: WorkbenchHeaderProps) {
  const [editingTitle, setEditingTitle] = useState(false);
  const [presetsOpen, setPresetsOpen] = useState(false);
  const titleInputRef = useRef<HTMLInputElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (editingTitle) {
      titleInputRef.current?.focus();
      titleInputRef.current?.select();
    }
  }, [editingTitle]);

  useEffect(() => {
    if (!presetsOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        setPresetsOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [presetsOpen]);

  return (
    <header className="h-[52px] shrink-0 border-b border-[var(--border-hairline)] bg-[var(--bg-panel)] backdrop-blur-md px-4 flex items-center justify-between gap-3 z-30">
      {/* Left Zone: Navigation & Inline Document Title */}
      <div className="flex items-center gap-2.5 min-w-0">
        <button
          type="button"
          onClick={onBackToLanding}
          className="w-8 h-8 rounded well-concrete hover:opacity-85 flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] transition shrink-0"
          title="Back to Front Page"
          aria-label="Back to front page"
        >
          <ArrowLeft className="w-4 h-4" />
        </button>

        <div className="flex items-baseline gap-2 min-w-0">
          {editingTitle ? (
            <input
              ref={titleInputRef}
              type="text"
              value={venueName}
              onChange={(e) => onVenueNameChange(e.target.value)}
              onBlur={() => setEditingTitle(false)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === 'Escape') setEditingTitle(false);
              }}
              className="bg-transparent border-b border-[var(--text-primary)] text-sm font-medium text-[var(--text-primary)] focus:outline-none px-0.5 min-w-[180px]"
            />
          ) : (
            <button
              type="button"
              onClick={() => setEditingTitle(true)}
              className="text-sm font-medium text-[var(--text-primary)] border-b border-transparent hover:border-[var(--border-hairline)] truncate max-w-[260px] text-left transition"
              title="Click to rename venue"
            >
              {venueName || 'Untitled Venue'}
            </button>
          )}
          <span className="text-[11px] font-mono text-[var(--text-muted)] shrink-0 tabular-nums">
            {revisionLabel}
          </span>
        </div>

        {/* Center-Left Source Actions: Unified Presets Popover + Quiet Hairline Upload */}
        <div className="hidden sm:flex items-center gap-2 ml-3 pl-3 border-l border-[var(--border-hairline)]">
          <div className="relative" ref={popoverRef}>
            <button
              type="button"
              onClick={() => setPresetsOpen((v) => !v)}
              className="h-8 px-2.5 rounded well-concrete hover:opacity-90 text-xs font-medium text-[var(--text-primary)] flex items-center gap-1.5 transition whitespace-nowrap"
            >
              <span>Presets</span>
              <ChevronDown className="w-3.5 h-3.5 text-[var(--text-muted)]" />
            </button>

            {presetsOpen && (
              <div className="absolute left-0 top-10 w-[410px] max-h-[460px] overflow-y-auto rounded-xl panel-concrete py-1.5 z-50">
                <div className="px-3 py-1.5 border-b border-[var(--border-hairline)] text-[10px] font-mono uppercase tracking-[0.08em] text-[var(--text-muted)]">
                  Built-In Venues · Guided Test Protocols &amp; Sample PNGs
                </div>
                {VENUE_PRESETS.map((preset, idx) => {
                  const isActive = selectedPresetId === preset.id;
                  const meta = PRESET_META[preset.id];
                  return (
                    <div
                      key={preset.id}
                      onMouseMove={handleSheenMove}
                      className={`sheen-card px-3 py-2 flex items-start justify-between gap-2 hover:bg-black/10 border-b border-[var(--border-hairline)] last:border-b-0 transition ${
                        isActive ? 'bg-black/10' : ''
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          onSelectPreset(idx);
                          setPresetsOpen(false);
                        }}
                        className="flex items-start gap-2.5 flex-1 min-w-0 text-left"
                      >
                        <PresetSilhouette grid={preset} />
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="flex items-center gap-1.5">
                            {isActive && (
                              <span className="w-1.5 h-1.5 rounded-full bg-[var(--text-primary)] shrink-0" />
                            )}
                            <span className="text-xs font-medium text-[var(--text-primary)] truncate">
                              {preset.name}
                            </span>
                            {meta && (
                              <span
                                className={`px-1.5 py-[1px] rounded text-[9px] font-mono uppercase tracking-wider shrink-0 border ${
                                  meta.difficulty === 'High Surge'
                                    ? 'border-[var(--thermal-warn)]/45 text-[var(--thermal-warn)] bg-[var(--thermal-warn)]/10'
                                    : meta.difficulty === 'Counterflow'
                                    ? 'border-[var(--thermal-crush)]/45 text-[var(--thermal-crush)] bg-[var(--thermal-crush)]/10'
                                    : meta.difficulty === 'Sandbox'
                                    ? 'border-[var(--thermal-safe)]/45 text-[var(--thermal-safe)] bg-[var(--thermal-safe)]/10'
                                    : 'border-[var(--border-hairline)] text-[var(--text-muted)] well-concrete'
                                }`}
                              >
                                {meta.difficulty}
                              </span>
                            )}
                          </div>
                          <div className="text-[10.5px] font-mono text-[var(--text-muted)] tabular-nums">
                            {preset.widthMeters}m span · {preset.cols}×{preset.rows}
                          </div>
                          {meta && (
                            <p className="text-[10.5px] text-[var(--text-muted)] leading-snug line-clamp-2">
                              {meta.protocol}
                            </p>
                          )}
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => onDownloadPresetPng(idx)}
                        className="p-1.5 rounded border border-transparent hover:border-[var(--border-hairline)] text-[var(--text-muted)] hover:text-[var(--text-primary)] transition shrink-0 mt-0.5"
                        title={`Download ${preset.name} sample PNG`}
                        aria-label={`Download ${preset.name} PNG`}
                      >
                        <Download className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {onOpenImportWizard && (
            <button
              type="button"
              onClick={onOpenImportWizard}
              className="h-8 px-3 rounded bg-[var(--action-primary)] text-[var(--action-primary-text)] hover:opacity-92 text-xs font-medium flex items-center gap-1.5 transition whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Import Blueprint (PNG/SVG/PDF)</span>
            </button>
          )}

          <button
            type="button"
            onClick={onTriggerUpload}
            className="h-8 px-3 rounded well-concrete hover:opacity-90 text-xs font-medium text-[var(--text-primary)] flex items-center gap-1.5 transition whitespace-nowrap"
          >
            <Upload className="w-3.5 h-3.5 text-[var(--text-muted)]" />
            <span>Quick Upload</span>
          </button>
        </div>
      </div>

      {/* Right Zone: Persistence & Archive */}
      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={onTriggerUpload}
          className="sm:hidden h-8 px-2.5 rounded well-concrete text-xs text-[var(--text-primary)]"
        >
          Upload
        </button>

        <button
          type="button"
          onClick={onSaveLayout}
          disabled={savingLayout}
          className="h-8 px-3 rounded well-concrete hover:opacity-90 text-xs font-medium text-[var(--text-primary)] flex items-center gap-1.5 transition disabled:opacity-50 whitespace-nowrap"
          title="Save calibrated layout revision to your operator library"
        >
          {justSaved ? (
            <>
              <Check className="w-3.5 h-3.5 text-[var(--thermal-safe)]" />
              <span className="text-[var(--thermal-safe)]">Saved</span>
            </>
          ) : (
            <>
              <Bookmark className="w-3.5 h-3.5 text-[var(--text-muted)]" />
              <span>{savingLayout ? 'Saving...' : 'Save Layout'}</span>
            </>
          )}
        </button>
      </div>
    </header>
  );
}
