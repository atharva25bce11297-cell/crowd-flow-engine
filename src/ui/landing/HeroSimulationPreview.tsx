import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { RotateCcw, Zap } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { createHazardChevronTexture } from '../../scene/textures';
import { useSimStore } from '../../store/useSimStore';
import { THEME_TOKENS, UiThemeMode } from '../../theme/warmConcrete';
import { WebGLErrorBoundary } from '../shared';
import {
  HeroAgentState,
  HeroCircleObstacle,
  HeroWallRect,
  HERO_AGENT_RADIUS,
  resolveHeroAllObstacles,
  seedHeroAgents,
  stepHeroAgents,
} from './heroPhysics';

const HERO_AGENT_COUNT = 160;

interface HeroSceneProps {
  rerouted: boolean;
  uiTheme: UiThemeMode;
  pointerRef: React.MutableRefObject<{ x: number; y: number }>;
  reducedMotion: boolean;
  onLiveDensity: (peakPplM2: number) => void;
}

const WALL_BLOCKS: Array<[number, number, number, number]> = [
  [0, -10.5, 34, 1.1],
  [0, 10.5, 34, 1.1],
  [0, -5.2, 13.5, 1.2],
  [0, 5.2, 13.5, 1.2],
  [0, -2.55, 3.8, 2.2],
  [0, 2.55, 3.8, 2.2],
];

function createHeroCapsuleGeometry(): THREE.LatheGeometry {
  const pts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.18, 0.0),
    new THREE.Vector2(0.19, 0.06),
    new THREE.Vector2(0.15, 0.72),
    new THREE.Vector2(0.13, 0.94),
    new THREE.Vector2(0.0, 0.98),
  ];
  return new THREE.LatheGeometry(pts, 12);
}

function HeroIsometricScene({
  rerouted,
  uiTheme,
  pointerRef,
  reducedMotion,
  onLiveDensity,
}: HeroSceneProps) {
  const { camera } = useThree();
  const baseCamPos = useMemo(() => new THREE.Vector3(1.5, 19.5, 20.5), []);
  const palette = THEME_TOKENS[uiTheme];
  const isDark = uiTheme === 'dark';

  const bodyMeshRef = useRef<THREE.InstancedMesh>(null);
  const crownMeshRef = useRef<THREE.InstancedMesh>(null);
  const splitterGroupRef = useRef<THREE.Group>(null);
  const ribbonNorthMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const ribbonSouthMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const densityReportAccum = useRef(0);

  const capsuleGeom = useMemo(() => createHeroCapsuleGeometry(), []);
  const splitterChevronTex = useMemo(
    () => createHazardChevronTexture('#D99B26', '#141311'),
    []
  );
  const flowChevronTex = useMemo(() => {
    const tex = createHazardChevronTexture('#1C1A17', '#4E9A86');
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(1, 5);
    return tex;
  }, []);

  // Thermal core floor shader at central choke throat
  const thermalCoreMat = useMemo(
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
            float r = length(vec2(p.x * 0.85, p.y * 1.15));
            float core = exp(-r * r * 3.4) * uIntensity;
            if (core < 0.04) discard;
            float pulse = 0.92 + 0.08 * sin(uTime * 3.2 - r * 6.0);
            vec3 amber = vec3(0.85, 0.61, 0.15);
            vec3 vermilion = vec3(0.91, 0.36, 0.16);
            vec3 hot = vec3(1.0, 0.23, 0.12);
            vec3 col = mix(amber, vermilion, smoothstep(0.25, 0.65, core));
            col = mix(col, hot, smoothstep(0.65, 0.95, core));
            float ring1 = 1.0 - smoothstep(0.0, 0.035, abs(r - 0.42));
            float ring2 = 1.0 - smoothstep(0.0, 0.035, abs(r - 0.68));
            float alpha = clamp(core * 0.62 * pulse + (ring1 + ring2) * 0.22 * uIntensity, 0.0, 0.84);
            gl_FragColor = vec4(col, alpha);
          }
        `,
      }),
    []
  );

  useEffect(() => {
    return () => {
      capsuleGeom.dispose();
      splitterChevronTex.dispose();
      flowChevronTex.dispose();
      thermalCoreMat.dispose();
    };
  }, [capsuleGeom, splitterChevronTex, flowChevronTex, thermalCoreMat]);

  const simRef = useRef<HeroAgentState>({
    px: new Float32Array(HERO_AGENT_COUNT),
    pz: new Float32Array(HERO_AGENT_COUNT),
    vx: new Float32Array(HERO_AGENT_COUNT),
    vz: new Float32Array(HERO_AGENT_COUNT),
    lane: new Uint8Array(HERO_AGENT_COUNT),
    prefSpeed: new Float32Array(HERO_AGENT_COUNT),
    phase: new Float32Array(HERO_AGENT_COUNT),
  });
  const animRef = useRef({ springY: 0, thermalLevel: 1.0 });

  const wallRects = useMemo<HeroWallRect[]>(
    () => WALL_BLOCKS.map(([cx, cz, w, d]) => ({ cx, cz, w, d })),
    []
  );
  const activeBaffle = useMemo<HeroCircleObstacle | null>(
    () => (rerouted ? { cx: -6.45, cz: 0, r: 1.55 } : null),
    [rerouted]
  );

  useEffect(() => {
    seedHeroAgents(simRef.current, HERO_AGENT_COUNT, [-1.2, 0], wallRects, activeBaffle);
  }, [wallRects]);

  useEffect(() => {
    if (rerouted && activeBaffle) {
      resolveHeroAllObstacles(
        simRef.current,
        HERO_AGENT_COUNT,
        wallRects,
        activeBaffle,
        HERO_AGENT_RADIUS + 0.05,
        true
      );
    }
  }, [rerouted, wallRects, activeBaffle]);

  const dummy = useMemo(() => new THREE.Object3D(), []);
  const colorScratch = useMemo(() => new THREE.Color(), []);
  const crownScratch = useMemo(() => new THREE.Color(), []);
  const slateColor = useMemo(() => new THREE.Color(isDark ? '#78828E' : '#57606A'), [isDark]);
  const warnColor = useMemo(() => new THREE.Color('#D99B26'), []);
  const orangeColor = useMemo(() => new THREE.Color('#EA6C20'), []);
  const crushColor = useMemo(() => new THREE.Color('#E8452A'), []);
  const crownTint = useMemo(() => new THREE.Color(isDark ? '#EAE6DF' : '#2D2B28'), [isDark]);

  useFrame((state, rawDelta) => {
    const dt = reducedMotion ? 0 : Math.min(0.033, rawDelta);
    const s = simRef.current;
    const anim = animRef.current;

    const maxSwayRad = (3.5 * Math.PI) / 180;
    const tx = reducedMotion ? 0 : pointerRef.current.x * maxSwayRad * 18;
    const tz = reducedMotion ? 0 : pointerRef.current.y * maxSwayRad * 14;
    camera.position.x += (baseCamPos.x + tx - camera.position.x) * 0.08;
    camera.position.z += (baseCamPos.z + tz - camera.position.z) * 0.08;
    camera.position.y += (baseCamPos.y - camera.position.y) * 0.08;
    camera.lookAt(0, 0.35, 0);

    const targetSpring = rerouted ? 1 : 0;
    anim.springY += (targetSpring - anim.springY) * (reducedMotion ? 1 : Math.min(1, rawDelta * 10));
    anim.thermalLevel += ((rerouted ? 0.12 : 1.0) - anim.thermalLevel) * (reducedMotion ? 1 : Math.min(1, rawDelta * 3.5));

    thermalCoreMat.uniforms.uIntensity.value = anim.thermalLevel;
    thermalCoreMat.uniforms.uTime.value = state.clock.elapsedTime;

    if (splitterGroupRef.current) {
      splitterGroupRef.current.visible = anim.springY > 0.02;
      splitterGroupRef.current.scale.set(1, Math.max(0.01, anim.springY), 1);
    }

    if (rerouted) {
      flowChevronTex.offset.y -= dt * 1.5;
      if (ribbonNorthMatRef.current) ribbonNorthMatRef.current.opacity = 0.72 * anim.springY;
      if (ribbonSouthMatRef.current) ribbonSouthMatRef.current.opacity = 0.72 * anim.springY;
    }

    const body = bodyMeshRef.current;
    const crown = crownMeshRef.current;
    if (!body || !crown) return;

    const { throatCount } = reducedMotion
      ? { throatCount: 0 }
      : stepHeroAgents(s, HERO_AGENT_COUNT, rawDelta, rerouted, [-1.2, 0], wallRects, activeBaffle);

    for (let i = 0; i < HERO_AGENT_COUNT; i++) {
      const x = s.px[i];
      const inThroat = !rerouted && x > -4.6 && x < 2.2 && Math.abs(s.pz[i]) < 2.2;
      const nearApproach = !rerouted && x > -7.8 && x <= -4.6;

      const bob = reducedMotion ? 0 : Math.abs(Math.sin(s.px[i] * 1.5 + s.phase[i])) * 0.03;
      const yaw = Math.hypot(s.vx[i], s.vz[i]) > 0.15 ? Math.atan2(s.vx[i], s.vz[i]) : Math.PI / 2;
      dummy.position.set(s.px[i], 0.02 + bob, s.pz[i]);
      dummy.rotation.set(0, yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      body.setMatrixAt(i, dummy.matrix);

      dummy.position.set(s.px[i], 1.12 + bob, s.pz[i]);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      crown.setMatrixAt(i, dummy.matrix);

      if (inThroat) colorScratch.copy(crushColor);
      else if (nearApproach) colorScratch.copy(orangeColor);
      else if (rerouted) colorScratch.copy(slateColor);
      else colorScratch.copy(warnColor);

      crownScratch.copy(colorScratch).lerp(crownTint, 0.22);
      body.setColorAt(i, colorScratch);
      crown.setColorAt(i, crownScratch);
    }

    body.instanceMatrix.needsUpdate = true;
    crown.instanceMatrix.needsUpdate = true;
    if (body.instanceColor) body.instanceColor.needsUpdate = true;
    if (crown.instanceColor) crown.instanceColor.needsUpdate = true;

    densityReportAccum.current += rawDelta;
    if (densityReportAccum.current >= 0.25) {
      densityReportAccum.current = 0;
      const computedPeak = rerouted
        ? Number((2.2 + (throatCount / HERO_AGENT_COUNT) * 1.6).toFixed(1))
        : Number(Math.max(4.6, Math.min(5.5, 4.4 + (throatCount / HERO_AGENT_COUNT) * 2.2)).toFixed(1));
      onLiveDensity(computedPeak);
    }
  });

  const wallHex = isDark ? '#2C2A26' : '#CFC9BD';
  const roofHex = isDark ? '#524E47' : '#8E877B';
  const stageBg = isDark ? '#161513' : '#EAE6DF';
  const slabBg = isDark ? '#1B1A18' : '#E6E1D6';

  return (
    <>
      <color attach="background" args={[stageBg]} />
      <fogExp2 attach="fog" args={[stageBg, 0.018]} />

      <hemisphereLight
        args={[
          uiTheme === 'print' ? '#FAF8F3' : '#DCE2EA',
          uiTheme === 'print' ? '#C7C1B5' : '#23211D',
          uiTheme === 'print' ? 0.8 : 0.6,
        ]}
      />
      <directionalLight
        position={[14, 24, 12]}
        intensity={palette.keyLightIntensity}
        color={palette.keyLightColor}
        castShadow
        shadow-mapSize-width={1024}
        shadow-mapSize-height={1024}
        shadow-bias={-0.0004}
        shadow-camera-left={-24}
        shadow-camera-right={24}
        shadow-camera-top={18}
        shadow-camera-bottom={-18}
      />
      <directionalLight
        position={[-14, 10, -14]}
        intensity={palette.rimLightIntensity * 0.85}
        color={palette.rimLightColor}
      />

      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.02, 0]} receiveShadow>
        <planeGeometry args={[180, 180]} />
        <meshStandardMaterial color={slabBg} roughness={0.92} metalness={0.04} />
      </mesh>
      <gridHelper args={[72, 36, palette.gridMajor, palette.gridMinor]} position={[0, 0.005, 0]} />

      {/* Thermal Core Projection beneath the central bottleneck */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[-1.4, 0.015, 0]} material={thermalCoreMat}>
        <planeGeometry args={[12.5, 9.5]} />
      </mesh>

      {/* Monolithic Architectural Walls */}
      {WALL_BLOCKS.map(([wx, wz, ww, wd], idx) => (
        <group key={idx} position={[wx, 0, wz]}>
          <mesh position={[0, 0.9, 0]} castShadow receiveShadow>
            <boxGeometry args={[ww, 1.8, wd]} />
            <meshStandardMaterial color={wallHex} roughness={0.88} metalness={0.04} />
          </mesh>
          <mesh position={[0, 1.82, 0]} castShadow>
            <boxGeometry args={[ww + 0.06, 0.05, wd + 0.06]} />
            <meshStandardMaterial color={roofHex} roughness={0.5} metalness={0.06} />
          </mesh>
        </group>
      ))}

      {/* Entry & Exit Threshold Strips */}
      <mesh position={[-15.8, 0.03, 0]}>
        <boxGeometry args={[0.35, 0.05, 5.2]} />
        <meshStandardMaterial color="#D99B26" roughness={0.5} />
      </mesh>
      <mesh position={[15.8, 0.03, 0]}>
        <boxGeometry args={[0.35, 0.05, 16.5]} />
        <meshStandardMaterial color="#4E9A86" roughness={0.5} />
      </mesh>

      {/* Spring-Rising Splitter Barricade + Parallel Bypass Ribbons */}
      <group ref={splitterGroupRef} position={[-6.8, 0, 0]} visible={false}>
        <mesh position={[0, 0.48, 0]} rotation={[0, Math.PI / 4, 0]} castShadow>
          <boxGeometry args={[1.3, 0.92, 1.3]} />
          <meshStandardMaterial map={splitterChevronTex} roughness={0.4} />
        </mesh>
        <mesh position={[0.7, 0.56, 1.1]} rotation={[0, -0.58, 0]} castShadow>
          <boxGeometry args={[2.3, 0.72, 0.22]} />
          <meshStandardMaterial map={splitterChevronTex} roughness={0.4} />
        </mesh>
        <mesh position={[0.7, 0.56, -1.1]} rotation={[0, 0.58, 0]} castShadow>
          <boxGeometry args={[2.3, 0.72, 0.22]} />
          <meshStandardMaterial map={splitterChevronTex} roughness={0.4} />
        </mesh>
      </group>

      {rerouted && (
        <>
          <mesh rotation={[-Math.PI / 2, 0, -Math.PI / 2]} position={[0.2, 0.03, -7.85]}>
            <planeGeometry args={[1.3, 18]} />
            <meshBasicMaterial
              ref={ribbonNorthMatRef}
              map={flowChevronTex}
              transparent
              opacity={0.72}
              depthWrite={false}
            />
          </mesh>
          <mesh rotation={[-Math.PI / 2, 0, -Math.PI / 2]} position={[0.2, 0.03, 7.85]}>
            <planeGeometry args={[1.3, 18]} />
            <meshBasicMaterial
              ref={ribbonSouthMatRef}
              map={flowChevronTex}
              transparent
              opacity={0.72}
              depthWrite={false}
            />
          </mesh>
        </>
      )}

      {/* Faceless Architectural Pawn Agents */}
      <instancedMesh
        ref={bodyMeshRef}
        args={[capsuleGeom, undefined, HERO_AGENT_COUNT]}
        frustumCulled={false}
      >
        <meshStandardMaterial roughness={0.6} metalness={0.08} />
      </instancedMesh>
      <instancedMesh
        ref={crownMeshRef}
        args={[undefined, undefined, HERO_AGENT_COUNT]}
        frustumCulled={false}
      >
        <sphereGeometry args={[0.135, 12, 8]} />
        <meshStandardMaterial roughness={0.52} />
      </instancedMesh>
    </>
  );
}

/**
 * 60%+ Visual Dominance Living Tension Hero Stage:
 * Opens 12-15s into a Warm Concrete thermal surge with live coordinate telemetry
 * and a 1-click "Deploy AI Reroute Now" / "Reset Surge" action trigger.
 */
export function HeroSimulationPreview() {
  const [rerouted, setRerouted] = useState(false);
  const [webglLost, setWebglLost] = useState(false);
  const [livePeak, setLivePeak] = useState(5.1);
  const uiTheme = useSimStore((s) => s.uiTheme);
  const neuralLatencyMs = useSimStore((s) => s.telemetry.neuralLatencyMs);
  const pointerRef = useRef({ x: 0, y: 0 });
  const containerRef = useRef<HTMLDivElement>(null);
  const glCleanupRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    return () => {
      glCleanupRef.current?.();
      glCleanupRef.current = null;
    };
  }, []);

  const reducedMotion = useMemo(
    () =>
      typeof window !== 'undefined' &&
      Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches),
    []
  );

  const displayedPeak = rerouted ? Math.min(2.6, livePeak) : Math.max(4.7, livePeak);
  const losGrade = displayedPeak >= 4.0 ? 'LOS F' : displayedPeak >= 2.5 ? 'LOS D' : 'LOS B';
  const sfmMs = neuralLatencyMs > 0 && neuralLatencyMs < 10 ? neuralLatencyMs : 0.45;

  return (
    <div
      ref={containerRef}
      onMouseMove={(e) => {
        const rect = containerRef.current?.getBoundingClientRect();
        if (!rect) return;
        pointerRef.current.x = ((e.clientX - rect.left) / Math.max(1, rect.width) - 0.5) * 2;
        pointerRef.current.y = ((e.clientY - rect.top) / Math.max(1, rect.height) - 0.5) * 2;
      }}
      onMouseLeave={() => {
        pointerRef.current.x = 0;
        pointerRef.current.y = 0;
      }}
      aria-label="Living Tension 3D Hero Stage"
      className="relative w-full h-[410px] sm:h-[470px] lg:h-[510px] rounded-2xl border border-[var(--border-hairline)] overflow-hidden bg-[var(--bg-stage)] flex flex-col justify-between p-3.5"
    >
      {/* Full-Bleed Live 3D WebGL Thermal Stage */}
      <div className="absolute inset-0">
        {webglLost ? (
          <div className="h-full w-full flex flex-col items-center justify-center p-6 text-center bg-[var(--bg-surface-subtle)] gap-3">
            <div className="text-sm font-semibold text-[var(--text-primary)]">
              3D Preview Context Lost
            </div>
            <button
              type="button"
              onClick={() => setWebglLost(false)}
              className="px-3 py-1.5 rounded-[4px] action-primary text-xs font-medium"
            >
              Retry 3D Preview
            </button>
          </div>
        ) : (
          <WebGLErrorBoundary
            fallback={(retry) => (
              <div className="h-full w-full flex flex-col items-center justify-center p-6 text-center bg-[var(--bg-surface-subtle)] gap-3">
                <button
                  type="button"
                  onClick={retry}
                  className="px-3 py-1.5 rounded-[4px] action-primary text-xs font-medium"
                >
                  Retry Preview
                </button>
              </div>
            )}
          >
            <Canvas
              shadows
              dpr={[1, 1.5]}
              camera={{ position: [1.5, 19.5, 20.5], fov: 38, near: 0.5, far: 140 }}
              gl={{ antialias: true, powerPreference: 'high-performance' }}
              onCreated={({ gl }) => {
                glCleanupRef.current?.();
                const canvas = gl.domElement;
                const onLost = (e: Event) => {
                  e.preventDefault();
                  setWebglLost(true);
                };
                const onRestored = () => setWebglLost(false);
                canvas.addEventListener('webglcontextlost', onLost);
                canvas.addEventListener('webglcontextrestored', onRestored);
                glCleanupRef.current = () => {
                  canvas.removeEventListener('webglcontextlost', onLost);
                  canvas.removeEventListener('webglcontextrestored', onRestored);
                };
              }}
            >
              <HeroIsometricScene
                rerouted={rerouted}
                uiTheme={uiTheme}
                pointerRef={pointerRef}
                reducedMotion={reducedMotion}
                onLiveDensity={setLivePeak}
              />
            </Canvas>
          </WebGLErrorBoundary>
        )}
      </div>

      {/* Top Coordinate & Live Telemetry HUD Overlay */}
      <div className="relative z-10 flex flex-wrap items-center justify-between gap-2 pointer-events-none">
        <div className="px-2.5 py-1 rounded well-concrete border border-[var(--border-hairline)] text-[10.5px] font-mono tabular-nums flex items-center gap-2">
          <span
            className={`inline-block w-2 h-2 rounded-full ${
              rerouted ? 'bg-[var(--thermal-safe)]' : 'bg-[#E85D2A] animate-pulse'
            }`}
            aria-hidden="true"
          />
          <span className={rerouted ? 'text-[var(--thermal-safe)] font-semibold' : 'text-[#E85D2A] font-semibold'}>
            PEAK: {displayedPeak.toFixed(1)} ppl/m² · {losGrade}
          </span>
        </div>

        <div className="px-2.5 py-1 rounded well-concrete border border-[var(--border-hairline)] text-[10.5px] font-mono tabular-nums text-[var(--text-primary)] flex items-center gap-2">
          <span className="text-[#E85D2A] font-semibold">NEURAL SFM · {sfmMs.toFixed(2)} ms</span>
          <span className="opacity-40">|</span>
          <span className="text-[var(--text-muted)]">THROAT X:00.0m Z:00.0m</span>
        </div>
      </div>

      {/* Bottom 1-Click Proof Trigger Over Stage */}
      <div className="relative z-10 flex flex-wrap items-center justify-between gap-3 pointer-events-auto">
        <div className="panel-concrete rounded-lg px-3 py-1.5 text-[11px] font-mono tabular-nums text-[var(--text-muted)]">
          {rerouted
            ? 'TIER 2/3 BYPASS ACTIVE · ARCH PRESSURE DISSOLVED'
            : 'BOTTLENECK ARCH SURGE · 160 AGENTS CONVERGING'}
        </div>

        <button
          type="button"
          onClick={() => setRerouted((v) => !v)}
          className={`px-4 py-2 rounded-lg text-xs font-mono font-semibold tracking-[0.04em] flex items-center gap-2 shadow-lg border transition ${
            rerouted
              ? 'panel-concrete text-[var(--text-primary)] border-[var(--border-hairline)] hover:opacity-90'
              : 'bg-[#E85D2A] hover:bg-[#D84E1D] text-[#F4F1EA] border-[#FF7A63]'
          }`}
        >
          {rerouted ? (
            <>
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset Surge</span>
            </>
          ) : (
            <>
              <Zap className="w-3.5 h-3.5" />
              <span>Deploy AI Reroute Now</span>
            </>
          )}
        </button>
      </div>
    </div>
  );
}
