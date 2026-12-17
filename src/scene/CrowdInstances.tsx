import { ThreeEvent, useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { MAX_VISUAL_AGENTS } from '../engine/crowdPhysics';
import { simEngine, useSimStore } from '../store/useSimStore';
import { gridToWorldX, gridToWorldZ } from './coords';

function lerpAngle(a: number, b: number, t: number): number {
  let diff = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

/**
 * Architectural CAD pawn profile (LatheGeometry):
 * Faceless tapered resin capsule (rBottom = 0.22, rTop = 0.16, h = 1.24)
 * paired with a spherical crown (r = 0.16 -> ~1.55 total world height).
 */
function createPawnBodyGeometry(): THREE.LatheGeometry {
  const pts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.21, 0.0),
    new THREE.Vector2(0.22, 0.06),
    new THREE.Vector2(0.215, 0.18),
    new THREE.Vector2(0.19, 0.65),
    new THREE.Vector2(0.165, 1.08),
    new THREE.Vector2(0.16, 1.22),
    new THREE.Vector2(0.11, 1.26),
    new THREE.Vector2(0.0, 1.26),
  ];
  return new THREE.LatheGeometry(pts, 16);
}

export function CrowdInstances() {
  const isPlaying = useSimStore((s) => s.isPlaying);
  const uiTheme = useSimStore((s) => s.uiTheme);
  const selectedAgentIdx = useSimStore((s) => s.selectedAgentIdx);
  const setSelectedAgentIdx = useSimStore((s) => s.setSelectedAgentIdx);
  const pushTelemetry = useSimStore((s) => s.pushTelemetry);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && useSimStore.getState().selectedAgentIdx !== null) {
        useSimStore.getState().setSelectedAgentIdx(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Fruin Level-of-Service (LOS) strict architectural palette
  const losColors = useMemo(() => {
    const slate = new THREE.Color(uiTheme === 'dark' ? '#78828E' : '#57606A');
    const amber = new THREE.Color('#D99B26');
    const orange = new THREE.Color('#EA6C20');
    const vermilion = new THREE.Color('#E8452A');
    const baseRing = new THREE.Color(uiTheme === 'dark' ? '#0C0B0A' : '#6A655D');
    const crownTint = new THREE.Color(uiTheme === 'dark' ? '#EAE6DF' : '#2D2B28');
    const notchDark = new THREE.Color(uiTheme === 'dark' ? '#1E1D1A' : '#181714');
    return { slate, amber, orange, vermilion, baseRing, crownTint, notchDark };
  }, [uiTheme]);

  const bodyGeometry = useMemo(() => createPawnBodyGeometry(), []);
  useEffect(() => () => bodyGeometry.dispose(), [bodyGeometry]);

  const bodyRef = useRef<THREE.InstancedMesh>(null);
  const crownRef = useRef<THREE.InstancedMesh>(null);
  const notchRef = useRef<THREE.InstancedMesh>(null);
  const ringRef = useRef<THREE.InstancedMesh>(null);
  const selectionHaloRef = useRef<THREE.Mesh>(null);

  const telemetryAccum = useRef(0);
  const frameAccum = useRef(0);
  const fpsAccum = useRef(0);

  const smoothedYaw = useMemo(() => new Float32Array(MAX_VISUAL_AGENTS), []);

  // Zero-GC scratch objects reused every frame
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const bodyColor = useMemo(() => new THREE.Color(), []);
  const crownColor = useMemo(() => new THREE.Color(), []);
  const notchColor = useMemo(() => new THREE.Color(), []);
  const ringColor = useMemo(() => new THREE.Color(), []);

  useFrame((state, delta) => {
    if (isPlaying) {
      simEngine.step(delta);
    }

    telemetryAccum.current += delta;
    frameAccum.current += 1;
    fpsAccum.current += delta;
    if (telemetryAccum.current >= 0.25) {
      const avgFps =
        fpsAccum.current > 0
          ? Math.min(120, Math.round(frameAccum.current / fpsAccum.current))
          : 60;
      telemetryAccum.current = 0;
      frameAccum.current = 0;
      fpsAccum.current = 0;
      pushTelemetry(simEngine.getTelemetrySnapshot(), avgFps);
    }

    const bodyMesh = bodyRef.current;
    const crownMesh = crownRef.current;
    const notchMesh = notchRef.current;
    const ringMesh = ringRef.current;
    if (!bodyMesh || !crownMesh || !notchMesh || !ringMesh) return;

    const { cols, rows } = simEngine.grid;
    const buf = simEngine.buffer;
    const freezeTimer = simEngine.freezeTimer;
    const count = buf.activeCount;

    bodyMesh.count = count;
    crownMesh.count = count;
    notchMesh.count = count;
    ringMesh.count = count;

    const yawBlend = Math.min(1, delta * 10);
    const t = state.clock.elapsedTime;
    const panicPulse = 0.5 + 0.5 * Math.sin(t * 10.5);

    const { slate, amber, orange, vermilion, baseRing, crownTint, notchDark } = losColors;

    for (let i = 0; i < count; i++) {
      const wx = gridToWorldX(buf.x[i], cols);
      const wz = gridToWorldZ(buf.z[i], rows);
      const vx = buf.vx[i];
      const vz = buf.vz[i];
      const stress = buf.stress[i];
      const phase = buf.phase[i];
      const isShockFrozen = freezeTimer[i] > 0;

      const speed = Math.hypot(vx, vz);
      if (buf.headingRad) {
        smoothedYaw[i] = lerpAngle(smoothedYaw[i], buf.headingRad[i], Math.min(1, delta * 14));
      } else if (speed > 0.14) {
        const targetYaw = Math.atan2(vx, vz);
        smoothedYaw[i] = lerpAngle(smoothedYaw[i], targetYaw, yawBlend);
      }
      const yaw = smoothedYaw[i];
      const sinY = Math.sin(yaw);
      const cosY = Math.cos(yaw);

      // Subtle cadence glide (never cartoonish bounce)
      const strideLift =
        !isShockFrozen && speed > 0.16 ? Math.abs(Math.sin(phase)) * Math.min(0.032, speed * 0.018) : 0;
      const tilt = isShockFrozen ? 0.06 : Math.min(0.05, speed * 0.018);

      // 1. Tapered architectural pawn body (total height ~1.55 with crown)
      dummy.position.set(wx, 0.02 + strideLift, wz);
      dummy.rotation.set(tilt, yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      bodyMesh.setMatrixAt(i, dummy.matrix);

      // 2. Faceless matte spherical crown (r = 0.16 at y = 1.38 + lift)
      dummy.position.set(wx + sinY * tilt * 0.65, 1.38 + strideLift, wz + cosY * tilt * 0.65);
      dummy.rotation.set(0, yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      crownMesh.setMatrixAt(i, dummy.matrix);

      // 3. Forward directional shoulder visor bevel (heading readability in Iso / Top-Down)
      dummy.position.set(wx + sinY * 0.155, 1.12 + strideLift, wz + cosY * 0.155);
      dummy.rotation.set(0.28, yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      notchMesh.setMatrixAt(i, dummy.matrix);

      // 4. Floor contact shadow / status ring at y = 0.02
      const ringScale = isShockFrozen ? 1.08 + panicPulse * 0.34 : 1.0;
      dummy.position.set(wx, 0.02, wz);
      dummy.rotation.set(-Math.PI / 2, 0, 0);
      dummy.scale.set(ringScale, ringScale, 1);
      dummy.updateMatrix();
      ringMesh.setMatrixAt(i, dummy.matrix);

      // Strict Fruin LOS A-B / C-D / E / F Color Ramp
      if (stress < 0.25) {
        bodyColor.copy(slate);
      } else if (stress < 0.55) {
        bodyColor.copy(amber);
      } else if (stress < 0.8) {
        bodyColor.copy(orange);
      } else {
        bodyColor.copy(vermilion);
      }

      // Crown subtle architectural cap blend; directional notch slightly recessed contrast
      crownColor.copy(bodyColor).lerp(crownTint, stress < 0.25 ? 0.28 : 0.14);
      notchColor.copy(bodyColor).lerp(notchDark, 0.42);

      // Floor ring: matte contact grounding normally; bright amber/vermilion pulse when shock-frozen
      if (isShockFrozen) {
        ringColor.copy(amber).lerp(vermilion, panicPulse);
      } else if (stress >= 0.55) {
        ringColor.copy(baseRing).lerp(bodyColor, 0.45);
      } else {
        ringColor.copy(baseRing);
      }

      bodyMesh.setColorAt(i, bodyColor);
      crownMesh.setColorAt(i, crownColor);
      notchMesh.setColorAt(i, notchColor);
      ringMesh.setColorAt(i, ringColor);
    }

    bodyMesh.instanceMatrix.needsUpdate = true;
    crownMesh.instanceMatrix.needsUpdate = true;
    notchMesh.instanceMatrix.needsUpdate = true;
    ringMesh.instanceMatrix.needsUpdate = true;

    if (bodyMesh.instanceColor) bodyMesh.instanceColor.needsUpdate = true;
    if (crownMesh.instanceColor) crownMesh.instanceColor.needsUpdate = true;
    if (notchMesh.instanceColor) notchMesh.instanceColor.needsUpdate = true;
    if (ringMesh.instanceColor) ringMesh.instanceColor.needsUpdate = true;

    if (selectionHaloRef.current) {
      if (selectedAgentIdx !== null && selectedAgentIdx >= 0 && selectedAgentIdx < count) {
        const hx = gridToWorldX(buf.x[selectedAgentIdx], cols);
        const hz = gridToWorldZ(buf.z[selectedAgentIdx], rows);
        const s = 1 + 0.14 * Math.sin(t * 6.0);
        selectionHaloRef.current.visible = true;
        selectionHaloRef.current.position.set(hx, 0.032, hz);
        selectionHaloRef.current.scale.set(s, s, 1);
      } else {
        selectionHaloRef.current.visible = false;
      }
    }
  });

  const handleAgentClick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    if (typeof e.instanceId === 'number') {
      setSelectedAgentIdx(e.instanceId);
    }
  };

  return (
    <group>
      {/* Tapered Sculpted Architectural Pawn Body (matte resin scale-model shading) */}
      <instancedMesh
        ref={bodyRef}
        args={[bodyGeometry, undefined, MAX_VISUAL_AGENTS]}
        frustumCulled={false}
        onClick={handleAgentClick}
      >
        <meshStandardMaterial roughness={0.74} metalness={0.04} envMapIntensity={0.45} />
      </instancedMesh>

      {/* Faceless Matte Spherical Crown */}
      <instancedMesh
        ref={crownRef}
        args={[undefined, undefined, MAX_VISUAL_AGENTS]}
        frustumCulled={false}
        onClick={handleAgentClick}
      >
        <sphereGeometry args={[0.16, 14, 10]} />
        <meshStandardMaterial roughness={0.66} metalness={0.04} envMapIntensity={0.42} />
      </instancedMesh>

      {/* Upper-Shoulder Directional Heading Bevel */}
      <instancedMesh
        ref={notchRef}
        args={[undefined, undefined, MAX_VISUAL_AGENTS]}
        frustumCulled={false}
        onClick={handleAgentClick}
      >
        <boxGeometry args={[0.18, 0.085, 0.13]} />
        <meshStandardMaterial roughness={0.46} metalness={0.16} envMapIntensity={0.6} />
      </instancedMesh>

      {/* Grounded Floor Contact Shadow / Panic Freeze Ring */}
      <instancedMesh
        ref={ringRef}
        args={[undefined, undefined, MAX_VISUAL_AGENTS]}
        frustumCulled={false}
      >
        <ringGeometry args={[0.19, 0.31, 20]} />
        <meshBasicMaterial transparent opacity={0.78} depthWrite={false} side={THREE.DoubleSide} />
      </instancedMesh>

      {/* Selected Agent Neural X-Ray Thermal Halo */}
      <mesh ref={selectionHaloRef} rotation={[-Math.PI / 2, 0, 0]} visible={false}>
        <ringGeometry args={[0.38, 0.56, 28]} />
        <meshBasicMaterial color="#E85D2A" transparent opacity={0.95} depthWrite={false} side={THREE.DoubleSide} />
      </mesh>
    </group>
  );
}
