import { ArrowRight } from 'lucide-react';
import { useState } from 'react';
import { useProjectStore } from '../../store/useProjectStore';

interface VerticalDef {
  id: 'transit' | 'arena' | 'festival' | 'airport';
  tab: string;
  projectId: string;
  presetId: string;
  hazardTitle: string;
  hazardDetail: string;
  metrics: Array<{ label: string; value: string; accent: 'safe' | 'slate' | 'primary' }>;
  intervention: string;
}

const VERTICALS: VerticalDef[] = [
  {
    id: 'transit',
    tab: 'Transit & Rail',
    projectId: 'proj-grand-terminal',
    presetId: 'central-pinch',
    hazardTitle: 'Platform-to-concourse rush-hour arch lock',
    hazardDetail:
      'Dual stair discharges collide upstream of narrow central piers, pushing peak concourse pressure past 5.8 ppl/m² within 14 seconds.',
    metrics: [
      { label: 'Peak Density Delta (Sample)', value: '-48%', accent: 'safe' },
      { label: 'Clearance Time Delta', value: '-22s', accent: 'safe' },
      { label: 'Modeled Throughput Delta', value: '+340 ppl/min', accent: 'slate' },
    ],
    intervention: 'Tier-2 V-splitter wedge & parallel outer arcade gantry lanes',
  },
  {
    id: 'arena',
    tab: 'Stadiums & Arenas',
    projectId: 'proj-metro-arena',
    presetId: 'stadium-plaza',
    hazardTitle: 'Post-event bowl egress & turnstile stall',
    hazardDetail:
      'Simultaneous upper-tier vomitory dumping saturates outer exit turnstiles while blocked-exit contingency rerouting stresses south concourses.',
    metrics: [
      { label: 'Peak Density Delta (Sample)', value: '-55%', accent: 'safe' },
      { label: 'Margin vs 90s Ref ASET', value: '+19s margin', accent: 'safe' },
      { label: 'Blocked-Exit Reserve', value: '+410 ppl/min', accent: 'slate' },
    ],
    intervention: 'Tier-3 entry wave metering + dual bypass corridor signage',
  },
  {
    id: 'festival',
    tab: 'Festivals & Live Events',
    projectId: 'proj-festival-gate',
    presetId: 'festival-lturn',
    hazardTitle: '90-degree blind L-turn crowd surge',
    hazardDetail:
      'Inner vendor enclosures trap surging waves around blind corners unless diverted onto wide perimeter rings before critical compression.',
    metrics: [
      { label: 'Peak Density Reduction', value: '-53%', accent: 'safe' },
      { label: 'Crush Exposure (>=5.0)', value: '0.0s', accent: 'safe' },
      { label: 'Outer Ring Utilization', value: '+310 ppl/min', accent: 'slate' },
    ],
    intervention: 'Corner guardrail baffles + perimeter ring flow diversion',
  },
  {
    id: 'airport',
    tab: 'Airports & Commercial',
    projectId: 'proj-intl-terminal',
    presetId: 'expo-maze',
    hazardTitle: 'Multi-concourse security gate & gatehouse bottleneck',
    hazardDetail:
      'Staggered retail islands and security lanes skew catchment balance toward a single primary egress portal during emergency evacuation.',
    metrics: [
      { label: 'Peak Density Reduction', value: '-59%', accent: 'safe' },
      { label: 'Clearance Time Delta', value: '-28s', accent: 'safe' },
      { label: 'Exit Catchment Balance', value: '96% Balanced', accent: 'primary' },
    ],
    intervention: 'Dual-portal dynamic re-balancing + self-healing corridor widening',
  },
];

interface IndustryVerticalsProps {
  onLoadCaseStudy: (projectId: string, presetId: string) => void;
}

/**
 * Interactive 4-Vertical Industry Bento Grid with direct 1-click launch into /app/twin.
 */
export function IndustryVerticals({ onLoadCaseStudy }: IndustryVerticalsProps) {
  const [activeId, setActiveId] = useState<VerticalDef['id']>('transit');
  const projects = useProjectStore((s) => s.projects);

  const active = VERTICALS.find((v) => v.id === activeId) ?? VERTICALS[0];
  const matchedProj = projects.find((p) => p.id === active.projectId);

  return (
    <section id="industries" className="max-w-[1440px] mx-auto px-6 xl:px-12 py-14 space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="space-y-2">
          <div className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#52504A]">
            INDUSTRY APPLICATIONS
          </div>
          <h2 className="text-2xl sm:text-3xl font-semibold tracking-[-0.025em] text-[#141413]">
            Engineered for High-Consequence Public Venues
          </h2>
        </div>

        {/* 4 Clickable Vertical Tabs */}
        <div
          role="tablist"
          aria-label="Industry verticals"
          className="inline-flex flex-wrap gap-1 p-1 rounded-[6px] bg-[#EFECE4] border border-[#DFDCD3]"
        >
          {VERTICALS.map((v) => {
            const isSelected = v.id === activeId;
            return (
              <button
                key={v.id}
                type="button"
                role="tab"
                aria-selected={isSelected}
                onClick={() => setActiveId(v.id)}
                className={`px-3 py-1.5 rounded-[4px] text-xs font-medium transition-colors ${
                  isSelected
                    ? 'bg-[#1E293B] text-[#FFFFFF] font-semibold'
                    : 'text-[#52504A] hover:text-[#141413]'
                }`}
              >
                {v.tab}
              </button>
            );
          })}
        </div>
      </div>

      {/* 2-Column Bento Showcase */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 rounded-[8px] bg-[#FFFFFF] border border-[#DFDCD3] p-6 flex flex-col justify-between gap-5">
          <div className="space-y-3">
            <div className="flex items-center justify-between text-[11px] uppercase tracking-[0.06em] text-[#52504A]">
              <span className="font-semibold">OPERATIONAL HAZARD PROFILE</span>
              <span className="font-mono tabular-nums">{matchedProj?.dimensionsLabel ?? '60m × 39m'}</span>
            </div>
            <h3 className="text-xl font-semibold tracking-[-0.025em] text-[#141413]">
              {active.hazardTitle}
            </h3>
            <p className="text-sm text-[#52504A] leading-relaxed">{active.hazardDetail}</p>
          </div>

          <div className="pt-4 border-t border-[#DFDCD3] flex flex-wrap items-center justify-between gap-4">
            <div className="text-xs text-[#52504A]">
              Recommended Protocol:{' '}
              <span className="text-[#141413] font-medium">{active.intervention}</span>
            </div>

            <button
              type="button"
              onClick={() => onLoadCaseStudy(active.projectId, active.presetId)}
              className="px-4 py-2.5 rounded-[4px] bg-[#1E293B] hover:bg-[#0F172A] text-[#FFFFFF] text-xs font-semibold flex items-center gap-2 transition-colors"
            >
              <span>Load This Case Study in 3D Twin</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <div className="lg:col-span-5 grid grid-cols-1 gap-3">
          {active.metrics.map((m) => (
            <div
              key={m.label}
              className="rounded-[8px] bg-[#FFFFFF] border border-[#DFDCD3] px-5 py-4 flex items-center justify-between"
            >
              <span className="text-xs font-medium uppercase tracking-[0.05em] text-[#52504A]">
                {m.label}
              </span>
              <span
                className={`text-xl font-mono font-semibold tabular-nums ${
                  m.accent === 'safe'
                    ? 'text-[#2E6F5E]'
                    : m.accent === 'slate'
                    ? 'text-[#1E293B]'
                    : 'text-[#141413]'
                }`}
              >
                {m.value}
              </span>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
