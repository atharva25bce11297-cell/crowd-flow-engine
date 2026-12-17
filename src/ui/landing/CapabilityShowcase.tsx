const DELIVERABLES = [
  {
    num: '01',
    title: 'Safe Capacity & BYOI Engine',
    desc: 'Enter the gear you already own; get your exact gate-hold headcount limit.',
    visual: (
      <svg viewBox="0 0 240 96" className="w-full h-24 block" aria-hidden="true">
        <rect x="0" y="0" width="240" height="96" fill="#FCFBF8" />
        <path
          d="M24 0V96M48 0V96M72 0V96M96 0V96M120 0V96M144 0V96M168 0V96M192 0V96M216 0V96M0 24H240M0 48H240M0 72H240"
          stroke="#EAE7DF"
          strokeWidth="0.75"
        />
        {/* Owned Gear chips */}
        <rect x="16" y="14" width="66" height="16" rx="3" fill="#FFFFFF" stroke="#DFDCD3" />
        <text x="49" y="24.5" textAnchor="middle" fill="#141413" fontSize="7.5" fontFamily="JetBrains Mono, monospace" fontWeight="600">
          6× STEEL 2m
        </text>
        <rect x="88" y="14" width="64" height="16" rx="3" fill="#FFFFFF" stroke="#DFDCD3" />
        <text x="120" y="24.5" textAnchor="middle" fill="#141413" fontSize="7.5" fontFamily="JetBrains Mono, monospace" fontWeight="600">
          2× MARSHAL
        </text>
        <rect x="158" y="14" width="66" height="16" rx="3" fill="#E7F2EE" stroke="#2E6F5E" />
        <text x="191" y="24.5" textAnchor="middle" fill="#2E6F5E" fontSize="7.5" fontFamily="JetBrains Mono, monospace" fontWeight="700">
          BYOI MODE
        </text>
        {/* Safe Capacity Gauge Bar */}
        <rect x="16" y="42" width="208" height="14" rx="7" fill="#EFECE4" stroke="#DFDCD3" />
        <rect x="16" y="42" width="106" height="14" rx="7" fill="#2E6F5E" />
        <rect x="122" y="42" width="44" height="14" fill="#D9822B" />
        <line x1="166" y1="37" x2="166" y2="62" stroke="#C84B24" strokeWidth="1.5" />
        <text x="16" y="74" fill="#2E6F5E" fontSize="7.5" fontFamily="JetBrains Mono, monospace" fontWeight="600">
          COMFORT 890
        </text>
        <text x="166" y="74" textAnchor="middle" fill="#C84B24" fontSize="7.5" fontFamily="JetBrains Mono, monospace" fontWeight="700">
          REDLINE 1,180 PPL
        </text>
      </svg>
    ),
  },
  {
    num: '02',
    title: 'Verified Regional BOM & Rentals',
    desc: 'Modular barricade counts linked directly to live Amazon, Moglix, Uline & local rental listings.',
    visual: (
      <svg viewBox="0 0 240 96" className="w-full h-24 block" aria-hidden="true">
        <rect x="0" y="0" width="240" height="96" fill="#EFECE4" />
        <rect x="14" y="10" width="212" height="76" rx="3" fill="#FFFFFF" stroke="#DFDCD3" />
        <text x="24" y="24" fill="#141413" fontSize="8" fontFamily="JetBrains Mono, monospace" fontWeight="700">
          4× 2.0m Steel Barricade · ~₹2,600/day
        </text>
        <line x1="24" y1="30" x2="216" y2="30" stroke="#EAE7DF" />
        <rect x="24" y="38" width="54" height="15" rx="2" fill="#F7F6F2" stroke="#DFDCD3" />
        <text x="51" y="48" textAnchor="middle" fill="#141413" fontSize="7" fontFamily="JetBrains Mono, monospace">
          Amazon.in
        </text>
        <rect x="84" y="38" width="46" height="15" rx="2" fill="#F7F6F2" stroke="#DFDCD3" />
        <text x="107" y="48" textAnchor="middle" fill="#141413" fontSize="7" fontFamily="JetBrains Mono, monospace">
          Moglix
        </text>
        <rect x="136" y="38" width="40" height="15" rx="2" fill="#F7F6F2" stroke="#DFDCD3" />
        <text x="156" y="48" textAnchor="middle" fill="#141413" fontSize="7" fontFamily="JetBrains Mono, monospace">
          ULINE
        </text>
        <rect x="24" y="60" width="128" height="16" rx="2" fill="#E7F2EE" stroke="#2E6F5E" />
        <text x="88" y="70.5" textAnchor="middle" fill="#2E6F5E" fontSize="7.5" fontFamily="JetBrains Mono, monospace" fontWeight="700">
          LOCAL RENTALS NEAR ME ↗
        </text>
      </svg>
    ),
  },
  {
    num: '03',
    title: 'Tape-Measure Ground Crew Sheet',
    desc: 'Wall-relative setup offsets and a 6-phase safety checklist your setup crew can print.',
    visual: (
      <svg viewBox="0 0 240 96" className="w-full h-24 block" aria-hidden="true">
        <rect x="0" y="0" width="240" height="96" fill="#FCFBF8" />
        <rect x="14" y="10" width="96" height="76" rx="2" fill="#FFFFFF" stroke="#DFDCD3" />
        <rect x="22" y="18" width="12" height="58" fill="#24262B" />
        <line x1="34" y1="47" x2="68" y2="47" stroke="#C84B24" strokeWidth="1.3" strokeDasharray="2.5 1.5" />
        <circle cx="68" cy="47" r="4" fill="#C84B24" />
        <text x="68" y="37" textAnchor="middle" fill="#141413" fontSize="7.5" fontFamily="JetBrains Mono, monospace" fontWeight="700">
          A1 · 4.5m W
        </text>
        <rect x="118" y="10" width="108" height="76" rx="2" fill="#FFFFFF" stroke="#DFDCD3" />
        <text x="126" y="24" fill="#2E6F5E" fontSize="7.5" fontFamily="JetBrains Mono, monospace" fontWeight="700">
          6-PHASE CREW SHEET
        </text>
        <text x="126" y="39" fill="#141413" fontSize="7" fontFamily="JetBrains Mono, monospace">
          [✓] Anchor Datum Marked
        </text>
        <text x="126" y="52" fill="#141413" fontSize="7" fontFamily="JetBrains Mono, monospace">
          [✓] ≥1.8m Flank Clearance
        </text>
        <text x="126" y="65" fill="#141413" fontSize="7" fontFamily="JetBrains Mono, monospace">
          [✓] Gate-Hold Redline Set
        </text>
        <text x="126" y="78" fill="#52504A" fontSize="7" fontFamily="JetBrains Mono, monospace">
          [ ] Teardown &lt;10% Gate
        </text>
      </svg>
    ),
  },
];

/**
 * 3-Card Commercial Deliverable Showcase directly below the Hero.
 */
export function CapabilityShowcase() {
  return (
    <section className="max-w-[1440px] mx-auto px-6 xl:px-12 py-12 space-y-6">
      <div className="space-y-1.5">
        <div className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#52504A]">
          FIELD-READY DELIVERABLES
        </div>
        <h2 className="text-2xl sm:text-3xl font-semibold tracking-[-0.025em] text-[#141413]">
          From Bottleneck Proof to Verified Gear &amp; Crew Setup Sheets
        </h2>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        {DELIVERABLES.map((c) => (
          <article
            key={c.num}
            className="rounded-[8px] bg-[#FFFFFF] border border-[#DFDCD3] overflow-hidden flex flex-col justify-between"
          >
            <div className="border-b border-[#DFDCD3] bg-[#FCFBF8]">{c.visual}</div>
            <div className="p-5 space-y-2">
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-mono tabular-nums font-semibold text-[#52504A]">
                  {c.num}
                </span>
                <h3 className="text-sm sm:text-base font-semibold tracking-[-0.02em] text-[#141413]">
                  {c.title}
                </h3>
              </div>
              <p className="text-xs sm:text-sm text-[#52504A] leading-relaxed">{c.desc}</p>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
