import { useFrame } from '@react-three/fiber';
import { ReactNode, useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useSimStore } from '../store/useSimStore';

interface ExtrudedVenueGroupProps {
  children: ReactNode;
}

/**
 * 2D-to-3D Extrusion Wrapper:
 * Animates architectural concrete walls upward from scale.y = 0.02 -> 1.0 over 750ms
 * using cubic ease-out when transitioning from SetupWorkbench -> 3D Twin.
 */
export function ExtrudedVenueGroup({ children }: ExtrudedVenueGroupProps) {
  const extrudeSeq = useSimStore((s) => s.extrudeSeq);
  const groupRef = useRef<THREE.Group>(null);
  const progressRef = useRef(1);

  const reducedMotion = useMemo(
    () =>
      typeof window !== 'undefined' &&
      Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches),
    []
  );

  useEffect(() => {
    if (extrudeSeq > 0 && !reducedMotion) {
      progressRef.current = 0;
      if (groupRef.current) {
        groupRef.current.scale.set(1, 0.02, 1);
      }
    } else {
      progressRef.current = 1;
      if (groupRef.current) {
        groupRef.current.scale.set(1, 1, 1);
      }
    }
  }, [extrudeSeq, reducedMotion]);

  useFrame((_, delta) => {
    if (!groupRef.current || progressRef.current >= 1) return;
    progressRef.current = Math.min(1, progressRef.current + delta / 0.75);
    const t = progressRef.current;
    const easeOut = 1 - Math.pow(1 - t, 3);
    const sy = 0.02 + 0.98 * easeOut;
    groupRef.current.scale.set(1, sy, 1);
  });

  return <group ref={groupRef}>{children}</group>;
}
