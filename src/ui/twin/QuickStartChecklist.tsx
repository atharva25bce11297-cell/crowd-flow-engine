import { CheckCircle2, ChevronDown, ChevronUp, Circle, X } from 'lucide-react';
import { useState } from 'react';
import { useSimStore } from '../../store/useSimStore';

const QUICKSTART_DISMISSED_KEY = 'crowdflow_quickstart_dismissed_v1';

function readDismissed(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(QUICKSTART_DISMISSED_KEY) === '1';
  } catch {
    return false;
  }
}

/**
 * Small, dismissible bottom-left reactive Quick Start (0/3) checklist pill in the 3D Twin.
 */
export function QuickStartChecklist() {
  const progress = useSimStore((s) => s.quickStartProgress);
  const failPrimaryExit = useSimStore((s) => s.failPrimaryExit);
  const deployAdaptiveRerouting = useSimStore((s) => s.deployAdaptiveRerouting);
  const rerouteActive = useSimStore((s) => s.rerouteActive);

  const [dismissed, setDismissed] = useState<boolean>(readDismissed);
  const [expanded, setExpanded] = useState(true);

  if (dismissed) return null;

  const doneCount =
    (progress.observed ? 1 : 0) +
    (progress.blockedExit ? 1 : 0) +
    (progress.mitigated ? 1 : 0);

  const handleDismiss = () => {
    setDismissed(true);
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(QUICKSTART_DISMISSED_KEY, '1');
      } catch {
        // ignore storage errors
      }
    }
  };

  const steps = [
    {
      id: 'observed',
      done: progress.observed,
      label: 'Observe baseline surge',
      onAction: undefined,
    },
    {
      id: 'blockedExit',
      done: progress.blockedExit,
      label: 'Trigger blocked-exit stress test',
      onAction: progress.blockedExit ? undefined : failPrimaryExit,
    },
    {
      id: 'mitigated',
      done: progress.mitigated,
      label: 'Deploy or compare intervention',
      onAction: progress.mitigated || rerouteActive ? undefined : deployAdaptiveRerouting,
    },
  ];

  return (
    <div
      aria-label="Quick Start Checklist"
      className="pointer-events-auto w-[238px] rounded-lg backdrop-blur-md bg-[var(--bg-panel)]/90 border border-[var(--border-hairline)] shadow-lg text-[10.5px] overflow-hidden"
    >
      <div className="px-2.5 py-1.5 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          aria-expanded={expanded}
          className="flex items-center gap-1.5 font-mono font-semibold text-[var(--text-primary)] hover:opacity-85 transition"
        >
          <span
            className={`inline-block w-1.5 h-1.5 rounded-full ${
              doneCount === 3 ? 'bg-[var(--status-pass)]' : 'bg-[var(--accent-thermal)]'
            }`}
          />
          <span>Quick Start ({doneCount}/3)</span>
          {expanded ? (
            <ChevronDown className="w-3 h-3 text-[var(--text-muted)]" />
          ) : (
            <ChevronUp className="w-3 h-3 text-[var(--text-muted)]" />
          )}
        </button>

        <button
          type="button"
          onClick={handleDismiss}
          aria-label="Dismiss Quick Start checklist"
          title="Dismiss Quick Start"
          className="p-0.5 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] transition"
        >
          <X className="w-3 h-3" />
        </button>
      </div>

      {expanded && (
        <ul className="px-2.5 pb-2 pt-1 border-t border-[var(--border-hairline)] space-y-1">
          {steps.map((step) => (
            <li key={step.id} className="flex items-center justify-between gap-1.5">
              <button
                type="button"
                disabled={!step.onAction}
                onClick={step.onAction}
                className={`flex items-center gap-1.5 text-left transition ${
                  step.done
                    ? 'text-[var(--status-pass)] line-through opacity-80 cursor-default'
                    : step.onAction
                    ? 'text-[var(--text-primary)] hover:text-[var(--accent-thermal)] cursor-pointer'
                    : 'text-[var(--text-secondary)] cursor-default'
                }`}
              >
                {step.done ? (
                  <CheckCircle2 className="w-3 h-3 shrink-0 text-[var(--status-pass)]" />
                ) : (
                  <Circle className="w-3 h-3 shrink-0 text-[var(--text-muted)]" />
                )}
                <span>{step.label}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
