import { ContactShadows } from '@react-three/drei';
import { Canvas } from '@react-three/fiber';
import { Suspense, useEffect, useRef, useState } from 'react';
import { CanvasSnapshotBridge } from '../../scene/CanvasSnapshotBridge';
import { ChokePointPins } from '../../scene/ChokePointPins';
import { CrowdInstances } from '../../scene/CrowdInstances';
import { DroneCamera } from '../../scene/DroneCamera';
import { MaquetteEnvironment } from '../../scene/MaquetteEnvironment';
import { ManualBarrierToolOverlay } from '../../scene/ManualBarrierToolOverlay';
import { MeasureToolOverlay } from '../../scene/MeasureToolOverlay';
import { NeuralXRayOverlay } from '../../scene/NeuralXRayOverlay';
import { RerouteProps } from '../../scene/RerouteProps';
import { VenueWorld } from '../../scene/VenueWorld';
import { simEngine, useSimStore } from '../../store/useSimStore';
import { THEME_TOKENS } from '../../theme/warmConcrete';
import { CommandTopHeader } from '../command/CommandTopHeader';
import { RightCommandInspector } from '../command/RightCommandInspector';
import { ShortcutFooter } from '../command/ShortcutFooter';
import { NeuralXRayCard, WebGLErrorBoundary } from '../shared';
import { DecisionKpiStrip } from './DecisionKpiStrip';
import { QuickStartChecklist } from './QuickStartChecklist';
import { PlacingModeBanner, SpatialInstrumentBar } from './SpatialInstrumentBar';

export function TwinWorkspace() {
  const currentPage = useSimStore((s) => s.currentPage);
  const uiTheme = useSimStore((s) => s.uiTheme);
  const gridVersion = useSimStore((s) => s.gridVersion);
  const setPage = useSimStore((s) => s.setPage);
  const selectedAgentIdx = useSimStore((s) => s.selectedAgentIdx);
  const setSelectedAgentIdx = useSimStore((s) => s.setSelectedAgentIdx);
  const rsetSec = useSimStore((s) => s.rsetSec);
  const asetTargetSec = useSimStore((s) => s.asetTargetSec);
  const failedExitId = useSimStore((s) => s.failedExitId);
  const replayToast = useSimStore((s) => s.replayToast);
  const clearReplayToast = useSimStore((s) => s.clearReplayToast);
  const theme = THEME_TOKENS[uiTheme];

  const [webglUnavailable, setWebglUnavailable] = useState(false);
  const [twinInspectorOpen, setTwinInspectorOpen] = useState(false);
  const [deferredShadowKey, setDeferredShadowKey] = useState(`${gridVersion}-${uiTheme}`);
  const twinGlCleanupRef = useRef<(() => void) | null>(null);
  const isUnmountingRef = useRef(false);
  const lostTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const raf = window.requestAnimationFrame(() => {
      setDeferredShadowKey(`${gridVersion}-${uiTheme}`);
    });
    return () => window.cancelAnimationFrame(raf);
  }, [gridVersion, uiTheme]);

  useEffect(() => {
    const isTwin = currentPage === 'TWIN' || currentPage === 'SIM';
    if (!isTwin) {
      isUnmountingRef.current = true;
      if (lostTimerRef.current !== null) {
        window.clearTimeout(lostTimerRef.current);
        lostTimerRef.current = null;
      }
      twinGlCleanupRef.current?.();
      twinGlCleanupRef.current = null;
      return;
    }
    isUnmountingRef.current = false;
    return () => {
      isUnmountingRef.current = true;
      if (lostTimerRef.current !== null) {
        window.clearTimeout(lostTimerRef.current);
        lostTimerRef.current = null;
      }
      twinGlCleanupRef.current?.();
      twinGlCleanupRef.current = null;
    };
  }, [currentPage]);

  const selectedXray =
    selectedAgentIdx !== null ? simEngine.getAgentXRay(selectedAgentIdx) : null;

  return (
    <div className="relative w-full h-full overflow-hidden bg-[var(--bg-stage)] text-[var(--text-primary)]">
      {/* Full-Bleed Architectural Maquette 3D Stage (Architectural Daylight Maquette Default / Dark Studio Parity) */}
      <div className="absolute inset-0 z-0 w-full h-full">
        {webglUnavailable ? (
          <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center bg-[var(--bg-canvas)] gap-3 z-20 relative">
            <h2 className="text-base font-semibold text-[var(--text-primary)]">
              3D Viewport Unavailable
            </h2>
            <p className="text-xs text-[var(--text-secondary)] max-w-md">
              WebGL graphics context could not be initialized or was lost. Your active venue and scenario remain intact—retry 3D rendering or inspect results in Compare &amp; Studio.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => setWebglUnavailable(false)}
                className="px-3.5 py-2 rounded-[4px] action-primary text-xs font-semibold"
              >
                Retry 3D Viewport
              </button>
              <button
                type="button"
                onClick={() => setPage('COMPARE')}
                className="px-3.5 py-2 rounded-[4px] well-concrete text-xs font-medium text-[var(--text-primary)]"
              >
                Open Scenario Compare
              </button>
            </div>
          </div>
        ) : (
          <WebGLErrorBoundary
            fallback={(retry) => (
              <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center bg-[var(--bg-canvas)] gap-3">
                <h2 className="text-base font-semibold text-[var(--text-primary)]">
                  3D Scene Encountered a Rendering Error
                </h2>
                <p className="text-xs text-[var(--text-secondary)] max-w-md">
                  Simulation data is preserved. Retry the 3D scene or switch to Studio / Compare.
                </p>
                <button
                  type="button"
                  onClick={retry}
                  className="px-3.5 py-2 rounded-[4px] action-primary text-xs font-semibold"
                >
                  Recover 3D Scene
                </button>
              </div>
            )}
          >
            <Canvas
              shadows
              dpr={[1, 1.5]}
              camera={{ position: [0, 44, 36], fov: 45, near: 0.5, far: 300 }}
              gl={{ antialias: true, powerPreference: 'high-performance' }}
              onCreated={({ gl }) => {
                twinGlCleanupRef.current?.();
                const canvas = gl.domElement;
                let localDisposed = false;
                const onLost = (e: Event) => {
                  e.preventDefault();
                  if (localDisposed || isUnmountingRef.current) return;
                  if (lostTimerRef.current !== null) {
                    window.clearTimeout(lostTimerRef.current);
                  }
                  lostTimerRef.current = window.setTimeout(() => {
                    lostTimerRef.current = null;
                    if (!localDisposed && !isUnmountingRef.current) {
                      setWebglUnavailable(true);
                    }
                  }, 1200);
                };
                const onRestored = () => {
                  if (lostTimerRef.current !== null) {
                    window.clearTimeout(lostTimerRef.current);
                    lostTimerRef.current = null;
                  }
                  if (!localDisposed && !isUnmountingRef.current) {
                    setWebglUnavailable(false);
                  }
                };
                canvas.addEventListener('webglcontextlost', onLost);
                canvas.addEventListener('webglcontextrestored', onRestored);
                twinGlCleanupRef.current = () => {
                  localDisposed = true;
                  if (lostTimerRef.current !== null) {
                    window.clearTimeout(lostTimerRef.current);
                    lostTimerRef.current = null;
                  }
                  canvas.removeEventListener('webglcontextlost', onLost);
                  canvas.removeEventListener('webglcontextrestored', onRestored);
                  try {
                    gl.renderLists?.dispose();
                    gl.dispose();
                  } catch {
                    // ignore teardown errors
                  }
                };
              }}
            >
              <color attach="background" args={[uiTheme === 'dark' ? '#14171D' : '#EAE6DF']} />
              <fogExp2 attach="fog" args={[uiTheme === 'dark' ? '#14171D' : '#EAE6DF', 0.009]} />

              {/* 3-Point Architectural Studio Lighting */}
              <hemisphereLight
                args={[
                  uiTheme === 'dark' ? '#E2E8F0' : '#F4F1EA',
                  uiTheme === 'dark' ? '#1D2128' : '#2A2825',
                  0.9,
                ]}
              />
              <directionalLight
                position={[28, 46, 22]}
                intensity={Math.max(1.45, theme.keyLightIntensity)}
                color={theme.keyLightColor}
                castShadow
                shadow-mapSize-width={2048}
                shadow-mapSize-height={2048}
                shadow-bias={-0.0004}
                shadow-normalBias={0.04}
                shadow-camera-left={-75}
                shadow-camera-right={75}
                shadow-camera-top={55}
                shadow-camera-bottom={-55}
              />
              <directionalLight
                position={[-25, 22, -20]}
                intensity={theme.rimLightIntensity * 0.9}
                color={theme.rimLightColor}
              />

              <Suspense fallback={null}>
                <MaquetteEnvironment uiTheme={uiTheme} />
                <VenueWorld />
                <ContactShadows
                  key={`cs-${deferredShadowKey}`}
                  position={[0, 0.004, 0]}
                  opacity={uiTheme === 'dark' ? 0.36 : 0.22}
                  scale={110}
                  blur={2.1}
                  far={3.8}
                  resolution={256}
                  frames={1}
                  color={uiTheme === 'dark' ? '#050608' : '#3A352D'}
                />
                <CrowdInstances />
                <RerouteProps />
                <ChokePointPins />
                <NeuralXRayOverlay />
                <MeasureToolOverlay />
                <ManualBarrierToolOverlay />
              </Suspense>
              <CanvasSnapshotBridge />
              <DroneCamera />
            </Canvas>
          </WebGLErrorBoundary>
        )}
      </div>

      {/* Floating HUD Plane */}
      <div className="absolute inset-0 z-10 p-2 sm:p-3 flex flex-col justify-between gap-2 pointer-events-none">
        <CommandTopHeader />

        <div className="flex-1 min-h-0 flex justify-between items-stretch gap-3 relative">
          <div className="relative flex-1 min-w-0 h-full pointer-events-none">
            <div className="flex flex-col items-center gap-1.5 pt-0.5">
              <DecisionKpiStrip />

              {/* Explicit Twin State Badges: Replay Toast / Exit Failure / Evacuation Completion */}
              <div className="flex flex-wrap items-center justify-center gap-2 pointer-events-auto">
                {replayToast && (
                  <div className="px-3 py-1 rounded-[4px] bg-[var(--status-pass-bg)] text-[var(--status-pass)] border border-[var(--status-pass)]/50 text-[11px] font-mono font-semibold flex items-center gap-2 shadow-sm">
                    <span>{replayToast}</span>
                    <button
                      type="button"
                      onClick={clearReplayToast}
                      className="opacity-70 hover:opacity-100"
                      aria-label="Dismiss replay notice"
                    >
                      ×
                    </button>
                  </div>
                )}
                {failedExitId !== null && (
                  <span className="px-2.5 py-0.5 rounded-[2px] bg-[var(--status-fail-bg)] text-[var(--status-fail)] border border-[var(--status-fail)]/50 text-[11px] font-semibold">
                    Exit #{failedExitId} Sealed · Stress Test Active
                  </span>
                )}
                {rsetSec !== null && (
                  <div className="px-3 py-1 rounded-[4px] panel-concrete border-[var(--status-pass)]/50 text-xs flex items-center gap-2">
                    <span className="text-[var(--status-pass)] font-semibold">
                      Run Complete · Cleared in {rsetSec}s (Target {asetTargetSec}s)
                    </span>
                    <button
                      type="button"
                      onClick={() => setPage('COMPARE')}
                      className="underline font-medium text-[var(--text-primary)]"
                    >
                      Compare
                    </button>
                  </div>
                )}
              </div>
            </div>

            {selectedAgentIdx !== null && selectedXray && (
              <div className="absolute top-16 left-2 sm:left-4 z-20">
                <NeuralXRayCard
                  agentIdx={selectedAgentIdx}
                  xray={selectedXray}
                  onClear={() => setSelectedAgentIdx(null)}
                />
              </div>
            )}

            {/* Narrow-viewport Inspector Toggle (<1280px) */}
            <button
              type="button"
              onClick={() => setTwinInspectorOpen(true)}
              className="xl:hidden pointer-events-auto absolute top-1 right-1 px-2.5 py-1.5 rounded-[4px] panel-concrete text-xs font-semibold text-[var(--text-primary)] z-20"
            >
              Inspector &amp; Actions
            </button>

            <div className="absolute bottom-14 left-2 sm:left-3 z-20 pointer-events-none">
              <QuickStartChecklist />
            </div>

            <div className="absolute bottom-20 left-1/2 -translate-x-1/2 z-30 pointer-events-none">
              <PlacingModeBanner />
            </div>

            <div className="absolute bottom-2 inset-x-0 z-20 flex flex-col items-center pointer-events-none px-2">
              <SpatialInstrumentBar />
            </div>
          </div>

          <RightCommandInspector
            mobileOpen={twinInspectorOpen}
            onCloseMobile={() => setTwinInspectorOpen(false)}
          />
        </div>

        <ShortcutFooter />
      </div>
    </div>
  );
}

export default TwinWorkspace;
