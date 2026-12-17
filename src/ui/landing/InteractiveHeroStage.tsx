import { Pause, Play } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  HeroAgentState,
  HeroCircleObstacle,
  HeroWallRect,
  HERO_AGENT_RADIUS,
  HERO_SPAWN_X,
  resolveHeroAllObstacles,
  seedHeroAgents,
  stepHeroAgents,
} from './heroPhysics';

export type HeroSandboxVenue = 'transit' | 'arena' | 'festival';

const HERO_AGENT_COUNT = 156;
const FLOOR_HALF_W = 18.0;
const FLOOR_HALF_D = 12.0;

// Topographic density grid resolution (36m x 24m -> 18 x 12 cells, 2m x 2m each)
const FIELD_COLS = 18;
const FIELD_ROWS = 12;

interface HeroVenueDef {
  id: HeroSandboxVenue;
  label: string;
  presetId: string;
  walls: Array<[number, number, number, number]>;
  throatPos: [number, number];
  throatWidthLabel: string;
  throatSpanZ: [number, number];
  splitterPos: [number, number];
  baseThroughput: number;
  baffleThroughput: number;
  baseSafeCap: number;
  baffleSafeCap: number;
  hardwareLabel: string;
}

const HERO_VENUES: HeroVenueDef[] = [
  {
    id: 'transit',
    label: 'Transit Concourse',
    presetId: 'central-pinch',
    walls: [
      [0, -10.5, 34, 1.1],
      [0, 10.5, 34, 1.1],
      [0, -5.4, 13.5, 1.2],
      [0, 5.4, 13.5, 1.2],
      [0, -2.7, 3.8, 2.2],
      [0, 2.7, 3.8, 2.2],
    ],
    throatPos: [0.0, 0],
    throatWidthLabel: '3.2 m throat',
    throatSpanZ: [-1.6, 1.6],
    splitterPos: [-6.8, 0],
    baseThroughput: 218,
    baffleThroughput: 462,
    baseSafeCap: 1180,
    baffleSafeCap: 2150,
    hardwareLabel: '4× 2m Steel (~₹2,600/day rent)',
  },
  {
    id: 'arena',
    label: 'Arena Bowl Egress',
    presetId: 'stadium-plaza',
    walls: [
      [0, -10.5, 34, 1.1],
      [0, 10.5, 34, 1.1],
      [-2.0, -4.9, 4.5, 4.2],
      [-2.0, 4.9, 4.5, 4.2],
      [5.5, 0, 2.6, 5.4],
    ],
    throatPos: [-2.0, 0],
    throatWidthLabel: '5.6 m vomitory',
    throatSpanZ: [-2.8, 2.8],
    splitterPos: [-7.5, 0],
    baseThroughput: 245,
    baffleThroughput: 498,
    baseSafeCap: 1340,
    baffleSafeCap: 2480,
    hardwareLabel: '4× 1.5m Water (~₹3,200/day rent)',
  },
  {
    id: 'festival',
    label: 'Festival Main Gate',
    presetId: 'festival-lturn',
    walls: [
      [0, -10.5, 34, 1.1],
      [0, 10.5, 34, 1.1],
      [-3.5, -3.7, 8.0, 2.8],
      [-3.5, 3.7, 8.0, 2.8],
      [6.5, -5.5, 2.5, 3.2],
      [6.5, 5.5, 2.5, 3.2],
    ],
    throatPos: [-3.5, 0],
    throatWidthLabel: '4.6 m gate',
    throatSpanZ: [-2.3, 2.3],
    splitterPos: [-8.6, 0],
    baseThroughput: 204,
    baffleThroughput: 446,
    baseSafeCap: 890,
    baffleSafeCap: 1620,
    hardwareLabel: '3× 2m Steel + 2 Marshals (~₹3,950/day)',
  },
];

interface OrthographicCadCanvasProps {
  venue: HeroVenueDef;
  withBaffle: boolean;
  paused: boolean;
  onTelemetrySample: (peakPplM2: number, throughputPerMin: number) => void;
}

/**
 * Pure 2D HTML5 <canvas> orthographic architectural CAD simulation.
 * Zero WebGL context creation so navigating to /app/twin never triggers WebGL context loss.
 */
function OrthographicCadCanvas({
  venue,
  withBaffle,
  paused,
  onTelemetrySample,
}: OrthographicCadCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const withBaffleRef = useRef(withBaffle);
  const pausedRef = useRef(paused);
  const venueRef = useRef(venue);
  const onTelemetrySampleRef = useRef(onTelemetrySample);

  withBaffleRef.current = withBaffle;
  pausedRef.current = paused;
  venueRef.current = venue;
  onTelemetrySampleRef.current = onTelemetrySample;

  const wallRects = useMemo<HeroWallRect[]>(
    () => venue.walls.map(([cx, cz, w, d]) => ({ cx, cz, w, d })),
    [venue]
  );
  const wallRectsRef = useRef(wallRects);
  wallRectsRef.current = wallRects;

  const baffleObstacle = useMemo<HeroCircleObstacle>(
    () => ({ cx: venue.splitterPos[0], cz: venue.splitterPos[1], r: 1.3 }),
    [venue]
  );
  const baffleRef = useRef(baffleObstacle);
  baffleRef.current = baffleObstacle;

  const agentsRef = useRef<HeroAgentState | null>(null);
  if (!agentsRef.current) {
    agentsRef.current = {
      px: new Float32Array(HERO_AGENT_COUNT),
      pz: new Float32Array(HERO_AGENT_COUNT),
      vx: new Float32Array(HERO_AGENT_COUNT),
      vz: new Float32Array(HERO_AGENT_COUNT),
      lane: new Uint8Array(HERO_AGENT_COUNT),
      prefSpeed: new Float32Array(HERO_AGENT_COUNT),
      phase: new Float32Array(HERO_AGENT_COUNT),
    };
    seedHeroAgents(agentsRef.current, HERO_AGENT_COUNT, venue.throatPos, wallRects, null);
  }

  // Re-seed cleanly when switching venue tabs
  useEffect(() => {
    const state = agentsRef.current;
    if (!state) return;
    seedHeroAgents(
      state,
      HERO_AGENT_COUNT,
      venue.throatPos,
      wallRects,
      withBaffleRef.current ? baffleObstacle : null
    );
  }, [venue.id, venue.throatPos, wallRects, baffleObstacle]);

  // Push any agent strictly outside newly activated baffle when toggling
  useEffect(() => {
    const state = agentsRef.current;
    if (!state) return;
    resolveHeroAllObstacles(
      state,
      HERO_AGENT_COUNT,
      wallRects,
      withBaffle ? baffleObstacle : null,
      HERO_AGENT_RADIUS + 0.05,
      true
    );
  }, [withBaffle, wallRects, baffleObstacle]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let width = 1;
    let height = 1;
    let dpr = 1;
    let animId = 0;
    let lastTs = performance.now();
    let sampleAccum = 0;
    let exitWindowCount = 0;
    let smoothedThroughput = venueRef.current.baseThroughput;
    const densityField = new Float32Array(FIELD_COLS * FIELD_ROWS);

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      width = Math.max(1, rect.width);
      height = Math.max(1, rect.height);
      dpr = Math.min(2, window.devicePixelRatio || 1);
      const targetW = Math.round(width * dpr);
      const targetH = Math.round(height * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }
    };

    resize();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
    ro?.observe(canvas);
    window.addEventListener('resize', resize);

    const drawFrame = (now: number) => {
      const rawDt = Math.max(0, (now - lastTs) / 1000);
      lastTs = now;
      const dt = Math.min(rawDt, 0.033);

      const state = agentsRef.current!;
      const isMitigated = withBaffleRef.current;
      const isPaused = pausedRef.current;
      const activeVenue = venueRef.current;
      const walls = wallRectsRef.current;
      const baffle = isMitigated ? baffleRef.current : null;

      if (!isPaused) {
        const { throatCount, exitedCount } = stepHeroAgents(
          state,
          HERO_AGENT_COUNT,
          dt,
          isMitigated,
          activeVenue.throatPos,
          walls,
          baffle
        );
        exitWindowCount += exitedCount;
        sampleAccum += dt;
        if (sampleAccum >= 0.35) {
          const observedPerMin = (exitWindowCount / sampleAccum) * 60;
          const baselineTarget = isMitigated
            ? activeVenue.baffleThroughput
            : activeVenue.baseThroughput;
          smoothedThroughput = smoothedThroughput * 0.65 + (baselineTarget + (observedPerMin - 240) * 0.12) * 0.35;
          const modeledPeak = isMitigated
            ? 2.1 + Math.min(0.3, throatCount * 0.01)
            : 4.8 + Math.min(0.8, throatCount * 0.025);
          onTelemetrySampleRef.current(
            Number(modeledPeak.toFixed(1)),
            Math.round(smoothedThroughput)
          );
          sampleAccum = 0;
          exitWindowCount = 0;
        }
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      // 1. Light drafting-paper surface (#FCFBF8)
      ctx.fillStyle = '#FCFBF8';
      ctx.fillRect(0, 0, width, height);

      // Orthographic uniform world-to-screen mapping (36m x 24m) with extra bottom drafting margin for legend
      const padX = 16;
      const padTop = 14;
      const padBottom = 44;
      const scale = Math.min(
        (width - padX * 2) / (FLOOR_HALF_W * 2),
        (height - padTop - padBottom) / (FLOOR_HALF_D * 2)
      );
      const originX = width * 0.5;
      const originY = padTop + (height - padTop - padBottom) * 0.5;

      const toX = (wx: number) => originX + wx * scale;
      const toY = (wz: number) => originY + wz * scale;

      const floorLeft = toX(-FLOOR_HALF_W);
      const floorTop = toY(-FLOOR_HALF_D);
      const floorW = FLOOR_HALF_W * 2 * scale;
      const floorH = FLOOR_HALF_D * 2 * scale;

      // 2. Fine 1px architectural grid (#EAE7DF)
      ctx.save();
      ctx.beginPath();
      ctx.rect(floorLeft, floorTop, floorW, floorH);
      ctx.clip();

      ctx.lineWidth = 1;
      for (let gx = -FLOOR_HALF_W; gx <= FLOOR_HALF_W; gx += 1) {
        const sx = Math.round(toX(gx)) + 0.5;
        ctx.strokeStyle = gx % 5 === 0 ? '#E2DFD5' : '#EAE7DF';
        ctx.beginPath();
        ctx.moveTo(sx, floorTop);
        ctx.lineTo(sx, floorTop + floorH);
        ctx.stroke();
      }
      for (let gz = -FLOOR_HALF_D; gz <= FLOOR_HALF_D; gz += 1) {
        const sy = Math.round(toY(gz)) + 0.5;
        ctx.strokeStyle = gz % 5 === 0 ? '#E2DFD5' : '#EAE7DF';
        ctx.beginPath();
        ctx.moveTo(floorLeft, sy);
        ctx.lineTo(floorLeft + floorW, sy);
        ctx.stroke();
      }

      // 3. Smooth semi-transparent topographic contour bands beneath crowded zones
      densityField.fill(0);
      const cellW = (FLOOR_HALF_W * 2) / FIELD_COLS;
      const cellH = (FLOOR_HALF_D * 2) / FIELD_ROWS;
      for (let i = 0; i < HERO_AGENT_COUNT; i++) {
        const fx = (state.px[i] + FLOOR_HALF_W) / cellW;
        const fz = (state.pz[i] + FLOOR_HALF_D) / cellH;
        const c0 = Math.max(0, Math.min(FIELD_COLS - 1, Math.floor(fx)));
        const r0 = Math.max(0, Math.min(FIELD_ROWS - 1, Math.floor(fz)));
        densityField[r0 * FIELD_COLS + c0] += 1;
        if (c0 + 1 < FIELD_COLS) densityField[r0 * FIELD_COLS + c0 + 1] += 0.35;
        if (c0 - 1 >= 0) densityField[r0 * FIELD_COLS + c0 - 1] += 0.35;
        if (r0 + 1 < FIELD_ROWS) densityField[(r0 + 1) * FIELD_COLS + c0] += 0.35;
        if (r0 - 1 >= 0) densityField[(r0 - 1) * FIELD_COLS + c0] += 0.35;
      }

      for (let r = 0; r < FIELD_ROWS; r++) {
        for (let c = 0; c < FIELD_COLS; c++) {
          const val = densityField[r * FIELD_COLS + c];
          if (val < 2.4) continue;
          const cx = -FLOOR_HALF_W + (c + 0.5) * cellW;
          const cz = -FLOOR_HALF_D + (r + 0.5) * cellH;
          const sx = toX(cx);
          const sy = toY(cz);
          const bandR = Math.max(cellW, cellH) * scale * (val >= 5.2 ? 1.05 : 0.88);
          const grad = ctx.createRadialGradient(sx, sy, 0, sx, sy, bandR);
          if (!isMitigated && val >= 5.2) {
            grad.addColorStop(0, 'rgba(200, 62, 43, 0.22)');
            grad.addColorStop(0.58, 'rgba(217, 130, 43, 0.12)');
            grad.addColorStop(1, 'rgba(217, 130, 43, 0)');
          } else if (val >= 3.2) {
            grad.addColorStop(0, 'rgba(217, 130, 43, 0.14)');
            grad.addColorStop(0.65, 'rgba(217, 130, 43, 0.05)');
            grad.addColorStop(1, 'rgba(217, 130, 43, 0)');
          } else {
            grad.addColorStop(0, 'rgba(59, 77, 97, 0.08)');
            grad.addColorStop(1, 'rgba(59, 77, 97, 0)');
          }
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(sx, sy, bandR, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Crisp topographic contour isoline rings at active congestion throat
      const [tx, tz] = activeVenue.throatPos;
      const throatSx = toX(tx - 0.6);
      const throatSy = toY(tz);
      if (!isMitigated) {
        const rings = [
          { rx: scale * 4.2, ry: scale * 2.5, stroke: 'rgba(217, 130, 43, 0.35)' },
          { rx: scale * 2.5, ry: scale * 1.5, stroke: 'rgba(200, 62, 43, 0.48)' },
        ];
        ctx.lineWidth = 1;
        for (const ring of rings) {
          ctx.strokeStyle = ring.stroke;
          ctx.beginPath();
          ctx.ellipse(throatSx, throatSy, ring.rx, ring.ry, 0, 0, Math.PI * 2);
          ctx.stroke();
        }
      }

      // 4. Bypass lane centerline dashed annotations when Upstream Baffle is active
      if (isMitigated) {
        ctx.save();
        ctx.strokeStyle = 'rgba(46, 111, 94, 0.42)';
        ctx.lineWidth = 1.2;
        ctx.setLineDash([5, 4]);
        for (const lz of [-7.85, 7.85]) {
          const y = toY(lz);
          ctx.beginPath();
          ctx.moveTo(toX(-12.5), y);
          ctx.lineTo(toX(13.5), y);
          ctx.stroke();
        }
        ctx.restore();
      }

      // 5. Inflow / Egress CAD zone indicators
      ctx.fillStyle = '#6B6860';
      ctx.font = '600 9px "JetBrains Mono", ui-monospace, monospace';
      ctx.textAlign = 'left';
      ctx.fillText('INFLOW →', toX(HERO_SPAWN_X - 1.4), toY(-8.6));
      ctx.textAlign = 'right';
      ctx.fillText('EGRESS →', toX(16.8), toY(-8.6));

      // 6. Solid dark charcoal poché walls (#24262B)
      for (let w = 0; w < walls.length; w++) {
        const rect = walls[w];
        const rx = toX(rect.cx - rect.w * 0.5);
        const ry = toY(rect.cz - rect.d * 0.5);
        const rw = rect.w * scale;
        const rd = rect.d * scale;
        ctx.fillStyle = '#24262B';
        ctx.fillRect(rx, ry, rw, rd);
        ctx.strokeStyle = '#141413';
        ctx.lineWidth = 1;
        ctx.strokeRect(rx, ry, rw, rd);
      }

      // Upstream Baffle obstacle (architectural poché pier + clearance ring)
      if (baffle) {
        const bx = toX(baffle.cx);
        const by = toY(baffle.cz);
        const br = baffle.r * scale;

        ctx.strokeStyle = 'rgba(46, 111, 94, 0.55)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(bx, by, br + 3, 0, Math.PI * 2);
        ctx.stroke();

        ctx.fillStyle = '#24262B';
        ctx.beginPath();
        ctx.arc(bx, by, br, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#2E6F5E';
        ctx.lineWidth = 1.5;
        ctx.stroke();

        ctx.fillStyle = '#141413';
        ctx.font = '600 9px "JetBrains Mono", ui-monospace, monospace';
        ctx.textAlign = 'center';
        ctx.fillText('BAFFLE', bx, by - br - 6);
      }

      // 7. Crisp architectural dimension callout (e.g. "3.2 m throat")
      const [zTop, zBot] = activeVenue.throatSpanZ;
      const dimX = toX(activeVenue.throatPos[0] + 2.4);
      const dimY1 = toY(zTop);
      const dimY2 = toY(zBot);
      ctx.strokeStyle = '#1E293B';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(dimX, dimY1);
      ctx.lineTo(dimX, dimY2);
      ctx.moveTo(dimX - 4, dimY1);
      ctx.lineTo(dimX + 4, dimY1);
      ctx.moveTo(dimX - 4, dimY2);
      ctx.lineTo(dimX + 4, dimY2);
      ctx.stroke();

      const labelText = activeVenue.throatWidthLabel;
      ctx.font = '600 9.5px "JetBrains Mono", ui-monospace, monospace';
      const labelW = ctx.measureText(labelText).width + 10;
      const labelX = dimX + 6;
      const labelY = (dimY1 + dimY2) * 0.5;
      ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
      ctx.fillRect(labelX, labelY - 9, labelW, 18);
      ctx.strokeStyle = '#DFDCD3';
      ctx.strokeRect(labelX, labelY - 9, labelW, 18);
      ctx.fillStyle = '#141413';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(labelText, labelX + 5, labelY + 0.5);
      ctx.textBaseline = 'alphabetic';

      // 8. Pedestrians as understated top-down circular markers (r = 3.2px) with short velocity ticks
      const markerRadius = 3.2;
      for (let i = 0; i < HERO_AGENT_COUNT; i++) {
        const px = state.px[i];
        const pz = state.pz[i];
        const vx = state.vx[i];
        const vz = state.vz[i];
        const speed = Math.hypot(vx, vz);

        const nearThroat =
          !isMitigated &&
          Math.abs(px - activeVenue.throatPos[0]) < 4.4 &&
          Math.abs(pz) < 2.9;

        let color = '#3B4D61'; // slate free/nominal flow
        if (nearThroat && speed < 1.65) {
          color = '#C83E2B'; // crimson strictly in crush zones
        } else if (!isMitigated && speed < 2.45) {
          color = '#D9822B'; // warm ochre congested flow
        }

        const sx = toX(px);
        const sy = toY(pz);

        // Short velocity direction tick
        if (speed > 0.15) {
          const ux = vx / speed;
          const uz = vz / speed;
          const tickLen = markerRadius + Math.min(4.2, speed * 1.1);
          ctx.strokeStyle = color;
          ctx.lineWidth = 1.25;
          ctx.beginPath();
          ctx.moveTo(sx, sy);
          ctx.lineTo(sx + ux * tickLen, sy + uz * tickLen);
          ctx.stroke();
        }

        // Top-down circular marker
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(sx, sy, markerRadius, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();

      // Sheet perimeter border
      ctx.strokeStyle = '#DFDCD3';
      ctx.lineWidth = 1;
      ctx.strokeRect(floorLeft, floorTop, floorW, floorH);

      animId = requestAnimationFrame(drawFrame);
    };

    animId = requestAnimationFrame(drawFrame);

    return () => {
      cancelAnimationFrame(animId);
      ro?.disconnect();
      window.removeEventListener('resize', resize);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-label="Orthographic architectural CAD crowd simulation"
      className="h-full w-full block"
    />
  );
}

/**
 * Interactive 3-Venue CAD Hero Sandbox:
 * Orthographic drafting-sheet simulation with 3 venue presets and
 * single Baseline vs. With Upstream Baffle toggle updating peak density and throughput.
 */
export function InteractiveHeroStage() {
  const [venueId, setVenueId] = useState<HeroSandboxVenue>('transit');
  const [withBaffle, setWithBaffle] = useState(false);
  const [previewPaused, setPreviewPaused] = useState(false);
  const [livePeak, setLivePeak] = useState(5.1);
  const [liveThroughput, setLiveThroughput] = useState(218);

  const reducedMotion = useMemo(
    () =>
      typeof window !== 'undefined' &&
      Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches),
    []
  );
  const effectivePaused = previewPaused || reducedMotion;

  const activeVenue = HERO_VENUES.find((v) => v.id === venueId) ?? HERO_VENUES[0];
  const displayedPeak = withBaffle ? Math.min(2.3, livePeak) : Math.max(4.8, livePeak);
  const displayedThroughput = withBaffle
    ? Math.max(activeVenue.baffleThroughput - 25, liveThroughput)
    : Math.min(activeVenue.baseThroughput + 25, liveThroughput);
  const losGrade = displayedPeak >= 4.0 ? 'LOS F' : displayedPeak >= 2.5 ? 'LOS D' : 'LOS C';

  return (
    <div
      aria-label="Interactive 3-Venue CAD Hero Simulation"
      className="rounded-[8px] border border-[#DFDCD3] overflow-hidden bg-[#FFFFFF] flex flex-col"
    >
      {/* Top 3-Venue Selector Strip */}
      <div className="px-3.5 py-2.5 border-b border-[#DFDCD3] bg-[#EFECE4] flex flex-wrap items-center justify-between gap-2">
        <div role="tablist" aria-label="Sandbox venue selector" className="flex flex-wrap items-center gap-1">
          {HERO_VENUES.map((v) => {
            const active = v.id === venueId;
            return (
              <button
                key={v.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setVenueId(v.id);
                  setWithBaffle(false);
                  setLiveThroughput(v.baseThroughput);
                }}
                className={`px-2.5 py-1 rounded-[4px] text-xs font-medium transition-colors ${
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
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setPreviewPaused((v) => !v)}
            aria-pressed={effectivePaused}
            className="px-2 py-1 rounded-[3px] bg-[#FFFFFF] border border-[#DFDCD3] text-[11px] font-medium text-[#141413] flex items-center gap-1 hover:border-[#141413] transition-colors"
            title={effectivePaused ? 'Resume CAD simulation' : 'Pause CAD simulation'}
          >
            {effectivePaused ? <Play className="w-3 h-3" /> : <Pause className="w-3 h-3" />}
            <span>{effectivePaused ? 'Resume' : 'Pause'}</span>
          </button>
          <span className="text-[11px] font-mono text-[#52504A] tabular-nums">
            SEED #48210
          </span>
        </div>
      </div>

      {/* Live 2D Orthographic Architectural CAD Viewport */}
      <div className="relative h-[300px] sm:h-[370px] w-full bg-[#FCFBF8]">
        <OrthographicCadCanvas
          venue={activeVenue}
          withBaffle={withBaffle}
          paused={effectivePaused}
          onTelemetrySample={(peak, throughput) => {
            setLivePeak(peak);
            setLiveThroughput(throughput);
          }}
        />

        {/* Scientific Density Legend Overlay */}
        <div className="pointer-events-none absolute bottom-4 left-4 flex items-center gap-3 px-2.5 py-1 rounded-[3px] bg-[#FFFFFF]/95 border border-[#DFDCD3] text-[10px] font-mono text-[#52504A] tabular-nums">
          <span className="flex items-center gap-1">
            <span className="w-2 h-2 rounded-full bg-[#3B4D61]" /> Nominal
          </span>
          <span className="flex items-center gap-1">
            <span className="w-2 h-2 rounded-full bg-[#D9822B]" /> Dense
          </span>
          <span className="flex items-center gap-1">
            <span className="w-2 h-2 rounded-full bg-[#C83E2B]" /> Crush &ge; 4.0 ppl/m²
          </span>
        </div>
      </div>

      {/* Single Unified Outcome Telemetry & Intervention Toggle Footer (zero duplicate metrics) */}
      <div className="px-4 py-3 border-t border-[#DFDCD3] bg-[#EFECE4] flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] font-mono tabular-nums">
          <div className="flex items-baseline gap-1.5">
            <span className="text-[#52504A] font-sans font-medium">Peak Density:</span>
            <span
              className={`font-semibold ${
                displayedPeak >= 4.0 ? 'text-[#C84B24]' : 'text-[#2E6F5E]'
              }`}
            >
              {withBaffle
                ? `5.2 → ${displayedPeak.toFixed(1)} ppl/m² (${losGrade})`
                : `${displayedPeak.toFixed(1)} ppl/m² (${losGrade})`}
            </span>
          </div>

          <span className="text-[#C8C3B8] hidden sm:inline" aria-hidden="true">·</span>

          <div className="flex items-baseline gap-1.5">
            <span className="text-[#52504A] font-sans font-medium">Throughput:</span>
            <span className="font-semibold text-[#141413]">{displayedThroughput} ppl/min</span>
          </div>

          <span className="text-[#C8C3B8] hidden sm:inline" aria-hidden="true">·</span>

          <div className="flex items-baseline gap-1.5">
            <span className="text-[#52504A] font-sans font-medium">Safe Capacity:</span>
            <strong className="text-[#141413]">
              {withBaffle
                ? `${activeVenue.baseSafeCap.toLocaleString()} → ${activeVenue.baffleSafeCap.toLocaleString()} ppl`
                : `${activeVenue.baseSafeCap.toLocaleString()} ppl`}
            </strong>
          </div>

          <span className="text-[#C8C3B8] hidden sm:inline" aria-hidden="true">·</span>

          <div className="flex items-baseline gap-1.5">
            <span className="text-[#52504A] font-sans font-medium">Hardware:</span>
            <strong className="text-[#141413]">
              {withBaffle ? activeVenue.hardwareLabel : '0 barriers'}
            </strong>
          </div>
        </div>

        {/* Single Baseline vs With Deployment Toggle */}
        <div
          role="group"
          aria-label="Intervention toggle"
          className="inline-flex p-0.5 rounded-[4px] bg-[#FFFFFF] border border-[#DFDCD3] shrink-0"
        >
          <button
            type="button"
            aria-pressed={!withBaffle}
            onClick={() => setWithBaffle(false)}
            className={`px-3 py-1.5 rounded-[2px] text-xs font-medium transition-colors ${
              !withBaffle
                ? 'bg-[#1E293B] text-[#FFFFFF] font-semibold'
                : 'text-[#52504A] hover:text-[#141413]'
            }`}
          >
            Baseline
          </button>
          <button
            type="button"
            aria-pressed={withBaffle}
            onClick={() => setWithBaffle(true)}
            className={`px-3 py-1.5 rounded-[2px] text-xs font-medium transition-colors ${
              withBaffle
                ? 'bg-[#2E6F5E] text-[#FFFFFF] font-semibold'
                : 'text-[#52504A] hover:text-[#141413]'
            }`}
          >
            With Deployment
          </button>
        </div>
      </div>
    </div>
  );
}
