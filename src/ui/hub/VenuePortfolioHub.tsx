import { Lock, Plus, Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import { VENUE_PRESETS } from '../../presets/venues';
import { useEntitlementStore } from '../../store/useEntitlementStore';
import { useProjectStore, VenueProject } from '../../store/useProjectStore';
import { useSimStore } from '../../store/useSimStore';
import { Button, VenuePortfolioCard } from '../shared';
import { RoleStarterStrip } from '../onboarding/RoleStarterStrip';

type IndustryFilter = 'All' | VenueProject['industry'];
const INDUSTRY_FILTERS: IndustryFilter[] = ['All', 'Transit', 'Arena', 'Festival', 'Airport'];

/**
 * /app/venues (CF-02): Venue Portfolio with search, industry filters,
 * seeded facilities, filtered-empty & no-venues states, and non-linear jump actions.
 */
export function VenuePortfolioHub() {
  const projects = useProjectStore((s) => s.projects);
  const activeProjectId = useProjectStore((s) => s.activeProjectId);
  const setActiveProject = useProjectStore((s) => s.setActiveProject);
  const setImportWizardPending = useProjectStore((s) => s.setImportWizardPending);

  const selectPreset = useSimStore((s) => s.selectPreset);
  const setPage = useSimStore((s) => s.setPage);
  const canUploadCustomBlueprint = useEntitlementStore(
    (s) => Boolean(s.limits.canUploadCustomBlueprint ?? s.limits.auto_blueprint_trace)
  );
  const maxAgents = useEntitlementStore((s) => s.limits.max_agents);
  const openUpgradeModal = useEntitlementStore((s) => s.openUpgradeModal);

  const handleOpenBlueprintUpload = () => {
    if (!canUploadCustomBlueprint) {
      openUpgradeModal(
        'Upload Your Own Venue — Unlock with ₹399 Event Pass ($9) or ₹200/mo Pro ($3/mo).',
        'event_pass'
      );
      return;
    }
    setImportWizardPending(true);
    setPage('STUDIO');
  };

  const [query, setQuery] = useState('');
  const [industry, setIndustry] = useState<IndustryFilter>('All');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return projects.filter((p) => {
      if (industry !== 'All' && p.industry !== industry) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.industry.toLowerCase().includes(q) ||
        p.dimensionsLabel.toLowerCase().includes(q)
      );
    });
  }, [projects, query, industry]);

  const openProjectIn = (proj: VenueProject, target: 'TWIN' | 'COMPARE' | 'STUDIO') => {
    setActiveProject(proj.id);
    if (VENUE_PRESETS.some((p) => p.id === proj.presetId)) {
      selectPreset(proj.presetId);
    }
    setPage(target);
  };

  return (
    <div className="h-full overflow-y-auto bg-[var(--bg-canvas)] p-6 xl:p-8">
      <div className="max-w-[1440px] mx-auto space-y-6">
        <RoleStarterStrip />

        {/* Top Hub Header */}
        <header className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--border-hairline)] pb-5">
          <div className="space-y-1">
            <div className="text-[11px] font-mono uppercase tracking-[0.10em] text-[var(--accent-thermal)]">
              PORTFOLIO &amp; SCENARIO WORKSPACE
            </div>
            <h1 className="text-2xl sm:text-3xl font-semibold tracking-[-0.03em] text-[var(--text-primary)]">
              Venue Safety Portfolio
            </h1>
            <p className="text-xs sm:text-sm text-[var(--text-secondary)]">
              Open a venue in the 3D Twin, inspect geometry &amp; preflight in Studio, or compare matched runs.
            </p>
            {maxAgents <= 500 && (
              <button
                type="button"
                onClick={() =>
                  openUpgradeModal(
                    'Preview is capped at 500 live agents on Free Explorer. Unlock 2,500–5,000 scale with Event Pass or Venue Pro.',
                    'event_pass'
                  )
                }
                className="mt-1 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[4px] border border-[var(--accent-thermal)]/50 bg-[var(--accent-thermal)]/10 text-[11px] font-medium text-[var(--accent-thermal)] hover:bg-[var(--accent-thermal)]/20 transition"
              >
                <Lock className="w-3 h-3" />
                <span>Preview capped at 500 agents · Unlock 2,500+ scale</span>
              </button>
            )}
          </div>

          <Button
            intent="primary"
            className="h-9 px-4 text-xs sm:text-sm"
            onClick={handleOpenBlueprintUpload}
          >
            {!canUploadCustomBlueprint ? <Lock className="w-3.5 h-3.5" /> : <Plus className="w-4 h-4" />}
            <span>New Venue / Import Blueprint</span>
          </Button>
        </header>

        {/* Search & Industry Filter Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative w-full sm:w-80">
            <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search venues, dimensions, or sector..."
              aria-label="Search venues"
              className="w-full h-8 pl-8 pr-3 rounded-[2px] well-concrete text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
            />
          </div>

          <div role="tablist" aria-label="Filter venues by industry" className="flex flex-wrap items-center gap-1.5">
            {INDUSTRY_FILTERS.map((ind) => {
              const active = industry === ind;
              return (
                <button
                  key={ind}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setIndustry(ind)}
                  className={`px-3 py-1 rounded-[4px] border text-xs font-mono transition ${
                    active
                      ? 'bg-[var(--accent-primary)] border-[var(--accent-primary)] text-[var(--action-primary-text)] font-semibold'
                      : 'well-concrete border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {ind}
                </button>
              );
            })}
          </div>
        </div>

        {/* Empty States vs Grid */}
        {projects.length === 0 ? (
          <div className="rounded-[4px] panel-concrete p-10 text-center space-y-3">
            <p className="text-sm font-semibold text-[var(--text-primary)]">
              No venues in portfolio yet
            </p>
            <p className="text-xs text-[var(--text-secondary)] max-w-md mx-auto">
              Import a CAD floorplan (PNG, SVG, or supported rasterized PDF) or create a blank concourse in Studio.
            </p>
            <Button
              intent="thermal"
              onClick={handleOpenBlueprintUpload}
            >
              {!canUploadCustomBlueprint ? <Lock className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
              <span>New Venue / Import Blueprint</span>
            </Button>
          </div>
        ) : filtered.length === 0 ? (
          <div className="rounded-[4px] panel-concrete p-10 text-center space-y-3">
            <p className="text-sm font-semibold text-[var(--text-primary)]">
              No venues match "{query || industry}"
            </p>
            <p className="text-xs text-[var(--text-secondary)]">
              Clear your search filter or switch industry tabs to view available facilities.
            </p>
            <Button
              intent="ghost"
              onClick={() => {
                setQuery('');
                setIndustry('All');
              }}
            >
              Reset Filters
            </Button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {filtered.map((proj) => (
              <VenuePortfolioCard
                key={proj.id}
                project={proj}
                isActive={proj.id === activeProjectId}
                onLaunchTwin={() => openProjectIn(proj, 'TWIN')}
                onCompare={() => openProjectIn(proj, 'COMPARE')}
                onEditStudio={() => openProjectIn(proj, 'STUDIO')}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
