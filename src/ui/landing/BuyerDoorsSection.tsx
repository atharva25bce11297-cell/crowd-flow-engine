import { ArrowRight, Building2, Flag, ShieldCheck } from 'lucide-react';

interface BuyerDoorsSectionProps {
  onLaunchTemplate: (projectId: string, presetId: string, targetPage?: 'TWIN' | 'REPORTS') => void;
}

const BUYER_DOORS = [
  {
    id: 'organizers',
    icon: Flag,
    role: 'EVENT & RALLY ORGANIZERS',
    title: 'Get NOC Permits & Exact Rental Counts in One Afternoon',
    desc: 'Upload your ground layout or sketch barricades in 3D, check your safe headcount redline, and print a Police NOC packet with tape-measure setup coordinates.',
    highlights: [
      'Single-Event Permit Pass (₹399 / $9) — zero recurring charges',
      'Instant 2m steel & water-jersey rental quantities',
      'Zero-camera QR clicker for volunteer gate marshals',
    ],
    cta: 'Launch Rally Gate Template',
    projectId: 'proj-festival-gate',
    presetId: 'festival-lturn',
    targetPage: 'TWIN' as const,
  },
  {
    id: 'venues',
    icon: Building2,
    role: 'VENUES & TRANSIT HUBS',
    title: 'Eliminate Rush-Hour Bottlenecks & Blocked-Exit Risks',
    desc: 'Model station foot-over-bridges, stadium vomitories, and exhibition halls under +30% surge stress before deploying physical stanchions or staff.',
    highlights: [
      '4-Scenario Automated Chaos Audit & Resilience Score',
      'BYOI mode: optimize with the barriers you already own',
      'Scenario A/B comparison across peak arrival waves',
    ],
    cta: 'Launch Railway FOB Twin',
    projectId: 'proj-railway-fob',
    presetId: 'railway-platform-fob',
    targetPage: 'TWIN' as const,
  },
  {
    id: 'agencies',
    icon: ShieldCheck,
    role: 'SAFETY CONSULTANTS & AGENCIES',
    title: 'Deliver White-Label Client Dossiers at 10× Speed',
    desc: 'Run multi-client audits with FZ Jülich 50-D calibration, export branded Compliance PDFs, and share read-only /review/:token inspection links with authorities.',
    highlights: [
      'Custom Firm Logo, Firm Name & Client Event Cover',
      'Shareable read-only client & AHJ review URLs',
      'Full raw telemetry CSV & JSON evidence exports',
    ],
    cta: 'Preview Agency Dossier',
    projectId: 'proj-metro-arena',
    presetId: 'stadium-plaza',
    targetPage: 'REPORTS' as const,
  },
];

export function BuyerDoorsSection({ onLaunchTemplate }: BuyerDoorsSectionProps) {
  return (
    <section
      id="solutions"
      className="w-full border-y border-[#DFDCD3] bg-[#EFECE4] py-12"
    >
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 xl:px-12 space-y-6">
        <div className="space-y-1.5">
          <div className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#52504A]">
            BUILT FOR YOUR TEAM
          </div>
          <h2 className="text-2xl sm:text-3xl font-semibold tracking-[-0.025em] text-[#141413]">
            Pick Your Starting Blueprint in One Click
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {BUYER_DOORS.map((door) => {
            const Icon = door.icon;
            return (
              <article
                key={door.id}
                className="rounded-[8px] bg-[#FFFFFF] border border-[#DFDCD3] p-6 flex flex-col justify-between gap-5"
              >
                <div className="space-y-3.5">
                  <div className="inline-flex items-center gap-2 text-[10.5px] font-mono font-semibold uppercase tracking-[0.08em] text-[#2E6F5E]">
                    <Icon className="w-4 h-4" />
                    <span>{door.role}</span>
                  </div>

                  <h3 className="text-lg font-semibold tracking-[-0.02em] text-[#141413] leading-snug">
                    {door.title}
                  </h3>

                  <p className="text-xs sm:text-sm text-[#52504A] leading-relaxed">{door.desc}</p>

                  <ul className="space-y-1.5 pt-2 border-t border-[#EAE7DF] text-xs text-[#52504A]">
                    {door.highlights.map((h) => (
                      <li key={h} className="flex items-start gap-2">
                        <span className="text-[#2E6F5E] font-semibold">✓</span>
                        <span>{h}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <button
                  type="button"
                  onClick={() => onLaunchTemplate(door.projectId, door.presetId, door.targetPage)}
                  className="w-full py-2.5 px-3 rounded-[4px] bg-[#F7F6F2] hover:bg-[#1E293B] border border-[#DFDCD3] hover:border-[#1E293B] text-[#141413] hover:text-[#FFFFFF] text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors"
                >
                  <span>{door.cta}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}
