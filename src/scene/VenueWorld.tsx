import { Html } from '@react-three/drei';
import { ThreeEvent, useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { isWalkableCell } from '../engine/flowField';
import { simEngine, useSimStore } from '../store/useSimStore';
import { THEME_TOKENS } from '../theme/warmConcrete';
import { CellType, FloorLens } from '../types';
import { formatLength } from '../utils/units';
import { ExtrudedVenueGroup } from './ExtrudedVenueGroup';
import { gridToWorldX, gridToWorldZ, worldToGridX, worldToGridZ } from './coords';
import {
  createConcreteBarrierTexture,
  createHazardChevronTexture,
  createThresholdStripeTexture,
} from './textures';
import { getEffectiveConcreteMaps, subscribeConcreteMapOverrides } from './pbrMaterials';

const MAX_PAD_CELLS = 1800;
const NOOP_RAYCAST = () => {};

const LENS_MODE_INDEX: Record<FloorLens, number> = {
  none: -1,
  thermal: 0,
  crush: 1,
  flow: 2,
  catchment: 3,
};

/**
 * Greedy 2D maximal-rectangle decomposition over WALL cells to produce clean,
 * seamless monolithic concrete volumes with authentic 25deg architectural edge lines.
 */
function buildMonolithicWallGeometry(
  cells: Uint8Array,
  cols: number,
  rows: number,
  wallHeight: number,
  cellColors?: Uint8Array,
  defaultHex = '#363C47',
  capHex = '#4B5363'
): THREE.BufferGeometry {
  const visited = new Uint8Array(cols * rows);
  const baseCol = new THREE.Color(defaultHex);
  const capCol = new THREE.Color(capHex);
  const scratchCol = new THREE.Color();

  const quantColorKey = (idx: number): number => {
    if (!cellColors || cellColors.length < (idx + 1) * 3) return -1;
    const r = cellColors[idx * 3] >> 4;
    const g = cellColors[idx * 3 + 1] >> 4;
    const b = cellColors[idx * 3 + 2] >> 4;
    return (r << 8) | (g << 4) | b;
  };

  interface RectBlock {
    x0: number;
    z0: number;
    w: number;
    d: number;
    r: number;
    g: number;
    b: number;
  }
  const blocks: RectBlock[] = [];

  for (let z = 0; z < rows; z++) {
    for (let x = 0; x < cols; x++) {
      const startIdx = z * cols + x;
      if (cells[startIdx] !== CellType.WALL || visited[startIdx]) continue;
      const targetKey = quantColorKey(startIdx);

      let w = 1;
      while (
        x + w < cols &&
        cells[z * cols + (x + w)] === CellType.WALL &&
        !visited[z * cols + (x + w)] &&
        quantColorKey(z * cols + (x + w)) === targetKey
      ) {
        w++;
      }

      let d = 1;
      outer: while (z + d < rows) {
        for (let dx = 0; dx < w; dx++) {
          const nIdx = (z + d) * cols + (x + dx);
          if (
            cells[nIdx] !== CellType.WALL ||
            visited[nIdx] ||
            quantColorKey(nIdx) !== targetKey
          ) {
            break outer;
          }
        }
        d++;
      }

      for (let dz = 0; dz < d; dz++) {
        for (let dx = 0; dx < w; dx++) {
          visited[(z + dz) * cols + (x + dx)] = 1;
        }
      }

      if (targetKey >= 0 && cellColors) {
        scratchCol.setRGB(
          cellColors[startIdx * 3] / 255,
          cellColors[startIdx * 3 + 1] / 255,
          cellColors[startIdx * 3 + 2] / 255
        );
      } else {
        // Monolithic concrete with ultra-subtle architectural block variation (+/- 2%)
        const shade = 0.98 + (((x * 11 + z * 7) % 5) / 100);
        scratchCol.copy(baseCol).multiplyScalar(shade);
      }

      blocks.push({ x0: x, z0: z, w, d, r: scratchCol.r, g: scratchCol.g, b: scratchCol.b });
    }
  }

  if (blocks.length === 0) {
    return new THREE.BufferGeometry();
  }

  // Expand each greedy rectangle cleanly into non-indexed triangles for fast single-draw rendering
  const boxTemplate = new THREE.BoxGeometry(1, 1, 1).toNonIndexed();
  const tplPos = boxTemplate.getAttribute('position') as THREE.BufferAttribute;
  const tplNorm = boxTemplate.getAttribute('normal') as THREE.BufferAttribute;
  const vertsPerBox = tplPos.count;

  const totalVerts = blocks.length * vertsPerBox;
  const posArr = new Float32Array(totalVerts * 3);
  const normArr = new Float32Array(totalVerts * 3);
  const colArr = new Float32Array(totalVerts * 3);
  const uvArr = new Float32Array(totalVerts * 2);

  let ptr = 0;
  for (let b = 0; b < blocks.length; b++) {
    const blk = blocks[b];
    const cx = gridToWorldX(blk.x0 + blk.w * 0.5, cols);
    const cz = gridToWorldZ(blk.z0 + blk.d * 0.5, rows);
    const cy = wallHeight * 0.5;

    for (let v = 0; v < vertsPerBox; v++) {
      const o = (ptr + v) * 3;
      const wx = tplPos.getX(v) * blk.w + cx;
      const wy = tplPos.getY(v) * wallHeight + cy;
      const wz = tplPos.getZ(v) * blk.d + cz;
      posArr[o] = wx;
      posArr[o + 1] = wy;
      posArr[o + 2] = wz;

      const nx = tplNorm.getX(v);
      const ny = tplNorm.getY(v);
      const nz = tplNorm.getZ(v);
      normArr[o] = nx;
      normArr[o + 1] = ny;
      normArr[o + 2] = nz;

      const uvo = (ptr + v) * 2;
      if (Math.abs(ny) > 0.5) {
        uvArr[uvo] = wx * 0.125;
        uvArr[uvo + 1] = wz * 0.125;
      } else if (Math.abs(nx) > 0.5) {
        uvArr[uvo] = wz * 0.125;
        uvArr[uvo + 1] = wy * 0.125;
      } else {
        uvArr[uvo] = wx * 0.125;
        uvArr[uvo + 1] = wy * 0.125;
      }

      const isTopFace = ny > 0.5;
      colArr[o] = isTopFace ? Math.min(1, capCol.r * 0.65 + blk.r * 0.35) : blk.r;
      colArr[o + 1] = isTopFace ? Math.min(1, capCol.g * 0.65 + blk.g * 0.35) : blk.g;
      colArr[o + 2] = isTopFace ? Math.min(1, capCol.b * 0.65 + blk.b * 0.35) : blk.b;
    }
    ptr += vertsPerBox;
  }

  boxTemplate.dispose();

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normArr, 3));
  merged.setAttribute('color', new THREE.BufferAttribute(colArr, 3));
  merged.setAttribute('uv', new THREE.BufferAttribute(uvArr, 2));
  return merged;
}

/**
 * Procedural CAD coordinate grid at y = 0.009:
 * - Minor 5m lines (8% opacity)
 * - Major 10m lines + "+" intersection crosshairs + perimeter meter scale ticks (18% opacity)
 */
function buildCadGridGeometries(
  cols: number,
  rows: number,
  widthMeters: number
): { minorGeom: THREE.BufferGeometry; majorGeom: THREE.BufferGeometry } {
  const halfW = cols * 0.5;
  const halfD = rows * 0.5;
  const metersPerCell = widthMeters / Math.max(1, cols);
  const cellsPerMeter = 1 / Math.max(0.05, metersPerCell);
  const step5m = 5 * cellsPerMeter;
  const totalHeightMeters = rows * metersPerCell;

  const minorVerts: number[] = [];
  const majorVerts: number[] = [];

  // X lines every 5m across venue width
  const xStartM = 5;
  for (let m = xStartM; m < widthMeters - 0.01; m += 5) {
    const wx = -halfW + m * cellsPerMeter;
    const isMajor = Math.round(m) % 10 === 0;
    const target = isMajor ? majorVerts : minorVerts;
    target.push(wx, 0.009, -halfD, wx, 0.009, halfD);
    // Perimeter meter ticks along North and South slab edges
    majorVerts.push(wx, 0.01, -halfD - (isMajor ? 0.55 : 0.3), wx, 0.01, -halfD);
    majorVerts.push(wx, 0.01, halfD, wx, 0.01, halfD + (isMajor ? 0.55 : 0.3));
  }

  // Z lines every 5m across venue depth
  for (let m = 5; m < totalHeightMeters - 0.01; m += 5) {
    const wz = -halfD + m * cellsPerMeter;
    const isMajor = Math.round(m) % 10 === 0;
    const target = isMajor ? majorVerts : minorVerts;
    target.push(-halfW, 0.009, wz, halfW, 0.009, wz);
    // Perimeter meter ticks along West and East slab edges
    majorVerts.push(-halfW - (isMajor ? 0.55 : 0.3), 0.01, wz, -halfW, 0.01, wz);
    majorVerts.push(halfW, 0.01, wz, halfW + (isMajor ? 0.55 : 0.3), 0.01, wz);
  }

  // Subtle "+" crosshair intersections at every 10m major grid node
  const crossArm = Math.min(0.45, step5m * 0.14);
  for (let mx = 10; mx < widthMeters - 0.01; mx += 10) {
    const wx = -halfW + mx * cellsPerMeter;
    for (let mz = 10; mz < totalHeightMeters - 0.01; mz += 10) {
      const wz = -halfD + mz * cellsPerMeter;
      majorVerts.push(wx - crossArm, 0.011, wz, wx + crossArm, 0.011, wz);
      majorVerts.push(wx, 0.011, wz - crossArm, wx, 0.011, wz + crossArm);
    }
  }

  // Crisp outer perimeter border of concrete slab
  majorVerts.push(
    -halfW, 0.01, -halfD, halfW, 0.01, -halfD,
    halfW, 0.01, -halfD, halfW, 0.01, halfD,
    halfW, 0.01, halfD, -halfW, 0.01, halfD,
    -halfW, 0.01, halfD, -halfW, 0.01, -halfD
  );

  const minorGeom = new THREE.BufferGeometry();
  minorGeom.setAttribute('position', new THREE.Float32BufferAttribute(minorVerts, 3));

  const majorGeom = new THREE.BufferGeometry();
  majorGeom.setAttribute('position', new THREE.Float32BufferAttribute(majorVerts, 3));

  return { minorGeom, majorGeom };
}

export function VenueWorld() {
  const gridVersion = useSimStore((s) => s.gridVersion);
  const floorLens = useSimStore((s) => s.floorLens);
  const selectedAgentIdx = useSimStore((s) => s.selectedAgentIdx);
  const setSelectedAgentIdx = useSimStore((s) => s.setSelectedAgentIdx);
  const viewportTool = useSimStore((s) => s.viewportTool);
  const toggleHazardAt = useSimStore((s) => s.toggleHazardAt);
  const placeDynamicHazardAt = useSimStore((s) => s.placeDynamicHazardAt);
  const drawBarrierLine = useSimStore((s) => s.drawBarrierLine);
  const toggleMarshalBeaconAt = useSimStore((s) => s.toggleMarshalBeaconAt);
  const marshalBeacons = useSimStore((s) => s.marshalBeacons);
  const toggleGateAt = useSimStore((s) => s.toggleGateAt);
  const crowdZone = useSimStore((s) => s.crowdZone);
  const simulationMode = useSimStore((s) => s.simulationMode);
  const deployAreaCrowdAndSimulateExit = useSimStore((s) => s.deployAreaCrowdAndSimulateExit);
  const dynamicHazardActive = useSimStore((s) => s.dynamicHazardActive);
  const uiTheme = useSimStore((s) => s.uiTheme);
  const unitSystem = useSimStore((s) => s.unitSystem);
  const palette = THEME_TOKENS[uiTheme];

  const isDark = uiTheme === 'dark';
  const slabColor = isDark ? palette.floorSurface : '#EAE6DC';
  const backdropColor = isDark ? '#111318' : '#DCD7CA';
  const wallBaseHex = isDark ? palette.wallBody : '#CFC9BD';
  const wallCapHex = isDark ? palette.wallCap : '#DCD5C8';
  const wallEdgeHex = isDark ? '#788296' : '#78716C';
  const cadInkHex = isDark ? palette.gridMinor : '#1C1B18';
  const cadMajorInkHex = isDark ? palette.gridMajor : '#1C1B18';

  const [dragZoneStart, setDragZoneStart] = useState<{ gx: number; gz: number } | null>(null);
  const [dragZoneEnd, setDragZoneEnd] = useState<{ gx: number; gz: number } | null>(null);
  const [dragLineStart, setDragLineStart] = useState<{ gx: number; gz: number } | null>(null);
  const [dragLineEnd, setDragLineEnd] = useState<{ gx: number; gz: number } | null>(null);

  const spawnMeshRef = useRef<THREE.InstancedMesh>(null);
  const exitMeshRef = useRef<THREE.InstancedMesh>(null);
  const barrierBaseRef = useRef<THREE.InstancedMesh>(null);
  const barrierStripeRef = useRef<THREE.InstancedMesh>(null);
  const barrierConeRef = useRef<THREE.InstancedMesh>(null);
  const hazardRingRef = useRef<THREE.InstancedMesh>(null);
  const dynHazardGroupRef = useRef<THREE.Group>(null);
  const dynStrobeRef = useRef<THREE.Mesh>(null);

  const [hoverCell, setHoverCell] = useState<{ gx: number; gz: number } | null>(null);
  const [customFloorTex, setCustomFloorTex] = useState<THREE.Texture | null>(null);
  const [, setPbrVersion] = useState(0);

  useEffect(() => {
    return subscribeConcreteMapOverrides(() => setPbrVersion((v) => v + 1));
  }, []);

  const pbrMaps = getEffectiveConcreteMaps();
  const floorNormalScale = useMemo(() => new THREE.Vector2(0.18, 0.18), []);
  const wallNormalScale = useMemo(() => new THREE.Vector2(0.24, 0.24), []);

  const grid = simEngine.grid;
  const { cols, rows, widthMeters, theme } = grid;

  const realConcreteBarrierTex = useMemo(() => createConcreteBarrierTexture(), []);

  const spawnStripeTexture = useMemo(() => createThresholdStripeTexture('#D99B26'), []);
  const exitStripeTexture = useMemo(() => createThresholdStripeTexture('#4E9A86'), []);
  const barrierChevronTex = useMemo(() => createHazardChevronTexture('#D99B26', '#141311'), []);
  const coneTex = useMemo(() => createHazardChevronTexture('#27241E', '#F0ECE3'), []);
  const truckHazardTex = useMemo(() => createHazardChevronTexture('#F0ECE3', '#D99B26'), []);

  useEffect(() => {
    const url = theme?.floorTextureUrl;
    if (!url) {
      setCustomFloorTex(null);
      return;
    }
    let disposed = false;
    const loader = new THREE.TextureLoader();
    loader.load(url, (tex) => {
      if (disposed) {
        tex.dispose();
        return;
      }
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.minFilter = THREE.LinearFilter;
      tex.magFilter = THREE.LinearFilter;
      setCustomFloorTex(tex);
    });
    return () => {
      disposed = true;
    };
  }, [theme?.floorTextureUrl]);

  useEffect(() => {
    return () => {
      realConcreteBarrierTex.dispose();
      spawnStripeTexture.dispose();
      exitStripeTexture.dispose();
      barrierChevronTex.dispose();
      coneTex.dispose();
      truckHazardTex.dispose();
    };
  }, [realConcreteBarrierTex, spawnStripeTexture, exitStripeTexture, barrierChevronTex, coneTex, truckHazardTex]);

  // Monolithic concrete geometry + 25deg CAD edge geometry
  const { wallGeom, wallEdgesGeom } = useMemo(() => {
    const geom = buildMonolithicWallGeometry(
      simEngine.grid.cells,
      cols,
      rows,
      2.6,
      simEngine.grid.theme?.cellColors,
      wallBaseHex,
      wallCapHex
    );
    const edges = geom.getAttribute('position')
      ? new THREE.EdgesGeometry(geom, 25)
      : new THREE.BufferGeometry();
    return { wallGeom: geom, wallEdgesGeom: edges };
  }, [gridVersion, cols, rows, wallBaseHex, wallCapHex]);

  useEffect(() => {
    return () => {
      wallGeom.dispose();
      wallEdgesGeom.dispose();
    };
  }, [wallGeom, wallEdgesGeom]);

  // Procedural 5m / 10m CAD coordinate grid & perimeter meter scale ticks
  const cadGrid = useMemo(
    () => buildCadGridGeometries(cols, rows, widthMeters),
    [cols, rows, widthMeters]
  );

  useEffect(() => {
    return () => {
      cadGrid.minorGeom.dispose();
      cadGrid.majorGeom.dispose();
    };
  }, [cadGrid]);

  // Smooth GPU RGBA DataTexture powering the 4 floor lenses at y = 0.015 (~18 Hz update)
  const lensTexBundle = useMemo(() => {
    const data = new Uint8Array(cols * rows * 4);
    const tex = new THREE.DataTexture(data, cols, rows, THREE.RGBAFormat, THREE.UnsignedByteType);
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.generateMipmaps = false;
    tex.needsUpdate = true;
    return { data, tex };
  }, [cols, rows]);

  const lensMaterial = useMemo(() => {
    return new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      uniforms: {
        uDataTex: { value: lensTexBundle.tex },
        uGridSize: { value: new THREE.Vector2(cols, rows) },
        uLensMode: { value: LENS_MODE_INDEX[floorLens] },
        uTime: { value: 0 },
        uIsDark: { value: isDark ? 1.0 : 0.0 },
        uSafeColor: { value: new THREE.Color(isDark ? '#4E9A86' : '#2B7A66') },
        uWarnColor: { value: new THREE.Color('#D99B26') },
        uCrushColor: { value: new THREE.Color('#E85D2A') },
        uSevereColor: { value: new THREE.Color('#FF3B1F') },
      },
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform sampler2D uDataTex;
        uniform vec2 uGridSize;
        uniform float uLensMode;
        uniform float uTime;
        uniform float uIsDark;
        uniform vec3 uSafeColor;
        uniform vec3 uWarnColor;
        uniform vec3 uCrushColor;
        uniform vec3 uSevereColor;
        varying vec2 vUv;

        vec4 sampleNearestCell(vec2 cellIdx) {
          vec2 uv = (clamp(cellIdx, vec2(0.0), uGridSize - 1.0) + 0.5) / uGridSize;
          return texture2D(uDataTex, vec2(uv.x, 1.0 - uv.y));
        }

        void main() {
          if (uLensMode < -0.5) discard;
          vec2 uv = vec2(vUv.x, 1.0 - vUv.y);
          vec4 tex = texture2D(uDataTex, uv);

          // 0: LIVE THERMAL (default)
          if (uLensMode < 0.5) {
            float rho = tex.r * 8.0;
            if (rho < 1.05) discard;

            vec3 verdigrisCol = vec3(0.08, 0.72, 0.65);   // #14B8A6 translucent verdigris
            vec3 amberCol = vec3(0.961, 0.620, 0.043);    // #F59E0B warm amber
            vec3 orangeCol = vec3(0.918, 0.424, 0.125);   // #EA6C20 bright orange-amber (LOS D/E)
            vec3 vermCol = vec3(0.910, 0.271, 0.165);     // #E8452A vivid vermilion (LOS F)
            vec3 fillCol = verdigrisCol;
            float fillAlpha = 0.0;

            if (rho < 1.5) {
              float t = smoothstep(1.05, 1.5, rho);
              fillCol = verdigrisCol;
              fillAlpha = t * 0.24;
            } else if (rho < 2.2) {
              float t = smoothstep(1.5, 2.2, rho);
              fillCol = mix(verdigrisCol, amberCol, t * 0.85);
              fillAlpha = 0.28 + t * 0.18;
            } else if (rho < 3.5) {
              float t = smoothstep(2.2, 3.5, rho);
              fillCol = mix(amberCol, orangeCol, t);
              fillAlpha = 0.55 + t * 0.20;
            } else if (rho < 4.0) {
              float t = smoothstep(3.5, 4.0, rho);
              fillCol = mix(orangeCol, vermCol, t * 0.85);
              fillAlpha = 0.75 + t * 0.08;
            } else {
              float pulse = 0.5 + 0.5 * sin(uTime * 4.2);
              fillCol = mix(vermCol, uSevereColor, 0.35 + pulse * 0.35);
              fillAlpha = 0.82 + pulse * 0.10;
            }

            // Crisp architectural contour rings at 2.2, 3.5, and 4.0/5.0 ppl/m2
            float fw = max(0.045, fwidth(rho));
            float isoMod = 1.0 - smoothstep(0.0, fw * 1.4, abs(rho - 2.2));
            float isoWarn = 1.0 - smoothstep(0.0, fw * 1.45, abs(rho - 3.5));
            float isoCrush = max(
              1.0 - smoothstep(0.0, fw * 1.65, abs(rho - 4.0)),
              1.0 - smoothstep(0.0, fw * 1.65, abs(rho - 5.0))
            );
            float line = max(isoMod * 0.65, max(isoWarn * 0.85, isoCrush));
            vec3 lineCol = rho >= 3.8 ? uSevereColor : (rho >= 2.2 ? orangeCol : verdigrisCol);

            gl_FragColor = vec4(mix(fillCol, lineCol, line * 0.92), clamp(max(fillAlpha, line * 0.94), 0.0, 0.95));
            return;
          }

          // 1: CUMULATIVE CRUSH EXPOSURE (scorched-amber to deep-crimson persistence)
          if (uLensMode < 1.5) {
            float crushSec = tex.r * 12.0;
            if (crushSec < 0.12) discard;
            float t = clamp(crushSec / 10.0, 0.0, 1.0);
            vec3 deepCrimson = vec3(0.55, 0.07, 0.07);
            vec3 col = t < 0.45
              ? mix(uWarnColor, uCrushColor, t / 0.45)
              : mix(uCrushColor, deepCrimson, (t - 0.45) / 0.55);
            float fw = max(0.03, fwidth(t));
            float iso = 1.0 - smoothstep(0.0, fw * 1.4, abs(fract(t * 4.0) - 0.5));
            float alpha = clamp(0.18 + t * 0.54 + iso * 0.12, 0.0, 0.86);
            gl_FragColor = vec4(col, alpha);
            return;
          }

          // 2: FLOW VECTORS (crisp tile-local animated chevrons along flowFields.dirX/dirZ)
          if (uLensMode < 2.5) {
            if (tex.b < 0.5) discard;
            vec2 cellPos = vUv * uGridSize;
            float tileScale = 0.5; // 1 directional chevron tile per 2x2 grid cells
            vec2 tileId = floor(cellPos * tileScale);
            vec2 tileCenterUv = ((tileId + 0.5) / tileScale) / uGridSize;
            vec4 tileTex = texture2D(uDataTex, vec2(tileCenterUv.x, 1.0 - tileCenterUv.y));
            if (tileTex.b < 0.5) discard;

            vec2 dir = tileTex.rg * 2.0 - 1.0;
            float mag = length(dir);
            if (mag < 0.25) discard;
            vec2 fwd = dir / mag;
            vec2 perp = vec2(-fwd.y, fwd.x);

            vec2 tileUv = fract(cellPos * tileScale) - 0.5;
            float along = dot(tileUv, fwd);
            float across = abs(dot(tileUv, perp));

            // Dual scrolling chevrons pointing cleanly downstream (+fwd)
            float chevDist = 1.0;
            for (int k = 0; k < 2; k++) {
              float shift = fract(uTime * 0.7 + float(k) * 0.5) * 0.72 - 0.36;
              float d = abs((along - shift) + across * 0.85);
              chevDist = min(chevDist, d);
            }
            float inTile = step(across, 0.30) * (1.0 - smoothstep(0.32, 0.44, abs(along)));
            float chev = (1.0 - smoothstep(0.035, 0.08, chevDist)) * inTile;
            float stem = (1.0 - smoothstep(0.025, 0.055, across)) * (1.0 - smoothstep(0.28, 0.40, abs(along))) * 0.22;
            float alpha = clamp(chev * 0.68 + stem, 0.0, 0.74);
            if (alpha < 0.02) discard;

            vec3 hiCol = uIsDark > 0.5 ? vec3(0.88, 0.94, 0.91) : vec3(0.09, 0.28, 0.22);
            vec3 col = mix(uSafeColor, hiCol, chev * 0.35);
            gl_FragColor = vec4(col, alpha);
            return;
          }

          // 3: EXIT CATCHMENT (22% architectural territory tints + crisp catchment boundaries)
          vec2 cellF = floor(uv * uGridSize);
          vec4 c = sampleNearestCell(cellF);
          float id = floor(c.r * 255.0 + 0.5);
          if (id < 0.5) discard;

          float idL = floor(sampleNearestCell(cellF + vec2(-1.0, 0.0)).r * 255.0 + 0.5);
          float idR = floor(sampleNearestCell(cellF + vec2(1.0, 0.0)).r * 255.0 + 0.5);
          float idU = floor(sampleNearestCell(cellF + vec2(0.0, -1.0)).r * 255.0 + 0.5);
          float idD = floor(sampleNearestCell(cellF + vec2(0.0, 1.0)).r * 255.0 + 0.5);

          vec2 local = fract(uv * uGridSize);
          float borderMask = 0.0;
          if (idL > 0.5 && abs(id - idL) > 0.5 && local.x < 0.14) borderMask = 1.0;
          if (idR > 0.5 && abs(id - idR) > 0.5 && local.x > 0.86) borderMask = 1.0;
          if (idU > 0.5 && abs(id - idU) > 0.5 && local.y < 0.14) borderMask = 1.0;
          if (idD > 0.5 && abs(id - idD) > 0.5 && local.y > 0.86) borderMask = 1.0;

          float band = mod(id - 1.0, 4.0);
          vec3 zoneCol = vec3(0.39, 0.45, 0.55); // muted slate
          if (band > 0.5 && band < 1.5) zoneCol = vec3(0.31, 0.60, 0.53); // sage
          else if (band >= 1.5 && band < 2.5) zoneCol = vec3(0.85, 0.61, 0.15); // ochre
          else if (band >= 2.5) zoneCol = vec3(0.79, 0.42, 0.29); // terracotta

          vec3 strokeCol = uIsDark > 0.5 ? vec3(0.94, 0.92, 0.88) : vec3(0.11, 0.11, 0.09);
          vec3 outCol = mix(zoneCol, strokeCol, borderMask * 0.72);
          float alpha = max(0.22, borderMask * 0.64);
          gl_FragColor = vec4(outCol, alpha);
        }
      `,
    });
  }, [lensTexBundle]);

  useEffect(() => {
    lensMaterial.uniforms.uGridSize.value.set(cols, rows);
    lensMaterial.uniforms.uLensMode.value = LENS_MODE_INDEX[floorLens];
    lensMaterial.uniforms.uIsDark.value = isDark ? 1.0 : 0.0;
    lensMaterial.uniforms.uSafeColor.value.set(isDark ? '#4E9A86' : '#2B7A66');
  }, [cols, rows, floorLens, isDark, lensMaterial]);

  useEffect(() => {
    return () => {
      lensTexBundle.tex.dispose();
      lensMaterial.dispose();
    };
  }, [lensTexBundle, lensMaterial]);

  // Populate Spawn, Exit, and Hazard instanced markers whenever grid changes
  useEffect(() => {
    const dummy = new THREE.Object3D();
    const { cells } = simEngine.grid;

    let spawnCount = 0;
    let exitCount = 0;
    let hazardCount = 0;

    for (let z = 0; z < rows; z++) {
      for (let x = 0; x < cols; x++) {
        const cellIdx = z * cols + x;
        const cell = cells[cellIdx];
        const wx = gridToWorldX(x + 0.5, cols);
        const wz = gridToWorldZ(z + 0.5, rows);

        if (cell === CellType.SPAWN && spawnCount < MAX_PAD_CELLS) {
          dummy.position.set(wx, 0.025, wz);
          dummy.rotation.set(0, 0, 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          spawnMeshRef.current?.setMatrixAt(spawnCount, dummy.matrix);
          spawnCount++;
        } else if (cell === CellType.EXIT && exitCount < MAX_PAD_CELLS) {
          dummy.position.set(wx, 0.025, wz);
          dummy.rotation.set(0, 0, 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          exitMeshRef.current?.setMatrixAt(exitCount, dummy.matrix);
          exitCount++;
        } else if (cell === CellType.HAZARD && hazardCount < MAX_PAD_CELLS) {
          dummy.position.set(wx, 0.32, wz);
          dummy.rotation.set(0, ((x + z) % 2) * (Math.PI / 2), 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          barrierBaseRef.current?.setMatrixAt(hazardCount, dummy.matrix);

          dummy.position.set(wx, 0.56, wz);
          dummy.updateMatrix();
          barrierStripeRef.current?.setMatrixAt(hazardCount, dummy.matrix);

          dummy.position.set(wx, 0.88, wz);
          dummy.rotation.set(0, 0, 0);
          dummy.updateMatrix();
          barrierConeRef.current?.setMatrixAt(hazardCount, dummy.matrix);

          dummy.position.set(wx, 0.06, wz);
          dummy.rotation.set(-Math.PI / 2, 0, 0);
          dummy.updateMatrix();
          hazardRingRef.current?.setMatrixAt(hazardCount, dummy.matrix);
          hazardCount++;
        }
      }
    }

    if (spawnMeshRef.current) {
      spawnMeshRef.current.count = spawnCount;
      spawnMeshRef.current.instanceMatrix.needsUpdate = true;
    }
    if (exitMeshRef.current) {
      exitMeshRef.current.count = exitCount;
      exitMeshRef.current.instanceMatrix.needsUpdate = true;
    }
    if (barrierBaseRef.current) {
      barrierBaseRef.current.count = hazardCount;
      barrierBaseRef.current.instanceMatrix.needsUpdate = true;
    }
    if (barrierStripeRef.current) {
      barrierStripeRef.current.count = hazardCount;
      barrierStripeRef.current.instanceMatrix.needsUpdate = true;
    }
    if (barrierConeRef.current) {
      barrierConeRef.current.count = hazardCount;
      barrierConeRef.current.instanceMatrix.needsUpdate = true;
    }
    if (hazardRingRef.current) {
      hazardRingRef.current.count = hazardCount;
      hazardRingRef.current.instanceMatrix.needsUpdate = true;
    }
  }, [gridVersion, cols, rows]);

  const lensTimer = useRef(0);

  useFrame((state, delta) => {
    const t = state.clock.elapsedTime;
    lensMaterial.uniforms.uTime.value = t;

    if (dynHazardGroupRef.current && simEngine.dynamicHazardPos) {
      const { x, z } = simEngine.dynamicHazardPos;
      dynHazardGroupRef.current.position.set(
        gridToWorldX(x, cols),
        0,
        gridToWorldZ(z, rows)
      );
      const heading = Math.atan2(simEngine.dynHazardVel.vx, simEngine.dynHazardVel.vz);
      dynHazardGroupRef.current.rotation.y = heading;
    }
    if (dynStrobeRef.current) {
      const mat = dynStrobeRef.current.material as THREE.MeshStandardMaterial;
      mat.emissiveIntensity = 0.5 + 0.8 * Math.abs(Math.sin(t * 7.0));
    }

    if (floorLens === 'none') return;
    lensTimer.current += delta;
    if (lensTimer.current < 0.055) return; // ~18 Hz texture upload (< 0.2 ms CPU)
    lensTimer.current = 0;

    const target = lensTexBundle.data;
    const len = cols * rows;
    const cells = simEngine.grid.cells;

    if (floorLens === 'thermal') {
      const dGrid = simEngine.densityGrid;
      for (let i = 0; i < len; i++) {
        const o = i * 4;
        target[o] = Math.min(255, ((dGrid[i] / 8.0) * 255) | 0);
        target[o + 1] = 0;
        target[o + 2] = isWalkableCell(cells[i]) ? 255 : 0;
        target[o + 3] = 255;
      }
    } else if (floorLens === 'crush') {
      const cGrid = simEngine.cumulativeCrushGrid;
      for (let i = 0; i < len; i++) {
        const o = i * 4;
        target[o] = Math.min(255, ((cGrid[i] / 12.0) * 255) | 0);
        target[o + 1] = 0;
        target[o + 2] = isWalkableCell(cells[i]) ? 255 : 0;
        target[o + 3] = 255;
      }
    } else if (floorLens === 'flow') {
      const dirX = simEngine.flowFields.dirX[0];
      const dirZ = simEngine.flowFields.dirZ[0];
      for (let i = 0; i < len; i++) {
        const o = i * 4;
        const walkable = isWalkableCell(cells[i]);
        target[o] = walkable ? Math.max(0, Math.min(255, ((dirX[i] * 0.5 + 0.5) * 255) | 0)) : 128;
        target[o + 1] = walkable ? Math.max(0, Math.min(255, ((dirZ[i] * 0.5 + 0.5) * 255) | 0)) : 128;
        target[o + 2] = walkable ? 255 : 0;
        target[o + 3] = 255;
      }
    } else {
      const catchment = simEngine.exitCatchmentGrid;
      for (let i = 0; i < len; i++) {
        const o = i * 4;
        target[o] = catchment[i];
        target[o + 1] = 0;
        target[o + 2] = isWalkableCell(cells[i]) ? 255 : 0;
        target[o + 3] = 255;
      }
    }

    lensTexBundle.tex.needsUpdate = true;
  });

  const placementActive = viewportTool !== 'ORBIT';

  const handleHazardPointerMove = (e: ThreeEvent<PointerEvent>) => {
    if (!placementActive) {
      if (hoverCell) setHoverCell(null);
      return;
    }
    e.stopPropagation();
    const gx = worldToGridX(e.point.x, cols);
    const gz = worldToGridZ(e.point.z, rows);
    if (gx > 0 && gx < cols - 1 && gz > 0 && gz < rows - 1) {
      setHoverCell({ gx, gz });
      if (viewportTool === 'CROWD_ZONE' && dragZoneStart) {
        setDragZoneEnd({ gx, gz });
      }
      if (viewportTool === 'DRAW_BARRIER' && dragLineStart) {
        setDragLineEnd({ gx, gz });
      }
    } else {
      setHoverCell(null);
    }
  };

  const handleFloorPointerDown = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    const gx = Math.max(1, Math.min(cols - 2, worldToGridX(e.point.x, cols)));
    const gz = Math.max(1, Math.min(rows - 2, worldToGridZ(e.point.z, rows)));
    if (viewportTool === 'CROWD_ZONE') {
      setDragZoneStart({ gx, gz });
      setDragZoneEnd({ gx, gz });
    } else if (viewportTool === 'DRAW_BARRIER') {
      setDragLineStart({ gx, gz });
      setDragLineEnd({ gx, gz });
    }
  };

  const handleFloorPointerUp = (e: ThreeEvent<PointerEvent>) => {
    const gx = Math.max(1, Math.min(cols - 2, worldToGridX(e.point.x, cols)));
    const gz = Math.max(1, Math.min(rows - 2, worldToGridZ(e.point.z, rows)));
    if (viewportTool === 'CROWD_ZONE' && dragZoneStart) {
      e.stopPropagation();
      const end = dragZoneEnd ?? { gx, gz };
      let x0 = Math.min(dragZoneStart.gx, end.gx);
      let z0 = Math.min(dragZoneStart.gz, end.gz);
      let x1 = Math.max(dragZoneStart.gx, end.gx);
      let z1 = Math.max(dragZoneStart.gz, end.gz);
      if (x1 - x0 <= 1 && z1 - z0 <= 1) {
        x0 = Math.max(1, gx - 5);
        z0 = Math.max(1, gz - 5);
        x1 = Math.min(cols - 2, gx + 5);
        z1 = Math.min(rows - 2, gz + 5);
      }
      setDragZoneStart(null);
      setDragZoneEnd(null);
      deployAreaCrowdAndSimulateExit({ x0, z0, x1, z1 });
      return;
    }
    if (viewportTool === 'DRAW_BARRIER' && dragLineStart) {
      e.stopPropagation();
      const end = dragLineEnd ?? { gx, gz };
      setDragLineStart(null);
      setDragLineEnd(null);
      drawBarrierLine(dragLineStart.gx, dragLineStart.gz, end.gx, end.gz);
    }
  };

  const handleHazardClick = (e: ThreeEvent<MouseEvent>) => {
    if (!placementActive || viewportTool === 'CROWD_ZONE' || viewportTool === 'DRAW_BARRIER') return;
    e.stopPropagation();
    const gx = worldToGridX(e.point.x, cols);
    const gz = worldToGridZ(e.point.z, rows);
    if (viewportTool === 'DYNAMIC_HAZARD') {
      placeDynamicHazardAt(gx, gz);
    } else if (viewportTool === 'BEACON') {
      toggleMarshalBeaconAt(gx, gz);
    } else if (viewportTool === 'SET_SPAWN') {
      toggleGateAt(gx, gz, CellType.SPAWN);
    } else if (viewportTool === 'SET_EXIT') {
      toggleGateAt(gx, gz, CellType.EXIT);
    } else {
      toggleHazardAt(gx, gz);
    }
  };

  const activeZoneBox =
    viewportTool === 'CROWD_ZONE' && dragZoneStart && dragZoneEnd
      ? {
          x0: Math.min(dragZoneStart.gx, dragZoneEnd.gx),
          z0: Math.min(dragZoneStart.gz, dragZoneEnd.gz),
          x1: Math.max(dragZoneStart.gx, dragZoneEnd.gx),
          z1: Math.max(dragZoneStart.gz, dragZoneEnd.gz),
        }
      : simulationMode === 'ZONE_EXIT_ONLY' && crowdZone
      ? crowdZone
      : null;

  return (
    <group>
      {/* Outer Studio Backdrop (#11100F Dark / #D8D2C5 Daylight) */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.025, 0]} receiveShadow>
        <planeGeometry args={[420, 420]} />
        <meshStandardMaterial color={backdropColor} roughness={0.96} metalness={0.01} />
      </mesh>

      {/* Matte Architectural Concrete / Terrazzo Floor Slab */}
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, 0.0, 0]}
        receiveShadow
        onClick={(e) => {
          if (e.delta <= 4 && !placementActive && selectedAgentIdx !== null) {
            e.stopPropagation();
            setSelectedAgentIdx(null);
          }
        }}
      >
        <planeGeometry args={[cols, rows]} />
        <meshStandardMaterial
          map={
            customFloorTex ??
            pbrMaps.dropInAlbedo ??
            (isDark ? pbrMaps.floorAlbedoDark : pbrMaps.floorAlbedoLight)
          }
          roughnessMap={pbrMaps.effectiveRoughness}
          normalMap={pbrMaps.effectiveNormal}
          normalScale={floorNormalScale}
          color={customFloorTex || pbrMaps.dropInAlbedo ? '#FFFFFF' : slabColor}
          roughness={0.92}
          metalness={0.03}
          envMapIntensity={0.45}
          polygonOffset
          polygonOffsetFactor={1}
          polygonOffsetUnits={1}
        />
      </mesh>

      {/* Procedural CAD Coordinate Grid (5m minor, 10m major + "+" crosshairs + perimeter ticks) */}
      <lineSegments geometry={cadGrid.minorGeom}>
        <lineBasicMaterial color={cadInkHex} transparent opacity={isDark ? 0.85 : 0.08} depthWrite={false} />
      </lineSegments>
      <lineSegments geometry={cadGrid.majorGeom}>
        <lineBasicMaterial color={cadMajorInkHex} transparent opacity={isDark ? 0.92 : 0.18} depthWrite={false} />
      </lineSegments>

      {/* Dedicated Floor Raycast Plane (zero parallax) for Tools */}
      {placementActive && (
        <mesh
          rotation={[-Math.PI / 2, 0, 0]}
          position={[0, 0.16, 0]}
          onPointerDown={handleFloorPointerDown}
          onPointerUp={handleFloorPointerUp}
          onPointerMove={handleHazardPointerMove}
          onPointerOut={() => {
            setHoverCell(null);
            if (!dragZoneStart) return;
            setDragZoneStart(null);
            setDragZoneEnd(null);
          }}
          onClick={handleHazardClick}
        >
          <planeGeometry args={[cols, rows]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>
      )}

      {/* Selected / Dragged Area Crowd Evacuation Zone Marker */}
      {activeZoneBox && (
        <mesh
          rotation={[-Math.PI / 2, 0, 0]}
          position={[
            gridToWorldX((activeZoneBox.x0 + activeZoneBox.x1 + 1) * 0.5, cols),
            0.055,
            gridToWorldZ((activeZoneBox.z0 + activeZoneBox.z1 + 1) * 0.5, rows),
          ]}
        >
          <planeGeometry
            args={[
              Math.max(1, activeZoneBox.x1 - activeZoneBox.x0 + 1),
              Math.max(1, activeZoneBox.z1 - activeZoneBox.z0 + 1),
            ]}
          />
          <meshBasicMaterial
            color={palette.thermalSafe}
            transparent
            opacity={0.18}
            depthWrite={false}
            side={THREE.DoubleSide}
          />
        </mesh>
      )}

      {/* 4-Lens Analytical Floor Projection Overlay at y = 0.015 */}
      {floorLens !== 'none' && (
        <mesh
          rotation={[-Math.PI / 2, 0, 0]}
          position={[0, 0.015, 0]}
          material={lensMaterial}
        >
          <planeGeometry args={[cols, rows]} />
        </mesh>
      )}

      {/* Monolithic Concrete Walls + 25deg Architectural CAD Wireframe Edges */}
      <ExtrudedVenueGroup>
        <mesh
          geometry={wallGeom}
          castShadow
          receiveShadow
          raycast={placementActive ? NOOP_RAYCAST : THREE.Mesh.prototype.raycast}
        >
          <meshStandardMaterial
            vertexColors
            roughnessMap={pbrMaps.effectiveRoughness}
            normalMap={pbrMaps.wallNormal}
            normalScale={wallNormalScale}
            roughness={0.86}
            metalness={0.04}
            envMapIntensity={0.55}
          />
        </mesh>

        <lineSegments geometry={wallEdgesGeom}>
          <lineBasicMaterial color={wallEdgeHex} transparent opacity={0.65} />
        </lineSegments>
      </ExtrudedVenueGroup>

      {/* Click-Drag 3D Barrier Line Live Preview & Meter Readout */}
      {viewportTool === 'DRAW_BARRIER' && dragLineStart && dragLineEnd && (
        (() => {
          const x0 = gridToWorldX(dragLineStart.gx + 0.5, cols);
          const z0 = gridToWorldZ(dragLineStart.gz + 0.5, rows);
          const x1 = gridToWorldX(dragLineEnd.gx + 0.5, cols);
          const z1 = gridToWorldZ(dragLineEnd.gz + 0.5, rows);
          const mx = (x0 + x1) * 0.5;
          const mz = (z0 + z1) * 0.5;
          const spanCells = Math.max(0.6, Math.hypot(x1 - x0, z1 - z0));
          const yaw = Math.atan2(x1 - x0, z1 - z0);
          const rawMeters =
            Math.hypot(dragLineEnd.gx - dragLineStart.gx, dragLineEnd.gz - dragLineStart.gz) *
            (widthMeters / Math.max(1, cols));
          return (
            <group>
              <mesh position={[mx, 0.55, mz]} rotation={[0, yaw, 0]}>
                <boxGeometry args={[0.35, 1.05, spanCells + 0.8]} />
                <meshStandardMaterial
                  map={barrierChevronTex}
                  color="#D99B26"
                  emissive="#D99B26"
                  emissiveIntensity={0.45}
                  transparent
                  opacity={0.9}
                />
              </mesh>
              <Html position={[x1, 1.85, z1]} center distanceFactor={34}>
                <div className="px-2 py-0.5 rounded bg-[var(--bg-panel-solid)] border border-[var(--thermal-warn)] text-[var(--thermal-warn)] text-[11px] font-mono font-semibold whitespace-nowrap pointer-events-none tabular-nums shadow-lg">
                  {formatLength(rawMeters, unitSystem, 1)} barrier
                </div>
              </Html>
            </group>
          );
        })()
      )}

      {/* Marshal Beacon Attractors */}
      {marshalBeacons.map((b, idx) => (
        <group
          key={b.id}
          position={[gridToWorldX(b.x, cols), 0, gridToWorldZ(b.z, rows)]}
        >
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.08, 0]}>
            <ringGeometry args={[0.9, 1.25, 28]} />
            <meshBasicMaterial color={palette.thermalSafe} transparent opacity={0.85} side={THREE.DoubleSide} />
          </mesh>
          <mesh position={[0, 1.3, 0]} castShadow>
            <cylinderGeometry args={[0.08, 0.12, 2.5, 10]} />
            <meshStandardMaterial color="#E6E1D6" metalness={0.45} roughness={0.35} />
          </mesh>
          <mesh position={[0, 2.65, 0]}>
            <octahedronGeometry args={[0.34, 0]} />
            <meshStandardMaterial color={palette.thermalSafe} roughness={0.3} />
          </mesh>
          <Html position={[0, 3.3, 0]} center distanceFactor={34}>
            <div className="px-1.5 py-0.5 rounded bg-[var(--bg-panel-solid)] border border-[var(--thermal-safe)] text-[var(--thermal-safe)] text-[10px] font-mono font-semibold whitespace-nowrap pointer-events-none">
              M{idx + 1} BEACON
            </div>
          </Html>
        </group>
      ))}

      {/* Entrance Crosswalk Threshold Pads */}
      <instancedMesh
        ref={spawnMeshRef}
        args={[undefined, undefined, MAX_PAD_CELLS]}
        frustumCulled={false}
      >
        <boxGeometry args={[0.94, 0.04, 0.94]} />
        <meshStandardMaterial
          map={spawnStripeTexture}
          color={palette.thermalWarn}
          roughness={0.6}
          transparent
          opacity={0.9}
        />
      </instancedMesh>

      {/* Exit Portal Threshold Pads */}
      <instancedMesh
        ref={exitMeshRef}
        args={[undefined, undefined, MAX_PAD_CELLS]}
        frustumCulled={false}
      >
        <boxGeometry args={[0.94, 0.04, 0.94]} />
        <meshStandardMaterial
          map={exitStripeTexture}
          color={palette.thermalSafe}
          roughness={0.6}
          transparent
          opacity={0.92}
        />
      </instancedMesh>

      {/* Concrete Jersey Barrier + Caution Rail + Safety Cone */}
      <instancedMesh
        ref={barrierBaseRef}
        args={[undefined, undefined, MAX_PAD_CELLS]}
        castShadow
        frustumCulled={false}
      >
        <boxGeometry args={[0.88, 0.58, 0.56]} />
        <meshStandardMaterial map={realConcreteBarrierTex} color="#CBD5E1" roughness={0.88} metalness={0.08} />
      </instancedMesh>

      <instancedMesh
        ref={barrierStripeRef}
        args={[undefined, undefined, MAX_PAD_CELLS]}
        frustumCulled={false}
      >
        <boxGeometry args={[0.92, 0.16, 0.6]} />
        <meshStandardMaterial map={barrierChevronTex} roughness={0.4} />
      </instancedMesh>

      <instancedMesh
        ref={barrierConeRef}
        args={[undefined, undefined, MAX_PAD_CELLS]}
        castShadow
        frustumCulled={false}
      >
        <coneGeometry args={[0.2, 0.52, 12]} />
        <meshStandardMaterial map={coneTex} roughness={0.45} />
      </instancedMesh>

      <instancedMesh
        ref={hazardRingRef}
        args={[undefined, undefined, MAX_PAD_CELLS]}
        frustumCulled={false}
      >
        <ringGeometry args={[0.5, 0.68, 20]} />
        <meshBasicMaterial color="#FFFFFF" transparent opacity={0.82} side={THREE.DoubleSide} />
      </instancedMesh>

      {/* Hazard Placement Target Reticle */}
      {placementActive && hoverCell && (
        <mesh
          rotation={[-Math.PI / 2, 0, 0]}
          position={[
            gridToWorldX(hoverCell.gx + 0.5, cols),
            0.09,
            gridToWorldZ(hoverCell.gz + 0.5, rows),
          ]}
        >
          <ringGeometry args={[0.95, 1.4, 28]} />
          <meshBasicMaterial
            color={
              viewportTool === 'SET_EXIT'
                ? palette.thermalSafe
                : viewportTool === 'HAZARD'
                ? palette.thermalCrush
                : palette.thermalWarn
            }
            side={THREE.DoubleSide}
          />
        </mesh>
      )}

      {/* Dynamic Moving Hazard Silhouette */}
      {dynamicHazardActive && (
        <group ref={dynHazardGroupRef}>
          <mesh position={[0, 0.42, 0]} castShadow>
            <boxGeometry args={[1.25, 0.52, 2.1]} />
            <meshStandardMaterial map={truckHazardTex} roughness={0.5} metalness={0.18} />
          </mesh>
          <mesh position={[0, 0.85, 0.45]} castShadow>
            <boxGeometry args={[1.15, 0.55, 0.85]} />
            <meshStandardMaterial color="#27241E" roughness={0.55} metalness={0.25} />
          </mesh>
          <mesh position={[0, 0.44, -0.25]}>
            <boxGeometry args={[1.28, 0.16, 1.4]} />
            <meshStandardMaterial map={barrierChevronTex} />
          </mesh>
          {[
            [-0.64, 0.2, 0.65],
            [0.64, 0.2, 0.65],
            [-0.64, 0.2, -0.65],
            [0.64, 0.2, -0.65],
          ].map(([wx, wy, wz], idx) => (
            <mesh key={idx} position={[wx, wy, wz]} rotation={[0, 0, Math.PI / 2]} castShadow>
              <cylinderGeometry args={[0.22, 0.22, 0.16, 12]} />
              <meshStandardMaterial color="#141311" roughness={0.92} />
            </mesh>
          ))}
          <mesh ref={dynStrobeRef} position={[0, 1.2, 0.45]}>
            <boxGeometry args={[0.72, 0.14, 0.24]} />
            <meshStandardMaterial
              color="#FFFFFF"
              emissive={palette.thermalWarn}
              emissiveIntensity={1.0}
            />
          </mesh>
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.08, 0]}>
            <ringGeometry args={[1.65, 2.05, 32]} />
            <meshBasicMaterial color={palette.thermalWarn} transparent opacity={0.92} side={THREE.DoubleSide} />
          </mesh>
          <Html position={[0, 2.35, 0]} center distanceFactor={34}>
            <div className="px-2 py-0.5 rounded bg-[var(--bg-panel-solid)] text-[var(--text-primary)] border border-[var(--thermal-warn)] text-[10px] font-mono font-bold whitespace-nowrap pointer-events-none shadow-md">
              MOVING SERVICE VEHICLE HAZARD
            </div>
          </Html>
        </group>
      )}
    </group>
  );
}
