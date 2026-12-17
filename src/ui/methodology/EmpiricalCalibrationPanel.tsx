import { Activity, Database } from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  ENGINEERING_DISCLAIMER,
  FZ_JUELICH_ATTRIBUTION,
  VALIDATION_BENCHMARK_LABEL,
} from '../../constants/legal';
import { fetchCalibrationSummary } from '../../services/api';
import { useSimStore } from '../../store/useSimStore';
import { handleSheenMove } from '../sheen';

interface FundamentalBin {
  density_center: number;
  mean_speed_m_s: number;
  std_speed_m_s: number;
  samples: number;
}

interface ScenarioStats {
  raw_samples: number;
  used_samples: number;
  median_speed_m_s: number;
  p95_speed_m_s: number;
  group_neighbor_links: number;
}

interface CalibrationPayload {
  feature_dim: number;
  free_speed: {
    mean_m_s: number;
    std_m_s: number;
    p10_m_s: number;
    p90_m_s: number;
    sample_count?: number;
    source?: string;
  };
  fundamental_diagram: FundamentalBin[];
  scenarios?: Record<string, ScenarioStats>;
  total_samples: number;
}

const SCENARIO_LABELS: Record<string, string> = {
  narrow_door_evac: 'Narrow Bottleneck (Evac)',
  narrow_door_obstacle_evac: 'Obstructed Door (Evac)',
  narrow_door_obstacle_normal: 'Obstructed Door (Normal)',
  bidirectional_groups: 'Bidirectional Groups',
};

/**
 * Fetches /models/crowd_calibration.json and renders empirical Forschungszentrum
 * Jülich crowd speed/density benchmarks inside the /methodology dossier.
 */
export function EmpiricalCalibrationPanel() {
  const meanDensity = useSimStore((s) => s.telemetry.meanDensity);
  const meanSpeedMps = useSimStore((s) => s.telemetry.meanSpeedMps);
  const activePeople = useSimStore((s) => s.telemetry.activePeople);
  const realism = useSimStore((s) => s.telemetry.realism);
  const [data, setData] = useState<CalibrationPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selectedBinIdx, setSelectedBinIdx] = useState<number | null>(null);

  useEffect(() => {
    let active = true;
    fetchCalibrationSummary()
      .then((payload) => {
        if (!active) return;
        if (!payload) {
          setError('Connect Pro API backend to inspect private empirical calibration summary.');
          return;
        }
        const typed = payload as CalibrationPayload;
        setData(typed);
        setSelectedBinIdx(typed.fundamental_diagram.length > 0 ? 0 : null);
      })
      .catch(() => {
        if (!active) return;
        setError('Empirical calibration summary unavailable');
      });
    return () => {
      active = false;
    };
  }, []);

  const bins = data?.fundamental_diagram ?? [];
  const maxSpeed = Math.max(
    1.5,
    data?.free_speed.p90_m_s ?? 1.5,
    ...bins.map((b) => b.mean_speed_m_s + b.std_speed_m_s)
  );
  const activeBin =
    selectedBinIdx !== null && bins[selectedBinIdx] ? bins[selectedBinIdx] : null;

  // Match live simulation density to the closest Jülich Fundamental Diagram bin
  let matchedBinIdx = -1;
  if (bins.length > 0 && activePeople > 0) {
    let bestDiff = Infinity;
    for (let i = 0; i < bins.length; i++) {
      const diff = Math.abs(bins[i].density_center - meanDensity);
      if (diff < bestDiff) {
        bestDiff = diff;
        matchedBinIdx = i;
      }
    }
  }
  const liveSpeedPct = Math.max(4, Math.min(98, (meanSpeedMps / maxSpeed) * 100));

  return (
    <section
      onMouseMove={handleSheenMove}
      className="sheen-card rounded-xl panel-concrete p-6 space-y-5"
      aria-label="Empirical Calibration Panel"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-hairline)] pb-3">
        <div className="flex items-center gap-2">
          <Activity className="w-4 h-4 text-[#E85D2A]" />
          <h2 className="text-xs font-mono uppercase tracking-[0.08em] text-[var(--text-primary)]">
            Panel 2B · Forschungszentrum Jülich Empirical Calibration ({VALIDATION_BENCHMARK_LABEL})
          </h2>
        </div>
        <span className="text-[11px] font-mono text-[var(--text-muted)] flex items-center gap-1.5">
          <Database className="w-3.5 h-3.5 text-[#E85D2A]" />
          <span>/api/calibration/summary</span>
        </span>
      </div>

      {error && (
        <div className="p-3 rounded well-concrete text-xs font-mono text-[var(--thermal-crush)]">
          {error}
        </div>
      )}

      {!data && !error && (
        <div className="p-4 rounded well-concrete text-xs font-mono text-[var(--text-muted)]">
          Loading empirical Jülich trajectory statistics...
        </div>
      )}

      {data && (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="p-3 rounded well-concrete font-mono">
              <div className="text-[10px] uppercase text-[var(--text-muted)]">
                Empirical States
              </div>
              <div className="text-base font-semibold text-[var(--text-primary)] mt-0.5 tabular-nums">
                {data.total_samples.toLocaleString()}
              </div>
            </div>
            <div className="p-3 rounded well-concrete font-mono">
              <div className="text-[10px] uppercase text-[var(--text-muted)]">
                Unimpeded Free Speed
              </div>
              <div className="text-base font-semibold text-[var(--thermal-safe)] mt-0.5 tabular-nums">
                {data.free_speed.mean_m_s.toFixed(2)} m/s
              </div>
            </div>
            <div className="p-3 rounded well-concrete font-mono">
              <div className="text-[10px] uppercase text-[var(--text-muted)]">
                P10–P90 Speed Band
              </div>
              <div className="text-base font-semibold text-[var(--text-primary)] mt-0.5 tabular-nums">
                {data.free_speed.p10_m_s.toFixed(2)} – {data.free_speed.p90_m_s.toFixed(2)} m/s
              </div>
            </div>
            <div className="p-3 rounded well-concrete font-mono">
              <div className="text-[10px] uppercase text-[var(--text-muted)]">
                Input Feature Tensor
              </div>
              <div className="text-base font-semibold text-[#E85D2A] mt-0.5 tabular-nums">
                {data.feature_dim}-D SoA
              </div>
            </div>
          </div>

          {realism && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div className="p-3 rounded well-concrete font-mono">
                <div className="text-[10px] uppercase text-[var(--text-muted)]">
                  Jitter Index (ρ &gt; 2.5)
                </div>
                <div className="text-base font-semibold text-[var(--text-primary)] mt-0.5 tabular-nums">
                  {realism.jitterIndexRadPerSec.toFixed(2)} rad/s
                </div>
              </div>
              <div className="p-3 rounded well-concrete font-mono">
                <div className="text-[10px] uppercase text-[var(--text-muted)]">
                  Counter-Flow Lane Order
                </div>
                <div className="text-base font-semibold text-[var(--text-primary)] mt-0.5 tabular-nums">
                  {(realism.counterflowLaneOrder * 100).toFixed(0)}%
                </div>
              </div>
              <div className="p-3 rounded well-concrete font-mono">
                <div className="text-[10px] uppercase text-[var(--text-muted)]">
                  Verified Intervention Δ
                </div>
                <div className="text-base font-semibold text-[var(--text-primary)] mt-0.5 tabular-nums">
                  {realism.verifiedDeltaPct !== null
                    ? `${realism.verifiedDeltaPct >= 0 ? '-' : '+'}${Math.abs(realism.verifiedDeltaPct).toFixed(1)}% (${realism.interventionMode})`
                    : 'Baseline (None)'}
                </div>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-5 gap-5">
            {/* Fundamental Diagram SVG Chart (P10-P90 band + 1.42 m/s ref + Live Sample Marker) + Bins */}
            <div className="lg:col-span-3 p-4 rounded well-concrete space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono">
                <span className="uppercase tracking-wider text-[var(--text-muted)]">
                  Fundamental Diagram · Speed vs. Local Density (P10–P90 Band)
                </span>
                <span
                  className={`px-2 py-0.5 rounded-[2px] border text-[10px] font-semibold tabular-nums flex items-center gap-1.5 ${
                    activePeople > 0
                      ? 'border-[var(--accent-thermal)]/55 bg-[var(--accent-thermal)]/12 text-[var(--accent-thermal)]'
                      : 'border-[var(--border-hairline)] well-concrete text-[var(--text-muted)]'
                  }`}
                >
                  <span
                    className={`inline-block w-1.5 h-1.5 rounded-full ${
                      activePeople > 0 ? 'bg-[var(--accent-thermal)] animate-pulse' : 'bg-[var(--text-muted)]'
                    }`}
                    aria-hidden="true"
                  />
                  {activePeople > 0
                    ? `LIVE SAMPLE: ${meanDensity.toFixed(1)} ppl/m² · ${meanSpeedMps.toFixed(2)} m/s`
                    : 'LIVE SAMPLE: Unavailable (run 3D Twin)'}
                </span>
              </div>

              {/* Empirical Curve SVG with P10-P90 Band & 1.42 m/s Reference Line */}
              {bins.length > 1 && (() => {
                const W = 520;
                const H = 156;
                const padL = 34;
                const padR = 14;
                const padT = 14;
                const padB = 22;
                const pw = W - padL - padR;
                const ph = H - padT - padB;
                const maxD = Math.max(6.0, ...bins.map((b) => b.density_center));
                const maxV = Math.max(1.8, maxSpeed);
                const toX = (d: number) => padL + Math.min(1, Math.max(0, d / maxD)) * pw;
                const toY = (v: number) => padT + ph - Math.min(1, Math.max(0, v / maxV)) * ph;

                const upper = bins.map((b) => `${toX(b.density_center).toFixed(1)},${toY(b.mean_speed_m_s + b.std_speed_m_s * 1.28).toFixed(1)}`);
                const lower = [...bins].reverse().map((b) => `${toX(b.density_center).toFixed(1)},${toY(Math.max(0, b.mean_speed_m_s - b.std_speed_m_s * 1.28)).toFixed(1)}`);
                const meanPts = bins.map((b) => `${toX(b.density_center).toFixed(1)},${toY(b.mean_speed_m_s).toFixed(1)}`).join(' ');
                const refY = toY(1.42);

                return (
                  <svg
                    viewBox={`0 0 ${W} ${H}`}
                    className="w-full h-[156px] rounded-[2px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] block overflow-visible"
                    role="img"
                    aria-label="Empirical Speed vs Density Fundamental Diagram with P10 to P90 band and 1.42 meters per second reference free speed"
                  >
                    <line
                      x1={padL}
                      y1={refY}
                      x2={W - padR}
                      y2={refY}
                      stroke="#0D9488"
                      strokeWidth={1}
                      strokeDasharray="4 3"
                    />
                    <text x={padL + 4} y={refY - 4} fill="#0D9488" fontSize="8.5" fontFamily="monospace">
                      1.42 m/s Ref Free Speed
                    </text>

                    <polygon
                      points={[...upper, ...lower].join(' ')}
                      fill="rgba(13, 148, 136, 0.16)"
                    />
                    <polyline
                      fill="none"
                      stroke="#0D9488"
                      strokeWidth={2}
                      points={meanPts}
                    />

                    {activePeople > 0 && (
                      <g>
                        <circle
                          cx={toX(meanDensity)}
                          cy={toY(meanSpeedMps)}
                          r={5}
                          fill="#E85D2A"
                          stroke="#FFFFFF"
                          strokeWidth={1.5}
                        />
                        <text
                          x={Math.min(W - 92, toX(meanDensity) + 8)}
                          y={Math.max(14, toY(meanSpeedMps) - 6)}
                          fill="#E85D2A"
                          fontSize="8.5"
                          fontFamily="monospace"
                          fontWeight="700"
                        >
                          Live ({meanDensity.toFixed(1)}, {meanSpeedMps.toFixed(2)})
                        </text>
                      </g>
                    )}

                    <text x={padL} y={H - 5} fill="#8C857B" fontSize="8.5" fontFamily="monospace">
                      0 ppl/m²
                    </text>
                    <text x={W - padR - 48} y={H - 5} fill="#8C857B" fontSize="8.5" fontFamily="monospace">
                      {maxD.toFixed(0)} ppl/m²
                    </text>
                  </svg>
                );
              })()}

              <div className="space-y-2">
                {bins.map((bin, idx) => {
                  const pct = Math.max(4, Math.min(100, (bin.mean_speed_m_s / maxSpeed) * 100));
                  const isCrush = bin.density_center >= 4.0;
                  const isSelected = selectedBinIdx === idx;
                  const isLiveMatch = matchedBinIdx === idx;
                  return (
                    <button
                      key={bin.density_center}
                      type="button"
                      onClick={() => setSelectedBinIdx(idx)}
                      onMouseEnter={() => setSelectedBinIdx(idx)}
                      className={`w-full text-left p-2 rounded border transition ${
                        isSelected
                          ? 'border-[#E85D2A]/70 bg-[var(--bg-panel-solid)]/80'
                          : 'border-transparent hover:border-[var(--border-hairline)]'
                      }`}
                    >
                      <div className="flex items-center justify-between text-[11px] font-mono mb-1 tabular-nums">
                        <span className="text-[var(--text-primary)] flex items-center gap-1.5">
                          <span>{bin.density_center.toFixed(2)} ppl/m²</span>
                          {isLiveMatch && (
                            <span className="text-[9.5px] px-1 rounded bg-[#E85D2A] text-[#F4F1EA]">
                              LIVE BIN
                            </span>
                          )}
                        </span>
                        <span className={isCrush ? 'text-[#E85D2A] font-semibold' : 'text-[var(--text-muted)]'}>
                          {bin.mean_speed_m_s.toFixed(3)} ± {bin.std_speed_m_s.toFixed(3)} m/s ·{' '}
                          {bin.samples.toLocaleString()} samples
                        </span>
                      </div>
                      <div className="relative h-2.5 w-full rounded-sm bg-[var(--bg-recessed-solid)] overflow-visible">
                        <div
                          className={`h-full rounded-sm transition-all ${
                            isCrush ? 'bg-[#E85D2A]' : 'bg-[var(--thermal-safe)]'
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                        {isLiveMatch && (
                          <span
                            title={`Live Simulation: ${meanDensity.toFixed(1)} ppl/m² @ ${meanSpeedMps.toFixed(2)} m/s`}
                            className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3.5 h-3.5 rounded-full bg-[#E85D2A] border-2 border-[#F4F1EA] shadow-[0_0_10px_#E85D2A] animate-pulse"
                            style={{ left: `${liveSpeedPct}%` }}
                          />
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>

              {activeBin && (
                <div className="pt-1 text-[11px] font-mono text-[var(--text-muted)] flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-hairline)]">
                  <span>
                    Selected bin:{' '}
                    <strong className="text-[var(--text-primary)]">
                      {activeBin.density_center.toFixed(2)} ppl/m²
                    </strong>
                  </span>
                  <span>
                    Empirical speed:{' '}
                    <strong className="text-[var(--thermal-safe)]">
                      {activeBin.mean_speed_m_s.toFixed(3)} m/s
                    </strong>{' '}
                    ({activeBin.samples.toLocaleString()} observations)
                  </span>
                </div>
              )}
            </div>

            {/* Experimental Scenarios Breakdown */}
            <div className="lg:col-span-2 p-4 rounded well-concrete space-y-2.5">
              <div className="text-[11px] font-mono uppercase tracking-wider text-[var(--text-muted)]">
                Training Scenario Corpus
              </div>
              <div className="space-y-2">
                {Object.entries(data.scenarios ?? {}).map(([key, sc]) => (
                  <div
                    key={key}
                    className="p-2.5 rounded border border-[var(--border-hairline)] bg-[var(--bg-panel-solid)]/55 font-mono text-[11px] space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[var(--text-primary)]">
                        {SCENARIO_LABELS[key] ?? key}
                      </span>
                      <span className="text-[10px] text-[var(--thermal-safe)] tabular-nums">
                        {sc.used_samples.toLocaleString()} used
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-[10px] text-[var(--text-muted)] tabular-nums">
                      <span>Median {sc.median_speed_m_s.toFixed(3)} m/s</span>
                      <span>P95 {sc.p95_speed_m_s.toFixed(2)} m/s</span>
                      {sc.group_neighbor_links > 0 && (
                        <span className="text-[#E85D2A]">
                          {sc.group_neighbor_links.toLocaleString()} group links
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </>
      )}

      <div className="pt-2 border-t border-[var(--border-hairline)] text-[10.5px] font-mono text-[var(--text-muted)] space-y-1 leading-relaxed">
        <div>
          {FZ_JUELICH_ATTRIBUTION.shortText} ({FZ_JUELICH_ATTRIBUTION.citation})
        </div>
        <div>{ENGINEERING_DISCLAIMER}</div>
      </div>
    </section>
  );
}
