import { ShieldCheck } from 'lucide-react';
import { isPaidPlanTier, useEntitlementStore } from '../../store/useEntitlementStore';
import { useSimStore } from '../../store/useSimStore';
import { BillingPlanId } from '../../types';

interface PricingSectionProps {
  onOpenWorkspace: () => void;
  onBookPilot: () => void;
}

/**
 * Architectural 4-Tier Event-Aligned Pricing Section:
 * - Explorer ($0 / ₹0)
 * - Single-Event Permit Pass ($9 / ₹399 one-time, 30-day event window)
 * - Venue Pro ($3/mo USD | ₹200/mo INR launch tier)
 * - Consultant / Agency ($39/mo | ₹2,499/mo white-label + Book Pilot Demo)
 */
export function PricingSection({ onOpenWorkspace, onBookPilot }: PricingSectionProps) {
  const currency = useEntitlementStore((s) => s.currency);
  const planTier = useEntitlementStore((s) => s.planTier);
  const authenticated = useEntitlementStore((s) => s.authenticated);
  const setCurrency = useEntitlementStore((s) => s.setCurrency);
  const setPreferredBillingPlan = useEntitlementStore((s) => s.setPreferredBillingPlan);
  const openUpgradeModal = useEntitlementStore((s) => s.openUpgradeModal);
  const openAuthModal = useSimStore((s) => s.openAuthModal);

  const isInr = currency === 'INR';
  const isPaid = isPaidPlanTier(planTier);

  const handlePlanSelect = (planId: BillingPlanId, reason: string) => {
    setPreferredBillingPlan(planId);
    if (!authenticated) {
      openAuthModal('INTRO', reason, 'REGISTER');
      return;
    }
    openUpgradeModal(reason, planId);
  };

  const tiers = [
    {
      name: 'Explorer',
      price: isInr ? '₹0' : '$0',
      period: '/ forever',
      tag: 'OPEN CORE',
      highlight: false,
      cta: authenticated ? 'Open Free Workspace' : 'Start Free Account',
      onClick: () => {
        if (!authenticated) {
          openAuthModal(
            'INTRO',
            'Create your free Explorer workspace — no credit card required.',
            'REGISTER'
          );
          return;
        }
        onOpenWorkspace();
      },
      features: [
        '3D Control-Room Twin & 4 Floor Lenses (Thermal, Crush, Flow, Catchment)',
        'Flagship Railway FOB, Political Rally & Festival L-Turn presets',
        'Analytical Social Force Model (up to 500 agents)',
        'Basic BYOI hardware preview & watermarked brief PNG',
      ],
    },
    {
      name: 'Single-Event Permit Pass',
      price: isInr ? '₹399' : '$9',
      period: 'one-time · 30d',
      tag: 'ONE-OFF EVENTS',
      highlight: true,
      cta:
        planTier === 'event_pass'
          ? 'Event Pass Active'
          : `Unlock Event Pass (${isInr ? '₹399' : '$9'})`,
      onClick: () =>
        handlePlanSelect(
          'event_pass',
          'Unlock 30-day Single-Event Permit Pass (Chaos Audit + Compliance PDF + Live Marshal QR)'
        ),
      features: [
        '30-day full access window for 1 event (zero recurring charges)',
        'FZ Jülich 50-D Neural SFM up to 2,500 agents + Blueprint Auto-Trace',
        '4-Scenario Automated Chaos Audit (Resilience Score 0–100)',
        'Clean India Police NOC, UK Martyn’s Law & Global Insurance PDFs',
        'Zero-Camera Live Marshal QR clicker + After-Action CSV audit log',
      ],
    },
    {
      name: 'Venue Pro',
      price: isInr ? '₹200' : '$3',
      period: '/ mo launch tier',
      tag: 'RECURRING VENUES',
      highlight: true,
      cta:
        planTier === 'pro'
          ? 'Manage Venue Pro'
          : `Start Venue Pro (${isInr ? '₹200' : '$3'}/mo)`,
      onClick: () =>
        handlePlanSelect(
          'pro_monthly',
          'Unlock unlimited venues, Hardware Upgrade Delta & full audit history'
        ),
      features: [
        'Unlimited venues, gate layouts & saved Scenario A/B runs',
        'Full BYOI Inventory Solver + exact Hardware Upgrade Delta',
        '4-Scenario Chaos Audit & Safe Capacity redline recalculation',
        'Live Marshal QR companion & multi-event audit archive',
        isPaid ? 'All Pro features unlocked on this account' : 'Cancel anytime via Dodo / Razorpay portal',
      ],
    },
    {
      name: 'Consultant / Agency',
      price: isInr ? '₹2,499' : '$39',
      period: '/ mo',
      tag: 'WHITE-LABEL',
      highlight: false,
      cta:
        planTier === 'agency'
          ? 'Manage Agency Plan'
          : `Start Agency (${isInr ? '₹2,499' : '$39'}/mo)`,
      onClick: () =>
        handlePlanSelect(
          'agency_monthly',
          'Unlock white-label firm headers & client workspaces for safety consultants'
        ),
      secondaryCta: 'Book Pilot Demo',
      onSecondaryClick: onBookPilot,
      features: [
        'Sanitized firm / agency white-label header on Compliance PDFs',
        'Multi-client venue workspaces (stations, stadiums, shrines)',
        'Shareable read-only /review/:token links & raw telemetry exports',
        'Priority technical support for Police NOC / AHJ reviews',
      ],
    },
  ];

  return (
    <section id="pricing" className="max-w-[1440px] mx-auto px-4 sm:px-6 xl:px-12 py-14 space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1.5">
          <div className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#52504A]">
            EVENT-ALIGNED PRICING LADDER · ZERO SUBSCRIPTION LOCK-IN
          </div>
          <h2 className="text-2xl sm:text-3xl font-semibold tracking-[-0.025em] text-[#141413]">
            One-Off Permit Pass ({isInr ? '₹399' : '$9'}) or Launch Venue Pro (
            <span className="font-mono tabular-nums">{isInr ? '₹200/mo' : '$3/mo'}</span>).
          </h2>
          <p className="text-sm text-[#52504A] max-w-2xl">
            Run a single rally or festival with zero subscription churn, or subscribe monthly for
            recurring venues and white-label client compliance packets.
          </p>
        </div>

        <div
          className="inline-flex p-0.5 rounded-[4px] border border-[#DFDCD3] bg-[#EFECE4]"
          role="group"
          aria-label="Currency toggle"
        >
          {(['USD', 'INR'] as const).map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setCurrency(c)}
              className={`px-3 py-1.5 rounded-[2px] text-xs font-medium transition-colors ${
                currency === c
                  ? 'bg-[#1E293B] text-[#FFFFFF] font-semibold'
                  : 'text-[#52504A] hover:text-[#141413]'
              }`}
            >
              {c === 'USD' ? 'Global · USD ($)' : 'India · INR (₹ / UPI)'}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
        {tiers.map((tier) => (
          <div
            key={tier.name}
            className={`rounded-[8px] bg-[#FFFFFF] border border-[#DFDCD3] p-5 flex flex-col justify-between gap-5 ${
              tier.highlight ? 'border-t-2 border-t-[#141413]' : ''
            }`}
          >
            <div className="space-y-3.5">
              <div className="flex items-center justify-between gap-2 text-[10.5px] uppercase tracking-[0.06em]">
                <span className="font-semibold text-[#141413]">{tier.name}</span>
                <span
                  className={`px-2 py-0.5 rounded-[2px] font-semibold shrink-0 ${
                    tier.highlight
                      ? 'bg-[#141413] text-[#FFFFFF]'
                      : 'bg-[#EFECE4] border border-[#DFDCD3] text-[#52504A]'
                  }`}
                >
                  {tier.tag}
                </span>
              </div>

              <div className="flex items-baseline gap-1.5 font-mono tabular-nums">
                <span className="text-2xl sm:text-3xl font-semibold text-[#141413]">
                  {tier.price}
                </span>
                <span className="text-[11px] text-[#52504A]">
                  {tier.period} ({currency})
                </span>
              </div>

              <ul className="space-y-2 pt-3 border-t border-[#DFDCD3] text-xs text-[#141413]">
                {tier.features.map((f) => (
                  <li key={f} className="flex items-start gap-2">
                    <span className="text-[#2E6F5E] font-semibold">✓</span>
                    <span className="text-[#52504A]">{f}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="space-y-2">
              <button
                type="button"
                onClick={tier.onClick}
                className={`w-full py-2.5 px-3 rounded-[4px] text-xs font-semibold transition-colors ${
                  tier.highlight
                    ? 'bg-[#1E293B] hover:bg-[#0F172A] text-[#FFFFFF]'
                    : 'bg-[#EFECE4] hover:bg-[#E6E2D8] border border-[#DFDCD3] text-[#141413]'
                }`}
              >
                {tier.cta}
              </button>
              {'secondaryCta' in tier && tier.secondaryCta && tier.onSecondaryClick && (
                <button
                  type="button"
                  onClick={tier.onSecondaryClick}
                  className="w-full py-2 px-3 rounded-[4px] border border-[#DFDCD3] bg-[#FFFFFF] hover:border-[#141413] text-xs font-medium text-[#141413] transition-colors"
                >
                  {tier.secondaryCta}
                </button>
              )}
            </div>
          </div>
        ))}
      </div>

      <div className="flex items-center gap-2 text-xs text-[#52504A]">
        <ShieldCheck className="w-4 h-4 text-[#2E6F5E] shrink-0" />
        <span>
          All plan prices are enforced strictly server-side via PCI-DSS Level 1 encrypted checkout
          (Dodo Payments / Razorpay). CrowdFlow never stores card or bank details.
        </span>
      </div>
    </section>
  );
}
