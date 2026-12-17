import { HelpCircle, X } from 'lucide-react';
import { useState } from 'react';
import { useProjectStore } from '../../store/useProjectStore';
import { useSimStore } from '../../store/useSimStore';

/**
 * Quiet single-line telemetry status strip with subtle ? Quick Guide popover trigger.
 */
export function AuditWalkthroughBar() {
  const [guideOpen, setGuideOpen] = useState(false);

  const rerouteActive = useSimStore((s) => s.rerouteActive);
  const failedExitId = useSimStore((s) => s.failedExitId);
  const telemetry = useSimStore((s) => s.telemetry);
  const projects = useProjectStore((s) => s.projects);
  const activeProjectId = useProjectStore((s) => s.activeProjectId);

  const activeProject = projects.find((p) => p.id === activeProjectId) ?? projects[0];
  const activeScenario =
    activeProject?.scenarios.find((sc) => sc.id === activeProject.activeScenarioId) ??
    activeProject?.scenarios[0];

  const runLabel = rerouteActive
    ? `Mitigated · Tier ${telemetry.activeTier}`
    : failedExitId !== null
    ? `Stress Test · Exit #${failedExitId} Sealed`
    : 'Baseline Run';

  const solverLabel = telemetry.neuralReady ? 'Neural SFM (ONNX)' : 'Analytical SFM';
  const seedLabel = `Seed #${activeScenario?.seed ?? 48210}`;

  return (
    <div className="relative pointer-events-auto inline-flex flex-col items-center">
      <div
        role="status"
        aria-label="Simulation telemetry status"
        className="inline-flex flex-wrap items-center gap-2 px-3 py-1 rounded-[4px] panel-concrete border border-[var(--border-hairline)] text-[11px] text-[var(--text-secondary)]"
      >
        <span className="font-medium text-[var(--text-primary)]">{runLabel}</span>
        <span className="opacity-40" aria-hidden="true">
          ·
        </span>
        <span>{solverLabel}</span>
        <span className="opacity-40" aria-hidden="true">
          ·
        </span>
        <span className="font-mono tabular-nums text-[var(--text-muted)]">{seedLabel}</span>

        <button
          type="button"
          onClick={() => setGuideOpen((v) => !v)}
          aria-expanded={guideOpen}
          className="ml-1 pl-2 border-l border-[var(--border-hairline)] inline-flex items-center gap-1 text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition"
        >
          <HelpCircle className="w-3 h-3" />
          <span>? Quick Guide</span>
        </button>
      </div>

      {guideOpen && (
        <div
          role="dialog"
          aria-label="3D Twin Quick Guide"
          className="mt-1.5 w-[330px] sm:w-[380px] rounded-[6px] panel-concrete border border-[var(--border-hairline)] p-3.5 text-left space-y-2 z-30"
        >
          <div className="flex items-center justify-between border-b border-[var(--border-hairline)] pb-1.5">
            <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-primary)]">
              Engineering Audit Workflow
            </span>
            <button
              type="button"
              onClick={() => setGuideOpen(false)}
              aria-label="Close Quick Guide"
              className="p-0.5 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <ol className="space-y-1.5 text-xs text-[var(--text-secondary)] leading-snug list-decimal pl-4">
            <li>
              <strong className="text-[var(--text-primary)]">Observe Baseline Flow:</strong>{' '}
              Monitor Fruin LOS density and click any pedestrian to inspect 8-neighbor forces.
            </li>
            <li>
              <strong className="text-[var(--text-primary)]">Stress-Test Bottlenecks:</strong>{' '}
              Fail an exit portal or draw temporary barricade lines from the left tool rail.
            </li>
            <li>
              <strong className="text-[var(--text-primary)]">Mitigate &amp; Export Proof:</strong>{' '}
              Deploy adaptive routing, re-run from <span className="font-mono">t=0</span> if staged, and export in Compare or Reports.
            </li>
          </ol>
        </div>
      )}
    </div>
  );
}
