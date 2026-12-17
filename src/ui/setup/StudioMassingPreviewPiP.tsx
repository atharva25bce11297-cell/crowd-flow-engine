import { Box, Maximize2, Minimize2, RotateCw } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { CellType, VenueGrid } from '../../types';

interface StudioMassingPreviewPiPProps {
  grid: VenueGrid;
  onLaunchTwin: () => void;
}

/**
 * Compact floating isometric 3D Massing Preview PiP in Blueprint Studio.
 * Renders a live HiDPI extruded 3D wall, portal, and barricade preview synced to the studio grid.
 */
export function StudioMassingPreviewPiP({ grid, onLaunchTwin }: StudioMassingPreviewPiPProps) {
  const [open, setOpen] = useState(true);
  const [expanded, setExpanded] = useState(false);
  const [yawDeg, setYawDeg] = useState(34);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const stats = useMemo(() => {
    let walls = 0;
    let barriers = 0;
    let portals = 0;
    for (let i = 0; i < grid.cells.length; i++) {
      const c = grid.cells[i] as CellType;
      if (c === CellType.WALL) walls++;
      else if (c === CellType.BARRICADE || c === CellType.TURNSTILE || c === CellType.HAZARD) barriers++;
      else if (c === CellType.SPAWN || c === CellType.EXIT) portals++;
    }
    return { walls, barriers, portals };
  }, [grid.cells]);

  useEffect(() => {
    if (!open || !canvasRef.current) return;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const cssW = expanded ? 380 : 260;
    const cssH = expanded ? 220 : 148;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const targetW = Math.round(cssW * dpr);
    const targetH = Math.round(cssH * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cssW, cssH);

    // Architectural daylight-slate studio backdrop
    ctx.fillStyle = '#15181E';
    ctx.fillRect(0, 0, cssW, cssH);

    const { cols, rows, cells } = grid;
    const rad = (yawDeg * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    const scale = Math.min(cssW, cssH) / (Math.max(cols, rows) * 1.46);
    const wallH = Math.max(4.5, scale * 2.5);
    const barrierH = Math.max(2.6, scale * 1.4);

    const project = (gx: number, gz: number, y: number) => {
      const cx = gx - cols / 2;
      const cz = gz - rows / 2;
      const rx = cx * cos - cz * sin;
      const rz = cx * sin + cz * cos;
      return {
        x: cssW / 2 + rx * scale,
        y: cssH * 0.56 + rz * scale * 0.54 - y,
        depth: rz,
      };
    };

    // Base concourse slab quad
    const p00 = project(0, 0, 0);
    const p10 = project(cols, 0, 0);
    const p11 = project(cols, rows, 0);
    const p01 = project(0, rows, 0);
    ctx.fillStyle = '#232832';
    ctx.strokeStyle = '#38BDF8';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(p00.x, p00.y);
    ctx.lineTo(p10.x, p10.y);
    ctx.lineTo(p11.x, p11.y);
    ctx.lineTo(p01.x, p01.y);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Subtle floor grid lines every 8 cells
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
    ctx.lineWidth = 0.6;
    for (let gx = 8; gx < cols; gx += 8) {
      const a = project(gx, 0, 0);
      const b = project(gx, rows, 0);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
    for (let gz = 8; gz < rows; gz += 8) {
      const a = project(0, gz, 0);
      const b = project(cols, gz, 0);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }

    // Collect extruded cells and sort back-to-front by rotated depth
    const items: Array<{ gx: number; gz: number; type: CellType; depth: number }> = [];
    for (let z = 0; z < rows; z++) {
      for (let x = 0; x < cols; x++) {
        const c = cells[z * cols + x] as CellType;
        if (c !== CellType.FLOOR) {
          const cx = x + 0.5 - cols / 2;
          const cz = z + 0.5 - rows / 2;
          items.push({ gx: x, gz: z, type: c, depth: cx * sin + cz * cos });
        }
      }
    }
    items.sort((a, b) => a.depth - b.depth);

    for (const item of items) {
      const { gx, gz, type } = item;
      const isExtrudedVolume =
        type === CellType.WALL ||
        type === CellType.BARRICADE ||
        type === CellType.TURNSTILE ||
        type === CellType.HAZARD;
      const h =
        type === CellType.WALL
          ? wallH
          : type === CellType.BARRICADE || type === CellType.TURNSTILE
          ? barrierH
          : type === CellType.HAZARD
          ? barrierH * 1.1
          : 1.6;

      const b00 = project(gx, gz, 0);
      const b10 = project(gx + 1, gz, 0);
      const b11 = project(gx + 1, gz + 1, 0);
      const b01 = project(gx, gz + 1, 0);
      const t00 = project(gx, gz, h);
      const t10 = project(gx + 1, gz, h);
      const t11 = project(gx + 1, gz + 1, h);
      const t01 = project(gx, gz + 1, h);

      let topCol = '#DDD8CE';
      let sideColA = '#ABA69B';
      let sideColB = '#8F8A80';

      if (type === CellType.EXIT) {
        topCol = '#34D399';
        sideColA = '#059669';
        sideColB = '#047857';
      } else if (type === CellType.SPAWN) {
        topCol = '#FBBF24';
        sideColA = '#D97706';
        sideColB = '#B45309';
      } else if (type === CellType.BARRICADE) {
        topCol = '#38BDF8';
        sideColA = '#0284C7';
        sideColB = '#0369A1';
      } else if (type === CellType.TURNSTILE) {
        topCol = '#A78BFA';
        sideColA = '#7C3AED';
        sideColB = '#6D28D9';
      } else if (type === CellType.HAZARD) {
        topCol = '#F87171';
        sideColA = '#DC2626';
        sideColB = '#B91C1C';
      }

      if (isExtrudedVolume) {
        // Draw two front-facing side faces based on yaw quadrant
        const frontZ = cos >= 0 ? [b01, b11, t11, t01] : [b00, b10, t10, t00];
        ctx.fillStyle = sideColA;
        ctx.beginPath();
        ctx.moveTo(frontZ[0].x, frontZ[0].y);
        ctx.lineTo(frontZ[1].x, frontZ[1].y);
        ctx.lineTo(frontZ[2].x, frontZ[2].y);
        ctx.lineTo(frontZ[3].x, frontZ[3].y);
        ctx.closePath();
        ctx.fill();

        const frontX = sin >= 0 ? [b10, b11, t11, t10] : [b00, b01, t01, t00];
        ctx.fillStyle = sideColB;
        ctx.beginPath();
        ctx.moveTo(frontX[0].x, frontX[0].y);
        ctx.lineTo(frontX[1].x, frontX[1].y);
        ctx.lineTo(frontX[2].x, frontX[2].y);
        ctx.lineTo(frontX[3].x, frontX[3].y);
        ctx.closePath();
        ctx.fill();
      }

      // Roof / Portal cap
      ctx.fillStyle = topCol;
      ctx.beginPath();
      ctx.moveTo(t00.x, t00.y);
      ctx.lineTo(t10.x, t10.y);
      ctx.lineTo(t11.x, t11.y);
      ctx.lineTo(t01.x, t01.y);
      ctx.closePath();
      ctx.fill();
    }

    ctx.restore();
  }, [open, expanded, grid, grid.cells, grid.cols, grid.rows, yawDeg]);

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="absolute right-4 bottom-14 z-20 h-8 px-3 rounded-lg panel-concrete border border-[var(--border-hairline)] shadow-md text-[11px] font-mono font-semibold text-[var(--text-primary)] hover:border-[var(--thermal-safe)]/60 flex items-center gap-1.5 transition"
        title="Inspect live 3D wall extrusion proportions"
      >
        <Box className="w-3.5 h-3.5 text-[#38BDF8]" />
        <span>3D Massing Preview</span>
      </button>
    );
  }

  const cssW = expanded ? 380 : 260;
  const cssH = expanded ? 220 : 148;

  return (
    <div
      className={`absolute right-4 bottom-14 z-20 rounded-xl panel-concrete border border-[var(--border-hairline)] shadow-2xl overflow-hidden flex flex-col transition-all ${
        expanded ? 'w-[380px]' : 'w-[260px]'
      }`}
    >
      <div className="px-3 py-2 border-b border-[var(--border-hairline)] flex items-center justify-between text-[10.5px] font-mono">
        <span className="text-[var(--text-primary)] font-semibold flex items-center gap-1.5">
          <Box className="w-3.5 h-3.5 text-[#38BDF8]" />
          3D MASSING PIP
        </span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setYawDeg((d) => (d + 30) % 360)}
            className="p-1 rounded hover:well-concrete text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            title="Orbit preview 30°"
          >
            <RotateCw className="w-3 h-3" />
          </button>
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="p-1 rounded hover:well-concrete text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            title={expanded ? 'Compact' : 'Expand'}
          >
            {expanded ? <Minimize2 className="w-3 h-3" /> : <Maximize2 className="w-3 h-3" />}
          </button>
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="px-1.5 py-0.5 rounded hover:well-concrete text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            title="Hide 3D Massing Preview"
          >
            ×
          </button>
        </div>
      </div>

      <canvas
        ref={canvasRef}
        style={{ width: `${cssW}px`, height: `${cssH}px` }}
        onClick={() => setYawDeg((d) => (d + 22) % 360)}
        className="w-full cursor-pointer block bg-[#15181E]"
        title="Click to rotate isometric angle"
      />

      <div className="px-3 py-1.5 border-t border-[var(--border-hairline)] flex items-center justify-between text-[10px] font-mono text-[var(--text-muted)]">
        <span>
          {grid.widthMeters}m · {stats.walls}W · {stats.barriers}B · {yawDeg}°
        </span>
        <button
          type="button"
          onClick={onLaunchTwin}
          className="text-[var(--thermal-safe)] font-semibold hover:underline"
        >
          Open Full Twin →
        </button>
      </div>
    </div>
  );
}
