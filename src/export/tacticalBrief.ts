import {
  ENGINEERING_DISCLAIMER,
  FZ_JUELICH_ATTRIBUTION,
} from '../constants/legal';
import { analyzeStructuralThroat } from '../engine/throatAnalyzer';
import { THEME_TOKENS } from '../theme/warmConcrete';
import { CellType, OperationalEvent, RerouteDirective, TelemetrySnapshot, VenueGrid } from '../types';
import { resolveFruinGrade } from '../ui/command/FruinLosMeter';

export interface TacticalBriefInput {
  grid: VenueGrid;
  densityGrid?: Float32Array;
  telemetry: TelemetrySnapshot;
  baselinePeakBeforeFix: number | null;
  incomingRatePerMin: number;
  rerouteActive: boolean;
  crushExposureSec?: number;
  rsetSec?: number | null;
  asetTargetSec?: number;
  blockedExitTested?: boolean;
  blockedExitPeakDuringTest?: number;
  failedExitId?: number | null;
  blockedExitMask?: Uint8Array | null;
  eventLog?: OperationalEvent[];
}

export interface TacticalBriefOutput {
  blob: Blob;
  dataUrl: string;
  fileName: string;
  marshalNotes: string[];
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (ctx.measureText(test).width <= maxWidth) {
      current = test;
    } else {
      if (current) lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

function markerCodeForDirective(
  d: RerouteDirective,
  counters: { b: number; g: number; m: number }
): { code: string; color: string } | null {
  const P = THEME_TOKENS.print;
  if (d.calloutId) {
    const color =
      d.type === 'BYPASS_GANTRY' || d.type === 'LANE_DIVIDER'
        ? P.thermalSafe
        : P.thermalWarn;
    return { code: d.calloutId, color };
  }
  if (d.type === 'SPLITTER' || d.type === 'CORNER_BAFFLE') {
    counters.b += 1;
    return { code: `B${counters.b}`, color: P.thermalWarn };
  }
  if (d.type === 'METERING_BAFFLE') {
    counters.m += 1;
    return { code: `M${counters.m}`, color: P.thermalWarn };
  }
  if (d.type === 'BYPASS_GANTRY') {
    counters.g += 1;
    return { code: `G${counters.g}`, color: P.thermalSafe };
  }
  if (d.type === 'ENTRY_METERING') {
    counters.m += 1;
    return { code: `M${counters.m}`, color: P.thermalWarn };
  }
  return null;
}

function formatAuditTime(sec: number): string {
  const clamped = Math.max(0, sec);
  const mm = String(Math.floor(clamped / 60)).padStart(2, '0');
  const rem = (clamped % 60).toFixed(1).padStart(4, '0');
  return `${mm}:${rem}`;
}

/**
 * Generates a high-resolution 2400x1600 Dieter Rams-styled Venue Safety Audit Sheet PNG
 * with 45deg CAD floorplan proof, Executive Before/After Delta Table, FZ Jülich stamp,
 * Operational Event Timeline, and cross-referenced Marshal Deployment Brief.
 */
export async function generateTacticalBriefPNG(
  input: TacticalBriefInput
): Promise<TacticalBriefOutput> {
  const P = THEME_TOKENS.print;
  const W = 2400;
  const H = 1600;
  const TOP_H = 168;
  const DISCLAIMER_H = 44;
  const BOT_H = 212;
  const BODY_H = H - TOP_H - BOT_H; // 1220
  const MAP_W = 1480;
  const NOTES_X = MAP_W;
  const NOTES_W = W - MAP_W; // 920px

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Unable to initialize 2D canvas compositor');

  const {
    grid,
    densityGrid,
    telemetry,
    baselinePeakBeforeFix,
    incomingRatePerMin,
    rerouteActive,
    crushExposureSec = 0,
    rsetSec = null,
    asetTargetSec = 90,
    blockedExitTested = false,
    blockedExitPeakDuringTest = 0,
    failedExitId = null,
    blockedExitMask = null,
    eventLog = [],
  } = input;

  const depthMeters = Math.round((grid.widthMeters * grid.rows) / Math.max(1, grid.cols));
  const baselinePeak =
    baselinePeakBeforeFix !== null
      ? Math.max(baselinePeakBeforeFix, telemetry.peakDensity)
      : telemetry.peakDensity;
  const optimizedPeak = telemetry.peakDensity;
  const pctDrop =
    rerouteActive && baselinePeak > 0.2
      ? Math.max(0, Math.round(((baselinePeak - optimizedPeak) / baselinePeak) * 100))
      : 0;

  const beforeLos = resolveFruinGrade(baselinePeak).grade;
  const afterLos = resolveFruinGrade(optimizedPeak).grade;
  const throat = analyzeStructuralThroat(grid);
  const blockedAuditStatus = !blockedExitTested
    ? 'NOT RUN'
    : blockedExitPeakDuringTest < 5.0
    ? 'PASS'
    : 'FAIL';

  // 1. Warm Architectural Drafting Paper Canvas
  ctx.fillStyle = P.bgStage;
  ctx.fillRect(0, 0, W, H);

  // --- HEADER BAND ---
  ctx.fillStyle = P.bgPanelSolid;
  ctx.fillRect(0, 0, W, TOP_H);
  ctx.strokeStyle = P.borderHex;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, TOP_H);
  ctx.lineTo(W, TOP_H);
  ctx.stroke();

  ctx.fillStyle = '#E85D2A';
  ctx.font = '700 22px ui-monospace, SFMono-Regular, monospace';
  ctx.fillText('CROWDFLOW ENGINE · VENUE SAFETY AUDIT', 56, 48);

  ctx.fillStyle = P.textPrimary;
  ctx.font = '700 42px Inter, system-ui, sans-serif';
  ctx.fillText(grid.name.toUpperCase(), 56, 98);

  const nowStr = new Date().toISOString().replace('T', ' ').slice(0, 19) + ' UTC';
  ctx.fillStyle = P.textMuted;
  ctx.font = '500 21px ui-monospace, SFMono-Regular, monospace';
  ctx.fillText(
    `${grid.widthMeters.toFixed(0)}m × ${depthMeters}m (${grid.cols}×${grid.rows})   |   ${telemetry.activePeople} ACTIVE / ${incomingRatePerMin} PPL/MIN   |   ${nowStr}`,
    56,
    138
  );

  // Calibration & Status Stamp (Top Right)
  const calStamp = 'FZ Jülich 525,085 States · Neural SFM ONNX WASM';
  ctx.font = '600 20px ui-monospace, SFMono-Regular, monospace';
  const calW = ctx.measureText(calStamp).width + 36;
  const calX = W - 56 - calW;
  ctx.fillStyle = P.bgStage;
  ctx.strokeStyle = P.borderHex;
  ctx.lineWidth = 2;
  ctx.fillRect(calX, 32, calW, 44);
  ctx.strokeRect(calX, 32, calW, 44);
  ctx.fillStyle = P.textPrimary;
  ctx.fillText(calStamp, calX + 18, 61);

  const verdictText = rerouteActive
    ? `AUDIT RESULT: ${baselinePeak.toFixed(1)} → ${optimizedPeak.toFixed(1)} ppl/m² (-${pctDrop}% PRESSURE · LOS ${beforeLos} → LOS ${afterLos})`
    : `BASELINE SNAPSHOT: ${optimizedPeak.toFixed(1)} ppl/m² · FRUIN LOS ${afterLos}`;
  ctx.font = '700 21px ui-monospace, SFMono-Regular, monospace';
  const pillW = ctx.measureText(verdictText).width + 36;
  const pillX = W - 56 - pillW;
  const pillColor =
    optimizedPeak <= 2.5 ? P.thermalSafe : optimizedPeak < 5.0 ? P.thermalWarn : '#E85D2A';
  ctx.fillStyle = `${pillColor}18`;
  ctx.strokeStyle = pillColor;
  ctx.lineWidth = 2;
  ctx.fillRect(pillX, 92, pillW, 50);
  ctx.strokeRect(pillX, 92, pillW, 50);
  ctx.fillStyle = pillColor;
  ctx.fillText(verdictText, pillX + 18, 124);

  // --- LEFT 62%: ANNOTATED ARCHITECTURAL CAD FLOORPLAN PROOF ---
  const mapPad = 56;
  const drawAreaW = MAP_W - mapPad * 2;
  const drawAreaH = BODY_H - mapPad * 2 - 20;
  const cellPx = Math.min(drawAreaW / grid.cols, drawAreaH / grid.rows);
  const mapWpx = cellPx * grid.cols;
  const mapHpx = cellPx * grid.rows;
  const originX = (MAP_W - mapWpx) / 2;
  const originY = TOP_H + (BODY_H - mapHpx - 20) / 2;

  ctx.fillStyle = P.floorSurface;
  ctx.fillRect(originX, originY, mapWpx, mapHpx);

  ctx.strokeStyle = P.gridMinor;
  ctx.lineWidth = 0.7;
  for (let x = 0; x <= grid.cols; x += 2) {
    ctx.beginPath();
    ctx.moveTo(originX + x * cellPx, originY);
    ctx.lineTo(originX + x * cellPx, originY + mapHpx);
    ctx.stroke();
  }
  for (let z = 0; z <= grid.rows; z += 2) {
    ctx.beginPath();
    ctx.moveTo(originX, originY + z * cellPx);
    ctx.lineTo(originX + mapWpx, originY + z * cellPx);
    ctx.stroke();
  }

  for (let z = 0; z < grid.rows; z++) {
    for (let x = 0; x < grid.cols; x++) {
      const idx = z * grid.cols + x;
      const cell = grid.cells[idx];
      const px = originX + x * cellPx;
      const py = originY + z * cellPx;

      if (cell === CellType.WALL) {
        ctx.fillStyle = '#2A2825';
        ctx.fillRect(px, py, cellPx, cellPx);
      } else if (cell === CellType.BARRICADE) {
        ctx.fillStyle = P.thermalWarn;
        ctx.fillRect(px + 1, py + 1, cellPx - 2, cellPx - 2);
      } else if (cell === CellType.HAZARD) {
        ctx.fillStyle = '#E85D2A';
        ctx.fillRect(px + 1, py + 1, cellPx - 2, cellPx - 2);
      } else if (cell === CellType.SPAWN) {
        ctx.fillStyle = `${P.thermalWarn}55`;
        ctx.fillRect(px, py, cellPx, cellPx);
      } else if (cell === CellType.EXIT) {
        ctx.fillStyle = blockedExitMask?.[idx] ? '#E85D2A' : `${P.thermalSafe}66`;
        ctx.fillRect(px, py, cellPx, cellPx);
      } else {
        const d = densityGrid ? densityGrid[idx] : 0;
        if (d > 5.0) {
          ctx.fillStyle = 'rgba(232, 93, 42, 0.42)';
          ctx.fillRect(px, py, cellPx, cellPx);
        } else if (d >= 2.5) {
          ctx.fillStyle = `${P.thermalWarn}44`;
          ctx.fillRect(px, py, cellPx, cellPx);
        } else if (d >= 0.8) {
          ctx.fillStyle = `${P.thermalSafe}28`;
          ctx.fillRect(px, py, cellPx, cellPx);
        }
      }
    }
  }

  ctx.strokeStyle = P.textPrimary;
  ctx.lineWidth = 2.5;
  ctx.strokeRect(originX, originY, mapWpx, mapHpx);

  // Hotspot Callout Isobars
  if (telemetry.hotspot) {
    const hpx = originX + telemetry.hotspot.x * cellPx;
    const hpy = originY + telemetry.hotspot.z * cellPx;
    ctx.strokeStyle = optimizedPeak > 5.0 ? '#E85D2A' : P.thermalWarn;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(hpx, hpy, cellPx * 2.8, 0, Math.PI * 2);
    ctx.stroke();
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(hpx, hpy, cellPx * 4.2, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Structural Min Throat CAD line
  if (throat) {
    ctx.save();
    ctx.strokeStyle = '#E85D2A';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(originX + throat.x0 * cellPx, originY + throat.z0 * cellPx);
    ctx.lineTo(originX + throat.x1 * cellPx, originY + throat.z1 * cellPx);
    ctx.stroke();
    ctx.restore();
  }

  // Intervention Markers
  const counters = { b: 0, g: 0, m: 0 };
  const mappedNotes: string[] = [];

  for (const d of telemetry.directives) {
    const mx = originX + d.gridX * cellPx;
    const my = originY + d.gridZ * cellPx;
    if (d.type === 'LANE_DIVIDER') continue;
    const badge = markerCodeForDirective(d, counters);
    if (!badge) continue;

    if (d.type === 'SPLITTER' || d.type === 'CORNER_BAFFLE') {
      mappedNotes.push(`[${badge.code}] Splitter Barricade: Steel V-wedge breaking bottleneck arch.`);
    } else if (d.type === 'BYPASS_GANTRY') {
      mappedNotes.push(`[${badge.code}] Bypass Portal: Overhead gantry diverting peak flow to bypass lane.`);
    } else if (d.type === 'ENTRY_METERING') {
      mappedNotes.push(`[${badge.code}] Entry Metering: Staggered pulse gate metering inflow waves.`);
    }

    ctx.fillStyle = P.bgPanelSolid;
    ctx.beginPath();
    ctx.arc(mx, my, 18, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = badge.color;
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.fillStyle = badge.color;
    ctx.font = '700 17px ui-monospace, SFMono-Regular, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(badge.code, mx, my + 1);
  }
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';

  const scaleMeters = grid.widthMeters >= 80 ? 20 : 10;
  const scalePx = (scaleMeters / Math.max(1, grid.widthMeters)) * mapWpx;
  const sbX = originX;
  const sbY = originY + mapHpx + 30;
  ctx.strokeStyle = P.textPrimary;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(sbX, sbY - 8);
  ctx.lineTo(sbX, sbY);
  ctx.lineTo(sbX + scalePx, sbY);
  ctx.lineTo(sbX + scalePx, sbY - 8);
  ctx.stroke();
  ctx.fillStyle = P.textPrimary;
  ctx.font = '700 18px ui-monospace, SFMono-Regular, monospace';
  ctx.fillText(`SCALE: ${scaleMeters}m`, sbX + scalePx + 14, sbY + 2);

  if (failedExitId !== null) {
    ctx.fillStyle = '#E85D2A';
    ctx.fillText(`EXIT-${String(failedExitId).padStart(2, '0')} SEALED DURING AUDIT`, originX + 260, sbY + 2);
  }

  // --- RIGHT 38%: EXECUTIVE DELTA TABLE + OPERATIONAL EVENT TIMELINE ---
  ctx.fillStyle = P.bgPanelSolid;
  ctx.fillRect(NOTES_X, TOP_H, NOTES_W, BODY_H);
  ctx.strokeStyle = P.borderHex;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(NOTES_X, TOP_H);
  ctx.lineTo(NOTES_X, TOP_H + BODY_H);
  ctx.stroke();

  const notePadX = NOTES_X + 42;
  const panelInnerW = NOTES_W - 84;
  let curY = TOP_H + 56;

  // Section A: Executive Delta Table
  ctx.fillStyle = P.textPrimary;
  ctx.font = '700 26px Inter, system-ui, sans-serif';
  ctx.fillText('EXECUTIVE DELTA AUDIT (BEFORE → AFTER)', notePadX, curY);
  curY += 26;

  const evacLabel =
    rsetSec !== null
      ? `RSET ${Math.round(rsetSec)}s / ASET ${asetTargetSec}s (${rsetSec <= asetTargetSec ? 'PASS' : 'FAIL'})`
      : telemetry.simulationMode === 'ZONE_EXIT_ONLY'
      ? `IN PROGRESS · ASET ${asetTargetSec}s`
      : 'CONTINUOUS INFLOW MODE';

  const auditRows: Array<[string, string, string]> = [
    [
      'PEAK DENSITY',
      `${baselinePeak.toFixed(2)} → ${optimizedPeak.toFixed(2)} ppl/m² (-${pctDrop}%)`,
      optimizedPeak < 5.0 ? P.thermalSafe : '#E85D2A',
    ],
    [
      'WORST FRUIN LOS GRADE',
      `LOS ${beforeLos} → LOS ${afterLos}`,
      afterLos === 'F' ? '#E85D2A' : P.thermalSafe,
    ],
    [
      'CRUSH EXPOSURE (>=5.0)',
      `${crushExposureSec.toFixed(1)}s cumulative`,
      crushExposureSec > 0 ? '#E85D2A' : P.thermalSafe,
    ],
    [
      'EVACUATION MARGIN',
      evacLabel,
      rsetSec !== null && rsetSec > asetTargetSec ? '#E85D2A' : P.textPrimary,
    ],
    [
      'MIN THROAT & EXIT AUDIT',
      `${throat ? `${throat.minThroatMeters.toFixed(1)}m (~${throat.estCapPplMin}/m)` : 'N/A'} · EXIT STRESS: ${blockedAuditStatus}`,
      blockedAuditStatus === 'FAIL' ? '#E85D2A' : P.textPrimary,
    ],
  ];

  for (const [k, v, col] of auditRows) {
    ctx.fillStyle = P.bgStage;
    ctx.strokeStyle = P.borderHex;
    ctx.lineWidth = 1.5;
    ctx.fillRect(notePadX, curY, panelInnerW, 56);
    ctx.strokeRect(notePadX, curY, panelInnerW, 56);
    ctx.fillStyle = P.textMuted;
    ctx.font = '600 17px ui-monospace, SFMono-Regular, monospace';
    ctx.fillText(k, notePadX + 16, curY + 34);
    ctx.fillStyle = col;
    ctx.font = '700 18px ui-monospace, SFMono-Regular, monospace';
    ctx.textAlign = 'right';
    ctx.fillText(v, notePadX + panelInnerW - 16, curY + 34);
    ctx.textAlign = 'left';
    curY += 66;
  }

  // Section B: Operational Event Timeline
  curY += 22;
  ctx.fillStyle = P.textPrimary;
  ctx.font = '700 24px Inter, system-ui, sans-serif';
  ctx.fillText('OPERATIONAL EVENT TIMELINE', notePadX, curY);
  curY += 22;

  const timelineEvents = eventLog.slice(-6);
  if (timelineEvents.length === 0) {
    timelineEvents.push({
      id: 'default',
      simTime: telemetry.elapsedSec,
      message: 'BASELINE TELEMETRY RECORDED',
      level: 'info',
    });
  }
  for (const evt of timelineEvents) {
    ctx.fillStyle = P.bgStage;
    ctx.strokeStyle = P.borderHex;
    ctx.lineWidth = 1;
    ctx.fillRect(notePadX, curY, panelInnerW, 44);
    ctx.strokeRect(notePadX, curY, panelInnerW, 44);

    ctx.fillStyle = evt.level === 'critical' ? '#E85D2A' : evt.level === 'warning' ? P.thermalWarn : P.thermalSafe;
    ctx.beginPath();
    ctx.arc(notePadX + 18, curY + 22, 5, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = P.textMuted;
    ctx.font = '600 17px ui-monospace, SFMono-Regular, monospace';
    ctx.fillText(`[${formatAuditTime(evt.simTime)}]`, notePadX + 34, curY + 28);

    ctx.fillStyle = P.textPrimary;
    ctx.font = '600 17px ui-monospace, SFMono-Regular, monospace';
    ctx.fillText(evt.message.slice(0, 52), notePadX + 132, curY + 28);
    curY += 52;
  }

  // Section C: Deployment Brief Summary Notes
  const finalNotes =
    mappedNotes.length > 0
      ? [...mappedNotes, ...telemetry.dispatchOrders.slice(0, 2)]
      : telemetry.dispatchOrders.length > 0
      ? telemetry.dispatchOrders
      : ['Monitor bottleneck pressure against 5.0 ppl/m² Fruin LOS F limit.'];

  if (curY + 90 < TOP_H + BODY_H) {
    curY += 18;
    ctx.fillStyle = P.textPrimary;
    ctx.font = '700 22px Inter, system-ui, sans-serif';
    ctx.fillText('MARSHAL DEPLOYMENT ACTIONS', notePadX, curY);
    curY += 18;
    for (let i = 0; i < Math.min(3, finalNotes.length); i++) {
      ctx.font = '500 18px Inter, system-ui, sans-serif';
      const lines = wrapTextLines(ctx, finalNotes[i], panelInnerW - 60);
      const boxH = Math.max(54, lines.length * 24 + 24);
      if (curY + boxH > TOP_H + BODY_H - 12) break;
      ctx.fillStyle = P.bgStage;
      ctx.strokeStyle = P.borderHex;
      ctx.fillRect(notePadX, curY, panelInnerW, boxH);
      ctx.strokeRect(notePadX, curY, panelInnerW, boxH);
      ctx.fillStyle = P.thermalSafe;
      ctx.font = '700 17px ui-monospace, SFMono-Regular, monospace';
      ctx.fillText(String(i + 1).padStart(2, '0'), notePadX + 14, curY + 30);
      ctx.fillStyle = P.textPrimary;
      ctx.font = '500 17px Inter, system-ui, sans-serif';
      lines.forEach((ln, lIdx) => ctx.fillText(ln, notePadX + 48, curY + 30 + lIdx * 22));
      curY += boxH + 10;
    }
  }

  // --- FOOTER KPI STRIP ---
  const botY = H - BOT_H;
  ctx.fillStyle = P.bgPanelSolid;
  ctx.fillRect(0, botY, W, BOT_H);
  ctx.strokeStyle = P.borderHex;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, botY);
  ctx.lineTo(W, botY);
  ctx.stroke();

  const kpis = [
    {
      label: 'PEAK DENSITY (BEFORE → AFTER)',
      value: `${baselinePeak.toFixed(2)} → ${optimizedPeak.toFixed(2)} ppl/m²`,
      color: optimizedPeak <= 2.5 ? P.thermalSafe : optimizedPeak < 5.0 ? P.thermalWarn : '#E85D2A',
    },
    {
      label: 'FRUIN LOS / CRUSH RISK',
      value: `LOS ${beforeLos} → LOS ${afterLos} (${telemetry.crushRiskPct}%)`,
      color: telemetry.crushRiskPct < 35 ? P.thermalSafe : telemetry.crushRiskPct < 65 ? P.thermalWarn : '#E85D2A',
    },
    {
      label: 'STRUCTURAL MIN THROAT',
      value: throat ? `${throat.minThroatMeters.toFixed(1)}m (~${throat.estCapPplMin} ppl/m)` : 'OPEN PLAN',
      color: P.textPrimary,
    },
    {
      label: 'ADAPTIVE PROTOCOL & AUDIT',
      value: `${rerouteActive && telemetry.activeTier > 0 ? `TIER ${telemetry.activeTier}` : 'BASELINE'} · EXIT: ${blockedAuditStatus}`,
      color: rerouteActive ? P.thermalSafe : P.textMuted,
    },
  ];

  const kpiBottom = H - DISCLAIMER_H;
  const colW = W / kpis.length;
  kpis.forEach((k, idx) => {
    const kx = idx * colW;
    if (idx > 0) {
      ctx.strokeStyle = P.borderHex;
      ctx.beginPath();
      ctx.moveTo(kx, botY + 20);
      ctx.lineTo(kx, kpiBottom - 18);
      ctx.stroke();
    }
    ctx.fillStyle = P.textMuted;
    ctx.font = '600 18px ui-monospace, SFMono-Regular, monospace';
    ctx.fillText(k.label, kx + 44, botY + 54);
    ctx.fillStyle = k.color;
    ctx.font = '700 30px ui-monospace, SFMono-Regular, monospace';
    ctx.fillText(k.value, kx + 44, botY + 108);
  });

  // --- LEGAL ATTRIBUTION & ENGINEERING DISCLAIMER FOOTER BAR ---
  const discY = H - DISCLAIMER_H;
  ctx.fillStyle = P.bgRecessedSolid;
  ctx.fillRect(0, discY, W, DISCLAIMER_H);
  ctx.strokeStyle = P.borderHex;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, discY);
  ctx.lineTo(W, discY);
  ctx.stroke();

  ctx.fillStyle = P.textMuted;
  ctx.font = '500 14px ui-monospace, SFMono-Regular, monospace';
  const seedTag = `SEED #${grid.id.toUpperCase()}`;
  ctx.fillText(
    `${seedTag} · ${FZ_JUELICH_ATTRIBUTION.shortText} · ${ENGINEERING_DISCLAIMER}`.slice(0, 235),
    44,
    discY + 27
  );

  const dataUrl = canvas.toDataURL('image/png');
  const b64 = dataUrl.split(',')[1] || '';
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  const blob = new Blob([bytes], { type: 'image/png' });

  const safeSlug = grid.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'venue';
  return {
    blob,
    dataUrl,
    fileName: `${safeSlug}-venue-safety-audit.png`,
    marshalNotes: finalNotes,
  };
}

export function triggerBlobDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
