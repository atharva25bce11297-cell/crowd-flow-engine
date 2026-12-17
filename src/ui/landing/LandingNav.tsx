import { ArrowRight, LogIn, UserCheck } from 'lucide-react';
import { planTierLabel, useEntitlementStore } from '../../store/useEntitlementStore';
import { useSimStore } from '../../store/useSimStore';
import { BrandLogo } from '../BrandLogo';

interface LandingNavProps {
  onOpenWorkspace: () => void;
}

/**
 * Clean sticky 64px Commercial B2B Top Navigation Bar (Architectural Daylight).
 * Keeps center navigation to 3 focused anchors (Product, Solutions, Pricing)
 * with direct Log In / Start Free (or signed-in account pill + Open Workspace ->).
 */
export function LandingNav({ onOpenWorkspace }: LandingNavProps) {
  const openAuthModal = useSimStore((s) => s.openAuthModal);
  const authenticated = useEntitlementStore((s) => s.authenticated);
  const user = useEntitlementStore((s) => s.user);
  const planTier = useEntitlementStore((s) => s.planTier);
  const openUpgradeModal = useEntitlementStore((s) => s.openUpgradeModal);

  const scrollTo = (id: string) => {
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <header className="sticky top-0 z-40 h-16 border-b border-[#DFDCD3] bg-[#F7F6F2]/95 backdrop-blur-sm">
      <div className="max-w-[1440px] mx-auto h-full px-4 sm:px-6 xl:px-12 flex items-center justify-between gap-2 sm:gap-4">
        <a
          href="#top"
          onClick={(e) => {
            e.preventDefault();
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          className="flex items-center gap-2.5 shrink-0"
        >
          <BrandLogo size={26} />
          <span className="text-xs sm:text-sm font-semibold tracking-[0.08em] text-[#141413] uppercase">
            CROWDFLOW
          </span>
        </a>

        <nav
          aria-label="Primary navigation"
          className="hidden md:flex items-center gap-7 text-xs font-medium text-[#52504A]"
        >
          <button
            type="button"
            onClick={() => scrollTo('product')}
            className="hover:text-[#141413] transition-colors"
          >
            Product
          </button>
          <button
            type="button"
            onClick={() => scrollTo('solutions')}
            className="hover:text-[#141413] transition-colors"
          >
            Solutions
          </button>
          <button
            type="button"
            onClick={() => scrollTo('pricing')}
            className="hover:text-[#141413] transition-colors"
          >
            Pricing
          </button>
        </nav>

        <div className="flex items-center gap-2 shrink-0">
          {authenticated && user ? (
            <>
              <button
                type="button"
                onClick={() => openUpgradeModal()}
                className="inline-flex items-center gap-1.5 px-2 sm:px-2.5 py-1.5 rounded-[4px] bg-[#FFFFFF] border border-[#DFDCD3] hover:border-[#141413] text-[11px] sm:text-xs font-medium text-[#141413] transition-colors max-w-[104px] sm:max-w-[170px]"
                title="Manage account & plan"
              >
                <UserCheck className="w-3.5 h-3.5 text-[#2E6F5E] shrink-0" />
                <span className="truncate">{user.display_name}</span>
                <span className="hidden sm:inline px-1.5 py-0.5 rounded-[2px] bg-[#EFECE4] text-[9.5px] font-mono font-semibold text-[#52504A] shrink-0">
                  {planTierLabel(planTier)}
                </span>
              </button>
              <button
                type="button"
                onClick={onOpenWorkspace}
                className="px-2.5 sm:px-4 py-1.5 sm:py-2 rounded-[4px] bg-[#1E293B] hover:bg-[#0F172A] text-[#FFFFFF] text-[11px] sm:text-xs font-semibold inline-flex items-center gap-1 sm:gap-1.5 transition-colors whitespace-nowrap"
              >
                <span className="sm:hidden">Workspace</span>
                <span className="hidden sm:inline">Open Workspace</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() =>
                  openAuthModal(
                    'INTRO',
                    'Sign in to sync saved venues, Chaos Audits, and compliance passes.',
                    'LOGIN'
                  )
                }
                className="px-3 py-1.5 sm:py-2 rounded-[4px] bg-[#FFFFFF] border border-[#DFDCD3] hover:border-[#141413] text-[11px] sm:text-xs font-medium text-[#141413] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
              >
                <LogIn className="w-3.5 h-3.5 text-[#52504A]" />
                <span>Log In</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  openAuthModal(
                    'INTRO',
                    'Create your free CrowdFlow operator profile — no credit card required.',
                    'REGISTER'
                  )
                }
                className="px-3 sm:px-4 py-1.5 sm:py-2 rounded-[4px] bg-[#1E293B] hover:bg-[#0F172A] text-[#FFFFFF] text-[11px] sm:text-xs font-semibold transition-colors whitespace-nowrap"
              >
                Start Free
              </button>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
