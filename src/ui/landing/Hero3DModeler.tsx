import { Html, OrbitControls } from '@react-three/drei';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Box, Eye, Move3d, Pause, Play, ShieldCheck } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import { createHazardChevronTexture } from '../../scene/textures';
import { useEntitlementStore } from '../../store/useEntitlementStore';
import { WebGLErrorBoundary } from '../shared';
import { HeroModelerFallback } from './HeroModelerFallback';
import {
  HeroAgentState,
  HeroCircleObstacle,
  HeroWallRect,
  HERO_AGENT_RADIUS,
  resolveHeroAllObstacles,
  seedHeroAgents,
  stepHeroAgents,
} from './heroPhysics';

export type Hero3DVenueId = 'railway' | 'rally' | 'arena';
export type HeroCameraMode = 'isometric' | 'topdown';

const HERO_AGENT_COUNT = 280;

interface Hero3DVenueSpec {
  id: Hero3DVenueId;
  label: string;
  walls: Array<[number, number, number, number]>;
  throatPos: [number, number];
  throatLabel: string;
  splitterPos: [number, number];
  marshalPositions: Array<{ id: string; pos: [number, number] }>;
  peakBase: number;
  peakMitigated: number;
  safeCapacityBase: number;
  safeCapacityMitigated: number;
  rentalInr: number;
  rentalUsd: number;
  gearSummary: string;
}

const HERO_3D_VENUES: Hero3DVenueSpec[] = [
  {
    id: 'railway',
    label: 'Railway Platform FOB',
    walls: [
      [0, -10.5, 34, 1.1],
      [0, 10.5, 34, 1.1],
      [0, -5.4, 13.5, 1.2],
      [0, 5.4, 13.5, 1.2],
      [0, -2.7, 3.8, 2.2],
      [0, 2.7, 3.8, 2.2],
    ],
    throatPos: [0, 0],
    throatLabel: '3.2m FOB Throat',
    splitterPos: [-6.8, 0],
    marshalPositions: [
      { id: 'A1', pos: [-7.4, -2.7] },
      { id: 'B1', pos: [-7.4, 2.7] },
    ],
    peakBase: 5.4,
    peakMitigated: 2.6,
    safeCapacityBase: 1400,
    safeCapacityMitigated: 2250,
    rentalInr: 2600,
    rentalUsd: 32,
    gearSummary: 'Steel V-Splitter + 2 Marshals',
  },
  {
    id: 'rally',
    label: 'Political Rally Gate',
    walls: [
      [0, -10.5, 34, 1.1],
      [0, 10.5, 34, 1.1],
      [-3.5, -3.7, 8.0, 2.8],
      [-3.5, 3.7, 8.0, 2.8],
      [6.5, -5.5, 2.5, 3.2],
      [6.5, 5.5, 2.5, 3.2],
    ],
    throatPos: [-3.5, 0],
    throatLabel: '4.6m Security Funnel',
    splitterPos: [-8.6, 0],
    marshalPositions: [
      { id: 'A1', pos: [-9.2, -2.9] },
      { id: 'B1', pos: [-9.2, 2.9] },
    ],
    peakBase: 5.6,
    peakMitigated: 2.4,
    safeCapacityBase: 1620,
    safeCapacityMitigated: 2640,
    rentalInr: 3400,
    rentalUsd: 41,
    gearSummary: '3× 2m Steel + 2 Marshals',
  },
  {
    id: 'arena',
    label: 'Arena Exit',
    walls: [
      [0, -10.5, 34, 1.1],
      [0, 10.5, 34, 1.1],
      [-2.0, -4.9, 4.5, 4.2],
      [-2.0, 4.9, 4.5, 4.2],
      [5.5, 0, 2.6, 5.4],
    ],
    throatPos: [-2.0, 0],
    throatLabel: '5.6m Vomitory Exit',
    splitterPos: [-7.5, 0],
    marshalPositions: [
      { id: 'A1', pos: [-8.1, -2.7] },
      { id: 'B1', pos: [-8.1, 2.7] },
    ],
    peakBase: 5.1,
    peakMitigated: 2.3,
    safeCapacityBase: 1850,
    safeCapacityMitigated: 2920,
    rentalInr: 3200,
    rentalUsd: 39,
    gearSummary: '4× Steel Rails + 2 Marshals',
  },
];

function createCapsuleGeometry(): THREE.LatheGeometry {
  const pts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.17, 0.0),
    new THREE.Vector2(0.19, 0.08),
    new THREE.Vector2(0.15, 0.72),
    new THREE.Vector2(0.13, 0.94),
    new THREE.Vector2(0.0, 0.98),
  ];
  return new THREE.LatheGeometry(pts, 12);
}

interface MaquetteSceneProps {
  venue: Hero3DVenueSpec;
  withBarriers: boolean;
  cameraMode: HeroCameraMode;
  autoOrbit: boolean;
  paused: boolean;
  reducedMotion: boolean;
  onUserOrbitStart: () => void;
}

function ArchitecturalMaquetteScene({
  venue,
  withBarriers,
  cameraMode,
  autoOrbit,
  paused,
  reducedMotion,
  onUserOrbitStart,
}: MaquetteSceneProps) {
  const { camera } = useThree();
  const controlsRef = useRef<OrbitControlsImpl>(null);

  const bodyMeshRef = useRef<THREE.InstancedMesh>(null);
  const headMeshRef = useRef<THREE.InstancedMesh>(null);
  const barrierGroupRef = useRef<THREE.Group>(null);
  const laneNorthRef = useRef<THREE.MeshBasicMaterial>(null);
  const laneSouthRef = useRef<THREE.MeshBasicMaterial>(null);

  // Smooth camera transition only on explicit cameraMode toggle
  const camTransitionRef = useRef<{
    active: boolean;
    targetPos: THREE.Vector3;
    targetLook: THREE.Vector3;
  }>({
    active: true,
    targetPos: new THREE.Vector3(3.5, 20.5, 22.5),
    targetLook: new THREE.Vector3(0, 0.2, 0),
  });

  useEffect(() => {
    if (cameraMode === 'topdown') {
      camTransitionRef.current.targetPos.set(0, 35.5, 0.05);
      camTransitionRef.current.targetLook.set(0, 0, 0);
    } else {
      camTransitionRef.current.targetPos.set(3.5, 20.5, 22.5);
      camTransitionRef.current.targetLook.set(0, 0.2, 0);
    }
    camTransitionRef.current.active = true;
  }, [cameraMode]);

  const capsuleGeom = useMemo(() => createCapsuleGeometry(), []);
  const headGeom = useMemo(() => new THREE.SphereGeometry(0.145, 10, 8), []);

  const chevronTex = useMemo(() => createHazardChevronTexture('#D99B26', '#1E293B'), []);
  const flowLaneTex = useMemo(() => {
    const tex = createHazardChevronTexture('#F4F1EA', '#2E6F5E');
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(1, 5);
    return tex;
  }, []);

  const heatmapMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: {
          uIntensity: { value: 1.0 },
          uTime: { value: 0 },
        },
        vertexShader: `
          varying vec2 vUv;
          void main() {
            vUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: `
          uniform float uIntensity;
          uniform float uTime;
          varying vec2 vUv;
          void main() {
            vec2 p = (vUv - 0.5) * 2.0;
            float r = length(vec2(p.x * 0.82, p.y * 1.15));
            float core = exp(-r * r * 3.2) * uIntensity;
            if (core < 0.03) discard;
            float pulse = 0.92 + 0.08 * sin(uTime * 2.8 - r * 5.0);
            vec3 ochre = vec3(0.85, 0.51, 0.17);
            vec3 vermilion = vec3(0.88, 0.30, 0.16);
            vec3 crush = vec3(0.92, 0.18, 0.14);
            vec3 col = mix(ochre, vermilion, smoothstep(0.25, 0.65, core));
            col = mix(col, crush, smoothstep(0.65, 0.95, core));
            float ring = 1.0 - smoothstep(0.0, 0.03, abs(r - 0.52));
            float alpha = clamp(core * 0.55 * pulse + ring * 0.18 * uIntensity, 0.0, 0.78);
            gl_FragColor = vec4(col, alpha);
          }
        `,
      }),
    []
  );

  useEffect(() => {
    return () => {
      capsuleGeom.dispose();
      headGeom.dispose();
      chevronTex.dispose();
      flowLaneTex.dispose();
      heatmapMat.dispose();
    };
  }, [capsuleGeom, headGeom, chevronTex, flowLaneTex, heatmapMat]);

  const wallRects = useMemo<HeroWallRect[]>(
    () => venue.walls.map(([cx, cz, w, d]) => ({ cx, cz, w, d })),
    [venue]
  );

  const activeBaffle = useMemo<HeroCircleObstacle | null>(
    () => (withBarriers ? { cx: venue.splitterPos[0], cz: venue.splitterPos[1], r: 1.55 } : null),
    [withBarriers, venue.splitterPos]
  );

  const simRef = useRef<HeroAgentState>({
    px: new Float32Array(HERO_AGENT_COUNT),
    pz: new Float32Array(HERO_AGENT_COUNT),
    vx: new Float32Array(HERO_AGENT_COUNT),
    vz: new Float32Array(HERO_AGENT_COUNT),
    lane: new Uint8Array(HERO_AGENT_COUNT),
    prefSpeed: new Float32Array(HERO_AGENT_COUNT),
    phase: new Float32Array(HERO_AGENT_COUNT),
  });

  const animRef = useRef({ barrierDrop: 0, heatLevel: 1.0 });

  useEffect(() => {
    seedHeroAgents(simRef.current, HERO_AGENT_COUNT, venue.throatPos, wallRects, activeBaffle);
  }, [venue.id, venue.throatPos, wallRects]);

  useEffect(() => {
    if (withBarriers && activeBaffle) {
      resolveHeroAllObstacles(
        simRef.current,
        HERO_AGENT_COUNT,
        wallRects,
        activeBaffle,
        HERO_AGENT_RADIUS + 0.06,
        true
      );
    }
  }, [withBarriers, wallRects, activeBaffle]);

  const dummy = useMemo(() => new THREE.Object3D(), []);
  const colorScratch = useMemo(() => new THREE.Color(), []);
  const headScratch = useMemo(() => new THREE.Color(), []);
  const nominalCol = useMemo(() => new THREE.Color('#3B4D61'), []);
  const denseCol = useMemo(() => new THREE.Color('#D9822B'), []);
  const surgeCol = useMemo(() => new THREE.Color('#EA5820'), []);
  const crushCol = useMemo(() => new THREE.Color('#C83E2B'), []);
  const headDarkCol = useMemo(() => new THREE.Color('#1E293B'), []);

  useFrame((state, rawDelta) => {
    const dt = paused || reducedMotion ? 0 : Math.min(0.033, rawDelta);

    // Camera mode transition (releases immediately when close or on user orbit)
    if (camTransitionRef.current.active) {
      const lerpAlpha = reducedMotion ? 1 : Math.min(1, rawDelta * 6.5);
      camera.position.lerp(camTransitionRef.current.targetPos, lerpAlpha);
      if (controlsRef.current) {
        controlsRef.current.target.lerp(camTransitionRef.current.targetLook, lerpAlpha);
        controlsRef.current.update();
      } else {
        camera.lookAt(camTransitionRef.current.targetLook);
      }
      if (camera.position.distanceTo(camTransitionRef.current.targetPos) < 0.08) {
        camera.position.copy(camTransitionRef.current.targetPos);
        camTransitionRef.current.active = false;
      }
    }

    const anim = animRef.current;
    const targetDrop = withBarriers ? 1 : 0;
    anim.barrierDrop +=
      (targetDrop - anim.barrierDrop) * (reducedMotion ? 1 : Math.min(1, rawDelta * 10));
    anim.heatLevel +=
      ((withBarriers ? 0.16 : 1.0) - anim.heatLevel) *
      (reducedMotion ? 1 : Math.min(1, rawDelta * 3.8));

    heatmapMat.uniforms.uIntensity.value = anim.heatLevel;
    heatmapMat.uniforms.uTime.value = state.clock.elapsedTime;

    if (barrierGroupRef.current) {
      barrierGroupRef.current.visible = anim.barrierDrop > 0.02;
      const dropY = (1 - anim.barrierDrop) * 1.4;
      barrierGroupRef.current.position.set(venue.splitterPos[0], dropY, venue.splitterPos[1]);
      barrierGroupRef.current.scale.setScalar(0.85 + 0.15 * anim.barrierDrop);
    }

    if (withBarriers) {
      flowLaneTex.offset.y -= dt * 1.4;
      if (laneNorthRef.current) laneNorthRef.current.opacity = 0.65 * anim.barrierDrop;
      if (laneSouthRef.current) laneSouthRef.current.opacity = 0.65 * anim.barrierDrop;
    }

    const body = bodyMeshRef.current;
    const head = headMeshRef.current;
    if (!body || !head) return;

    const s = simRef.current;
    if (!paused && !reducedMotion) {
      stepHeroAgents(
        s,
        HERO_AGENT_COUNT,
        rawDelta,
        withBarriers,
        venue.throatPos,
        wallRects,
        activeBaffle
      );
    }

    const [tx] = venue.throatPos;
    for (let i = 0; i < HERO_AGENT_COUNT; i++) {
      const px = s.px[i];
      const pz = s.pz[i];
      const speed = Math.hypot(s.vx[i], s.vz[i]);
      const nearThroat = !withBarriers && Math.abs(px - tx) < 4.2 && Math.abs(pz) < 2.6;
      const nearApproach = !withBarriers && px > tx - 8.2 && px <= tx - 3.6;

      const bob = paused || reducedMotion ? 0 : Math.abs(Math.sin(px * 1.4 + s.phase[i])) * 0.03;
      const yaw = speed > 0.12 ? Math.atan2(s.vx[i], s.vz[i]) : Math.PI / 2;

      dummy.position.set(px, 0.02 + bob, pz);
      dummy.rotation.set(0, yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      body.setMatrixAt(i, dummy.matrix);

      dummy.position.set(px, 1.07 + bob, pz);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      head.setMatrixAt(i, dummy.matrix);

      if (nearThroat && speed < 1.8) colorScratch.copy(crushCol);
      else if (nearApproach && speed < 2.4) colorScratch.copy(surgeCol);
      else if (!withBarriers && speed < 2.6) colorScratch.copy(denseCol);
      else colorScratch.copy(nominalCol);

      headScratch.copy(colorScratch).lerp(headDarkCol, 0.35);
      body.setColorAt(i, colorScratch);
      head.setColorAt(i, headScratch);
    }

    body.instanceMatrix.needsUpdate = true;
    head.instanceMatrix.needsUpdate = true;
    if (body.instanceColor) body.instanceColor.needsUpdate = true;
    if (head.instanceColor) head.instanceColor.needsUpdate = true;
  });

  return (
    <>
      <color attach="background" args={['#EAE6DC']} />
      <fogExp2 attach="fog" args={['#EAE6DC', 0.012]} />

      <hemisphereLight args={['#FAF8F3', '#C7C1B5', 0.95]} />
      <directionalLight
        position={[16, 26, 14]}
        intensity={1.35}
        color="#FFF9EE"
        castShadow
        shadow-mapSize-width={1024}
        shadow-mapSize-height={1024}
        shadow-bias={-0.0004}
        shadow-camera-left={-22}
        shadow-camera-right={22}
        shadow-camera-top={16}
        shadow-camera-bottom={-16}
      />
      <directionalLight position={[-14, 12, -12]} intensity={0.55} color="#D8E3F0" />

      <OrbitControls
        ref={controlsRef}
        makeDefault
        enableDamping
        dampingFactor={0.07}
        minDistance={12}
        maxDistance={46}
        minPolarAngle={0.05}
        maxPolarAngle={Math.PI / 2 - 0.1}
        autoRotate={autoOrbit && cameraMode === 'isometric' && !paused && !reducedMotion}
        autoRotateSpeed={0.45}
        onStart={() => {
          camTransitionRef.current.active = false;
          onUserOrbitStart();
        }}
      />

      {/* Matte Architectural Stone Maquette Slab & Grid */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.02, 0]} receiveShadow>
        <planeGeometry args={[180, 180]} />
        <meshStandardMaterial color="#E6E1D6" roughness={0.94} metalness={0.02} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.005, 0]} receiveShadow>
        <planeGeometry args={[36, 22]} />
        <meshStandardMaterial color="#F3F0E8" roughness={0.9} metalness={0.02} />
      </mesh>
      <gridHelper args={[64, 32, '#C7C1B5', '#DCD7CA']} position={[0, 0.005, 0]} />

      {/* Floor Congestion Heatmap Plane beneath choke zone */}
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[venue.throatPos[0] - 0.8, 0.015, venue.throatPos[1]]}
        material={heatmapMat}
      >
        <planeGeometry args={[13.5, 9.6]} />
      </mesh>

      {/* Extruded 3D Structural Walls */}
      {venue.walls.map(([wx, wz, ww, wd], idx) => (
        <group key={`${venue.id}-w-${idx}`} position={[wx, 0, wz]}>
          <mesh position={[0, 0.95, 0]} castShadow receiveShadow>
            <boxGeometry args={[ww, 1.9, wd]} />
            <meshStandardMaterial color="#CFC9BD" roughness={0.86} metalness={0.04} />
          </mesh>
          <mesh position={[0, 1.94, 0]} castShadow>
            <boxGeometry args={[ww + 0.08, 0.08, wd + 0.08]} />
            <meshStandardMaterial color="#8E877B" roughness={0.55} metalness={0.08} />
          </mesh>
        </group>
      ))}

      {/* Labeled Entry & Exit Portals */}
      <group position={[-15.8, 0, 0]}>
        <mesh position={[0, 0.03, 0]}>
          <boxGeometry args={[0.45, 0.06, 6.2]} />
          <meshStandardMaterial color="#D9822B" roughness={0.45} />
        </mesh>
        <mesh position={[0, 1.35, -3.1]} castShadow>
          <boxGeometry args={[0.35, 2.7, 0.35]} />
          <meshStandardMaterial color="#1E293B" roughness={0.5} metalness={0.25} />
        </mesh>
        <mesh position={[0, 1.35, 3.1]} castShadow>
          <boxGeometry args={[0.35, 2.7, 0.35]} />
          <meshStandardMaterial color="#1E293B" roughness={0.5} metalness={0.25} />
        </mesh>
        <Html position={[0, 3.15, 0]} center distanceFactor={28}>
          <div className="pointer-events-none select-none whitespace-nowrap px-2 py-0.5 rounded-[3px] bg-[#1E293B]/92 text-[#FFFFFF] text-[9.5px] font-mono font-semibold tracking-wider uppercase shadow-sm border border-[#475569]">
            ENTRY INFLOW
          </div>
        </Html>
      </group>

      <group position={[15.8, 0, 0]}>
        <mesh position={[0, 0.03, 0]}>
          <boxGeometry args={[0.45, 0.06, 16.5]} />
          <meshStandardMaterial color="#2E6F5E" roughness={0.45} />
        </mesh>
        <Html position={[0, 2.4, 0]} center distanceFactor={28}>
          <div className="pointer-events-none select-none whitespace-nowrap px-2 py-0.5 rounded-[3px] bg-[#2E6F5E]/92 text-[#FFFFFF] text-[9.5px] font-mono font-semibold tracking-wider uppercase shadow-sm border border-[#4E9A86]">
            EXIT PORTAL
          </div>
        </Html>
      </group>

      {/* Deployed 3D Steel V-Splitter Barricades & Marshals (A1, B1) */}
      <group ref={barrierGroupRef} position={[venue.splitterPos[0], 0, venue.splitterPos[1]]} visible={false}>
        {/* Central Galvanized Steel V-Splitter Nose */}
        <mesh position={[0, 0.54, 0]} rotation={[0, Math.PI / 4, 0]} castShadow receiveShadow>
          <boxGeometry args={[1.35, 1.08, 1.35]} />
          <meshStandardMaterial map={chevronTex} roughness={0.38} metalness={0.45} />
        </mesh>
        {/* Top Steel Rail Cap */}
        <mesh position={[0, 1.12, 0]} rotation={[0, Math.PI / 4, 0]} castShadow>
          <boxGeometry args={[1.45, 0.08, 1.45]} />
          <meshStandardMaterial color="#94A3B8" roughness={0.28} metalness={0.75} />
        </mesh>
        {/* Angled Steel Barricade Wing North */}
        <mesh position={[0.95, 0.54, -1.35]} rotation={[0, 0.56, 0]} castShadow receiveShadow>
          <boxGeometry args={[2.5, 1.0, 0.16]} />
          <meshStandardMaterial color="#CBD5E1" roughness={0.32} metalness={0.72} />
        </mesh>
        <mesh position={[0.95, 0.96, -1.35]} rotation={[0, 0.56, 0]}>
          <boxGeometry args={[2.54, 0.14, 0.2]} />
          <meshStandardMaterial map={chevronTex} roughness={0.45} />
        </mesh>
        {/* Angled Steel Barricade Wing South */}
        <mesh position={[0.95, 0.54, 1.35]} rotation={[0, -0.56, 0]} castShadow receiveShadow>
          <boxGeometry args={[2.5, 1.0, 0.16]} />
          <meshStandardMaterial color="#CBD5E1" roughness={0.32} metalness={0.72} />
        </mesh>
        <mesh position={[0.95, 0.96, 1.35]} rotation={[0, -0.56, 0]}>
          <boxGeometry args={[2.54, 0.14, 0.2]} />
          <meshStandardMaterial map={chevronTex} roughness={0.45} />
        </mesh>
      </group>

      {/* Live Marshal Markers A1 & B1 + Relief Lane Ribbons */}
      {withBarriers && (
        <>
          {venue.marshalPositions.map((m) => (
            <group key={m.id} position={[m.pos[0], 0, m.pos[1]]}>
              <mesh position={[0, 0.58, 0]} castShadow>
                <cylinderGeometry args={[0.24, 0.28, 1.15, 12]} />
                <meshStandardMaterial color="#EAB308" roughness={0.45} />
              </mesh>
              <mesh position={[0, 1.28, 0]} castShadow>
                <sphereGeometry args={[0.2, 10, 10]} />
                <meshStandardMaterial color="#1E293B" roughness={0.5} />
              </mesh>
              <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.025, 0]}>
                <ringGeometry args={[0.42, 0.62, 20]} />
                <meshBasicMaterial color="#EAB308" transparent opacity={0.85} />
              </mesh>
              <Html position={[0, 1.85, 0]} center distanceFactor={24}>
                <div className="pointer-events-none select-none px-1.5 py-0.5 rounded-[3px] bg-[#FEF08A] text-[#141413] border border-[#CA8A04] text-[9px] font-mono font-bold shadow-sm">
                  MARSHAL {m.id}
                </div>
              </Html>
            </group>
          ))}

          {/* Open Relief Lanes North & South */}
          <mesh rotation={[-Math.PI / 2, 0, -Math.PI / 2]} position={[0.2, 0.025, -7.85]}>
            <planeGeometry args={[1.65, 21]} />
            <meshBasicMaterial
              ref={laneNorthRef}
              map={flowLaneTex}
              transparent
              opacity={0.62}
              depthWrite={false}
            />
          </mesh>
          <mesh rotation={[-Math.PI / 2, 0, -Math.PI / 2]} position={[0.2, 0.025, 7.85]}>
            <planeGeometry args={[1.65, 21]} />
            <meshBasicMaterial
              ref={laneSouthRef}
              map={flowLaneTex}
              transparent
              opacity={0.62}
              depthWrite={false}
            />
          </mesh>
        </>
      )}

      {/* 280 Smooth Pedestrian InstancedMesh Capsules */}
      <instancedMesh
        ref={bodyMeshRef}
        args={[capsuleGeom, undefined, HERO_AGENT_COUNT]}
        castShadow
        receiveShadow
        frustumCulled={false}
      >
        <meshStandardMaterial roughness={0.62} metalness={0.08} />
      </instancedMesh>
      <instancedMesh
        ref={headMeshRef}
        args={[headGeom, undefined, HERO_AGENT_COUNT]}
        castShadow
        frustumCulled={false}
      >
        <meshStandardMaterial roughness={0.55} metalness={0.06} />
      </instancedMesh>
    </>
  );
}

/**
 * Interactive 3D Hero Venue Modeler for the landing page (lazy-loaded).
 */
export default function Hero3DModeler() {
  const [venueId, setVenueId] = useState<Hero3DVenueId>('railway');
  const [withBarriers, setWithBarriers] = useState(false);
  const [cameraMode, setCameraMode] = useState<HeroCameraMode>('isometric');
  const [autoOrbit, setAutoOrbit] = useState(true);
  const [paused, setPaused] = useState(false);
  const heroGlCleanupRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    return () => {
      heroGlCleanupRef.current?.();
      heroGlCleanupRef.current = null;
    };
  }, []);

  const currency = useEntitlementStore((s) => s.currency);
  const isInr = currency === 'INR';

  const reducedMotion = useMemo(
    () =>
      typeof window !== 'undefined' &&
      Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches),
    []
  );

  const activeVenue = HERO_3D_VENUES.find((v) => v.id === venueId) ?? HERO_3D_VENUES[0];

  const rentalLabel = isInr
    ? `₹${activeVenue.rentalInr.toLocaleString('en-IN')}/day`
    : `$${activeVenue.rentalUsd}/day`;

  return (
    <div
      aria-label="Interactive 3D Architectural Venue Modeler"
      className="rounded-[8px] border border-[#DFDCD3] overflow-hidden bg-[#FFFFFF] flex flex-col shadow-[0_12px_32px_rgba(20,20,19,0.06)]"
    >
      {/* Top 3D Venue Switcher + Camera Toggle Bar */}
      <div className="px-3.5 py-2.5 border-b border-[#DFDCD3] bg-[#EFECE4] flex flex-wrap items-center justify-between gap-2">
        <div
          role="tablist"
          aria-label="3D Venue Switcher"
          className="flex flex-wrap items-center gap-1"
        >
          {HERO_3D_VENUES.map((v) => {
            const active = v.id === venueId;
            return (
              <button
                key={v.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setVenueId(v.id);
                  setWithBarriers(false);
                }}
                className={`px-2.5 py-1 rounded-[4px] text-[11.5px] font-medium transition-colors ${
                  active
                    ? 'bg-[#1E293B] text-[#FFFFFF] font-semibold'
                    : 'text-[#52504A] hover:text-[#141413] hover:bg-[#E5E1D6]'
                }`}
              >
                {v.label}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-1.5">
          {/* Camera Toggle: 3D Isometric / Top-Down Plan */}
          <div
            role="group"
            aria-label="3D Camera Mode"
            className="inline-flex p-0.5 rounded-[4px] bg-[#FFFFFF] border border-[#DFDCD3]"
          >
            <button
              type="button"
              aria-pressed={cameraMode === 'isometric'}
              onClick={() => {
                setCameraMode('isometric');
                setAutoOrbit(true);
              }}
              className={`px-2 py-1 rounded-[2px] text-[11px] font-medium flex items-center gap-1 transition-colors ${
                cameraMode === 'isometric'
                  ? 'bg-[#1E293B] text-[#FFFFFF]'
                  : 'text-[#52504A] hover:text-[#141413]'
              }`}
            >
              <Box className="w-3 h-3" />
              <span>3D Isometric</span>
            </button>
            <button
              type="button"
              aria-pressed={cameraMode === 'topdown'}
              onClick={() => setCameraMode('topdown')}
              className={`px-2 py-1 rounded-[2px] text-[11px] font-medium flex items-center gap-1 transition-colors ${
                cameraMode === 'topdown'
                  ? 'bg-[#1E293B] text-[#FFFFFF]'
                  : 'text-[#52504A] hover:text-[#141413]'
              }`}
            >
              <Eye className="w-3 h-3" />
              <span>Top-Down Plan</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => setPaused((p) => !p)}
            aria-pressed={paused}
            title={paused ? 'Resume 3D crowd' : 'Pause 3D crowd'}
            className="p-1.5 rounded-[4px] bg-[#FFFFFF] border border-[#DFDCD3] text-[#141413] hover:border-[#141413] transition-colors"
          >
            {paused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {/* Live 3D Architectural Maquette Canvas */}
      <div className="relative h-[280px] sm:h-[370px] w-full bg-[#EAE6DC]">
        <WebGLErrorBoundary
          fallback={(retry, msg) => <HeroModelerFallback message={msg} onRetry={retry} />}
        >
          <Canvas
            shadows
            dpr={[1, 1.5]}
            camera={{ position: [3.5, 20.5, 22.5], fov: 38, near: 0.5, far: 150 }}
            gl={{ antialias: true, powerPreference: 'high-performance' }}
            onCreated={({ gl }) => {
              heroGlCleanupRef.current?.();
              const canvas = gl.domElement;
              const onLost = (e: Event) => {
                e.preventDefault();
              };
              canvas.addEventListener('webglcontextlost', onLost);
              heroGlCleanupRef.current = () => {
                canvas.removeEventListener('webglcontextlost', onLost);
                try {
                  gl.renderLists?.dispose();
                  gl.dispose();
                } catch {
                  // ignore teardown errors
                }
              };
            }}
          >
            <ArchitecturalMaquetteScene
              venue={activeVenue}
              withBarriers={withBarriers}
              cameraMode={cameraMode}
              autoOrbit={autoOrbit}
              paused={paused}
              reducedMotion={reducedMotion}
              onUserOrbitStart={() => setAutoOrbit(false)}
            />
          </Canvas>
        </WebGLErrorBoundary>

        {/* Subtle Drag to Orbit 3D Hint Badge */}
        <div className="pointer-events-none absolute top-2.5 left-2.5 max-w-[calc(100%-20px)] inline-flex items-center gap-1.5 px-2 py-1 rounded-[4px] bg-[#FFFFFF]/92 backdrop-blur-[2px] border border-[#DFDCD3] text-[10px] sm:text-[10.5px] font-medium text-[#141413] shadow-sm">
          <Move3d className="w-3.5 h-3.5 text-[#1E293B] shrink-0" />
          <span className="whitespace-nowrap">Drag to orbit 3D</span>
          <span className="text-[#8E877B]">·</span>
          <span className="font-mono text-[#52504A] truncate">{activeVenue.throatLabel}</span>
        </div>

        {/* Compact Density Legend */}
        <div className="pointer-events-none absolute bottom-2.5 left-2.5 inline-flex items-center gap-2 px-2 py-1 rounded-[4px] bg-[#FFFFFF]/92 backdrop-blur-[2px] border border-[#DFDCD3] text-[10px] font-mono text-[#52504A]">
          <span className="flex items-center gap-1">
            <span className="w-2 h-2 rounded-full bg-[#3B4D61]" /> Nominal
          </span>
          <span className="flex items-center gap-1">
            <span className="w-2 h-2 rounded-full bg-[#D9822B]" /> Dense
          </span>
          <span className="flex items-center gap-1">
            <span className="w-2 h-2 rounded-full bg-[#C83E2B]" /> Crush
          </span>
        </div>
      </div>

      {/* Dedicated 3D Barricade Modeling Strip (Cleanly responsive down to 375px) */}
      <div className="px-3.5 py-2 border-t border-[#DFDCD3] bg-[#FCFBF8] flex flex-wrap items-center justify-between gap-2">
        <span className="text-[10.5px] font-mono uppercase tracking-[0.06em] text-[#52504A]">
          3D Barricade Modeling
        </span>
        <div
          role="group"
          aria-label="3D Barricade Deployment Toggle"
          className="flex flex-wrap w-full sm:w-auto p-0.5 rounded-[4px] bg-[#EFECE4] border border-[#DFDCD3]"
        >
          <button
            type="button"
            aria-pressed={!withBarriers}
            onClick={() => setWithBarriers(false)}
            className={`flex-1 sm:flex-none px-2.5 py-1.5 rounded-[3px] text-[11px] font-medium transition-colors ${
              !withBarriers
                ? 'bg-[#1E293B] text-[#FFFFFF] font-semibold'
                : 'text-[#52504A] hover:text-[#141413]'
            }`}
          >
            Baseline (No Barriers)
          </button>
          <button
            type="button"
            aria-pressed={withBarriers}
            onClick={() => setWithBarriers(true)}
            className={`flex-1 sm:flex-none px-2.5 py-1.5 rounded-[3px] text-[11px] font-semibold flex items-center justify-center gap-1.5 transition-colors ${
              withBarriers
                ? 'bg-[#2E6F5E] text-[#FFFFFF]'
                : 'text-[#2E6F5E] hover:bg-[#FFFFFF]'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
            <span>+ Deploy 3D Steel V-Splitter &amp; Marshals</span>
          </button>
        </div>
      </div>

      {/* Crisp 3-Stat Commercial Outcome Bar */}
      <div className="px-4 py-3 border-t border-[#DFDCD3] bg-[#EFECE4] grid grid-cols-1 sm:grid-cols-3 gap-2 sm:gap-4 text-[11.5px] font-mono tabular-nums">
        <div className="flex items-baseline justify-between sm:justify-start gap-1.5">
          <span className="font-sans text-[#52504A] font-medium">Peak Density:</span>
          <strong className={withBarriers ? 'text-[#2E6F5E]' : 'text-[#C84B24]'}>
            {withBarriers
              ? `${activeVenue.peakBase.toFixed(1)} → ${activeVenue.peakMitigated.toFixed(1)} ppl/m²`
              : `${activeVenue.peakBase.toFixed(1)} ppl/m² (LOS F)`}
          </strong>
        </div>

        <div className="flex items-baseline justify-between sm:justify-start gap-1.5">
          <span className="font-sans text-[#52504A] font-medium">Safe Capacity:</span>
          <strong className="text-[#141413]">
            {withBarriers
              ? `${activeVenue.safeCapacityMitigated.toLocaleString()} ppl`
              : `${activeVenue.safeCapacityBase.toLocaleString()} ppl`}
          </strong>
        </div>

        <div className="flex items-baseline justify-between sm:justify-start gap-1.5">
          <span className="font-sans text-[#52504A] font-medium">Est. Rental Gear:</span>
          <strong className="text-[#141413]">
            {withBarriers ? rentalLabel : `${rentalLabel} (recommended)`}
          </strong>
        </div>
      </div>
    </div>
  );
}
