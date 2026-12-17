import { Check, Lock, LogOut, ShieldCheck, Sparkles, UserCheck, X } from 'lucide-react';
import React, { useState } from 'react';
import {
  createBillingCheckout,
  createBillingPortal,
  redeemProCode,
  sandboxActivatePro,
} from '../../services/api';
import {
  isPaidPlanTier,
  planTierLabel,
  useEntitlementStore,
} from '../../store/useEntitlementStore';
import { simEngine, useSimStore } from '../../store/useSimStore';
import { BillingPlanId, DevSandboxPlanId } from '../../types';

const PAID_PLAN_CARDS: Array<{
  id: BillingPlanId;
  title: string;
  badge: string;
  usd: string;
  inr: string;
  period: string;
  summary: string;
  bullets: string[];
}> = [
  {
    id: 'event_pass',
    title: 'Single-Event Permit Pass',
    badge: '30-Day Event Window',
    usd: '$9',
    inr: '₹399',
    period: 'one-time',
    summary: 'Ideal for one-off rallies, shrine festivals & local NOC permits.',
    bullets: [
      'Up to 2,500 agents + FZ Jülich 50-D Neural SFM WASM',
      '4-Scenario Automated Chaos Audit (0–100 Resilience Score)',
      'Clean India Police NOC, UK Martyn’s Law & Global Insurance PDFs',
      'Zero-Camera Live Marshal QR clicker + After-Action audit log',
    ],
  },
  {
    id: 'pro_monthly',
    title: 'Venue Pro',
    badge: 'Launch Tier',
    usd: '$3',
    inr: '₹200',
    period: '/ month',
    summary: 'Unlimited venues, BYOI + Hardware Upgrade Delta for recurring sites.',
    bullets: [
      'Everything in Single-Event Pass across unlimited venues',
      'Exact Hardware Upgrade Delta & full scenario audit history',
      'Auto Blueprint Trace + unlimited Scenario A/B comparisons',
    ],
  },
  {
    id: 'agency_monthly',
    title: 'Consultant / Agency',
    badge: 'White-Label',
    usd: '$39',
    inr: '₹2,499',
    period: '/ month',
    summary: 'Sanitized firm header on Compliance PDFs & client workspaces.',
    bullets: [
      'Everything in Venue Pro + white-label Firm / Agency headers',
      'Multi-client compliance dossier templates & read-only packs',
    ],
  },
];

/**
 * Account, Plan Status & Event-Aligned Billing Drawer:
 * - Guest / Authenticated profile status
 * - Supports Single-Event Pass ($9 | ₹399), Venue Pro ($3/mo | ₹200/mo), and Agency ($39/mo | ₹2,499/mo)
 * - Includes local dev-only Sandbox Upgrade test trigger for every paid tier
 */
export function UpgradeModal() {
  const open = useEntitlementStore((s) => s.upgradeModalOpen);
  const reason = useEntitlementStore((s) => s.upgradeReason);
  const currency = useEntitlementStore((s) => s.currency);
  const planTier = useEntitlementStore((s) => s.planTier);
  const status = useEntitlementStore((s) => s.status);
  const currentPeriodEnd = useEntitlementStore((s) => s.currentPeriodEnd);
  const authenticated = useEntitlementStore((s) => s.authenticated);
  const user = useEntitlementStore((s) => s.user);
  const limits = useEntitlementStore((s) => s.limits);
  const preferredBillingPlan = useEntitlementStore((s) => s.preferredBillingPlan);
  const setPreferredBillingPlan = useEntitlementStore((s) => s.setPreferredBillingPlan);
  const setCurrency = useEntitlementStore((s) => s.setCurrency);
  const closeUpgradeModal = useEntitlementStore((s) => s.closeUpgradeModal);
  const refreshEntitlement = useEntitlementStore((s) => s.refreshEntitlement);
  const openAuthModal = useSimStore((s) => s.openAuthModal);
  const logout = useSimStore((s) => s.logout);

  const [promoCode, setPromoCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const isInr = currency === 'INR';
  const isPaid = isPaidPlanTier(planTier);
  const selectedPlan =
    PAID_PLAN_CARDS.find((p) => p.id === preferredBillingPlan) ?? PAID_PLAN_CARDS[0];
  const priceDisplay = isInr ? selectedPlan.inr : selectedPlan.usd;
  const gatewayLabel = isInr ? 'Razorpay (UPI & Cards)' : 'Dodo Payments (Global Cards)';

  const handleCheckout = async () => {
    setError(null);
    setMessage(null);
    if (!authenticated) {
      closeUpgradeModal();
      openAuthModal();
      return;
    }

    setBusy(true);
    try {
      const res = await createBillingCheckout({
        plan_id: selectedPlan.id,
        currency,
        quantity: 1,
      });
      if (
        res.checkout_url &&
        res.checkout_url.startsWith('http') &&
        !res.checkout_url.includes('localhost')
      ) {
        window.location.assign(res.checkout_url);
      } else {
        setMessage(
          `Checkout ready (${res.session_id} via ${res.provider}) for ${selectedPlan.title}. Use Sandbox Unlock below in dev mode.`
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to initiate checkout.');
    } finally {
      setBusy(false);
    }
  };

  const handleDevTierSwitch = async (targetPlan: DevSandboxPlanId, label: string) => {
    setError(null);
    setMessage(null);
    if (!authenticated) {
      closeUpgradeModal();
      openAuthModal();
      return;
    }
    setBusy(true);
    try {
      await sandboxActivatePro(currency, targetPlan);
      await refreshEntitlement(true);
      const ent = useEntitlementStore.getState();
      if (ent.authenticated && ent.limits.neural_sfm) {
        void simEngine.neuralSfm.init(true);
      }
      setMessage(
        targetPlan === 'explorer'
          ? 'Reset to Free Explorer tier (500-agent cap, Analytical SFM, value gates active).'
          : `Dev Sandbox switched to ${label} (${currency}).`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sandbox tier switch unavailable.');
    } finally {
      setBusy(false);
    }
  };

  const handleRedeem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!promoCode.trim()) return;
    setError(null);
    setMessage(null);
    if (!authenticated) {
      closeUpgradeModal();
      openAuthModal();
      return;
    }
    setBusy(true);
    try {
      await redeemProCode(promoCode.trim());
      await refreshEntitlement(true);
      const ent = useEntitlementStore.getState();
      if (ent.authenticated && ent.limits.neural_sfm) {
        void simEngine.neuralSfm.init(true);
      }
      setMessage('Access pass code redeemed cleanly.');
      setPromoCode('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Code invalid or exhausted.');
    } finally {
      setBusy(false);
    }
  };

  const handlePortal = async () => {
    setBusy(true);
    try {
      const res = await createBillingPortal();
      if (res.portal_url && res.portal_url.startsWith('http')) {
        window.location.assign(res.portal_url);
      } else {
        setMessage('Subscription management portal opened.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to open portal.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[2px] flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-label="Account and Plan Status Drawer"
    >
      <div className="w-full max-w-md h-full overflow-y-auto bg-[var(--bg-surface)] border-l border-[var(--border-hairline)] p-5 sm:p-6 space-y-4 text-[var(--text-primary)] shadow-2xl">
        <div className="flex items-start justify-between border-b border-[var(--border-hairline)] pb-3">
          <div className="space-y-1">
            <div className="flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[var(--text-muted)]">
              <Sparkles className="w-3.5 h-3.5 text-[var(--accent-thermal)]" />
              <span>Account &amp; Plan Catalog</span>
            </div>
            <h2 className="text-lg font-semibold text-[var(--text-primary)]">
              CrowdFlow Plans &amp; Entitlements
            </h2>
            {reason && (
              <p className="text-xs text-[var(--accent-thermal)] font-medium">{reason}</p>
            )}
          </div>
          <button
            type="button"
            onClick={closeUpgradeModal}
            className="p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            aria-label="Close account and plan drawer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Account Status Box */}
        <div className="p-3.5 rounded-[4px] well-concrete space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <UserCheck className="w-4 h-4 text-[var(--status-pass)] shrink-0" />
              <div className="min-w-0">
                <div className="text-xs font-semibold text-[var(--text-primary)] truncate">
                  {authenticated && user ? user.display_name : 'Guest Workspace'}
                </div>
                <div className="text-[11px] font-mono text-[var(--text-muted)] truncate">
                  {authenticated && user ? user.email : 'Not signed in · Local browser storage'}
                </div>
              </div>
            </div>
            <span
              className={`px-2 py-0.5 rounded-[2px] text-[10px] font-mono font-semibold uppercase ${
                isPaid
                  ? 'bg-[var(--status-pass-bg)] text-[var(--status-pass)]'
                  : 'bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-[var(--text-secondary)]'
              }`}
            >
              {isPaid ? `${planTierLabel(planTier)} (${status})` : 'EXPLORER ($0)'}
            </span>
          </div>

          <div className="flex items-center justify-between pt-2 border-t border-[var(--border-hairline)] text-[11px] font-mono text-[var(--text-secondary)]">
            <span>
              Max Agents: {limits.max_agents.toLocaleString()}
              {currentPeriodEnd && isPaid
                ? ` · Ends ${new Date(currentPeriodEnd).toLocaleDateString()}`
                : ''}
            </span>
            {authenticated ? (
              <button
                type="button"
                onClick={async () => {
                  await logout();
                  closeUpgradeModal();
                }}
                className="inline-flex items-center gap-1 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              >
                <LogOut className="w-3 h-3" />
                <span>Sign Out</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  closeUpgradeModal();
                  openAuthModal();
                }}
                className="underline font-sans font-semibold text-[var(--text-primary)]"
              >
                Sign In / Sign Up →
              </button>
            )}
          </div>
        </div>

        {/* Currency Switcher + Plan Selector */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-mono uppercase tracking-[0.06em] text-[var(--text-muted)]">
              Select Plan Tier
            </span>
            <div
              className="inline-flex p-0.5 rounded border border-[var(--border-hairline)] bg-[var(--bg-surface-subtle)]"
              role="group"
              aria-label="Billing Currency"
            >
              {(['USD', 'INR'] as const).map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setCurrency(c)}
                  className={`px-2 py-0.5 rounded-[2px] text-[10.5px] font-mono font-semibold transition ${
                    currency === c
                      ? 'bg-[var(--action-primary)] text-[var(--action-primary-text)]'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {c}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            {PAID_PLAN_CARDS.map((card) => {
              const active = selectedPlan.id === card.id;
              return (
                <button
                  key={card.id}
                  type="button"
                  onClick={() => setPreferredBillingPlan(card.id)}
                  className={`w-full p-3 rounded-[4px] border text-left transition space-y-1 ${
                    active
                      ? 'border-[var(--accent-thermal)] bg-[var(--bg-surface-subtle)]'
                      : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold text-[var(--text-primary)]">
                        {card.title}
                      </span>
                      <span className="px-1.5 py-0.5 rounded-[2px] bg-[var(--bg-surface)] border border-[var(--border-hairline)] font-mono text-[9px] text-[var(--text-muted)]">
                        {card.badge}
                      </span>
                    </div>
                    <span className="font-mono text-xs font-bold text-[var(--text-primary)] tabular-nums">
                      {isInr ? card.inr : card.usd} {card.period}
                    </span>
                  </div>
                  <p className="text-[10.5px] text-[var(--text-secondary)]">{card.summary}</p>
                </button>
              );
            })}
          </div>
        </div>

        {/* Selected Plan Features */}
        <ul className="space-y-1.5 text-[11.5px] text-[var(--text-primary)] pt-1">
          {selectedPlan.bullets.map((item) => (
            <li key={item} className="flex items-start gap-2">
              <Check className="w-3.5 h-3.5 text-[var(--status-pass)] shrink-0 mt-0.5" />
              <span>{item}</span>
            </li>
          ))}
        </ul>

        <div className="text-[10.5px] font-mono text-[var(--text-muted)]">
          Gateway: {gatewayLabel} · Server-enforced PLAN_CATALOG pricing
        </div>

        {error && (
          <div className="p-2.5 rounded-[4px] bg-[var(--status-fail-bg)] border border-[var(--status-fail)]/45 text-[var(--status-fail)] text-xs">
            {error}
          </div>
        )}
        {message && (
          <div className="p-2.5 rounded-[4px] bg-[var(--status-pass-bg)] border border-[var(--status-pass)]/45 text-[var(--status-pass)] text-xs">
            {message}
          </div>
        )}

        <div className="space-y-2">
          {isPaid && (
            <button
              type="button"
              disabled={busy}
              onClick={handlePortal}
              className="w-full py-2 rounded-[4px] border border-[var(--border-strong)] well-concrete text-xs font-semibold"
            >
              Manage Current Subscription ({planTierLabel(planTier)})
            </button>
          )}

          <button
            type="button"
            disabled={busy}
            onClick={handleCheckout}
            className="w-full py-2.5 rounded-[4px] action-primary text-xs font-semibold flex items-center justify-center gap-2 transition disabled:opacity-60"
          >
            <Lock className="w-3.5 h-3.5" />
            <span>
              {busy
                ? 'Opening Encrypted Checkout...'
                : authenticated
                ? `Continue to ${isInr ? 'Razorpay' : 'Dodo'} (${priceDisplay} ${selectedPlan.period})`
                : `Sign In to Unlock ${selectedPlan.title} (${priceDisplay})`}
            </span>
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={() => void handleDevTierSwitch(selectedPlan.id, selectedPlan.title)}
            className="w-full py-2 rounded-[4px] border border-[var(--border-strong)] bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-subtle)] text-xs font-medium text-[var(--text-primary)] flex items-center justify-center gap-1.5 transition disabled:opacity-60"
          >
            <Sparkles className="w-3.5 h-3.5 text-[var(--status-pass)]" />
            <span>
              {authenticated
                ? `Dev Sandbox Activate: ${selectedPlan.title} (${priceDisplay})`
                : 'Sign In to Test Dev Sandbox Plan'}
            </span>
          </button>

          {!import.meta.env.PROD && (
            <div className="p-2.5 rounded-[4px] border border-dashed border-[var(--border-strong)] bg-[var(--bg-surface-subtle)] space-y-1.5">
              <div className="text-[10px] font-mono uppercase tracking-[0.06em] text-[var(--text-muted)]">
                DEV SANDBOX TIER SWITCHER (NON-PROD ONLY)
              </div>
              <div className="grid grid-cols-2 gap-1.5 text-[10.5px] font-mono">
                {(
                  [
                    { id: 'explorer', label: 'Free Explorer (500)', active: planTier === 'free' },
                    { id: 'event_pass', label: 'Event Pass (2,500)', active: planTier === 'event_pass' },
                    { id: 'pro_monthly', label: 'Venue Pro (2,500)', active: planTier === 'pro' },
                    { id: 'agency_monthly', label: 'Agency (5,000)', active: planTier === 'agency' },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    disabled={busy}
                    onClick={() => void handleDevTierSwitch(item.id, item.label)}
                    className={`px-2 py-1.5 rounded-[3px] border text-left transition ${
                      item.active
                        ? 'border-[var(--accent-thermal)] bg-[var(--bg-surface)] font-semibold text-[var(--text-primary)]'
                        : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        <form onSubmit={handleRedeem} className="flex gap-2 pt-2 border-t border-[var(--border-hairline)]">
          <input
            type="text"
            value={promoCode}
            onChange={(e) => setPromoCode(e.target.value)}
            placeholder="Have an institution or permit code?"
            className="flex-1 px-3 py-1.5 rounded well-concrete text-xs font-mono text-[var(--text-primary)]"
          />
          <button
            type="submit"
            disabled={busy || !promoCode.trim()}
            className="px-3 py-1.5 rounded border border-[var(--border-hairline)] well-concrete text-[11px] font-mono font-medium disabled:opacity-40"
          >
            Redeem
          </button>
        </form>

        <div className="flex items-start gap-2 text-[11px] text-[var(--text-muted)] pt-1">
          <ShieldCheck className="w-4 h-4 text-[var(--thermal-safe)] shrink-0 mt-0.5" />
          <span>
            Payments processed via PCI-DSS Level 1 encrypted checkout (Dodo / Razorpay). CrowdFlow never stores card or bank details.
          </span>
        </div>
      </div>
    </div>
  );
}
