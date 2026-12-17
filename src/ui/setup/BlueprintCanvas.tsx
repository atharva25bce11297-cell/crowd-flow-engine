import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useSimStore } from '../../store/useSimStore';
import { THEME_TOKENS } from '../../theme/warmConcrete';
import { CellType, VenueGrid } from '../../types';
import { formatLength, formatLengthCompact, lengthUnitLabel, toDisplayLength } from '../../utils/units';
import { LiveThroatReport } from './LiveThroatAnalyzer';
import { DrawTool, SetupValidationState } from './types';

interface BlueprintCanvasProps {
  grid: VenueGrid;
  crowdMask: Uint8Array;
  sourceImg: HTMLImageElement | null;
  activeTool: DrawTool;
  brushSize: 1 | 2;
  validation: SetupValidationState;
  liveAnalysis?: LiveThroatReport;
  showWalkableOverlay?: boolean;
  onToggleWalkableOverlay?: () => void;
  focusIssue?: { gx: number; gz: number; label: string; nonce: number } | null;
  demandValid?: boolean;
  onFixPreflightIssue?: (kind: 'ENCLOSURE' | 'REACHABILITY' | 'SCALE' | 'DEMAND') => void;
  onSelectTool: (tool: DrawTool) => void;
  onBeginStroke: () => void;
  onPaintCells: (
    cells: Array<{ gx: number; gz: number }>,
    toolOverride?: DrawTool
  ) => void;
  onEndStroke: () => void;
  onDropFile: (file: File) => void;
}

/**
 * High-performance HTML5 Canvas CAD drafting mat with square 1:1 cells,
 * 5m coordinate grid, meter rulers, Barricade/Turnstile/Measure tools,
 * Select inspection, and interactive clickable PreflightStrip.
 */
export function BlueprintCanvas({
  grid,
  crowdMask,
  sourceImg,
  activeTool,
  brushSize,
  validation,
  liveAnalysis,
  showWalkableOverlay = true,
  onToggleWalkableOverlay,
  focusIssue,
  demandValid = true,
  onFixPreflightIssue,
  onSelectTool,
  onBeginStroke,
  onPaintCells,
  onEndStroke,
  onDropFile,
}: BlueprintCanvasProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const uiTheme = useSimStore((s) => s.uiTheme);
  const unitSystem = useSimStore((s) => s.unitSystem);
  const palette = THEME_TOKENS[uiTheme];
  const [boxSize, setBoxSize] = useState<{ w: number; h: number }>({ w: 680, h: 420 });
  const [hoverCell, setHoverCell] = useState<{ gx: number; gz: number } | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [measureLine, setMeasureLine] = useState<{
    a: { gx: number; gz: number };
    b: { gx: number; gz: number };
  } | null>(null);
  const [selectedCellInfo, setSelectedCellInfo] = useState<{
    gx: number;
    gz: number;
    label: string;
  } | null>(null);

  const paintingRef = useRef(false);
  const rightEraseRef = useRef(false);
  const anchorRef = useRef<{ gx: number; gz: number } | null>(null);
  const axisLockRef = useRef<'h' | 'v' | null>(null);

  // Measure available canvas container once & on resize (preserves locked 100vh budget)
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const measure = () => {
      const r = el.getBoundingClientRect();
      // Reserve space for top ruler (22px) + left ruler (38px) + bottom padding
      const availW = Math.max(240, Math.floor(r.width - 52));
      const availH = Math.max(180, Math.floor(r.height - 34));
      setBoxSize({ w: availW, h: availH });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Compute pixel dimensions preserving exact 1:1 square grid cells
  const { pixelW, pixelH, cellPx } = useMemo(() => {
    const cp = Math.max(4, Math.floor(Math.min(boxSize.w / grid.cols, boxSize.h / grid.rows)));
    return {
      cellPx: cp,
      pixelW: cp * grid.cols,
      pixelH: cp * grid.rows,
    };
  }, [boxSize.w, boxSize.h, grid.cols, grid.rows]);

  // Cached 45deg CAD cross-hatch tile canvas (6px spacing, 12% opacity)
  const hatchTile = useMemo(() => {
    const c = document.createElement('canvas');
    c.width = 6;
    c.height = 6;
    const hctx = c.getContext('2d');
    if (hctx) {
      hctx.strokeStyle =
        uiTheme === 'print' ? 'rgba(28, 27, 24, 0.12)' : 'rgba(255, 255, 255, 0.12)';
      hctx.lineWidth = 1;
      hctx.beginPath();
      hctx.moveTo(-1, 7);
      hctx.lineTo(7, -1);
      hctx.moveTo(-1, 1);
      hctx.lineTo(1, -1);
      hctx.moveTo(5, 7);
      hctx.lineTo(7, 5);
      hctx.stroke();
    }
    return c;
  }, [uiTheme]);

  // Draw strictly on state/pointer mutations (zero idle RAF loop)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    canvas.width = pixelW;
    canvas.height = pixelH;

    // 1. Warm architectural grid floor
    ctx.fillStyle = palette.floorSurface;
    ctx.fillRect(0, 0, pixelW, pixelH);

    // 25% Ghost Blueprint Underlay while SensitivityRibbon calibration is open (aligned with auto-crop)
    if (sourceImg) {
      ctx.save();
      ctx.globalAlpha = 0.25;
      const cf = grid.sourceCropFrac;
      if (cf) {
        const iw = sourceImg.naturalWidth || sourceImg.width;
        const ih = sourceImg.naturalHeight || sourceImg.height;
        ctx.drawImage(
          sourceImg,
          cf.x * iw,
          cf.y * ih,
          cf.w * iw,
          cf.h * ih,
          0,
          0,
          pixelW,
          pixelH
        );
      } else {
        ctx.drawImage(sourceImg, 0, 0, pixelW, pixelH);
      }
      ctx.restore();
    }

    // 2. Subtle minor (1m-cell) when zoomed in cleanly + major 5m coordinate grid lines
    const cellMeters = grid.widthMeters / Math.max(1, grid.cols);
    const fiveMeterStep = Math.max(1, 5 / Math.max(0.1, cellMeters));
    if (cellPx >= 6) {
      ctx.lineWidth = 1;
      ctx.strokeStyle = palette.gridMinor;
      for (let x = 0; x <= grid.cols; x++) {
        const px = x * cellPx + 0.5;
        ctx.beginPath();
        ctx.moveTo(px, 0);
        ctx.lineTo(px, pixelH);
        ctx.stroke();
      }
      for (let z = 0; z <= grid.rows; z++) {
        const pz = z * cellPx + 0.5;
        ctx.beginPath();
        ctx.moveTo(0, pz);
        ctx.lineTo(pixelW, pz);
        ctx.stroke();
      }
    }

    ctx.lineWidth = 1;
    ctx.strokeStyle = palette.gridMajor;
    for (let xM = 0; xM <= grid.cols + 0.01; xM += fiveMeterStep) {
      const px = Math.round(xM * cellPx) + 0.5;
      ctx.beginPath();
      ctx.moveTo(px, 0);
      ctx.lineTo(px, pixelH);
      ctx.stroke();
    }
    for (let zM = 0; zM <= grid.rows + 0.01; zM += fiveMeterStep) {
      const pz = Math.round(zM * cellPx) + 0.5;
      ctx.beginPath();
      ctx.moveTo(0, pz);
      ctx.lineTo(pixelW, pz);
      ctx.stroke();
    }

    // 3. Draw seamless architectural cells (Exterior Void, Threshold Bands, Crowd Masks)
    const wallFillColor = uiTheme === 'print' ? '#D6D1C7' : '#2A2825';
    const wallEdgeColor = uiTheme === 'print' ? '#44403C' : '#8E877B';
    const hatchPattern = ctx.createPattern(hatchTile, 'repeat');

    for (let z = 0; z < grid.rows; z++) {
      for (let x = 0; x < grid.cols; x++) {
        const idx = z * grid.cols + x;
        const c = grid.cells[idx];
        const px = x * cellPx;
        const py = z * cellPx;

        if (c === CellType.WALL) {
          // Seamless concrete fill (no inner cell gaps) + 45deg CAD hatch overlay
          ctx.fillStyle = wallFillColor;
          ctx.fillRect(px, py, cellPx, cellPx);
          if (hatchPattern) {
            ctx.fillStyle = hatchPattern;
            ctx.fillRect(px, py, cellPx, cellPx);
          }
        } else if (grid.exteriorMask?.[idx] === 1 && c === CellType.FLOOR) {
          ctx.fillStyle = uiTheme === 'print' ? 'rgba(24, 23, 20, 0.14)' : 'rgba(12, 11, 9, 0.55)';
          ctx.fillRect(px, py, cellPx, cellPx);
        } else if (c === CellType.SPAWN || c === CellType.EXIT) {
          // Architectural threshold band + subtle directional arrow pointing into corridor
          const isEntry = c === CellType.SPAWN;
          const colHex = isEntry ? palette.thermalWarn : palette.thermalSafe;
          ctx.fillStyle = `${colHex}33`;
          ctx.fillRect(px, py, cellPx, cellPx);
          ctx.fillStyle = colHex;
          ctx.fillRect(px, py, cellPx, Math.max(2, cellPx * 0.18));

          // Compute inward flow direction away from adjacent wall if cell is >= 7px
          if (cellPx >= 7) {
            let dx = 0;
            let dz = 0;
            if (x > 0 && grid.cells[idx - 1] === CellType.WALL) dx += 1;
            if (x + 1 < grid.cols && grid.cells[idx + 1] === CellType.WALL) dx -= 1;
            if (z > 0 && grid.cells[idx - grid.cols] === CellType.WALL) dz += 1;
            if (z + 1 < grid.rows && grid.cells[idx + grid.cols] === CellType.WALL) dz -= 1;
            if (dx === 0 && dz === 0) dx = isEntry ? 1 : 1;
            if (!isEntry) {
              // Exit arrow points outward toward wall boundary
              dx = -dx;
              dz = -dz;
            }
            const ang = Math.atan2(dz, dx);
            ctx.save();
            ctx.translate(px + cellPx * 0.5, py + cellPx * 0.55);
            ctx.rotate(ang);
            ctx.strokeStyle = colHex;
            ctx.lineWidth = 1.25;
            const r = cellPx * 0.24;
            ctx.beginPath();
            ctx.moveTo(-r, -r * 0.7);
            ctx.lineTo(r * 0.7, 0);
            ctx.lineTo(-r, r * 0.7);
            ctx.stroke();
            ctx.restore();
          }
        } else if (c === CellType.BARRICADE) {
          ctx.fillStyle = '#D99B26';
          ctx.fillRect(px + 1, py + cellPx * 0.25, Math.max(2, cellPx - 2), Math.max(2, cellPx * 0.5));
          ctx.strokeStyle = '#18181B';
          ctx.lineWidth = 1;
          ctx.strokeRect(px + 1, py + cellPx * 0.25, Math.max(2, cellPx - 2), Math.max(2, cellPx * 0.5));
        } else if (c === CellType.TURNSTILE) {
          ctx.fillStyle = 'rgba(13, 148, 136, 0.22)';
          ctx.fillRect(px, py, cellPx, cellPx);
          ctx.strokeStyle = '#0D9488';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(px + 2, py + cellPx * 0.35);
          ctx.lineTo(px + cellPx - 2, py + cellPx * 0.35);
          ctx.moveTo(px + 2, py + cellPx * 0.65);
          ctx.lineTo(px + cellPx - 2, py + cellPx * 0.65);
          ctx.stroke();
        } else if (crowdMask[idx] === 1) {
          ctx.fillStyle = `${palette.thermalCrush}55`;
          ctx.fillRect(px, py, cellPx, cellPx);
          ctx.strokeStyle = palette.thermalCrush;
          ctx.lineWidth = 0.75;
          ctx.strokeRect(px + 0.5, py + 0.5, Math.max(1, cellPx - 1), Math.max(1, cellPx - 1));
        }
      }
    }

    // 3B. Stroke ONLY exposed outer boundary edges of merged walls (1.5px crisp CAD contour)
    ctx.strokeStyle = wallEdgeColor;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (let z = 0; z < grid.rows; z++) {
      for (let x = 0; x < grid.cols; x++) {
        const idx = z * grid.cols + x;
        if (grid.cells[idx] !== CellType.WALL) continue;
        const px = x * cellPx;
        const py = z * cellPx;
        if (z === 0 || grid.cells[idx - grid.cols] !== CellType.WALL) {
          ctx.moveTo(px, py + 0.5);
          ctx.lineTo(px + cellPx, py + 0.5);
        }
        if (z === grid.rows - 1 || grid.cells[idx + grid.cols] !== CellType.WALL) {
          ctx.moveTo(px, py + cellPx - 0.5);
          ctx.lineTo(px + cellPx, py + cellPx - 0.5);
        }
        if (x === 0 || grid.cells[idx - 1] !== CellType.WALL) {
          ctx.moveTo(px + 0.5, py);
          ctx.lineTo(px + 0.5, py + cellPx);
        }
        if (x === grid.cols - 1 || grid.cells[idx + 1] !== CellType.WALL) {
          ctx.moveTo(px + cellPx - 0.5, py);
          ctx.lineTo(px + cellPx - 0.5, py + cellPx);
        }
      }
    }
    ctx.stroke();

    // 3C. Automatic Structural Min Throat Width CAD Dimension Line
    if (validation.minThroat) {
      const mt = validation.minThroat;
      const dx0 = mt.x0 * cellPx;
      const dz0 = mt.z0 * cellPx;
      const dx1 = mt.x1 * cellPx;
      const dz1 = mt.z1 * cellPx;

      ctx.save();
      ctx.strokeStyle = '#E85D2A';
      ctx.lineWidth = 1.75;
      ctx.beginPath();
      ctx.moveTo(dx0, dz0);
      ctx.lineTo(dx1, dz1);
      // Perpendicular dimension end ticks
      if (mt.orientation === 'V') {
        ctx.moveTo(dx0 - 5, dz0);
        ctx.lineTo(dx0 + 5, dz0);
        ctx.moveTo(dx1 - 5, dz1);
        ctx.lineTo(dx1 + 5, dz1);
      } else {
        ctx.moveTo(dx0, dz0 - 5);
        ctx.lineTo(dx0, dz0 + 5);
        ctx.moveTo(dx1, dz1 - 5);
        ctx.lineTo(dx1, dz1 + 5);
      }
      ctx.stroke();

      const label =
        unitSystem === 'imperial'
          ? `|<-- ${formatLength(mt.minThroatMeters, unitSystem, 1)} -->|  MAX FLOW ~${mt.estCapPplMin} ppl/min${
              mt.minThroatMeters <= 5.5 ? ' · ⚠ BOTTLENECK' : ''
            }`
          : liveAnalysis?.calloutLabel ??
            `|<-- ${mt.minThroatMeters.toFixed(1)}m -->|  MAX FLOW ~${mt.estCapPplMin} ppl/min${
              mt.minThroatMeters <= 5.5 ? ' · ⚠ BOTTLENECK' : ''
            }`;
      ctx.font = '600 10.5px ui-monospace, SFMono-Regular, monospace';
      const tw = ctx.measureText(label).width + 12;
      const midX = (dx0 + dx1) * 0.5;
      const midY = (dz0 + dz1) * 0.5;
      const bx = Math.max(4, Math.min(pixelW - tw - 4, midX - tw * 0.5));
      const by = Math.max(4, Math.min(pixelH - 22, midY - 22));
      ctx.fillStyle = uiTheme === 'print' ? 'rgba(247, 245, 240, 0.96)' : 'rgba(22, 21, 19, 0.96)';
      ctx.fillRect(bx, by, tw, 18);
      ctx.strokeStyle = '#E85D2A';
      ctx.lineWidth = 1;
      ctx.strokeRect(bx, by, tw, 18);
      ctx.fillStyle = '#E85D2A';
      ctx.fillText(label, bx + 6, by + 12.5);
      ctx.restore();
    }

    // 3b. Toggleable Translucent Walkable Space Overlay + Perimeter Boundary
    if (showWalkableOverlay && liveAnalysis?.walkableMask) {
      const wm = liveAnalysis.walkableMask;
      ctx.save();
      ctx.fillStyle = 'rgba(56, 189, 248, 0.08)';
      for (let z = 0; z < grid.rows; z++) {
        for (let x = 0; x < grid.cols; x++) {
          const idx = z * grid.cols + x;
          if (wm[idx] === 1 && grid.cells[idx] === CellType.FLOOR) {
            ctx.fillRect(x * cellPx, z * cellPx, cellPx, cellPx);
          }
        }
      }
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.55)';
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      for (let z = 0; z < grid.rows; z++) {
        for (let x = 0; x < grid.cols; x++) {
          const idx = z * grid.cols + x;
          if (wm[idx] !== 1) continue;
          const x0 = x * cellPx;
          const y0 = z * cellPx;
          if (z === 0 || wm[idx - grid.cols] !== 1) {
            ctx.moveTo(x0, y0);
            ctx.lineTo(x0 + cellPx, y0);
          }
          if (z === grid.rows - 1 || wm[idx + grid.cols] !== 1) {
            ctx.moveTo(x0, y0 + cellPx);
            ctx.lineTo(x0 + cellPx, y0 + cellPx);
          }
          if (x === 0 || wm[idx - 1] !== 1) {
            ctx.moveTo(x0, y0);
            ctx.lineTo(x0, y0 + cellPx);
          }
          if (x === grid.cols - 1 || wm[idx + 1] !== 1) {
            ctx.moveTo(x0 + cellPx, y0);
            ctx.lineTo(x0 + cellPx, y0 + cellPx);
          }
        }
      }
      ctx.stroke();
      ctx.restore();
    }

    // 4. Precision Cursor Reticle (1x1 or 2x2) + Focus Issue Target + Measure Caliper
    if (focusIssue) {
      const fx = (focusIssue.gx + 0.5) * cellPx;
      const fy = (focusIssue.gz + 0.5) * cellPx;
      ctx.save();
      ctx.strokeStyle = '#E8452A';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(fx, fy, Math.max(12, cellPx * 2.2), 0, Math.PI * 2);
      ctx.stroke();
      ctx.font = '600 10px ui-monospace, monospace';
      const w = ctx.measureText(focusIssue.label).width + 10;
      const lx = Math.max(4, Math.min(pixelW - w - 4, fx - w / 2));
      const ly = Math.max(4, fy - cellPx * 3 - 18);
      ctx.fillStyle = '#E8452A';
      ctx.fillRect(lx, ly, w, 16);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(focusIssue.label, lx + 5, ly + 11.5);
      ctx.restore();
    }

    if (measureLine) {
      const x0 = (measureLine.a.gx + 0.5) * cellPx;
      const y0 = (measureLine.a.gz + 0.5) * cellPx;
      const x1 = (measureLine.b.gx + 0.5) * cellPx;
      const y1 = (measureLine.b.gz + 0.5) * cellPx;
      const distM = Math.hypot(
        (measureLine.b.gx - measureLine.a.gx) * cellMeters,
        (measureLine.b.gz - measureLine.a.gz) * cellMeters
      );
      ctx.save();
      ctx.strokeStyle = '#0D9488';
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      ctx.stroke();
      ctx.setLineDash([]);
      const lbl = formatLength(distM, unitSystem, 1);
      ctx.font = '600 10.5px ui-monospace, monospace';
      const bw = ctx.measureText(lbl).width + 10;
      const mx = Math.max(4, Math.min(pixelW - bw - 4, (x0 + x1) / 2 - bw / 2));
      const my = Math.max(4, Math.min(pixelH - 20, (y0 + y1) / 2 - 20));
      ctx.fillStyle = '#0D9488';
      ctx.fillRect(mx, my, bw, 16);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(lbl, mx + 5, my + 11.5);
      ctx.restore();
    }

    if (hoverCell) {
      const span = brushSize === 2 ? 2 : 1;
      const rx = Math.min(grid.cols - span, hoverCell.gx) * cellPx;
      const ry = Math.min(grid.rows - span, hoverCell.gz) * cellPx;
      const rw = span * cellPx;
      const color =
        activeTool === 'ENTRY'
          ? palette.thermalWarn
          : activeTool === 'EXIT' || activeTool === 'TURNSTILE'
          ? palette.thermalSafe
          : activeTool === 'CROWD'
          ? palette.thermalCrush
          : palette.textPrimary;
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.5;
      ctx.strokeRect(rx + 0.5, ry + 0.5, Math.max(1, rw - 1), Math.max(1, rw - 1));
    }
  }, [grid, crowdMask, sourceImg, pixelW, pixelH, cellPx, hoverCell, brushSize, activeTool, palette, uiTheme, unitSystem, hatchTile, validation.minThroat, liveAnalysis, showWalkableOverlay, focusIssue, measureLine]);

  const coordsFromPointer = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const rx = (e.clientX - rect.left) / Math.max(1, rect.width);
    const rz = (e.clientY - rect.top) / Math.max(1, rect.height);
    let gx = Math.max(0, Math.min(grid.cols - 1, Math.floor(rx * grid.cols)));
    let gz = Math.max(0, Math.min(grid.rows - 1, Math.floor(rz * grid.rows)));

    if (e.shiftKey && anchorRef.current && paintingRef.current) {
      const dx = Math.abs(gx - anchorRef.current.gx);
      const dz = Math.abs(gz - anchorRef.current.gz);
      if (!axisLockRef.current && (dx > 0 || dz > 0)) {
        axisLockRef.current = dx >= dz ? 'h' : 'v';
      }
      if (axisLockRef.current === 'h') gz = anchorRef.current.gz;
      else if (axisLockRef.current === 'v') gx = anchorRef.current.gx;
    } else if (!e.shiftKey) {
      axisLockRef.current = null;
    }

    return { gx, gz };
  };

  const expandBrush = (gx: number, gz: number) => {
    const out: Array<{ gx: number; gz: number }> = [];
    for (let dz = 0; dz < brushSize; dz++) {
      for (let dx = 0; dx < brushSize; dx++) {
        const nx = Math.min(grid.cols - 1, gx + dx);
        const nz = Math.min(grid.rows - 1, gz + dz);
        out.push({ gx: nx, gz: nz });
      }
    }
    return out;
  };

  const heightMeters = grid.widthMeters * (grid.rows / Math.max(1, grid.cols));
  const xTicks = [0, 0.25, 0.5, 0.75, 1];
  const zTicks = [0, 0.5, 1];

  const legendChips: Array<{
    tool: DrawTool;
    label: string;
    color: string;
    count?: number;
  }> = [
    { tool: 'WALL', label: 'Wall', color: palette.wallCap },
    { tool: 'ENTRY', label: 'Entry', color: palette.thermalWarn, count: validation.entryCount },
    { tool: 'EXIT', label: 'Exit', color: palette.thermalSafe, count: validation.exitCount },
    { tool: 'CROWD', label: 'Crowd', color: palette.thermalCrush, count: validation.crowdCellCount },
  ];

  return (
    <div className="flex-1 min-h-0 flex flex-col justify-between w-full">
      {/* Main Drafting Mat Container */}
      <div
        ref={containerRef}
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          const f = e.dataTransfer.files?.[0];
          if (f) onDropFile(f);
        }}
        className="flex-1 min-h-0 flex items-center justify-center relative select-none"
      >
        <div className="flex flex-col items-start">
          {/* Top Horizontal Metric Ruler */}
          <div
            className="relative h-5 mb-1 font-mono text-[10px] text-[#6B7280] tabular-nums ml-[38px]"
            style={{ width: pixelW }}
          >
            {xTicks.map((t) => {
              const meters = t * grid.widthMeters;
              const align =
                t === 0 ? 'left-0' : t === 1 ? 'right-0' : '-translate-x-1/2';
              return (
                <div
                  key={t}
                  className={`absolute bottom-0 flex flex-col items-center ${align}`}
                  style={t === 1 ? undefined : { left: `${t * 100}%` }}
                >
                  <span>{formatLengthCompact(meters, unitSystem, 0)}</span>
                  <span className="w-px h-1.5 bg-[#2D3545] mt-0.5" />
                </div>
              );
            })}
          </div>

          <div className="flex items-start">
            {/* Left Vertical Metric Ruler */}
            <div
              className="relative w-[34px] mr-1 font-mono text-[10px] text-[#6B7280] tabular-nums"
              style={{ height: pixelH }}
            >
              {zTicks.map((t) => {
                const meters = t * heightMeters;
                const posClass =
                  t === 0 ? 'top-0' : t === 1 ? 'bottom-0' : 'top-1/2 -translate-y-1/2';
                return (
                  <div
                    key={t}
                    className={`absolute right-0 flex items-center gap-1 ${posClass}`}
                  >
                    <span>{formatLengthCompact(meters, unitSystem, 0)}</span>
                    <span className="w-1.5 h-px bg-[#2D3545]" />
                  </div>
                );
              })}
            </div>

            {/* Interactive Canvas Frame */}
            <div className="relative border border-[var(--border-hairline)] bg-[var(--bg-stage)] shadow-inner">
              <canvas
                ref={canvasRef}
                onContextMenu={(e) => e.preventDefault()}
                onMouseDown={(e) => {
                  const pt = coordsFromPointer(e);
                  if (!pt) return;
                  if (activeTool === 'MEASURE') {
                    paintingRef.current = true;
                    setMeasureLine({ a: pt, b: pt });
                    return;
                  }
                  if (activeTool === 'SELECT' && e.button !== 2) {
                    const c = grid.cells[pt.gz * grid.cols + pt.gx];
                    const name =
                      c === CellType.WALL
                        ? 'Structural Wall'
                        : c === CellType.EXIT
                        ? 'Door / Exit'
                        : c === CellType.SPAWN
                        ? 'Entry Portal'
                        : c === CellType.BARRICADE
                        ? 'Barricade'
                        : c === CellType.TURNSTILE
                        ? 'Turnstile Gate'
                        : 'Walkable Floor';
                    setSelectedCellInfo({ gx: pt.gx, gz: pt.gz, label: name });
                    return;
                  }
                  setSelectedCellInfo(null);
                  paintingRef.current = true;
                  rightEraseRef.current = e.button === 2;
                  anchorRef.current = pt;
                  axisLockRef.current = null;
                  onBeginStroke();
                  onPaintCells(
                    expandBrush(pt.gx, pt.gz),
                    rightEraseRef.current ? 'ERASE' : undefined
                  );
                }}
                onMouseMove={(e) => {
                  const pt = coordsFromPointer(e);
                  setHoverCell(pt);
                  if (!pt || !paintingRef.current) return;
                  if (activeTool === 'MEASURE') {
                    setMeasureLine((prev) => (prev ? { a: prev.a, b: pt } : null));
                    return;
                  }
                  onPaintCells(
                    expandBrush(pt.gx, pt.gz),
                    rightEraseRef.current ? 'ERASE' : undefined
                  );
                }}
                onMouseUp={() => {
                  if (paintingRef.current && activeTool !== 'MEASURE') onEndStroke();
                  paintingRef.current = false;
                  rightEraseRef.current = false;
                  anchorRef.current = null;
                  axisLockRef.current = null;
                }}
                onMouseLeave={() => {
                  setHoverCell(null);
                  if (paintingRef.current) onEndStroke();
                  paintingRef.current = false;
                  rightEraseRef.current = false;
                  anchorRef.current = null;
                  axisLockRef.current = null;
                }}
                className="block cursor-crosshair"
                style={{ width: pixelW, height: pixelH }}
              />
            </div>
          </div>
        </div>

        {/* Crisp Dashed Drag-and-Drop Overlay */}
        {dragOver && (
          <div className="absolute inset-2 rounded-md border border-dashed border-[#F3F4F6] bg-[#0A0C10]/85 flex items-center justify-center pointer-events-none z-20">
            <span className="px-4 py-2 rounded bg-[#11141B] border border-[#2D3545] font-mono text-xs text-[#F3F4F6] tracking-wider uppercase">
              Drop 2D Blueprint to Parse
            </span>
          </div>
        )}
      </div>

      {/* Bottom Docked Telemetry, Pre-Flight Check & Walkable Overlay Toggle */}
      <div className="shrink-0 mt-2 px-3 py-1.5 rounded-md panel-concrete flex flex-wrap items-center justify-between gap-2 text-[10.5px] font-mono">
        <div className="flex items-center gap-3 overflow-x-auto">
          {legendChips.map((chip) => {
            const active = activeTool === chip.tool;
            return (
              <button
                key={chip.tool}
                type="button"
                onClick={() => onSelectTool(chip.tool)}
                className={`flex items-center gap-1.5 transition shrink-0 ${
                  active
                    ? 'text-[var(--text-primary)] font-semibold'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                <span
                  className="w-2.5 h-2.5 rounded-[2px] shrink-0"
                  style={{ backgroundColor: chip.color }}
                />
                <span>
                  {chip.label}
                  {chip.count !== undefined ? `: ${chip.count}` : ''}
                </span>
              </button>
            );
          })}

          {onToggleWalkableOverlay && (
            <button
              type="button"
              onClick={onToggleWalkableOverlay}
              aria-pressed={showWalkableOverlay}
              className={`px-2 py-0.5 rounded border text-[10px] transition shrink-0 ${
                showWalkableOverlay
                  ? 'border-[#38BDF8]/55 bg-[#38BDF8]/12 text-[#38BDF8] font-semibold'
                  : 'border-[var(--border-hairline)] well-concrete text-[var(--text-muted)]'
              }`}
              title="Toggle Walkable Space Mask Overlay"
            >
              Walkable Space
            </button>
          )}
        </div>

        {/* 4-Item Clickable Pre-Flight Status Strip (CF-03 §5.1) */}
        <div className="flex flex-wrap items-center gap-2 text-[10px] shrink-0">
          {selectedCellInfo && (
            <span className="px-2 py-0.5 rounded-[2px] well-concrete text-[var(--text-primary)]">
              ({selectedCellInfo.gx},{selectedCellInfo.gz}) {selectedCellInfo.label}
            </span>
          )}
          <button
            type="button"
            onClick={() => onFixPreflightIssue?.('ENCLOSURE')}
            className={`px-1.5 py-0.5 rounded-[2px] transition ${
              liveAnalysis?.perimeterEnclosed ?? true
                ? 'text-[var(--status-pass)] font-semibold'
                : 'bg-[var(--status-fail-bg)] text-[var(--status-fail)] font-semibold underline'
            }`}
            title="Inspect perimeter enclosure"
          >
            {liveAnalysis?.perimeterEnclosed ?? true ? '✓' : '⚠'} Enclosure
          </button>
          <button
            type="button"
            onClick={() => onFixPreflightIssue?.('REACHABILITY')}
            className={`px-1.5 py-0.5 rounded-[2px] transition ${
              liveAnalysis?.allExitsReachable ?? validation.exitCount > 0
                ? 'text-[var(--status-pass)] font-semibold'
                : 'bg-[var(--status-fail-bg)] text-[var(--status-fail)] font-semibold underline'
            }`}
            title="Inspect Entry/Exit reachability"
          >
            {liveAnalysis?.allExitsReachable ?? validation.exitCount > 0 ? '✓' : '⚠'} Exits ({validation.exitCount})
          </button>
          <button
            type="button"
            onClick={() => onFixPreflightIssue?.('SCALE')}
            className={`px-1.5 py-0.5 rounded-[2px] transition tabular-nums ${
              liveAnalysis?.scaleCalibrated ?? true
                ? 'text-[var(--text-secondary)]'
                : 'bg-[var(--status-fail-bg)] text-[var(--status-fail)] font-semibold underline'
            }`}
            title="Inspect scale calibration"
          >
            {liveAnalysis?.scaleCalibrated ?? true ? '✓' : '⚠'} Scale ({toDisplayLength(liveAnalysis?.cellWidthM ?? grid.widthMeters / Math.max(1, grid.cols), unitSystem).toFixed(1)}{lengthUnitLabel(unitSystem)}/cell)
          </button>
          <button
            type="button"
            onClick={() => onFixPreflightIssue?.('DEMAND')}
            className={`px-1.5 py-0.5 rounded-[2px] transition ${
              demandValid
                ? 'text-[var(--status-pass)] font-semibold'
                : 'bg-[var(--status-fail-bg)] text-[var(--status-fail)] font-semibold underline'
            }`}
            title="Inspect demand configuration"
          >
            {demandValid ? '✓' : '⚠'} Demand
          </button>
        </div>
      </div>
    </div>
  );
}
