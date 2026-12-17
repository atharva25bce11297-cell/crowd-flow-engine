import { ArrowLeft, FileText, Lock, RefreshCw, ShieldAlert } from 'lucide-react';
import {
  COMPANY_BRAND_NAME,
  ENGINEERING_DISCLAIMER,
  FZ_JUELICH_ATTRIBUTION,
  LEGAL_ENTITY_NAME,
  PCI_DSS_NOTICE,
  SUPPORT_EMAIL,
} from '../../constants/legal';
import { useSimStore } from '../../store/useSimStore';
import { BrandLogo } from '../BrandLogo';

export type LegalDocKind = 'terms' | 'privacy' | 'refunds';

interface LegalPageProps {
  doc: LegalDocKind;
}

/**
 * KYC-ready Legal Routes (/terms, /privacy, /refunds)
 * Architectural Daylight layout with clear typography, processor disclosures, and engineering boundary notice.
 */
export function LegalPage({ doc }: LegalPageProps) {
  const setPage = useSimStore((s) => s.setPage);

  const tabs: Array<{ id: LegalDocKind; page: 'TERMS' | 'PRIVACY' | 'REFUNDS'; label: string }> = [
    { id: 'terms', page: 'TERMS', label: 'Terms of Service' },
    { id: 'privacy', page: 'PRIVACY', label: 'Privacy Policy' },
    { id: 'refunds', page: 'REFUNDS', label: 'Refund Policy' },
  ];

  return (
    <div className="architectural-daylight min-h-screen w-full overflow-y-auto bg-[#F7F6F2] text-[#141413] flex flex-col">
      <header className="sticky top-0 z-20 h-16 border-b border-[#DFDCD3] bg-[#F7F6F2]/95 backdrop-blur-sm">
        <div className="max-w-[1040px] mx-auto h-full px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setPage('INTRO')}
              className="h-8 px-2.5 rounded-[4px] bg-[#FFFFFF] border border-[#DFDCD3] hover:border-[#141413] text-xs font-medium text-[#141413] flex items-center gap-1.5 transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Home</span>
            </button>
            <BrandLogo size={26} />
            <span className="text-xs uppercase tracking-[0.1em] font-semibold text-[#141413]">
              {COMPANY_BRAND_NAME} · Legal
            </span>
          </div>

          <nav aria-label="Legal documents" className="flex items-center gap-1.5">
            {tabs.map((t) => {
              const active = t.id === doc;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setPage(t.page)}
                  className={`px-3 py-1.5 rounded-[4px] text-xs font-medium transition-colors ${
                    active
                      ? 'bg-[#1E293B] text-[#FFFFFF] font-semibold'
                      : 'bg-[#FFFFFF] border border-[#DFDCD3] text-[#52504A] hover:text-[#141413]'
                  }`}
                >
                  {t.label}
                </button>
              );
            })}
          </nav>
        </div>
      </header>

      <main className="flex-1 max-w-[920px] w-full mx-auto px-6 py-10 space-y-6">
        {doc === 'terms' && (
          <article className="rounded-[8px] bg-[#FFFFFF] border border-[#DFDCD3] p-6 sm:p-8 space-y-6">
            <div className="border-b border-[#DFDCD3] pb-4 flex items-center gap-2.5">
              <FileText className="w-5 h-5 text-[#1E293B]" />
              <div>
                <div className="text-[11px] uppercase tracking-[0.06em] text-[#52504A]">
                  ROUTE /terms · EFFECTIVE DECEMBER 2026
                </div>
                <h1 className="text-2xl font-semibold tracking-[-0.025em] text-[#141413]">
                  Terms of Service
                </h1>
              </div>
            </div>

            <div className="p-4 rounded-[4px] border border-[#DFDCD3] bg-[#EFECE4] flex items-start gap-2.5 text-xs text-[#141413] leading-relaxed">
              <ShieldAlert className="w-4 h-4 text-[#1E293B] shrink-0 mt-0.5" />
              <div>
                <div className="text-[10.5px] uppercase tracking-[0.06em] text-[#141413] font-semibold mb-1">
                  Engineering Decision-Support &amp; Liability Disclaimer
                </div>
                <p className="text-[#52504A]">{ENGINEERING_DISCLAIMER}</p>
              </div>
            </div>

            <section className="space-y-2 text-sm text-[#52504A] leading-relaxed">
              <h2 className="text-base font-semibold text-[#141413]">1. Acceptable Use</h2>
              <p>
                CrowdFlow Engine is provided for architectural egress modeling, pre-event crowd planning, academic research, and engineering review. You may not reverse-engineer private Pro weights, bypass authentication or rate limits, upload malicious payloads, or represent simulation results as formal code-compliance certification or live emergency control.
              </p>
            </section>

            <section className="space-y-2 text-sm text-[#52504A] leading-relaxed">
              <h2 className="text-base font-semibold text-[#141413]">
                2. Subscriptions &amp; Billing (<span className="font-mono">$3/mo</span> USD |{' '}
                <span className="font-mono">₹200/mo</span> INR)
              </h2>
              <p>
                The Explorer tier stays free at <span className="font-mono">$0/mo</span> (or{' '}
                <span className="font-mono">₹0/mo</span>) for client-side analytical physics up to 500 agents. CrowdFlow Pro is billed on a recurring monthly subscription at <strong className="text-[#141413]">$3 USD/month</strong> (global) or <strong className="text-[#141413]">₹200 INR/month</strong> (India) to unlock the server-gated Neural SFM kernel, up to 2,500 simulated pedestrians, Topological Optimizer verification, automated blueprint tracing, unlimited venues/scenarios, and clean unwatermarked Safety Dossiers.
              </p>
              <p className="text-xs text-[#141413] font-medium">{PCI_DSS_NOTICE}</p>
            </section>

            <section className="space-y-2 text-sm text-[#52504A] leading-relaxed">
              <h2 className="text-base font-semibold text-[#141413]">
                3. Intellectual Property Boundary
              </h2>
              <p>
                The open-core {COMPANY_BRAND_NAME} client workspace is distributed under the Apache-2.0 License, alongside empirical fundamental diagram references from the {FZ_JUELICH_ATTRIBUTION.archiveName} ({FZ_JUELICH_ATTRIBUTION.license},{' '}
                <span className="font-mono">{FZ_JUELICH_ATTRIBUTION.archiveDoi}</span>). Proprietary server-side compute pipelines, hosted ONNX Neural Social Force Model weights, and brand marks remain the intellectual property of {LEGAL_ENTITY_NAME}. You retain full ownership of all uploaded floor plans and simulation manifests.
              </p>
            </section>

            <section className="space-y-2 text-sm text-[#52504A] leading-relaxed">
              <h2 className="text-base font-semibold text-[#141413]">
                4. Limitation of Liability
              </h2>
              <p>
                To the maximum extent permitted by applicable law, CrowdFlow Engine and its contributors are provided &ldquo;AS IS&rdquo; without warranties of merchantability, fitness for a particular regulatory approval, or non-infringement, and shall not be liable for indirect, incidental, consequential, or venue-operations damages arising from reliance on modeled approximations.
              </p>
            </section>
          </article>
        )}

        {doc === 'privacy' && (
          <article className="rounded-[8px] bg-[#FFFFFF] border border-[#DFDCD3] p-6 sm:p-8 space-y-6">
            <div className="border-b border-[#DFDCD3] pb-4 flex items-center gap-2.5">
              <Lock className="w-5 h-5 text-[#2E6F5E]" />
              <div>
                <div className="text-[11px] uppercase tracking-[0.06em] text-[#52504A]">
                  ROUTE /privacy · EFFECTIVE DECEMBER 2026
                </div>
                <h1 className="text-2xl font-semibold tracking-[-0.025em] text-[#141413]">
                  Privacy Policy
                </h1>
              </div>
            </div>

            <section className="space-y-2 text-sm text-[#52504A] leading-relaxed">
              <h2 className="text-base font-semibold text-[#141413]">1. Data We Collect</h2>
              <ul className="list-disc pl-5 space-y-1">
                <li>
                  <strong className="text-[#141413]">Account Information:</strong> Email address, display name, and Argon2id salted password hash when you register an account.
                </li>
                <li>
                  <strong className="text-[#141413]">Session Cookies:</strong> Strictly necessary HTTP-only encrypted session cookies used to maintain authenticated Pro entitlements and CSRF/security controls.
                </li>
                <li>
                  <strong className="text-[#141413]">Uploaded Blueprints &amp; Saved Venues:</strong> Floor plan images and saved scenario manifests you explicitly upload or save to your workspace, encrypted at rest using Fernet symmetric encryption.
                </li>
              </ul>
            </section>

            <section className="space-y-2 text-sm text-[#52504A] leading-relaxed">
              <h2 className="text-base font-semibold text-[#141413]">
                2. Third-Party Subprocessors &amp; PCI-DSS Scope
              </h2>
              <p>
                CrowdFlow Engine integrates strictly with vetted processors for billing and abuse prevention:
              </p>
              <ul className="list-disc pl-5 space-y-1">
                <li><strong className="text-[#141413]">Dodo Payments</strong> (global USD checkout and subscription webhooks)</li>
                <li><strong className="text-[#141413]">Razorpay</strong> (India INR / UPI checkout and subscription webhooks)</li>
                <li><strong className="text-[#141413]">Cloudflare Turnstile</strong> (managed bot mitigation on signup and login forms)</li>
              </ul>
              <p className="text-xs text-[#141413] font-medium">{PCI_DSS_NOTICE}</p>
            </section>

            <section className="space-y-2 text-sm text-[#52504A] leading-relaxed">
              <h2 className="text-base font-semibold text-[#141413]">
                3. Cloudflare Turnstile Privacy Addendum
              </h2>
              <p>
                We use Cloudflare Turnstile in Managed mode on authentication forms to distinguish human operators from automated abuse without intrusive CAPTCHA puzzles or advertising trackers. When you open the sign-in or registration dialog, Cloudflare evaluates browser and network integrity signals in accordance with the{' '}
                <a
                  href="https://www.cloudflare.com/privacypolicy/"
                  target="_blank"
                  rel="noreferrer"
                  className="underline text-[#141413]"
                >
                  Cloudflare Privacy Policy
                </a>{' '}
                and Turnstile terms. No cross-site advertising cookies or third-party behavioral profiles are created by CrowdFlow Engine.
              </p>
            </section>

            <section className="space-y-2 text-sm text-[#52504A] leading-relaxed">
              <h2 className="text-base font-semibold text-[#141413]">
                4. Data Retention &amp; GDPR / India DPDP Deletion Rights
              </h2>
              <p>
                Local guest runs execute entirely inside your browser without silent server upload. Account profiles and saved venues are retained while your account remains active. Under the EU General Data Protection Regulation (GDPR) and India Digital Personal Data Protection Act (DPDP Act), you may request access, export, correction, or complete deletion of your account and stored blueprints at any time by emailing{' '}
                <a href={`mailto:${SUPPORT_EMAIL}`} className="underline text-[#141413]">
                  {SUPPORT_EMAIL}
                </a>{' '}
                from your registered address. Verified deletion requests are completed within 15 business days.
              </p>
            </section>
          </article>
        )}

        {doc === 'refunds' && (
          <article className="rounded-[8px] bg-[#FFFFFF] border border-[#DFDCD3] p-6 sm:p-8 space-y-6">
            <div className="border-b border-[#DFDCD3] pb-4 flex items-center gap-2.5">
              <RefreshCw className="w-5 h-5 text-[#1E293B]" />
              <div>
                <div className="text-[11px] uppercase tracking-[0.06em] text-[#52504A]">
                  ROUTE /refunds · EFFECTIVE DECEMBER 2026
                </div>
                <h1 className="text-2xl font-semibold tracking-[-0.025em] text-[#141413]">
                  Refund &amp; Cancellation Policy
                </h1>
              </div>
            </div>

            <section className="space-y-2 text-sm text-[#52504A] leading-relaxed">
              <h2 className="text-base font-semibold text-[#141413]">
                1. 7-Day Pro Refund Guarantee
              </h2>
              <p>
                CrowdFlow Pro subscriptions (<span className="font-mono">$3/mo</span> USD via Dodo Payments or <span className="font-mono">₹200/mo</span> INR via Razorpay) are eligible for a full refund within <strong className="text-[#141413]">7 calendar days</strong> of initial purchase or renewal if the Pro features were not materially used or if you experienced an unresolved technical issue preventing Neural SFM or Dossier export access.
              </p>
            </section>

            <section className="space-y-2 text-sm text-[#52504A] leading-relaxed">
              <h2 className="text-base font-semibold text-[#141413]">
                2. Instant Self-Serve Cancellation
              </h2>
              <p>
                You may cancel your subscription at any time from your account billing portal. Cancellation takes effect immediately against future billing cycles—you will never be charged again, and your Pro access continues cleanly until the end of the current paid monthly period.
              </p>
            </section>

            <section className="space-y-2 text-sm text-[#52504A] leading-relaxed">
              <h2 className="text-base font-semibold text-[#141413]">
                3. How to Request a Refund
              </h2>
              <p>
                Email{' '}
                <a href={`mailto:${SUPPORT_EMAIL}`} className="underline text-[#141413]">
                  {SUPPORT_EMAIL}
                </a>{' '}
                with your registered account email and payment receipt or transaction ID (Dodo Payments or Razorpay). Approved refunds are issued back to the original payment method within 5–7 business days.
              </p>
              <p className="text-xs text-[#52504A]">{PCI_DSS_NOTICE}</p>
            </section>
          </article>
        )}
      </main>

      <footer className="border-t border-[#DFDCD3] bg-[#EFECE4] py-5">
        <div className="max-w-[920px] mx-auto px-6 space-y-1.5 text-[11px] text-[#52504A]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold text-[#141413]">
              {COMPANY_BRAND_NAME.toUpperCase()} · SUPPORT: {SUPPORT_EMAIL}
            </span>
            <span>{PCI_DSS_NOTICE}</span>
          </div>
          <p>{ENGINEERING_DISCLAIMER}</p>
          <p>{FZ_JUELICH_ATTRIBUTION.shortText}</p>
        </div>
      </footer>
    </div>
  );
}
