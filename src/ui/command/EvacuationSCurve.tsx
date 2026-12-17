import { useSimStore } from '../../store/useSimStore';
import { InfoTooltip } from '../shared/InfoTooltip';

const ASET_PRESETS = [60, 90, 120, 180] as const;

/**
 * Live RSET vs. ASET Evacuation Clearance S-Curve:
 * Plots % Evacuated (0-100%) vs. elapsed simulation time against the adjustable ASET threshold.
 */
export function EvacuationSCurve() {
  const simulationMode = useSimStore((s) => s.telemetry.simulationMode);
  const initialAreaCrowd = useSimStore((s) => s.telemetry.initialAreaCrowd);
  const elapsedSec = useSimStore((s) => s.telemetry.elapsedSec);
  const exitedCount = useSimStore((s) => s.telemetry.exitedCount);
  const asetTargetSec = useSimStore((s) => s.asetTargetSec);
  const setAsetTargetSec = useSimStore((s) => s.setAsetTargetSec);
  const evacuationCurve = useSimStore((s) => s.evacuationCurve);
  const rsetSec = useSimStore((s) => s.rsetSec);

  if (simulationMode !== 'ZONE_EXIT_ONLY' || initialAreaCrowd <= 0) {
    return null;
  }

  const latestPct =
    evacuationCurve.length > 0
      ? evacuationCurve[evacuationCurve.length - 1].pctCleared
      : Math.min(100, (exitedCount / Math.max(1, initialAreaCrowd)) * 100);

  const passed = rsetSec !== null && rsetSec <= asetTargetSec;
  const failed =
    (rsetSec !== null && rsetSec > asetTargetSec) ||
    (rsetSec === null && elapsedSec > asetTargetSec);

  const statusText = passed
    ? `RSET ${Math.round(rsetSec!)}s < ASET ${asetTargetSec}s · PASS (+${Math.round(
        asetTargetSec - rsetSec!
      )}s MARGIN)`
    : failed
    ? `EXCEEDS ASET (${asetTargetSec}s) · FAIL — DEPLOY BYPASS`
    : `CLEARING · ${Math.round(latestPct)}% · ASET MARGIN ${Math.max(
        0,
        Math.round(asetTargetSec - elapsedSec)
      )}s`;

  const statusClass = passed
    ? 'text-[var(--thermal-safe)]'
    : failed
    ? 'text-[#E85D2A]'
    : 'text-[#D99B26]';

  const W = 256;
  const H = 96;
  const padT = 10;
  const padB = 12;
  const plotH = H - padT - padB;
  const maxTime = Math.max(asetTargetSec * 1.15, elapsedSec + 5, 30);

  const toX = (t: number) => Math.max(0, Math.min(W, (t / maxTime) * W));
  const toY = (pct: number) => padT + plotH - (Math.max(0, Math.min(100, pct)) / 100) * plotH;

  const asetX = toX(asetTargetSec);
  const pts = [
    ...(evacuationCurve.length === 0 || evacuationCurve[0].simTime > 0 ? [{ simTime: 0, pctCleared: 0 }] : []),
    ...evacuationCurve,
  ]
    .map((p) => `${toX(p.simTime).toFixed(1)},${toY(p.pctCleared).toFixed(1)}`)
    .join(' ');

  return (
    <section
      className="px-4 py-3 space-y-2 shrink-0"
      aria-label="RSET vs ASET Evacuation S-Curve"
    >
      <div className="flex items-center justify-between gap-2 text-[10px] font-mono uppercase tracking-[0.08em]">
        <span className="text-[var(--text-muted)] flex items-center gap-1">
          <span>EVACUATION S-CURVE</span>
          <InfoTooltip
            label="Explain RSET vs ASET"
            text="RSET (Required Safe Egress Time) is the simulated clearance time for all occupants; ASET (Available Safe Egress Time) is the safety deadline before tenability degrades."
          />
        </span>
        <div className="flex items-center gap-0.5 well-concrete p-0.5 rounded">
          {ASET_PRESETS.map((sec) => (
            <button
              key={sec}
              type="button"
              onClick={() => setAsetTargetSec(sec)}
              className={`px-1.5 py-0.5 rounded-[2px] text-[9.5px] font-mono tabular-nums transition ${
                asetTargetSec === sec
                  ? 'bg-[var(--action-primary)] text-[var(--action-primary-text)] font-semibold'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              {sec}s
            </button>
          ))}
        </div>
      </div>

      <div className={`text-[10px] font-mono font-semibold tracking-[0.04em] tabular-nums ${statusClass}`}>
        {statusText}
      </div>

      <div className="rounded well-concrete p-1.5">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="w-full h-[96px] block overflow-visible"
          role="img"
          aria-label="Evacuation percentage cleared versus ASET threshold curve"
        >
          {/* 100% cleared horizontal guide */}
          <line
            x1={0}
            y1={toY(100)}
            x2={W}
            y2={toY(100)}
            stroke="#94A3B8"
            strokeWidth={0.75}
            strokeDasharray="2 3"
            opacity={0.35}
          />

          {/* ASET vertical dashed thermal line */}
          <line
            x1={asetX}
            y1={4}
            x2={asetX}
            y2={H - padB}
            stroke="#E85D2A"
            strokeWidth={1.25}
            strokeDasharray="3 3"
            opacity={0.9}
          />
          <text
            x={Math.min(W - 58, Math.max(4, asetX + 3))}
            y={9}
            fill="#E85D2A"
            fontSize="7.5"
            fontFamily="monospace"
            fontWeight="600"
          >
            ASET ({asetTargetSec}s)
          </text>

          {/* S-Curve Trace */}
          {pts && (
            <polyline
              fill="none"
              stroke={failed ? '#E85D2A' : '#4E9A86'}
              strokeWidth={2}
              strokeLinejoin="round"
              strokeLinecap="round"
              points={pts}
            />
          )}
        </svg>
      </div>
    </section>
  );
}
