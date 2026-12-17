import { Sliders } from 'lucide-react';

interface SensitivityRibbonProps {
  threshold: number;
  onThresholdChange: (value: number) => void;
  invert: boolean;
  onInvertToggle: () => void;
  noiseCleanup: boolean;
  onNoiseCleanupToggle: () => void;
  onApply: () => void;
  onCancel: () => void;
}

/**
 * Contextual blueprint upload calibration ribbon sliding directly above the CAD toolbar.
 */
export function SensitivityRibbon({
  threshold,
  onThresholdChange,
  invert,
  onInvertToggle,
  noiseCleanup,
  onNoiseCleanupToggle,
  onApply,
  onCancel,
}: SensitivityRibbonProps) {
  return (
    <div className="w-full max-w-[780px] px-3 py-2 rounded-lg panel-concrete flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-3 flex-1 min-w-[230px]">
        <span className="flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-[0.06em] text-[var(--text-muted)] shrink-0">
          <Sliders className="w-3.5 h-3.5 text-[var(--text-primary)]" />
          Wall Sensitivity
        </span>
        <input
          type="range"
          min={30}
          max={235}
          value={threshold}
          onChange={(e) => onThresholdChange(Number(e.target.value))}
          className="flex-1 min-w-[110px] cursor-pointer h-1 bg-[var(--border-hairline)] rounded"
        />
        <span className="text-[11px] font-mono text-[var(--text-primary)] tabular-nums w-12 text-right">
          {threshold}
        </span>
      </div>

      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={onInvertToggle}
          className={`h-7 px-2.5 rounded border text-xs font-medium transition ${
            invert
              ? 'bg-[var(--action-primary)] border-[var(--action-primary)] text-[var(--action-primary-text)]'
              : 'well-concrete text-[var(--text-muted)] hover:text-[var(--text-primary)]'
          }`}
          title="Invert dark/light polarity for dark-background blueprints"
        >
          Invert
        </button>

        <button
          type="button"
          onClick={onNoiseCleanupToggle}
          className={`h-7 px-2.5 rounded border text-xs font-medium transition ${
            noiseCleanup
              ? 'bg-[var(--action-primary)] border-[var(--action-primary)] text-[var(--action-primary-text)]'
              : 'well-concrete text-[var(--text-muted)] hover:text-[var(--text-primary)]'
          }`}
          title="Strip stray text characters & tiny isolated noise specks"
        >
          Noise Cleanup
        </button>

        <div className="w-px h-5 bg-[var(--border-hairline)] mx-1" />

        <button
          type="button"
          onClick={onApply}
          className="h-7 px-3 rounded border border-[var(--thermal-safe)]/60 bg-[var(--thermal-safe)]/15 hover:bg-[var(--thermal-safe)]/25 text-[var(--thermal-safe)] text-xs font-medium transition"
        >
          Apply to Grid
        </button>

        <button
          type="button"
          onClick={onCancel}
          className="h-7 px-2.5 rounded well-concrete text-[var(--text-muted)] hover:text-[var(--text-primary)] text-xs transition"
        >
          Cancel
        </button>
      </div>
    </div>
  );
}
