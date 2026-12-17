import { create } from 'zustand';
import { CrowdSimulation } from '../engine/crowdPhysics';
import {
  buildBomFromDirectives,
  HARDWARE_CATALOG,
  isHardwareSafeAtDensity,
} from '../constants/hardwareCatalog';
import { isConnectivityPreserved, stripBarricades } from '../engine/optimizer';
import {
  allocateOptimizerJobId,
  cancelOptimizerJob,
  RolloutProgressInfo,
  runChaosAuditWorker,
  runOptimizeSurgeWorker,
  runSafeThresholdWorker,
  runVerifyManualPlacementWorker,
} from '../workers/optimizerClient';
import { cloneVenueGrid, getPresetDemandConfig, VENUE_PRESETS } from '../presets/venues';
import {
  logoutAccount,
  optimizeLayoutOnServer,
} from '../services/api';
import { applyDomTheme, readInitialUiTheme, UiThemeMode } from '../theme/warmConcrete';
import {
  AppPage,
  ArrivalMode,
  BehaviorMode,
  BudgetTier,
  ByoiInventoryKey,
  CameraPreset,
  CellType,
  ChaosAuditReport,
  CrowdZoneRect,
  DensityPoint,
  EvacuationSample,
  FloorLens,
  InterventionMarker,
  ManualBarrierHardwareId,
  ManualPlacementVerdict,
  MarshalBeacon,
  OperationalEvent,
  OptimizerMode,
  RerouteDirective,
  SavedVenueItem,
  SimulationMode,
  TelemetryPoint,
  TelemetrySnapshot,
  TwinInspectorTab,
  UnitSystem,
  UserInventory,
  UserProfile,
  VenueGrid,
  ViewportTool,
} from '../types';

const UNIT_STORAGE_KEY = 'crowdflow_unit_system_v1';

function readInitialUnitSystem(): UnitSystem {
  if (typeof window === 'undefined') return 'metric';
  try {
    const saved = window.localStorage.getItem(UNIT_STORAGE_KEY);
    if (saved === 'imperial' || saved === 'metric') return saved;
  } catch {
    // ignore storage errors
  }
  return 'metric';
}

const defaultPreset = cloneVenueGrid(VENUE_PRESETS[0]);
const defaultDemand = getPresetDemandConfig(defaultPreset.id);
const initialUiTheme = readInitialUiTheme();
applyDomTheme(initialUiTheme);
export const simEngine = new CrowdSimulation(defaultPreset);
simEngine.setNeuralEnabled(false);
simEngine.crowdRange = [Math.min(defaultDemand.crowdRange[0], 500), Math.min(defaultDemand.crowdRange[1], 500)];
simEngine.targetPeople = Math.min(defaultDemand.crowdRange[1], 500);
simEngine.incomingRatePerMin = Math.min(defaultDemand.incomingRatePerMin, 500);
simEngine.resetAgents();

function formatClock(): string {
  const now = new Date();
  return now.toLocaleTimeString([], {
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export interface DispatchEntry {
  id: string;
  time: string;
  tier: 0 | 1 | 2 | 3;
  orders: string[];
}

export interface SimUndoSnapshot {
  cells: Uint8Array;
  beacons: MarshalBeacon[];
}

function normalizeAppPage(
  page: AppPage
): 'INTRO' | 'VENUES' | 'STUDIO' | 'TWIN' | 'GEAR' | 'COMPARE' | 'REPORTS' | 'VALIDATION' | 'TERMS' | 'PRIVACY' | 'REFUNDS' | 'LIVE' | 'REVIEW' {
  if (page === 'SETUP' || page === 'STUDIO') return 'STUDIO';
  if (page === 'SIM' || page === 'TWIN') return 'TWIN';
  if (page === 'GEAR') return 'GEAR';
  if (page === 'DASHBOARD' || page === 'VENUES') return 'VENUES';
  if (page === 'METHODOLOGY' || page === 'VALIDATION') return 'VALIDATION';
  if (page === 'COMPARE') return 'COMPARE';
  if (page === 'REPORTS') return 'REPORTS';
  if (page === 'TERMS') return 'TERMS';
  if (page === 'PRIVACY') return 'PRIVACY';
  if (page === 'REFUNDS') return 'REFUNDS';
  if (page === 'LIVE') return 'LIVE';
  if (page === 'REVIEW') return 'REVIEW';
  return 'INTRO';
}

export function readLiveTokenFromPathname(): string | null {
  if (typeof window === 'undefined') return null;
  const m = window.location.pathname.match(/^\/live\/([^/?#]+)/i);
  return m ? decodeURIComponent(m[1]) : null;
}

export function readReviewTokenFromPathname(): string | null {
  if (typeof window === 'undefined') return null;
  const m = window.location.pathname.match(/^\/review\/([^/?#]+)/i);
  return m ? decodeURIComponent(m[1]) : null;
}

function pageFromPathname(): AppPage {
  if (typeof window === 'undefined') return 'INTRO';
  const p = window.location.pathname.toLowerCase();
  if (p.startsWith('/live/')) return 'LIVE';
  if (p.startsWith('/review/')) return 'REVIEW';
  if (p === '/terms') return 'TERMS';
  if (p === '/privacy') return 'PRIVACY';
  if (p === '/refunds') return 'REFUNDS';
  if (p === '/app/validation' || p === '/methodology') return 'VALIDATION';
  if (p === '/app/venues' || p === '/dashboard') return 'VENUES';
  if (p === '/app/studio' || p === '/setup') return 'STUDIO';
  if (p === '/app/twin' || p === '/sim') return 'TWIN';
  if (p === '/app/gear') return 'GEAR';
  if (p === '/app/compare') return 'COMPARE';
  if (p === '/app/reports') return 'REPORTS';
  return 'INTRO';
}

function syncPathnameForPage(page: AppPage, push = false): void {
  if (typeof window === 'undefined') return;
  const canonical = normalizeAppPage(page);
  if (canonical === 'LIVE' || canonical === 'REVIEW') return;
  const map: Record<Exclude<typeof canonical, 'LIVE' | 'REVIEW'>, string> = {
    INTRO: '/',
    VENUES: '/app/venues',
    STUDIO: '/app/studio',
    TWIN: '/app/twin',
    GEAR: '/app/gear',
    COMPARE: '/app/compare',
    REPORTS: '/app/reports',
    VALIDATION: '/app/validation',
    TERMS: '/terms',
    PRIVACY: '/privacy',
    REFUNDS: '/refunds',
  };
  const target = map[canonical] || '/';
  if (window.location.pathname !== target) {
    try {
      if (push) {
        window.history.pushState(null, '', target);
      } else {
        window.history.replaceState(null, '', target);
      }
    } catch {
      // ignore sandboxed history restrictions
    }
  }
}

interface SimStoreState {
  currentPage: AppPage;
  uiTheme: UiThemeMode;
  activePresetId: string;
  gridVersion: number;
  incomingRatePerMin: number;
  crowdRange: [number, number];
  arrivalMode: ArrivalMode;
  behaviorMode: BehaviorMode;
  neuralEnabled: boolean;
  selectedAgentIdx: number | null;
  failedExitId: number | null;
  blockedExitTested: boolean;
  blockedExitPeakDuringTest: number;
  asetTargetSec: number;
  evacuationCurve: EvacuationSample[];
  rsetSec: number | null;
  timeScale: number;
  simulationMode: SimulationMode;
  crowdZone: CrowdZoneRect | null;
  areaCrowdCount: number;
  marshalBeacons: MarshalBeacon[];
  stagedPhysicalGrid: VenueGrid | null;
  simUndoStack: SimUndoSnapshot[];
  isPlaying: boolean;
  showHeatmap: boolean;
  floorLens: FloorLens;
  viewportTool: ViewportTool;
  unitSystem: UnitSystem;
  measurePoints: {
    a: { wx: number; wz: number } | null;
    b: { wx: number; wz: number } | null;
  };
  cameraPreset: CameraPreset;
  cameraTrigger: number;
  extrudeSeq: number;
  reroutePulseSeq: number;
  rerouteActive: boolean;
  optimizedAtRate: number | null;
  dynamicHazardActive: boolean;
  baselinePeakBeforeFix: number | null;
  baselineTransitBeforeFix: number | null;
  diagnosisSummary: string;
  nominalVerdict: string | null;
  replayToast: string | null;
  optimizerSimulating: boolean;
  activeOptimizerJobId: number;
  activeThresholdJobId: number;
  activeChaosJobId: number;
  optimizerProgress: RolloutProgressInfo | null;
  safeThresholdLoading: boolean;
  chaosAuditLoading: boolean;
  twinInspectorTab: TwinInspectorTab;
  showCalloutLabels: boolean;
  selectedManualHardware: ManualBarrierHardwareId;
  manualBarrierAngleDeg: 0 | 30 | 45 | 90;
  manualSafetyWarning: string | null;
  manualVerification: ManualPlacementVerdict | null;
  budgetTier: BudgetTier;
  optimizerMode: OptimizerMode;
  userInventory: UserInventory;
  telemetry: TelemetrySnapshot;
  densityHistory: DensityPoint[];
  telemetryHistory: TelemetryPoint[];
  baselineGhostHistory: TelemetryPoint[] | null;
  interventionMarkers: InterventionMarker[];
  timeToCrushSec: number | null;
  crushExposureSec: number;
  eventLog: OperationalEvent[];
  _archWarnActive: boolean;
  _crushCritActive: boolean;
  _wasHighDensity: boolean;
  dispatchLog: DispatchEntry[];
  fps: number;
  user: UserProfile | null;
  authModalOpen: boolean;
  authInitialMode: 'LOGIN' | 'REGISTER';
  authPromptReason: string | null;
  pendingAuthReturnPage: AppPage | null;
  quickStartProgress: {
    observed: boolean;
    blockedExit: boolean;
    mitigated: boolean;
  };
  activeSavedVenueId: string | null;
  activeSavedVenueVersion: number;
  originalBlueprintDataUrl: string | null;
  liveSnapshotDataUrl: string | null;
  inventoryDirty: boolean;
  tierMaxAgents: number;
  freeOptimizePreviewUsed: boolean;

  setPage: (page: AppPage) => void;
  setLiveSnapshotDataUrl: (url: string | null) => void;
  syncEntitlementCapabilities: (maxAgents: number, neuralSfm: boolean) => void;
  markFreeOptimizePreviewUsed: () => void;
  setUiTheme: (theme: UiThemeMode) => void;
  setTimeScale: (scale: number) => void;
  setBehaviorMode: (mode: BehaviorMode) => void;
  setNeuralEnabled: (enabled: boolean) => void;
  setSelectedAgentIdx: (idx: number | null) => void;
  failPrimaryExit: () => void;
  restoreFailedExits: () => void;
  setAsetTargetSec: (sec: number) => void;
  stepSingleFrame: () => void;
  drawBarrierLine: (x0: number, z0: number, x1: number, z1: number) => void;
  toggleMarshalBeaconAt: (gx: number, gz: number) => void;
  setSelectedManualHardware: (hw: ManualBarrierHardwareId) => void;
  cycleManualBarrierAngle: () => void;
  placeCustomModularHardwareAt: (wx: number, wz: number) => void;
  verifyManualPlacement: () => Promise<ManualPlacementVerdict | null>;
  clearManualPlacements: () => void;
  cancelActiveOptimization: () => void;
  clearReplayToast: () => void;
  setTwinInspectorTab: (tab: TwinInspectorTab) => void;
  toggleCalloutLabels: () => void;
  computeVenueSafeCapacity: () => Promise<void>;
  runChaosAudit: () => Promise<ChaosAuditReport | null>;
  undoSimEdit: () => void;
  openAuthModal: (returnPage?: AppPage, reason?: string, initialMode?: 'LOGIN' | 'REGISTER') => void;
  closeAuthModal: () => void;
  setUser: (user: UserProfile | null) => void;
  logout: () => void;
  setSavedVenueMeta: (venueId: string | null, version: number) => void;
  loadSavedVenue: (venue: SavedVenueItem, targetPage: 'SETUP' | 'SIM') => void;
  setOriginalBlueprintDataUrl: (url: string | null) => void;
  selectPreset: (id: string) => void;
  launchFromSetup: (
    grid: VenueGrid,
    crowdRange: [number, number],
    incomingRatePerMin: number,
    mode: ArrivalMode,
    simMode?: SimulationMode,
    areaCrowdCount?: number,
    crowdZone?: CrowdZoneRect | null,
    crowdMask?: Uint8Array | null
  ) => void;
  setIncomingRatePerMin: (rate: number) => void;
  triggerSurge: (extraPeople: number) => void;
  setArrivalMode: (mode: ArrivalMode) => void;
  toggleGateAt: (gx: number, gz: number, gateType: CellType.SPAWN | CellType.EXIT) => void;
  setSimulationMode: (mode: SimulationMode, areaCount?: number, zone?: CrowdZoneRect | null) => void;
  deployAreaCrowdAndSimulateExit: (zone: CrowdZoneRect | null, crowdCount?: number) => void;
  setAreaCrowdCount: (count: number) => void;
  deployAdaptiveRerouting: () => Promise<void>;
  applyCounterfactualReroute: () => Promise<void>;
  reoptimizeRerouting: () => Promise<void>;
  optimizeForFullSurgePredictive: () => Promise<void>;
  resetBaseline: () => void;
  toggleHazardAt: (gx: number, gz: number) => void;
  placeDynamicHazardAt: (gx: number, gz: number) => void;
  toggleDynamicHazard: () => void;
  clearAllHazards: () => void;
  setCameraPreset: (preset: CameraPreset) => void;
  setFreeViewSilent: () => void;
  setViewportTool: (tool: ViewportTool) => void;
  setBudgetTier: (tier: BudgetTier) => void;
  setOptimizerMode: (mode: OptimizerMode) => void;
  setUserInventoryCount: (key: ByoiInventoryKey, count: number) => void;
  applyEmptyInventoryPreset: () => void;
  setUnitSystem: (unit: UnitSystem) => void;
  toggleUnitSystem: () => void;
  setMeasurePoints: (a: { wx: number; wz: number } | null, b: { wx: number; wz: number } | null) => void;
  clearMeasurePoints: () => void;
  setFloorLens: (lens: FloorLens) => void;
  toggleHeatmap: () => void;
  togglePlaying: () => void;
  resetSimulation: () => void;
  pushTelemetry: (snapshot: TelemetrySnapshot, fps: number) => void;
}

export const useSimStore = create<SimStoreState>((set, get) => ({
  currentPage: pageFromPathname(),
  uiTheme: initialUiTheme,
  activePresetId: defaultPreset.id,
  gridVersion: 1,
  incomingRatePerMin: Math.min(defaultDemand.incomingRatePerMin, 500),
  crowdRange: [Math.min(defaultDemand.crowdRange[0], 500), Math.min(defaultDemand.crowdRange[1], 500)],
  arrivalMode: 'STEADY',
  behaviorMode: 'NORMAL',
  neuralEnabled: false,
  selectedAgentIdx: null,
  failedExitId: null,
  blockedExitTested: false,
  blockedExitPeakDuringTest: 0,
  asetTargetSec: 90,
  evacuationCurve: [],
  rsetSec: null,
  timeScale: 1,
  simulationMode: 'INFLOW',
  crowdZone: null,
  areaCrowdCount: 450,
  marshalBeacons: [],
  stagedPhysicalGrid: null,
  simUndoStack: [],
  isPlaying: true,
  showHeatmap: true,
  floorLens: 'thermal',
  viewportTool: 'ORBIT',
  unitSystem: readInitialUnitSystem(),
  measurePoints: { a: null, b: null },
  cameraPreset: 'OVERVIEW',
  cameraTrigger: 1,
  extrudeSeq: 0,
  reroutePulseSeq: 0,
  rerouteActive: false,
  optimizedAtRate: null,
  dynamicHazardActive: false,
  baselinePeakBeforeFix: null,
  baselineTransitBeforeFix: null,
  diagnosisSummary: 'Monitoring baseline crowd distribution and corridor saturation.',
  nominalVerdict: null,
  replayToast: null,
  optimizerSimulating: false,
  activeOptimizerJobId: 0,
  activeThresholdJobId: 0,
  activeChaosJobId: 0,
  optimizerProgress: null,
  safeThresholdLoading: false,
  chaosAuditLoading: false,
  twinInspectorTab: 'solve',
  showCalloutLabels: true,
  budgetTier: 'mid_venue',
  selectedManualHardware: 'steel_barricade',
  manualBarrierAngleDeg: 0,
  manualSafetyWarning: null,
  manualVerification: null,
  optimizerMode: 'recommended',
  inventoryDirty: false,
  tierMaxAgents: 500,
  freeOptimizePreviewUsed: false,
  userInventory: {
    steel_barricade: 6,
    water_barrier: 0,
    stanchion_belt: 8,
    cones_tape: 6,
    tables_planters: 2,
    directional_marshal: 2,
  },
  telemetry: simEngine.getTelemetrySnapshot(),
  densityHistory: [{ t: Date.now(), density: 0, rerouteActive: false }],
  telemetryHistory: [],
  baselineGhostHistory: null,
  interventionMarkers: [],
  timeToCrushSec: null,
  crushExposureSec: 0,
  eventLog: [
    {
      id: 'evt-init',
      simTime: 0,
      message: 'CONTROL ROOM INITIALIZED · MONITORING BASELINE',
      level: 'info',
    },
  ],
  _archWarnActive: false,
  _crushCritActive: false,
  _wasHighDensity: false,
  dispatchLog: [
    {
      id: 'init',
      time: formatClock(),
      tier: 0,
      orders: [
        'Digital twin initialized. Monitor incoming flow rate against the 5.0 ppl/m² crush limit.',
      ],
    },
  ],
  fps: 60,
  user: null,
  authModalOpen: false,
  authInitialMode: 'LOGIN',
  authPromptReason: null,
  quickStartProgress: {
    observed: false,
    blockedExit: false,
    mitigated: false,
  },
  activeSavedVenueId: null,
  activeSavedVenueVersion: 1,
  originalBlueprintDataUrl: null,
  liveSnapshotDataUrl: null,

  setPage: (page) => {
    const canonical = normalizeAppPage(page);
    syncPathnameForPage(canonical, true);
    set((s) => ({
      currentPage: canonical,
      viewportTool:
        canonical !== 'TWIN' && s.viewportTool === 'PLACE_CUSTOM_BARRIER'
          ? 'ORBIT'
          : s.viewportTool,
      quickStartProgress:
        canonical === 'COMPARE' && !s.quickStartProgress.mitigated
          ? { ...s.quickStartProgress, mitigated: true }
          : s.quickStartProgress,
    }));
  },
  setLiveSnapshotDataUrl: (url) => set({ liveSnapshotDataUrl: url }),
  markFreeOptimizePreviewUsed: () => set({ freeOptimizePreviewUsed: true }),
  syncEntitlementCapabilities: (maxAgents, neuralSfm) => {
    const prev = get();
    const safeCap = Math.max(500, maxAgents);
    simEngine.setNeuralEnabled(neuralSfm);
    const presetDemand = getPresetDemandConfig(prev.activePresetId);
    const isPresetKnown = VENUE_PRESETS.some((p) => p.id === prev.activePresetId);

    let nextRange: [number, number] = prev.crowdRange;
    let nextRate = prev.incomingRatePerMin;
    if (safeCap < prev.crowdRange[1] || safeCap < prev.incomingRatePerMin) {
      nextRange = [Math.min(prev.crowdRange[0], safeCap), Math.min(prev.crowdRange[1], safeCap)];
      nextRate = Math.min(prev.incomingRatePerMin, safeCap);
    } else if (safeCap > prev.tierMaxAgents && isPresetKnown) {
      nextRange = [
        Math.min(presetDemand.crowdRange[0], safeCap),
        Math.min(presetDemand.crowdRange[1], safeCap),
      ];
      nextRate = Math.min(presetDemand.incomingRatePerMin, safeCap);
    }

    const demandChanged =
      nextRange[0] !== prev.crowdRange[0] ||
      nextRange[1] !== prev.crowdRange[1] ||
      nextRate !== prev.incomingRatePerMin;

    if (demandChanged) {
      simEngine.crowdRange = nextRange;
      simEngine.targetPeople = nextRange[1];
      simEngine.incomingRatePerMin = nextRate;
      if (simEngine.buffer.activeCount > safeCap) {
        simEngine.resetAgents();
      }
    }

    set({
      tierMaxAgents: safeCap,
      neuralEnabled: neuralSfm,
      freeOptimizePreviewUsed: safeCap > 500 ? false : prev.freeOptimizePreviewUsed,
      crowdRange: nextRange,
      incomingRatePerMin: nextRate,
      telemetry: simEngine.getTelemetrySnapshot(),
    });
  },
  setUiTheme: (theme) => {
    applyDomTheme(theme);
    set({ uiTheme: theme });
  },
  setTimeScale: (scale) => {
    simEngine.timeScale = scale;
    set({ timeScale: scale });
  },
  setBehaviorMode: (mode) => {
    const prevMode = get().behaviorMode;
    simEngine.behaviorMode = mode;
    set((s) => {
      const simT = s.telemetry.elapsedSec;
      const engagedPanic = mode === 'PANIC' && prevMode !== 'PANIC';
      return {
        behaviorMode: mode,
        interventionMarkers: engagedPanic
          ? [...s.interventionMarkers.slice(-19), { simTime: simT, label: '🔥 PANIC', severity: 'critical' }]
          : s.interventionMarkers,
        eventLog: engagedPanic
          ? [
              ...s.eventLog.slice(-29),
              {
                id: `panic-${Date.now()}`,
                simTime: simT,
                message: 'PANIC MODE ENGAGED',
                level: 'critical',
              },
            ]
          : s.eventLog,
      };
    });
  },
  setSelectedAgentIdx: (idx) => {
    simEngine.selectedAgentIdx = idx;
    set({ selectedAgentIdx: idx });
  },
  failPrimaryExit: () => {
    const failed = simEngine.failPrimaryExit();
    if (!failed) {
      set((s) => ({
        eventLog: [
          ...s.eventLog.slice(-29),
          {
            id: `fail-none-${Date.now()}`,
            simTime: s.telemetry.elapsedSec,
            message: 'CANNOT SEAL SOLE EXIT · ADD BACKUP EXIT',
            level: 'warning',
          },
        ],
      }));
      return;
    }
    const snap = simEngine.getTelemetrySnapshot();
    set((s) => ({
      failedExitId: failed.exitId,
      blockedExitTested: true,
      quickStartProgress: s.quickStartProgress.blockedExit
        ? s.quickStartProgress
        : { ...s.quickStartProgress, blockedExit: true },
      blockedExitPeakDuringTest: Math.max(s.blockedExitPeakDuringTest, snap.peakDensity),
      liveSnapshotDataUrl: null,
      gridVersion: s.gridVersion + 1,
      telemetry: snap,
      interventionMarkers: [
        ...s.interventionMarkers.slice(-19),
        { simTime: snap.elapsedSec, label: '⛔ EXIT FAILED', severity: 'critical' },
      ],
      eventLog: [
        ...s.eventLog.slice(-29),
        {
          id: `exit-fail-${Date.now()}`,
          simTime: snap.elapsedSec,
          message: 'PRIMARY EXIT SEALED · REROUTING TO BACKUP EXITS',
          level: 'critical',
        },
      ],
      dispatchLog: [
        {
          id: `exit-fail-${Date.now()}`,
          time: formatClock(),
          tier: simEngine.activeTier,
          orders: [
            `Primary Exit #${String(failed.exitId).padStart(2, '0')} sealed — flow fields & Wall SDF rerouted to surviving exits.`,
          ],
        },
        ...s.dispatchLog.slice(0, 6),
      ],
    }));
  },
  restoreFailedExits: () => {
    simEngine.restoreFailedExits();
    const snap = simEngine.getTelemetrySnapshot();
    set((s) => ({
      failedExitId: null,
      liveSnapshotDataUrl: null,
      gridVersion: s.gridVersion + 1,
      telemetry: snap,
      eventLog: [
        ...s.eventLog.slice(-29),
        {
          id: `exit-restore-${Date.now()}`,
          simTime: snap.elapsedSec,
          message: 'PRIMARY EXIT RESTORED · NORMAL EGRESS',
          level: 'info',
        },
      ],
      dispatchLog: [
        {
          id: `exit-restore-${Date.now()}`,
          time: formatClock(),
          tier: simEngine.activeTier,
          orders: ['Primary Exit restored — multi-exit catchment & shortest routes active.'],
        },
        ...s.dispatchLog.slice(0, 6),
      ],
    }));
  },
  setAsetTargetSec: (sec) => set({ asetTargetSec: Math.max(30, Math.min(300, Math.round(sec))) }),
  setNeuralEnabled: (enabled) => {
    simEngine.setNeuralEnabled(enabled);
    set({
      neuralEnabled: enabled,
      telemetry: simEngine.getTelemetrySnapshot(),
    });
  },
  stepSingleFrame: () => {
    simEngine.stepSingleFrame();
    const snap = simEngine.getTelemetrySnapshot();
    set((s) => ({
      isPlaying: false,
      telemetry: snap,
      densityHistory: [
        ...s.densityHistory.slice(-59),
        { t: Date.now(), density: snap.peakDensity, rerouteActive: s.rerouteActive },
      ],
    }));
  },
  pendingAuthReturnPage: null,
  openAuthModal: (returnPage, reason, initialMode = 'LOGIN') =>
    set((s) => ({
      authModalOpen: true,
      authInitialMode: initialMode,
      authPromptReason: reason ?? null,
      pendingAuthReturnPage: returnPage ?? s.pendingAuthReturnPage ?? s.currentPage,
    })),
  closeAuthModal: () => set({ authModalOpen: false, authPromptReason: null, pendingAuthReturnPage: null }),
  setUser: (user) => {
    set((s) => {
      const target = user && s.pendingAuthReturnPage ? normalizeAppPage(s.pendingAuthReturnPage) : s.currentPage;
      if (user && s.pendingAuthReturnPage) syncPathnameForPage(target);
      return {
        user,
        authModalOpen: false,
        pendingAuthReturnPage: null,
        currentPage: target,
      };
    });
    if (user && typeof window !== 'undefined') {
      void import('./useEntitlementStore').then(({ useEntitlementStore }) =>
        useEntitlementStore.getState().refreshEntitlement(true)
      );
    }
  },
  logout: () => {
    void logoutAccount();
    void simEngine.neuralSfm.init(false);
    if (typeof window !== 'undefined') {
      void import('./useEntitlementStore').then(({ useEntitlementStore }) =>
        useEntitlementStore.getState().resetEntitlement()
      );
    }
    set({
      user: null,
      activeSavedVenueId: null,
      activeSavedVenueVersion: 1,
      currentPage: get().currentPage === 'DASHBOARD' ? 'INTRO' : get().currentPage,
    });
  },
  setSavedVenueMeta: (venueId, version) =>
    set({ activeSavedVenueId: venueId, activeSavedVenueVersion: version }),
  setOriginalBlueprintDataUrl: (url) => set({ originalBlueprintDataUrl: url }),

  loadSavedVenue: (venue, targetPage) => {
    const rawCells = new Uint8Array(venue.cells || []);
    const restoredGrid: VenueGrid = {
      id: venue.id,
      name: venue.name,
      cols: venue.cols,
      rows: venue.rows,
      widthMeters: venue.width_meters,
      cells: rawCells,
      theme: {
        mode: 'DEFAULT_URBAN',
        pavementColor: '#98A0AA',
        buildingColor: '#C4B9A8',
        rooftopColor: '#5B6470',
      },
    };
    const fresh = stripBarricades(cloneVenueGrid(restoredGrid));
    simEngine.activeTier = 0;
    simEngine.bypassSplitRatio = 0;
    simEngine.directives = [];
    simEngine.setMarshalBeacons([]);
    simEngine.setRolloutVerificationResult({
      verifiedDeltaPct: null,
      rolloutMs: null,
      interventionMode: 'NONE',
      fallbackReason: null,
      chaosAudit: null,
    });
    simEngine.dynamicHazardActive = false;
    simEngine.dynamicHazardPos = null;
    simEngine.setGrid(fresh, true);
    simEngine.dispatchOrders = [
      `Loaded saved revision v${venue.version} of "${fresh.name}" (${fresh.widthMeters}m span).`,
    ];
    const mappedTarget = normalizeAppPage(targetPage);
    syncPathnameForPage(mappedTarget);

    set((s) => ({
      currentPage: mappedTarget,
      activePresetId: fresh.id,
      activeSavedVenueId: venue.id,
      activeSavedVenueVersion: venue.version,
      marshalBeacons: [],
      simUndoStack: [],
      liveSnapshotDataUrl: null,
      gridVersion: s.gridVersion + 1,
      rerouteActive: false,
      optimizedAtRate: null,
      stagedPhysicalGrid: null,
      dynamicHazardActive: false,
      baselinePeakBeforeFix: null,
      baselineTransitBeforeFix: null,
      manualSafetyWarning: null,
      manualVerification: null,
      diagnosisSummary: `Monitoring ${fresh.name} (${fresh.widthMeters}m span).`,
      cameraPreset: 'OVERVIEW',
      cameraTrigger: s.cameraTrigger + 1,
      extrudeSeq: s.extrudeSeq + 1,
      telemetry: simEngine.getTelemetrySnapshot(),
      densityHistory: [{ t: Date.now(), density: 0, rerouteActive: false }],
      telemetryHistory: [],
      baselineGhostHistory: null,
      interventionMarkers: [],
      timeToCrushSec: null,
      crushExposureSec: 0,
      selectedAgentIdx: null,
      failedExitId: null,
      blockedExitTested: false,
      blockedExitPeakDuringTest: 0,
      evacuationCurve: [],
      rsetSec: null,
      _archWarnActive: false,
      _crushCritActive: false,
      _wasHighDensity: false,
      eventLog: [
        {
          id: `saved-${Date.now()}`,
          simTime: 0,
          message: `LOADED ${fresh.name.toUpperCase()} · BASELINE MONITORING`,
          level: 'info',
        },
      ],
      dispatchLog: [
        {
          id: `saved-${Date.now()}`,
          time: formatClock(),
          tier: 0,
          orders: simEngine.dispatchOrders,
        },
      ],
    }));
  },

  setTwinInspectorTab: (tab) =>
    set((s) => ({
      twinInspectorTab: tab,
      viewportTool:
        tab !== 'place' && s.viewportTool === 'PLACE_CUSTOM_BARRIER'
          ? 'ORBIT'
          : s.viewportTool,
    })),

  clearReplayToast: () => set({ replayToast: null }),

  toggleCalloutLabels: () => set((s) => ({ showCalloutLabels: !s.showCalloutLabels })),

  computeVenueSafeCapacity: async () => {
    const thresholdJobId = allocateOptimizerJobId();
    const prevThreshold = get().activeThresholdJobId;
    if (prevThreshold > 0) cancelOptimizerJob(prevThreshold);
    const presetAtStart = get().activePresetId;
    const budgetTier = get().budgetTier;
    const optimizerMode = get().optimizerMode;
    const availableInventory = optimizerMode === 'byoi' ? { ...get().userInventory } : undefined;
    const targetDemand = Math.max(24, get().crowdRange[1], simEngine.targetPeople, 600);

    set({ activeThresholdJobId: thresholdJobId, safeThresholdLoading: true });
    try {
      const safeRes = await runSafeThresholdWorker(thresholdJobId, {
        grid: cloneVenueGrid(simEngine.grid),
        liveDensity: new Float32Array(simEngine.densityGrid),
        liveSpeed: new Float32Array(simEngine.speedGrid),
        targetDemand,
        horizonSec: simEngine.lastRolloutHorizonSec ?? 22.0,
        seed: simEngine.lastSeedUsed ?? 1337,
        activeTier: simEngine.activeTier,
        rerouteZone: null,
        budgetTier,
        optimizerMode,
        availableInventory,
        computeUpgradeDelta: true,
      });
      if (get().activeThresholdJobId !== thresholdJobId || get().activePresetId !== presetAtStart) {
        return;
      }
      simEngine.lastSafeCapacity = safeRes.safeCapacity;
      simEngine.lastUpgradeDelta = safeRes.upgradeDelta;
      set({
        activeThresholdJobId: 0,
        safeThresholdLoading: false,
        telemetry: simEngine.getTelemetrySnapshot(),
      });
    } catch {
      if (get().activeThresholdJobId === thresholdJobId) {
        set({ activeThresholdJobId: 0, safeThresholdLoading: false });
      }
    }
  },

  runChaosAudit: async () => {
    const prevChaos = get().activeChaosJobId;
    if (prevChaos > 0) cancelOptimizerJob(prevChaos);
    const chaosJobId = allocateOptimizerJobId();
    const presetAtStart = get().activePresetId;
    const targetDemand = Math.max(24, get().crowdRange[1], simEngine.targetPeople, 600);
    const primaryDir = simEngine.directives[0] ?? null;
    const rerouteZone = primaryDir
      ? {
          x: primaryDir.gridX,
          z: primaryDir.gridZ,
          vx: Math.cos(primaryDir.angleRad ?? 0),
          vz: Math.sin(primaryDir.angleRad ?? 0),
          multiplier: simEngine.rerouteCostMultiplier || 2.5,
        }
      : null;

    set({
      activeChaosJobId: chaosJobId,
      chaosAuditLoading: true,
      optimizerProgress: {
        phase: 'CHAOS_AUDIT',
        candidateIndex: 0,
        candidateTotal: 4,
        label: 'Preparing 4-scenario stress shocks...',
        percent: 8,
      },
    });

    try {
      const report = await runChaosAuditWorker(
        chaosJobId,
        {
          grid: cloneVenueGrid(simEngine.grid),
          targetDemand,
          activeTier: simEngine.activeTier,
          rerouteZone,
          seed: simEngine.lastSeedUsed ?? 1337,
        },
        (progress) => {
          if (get().activeChaosJobId === chaosJobId) {
            set({ optimizerProgress: progress });
          }
        }
      );

      if (get().activeChaosJobId !== chaosJobId || get().activePresetId !== presetAtStart) {
        return null;
      }

      simEngine.lastChaosAudit = report;
      const nextTelemetry = simEngine.getTelemetrySnapshot();
      set({
        activeChaosJobId: 0,
        chaosAuditLoading: false,
        optimizerProgress: null,
        twinInspectorTab: 'verdict',
        telemetry: nextTelemetry,
      });

      if (typeof window !== 'undefined') {
        void import('./useProjectStore').then(({ useProjectStore }) => {
          const ps = useProjectStore.getState();
          const targetProj = ps.projects.find((p) => p.presetId === presetAtStart) ?? ps.projects[0];
          const targetScen =
            targetProj?.scenarios.find((sc) => sc.id === targetProj.activeScenarioId) ??
            targetProj?.scenarios[0];
          if (!targetProj || !targetScen) return;
          ps.recordScenarioMetrics(targetProj.id, targetScen.id, {
            chaosAudit: report,
          });
          ps.setSelectedReportScenarioId('__LIVE_TWIN__');
        });
      }

      return report;
    } catch (err) {
      if ((err as Error)?.name !== 'AbortError' && get().activeChaosJobId === chaosJobId) {
        set({ activeChaosJobId: 0, chaosAuditLoading: false, optimizerProgress: null });
      }
      return null;
    }
  },

  cancelActiveOptimization: () => {
    const { activeOptimizerJobId, activeThresholdJobId, activeChaosJobId } = get();
    if (activeOptimizerJobId > 0) cancelOptimizerJob(activeOptimizerJobId);
    if (activeThresholdJobId > 0) cancelOptimizerJob(activeThresholdJobId);
    if (activeChaosJobId > 0) cancelOptimizerJob(activeChaosJobId);
    set({
      activeOptimizerJobId: 0,
      activeThresholdJobId: 0,
      activeChaosJobId: 0,
      optimizerSimulating: false,
      optimizerProgress: null,
      safeThresholdLoading: false,
      chaosAuditLoading: false,
    });
  },

  selectPreset: (id) => {
    get().cancelActiveOptimization();
    set({
      activeSavedVenueId: null,
      activeSavedVenueVersion: 1,
      originalBlueprintDataUrl: null,
      liveSnapshotDataUrl: null,
      inventoryDirty: false,
    });
    const found = VENUE_PRESETS.find((v) => v.id === id);
    if (!found) return;
    const fresh = stripBarricades(cloneVenueGrid(found));
    const presetDemand = getPresetDemandConfig(fresh.id);
    const cap = get().tierMaxAgents;
    const cappedRange: [number, number] = [
      Math.min(presetDemand.crowdRange[0], cap),
      Math.min(presetDemand.crowdRange[1], cap),
    ];
    const cappedRate = Math.min(presetDemand.incomingRatePerMin, cap);
    simEngine.activeTier = 0;
    simEngine.bypassSplitRatio = 0;
    simEngine.directives = [];
    simEngine.setMarshalBeacons([]);
    simEngine.setRolloutVerificationResult({
      verifiedDeltaPct: null,
      rolloutMs: null,
      interventionMode: 'NONE',
      fallbackReason: null,
      chaosAudit: null,
    });
    simEngine.dynamicHazardActive = false;
    simEngine.dynamicHazardPos = null;
    simEngine.crowdRange = cappedRange;
    simEngine.targetPeople = cappedRange[1];
    simEngine.incomingRatePerMin = cappedRate;
    simEngine.setGrid(fresh, true);

    simEngine.dispatchOrders = [
      `Loaded ${fresh.name} (${fresh.widthMeters}m span · ${cappedRange[1].toLocaleString()} surge target). Baseline flow active.`,
    ];
    set((s) => ({
      activePresetId: fresh.id,
      crowdRange: cappedRange,
      incomingRatePerMin: cappedRate,
      areaCrowdCount: Math.min(cap, 1800, Math.round(cappedRange[1] * 0.45)),
      marshalBeacons: [],
      simUndoStack: [],
      liveSnapshotDataUrl: null,
      gridVersion: s.gridVersion + 1,
      rerouteActive: false,
      optimizedAtRate: null,
      stagedPhysicalGrid: null,
      dynamicHazardActive: false,
      baselinePeakBeforeFix: null,
      baselineTransitBeforeFix: null,
      manualSafetyWarning: null,
      manualVerification: null,
      diagnosisSummary: `Monitoring ${fresh.name} (${fresh.widthMeters}m span).`,
      cameraPreset: 'OVERVIEW',
      cameraTrigger: s.cameraTrigger + 1,
      extrudeSeq: s.extrudeSeq + 1,
      telemetry: simEngine.getTelemetrySnapshot(),
      densityHistory: [{ t: Date.now(), density: 0, rerouteActive: false }],
      telemetryHistory: [],
      baselineGhostHistory: null,
      interventionMarkers: [],
      timeToCrushSec: null,
      crushExposureSec: 0,
      selectedAgentIdx: null,
      failedExitId: null,
      blockedExitTested: false,
      blockedExitPeakDuringTest: 0,
      evacuationCurve: [],
      rsetSec: null,
      _archWarnActive: false,
      _crushCritActive: false,
      _wasHighDensity: false,
      eventLog: [
        {
          id: `preset-${Date.now()}`,
          simTime: 0,
          message: `LOADED ${fresh.name.toUpperCase()} · BASELINE MONITORING`,
          level: 'info',
        },
      ],
      dispatchLog: [
        {
          id: `preset-${Date.now()}`,
          time: formatClock(),
          tier: 0,
          orders: simEngine.dispatchOrders,
        },
      ],
    }));
  },

  launchFromSetup: (
    grid,
    crowdRange,
    incomingRatePerMin,
    mode,
    simMode = 'INFLOW',
    areaCrowdCount = 450,
    crowdZone = null,
    crowdMask = null
  ) => {
    const fresh = cloneVenueGrid(grid);
    const cap = Math.max(500, get().tierMaxAgents);
    const clampedRange: [number, number] = [
      Math.min(crowdRange[0], cap),
      Math.min(crowdRange[1], cap),
    ];
    const clampedAreaCount = Math.min(areaCrowdCount, cap);
    const clampedRate = Math.min(incomingRatePerMin, cap <= 500 ? 500 : incomingRatePerMin);
    simEngine.activeTier = 0;
    simEngine.bypassSplitRatio = 0;
    simEngine.directives = [];
    simEngine.setMarshalBeacons([]);
    simEngine.setRolloutVerificationResult({
      verifiedDeltaPct: null,
      rolloutMs: null,
      interventionMode: 'NONE',
      fallbackReason: null,
      chaosAudit: null,
    });
    simEngine.dynamicHazardActive = false;
    simEngine.dynamicHazardPos = null;
    simEngine.simulationMode = simMode;
    simEngine.crowdZone = crowdZone;
    simEngine.crowdMask = crowdMask;
    simEngine.crowdRange = clampedRange;
    simEngine.targetPeople = simMode === 'ZONE_EXIT_ONLY' ? clampedAreaCount : clampedRange[1];
    simEngine.incomingRatePerMin = clampedRate;
    simEngine.arrivalMode = mode;
    simEngine.dispatchOrders =
      simMode === 'ZONE_EXIT_ONLY'
        ? [
            `Area Evacuation active for "${fresh.name}" (${clampedAreaCount.toLocaleString()} people inside zone, zero new inflow).`,
          ]
        : [
            `Twin live for "${fresh.name}" (${fresh.widthMeters}m). Target range ${clampedRange[0].toLocaleString()}–${clampedRange[1].toLocaleString()} ppl at ${clampedRate.toLocaleString()} ppl/min.`,
          ];
    simEngine.setGrid(fresh, true);
    syncPathnameForPage('TWIN');
    set((s) => ({
      currentPage: 'TWIN',
      activePresetId: fresh.id,
      marshalBeacons: [],
      simUndoStack: [],
      liveSnapshotDataUrl: null,
      gridVersion: s.gridVersion + 1,
      crowdRange: clampedRange,
      incomingRatePerMin: clampedRate,
      arrivalMode: mode,
      simulationMode: simMode,
      crowdZone,
      areaCrowdCount: clampedAreaCount,
      rerouteActive: false,
      optimizedAtRate: null,
      stagedPhysicalGrid: null,
      dynamicHazardActive: false,
      baselinePeakBeforeFix: null,
      baselineTransitBeforeFix: null,
      manualSafetyWarning: null,
      manualVerification: null,
      isPlaying: true,
      cameraPreset: 'OVERVIEW',
      cameraTrigger: s.cameraTrigger + 1,
      extrudeSeq: s.extrudeSeq + 1,
      telemetry: simEngine.getTelemetrySnapshot(),
      densityHistory: [{ t: Date.now(), density: 0, rerouteActive: false }],
      telemetryHistory: [],
      baselineGhostHistory: null,
      interventionMarkers: [],
      timeToCrushSec: null,
      crushExposureSec: 0,
      selectedAgentIdx: null,
      failedExitId: null,
      blockedExitTested: false,
      blockedExitPeakDuringTest: 0,
      evacuationCurve: [],
      rsetSec: null,
      _archWarnActive: false,
      _crushCritActive: false,
      _wasHighDensity: false,
      eventLog: [
        {
          id: `launch-${Date.now()}`,
          simTime: 0,
          message: `LAUNCHED ${simEngine.grid.name.toUpperCase()}`,
          level: 'info',
        },
      ],
      dispatchLog: [
        {
          id: `launch-${Date.now()}`,
          time: formatClock(),
          tier: 0,
          orders: simEngine.dispatchOrders,
        },
      ],
    }));
  },

  setAreaCrowdCount: (count) => {
    const cap = Math.max(500, get().tierMaxAgents);
    const clamped = Math.max(20, Math.min(cap, Math.round(count)));
    set({ areaCrowdCount: clamped });
    if (get().simulationMode === 'ZONE_EXIT_ONLY') {
      simEngine.targetPeople = clamped;
    }
  },

  setSimulationMode: (mode, areaCount, zone) => {
    const targetCount = areaCount ?? get().areaCrowdCount;
    const activeZone = zone !== undefined ? zone : get().crowdZone;
    simEngine.simulationMode = mode;
    simEngine.crowdZone = activeZone;
    if (mode === 'ZONE_EXIT_ONLY') {
      const seeded = simEngine.populateAreaCrowd(targetCount, activeZone);
      const msg = `Area Evacuation mode: ${seeded.toLocaleString()} people placed inside area with zero new inflow — simulating exit only.`;
      simEngine.dispatchOrders = [msg];
      set((s) => ({
        simulationMode: 'ZONE_EXIT_ONLY',
        areaCrowdCount: targetCount,
        crowdZone: activeZone,
        isPlaying: true,
        liveSnapshotDataUrl: null,
      gridVersion: s.gridVersion + 1,
        telemetry: simEngine.getTelemetrySnapshot(),
        densityHistory: [{ t: Date.now(), density: simEngine.getTelemetrySnapshot().peakDensity, rerouteActive: s.rerouteActive }],
        telemetryHistory: [],
        baselineGhostHistory: null,
        interventionMarkers: [],
        timeToCrushSec: null,
        crushExposureSec: 0,
        evacuationCurve: [],
        rsetSec: null,
        dispatchLog: [
          { id: `evac-${Date.now()}`, time: formatClock(), tier: simEngine.activeTier, orders: [msg] },
          ...s.dispatchLog.slice(0, 5),
        ],
      }));
    } else {
      simEngine.targetPeople = get().crowdRange[1];
      simEngine.resetAgents();
      const msg = `Continuous Inflow mode restored (${get().incomingRatePerMin.toLocaleString()} ppl/min from Entry Gates).`;
      simEngine.dispatchOrders = [msg];
      set((s) => ({
        simulationMode: 'INFLOW',
        isPlaying: true,
        liveSnapshotDataUrl: null,
      gridVersion: s.gridVersion + 1,
        telemetry: simEngine.getTelemetrySnapshot(),
        dispatchLog: [
          { id: `inflow-${Date.now()}`, time: formatClock(), tier: simEngine.activeTier, orders: [msg] },
          ...s.dispatchLog.slice(0, 5),
        ],
      }));
    }
  },

  deployAreaCrowdAndSimulateExit: (zone, crowdCount) => {
    const count = crowdCount ?? get().areaCrowdCount;
    simEngine.crowdZone = zone;
    const seeded = simEngine.populateAreaCrowd(count, zone);
    const zoneDesc = zone
      ? `zone (${zone.x0},${zone.z0})–(${zone.x1},${zone.z1})`
      : 'interior area';
    const msg = `Spawned ${seeded.toLocaleString()} people inside ${zoneDesc}; Entry Gates closed (simulating exit only).`;
    simEngine.dispatchOrders = [msg];
    set((s) => ({
      simulationMode: 'ZONE_EXIT_ONLY',
      crowdZone: zone,
      areaCrowdCount: count,
      isPlaying: true,
      liveSnapshotDataUrl: null,
      gridVersion: s.gridVersion + 1,
      telemetry: simEngine.getTelemetrySnapshot(),
      densityHistory: [{ t: Date.now(), density: simEngine.getTelemetrySnapshot().peakDensity, rerouteActive: s.rerouteActive }],
      telemetryHistory: [],
      baselineGhostHistory: null,
      interventionMarkers: [],
      timeToCrushSec: null,
      crushExposureSec: 0,
      evacuationCurve: [],
      rsetSec: null,
      dispatchLog: [
        { id: `zone-${Date.now()}`, time: formatClock(), tier: simEngine.activeTier, orders: [msg] },
        ...s.dispatchLog.slice(0, 5),
      ],
    }));
  },

  toggleGateAt: (gx, gz, gateType) => {
    const { cols, rows, cells } = simEngine.grid;
    if (gx <= 0 || gx >= cols - 1 || gz <= 0 || gz >= rows - 1) return;
    const prevCellsCopy = new Uint8Array(cells);

    // Check if user clicked on an existing gate of this type to toggle/remove it (keeping >= 1 exit)
    let clickedSameGate = false;
    let totalGatesOfType = 0;
    for (let i = 0; i < cells.length; i++) {
      if (cells[i] === gateType) totalGatesOfType++;
    }

    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const nx = gx + dx;
        const nz = gz + dz;
        if (nx > 0 && nx < cols - 1 && nz > 0 && nz < rows - 1) {
          if (cells[nz * cols + nx] === gateType) clickedSameGate = true;
        }
      }
    }

    let changed = 0;
    if (clickedSameGate) {
      for (let dz = -1; dz <= 1; dz++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nx = gx + dx;
          const nz = gz + dz;
          const idx = nz * cols + nx;
          if (nx > 0 && nx < cols - 1 && nz > 0 && nz < rows - 1 && cells[idx] === gateType) {
            if (gateType === CellType.EXIT && totalGatesOfType - changed <= 1) continue;
            cells[idx] = CellType.FLOOR;
            changed++;
          }
        }
      }
    } else {
      for (let dz = 0; dz <= 1; dz++) {
        for (let dx = 0; dx <= 1; dx++) {
          const nx = gx + dx;
          const nz = gz + dz;
          const idx = nz * cols + nx;
          if (
            nx > 0 &&
            nx < cols - 1 &&
            nz > 0 &&
            nz < rows - 1 &&
            (cells[idx] === CellType.FLOOR || cells[idx] === CellType.SPAWN || cells[idx] === CellType.EXIT)
          ) {
            cells[idx] = gateType;
            changed++;
          }
        }
      }
    }

    if (changed === 0) return;

    const gateName = gateType === CellType.SPAWN ? 'Entry Point' : 'Exit Point';
    const msg = clickedSameGate
      ? `Removed ${gateName} cluster; flow fields updated.`
      : `Placed ${gateName} — crowd paths dynamically recalculated.`;

    simEngine.rebuildGridCaches(get().rerouteActive && simEngine.activeTier >= 2);
    simEngine.reassignAllBranches();
    simEngine.dispatchOrders = [msg];

    set((s) => ({
      simUndoStack: [
        ...s.simUndoStack.slice(-24),
        { cells: prevCellsCopy, beacons: [...s.marshalBeacons] },
      ],
      liveSnapshotDataUrl: null,
      gridVersion: s.gridVersion + 1,
      telemetry: simEngine.getTelemetrySnapshot(),
      dispatchLog: [
        { id: `gate-${Date.now()}`, time: formatClock(), tier: simEngine.activeTier, orders: [msg] },
        ...s.dispatchLog.slice(0, 5),
      ],
    }));
  },

  drawBarrierLine: (x0, z0, x1, z1) => {
    const { cols, rows, cells, widthMeters } = simEngine.grid;
    const prevCellsCopy = new Uint8Array(cells);
    const dx = Math.abs(x1 - x0);
    const dz = Math.abs(z1 - z0);
    const steps = Math.max(1, Math.max(dx, dz));
    let placed = 0;

    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const gx = Math.max(1, Math.min(cols - 2, Math.round(x0 + (x1 - x0) * t)));
      const gz = Math.max(1, Math.min(rows - 2, Math.round(z0 + (z1 - z0) * t)));
      const idx = gz * cols + gx;
      if (cells[idx] === CellType.FLOOR) {
        cells[idx] = CellType.BARRICADE;
        placed++;
      }
    }
    if (placed === 0) return;

    const lenM = (Math.hypot(x1 - x0, z1 - z0) * (widthMeters / Math.max(1, cols))).toFixed(1);
    const msg = `Placed ${lenM}m manual barricade line — incremental flow field rebuilt live.`;
    simEngine.rebuildGridCaches(get().rerouteActive && simEngine.activeTier >= 2);
    simEngine.reassignAllBranches();
    simEngine.rerouteAroundHazards();
    simEngine.dispatchOrders = [msg];

    set((s) => ({
      simUndoStack: [
        ...s.simUndoStack.slice(-24),
        { cells: prevCellsCopy, beacons: [...s.marshalBeacons] },
      ],
      liveSnapshotDataUrl: null,
      gridVersion: s.gridVersion + 1,
      telemetry: simEngine.getTelemetrySnapshot(),
      interventionMarkers: [
        ...s.interventionMarkers.slice(-19),
        { simTime: s.telemetry.elapsedSec, label: '🚧 BARRICADE', severity: 'warning' },
      ],
      eventLog: [
        ...s.eventLog.slice(-29),
        {
          id: `line-evt-${Date.now()}`,
          simTime: s.telemetry.elapsedSec,
          message: `BARRICADE DEPLOYED (${lenM}m)`,
          level: 'warning',
        },
      ],
      dispatchLog: [
        { id: `line-${Date.now()}`, time: formatClock(), tier: simEngine.activeTier, orders: [msg] },
        ...s.dispatchLog.slice(0, 5),
      ],
    }));
  },

  setSelectedManualHardware: (hw) => set({ selectedManualHardware: hw }),

  cycleManualBarrierAngle: () =>
    set((s) => {
      const order: Array<0 | 30 | 45 | 90> = [0, 30, 45, 90];
      const idx = order.indexOf(s.manualBarrierAngleDeg);
      return { manualBarrierAngleDeg: order[(idx + 1) % order.length] };
    }),

  placeCustomModularHardwareAt: (wx, wz) => {
    const hwId = get().selectedManualHardware;
    const angleDeg = get().manualBarrierAngleDeg;
    const spec = HARDWARE_CATALOG[hwId];
    const { cols, rows, cells, widthMeters } = simEngine.grid;
    const cellMeters = widthMeters / Math.max(1, cols);
    const centerGx = Math.max(2, Math.min(cols - 3, Math.floor(wx + cols * 0.5)));
    const centerGz = Math.max(2, Math.min(rows - 3, Math.floor(wz + rows * 0.5)));
    const centerIdx = centerGz * cols + centerGx;

    if (cells[centerIdx] !== CellType.FLOOR) {
      set({
        manualSafetyWarning: 'Place custom hardware on walkable open floor away from structural walls/exits.',
      });
      return;
    }

    let localPeak = simEngine.densityGrid[centerIdx] ?? 0;
    for (let dz = -2; dz <= 2; dz++) {
      for (let dx = -2; dx <= 2; dx++) {
        const nx = centerGx + dx;
        const nz = centerGz + dz;
        if (nx > 0 && nx < cols - 1 && nz > 0 && nz < rows - 1) {
          localPeak = Math.max(localPeak, simEngine.densityGrid[nz * cols + nx] ?? 0);
        }
      }
    }

    const angleRad = ((90 + angleDeg) * Math.PI) / 180;
    let safetyWarn: string | null = null;
    if (!isHardwareSafeAtDensity(hwId, localPeak)) {
      safetyWarn = `Tip-Over Risk: ${spec.shortName} placed in ${localPeak.toFixed(1)} ppl/m² zone (${spec.structuralRatingLabel}). Swap to Steel/Water barrier or move upstream.`;
    }

    const prevCellsCopy = new Uint8Array(cells);
    const manualIdx = simEngine.directives.filter((d) => d.id.startsWith('manual-')).length + 1;

    if (hwId === 'directional_marshal') {
      const nextBeacons = [
        ...get().marshalBeacons,
        {
          id: `manual-m-${Date.now()}`,
          x: centerGx + 0.5,
          z: centerGz + 0.5,
          dirAngleRad: angleRad,
          active: true,
        },
      ];
      simEngine.setMarshalBeacons(nextBeacons);
      const dir: RerouteDirective = {
        id: `manual-marshal-${Date.now()}`,
        calloutId: `M${manualIdx}`,
        type: 'ENTRY_METERING',
        gridX: centerGx + 0.5,
        gridZ: centerGz + 0.5,
        angleRad,
        label: `[M${manualIdx}] Human Marshal Post`,
        hardwareId: 'directional_marshal',
        unitCount: 1,
        modularLengthM: 0,
        zonePeakDensity: localPeak,
      };
      simEngine.directives = [...simEngine.directives, dir];
      const nextBom = buildBomFromDirectives(simEngine.directives);
      simEngine.lastHardwareBom = nextBom;
      simEngine.rebuildGridCaches(true);
      simEngine.reassignAllBranches();
      set((s) => ({
        marshalBeacons: nextBeacons,
        simUndoStack: [...s.simUndoStack.slice(-24), { cells: prevCellsCopy, beacons: [...s.marshalBeacons] }],
        manualSafetyWarning: safetyWarn,
        manualVerification: null,
        liveSnapshotDataUrl: null,
      gridVersion: s.gridVersion + 1,
        telemetry: simEngine.getTelemetrySnapshot(),
      }));
      return;
    }

    const halfCells = Math.max(0.8, (spec.unitLengthM * 0.5) / Math.max(0.25, cellMeters));
    const ux = Math.cos(angleRad);
    const uz = Math.sin(angleRad);
    const steps = Math.max(2, Math.ceil(halfCells * 3));
    const placedCells: number[] = [];

    for (let st = 0; st <= steps; st++) {
      const t = (st / steps) * 2 - 1;
      const gx = Math.max(2, Math.min(cols - 3, Math.round(centerGx + ux * halfCells * t)));
      const gz = Math.max(2, Math.min(rows - 3, Math.round(centerGz + uz * halfCells * t)));
      const idx = gz * cols + gx;
      if (cells[idx] === CellType.FLOOR && !placedCells.includes(idx)) {
        placedCells.push(idx);
      }
    }

    if (placedCells.length === 0) return;

    for (const idx of placedCells) {
      cells[idx] = CellType.BARRICADE;
    }

    if (!isConnectivityPreserved(simEngine.grid)) {
      for (const idx of placedCells) {
        cells[idx] = CellType.FLOOR;
      }
      set({
        manualSafetyWarning: 'Placement blocked exit connectivity — move hardware into open approach corridor.',
      });
      return;
    }

    const callout = `A${manualIdx}`;
    const dir: RerouteDirective = {
      id: `manual-${hwId}-${Date.now()}`,
      calloutId: callout,
      type: 'SPLITTER',
      gridX: centerGx + 0.5,
      gridZ: centerGz + 0.5,
      angleRad,
      label: `[${callout}] Manual 1× ${spec.shortName} (${spec.unitLengthM.toFixed(1)}m @ ${angleDeg}°)`,
      hardwareId: hwId,
      unitCount: 1,
      modularLengthM: spec.unitLengthM,
      zonePeakDensity: localPeak,
    };
    simEngine.directives = [...simEngine.directives, dir];
    const nextBom = buildBomFromDirectives(simEngine.directives);
    simEngine.lastHardwareBom = nextBom;
    simEngine.setRerouteCostZone({
      x: centerGx + 0.5,
      z: centerGz + 0.5,
      vx: 1,
      vz: 0,
      multiplier: 2.6,
    });
    simEngine.rebuildGridCaches(true);
    simEngine.reassignAllBranches();
    simEngine.dispatchOrders = [
      `[${callout}] Placed manual ${spec.unitLengthM.toFixed(1)}m ${spec.shortName} (${angleDeg}°). Click Test My Placement to verify.`,
      ...simEngine.dispatchOrders.slice(0, 4),
    ];

    set((s) => ({
      simUndoStack: [...s.simUndoStack.slice(-24), { cells: prevCellsCopy, beacons: [...s.marshalBeacons] }],
      manualSafetyWarning: safetyWarn,
      manualVerification: null,
      liveSnapshotDataUrl: null,
      gridVersion: s.gridVersion + 1,
      telemetry: simEngine.getTelemetrySnapshot(),
      dispatchLog: [
        {
          id: `man-${Date.now()}`,
          time: formatClock(),
          tier: simEngine.activeTier,
          orders: [dir.label],
        },
        ...s.dispatchLog.slice(0, 6),
      ],
    }));
  },

  verifyManualPlacement: async () => {
    get().cancelActiveOptimization();
    const jobId = allocateOptimizerJobId();
    const currentGrid = cloneVenueGrid(simEngine.grid);
    const snap = simEngine.getTelemetrySnapshot();
    const targetDemand = Math.max(get().crowdRange[1], snap.activePeople, simEngine.targetPeople, 600);
    const seed = 1337;
    const directivesCopy = simEngine.directives.map((d) => ({ ...d }));
    const presetAtStart = get().activePresetId;

    set({
      activeOptimizerJobId: jobId,
      optimizerSimulating: true,
      optimizerProgress: {
        phase: 'OPTIMIZE',
        candidateIndex: 0,
        candidateTotal: 2,
        label: 'Testing manual barrier placement',
        percent: 12,
      },
    });

    try {
      const workerRes = await runVerifyManualPlacementWorker(
        jobId,
        {
          currentGrid,
          targetDemand,
          directives: directivesCopy,
          seed,
        },
        (progress) => {
          if (get().activeOptimizerJobId === jobId) {
            set({ optimizerProgress: progress });
          }
        }
      );

      if (get().activeOptimizerJobId !== jobId || get().activePresetId !== presetAtStart) {
        return null;
      }

      const { verdict, bom, crushExposureSec } = workerRes;
      simEngine.lastHardwareBom = bom;
      simEngine.lastBaselinePeakPplM2 = verdict.baselinePeakPplM2;
      simEngine.lastVerifiedPeakPplM2 = verdict.placedPeakPplM2;
      simEngine.lastVerifiedDeltaPct = verdict.peakDeltaPct;
      simEngine.lastRolloutMs = verdict.rolloutMs;
      simEngine.dispatchOrders = [verdict.headline, verdict.guidance];

      // Phase 2: Compute Safe Capacity Ceiling in background without blocking UI
      const thresholdJobId = allocateOptimizerJobId();
      set((s) => ({
        activeOptimizerJobId: 0,
        activeThresholdJobId: thresholdJobId,
        optimizerSimulating: false,
        optimizerProgress: null,
        safeThresholdLoading: true,
        twinInspectorTab: 'verdict',
        manualVerification: verdict,
        diagnosisSummary: verdict.headline,
        rerouteActive: verdict.status === 'HELPFUL' || s.rerouteActive,
        telemetry: simEngine.getTelemetrySnapshot(),
      }));

      const manualDirectives = directivesCopy.filter((d) => d.id.startsWith('manual-'));
      const primaryManual = manualDirectives[manualDirectives.length - 1] ?? null;
      const budgetTier = get().budgetTier;
      const optimizerMode = get().optimizerMode;
      const availableInventory = optimizerMode === 'byoi' ? { ...get().userInventory } : undefined;
      const liveDensityCopy = new Float32Array(simEngine.densityGrid);
      const liveSpeedCopy = new Float32Array(simEngine.speedGrid);

      void runSafeThresholdWorker(thresholdJobId, {
        grid: cloneVenueGrid(simEngine.grid),
        liveDensity: liveDensityCopy,
        liveSpeed: liveSpeedCopy,
        targetDemand,
        horizonSec: verdict.horizonSec,
        seed,
        activeTier: simEngine.activeTier,
        rerouteZone: primaryManual
          ? {
              x: primaryManual.gridX,
              z: primaryManual.gridZ,
              vx: Math.cos(primaryManual.angleRad ?? 0),
              vz: Math.sin(primaryManual.angleRad ?? 0),
              multiplier: primaryManual.hardwareId === 'directional_marshal' ? 2.8 : 2.5,
            }
          : null,
        budgetTier,
        optimizerMode,
        availableInventory,
        computeUpgradeDelta: false,
      })
        .then((safeRes) => {
          if (get().activeThresholdJobId !== thresholdJobId || get().activePresetId !== presetAtStart) {
            return;
          }
          simEngine.lastSafeCapacity = safeRes.safeCapacity;
          simEngine.lastUpgradeDelta = safeRes.upgradeDelta;
          set({
            activeThresholdJobId: 0,
            safeThresholdLoading: false,
            telemetry: simEngine.getTelemetrySnapshot(),
          });

          if (typeof window !== 'undefined') {
            void import('./useProjectStore').then(({ useProjectStore }) => {
              const ps = useProjectStore.getState();
              const targetProj = ps.projects.find((p) => p.presetId === presetAtStart) ?? ps.projects[0];
              const targetScen =
                targetProj?.scenarios.find((sc) => sc.id === targetProj.activeScenarioId) ??
                targetProj?.scenarios[0];
              if (!targetProj || !targetScen) return;
              const pPeak = verdict.placedPeakPplM2;
              const worstLos =
                pPeak < 0.7 ? 'A' : pPeak < 1.3 ? 'B' : pPeak < 2.2 ? 'C' : pPeak < 3.2 ? 'D' : pPeak < 4.2 ? 'E' : 'F';
              const tierVal = (simEngine.activeTier > 0 ? simEngine.activeTier : 1) as 0 | 1 | 2 | 3;
              ps.recordScenarioMetrics(targetProj.id, targetScen.id, {
                name: `Manual Placement (${manualDirectives.length} item${manualDirectives.length === 1 ? '' : 's'})`,
                isSampleBenchmark: false,
                interventionTier: tierVal,
                directives: simEngine.directives.map((d) => ({ ...d })),
                hardwareBom: bom,
                safeCapacity: safeRes.safeCapacity,
                budgetTier,
                optimizerMode,
                metrics: {
                  peakDensity: pPeak,
                  worstLos,
                  crushExposureSec,
                  rsetSec: targetScen.metrics.rsetSec,
                  asetTargetSec: targetScen.metrics.asetTargetSec,
                  status: verdict.status === 'HELPFUL' && pPeak < 3.5 ? 'PASS' : 'FAIL',
                },
              });
              ps.setSelectedReportScenarioId('__LIVE_TWIN__');
            });
          }
        })
        .catch(() => {
          if (get().activeThresholdJobId === thresholdJobId) {
            set({ activeThresholdJobId: 0, safeThresholdLoading: false });
          }
        });

      return verdict;
    } catch (err) {
      if ((err as Error)?.name !== 'AbortError' && get().activeOptimizerJobId === jobId) {
        set({ activeOptimizerJobId: 0, optimizerSimulating: false, optimizerProgress: null });
      }
      return null;
    }
  },

  clearManualPlacements: () => {
    get().resetBaseline();
    set({
      manualSafetyWarning: null,
      manualVerification: null,
    });
  },

  toggleMarshalBeaconAt: (gx, gz) => {
    const { cols, rows, cells } = simEngine.grid;
    if (gx <= 0 || gx >= cols - 1 || gz <= 0 || gz >= rows - 1) return;
    if (cells[gz * cols + gx] === CellType.WALL) return;

    const prevCellsCopy = new Uint8Array(cells);
    const currentBeacons = get().marshalBeacons;
    const hitIdx = currentBeacons.findIndex(
      (b) => Math.hypot(b.x - (gx + 0.5), b.z - (gz + 0.5)) <= 2.8
    );

    let nextBeacons: MarshalBeacon[];
    let msg: string;
    if (hitIdx >= 0) {
      nextBeacons = currentBeacons.filter((_, idx) => idx !== hitIdx);
      msg = 'Removed tactical Marshal Beacon attractor.';
    } else {
      const nextNum = currentBeacons.length + 1;
      nextBeacons = [
        ...currentBeacons.slice(-7),
        { id: `B${nextNum}-${Date.now()}`, x: gx + 0.5, z: gz + 0.5 },
      ];
      msg = `Deployed Marshal Beacon [M${nextNum}] — nearby crowd lane aligned toward waypoint.`;
    }
    simEngine.marshalBeacons = nextBeacons;
    simEngine.dispatchOrders = [msg];

    set((s) => ({
      simUndoStack: [
        ...s.simUndoStack.slice(-24),
        { cells: prevCellsCopy, beacons: [...currentBeacons] },
      ],
      marshalBeacons: nextBeacons,
      liveSnapshotDataUrl: null,
      gridVersion: s.gridVersion + 1,
      dispatchLog: [
        { id: `beacon-${Date.now()}`, time: formatClock(), tier: simEngine.activeTier, orders: [msg] },
        ...s.dispatchLog.slice(0, 5),
      ],
    }));
  },

  undoSimEdit: () => {
    const stack = get().simUndoStack;
    if (stack.length === 0) return;
    const last = stack[stack.length - 1];
    simEngine.grid = { ...simEngine.grid, cells: new Uint8Array(last.cells) };
    simEngine.marshalBeacons = [...last.beacons];
    simEngine.rebuildGridCaches(get().rerouteActive && simEngine.activeTier >= 2);
    simEngine.reassignAllBranches();
    const msg = 'Reverted last live 3D barrier / gate edit.';
    simEngine.dispatchOrders = [msg];

    set((s) => ({
      simUndoStack: s.simUndoStack.slice(0, -1),
      marshalBeacons: [...last.beacons],
      liveSnapshotDataUrl: null,
      gridVersion: s.gridVersion + 1,
      telemetry: simEngine.getTelemetrySnapshot(),
      dispatchLog: [
        { id: `undo-${Date.now()}`, time: formatClock(), tier: simEngine.activeTier, orders: [msg] },
        ...s.dispatchLog.slice(0, 5),
      ],
    }));
  },

  setIncomingRatePerMin: (rate) => {
    const clamped = Math.max(60, Math.min(3600, Math.round(rate)));
    simEngine.incomingRatePerMin = clamped;
    set({ incomingRatePerMin: clamped });
  },

  triggerSurge: (extraPeople) => {
    simEngine.triggerSurge(extraPeople);
    set({ isPlaying: true });
  },

  setArrivalMode: (mode) => {
    simEngine.arrivalMode = mode;
    set({ arrivalMode: mode });
  },

  deployAdaptiveRerouting: async () => {
    get().cancelActiveOptimization();
    const jobId = allocateOptimizerJobId();
    const currentSnap = simEngine.getTelemetrySnapshot();
    const prevPeak = Math.max(get().baselinePeakBeforeFix ?? 0, currentSnap.peakDensity);
    const prevTransit =
      get().baselineTransitBeforeFix ??
      (currentSnap.avgTransitSec > 0 ? currentSnap.avgTransitSec : null);

    const demandEnvelope = Math.max(currentSnap.activePeople, get().crowdRange[1], simEngine.targetPeople);
    const budgetTier = get().budgetTier;
    const optimizerMode = get().optimizerMode;
    const availableInventory = optimizerMode === 'byoi' ? { ...get().userInventory } : undefined;
    const presetAtStart = get().activePresetId;
    const gridCopy = cloneVenueGrid(simEngine.grid);
    const densityCopy = new Float32Array(simEngine.densityGrid);
    const speedCopy = new Float32Array(simEngine.speedGrid);
    const rateCopy = simEngine.incomingRatePerMin;

    set({
      activeOptimizerJobId: jobId,
      optimizerSimulating: true,
      optimizerProgress: {
        phase: 'OPTIMIZE',
        candidateIndex: 0,
        candidateTotal: 8,
        label: 'Analyzing baseline surge',
        percent: 6,
      },
    });

    try {
      const result = await runOptimizeSurgeWorker(
        jobId,
        {
          grid: gridCopy,
          liveDensity: densityCopy,
          liveSpeed: speedCopy,
          activePeople: currentSnap.activePeople,
          peakDensity: currentSnap.peakDensity,
          incomingRatePerMin: rateCopy,
          throughputPerMin: currentSnap.throughputPerMin,
          options: { targetPeople: demandEnvelope, budgetTier, optimizerMode, availableInventory },
        },
        (progress) => {
          if (get().activeOptimizerJobId === jobId) {
            set({ optimizerProgress: progress });
          }
        }
      );

      if (get().activeOptimizerJobId !== jobId || get().activePresetId !== presetAtStart) {
        return;
      }

      if (result.nominalFlow || result.activeTier === 0) {
        simEngine.activeTier = 0;
        simEngine.bypassSplitRatio = 0;
        simEngine.directives = [];
        simEngine.dispatchOrders = result.dispatchOrders;
        simEngine.setMarshalBeacons([]);
        simEngine.setRerouteCostZone(null);
        simEngine.setGrid(result.gridWithBarricades, false, true);
        simEngine.setRolloutVerificationResult({
          verifiedDeltaPct: null,
          rolloutMs: result.rolloutMs,
          interventionMode: 'NONE',
          fallbackReason: result.fallbackReason,
          nominalFlow: result.nominalFlow,
          rerouteCostMultiplier: 1.0,
          candidatesEvaluated: result.candidatesEvaluated,
          rolloutHorizonSec: result.rolloutHorizonSec,
          seedUsed: result.seedUsed,
          baselinePeakPplM2: result.baselinePeakPplM2,
          verifiedPeakPplM2: result.verifiedPeakPplM2,
          budgetTier: result.budgetTier,
          optimizerMode: result.optimizerMode,
          hardwareBom: result.hardwareBom,
          safetyWarnings: result.safetyWarnings,
          safeCapacity: result.safeCapacity,
          upgradeDelta: result.upgradeDelta,
          decisionMode: result.decisionMode,
          diagnostics: result.diagnostics,
        });
        simEngine.rebuildGridCaches(false);
        simEngine.reassignAllBranches();

        const snapAfter = simEngine.getTelemetrySnapshot();
        set((s) => ({
          activeOptimizerJobId: 0,
          optimizerSimulating: false,
          optimizerProgress: null,
          twinInspectorTab: 'verdict',
          rerouteActive: false,
          optimizedAtRate: null,
          stagedPhysicalGrid: null,
          marshalBeacons: [],
          nominalVerdict: result.diagnosisSummary,
          diagnosisSummary: result.diagnosisSummary,
          liveSnapshotDataUrl: null,
      gridVersion: s.gridVersion + 1,
          telemetry: snapAfter,
          dispatchLog: [
            {
              id: `opt-nom-${Date.now()}`,
              time: formatClock(),
              tier: 0,
              orders: result.dispatchOrders,
            },
            ...s.dispatchLog.slice(0, 6),
          ],
        }));
      } else {
        simEngine.activeTier = result.activeTier;
        simEngine.bypassSplitRatio = result.bypassSplitRatio;
        simEngine.directives = result.directives;
        simEngine.dispatchOrders = result.dispatchOrders;
        simEngine.setMarshalBeacons(result.marshalBeacons);
        simEngine.setGrid(result.gridWithBarricades, false, true);
        simEngine.setRerouteCostZone(result.rerouteZone);
        simEngine.setRolloutVerificationResult({
          verifiedDeltaPct: result.verifiedDeltaPct,
          rolloutMs: result.rolloutMs,
          interventionMode: result.interventionMode,
          fallbackReason: result.fallbackReason,
          nominalFlow: false,
          rerouteCostMultiplier: result.rerouteCostMultiplier,
          candidatesEvaluated: result.candidatesEvaluated,
          rolloutHorizonSec: result.rolloutHorizonSec,
          seedUsed: result.seedUsed,
          assemblyName: result.assemblyName,
          barrierCount: result.barrierCount,
          gantryCount: result.gantryCount,
          baselinePeakPplM2: result.baselinePeakPplM2,
          verifiedPeakPplM2: result.verifiedPeakPplM2,
          crushExposureDeltaPct: result.crushExposureDeltaPct,
          budgetTier: result.budgetTier,
          optimizerMode: result.optimizerMode,
          hardwareBom: result.hardwareBom,
          safetyWarnings: result.safetyWarnings,
          safeCapacity: result.safeCapacity,
          upgradeDelta: result.upgradeDelta,
          decisionMode: result.decisionMode,
          diagnostics: result.diagnostics,
        });
        simEngine.rebuildGridCaches(result.activeTier >= 2);
        simEngine.reassignAllBranches();

        const engaged = result.activeTier > 0;
        const callVersion = get().gridVersion + 1;
        const nextSnap = simEngine.getTelemetrySnapshot();
        const tickerMsg =
          result.interventionMode === 'PHYSICAL'
            ? `PHYSICAL BAFFLE VERIFIED (Δ -${result.verifiedDeltaPct ?? 0}% in ${result.rolloutMs ?? 0}ms, ≥${result.clearanceVerifiedM}m gap)`
            : result.fallbackReason ??
              (result.activeTier >= 2
                ? 'MARSHAL BEACONS + BYPASS ROUTING ENGAGED'
                : 'INFLOW METERING + MARSHAL SIGNAGE ENGAGED');

        set((s) => ({
          activeOptimizerJobId: 0,
          optimizerSimulating: false,
          optimizerProgress: null,
          twinInspectorTab: 'verdict',
          rerouteActive: engaged,
          nominalVerdict: null,
          quickStartProgress:
            engaged && !s.quickStartProgress.mitigated
              ? { ...s.quickStartProgress, mitigated: true }
              : s.quickStartProgress,
          reroutePulseSeq: engaged ? s.reroutePulseSeq + 1 : s.reroutePulseSeq,
          optimizedAtRate: engaged ? simEngine.incomingRatePerMin : null,
          baselinePeakBeforeFix: engaged && prevPeak > 0.5 ? prevPeak : null,
          baselineTransitBeforeFix: engaged ? prevTransit : null,
          stagedPhysicalGrid: result.stagedPhysicalGrid,
          marshalBeacons: result.marshalBeacons,
          diagnosisSummary: result.diagnosisSummary,
          gridVersion: callVersion,
          telemetry: nextSnap,
          baselineGhostHistory:
            engaged && s.baselineGhostHistory === null && s.telemetryHistory.length > 0
              ? [...s.telemetryHistory]
              : s.baselineGhostHistory,
          interventionMarkers: engaged
            ? [
                ...s.interventionMarkers.slice(-19),
                {
                  simTime: nextSnap.elapsedSec,
                  label:
                    result.interventionMode === 'PHYSICAL'
                      ? `⚡ TIER ${result.activeTier} (VERIFIED)`
                      : `⚡ TIER ${result.activeTier} BEACON`,
                  severity: 'info',
                },
              ]
            : s.interventionMarkers,
          eventLog: engaged
            ? [
                ...s.eventLog.slice(-29),
                {
                  id: `tier-evt-${Date.now()}`,
                  simTime: nextSnap.elapsedSec,
                  message: tickerMsg,
                  level: result.interventionMode === 'BEACON_FALLBACK' ? 'warning' : 'info',
                },
              ]
            : s.eventLog,
          dispatchLog: [
            {
              id: `opt-${Date.now()}`,
              time: formatClock(),
              tier: result.activeTier,
              orders: result.dispatchOrders,
            },
            ...s.dispatchLog.slice(0, 6),
          ],
        }));

        if (engaged && get().user) {
          const cleanCells = stripBarricades(simEngine.grid);
          void optimizeLayoutOnServer({
            cols: cleanCells.cols,
            rows: cleanCells.rows,
            width_meters: cleanCells.widthMeters,
            cells: Array.from(cleanCells.cells),
            density_grid: Array.from(simEngine.densityGrid),
            active_people: currentSnap.activePeople,
            peak_density: currentSnap.peakDensity,
            incoming_rate_per_min: simEngine.incomingRatePerMin,
            throughput_per_min: currentSnap.throughputPerMin,
            hotspot: currentSnap.hotspot,
          }, false).then((srv) => {
            if (!srv || !get().rerouteActive || srv.activeTier === 0) return;
            set((s) => ({
              diagnosisSummary: `${srv.diagnosisSummary} (${srv.candidatesEvaluated} rollouts · loss ${srv.lossScore})`,
              dispatchLog: [
                {
                  id: `srv-opt-${Date.now()}`,
                  time: formatClock(),
                  tier: srv.activeTier,
                  orders: srv.dispatchOrders,
                },
                ...s.dispatchLog.slice(0, 5),
              ],
            }));
          });
        }
      }

      // Phase 2: Background Safe Capacity Ceiling & Upgrade Delta
      const thresholdJobId = allocateOptimizerJobId();
      set({ activeThresholdJobId: thresholdJobId, safeThresholdLoading: true });
      void runSafeThresholdWorker(thresholdJobId, {
        grid: cloneVenueGrid(result.gridWithBarricades),
        liveDensity: densityCopy,
        liveSpeed: speedCopy,
        targetDemand: Math.max(24, demandEnvelope),
        horizonSec: result.rolloutHorizonSec ?? 22.0,
        seed: result.seedUsed ?? 1337,
        activeTier: result.activeTier,
        rerouteZone: result.rerouteZone,
        budgetTier,
        optimizerMode,
        availableInventory,
        computeUpgradeDelta: true,
      })
        .then((safeRes) => {
          if (get().activeThresholdJobId !== thresholdJobId || get().activePresetId !== presetAtStart) {
            return;
          }
          simEngine.lastSafeCapacity = safeRes.safeCapacity;
          simEngine.lastUpgradeDelta = safeRes.upgradeDelta;
          set({
            activeThresholdJobId: 0,
            safeThresholdLoading: false,
            telemetry: simEngine.getTelemetrySnapshot(),
          });
        })
        .catch(() => {
          if (get().activeThresholdJobId === thresholdJobId) {
            set({ activeThresholdJobId: 0, safeThresholdLoading: false });
          }
        });
    } catch (err) {
      if ((err as Error)?.name !== 'AbortError' && get().activeOptimizerJobId === jobId) {
        set({ activeOptimizerJobId: 0, optimizerSimulating: false, optimizerProgress: null });
      }
    }
  },

  reoptimizeRerouting: async () => {
    simEngine.grid = stripBarricades(simEngine.grid);
    simEngine.activeTier = 0;
    simEngine.setRerouteCostZone(null);
    simEngine.rebuildGridCaches(false);
    await get().deployAdaptiveRerouting();
  },

  optimizeForFullSurgePredictive: async () => {
    get().cancelActiveOptimization();
    const jobId = allocateOptimizerJobId();
    const baseClean = stripBarricades(simEngine.grid);
    const snap = simEngine.getTelemetrySnapshot();
    const surgeDemand = Math.max(get().crowdRange[1], simEngine.incomingRatePerMin, 1400);
    const budgetTier = get().budgetTier;
    const optimizerMode = get().optimizerMode;
    const availableInventory = optimizerMode === 'byoi' ? { ...get().userInventory } : undefined;
    const presetAtStart = get().activePresetId;
    const densityCopy = new Float32Array(simEngine.densityGrid);
    const speedCopy = new Float32Array(simEngine.speedGrid);

    set({
      activeOptimizerJobId: jobId,
      optimizerSimulating: true,
      optimizerProgress: {
        phase: 'OPTIMIZE',
        candidateIndex: 0,
        candidateTotal: 8,
        label: 'Simulating full-surge baseline',
        percent: 6,
      },
    });

    try {
      const result = await runOptimizeSurgeWorker(
        jobId,
        {
          grid: baseClean,
          liveDensity: densityCopy,
          liveSpeed: speedCopy,
          activePeople: surgeDemand,
          peakDensity: Math.max(snap.peakDensity, 4.6),
          incomingRatePerMin: Math.max(simEngine.incomingRatePerMin, 1150),
          throughputPerMin: snap.throughputPerMin,
          options: {
            counterfactualFromStart: true,
            predictiveSurge: true,
            targetPeople: surgeDemand,
            budgetTier,
            optimizerMode,
            availableInventory,
          },
        },
        (progress) => {
          if (get().activeOptimizerJobId === jobId) {
            set({ optimizerProgress: progress });
          }
        }
      );

      if (get().activeOptimizerJobId !== jobId || get().activePresetId !== presetAtStart) {
        return;
      }

      simEngine.activeTier = result.activeTier;
      simEngine.bypassSplitRatio = result.bypassSplitRatio;
      simEngine.directives = result.directives;
      simEngine.dispatchOrders = result.dispatchOrders;
      simEngine.setMarshalBeacons(result.marshalBeacons);
      simEngine.setGrid(result.gridWithBarricades, false, true);
      simEngine.setRerouteCostZone(result.rerouteZone);
      simEngine.setRolloutVerificationResult({
        verifiedDeltaPct: result.verifiedDeltaPct,
        rolloutMs: result.rolloutMs,
        interventionMode: result.interventionMode,
        fallbackReason: result.fallbackReason,
        nominalFlow: result.nominalFlow,
        rerouteCostMultiplier: result.rerouteCostMultiplier,
        candidatesEvaluated: result.candidatesEvaluated,
        rolloutHorizonSec: result.rolloutHorizonSec,
        seedUsed: result.seedUsed,
        assemblyName: result.assemblyName,
        barrierCount: result.barrierCount,
        gantryCount: result.gantryCount,
        baselinePeakPplM2: result.baselinePeakPplM2,
        verifiedPeakPplM2: result.verifiedPeakPplM2,
        crushExposureDeltaPct: result.crushExposureDeltaPct,
        budgetTier: result.budgetTier,
        optimizerMode: result.optimizerMode,
        hardwareBom: result.hardwareBom,
        safetyWarnings: result.safetyWarnings,
        safeCapacity: result.safeCapacity,
        upgradeDelta: result.upgradeDelta,
        decisionMode: result.decisionMode,
        diagnostics: result.diagnostics,
      });
      simEngine.rebuildGridCaches(result.activeTier >= 2);
      simEngine.resetAgents();
      simEngine.reassignAllBranches();

      const engaged = result.activeTier > 0;
      const nextSnap = simEngine.getTelemetrySnapshot();
      const thresholdJobId = allocateOptimizerJobId();
      const toastMsg = engaged
        ? `Applied Tier ${result.activeTier} Layout — Replaying surge from t=0`
        : null;

      set((s) => ({
        activeOptimizerJobId: 0,
        activeThresholdJobId: thresholdJobId,
        optimizerSimulating: false,
        optimizerProgress: null,
        safeThresholdLoading: true,
        inventoryDirty: false,
        twinInspectorTab: 'verdict',
        rerouteActive: engaged,
        nominalVerdict: result.nominalFlow ? result.diagnosisSummary : null,
        replayToast: toastMsg,
        reroutePulseSeq: engaged ? s.reroutePulseSeq + 1 : s.reroutePulseSeq,
        optimizedAtRate: engaged ? simEngine.incomingRatePerMin : null,
        stagedPhysicalGrid: result.stagedPhysicalGrid,
        marshalBeacons: result.marshalBeacons,
        diagnosisSummary: result.diagnosisSummary,
        liveSnapshotDataUrl: null,
      gridVersion: s.gridVersion + 1,
        telemetry: nextSnap,
        telemetryHistory: [],
        densityHistory: [{ t: Date.now(), density: 0, rerouteActive: engaged }],
        crushExposureSec: 0,
        timeToCrushSec: null,
        isPlaying: true,
        quickStartProgress:
          engaged && !s.quickStartProgress.mitigated
            ? { ...s.quickStartProgress, mitigated: true }
            : s.quickStartProgress,
        dispatchLog: [
          {
            id: `pred-${Date.now()}`,
            time: formatClock(),
            tier: result.activeTier,
            orders: result.dispatchOrders,
          },
          ...s.dispatchLog.slice(0, 6),
        ],
      }));
      if (toastMsg && typeof window !== 'undefined') {
        window.setTimeout(() => {
          if (get().replayToast === toastMsg) {
            set({ replayToast: null });
          }
        }, 4500);
      }

      if (typeof window !== 'undefined') {
        void import('./useProjectStore').then(({ useProjectStore }) => {
          useProjectStore.getState().setSelectedReportScenarioId('__LIVE_TWIN__');
        });
      }

      void runSafeThresholdWorker(thresholdJobId, {
        grid: cloneVenueGrid(result.gridWithBarricades),
        liveDensity: densityCopy,
        liveSpeed: speedCopy,
        targetDemand: surgeDemand,
        horizonSec: result.rolloutHorizonSec ?? 22.0,
        seed: result.seedUsed ?? 1337,
        activeTier: result.activeTier,
        rerouteZone: result.rerouteZone,
        budgetTier,
        optimizerMode,
        availableInventory,
        computeUpgradeDelta: true,
      })
        .then((safeRes) => {
          if (get().activeThresholdJobId !== thresholdJobId || get().activePresetId !== presetAtStart) {
            return;
          }
          simEngine.lastSafeCapacity = safeRes.safeCapacity;
          simEngine.lastUpgradeDelta = safeRes.upgradeDelta;
          set({
            activeThresholdJobId: 0,
            safeThresholdLoading: false,
            telemetry: simEngine.getTelemetrySnapshot(),
          });
        })
        .catch(() => {
          if (get().activeThresholdJobId === thresholdJobId) {
            set({ activeThresholdJobId: 0, safeThresholdLoading: false });
          }
        });
    } catch (err) {
      if ((err as Error)?.name !== 'AbortError' && get().activeOptimizerJobId === jobId) {
        set({ activeOptimizerJobId: 0, optimizerSimulating: false, optimizerProgress: null });
      }
    }
  },

  applyCounterfactualReroute: async () => {
    get().cancelActiveOptimization();
    const jobId = allocateOptimizerJobId();
    const baseClean = stripBarricades(simEngine.grid);
    const snap = simEngine.getTelemetrySnapshot();
    const targetDemand = Math.max(get().crowdRange[1], snap.activePeople, simEngine.targetPeople);
    const budgetTier = get().budgetTier;
    const optimizerMode = get().optimizerMode;
    const availableInventory = optimizerMode === 'byoi' ? { ...get().userInventory } : undefined;
    const presetAtStart = get().activePresetId;
    const densityCopy = new Float32Array(simEngine.densityGrid);
    const speedCopy = new Float32Array(simEngine.speedGrid);

    set({
      activeOptimizerJobId: jobId,
      optimizerSimulating: true,
      optimizerProgress: {
        phase: 'OPTIMIZE',
        candidateIndex: 0,
        candidateTotal: 8,
        label: 'Simulating counterfactual t=0 run',
        percent: 8,
      },
    });

    try {
      const result = await runOptimizeSurgeWorker(
        jobId,
        {
          grid: baseClean,
          liveDensity: densityCopy,
          liveSpeed: speedCopy,
          activePeople: Math.max(snap.activePeople, simEngine.targetPeople),
          peakDensity: Math.max(snap.peakDensity, 3.2),
          incomingRatePerMin: simEngine.incomingRatePerMin,
          throughputPerMin: snap.throughputPerMin,
          options: {
            counterfactualFromStart: true,
            targetPeople: targetDemand,
            budgetTier,
            optimizerMode,
            availableInventory,
          },
        },
        (progress) => {
          if (get().activeOptimizerJobId === jobId) {
            set({ optimizerProgress: progress });
          }
        }
      );

      if (get().activeOptimizerJobId !== jobId || get().activePresetId !== presetAtStart) {
        return;
      }

      simEngine.activeTier = result.activeTier;
      simEngine.bypassSplitRatio = result.bypassSplitRatio;
      simEngine.directives = result.directives;
      simEngine.dispatchOrders = result.dispatchOrders;
      simEngine.setMarshalBeacons(result.marshalBeacons);
      simEngine.setGrid(result.gridWithBarricades, false, true);
      simEngine.setRerouteCostZone(result.rerouteZone);
      simEngine.setRolloutVerificationResult({
        verifiedDeltaPct: result.verifiedDeltaPct,
        rolloutMs: result.rolloutMs,
        interventionMode: result.interventionMode,
        fallbackReason: result.fallbackReason,
        nominalFlow: result.nominalFlow,
        rerouteCostMultiplier: result.rerouteCostMultiplier,
        candidatesEvaluated: result.candidatesEvaluated,
        rolloutHorizonSec: result.rolloutHorizonSec,
        seedUsed: result.seedUsed,
        assemblyName: result.assemblyName,
        barrierCount: result.barrierCount,
        gantryCount: result.gantryCount,
        baselinePeakPplM2: result.baselinePeakPplM2,
        verifiedPeakPplM2: result.verifiedPeakPplM2,
        crushExposureDeltaPct: result.crushExposureDeltaPct,
        budgetTier: result.budgetTier,
        optimizerMode: result.optimizerMode,
        hardwareBom: result.hardwareBom,
        safetyWarnings: result.safetyWarnings,
        safeCapacity: result.safeCapacity,
        upgradeDelta: result.upgradeDelta,
        decisionMode: result.decisionMode,
        diagnostics: result.diagnostics,
      });
      simEngine.rebuildGridCaches(result.activeTier >= 2);
      simEngine.resetAgents();
      simEngine.reassignAllBranches();

      const engaged = result.activeTier > 0;
      const nextSnap = simEngine.getTelemetrySnapshot();
      const thresholdJobId = allocateOptimizerJobId();
      const toastMsg = engaged
        ? `Applied Tier ${result.activeTier} Layout — Replaying surge from t=0`
        : null;

      set((s) => ({
        activeOptimizerJobId: 0,
        activeThresholdJobId: thresholdJobId,
        optimizerSimulating: false,
        optimizerProgress: null,
        safeThresholdLoading: true,
        inventoryDirty: false,
        twinInspectorTab: 'verdict',
        rerouteActive: engaged,
        replayToast: toastMsg,
        quickStartProgress:
          engaged && !s.quickStartProgress.mitigated
            ? { ...s.quickStartProgress, mitigated: true }
            : s.quickStartProgress,
        reroutePulseSeq: engaged ? s.reroutePulseSeq + 1 : s.reroutePulseSeq,
        optimizedAtRate: engaged ? simEngine.incomingRatePerMin : null,
        stagedPhysicalGrid: result.stagedPhysicalGrid,
        marshalBeacons: result.marshalBeacons,
        diagnosisSummary: result.diagnosisSummary,
        liveSnapshotDataUrl: null,
      gridVersion: s.gridVersion + 1,
        telemetry: nextSnap,
        baselineGhostHistory:
          s.telemetryHistory.length > 0 && s.baselineGhostHistory === null
            ? [...s.telemetryHistory]
            : s.baselineGhostHistory,
        telemetryHistory: [],
        densityHistory: [{ t: Date.now(), density: nextSnap.peakDensity, rerouteActive: engaged }],
        crushExposureSec: 0,
        timeToCrushSec: null,
        interventionMarkers: [
          {
            simTime: 0,
            label:
              result.interventionMode === 'PHYSICAL'
                ? `⚡ COUNTERFACTUAL t=0 (Δ -${result.verifiedDeltaPct ?? 0}%)`
                : `⚡ COUNTERFACTUAL BEACON t=0`,
            severity: 'info',
          },
        ],
        eventLog: [
          ...s.eventLog.slice(-29),
          {
            id: `cf-evt-${Date.now()}`,
            simTime: 0,
            message:
              result.interventionMode === 'PHYSICAL'
                ? `Counterfactual rerun started at t=0 with verified physical baffle (Δ -${result.verifiedDeltaPct ?? 0}%).`
                : result.fallbackReason ?? 'Counterfactual rerun started with Dynamic Marshal Rerouting.',
            level: 'info',
          },
        ],
      }));

      void runSafeThresholdWorker(thresholdJobId, {
        grid: cloneVenueGrid(result.gridWithBarricades),
        liveDensity: densityCopy,
        liveSpeed: speedCopy,
        targetDemand,
        horizonSec: result.rolloutHorizonSec ?? 22.0,
        seed: result.seedUsed ?? 1337,
        activeTier: result.activeTier,
        rerouteZone: result.rerouteZone,
        budgetTier,
        optimizerMode,
        availableInventory,
        computeUpgradeDelta: true,
      })
        .then((safeRes) => {
          if (get().activeThresholdJobId !== thresholdJobId || get().activePresetId !== presetAtStart) {
            return;
          }
          simEngine.lastSafeCapacity = safeRes.safeCapacity;
          simEngine.lastUpgradeDelta = safeRes.upgradeDelta;
          set({
            activeThresholdJobId: 0,
            safeThresholdLoading: false,
            telemetry: simEngine.getTelemetrySnapshot(),
          });
        })
        .catch(() => {
          if (get().activeThresholdJobId === thresholdJobId) {
            set({ activeThresholdJobId: 0, safeThresholdLoading: false });
          }
        });
    } catch (err) {
      if ((err as Error)?.name !== 'AbortError' && get().activeOptimizerJobId === jobId) {
        set({ activeOptimizerJobId: 0, optimizerSimulating: false, optimizerProgress: null });
      }
    }
  },

  resetBaseline: () => {
    get().cancelActiveOptimization();
    const stripped = stripBarricades(simEngine.grid);
    simEngine.activeTier = 0;
    simEngine.directives = [];
    simEngine.setMarshalBeacons([]);
    simEngine.setRerouteCostZone(null);
    simEngine.setRolloutVerificationResult({
      verifiedDeltaPct: null,
      rolloutMs: null,
      interventionMode: 'NONE',
      fallbackReason: null,
      nominalFlow: false,
      rerouteCostMultiplier: 1.0,
      chaosAudit: null,
    });
    simEngine.dispatchOrders = [
      'Adaptive infrastructure cleared. Returned to unguided baseline flow.',
    ];
    simEngine.grid = stripped;
    simEngine.rebuildGridCaches(false);
    simEngine.reassignAllBranches();

    set((s) => ({
      rerouteActive: false,
      nominalVerdict: null,
      optimizedAtRate: null,
      stagedPhysicalGrid: null,
      marshalBeacons: [],
      baselinePeakBeforeFix: null,
      baselineTransitBeforeFix: null,
      baselineGhostHistory: null,
      manualSafetyWarning: null,
      manualVerification: null,
      liveSnapshotDataUrl: null,
      gridVersion: s.gridVersion + 1,
      telemetry: simEngine.getTelemetrySnapshot(),
      eventLog: [
        ...s.eventLog.slice(-29),
        {
          id: `base-evt-${Date.now()}`,
          simTime: s.telemetry.elapsedSec,
          message: 'RETURNED TO BASELINE FLOW',
          level: 'info',
        },
      ],
      dispatchLog: [
        {
          id: `base-${Date.now()}`,
          time: formatClock(),
          tier: 0,
          orders: simEngine.dispatchOrders,
        },
        ...s.dispatchLog.slice(0, 6),
      ],
    }));
  },

  toggleHazardAt: (gx, gz) => {
    const { cols, rows, cells } = simEngine.grid;
    if (gx <= 1 || gx >= cols - 2 || gz <= 1 || gz >= rows - 2) return;
    const prevCellsCopy = new Uint8Array(cells);

    // Check if user clicked on or adjacent to an existing HAZARD to clear it
    let existingHazard = false;
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (cells[(gz + dz) * cols + (gx + dx)] === CellType.HAZARD) {
          existingHazard = true;
        }
      }
    }

    let changed = 0;
    if (existingHazard) {
      for (let dz = -2; dz <= 2; dz++) {
        for (let dx = -2; dx <= 2; dx++) {
          const nx = gx + dx;
          const nz = gz + dz;
          if (nx > 0 && nx < cols - 1 && nz > 0 && nz < rows - 1) {
            if (cells[nz * cols + nx] === CellType.HAZARD) {
              cells[nz * cols + nx] = CellType.FLOOR;
              changed++;
            }
          }
        }
      }
    } else {
      // Place a 3x3 physical hazard block (cross + core) so congestion & detouring are unmistakable
      const offsets = [
        [0, 0],
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ];
      for (const [dx, dz] of offsets) {
        const nx = gx + dx;
        const nz = gz + dz;
        const idx = nz * cols + nx;
        if (
          nx > 1 &&
          nx < cols - 2 &&
          nz > 1 &&
          nz < rows - 2 &&
          (cells[idx] === CellType.FLOOR || cells[idx] === CellType.BARRICADE)
        ) {
          cells[idx] = CellType.HAZARD;
          changed++;
        }
      }
    }

    if (changed === 0) return;

    const actionLabel = existingHazard
      ? `Hazard cleared near (${gx}, ${gz}) — corridor flow restored.`
      : `Live hazard deployed at (${gx}, ${gz}) — BFS flow fields & active branches dynamically rerouted around obstruction.`;

    if (get().rerouteActive) {
      simEngine.dispatchOrders = [actionLabel];
      simEngine.rebuildGridCaches(true);
      void get().reoptimizeRerouting();
    } else {
      simEngine.dispatchOrders = [actionLabel];
      simEngine.rebuildGridCaches(false);
    }

    simEngine.rerouteAroundHazards();

    set((s) => ({
      simUndoStack: [
        ...s.simUndoStack.slice(-24),
        { cells: prevCellsCopy, beacons: [...s.marshalBeacons] },
      ],
      liveSnapshotDataUrl: null,
      gridVersion: s.gridVersion + 1,
      telemetry: simEngine.getTelemetrySnapshot(),
      interventionMarkers: [
        ...s.interventionMarkers.slice(-19),
        {
          simTime: s.telemetry.elapsedSec,
          label: existingHazard ? '✓ CLEARED' : '🚧 HAZARD',
          severity: existingHazard ? 'info' : 'warning',
        },
      ],
      dispatchLog: [
        {
          id: `haz-${Date.now()}`,
          time: formatClock(),
          tier: simEngine.activeTier,
          orders: [actionLabel],
        },
        ...s.dispatchLog.slice(0, 6),
      ],
    }));
  },

  placeDynamicHazardAt: (gx, gz) => {
    const { cols, rows } = simEngine.grid;
    if (gx <= 1 || gx >= cols - 2 || gz <= 1 || gz >= rows - 2) return;
    simEngine.setDynamicHazard(true, { x: gx + 0.5, z: gz + 0.5 });
    const msg = `Dynamic moving hazard deployed at (${gx}, ${gz}) — crowd & flow fields continuously steer clear.`;

    if (get().rerouteActive) {
      void get().reoptimizeRerouting();
    }

    set((s) => ({
      dynamicHazardActive: true,
      liveSnapshotDataUrl: null,
      gridVersion: s.gridVersion + 1,
      telemetry: simEngine.getTelemetrySnapshot(),
      dispatchLog: [
        {
          id: `dynplace-${Date.now()}`,
          time: formatClock(),
          tier: simEngine.activeTier,
          orders: [msg],
        },
        ...s.dispatchLog.slice(0, 6),
      ],
    }));
  },

  toggleDynamicHazard: () => {
    const next = !get().dynamicHazardActive;
    simEngine.setDynamicHazard(next);
    const msg = next
      ? 'Dynamic moving hazard activated — flow fields continuously reroute around the roaming incident.'
      : 'Dynamic moving hazard stopped and cleared from floor.';

    if (get().rerouteActive) {
      void get().reoptimizeRerouting();
    }

    set((s) => ({
      dynamicHazardActive: next,
      liveSnapshotDataUrl: null,
      gridVersion: s.gridVersion + 1,
      telemetry: simEngine.getTelemetrySnapshot(),
      dispatchLog: [
        {
          id: `dynhaz-${Date.now()}`,
          time: formatClock(),
          tier: simEngine.activeTier,
          orders: [msg],
        },
        ...s.dispatchLog.slice(0, 6),
      ],
    }));
  },

  clearAllHazards: () => {
    const cleared = simEngine.clearAllHazards();
    if (cleared === 0) return;

    const msg = 'All static and dynamic hazards cleared — normal corridor routing restored.';
    if (get().rerouteActive) {
      void get().reoptimizeRerouting();
    }

    set((s) => ({
      dynamicHazardActive: false,
      liveSnapshotDataUrl: null,
      gridVersion: s.gridVersion + 1,
      telemetry: simEngine.getTelemetrySnapshot(),
      dispatchLog: [
        {
          id: `clrhaz-${Date.now()}`,
          time: formatClock(),
          tier: simEngine.activeTier,
          orders: [msg],
        },
        ...s.dispatchLog.slice(0, 6),
      ],
    }));
  },

  setCameraPreset: (preset) =>
    set((s) => ({
      cameraPreset: preset,
      cameraTrigger: s.cameraTrigger + 1,
      viewportTool: preset === 'FREE_VIEW' ? 'ORBIT' : s.viewportTool,
    })),

  setFreeViewSilent: () => set({ cameraPreset: 'FREE_VIEW' }),

  setViewportTool: (tool) => set({ viewportTool: tool }),

  setUnitSystem: (unit) => {
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(UNIT_STORAGE_KEY, unit);
      } catch {
        // ignore storage errors
      }
    }
    set({ unitSystem: unit });
  },

  toggleUnitSystem: () => {
    const next: UnitSystem = get().unitSystem === 'metric' ? 'imperial' : 'metric';
    get().setUnitSystem(next);
  },

  setMeasurePoints: (a, b) => set({ measurePoints: { a, b } }),

  clearMeasurePoints: () => set({ measurePoints: { a: null, b: null } }),

  setFloorLens: (lens) =>
    set({
      floorLens: lens,
      showHeatmap: lens !== 'none',
    }),

  setBudgetTier: (budgetTier) => set({ budgetTier }),

  setOptimizerMode: (optimizerMode) =>
    set((s) => ({
      optimizerMode,
      inventoryDirty:
        optimizerMode === 'byoi' || s.optimizerMode !== optimizerMode ? true : s.inventoryDirty,
    })),

  setUserInventoryCount: (key, count) =>
    set((s) => ({
      inventoryDirty: true,
      userInventory: {
        ...s.userInventory,
        [key]: Math.max(0, Math.min(500, Math.floor(Number.isFinite(count) ? count : 0))),
      },
    })),

  applyEmptyInventoryPreset: () =>
    set({
      inventoryDirty: true,
      userInventory: {
        steel_barricade: 0,
        water_barrier: 0,
        stanchion_belt: 0,
        cones_tape: 0,
        tables_planters: 0,
        directional_marshal: 0,
      },
    }),

  toggleHeatmap: () =>
    set((s) => {
      const nextShow = !s.showHeatmap;
      return {
        showHeatmap: nextShow,
        floorLens: nextShow ? (s.floorLens === 'none' ? 'thermal' : s.floorLens) : 'none',
      };
    }),

  togglePlaying: () => set((s) => ({ isPlaying: !s.isPlaying })),

  resetSimulation: () => {
    const clean = stripBarricades(simEngine.grid);
    for (let i = 0; i < clean.cells.length; i++) {
      if (clean.cells[i] === CellType.HAZARD) clean.cells[i] = CellType.FLOOR;
    }
    simEngine.activeTier = 0;
    simEngine.directives = [];
    simEngine.dynamicHazardActive = false;
    simEngine.dynamicHazardPos = null;
    simEngine.dispatchOrders = ['Simulation reset to baseline initial state.'];
    simEngine.setGrid(clean, true);
    set((s) => ({
      rerouteActive: false,
      nominalVerdict: null,
      optimizedAtRate: null,
      stagedPhysicalGrid: null,
      dynamicHazardActive: false,
      baselinePeakBeforeFix: null,
      baselineTransitBeforeFix: null,
      manualSafetyWarning: null,
      manualVerification: null,
      liveSnapshotDataUrl: null,
      gridVersion: s.gridVersion + 1,
      telemetry: simEngine.getTelemetrySnapshot(),
      densityHistory: [{ t: Date.now(), density: 0, rerouteActive: false }],
      telemetryHistory: [],
      baselineGhostHistory: null,
      interventionMarkers: [],
      timeToCrushSec: null,
      crushExposureSec: 0,
      selectedAgentIdx: null,
      failedExitId: null,
      blockedExitTested: false,
      blockedExitPeakDuringTest: 0,
      evacuationCurve: [],
      rsetSec: null,
      _archWarnActive: false,
      _crushCritActive: false,
      _wasHighDensity: false,
      eventLog: [
        {
          id: `reset-evt-${Date.now()}`,
          simTime: 0,
          message: 'SIMULATION RESET TO BASELINE',
          level: 'info',
        },
      ],
      dispatchLog: [
        {
          id: `reset-${Date.now()}`,
          time: formatClock(),
          tier: 0,
          orders: simEngine.dispatchOrders,
        },
      ],
    }));
  },

  pushTelemetry: (snapshot, fps) =>
    set((s) => {
      const nextHistory = [
        ...s.densityHistory.slice(-59),
        {
          t: Date.now(),
          density: snapshot.peakDensity,
          rerouteActive: s.rerouteActive,
        },
      ];

      const point: TelemetryPoint = {
        simTime: snapshot.elapsedSec,
        peakDensity: snapshot.peakDensity,
        throughputPpm: snapshot.throughputPerMin,
        meanSpeedMps: snapshot.meanSpeedMps,
        meanDensity: snapshot.meanDensity,
      };
      const nextTelemetryHistory = [...s.telemetryHistory.slice(-239), point];

      // 4-second rolling slope for Predictive Crush Horizon (PROJECTED LOS F IN XXs)
      let timeToCrushSec: number | null = null;
      const winStartTime = snapshot.elapsedSec - 4.0;
      const oldestInWin =
        nextTelemetryHistory.find((p) => p.simTime >= winStartTime) ?? nextTelemetryHistory[0];
      const dtWin = oldestInWin ? snapshot.elapsedSec - oldestInWin.simTime : 0;
      if (dtWin >= 1.2 && snapshot.peakDensity >= 2.5 && snapshot.peakDensity < 5.0) {
        const slope = (snapshot.peakDensity - oldestInWin.peakDensity) / dtWin;
        if (slope > 0.08) {
          timeToCrushSec = Math.max(1, Math.round((5.0 - snapshot.peakDensity) / slope));
        }
      }

      // Crush exposure stopwatch accumulates simulation seconds while peakDensity >= 5.0
      const dtSim = Math.max(0, snapshot.elapsedSec - s.telemetry.elapsedSec);
      const nextCrushExposure =
        snapshot.peakDensity >= 5.0 ? s.crushExposureSec + dtSim : s.crushExposureSec;

      // Debounced state-transition milestones for OperationalEventTicker
      let nextEvents = s.eventLog;
      let archWarnActive = s._archWarnActive;
      let crushCritActive = s._crushCritActive;
      let wasHighDensity = s._wasHighDensity || snapshot.peakDensity >= 4.0;

      if (snapshot.peakDensity > 4.5 && !archWarnActive) {
        archWarnActive = true;
        nextEvents = [
          ...nextEvents.slice(-29),
          {
            id: `arch-${Date.now()}`,
            simTime: snapshot.elapsedSec,
            message: 'ARCH-LOCK FORMING · >4.5 ppl/m²',
            level: 'warning',
          },
        ];
      } else if (snapshot.peakDensity < 3.8) {
        archWarnActive = false;
      }

      if (snapshot.peakDensity >= 5.0 && !crushCritActive) {
        crushCritActive = true;
        nextEvents = [
          ...nextEvents.slice(-29),
          {
            id: `crush-${Date.now()}`,
            simTime: snapshot.elapsedSec,
            message: 'LOS F CRUSH THRESHOLD BREACHED · >=5.0 ppl/m²',
            level: 'critical',
          },
        ];
      } else if (snapshot.peakDensity < 4.4) {
        crushCritActive = false;
      }

      if (wasHighDensity && snapshot.peakDensity < 3.0) {
        wasHighDensity = false;
        nextEvents = [
          ...nextEvents.slice(-29),
          {
            id: `stab-${Date.now()}`,
            simTime: snapshot.elapsedSec,
            message: 'PEAK DENSITY STABILIZED · <3.0 ppl/m²',
            level: 'info',
          },
        ];
      }

      // Evacuation RSET vs ASET S-Curve tracking in ZONE_EXIT_ONLY runs
      let nextEvacCurve = s.evacuationCurve;
      let nextRsetSec = s.rsetSec;
      if (snapshot.simulationMode === 'ZONE_EXIT_ONLY' && snapshot.initialAreaCrowd > 0) {
        const pctCleared = Math.max(
          0,
          Math.min(100, (snapshot.exitedCount / snapshot.initialAreaCrowd) * 100)
        );
        const lastEv = s.evacuationCurve[s.evacuationCurve.length - 1];
        if (!lastEv || snapshot.elapsedSec - lastEv.simTime >= 0.25 || pctCleared >= 99) {
          nextEvacCurve = [
            ...s.evacuationCurve.slice(-239),
            { simTime: snapshot.elapsedSec, pctCleared: Number(pctCleared.toFixed(1)) },
          ];
        }
        if (
          nextRsetSec === null &&
          snapshot.elapsedSec > 0.2 &&
          (pctCleared >= 99.0 || snapshot.activePeople === 0)
        ) {
          nextRsetSec = Number(snapshot.elapsedSec.toFixed(1));
        }
      }

      return {
        telemetry: snapshot,
        densityHistory: nextHistory,
        telemetryHistory: nextTelemetryHistory,
        evacuationCurve: nextEvacCurve,
        rsetSec: nextRsetSec,
        quickStartProgress:
          !s.quickStartProgress.observed &&
          (snapshot.elapsedSec >= 3.5 || snapshot.peakDensity >= 2.5)
            ? { ...s.quickStartProgress, observed: true }
            : s.quickStartProgress,
        blockedExitPeakDuringTest:
          s.failedExitId !== null
            ? Math.max(s.blockedExitPeakDuringTest, snapshot.peakDensity)
            : s.blockedExitPeakDuringTest,
        timeToCrushSec,
        crushExposureSec: nextCrushExposure,
        eventLog: nextEvents,
        _archWarnActive: archWarnActive,
        _crushCritActive: crushCritActive,
        _wasHighDensity: wasHighDensity,
        fps,
      };
    }),
}));

simEngine.onSelectedAgentRemoved = (nextIdx) => {
  useSimStore.setState({ selectedAgentIdx: nextIdx });
};

if (typeof window !== 'undefined') {
  window.addEventListener('popstate', () => {
    useSimStore.setState({ currentPage: pageFromPathname() });
  });
  (window as unknown as Record<string, unknown>).__cfe = { useSimStore, simEngine };
  void import('./useEntitlementStore').then(({ useEntitlementStore }) => {
    void useEntitlementStore.getState().refreshEntitlement().then(() => {
      const state = useEntitlementStore.getState();
      if (state.user) {
        useSimStore.setState({ user: state.user });
      }
      if (state.authenticated && state.limits.neural_sfm) {
        void simEngine.neuralSfm.init(true);
      }
    });
  });
}
