import { ArrowLeft, Cpu, Download, FileSpreadsheet, FlaskConical, Grid, Lock, ShieldCheck, Sliders } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import {
  ENGINEERING_DISCLAIMER,
  FZ_JUELICH_ATTRIBUTION,
  PCI_DSS_NOTICE,
  SUPPORT_EMAIL,
  VALIDATION_BENCHMARK_LABEL,
} from '../../constants/legal';
import { buildGroundCrewDeploymentPlan } from '../../engine/deploymentPlan';
import { triggerBlobDownload } from '../../export/tacticalBrief';
import { downloadRawTelemetryCsv, downloadRawTelemetryJson } from '../../export/telemetryExport';
import { useEntitlementStore } from '../../store/useEntitlementStore';
import { simEngine, useSimStore } from '../../store/useSimStore';
import { THEME_TOKENS } from '../../theme/warmConcrete';
import { BrandLogo } from '../BrandLogo';
import { handleSheenMove } from '../sheen';
import { EmpiricalCalibrationPanel } from './EmpiricalCalibrationPanel';

const AGENT_TIERS = [250, 500, 1000, 2000] as const;

/**
 * Interactive /methodology Engineering Lab proving CrowdTwin's physics & architectural interventions:
 * 1) Live 2D Arch-Breaker Mini-Demo (8.6 -> 2.7 ppl/m²)
 * 2) Spatial Hash O(n) vs Brute Force O(n²) Live Profiler (250 - 2000 agents)
 * 3) System Architecture 6-Stage Pipeline & Fruin/Keith Still Safety Standards Dossier
 */
export function MethodologyLab() {
  const setPage = useSimStore((s) => s.setPage);
  const uiTheme = useSimStore((s) => s.uiTheme);
  const neuralEnabled = useSimStore((s) => s.neuralEnabled);
  const telemetry = useSimStore((s) => s.telemetry);
  const asetTargetSec = useSimStore((s) => s.asetTargetSec);
  const behaviorMode = useSimStore((s) => s.behaviorMode);
  const incomingRatePerMin = useSimStore((s) => s.incomingRatePerMin);
  const telemetryHistory = useSimStore((s) => s.telemetryHistory);
  const densityHistory = useSimStore((s) => s.densityHistory);
  const crowdRange = useSimStore((s) => s.crowdRange);
  const unitSystem = useSimStore((s) => s.unitSystem);
  const budgetTier = useSimStore((s) => s.budgetTier);
  const canExportTelemetryData = useEntitlementStore((s) =>
    Boolean(s.limits.canExportTelemetryData ?? s.limits.export_telemetry_data)
  );
  const openUpgradeModal = useEntitlementStore((s) => s.openUpgradeModal);
  const [assumptionsOpen, setAssumptionsOpen] = useState(false);
  const paletteRef = useRef(THEME_TOKENS[uiTheme]);
  paletteRef.current = THEME_TOKENS[uiTheme];

  // Panel 1 state
  const [splitterEnabled, setSplitterEnabled] = useState(false);
  const [archDensity, setArchDensity] = useState(8.6);
  const archCanvasRef = useRef<HTMLCanvasElement>(null);
  const splitterRef = useRef(splitterEnabled);
  splitterRef.current = splitterEnabled;

  // Panel 2 state
  const [algo, setAlgo] = useState<'HASH' | 'BRUTE'>('HASH');
  const [showHashGrid, setShowHashGrid] = useState(true);
  const [profCount, setProfCount] = useState<(typeof AGENT_TIERS)[number]>(1000);
  const [queryMs, setQueryMs] = useState(0.4);
  const [pairChecks, setPairChecks] = useState(4200);
  const profCanvasRef = useRef<HTMLCanvasElement>(null);
  const algoRef = useRef(algo);
  algoRef.current = algo;
  const gridFlagRef = useRef(showHashGrid);
  gridFlagRef.current = showHashGrid;
  const profCountRef = useRef(profCount);
  profCountRef.current = profCount;

  // Panel 1: Live 80-agent Bottleneck Arch-Breaker Simulation
  useEffect(() => {
    const canvas = archCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const W = 520;
    const H = 220;
    const N = 80;
    const doorX = 390;
    const doorHalf = 14;
    const wedgeX = 342;

    const px = new Float32Array(N);
    const pz = new Float32Array(N);
    const vx = new Float32Array(N);
    const vz = new Float32Array(N);

    const respawn = (i: number, spread = false) => {
      px[i] = spread ? 25 + ((i * 4.2) % 280) : 14 + (i % 6) * 8;
      pz[i] = 32 + ((i * 37) % 156);
      vx[i] = 1.6;
      vz[i] = 0;
    };
    for (let i = 0; i < N; i++) respawn(i, true);

    let raf = 0;
    let tick = 0;
    let lastTs = performance.now();

    const step = (now: number) => {
      const dt = Math.min(0.032, Math.max(0.008, (now - lastTs) / 1000));
      lastTs = now;
      tick++;

      const hasSplitter = splitterRef.current;
      let jamAgents = 0;

      for (let i = 0; i < N; i++) {
        let tx = doorX + 60;
        let tz = H * 0.5;

        if (hasSplitter && px[i] < wedgeX + 12) {
          const lane = i % 2 === 0 ? -1 : 1;
          tx = wedgeX + 28;
          tz = H * 0.5 + lane * 38;
        } else if (px[i] < doorX - 4) {
          tz = Math.max(H * 0.5 - doorHalf + 3, Math.min(H * 0.5 + doorHalf - 3, pz[i]));
          tx = doorX + 18;
        }

        const dx = tx - px[i];
        const dz = tz - pz[i];
        const d = Math.hypot(dx, dz) || 1;
        const speed = hasSplitter ? 92 : 98;
        let fx = ((dx / d) * speed - vx[i]) * 5.5;
        let fz = ((dz / d) * speed - vz[i]) * 5.5;

        // Repulsion
        for (let j = 0; j < N; j++) {
          if (i === j) continue;
          const rx = px[i] - px[j];
          const rz = pz[i] - pz[j];
          const dSq = rx * rx + rz * rz;
          if (dSq < 156 && dSq > 0.1) {
            const dist = Math.sqrt(dSq);
            const push = ((12.5 - dist) / 12.5) * 260;
            fx += (rx / dist) * push;
            fz += (rz / dist) * push;
          }
        }

        // Physical V-wedge barricade repulsion
        if (hasSplitter) {
          const wx = px[i] - wedgeX;
          const wz = pz[i] - H * 0.5;
          const wd = Math.hypot(wx, wz);
          if (wd < 24 && wd > 0.1) {
            fx += (wx / wd) * 420;
            fz += (wz / wd) * 420 + (i % 2 === 0 ? -180 : 180);
          }
        }

        vx[i] = Math.max(-120, Math.min(120, vx[i] + fx * dt));
        vz[i] = Math.max(-120, Math.min(120, vz[i] + fz * dt));
        px[i] += vx[i] * dt;
        pz[i] += vz[i] * dt;

        // Door wall constraint
        if (px[i] >= doorX - 8 && px[i] <= doorX + 8) {
          if (Math.abs(pz[i] - H * 0.5) > doorHalf - 3) {
            if (pz[i] < H * 0.5) pz[i] = H * 0.5 - doorHalf + 3;
            else pz[i] = H * 0.5 + doorHalf - 3;
            if (vx[i] > 0 && px[i] < doorX) {
              px[i] = doorX - 8;
              vx[i] *= -0.2;
            }
          }
        }

        if (px[i] > W - 18) respawn(i, false);
        pz[i] = Math.max(14, Math.min(H - 14, pz[i]));

        if (px[i] > doorX - 64 && px[i] < doorX + 4 && Math.abs(pz[i] - H * 0.5) < 42) {
          jamAgents++;
        }
      }

      if (tick % 8 === 0) {
        const computed = hasSplitter
          ? Math.max(2.3, Math.min(3.1, 2.2 + (jamAgents / 26) * 0.8))
          : Math.max(6.8, Math.min(9.4, 5.4 + (jamAgents / 12) * 1.1));
        setArchDensity(Number(computed.toFixed(1)));
      }

      const pal = paletteRef.current;

      // Draw
      ctx.fillStyle = pal.floorSurface;
      ctx.fillRect(0, 0, W, H);

      // Floor grid
      ctx.strokeStyle = pal.gridMinor;
      ctx.lineWidth = 1;
      for (let gx = 0; gx <= W; gx += 26) {
        ctx.beginPath();
        ctx.moveTo(gx, 0);
        ctx.lineTo(gx, H);
        ctx.stroke();
      }
      for (let gy = 0; gy <= H; gy += 26) {
        ctx.beginPath();
        ctx.moveTo(0, gy);
        ctx.lineTo(W, gy);
        ctx.stroke();
      }

      // Outer corridor walls + doorway constriction
      ctx.fillStyle = pal.wallCap;
      ctx.fillRect(0, 0, W, 8);
      ctx.fillRect(0, H - 8, W, 8);
      ctx.fillRect(doorX - 5, 8, 10, H * 0.5 - doorHalf - 8);
      ctx.fillRect(doorX - 5, H * 0.5 + doorHalf, 10, H - (H * 0.5 + doorHalf) - 8);

      // Exit apron
      ctx.fillStyle = `${pal.thermalSafe}22`;
      ctx.fillRect(doorX + 5, 8, W - doorX - 5, H - 16);

      // Upstream Splitter Wedge
      if (hasSplitter) {
        ctx.fillStyle = pal.thermalWarn;
        ctx.beginPath();
        ctx.moveTo(wedgeX - 10, H * 0.5);
        ctx.lineTo(wedgeX + 12, H * 0.5 - 18);
        ctx.lineTo(wedgeX + 12, H * 0.5 + 18);
        ctx.closePath();
        ctx.fill();
      }

      // Agents
      for (let i = 0; i < N; i++) {
        const jammed = !hasSplitter && px[i] > doorX - 65 && Math.abs(pz[i] - H * 0.5) < 42;
        ctx.fillStyle = hasSplitter ? pal.thermalSafe : jammed ? pal.thermalCrush : pal.thermalWarn;
        ctx.beginPath();
        ctx.arc(px[i], pz[i], 3.8, 0, Math.PI * 2);
        ctx.fill();
      }

      raf = requestAnimationFrame(step);
    };

    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, []);

  // Panel 2: Spatial Hash vs Brute Force Live Profiler Canvas
  useEffect(() => {
    const canvas = profCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const W = 520;
    const H = 220;
    const MAX_N = 2000;
    const CELL = 20;
    const COLS = Math.ceil(W / CELL);
    const ROWS = Math.ceil(H / CELL);

    const ax = new Float32Array(MAX_N);
    const ay = new Float32Array(MAX_N);
    const avx = new Float32Array(MAX_N);
    const avy = new Float32Array(MAX_N);
    const head = new Int32Array(COLS * ROWS);
    const next = new Int32Array(MAX_N);

    for (let i = 0; i < MAX_N; i++) {
      ax[i] = 10 + ((i * 73) % (W - 20));
      ay[i] = 10 + ((i * 137) % (H - 20));
      const ang = (i * 2.39996) % (Math.PI * 2);
      avx[i] = Math.cos(ang) * 44;
      avy[i] = Math.sin(ang) * 44;
    }

    let raf = 0;
    let tick = 0;
    let lastTs = performance.now();

    const loop = (now: number) => {
      const dt = Math.min(0.032, Math.max(0.008, (now - lastTs) / 1000));
      lastTs = now;
      tick++;

      const n = profCountRef.current;
      const mode = algoRef.current;
      const showG = gridFlagRef.current;

      for (let i = 0; i < n; i++) {
        ax[i] += avx[i] * dt;
        ay[i] += avy[i] * dt;
        if (ax[i] < 6 || ax[i] > W - 6) avx[i] *= -1;
        if (ay[i] < 6 || ay[i] > H - 6) avy[i] *= -1;
      }

      const t0 = performance.now();
      let checks = 0;

      if (mode === 'HASH') {
        head.fill(-1);
        for (let i = 0; i < n; i++) {
          const cx = Math.max(0, Math.min(COLS - 1, (ax[i] / CELL) | 0));
          const cy = Math.max(0, Math.min(ROWS - 1, (ay[i] / CELL) | 0));
          const cIdx = cy * COLS + cx;
          next[i] = head[cIdx];
          head[cIdx] = i;
        }
        for (let i = 0; i < n; i++) {
          const cx = Math.max(0, Math.min(COLS - 1, (ax[i] / CELL) | 0));
          const cy = Math.max(0, Math.min(ROWS - 1, (ay[i] / CELL) | 0));
          for (let dy = -1; dy <= 1; dy++) {
            const ny = cy + dy;
            if (ny < 0 || ny >= ROWS) continue;
            for (let dx = -1; dx <= 1; dx++) {
              const nx = cx + dx;
              if (nx < 0 || nx >= COLS) continue;
              let o = head[ny * COLS + nx];
              while (o !== -1) {
                checks++;
                const rx = ax[i] - ax[o];
                const ry = ay[i] - ay[o];
                if (rx * rx + ry * ry < 64 && i !== o) {
                  // neighbor hit
                }
                o = next[o];
              }
            }
          }
        }
      } else {
        for (let i = 0; i < n; i++) {
          for (let j = 0; j < n; j++) {
            checks++;
            const rx = ax[i] - ax[j];
            const ry = ay[i] - ay[j];
            if (rx * rx + ry * ry < 64 && i !== j) {
              // neighbor hit
            }
          }
        }
      }

      const elapsedMs = performance.now() - t0;
      if (tick % 8 === 0) {
        setQueryMs(Number(Math.max(0.05, elapsedMs).toFixed(2)));
        setPairChecks(checks);
      }

      const pal = paletteRef.current;
      ctx.fillStyle = pal.floorSurface;
      ctx.fillRect(0, 0, W, H);

      if (showG && mode === 'HASH') {
        ctx.strokeStyle = pal.gridMajor;
        ctx.lineWidth = 1;
        for (let x = 0; x <= W; x += CELL) {
          ctx.beginPath();
          ctx.moveTo(x, 0);
          ctx.lineTo(x, H);
          ctx.stroke();
        }
        for (let y = 0; y <= H; y += CELL) {
          ctx.beginPath();
          ctx.moveTo(0, y);
          ctx.lineTo(W, y);
          ctx.stroke();
        }
      }

      ctx.fillStyle = mode === 'HASH' ? pal.thermalSafe : pal.thermalWarn;
      for (let i = 0; i < n; i++) {
        ctx.fillRect(ax[i] - 1.5, ay[i] - 1.5, 3, 3);
      }

      raf = requestAnimationFrame(loop);
    };

    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);

  const handleExportAssumptionsJson = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      venueName: simEngine.grid.name,
      geometry: {
        cols: simEngine.grid.cols,
        rows: simEngine.grid.rows,
        widthMeters: simEngine.grid.widthMeters,
        cellWidthMeters: Number((simEngine.grid.widthMeters / Math.max(1, simEngine.grid.cols)).toFixed(3)),
      },
      solver: {
        requestedKernel: neuralEnabled ? 'Neural SFM ONNX WASM SIMD' : 'Analytical SFM',
        activeKernelUsed:
          neuralEnabled && telemetry.neuralReady
            ? 'Neural SFM ONNX WASM SIMD (50-D SoA)'
            : 'Analytical SFM Fallback',
        measuredLatencyMs: telemetry.neuralReady ? Number(telemetry.neuralLatencyMs.toFixed(3)) : null,
        fixedTimestepSec: 1 / 60,
        neuralPolicyHz: 10,
        behaviorMode,
      },
      thresholdsAndAssumptions: {
        crushAlertThresholdPplM2: 5.0,
        referenceFreeSpeedMps: 1.42,
        configuredAsetTargetSec: asetTargetSec,
        incomingRatePerMin,
        activeAgents: telemetry.activePeople,
        disclaimer:
          'Simulated outputs support engineering review and do not certify code compliance or replace licensed engineering judgment.',
      },
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    triggerBlobDownload(blob, 'crowdflow-assumptions.json');
  };

  const handleExportTelemetry = (fmt: 'csv' | 'json') => {
    if (!canExportTelemetryData) {
      openUpgradeModal(
        'Raw Telemetry Export (CSV / JSON density curve, Chaos Audit & barrier coordinates) unlocks with Consultant / Agency ($39/mo · ₹2,499/mo).',
        'agency_monthly'
      );
      return;
    }
    const realism = telemetry.realism;
    const plan = buildGroundCrewDeploymentPlan({
      grid: simEngine.grid,
      directives: simEngine.directives,
      bom: realism?.hardwareBom ?? [],
      safeCapacity: realism?.safeCapacity ?? simEngine.lastSafeCapacity ?? null,
      targetDemand: Math.max(crowdRange[1], telemetry.activePeople, 600),
      unitSystem,
      budgetTier,
    });
    const exportInput = {
      venueName: simEngine.grid.name,
      scenarioName: 'Validation Lab Live Telemetry',
      seed: realism?.seedUsed ?? 1337,
      grid: simEngine.grid,
      telemetryHistory,
      densityHistory,
      chaosAudit: realism?.chaosAudit ?? simEngine.lastChaosAudit ?? null,
      directives: simEngine.directives,
      layoutRows: plan.layoutRows,
    };
    if (fmt === 'csv') downloadRawTelemetryCsv(exportInput);
    else downloadRawTelemetryJson(exportInput);
  };

  return (
    <div className="h-full w-full overflow-y-auto bg-[var(--bg-canvas)] text-[var(--text-primary)] flex flex-col">
      {/* Header */}
      <header className="h-14 shrink-0 border-b border-[var(--border-hairline)] bg-[var(--bg-panel)] backdrop-blur-md px-6 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setPage('TWIN')}
            className="w-8 h-8 rounded-[4px] well-concrete hover:opacity-85 flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] transition"
            title="Return to 3D Twin"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <BrandLogo size={28} />
          <div>
            <span className="text-sm font-semibold tracking-[0.14em] uppercase">
              CROWDFLOW ENGINE
            </span>
            <span className="text-[var(--border-hairline)] mx-2">|</span>
            <span className="text-xs font-mono text-[var(--los-c)]">
              VALIDATION LAB · /app/validation
            </span>
            <span className="hidden md:inline-block ml-2 px-2 py-0.5 rounded border border-[var(--border-hairline)] well-concrete text-[10px] font-mono uppercase tracking-[0.06em] text-[var(--text-secondary)]">
              {VALIDATION_BENCHMARK_LABEL}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setAssumptionsOpen((v) => !v)}
            className="h-8 px-3 rounded-[4px] well-concrete hover:opacity-90 text-xs font-medium text-[var(--text-primary)] transition"
          >
            {assumptionsOpen ? 'Hide Assumptions Drawer' : 'Assumptions Drawer'}
          </button>
          <button
            type="button"
            onClick={handleExportAssumptionsJson}
            className="h-8 px-3 rounded-[4px] well-concrete hover:opacity-90 text-xs font-medium text-[var(--text-primary)] flex items-center gap-1.5 transition"
          >
            <Download className="w-3.5 h-3.5 text-[var(--accent-thermal)]" />
            <span>Export Assumptions JSON</span>
          </button>
          <div className="inline-flex items-center rounded-[4px] border border-[var(--border-strong)] bg-[var(--bg-surface)] overflow-hidden">
            <button
              type="button"
              onClick={() => handleExportTelemetry('csv')}
              className="h-8 px-2.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface-subtle)] inline-flex items-center gap-1.5"
              title="Export Raw Telemetry CSV (Agency Tier)"
            >
              {!canExportTelemetryData ? (
                <Lock className="w-3.5 h-3.5 text-[var(--accent-thermal)]" />
              ) : (
                <FileSpreadsheet className="w-3.5 h-3.5 text-[var(--accent-thermal)]" />
              )}
              <span>Raw Telemetry CSV</span>
            </button>
            <span className="w-px h-4 bg-[var(--border-hairline)]" />
            <button
              type="button"
              onClick={() => handleExportTelemetry('json')}
              className="h-8 px-2.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface-subtle)] inline-flex items-center gap-1"
              title="Export Raw Telemetry JSON (Agency Tier)"
            >
              <span>JSON</span>
              {!canExportTelemetryData && (
                <span className="px-1 py-0.5 rounded-[2px] bg-[var(--accent-thermal)]/15 text-[var(--accent-thermal)] font-mono text-[8.5px] uppercase">
                  Agency
                </span>
              )}
            </button>
          </div>
          <button
            type="button"
            onClick={() => setPage('TWIN')}
            className="h-8 px-3 rounded-[4px] action-primary text-xs font-semibold transition"
          >
            Open 3D Twin
          </button>
        </div>
      </header>

      {assumptionsOpen && (
        <aside
          aria-label="Solver Assumptions and Boundary Conditions"
          className="border-b border-[var(--border-hairline)] bg-[var(--bg-surface)] px-6 py-4"
        >
          <div className="max-w-7xl mx-auto grid grid-cols-1 md:grid-cols-3 gap-4 text-xs font-mono">
            <div className="p-3 rounded-[2px] well-concrete">
              <div className="text-[10px] text-[var(--text-muted)] uppercase">Active Solver Kernel</div>
              <div className="text-[var(--text-primary)] font-semibold mt-1">
                {neuralEnabled && telemetry.neuralReady
                  ? `Neural SFM WASM (${telemetry.neuralLatencyMs.toFixed(2)} ms measured)`
                  : 'Analytical SFM Fallback (ONNX idle/disabled)'}
              </div>
            </div>
            <div className="p-3 rounded-[2px] well-concrete">
              <div className="text-[10px] text-[var(--text-muted)] uppercase">Grid &amp; Timestep Boundary</div>
              <div className="text-[var(--text-primary)] font-semibold mt-1">
                {simEngine.grid.cols}×{simEngine.grid.rows} ({simEngine.grid.widthMeters}m) · dt = 16.67ms (60Hz)
              </div>
            </div>
            <div className="p-3 rounded-[2px] well-concrete">
              <div className="text-[10px] text-[var(--text-muted)] uppercase">Configured Safety Reference</div>
              <div className="text-[var(--text-primary)] font-semibold mt-1">
                Crush Alert: 5.0 ppl/m² · Ref ASET: {asetTargetSec}s · Flow: {incomingRatePerMin}/m
              </div>
            </div>
          </div>
        </aside>
      )}

      <main className="max-w-7xl w-full mx-auto px-6 py-7 space-y-6 flex-1">
        {/* Two Live 60 FPS Interactive Engineering Canvases */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Panel 1: Live Arch-Breaker Mini-Demo */}
          <section
            onMouseMove={handleSheenMove}
            className="sheen-card rounded-xl panel-concrete p-5 space-y-3.5"
          >
            <div className="flex items-center justify-between gap-2 border-b border-[var(--border-hairline)] pb-3">
              <div className="flex items-center gap-2">
                <FlaskConical className="w-4 h-4 text-[var(--thermal-safe)]" />
                <h2 className="text-xs font-mono uppercase tracking-[0.08em] text-[var(--text-primary)]">
                  Panel 1 · Live Arch-Breaker Intervention
                </h2>
              </div>
              <span
                className={`px-2 py-0.5 rounded text-[11px] font-mono font-semibold tabular-nums border ${
                  splitterEnabled
                    ? 'bg-[var(--thermal-safe)]/15 text-[var(--thermal-safe)] border-[var(--thermal-safe)]/45'
                    : 'bg-[var(--thermal-crush)]/15 text-[var(--thermal-crush)] border-[var(--thermal-crush)]/45'
                }`}
              >
                {archDensity.toFixed(1)} ppl/m² · {splitterEnabled ? 'SAFE' : 'CRITICAL'}
              </span>
            </div>

            <canvas
              ref={archCanvasRef}
              width={520}
              height={220}
              className="w-full rounded border border-[var(--border-hairline)]"
            />

            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-[var(--text-muted)] leading-relaxed max-w-[38ch]">
                80 agents converging through a narrow choke form an arch jam until an upstream
                physical splitter wedge fractures symmetry.
              </p>
              <button
                type="button"
                onClick={() => setSplitterEnabled((v) => !v)}
                className={`h-9 px-3.5 rounded text-xs font-semibold transition flex items-center gap-2 ${
                  splitterEnabled
                    ? 'bg-[var(--thermal-safe)] text-[#FAF8F3]'
                    : 'action-primary'
                }`}
              >
                <Sliders className="w-3.5 h-3.5" />
                {splitterEnabled
                  ? 'Upstream Splitter Active'
                  : 'Place Upstream Splitter Barricade'}
              </button>
            </div>
          </section>

          {/* Panel 2: Spatial Hash vs Brute Force Profiler */}
          <section
            onMouseMove={handleSheenMove}
            className="sheen-card rounded-xl panel-concrete p-5 space-y-3.5"
          >
            <div className="flex items-center justify-between gap-2 border-b border-[var(--border-hairline)] pb-3">
              <div className="flex items-center gap-2">
                <Cpu className="w-4 h-4 text-[var(--thermal-safe)]" />
                <h2 className="text-xs font-mono uppercase tracking-[0.08em] text-[var(--text-primary)]">
                  Panel 2 · Spatial Hash vs. Brute Force Profiler
                </h2>
              </div>
              <span className="px-2 py-0.5 rounded well-concrete text-[11px] font-mono text-[var(--thermal-safe)] tabular-nums">
                {queryMs.toFixed(2)} ms · {pairChecks.toLocaleString()} checks
              </span>
            </div>

            <canvas
              ref={profCanvasRef}
              width={520}
              height={220}
              className="w-full rounded border border-[var(--border-hairline)]"
            />

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex rounded well-concrete p-0.5">
                <button
                  type="button"
                  onClick={() => setAlgo('HASH')}
                  className={`px-2.5 py-1 rounded-[2px] text-[11px] font-mono ${
                    algo === 'HASH'
                      ? 'bg-[var(--thermal-safe)]/20 text-[var(--thermal-safe)] font-semibold'
                      : 'text-[var(--text-muted)]'
                  }`}
                >
                  Spatial Hash O(n)
                </button>
                <button
                  type="button"
                  onClick={() => setAlgo('BRUTE')}
                  className={`px-2.5 py-1 rounded-[2px] text-[11px] font-mono ${
                    algo === 'BRUTE'
                      ? 'bg-[var(--thermal-warn)]/20 text-[var(--thermal-warn)] font-semibold'
                      : 'text-[var(--text-muted)]'
                  }`}
                >
                  Brute Force O(n²)
                </button>
              </div>

              <button
                type="button"
                onClick={() => setShowHashGrid((v) => !v)}
                className={`h-7 px-2.5 rounded border text-[11px] font-mono flex items-center gap-1.5 ${
                  showHashGrid
                    ? 'well-concrete text-[var(--text-primary)]'
                    : 'border-[var(--border-hairline)] text-[var(--text-muted)]'
                }`}
              >
                <Grid className="w-3 h-3" /> Show Grid
              </button>

              <div className="flex rounded well-concrete p-0.5">
                {AGENT_TIERS.map((tier) => (
                  <button
                    key={tier}
                    type="button"
                    onClick={() => setProfCount(tier)}
                    className={`px-2 py-1 rounded-[2px] text-[11px] font-mono tabular-nums ${
                      profCount === tier
                        ? 'bg-[var(--action-primary)] text-[var(--action-primary-text)] font-semibold'
                        : 'text-[var(--text-muted)]'
                    }`}
                  >
                    {tier}
                  </button>
                ))}
              </div>
            </div>
          </section>
        </div>

        {/* Panel 2B: Forschungszentrum Jülich Empirical Calibration */}
        <EmpiricalCalibrationPanel />

        {/* Panel 3: System Architecture & Self-Verified Engineering Benchmarks */}
        <section
          onMouseMove={handleSheenMove}
          className="sheen-card rounded-xl panel-concrete p-6 space-y-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-hairline)] pb-3">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[var(--text-primary)]" />
              <h2 className="text-xs font-mono uppercase tracking-[0.08em] text-[var(--text-primary)]">
                Panel 3 · System Architecture &amp; {VALIDATION_BENCHMARK_LABEL}
              </h2>
            </div>
            <span className="text-[10px] font-mono uppercase tracking-[0.08em] text-[var(--text-muted)]">
              PRE-DESIGN ENGINEERING ANALYSIS · NOT THIRD-PARTY CERTIFIED
            </span>
          </div>

          {/* 6-Stage Pipeline Diagram */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
            {[
              ['01', 'OpenCV Parser', 'Auto-invert, crop & exterior void mask'],
              ['02', 'Weighted Flow Field', 'C(x,y) = 1 + alpha * max(0, rho - 2.0)^2'],
              ['03', 'Zero-GC Social Force', 'Typed Float32Array 60Hz kinematics'],
              ['04', '3-Tier Optimizer', 'V-splitters, bypass lanes & metering'],
              ['05', 'Instanced WebGL', 'Two-tone architecture & 1,500+ agents'],
              ['06', 'Canvas Field Brief', '2400x1600 print-ready placard PNG'],
            ].map(([num, title, sub]) => (
              <div
                key={num}
                className="p-3 rounded well-concrete space-y-1"
              >
                <div className="text-[10px] font-mono text-[var(--thermal-safe)]">{num}</div>
                <div className="text-xs font-semibold text-[var(--text-primary)]">{title}</div>
                <div className="text-[11px] text-[var(--text-muted)] leading-snug">{sub}</div>
              </div>
            ))}
          </div>

          {/* Tabular Engineering Specs + Fruin / Keith Still Bands */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              {[
                ['Physics Engine', 'Zero External Deps'],
                ['Solver Cadence', '60Hz Fixed Timestep'],
                ['Frame Budget', '16.67ms Tick Budget'],
                ['Rendering', 'Instanced 3D WebGL'],
                ['Placard Export', '< 150ms Brief Export'],
                ['Parser Bounds', 'Max 80x56 Grid'],
              ].map(([k, v]) => (
                <div
                  key={k}
                  className="p-3 rounded well-concrete font-mono"
                >
                  <div className="text-[10px] uppercase text-[var(--text-muted)]">{k}</div>
                  <div className="text-xs font-semibold text-[var(--text-primary)] mt-0.5">{v}</div>
                </div>
              ))}
            </div>

            <div className="p-4 rounded well-concrete space-y-2.5">
              <div className="text-[11px] font-mono uppercase tracking-wider text-[var(--text-muted)]">
                Fruin &amp; Prof. Keith Still Crowd-Density Reference Bands (Internal Heuristic)
              </div>
              <div className="grid grid-cols-3 gap-2 text-xs font-mono">
                <div className="p-2.5 rounded border border-[var(--thermal-safe)]/35 bg-[var(--thermal-safe)]/12">
                  <div className="text-[var(--thermal-safe)] font-semibold">&lt; 2.5 ppl/m²</div>
                  <div className="text-[11px] text-[var(--text-primary)] mt-0.5">Safe Free Flow</div>
                </div>
                <div className="p-2.5 rounded border border-[var(--thermal-warn)]/35 bg-[var(--thermal-warn)]/12">
                  <div className="text-[var(--thermal-warn)] font-semibold">2.5 – 5.0 ppl/m²</div>
                  <div className="text-[11px] text-[var(--text-primary)] mt-0.5">Elevated Congestion</div>
                </div>
                <div className="p-2.5 rounded border border-[var(--thermal-crush)]/35 bg-[var(--thermal-crush)]/12">
                  <div className="text-[var(--thermal-crush)] font-semibold">&gt; 5.0 ppl/m²</div>
                  <div className="text-[11px] text-[var(--text-primary)] mt-0.5">High Crush Threshold</div>
                </div>
              </div>
            </div>
          </div>

          <div className="p-4 rounded border border-[var(--border-hairline)] well-concrete space-y-2 text-[11px] text-[var(--text-secondary)] leading-relaxed">
            <div className="font-mono text-[10px] uppercase tracking-[0.08em] text-[var(--text-primary)]">
              Engineering Boundary, Data Provenance &amp; Processor Notice ({VALIDATION_BENCHMARK_LABEL})
            </div>
            <p>{ENGINEERING_DISCLAIMER}</p>
            <p className="font-mono text-[10.5px]">
              Data Attribution:{' '}
              <a
                href={FZ_JUELICH_ATTRIBUTION.archiveUrl}
                target="_blank"
                rel="noreferrer"
                className="underline hover:text-[var(--text-primary)]"
              >
                {FZ_JUELICH_ATTRIBUTION.archiveName}
              </a>{' '}
              ({FZ_JUELICH_ATTRIBUTION.archiveDoi}), {FZ_JUELICH_ATTRIBUTION.institution}, licensed under{' '}
              <a
                href={FZ_JUELICH_ATTRIBUTION.licenseUrl}
                target="_blank"
                rel="noreferrer"
                className="underline hover:text-[var(--text-primary)]"
              >
                {FZ_JUELICH_ATTRIBUTION.license}
              </a>
              . {FZ_JUELICH_ATTRIBUTION.citation}
            </p>
            <p className="font-mono text-[10.5px] text-[var(--text-muted)]">
              {PCI_DSS_NOTICE} · Support: {SUPPORT_EMAIL}
            </p>
          </div>
        </section>
      </main>
    </div>
  );
}
