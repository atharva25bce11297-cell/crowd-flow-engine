import { ArrowRight } from 'lucide-react';
import { useSimStore } from '../../store/useSimStore';

/**
 * Calm scientific provenance strip positioned just above the landing footer.
 * Cites FZ Jülich IAS-7, Fruin LOS A–F, and RSET/ASET clearance margins without crowding the hero.
 */
export function StandardsStrip() {
  const setPage = useSimStore((s) => s.setPage);

  return (
    <section
      aria-label="Scientific provenance and verification standards"
      className="w-full border-t border-[#DFDCD3] bg-[#F7F6F2]"
    >
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 xl:px-12 py-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-[#52504A]">
          <span className="text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[#141413]">
            SCIENTIFIC PROVENANCE
          </span>
          <span>
            <strong className="font-mono text-[#141413]">FZ Jülich IAS-7</strong> · 525,085 empirical
            trajectories
          </span>
          <span>
            <strong className="font-mono text-[#141413]">Fruin LOS A–F</strong> · Pedestrian density
            &amp; crush thresholds
          </span>
          <span>
            <strong className="font-mono text-[#141413]">RSET / ASET</strong> · Deterministic egress
            clearance margin
          </span>
        </div>

        <button
          type="button"
          onClick={() => setPage('VALIDATION')}
          className="text-xs font-semibold text-[#1E293B] hover:text-[#2E6F5E] inline-flex items-center gap-1 transition-colors"
        >
          <span>Inspect Validation Lab</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </div>
    </section>
  );
}
