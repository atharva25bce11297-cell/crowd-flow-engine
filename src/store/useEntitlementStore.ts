import { create } from 'zustand';
import { fetchBillingMe } from '../services/api';
import { BillingPlanId, EntitlementLimits, PlanTier, UserProfile } from '../types';

export function isPaidPlanTier(tier: PlanTier): boolean {
  return tier === 'event_pass' || tier === 'pro' || tier === 'agency';
}

export function planTierLabel(tier: PlanTier): string {
  if (tier === 'agency') return 'AGENCY';
  if (tier === 'event_pass') return 'EVENT PASS';
  if (tier === 'pro') return 'PRO';
  return 'FREE';
}

const FREE_LIMITS: EntitlementLimits = {
  max_agents: 500,
  max_venues: 1,
  neural_sfm: false,
  topological_optimizer: false,
  auto_blueprint_trace: false,
  unlimited_scenarios: false,
  clean_dossier: false,
  chaos_audit: false,
  byoi_and_threshold: false,
  compliance_packets: false,
  live_marshal_qr: false,
  white_label_dossier: false,
  share_review_links: false,
  export_telemetry_data: false,
  canUploadCustomBlueprint: false,
  canUseNeuralSfm: false,
  canRunChaosAudit: false,
  canUseFullByoiAndThreshold: false,
  canAccessCompliancePackets: false,
  canLaunchLiveQr: false,
  canShareReviewLinks: false,
  canWhiteLabelBrand: false,
  canExportTelemetryData: false,
};

function syncSimWithEntitlement(
  limits: EntitlementLimits,
  user: UserProfile | null
): void {
  if (typeof window === 'undefined') return;
  void import('./useSimStore').then(({ useSimStore, simEngine }) => {
    const ss = useSimStore.getState();
    ss.setUser(user);
    ss.syncEntitlementCapabilities(limits.max_agents, Boolean(limits.neural_sfm));
    if (user && limits.neural_sfm) {
      void simEngine.neuralSfm.init(true);
    }
  });
}

// Module-level singleton promise to deduplicate concurrent GET /api/billing/me calls
let inFlightBillingRefresh: Promise<void> | null = null;

export interface EntitlementState {
  initialized: boolean;
  hasInitialized: boolean;
  loading: boolean;
  authenticated: boolean;
  user: UserProfile | null;
  planTier: PlanTier;
  status: 'active' | 'past_due' | 'canceled' | 'inactive';
  currency: 'USD' | 'INR';
  provider: 'dodo' | 'razorpay' | null;
  currentPeriodEnd: string | null;
  limits: EntitlementLimits;
  upgradeModalOpen: boolean;
  upgradeReason: string | null;
  preferredBillingPlan: BillingPlanId;
  billingNotice: string | null;

  setCurrency: (currency: 'USD' | 'INR') => void;
  setPreferredBillingPlan: (planId: BillingPlanId) => void;
  openUpgradeModal: (reason?: string, planId?: BillingPlanId) => void;
  closeUpgradeModal: () => void;
  clearBillingNotice: () => void;
  refreshEntitlement: (force?: boolean) => Promise<void>;
  resetEntitlement: () => void;
}

export const useEntitlementStore = create<EntitlementState>((set, get) => ({
  initialized: false,
  hasInitialized: false,
  loading: false,
  authenticated: false,
  user: null,
  planTier: 'free',
  status: 'inactive',
  currency: 'USD',
  provider: null,
  currentPeriodEnd: null,
  limits: FREE_LIMITS,
  upgradeModalOpen: false,
  upgradeReason: null,
  preferredBillingPlan: 'event_pass',
  billingNotice: null,

  setCurrency: (currency) => set({ currency }),

  setPreferredBillingPlan: (planId) => set({ preferredBillingPlan: planId }),

  openUpgradeModal: (reason, planId) =>
    set((s) => ({
      upgradeModalOpen: true,
      upgradeReason: reason ?? null,
      preferredBillingPlan: planId ?? s.preferredBillingPlan,
    })),

  closeUpgradeModal: () => set({ upgradeModalOpen: false, upgradeReason: null }),

  clearBillingNotice: () => set({ billingNotice: null }),

  resetEntitlement: () => {
    set({
      initialized: true,
      hasInitialized: true,
      loading: false,
      authenticated: false,
      user: null,
      planTier: 'free',
      status: 'inactive',
      provider: null,
      currentPeriodEnd: null,
      limits: FREE_LIMITS,
    });
    syncSimWithEntitlement(FREE_LIMITS, null);
  },

  refreshEntitlement: async (force = false) => {
    const isReturnRedirect =
      typeof window !== 'undefined' &&
      new URLSearchParams(window.location.search).get('billing') === 'return';

    if (!force && !isReturnRedirect && get().hasInitialized) {
      return;
    }

    if (inFlightBillingRefresh) {
      return inFlightBillingRefresh;
    }

    const prevTier = get().planTier;

    inFlightBillingRefresh = (async () => {
      set({ loading: true });
      try {
        // Strip generic billing flag from URL without trusting it to grant Pro
        if (typeof window !== 'undefined' && window.location.search.includes('billing=')) {
          const url = new URL(window.location.href);
          url.searchParams.delete('billing');
          window.history.replaceState({}, '', url.pathname + url.search + url.hash);
        }

        const res = await fetchBillingMe();
        if (!res || !res.authenticated) {
          set({
            initialized: true,
            hasInitialized: true,
            loading: false,
            authenticated: false,
            user: null,
            planTier: 'free',
            status: 'inactive',
            provider: null,
            currentPeriodEnd: null,
            limits: FREE_LIMITS,
            billingNotice: isReturnRedirect
              ? 'Sign in to verify your payment webhook status.'
              : null,
          });
          syncSimWithEntitlement(FREE_LIMITS, null);
          return;
        }

        const resolvedTier: PlanTier =
          res.entitlement.status === 'active' && isPaidPlanTier(res.entitlement.plan_tier)
            ? res.entitlement.plan_tier
            : 'free';
        const isPaid = isPaidPlanTier(resolvedTier);
        const mergedLimits: EntitlementLimits = {
          ...FREE_LIMITS,
          ...res.entitlement.limits,
        };
        const upgradedJustNow = prevTier !== resolvedTier && isPaid;
        const unlockBanner =
          resolvedTier === 'agency'
            ? 'Agency Active — 5,000 agents, Neural SFM, White-Label Branding, Shareable /review links & Raw Telemetry unlocked.'
            : resolvedTier === 'event_pass'
            ? 'Event Pass Active — 2,500 agents, Neural SFM, Chaos Audit, Full BYOI, Compliance PDFs & Live QR unlocked.'
            : isPaid
            ? `${planTierLabel(resolvedTier)} Active — 2,500 agents, Neural SFM, Chaos Audit, Full BYOI, Compliance PDFs & Live QR unlocked.`
            : null;
        set({
          initialized: true,
          hasInitialized: true,
          loading: false,
          authenticated: true,
          user: res.user,
          planTier: resolvedTier,
          status: res.entitlement.status,
          currency: res.entitlement.currency,
          provider: res.entitlement.provider,
          currentPeriodEnd: res.entitlement.current_period_end,
          limits: mergedLimits,
          billingNotice: isReturnRedirect
            ? isPaid
              ? `CrowdFlow ${planTierLabel(resolvedTier)} verified active via webhook.`
              : 'Checkout completed. Waiting for payment gateway webhook confirmation...'
            : upgradedJustNow
            ? unlockBanner
            : null,
        });
        syncSimWithEntitlement(mergedLimits, res.user);
      } catch {
        set({
          initialized: true,
          hasInitialized: true,
          loading: false,
        });
      } finally {
        inFlightBillingRefresh = null;
      }
    })();

    return inFlightBillingRefresh;
  },
}));
