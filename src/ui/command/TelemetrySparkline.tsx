import { useSimStore } from '../../store/useSimStore';

/**
 * 60-Second Dual-Trace Telemetry Sparkline (SVG 112px):
 * - Primary stroke: Peak Density (ppl/m²) vs 5.0 ppl/m² dashed CRUSH threshold
 * - Secondary stroke: Exit Throughput (ppl/min)
 * - Ghost baseline curve after Tier 2/3 intervention + vertical milestone flags
 */
export function TelemetrySparkline() {
  const telemetryHistory = useSimStore((s) => s.telemetryHistory);
  const baselineGhostHistory = useSimStore((s) => s.baselineGhostHistory);
  const interventionMarkers = useSimStore((s) => s.interventionMarkers);
  const telemetry = useSimStore((s) => s.telemetry);

  const W = 256;
  const H = 112;
  const padT = 14;
  const padB = 12;
  const plotH = H - padT - padB;

  const latestTime =
    telemetryHistory.length > 0
      ? telemetryHistory[telemetryHistory.length - 1].simTime
      : telemetry.elapsedSec;
  const minTime = Math.max(0, latestTime - 60);
  const spanTime = Math.max(10, latestTime - minTime);

  const maxDensity = Math.max(
    6.5,
    ...telemetryHistory.map((p) => p.peakDensity),
    ...(baselineGhostHistory?.map((p) => p.peakDensity) ?? [])
  );
  const maxThroughput = Math.max(
    600,
    ...telemetryHistory.map((p) => p.throughputPpm)
  );

  const toX = (simT: number) => Math.max(0, Math.min(W, ((simT - minTime) / spanTime) * W));
  const toDenY = (d: number) => padT + plotH - Math.min(1, d / maxDensity) * plotH;
  const toTpY = (tp: number) => padT + plotH - Math.min(1, tp / maxThroughput) * (plotH * 0.85);

  const densityPoints = telemetryHistory
    .map((p) => `${toX(p.simTime).toFixed(1)},${toDenY(p.peakDensity).toFixed(1)}`)
    .join(' ');

  const throughputPoints = telemetryHistory
    .map((p) => `${toX(p.simTime).toFixed(1)},${toTpY(p.throughputPpm).toFixed(1)}`)
    .join(' ');

  const ghostPoints =
    baselineGhostHistory && baselineGhostHistory.length > 1
      ? baselineGhostHistory
          .filter((p) => p.simTime >= minTime - 2)
          .map((p) => `${toX(p.simTime).toFixed(1)},${toDenY(p.peakDensity).toFixed(1)}`)
          .join(' ')
      : '';

  const crushY = toDenY(5.0);
  const primaryColor =
    telemetry.peakDensity >= 5.0
      ? '#E85D2A'
      : telemetry.peakDensity >= 2.5
      ? '#D99B26'
      : '#4E9A86';

  return (
    <section
      className="px-4 pt-3.5 pb-3 space-y-2 shrink-0"
      aria-label="60-Second Dual-Trace Telemetry"
    >
      <div className="flex items-center justify-between gap-2 text-[10px] font-mono uppercase tracking-[0.06em]">
        <span className="text-[var(--text-muted)] shrink-0">60S TELEMETRY</span>
        <div className="flex items-center gap-2 tabular-nums shrink-0">
          <span className="text-[var(--text-primary)]">{telemetry.peakDensity.toFixed(1)} ppl/m²</span>
          <span className="text-[#94A3B8]">{telemetry.throughputPerMin}/m</span>
        </div>
      </div>

      <div className="rounded well-concrete p-1.5 relative overflow-hidden">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="w-full h-[112px] block overflow-visible"
          role="img"
          aria-label="Peak density and exit throughput dual-trace graph"
        >
          {/* 5.0 ppl/m² LOS F Crush Reference Line */}
          <line
            x1={0}
            y1={crushY}
            x2={W}
            y2={crushY}
            stroke="#E8452A"
            strokeWidth={1}
            strokeDasharray="3 3"
            opacity={0.78}
          />
          <text
            x={3}
            y={Math.max(9, crushY - 3)}
            fill="#E8452A"
            fontSize="7.5"
            fontFamily="monospace"
            opacity={0.9}
          >
            5.0 ppl/m² CRUSH (LOS F)
          </text>

          {/* Intervention Vertical Hairline Flags */}
          {interventionMarkers
            .filter((m) => m.simTime >= minTime && m.simTime <= latestTime + 0.5)
            .map((m, idx) => {
              const mx = toX(m.simTime);
              const flagCol =
                m.severity === 'critical'
                  ? '#E85D2A'
                  : m.severity === 'warning'
                  ? '#D99B26'
                  : '#4E9A86';
              return (
                <g key={`${m.simTime}-${idx}`}>
                  <line
                    x1={mx}
                    y1={padT - 2}
                    x2={mx}
                    y2={H - padB}
                    stroke={flagCol}
                    strokeWidth={1}
                    strokeDasharray="2 2"
                    opacity={0.85}
                  />
                  <text
                    x={Math.min(W - 44, Math.max(2, mx + 2))}
                    y={9}
                    fill={flagCol}
                    fontSize="7.5"
                    fontFamily="monospace"
                    fontWeight="600"
                  >
                    {m.label}
                  </text>
                </g>
              );
            })}

          {/* Faint Dotted Baseline Ghost Trace Post-Intervention */}
          {ghostPoints && (
            <polyline
              fill="none"
              stroke="#94A3B8"
              strokeWidth={1.25}
              strokeDasharray="2 3"
              opacity={0.55}
              points={ghostPoints}
            />
          )}

          {/* Secondary Trace: Throughput (ppl/min) */}
          {throughputPoints && (
            <polyline
              fill="none"
              stroke="#94A3B8"
              strokeWidth={1.2}
              strokeLinejoin="round"
              strokeLinecap="round"
              opacity={0.62}
              points={throughputPoints}
            />
          )}

          {/* Primary Trace: Peak Density (ppl/m²) */}
          {densityPoints && (
            <polyline
              fill="none"
              stroke={primaryColor}
              strokeWidth={2}
              strokeLinejoin="round"
              strokeLinecap="round"
              points={densityPoints}
            />
          )}
        </svg>
      </div>
    </section>
  );
}
