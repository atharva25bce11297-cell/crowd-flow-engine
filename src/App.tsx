import { lazy, Suspense, useState } from 'react';
import { VENUE_PRESETS } from './presets/venues';
import { useSimStore } from './store/useSimStore';
import { AuthModal } from './ui/AuthModal';
import { UpgradeModal } from './ui/billing/UpgradeModal';
import { LandingPage } from './ui/landing/LandingPage';
import { AppShell } from './ui/shell/AppShell';

const TwinWorkspace = lazy(() => import('./ui/twin/TwinWorkspace'));
const SetupWorkbench = lazy(() =>
  import('./ui/setup/SetupWorkbench').then((m) => ({ default: m.SetupWorkbench }))
);
const VenuePortfolioHub = lazy(() =>
  import('./ui/hub/VenuePortfolioHub').then((m) => ({ default: m.VenuePortfolioHub }))
);
const GearBudgetView = lazy(() =>
  import('./ui/hub/GearBudgetView').then((m) => ({ default: m.GearBudgetView }))
);
const ScenarioCompareView = lazy(() =>
  import('./ui/hub/ScenarioCompareView').then((m) => ({ default: m.ScenarioCompareView }))
);
const ReportsCenterView = lazy(() =>
  import('./ui/hub/ReportsCenterView').then((m) => ({ default: m.ReportsCenterView }))
);
const MethodologyLab = lazy(() =>
  import('./ui/methodology/MethodologyLab').then((m) => ({ default: m.MethodologyLab }))
);
const DashboardPage = lazy(() =>
  import('./ui/DashboardPage').then((m) => ({ default: m.DashboardPage }))
);
const LegalPage = lazy(() =>
  import('./ui/legal/LegalPage').then((m) => ({ default: m.LegalPage }))
);
const LiveMarshalPage = lazy(() =>
  import('./ui/live/LiveMarshalPage').then((m) => ({ default: m.LiveMarshalPage }))
);
const ReviewDossierPage = lazy(() =>
  import('./ui/review/ReviewDossierPage').then((m) => ({ default: m.ReviewDossierPage }))
);
const LaunchAnimation = lazy(() =>
  import('./ui/LaunchAnimation').then((m) => ({ default: m.LaunchAnimation }))
);

function RouteLoadingFallback({ label = 'Loading workspace module...' }: { label?: string }) {
  return (
    <div className="w-full h-full flex items-center justify-center bg-[var(--bg-canvas)] text-[var(--text-secondary)]">
      <div className="px-4 py-2.5 rounded-[4px] panel-concrete text-xs font-mono tracking-wide">
        {label}
      </div>
    </div>
  );
}

export function App() {
  const currentPage = useSimStore((s) => s.currentPage);
  const setPage = useSimStore((s) => s.setPage);
  const selectPreset = useSimStore((s) => s.selectPreset);
  const [showSplash, setShowSplash] = useState(false);

  if (showSplash) {
    return (
      <Suspense fallback={<RouteLoadingFallback label="Loading intro sequence..." />}>
        <LaunchAnimation onComplete={() => setShowSplash(false)} />
      </Suspense>
    );
  }

  if (currentPage === 'LIVE') {
    return (
      <Suspense fallback={<RouteLoadingFallback label="Loading Zero-Camera Gate Counter..." />}>
        <LiveMarshalPage />
      </Suspense>
    );
  }

  if (currentPage === 'REVIEW') {
    return (
      <Suspense fallback={<RouteLoadingFallback label="Loading Client Safety Review..." />}>
        <ReviewDossierPage />
      </Suspense>
    );
  }

  if (currentPage === 'TERMS' || currentPage === 'PRIVACY' || currentPage === 'REFUNDS') {
    const doc =
      currentPage === 'TERMS' ? 'terms' : currentPage === 'PRIVACY' ? 'privacy' : 'refunds';
    return (
      <>
        <Suspense fallback={<RouteLoadingFallback label="Loading policy..." />}>
          <LegalPage doc={doc} />
        </Suspense>
        <AuthModal />
        <UpgradeModal />
      </>
    );
  }

  if (currentPage === 'INTRO') {
    return (
      <>
        <LandingPage
          onOpenBlueprintModal={() => setPage('STUDIO')}
          onLaunchPreset={(presetId) => {
            selectPreset(presetId || VENUE_PRESETS[0].id);
            setPage('TWIN');
          }}
          onReplayIntro={() => setShowSplash(true)}
        />
        <AuthModal />
        <UpgradeModal />
      </>
    );
  }

  if (currentPage === 'VENUES') {
    return (
      <AppShell>
        <Suspense fallback={<RouteLoadingFallback label="Loading venue portfolio..." />}>
          <VenuePortfolioHub />
        </Suspense>
        <AuthModal />
        <UpgradeModal />
      </AppShell>
    );
  }

  if (currentPage === 'STUDIO' || currentPage === 'SETUP') {
    return (
      <AppShell>
        <Suspense fallback={<RouteLoadingFallback label="Loading Blueprint Studio..." />}>
          <SetupWorkbench />
        </Suspense>
        <AuthModal />
        <UpgradeModal />
      </AppShell>
    );
  }

  if (currentPage === 'GEAR') {
    return (
      <AppShell>
        <Suspense fallback={<RouteLoadingFallback label="Loading Gear & Budget..." />}>
          <GearBudgetView />
        </Suspense>
        <AuthModal />
        <UpgradeModal />
      </AppShell>
    );
  }

  if (currentPage === 'COMPARE') {
    return (
      <AppShell>
        <Suspense fallback={<RouteLoadingFallback label="Loading Scenario Compare..." />}>
          <ScenarioCompareView />
        </Suspense>
        <AuthModal />
        <UpgradeModal />
      </AppShell>
    );
  }

  if (currentPage === 'REPORTS' || currentPage === 'DASHBOARD') {
    return (
      <AppShell>
        <Suspense fallback={<RouteLoadingFallback label="Loading Reports Center..." />}>
          {currentPage === 'DASHBOARD' ? <DashboardPage /> : <ReportsCenterView />}
        </Suspense>
        <AuthModal />
        <UpgradeModal />
      </AppShell>
    );
  }

  if (currentPage === 'VALIDATION' || currentPage === 'METHODOLOGY') {
    return (
      <AppShell>
        <Suspense fallback={<RouteLoadingFallback label="Loading Validation Lab..." />}>
          <MethodologyLab />
        </Suspense>
        <AuthModal />
        <UpgradeModal />
      </AppShell>
    );
  }

  return (
    <AppShell>
      <Suspense fallback={<RouteLoadingFallback label="Initializing 3D Architectural Twin..." />}>
        <TwinWorkspace />
      </Suspense>
      <AuthModal />
      <UpgradeModal />
    </AppShell>
  );
}

export default App;
