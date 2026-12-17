import {
  Building2,
  ChevronDown,
  ChevronRight,
  Cpu,
  FileBarChart2,
  FlaskConical,
  GitCompare,
  Moon,
  PenTool,
  Settings,
  Sparkles,
  Sun,
  User as UserIcon,
  Wrench,
  X,
} from 'lucide-react';
import { ReactNode, useEffect, useRef, useState } from 'react';
import { isPaidPlanTier, planTierLabel, useEntitlementStore } from '../../store/useEntitlementStore';
import { useProjectStore } from '../../store/useProjectStore';
import { useSimStore } from '../../store/useSimStore';
import { AppPage } from '../../types';
import { BrandLogo } from '../BrandLogo';

interface AppShellProps {
  children: ReactNode;
}

const PIPELINE_STAGES: Array<{
  num: '1' | '2' | '3' | '4';
  id: AppPage;
  label: string;
  route: string;
  icon: typeof Building2;
}> = [
  { num: '1', id: 'VENUES', label: 'Venue & Floorplan', route: '/app/venues', icon: Building2 },
  { num: '2', id: 'TWIN', label: 'Simulate & Solve', route: '/app/twin', icon: Cpu },
  { num: '3', id: 'GEAR', label: 'Gear & Budget', route: '/app/gear', icon: Wrench },
  { num: '4', id: 'REPORTS', label: 'Crew Field Sheet', route: '/app/reports', icon: FileBarChart2 },
];

/**
 * 4-Stage Operational Pipeline Shell:
 * Full-width top pipeline header maximizing 3D viewport space (no left AppShell sidebar).
 */
export function AppShell({ children }: AppShellProps) {
  const currentPage = useSimStore((s) => s.currentPage);
  const setPage = useSimStore((s) => s.setPage);
  const uiTheme = useSimStore((s) => s.uiTheme);
  const setUiTheme = useSimStore((s) => s.setUiTheme);
  const unitSystem = useSimStore((s) => s.unitSystem);
  const toggleUnitSystem = useSimStore((s) => s.toggleUnitSystem);
  const user = useSimStore((s) => s.user);
  const openAuthModal = useSimStore((s) => s.openAuthModal);

  const projects = useProjectStore((s) => s.projects);
  const activeProjectId = useProjectStore((s) => s.activeProjectId);
  const studioDirty = useProjectStore((s) => s.studioDirty);
  const setStudioDirty = useProjectStore((s) => s.setStudioDirty);
  const planTier = useEntitlementStore((s) => s.planTier);
  const currency = useEntitlementStore((s) => s.currency);
  const setCurrency = useEntitlementStore((s) => s.setCurrency);
  const openUpgradeModal = useEntitlementStore((s) => s.openUpgradeModal);
  const billingNotice = useEntitlementStore((s) => s.billingNotice);
  const clearBillingNotice = useEntitlementStore((s) => s.clearBillingNotice);

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [labToolsOpen, setLabToolsOpen] = useState(false);
  const labToolsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!labToolsOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (labToolsRef.current && !labToolsRef.current.contains(e.target as Node)) {
        setLabToolsOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLabToolsOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [labToolsOpen]);

  const isLabToolActive =
    currentPage === 'STUDIO' ||
    currentPage === 'SETUP' ||
    currentPage === 'COMPARE' ||
    currentPage === 'VALIDATION' ||
    currentPage === 'METHODOLOGY';

  const activeProject = projects.find((p) => p.id === activeProjectId) ?? projects[0];
  const activeScenario =
    activeProject?.scenarios.find((sc) => sc.id === activeProject.activeScenarioId) ??
    activeProject?.scenarios[0];

  const navigateSafely = (target: AppPage) => {
    if (
      (currentPage === 'STUDIO' || currentPage === 'SETUP') &&
      target !== 'STUDIO' &&
      target !== 'SETUP' &&
      studioDirty
    ) {
      const ok = window.confirm(
        'You have unsaved geometry edits in Blueprint Studio. Leave without saving?'
      );
      if (!ok) return;
      setStudioDirty(false);
    }
    setPage(target);
  };

  return (
    <div className="w-screen h-screen overflow-hidden flex flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)] print:w-full print:h-auto print:overflow-visible print:bg-[#FFFFFF]">
      {/* Top 4-Stage Pipeline Navigation Bar */}
      <header className="shrink-0 h-12 border-b border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 sm:px-4 flex items-center justify-between gap-2 z-40 select-none relative print:hidden">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={() => navigateSafely('INTRO')}
            title="Return to CrowdFlow Engine Home (/)"
            className="px-2 py-1 rounded-[4px] well-concrete hover:opacity-90 flex items-center gap-1.5 shrink-0 transition"
          >
            <BrandLogo size={18} />
            <span className="text-xs font-semibold tracking-wide text-[var(--text-primary)] hidden sm:inline">
              CrowdFlow
            </span>
          </button>

          {/* 4-Stage Left-to-Right Operational Pipeline */}
          <nav
            aria-label="4-Stage safety engineering pipeline"
            className="flex items-center gap-1 overflow-x-auto no-scrollbar"
          >
            {PIPELINE_STAGES.map((stage, idx) => {
              const Icon = stage.icon;
              const isActive =
                currentPage === stage.id ||
                (stage.id === 'VENUES' &&
                  (currentPage === 'DASHBOARD' || currentPage === 'STUDIO' || currentPage === 'SETUP')) ||
                (stage.id === 'TWIN' && currentPage === 'SIM');
              return (
                <div key={stage.id} className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => navigateSafely(stage.id)}
                    aria-current={isActive ? 'page' : undefined}
                    title={`${stage.num}. ${stage.label} (${stage.route})`}
                    className={`h-8 px-2.5 rounded-[4px] border text-xs font-medium flex items-center gap-1.5 whitespace-nowrap transition ${
                      isActive
                        ? 'bg-[var(--action-primary)] border-[var(--action-primary)] text-[var(--action-primary-text)] font-semibold shadow-sm'
                        : 'border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-subtle)]'
                    }`}
                  >
                    <span
                      className={`w-4 h-4 rounded-full text-[10px] font-mono font-bold flex items-center justify-center ${
                        isActive
                          ? 'bg-[var(--accent-thermal)] text-[#FFFFFF]'
                          : 'bg-[var(--bg-surface-subtle)] text-[var(--text-muted)] border border-[var(--border-hairline)]'
                      }`}
                    >
                      {stage.num}
                    </span>
                    <Icon className="w-3.5 h-3.5 shrink-0 hidden md:inline" strokeWidth={1.6} />
                    <span>{stage.label}</span>
                  </button>
                  {idx < PIPELINE_STAGES.length - 1 && (
                    <ChevronRight className="w-3 h-3 text-[var(--text-muted)] shrink-0 hidden sm:inline" />
                  )}
                </div>
              );
            })}
          </nav>
        </div>

        {/* Right Utility Cluster: Lab Tools Dropdown, Pro Upgrade, Account & Global Settings Popover */}
        <div className="flex items-center gap-1.5 shrink-0">
          <div ref={labToolsRef} className="relative">
            <button
              type="button"
              onClick={() => {
                setLabToolsOpen((v) => !v);
                setSettingsOpen(false);
              }}
              aria-expanded={labToolsOpen}
              aria-haspopup="menu"
              className={`h-7 px-2.5 rounded-[4px] border text-[11px] font-medium inline-flex items-center gap-1.5 transition ${
                isLabToolActive || labToolsOpen
                  ? 'border-[var(--accent-thermal)]/60 bg-[var(--bg-surface-subtle)] text-[var(--text-primary)] font-semibold'
                  : 'border-[var(--border-hairline)] well-concrete text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <FlaskConical className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden sm:inline">Lab Tools</span>
              <ChevronDown className="w-3 h-3 opacity-75" />
            </button>

            {labToolsOpen && (
              <div
                role="menu"
                aria-label="Engineering Lab Tools"
                className="absolute right-0 top-9 w-52 rounded-[6px] panel-concrete p-1.5 shadow-2xl z-50 space-y-1 text-xs"
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setLabToolsOpen(false);
                    navigateSafely('STUDIO');
                  }}
                  className={`w-full px-2.5 py-2 rounded-[4px] flex items-center gap-2 text-left transition ${
                    currentPage === 'STUDIO' || currentPage === 'SETUP'
                      ? 'bg-[var(--action-primary)] text-[var(--action-primary-text)] font-semibold'
                      : 'text-[var(--text-primary)] hover:bg-[var(--bg-surface-subtle)]'
                  }`}
                >
                  <PenTool className="w-3.5 h-3.5 shrink-0" />
                  <span>CAD Studio</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setLabToolsOpen(false);
                    navigateSafely('COMPARE');
                  }}
                  className={`w-full px-2.5 py-2 rounded-[4px] flex items-center gap-2 text-left transition ${
                    currentPage === 'COMPARE'
                      ? 'bg-[var(--action-primary)] text-[var(--action-primary-text)] font-semibold'
                      : 'text-[var(--text-primary)] hover:bg-[var(--bg-surface-subtle)]'
                  }`}
                >
                  <GitCompare className="w-3.5 h-3.5 shrink-0" />
                  <span>Scenario Compare</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setLabToolsOpen(false);
                    navigateSafely('VALIDATION');
                  }}
                  className={`w-full px-2.5 py-2 rounded-[4px] flex items-center gap-2 text-left transition ${
                    currentPage === 'VALIDATION' || currentPage === 'METHODOLOGY'
                      ? 'bg-[var(--action-primary)] text-[var(--action-primary-text)] font-semibold'
                      : 'text-[var(--text-primary)] hover:bg-[var(--bg-surface-subtle)]'
                  }`}
                >
                  <FlaskConical className="w-3.5 h-3.5 shrink-0" />
                  <span>Validation Lab</span>
                </button>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => openUpgradeModal()}
            className={`h-7 px-2.5 rounded-[4px] flex items-center gap-1.5 text-[11px] font-medium transition ${
              isPaidPlanTier(planTier)
                ? 'border border-[var(--status-pass)]/40 bg-[var(--status-pass-bg)] text-[var(--status-pass)]'
                : 'bg-[#E85D2A]/12 border border-[#E85D2A]/45 text-[#E85D2A] hover:bg-[#E85D2A]/20'
            }`}
          >
            <Sparkles className="w-3 h-3 shrink-0" />
            <span className="hidden sm:inline">
              {isPaidPlanTier(planTier) ? `${planTierLabel(planTier)} Active` : 'Upgrade'}
            </span>
            <span className="font-mono text-[10px]">
              {isPaidPlanTier(planTier) ? planTierLabel(planTier) : currency === 'INR' ? '₹200' : '$3'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => (user ? openUpgradeModal() : openAuthModal(currentPage))}
            className="h-7 px-2 rounded-[4px] well-concrete flex items-center gap-1.5 text-[11px] font-medium text-[var(--text-primary)] hover:opacity-90 transition"
            title={user ? `Signed in as ${user.email}` : 'Sign in or Register'}
          >
            <UserIcon className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" />
            <span className="hidden md:inline max-w-[96px] truncate">
              {user ? user.display_name : 'Sign In'}
            </span>
          </button>

          {/* Quiet Engine / Workspace Settings Popover */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setSettingsOpen((v) => !v)}
              aria-expanded={settingsOpen}
              aria-label="Workspace & Engine Settings"
              title="Workspace & Engine Settings"
              className={`h-7 w-7 rounded-[4px] flex items-center justify-center border transition ${
                settingsOpen
                  ? 'border-[var(--accent-thermal)] bg-[var(--bg-surface-subtle)] text-[var(--text-primary)]'
                  : 'border-[var(--border-hairline)] well-concrete text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Settings className="w-3.5 h-3.5" />
            </button>

            {settingsOpen && (
              <div
                role="dialog"
                aria-label="Workspace settings"
                className="absolute right-0 top-9 w-64 rounded-[6px] panel-concrete p-3 shadow-2xl space-y-2.5 z-50 text-xs"
              >
                <div className="flex items-center justify-between border-b border-[var(--border-hairline)] pb-1.5">
                  <span className="text-[10px] font-mono uppercase tracking-[0.08em] text-[var(--text-muted)]">
                    WORKSPACE SETTINGS
                  </span>
                  {activeScenario && (
                    <span className="text-[10px] font-mono text-[var(--text-secondary)]">
                      SEED #{activeScenario.seed}
                    </span>
                  )}
                </div>

                <div className="flex items-center justify-between">
                  <span className="text-[var(--text-secondary)]">Theme</span>
                  <button
                    type="button"
                    onClick={() => setUiTheme(uiTheme === 'dark' ? 'print' : 'dark')}
                    className="h-7 px-2 rounded-[4px] well-concrete flex items-center gap-1.5 text-[11px] font-medium"
                  >
                    {uiTheme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
                    <span>{uiTheme === 'dark' ? 'Daylight Maquette' : 'Dark Studio'}</span>
                  </button>
                </div>

                <div className="flex items-center justify-between">
                  <span className="text-[var(--text-secondary)]">Measurement Units</span>
                  <button
                    type="button"
                    onClick={toggleUnitSystem}
                    className="h-7 px-2.5 rounded-[4px] well-concrete font-mono text-[11px]"
                  >
                    {unitSystem === 'metric' ? 'Metric (m / m²)' : 'Imperial (ft / ft²)'}
                  </button>
                </div>

                <div className="flex items-center justify-between">
                  <span className="text-[var(--text-secondary)]">Vendor Currency</span>
                  <div className="flex rounded-[3px] well-concrete p-0.5 text-[10.5px] font-mono">
                    {(['USD', 'INR'] as const).map((cur) => (
                      <button
                        key={cur}
                        type="button"
                        onClick={() => setCurrency(cur)}
                        className={`px-2 py-0.5 rounded-[2px] ${
                          currency === cur
                            ? 'bg-[var(--action-primary)] text-[var(--action-primary-text)] font-semibold'
                            : 'text-[var(--text-muted)]'
                        }`}
                      >
                        {cur}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Main Route Viewport */}
      <main className="flex-1 min-w-0 min-h-0 h-full overflow-hidden flex flex-col print:h-auto print:overflow-visible">
        {billingNotice && (
          <div
            role="status"
            aria-live="polite"
            className="fixed top-14 right-4 z-[60] max-w-md px-3.5 py-2.5 rounded-[6px] bg-[var(--bg-surface)] border border-[var(--status-pass)]/55 text-[var(--status-pass)] text-xs font-medium shadow-2xl flex items-start justify-between gap-3"
          >
            <span className="leading-snug">{billingNotice}</span>
            <button
              type="button"
              onClick={clearBillingNotice}
              aria-label="Dismiss billing status notice"
              className="p-0.5 rounded hover:opacity-75 shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
        <div className="flex-1 min-h-0 overflow-hidden print:overflow-visible">{children}</div>
      </main>
    </div>
  );
}
