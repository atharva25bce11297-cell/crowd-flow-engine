import { create } from 'zustand';
import {
  BudgetTier,
  ChaosAuditReport,
  HardwareBomLine,
  HardwareUpgradeDelta,
  OptimizerMode,
  RerouteDirective,
  SafeCapacityResult,
} from '../types';

export interface VenueScenario {
  id: string;
  name: string;
  createdAt: string;
  seed: number;
  isImmutableBaseline?: boolean;
  isSampleBenchmark?: boolean;
  interventionTier: 0 | 1 | 2 | 3;
  failedExitId: number | null;
  blockedExitLabel?: string | null;
  customBarriers: Array<{ x1: number; z1: number; x2: number; z2: number }>;
  geometryRevision?: string;
  calibratedWidthMeters?: number;
  demandRatePerMin?: number;
  demandProfileLabel?: string;
  solverKernel?: string;
  solverVersion?: string;
  interventionTimestampSec?: number | null;
  minThroatMeters?: number | null;
  isLocalOnly?: boolean;
  snapshotDataUrl?: string | null;
  directives?: RerouteDirective[];
  hardwareBom?: HardwareBomLine[];
  safeCapacity?: SafeCapacityResult | null;
  upgradeDelta?: HardwareUpgradeDelta | null;
  chaosAudit?: ChaosAuditReport | null;
  budgetTier?: BudgetTier;
  optimizerMode?: OptimizerMode;
  eventTimeline?: Array<{ simTime: number; message: string; level: string }>;
  metrics: {
    peakDensity: number;
    worstLos: 'A' | 'B' | 'C' | 'D' | 'E' | 'F';
    crushExposureSec: number;
    rsetSec: number | null;
    asetTargetSec: number;
    throughputPerMin?: number;
    status: 'PASS' | 'WARN' | 'FAIL' | 'DRAFT' | 'NOT_ASSESSED';
    series?: number[];
  };
}

export interface VenueProject {
  id: string;
  name: string;
  industry: 'Transit' | 'Arena' | 'Festival' | 'Airport';
  dimensionsLabel: string;
  presetId: string;
  scenarios: VenueScenario[];
  activeScenarioId: string;
}

const STORAGE_KEY = 'cfe_projects_v3';

const DEFAULT_PROJECTS: VenueProject[] = [
  {
    id: 'proj-railway-fob',
    name: 'Railway Platform & FOB Interchange',
    industry: 'Transit',
    dimensionsLabel: '64m × 42m · 2,688 m²',
    presetId: 'railway-platform-fob',
    activeScenarioId: 'scen-rf-base',
    scenarios: [
      {
        id: 'scen-rf-base',
        name: 'Baseline Train Surge + Counterflow',
        createdAt: '2026-12-16T08:30:00Z',
        seed: 20419,
        isImmutableBaseline: true,
        interventionTier: 0,
        failedExitId: null,
        customBarriers: [],
        geometryRevision: 'v1.0',
        calibratedWidthMeters: 64,
        demandRatePerMin: 1120,
        demandProfileLabel: 'Dual-Train Arrival (1,400 surge)',
        solverKernel: 'Neural SFM ONNX WASM SIMD',
        solverVersion: '2.4.0',
        minThroatMeters: 3.2,
        isLocalOnly: true,
        eventTimeline: [
          { simTime: 0.0, message: 'Simultaneous train arrival (1,400 surge) + FOB boarding counterflow initialized', level: 'info' },
          { simTime: 12.5, message: '3.2m FOB stair mouth exceeds 4.5 ppl/m² critical crush line', level: 'critical' },
        ],
        metrics: {
          peakDensity: 5.4,
          worstLos: 'F',
          crushExposureSec: 9.8,
          rsetSec: 102,
          asetTargetSec: 90,
          throughputPerMin: 490,
          status: 'FAIL',
          series: [1.5, 2.6, 3.9, 4.8, 5.2, 5.4, 5.1, 5.3, 5.0, 4.9],
        },
      },
      {
        id: 'scen-rf-split',
        name: 'FOB Upstream Splitters + Relief Stairs',
        createdAt: '2026-12-16T08:38:00Z',
        seed: 20419,
        interventionTier: 2,
        failedExitId: null,
        customBarriers: [],
        geometryRevision: 'v1.0',
        calibratedWidthMeters: 64,
        demandRatePerMin: 1120,
        demandProfileLabel: 'Dual-Train Arrival (1,400 surge)',
        solverKernel: 'Neural SFM ONNX WASM SIMD',
        solverVersion: '2.4.0',
        interventionTimestampSec: 7.2,
        minThroatMeters: 3.2,
        isLocalOnly: true,
        metrics: {
          peakDensity: 2.6,
          worstLos: 'D',
          crushExposureSec: 0,
          rsetSec: 69,
          asetTargetSec: 90,
          throughputPerMin: 980,
          status: 'PASS',
          series: [1.5, 2.2, 2.7, 2.8, 2.7, 2.6, 2.5, 2.4, 2.3, 2.2],
        },
      },
    ],
  },
  {
    id: 'proj-political-rally',
    name: 'Political Rally & Public Speech Ground',
    industry: 'Festival',
    dimensionsLabel: '40m × 26m · 32×24m Maidan',
    presetId: 'political-rally-ground',
    activeScenarioId: 'scen-pr-base',
    scenarios: [
      {
        id: 'scen-pr-base',
        name: 'Baseline Post-Speech Egress',
        createdAt: '2026-12-16T09:10:00Z',
        seed: 51804,
        isImmutableBaseline: true,
        interventionTier: 0,
        failedExitId: null,
        customBarriers: [],
        geometryRevision: 'v1.0',
        calibratedWidthMeters: 40,
        demandRatePerMin: 1450,
        demandProfileLabel: 'Post-Speech Egress (1,800 surge)',
        solverKernel: 'Neural SFM ONNX WASM SIMD',
        solverVersion: '2.4.0',
        minThroatMeters: 3.0,
        isLocalOnly: true,
        metrics: {
          peakDensity: 6.1,
          worstLos: 'F',
          crushExposureSec: 12.6,
          rsetSec: 114,
          asetTargetSec: 90,
          throughputPerMin: 510,
          status: 'FAIL',
          series: [1.8, 2.9, 4.3, 5.4, 5.9, 6.1, 5.8, 5.6, 5.5, 5.2],
        },
      },
      {
        id: 'scen-pr-relief',
        name: 'Side Relief Gates + Chicanes',
        createdAt: '2026-12-16T09:16:00Z',
        seed: 51804,
        interventionTier: 3,
        failedExitId: null,
        customBarriers: [],
        geometryRevision: 'v1.0',
        calibratedWidthMeters: 40,
        demandRatePerMin: 1450,
        demandProfileLabel: 'Post-Speech Egress (1,800 surge)',
        solverKernel: 'Neural SFM ONNX WASM SIMD',
        solverVersion: '2.4.0',
        interventionTimestampSec: 6.5,
        minThroatMeters: 3.0,
        isLocalOnly: true,
        metrics: {
          peakDensity: 2.7,
          worstLos: 'D',
          crushExposureSec: 0,
          rsetSec: 74,
          asetTargetSec: 90,
          throughputPerMin: 1180,
          status: 'PASS',
          series: [1.8, 2.4, 2.9, 2.8, 2.7, 2.6, 2.5, 2.4, 2.3, 2.2],
        },
      },
    ],
  },
  {
    id: 'proj-festival-shrine',
    name: 'Festival / Shrine 90° Checkpoint Corridor',
    industry: 'Festival',
    dimensionsLabel: '48m × 31m · 3.0m Corner',
    presetId: 'festival-shrine-turn',
    activeScenarioId: 'scen-fs-base',
    scenarios: [
      {
        id: 'scen-fs-base',
        name: 'Baseline 90° Corner Arching',
        createdAt: '2026-12-16T09:40:00Z',
        seed: 33912,
        isImmutableBaseline: true,
        interventionTier: 0,
        failedExitId: null,
        customBarriers: [],
        geometryRevision: 'v1.0',
        calibratedWidthMeters: 48,
        demandRatePerMin: 980,
        demandProfileLabel: 'Darshan Surge (1,100 ppl)',
        solverKernel: 'Neural SFM ONNX WASM SIMD',
        solverVersion: '2.4.0',
        minThroatMeters: 3.0,
        isLocalOnly: true,
        metrics: {
          peakDensity: 4.9,
          worstLos: 'E',
          crushExposureSec: 5.4,
          rsetSec: 92,
          asetTargetSec: 90,
          throughputPerMin: 460,
          status: 'FAIL',
          series: [1.4, 2.5, 3.6, 4.4, 4.8, 4.9, 4.7, 4.5, 4.3, 4.1],
        },
      },
    ],
  },
  {
    id: 'proj-grand-terminal',
    name: 'Grand Terminal Concourse',
    industry: 'Transit',
    dimensionsLabel: '60m × 39m · 2,340 m²',
    presetId: 'central-pinch',
    activeScenarioId: 'scen-gt-base',
    scenarios: [
      {
        id: 'scen-gt-base',
        name: 'Baseline Rush Hour',
        createdAt: '2026-12-10T09:15:00Z',
        seed: 48210,
        isImmutableBaseline: true,
        interventionTier: 0,
        failedExitId: null,
        customBarriers: [],
        geometryRevision: 'v1.0',
        calibratedWidthMeters: 60,
        demandRatePerMin: 1320,
        demandProfileLabel: 'Rush Hour (1,850 surge)',
        solverKernel: 'Neural SFM ONNX WASM SIMD',
        solverVersion: '2.4.0',
        interventionTimestampSec: null,
        minThroatMeters: 4.5,
        isLocalOnly: true,
        eventTimeline: [
          { simTime: 0.0, message: 'Simulation initialized under Baseline Rush Hour demand', level: 'info' },
          { simTime: 14.0, message: 'Modeled bottleneck exceeds 5.0 ppl/m² critical alert line', level: 'critical' },
        ],
        metrics: {
          peakDensity: 5.8,
          worstLos: 'F',
          crushExposureSec: 11.4,
          rsetSec: 98,
          asetTargetSec: 90,
          throughputPerMin: 520,
          status: 'FAIL',
          series: [1.6, 2.5, 3.8, 4.9, 5.6, 5.8, 5.5, 5.7, 5.4, 5.2],
        },
      },
      {
        id: 'scen-gt-tier2',
        name: 'Tier-2 Bypass & Splitter',
        createdAt: '2026-12-10T09:22:00Z',
        seed: 48210,
        interventionTier: 2,
        failedExitId: null,
        customBarriers: [],
        geometryRevision: 'v1.0',
        calibratedWidthMeters: 60,
        demandRatePerMin: 780,
        demandProfileLabel: 'Rush Hour (780 ppl/min)',
        solverKernel: 'Neural SFM ONNX WASM SIMD',
        solverVersion: '2.4.0',
        interventionTimestampSec: 8.5,
        minThroatMeters: 4.5,
        isLocalOnly: true,
        eventTimeline: [
          { simTime: 0.0, message: 'Matched run initialized from Baseline Rush Hour seed #48210', level: 'info' },
          { simTime: 8.5, message: 'Tier-2 splitter wedge & parallel bypass applied', level: 'info' },
          { simTime: 18.0, message: 'Concourse peak stabilized below 2.5 ppl/m² threshold', level: 'info' },
        ],
        metrics: {
          peakDensity: 2.3,
          worstLos: 'C',
          crushExposureSec: 0,
          rsetSec: 64,
          asetTargetSec: 90,
          throughputPerMin: 860,
          status: 'PASS',
          series: [1.6, 2.2, 2.6, 2.5, 2.4, 2.3, 2.2, 2.3, 2.1, 2.0],
        },
      },
    ],
  },
  {
    id: 'proj-metro-arena',
    name: 'Metro Arena Bowl Egress',
    industry: 'Arena',
    dimensionsLabel: '75m × 49m · 3,675 m²',
    presetId: 'stadium-plaza',
    activeScenarioId: 'scen-ma-base',
    scenarios: [
      {
        id: 'scen-ma-base',
        name: 'Baseline Post-Event Egress',
        createdAt: '2026-12-10T11:05:00Z',
        seed: 19402,
        isImmutableBaseline: true,
        interventionTier: 0,
        failedExitId: null,
        customBarriers: [],
        geometryRevision: 'v1.0',
        calibratedWidthMeters: 75,
        demandRatePerMin: 920,
        demandProfileLabel: 'Surge (920 ppl/min)',
        solverKernel: 'Neural SFM ONNX WASM SIMD',
        solverVersion: '2.4.0',
        minThroatMeters: 4.8,
        isLocalOnly: true,
        metrics: {
          peakDensity: 5.4,
          worstLos: 'F',
          crushExposureSec: 8.2,
          rsetSec: 94,
          asetTargetSec: 90,
          throughputPerMin: 610,
          status: 'FAIL',
          series: [1.4, 2.4, 3.6, 4.7, 5.2, 5.4, 5.1, 4.9, 4.7, 4.5],
        },
      },
      {
        id: 'scen-ma-fail',
        name: 'North Gate Blocked + Bypass',
        createdAt: '2026-12-10T11:12:00Z',
        seed: 19402,
        interventionTier: 3,
        failedExitId: 1,
        blockedExitLabel: 'North Exit Portal #1',
        customBarriers: [],
        geometryRevision: 'v1.0',
        calibratedWidthMeters: 75,
        demandRatePerMin: 920,
        demandProfileLabel: 'Surge (920 ppl/min)',
        solverKernel: 'Neural SFM ONNX WASM SIMD',
        solverVersion: '2.4.0',
        interventionTimestampSec: 11.2,
        minThroatMeters: 4.8,
        isLocalOnly: true,
        metrics: {
          peakDensity: 2.4,
          worstLos: 'D',
          crushExposureSec: 0,
          rsetSec: 71,
          asetTargetSec: 90,
          throughputPerMin: 1020,
          status: 'PASS',
          series: [1.4, 2.3, 3.1, 3.0, 2.8, 2.6, 2.4, 2.3, 2.2, 2.1],
        },
      },
    ],
  },
  {
    id: 'proj-festival-gate',
    name: 'Festival Main Entry Gate',
    industry: 'Festival',
    dimensionsLabel: '62m × 40m · 2,480 m²',
    presetId: 'festival-lturn',
    activeScenarioId: 'scen-fg-base',
    scenarios: [
      {
        id: 'scen-fg-base',
        name: 'Baseline L-Turn Surge',
        createdAt: '2026-12-10T14:20:00Z',
        seed: 73105,
        isImmutableBaseline: true,
        interventionTier: 0,
        failedExitId: null,
        customBarriers: [],
        geometryRevision: 'v1.0',
        calibratedWidthMeters: 62,
        demandRatePerMin: 740,
        demandProfileLabel: 'Surge (740 ppl/min)',
        solverKernel: 'Neural SFM ONNX WASM SIMD',
        solverVersion: '2.4.0',
        minThroatMeters: 4.0,
        isLocalOnly: true,
        metrics: {
          peakDensity: 4.7,
          worstLos: 'E',
          crushExposureSec: 0,
          rsetSec: 88,
          asetTargetSec: 90,
          throughputPerMin: 480,
          status: 'WARN',
          series: [1.5, 2.6, 3.5, 4.1, 4.6, 4.7, 4.5, 4.3, 4.0, 3.8],
        },
      },
      {
        id: 'scen-fg-ring',
        name: 'Outer Boulevard Ring Route',
        createdAt: '2026-12-10T14:28:00Z',
        seed: 73105,
        interventionTier: 2,
        failedExitId: null,
        customBarriers: [],
        geometryRevision: 'v1.0',
        calibratedWidthMeters: 62,
        demandRatePerMin: 740,
        demandProfileLabel: 'Surge (740 ppl/min)',
        solverKernel: 'Neural SFM ONNX WASM SIMD',
        solverVersion: '2.4.0',
        interventionTimestampSec: 9.0,
        minThroatMeters: 4.0,
        isLocalOnly: true,
        metrics: {
          peakDensity: 2.2,
          worstLos: 'C',
          crushExposureSec: 0,
          rsetSec: 68,
          asetTargetSec: 90,
          throughputPerMin: 790,
          status: 'PASS',
          series: [1.5, 2.1, 2.4, 2.5, 2.4, 2.3, 2.2, 2.1, 2.0, 1.9],
        },
      },
    ],
  },
  {
    id: 'proj-intl-terminal',
    name: 'International Terminal B',
    industry: 'Airport',
    dimensionsLabel: '70m × 46m · 3,220 m²',
    presetId: 'expo-maze',
    activeScenarioId: 'scen-it-base',
    scenarios: [
      {
        id: 'scen-it-base',
        name: 'Baseline Concourse Evac',
        createdAt: '2026-12-10T16:35:00Z',
        seed: 60913,
        isImmutableBaseline: true,
        interventionTier: 0,
        failedExitId: null,
        customBarriers: [],
        geometryRevision: 'v1.0',
        calibratedWidthMeters: 70,
        demandRatePerMin: 820,
        demandProfileLabel: 'Evacuation (820 ppl/min)',
        solverKernel: 'Neural SFM ONNX WASM SIMD',
        solverVersion: '2.4.0',
        minThroatMeters: 4.2,
        isLocalOnly: true,
        metrics: {
          peakDensity: 5.2,
          worstLos: 'F',
          crushExposureSec: 6.1,
          rsetSec: 94,
          asetTargetSec: 90,
          throughputPerMin: 560,
          status: 'FAIL',
          series: [1.5, 2.4, 3.5, 4.4, 5.0, 5.2, 5.0, 4.8, 4.6, 4.4],
        },
      },
      {
        id: 'scen-it-mitigated',
        name: 'Dual-Portal Balanced Flow',
        createdAt: '2026-12-10T16:44:00Z',
        seed: 60913,
        interventionTier: 2,
        failedExitId: null,
        customBarriers: [],
        geometryRevision: 'v1.0',
        calibratedWidthMeters: 70,
        demandRatePerMin: 820,
        demandProfileLabel: 'Evacuation (820 ppl/min)',
        solverKernel: 'Neural SFM ONNX WASM SIMD',
        solverVersion: '2.4.0',
        interventionTimestampSec: 7.4,
        minThroatMeters: 4.2,
        isLocalOnly: true,
        metrics: {
          peakDensity: 2.1,
          worstLos: 'C',
          crushExposureSec: 0,
          rsetSec: 66,
          asetTargetSec: 90,
          throughputPerMin: 980,
          status: 'PASS',
          series: [1.5, 2.0, 2.3, 2.4, 2.3, 2.2, 2.1, 2.0, 1.9, 1.8],
        },
      },
    ],
  },
];

const SAMPLE_SCENARIO_IDS = new Set([
  'scen-rf-base',
  'scen-rf-split',
  'scen-pr-base',
  'scen-pr-relief',
  'scen-fs-base',
  'scen-gt-base',
  'scen-gt-tier2',
  'scen-ma-base',
  'scen-ma-fail',
  'scen-fg-base',
  'scen-fg-ring',
  'scen-it-base',
  'scen-it-mitigated',
]);

function normalizeProjects(projects: VenueProject[]): VenueProject[] {
  return projects.map((p) => ({
    ...p,
    scenarios: p.scenarios.map((sc) => ({
      ...sc,
      isSampleBenchmark:
        sc.isSampleBenchmark !== undefined
          ? sc.isSampleBenchmark
          : SAMPLE_SCENARIO_IDS.has(sc.id),
    })),
  }));
}

function loadInitialProjects(): VenueProject[] {
  if (typeof window === 'undefined') return normalizeProjects(DEFAULT_PROJECTS);
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return normalizeProjects(DEFAULT_PROJECTS);
    const parsed = JSON.parse(raw) as VenueProject[];
    if (Array.isArray(parsed) && parsed.length > 0) return normalizeProjects(parsed);
  } catch {
    // ignore storage errors
  }
  return normalizeProjects(DEFAULT_PROJECTS);
}

function persistProjects(projects: VenueProject[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(projects));
  } catch {
    // ignore quota restrictions
  }
}

interface ProjectStoreState {
  projects: VenueProject[];
  activeProjectId: string;
  importWizardPending: boolean;
  studioDirty: boolean;
  comparePair: { scenAId: string; scenBId: string } | null;
  selectedReportScenarioId: string | null;
  setImportWizardPending: (open: boolean) => void;
  setStudioDirty: (dirty: boolean) => void;
  setActiveProject: (projectId: string) => void;
  setActiveScenario: (projectId: string, scenarioId: string) => void;
  setComparePair: (scenAId: string, scenBId: string) => void;
  setSelectedReportScenarioId: (scenarioId: string | null) => void;
  attachScenarioSnapshot: (projectId: string, scenarioId: string, dataUrl: string) => void;
  duplicateScenario: (
    projectId: string,
    sourceScenarioId: string,
    newName?: string
  ) => VenueScenario | null;
  recordScenarioMetrics: (
    projectId: string,
    scenarioId: string,
    patch: Partial<VenueScenario> & { metrics?: Partial<VenueScenario['metrics']> }
  ) => VenueScenario | null;
  createCustomProject: (opts: {
    name: string;
    industry: VenueProject['industry'];
    widthMeters: number;
    cols: number;
    rows: number;
    presetId?: string;
    demandRatePerMin?: number;
    demandProfileLabel?: string;
  }) => VenueProject;
}

export const useProjectStore = create<ProjectStoreState>((set, get) => ({
  projects: loadInitialProjects(),
  activeProjectId: loadInitialProjects()[0].id,
  importWizardPending: false,
  studioDirty: false,
  comparePair: null,
  selectedReportScenarioId: null,

  setImportWizardPending: (open) => set({ importWizardPending: open }),

  setStudioDirty: (dirty) => set({ studioDirty: dirty }),

  setActiveProject: (projectId) =>
    set({ activeProjectId: projectId, comparePair: null, selectedReportScenarioId: null }),

  setActiveScenario: (projectId, scenarioId) =>
    set((s) => {
      const next = s.projects.map((p) =>
        p.id === projectId ? { ...p, activeScenarioId: scenarioId } : p
      );
      persistProjects(next);
      return { projects: next, activeProjectId: projectId };
    }),

  setComparePair: (scenAId, scenBId) => set({ comparePair: { scenAId, scenBId } }),

  setSelectedReportScenarioId: (scenarioId) => set({ selectedReportScenarioId: scenarioId }),

  attachScenarioSnapshot: (projectId, scenarioId, dataUrl) =>
    set((s) => {
      const next = s.projects.map((p) => {
        if (p.id !== projectId) return p;
        return {
          ...p,
          scenarios: p.scenarios.map((sc) =>
            sc.id === scenarioId ? { ...sc, snapshotDataUrl: dataUrl } : sc
          ),
        };
      });
      persistProjects(next);
      return {
        projects: next,
        selectedReportScenarioId: scenarioId,
      };
    }),

  duplicateScenario: (projectId, sourceScenarioId, newName) => {
    const proj = get().projects.find((p) => p.id === projectId);
    const src = proj?.scenarios.find((sc) => sc.id === sourceScenarioId);
    if (!proj || !src) return null;

    const copy: VenueScenario = {
      ...src,
      id: `scen-${Date.now()}`,
      name: newName ?? `${src.name} (Branch ${proj.scenarios.length + 1})`,
      createdAt: new Date().toISOString(),
      isImmutableBaseline: false,
      customBarriers: [...src.customBarriers],
      eventTimeline: src.eventTimeline ? [...src.eventTimeline] : undefined,
      metrics: { ...src.metrics, status: 'DRAFT' },
    };

    const next = get().projects.map((p) =>
      p.id === projectId
        ? { ...p, scenarios: [...p.scenarios, copy], activeScenarioId: copy.id }
        : p
    );
    persistProjects(next);
    set({ projects: next, activeProjectId: projectId });
    return copy;
  },

  recordScenarioMetrics: (projectId, scenarioId, patch) => {
    const state = get();
    const proj = state.projects.find((p) => p.id === projectId);
    const target = proj?.scenarios.find((sc) => sc.id === scenarioId);
    if (!proj || !target) return null;

    // Revision 2 §3 / §5: Saved baselines are immutable; saving an intervention creates a branch
    if (
      target.isImmutableBaseline &&
      ((patch.interventionTier ?? target.interventionTier) > 0 ||
        (patch.failedExitId ?? target.failedExitId) !== null)
    ) {
      const branched: VenueScenario = {
        ...target,
        ...patch,
        id: `scen-${Date.now()}`,
        name:
          patch.name ??
          `Live Branch (${patch.interventionTier ? `Tier-${patch.interventionTier}` : 'Exit Audit'})`,
        createdAt: new Date().toISOString(),
        isImmutableBaseline: false,
        isSampleBenchmark: false,
        metrics: patch.metrics ? { ...target.metrics, ...patch.metrics } : target.metrics,
      };
      const next = state.projects.map((p) =>
        p.id === projectId
          ? {
              ...p,
              scenarios: [...p.scenarios, branched],
              activeScenarioId: branched.id,
            }
          : p
      );
      persistProjects(next);
      set({
        projects: next,
        comparePair: { scenAId: target.id, scenBId: branched.id },
        selectedReportScenarioId: branched.id,
      });
      return branched;
    }

    let updatedScenario: VenueScenario | null = null;
    const next = state.projects.map((p) => {
      if (p.id !== projectId) return p;
      return {
        ...p,
        scenarios: p.scenarios.map((sc) => {
          if (sc.id !== scenarioId) return sc;
          updatedScenario = {
            ...sc,
            ...patch,
            isSampleBenchmark: patch.isSampleBenchmark ?? false,
            metrics: patch.metrics ? { ...sc.metrics, ...patch.metrics } : sc.metrics,
          };
          return updatedScenario;
        }),
      };
    });
    persistProjects(next);
    set({ projects: next, selectedReportScenarioId: scenarioId });
    return updatedScenario;
  },

  createCustomProject: ({
    name,
    industry,
    widthMeters,
    cols,
    rows,
    presetId,
    demandRatePerMin,
    demandProfileLabel,
  }) => {
    const depthMeters = Math.round((widthMeters * rows) / Math.max(1, cols));
    const areaM2 = Math.round(widthMeters * depthMeters);
    const id = `proj-${Date.now()}`;
    const scenId = `scen-${Date.now()}-base`;
    const newProj: VenueProject = {
      id,
      name,
      industry,
      dimensionsLabel: `${Math.round(widthMeters)}m × ${depthMeters}m · ${areaM2.toLocaleString()} m²`,
      presetId: presetId ?? 'blank-canvas',
      activeScenarioId: scenId,
      scenarios: [
        {
          id: scenId,
          name: 'Baseline Study',
          createdAt: new Date().toISOString(),
          seed: Math.floor(10000 + Math.random() * 89999),
          isImmutableBaseline: true,
          interventionTier: 0,
          failedExitId: null,
          customBarriers: [],
          geometryRevision: 'v1.0',
          calibratedWidthMeters: Math.round(widthMeters),
          demandRatePerMin: demandRatePerMin ?? 780,
          demandProfileLabel: demandProfileLabel ?? 'Custom Import',
          solverKernel: 'Neural SFM ONNX WASM SIMD',
          solverVersion: '2.4.0',
          isLocalOnly: true,
          metrics: {
            peakDensity: 0,
            worstLos: 'A',
            crushExposureSec: 0,
            rsetSec: null,
            asetTargetSec: 90,
            throughputPerMin: 0,
            status: 'NOT_ASSESSED',
            series: [0, 0, 0, 0, 0],
          },
        },
      ],
    };
    const next = [newProj, ...get().projects];
    persistProjects(next);
    set({ projects: next, activeProjectId: newProj.id });
    return newProj;
  },
}));
