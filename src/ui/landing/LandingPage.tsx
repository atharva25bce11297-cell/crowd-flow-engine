import { X } from 'lucide-react';
import { useState } from 'react';
import {
  ENGINEERING_DISCLAIMER,
  FZ_JUELICH_ATTRIBUTION,
  PCI_DSS_NOTICE,
  SUPPORT_EMAIL,
} from '../../constants/legal';
import { useProjectStore } from '../../store/useProjectStore';
import { useSimStore } from '../../store/useSimStore';
import { BuyerDoorsSection } from './BuyerDoorsSection';
import { HeroSection } from './HeroSection';
import { LandingNav } from './LandingNav';
import { PricingSection } from './PricingSection';
import { ProductShowcaseSection } from './ProductShowcaseSection';
import { StandardsStrip } from './StandardsStrip';

export interface LandingPageProps {
  onOpenBlueprintModal?: () => void;
  onLaunchPreset: (presetId: string) => void;
  onReplayIntro?: () => void;
}

/**
 * Scrollable B2B Commercial Product Site (/).
 * Architectural Daylight theme (#F7F6F2 paper, #FFFFFF sheets, #EFECE4 secondary bands).
 */
export function LandingPage({
  onLaunchPreset,
  onReplayIntro,
}: LandingPageProps) {
  const setPage = useSimStore((s) => s.setPage);
  const selectPreset = useSimStore((s) => s.selectPreset);
  const setActiveProject = useProjectStore((s) => s.setActiveProject);

  const [pilotOpen, setPilotOpen] = useState(false);
  const [pilotEmail, setPilotEmail] = useState('');
  const [pilotVenue, setPilotVenue] = useState('');
  const [pilotSubmitted, setPilotSubmitted] = useState(false);

  const handleOpenWorkspace = (targetPage: 'VENUES' | 'TWIN' | 'GEAR' | 'REPORTS' = 'VENUES') => {
    setPage(targetPage);
  };

  const handleLaunchTemplate = (
    projectId: string,
    presetId: string,
    targetPage: 'TWIN' | 'REPORTS' = 'TWIN'
  ) => {
    setActiveProject(projectId);
    if (targetPage === 'REPORTS') {
      selectPreset(presetId);
      setPage('REPORTS');
    } else {
      onLaunchPreset(presetId);
    }
  };

  return (
    <div
      id="top"
      className="architectural-daylight min-h-screen w-full overflow-x-hidden overflow-y-auto bg-[#F7F6F2] text-[#141413]"
    >
      <LandingNav onOpenWorkspace={() => handleOpenWorkspace('VENUES')} />

      <main>
        <HeroSection onOpenWorkspace={() => handleOpenWorkspace('VENUES')} />

        <ProductShowcaseSection onOpenWorkspace={(target) => handleOpenWorkspace(target ?? 'TWIN')} />

        <BuyerDoorsSection onLaunchTemplate={handleLaunchTemplate} />

        <PricingSection
          onOpenWorkspace={() => handleOpenWorkspace('VENUES')}
          onBookPilot={() => {
            setPilotSubmitted(false);
            setPilotOpen(true);
          }}
        />

        <StandardsStrip />
      </main>

      <footer className="border-t border-[#DFDCD3] bg-[#EFECE4] py-8">
        <div className="max-w-[1440px] mx-auto px-6 xl:px-12 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-4 text-xs text-[#52504A]">
            <span className="font-semibold tracking-[0.04em] text-[#141413] uppercase">
              CROWDFLOW ENGINE · PEDESTRIAN DYNAMICS &amp; EGRESS ENGINEERING WORKSPACE
            </span>
            <div className="flex flex-wrap items-center gap-4">
              <button
                type="button"
                onClick={() => setPage('VALIDATION')}
                className="hover:text-[#141413] transition-colors"
              >
                Validation Lab
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveProject('proj-railway-fob');
                  selectPreset('railway-platform-fob');
                  setPage('TWIN');
                }}
                className="hover:text-[#141413] transition-colors"
              >
                Open Sample in 3D Twin
              </button>
              <a
                href="/terms"
                onClick={(e) => {
                  e.preventDefault();
                  setPage('TERMS');
                }}
                className="hover:text-[#141413] transition-colors"
              >
                Terms
              </a>
              <a
                href="/privacy"
                onClick={(e) => {
                  e.preventDefault();
                  setPage('PRIVACY');
                }}
                className="hover:text-[#141413] transition-colors"
              >
                Privacy
              </a>
              <a
                href="/refunds"
                onClick={(e) => {
                  e.preventDefault();
                  setPage('REFUNDS');
                }}
                className="hover:text-[#141413] transition-colors"
              >
                Refunds
              </a>
              <a
                href={`mailto:${SUPPORT_EMAIL}`}
                className="hover:text-[#141413] transition-colors"
              >
                {SUPPORT_EMAIL}
              </a>
              {onReplayIntro && (
                <button
                  type="button"
                  onClick={onReplayIntro}
                  className="hover:text-[#141413] transition-colors"
                >
                  Replay Intro
                </button>
              )}
            </div>
          </div>

          <div className="space-y-1.5 text-[11px] text-[#52504A] leading-relaxed border-t border-[#DFDCD3] pt-3">
            <p>{ENGINEERING_DISCLAIMER}</p>
            <p>
              Empirical calibration:{' '}
              <a
                href={FZ_JUELICH_ATTRIBUTION.archiveUrl}
                target="_blank"
                rel="noreferrer"
                className="underline hover:text-[#141413]"
              >
                {FZ_JUELICH_ATTRIBUTION.archiveName}
              </a>{' '}
              (<span className="font-mono">{FZ_JUELICH_ATTRIBUTION.archiveDoi}</span>),{' '}
              {FZ_JUELICH_ATTRIBUTION.institution}, licensed under{' '}
              <a
                href={FZ_JUELICH_ATTRIBUTION.licenseUrl}
                target="_blank"
                rel="noreferrer"
                className="underline hover:text-[#141413]"
              >
                {FZ_JUELICH_ATTRIBUTION.license}
              </a>
              .
            </p>
            <p className="text-[#52504A]">{PCI_DSS_NOTICE}</p>
          </div>
        </div>
      </footer>

      {/* Book Pilot Demo Modal */}
      {pilotOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Book Pilot Demo"
          className="fixed inset-0 z-50 bg-[#141413]/45 backdrop-blur-[2px] flex items-center justify-center p-4"
        >
          <div className="w-full max-w-md rounded-[8px] bg-[#FFFFFF] border border-[#DFDCD3] p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#52504A]">
                ENTERPRISE &amp; SAFETY PRO PILOT
              </div>
              <button
                type="button"
                aria-label="Close modal"
                onClick={() => setPilotOpen(false)}
                className="p-1 rounded hover:bg-[#EFECE4] text-[#52504A]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {pilotSubmitted ? (
              <div className="space-y-4">
                <h3 className="text-lg font-semibold text-[#141413]">Pilot Workspace Ready</h3>
                <p className="text-xs text-[#52504A] leading-relaxed">
                  We recorded your inquiry for{' '}
                  <strong className="text-[#141413]">{pilotVenue || 'your facility'}</strong>.
                  Launch the 3D Control-Room Twin immediately to audit all 4 preloaded case studies.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setPilotOpen(false);
                    setPage('TWIN');
                  }}
                  className="w-full py-2.5 rounded-[4px] bg-[#1E293B] hover:bg-[#0F172A] text-[#FFFFFF] text-xs font-semibold transition-colors"
                >
                  Enter 3D Control-Room Twin
                </button>
              </div>
            ) : (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  setPilotSubmitted(true);
                }}
                className="space-y-3"
              >
                <h3 className="text-lg font-semibold text-[#141413]">
                  Schedule Guided Venue Audit
                </h3>
                <p className="text-xs text-[#52504A] leading-relaxed">
                  Test your own stadium, transit concourse, or festival blueprint with deterministic
                  seed exports and RSET/ASET compliance reports.
                </p>
                <input
                  type="email"
                  required
                  placeholder="Work email (e.g. safety@venue.org)"
                  value={pilotEmail}
                  onChange={(e) => setPilotEmail(e.target.value)}
                  className="w-full h-9 px-3 rounded-[4px] bg-[#F7F6F2] border border-[#DFDCD3] text-xs text-[#141413] focus:outline-none focus:border-[#1E293B]"
                />
                <input
                  type="text"
                  required
                  placeholder="Venue / Organization name"
                  value={pilotVenue}
                  onChange={(e) => setPilotVenue(e.target.value)}
                  className="w-full h-9 px-3 rounded-[4px] bg-[#F7F6F2] border border-[#DFDCD3] text-xs text-[#141413] focus:outline-none focus:border-[#1E293B]"
                />
                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="submit"
                    className="flex-1 py-2.5 rounded-[4px] bg-[#1E293B] hover:bg-[#0F172A] text-[#FFFFFF] text-xs font-semibold transition-colors"
                  >
                    Request Pilot Access
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPilotOpen(false);
                      setPage('TWIN');
                    }}
                    className="px-3.5 py-2.5 rounded-[4px] bg-[#EFECE4] border border-[#DFDCD3] hover:border-[#141413] text-xs font-medium text-[#141413] transition-colors"
                  >
                    Open Live Demo
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
