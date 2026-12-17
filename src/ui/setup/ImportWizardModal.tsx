import { CheckCircle2, Ruler, ShieldAlert, Upload, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { loadImageFromFile, parseBlueprintImageToGrid } from '../../parser/blueprintToGrid';
import { CellType, VenueGrid } from '../../types';

export type WizardDemandProfile = 'OFF_PEAK' | 'RUSH' | 'SURGE' | 'EVACUATION';

const DEMAND_PROFILE_SETTINGS: Record<
  WizardDemandProfile,
  { label: string; desc: string; min: number; max: number; rate: number }
> = {
  OFF_PEAK: { label: 'Off-Peak', desc: 'Light ambient concourse circulation', min: 80, max: 180, rate: 260 },
  RUSH: { label: 'Rush', desc: 'Commuter peak transfer wave', min: 220, max: 520, rate: 520 },
  SURGE: { label: 'Surge', desc: 'Post-event stadium / concert egress', min: 450, max: 980, rate: 780 },
  EVACUATION: { label: 'Evacuation', desc: 'Full floor simultaneous clearance', min: 650, max: 1400, rate: 960 },
};

interface ImportWizardModalProps {
  open: boolean;
  initialWidthMeters: number;
  onClose: () => void;
  onComplete: (result: {
    grid: VenueGrid;
    widthMeters: number;
    dataUrl: string | null;
    profile: { min: number; max: number; rate: number; label: string };
    launchNow: boolean;
  }) => void;
}

/** Applies 1-cell morphological wall close and reports repaired micro-gap cell count */
function applyMorphologicalWallClose(grid: VenueGrid): { grid: VenueGrid; sealedCount: number } {
  const { cols, rows, cells } = grid;
  const dilated = new Uint8Array(cells);
  let sealedCount = 0;
  for (let z = 1; z < rows - 1; z++) {
    for (let x = 1; x < cols - 1; x++) {
      const idx = z * cols + x;
      if (cells[idx] === CellType.WALL) continue;
      const nWall = cells[(z - 1) * cols + x] === CellType.WALL;
      const sWall = cells[(z + 1) * cols + x] === CellType.WALL;
      const wWall = cells[z * cols + (x - 1)] === CellType.WALL;
      const eWall = cells[z * cols + (x + 1)] === CellType.WALL;
      if ((nWall && sWall) || (wWall && eWall)) {
        dilated[idx] = CellType.WALL;
        sealedCount++;
      }
    }
  }
  return { grid: { ...grid, cells: dilated }, sealedCount };
}

/**
 * 3-Step Self-Healing CAD Blueprint Import Wizard (CF-03 & §5.3):
 * Step 1: Upload (PNG/SVG/JPG, actionable error for PDF) & Auto-Seal with repair count
 * Step 2: 2-Point Reference Scale Bar (preserves progress across Back/Next)
 * Step 3: Verify Exits & Demand Profile -> Load Studio or Create Venue & Launch 3D Twin
 */
export function ImportWizardModal({
  open,
  initialWidthMeters,
  onClose,
  onComplete,
}: ImportWizardModalProps) {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [fileName, setFileName] = useState('Custom Venue Floorplan');
  const [imgEl, setImgEl] = useState<HTMLImageElement | null>(null);
  const [imgDataUrl, setImgDataUrl] = useState<string | null>(null);
  const [autoSeal, setAutoSeal] = useState(true);
  const [sealedCount, setSealedCount] = useState(0);
  const [threshold, setThreshold] = useState(145);
  const [invertPolarity, setInvertPolarity] = useState(false);
  const [parsedGrid, setParsedGrid] = useState<VenueGrid | null>(null);
  const [parseError, setParseError] = useState<string | null>(null);

  const [ptA, setPtA] = useState<{ x: number; y: number }>({ x: 0.28, y: 0.5 });
  const [ptB, setPtB] = useState<{ x: number; y: number }>({ x: 0.44, y: 0.5 });
  const [refMeters, setRefMeters] = useState(10);
  const [draggingPt, setDraggingPt] = useState<'A' | 'B' | null>(null);
  const [widthMeters, setWidthMeters] = useState(initialWidthMeters || 65);
  const [demandProfile, setDemandProfile] = useState<WizardDemandProfile>('SURGE');

  const fileInputRef = useRef<HTMLInputElement>(null);
  const scaleCanvasRef = useRef<HTMLCanvasElement>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement>(null);
  const prevFocusRef = useRef<HTMLElement | null>(null);

  // Restore focus to opener when modal closes
  useEffect(() => {
    if (open) {
      prevFocusRef.current = document.activeElement as HTMLElement | null;
    } else if (prevFocusRef.current) {
      prevFocusRef.current.focus?.();
      prevFocusRef.current = null;
    }
  }, [open]);

  const attemptClose = () => {
    if (parsedGrid) {
      const ok = window.confirm('Discard unsaved import wizard progress?');
      if (!ok) return;
    }
    onClose();
  };

  const reparse = (
    sourceImg: HTMLImageElement,
    t: number,
    inv: boolean,
    seal: boolean,
    wMeters: number,
    name: string
  ) => {
    const raw = parseBlueprintImageToGrid(sourceImg, {
      threshold: t,
      widthMeters: wMeters,
      name,
      invert: inv,
      autoDetectPolarity: false,
      noiseCleanup: true,
    });
    if (seal) {
      const res = applyMorphologicalWallClose(raw);
      setParsedGrid(res.grid);
      setSealedCount(res.sealedCount);
    } else {
      setParsedGrid(raw);
      setSealedCount(0);
    }
  };

  const handleFile = async (file: File) => {
    setParseError(null);
    const lower = file.name.toLowerCase();
    if (lower.endsWith('.pdf') || file.type === 'application/pdf') {
      setParseError(
        'Direct PDF page rasterization requires exporting page 1 to PNG or SVG (300 DPI) first. Upload the exported PNG/SVG/JPG image to parse locally.'
      );
      return;
    }

    const cleanName = file.name.replace(/\.[^.]+$/, '') || 'Custom Floorplan';
    setFileName(cleanName);
    try {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') setImgDataUrl(reader.result);
      };
      reader.readAsDataURL(file);

      const img = await loadImageFromFile(file);
      setImgEl(img);
      const raw = parseBlueprintImageToGrid(img, {
        threshold,
        widthMeters,
        name: cleanName,
        invert: invertPolarity,
        autoDetectPolarity: true,
        noiseCleanup: true,
      });
      if (raw.autoInverted) setInvertPolarity(true);
      if (autoSeal) {
        const res = applyMorphologicalWallClose(raw);
        setParsedGrid(res.grid);
        setSealedCount(res.sealedCount);
      } else {
        setParsedGrid(raw);
        setSealedCount(0);
      }
    } catch (err) {
      setParseError(
        err instanceof Error
          ? err.message
          : 'Could not decode image. Upload a readable PNG, JPEG, or SVG floorplan.'
      );
    }
  };

  useEffect(() => {
    if (!imgEl) return;
    reparse(imgEl, threshold, invertPolarity, autoSeal, widthMeters, fileName);
  }, [threshold, invertPolarity, autoSeal]);

  useEffect(() => {
    const dx = ptB.x - ptA.x;
    const dy = ptB.y - ptA.y;
    const fracDist = Math.max(0.03, Math.hypot(dx, dy));
    const derived = Math.round(Math.max(15, Math.min(250, refMeters / fracDist)));
    setWidthMeters(derived);
  }, [ptA, ptB, refMeters]);

  useEffect(() => {
    if (step !== 2 || !scaleCanvasRef.current) return;
    const canvas = scaleCanvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const W = canvas.width;
    const H = canvas.height;
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = '#11100F';
    ctx.fillRect(0, 0, W, H);

    if (imgEl) {
      ctx.save();
      ctx.globalAlpha = 0.65;
      ctx.drawImage(imgEl, 0, 0, W, H);
      ctx.restore();
    } else if (parsedGrid) {
      const cw = W / parsedGrid.cols;
      const ch = H / parsedGrid.rows;
      ctx.fillStyle = '#E5E7EB';
      for (let z = 0; z < parsedGrid.rows; z++) {
        for (let x = 0; x < parsedGrid.cols; x++) {
          if (parsedGrid.cells[z * parsedGrid.cols + x] === CellType.WALL) {
            ctx.fillRect(x * cw, z * ch, cw, ch);
          }
        }
      }
    }

    const ax = ptA.x * W;
    const ay = ptA.y * H;
    const bx = ptB.x * W;
    const by = ptB.y * H;

    ctx.save();
    ctx.strokeStyle = '#38BDF8';
    ctx.lineWidth = 2;
    ctx.setLineDash([5, 3]);
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.lineTo(bx, by);
    ctx.stroke();
    ctx.setLineDash([]);

    for (const [label, px, py] of [
      ['P1', ax, ay],
      ['P2', bx, by],
    ] as const) {
      ctx.beginPath();
      ctx.arc(px, py, 7, 0, Math.PI * 2);
      ctx.fillStyle = '#38BDF8';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#11100F';
      ctx.stroke();
      ctx.fillStyle = '#11100F';
      ctx.font = 'bold 9px monospace';
      ctx.fillText(label, px - 5.5, py + 3);
    }

    const mx = (ax + bx) / 2;
    const my = (ay + by) / 2 - 12;
    const badge = `${refMeters.toFixed(1)} m ref`;
    ctx.font = '600 11px monospace';
    const bw = ctx.measureText(badge).width + 12;
    ctx.fillStyle = '#11100F';
    ctx.fillRect(mx - bw / 2, my - 12, bw, 18);
    ctx.strokeStyle = '#38BDF8';
    ctx.lineWidth = 1;
    ctx.strokeRect(mx - bw / 2, my - 12, bw, 18);
    ctx.fillStyle = '#38BDF8';
    ctx.fillText(badge, mx - bw / 2 + 6, my);
    ctx.restore();
  }, [step, imgEl, parsedGrid, ptA, ptB, refMeters]);

  useEffect(() => {
    if (step !== 3 || !previewCanvasRef.current || !parsedGrid) return;
    const canvas = previewCanvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const W = canvas.width;
    const H = canvas.height;
    ctx.fillStyle = '#11100F';
    ctx.fillRect(0, 0, W, H);
    const cw = W / parsedGrid.cols;
    const ch = H / parsedGrid.rows;
    for (let z = 0; z < parsedGrid.rows; z++) {
      for (let x = 0; x < parsedGrid.cols; x++) {
        const c = parsedGrid.cells[z * parsedGrid.cols + x];
        if (c === CellType.WALL) ctx.fillStyle = '#D5D2CA';
        else if (c === CellType.SPAWN) ctx.fillStyle = '#D99B26';
        else if (c === CellType.EXIT) ctx.fillStyle = '#0D9488';
        else continue;
        ctx.fillRect(x * cw, z * ch, cw + 0.5, ch + 0.5);
      }
    }
  }, [step, parsedGrid]);

  if (!open) return null;

  let spawnCount = 0;
  let exitCount = 0;
  let wallCount = 0;
  if (parsedGrid) {
    for (let i = 0; i < parsedGrid.cells.length; i++) {
      if (parsedGrid.cells[i] === CellType.SPAWN) spawnCount++;
      else if (parsedGrid.cells[i] === CellType.EXIT) exitCount++;
      else if (parsedGrid.cells[i] === CellType.WALL) wallCount++;
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-black/55 backdrop-blur-sm flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Blueprint Import Wizard"
    >
      <div className="w-full max-w-3xl rounded-[4px] panel-concrete border border-[var(--border-hairline)] overflow-hidden shadow-2xl">
        <div className="px-5 py-3.5 border-b border-[var(--border-hairline)] flex items-center justify-between">
          <div>
            <div className="text-[10px] font-mono uppercase tracking-[0.14em] text-[var(--text-muted)]">
              CAD BLUEPRINT IMPORT WIZARD · STEP {step} OF 3
            </div>
            <h2 className="text-base font-semibold text-[var(--text-primary)] mt-0.5">
              {step === 1 && 'Step 1 — Upload Floorplan & Auto-Seal Micro-Gaps'}
              {step === 2 && 'Step 2 — Calibrate 2-Point Reference Scale Bar'}
              {step === 3 && 'Step 3 — Verify Exits, Repairs & Demand Profile'}
            </h2>
          </div>
          <button
            type="button"
            onClick={attemptClose}
            className="w-8 h-8 rounded-[4px] well-concrete flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] transition"
            aria-label="Close import wizard"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-3 border-b border-[var(--border-hairline)] text-[11px] font-mono">
          {[
            { num: 1, label: '1. Upload & Auto-Seal' },
            { num: 2, label: '2. Calibrate Scale Bar' },
            { num: 3, label: '3. Exits & Demand' },
          ].map((s) => (
            <button
              key={s.num}
              type="button"
              disabled={s.num > 1 && !parsedGrid}
              onClick={() => setStep(s.num as 1 | 2 | 3)}
              className={`py-2 px-3 text-left border-b-2 transition disabled:opacity-40 ${
                step === s.num
                  ? 'border-[var(--los-c)] text-[var(--text-primary)] font-semibold well-concrete'
                  : 'border-transparent text-[var(--text-muted)]'
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>

        <div className="p-5 space-y-4">
          {step === 1 && (
            <>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/svg+xml,application/pdf"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void handleFile(f);
                  e.target.value = '';
                }}
              />

              <div
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  const f = e.dataTransfer.files?.[0];
                  if (f) void handleFile(f);
                }}
                onClick={() => fileInputRef.current?.click()}
                className="rounded-[4px] border-2 border-dashed border-[var(--border-hairline)] hover:border-[var(--los-c)]/60 p-6 text-center cursor-pointer well-concrete transition"
              >
                <Upload className="w-6 h-6 text-[var(--los-c)] mx-auto mb-2" />
                <p className="text-sm font-semibold text-[var(--text-primary)]">
                  {imgEl ? `Loaded: ${fileName}` : 'Drop floorplan (PNG, SVG, JPG, or PDF check) or click to browse'}
                </p>
                <p className="text-xs text-[var(--text-secondary)] mt-1">
                  Detects structural walls, dark/light CAD polarity, and concourse portals locally.
                </p>
              </div>

              {parseError && (
                <div className="p-3 rounded-[2px] border border-[var(--status-fail)]/40 bg-[var(--status-fail-bg)] text-xs text-[var(--status-fail)] flex items-start gap-2">
                  <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{parseError}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <label className="p-3 rounded-[4px] well-concrete flex items-start gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={autoSeal}
                    onChange={(e) => setAutoSeal(e.target.checked)}
                    className="mt-0.5"
                  />
                  <div>
                    <div className="text-xs font-semibold text-[var(--text-primary)]">
                      Auto-Seal CAD Micro-Gaps
                    </div>
                    <div className="text-[11px] text-[var(--text-secondary)]">
                      1–2px morphological wall close prevents leakage
                    </div>
                  </div>
                </label>

                <label className="p-3 rounded-[4px] well-concrete flex items-start gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={invertPolarity}
                    onChange={(e) => setInvertPolarity(e.target.checked)}
                    className="mt-0.5"
                  />
                  <div>
                    <div className="text-xs font-semibold text-[var(--text-primary)]">
                      Invert Light/Dark CAD
                    </div>
                    <div className="text-[11px] text-[var(--text-secondary)]">
                      Toggle when white strokes mark solid walls
                    </div>
                  </div>
                </label>

                <div className="p-3 rounded-[4px] well-concrete space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-[var(--text-primary)]">Wall Threshold</span>
                    <span className="font-mono text-[11px] text-[var(--text-secondary)]">{threshold}</span>
                  </div>
                  <input
                    type="range"
                    min={60}
                    max={220}
                    value={threshold}
                    onChange={(e) => setThreshold(Number(e.target.value))}
                    className="w-full"
                  />
                </div>
              </div>

              {parsedGrid && (
                <div className="px-3 py-2 rounded-[2px] well-concrete text-[11px] font-mono text-[var(--text-secondary)] flex flex-wrap items-center justify-between gap-2">
                  <span>
                    Grid: {parsedGrid.cols}×{parsedGrid.rows} · Walls: {wallCount} · Entries: {spawnCount} · Exits: {exitCount}
                  </span>
                  <span className="text-[var(--status-pass)] font-semibold">
                    {autoSeal
                      ? `Repaired ${sealedCount} micro-gap cell(s)`
                      : 'Raw CAD Trace'}
                  </span>
                </div>
              )}
            </>
          )}

          {step === 2 && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-[var(--text-secondary)]">
                <span className="flex items-center gap-1.5">
                  <Ruler className="w-4 h-4 text-[#38BDF8]" />
                  Drag <strong className="text-[var(--text-primary)]">P1</strong> and{' '}
                  <strong className="text-[var(--text-primary)]">P2</strong> across any doorway or corridor segment:
                </span>
                <div className="flex items-center gap-2">
                  <label htmlFor="wizard-ref-m" className="font-mono text-[11px]">Known length (m):</label>
                  <input
                    id="wizard-ref-m"
                    type="number"
                    min={1}
                    max={150}
                    step={0.5}
                    value={refMeters}
                    onChange={(e) => setRefMeters(Math.max(1, Math.min(150, Number(e.target.value) || 5)))}
                    className="w-20 h-7 px-2 rounded-[2px] well-concrete text-xs font-mono text-right text-[var(--text-primary)]"
                  />
                  <span className="font-mono text-[11px] text-[var(--los-c)] font-semibold">
                    → Venue Width: {widthMeters}m
                  </span>
                </div>
              </div>

              <canvas
                ref={scaleCanvasRef}
                width={660}
                height={320}
                onMouseDown={(e) => {
                  const rect = e.currentTarget.getBoundingClientRect();
                  const x = (e.clientX - rect.left) / rect.width;
                  const y = (e.clientY - rect.top) / rect.height;
                  const dA = Math.hypot(x - ptA.x, y - ptA.y);
                  const dB = Math.hypot(x - ptB.x, y - ptB.y);
                  setDraggingPt(dA <= dB ? 'A' : 'B');
                }}
                onMouseMove={(e) => {
                  if (!draggingPt) return;
                  const rect = e.currentTarget.getBoundingClientRect();
                  const x = Math.max(0.02, Math.min(0.98, (e.clientX - rect.left) / rect.width));
                  const y = Math.max(0.02, Math.min(0.98, (e.clientY - rect.top) / rect.height));
                  if (draggingPt === 'A') setPtA({ x, y });
                  else setPtB({ x, y });
                }}
                onMouseUp={() => setDraggingPt(null)}
                onMouseLeave={() => setDraggingPt(null)}
                className="w-full h-[290px] rounded-[4px] border border-[var(--border-hairline)] cursor-crosshair"
              />
            </div>
          )}

          {step === 3 && parsedGrid && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-2">
                <div className="text-xs font-mono uppercase tracking-[0.08em] text-[var(--text-muted)]">
                  Repaired Plan · Entries ({spawnCount}) · Exits ({exitCount})
                </div>
                <canvas
                  ref={previewCanvasRef}
                  width={340}
                  height={210}
                  className="w-full rounded-[4px] border border-[var(--border-hairline)]"
                />
                <p className="text-[11px] font-mono text-[var(--text-secondary)]">
                  Gold: Entries · Teal: Exits · Sealed gaps: {sealedCount} · Width: {widthMeters}m
                </p>
              </div>

              <div className="space-y-2">
                <div className="text-xs font-mono uppercase tracking-[0.08em] text-[var(--text-muted)]">
                  Select Surge Demand Profile
                </div>
                <div className="space-y-2">
                  {(Object.keys(DEMAND_PROFILE_SETTINGS) as WizardDemandProfile[]).map((key) => {
                    const prof = DEMAND_PROFILE_SETTINGS[key];
                    const active = demandProfile === key;
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setDemandProfile(key)}
                        className={`w-full text-left p-2.5 rounded-[4px] border transition flex items-center justify-between ${
                          active
                            ? 'border-[var(--los-c)] bg-[var(--los-c)]/10'
                            : 'border-[var(--border-hairline)] well-concrete hover:opacity-90'
                        }`}
                      >
                        <div>
                          <div className="text-xs font-semibold text-[var(--text-primary)]">
                            {prof.label} ({prof.min}–{prof.max} ppl)
                          </div>
                          <div className="text-[11px] text-[var(--text-secondary)]">{prof.desc}</div>
                        </div>
                        <span className="text-[11px] font-mono text-[var(--text-secondary)]">
                          {prof.rate}/min
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </div>

        <div className="px-5 py-3.5 border-t border-[var(--border-hairline)] flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => (step > 1 ? setStep((step - 1) as 1 | 2) : attemptClose())}
            className="h-8 px-3 rounded-[4px] well-concrete text-xs font-medium text-[var(--text-primary)]"
          >
            {step > 1 ? 'Back' : 'Cancel'}
          </button>

          <div className="flex items-center gap-2">
            {step < 3 ? (
              <button
                type="button"
                disabled={!parsedGrid}
                onClick={() => setStep((step + 1) as 2 | 3)}
                className="h-8 px-4 rounded-[4px] action-primary text-xs font-semibold disabled:opacity-40"
              >
                Continue →
              </button>
            ) : (
              <>
                <button
                  type="button"
                  disabled={!parsedGrid}
                  onClick={() => {
                    if (!parsedGrid) return;
                    const prof = DEMAND_PROFILE_SETTINGS[demandProfile];
                    onComplete({
                      grid: { ...parsedGrid, widthMeters },
                      widthMeters,
                      dataUrl: imgDataUrl,
                      profile: { min: prof.min, max: prof.max, rate: prof.rate, label: prof.label },
                      launchNow: false,
                    });
                  }}
                  className="h-8 px-3 rounded-[4px] well-concrete text-xs font-medium text-[var(--text-primary)]"
                >
                  Load into Studio (Review / Edit)
                </button>
                <button
                  type="button"
                  disabled={!parsedGrid || spawnCount === 0 || exitCount === 0}
                  onClick={() => {
                    if (!parsedGrid) return;
                    const prof = DEMAND_PROFILE_SETTINGS[demandProfile];
                    onComplete({
                      grid: { ...parsedGrid, widthMeters },
                      widthMeters,
                      dataUrl: imgDataUrl,
                      profile: { min: prof.min, max: prof.max, rate: prof.rate, label: prof.label },
                      launchNow: true,
                    });
                  }}
                  className="h-8 px-4 rounded-[4px] bg-[var(--los-c)] text-[#FFFFFF] text-xs font-semibold flex items-center gap-1.5 disabled:opacity-40"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Create Venue &amp; Launch 3D Twin
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
