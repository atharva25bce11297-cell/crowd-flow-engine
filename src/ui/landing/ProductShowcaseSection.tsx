import {
  Activity,
  ArrowRight,
  FileCheck2,
  PackageCheck,
  QrCode,
  ShieldAlert,
} from 'lucide-react';
import { useState } from 'react';
import { useEntitlementStore } from '../../store/useEntitlementStore';

type ShowcaseTabId = 'chaos' | 'bom' | 'compliance' | 'liveqr';

interface ProductShowcaseSectionProps {
  onOpenWorkspace: (targetPage?: 'TWIN' | 'GEAR' | 'REPORTS') => void;
}

export function ProductShowcaseSection({ onOpenWorkspace }: ProductShowcaseSectionProps) {
  const [activeTab, setActiveTab] = useState<ShowcaseTabId>('chaos');
  const currency = useEntitlementStore((s) => s.currency);
  const isInr = currency === 'INR';

  const tabs: Array<{
    id: ShowcaseTabId;
    label: string;
    step: string;
    icon: typeof Activity;
    headline: string;
    summary: string;
    bullets: string[];
    ctaLabel: string;
    targetPage: 'TWIN' | 'GEAR' | 'REPORTS';
  }> = [
    {
      id: 'chaos',
      label: '3D Chaos & Resilience Audit',
      step: '01 · STRESS TEST',
      icon: ShieldAlert,
      headline: 'Prove your layout survives +30% surges and blocked exits.',
      summary:
        'Run 4 automated deterministic stress scenarios against your floorplan and receive a 0–100 Resilience Score plus exact Safe Capacity redlines before doors open.',
      bullets: [
        'Normal Peak, +30% Arrival Surge, Blocked Primary Exit & Late Bottleneck',
        'Fruin LOS A–F density thermal mapping and RSET vs. ASET clearance check',
        'Test owned gear first (BYOI) or auto-place Steel V-Splitters & Marshals',
      ],
      ctaLabel: 'Open 3D Twin & Run Audit',
      targetPage: 'TWIN',
    },
    {
      id: 'bom',
      label: 'Modular Barricade BOM & Verified Rentals',
      step: '02 · HARDWARE & COST',
      icon: PackageCheck,
      headline: 'Exact barricade counts linked to regional purchase & rental vendors.',
      summary:
        'Stop guessing barrier quantities. Generate an itemized Bill of Materials for 2.0m steel barricades, water-filled jersey blocks, V-splitters, and marshal vests.',
      bullets: [
        `Daily rental cost estimates in ${isInr ? 'INR (₹)' : 'USD ($)'} with local vendor links`,
        'BYOI Hardware Delta shows the exact minimum extra gear to hit safe density',
        'Supports Amazon, Moglix, Uline, and local crowd-control rental searches',
      ],
      ctaLabel: 'Inspect Gear & Budget Sheet',
      targetPage: 'GEAR',
    },
    {
      id: 'compliance',
      label: "1-Click Police NOC & Martyn's Law PDFs",
      step: '03 · PERMIT DOSSIER',
      icon: FileCheck2,
      headline: 'Export permit-ready safety packets with tape-measure setup coordinates.',
      summary:
        'Generate structured PDFs tailored for Indian District/Police NOCs, UK Martyn’s Law Standard/Enhanced Tier, and global venue insurance underwriters.',
      bullets: [
        '2D CAD schematic + 3D Snapshot plate + Phase 2 tape-measure floor offsets',
        '6-phase setup, hold-line, and teardown crew operational field sheet',
        'White-label Firm / Client headers & read-only /review/:token links on Agency',
      ],
      ctaLabel: 'Preview Compliance Dossier',
      targetPage: 'REPORTS',
    },
    {
      id: 'liveqr',
      label: 'Zero-Camera Live Marshal QR',
      step: '04 · EVENT DAY OPS',
      icon: QrCode,
      headline: 'Privacy-first gate clicker on any phone — no CCTV or biometrics required.',
      summary:
        'Print a single QR code on your crew field sheet. Gate marshals tap +1 / -1 / +5 as attendees enter, triggering an instant GATE HOLD alert at 100% safe capacity.',
      bullets: [
        'Real-time Safe Capacity percentage meter across all venue entry gates',
        'Automatic HOLD_85 warning and GATE_HOLD_100 redline stop order',
        'Downloadable After-Action CSV audit trail for post-event compliance sign-off',
      ],
      ctaLabel: 'Configure Live Marshal QR',
      targetPage: 'REPORTS',
    },
  ];

  const current = tabs.find((t) => t.id === activeTab) ?? tabs[0];
  const Icon = current.icon;

  return (
    <section id="product" className="max-w-[1440px] mx-auto px-4 sm:px-6 xl:px-12 py-12 space-y-6">
      <div className="space-y-1.5">
        <div className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#52504A]">
          FROM FLOORPLAN TO EVENT DAY
        </div>
        <h2 className="text-2xl sm:text-3xl font-semibold tracking-[-0.025em] text-[#141413]">
          Everything Needed to Design, Rent, Permit &amp; Operate Safely
        </h2>
      </div>

      {/* 4-Tab Interactive Selector */}
      <div
        role="tablist"
        aria-label="Product deliverables"
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2"
      >
        {tabs.map((tab) => {
          const isActive = tab.id === activeTab;
          const TabIcon = tab.icon;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setActiveTab(tab.id)}
              className={`text-left p-3.5 rounded-[6px] border transition-colors flex items-start gap-3 ${
                isActive
                  ? 'bg-[#1E293B] border-[#1E293B] text-[#FFFFFF]'
                  : 'bg-[#FFFFFF] border-[#DFDCD3] text-[#141413] hover:border-[#141413]'
              }`}
            >
              <TabIcon
                className={`w-4 h-4 mt-0.5 shrink-0 ${
                  isActive ? 'text-[#4E9A86]' : 'text-[#52504A]'
                }`}
              />
              <div className="min-w-0">
                <div
                  className={`text-[10px] font-mono uppercase tracking-[0.06em] ${
                    isActive ? 'text-[#CBD5E1]' : 'text-[#6B6860]'
                  }`}
                >
                  {tab.step}
                </div>
                <div className="text-xs font-semibold leading-snug mt-0.5">{tab.label}</div>
              </div>
            </button>
          );
        })}
      </div>

      {/* Tabbed Deliverable Detail + Visual Preview */}
      <div className="rounded-[8px] bg-[#FFFFFF] border border-[#DFDCD3] grid grid-cols-1 lg:grid-cols-12 overflow-hidden">
        <div className="lg:col-span-6 p-6 sm:p-8 flex flex-col justify-between gap-6">
          <div className="space-y-4">
            <div className="inline-flex items-center gap-2 text-[11px] font-mono font-semibold uppercase tracking-[0.06em] text-[#2E6F5E]">
              <Icon className="w-4 h-4" />
              <span>{current.step}</span>
            </div>
            <h3 className="text-xl sm:text-2xl font-semibold tracking-[-0.02em] text-[#141413]">
              {current.headline}
            </h3>
            <p className="text-sm text-[#52504A] leading-relaxed">{current.summary}</p>
            <ul className="space-y-2 pt-2 border-t border-[#DFDCD3] text-xs sm:text-sm text-[#141413]">
              {current.bullets.map((b) => (
                <li key={b} className="flex items-start gap-2">
                  <span className="text-[#2E6F5E] font-semibold mt-0.5">✓</span>
                  <span className="text-[#52504A]">{b}</span>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <button
              type="button"
              onClick={() => onOpenWorkspace(current.targetPage)}
              className="px-4 py-2.5 rounded-[4px] bg-[#1E293B] hover:bg-[#0F172A] text-[#FFFFFF] text-xs font-semibold inline-flex items-center gap-2 transition-colors"
            >
              <span>{current.ctaLabel}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Visual Deliverable Preview Panel */}
        <div className="lg:col-span-6 border-t lg:border-t-0 lg:border-l border-[#DFDCD3] bg-[#FCFBF8] p-6 sm:p-8 flex items-center justify-center">
          {activeTab === 'chaos' && (
            <div className="w-full max-w-md rounded-[6px] border border-[#DFDCD3] bg-[#FFFFFF] p-4 space-y-3 shadow-sm">
              <div className="flex items-center justify-between border-b border-[#EAE7DF] pb-2.5">
                <span className="text-[11px] font-mono font-semibold text-[#141413]">
                  4-SCENARIO CHAOS AUDIT
                </span>
                <span className="px-2 py-0.5 rounded-[2px] bg-[#E7F2EE] text-[#2E6F5E] text-[10.5px] font-mono font-bold">
                  RESILIENCE 86 / 100
                </span>
              </div>
              <div className="space-y-2 text-xs font-mono">
                {[
                  { name: '01 Normal Peak Inflow', peak: '2.4 ppl/m²', status: 'PASS' },
                  { name: '02 +30% Arrival Surge', peak: '3.1 ppl/m²', status: 'PASS' },
                  { name: '03 Primary Exit Blocked', peak: '3.8 ppl/m²', status: 'HOLD 85%' },
                  { name: '04 Late Throat Pinch', peak: '2.9 ppl/m²', status: 'PASS' },
                ].map((row) => (
                  <div
                    key={row.name}
                    className="flex items-center justify-between px-2.5 py-2 rounded-[4px] bg-[#F7F6F2] border border-[#EAE7DF]"
                  >
                    <span className="text-[#141413] font-sans font-medium">{row.name}</span>
                    <div className="flex items-center gap-2">
                      <span className="text-[#52504A]">{row.peak}</span>
                      <span
                        className={`px-1.5 py-0.5 rounded-[2px] text-[10px] font-bold ${
                          row.status === 'PASS'
                            ? 'bg-[#E7F2EE] text-[#2E6F5E]'
                            : 'bg-[#FEF3C7] text-[#B45309]'
                        }`}
                      >
                        {row.status}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {activeTab === 'bom' && (
            <div className="w-full max-w-md rounded-[6px] border border-[#DFDCD3] bg-[#FFFFFF] p-4 space-y-3 shadow-sm">
              <div className="flex items-center justify-between border-b border-[#EAE7DF] pb-2.5">
                <span className="text-[11px] font-mono font-semibold text-[#141413]">
                  MODULAR BARRICADE BOM
                </span>
                <span className="text-[11px] font-mono font-bold text-[#2E6F5E]">
                  {isInr ? 'Est. ₹2,600 / day' : 'Est. $32 / day'}
                </span>
              </div>
              <div className="space-y-2 text-xs">
                {[
                  { item: '2.0m Galvanized Steel Barricade', qty: '4 units', src: 'Amazon / Moglix' },
                  { item: 'Angled V-Splitter Nose Module', qty: '1 assembly', src: 'Rental / Uline' },
                  { item: 'High-Vis Gate Marshal Posts (A1, B1)', qty: '2 marshals', src: 'Staff Roster' },
                ].map((r) => (
                  <div
                    key={r.item}
                    className="flex items-center justify-between px-2.5 py-2 rounded-[4px] bg-[#F7F6F2] border border-[#EAE7DF]"
                  >
                    <div>
                      <div className="font-semibold text-[#141413]">{r.item}</div>
                      <div className="text-[10.5px] font-mono text-[#6B6860]">{r.src}</div>
                    </div>
                    <span className="font-mono font-semibold text-[#1E293B]">{r.qty}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {activeTab === 'compliance' && (
            <div className="w-full max-w-md rounded-[6px] border border-[#DFDCD3] bg-[#FFFFFF] p-4 space-y-3 shadow-sm">
              <div className="flex items-center justify-between border-b border-[#EAE7DF] pb-2.5">
                <span className="text-[11px] font-mono font-semibold text-[#141413]">
                  PERMIT COMPLIANCE PACKET
                </span>
                <span className="px-2 py-0.5 rounded-[2px] bg-[#1E293B] text-[#FFFFFF] text-[10px] font-mono">
                  PDF READY
                </span>
              </div>
              <div className="grid grid-cols-3 gap-1.5 text-[10.5px] font-mono text-center">
                <div className="p-2 rounded bg-[#E7F2EE] border border-[#2E6F5E] text-[#2E6F5E] font-semibold">
                  India Police NOC
                </div>
                <div className="p-2 rounded bg-[#F7F6F2] border border-[#DFDCD3] text-[#141413]">
                  UK Martyn&apos;s Law
                </div>
                <div className="p-2 rounded bg-[#F7F6F2] border border-[#DFDCD3] text-[#141413]">
                  Global Insurance
                </div>
              </div>
              <div className="p-2.5 rounded-[4px] bg-[#F7F6F2] border border-[#EAE7DF] text-[11px] font-mono space-y-1 text-[#52504A]">
                <div className="font-semibold text-[#141413]">PHASE 2 · TAPE-MEASURE OFFSETS</div>
                <div>• V-Splitter A1: 4.5m East of North Pier · 12.0m North</div>
                <div>• Marshal Post B1: 6.2m East of South Pier · Hold Line</div>
              </div>
            </div>
          )}

          {activeTab === 'liveqr' && (
            <div className="w-full max-w-xs rounded-[10px] border-2 border-[#1E293B] bg-[#FFFFFF] p-4 space-y-3 shadow-sm">
              <div className="flex items-center justify-between text-[10.5px] font-mono">
                <span className="font-bold text-[#141413]">GATE A1 CLICKER</span>
                <span className="px-1.5 py-0.5 rounded bg-[#E7F2EE] text-[#2E6F5E] font-semibold">
                  LIVE SYNC
                </span>
              </div>
              <div className="p-3 rounded-[6px] bg-[#EFECE4] text-center space-y-1">
                <div className="text-[10px] uppercase tracking-wider text-[#52504A]">
                  Occupancy vs. Safe Cap
                </div>
                <div className="text-2xl font-mono font-bold text-[#141413] tabular-nums">
                  1,190 / 1,400
                </div>
                <div className="w-full h-2 rounded-full bg-[#DFDCD3] overflow-hidden">
                  <div className="h-full w-[85%] bg-[#D9822B]" />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-2 font-mono text-sm font-bold">
                <div className="py-2.5 rounded bg-[#F7F6F2] border border-[#DFDCD3] text-center text-[#141413]">
                  -1
                </div>
                <div className="py-2.5 rounded bg-[#1E293B] text-center text-[#FFFFFF]">+1</div>
                <div className="py-2.5 rounded bg-[#2E6F5E] text-center text-[#FFFFFF]">+5</div>
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
