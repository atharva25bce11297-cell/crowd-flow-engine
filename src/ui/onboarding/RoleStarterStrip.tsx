import { ArrowRight, Compass, Flame, Lock, TrainFront, Upload, X } from 'lucide-react';
import { useState } from 'react';
import { useEntitlementStore } from '../../store/useEntitlementStore';
import { useProjectStore } from '../../store/useProjectStore';
import { useSimStore } from '../../store/useSimStore';

const STARTER_DISMISSED_KEY = 'crowdflow_starter_dismissed_v1';

function readStarterDismissed(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(STARTER_DISMISSED_KEY) === '1';
  } catch {
    return false;
  }
}

/**
 * Role-Based First-Run 3-Card Architectural Starter Strip on first entry to /app*.
 * Dismissible and persisted cleanly in localStorage so users land immediately in a relevant scenario.
 */
export function RoleStarterStrip() {
  const [dismissed, setDismissed] = useState<boolean>(readStarterDismissed);

  const selectPreset = useSimStore((s) => s.selectPreset);
  const setPage = useSimStore((s) => s.setPage);
  const setActiveProject = useProjectStore((s) => s.setActiveProject);
  const setImportWizardPending = useProjectStore((s) => s.setImportWizardPending);
  const canUploadCustomBlueprint = useEntitlementStore(
    (s) => Boolean(s.limits.canUploadCustomBlueprint ?? s.limits.auto_blueprint_trace)
  );
  const openUpgradeModal = useEntitlementStore((s) => s.openUpgradeModal);

  if (dismissed) return null;

  const dismiss = () => {
    setDismissed(true);
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(STARTER_DISMISSED_KEY, '1');
      } catch {
        // ignore storage errors
      }
    }
  };

  const launchRailway = () => {
    setActiveProject('proj-railway-fob');
    selectPreset('railway-platform-fob');
    dismiss();
    setPage('TWIN');
  };

  const launchRally = () => {
    setActiveProject('proj-political-rally');
    selectPreset('political-rally-ground');
    dismiss();
    setPage('TWIN');
  };

  const launchShrine = () => {
    setActiveProject('proj-festival-shrine');
    selectPreset('festival-shrine-turn');
    dismiss();
    setPage('TWIN');
  };

  const launchUpload = () => {
    if (!canUploadCustomBlueprint) {
      openUpgradeModal(
        'Upload Your Own Venue — Unlock custom floorplans & 2,500+ scale with ₹399 Event Pass or ₹200/mo Pro.',
        'event_pass'
      );
      return;
    }
    dismiss();
    setImportWizardPending(true);
    setPage('STUDIO');
  };

  const cards = [
    {
      id: 'railway',
      title: 'Railway Platform / Transit',
      tag: '1,400 · 3.2m FOB',
      desc: 'Dual-platform train surge + counterflow converging on a 3.2m Foot Overbridge mouth.',
      icon: TrainFront,
      cta: 'Open Platform Twin',
      onClick: launchRailway,
    },
    {
      id: 'rally',
      title: 'Political Rally / Public Event',
      tag: '1,800 · 32×24m',
      desc: 'Post-speech open maidan egress toward a central road gate with relief wings.',
      icon: Compass,
      cta: 'Open Rally Ground',
      onClick: launchRally,
    },
    {
      id: 'shrine',
      title: 'Festival / Shrine Corridor',
      tag: '1,100 · 3.0m 90°',
      desc: 'Tight 90-degree blind security/darshan turn with an outer relief corridor.',
      icon: Flame,
      cta: 'Open Shrine Corridor',
      onClick: launchShrine,
    },
    {
      id: 'upload',
      title: 'Upload My Own Floorplan',
      tag: 'PNG / JPG / SVG',
      desc: 'Import a custom architectural CAD plan, calibrate real-world width, and simulate.',
      icon: Upload,
      cta: 'Import Custom Plan',
      onClick: launchUpload,
    },
  ];

  return (
    <div
      role="region"
      aria-label="Workspace Quick Starter"
      className="rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-4 py-3"
    >
      <div className="max-w-[1440px] mx-auto space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2 text-[10.5px] font-mono uppercase tracking-[0.08em] text-[var(--text-muted)]">
            <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent-thermal)]" />
            <span>FIRST-RUN ARCHITECTURAL LAUNCHER · ZERO LOGIN REQUIRED FOR SANDBOX</span>
            {!canUploadCustomBlueprint && (
              <button
                type="button"
                onClick={() =>
                  openUpgradeModal(
                    'Free Explorer presets are capped at 500 live agents. Unlock 2,500–5,000 scale with Event Pass or Venue Pro.',
                    'event_pass'
                  )
                }
                className="px-2 py-0.5 rounded-[3px] border border-[var(--accent-thermal)]/45 bg-[var(--accent-thermal)]/10 text-[var(--accent-thermal)] normal-case font-sans font-semibold text-[10.5px] inline-flex items-center gap-1 hover:bg-[var(--accent-thermal)]/20 transition"
              >
                <Lock className="w-3 h-3" />
                <span>Preview capped at 500 agents · Unlock 2,500+ scale</span>
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={dismiss}
            aria-label="Dismiss starter launcher"
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[3px] well-concrete text-[10.5px] font-mono text-[var(--text-muted)] hover:text-[var(--text-primary)] transition"
          >
            <span>Dismiss</span>
            <X className="w-3 h-3" />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-2.5">
          {cards.map((card) => {
            const Icon = card.icon;
            return (
              <button
                key={card.id}
                type="button"
                onClick={card.onClick}
                className="text-left p-2.5 rounded-[4px] well-concrete hover:border-[var(--accent-thermal)] border border-[var(--border-hairline)] flex items-start justify-between gap-2.5 transition group"
              >
                <div className="space-y-0.5 min-w-0">
                  <div className="flex items-center gap-1.5">
                    <Icon className="w-3.5 h-3.5 text-[var(--accent-thermal)] shrink-0" />
                    <span className="text-xs font-semibold text-[var(--text-primary)] truncate">
                      {card.title}
                    </span>
                    <span className="px-1.5 py-[1px] rounded-[2px] bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-[9.5px] font-mono text-[var(--text-muted)] shrink-0">
                      {card.tag}
                    </span>
                  </div>
                  <p className="text-[11px] text-[var(--text-secondary)] leading-snug line-clamp-1">
                    {card.desc}
                  </p>
                </div>
                <ArrowRight className="w-3.5 h-3.5 text-[var(--text-muted)] group-hover:text-[var(--accent-thermal)] shrink-0 mt-1 transition" />
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
