import { ArrowRight, LogIn, ShieldCheck } from 'lucide-react';
import { lazy, Suspense } from 'react';
import { useEntitlementStore } from '../../store/useEntitlementStore';
import { useSimStore } from '../../store/useSimStore';
import { HeroModelerFallback } from './HeroModelerFallback';

const Hero3DModeler = lazy(() => import('./Hero3DModeler'));

interface HeroSectionProps {
  onOpenWorkspace: () => void;
}

/**
 * Product-Led B2B SaaS Hero Section (5 cols outcome-first copy + 7 cols interactive 3D venue modeler).
 */
export function HeroSection({ onOpenWorkspace }: HeroSectionProps) {
  const openAuthModal = useSimStore((s) => s.openAuthModal);
  const authenticated = useEntitlementStore((s) => s.authenticated);
  const openUpgradeModal = useEntitlementStore((s) => s.openUpgradeModal);

  return (
    <section id="platform" className="max-w-[1440px] mx-auto px-4 sm:px-6 xl:px-12 py-8 lg:py-12">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-8 items-center">
        {/* Left Column (5 cols): Outcome-First Commercial Copy */}
        <div className="lg:col-span-5 space-y-5">
          <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-[3px] bg-[#EFECE4] border border-[#DFDCD3] text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[#52504A]">
            <span className="w-1.5 h-1.5 rounded-full bg-[#2E6F5E]" aria-hidden="true" />
            <span>3D CROWD SAFETY &amp; COMPLIANCE PLATFORM</span>
          </div>

          <h1 className="text-3xl sm:text-4xl lg:text-[42px] font-semibold tracking-[-0.025em] leading-[1.08] text-[#141413]">
            Design Safe Crowds. Get Permits Approved Faster.
          </h1>

          <p className="text-sm sm:text-[15px] text-[#52504A] leading-relaxed max-w-[46ch]">
            Model your venue in 3D, test real rental barricades before setup, and export India Police
            NOC, UK Martyn&apos;s Law, and tape-measure crew field sheets in minutes.
          </p>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              onClick={onOpenWorkspace}
              className="px-4 py-2.5 rounded-[4px] bg-[#1E293B] hover:bg-[#0F172A] text-[#FFFFFF] text-xs sm:text-sm font-semibold inline-flex items-center gap-2 transition-colors"
            >
              <span>Start Free Workspace</span>
              <ArrowRight className="w-4 h-4" />
            </button>

            {authenticated ? (
              <button
                type="button"
                onClick={() => openUpgradeModal()}
                className="px-4 py-2.5 rounded-[4px] border border-[#DFDCD3] bg-[#FFFFFF] hover:border-[#141413] text-[#141413] text-xs sm:text-sm font-medium inline-flex items-center gap-2 transition-colors"
              >
                <ShieldCheck className="w-4 h-4 text-[#2E6F5E]" />
                <span>Account &amp; Plan</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() =>
                  openAuthModal(
                    'INTRO',
                    'Sign up or sign in to save venues, unlock 2,500+ agents, and export compliance PDFs.',
                    'REGISTER'
                  )
                }
                className="px-4 py-2.5 rounded-[4px] border border-[#DFDCD3] bg-[#FFFFFF] hover:border-[#141413] text-[#141413] text-xs sm:text-sm font-medium inline-flex items-center gap-2 transition-colors"
              >
                <LogIn className="w-3.5 h-3.5 text-[#52504A]" />
                <span>Sign Up / Log In</span>
              </button>
            )}
          </div>

          <p className="text-xs font-medium text-[#52504A] leading-snug">
            Free sandbox · Single-Event Permit Pass{' '}
            <span className="font-mono font-semibold text-[#141413]">₹399 / $9</span> · No credit
            card required
          </p>
        </div>

        {/* Right Column (7 cols): Lazy-Loaded Interactive 3D Architectural Modeler */}
        <div className="lg:col-span-7">
          <Suspense fallback={<HeroModelerFallback />}>
            <Hero3DModeler />
          </Suspense>
        </div>
      </div>
    </section>
  );
}
