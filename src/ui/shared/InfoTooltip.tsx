import { Info } from 'lucide-react';
import { useId, useState } from 'react';

interface InfoTooltipProps {
  label: string;
  text: string;
}

/**
 * Subtle accessible (i) hover & focus engineering tooltip for domain terminology (Fruin LOS, RSET).
 */
export function InfoTooltip({ label, text }: InfoTooltipProps) {
  const [open, setOpen] = useState(false);
  const tipId = useId();

  return (
    <span
      className="relative inline-flex items-center"
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      <button
        type="button"
        aria-label={label}
        aria-describedby={open ? tipId : undefined}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onClick={() => setOpen((v) => !v)}
        className="p-0.5 rounded-full text-[var(--text-muted)] hover:text-[var(--text-primary)] focus:outline-none focus-visible:ring-1 focus-visible:ring-[var(--accent-thermal)] transition"
      >
        <Info className="w-3 h-3" strokeWidth={1.6} />
      </button>

      {open && (
        <span
          id={tipId}
          role="tooltip"
          className="pointer-events-none absolute left-1/2 -translate-x-1/2 bottom-full mb-1.5 w-56 px-2.5 py-1.5 rounded-[4px] bg-[var(--bg-panel-solid)] border border-[var(--border-hairline)] shadow-lg text-[10.5px] font-sans font-normal normal-case tracking-normal leading-snug text-[var(--text-secondary)] z-50"
        >
          {text}
        </span>
      )}
    </span>
  );
}
