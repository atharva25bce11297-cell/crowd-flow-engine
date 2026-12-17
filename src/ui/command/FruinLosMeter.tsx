import { useSimStore } from '../../store/useSimStore';
import { InfoTooltip } from '../shared/InfoTooltip';

interface LosBand {
  grade: 'A' | 'B' | 'C' | 'D' | 'E' | 'F';
  max: number;
  desc: string;
  activeBg: string;
  textCol: string;
}

const LOS_BANDS: LosBand[] = [
  { grade: 'A', max: 0.5, desc: 'LOS A · UNIMPEDED FREE FLOW', activeBg: '#4E9A86', textCol: '#4E9A86' },
  { grade: 'B', max: 1.0, desc: 'LOS B · FREE CIRCULATION', activeBg: '#4E9A86', textCol: '#4E9A86' },
  { grade: 'C', max: 1.5, desc: 'LOS C · STABLE CORRIDOR STREAM', activeBg: '#78828E', textCol: '#94A3B8' },
  { grade: 'D', max: 2.5, desc: 'LOS D · RESTRICTED WEAVING', activeBg: '#D99B26', textCol: '#D99B26' },
  { grade: 'E', max: 4.0, desc: 'LOS E · CONGESTED BOTTLENECK', activeBg: '#EA6C20', textCol: '#EA6C20' },
  { grade: 'F', max: Infinity, desc: 'LOS F · CRITICAL ARCH-LOCK REGIME', activeBg: '#E85D2A', textCol: '#E85D2A' },
];

export function resolveFruinGrade(density: number): LosBand {
  for (const band of LOS_BANDS) {
    if (density < band.max) return band;
  }
  return LOS_BANDS[LOS_BANDS.length - 1];
}

/**
 * 6-Segment Fruin Pedestrian Level-of-Service (LOS A–F) Engineering Meter.
 */
export function FruinLosMeter() {
  const peakDensity = useSimStore((s) => s.telemetry.peakDensity);
  const current = resolveFruinGrade(peakDensity);
  const activeIdx = LOS_BANDS.findIndex((b) => b.grade === current.grade);

  return (
    <section
      className="px-4 py-3 space-y-2 shrink-0"
      aria-label="Fruin Level of Service Meter"
    >
      <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-[0.08em]">
        <span className="text-[var(--text-muted)] flex items-center gap-1">
          <span>FRUIN LOS GRADE</span>
          <InfoTooltip
            label="Explain Fruin LOS A–F"
            text="Fruin Level of Service (A–F) classifies pedestrian crowd density: A (<0.5 ppl/m²) free flow, C (1.0–1.5) stable stream, E (2.5–4.0) bottleneck congestion, F (≥4.0 ppl/m²) critical crush/arch-lock regime."
          />
        </span>
        <span className="font-semibold tabular-nums" style={{ color: current.textCol }}>
          LOS {current.grade}
        </span>
      </div>

      <div className="grid grid-cols-6 gap-1" role="meter" aria-valuenow={activeIdx + 1} aria-valuemin={1} aria-valuemax={6}>
        {LOS_BANDS.map((band, idx) => {
          const isCurrent = band.grade === current.grade;
          const isFilled = idx <= activeIdx;
          return (
            <div
              key={band.grade}
              className={`h-6 rounded-[3px] border flex items-center justify-center text-[10.5px] font-mono font-semibold transition-colors ${
                isCurrent
                  ? 'text-[#F4F1EA] border-transparent shadow-sm'
                  : isFilled
                  ? 'border-[var(--border-hairline)] text-[var(--text-primary)]'
                  : 'well-concrete text-[var(--text-muted)] opacity-60'
              }`}
              style={
                isCurrent
                  ? { backgroundColor: band.activeBg }
                  : isFilled
                  ? { backgroundColor: `${band.activeBg}33` }
                  : undefined
              }
            >
              {band.grade}
            </div>
          );
        })}
      </div>

      <div className="text-[10px] font-mono tracking-[0.04em] truncate" style={{ color: current.textCol }}>
        {current.desc}
      </div>
    </section>
  );
}
