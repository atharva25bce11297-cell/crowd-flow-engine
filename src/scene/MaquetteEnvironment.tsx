import { Environment, Lightformer } from '@react-three/drei';
import { Component, ReactNode, useEffect, useState } from 'react';
import { UiThemeMode } from '../theme/warmConcrete';

class HdriErrorBoundary extends Component<
  { children: ReactNode; fallback: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

function ProceduralSoftboxEnvironment({ uiTheme }: { uiTheme: UiThemeMode }) {
  const isDark = uiTheme === 'dark';

  return (
    <Environment key={`proc-env-${uiTheme}`} resolution={256} frames={1}>
      {/* Overhead Architectural Studio Softbox */}
      <Lightformer
        form="rect"
        intensity={isDark ? 1.15 : 1.5}
        color={isDark ? '#E2E8F0' : '#FAF6EE'}
        position={[0, 14, 0]}
        rotation={[Math.PI / 2, 0, 0]}
        scale={[22, 16, 1]}
      />
      {/* Warm Key Fill Softbox */}
      <Lightformer
        form="rect"
        intensity={isDark ? 1.35 : 1.65}
        color="#FFF2DE"
        position={[14, 7, 11]}
        rotation={[0, -Math.PI / 4, 0]}
        scale={[12, 6, 1]}
      />
      {/* Cool Architectural Rim Softbox */}
      <Lightformer
        form="rect"
        intensity={isDark ? 0.95 : 1.05}
        color="#D6E2F0"
        position={[-14, 6, -11]}
        rotation={[0, (3 * Math.PI) / 4, 0]}
        scale={[12, 5, 1]}
      />
      {/* Soft Stone Ground Bounce */}
      <Lightformer
        form="rect"
        intensity={isDark ? 0.25 : 0.48}
        color={isDark ? '#252932' : '#DFD9CC'}
        position={[0, -8, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
        scale={[24, 24, 1]}
      />
    </Environment>
  );
}

/**
 * Baked 1-frame Studio Softbox IBL Environment (resolution=256, frames=1).
 * Automatically upgrades to a drop-in 1K CC0 Poly Haven HDRI at /hdri/studio_maquette.hdr
 * when present, with zero console/runtime errors if absent.
 */
export function MaquetteEnvironment({ uiTheme }: { uiTheme: UiThemeMode }) {
  const [hasLocalHdri, setHasLocalHdri] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void fetch('/hdri/studio_maquette.hdr', { method: 'HEAD' })
      .then((res) => {
        if (cancelled) return;
        const ct = (res.headers.get('content-type') || '').toLowerCase();
        if (res.ok && !ct.includes('text/html')) {
          setHasLocalHdri(true);
        }
      })
      .catch(() => {
        // Silent fallback to procedural Lightformer studio rig
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const fallbackRig = <ProceduralSoftboxEnvironment uiTheme={uiTheme} />;

  if (!hasLocalHdri) {
    return fallbackRig;
  }

  return (
    <HdriErrorBoundary fallback={fallbackRig}>
      <Environment
        key={`hdr-env-${uiTheme}`}
        resolution={256}
        frames={1}
        files="/hdri/studio_maquette.hdr"
        environmentIntensity={uiTheme === 'dark' ? 0.72 : 0.9}
      />
    </HdriErrorBoundary>
  );
}
