import { Html } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { simEngine, useSimStore } from '../store/useSimStore';
import { gridToWorldX, gridToWorldZ } from './coords';

const MAX_NEIGHBORS = 8;

function orientArrowGroup(
  group: THREE.Group,
  shaft: THREE.Mesh,
  tip: THREE.Mesh,
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dz: number,
  len: number
) {
  if (len < 0.08) {
    group.visible = false;
    return;
  }
  group.visible = true;
  group.position.set(ox, oy, oz);
  group.rotation.set(0, Math.atan2(dx, dz), 0);
  const shaftLen = Math.max(0.05, len - 0.24);
  shaft.scale.set(1, shaftLen, 1);
  shaft.position.set(0, 0, shaftLen * 0.5);
  tip.position.set(0, 0, shaftLen + 0.12);
}

/**
 * Interactive 3D Neural X-Ray Perception Overlay:
 * Visualizes up to 8 tracked ONNX neighbors, the nearest Wall SDF clearance ray,
 * Analytical Goal Vector vs. Neural SFM Steering Residual Vector, and a live
 * monospace readout tag for the clicked agent.
 */
export function NeuralXRayOverlay() {
  const selectedAgentIdx = useSimStore((s) => s.selectedAgentIdx);
  const setSelectedAgentIdx = useSimStore((s) => s.setSelectedAgentIdx);

  const rootRef = useRef<THREE.Group>(null);
  const neighborLineRef = useRef<THREE.LineSegments>(null);
  const neighborDotsRef = useRef<THREE.InstancedMesh>(null);
  const wallLineRef = useRef<THREE.LineSegments>(null);
  const goalGroupRef = useRef<THREE.Group>(null);
  const goalShaftRef = useRef<THREE.Mesh>(null);
  const goalTipRef = useRef<THREE.Mesh>(null);
  const residualGroupRef = useRef<THREE.Group>(null);
  const residualShaftRef = useRef<THREE.Mesh>(null);
  const residualTipRef = useRef<THREE.Mesh>(null);
  const tagAnchorRef = useRef<THREE.Group>(null);
  const tagTextRef = useRef<HTMLSpanElement>(null);

  const { neighborGeom, neighborPos, wallGeom, wallPos, dummy, dotColor } = useMemo(() => {
    const nPos = new Float32Array(MAX_NEIGHBORS * 2 * 3);
    const nGeom = new THREE.BufferGeometry();
    const nAttr = new THREE.BufferAttribute(nPos, 3);
    nAttr.setUsage(THREE.DynamicDrawUsage);
    nGeom.setAttribute('position', nAttr);
    nGeom.setDrawRange(0, 0);

    const wPos = new Float32Array(4 * 3); // ray (2 pts) + wall perpendicular tick (2 pts)
    const wGeom = new THREE.BufferGeometry();
    const wAttr = new THREE.BufferAttribute(wPos, 3);
    wAttr.setUsage(THREE.DynamicDrawUsage);
    wGeom.setAttribute('position', wAttr);

    return {
      neighborGeom: nGeom,
      neighborPos: nPos,
      wallGeom: wGeom,
      wallPos: wPos,
      dummy: new THREE.Object3D(),
      dotColor: new THREE.Color(),
    };
  }, []);

  useEffect(() => {
    return () => {
      neighborGeom.dispose();
      wallGeom.dispose();
    };
  }, [neighborGeom, wallGeom]);

  useFrame(() => {
    if (selectedAgentIdx === null || !rootRef.current) return;
    const xray = simEngine.getAgentXRay(selectedAgentIdx);
    if (!xray) {
      rootRef.current.visible = false;
      return;
    }
    rootRef.current.visible = true;

    const { cols, rows, widthMeters } = simEngine.grid;
    const cellMeters = widthMeters / Math.max(1, cols);
    const mToWorld = 1 / Math.max(0.05, cellMeters);

    const ax = gridToWorldX(xray.posX * mToWorld, cols);
    const az = gridToWorldZ(xray.posZ * mToWorld, rows);

    // 1. 8 Tracked Neighbor links + marker dots
    const nCount = Math.min(MAX_NEIGHBORS, xray.neighbors.length);
    for (let k = 0; k < nCount; k++) {
      const nb = xray.neighbors[k];
      const nx = ax + nb.dx * mToWorld;
      const nz = az + nb.dz * mToWorld;
      const off = k * 6;
      neighborPos[off] = ax;
      neighborPos[off + 1] = 0.65;
      neighborPos[off + 2] = az;
      neighborPos[off + 3] = nx;
      neighborPos[off + 4] = 0.65;
      neighborPos[off + 5] = nz;

      if (neighborDotsRef.current) {
        dummy.position.set(nx, 0.65, nz);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        neighborDotsRef.current.setMatrixAt(k, dummy.matrix);
        dotColor.set(nb.sameGroup ? '#E85D2A' : '#94A3B8');
        neighborDotsRef.current.setColorAt(k, dotColor);
      }
    }
    neighborGeom.setDrawRange(0, nCount * 2);
    (neighborGeom.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    if (neighborDotsRef.current) {
      neighborDotsRef.current.count = nCount;
      neighborDotsRef.current.instanceMatrix.needsUpdate = true;
      if (neighborDotsRef.current.instanceColor) neighborDotsRef.current.instanceColor.needsUpdate = true;
    }

    // 2. Wall SDF Clearance Ray + Perpendicular Contact Tick
    const hasWall = xray.wallDistM < 2.98 && (xray.wallDirX !== 0 || xray.wallDirZ !== 0);
    if (wallLineRef.current) {
      wallLineRef.current.visible = hasWall;
      if (hasWall) {
        const wLen = xray.wallDistM * mToWorld;
        const wx = ax + xray.wallDirX * wLen;
        const wz = az + xray.wallDirZ * wLen;
        const px = -xray.wallDirZ * 0.42;
        const pz = xray.wallDirX * 0.42;
        wallPos[0] = ax;
        wallPos[1] = 0.35;
        wallPos[2] = az;
        wallPos[3] = wx;
        wallPos[4] = 0.35;
        wallPos[5] = wz;
        wallPos[6] = wx - px;
        wallPos[7] = 0.35;
        wallPos[8] = wz - pz;
        wallPos[9] = wx + px;
        wallPos[10] = 0.35;
        wallPos[11] = wz + pz;
        (wallGeom.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
      }
    }

    // 3. Analytical Goal Vector (Slate) & Neural SFM Residual Vector (Thermal Vermilion #E85D2A)
    if (goalGroupRef.current && goalShaftRef.current && goalTipRef.current) {
      const gLen = Math.hypot(xray.goalDirX, xray.goalDirZ) * 1.45;
      orientArrowGroup(
        goalGroupRef.current,
        goalShaftRef.current,
        goalTipRef.current,
        ax,
        0.92,
        az,
        xray.goalDirX,
        xray.goalDirZ,
        gLen
      );
    }

    if (residualGroupRef.current && residualShaftRef.current && residualTipRef.current) {
      const resMag = Math.hypot(xray.residualAx, xray.residualAz);
      const rLen = Math.min(2.8, resMag * 0.65);
      orientArrowGroup(
        residualGroupRef.current,
        residualShaftRef.current,
        residualTipRef.current,
        ax,
        1.08,
        az,
        xray.residualAx,
        xray.residualAz,
        rLen
      );
    }

    // 4. Anchored Readout Tag (DOM ref update -> 0 React re-renders per frame)
    if (tagAnchorRef.current) {
      tagAnchorRef.current.position.set(ax, 2.55, az);
    }
    if (tagTextRef.current) {
      tagTextRef.current.textContent = `AGENT #${xray.agentIdx} · ${xray.speedMps.toFixed(
        2
      )} m/s · WALL ${xray.wallDistM.toFixed(2)}m · HESITATION ${xray.hesitation.toFixed(2)}`;
    }
  });

  if (selectedAgentIdx === null) return null;

  return (
    <group ref={rootRef} name="neural-xray-overlay">
      {/* 8 Tracked Neighbors Hairlines */}
      <lineSegments ref={neighborLineRef} geometry={neighborGeom}>
        <lineBasicMaterial color="#94A3B8" transparent opacity={0.55} depthWrite={false} />
      </lineSegments>

      <instancedMesh ref={neighborDotsRef} args={[undefined, undefined, MAX_NEIGHBORS]} frustumCulled={false}>
        <sphereGeometry args={[0.1, 10, 8]} />
        <meshBasicMaterial />
      </instancedMesh>

      {/* Wall SDF Clearance Ray */}
      <lineSegments ref={wallLineRef} geometry={wallGeom}>
        <lineBasicMaterial color="#38BDF8" transparent opacity={0.92} depthWrite={false} />
      </lineSegments>

      {/* Analytical Goal Steering Vector (#CBD5E1) */}
      <group ref={goalGroupRef}>
        <mesh ref={goalShaftRef} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.032, 0.032, 1, 8]} />
          <meshBasicMaterial color="#CBD5E1" />
        </mesh>
        <mesh ref={goalTipRef} rotation={[Math.PI / 2, 0, 0]}>
          <coneGeometry args={[0.11, 0.28, 10]} />
          <meshBasicMaterial color="#CBD5E1" />
        </mesh>
      </group>

      {/* Neural SFM Steering Residual Vector (#E85D2A) */}
      <group ref={residualGroupRef}>
        <mesh ref={residualShaftRef} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.042, 0.042, 1, 8]} />
          <meshBasicMaterial color="#E85D2A" />
        </mesh>
        <mesh ref={residualTipRef} rotation={[Math.PI / 2, 0, 0]}>
          <coneGeometry args={[0.13, 0.32, 10]} />
          <meshBasicMaterial color="#E85D2A" />
        </mesh>
      </group>

      {/* Anchored Live Agent Perception Card */}
      <group ref={tagAnchorRef}>
        <Html center distanceFactor={30}>
          <div
            aria-label="Neural X-Ray Readout"
            className="pointer-events-auto flex items-center gap-2 px-2.5 py-1 rounded-[4px] bg-[#161513]/95 text-[#F4F1EA] border border-[#E85D2A] text-[10.5px] font-mono font-semibold whitespace-nowrap shadow-xl tabular-nums"
          >
            <span className="inline-block w-2 h-2 rounded-full bg-[#E85D2A]" aria-hidden="true" />
            <span ref={tagTextRef}>
              AGENT #{selectedAgentIdx} · 0.00 m/s · WALL 3.00m · HESITATION 0.00
            </span>
            <button
              type="button"
              aria-label="Close Neural X-Ray"
              onClick={(e) => {
                e.stopPropagation();
                setSelectedAgentIdx(null);
              }}
              className="ml-1 px-1 rounded hover:bg-white/15 text-[#9A9488] hover:text-white leading-none"
            >
              ×
            </button>
          </div>
        </Html>
      </group>
    </group>
  );
}
