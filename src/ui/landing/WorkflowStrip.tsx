const ENGINEERING_SPECS = [
  {
    index: '01',
    tag: 'FZ JÜLICH 525,085 EMPIRICAL STATES',
    detail: 'Calibrated on empirical bottleneck & counterflow pedestrian trajectories.',
  },
  {
    index: '02',
    tag: 'FRUIN LOS A–F',
    detail: 'Strict architectural severity thresholds from free-flow to arch-lock.',
  },
  {
    index: '03',
    tag: 'SUB-MS ONNX WASM SIMD',
    detail: 'Client-side 50-feature Neural SFM steering residuals without server roundtrips.',
  },
  {
    index: '04',
    tag: 'ZERO-GC SOA PHYSICS',
    detail: 'Pre-allocated typed Float32Array solver sustaining locked 60 FPS instancing.',
  },
];

/**
 * Anchored Dieter Rams bottom specification credibility bar.
 */
export function WorkflowStrip() {
  return (
    <section
      aria-label="Engineering credibility specifications"
      className="w-full border-t border-[var(--border-hairline)] bg-[var(--bg-panel)]"
    >
      <div className="max-w-7xl mx-auto px-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[var(--border-hairline)]">
        {ENGINEERING_SPECS.map((spec) => (
          <div key={spec.index} className="py-3 md:px-5 first:md:pl-0 last:md:pr-0 space-y-1">
            <div className="flex items-center gap-2 font-mono tabular-nums">
              <span className="text-[10px] text-[#E85D2A] font-semibold">{spec.index}</span>
              <h2 className="text-[11px] font-semibold tracking-[0.06em] text-[var(--text-primary)] uppercase truncate">
                {spec.tag}
              </h2>
            </div>
            <p className="text-[11px] text-[var(--text-muted)] leading-snug">{spec.detail}</p>
          </div>
        ))}
      </div>
    </section>
  );
}
