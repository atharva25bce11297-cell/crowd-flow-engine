const COMPARISON_ROWS = [
  {
    dimension: 'Turnaround Time',
    legacy: '2–4 weeks external consulting turnaround',
    crowdflow: '2-minute browser import & real-time solver',
  },
  {
    dimension: 'Cost per Venue Audit',
    legacy: '$15,000+ per standalone compliance study',
    crowdflow: 'Unlimited counterfactual scenario branching',
  },
  {
    dimension: 'CAD Preparation',
    legacy: 'Fragile manual DXF healing & layer cleanup',
    crowdflow: 'Auto-seal micro-gaps + live Min Throat scanner',
  },
  {
    dimension: 'Model Transparency',
    legacy: 'Black-box rainbow plots & opaque desktop PDFs',
    crowdflow: 'Live FZ Jülich curves, 8-neighbor X-Ray & deterministic seeds',
  },
];

/**
 * Clean Architectural Comparison Table: Legacy Consultants vs CrowdFlow Engine.
 */
export function ComparisonTable() {
  return (
    <section className="max-w-[1440px] mx-auto px-6 xl:px-12 py-12 space-y-6">
      <div className="space-y-1.5">
        <div className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#52504A]">
          LEGACY VS. AUTONOMOUS PLATFORM
        </div>
        <h2 className="text-2xl sm:text-3xl font-semibold tracking-[-0.025em] text-[#141413]">
          Replace Slow Consulting Cycles with Continuous Safety Verification
        </h2>
      </div>

      <div className="rounded-[8px] bg-[#FFFFFF] border border-[#DFDCD3] overflow-hidden">
        <div className="grid grid-cols-1 md:grid-cols-3 border-b border-[#DFDCD3] bg-[#EFECE4] px-5 py-3 text-[11px] font-semibold uppercase tracking-[0.06em]">
          <div className="text-[#52504A]">ENGINEERING CRITERION</div>
          <div className="text-[#52504A]">TRADITIONAL DESKTOP CONSULTANTS</div>
          <div className="text-[#141413]">CROWDFLOW ENGINE</div>
        </div>

        <div className="divide-y divide-[#DFDCD3]">
          {COMPARISON_ROWS.map((row) => (
            <div
              key={row.dimension}
              className="grid grid-cols-1 md:grid-cols-3 gap-2 px-5 py-4 text-xs sm:text-sm items-center"
            >
              <div className="font-semibold text-[#141413]">{row.dimension}</div>
              <div className="text-[#52504A]">{row.legacy}</div>
              <div className="text-[#2E6F5E] font-medium">{row.crowdflow}</div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
