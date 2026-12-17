import {
  ArrowLeft,
  Download,
  FileImage,
  FileSpreadsheet,
  LogOut,
  PenSquare,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { triggerBlobDownload } from '../export/tacticalBrief';
import {
  deleteSavedVenue,
  getSavedVenue,
  listSavedVenues,
  listVenueRuns,
} from '../services/api';
import { useSimStore } from '../store/useSimStore';
import { SavedRunRecord, SavedVenueItem } from '../types';
import { BrandLogo } from './BrandLogo';
import { handleSheenMove } from './sheen';
import { ThemeToggle } from './ThemeToggle';

/**
 * Saved Venue Library & Iterative Redesign Dashboard (/dashboard view).
 */
export function DashboardPage() {
  const user = useSimStore((s) => s.user);
  const setPage = useSimStore((s) => s.setPage);
  const logout = useSimStore((s) => s.logout);
  const loadSavedVenue = useSimStore((s) => s.loadSavedVenue);
  const openAuthModal = useSimStore((s) => s.openAuthModal);

  const [venues, setVenues] = useState<SavedVenueItem[]>([]);
  const [allRunsByVenue, setAllRunsByVenue] = useState<Record<string, SavedRunRecord[]>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [loadingVenueId, setLoadingVenueId] = useState<string | null>(null);

  // Brief History modal state
  const [briefModalVenue, setBriefModalVenue] = useState<SavedVenueItem | null>(null);
  const [briefRuns, setBriefRuns] = useState<SavedRunRecord[]>([]);
  const [loadingRuns, setLoadingRuns] = useState(false);

  const refresh = async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await listSavedVenues();
      setVenues(list);
      const entries = await Promise.all(
        list.map(async (v) => {
          try {
            const runs = await listVenueRuns(v.id);
            return [v.id, runs] as const;
          } catch {
            return [v.id, v.latest_run ? [v.latest_run] : []] as const;
          }
        })
      );
      setAllRunsByVenue(Object.fromEntries(entries));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to fetch saved venues.');
    } finally {
      setLoading(false);
    }
  };

  const kpis = useMemo(() => {
    const runs = Object.values(allRunsByVenue).flat();
    const totalSimulations = runs.length;
    const totalAgents = runs.reduce((acc, r) => acc + (r.crowd_size || 0), 0);
    const reductions = runs
      .filter((r) => r.baseline_peak_density > 0.1)
      .map((r) =>
        Math.max(
          0,
          ((r.baseline_peak_density - r.optimized_peak_density) / r.baseline_peak_density) * 100
        )
      );
    const avgReductionPct =
      reductions.length > 0
        ? Math.round(reductions.reduce((a, b) => a + b, 0) / reductions.length)
        : 0;
    return {
      totalSimulations,
      avgReductionPct,
      totalAgents,
      savedVenues: venues.length,
    };
  }, [allRunsByVenue, venues.length]);

  const handleExportCsv = () => {
    const header = [
      'venue_name',
      'version',
      'width_meters',
      'run_id',
      'created_at',
      'crowd_size',
      'arrival_mode',
      'baseline_peak_density',
      'optimized_peak_density',
      'reduction_pct',
      'crush_risk_before',
      'crush_risk_after',
      'avg_transit_sec',
      'active_tier',
    ].join(',');
    const rows: string[] = [header];
    for (const v of venues) {
      const vRuns = allRunsByVenue[v.id] ?? (v.latest_run ? [v.latest_run] : []);
      if (vRuns.length === 0) {
        rows.push(
          `"${v.name.replace(/"/g, '""')}",${v.version},${v.width_meters},,,,,,,,,,,`
        );
      } else {
        for (const r of vRuns) {
          const red =
            r.baseline_peak_density > 0.1
              ? Math.round(
                  ((r.baseline_peak_density - r.optimized_peak_density) / r.baseline_peak_density) *
                    100
                )
              : 0;
          rows.push(
            [
              `"${v.name.replace(/"/g, '""')}"`,
              v.version,
              v.width_meters,
              r.id,
              r.created_at,
              r.crowd_size,
              r.arrival_mode,
              r.baseline_peak_density.toFixed(2),
              r.optimized_peak_density.toFixed(2),
              red,
              r.crush_risk_before,
              r.crush_risk_after,
              r.avg_transit_sec ?? '',
              r.active_tier,
            ].join(',')
          );
        }
      }
    }
    const blob = new Blob([rows.join('\n')], { type: 'text/csv;charset=utf-8;' });
    triggerBlobDownload(blob, `crowdflow-telemetry-${Date.now()}.csv`);
  };

  useEffect(() => {
    if (user) {
      void refresh();
    } else {
      setLoading(false);
    }
  }, [user]);

  const handleRedesign = async (venueId: string, targetPage: 'SETUP' | 'SIM') => {
    setLoadingVenueId(venueId);
    try {
      const fullVenue = await getSavedVenue(venueId);
      loadSavedVenue(fullVenue, targetPage);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load venue revision.');
    } finally {
      setLoadingVenueId(null);
    }
  };

  const handleViewBriefs = async (venue: SavedVenueItem) => {
    setBriefModalVenue(venue);
    setLoadingRuns(true);
    try {
      const runs = await listVenueRuns(venue.id);
      setBriefRuns(runs);
    } catch {
      setBriefRuns([]);
    } finally {
      setLoadingRuns(false);
    }
  };

  const handleDelete = async (venueId: string) => {
    try {
      await deleteSavedVenue(venueId);
      setVenues((prev) => prev.filter((v) => v.id !== venueId));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete saved layout.');
    }
  };

  return (
    <div className="min-h-screen w-full bg-concrete-stage text-[var(--text-primary)] flex flex-col">
      {/* Header */}
      <header className="h-14 shrink-0 border-b border-[var(--border-hairline)] bg-[var(--bg-panel)] backdrop-blur-md px-6 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setPage('SIM')}
            className="p-1.5 rounded-md well-concrete hover:opacity-85 text-[var(--text-muted)] hover:text-[var(--text-primary)] transition"
            title="Return to 3D Simulation"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <BrandLogo size={28} />
          <div>
            <span className="text-sm font-semibold tracking-[0.14em] text-[var(--text-primary)] uppercase">
              CROWD FLOW ENGINE
            </span>
            <span className="text-[var(--border-hairline)] mx-2">|</span>
            <span className="text-xs font-mono text-[var(--text-muted)]">SAVED VENUE ARCHIVE</span>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <ThemeToggle compact />

          {user && (
            <div className="hidden sm:flex items-center gap-2 px-3 py-1 rounded well-concrete text-xs font-mono">
              <span className="text-[var(--text-primary)]">{user.full_name}</span>
              {user.organization && (
                <span className="text-[var(--text-muted)]">· {user.organization}</span>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={handleExportCsv}
            disabled={!user || venues.length === 0}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-md well-concrete hover:opacity-90 disabled:opacity-40 text-[var(--text-primary)] text-xs font-medium transition"
            title="Download CSV report across all saved runs"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-[var(--thermal-safe)]" />
            Export CSV
          </button>

          <button
            type="button"
            onClick={() => setPage('SETUP')}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-md action-primary text-xs font-semibold transition"
          >
            <Plus className="w-3.5 h-3.5" />
            New Blueprint
          </button>

          {user && (
            <button
              type="button"
              onClick={logout}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md well-concrete hover:opacity-90 text-[var(--text-muted)] hover:text-[var(--text-primary)] text-xs transition"
              title="Sign Out"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden md:inline">Sign Out</span>
            </button>
          )}
        </div>
      </header>

      {/* Main Archive Body */}
      <main className="max-w-7xl w-full mx-auto px-6 py-8 flex-1">
        {!user ? (
          <div className="max-w-md mx-auto mt-16 p-6 rounded-xl panel-concrete text-center space-y-4">
            <h1 className="text-base font-semibold text-[var(--text-primary)]">Sign in to View Saved Venues</h1>
            <p className="text-xs text-[var(--text-muted)] leading-relaxed">
              Archive calibrated blueprints, iterate across venue revisions (v1 → v2), and store
              2400×1600 Tactical Field Brief PNGs in your operator library.
            </p>
            <button
              type="button"
              onClick={() => openAuthModal('DASHBOARD')}
              className="px-4 py-2 rounded-md action-primary text-xs font-semibold transition"
            >
              Sign In / Create Account
            </button>
          </div>
        ) : loading ? (
          <div className="text-xs font-mono text-[var(--text-muted)] py-12 text-center">
            LOADING SAVED VENUE REVISIONS...
          </div>
        ) : error ? (
          <div className="p-4 rounded-lg bg-[var(--thermal-crush)]/15 border border-[var(--thermal-crush)]/50 text-[var(--thermal-crush)] text-xs">
            {error}
          </div>
        ) : venues.length === 0 ? (
          <div className="max-w-lg mx-auto mt-14 p-8 rounded-xl panel-concrete text-center space-y-4">
            <div className="text-sm font-semibold text-[var(--text-primary)]">No Saved Venues Yet</div>
            <p className="text-xs text-[var(--text-muted)] leading-relaxed">
              Run a simulation in the 3D Workspace or configure a floorplan in Blueprint Setup, then
              click <strong className="text-[var(--text-primary)]">Export &amp; Save to Profile</strong> to
              archive your venue and Tactical Field Brief.
            </p>
            <button
              type="button"
              onClick={() => setPage('SETUP')}
              className="px-4 py-2 rounded-md action-primary text-xs font-semibold transition"
            >
              Open Blueprint Setup
            </button>
          </div>
        ) : (
          <div className="space-y-6">
            {/* Top 4 Aggregated KPI Tiles */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              {[
                ['TOTAL SIMULATIONS', kpis.totalSimulations.toLocaleString(), 'var(--text-primary)'],
                ['AVG PEAK DENSITY REDUCTION', `${kpis.avgReductionPct}%`, 'var(--thermal-safe)'],
                ['TOTAL AGENTS SIMULATED', kpis.totalAgents.toLocaleString(), 'var(--thermal-warn)'],
                ['SAVED VENUES', kpis.savedVenues.toLocaleString(), 'var(--text-primary)'],
              ].map(([label, val, col]) => (
                <div
                  key={label}
                  onMouseMove={handleSheenMove}
                  className="sheen-card p-4 rounded-xl panel-concrete font-mono"
                >
                  <div className="text-[10px] tracking-[0.08em] text-[var(--text-muted)]">{label}</div>
                  <div
                    className="text-2xl font-semibold mt-1 tabular-nums"
                    style={{ color: col }}
                  >
                    {val}
                  </div>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {venues.map((v) => {
              const latest = v.latest_run;
              const thumb = latest?.output_image_url || v.original_blueprint_url;
              const dropPct =
                latest && latest.baseline_peak_density > 0.1
                  ? Math.round(
                      ((latest.baseline_peak_density - latest.optimized_peak_density) /
                        latest.baseline_peak_density) *
                        100
                    )
                  : null;
              return (
                <article
                  key={v.id}
                  onMouseMove={handleSheenMove}
                  className="sheen-card rounded-xl panel-concrete overflow-hidden flex flex-col justify-between"
                >
                  {/* Thumbnail Preview (click opens Brief Archive directly) */}
                  <button
                    type="button"
                    onClick={() => handleViewBriefs(v)}
                    className="aspect-[3/2] w-full bg-[var(--bg-recessed)] border-b border-[var(--border-hairline)] relative overflow-hidden flex items-center justify-center text-left group"
                  >
                    {thumb ? (
                      <img
                        src={thumb}
                        alt={`${v.name} preview`}
                        className="w-full h-full object-cover group-hover:scale-[1.02] transition"
                      />
                    ) : (
                      <div className="flex flex-col items-center gap-2 text-[var(--text-muted)] font-mono text-[11px]">
                        <FileImage className="w-6 h-6" />
                        <span>
                          {v.cols}×{v.rows} GRID SAVED
                        </span>
                      </div>
                    )}

                    <span className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded bg-[var(--bg-panel-solid)]/90 border border-[var(--border-hairline)] text-[10px] font-mono text-[var(--text-primary)] tabular-nums">
                      v{v.version}
                    </span>

                    {v.parent_venue_id && (
                      <span className="absolute top-2.5 right-2.5 px-2 py-0.5 rounded bg-[var(--thermal-safe)]/20 border border-[var(--thermal-safe)]/50 text-[10px] font-mono text-[var(--thermal-safe)]">
                        REDESIGN
                      </span>
                    )}
                  </button>

                  {/* Metadata & Telemetry Delta */}
                  <div className="p-4 space-y-3 flex-1 flex flex-col justify-between">
                    <div className="space-y-1.5">
                      <div className="flex items-start justify-between gap-2">
                        <h2 className="text-sm font-semibold text-[var(--text-primary)] truncate">{v.name}</h2>
                        <span className="text-[11px] font-mono text-[var(--thermal-safe)] shrink-0 tabular-nums">
                          {v.width_meters}m
                        </span>
                      </div>

                      <div className="text-[11px] font-mono text-[var(--text-muted)] tabular-nums">
                        {v.cols}×{v.rows} · Updated {new Date(v.updated_at).toLocaleString()}
                      </div>

                      {latest ? (
                        <div className="p-2.5 rounded well-concrete flex items-center justify-between text-[11px] font-mono tabular-nums">
                          <span className="text-[var(--text-muted)]">
                            {latest.crowd_size.toLocaleString()} ppl
                          </span>
                          <span
                            className={
                              latest.optimized_peak_density <= 2.5
                                ? 'text-[var(--thermal-safe)] font-semibold'
                                : latest.optimized_peak_density <= 5.0
                                ? 'text-[var(--thermal-warn)] font-semibold'
                                : 'text-[var(--thermal-crush)] font-semibold'
                            }
                          >
                            {latest.baseline_peak_density.toFixed(1)} →{' '}
                            {latest.optimized_peak_density.toFixed(1)} ppl/m²
                            {dropPct !== null && dropPct > 0 ? ` (-${dropPct}%)` : ''}
                          </span>
                        </div>
                      ) : (
                        <div className="p-2.5 rounded well-concrete text-[11px] font-mono text-[var(--text-muted)]">
                          Layout calibrated · No exported brief run yet
                        </div>
                      )}
                    </div>

                    {/* Direct Actions */}
                    <div className="flex items-center gap-2 pt-1">
                      <button
                        type="button"
                        disabled={loadingVenueId === v.id}
                        onClick={() => handleRedesign(v.id, 'SETUP')}
                        className="flex-1 flex items-center justify-center gap-1.5 py-2 px-3 rounded action-primary text-xs font-semibold transition disabled:opacity-60"
                      >
                        <PenSquare className="w-3.5 h-3.5" />
                        Redesign Layout
                      </button>

                      <button
                        type="button"
                        onClick={() => handleViewBriefs(v)}
                        className="py-2 px-3 rounded well-concrete hover:opacity-90 text-[var(--text-primary)] text-xs font-medium transition"
                      >
                        View Briefs ({v.run_count ?? 0})
                      </button>

                      <button
                        type="button"
                        onClick={() => handleDelete(v.id)}
                        className="p-2 rounded well-concrete hover:border-[var(--thermal-crush)] hover:text-[var(--thermal-crush)] text-[var(--text-muted)] transition"
                        title="Delete saved layout"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
            </div>
          </div>
        )}
      </main>

      {/* Brief Archive Modal */}
      {briefModalVenue && (
        <div
          className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Exported Tactical Field Briefs"
        >
          <div className="max-w-3xl w-full max-h-[85vh] rounded-xl panel-concrete flex flex-col overflow-hidden text-[var(--text-primary)]">
            <div className="px-5 py-3.5 border-b border-[var(--border-hairline)] flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                  Tactical Field Briefs · {briefModalVenue.name} (v{briefModalVenue.version})
                </h3>
                <p className="text-[11px] font-mono text-[var(--text-muted)]">
                  Archived 2400×1600 print-ready field placards &amp; run telemetry
                </p>
              </div>
              <button
                type="button"
                onClick={() => setBriefModalVenue(null)}
                className="p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4">
              {loadingRuns ? (
                <div className="text-xs font-mono text-[var(--text-muted)] text-center py-8">
                  LOADING BRIEF ARCHIVE...
                </div>
              ) : briefRuns.length === 0 ? (
                <div className="text-xs text-[var(--text-muted)] text-center py-8">
                  No Tactical Field Brief PNGs archived for this layout yet. Launch simulation and
                  click <strong>Export &amp; Save to Profile</strong>.
                </div>
              ) : (
                briefRuns.map((run) => (
                  <div
                    key={run.id}
                    className="p-4 rounded-lg well-concrete space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono tabular-nums">
                      <span className="text-[var(--text-muted)]">
                        {new Date(run.created_at).toLocaleString()} · {run.crowd_size} ppl (
                        {run.arrival_mode})
                      </span>
                      <div className="flex items-center gap-3">
                        <span className="text-[var(--thermal-safe)]">
                          Peak {run.baseline_peak_density.toFixed(1)} →{' '}
                          {run.optimized_peak_density.toFixed(1)} ppl/m²
                        </span>
                        <a
                          href={run.output_image_url}
                          download={`${briefModalVenue.name}-brief-${run.id.slice(0, 6)}.png`}
                          className="flex items-center gap-1 px-2.5 py-1 rounded action-primary text-[11px] font-semibold"
                        >
                          <Download className="w-3 h-3" /> Download PNG
                        </a>
                      </div>
                    </div>

                    <img
                      src={run.output_image_url}
                      alt="Archived Tactical Field Brief"
                      className="w-full rounded border border-[var(--border-hairline)]"
                    />
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
