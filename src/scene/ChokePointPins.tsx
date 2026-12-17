import { Html } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { isWalkableCell } from '../engine/flowField';
import { simEngine, useSimStore } from '../store/useSimStore';
import { gridToWorldX, gridToWorldZ } from './coords';

interface PinTarget {
  x: number;
  z: number;
  density: number;
}

/**
 * Anchored 3D architectural engineering leader pins over live crowd bottlenecks:
 * Primary CHOKE-01 (>= 3.5 ppl/m²) and optional distinct CHOKE-02 (> 8 cells away & >= 4.0 ppl/m²).
 * Smoothly damps world position at 0.15 factor to avoid frame-to-frame jitter.
 */
export function ChokePointPins() {
  const hotspot = useSimStore((s) => s.telemetry.hotspot);
  const peakDensity = useSimStore((s) => s.telemetry.peakDensity);
  const uiTheme = useSimStore((s) => s.uiTheme);

  const primaryGroupRef = useRef<THREE.Group>(null);
  const primaryRingRef = useRef<THREE.Mesh>(null);
  const primaryHasPos = useRef(false);

  const secondaryGroupRef = useRef<THREE.Group>(null);
  const secondaryRingRef = useRef<THREE.Mesh>(null);
  const secondaryHasPos = useRef(false);

  const primaryLabelRef = useRef<HTMLDivElement>(null);
  const secondaryLabelRef = useRef<HTMLDivElement>(null);

  // Leader line geometry from floor anchor (y=0.1) to tag (y=4.2)
  const leaderGeom = useMemo(() => {
    const geom = new THREE.BufferGeometry();
    geom.setAttribute(
      'position',
      new THREE.Float32BufferAttribute([0, 0.1, 0, 0, 4.2, 0], 3)
    );
    return geom;
  }, []);
  useEffect(() => () => leaderGeom.dispose(), [leaderGeom]);

  const primaryTarget: PinTarget | null =
    hotspot && peakDensity >= 3.5 ? { x: hotspot.x, z: hotspot.z, density: peakDensity } : null;

  // Scan for an optional distinct secondary choke point (> 8 cells away and >= 4.0 ppl/m²)
  const secondaryTarget = useMemo<PinTarget | null>(() => {
    if (!primaryTarget) return null;
    const { cols, rows, cells } = simEngine.grid;
    const dGrid = simEngine.densityGrid;
    let bestD = 3.999;
    let bestX = -1;
    let bestZ = -1;
    for (let z = 0; z < rows; z++) {
      for (let x = 0; x < cols; x++) {
        const idx = z * cols + x;
        if (!isWalkableCell(cells[idx])) continue;
        const d = dGrid[idx];
        if (d <= bestD) continue;
        const cx = x + 0.5;
        const cz = z + 0.5;
        if (Math.hypot(cx - primaryTarget.x, cz - primaryTarget.z) > 8) {
          bestD = d;
          bestX = cx;
          bestZ = cz;
        }
      }
    }
    return bestX >= 0 ? { x: bestX, z: bestZ, density: Number(bestD.toFixed(1)) } : null;
  }, [primaryTarget?.x, primaryTarget?.z, peakDensity]);

  useFrame((state) => {
    const { cols, rows } = simEngine.grid;
    const t = state.clock.elapsedTime;
    const pulse = 1 + Math.sin(t * 4.5) * 0.12;

    if (primaryGroupRef.current && primaryTarget) {
      const tx = gridToWorldX(primaryTarget.x, cols);
      const tz = gridToWorldZ(primaryTarget.z, rows);
      if (!primaryHasPos.current) {
        primaryGroupRef.current.position.set(tx, 0, tz);
        primaryHasPos.current = true;
      } else {
        primaryGroupRef.current.position.x += (tx - primaryGroupRef.current.position.x) * 0.15;
        primaryGroupRef.current.position.z += (tz - primaryGroupRef.current.position.z) * 0.15;
      }
      if (primaryRingRef.current) primaryRingRef.current.scale.set(pulse, pulse, 1);
    } else {
      primaryHasPos.current = false;
    }

    if (secondaryGroupRef.current && secondaryTarget) {
      const tx = gridToWorldX(secondaryTarget.x, cols);
      const tz = gridToWorldZ(secondaryTarget.z, rows);
      if (!secondaryHasPos.current) {
        secondaryGroupRef.current.position.set(tx, 0, tz);
        secondaryHasPos.current = true;
      } else {
        secondaryGroupRef.current.position.x += (tx - secondaryGroupRef.current.position.x) * 0.15;
        secondaryGroupRef.current.position.z += (tz - secondaryGroupRef.current.position.z) * 0.15;
      }
      if (secondaryRingRef.current) secondaryRingRef.current.scale.set(pulse, pulse, 1);
    } else {
      secondaryHasPos.current = false;
    }
  });

  const renderPin = (
    idLabel: string,
    target: PinTarget,
    groupRef: React.RefObject<THREE.Group>,
    ringRef: React.RefObject<THREE.Mesh>,
    tagRef: React.RefObject<HTMLDivElement>
  ) => {
    const isCritical = target.density >= 5.0;
    const colorHex = isCritical ? '#E8452A' : '#D99B26';
    const statusText = isCritical ? 'LOS F · ARCH LOCK' : 'LOS E · CONGESTED';

    return (
      <group ref={groupRef}>
        {/* Ground anchor ring at floor contact point */}
        <mesh ref={ringRef} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.08, 0]}>
          <ringGeometry args={[1.15, 1.48, 32]} />
          <meshBasicMaterial
            color={colorHex}
            transparent
            opacity={0.92}
            side={THREE.DoubleSide}
            depthWrite={false}
          />
        </mesh>

        {/* Precision anchor pip */}
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.085, 0]}>
          <circleGeometry args={[0.18, 16]} />
          <meshBasicMaterial color={colorHex} depthWrite={false} />
        </mesh>

        {/* Crisp hairline vertical leader (y=0.1 -> y=4.2) */}
        <lineSegments geometry={leaderGeom}>
          <lineBasicMaterial color={colorHex} transparent opacity={0.85} />
        </lineSegments>

        {/* Engineering Callout Tag */}
        <Html position={[0, 4.35, 0]} center distanceFactor={34}>
          <div
            ref={tagRef}
            className={`px-2.5 py-1 rounded-[4px] border text-[10.5px] font-mono font-semibold tracking-[0.04em] whitespace-nowrap pointer-events-none tabular-nums shadow-lg ${
              isCritical
                ? 'bg-[#E8452A] text-[#F4F1EA] border-[#FF7A63]'
                : uiTheme === 'print'
                ? 'bg-[#F4F1EA]/95 text-[#1C1B18] border-[#D99B26]'
                : 'bg-[#161513]/95 text-[#F4F1EA] border-[#D99B26]'
            }`}
          >
            <span
              className={`inline-block w-1.5 h-1.5 rounded-full mr-1.5 align-middle ${
                isCritical ? 'bg-[#F4F1EA]' : 'bg-[#D99B26]'
              }`}
            />
            {idLabel} · {target.density.toFixed(1)} ppl/m² · {statusText}
          </div>
        </Html>
      </group>
    );
  };

  return (
    <group>
      {primaryTarget &&
        renderPin('CHOKE-01', primaryTarget, primaryGroupRef, primaryRingRef, primaryLabelRef)}
      {secondaryTarget &&
        renderPin('CHOKE-02', secondaryTarget, secondaryGroupRef, secondaryRingRef, secondaryLabelRef)}
    </group>
  );
}
