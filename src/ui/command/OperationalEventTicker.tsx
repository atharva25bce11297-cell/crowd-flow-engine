import { useSimStore } from '../../store/useSimStore';

function formatEventTime(sec: number): string {
  const clamped = Math.max(0, sec);
  const mins = String(Math.floor(clamped / 60)).padStart(2, '0');
  const rem = (clamped % 60).toFixed(1).padStart(4, '0');
  return `${mins}:${rem}`;
}

/**
 * Compact 4-line monospace operational milestone ticker pinned at the bottom
 * of the right inspector.
 */
export function OperationalEventTicker() {
  const eventLog = useSimStore((s) => s.eventLog);
  const latestFour = eventLog.slice(-4).reverse();

  return (
    <section
      className="px-4 py-3 space-y-1.5 shrink-0"
      aria-label="Operational Event Ticker"
    >
      <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-[0.08em] text-[var(--text-muted)]">
        <span>EVENT TICKER</span>
        <span className="tabular-nums">{eventLog.length} LOGGED</span>
      </div>

      <div className="rounded well-concrete p-2 space-y-1 font-mono text-[10px] leading-tight">
        {latestFour.map((evt) => {
          const dotColor =
            evt.level === 'critical'
              ? 'bg-[#E85D2A]'
              : evt.level === 'warning'
              ? 'bg-[#D99B26]'
              : 'bg-[#4E9A86]';
          const textColor =
            evt.level === 'critical'
              ? 'text-[#E85D2A]'
              : evt.level === 'warning'
              ? 'text-[#D99B26]'
              : 'text-[var(--text-primary)]';
          return (
            <div key={evt.id} className="flex items-start gap-1.5 tabular-nums">
              <span
                className={`inline-block w-1.5 h-1.5 rounded-full mt-1 shrink-0 ${dotColor}`}
                aria-hidden="true"
              />
              <span className="text-[var(--text-muted)] shrink-0">
                [{formatEventTime(evt.simTime)}]
              </span>
              <span className={`${textColor} truncate`}>{evt.message}</span>
            </div>
          );
        })}
      </div>
    </section>
  );
}
