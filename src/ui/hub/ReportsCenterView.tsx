import {
  Check,
  Copy,
  Download,
  ExternalLink,
  FileSpreadsheet,
  ImagePlus,
  Lock,
  Printer,
  Share2,
  ShieldAlert,
  Trash2,
  Wrench,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BUDGET_TIER_META,
  buildBomFromDirectives,
  HARDWARE_CATALOG,
} from '../../constants/hardwareCatalog';
import {
  COMPLIANCE_LEGAL_NOTICE,
  ENGINEERING_DISCLAIMER,
  FZ_JUELICH_ATTRIBUTION,
  PCI_DSS_NOTICE,
  SUPPORT_EMAIL,
} from '../../constants/legal';
import {
  PROCUREMENT_DISCLOSURE,
  VENDOR_LAST_VERIFIED_DATE,
  getVendorLinksForHardware,
  validateVendorUrl,
} from '../../constants/vendorCatalog';
import {
  buildGroundCrewDeploymentPlan,
  computeComplianceVenueMetrics,
  sanitizeOrganizationHeader,
} from '../../engine/deploymentPlan';
import { analyzeStructuralThroat } from '../../engine/throatAnalyzer';
import { generateTacticalBriefPNG, triggerBlobDownload } from '../../export/tacticalBrief';
import { downloadRawTelemetryCsv, downloadRawTelemetryJson } from '../../export/telemetryExport';
import { VENUE_PRESETS } from '../../presets/venues';
import { createSharedDossier } from '../../services/api';
import { useEntitlementStore } from '../../store/useEntitlementStore';
import { useProjectStore, VenueScenario } from '../../store/useProjectStore';
import { simEngine, useSimStore } from '../../store/useSimStore';
import { CellType, RerouteDirective, VenueGrid } from '../../types';
import { formatDimensions, formatLength, formatLengthCompact } from '../../utils/units';
import {
  CompliancePacketSection,
  ComplianceTemplateId,
  MartynsTier,
} from '../reports/CompliancePacketSection';
import { LiveMarshalQrCard } from '../reports/LiveMarshalQrCard';
import { Button, ComplianceBadge, MetricReadout } from '../shared';
import { InfoTooltip } from '../shared/InfoTooltip';

type PaperSize = 'A4' | 'LETTER';

function ExecutiveFloorplanPlateSvg({
  grid,
  run,
  directives = [],
}: {
  grid: VenueGrid;
  run: VenueScenario;
  directives?: RerouteDirective[];
}) {
  const unitSystem = useSimStore((s) => s.unitSystem);
  const { cols, rows, cells, widthMeters } = grid;
  const throat = useMemo(() => analyzeStructuralThroat(grid), [grid]);

  const rects = useMemo(() => {
    const out: Array<{ x: number; y: number; fill: string }> = [];
    for (let z = 0; z < rows; z++) {
      for (let x = 0; x < cols; x++) {
        const c = cells[z * cols + x];
        if (c === CellType.WALL) {
          out.push({ x, y: z, fill: '#24262B' });
        } else if (c === CellType.BARRICADE || c === CellType.HAZARD) {
          out.push({ x, y: z, fill: '#C84B24' });
        } else if (c === CellType.SPAWN) {
          out.push({ x, y: z, fill: '#3B4D61' });
        } else if (c === CellType.EXIT) {
          out.push({ x, y: z, fill: '#2E6F5E' });
        }
      }
    }
    return out;
  }, [cols, rows, cells]);

  const directiveAnnotations = useMemo(() => {
    const counters = { a: 0, m: 0, g: 0 };
    return directives.map((d) => {
      let label = d.calloutId;
      if (!label) {
        if (d.type === 'METERING_BAFFLE' || d.type === 'ENTRY_METERING') {
          counters.m += 1;
          label = `M${counters.m}`;
        } else if (d.type === 'BYPASS_GANTRY' || d.type === 'LANE_DIVIDER') {
          counters.g += 1;
          label = `G${counters.g}`;
        } else {
          counters.a += 1;
          label = `A${counters.a}`;
        }
      }
      const isGantry = d.type === 'BYPASS_GANTRY' || d.type === 'LANE_DIVIDER';
      const cellM = grid.widthMeters / Math.max(1, grid.cols);
      const halfSpanCells = Math.max(1.0, ((d.modularLengthM ?? 2.0) / Math.max(0.4, cellM)) * 0.5);
      const dx = Math.cos(d.angleRad ?? 0) * halfSpanCells;
      const dz = Math.sin(d.angleRad ?? 0) * halfSpanCells;
      return {
        label,
        isGantry,
        cx: d.gridX,
        cz: d.gridZ,
        x1: d.gridX - dx,
        z1: d.gridZ - dz,
        x2: d.gridX + dx,
        z2: d.gridZ + dz,
        hasSpan: true,
      };
    });
  }, [directives]);

  const hotX = throat ? (throat.x0 + throat.x1) * 0.5 : cols * 0.5;
  const hotZ = throat ? (throat.z0 + throat.z1) * 0.5 : rows * 0.5;
  const isCritical = run.metrics.peakDensity >= 4.0;
  const isMitigated = run.interventionTier > 0 && run.metrics.peakDensity < 4.0;
  const depthMeters = Math.round((widthMeters * rows) / Math.max(1, cols));

  return (
    <div className="rounded-[4px] border border-[#DFDCD3] bg-[#FCFBF8] overflow-hidden">
      <div className="px-3 py-1.5 border-b border-[#DFDCD3] bg-[#EFECE4] flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono text-[#52504A] tabular-nums">
        <span>
          ORTHOGRAPHIC CAD THERMAL PLATE · {formatDimensions(widthMeters, depthMeters, unitSystem, 0)}
        </span>
        <span>
          PEAK {run.metrics.peakDensity.toFixed(2)} ppl/m² · LOS {run.metrics.worstLos} · TIER{' '}
          {run.interventionTier}
        </span>
      </div>

      <svg
        viewBox={`0 0 ${cols} ${rows}`}
        className="w-full h-auto max-h-[340px] block bg-[#FCFBF8]"
        role="img"
        aria-label={`Executive thermal and geometry floorplan plate for ${grid.name}`}
      >
        <defs>
          <pattern id="plate-grid" width="4" height="4" patternUnits="userSpaceOnUse">
            <path d="M 4 0 L 0 0 0 4" fill="none" stroke="#EAE7DF" strokeWidth="0.16" />
          </pattern>
          <radialGradient id="thermal-hotspot" cx="50%" cy="50%" r="50%">
            {isCritical ? (
              <>
                <stop offset="0%" stopColor="#C83E2B" stopOpacity="0.62" />
                <stop offset="48%" stopColor="#D9822B" stopOpacity="0.34" />
                <stop offset="100%" stopColor="#D9822B" stopOpacity="0" />
              </>
            ) : (
              <>
                <stop offset="0%" stopColor="#2E6F5E" stopOpacity="0.34" />
                <stop offset="60%" stopColor="#3B4D61" stopOpacity="0.14" />
                <stop offset="100%" stopColor="#3B4D61" stopOpacity="0" />
              </>
            )}
          </radialGradient>
        </defs>

        <rect x={0} y={0} width={cols} height={rows} fill="url(#plate-grid)" />

        {/* Thermal congestion / relief contour band */}
        <ellipse
          cx={hotX}
          cy={hotZ}
          rx={isCritical ? 14 : 11}
          ry={isCritical ? 9 : 7}
          fill="url(#thermal-hotspot)"
        />
        {isCritical && (
          <>
            <ellipse
              cx={hotX}
              cy={hotZ}
              rx={10}
              ry={6.2}
              fill="none"
              stroke="#D9822B"
              strokeWidth="0.28"
              strokeDasharray="1 0.8"
            />
            <ellipse
              cx={hotX}
              cy={hotZ}
              rx={5.5}
              ry={3.4}
              fill="none"
              stroke="#C83E2B"
              strokeWidth="0.35"
            />
          </>
        )}

        {/* Mitigated bypass corridor flow trajectories */}
        {isMitigated && (
          <g stroke="#2E6F5E" strokeWidth="0.45" strokeDasharray="1.4 0.9" fill="none" opacity="0.85">
            <path d={`M 6 ${Math.round(rows * 0.25)} Q ${Math.round(cols * 0.45)} ${Math.round(rows * 0.14)}, ${cols - 6} ${Math.round(rows * 0.26)}`} />
            <path d={`M 6 ${Math.round(rows * 0.75)} Q ${Math.round(cols * 0.45)} ${Math.round(rows * 0.86)}, ${cols - 6} ${Math.round(rows * 0.74)}`} />
          </g>
        )}

        {/* Architectural poché walls, entries, and exits */}
        {rects.map((r, i) => (
          <rect key={i} x={r.x} y={r.y} width={1.02} height={1.02} fill={r.fill} />
        ))}

        {/* Minimum structural throat callout */}
        {throat && (
          <g>
            <line
              x1={throat.x0}
              y1={throat.z0}
              x2={throat.x1}
              y2={throat.z1}
              stroke="#C84B24"
              strokeWidth="0.45"
            />
            <rect
              x={Math.min(cols - 16, Math.max(1, hotX + 2))}
              y={Math.max(2, hotZ - 3.2)}
              width={13.5}
              height={3.6}
              rx={0.5}
              fill="#FFFFFF"
              stroke="#DFDCD3"
              strokeWidth="0.25"
            />
            <text
              x={Math.min(cols - 16, Math.max(1, hotX + 2)) + 6.75}
              y={Math.max(2, hotZ - 3.2) + 2.4}
              textAnchor="middle"
              fill="#141413"
              fontSize="2.1"
              fontFamily="JetBrains Mono, monospace"
              fontWeight="600"
            >
              {formatLengthCompact(throat.minThroatMeters, unitSystem, 1).toUpperCase()} THROAT
            </text>
          </g>
        )}

        {/* Deployed hardware callout stamps (A1, M1, G1...) */}
        {directiveAnnotations.map((ann, idx) => {
          const badgeW = Math.max(4.4, ann.label.length * 1.9 + 1.6);
          const bx = Math.min(cols - badgeW - 0.6, Math.max(0.6, ann.cx - badgeW * 0.5));
          const bz = Math.min(rows - 3.6, Math.max(0.6, ann.cz - 3.1));
          const color = ann.isGantry ? '#2E6F5E' : '#C84B24';
          return (
            <g key={`${ann.label}-${idx}`}>
              {ann.hasSpan && (
                <line
                  x1={ann.x1 + 0.5}
                  y1={ann.z1 + 0.5}
                  x2={ann.x2 + 0.5}
                  y2={ann.z2 + 0.5}
                  stroke={color}
                  strokeWidth="0.7"
                  strokeDasharray={ann.isGantry ? '1.1 0.7' : undefined}
                />
              )}
              <circle cx={ann.cx + 0.5} cy={ann.cz + 0.5} r={0.85} fill={color} />
              <rect
                x={bx}
                y={bz}
                width={badgeW}
                height={3.0}
                rx={0.5}
                fill="#141413"
                stroke={color}
                strokeWidth="0.28"
              />
              <text
                x={bx + badgeW * 0.5}
                y={bz + 2.15}
                textAnchor="middle"
                fill="#FFFFFF"
                fontSize="2.0"
                fontFamily="JetBrains Mono, monospace"
                fontWeight="700"
              >
                {ann.label}
              </text>
            </g>
          );
        })}
      </svg>

      <div className="px-3 py-1.5 border-t border-[#DFDCD3] bg-[#FFFFFF] flex flex-wrap items-center gap-4 text-[10px] font-mono text-[#52504A]">
        <span className="flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 bg-[#24262B] inline-block" /> Wall / Poché
        </span>
        <span className="flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 bg-[#3B4D61] inline-block" /> Entry
        </span>
        <span className="flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 bg-[#2E6F5E] inline-block" /> Exit / Bypass
        </span>
        {directiveAnnotations.length > 0 && (
          <span className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 bg-[#C84B24] inline-block" /> Staged Hardware (A/M/G Callouts)
          </span>
        )}
        <span className="flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-[#C83E2B] inline-block" /> Critical Density (≥4.0 ppl/m²)
        </span>
      </div>
    </div>
  );
}

/**
 * /app/reports (CF-06): Audit Dossier Center.
 * Renders strictly from the selected Saved Run Manifest (immutable against lens/playback),
 * places outcome, assumptions, deviations, and boundary notice BEFORE technical details,
 * separates A4/Letter Print-PDF vs PNG export, and guards local-only link sharing.
 */
export function ReportsCenterView() {
  const projects = useProjectStore((s) => s.projects);
  const activeProjectId = useProjectStore((s) => s.activeProjectId);
  const selectedReportScenarioId = useProjectStore((s) => s.selectedReportScenarioId);
  const setSelectedReportScenarioId = useProjectStore((s) => s.setSelectedReportScenarioId);
  const unitSystem = useSimStore((s) => s.unitSystem);
  const activePresetId = useSimStore((s) => s.activePresetId);
  const liveTelemetry = useSimStore((s) => s.telemetry);
  const liveCrowdRange = useSimStore((s) => s.crowdRange);
  const liveBudgetTier = useSimStore((s) => s.budgetTier);
  const liveSnapshotDataUrl = useSimStore((s) => s.liveSnapshotDataUrl);
  const liveOptimizerMode = useSimStore((s) => s.optimizerMode);
  const liveManualVerification = useSimStore((s) => s.manualVerification);
  const liveCrushExposureSec = useSimStore((s) => s.crushExposureSec);
  const liveAsetTargetSec = useSimStore((s) => s.asetTargetSec);
  const liveIncomingRatePerMin = useSimStore((s) => s.incomingRatePerMin);
  const liveGridVersion = useSimStore((s) => s.gridVersion);
  const user = useSimStore((s) => s.user);
  const openAuthModal = useSimStore((s) => s.openAuthModal);
  const cleanDossierEntitled = useEntitlementStore((s) =>
    Boolean(s.limits.canAccessCompliancePackets ?? s.limits.compliance_packets ?? s.limits.clean_dossier)
  );
  const canUseFullByoiAndThreshold = useEntitlementStore((s) =>
    Boolean(s.limits.canUseFullByoiAndThreshold ?? s.limits.byoi_and_threshold ?? s.limits.clean_dossier)
  );
  const canShareReviewLinks = useEntitlementStore((s) =>
    Boolean(s.limits.canShareReviewLinks ?? s.limits.share_review_links)
  );
  const canWhiteLabelBrand = useEntitlementStore((s) =>
    Boolean(s.limits.canWhiteLabelBrand ?? s.limits.white_label_dossier)
  );
  const canExportTelemetryData = useEntitlementStore((s) =>
    Boolean(s.limits.canExportTelemetryData ?? s.limits.export_telemetry_data)
  );
  const currency = useEntitlementStore((s) => s.currency);
  const setCurrency = useEntitlementStore((s) => s.setCurrency);
  const openUpgradeModal = useEntitlementStore((s) => s.openUpgradeModal);
  const liveTelemetryHistory = useSimStore((s) => s.telemetryHistory);
  const liveDensityHistory = useSimStore((s) => s.densityHistory);

  const activeProj = projects.find((p) => p.id === activeProjectId) ?? projects[0];
  const project =
    (activeProj?.presetId === activePresetId
      ? activeProj
      : projects.find((p) => p.presetId === activePresetId)) ?? activeProj;

  const liveTwinScenario: VenueScenario = useMemo(() => {
    const realism = liveTelemetry.realism;
    const hasManual = simEngine.directives.some((d) => d.id.startsWith('manual-'));
    const livePeakRaw =
      liveManualVerification?.placedPeakPplM2 ??
      realism?.verifiedPeakPplM2 ??
      liveTelemetry.peakDensity;
    const livePeak = Math.max(0.1, Number(livePeakRaw.toFixed(2)));
    const worstLos: VenueScenario['metrics']['worstLos'] =
      livePeak < 0.7
        ? 'A'
        : livePeak < 1.3
        ? 'B'
        : livePeak < 2.2
        ? 'C'
        : livePeak < 3.2
        ? 'D'
        : livePeak < 4.2
        ? 'E'
        : 'F';
    const liveDirectives = simEngine.directives.map((d) => ({ ...d }));
    const liveBom =
      realism?.hardwareBom && realism.hardwareBom.length > 0
        ? realism.hardwareBom
        : liveDirectives.length > 0
        ? buildBomFromDirectives(liveDirectives)
        : [];
    const liveSafeCap = realism?.safeCapacity ?? simEngine.lastSafeCapacity ?? null;
    const liveUpgradeDelta = realism?.upgradeDelta ?? simEngine.lastUpgradeDelta ?? null;
    const liveChaos = realism?.chaosAudit ?? simEngine.lastChaosAudit ?? null;
    const liveStatus: VenueScenario['metrics']['status'] =
      livePeak >= 5.0 || worstLos === 'F'
        ? 'FAIL'
        : livePeak >= 3.0 || (liveSafeCap?.exceedsSafeThreshold ?? false)
        ? 'WARN'
        : 'PASS';

    const modeSuffix = hasManual
      ? 'Manual Placement'
      : simEngine.activeTier > 0
      ? liveOptimizerMode === 'byoi'
        ? 'BYOI Layout'
        : 'Recommended Layout'
      : 'Baseline';

    const matchingSavedSnapshot =
      project.presetId === activePresetId
        ? project.scenarios.find((s) => s.id === project.activeScenarioId)?.snapshotDataUrl ?? null
        : null;

    return {
      id: '__LIVE_TWIN__',
      name: `Active Twin Session (Live · ${modeSuffix})`,
      createdAt: new Date().toISOString(),
      seed: realism?.seedUsed ?? 1337,
      isImmutableBaseline: false,
      isSampleBenchmark: false,
      interventionTier: simEngine.activeTier,
      failedExitId: simEngine.failedExitInfo?.exitId ?? null,
      blockedExitLabel: simEngine.failedExitInfo ? `Exit #${simEngine.failedExitInfo.exitId}` : null,
      customBarriers: [],
      geometryRevision: `live-v${liveGridVersion}`,
      calibratedWidthMeters: simEngine.grid.widthMeters,
      demandRatePerMin: Math.max(liveIncomingRatePerMin, liveCrowdRange[1], liveTelemetry.targetPeople),
      demandProfileLabel: `${Math.max(liveCrowdRange[1], liveIncomingRatePerMin).toLocaleString()} surge target`,
      solverKernel: liveTelemetry.neuralEnabled ? 'Neural SFM ONNX WASM' : 'Analytical SFM WASM',
      interventionTimestampSec: Math.round(liveTelemetry.elapsedSec),
      minThroatMeters: analyzeStructuralThroat(simEngine.grid)?.minThroatMeters ?? null,
      isLocalOnly: true,
      snapshotDataUrl: liveSnapshotDataUrl ?? matchingSavedSnapshot,
      directives: liveDirectives,
      hardwareBom: liveBom,
      safeCapacity: liveSafeCap,
      upgradeDelta: liveUpgradeDelta,
      chaosAudit: liveChaos,
      budgetTier: liveBudgetTier,
      optimizerMode: liveOptimizerMode,
      metrics: {
        peakDensity: livePeak,
        worstLos,
        crushExposureSec: liveCrushExposureSec,
        rsetSec: null,
        asetTargetSec: liveAsetTargetSec,
        throughputPerMin: liveTelemetry.throughputPerMin,
        status: liveStatus,
      },
    };
  }, [
    activePresetId,
    liveAsetTargetSec,
    liveBudgetTier,
    liveCrowdRange,
    liveCrushExposureSec,
    liveGridVersion,
    liveIncomingRatePerMin,
    liveManualVerification,
    liveOptimizerMode,
    liveSnapshotDataUrl,
    liveTelemetry,
    project,
  ]);

  const savedRuns = useMemo(
    () => [liveTwinScenario, ...project.scenarios],
    [liveTwinScenario, project.scenarios]
  );
  const activeRun =
    savedRuns.find((s) => s.id === selectedReportScenarioId) ??
    liveTwinScenario;
  const isLiveTwinActive = activeRun.id === '__LIVE_TWIN__';
  const displayVenueName = isLiveTwinActive ? simEngine.grid.name : project.name;
  const baselineRun =
    savedRuns.find((s) => s.isImmutableBaseline) ?? project.scenarios[0];
  const baselinePeakDisplay = isLiveTwinActive
    ? liveManualVerification?.baselinePeakPplM2 ??
      liveTelemetry.realism?.baselinePeakPplM2 ??
      (project.presetId === activePresetId ? baselineRun?.metrics.peakDensity : null) ??
      activeRun.metrics.peakDensity
    : baselineRun?.metrics.peakDensity ?? activeRun.metrics.peakDensity;

  const [paperSize, setPaperSize] = useState<PaperSize>('A4');
  const [complianceTemplate, setComplianceTemplate] = useState<ComplianceTemplateId>(
    currency === 'INR' ? 'india_noc' : 'global_insurance'
  );
  const [templatePickedManually, setTemplatePickedManually] = useState(false);
  const [martynsTier, setMartynsTier] = useState<MartynsTier>('enhanced');
  const [agencyHeaderInput, setAgencyHeaderInput] = useState('');
  const [clientNameInput, setClientNameInput] = useState('');
  const [eventDateRefInput, setEventDateRefInput] = useState('');
  const [firmLogoDataUrl, setFirmLogoDataUrl] = useState<string | null>(null);
  const [logoError, setLogoError] = useState<string | null>(null);
  const logoInputRef = useRef<HTMLInputElement>(null);
  const [shareBusy, setShareBusy] = useState(false);
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const [shareCopied, setShareCopied] = useState(false);
  const [shareError, setShareError] = useState<string | null>(null);
  const [pngBlob, setPngBlob] = useState<Blob | null>(null);

  useEffect(() => {
    if (!templatePickedManually) {
      setComplianceTemplate(currency === 'INR' ? 'india_noc' : 'global_insurance');
    }
  }, [currency, templatePickedManually]);
  const [pngName, setPngName] = useState('venue-safety-dossier.png');
  const [pngError, setPngError] = useState<string | null>(null);
  const [retrySeq] = useState(0);

  const previewGrid = useMemo(() => {
    if (isLiveTwinActive || (project.presetId === activePresetId && simEngine.grid.id === project.presetId)) {
      return simEngine.grid;
    }
    const matched = VENUE_PRESETS.find((p) => p.id === project.presetId);
    if (matched) return matched;
    return simEngine.grid;
  }, [isLiveTwinActive, project.presetId, activePresetId, liveTelemetry.activeTier, liveTelemetry.elapsedSec, liveGridVersion]);

  const useLiveTwinFallback = isLiveTwinActive;

  const effectiveDirectives = useMemo(() => {
    if (activeRun?.directives && activeRun.directives.length > 0) return activeRun.directives;
    if (useLiveTwinFallback) return simEngine.directives;
    return [];
  }, [activeRun?.id, activeRun?.directives, useLiveTwinFallback, liveTelemetry.directives.length]);

  const effectiveBom = useMemo(() => {
    if (activeRun?.hardwareBom && activeRun.hardwareBom.length > 0) return activeRun.hardwareBom;
    if (useLiveTwinFallback && liveTelemetry.realism?.hardwareBom) {
      return liveTelemetry.realism.hardwareBom;
    }
    return [];
  }, [activeRun?.id, activeRun?.hardwareBom, useLiveTwinFallback, liveTelemetry.realism?.hardwareBom]);

  const effectiveSafeCapacity =
    activeRun?.safeCapacity ??
    (useLiveTwinFallback ? liveTelemetry.realism?.safeCapacity ?? null : null);

  const effectiveChaosAudit =
    activeRun?.chaosAudit ??
    (isLiveTwinActive || project.presetId === activePresetId ? liveTelemetry.realism?.chaosAudit ?? null : null);

  const effectiveBudgetTier = activeRun?.budgetTier ?? liveBudgetTier;

  const deploymentPlan = useMemo(
    () =>
      buildGroundCrewDeploymentPlan({
        grid: previewGrid,
        directives: effectiveDirectives,
        bom: effectiveBom,
        safeCapacity: effectiveSafeCapacity,
        targetDemand: Math.max(
          Math.round(activeRun?.demandRatePerMin ?? 0),
          liveCrowdRange[1],
          useLiveTwinFallback ? liveTelemetry.activePeople : 0
        ),
        unitSystem,
        budgetTier: effectiveBudgetTier,
      }),
    [
      previewGrid,
      effectiveDirectives,
      effectiveBom,
      effectiveSafeCapacity,
      activeRun?.demandRatePerMin,
      liveCrowdRange,
      useLiveTwinFallback,
      liveTelemetry.activePeople,
      unitSystem,
      effectiveBudgetTier,
    ]
  );

  const totalRentInr = useMemo(
    () => deploymentPlan.bom.reduce((acc, l) => acc + (l.rentInrSubtotal ?? 0), 0),
    [deploymentPlan.bom]
  );
  const totalBuyInr = useMemo(
    () => deploymentPlan.bom.reduce((acc, l) => acc + (l.buyInrSubtotal ?? 0), 0),
    [deploymentPlan.bom]
  );
  const totalRentUsd = useMemo(
    () => deploymentPlan.bom.reduce((acc, l) => acc + (l.rentUsdSubtotal ?? 0), 0),
    [deploymentPlan.bom]
  );
  const totalBuyUsd = useMemo(
    () => deploymentPlan.bom.reduce((acc, l) => acc + (l.buyUsdSubtotal ?? 0), 0),
    [deploymentPlan.bom]
  );
  const targetDemandValue = Math.max(
    Math.round(activeRun?.demandRatePerMin ?? 0),
    liveCrowdRange[1],
    useLiveTwinFallback ? liveTelemetry.activePeople : 0,
    600
  );
  const sanitizedFirmName = useMemo(
    () => (canWhiteLabelBrand ? sanitizeOrganizationHeader(agencyHeaderInput) : ''),
    [agencyHeaderInput, canWhiteLabelBrand]
  );
  const sanitizedClientName = useMemo(
    () => (canWhiteLabelBrand ? sanitizeOrganizationHeader(clientNameInput) : ''),
    [clientNameInput, canWhiteLabelBrand]
  );
  const sanitizedEventDateRef = useMemo(
    () => (canWhiteLabelBrand ? sanitizeOrganizationHeader(eventDateRefInput) : ''),
    [eventDateRefInput, canWhiteLabelBrand]
  );
  const activeFirmLogo = canWhiteLabelBrand ? firmLogoDataUrl : null;

  const handleFirmLogoFile = async (file: File) => {
    setLogoError(null);
    if (!canWhiteLabelBrand) {
      openUpgradeModal(
        'White-Label Firm Logo & Cover Branding unlock with Consultant / Agency ($39/mo · ₹2,499/mo).',
        'agency_monthly'
      );
      return;
    }
    if (file.size > 150 * 1024) {
      setLogoError('Firm logo must be 150 KB or smaller (PNG, WebP, or clean SVG).');
      return;
    }
    const allowedTypes = new Set(['image/png', 'image/webp', 'image/svg+xml']);
    if (!allowedTypes.has(file.type)) {
      setLogoError('Only PNG, WebP, or SVG logos are permitted.');
      return;
    }
    if (file.type === 'image/svg+xml') {
      const svgText = await file.text();
      const forbidden = /(<\s*script|javascript:|vbscript:|on[a-z]+\s*=|<\s*foreignobject|<\s*iframe|<\s*object|<\s*embed)/i;
      if (!svgText.toLowerCase().includes('<svg') || forbidden.test(svgText)) {
        setLogoError('Unsafe SVG content rejected.');
        return;
      }
      const bytes = new TextEncoder().encode(svgText);
      let bin = '';
      for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
      setFirmLogoDataUrl(`data:image/svg+xml;base64,${btoa(bin)}`);
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : null;
      if (!result || !/^data:image\/(png|webp);base64,/i.test(result)) {
        setLogoError('Invalid PNG or WebP logo file.');
        return;
      }
      setFirmLogoDataUrl(result);
    };
    reader.onerror = () => setLogoError('Unable to read logo file.');
    reader.readAsDataURL(file);
  };
  const complianceMetrics = useMemo(
    () =>
      computeComplianceVenueMetrics({
        grid: previewGrid,
        layoutRows: deploymentPlan.layoutRows,
        targetDemand: targetDemandValue,
        chaosAudit: effectiveChaosAudit,
      }),
    [previewGrid, deploymentPlan.layoutRows, targetDemandValue, effectiveChaosAudit]
  );

  useEffect(() => {
    setMartynsTier(targetDemandValue >= 800 ? 'enhanced' : 'standard');
  }, [targetDemandValue]);

  useEffect(() => {
    if (!activeRun) return;
    let cancelled = false;
    setPngError(null);
    void generateTacticalBriefPNG({
      grid: previewGrid,
      densityGrid: simEngine.densityGrid,
      telemetry: {
        activePeople: Math.round(activeRun.demandRatePerMin ?? 780),
        targetPeople: Math.round(activeRun.demandRatePerMin ?? 780),
        densityScale: 1,
        peakDensity: activeRun.metrics.peakDensity,
        crushRiskPct: activeRun.metrics.peakDensity >= 5.0 ? 82 : 8,
        avgTransitSec: activeRun.metrics.rsetSec ?? 0,
        breakingPointPeople: activeRun.metrics.peakDensity >= 5.0 ? 640 : null,
        activeTier: activeRun.interventionTier,
        hotspot: null,
        directives: effectiveDirectives,
        dispatchOrders: activeRun.eventTimeline?.map((e) => e.message) ?? [],
        throughputPerMin: activeRun.metrics.throughputPerMin ?? 520,
        hazardCount: activeRun.customBarriers.length,
        dynamicHazardPos: null,
        simulationMode: 'INFLOW',
        exitedCount: 0,
        initialAreaCrowd: 0,
        elapsedSec: activeRun.interventionTimestampSec ?? 0,
        meanSpeedMps: 1.28,
        meanDensity: activeRun.metrics.peakDensity * 0.55,
        neuralEnabled: true,
        neuralReady: true,
        neuralLatencyMs: 0.42,
      },
      baselinePeakBeforeFix: baselinePeakDisplay,
      incomingRatePerMin: activeRun.demandRatePerMin ?? 780,
      rerouteActive: activeRun.interventionTier > 0 || effectiveDirectives.length > 0,
      crushExposureSec: activeRun.metrics.crushExposureSec,
      rsetSec: activeRun.metrics.rsetSec,
      asetTargetSec: activeRun.metrics.asetTargetSec,
      blockedExitTested: activeRun.failedExitId !== null,
      failedExitId: activeRun.failedExitId,
      eventLog:
        activeRun.eventTimeline?.map((e, i) => ({
          id: String(i),
          simTime: e.simTime,
          message: e.message,
          level: (e.level as 'info' | 'warning' | 'critical') ?? 'info',
        })) ?? [],
    }).then((out) => {
      if (cancelled) return;
      setPngBlob(out.blob);
      setPngName(out.fileName);
    }).catch((err) => {
      if (cancelled) return;
      setPngError(err instanceof Error ? err.message : 'Unable to generate PNG plate.');
    });
    return () => {
      cancelled = true;
    };
  }, [
    activeRun?.id,
    activeRun?.metrics.peakDensity,
    activeRun?.snapshotDataUrl,
    baselinePeakDisplay,
    currency,
    effectiveDirectives.length,
    retrySeq,
  ]);

  if (!activeRun) {
    return (
      <div className="h-full flex items-center justify-center bg-[var(--bg-canvas)] p-8">
        <div className="rounded-[4px] panel-concrete p-8 text-center text-xs text-[var(--text-secondary)]">
          No saved simulation runs available for this venue. Save a run from 3D Twin first.
        </div>
      </div>
    );
  }

  const rsetMargin =
    activeRun.metrics.rsetSec !== null
      ? activeRun.metrics.asetTargetSec - activeRun.metrics.rsetSec
      : null;

  const badgeVariant =
    activeRun.metrics.status === 'PASS'
      ? 'PASS'
      : activeRun.metrics.status === 'FAIL'
      ? 'FAIL'
      : activeRun.metrics.status === 'WARN'
      ? 'WARN'
      : activeRun.metrics.status === 'NOT_ASSESSED'
      ? 'NOT_ASSESSED'
      : 'DRAFT';

  const statusText =
    activeRun.metrics.status === 'NOT_ASSESSED'
      ? 'NOT ASSESSED'
      : activeRun.metrics.status === 'PASS'
      ? `PASS (MODELED) · +${rsetMargin ?? 0}s MARGIN`
      : `${activeRun.metrics.status} · LOS ${activeRun.metrics.worstLos}`;

  const handleCopyShareableReviewLink = async () => {
    setShareError(null);
    if (!canShareReviewLinks) {
      openUpgradeModal(
        'Shareable Client Review Links (/review/:token) & White-Label Branding unlock with Consultant / Agency ($39/mo · ₹2,499/mo).',
        'agency_monthly'
      );
      return;
    }
    if (!user) {
      openAuthModal('REPORTS', 'Sign in with your Agency account to generate a shareable client review link.');
      return;
    }
    setShareBusy(true);
    try {
      const templateLabel =
        complianceTemplate === 'india_noc'
          ? 'India — Police NOC & NDMA Bandobast Submission'
          : complianceTemplate === 'uk_martyns_law'
          ? `UK — Martyn's Law Readiness (${martynsTier === 'standard' ? 'Standard 200–799' : 'Enhanced 800+'})`
          : 'Global — Event Insurance & Egress Dossier';

      const created = await createSharedDossier({
        firm_name: sanitizedFirmName,
        client_name: sanitizedClientName,
        event_date_ref: sanitizedEventDateRef,
        firm_logo_data_url: activeFirmLogo,
        venue_name: displayVenueName,
        scenario_name: activeRun.name,
        seed: activeRun.seed,
        compliance_template: complianceTemplate,
        martyns_tier: martynsTier,
        unit_system: unitSystem,
        currency,
        peak_density_before: Number(baselinePeakDisplay.toFixed(2)),
        peak_density_after: Number(activeRun.metrics.peakDensity.toFixed(2)),
        worst_los: activeRun.metrics.worstLos,
        rset_sec: activeRun.metrics.rsetSec,
        aset_target_sec: activeRun.metrics.asetTargetSec,
        safe_capacity_ceiling: effectiveSafeCapacity?.maxSafeThreshold ?? deploymentPlan.safeThresholdPeople,
        comfortable_capacity:
          effectiveSafeCapacity?.comfortableCapacity ?? deploymentPlan.comfortableCapacityPeople,
        target_demand: targetDemandValue,
        resilience_score: effectiveChaosAudit?.resilienceScore ?? null,
        resilience_grade: effectiveChaosAudit?.grade ?? null,
        resilience_summary: effectiveChaosAudit?.summary ?? null,
        chaos_scenarios: (effectiveChaosAudit?.scenarios ?? []).map((sc) => ({
          title: sc.title,
          shock_summary: sc.shockSummary,
          peak_density: sc.peakDensityPplM2,
          crush_exposure_sec: sc.crushExposureSec,
          status: sc.status,
        })),
        compliance_summary: {
          template_label: templateLabel,
          net_usable_area_m2: complianceMetrics.netUsableAreaM2,
          aggregate_exit_width_m: complianceMetrics.aggregateExitWidthM,
          egress_capacity_ppm: complianceMetrics.totalEgressCapacityPpm,
          notes: [
            `Physical Zero Datum: ${deploymentPlan.anchorDatum.label}`,
            `Safe Gate-Hold Redline: ${deploymentPlan.safeThresholdPeople.toLocaleString()} occupants (<=3.5 ppl/m²)`,
          ],
        },
        bom_summary: deploymentPlan.bom.map((b) => ({
          hardware_name: HARDWARE_CATALOG[b.hardwareId].name,
          rating: HARDWARE_CATALOG[b.hardwareId].structuralRatingLabel,
          quantity: b.quantity,
          callouts: b.calloutIds,
          rent_subtotal: currency === 'INR' ? b.rentInrSubtotal : b.rentUsdSubtotal,
          buy_subtotal: currency === 'INR' ? b.buyInrSubtotal : b.buyUsdSubtotal,
        })),
        snapshot_thumbnail_url: activeRun.snapshotDataUrl ?? null,
        ttl_days: 30,
      });

      const fullUrl =
        typeof window !== 'undefined' && window.location.origin
          ? `${window.location.origin}${created.review_path}`
          : created.review_path;
      setShareUrl(fullUrl);
      try {
        await navigator.clipboard.writeText(fullUrl);
        setShareCopied(true);
        setTimeout(() => setShareCopied(false), 2600);
      } catch {
        // clipboard may be unavailable in headless contexts; shareUrl banner still shows link
      }
    } catch (err) {
      setShareError(err instanceof Error ? err.message : 'Unable to generate shareable review link.');
    } finally {
      setShareBusy(false);
    }
  };

  const handleExportRawTelemetry = (fmt: 'csv' | 'json') => {
    if (!canExportTelemetryData) {
      openUpgradeModal(
        'Raw Telemetry Export (CSV / JSON density curve, Chaos Audit & barrier coordinates) unlocks with Consultant / Agency ($39/mo · ₹2,499/mo).',
        'agency_monthly'
      );
      return;
    }
    const exportInput = {
      venueName: displayVenueName,
      scenarioName: activeRun.name,
      seed: activeRun.seed,
      grid: previewGrid,
      telemetryHistory: isLiveTwinActive ? liveTelemetryHistory : [],
      densityHistory: isLiveTwinActive ? liveDensityHistory : [],
      seriesFallback: activeRun.metrics.series,
      chaosAudit: effectiveChaosAudit,
      directives: effectiveDirectives,
      layoutRows: deploymentPlan.layoutRows,
    };
    if (fmt === 'csv') downloadRawTelemetryCsv(exportInput);
    else downloadRawTelemetryJson(exportInput);
  };

  return (
    <div className="h-full overflow-y-auto bg-[var(--bg-canvas)] p-4 sm:p-6 xl:p-8 print:h-auto print:overflow-visible print:p-0 print:bg-[#FFFFFF]">
      <div className="max-w-[1440px] mx-auto space-y-6 print:space-y-4">
        <header className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--border-hairline)] pb-5 print:hidden">
          <div className="space-y-1">
            <div className="text-[11px] font-mono uppercase tracking-[0.10em] text-[var(--accent-thermal)]">
              AUDIT DOSSIER CENTER · IMMUTABLE SAVED MANIFEST PREVIEW
            </div>
            <h1 className="text-2xl font-semibold tracking-[-0.03em] text-[var(--text-primary)]">
              Safety Review Dossier — {displayVenueName}
            </h1>
            <p className="text-xs font-mono text-[var(--text-secondary)]">
              Scenario: {activeRun.name} · Seed #{activeRun.seed} · Rev {activeRun.geometryRevision ?? 'v1.0'} · Solver {activeRun.solverKernel ?? 'Neural SFM ONNX WASM'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Vendor currency reactive switch */}
            <div
              role="group"
              aria-label="Vendor pricing currency"
              className="flex rounded-[2px] well-concrete p-0.5 text-[11px] font-mono"
            >
              {(['USD', 'INR'] as const).map((cur) => (
                <button
                  key={cur}
                  type="button"
                  onClick={() => setCurrency(cur)}
                  className={`px-2 py-1 rounded-[2px] transition ${
                    currency === cur
                      ? 'bg-[var(--action-primary)] text-[var(--action-primary-text)] font-semibold'
                      : 'text-[var(--text-muted)]'
                  }`}
                >
                  {cur === 'INR' ? '₹ INR' : '$ USD'}
                </button>
              ))}
            </div>

            {/* Paper format switch */}
            <div
              role="group"
              aria-label="Print sheet paper size"
              className="flex rounded-[2px] well-concrete p-0.5 text-[11px] font-mono"
            >
              {(['A4', 'LETTER'] as const).map((sz) => (
                <button
                  key={sz}
                  type="button"
                  onClick={() => setPaperSize(sz)}
                  className={`px-2.5 py-1 rounded-[2px] transition ${
                    paperSize === sz
                      ? 'bg-[var(--accent-primary)] text-[var(--action-primary-text)] font-semibold'
                      : 'text-[var(--text-muted)]'
                  }`}
                >
                  {sz}
                </button>
              ))}
            </div>

            <Button
              intent="ghost"
              disabled={shareBusy}
              onClick={() => void handleCopyShareableReviewLink()}
              title={
                canShareReviewLinks
                  ? 'Generate a 30-day zero-login read-only client review link (/review/:token)'
                  : 'Consultant / Agency tier feature — share read-only /review/:token client links'
              }
              className="h-9 px-3"
            >
              {!canShareReviewLinks ? (
                <Lock className="w-3.5 h-3.5 text-[var(--accent-thermal)]" />
              ) : shareCopied ? (
                <Check className="w-3.5 h-3.5 text-[var(--status-pass)]" />
              ) : (
                <Share2 className="w-3.5 h-3.5 text-[var(--accent-thermal)]" />
              )}
              <span>
                {shareBusy
                  ? 'Creating Link...'
                  : shareCopied
                  ? 'Copied Review Link'
                  : 'Copy Shareable Review Link'}
              </span>
              {!canShareReviewLinks && (
                <span className="px-1.5 py-0.5 rounded-[2px] bg-[var(--accent-thermal)]/15 text-[var(--accent-thermal)] font-mono text-[9px] uppercase">
                  Agency
                </span>
              )}
            </Button>

            <div className="inline-flex items-center rounded-[4px] border border-[var(--border-strong)] bg-[var(--bg-surface)] overflow-hidden">
              <button
                type="button"
                onClick={() => handleExportRawTelemetry('csv')}
                className="h-9 px-2.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface-subtle)] inline-flex items-center gap-1.5"
                title="Export per-second density curve, Chaos Audit & barrier coordinates (CSV)"
              >
                {!canExportTelemetryData ? (
                  <Lock className="w-3.5 h-3.5 text-[var(--accent-thermal)]" />
                ) : (
                  <FileSpreadsheet className="w-3.5 h-3.5 text-[var(--accent-thermal)]" />
                )}
                <span>Telemetry CSV</span>
              </button>
              <span className="w-px h-5 bg-[var(--border-hairline)]" />
              <button
                type="button"
                onClick={() => handleExportRawTelemetry('json')}
                className="h-9 px-2.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface-subtle)] inline-flex items-center gap-1"
                title="Export raw engineering telemetry JSON"
              >
                <span>JSON</span>
                {!canExportTelemetryData && (
                  <span className="px-1 py-0.5 rounded-[2px] bg-[var(--accent-thermal)]/15 text-[var(--accent-thermal)] font-mono text-[8.5px] uppercase">
                    Agency
                  </span>
                )}
              </button>
            </div>

            <Button
              intent="ghost"
              className="h-9 px-3.5"
              onClick={() => {
                if (!cleanDossierEntitled) {
                  openUpgradeModal(
                    'Clean Unwatermarked PDF Dossier & Permit Packet unlocks with ₹399 Event Pass ($9) or ₹200/mo Venue Pro.',
                    'event_pass'
                  );
                  return;
                }
                if (!user) {
                  openAuthModal('REPORTS', 'Sign in to export clean unwatermarked PDF safety dossiers.');
                  return;
                }
                window.print();
              }}
            >
              {!cleanDossierEntitled ? (
                <Lock className="w-3.5 h-3.5 text-[var(--accent-thermal)]" />
              ) : (
                <Printer className="w-3.5 h-3.5" />
              )}
              <span>Export Clean PDF ({paperSize})</span>
            </Button>

            <Button
              intent="primary"
              className="h-9 px-4"
              disabled={!pngBlob}
              onClick={() => pngBlob && triggerBlobDownload(pngBlob, pngName)}
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download Field Brief PNG</span>
            </Button>
          </div>
        </header>

        {(shareUrl || shareError) && (
          <div
            className={`p-3 rounded-[4px] border text-xs flex flex-wrap items-center justify-between gap-2 print:hidden ${
              shareError
                ? 'border-[var(--status-fail)]/45 bg-[var(--status-fail-bg)] text-[var(--status-fail)]'
                : 'border-[var(--status-pass)]/45 bg-[var(--status-pass-bg)]/55 text-[var(--text-primary)]'
            }`}
          >
            {shareError ? (
              <span>{shareError}</span>
            ) : (
              <>
                <div className="font-mono text-[11px] break-all">
                  <strong>Client Review Link Ready (30d · Zero Login):</strong> {shareUrl}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      if (!shareUrl) return;
                      void navigator.clipboard.writeText(shareUrl).then(() => {
                        setShareCopied(true);
                        setTimeout(() => setShareCopied(false), 2000);
                      });
                    }}
                    className="px-2.5 py-1 rounded-[3px] well-concrete text-[11px] font-mono inline-flex items-center gap-1"
                  >
                    <Copy className="w-3 h-3" />
                    <span>{shareCopied ? 'Copied' : 'Copy'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (!shareUrl) return;
                      const urlObj = new URL(shareUrl);
                      window.history.pushState(null, '', urlObj.pathname);
                      window.dispatchEvent(new PopStateEvent('popstate'));
                    }}
                    className="px-2.5 py-1 rounded-[3px] action-primary text-[11px] font-semibold inline-flex items-center gap-1"
                  >
                    <span>Open Review Route</span>
                    <ExternalLink className="w-3 h-3" />
                  </button>
                </div>
              </>
            )}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start print:block">
          {/* Saved Run List (CF-06) */}
          <aside className="lg:col-span-4 rounded-[4px] panel-concrete p-4 space-y-3 print:hidden" aria-label="Saved runs">
            <div className="text-[10.5px] font-mono uppercase tracking-[0.08em] text-[var(--text-muted)]">
              SAVED RUN MANIFESTS ({savedRuns.length})
            </div>
            <div className="space-y-2">
              {savedRuns.map((run) => {
                const selected = run.id === activeRun.id;
                return (
                  <button
                    key={run.id}
                    type="button"
                    onClick={() => setSelectedReportScenarioId(run.id)}
                    className={`w-full text-left p-3 rounded-[4px] border transition space-y-1 ${
                      selected
                        ? 'border-[var(--accent-thermal)] bg-[var(--bg-surface-subtle)]'
                        : 'border-[var(--border-hairline)] well-concrete hover:border-[var(--border-strong)]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[var(--text-primary)] truncate">
                        {run.name}
                      </span>
                      <span className="text-[10px] font-mono text-[var(--text-muted)]">
                        #{run.seed}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10.5px] font-mono text-[var(--text-secondary)]">
                        Peak {run.metrics.peakDensity.toFixed(2)} ppl/m² · LOS {run.metrics.worstLos}
                      </span>
                      <span
                        className={`px-1.5 py-0.5 rounded-[2px] text-[9px] font-mono uppercase ${
                          run.id === '__LIVE_TWIN__'
                            ? 'bg-[var(--accent-thermal)]/15 border border-[var(--accent-thermal)]/45 text-[var(--accent-thermal)] font-semibold'
                            : run.isSampleBenchmark
                            ? 'bg-[var(--bg-surface-subtle)] border border-[var(--border-hairline)] text-[var(--text-muted)]'
                            : 'bg-[var(--status-pass-bg)] text-[var(--status-pass)]'
                        }`}
                      >
                        {run.id === '__LIVE_TWIN__'
                          ? 'LIVE SYNC'
                          : run.isSampleBenchmark
                          ? 'Sample Benchmark Run'
                          : 'Saved Run'}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </aside>

          {/* Dossier Print Preview Sheet */}
          <section
            className={`lg:col-span-8 rounded-[4px] panel-concrete p-4 sm:p-6 space-y-5 relative print:max-w-none print:w-full print:border-0 print:shadow-none print:p-0 ${
              paperSize === 'A4' ? 'max-w-[820px]' : 'max-w-[860px]'
            }`}
          >
            {!cleanDossierEntitled && (
              <>
                <div
                  aria-hidden="true"
                  className="hidden print:flex fixed inset-0 pointer-events-none items-center justify-center z-50 opacity-15"
                >
                  <span className="text-5xl font-mono font-bold tracking-[0.25em] text-[#C84B24] -rotate-24 border-4 border-[#C84B24] px-6 py-3 uppercase">
                    EXPLORER PREVIEW
                  </span>
                </div>
                <div className="p-3 rounded-[4px] border border-[var(--accent-thermal)]/60 bg-[var(--accent-thermal)]/12 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2 text-[11px] font-mono font-bold uppercase tracking-[0.06em] text-[var(--accent-thermal)]">
                    <Lock className="w-3.5 h-3.5 shrink-0" />
                    <span>EXPLORER PREVIEW — UPGRADE FOR PERMIT-READY PACKET</span>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      openUpgradeModal(
                        'Unlock Clean Permit-Ready PDF, India Police NOC, UK Martyn’s Law & Phase 2 Coordinates with ₹399 Event Pass ($9) or ₹200/mo Venue Pro.',
                        'event_pass'
                      )
                    }
                    className="px-2.5 py-1 rounded-[3px] action-primary text-[11px] font-semibold print:hidden"
                  >
                    Unlock Permit Packet →
                  </button>
                </div>
              </>
            )}

            {/* 1. Compliance Packet Template Selector & Agency White-Label */}
            <div className="space-y-3 p-3.5 rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-surface-subtle)] print:hidden">
              <div className="space-y-1">
                <div className="text-[9.5px] font-mono uppercase tracking-[0.06em] text-[var(--text-muted)]">
                  REGULATORY COMPLIANCE PACKET TEMPLATE
                </div>
                <div role="group" aria-label="Compliance template selector" className="flex flex-wrap gap-1">
                  {(
                    [
                      { id: 'india_noc', label: 'India — Police NOC & NDMA Bandobast', lockedOnFree: true },
                      { id: 'uk_martyns_law', label: "UK — Martyn's Law Readiness", lockedOnFree: true },
                      { id: 'global_insurance', label: 'Global — Event Insurance & Egress', lockedOnFree: true },
                    ] as const
                  ).map((tpl) => (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() => {
                        setComplianceTemplate(tpl.id);
                        setTemplatePickedManually(true);
                      }}
                      className={`px-2.5 py-1.5 rounded-[3px] text-[10.5px] font-medium border inline-flex items-center gap-1.5 transition ${
                        complianceTemplate === tpl.id
                          ? 'bg-[var(--accent-primary)] text-[var(--action-primary-text)] border-[var(--accent-primary)] font-semibold'
                          : 'bg-[var(--bg-surface)] text-[var(--text-secondary)] border-[var(--border-hairline)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {!cleanDossierEntitled && tpl.lockedOnFree && (
                        <Lock className="w-3 h-3 text-[var(--accent-thermal)] shrink-0" />
                      )}
                      <span>{tpl.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Agency White-Label Cover Controls */}
              <div className="pt-2.5 border-t border-[var(--border-hairline)] space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[9.5px] font-mono uppercase tracking-[0.06em] text-[var(--text-muted)] flex items-center gap-1.5">
                    {!canWhiteLabelBrand && <Lock className="w-3 h-3 text-[var(--accent-thermal)]" />}
                    <span>AGENCY WHITE-LABEL COVER BRANDING</span>
                  </span>
                  {!canWhiteLabelBrand && (
                    <button
                      type="button"
                      onClick={() =>
                        openUpgradeModal(
                          'White-Label Firm Name, Client Cover Header & Firm Logo unlock with Consultant / Agency ($39/mo · ₹2,499/mo).',
                          'agency_monthly'
                        )
                      }
                      className="px-2 py-0.5 rounded-[3px] bg-[var(--accent-thermal)]/15 text-[var(--accent-thermal)] font-mono text-[9.5px] font-semibold hover:bg-[var(--accent-thermal)]/25 transition"
                    >
                      Unlock Agency Branding →
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                  <label className="flex flex-col gap-1">
                    <span className="text-[9px] font-mono uppercase text-[var(--text-muted)]">
                      Firm / Agency Name
                    </span>
                    <input
                      type="text"
                      maxLength={64}
                      readOnly={!canWhiteLabelBrand}
                      onClick={() => {
                        if (!canWhiteLabelBrand) {
                          openUpgradeModal(
                            'White-Label Cover Branding unlocks with Consultant / Agency ($39/mo · ₹2,499/mo).',
                            'agency_monthly'
                          );
                        }
                      }}
                      value={agencyHeaderInput}
                      onChange={(e) => setAgencyHeaderInput(e.target.value)}
                      placeholder="Apex Crowd Engineering LLP"
                      className={`h-8 px-2.5 rounded-[3px] border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[11px] text-[var(--text-primary)] ${
                        !canWhiteLabelBrand ? 'opacity-65 cursor-pointer' : ''
                      }`}
                    />
                  </label>

                  <label className="flex flex-col gap-1">
                    <span className="text-[9px] font-mono uppercase text-[var(--text-muted)]">
                      Client / Authority Name
                    </span>
                    <input
                      type="text"
                      maxLength={64}
                      readOnly={!canWhiteLabelBrand}
                      onClick={() => {
                        if (!canWhiteLabelBrand) {
                          openUpgradeModal(
                            'White-Label Cover Branding unlocks with Consultant / Agency ($39/mo · ₹2,499/mo).',
                            'agency_monthly'
                          );
                        }
                      }}
                      value={clientNameInput}
                      onChange={(e) => setClientNameInput(e.target.value)}
                      placeholder="Municipal Safety Board"
                      className={`h-8 px-2.5 rounded-[3px] border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[11px] text-[var(--text-primary)] ${
                        !canWhiteLabelBrand ? 'opacity-65 cursor-pointer' : ''
                      }`}
                    />
                  </label>

                  <label className="flex flex-col gap-1">
                    <span className="text-[9px] font-mono uppercase text-[var(--text-muted)]">
                      Event Date / Ref ID
                    </span>
                    <input
                      type="text"
                      maxLength={64}
                      readOnly={!canWhiteLabelBrand}
                      onClick={() => {
                        if (!canWhiteLabelBrand) {
                          openUpgradeModal(
                            'White-Label Cover Branding unlocks with Consultant / Agency ($39/mo · ₹2,499/mo).',
                            'agency_monthly'
                          );
                        }
                      }}
                      value={eventDateRefInput}
                      onChange={(e) => setEventDateRefInput(e.target.value)}
                      placeholder="2026-12-28 · NOC-402"
                      className={`h-8 px-2.5 rounded-[3px] border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[11px] text-[var(--text-primary)] ${
                        !canWhiteLabelBrand ? 'opacity-65 cursor-pointer' : ''
                      }`}
                    />
                  </label>

                  <div className="flex flex-col gap-1">
                    <span className="text-[9px] font-mono uppercase text-[var(--text-muted)]">
                      Firm Logo (PNG/SVG/WebP)
                    </span>
                    <input
                      ref={logoInputRef}
                      type="file"
                      accept="image/png,image/webp,image/svg+xml"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) void handleFirmLogoFile(f);
                        e.target.value = '';
                      }}
                    />
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          if (!canWhiteLabelBrand) {
                            openUpgradeModal(
                              'Firm Logo Cover Upload unlocks with Consultant / Agency ($39/mo · ₹2,499/mo).',
                              'agency_monthly'
                            );
                            return;
                          }
                          logoInputRef.current?.click();
                        }}
                        className="flex-1 h-8 px-2.5 rounded-[3px] border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[10.5px] font-medium text-[var(--text-primary)] inline-flex items-center justify-center gap-1.5 hover:bg-[var(--bg-surface-subtle)]"
                      >
                        {!canWhiteLabelBrand ? (
                          <Lock className="w-3 h-3 text-[var(--accent-thermal)]" />
                        ) : (
                          <ImagePlus className="w-3 h-3 text-[var(--accent-thermal)]" />
                        )}
                        <span className="truncate">{activeFirmLogo ? 'Change Logo' : 'Upload Logo'}</span>
                      </button>
                      {activeFirmLogo && (
                        <button
                          type="button"
                          onClick={() => setFirmLogoDataUrl(null)}
                          aria-label="Remove firm logo"
                          className="h-8 w-8 rounded-[3px] border border-[var(--border-strong)] bg-[var(--bg-surface)] flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--status-fail)]"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
                {logoError && (
                  <div className="text-[10.5px] font-mono text-[var(--status-fail)]">{logoError}</div>
                )}
              </div>
            </div>

            <div className="relative">
              <div
                className={!cleanDossierEntitled ? 'blur-[2.5px] pointer-events-none select-none opacity-60' : ''}
                aria-hidden={!cleanDossierEntitled}
              >
                <CompliancePacketSection
                  templateId={complianceTemplate}
                  martynsTier={martynsTier}
                  onChangeMartynsTier={setMartynsTier}
                  firmName={sanitizedFirmName}
                  clientName={sanitizedClientName}
                  eventDateRef={sanitizedEventDateRef}
                  firmLogoDataUrl={activeFirmLogo}
                  venueName={displayVenueName}
                  run={activeRun}
                  baselinePeak={baselinePeakDisplay}
                  targetDemand={targetDemandValue}
                  unitSystem={unitSystem}
                  metrics={complianceMetrics}
                  deploymentPlan={deploymentPlan}
                  chaosAudit={effectiveChaosAudit}
                  currency={currency}
                  totalRent={currency === 'INR' ? totalRentInr : totalRentUsd}
                  totalBuy={currency === 'INR' ? totalBuyInr : totalBuyUsd}
                />
              </div>

              {!cleanDossierEntitled && (
                <div className="absolute inset-0 flex items-center justify-center p-4 print:hidden">
                  <div className="max-w-md w-full rounded-[6px] panel-concrete border border-[var(--accent-thermal)]/60 p-5 text-center space-y-2.5 shadow-2xl">
                    <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-[3px] bg-[var(--accent-thermal)]/12 text-[var(--accent-thermal)] font-mono text-[10px] font-semibold uppercase">
                      <Lock className="w-3 h-3" />
                      <span>Compliance Submission Packets Locked</span>
                    </div>
                    <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                      India Police NOC · UK Martyn&apos;s Law · Global Insurance
                    </h3>
                    <p className="text-xs text-[var(--text-secondary)]">
                      Unlock ready-to-file authority packets with aggregate exit-width discharge tables, marshal post rosters, and Phase 5 sign-off blocks.
                    </p>
                    <button
                      type="button"
                      onClick={() =>
                        openUpgradeModal(
                          'India Police NOC, UK Martyn’s Law & Global Insurance packets unlock with ₹399 Event Pass ($9) or ₹200/mo Venue Pro.',
                          'event_pass'
                        )
                      }
                      className="h-8 px-4 rounded-[4px] action-primary text-xs font-semibold inline-flex items-center gap-1.5"
                    >
                      <Lock className="w-3.5 h-3.5" />
                      <span>Unlock Compliance Packets</span>
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* 1b. Outcome, Assumptions & Engineering Review Disclaimer */}
            <div className="border-b border-[var(--border-hairline)] pb-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[10px] font-mono uppercase tracking-[0.10em] text-[var(--text-muted)]">
                      DOSSIER SHEET FORMAT: {paperSize} · DETERMINISTIC SEED #{activeRun.seed}
                    </span>
                    <span
                      className={`px-1.5 py-0.5 rounded-[2px] text-[9.5px] font-mono font-semibold uppercase ${
                        activeRun.isSampleBenchmark
                          ? 'well-concrete text-[var(--text-muted)]'
                          : 'bg-[var(--status-pass-bg)] text-[var(--status-pass)]'
                      }`}
                    >
                      {activeRun.isSampleBenchmark ? 'Sample Benchmark Run' : 'Live Twin Run'}
                    </span>
                  </div>
                  <h2 className="text-xl font-semibold text-[var(--text-primary)] mt-0.5">
                    {displayVenueName} — {activeRun.name}
                  </h2>
                </div>
                <ComplianceBadge variant={badgeVariant} label={statusText} />
              </div>

              <div className="p-3 rounded-[2px] border border-[var(--border-strong)] bg-[var(--bg-surface-subtle)] flex items-start gap-2 text-xs text-[var(--text-secondary)]">
                <ShieldAlert className="w-4 h-4 text-[var(--accent-thermal)] shrink-0 mt-0.5" />
                <span>
                  <strong>Engineering Review Boundary:</strong> This modeled PASS/FAIL outcome is an analysis aid generated from stated assumptions ({activeRun.demandProfileLabel ?? 'Standard Demand'}, {activeRun.metrics.asetTargetSec}s reference ASET, {activeRun.solverKernel ?? 'Neural SFM'}). It is not a legal safety certification or substitute for licensed engineer sign-off.
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <MetricReadout
                  label="Peak Density"
                  value={`${activeRun.metrics.peakDensity.toFixed(2)} ppl/m²`}
                  sublabel={`Baseline: ${baselinePeakDisplay.toFixed(2)} ppl/m²`}
                  tone={activeRun.metrics.peakDensity >= 5.0 ? 'fail' : activeRun.metrics.peakDensity >= 3.0 ? 'warn' : 'safe'}
                />
                <MetricReadout
                  label="Fruin LOS"
                  value={`LOS ${activeRun.metrics.worstLos}`}
                  sublabel={`Exposure ≥5.0: ${activeRun.metrics.crushExposureSec.toFixed(1)}s`}
                />
                <div className="p-2.5 rounded-[2px] well-concrete font-mono tabular-nums">
                  <div className="text-[9.5px] uppercase tracking-[0.08em] text-[var(--text-muted)] flex items-center gap-1">
                    <span>RSET vs ASET</span>
                    <InfoTooltip
                      label="Explain RSET vs ASET"
                      text="RSET (Required Safe Egress Time) is the modeled time to evacuate all occupants. ASET (Available Safe Egress Time) is the safety target threshold before tenability drops."
                    />
                  </div>
                  <div
                    className={`text-sm font-semibold mt-0.5 ${
                      rsetMargin !== null
                        ? rsetMargin >= 0
                          ? 'text-[var(--status-pass)]'
                          : 'text-[var(--status-fail)]'
                        : 'text-[var(--text-primary)]'
                    }`}
                  >
                    {activeRun.metrics.rsetSec !== null
                      ? `${activeRun.metrics.rsetSec}s / ${activeRun.metrics.asetTargetSec}s`
                      : 'Not assessed'}
                  </div>
                  <div className="text-[10px] text-[var(--text-secondary)] mt-0.5 truncate">
                    {rsetMargin !== null
                      ? `Margin: ${rsetMargin >= 0 ? '+' : ''}${rsetMargin}s`
                      : 'Run Evacuation mode'}
                  </div>
                </div>
                <MetricReadout
                  label="Structural Throat"
                  value={activeRun.minThroatMeters ? formatLength(activeRun.minThroatMeters, unitSystem, 1) : 'Open'}
                  sublabel={activeRun.blockedExitLabel ? `Closed: ${activeRun.blockedExitLabel}` : 'All exits open'}
                />
              </div>
            </div>

            {/* 2. Event Timeline (Simulation Time) & Technical Snapshot */}
            <div className="space-y-3">
              <div className="text-[10.5px] font-mono uppercase tracking-[0.08em] text-[var(--text-muted)]">
                RECORDED SIMULATION EVENT TIMELINE (SIM TIME MM:SS)
              </div>
              <div className="rounded-[2px] well-concrete p-3 space-y-1.5 text-[11px] font-mono">
                {(activeRun.eventTimeline && activeRun.eventTimeline.length > 0
                  ? activeRun.eventTimeline
                  : [{ simTime: 0, message: 'No discrete intervention events recorded in manifest.', level: 'info' }]
                ).map((evt, idx) => (
                  <div key={idx} className="flex items-start gap-2 tabular-nums">
                    <span className="text-[var(--text-muted)]">
                      [{String(Math.floor(evt.simTime / 60)).padStart(2, '0')}:
                      {(evt.simTime % 60).toFixed(1).padStart(4, '0')}]
                    </span>
                    <span className="text-[var(--text-primary)]">{evt.message}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="space-y-2 print-avoid-break">
              <div className="flex items-center justify-between gap-2">
                <div className="text-[10.5px] font-mono uppercase tracking-[0.08em] text-[var(--text-muted)]">
                  EXECUTIVE THERMAL &amp; GEOMETRY PLATE PREVIEW
                </div>
                {pngError && (
                  <span className="text-[10px] font-mono text-[var(--status-fail)]">
                    PNG export warning: {pngError}
                  </span>
                )}
              </div>
              <div className={activeRun.snapshotDataUrl ? 'grid grid-cols-1 md:grid-cols-2 gap-3 items-stretch' : ''}>
                <div className="print-avoid-break">
                  <ExecutiveFloorplanPlateSvg
                    grid={previewGrid}
                    run={activeRun}
                    directives={effectiveDirectives}
                  />
                </div>
                {activeRun.snapshotDataUrl && (
                  <div className="print-avoid-break rounded-[4px] border border-[#DFDCD3] bg-[#FCFBF8] overflow-hidden flex flex-col">
                    <div className="px-3 py-1.5 border-b border-[#DFDCD3] bg-[#EFECE4] flex items-center justify-between text-[10px] font-mono text-[#52504A]">
                      <span>3D MAQUETTE SNAPSHOT PLATE</span>
                      <span>LIVE CANVAS CAPTURE</span>
                    </div>
                    <div className="flex-1 bg-[#EAE6DF] flex items-center justify-center p-2">
                      <img
                        src={activeRun.snapshotDataUrl}
                        alt={`3D Maquette snapshot for ${activeRun.name}`}
                        className="w-full max-h-[300px] object-contain rounded-[2px]"
                      />
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* 2b. 4-Scenario Automated Chaos & Resilience Audit */}
            {effectiveChaosAudit && (
              <div className="space-y-2.5 pt-2 border-t border-[var(--border-hairline)] print-avoid-break">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-[10.5px] font-mono uppercase tracking-[0.08em] text-[var(--text-muted)]">
                    4-SCENARIO AUTOMATED CHAOS &amp; RESILIENCE AUDIT
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-[2px] font-mono text-[10px] font-semibold ${
                      effectiveChaosAudit.resilienceScore >= 75
                        ? 'bg-[var(--status-pass-bg)] text-[var(--status-pass)]'
                        : effectiveChaosAudit.resilienceScore >= 55
                        ? 'bg-[#D99B26]/18 text-[#B45309]'
                        : 'bg-[var(--status-fail-bg)] text-[var(--status-fail)]'
                    }`}
                  >
                    VENUE RESILIENCE SCORE: {effectiveChaosAudit.resilienceScore}/100 (GRADE {effectiveChaosAudit.grade})
                  </span>
                </div>
                <p className="text-[11px] text-[var(--text-secondary)]">
                  {effectiveChaosAudit.summary}
                </p>
                <div className="rounded-[3px] border border-[var(--border-hairline)] overflow-x-auto bg-[var(--bg-surface)]">
                  <table className="w-full text-left border-collapse text-[11px]">
                    <thead>
                      <tr className="border-b border-[var(--border-hairline)] bg-[var(--bg-surface-subtle)] font-mono text-[9.5px] uppercase text-[var(--text-muted)]">
                        <th className="py-2 px-2.5">Stress Shock Scenario</th>
                        <th className="py-2 px-2">Condition</th>
                        <th className="py-2 px-2 text-right">Peak Density</th>
                        <th className="py-2 px-2 text-right">Crush Exp.</th>
                        <th className="py-2 px-2.5 text-right">Verdict</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-hairline)]">
                      {effectiveChaosAudit.scenarios.map((sc) => (
                        <tr key={sc.id}>
                          <td className="py-2 px-2.5 font-medium text-[var(--text-primary)]">{sc.title}</td>
                          <td className="py-2 px-2 text-[10px] text-[var(--text-secondary)]">{sc.shockSummary}</td>
                          <td className="py-2 px-2 font-mono text-right tabular-nums text-[var(--text-primary)]">
                            {sc.peakDensityPplM2.toFixed(2)} ppl/m²
                          </td>
                          <td className="py-2 px-2 font-mono text-right tabular-nums text-[var(--text-secondary)]">
                            {sc.crushExposureSec.toFixed(1)}s
                          </td>
                          <td className="py-2 px-2.5 text-right">
                            <span
                              className={`px-1.5 py-0.5 rounded-[2px] font-mono text-[9px] font-semibold ${
                                sc.status === 'PASS'
                                  ? 'bg-[var(--status-pass-bg)] text-[var(--status-pass)]'
                                  : sc.status === 'WARN'
                                  ? 'bg-[#D99B26]/18 text-[#B45309]'
                                  : 'bg-[var(--status-fail-bg)] text-[var(--status-fail)]'
                              }`}
                            >
                              {sc.status}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {effectiveChaosAudit.recommendation && (
                  <div className="p-2.5 rounded-[3px] border border-[#D99B26]/45 bg-[#D99B26]/10 text-[10.5px] text-[var(--text-primary)]">
                    <strong>Mitigation Recommendation ({effectiveChaosAudit.weakestScenarioTitle}):</strong>{' '}
                    {effectiveChaosAudit.recommendation}
                  </div>
                )}
              </div>
            )}

            {/* 3. Itemized Bill of Materials (BOM) & Allowlisted Vendor Procurement */}
            <div className="space-y-2.5 pt-2 border-t border-[var(--border-hairline)] print-avoid-break">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-[10.5px] font-mono uppercase tracking-[0.08em] text-[var(--text-muted)]">
                  ITEMIZED BILL OF MATERIALS (BOM) · {BUDGET_TIER_META[effectiveBudgetTier].label.toUpperCase()}
                </div>
                <span className="text-[10px] font-mono text-[var(--text-muted)]">
                  Pricing baseline ({currency}) · Links verified {VENDOR_LAST_VERIFIED_DATE}
                </span>
              </div>

              {deploymentPlan.bom.length === 0 ? (
                <div className="p-3 rounded-[3px] well-concrete text-[11px] text-[var(--text-secondary)]">
                  No physical hardware barriers staged in this scenario — {currency === 'INR' ? '₹0' : '$0'} equipment cost. Run{' '}
                  <strong>Optimize for Full Surge</strong> in 3D Twin if demand exceeds structural capacity.
                </div>
              ) : (
                <div className="rounded-[3px] border border-[var(--border-hairline)] overflow-x-auto bg-[var(--bg-surface)]">
                  <table className="w-full text-left border-collapse text-[11px]">
                    <thead>
                      <tr className="border-b border-[var(--border-hairline)] bg-[var(--bg-surface-subtle)] font-mono text-[9.5px] uppercase text-[var(--text-muted)]">
                        <th className="py-2 px-2.5">Hardware Class</th>
                        <th className="py-2 px-2">Spec / Unit</th>
                        <th className="py-2 px-2">Callouts</th>
                        <th className="py-2 px-2 text-right">Qty</th>
                        <th className="py-2 px-2 text-right">1-Day Rent</th>
                        <th className="py-2 px-2 text-right">Buy Est.</th>
                        <th className="py-2 px-2.5 text-right">Procurement</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-hairline)]">
                      {deploymentPlan.bom.map((line) => {
                        const spec = HARDWARE_CATALOG[line.hardwareId];
                        const links = getVendorLinksForHardware(line.hardwareId, currency).filter((l) =>
                          validateVendorUrl(l.url)
                        );
                        const buyLink = links.find((l) => l.kind === 'buy');
                        const rentalLink = links.find((l) => l.kind === 'rental');
                        const rentText =
                          currency === 'INR'
                            ? line.rentInrSubtotal !== null
                              ? `₹${line.rentInrSubtotal.toLocaleString()}`
                              : 'RFQ'
                            : line.rentUsdSubtotal !== null
                            ? `$${line.rentUsdSubtotal.toLocaleString()}`
                            : 'RFQ';
                        const buyText =
                          currency === 'INR'
                            ? line.buyInrSubtotal !== null
                              ? `₹${line.buyInrSubtotal.toLocaleString()}`
                              : 'Rental Only'
                            : line.buyUsdSubtotal !== null
                            ? `$${line.buyUsdSubtotal.toLocaleString()}`
                            : 'Rental Only';

                        return (
                          <tr key={line.hardwareId}>
                            <td className="py-2 px-2.5 font-medium text-[var(--text-primary)]">
                              <div>{spec.name}</div>
                              <div className="text-[9.5px] font-mono text-[var(--text-muted)]">
                                {spec.structuralRatingLabel}
                              </div>
                            </td>
                            <td className="py-2 px-2 font-mono text-[10px] text-[var(--text-secondary)]">
                              {line.unitLengthM > 0
                                ? `${formatLengthCompact(line.unitLengthM, unitSystem, 1)} unit`
                                : spec.variantNote ?? 'Point beacon'}
                            </td>
                            <td className="py-2 px-2 font-mono text-[10px] font-semibold text-[var(--accent-thermal)]">
                              {line.calloutIds.join(', ') || '—'}
                            </td>
                            <td className="py-2 px-2 font-mono text-right tabular-nums text-[var(--text-primary)]">
                              {line.quantity}
                            </td>
                            <td className="py-2 px-2 font-mono text-right tabular-nums text-[var(--text-secondary)]">
                              {rentText}
                            </td>
                            <td className="py-2 px-2 font-mono text-right tabular-nums text-[var(--text-secondary)]">
                              {buyText}
                            </td>
                            <td className="py-2 px-2.5 text-right">
                              {canUseFullByoiAndThreshold ? (
                                <div className="inline-flex items-center justify-end gap-1.5">
                                  {buyLink && (
                                    <a
                                      href={buyLink.url}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="px-2 py-0.5 rounded-[2px] action-primary text-[9.5px] font-semibold inline-flex items-center gap-1"
                                    >
                                      <span>Buy ({buyLink.vendorName})</span>
                                      <ExternalLink className="w-2.5 h-2.5" />
                                    </a>
                                  )}
                                  {rentalLink && (
                                    <a
                                      href={rentalLink.url}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="px-2 py-0.5 rounded-[2px] border border-[var(--border-strong)] bg-[var(--bg-surface-subtle)] text-[9.5px] text-[var(--text-primary)] inline-flex items-center gap-1 hover:opacity-85"
                                    >
                                      <span>Local Rentals</span>
                                      <ExternalLink className="w-2.5 h-2.5" />
                                    </a>
                                  )}
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() =>
                                    openUpgradeModal(
                                      'Direct Vendor Buy & Rental Links unlock with ₹399 Event Pass ($9) or ₹200/mo Venue Pro.',
                                      'event_pass'
                                    )
                                  }
                                  className="px-2 py-0.5 rounded-[2px] border border-[var(--border-strong)] bg-[var(--bg-surface-subtle)] text-[9.5px] font-mono text-[var(--accent-thermal)] inline-flex items-center gap-1"
                                >
                                  <Lock className="w-2.5 h-2.5" />
                                  <span>Unlock Links</span>
                                </button>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                    <tfoot>
                      <tr className="border-t border-[var(--border-strong)] bg-[var(--bg-surface-subtle)] font-mono text-[10px] font-semibold text-[var(--text-primary)]">
                        <td colSpan={4} className="py-2 px-2.5 text-right uppercase">
                          Indicative Total ({currency}):
                        </td>
                        <td className="py-2 px-2 text-right tabular-nums">
                          {currency === 'INR'
                            ? `₹${totalRentInr.toLocaleString()}/day`
                            : `$${totalRentUsd.toLocaleString()}/day`}
                        </td>
                        <td className="py-2 px-2 text-right tabular-nums">
                          {currency === 'INR'
                            ? `₹${totalBuyInr.toLocaleString()}`
                            : `$${totalBuyUsd.toLocaleString()}`}
                        </td>
                        <td className="py-2 px-2.5 text-right text-[9.5px] font-normal text-[var(--text-muted)]">
                          Sorted lowest price
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              )}

              <p className="text-[10px] text-[var(--text-muted)] leading-relaxed">
                {PROCUREMENT_DISCLOSURE}
              </p>
            </div>

            {/* 4. Page 2: 6-Phase Step-by-Step Ground Crew Deployment Field Sheet */}
            <div className="space-y-4 pt-5 border-t-2 border-[var(--border-strong)] print:break-before-page">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-1.5 text-[10.5px] font-mono uppercase tracking-[0.08em] text-[var(--accent-thermal)]">
                    <Wrench className="w-3.5 h-3.5" />
                    <span>PAGE 2 · GROUND CREW FIELD DEPLOYMENT SHEET</span>
                  </div>
                  <h3 className="text-base font-semibold text-[var(--text-primary)]">
                    6-Phase Field Setup &amp; Gate-Hold Manual
                  </h3>
                </div>
                {!cleanDossierEntitled && (
                  <button
                    type="button"
                    onClick={() => {
                      if (!user) {
                        openAuthModal('REPORTS', 'Sign in to export clean printable 6-phase ground crew PDF sheets.');
                        return;
                      }
                      openUpgradeModal('Printable Clean 6-Phase Ground Crew Field Sheet ($3/mo · ₹200/mo)');
                    }}
                    className="px-2.5 py-1 rounded-[3px] border border-[var(--border-strong)] bg-[var(--bg-surface-subtle)] text-[10px] font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5 hover:opacity-90 print:hidden"
                  >
                    <Lock className="w-3 h-3 text-[var(--accent-thermal)]" />
                    <span>Preview Mode · Unlock Clean Printable PDF</span>
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[10.5px] font-mono">
                <div className="p-2.5 rounded-[3px] well-concrete">
                  <div className="text-[9px] uppercase text-[var(--text-muted)]">Physical Zero Point (Anchor Datum)</div>
                  <div className="font-semibold text-[var(--text-primary)] mt-0.5">
                    {deploymentPlan.anchorDatum.label}
                  </div>
                </div>
                <div className="p-2.5 rounded-[3px] well-concrete">
                  <div className="text-[9px] uppercase text-[var(--text-muted)]">Measured Primary Bottleneck</div>
                  <div className="font-semibold text-[var(--text-primary)] mt-0.5 tabular-nums">
                    {deploymentPlan.primaryThroatWidthM
                      ? `${formatLength(deploymentPlan.primaryThroatWidthM, unitSystem, 1)} (±0.2 m verify)`
                      : 'Open Floorplan'}
                  </div>
                </div>
                <div className="p-2.5 rounded-[3px] well-concrete">
                  <div className="text-[9px] uppercase text-[var(--text-muted)]">Safe Gate-Hold Redline (≤3.5 ppl/m²)</div>
                  <div className="font-semibold text-[var(--text-primary)] mt-0.5 tabular-nums">
                    {deploymentPlan.safeThresholdPeople !== null
                      ? `${deploymentPlan.safeThresholdPeople.toLocaleString()} max active`
                      : 'Compute in 3D Twin'}
                  </div>
                </div>
              </div>

              <div className="space-y-3">
                {deploymentPlan.phases.map((phase) => (
                  <div
                    key={phase.phaseNumber}
                    className="p-3 rounded-[3px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] space-y-2 print-avoid-break"
                  >
                    <div className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.04em] text-[var(--text-primary)]">
                      Phase {phase.phaseNumber} — {phase.title}
                    </div>
                    <p className="text-[11px] text-[var(--text-secondary)]">{phase.summary}</p>

                    {phase.phaseNumber === 2 && deploymentPlan.layoutRows.length > 0 && (
                      <div className="relative overflow-hidden border border-[var(--border-hairline)] rounded-[2px]">
                        <div
                          className={`overflow-x-auto ${
                            !cleanDossierEntitled ? 'blur-[3px] pointer-events-none select-none opacity-60' : ''
                          }`}
                          aria-hidden={!cleanDossierEntitled}
                        >
                          <table className="w-full text-left border-collapse text-[10px] font-mono">
                            <thead>
                              <tr className="bg-[var(--bg-surface-subtle)] border-b border-[var(--border-hairline)] text-[var(--text-muted)] uppercase">
                                <th className="py-1.5 px-2">ID</th>
                                <th className="py-1.5 px-2">Equipment</th>
                                <th className="py-1.5 px-2">Units</th>
                                <th className="py-1.5 px-2">Dist from Anchor</th>
                                <th className="py-1.5 px-2">Nearest Wall</th>
                                <th className="py-1.5 px-2">Angle / Span</th>
                                <th className="py-1.5 px-2">Flank Clear</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-[var(--border-hairline)]">
                              {deploymentPlan.layoutRows.map((row) => (
                                <tr key={row.calloutId}>
                                  <td className="py-1.5 px-2 font-bold text-[var(--accent-thermal)]">
                                    {row.calloutId}
                                  </td>
                                  <td className="py-1.5 px-2 font-sans text-[var(--text-primary)]">
                                    {row.hardwareName}
                                  </td>
                                  <td className="py-1.5 px-2 text-[var(--text-primary)]">
                                    {row.unitCount} ×{' '}
                                    {row.modularLengthM > 0
                                      ? formatLengthCompact(row.modularLengthM, unitSystem, 1)
                                      : 'post'}
                                  </td>
                                  <td className="py-1.5 px-2 text-[var(--text-secondary)]">{row.anchorOffsetDesc}</td>
                                  <td className="py-1.5 px-2 text-[var(--text-secondary)]">{row.wallClearanceDesc}</td>
                                  <td className="py-1.5 px-2 text-[var(--text-secondary)]">{row.angleDeg}°</td>
                                  <td className="py-1.5 px-2 text-[var(--signal-safe)] font-semibold">
                                    {formatLengthCompact(row.minFlankClearanceM, unitSystem, 1)} min
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>

                        {!cleanDossierEntitled && (
                          <div className="absolute inset-0 flex items-center justify-center p-3 bg-[var(--bg-surface)]/45 print:hidden">
                            <div className="px-4 py-2.5 rounded-[5px] panel-concrete border border-[var(--accent-thermal)]/60 shadow-lg flex flex-wrap items-center justify-center gap-3">
                              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]">
                                <Lock className="w-3.5 h-3.5 text-[var(--accent-thermal)]" />
                                <span>Phase 2 Exact Wall-Offset &amp; Flank Coordinates</span>
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  openUpgradeModal(
                                    'Phase 2 Exact Wall-Offset Coordinates & Printable 6-Phase Crew Manual unlock with ₹399 Event Pass ($9) or ₹200/mo Venue Pro.',
                                    'event_pass'
                                  )
                                }
                                className="px-3 py-1 rounded-[3px] action-primary text-[11px] font-semibold"
                              >
                                Unlock Field Coordinates
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    )}

                    {!(phase.phaseNumber === 2 && deploymentPlan.layoutRows.length > 0) && (
                      <ul className="space-y-1 text-[11px] text-[var(--text-primary)]">
                        {(phase.checklist ?? phase.bullets).map((step, i) => (
                          <li key={i} className="flex items-start gap-2">
                            {phase.phaseNumber === 4 ? (
                              <span
                                aria-hidden="true"
                                className="mt-0.5 inline-block w-3 h-3 border border-[var(--border-strong)] rounded-[2px] shrink-0"
                              />
                            ) : (
                              <span className="font-mono text-[10px] text-[var(--text-muted)] shrink-0">
                                {phase.phaseNumber}.{i + 1}
                              </span>
                            )}
                            <span>{step}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                ))}
              </div>

              {/* Zero-Camera Live Marshal QR Companion (Printable on Page 2) */}
              <LiveMarshalQrCard
                venueName={displayVenueName}
                safeCapacityCeiling={deploymentPlan.safeThresholdPeople}
                comfortableCapacity={deploymentPlan.comfortableCapacityPeople}
                gateNames={
                  complianceMetrics.exitClusters.length > 0
                    ? complianceMetrics.exitClusters.map((ex) => `${ex.gateLabel} (${ex.edgeLabel})`)
                    : ['Main Entry', 'North Relief Gate', 'South Relief Gate']
                }
                organizationHeader={sanitizedFirmName}
              />
            </div>

            {/* 3. Print/PDF Engineering Disclaimer, Deterministic Seed & Data Attribution Footer */}
            <footer className="pt-4 border-t border-[var(--border-hairline)] space-y-1.5 text-[10.5px] text-[var(--text-secondary)] leading-relaxed">
              <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[10px] text-[var(--text-primary)]">
                <span>
                  DETERMINISTIC SEED: #{activeRun.seed} · FORMAT: {paperSize} · RUN ID: {activeRun.id}
                </span>
                <span>SUPPORT: {SUPPORT_EMAIL}</span>
              </div>
              <p className="font-semibold text-[var(--text-primary)]">{COMPLIANCE_LEGAL_NOTICE}</p>
              <p>{ENGINEERING_DISCLAIMER}</p>
              <p className="font-mono text-[10px] text-[var(--text-muted)]">
                {FZ_JUELICH_ATTRIBUTION.shortText}
              </p>
              <p className="font-mono text-[10px] text-[var(--text-muted)]">
                {PCI_DSS_NOTICE}
              </p>
            </footer>
          </section>
        </div>
      </div>
    </div>
  );
}
