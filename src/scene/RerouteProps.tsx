import { Html } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { HARDWARE_CATALOG } from '../constants/hardwareCatalog';
import { simEngine, useSimStore } from '../store/useSimStore';
import { THEME_TOKENS } from '../theme/warmConcrete';
import { CellType } from '../types';
import { gridToWorldX, gridToWorldZ } from './coords';
import {
  createConcreteBarrierTexture,
  createGantrySignTexture,
  createHazardChevronTexture,
  createSteelMeshBarricadeTexture,
} from './textures';
import { getEffectiveConcreteMaps } from './pbrMaterials';

const MAX_STANCHIONS = 350;
const MAX_RAILS = 700;

/** Creates a flat dashed architectural footprint texture for staged baffle decals */
function createStagedFootprintTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, size, size);
  const cx = size / 2;
  const cy = size / 2;

  ctx.fillStyle = 'rgba(82, 80, 74, 0.08)';
  ctx.beginPath();
  ctx.arc(cx, cy, 48, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#52504A';
  ctx.lineWidth = 4;
  ctx.setLineDash([10, 7]);
  ctx.beginPath();
  ctx.arc(cx, cy, 48, 0, Math.PI * 2);
  ctx.stroke();

  ctx.setLineDash([]);
  ctx.strokeStyle = 'rgba(82, 80, 74, 0.45)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(cx - 14, cy);
  ctx.lineTo(cx + 14, cy);
  ctx.moveTo(cx, cy - 14);
  ctx.lineTo(cx, cy + 14);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Creates a physical metal directional arrow road-sign texture (`->`) */
function createPhysicalArrowSignTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#0F172A';
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = 6;
  ctx.strokeRect(6, 6, size - 12, size - 12);

  // Crisp physical directional arrow pointing right (+X -> rotated cleanly in 3D)
  ctx.fillStyle = '#22C55E';
  ctx.beginPath();
  ctx.moveTo(22, 46);
  ctx.lineTo(72, 46);
  ctx.lineTo(72, 24);
  ctx.lineTo(108, 64);
  ctx.lineTo(72, 104);
  ctx.lineTo(72, 82);
  ctx.lineTo(22, 82);
  ctx.closePath();
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function RerouteProps() {
  const gridVersion = useSimStore((s) => s.gridVersion);
  const rerouteActive = useSimStore((s) => s.rerouteActive);
  const failedExitId = useSimStore((s) => s.failedExitId);
  const uiTheme = useSimStore((s) => s.uiTheme);
  const directives = useSimStore((s) => s.telemetry.directives);
  const marshalBeacons = useSimStore((s) => s.marshalBeacons);
  const showCalloutLabels = useSimStore((s) => s.showCalloutLabels);
  const theme = THEME_TOKENS[uiTheme];

  const stanchionBaseRef = useRef<THREE.InstancedMesh>(null);
  const stanchionPostRef = useRef<THREE.InstancedMesh>(null);
  const stanchionRailRef = useRef<THREE.InstancedMesh>(null);
  const beaconPulseRef = useRef<THREE.Group>(null);
  const dropGroupRef = useRef<THREE.Group>(null);

  const dropProgress = useRef(0);
  const grid = simEngine.grid;
  const { cols, rows } = grid;

  const concreteTex = useMemo(() => createConcreteBarrierTexture(), []);
  const steelMeshTex = useMemo(() => createSteelMeshBarricadeTexture(), []);
  const pbrMaps = useMemo(() => getEffectiveConcreteMaps(), []);

  const splitterChevronTex = useMemo(
    () => createHazardChevronTexture('#E08E26', '#141311'),
    []
  );
  const baffleChevronTex = useMemo(
    () => createHazardChevronTexture('#4E9A86', '#141311'),
    []
  );
  const gantrySignTex = useMemo(() => createGantrySignTexture(), []);
  const stagedFootprintTex = useMemo(() => createStagedFootprintTexture(), []);
  const arrowSignTex = useMemo(() => createPhysicalArrowSignTexture(), []);
  const sealChevronTex = useMemo(
    () => createHazardChevronTexture('#E85D2A', '#141311'),
    []
  );
  const flowChevronTex = useMemo(
    () => createHazardChevronTexture('#1C1A17', '#4E9A86'),
    []
  );

  useEffect(() => {
    flowChevronTex.wrapS = THREE.RepeatWrapping;
    flowChevronTex.wrapT = THREE.RepeatWrapping;
    flowChevronTex.repeat.set(1, 2);
  }, [flowChevronTex]);

  useEffect(() => {
    return () => {
      concreteTex.dispose();
      splitterChevronTex.dispose();
      baffleChevronTex.dispose();
      steelMeshTex.dispose();
      gantrySignTex.dispose();
      stagedFootprintTex.dispose();
      arrowSignTex.dispose();
      sealChevronTex.dispose();
      flowChevronTex.dispose();
    };
  }, [
    concreteTex,
    splitterChevronTex,
    baffleChevronTex,
    steelMeshTex,
    gantrySignTex,
    stagedFootprintTex,
    arrowSignTex,
    sealChevronTex,
    flowChevronTex,
  ]);

  useEffect(() => {
    if (rerouteActive) {
      dropProgress.current = 0;
    }
  }, [rerouteActive, gridVersion]);

  // Continuous interlocking fence panels between adjacent BARRICADE cells
  const { stanchionPositions, railSegments } = useMemo(() => {
    const posts: Array<{ wx: number; wz: number }> = [];
    const rails: Array<{ wx: number; wz: number; yaw: number; len: number }> = [];
    const { cells } = simEngine.grid;

    const neighborDirs = [
      [1, 0],
      [0, 1],
      [1, 1],
      [1, -1],
    ];

    for (let z = 0; z < rows; z++) {
      for (let x = 0; x < cols; x++) {
        if (cells[z * cols + x] !== CellType.BARRICADE || posts.length >= MAX_STANCHIONS) {
          continue;
        }
        const wx = gridToWorldX(x + 0.5, cols);
        const wz = gridToWorldZ(z + 0.5, rows);
        posts.push({ wx, wz });

        let hasNeighbor = false;
        for (const [dx, dz] of neighborDirs) {
          const nx = x + dx;
          const nz = z + dz;
          if (nx >= 0 && nx < cols && nz >= 0 && nz < rows && cells[nz * cols + nx] === CellType.BARRICADE) {
            hasNeighbor = true;
            if (rails.length < MAX_RAILS) {
              const nwx = gridToWorldX(nx + 0.5, cols);
              const nwz = gridToWorldZ(nz + 0.5, rows);
              rails.push({
                wx: (wx + nwx) * 0.5,
                wz: (wz + nwz) * 0.5,
                yaw: Math.atan2(nwx - wx, nwz - wz),
                len: Math.hypot(nwx - wx, nwz - wz),
              });
            }
          }
        }
        if (!hasNeighbor && rails.length < MAX_RAILS) {
          rails.push({ wx, wz, yaw: Math.PI / 4, len: 0.95 });
        }
      }
    }
    return { stanchionPositions: posts, railSegments: rails };
  }, [gridVersion, cols, rows]);

  const dummy = useMemo(() => new THREE.Object3D(), []);
  const gantries = useMemo(
    () => directives.filter((d) => d.type === 'BYPASS_GANTRY'),
    [directives]
  );
  const splitters = useMemo(
    () => directives.filter((d) => d.type === 'SPLITTER'),
    [directives]
  );
  const stagedBaffles = useMemo(
    () => directives.filter((d) => d.type === 'STAGED_BAFFLE'),
    [directives]
  );
  const cornerBaffles = useMemo(
    () => directives.filter((d) => d.type === 'CORNER_BAFFLE'),
    [directives]
  );
  const meteringGates = useMemo(
    () => directives.filter((d) => d.type === 'ENTRY_METERING'),
    [directives]
  );
  const meteringBaffles = useMemo(
    () => directives.filter((d) => d.type === 'METERING_BAFFLE'),
    [directives]
  );
  const wayfindingSigns = useMemo(
    () => directives.filter((d) => d.type === 'LANE_DIVIDER'),
    [directives]
  );

  useFrame((state, delta) => {
    if (rerouteActive || marshalBeacons.length > 0) {
      flowChevronTex.offset.y -= delta * 1.35;
      if (dropProgress.current < 1) {
        // Weighted mechanical deceleration over 280ms (zero bounce)
        const reduced =
          typeof window !== 'undefined' &&
          window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
        dropProgress.current = reduced ? 1 : Math.min(1, dropProgress.current + delta / 0.28);
      }
    }

    if (beaconPulseRef.current) {
      const s = 1 + Math.sin(state.clock.elapsedTime * 5.2) * 0.14;
      beaconPulseRef.current.children.forEach((ch) => {
        const ring = ch.getObjectByName('beacon-ring');
        if (ring) ring.scale.set(s, s, 1);
      });
    }

    const ease = 1 - Math.pow(1 - dropProgress.current, 3);
    const yOffset = (1 - ease) * 4.0;
    if (dropGroupRef.current) {
      dropGroupRef.current.position.y = yOffset;
    }

    if (stanchionBaseRef.current && stanchionPostRef.current) {
      const count = stanchionPositions.length;
      stanchionBaseRef.current.count = count;
      stanchionPostRef.current.count = count;

      for (let i = 0; i < count; i++) {
        const { wx, wz } = stanchionPositions[i];

        dummy.position.set(wx, 0.06 + yOffset, wz);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(ease, 1, ease);
        dummy.updateMatrix();
        stanchionBaseRef.current.setMatrixAt(i, dummy.matrix);

        dummy.position.set(wx, 0.54 + yOffset, wz);
        dummy.scale.set(1, ease, 1);
        dummy.updateMatrix();
        stanchionPostRef.current.setMatrixAt(i, dummy.matrix);
      }
      stanchionBaseRef.current.instanceMatrix.needsUpdate = true;
      stanchionPostRef.current.instanceMatrix.needsUpdate = true;
    }

    if (stanchionRailRef.current) {
      const rCount = railSegments.length;
      stanchionRailRef.current.count = rCount;
      for (let i = 0; i < rCount; i++) {
        const seg = railSegments[i];
        dummy.position.set(seg.wx, 0.52 + yOffset, seg.wz);
        dummy.rotation.set(0, seg.yaw, 0);
        dummy.scale.set(1, ease, seg.len * ease);
        dummy.updateMatrix();
        stanchionRailRef.current.setMatrixAt(i, dummy.matrix);
      }
      stanchionRailRef.current.instanceMatrix.needsUpdate = true;
    }
  });

  if (!rerouteActive && stanchionPositions.length === 0 && marshalBeacons.length === 0 && failedExitId === null) {
    return null;
  }

  return (
    <group>
      {/* Weighted Stanchion Bases & Steel Posts */}
      <instancedMesh
        ref={stanchionBaseRef}
        args={[undefined, undefined, MAX_STANCHIONS]}
        castShadow
        frustumCulled={false}
      >
        <cylinderGeometry args={[0.24, 0.28, 0.1, 12]} />
        <meshStandardMaterial color="#1E293B" roughness={0.5} metalness={0.7} />
      </instancedMesh>

      <instancedMesh
        ref={stanchionPostRef}
        args={[undefined, undefined, MAX_STANCHIONS]}
        castShadow
        frustumCulled={false}
      >
        <cylinderGeometry args={[0.075, 0.085, 1.0, 10]} />
        <meshStandardMaterial
          map={pbrMaps.brushedAluminumAlbedo}
          roughnessMap={pbrMaps.brushedAluminumRoughness}
          color="#D5DCE4"
          roughness={0.28}
          metalness={0.82}
          envMapIntensity={1.0}
        />
      </instancedMesh>

      {/* Continuous Interlocking Steel Mesh Diversion Fence Panels */}
      <instancedMesh
        ref={stanchionRailRef}
        args={[undefined, undefined, MAX_RAILS]}
        castShadow
        frustumCulled={false}
      >
        <boxGeometry args={[0.14, 0.8, 1.0]} />
        <meshStandardMaterial map={steelMeshTex} roughness={0.42} metalness={0.35} />
      </instancedMesh>

      {/* Animated Verdigris Flow Chevron Floor Ribbon along diverted bypass lanes */}
      {wayfindingSigns.map((ws) => {
        const wx = gridToWorldX(ws.gridX, cols);
        const wz = gridToWorldZ(ws.gridZ, rows);
        return (
          <group
            key={`lane-${ws.id}`}
            position={[wx, 0, wz]}
            rotation={[0, -ws.angleRad, 0]}
          >
            <mesh rotation={[-Math.PI / 2, 0, -Math.PI / 2]} position={[0, 0.048, 0]}>
              <planeGeometry args={[1.25, 2.8]} />
              <meshBasicMaterial
                map={flowChevronTex}
                color={theme.thermalSafe}
                transparent
                opacity={0.78}
                depthWrite={false}
                side={THREE.DoubleSide}
              />
            </mesh>
          </group>
        );
      })}

      {/* Flat dashed architectural floor footprint decal for staged baffle (zero 3D floating ghost box) */}
      {stagedBaffles.map((sb) => {
        const wx = gridToWorldX(sb.gridX, cols);
        const wz = gridToWorldZ(sb.gridZ, rows);
        return (
          <group key={sb.id} position={[wx, 0, wz]} rotation={[0, -sb.angleRad, 0]}>
            <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.03, 0]}>
              <planeGeometry args={[1.95, 1.95]} />
              <meshBasicMaterial
                map={stagedFootprintTex}
                transparent
                opacity={0.85}
                depthWrite={false}
                side={THREE.DoubleSide}
              />
            </mesh>
            <Html position={[0, 0.06, 0]} center distanceFactor={38}>
              <div className="px-2 py-0.5 rounded-[2px] border border-dashed border-[#8C857B] bg-[var(--bg-surface)]/92 text-[var(--text-secondary)] text-[9px] font-mono font-medium tracking-wide whitespace-nowrap pointer-events-none">
                Staged Position (Apply at t=0)
              </div>
            </Html>
          </group>
        );
      })}

      {/* Weighted Maquette Barricade Drops (y = 4.0m -> 0.0m, 280ms crisp mechanical decel) */}
      <group ref={dropGroupRef}>
        {/* Archetype 1: Upstream Pressure-Breaker Bollard Baffles (Matte Concrete + Steel + Thermal Ring) */}
        {splitters.map((sp) => {
          const wx = gridToWorldX(sp.gridX, cols);
          const wz = gridToWorldZ(sp.gridZ, rows);
          const bollardMatColor = uiTheme === 'dark' ? '#43403A' : '#CFC9BE';
          return (
            <group key={sp.id} position={[wx, 0, wz]} rotation={[0, -sp.angleRad, 0]}>
              {/* Twin chamfered matte architectural concrete bollards */}
              <mesh position={[0, 0.48, -0.34]} castShadow receiveShadow>
                <cylinderGeometry args={[0.32, 0.38, 0.96, 18]} />
                <meshStandardMaterial
                  map={uiTheme === 'dark' ? pbrMaps.bollardAlbedoDark : pbrMaps.bollardAlbedoLight}
                  roughnessMap={pbrMaps.effectiveRoughness}
                  normalMap={pbrMaps.effectiveNormal}
                  color={bollardMatColor}
                  roughness={0.85}
                  metalness={0.05}
                  envMapIntensity={0.55}
                />
              </mesh>
              <mesh position={[0, 0.48, 0.34]} castShadow receiveShadow>
                <cylinderGeometry args={[0.32, 0.38, 0.96, 18]} />
                <meshStandardMaterial
                  map={uiTheme === 'dark' ? pbrMaps.bollardAlbedoDark : pbrMaps.bollardAlbedoLight}
                  roughnessMap={pbrMaps.effectiveRoughness}
                  normalMap={pbrMaps.effectiveNormal}
                  color={bollardMatColor}
                  roughness={0.85}
                  metalness={0.05}
                  envMapIntensity={0.55}
                />
              </mesh>
              {/* Brushed aluminum structural waist collar */}
              <mesh position={[0, 0.72, -0.34]} castShadow>
                <cylinderGeometry args={[0.33, 0.33, 0.08, 18]} />
                <meshStandardMaterial
                  map={pbrMaps.brushedAluminumAlbedo}
                  roughnessMap={pbrMaps.brushedAluminumRoughness}
                  color="#B8C0C8"
                  metalness={0.82}
                  roughness={0.28}
                  envMapIntensity={1.0}
                />
              </mesh>
              <mesh position={[0, 0.72, 0.34]} castShadow>
                <cylinderGeometry args={[0.33, 0.33, 0.08, 18]} />
                <meshStandardMaterial
                  map={pbrMaps.brushedAluminumAlbedo}
                  roughnessMap={pbrMaps.brushedAluminumRoughness}
                  color="#B8C0C8"
                  metalness={0.82}
                  roughness={0.28}
                  envMapIntensity={1.0}
                />
              </mesh>
              {/* Subtle thermal top-edge indicator rings */}
              <mesh position={[0, 0.965, -0.34]} rotation={[-Math.PI / 2, 0, 0]}>
                <torusGeometry args={[0.27, 0.032, 8, 24]} />
                <meshStandardMaterial color={theme.thermalWarn} emissive={theme.thermalWarn} emissiveIntensity={0.45} roughness={0.3} />
              </mesh>
              <mesh position={[0, 0.965, 0.34]} rotation={[-Math.PI / 2, 0, 0]}>
                <torusGeometry args={[0.27, 0.032, 8, 24]} />
                <meshStandardMaterial color={theme.thermalWarn} emissive={theme.thermalWarn} emissiveIntensity={0.45} roughness={0.3} />
              </mesh>
              {showCalloutLabels && (
                <Html position={[0, 1.45, 0]} center distanceFactor={38}>
                  <div className="pointer-events-none px-1.5 py-0.5 rounded-[3px] bg-[#141413]/92 border border-[#E08E26] text-[#FFFFFF] text-[9px] font-mono font-semibold whitespace-nowrap shadow">
                    {sp.calloutId ?? 'A1'} · {sp.unitCount ?? 1}×{' '}
                    {sp.hardwareId ? HARDWARE_CATALOG[sp.hardwareId].shortName.split(' ')[0] : 'Barrier'}
                  </div>
                </Html>
              )}
            </group>
          );
        })}

        {/* Archetype 2: Flow-Aligned Guide Rail Stanchions (Slim posts + steel top collar) */}
        {wayfindingSigns.map((ws) => {
          const wx = gridToWorldX(ws.gridX, cols);
          const wz = gridToWorldZ(ws.gridZ, rows);
          return (
            <group key={ws.id} position={[wx, 0, wz]} rotation={[0, -ws.angleRad, 0]}>
              <mesh position={[0, 0.06, 0]} castShadow>
                <cylinderGeometry args={[0.14, 0.16, 0.12, 14]} />
                <meshStandardMaterial color="#2A2723" metalness={0.65} roughness={0.35} />
              </mesh>
              <mesh position={[0, 0.56, 0]} castShadow>
                <cylinderGeometry args={[0.042, 0.045, 1.0, 12]} />
                <meshStandardMaterial
                  map={pbrMaps.brushedAluminumAlbedo}
                  roughnessMap={pbrMaps.brushedAluminumRoughness}
                  color="#D8DCE0"
                  metalness={0.8}
                  roughness={0.28}
                  envMapIntensity={1.0}
                />
              </mesh>
              <mesh position={[0, 0.98, 0]}>
                <cylinderGeometry args={[0.052, 0.052, 0.06, 12]} />
                <meshStandardMaterial color={theme.thermalSafe} roughness={0.32} />
              </mesh>
            </group>
          );
        })}

        {/* 45-Degree Angled Pedestrian Guardrail Corner Baffles */}
        {cornerBaffles.map((cb) => {
          const wx = gridToWorldX(cb.gridX, cols);
          const wz = gridToWorldZ(cb.gridZ, rows);
          return (
            <group key={cb.id} position={[wx, 0, wz]} rotation={[0, cb.angleRad, 0]}>
              <mesh position={[0, 0.55, 0]} castShadow>
                <boxGeometry args={[1.35, 0.68, 0.16]} />
                <meshStandardMaterial map={baffleChevronTex} roughness={0.45} />
              </mesh>
              <mesh position={[-0.6, 0.5, 0]} castShadow>
                <cylinderGeometry args={[0.07, 0.07, 1.0, 10]} />
                <meshStandardMaterial color="#E6E1D6" metalness={0.5} roughness={0.35} />
              </mesh>
              <mesh position={[0.6, 0.5, 0]} castShadow>
                <cylinderGeometry args={[0.07, 0.07, 1.0, 10]} />
                <meshStandardMaterial color="#E6E1D6" metalness={0.5} roughness={0.35} />
              </mesh>
            </group>
          );
        })}

        {/* Entry Metering Chicane Control Gates */}
        {meteringGates.map((mg) => {
          const wx = gridToWorldX(mg.gridX, cols);
          const wz = gridToWorldZ(mg.gridZ, rows);
          return (
            <group key={mg.id} position={[wx, 0, wz]} rotation={[0, -mg.angleRad, 0]}>
              <mesh position={[0, 0.6, 0]} castShadow>
                <boxGeometry args={[0.48, 1.2, 0.48]} />
                <meshStandardMaterial color="#27241E" metalness={0.45} roughness={0.4} />
              </mesh>
              <mesh position={[0, 1.25, 0]}>
                <sphereGeometry args={[0.16, 12, 12]} />
                <meshStandardMaterial color={theme.thermalSafe} roughness={0.3} />
              </mesh>
              <mesh position={[0, 0.9, 0.9]} castShadow>
                <boxGeometry args={[0.12, 0.16, 1.6]} />
                <meshStandardMaterial map={splitterChevronTex} roughness={0.4} />
              </mesh>
              {showCalloutLabels && (
                <Html position={[0, 1.65, 0]} center distanceFactor={38}>
                  <div className="pointer-events-none px-1.5 py-0.5 rounded-[3px] bg-[#141413]/92 border border-[#2E6F5E] text-[#FFFFFF] text-[9px] font-mono font-semibold whitespace-nowrap shadow">
                    {mg.calloutId ?? 'M0'} · Marshal
                  </div>
                </Html>
              )}
            </group>
          );
        })}

        {/* Upstream Staggered Metering Chicane Modules (Matte concrete bollards + brushed-aluminum rail) */}
        {meteringBaffles.map((mb) => {
          const wx = gridToWorldX(mb.gridX, cols);
          const wz = gridToWorldZ(mb.gridZ, rows);
          const bollardMatColor = uiTheme === 'dark' ? '#43403A' : '#CFC9BE';
          return (
            <group key={mb.id} position={[wx, 0, wz]} rotation={[0, -mb.angleRad, 0]}>
              <mesh position={[-0.68, 0.44, 0]} castShadow receiveShadow>
                <cylinderGeometry args={[0.26, 0.31, 0.88, 16]} />
                <meshStandardMaterial
                  map={uiTheme === 'dark' ? pbrMaps.bollardAlbedoDark : pbrMaps.bollardAlbedoLight}
                  roughnessMap={pbrMaps.effectiveRoughness}
                  normalMap={pbrMaps.effectiveNormal}
                  color={bollardMatColor}
                  roughness={0.85}
                  metalness={0.05}
                  envMapIntensity={0.55}
                />
              </mesh>
              <mesh position={[0.68, 0.44, 0]} castShadow receiveShadow>
                <cylinderGeometry args={[0.26, 0.31, 0.88, 16]} />
                <meshStandardMaterial
                  map={uiTheme === 'dark' ? pbrMaps.bollardAlbedoDark : pbrMaps.bollardAlbedoLight}
                  roughnessMap={pbrMaps.effectiveRoughness}
                  normalMap={pbrMaps.effectiveNormal}
                  color={bollardMatColor}
                  roughness={0.85}
                  metalness={0.05}
                  envMapIntensity={0.55}
                />
              </mesh>
              <mesh position={[0, 0.68, 0]} castShadow>
                <boxGeometry args={[1.45, 0.14, 0.12]} />
                <meshStandardMaterial
                  map={pbrMaps.brushedAluminumAlbedo}
                  roughnessMap={pbrMaps.brushedAluminumRoughness}
                  color="#C2CAD2"
                  metalness={0.82}
                  roughness={0.28}
                  envMapIntensity={1.0}
                />
              </mesh>
              <mesh position={[0, 0.86, 0]}>
                <boxGeometry args={[0.92, 0.05, 0.14]} />
                <meshStandardMaterial
                  color={theme.thermalWarn}
                  emissive={theme.thermalWarn}
                  emissiveIntensity={0.35}
                  roughness={0.35}
                />
              </mesh>
              {showCalloutLabels && (
                <Html position={[0, 1.35, 0]} center distanceFactor={38}>
                  <div className="pointer-events-none px-1.5 py-0.5 rounded-[3px] bg-[#141413]/92 border border-[#4E9A86] text-[#FFFFFF] text-[9px] font-mono font-semibold whitespace-nowrap shadow">
                    {mb.calloutId ?? 'M1'} · {mb.unitCount ?? 1}×{' '}
                    {mb.hardwareId ? HARDWARE_CATALOG[mb.hardwareId].shortName.split(' ')[0] : 'Baffle'}
                  </div>
                </Html>
              )}
            </group>
          );
        })}

        {/* Overhead Directional Bypass Portal Gates */}
        {gantries.map((g) => {
          const wx = gridToWorldX(g.gridX, cols);
          const wz = gridToWorldZ(g.gridZ, rows);
          return (
            <group key={g.id} position={[wx, 0, wz]} rotation={[0, -g.angleRad, 0]}>
              <mesh position={[0, 0.22, -1.85]} castShadow>
                <boxGeometry args={[0.55, 0.44, 0.55]} />
                <meshStandardMaterial map={concreteTex} color="#3A3630" roughness={0.85} />
              </mesh>
              <mesh position={[0, 0.22, 1.85]} castShadow>
                <boxGeometry args={[0.55, 0.44, 0.55]} />
                <meshStandardMaterial map={concreteTex} color="#3A3630" roughness={0.85} />
              </mesh>
              <mesh position={[0, 1.55, -1.85]} castShadow>
                <cylinderGeometry args={[0.13, 0.15, 2.7, 12]} />
                <meshStandardMaterial color="#3A3630" metalness={0.35} roughness={0.55} />
              </mesh>
              <mesh position={[0, 1.55, 1.85]} castShadow>
                <cylinderGeometry args={[0.13, 0.15, 2.7, 12]} />
                <meshStandardMaterial color="#3A3630" metalness={0.35} roughness={0.55} />
              </mesh>
              <mesh position={[0, 2.85, 0]} castShadow>
                <boxGeometry args={[0.42, 0.52, 4.2]} />
                <meshStandardMaterial color="#1C1A17" metalness={0.35} roughness={0.45} />
              </mesh>
              <mesh position={[0, 3.18, 0]} castShadow>
                <boxGeometry args={[0.95, 0.14, 4.35]} />
                <meshStandardMaterial
                  color={theme.thermalSafe}
                  roughness={0.4}
                  transparent
                  opacity={0.86}
                />
              </mesh>
              <mesh position={[0.22, 2.85, 0]} rotation={[0, Math.PI / 2, 0]}>
                <planeGeometry args={[3.7, 0.44]} />
                <meshBasicMaterial map={gantrySignTex} side={THREE.DoubleSide} />
              </mesh>
              <mesh position={[-0.22, 2.85, 0]} rotation={[0, -Math.PI / 2, 0]}>
                <planeGeometry args={[3.7, 0.44]} />
                <meshBasicMaterial map={gantrySignTex} side={THREE.DoubleSide} />
              </mesh>
              {showCalloutLabels && (
                <Html position={[0, 3.65, 0]} center distanceFactor={42}>
                  <div className="pointer-events-none px-1.5 py-0.5 rounded-[3px] bg-[#141413]/92 border border-[#2E6F5E] text-[#FFFFFF] text-[9px] font-mono font-semibold whitespace-nowrap shadow">
                    {g.calloutId ?? 'G1'} · {g.hardwareId === 'overhead_truss' ? 'Truss' : 'Marshal'}
                  </div>
                </Html>
              )}
            </group>
          );
        })}
      </group>

      {/* Marshal Routing Beacons: Crisp pulsing directional floor wedges + slender vertical beacon posts */}
      {marshalBeacons.length > 0 && (
        <group ref={beaconPulseRef}>
          {marshalBeacons.map((mb) => {
            const wx = gridToWorldX(mb.x, cols);
            const wz = gridToWorldZ(mb.z, rows);
            return (
              <group key={mb.id} position={[wx, 0, wz]} rotation={[0, -(mb.dirAngleRad ?? 0), 0]}>
                {/* Pulsing floor halo ring */}
                <mesh name="beacon-ring" rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.04, 0]}>
                  <ringGeometry args={[0.38, 0.56, 24]} />
                  <meshBasicMaterial color={theme.thermalSafe} transparent opacity={0.72} depthWrite={false} side={THREE.DoubleSide} />
                </mesh>
                {/* Directional floor chevron wedge */}
                <mesh position={[0.42, 0.055, 0]} rotation={[0, 0, -Math.PI / 2]}>
                  <coneGeometry args={[0.28, 0.58, 3]} />
                  <meshBasicMaterial color={theme.thermalSafe} transparent opacity={0.9} depthWrite={false} />
                </mesh>
                {/* Slender vertical titanium beacon post + illuminated crown */}
                <mesh position={[0, 0.72, 0]} castShadow>
                  <cylinderGeometry args={[0.032, 0.042, 1.44, 12]} />
                  <meshStandardMaterial color="#D8D2C7" metalness={0.72} roughness={0.25} />
                </mesh>
                <mesh position={[0, 1.48, 0]}>
                  <cylinderGeometry args={[0.068, 0.068, 0.14, 14]} />
                  <meshStandardMaterial
                    color={theme.thermalSafe}
                    emissive={theme.thermalSafe}
                    emissiveIntensity={0.75}
                    roughness={0.2}
                  />
                </mesh>
              </group>
            );
          })}
        </group>
      )}

      {/* Blocked-Exit Stress Test 3D Animated Hazard Seal Bar + Chevron Strip */}
      {failedExitId !== null && simEngine.failedExitInfo && (() => {
        const b = simEngine.failedExitInfo.bounds;
        const cx = gridToWorldX((b.minX + b.maxX + 1) * 0.5, cols);
        const cz = gridToWorldZ((b.minZ + b.maxZ + 1) * 0.5, rows);
        const spanW = Math.max(1.1, b.maxX - b.minX + 1);
        const spanD = Math.max(1.1, b.maxZ - b.minZ + 1);
        const barW = spanW >= spanD ? spanW + 0.35 : 0.48;
        const barD = spanD > spanW ? spanD + 0.35 : 0.48;
        return (
          <group position={[cx, 0, cz]}>
            {/* Glowing Thermal Vermilion Hazard Strip */}
            <mesh position={[0, 0.72, 0]} castShadow>
              <boxGeometry args={[barW, 0.36, barD]} />
              <meshStandardMaterial
                map={sealChevronTex}
                emissive="#E85D2A"
                emissiveIntensity={0.65}
                roughness={0.35}
              />
            </mesh>
            {/* Base Barrier Plinth */}
            <mesh position={[0, 0.25, 0]} castShadow>
              <boxGeometry args={[barW * 0.96, 0.5, barD * 0.96]} />
              <meshStandardMaterial color="#1C1A17" roughness={0.8} metalness={0.18} />
            </mesh>
            {/* Floor Hazard Contact Apron */}
            <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.04, 0]}>
              <planeGeometry args={[spanW + 0.6, spanD + 0.6]} />
              <meshBasicMaterial color="#E85D2A" transparent opacity={0.34} depthWrite={false} />
            </mesh>
            <Html position={[0, 1.95, 0]} center distanceFactor={34}>
              <div className="px-2 py-0.5 rounded-[4px] bg-[#E85D2A] text-[#F4F1EA] border border-[#FF7A63] text-[10.5px] font-mono font-bold tracking-wider whitespace-nowrap pointer-events-none shadow-lg">
                EXIT-{String(failedExitId).padStart(2, '0')} SEALED
              </div>
            </Html>
          </group>
        );
      })()}
    </group>
  );
}
