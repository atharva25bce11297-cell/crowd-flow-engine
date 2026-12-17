import { AlertTriangle, Copy, Download, FileBarChart2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { generateTacticalBriefPNG, triggerBlobDownload } from '../../export/tacticalBrief';
import { VENUE_PRESETS } from '../../presets/venues';
import { useProjectStore, VenueScenario } from '../../store/useProjectStore';
import { simEngine, useSimStore } from '../../store/useSimStore';
import { CellType } from '../../types';
import { Button, ComplianceBadge } from '../shared';

function MiniScenarioSchematic({ presetId }: { presetId: string }) {
  const preset = useMemo(
    () => VENUE_PRESETS.find((p) => p.id === presetId) ?? VENUE_PRESETS[0],
    [presetId]
  );
  const rects = useMemo(() => {
    const out: Array<{ x: number; y: number; fill: string }> = [];
    for (let z = 0; z < preset.rows; z += 2) {
      for (let x = 0; x < preset.cols; x += 2) {
        const c = preset.cells[z * preset.cols + x];
        if (c === CellType.WALL) out.push({ x, y: z, fill: '#24262B' });
        else if (c === CellType.EXIT) out.push({ x, y: z, fill: '#2E6F5E' });
        else if (c === CellType.SPAWN) out.push({ x, y: z, fill: '#3B4D61' });
      }
    }
    return out;
  }, [preset]);

  return (
    <svg
      viewBox={`0 0 ${preset.cols} ${preset.rows}`}
      className="h-16 w-24 shrink-0 rounded-[2px] border border-[var(--border-hairline)] bg-[#FCFBF8]"
      aria-label={`${preset.name} schematic`}
    >
      {rects.map((r, i) => (
        <rect key={i} x={r.x} y={r.y} width={2} height={2} fill={r.fill} />
      ))}
    </svg>
  );
}

function formatScenarioDropdownLabel(sc: VenueScenario): string {
  const rateStr = `${sc.demandRatePerMin ?? 780} ppl/min`;
  const rawLabel = sc.demandProfileLabel?.trim();
  if (!rawLabel) return `${sc.name} · Seed #${sc.seed} · ${rateStr}`;
  const prefix = rawLabel.replace(/\s*\([^)]*\)\s*$/, '').trim().toLowerCase();
  const hasDuplicateWords = prefix.length > 0 && sc.name.toLowerCase().includes(prefix);
  const demandText = hasDuplicateWords ? rateStr : rawLabel;
  return `${sc.name} · Seed #${sc.seed} · ${demandText}`;
}

/**
 * /app/compare (CF-05): Side-by-Side Scenario A (Baseline) vs Scenario B (Mitigated),
 * dotted slate vs solid thermal curves against 5.0 ppl/m², absolute + percentage deltas,
 * explicit unmatched-input warnings, and immutable branching.
 */
export function ScenarioCompareView() {
  const projects = useProjectStore((s) => s.projects);
  const activeProjectId = useProjectStore((s) => s.activeProjectId);
  const comparePair = useProjectStore((s) => s.comparePair);
  const setActiveProject = useProjectStore((s) => s.setActiveProject);
  const setComparePair = useProjectStore((s) => s.setComparePair);
  const setSelectedReportScenarioId = useProjectStore((s) => s.setSelectedReportScenarioId);
  const duplicateScenario = useProjectStore((s) => s.duplicateScenario);

  const telemetry = useSimStore((s) => s.telemetry);
  const incomingRatePerMin = useSimStore((s) => s.incomingRatePerMin);
  const setPage = useSimStore((s) => s.setPage);

  const project = projects.find((p) => p.id === activeProjectId) ?? projects[0];
  const scenarios = project.scenarios;

  const [scenAId, setScenAId] = useState(
    comparePair?.scenAId ?? scenarios[0]?.id ?? ''
  );
  const [scenBId, setScenBId] = useState(
    comparePair?.scenBId ?? scenarios[1]?.id ?? scenarios[0]?.id ?? ''
  );
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);

  useEffect(() => {
    if (
      comparePair &&
      scenarios.some((s) => s.id === comparePair.scenAId) &&
      scenarios.some((s) => s.id === comparePair.scenBId)
    ) {
      setScenAId(comparePair.scenAId);
      setScenBId(comparePair.scenBId);
    } else {
      setScenAId(project.scenarios[0]?.id ?? '');
      setScenBId(project.scenarios[1]?.id ?? project.scenarios[0]?.id ?? '');
    }
  }, [project.id, project.scenarios.length, comparePair]);

  const scenA = scenarios.find((s) => s.id === scenAId) ?? scenarios[0];
  const scenB = scenarios.find((s) => s.id === scenBId) ?? scenarios[scenarios.length - 1];

  const handleDuplicate = () => {
    if (!scenB) return;
    const branch = duplicateScenario(project.id, scenB.id);
    if (branch) {
      setScenBId(branch.id);
      setComparePair(scenA.id, branch.id);
      setStatusMsg(`Branched "${branch.name}" cleanly from immutable source "${scenB.name}".`);
    }
  };

  const handleOpenDossier = () => {
    if (scenB) setSelectedReportScenarioId(scenB.id);
    setPage('REPORTS');
  };

  const handleExportDossier = async () => {
    setExportError(null);
    try {
      const out = await generateTacticalBriefPNG({
        grid: simEngine.grid,
        densityGrid: simEngine.densityGrid,
        telemetry: {
          ...telemetry,
          peakDensity: scenB.metrics.peakDensity || telemetry.peakDensity,
          activeTier: scenB.interventionTier,
        },
        baselinePeakBeforeFix: scenA.metrics.peakDensity,
        incomingRatePerMin: scenB.demandRatePerMin ?? incomingRatePerMin,
        rerouteActive: scenB.interventionTier > 0,
        crushExposureSec: scenB.metrics.crushExposureSec,
        rsetSec: scenB.metrics.rsetSec,
        asetTargetSec: scenB.metrics.asetTargetSec,
        blockedExitTested: scenB.failedExitId !== null,
        failedExitId: scenB.failedExitId,
        eventLog:
          scenB.eventTimeline?.map((e, i) => ({
            id: String(i),
            simTime: e.simTime,
            message: e.message,
            level: (e.level as 'info' | 'warning' | 'critical') ?? 'info',
          })) ?? [],
      });
      triggerBlobDownload(out.blob, out.fileName);
      setStatusMsg(`Exported comparison brief: ${out.fileName}`);
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'Export PNG failed. Retry or check browser permissions.');
    }
  };

  // Detect unmatched inputs between Scenario A and Scenario B per CF-05
  const mismatches: string[] = [];
  if (scenA && scenB) {
    if (scenA.seed !== scenB.seed) mismatches.push(`Seed (${scenA.seed} vs ${scenB.seed})`);
    if (
      scenA.calibratedWidthMeters &&
      scenB.calibratedWidthMeters &&
      scenA.calibratedWidthMeters !== scenB.calibratedWidthMeters
    ) {
      mismatches.push(`Scale (${scenA.calibratedWidthMeters}m vs ${scenB.calibratedWidthMeters}m)`);
    }
    if (
      scenA.demandRatePerMin &&
      scenB.demandRatePerMin &&
      scenA.demandRatePerMin !== scenB.demandRatePerMin
    ) {
      mismatches.push(`Demand (${scenA.demandRatePerMin} vs ${scenB.demandRatePerMin} ppl/min)`);
    }
    if (
      scenA.solverKernel &&
      scenB.solverKernel &&
      scenA.solverKernel !== scenB.solverKernel
    ) {
      mismatches.push(`Solver (${scenA.solverKernel} vs ${scenB.solverKernel})`);
    }
  }
  const hasMismatch = mismatches.length > 0;

  const seriesA = scenA?.metrics.series ?? [0, 0, 0, 0, 0];
  const seriesB = scenB?.metrics.series ?? [0, 0, 0, 0, 0];
  const W = 640;
  const H = 200;
  const maxVal = Math.max(6.5, ...seriesA, ...seriesB);
  const crushY = H - 20 - (5.0 / maxVal) * (H - 36);

  const buildPoly = (arr: number[]) =>
    arr
      .map((v, i) => {
        const x = arr.length > 1 ? (i / (arr.length - 1)) * (W - 24) + 12 : 12;
        const y = H - 20 - (v / maxVal) * (H - 36);
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');

  // Safe numeric deltas with explicit undefined / zero denominator checks
  const denAbs =
    scenA && scenB ? scenB.metrics.peakDensity - scenA.metrics.peakDensity : null;
  const denPct =
    scenA && scenB && scenA.metrics.peakDensity > 0
      ? Math.round((denAbs! / scenA.metrics.peakDensity) * 100)
      : null;

  const expAbs =
    scenA && scenB ? scenB.metrics.crushExposureSec - scenA.metrics.crushExposureSec : null;
  const expPct =
    scenA && scenB && scenA.metrics.crushExposureSec > 0
      ? Math.round((expAbs! / scenA.metrics.crushExposureSec) * 100)
      : null;

  const rsetAbs =
    scenA?.metrics.rsetSec != null && scenB?.metrics.rsetSec != null
      ? Math.round(scenB.metrics.rsetSec - scenA.metrics.rsetSec)
      : null;
  const rsetPct =
    rsetAbs !== null && scenA?.metrics.rsetSec && scenA.metrics.rsetSec > 0
      ? Math.round((rsetAbs / scenA.metrics.rsetSec) * 100)
      : null;

  const tpA = scenA?.metrics.throughputPerMin ?? 0;
  const tpB = scenB?.metrics.throughputPerMin ?? 0;
  const tpAbs = tpB - tpA;
  const tpPct = tpA > 0 ? Math.round((tpAbs / tpA) * 100) : null;

  const kpiRows = [
    {
      label: 'Peak Density (ppl/m²)',
      a: `${scenA.metrics.peakDensity.toFixed(2)} ppl/m²`,
      b: `${scenB.metrics.peakDensity.toFixed(2)} ppl/m²`,
      absDelta: denAbs !== null ? `${denAbs > 0 ? '+' : ''}${denAbs.toFixed(2)} ppl/m²` : 'N/A',
      pctDelta: denPct !== null ? `${denPct > 0 ? '+' : ''}${denPct}%` : 'Undefined (0 baseline)',
      improved: denAbs !== null ? denAbs < 0 : null,
    },
    {
      label: 'Worst Fruin LOS Grade',
      a: `LOS ${scenA.metrics.worstLos}`,
      b: `LOS ${scenB.metrics.worstLos}`,
      absDelta:
        scenB.metrics.worstLos === scenA.metrics.worstLos
          ? 'Unchanged'
          : scenB.metrics.worstLos < scenA.metrics.worstLos
          ? `Better (${scenA.metrics.worstLos}→${scenB.metrics.worstLos})`
          : `Worse (${scenA.metrics.worstLos}→${scenB.metrics.worstLos})`,
      pctDelta: 'Categorical',
      improved: scenB.metrics.worstLos < scenA.metrics.worstLos ? true : scenB.metrics.worstLos > scenA.metrics.worstLos ? false : null,
    },
    {
      label: 'Time Above ≥ 5.0 ppl/m²',
      a: `${scenA.metrics.crushExposureSec.toFixed(1)}s`,
      b: `${scenB.metrics.crushExposureSec.toFixed(1)}s`,
      absDelta: expAbs !== null ? `${expAbs > 0 ? '+' : ''}${expAbs.toFixed(1)}s` : 'N/A',
      pctDelta: expPct !== null ? `${expPct > 0 ? '+' : ''}${expPct}%` : 'Undefined (0.0s base)',
      improved: expAbs !== null && expAbs !== 0 ? expAbs < 0 : null,
    },
    {
      label: 'RSET vs. Configured ASET',
      a:
        scenA.metrics.rsetSec !== null
          ? `${scenA.metrics.rsetSec}s (Margin ${scenA.metrics.asetTargetSec - scenA.metrics.rsetSec >= 0 ? '+' : ''}${scenA.metrics.asetTargetSec - scenA.metrics.rsetSec}s)`
          : `Not assessed (ASET ${scenA.metrics.asetTargetSec}s)`,
      b:
        scenB.metrics.rsetSec !== null
          ? `${scenB.metrics.rsetSec}s (Margin ${scenB.metrics.asetTargetSec - scenB.metrics.rsetSec >= 0 ? '+' : ''}${scenB.metrics.asetTargetSec - scenB.metrics.rsetSec}s)`
          : `Not assessed (ASET ${scenB.metrics.asetTargetSec}s)`,
      absDelta: rsetAbs !== null ? `${rsetAbs > 0 ? '+' : ''}${rsetAbs}s` : 'N/A',
      pctDelta: rsetPct !== null ? `${rsetPct > 0 ? '+' : ''}${rsetPct}%` : 'Undefined',
      improved: rsetAbs !== null && rsetAbs !== 0 ? rsetAbs < 0 : null,
    },
    {
      label: 'Exit Throughput',
      a: `${tpA} ppl/min`,
      b: `${tpB} ppl/min`,
      absDelta: `${tpAbs > 0 ? '+' : ''}${tpAbs} ppl/min`,
      pctDelta: tpPct !== null ? `${tpPct > 0 ? '+' : ''}${tpPct}%` : 'Undefined (0 base)',
      improved: tpAbs !== 0 ? tpAbs > 0 : null,
    },
  ];

  return (
    <div className="h-full overflow-y-auto bg-[var(--bg-canvas)] p-6 xl:p-8">
      <div className="max-w-[1440px] mx-auto space-y-6">
        {/* Header & Branch Actions */}
        <header className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--border-hairline)] pb-5">
          <div className="space-y-1">
            <div className="text-[11px] font-mono uppercase tracking-[0.10em] text-[var(--accent-thermal)]">
              COUNTERFACTUAL SCENARIO MATRIX
            </div>
            <h1 className="text-2xl font-semibold tracking-[-0.03em] text-[var(--text-primary)]">
              Side-by-Side Scenario Comparison
            </h1>
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <label htmlFor="cmp-proj" className="text-xs font-mono text-[var(--text-muted)]">
                VENUE:
              </label>
              <select
                id="cmp-proj"
                value={project.id}
                onChange={(e) => setActiveProject(e.target.value)}
                className="h-8 px-2.5 rounded-[2px] well-concrete text-xs font-medium text-[var(--text-primary)]"
              >
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.scenarios.length} Scenarios)
                  </option>
                ))}
              </select>
              <ComplianceBadge
                variant={hasMismatch ? 'WARN' : 'PASS'}
                label={hasMismatch ? 'UNMATCHED INPUTS' : 'MATCHED PAIR'}
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button intent="ghost" className="h-9 px-3.5" onClick={handleDuplicate}>
              <Copy className="w-3.5 h-3.5 text-[var(--accent-thermal)]" />
              <span>Duplicate as New Scenario</span>
            </Button>
            <Button intent="ghost" className="h-9 px-3.5" onClick={handleOpenDossier}>
              <FileBarChart2 className="w-3.5 h-3.5 text-[var(--los-c)]" />
              <span>Preview Audit Dossier →</span>
            </Button>
            <Button intent="primary" className="h-9 px-4" onClick={handleExportDossier}>
              <Download className="w-3.5 h-3.5" />
              <span>Export Comparison Brief PNG</span>
            </Button>
          </div>
        </header>

        {statusMsg && (
          <div className="px-3.5 py-2 rounded-[4px] border border-[var(--status-pass)]/40 bg-[var(--status-pass-bg)]/50 text-xs font-mono text-[var(--status-pass)]">
            {statusMsg}
          </div>
        )}

        {exportError && (
          <div role="alert" className="px-3.5 py-2.5 rounded-[4px] border border-[var(--status-fail)]/50 bg-[var(--status-fail-bg)] text-xs text-[var(--status-fail)] flex items-center justify-between gap-2">
            <span>{exportError}</span>
            <Button intent="danger" onClick={handleExportDossier}>Retry Export</Button>
          </div>
        )}

        {scenarios.length < 2 && (
          <div className="px-4 py-3 rounded-[4px] border border-[#D99B26]/55 bg-[#D99B26]/12 flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-primary)]">
            <span>
              <strong>No comparable second run yet:</strong> Only 1 scenario exists for this venue. Duplicate Baseline to test a variant side by side.
            </span>
            <Button intent="ghost" onClick={handleDuplicate}>Duplicate Scenario</Button>
          </div>
        )}

        {hasMismatch && (
          <div className="px-4 py-3 rounded-[4px] border border-[#D99B26]/55 bg-[#D99B26]/12 flex items-start gap-2.5 text-xs text-[var(--text-primary)]">
            <AlertTriangle className="w-4 h-4 text-[#D99B26] shrink-0 mt-0.5" />
            <div>
              <span className="font-semibold">Unmatched inputs detected — exploratory comparison only:</span>{' '}
              <span>{mismatches.join(' · ')}. Matched safety comparisons require identical seed, geometry, scale, demand, and solver kernel.</span>
            </div>
          </div>
        )}

        {/* Dual Scenario Selectors */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="rounded-[4px] panel-concrete p-4 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="text-[10px] font-mono uppercase tracking-[0.10em] text-[var(--los-a-b)]">
                SCENARIO A (DOTTED SLATE · BASELINE REFERENCE)
              </div>
              {scenA && (
                <span
                  className={`px-1.5 py-0.5 rounded-[2px] text-[9.5px] font-mono uppercase ${
                    scenA.isSampleBenchmark
                      ? 'well-concrete text-[var(--text-muted)]'
                      : 'bg-[var(--status-pass-bg)] text-[var(--status-pass)]'
                  }`}
                >
                  {scenA.isSampleBenchmark ? 'Sample Benchmark Run' : 'Live Twin Run'}
                </span>
              )}
            </div>
            <select
              aria-label="Scenario A Baseline"
              value={scenA?.id}
              onChange={(e) => {
                setScenAId(e.target.value);
                if (scenB) setComparePair(e.target.value, scenB.id);
              }}
              className="w-full h-9 px-3 rounded-[2px] well-concrete text-xs font-medium text-[var(--text-primary)]"
            >
              {scenarios.map((sc) => (
                <option key={sc.id} value={sc.id}>
                  {formatScenarioDropdownLabel(sc)}
                </option>
              ))}
            </select>
            <div className="flex items-center gap-2 pt-1">
              <MiniScenarioSchematic presetId={project.presetId} />
              {scenA?.snapshotDataUrl ? (
                <img
                  src={scenA.snapshotDataUrl}
                  alt={`3D snapshot of ${scenA.name}`}
                  className="h-16 flex-1 object-cover rounded-[2px] border border-[var(--border-hairline)]"
                />
              ) : (
                <div className="h-16 flex-1 rounded-[2px] well-concrete flex items-center justify-center px-2 text-[10px] font-mono text-[var(--text-muted)] text-center">
                  Use Snapshot in 3D Twin to attach viewport plate
                </div>
              )}
            </div>
          </div>

          <div className="rounded-[4px] panel-concrete p-4 space-y-2 border-[var(--accent-thermal)]/45">
            <div className="flex items-center justify-between gap-2">
              <div className="text-[10px] font-mono uppercase tracking-[0.10em] text-[var(--accent-thermal)]">
                SCENARIO B (SOLID THERMAL · INTERVENTION / CONTINGENCY)
              </div>
              {scenB && (
                <span
                  className={`px-1.5 py-0.5 rounded-[2px] text-[9.5px] font-mono uppercase ${
                    scenB.isSampleBenchmark
                      ? 'well-concrete text-[var(--text-muted)]'
                      : 'bg-[var(--status-pass-bg)] text-[var(--status-pass)]'
                  }`}
                >
                  {scenB.isSampleBenchmark ? 'Sample Benchmark Run' : 'Live Twin Run'}
                </span>
              )}
            </div>
            <select
              aria-label="Scenario B Mitigated"
              value={scenB?.id}
              onChange={(e) => {
                setScenBId(e.target.value);
                if (scenA) setComparePair(scenA.id, e.target.value);
              }}
              className="w-full h-9 px-3 rounded-[2px] well-concrete text-xs font-medium text-[var(--text-primary)]"
            >
              {scenarios.map((sc) => (
                <option key={sc.id} value={sc.id}>
                  {formatScenarioDropdownLabel(sc)}
                </option>
              ))}
            </select>
            <div className="flex items-center gap-2 pt-1">
              <MiniScenarioSchematic presetId={project.presetId} />
              {scenB?.snapshotDataUrl ? (
                <img
                  src={scenB.snapshotDataUrl}
                  alt={`3D snapshot of ${scenB.name}`}
                  className="h-16 flex-1 object-cover rounded-[2px] border border-[var(--border-hairline)]"
                />
              ) : (
                <div className="h-16 flex-1 rounded-[2px] well-concrete flex items-center justify-center px-2 text-[10px] font-mono text-[var(--text-muted)] text-center">
                  Use Snapshot in 3D Twin to attach viewport plate
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Synchronized KPI Delta Matrix with Explicit Direction */}
        <section className="rounded-[4px] panel-concrete overflow-x-auto">
          <table className="w-full min-w-[760px] text-left border-collapse">
            <thead>
              <tr className="border-b border-[var(--border-hairline)] bg-[var(--bg-surface-subtle)] text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-secondary)]">
                <th className="px-5 py-3">Engineering Metric</th>
                <th className="px-5 py-3">Baseline (A): {scenA?.name ?? '—'}</th>
                <th className="px-5 py-3">Variant (B): {scenB?.name ?? '—'}</th>
                <th className="px-5 py-3 text-right">Absolute Δ</th>
                <th className="px-5 py-3 text-right">Relative % Δ</th>
                <th className="px-5 py-3 text-right">Direction</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-hairline)] text-xs font-mono tabular-nums">
              {kpiRows.map((r) => (
                <tr key={r.label}>
                  <td className="px-5 py-3.5 font-sans font-medium text-[var(--text-primary)]">
                    {r.label}
                  </td>
                  <td className="px-5 py-3.5 text-[var(--text-secondary)]">{r.a}</td>
                  <td className="px-5 py-3.5 font-semibold text-[var(--text-primary)]">{r.b}</td>
                  <td
                    className={`px-5 py-3.5 text-right font-semibold ${
                      r.improved === true
                        ? 'text-[var(--status-pass)]'
                        : r.improved === false
                        ? 'text-[var(--status-fail)]'
                        : 'text-[var(--text-muted)]'
                    }`}
                  >
                    {r.absDelta}
                  </td>
                  <td
                    className={`px-5 py-3.5 text-right ${
                      r.improved === true
                        ? 'text-[var(--status-pass)]'
                        : r.improved === false
                        ? 'text-[var(--status-fail)]'
                        : 'text-[var(--text-muted)]'
                    }`}
                  >
                    {r.pctDelta}
                  </td>
                  <td
                    className={`px-5 py-3.5 text-right font-sans font-semibold ${
                      r.improved === true
                        ? 'text-[var(--status-pass)]'
                        : r.improved === false
                        ? 'text-[var(--status-fail)]'
                        : 'text-[var(--text-secondary)]'
                    }`}
                  >
                    {r.improved === true
                      ? '↓ Improved'
                      : r.improved === false
                      ? '↑ Worsened'
                      : '— Unchanged'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        {/* Overlaid Dual-Curve Density Chart + Textual Chart Summary (§5) */}
        <section className="rounded-[4px] panel-concrete p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold uppercase tracking-[0.06em] text-[var(--text-secondary)]">
              Overlaid Peak Density Trajectory (ppl/m²) ·{' '}
              <span className="font-mono">{hasMismatch ? 'UNMATCHED INPUTS' : `MATCHED SEED #${scenA?.seed}`}</span>
            </span>
            <div className="flex flex-wrap items-center gap-4 text-[11px] font-mono">
              <span className="flex items-center gap-1.5 text-[var(--los-a-b)]">
                <span className="w-4 border-t-2 border-dashed border-[#64748B]" />
                Baseline: {scenA?.name}
              </span>
              <span className="flex items-center gap-1.5 text-[var(--accent-thermal)] font-semibold">
                <span className="w-4 h-0.5 bg-[var(--accent-thermal)]" />
                Variant: {scenB?.name}
              </span>
            </div>
          </div>

          <div className="rounded-[2px] well-concrete p-3">
            <svg
              viewBox={`0 0 ${W} ${H}`}
              className="w-full h-[220px] block overflow-visible"
              role="img"
              aria-label="Comparison Peak Density SVG Trajectory"
            >
              <line
                x1={12}
                y1={crushY}
                x2={W - 12}
                y2={crushY}
                stroke="#E8452A"
                strokeWidth={1.2}
                strokeDasharray="4 4"
              />
              <text x={14} y={crushY - 5} fill="#E8452A" fontSize="9.5" fontFamily="monospace">
                5.0 ppl/m² CRITICAL CRUSH-ALERT THRESHOLD
              </text>

              <polyline
                fill="none"
                stroke="#64748B"
                strokeWidth={2}
                strokeDasharray="3 3"
                points={buildPoly(seriesA)}
              />
              <polyline
                fill="none"
                stroke="#E85D2A"
                strokeWidth={2.6}
                strokeLinecap="round"
                strokeLinejoin="round"
                points={buildPoly(seriesB)}
              />
            </svg>
          </div>

          <p className="text-xs text-[var(--text-secondary)]">
            <strong>Trajectory Summary:</strong> Baseline ({scenA?.name}) peaked at{' '}
            <span className="font-mono">{scenA?.metrics.peakDensity.toFixed(2)} ppl/m²</span>; Variant ({scenB?.name}) peaked at{' '}
            <span className="font-mono">{scenB?.metrics.peakDensity.toFixed(2)} ppl/m²</span>{' '}
            ({denAbs !== null ? (denAbs < 0 ? 'lower' : denAbs > 0 ? 'higher' : 'equal') : 'unavailable'} relative to Baseline).
          </p>
        </section>
      </div>
    </div>
  );
}
