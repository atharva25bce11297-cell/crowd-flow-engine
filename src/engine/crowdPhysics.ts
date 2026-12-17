import {
  AgentBuffer,
  ArrivalMode,
  BehaviorMode,
  BudgetTier,
  CellType,
  ChaosAuditReport,
  CrowdZoneRect,
  HardwareBomLine,
  HardwareUpgradeDelta,
  InterventionMode,
  MarshalBeacon,
  NeuralXRayNeighbor,
  NeuralXRaySnapshot,
  OptimizerDecisionMode,
  OptimizerMode,
  RealismTelemetry,
  RerouteDirective,
  SafeCapacityResult,
  SimulationMode,
  SolverDiagnosticEntry,
  TelemetrySnapshot,
  VenueGrid,
} from '../types';
import {
  buildRerouteCostMultiplierMap,
  computeFlowFields,
  createFlowFieldSet,
  FlowFieldOptions,
  FlowFieldSet,
  isWalkableCell,
} from './flowField';
import {
  buildFloorplanWallSdf,
  computeOodNeuralWeight,
  NeuralSfmEngine,
  WallSdf,
} from './neuralSfm';

export const MAX_VISUAL_AGENTS = 2000;
const AGENT_FREE_SPEED_MPS = 1.34;
const FIXED_DT = 1 / 60;

function lerpAngleShort(a: number, b: number, t: number): number {
  let diff = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

function wrapAngleRad(diff: number): number {
  let d = (diff + Math.PI) % (Math.PI * 2);
  if (d < 0) d += Math.PI * 2;
  return d - Math.PI;
}

export class CrowdSimulation {
  public grid: VenueGrid;
  public flowFields: FlowFieldSet;
  private counterFlowFields: FlowFieldSet | null = null;
  public buffer: AgentBuffer;

  private age: Float32Array;
  private prefSpeed: Float32Array;
  private agentV0Mps: Float32Array;
  private agentRadiusM: Float32Array;
  private agentImpatience: Float32Array;
  private partnerIdx: Int32Array;
  private pairSideSign: Int8Array;
  private agentHeadingRad: Float32Array;
  private prevSteerAngleRad: Float32Array;
  private stuckTime: Float32Array;
  public freezeTimer: Float32Array;
  private counterGroup: Uint8Array; // 0 = standard / Eastbound, 1 = Counterflow Westbound

  // Neural Social Force Model (WASM SIMD ONNX) + Zero-GC SoA staging buffers
  public neuralSfm = new NeuralSfmEngine();
  public neuralEnabled = true;
  public selectedAgentIdx: number | null = null;
  public onSelectedAgentRemoved?: (nextIdx: number | null) => void;
  private wallSdf: WallSdf | null = null;
  private neuralStepTimer = 0;
  private neuralGoalX: Float32Array;
  private neuralGoalZ: Float32Array;
  private neuralVPrefMps: Float32Array;
  private neuralGroupIds: Int32Array;

  private cellHead: Int32Array;
  private agentNext: Int32Array;
  private cellCounts: Uint16Array;

  public densityGrid: Float32Array;
  public cumulativeCrushGrid: Float32Array;
  public exitCatchmentGrid: Uint8Array;
  public blockedExitMask: Uint8Array | null = null;
  public failedExitInfo: {
    exitId: number;
    cells: Array<[number, number]>;
    bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  } | null = null;
  public speedGrid: Float32Array;
  private cellSpeedAccum: Float32Array;
  private bfsQueue: Int32Array;
  private baseExitClusterAt: Uint8Array;
  private exitClusterCells: Map<number, Array<[number, number]>> = new Map();
  private exitClusterDepartures = new Uint32Array(256);

  private spawnCells: number[] = [];
  private exitCellsCount = 0;
  private hazardPositions: Array<{ x: number; z: number }> = [];
  public marshalBeacons: MarshalBeacon[] = [];

  // Fixed-timestep & speed scaling state
  public timeScale = 1;
  public behaviorMode: BehaviorMode = 'NORMAL';
  private stepAccumulator = 0;
  private lastMaxDensity = 0;

  // Dynamic moving hazard state (wanders randomly across walkable corridors)
  public dynamicHazardActive = false;
  public dynamicHazardPos: { x: number; z: number } | null = null;
  public dynHazardVel = { vx: 2.2, vz: 0.5 };
  private dynHazardHeading = 0;
  private dynHazardSpeed = 2.4;
  private dynHazardTurnRate = 0;
  private dynHazardDecisionTimer = 0;
  private dynRecomputeTimer = 0;
  private dynFlowTimer = 0;
  private beaconPenaltyMap: Float32Array;
  private rerouteCostMap: Float32Array;
  public rerouteCostMultiplier = 1.0;
  private mainFlowOpts: FlowFieldOptions = {};
  private counterFlowOpts: FlowFieldOptions = {};
  private rngState = 0x9e3779b9;

  // Step 3 Realism Telemetry
  private jitterAccumRadPerSec = 0;
  private jitterSampleCount = 0;
  private lastJitterIndex = 0;
  private lastCounterflowOrder = 0;
  public lastVerifiedDeltaPct: number | null = null;
  public lastRolloutMs: number | null = null;
  public interventionMode: InterventionMode = 'NONE';
  public fallbackReason: string | null = null;
  public nominalFlow = false;
  public lastCandidatesEvaluated: number | undefined;
  public lastRolloutHorizonSec: number | undefined;
  public lastSeedUsed: number | undefined;
  public lastAssemblyName: string | null | undefined;
  public lastBarrierCount: number | undefined;
  public lastGantryCount: number | undefined;
  public lastBaselinePeakPplM2: number | null | undefined;
  public lastVerifiedPeakPplM2: number | null | undefined;
  public lastCrushExposureDeltaPct: number | null | undefined;
  public lastBudgetTier: BudgetTier | undefined;
  public lastOptimizerMode: OptimizerMode | undefined;
  public lastHardwareBom: HardwareBomLine[] | undefined;
  public lastSafetyWarnings: string[] | undefined;
  public lastSafeCapacity: SafeCapacityResult | null | undefined;
  public lastUpgradeDelta: HardwareUpgradeDelta | null | undefined;
  public lastDecisionMode: OptimizerDecisionMode | undefined;
  public lastDiagnostics: SolverDiagnosticEntry[] | undefined;
  public lastChaosAudit: ChaosAuditReport | null | undefined;

  // Rate-driven inflow & capacity envelope
  public simulationMode: SimulationMode = 'INFLOW';
  public crowdZone: CrowdZoneRect | null = null;
  public crowdMask: Uint8Array | null = null;
  public initialZoneCrowd = 0;
  public exitedCount = 0;
  public incomingRatePerMin = 780;
  public targetPeople = 1200;
  public crowdRange: [number, number] = [300, 1200];
  public arrivalMode: ArrivalMode = 'STEADY';
  public activeTier: 0 | 1 | 2 | 3 = 0;
  public bypassSplitRatio = 0.85;
  public directives: RerouteDirective[] = [];
  public dispatchOrders: string[] = [
    'Baseline monitoring active. Adjust incoming flow rate or deploy Adaptive Re-Routing.',
  ];

  private breakingPointPeople: number | null = null;
  private transitSamples: Float32Array;
  private transitHead = 0;
  private transitCount = 0;
  private exitTimeRing: Float32Array;
  private exitRingHead = 0;
  private exitRingCount = 0;
  private spawnAccum = 0;
  private burstCooldown = 0;
  private burstQueueVisual = 0;
  private spawnCursor = 0;
  private simTime = 0;

  constructor(initialGrid: VenueGrid) {
    this.grid = initialGrid;
    const n = initialGrid.cols * initialGrid.rows;
    this.flowFields = createFlowFieldSet(initialGrid.cols, initialGrid.rows);

    this.agentHeadingRad = new Float32Array(MAX_VISUAL_AGENTS);
    this.buffer = {
      maxCount: MAX_VISUAL_AGENTS,
      activeCount: 0,
      x: new Float32Array(MAX_VISUAL_AGENTS),
      z: new Float32Array(MAX_VISUAL_AGENTS),
      vx: new Float32Array(MAX_VISUAL_AGENTS),
      vz: new Float32Array(MAX_VISUAL_AGENTS),
      stress: new Float32Array(MAX_VISUAL_AGENTS),
      phase: new Float32Array(MAX_VISUAL_AGENTS),
      branch: new Uint8Array(MAX_VISUAL_AGENTS),
      headingRad: this.agentHeadingRad,
    };

    this.age = new Float32Array(MAX_VISUAL_AGENTS);
    this.prefSpeed = new Float32Array(MAX_VISUAL_AGENTS);
    this.agentV0Mps = new Float32Array(MAX_VISUAL_AGENTS);
    this.agentRadiusM = new Float32Array(MAX_VISUAL_AGENTS);
    this.agentImpatience = new Float32Array(MAX_VISUAL_AGENTS);
    this.partnerIdx = new Int32Array(MAX_VISUAL_AGENTS);
    this.partnerIdx.fill(-1);
    this.pairSideSign = new Int8Array(MAX_VISUAL_AGENTS);
    this.prevSteerAngleRad = new Float32Array(MAX_VISUAL_AGENTS);
    this.stuckTime = new Float32Array(MAX_VISUAL_AGENTS);
    this.freezeTimer = new Float32Array(MAX_VISUAL_AGENTS);
    this.counterGroup = new Uint8Array(MAX_VISUAL_AGENTS);
    this.neuralGoalX = new Float32Array(MAX_VISUAL_AGENTS);
    this.neuralGoalZ = new Float32Array(MAX_VISUAL_AGENTS);
    this.neuralVPrefMps = new Float32Array(MAX_VISUAL_AGENTS);
    this.neuralGroupIds = new Int32Array(MAX_VISUAL_AGENTS);
    for (let i = 0; i < MAX_VISUAL_AGENTS; i++) {
      this.sampleAgentTraits(i);
    }

    this.beaconPenaltyMap = new Float32Array(n);
    this.rerouteCostMap = new Float32Array(n);
    this.rerouteCostMap.fill(1.0);

    this.cellHead = new Int32Array(n);
    this.agentNext = new Int32Array(MAX_VISUAL_AGENTS);
    this.cellCounts = new Uint16Array(n);
    this.densityGrid = new Float32Array(n);
    this.cumulativeCrushGrid = new Float32Array(n);
    this.exitCatchmentGrid = new Uint8Array(n);
    this.speedGrid = new Float32Array(n);
    this.cellSpeedAccum = new Float32Array(n);
    this.bfsQueue = new Int32Array(n);
    this.baseExitClusterAt = new Uint8Array(n);
    this.transitSamples = new Float32Array(160);
    this.exitTimeRing = new Float32Array(4096);

    this.rebuildGridCaches(false);
    // Do NOT invoke neuralSfm.init() in constructor — guests remain cleanly on Analytical SFM until Pro entitlement is verified.
  }

  private nextRand(): number {
    let x = this.rngState | 0;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    this.rngState = x;
    return ((x >>> 0) & 0x0fffffff) / 0x10000000;
  }

  /**
   * Empirical per-agent trait sampling (Section 2.5):
   * - Free speed v0 ~ N(1.34, 0.22^2) clamped [0.95, 1.75] m/s
   * - Body radius r_i in [0.22, 0.28] m
   * - Impatience factor eta_i in [0.7, 1.3]
   */
  private sampleAgentTraits(idx: number): void {
    const u1 = Math.max(1e-6, this.nextRand());
    const u2 = this.nextRand();
    const z0 = Math.sqrt(-2.0 * Math.log(u1)) * Math.cos(Math.PI * 2.0 * u2);
    const v0 = Math.max(0.95, Math.min(1.75, 1.34 + 0.22 * z0));
    this.agentV0Mps[idx] = v0;
    this.prefSpeed[idx] = v0 / AGENT_FREE_SPEED_MPS;
    this.neuralVPrefMps[idx] = v0;
    this.agentRadiusM[idx] = 0.22 + this.nextRand() * 0.06;
    this.agentImpatience[idx] = 0.7 + this.nextRand() * 0.6;
    this.partnerIdx[idx] = -1;
    this.pairSideSign[idx] = idx % 2 === 0 ? 1 : -1;
    this.prevSteerAngleRad[idx] = 0;
  }

  public setMarshalBeacons(beacons: MarshalBeacon[]): void {
    this.marshalBeacons = beacons;
    this.beaconPenaltyMap.fill(0);
    if (beacons.length === 0) {
      this.updateDynamicFlowFields();
      return;
    }
    const { cols, rows, cells } = this.grid;
    // Beacons softly penalize the congested side behind them so flow curves around jams
    // without teleporting physical walls onto active crowds (Section 3.2).
    for (let b = 0; b < beacons.length; b++) {
      const mb = beacons[b];
      const bx = Math.max(1, Math.min(cols - 2, Math.round(mb.x)));
      const bz = Math.max(1, Math.min(rows - 2, Math.round(mb.z)));
      const ang = mb.dirAngleRad ?? 0;
      const dirX = Math.cos(ang);
      const dirZ = Math.sin(ang);
      for (let dz = -4; dz <= 4; dz++) {
        const nz = bz + dz;
        if (nz < 0 || nz >= rows) continue;
        for (let dx = -4; dx <= 4; dx++) {
          const nx = bx + dx;
          if (nx < 0 || nx >= cols) continue;
          const idx = nz * cols + nx;
          if (!isWalkableCell(cells[idx])) continue;
          const projAlong = dx * dirX + dz * dirZ;
          const dSq = dx * dx + dz * dz;
          if (dSq <= 16 && projAlong < 0.2) {
            this.beaconPenaltyMap[idx] += Math.exp(-dSq / 6.0) * 6.5;
          }
        }
      }
    }
    this.updateDynamicFlowFields();
  }

  public setRerouteCostZone(
    zone: { x: number; z: number; vx: number; vz: number; multiplier: number } | null
  ): void {
    const n = this.grid.cols * this.grid.rows;
    if (this.rerouteCostMap.length !== n) {
      this.rerouteCostMap = new Float32Array(n);
    }
    if (!zone || zone.multiplier <= 1.0) {
      this.rerouteCostMap.fill(1.0);
      this.rerouteCostMultiplier = 1.0;
    } else {
      buildRerouteCostMultiplierMap(
        this.grid,
        zone.x,
        zone.z,
        zone.vx,
        zone.vz,
        zone.multiplier,
        this.rerouteCostMap
      );
      this.rerouteCostMultiplier = zone.multiplier;
    }
    this.updateDynamicFlowFields();
  }

  public setRolloutVerificationResult(meta: {
    verifiedDeltaPct: number | null;
    rolloutMs: number | null;
    interventionMode: InterventionMode;
    fallbackReason: string | null;
    nominalFlow?: boolean;
    rerouteCostMultiplier?: number;
    candidatesEvaluated?: number;
    rolloutHorizonSec?: number;
    seedUsed?: number;
    assemblyName?: string | null;
    barrierCount?: number;
    gantryCount?: number;
    baselinePeakPplM2?: number | null;
    verifiedPeakPplM2?: number | null;
    crushExposureDeltaPct?: number | null;
    budgetTier?: BudgetTier;
    optimizerMode?: OptimizerMode;
    hardwareBom?: HardwareBomLine[];
    safetyWarnings?: string[];
    safeCapacity?: SafeCapacityResult | null;
    upgradeDelta?: HardwareUpgradeDelta | null;
    decisionMode?: OptimizerDecisionMode;
    diagnostics?: SolverDiagnosticEntry[];
    chaosAudit?: ChaosAuditReport | null;
  }): void {
    this.lastVerifiedDeltaPct = meta.verifiedDeltaPct;
    this.lastRolloutMs = meta.rolloutMs;
    this.interventionMode = meta.interventionMode;
    this.fallbackReason = meta.fallbackReason;
    this.nominalFlow = Boolean(meta.nominalFlow);
    if (meta.rerouteCostMultiplier !== undefined) {
      this.rerouteCostMultiplier = meta.rerouteCostMultiplier;
    }
    this.lastCandidatesEvaluated = meta.candidatesEvaluated;
    this.lastRolloutHorizonSec = meta.rolloutHorizonSec;
    this.lastSeedUsed = meta.seedUsed;
    this.lastAssemblyName = meta.assemblyName;
    this.lastBarrierCount = meta.barrierCount;
    this.lastGantryCount = meta.gantryCount;
    this.lastBaselinePeakPplM2 = meta.baselinePeakPplM2;
    this.lastVerifiedPeakPplM2 = meta.verifiedPeakPplM2;
    this.lastCrushExposureDeltaPct = meta.crushExposureDeltaPct;
    this.lastBudgetTier = meta.budgetTier;
    this.lastOptimizerMode = meta.optimizerMode;
    this.lastHardwareBom = meta.hardwareBom;
    this.lastSafetyWarnings = meta.safetyWarnings;
    this.lastSafeCapacity = meta.safeCapacity;
    this.lastUpgradeDelta = meta.upgradeDelta;
    this.lastDecisionMode = meta.decisionMode;
    this.lastDiagnostics = meta.diagnostics;
    if (meta.chaosAudit !== undefined) {
      this.lastChaosAudit = meta.chaosAudit;
    }
  }

  public setNeuralEnabled(enabled: boolean): void {
    this.neuralEnabled = enabled;
    this.neuralStepTimer = 0;
    if (!enabled) {
      this.neuralSfm.resetResiduals();
    }
  }

  private isPassableCell(idx: number): boolean {
    return isWalkableCell(this.grid.cells[idx]) && !(this.blockedExitMask?.[idx]);
  }

  private rebuildWallSdf(): void {
    const { cols, rows, widthMeters, cells } = this.grid;
    const wallGrid = new Uint8Array(cols * rows);
    for (let i = 0; i < cells.length; i++) {
      wallGrid[i] = this.isPassableCell(i) ? 0 : 1;
    }
    if (this.dynamicHazardActive && this.dynamicHazardPos) {
      const hcx = Math.max(0, Math.min(cols - 1, this.dynamicHazardPos.x | 0));
      const hcz = Math.max(0, Math.min(rows - 1, this.dynamicHazardPos.z | 0));
      for (let dz = -1; dz <= 1; dz++) {
        const nz = hcz + dz;
        if (nz < 0 || nz >= rows) continue;
        for (let dx = -1; dx <= 1; dx++) {
          const nx = hcx + dx;
          if (nx < 0 || nx >= cols) continue;
          wallGrid[nz * cols + nx] = 1;
        }
      }
    }
    this.wallSdf = buildFloorplanWallSdf(wallGrid, cols, rows, widthMeters / cols);
  }

  public setGrid(grid: VenueGrid, resetAgents: boolean, skipRebuild = false): void {
    const sizeChanged = grid.cols !== this.grid.cols || grid.rows !== this.grid.rows;
    this.grid = grid;
    this.blockedExitMask = null;
    this.failedExitInfo = null;
    this.exitClusterDepartures.fill(0);
    const n = grid.cols * grid.rows;
    if (sizeChanged) {
      this.flowFields = createFlowFieldSet(grid.cols, grid.rows);
      if (grid.isCounterflow) {
        this.counterFlowFields = createFlowFieldSet(grid.cols, grid.rows);
      } else {
        this.counterFlowFields = null;
      }
      this.cellHead = new Int32Array(n);
      this.cellCounts = new Uint16Array(n);
      this.densityGrid = new Float32Array(n);
      this.cumulativeCrushGrid = new Float32Array(n);
      this.exitCatchmentGrid = new Uint8Array(n);
      this.speedGrid = new Float32Array(n);
      this.cellSpeedAccum = new Float32Array(n);
      this.bfsQueue = new Int32Array(n);
      this.baseExitClusterAt = new Uint8Array(n);
      this.beaconPenaltyMap = new Float32Array(n);
      this.rerouteCostMap = new Float32Array(n);
      this.rerouteCostMap.fill(1.0);
      this.rerouteCostMultiplier = 1.0;
    } else if (this.beaconPenaltyMap.length !== n) {
      this.beaconPenaltyMap = new Float32Array(n);
      this.rerouteCostMap = new Float32Array(n);
      this.rerouteCostMap.fill(1.0);
      this.rerouteCostMultiplier = 1.0;
    }
    if (!skipRebuild) {
      this.rebuildGridCaches(this.activeTier >= 2);
    }
    if (resetAgents) {
      this.resetAgents();
    }
  }

  /**
   * Zero-GC throttled 0.5 s flow-field update recomputing density-penalized Dijkstra + 3x3 smoothing.
   */
  public updateDynamicFlowFields(): void {
    const { cols, isCounterflow } = this.grid;
    const enableBypass = this.activeTier >= 2;
    const alpha = this.activeTier > 0 ? 3.2 : 2.2;
    const rerouteMap = this.rerouteCostMultiplier > 1.0 ? this.rerouteCostMap : null;
    if (isCounterflow) {
      if (!this.counterFlowFields || this.counterFlowFields.cols !== cols || this.counterFlowFields.rows !== this.grid.rows) {
        this.counterFlowFields = createFlowFieldSet(cols, this.grid.rows);
      }
      const midX = cols >> 1;
      this.mainFlowOpts.enableBypassBranches = enableBypass;
      this.mainFlowOpts.liveDensityGrid = this.densityGrid;
      this.mainFlowOpts.congestionAlpha = alpha;
      this.mainFlowOpts.beaconPenaltyMap = this.beaconPenaltyMap;
      this.mainFlowOpts.rerouteCostMultiplierMap = rerouteMap;
      this.mainFlowOpts.exitFilter = (ex) => ex >= midX;
      this.mainFlowOpts.blockedExitMask = this.blockedExitMask;
      computeFlowFields(this.grid, this.flowFields, this.mainFlowOpts);

      this.counterFlowOpts.enableBypassBranches = enableBypass;
      this.counterFlowOpts.liveDensityGrid = this.densityGrid;
      this.counterFlowOpts.congestionAlpha = alpha;
      this.counterFlowOpts.beaconPenaltyMap = this.beaconPenaltyMap;
      this.counterFlowOpts.rerouteCostMultiplierMap = rerouteMap;
      this.counterFlowOpts.exitFilter = (ex) => ex < midX;
      this.counterFlowOpts.blockedExitMask = this.blockedExitMask;
      computeFlowFields(this.grid, this.counterFlowFields, this.counterFlowOpts);
    } else {
      this.counterFlowFields = null;
      this.mainFlowOpts.enableBypassBranches = enableBypass;
      this.mainFlowOpts.liveDensityGrid = this.densityGrid;
      this.mainFlowOpts.congestionAlpha = alpha;
      this.mainFlowOpts.beaconPenaltyMap = this.beaconPenaltyMap;
      this.mainFlowOpts.rerouteCostMultiplierMap = rerouteMap;
      this.mainFlowOpts.exitFilter = undefined;
      this.mainFlowOpts.blockedExitMask = this.blockedExitMask;
      computeFlowFields(this.grid, this.flowFields, this.mainFlowOpts);
    }
  }

  public rebuildGridCaches(enableBypassBranches: boolean): void {
    const { cols, cells, isCounterflow } = this.grid;
    this.spawnCells = [];
    this.exitCellsCount = 0;
    this.hazardPositions = [];
    for (let i = 0; i < cells.length; i++) {
      if (cells[i] === CellType.SPAWN) this.spawnCells.push(i);
      else if (cells[i] === CellType.EXIT) this.exitCellsCount++;
      else if (cells[i] === CellType.HAZARD) {
        this.hazardPositions.push({ x: (i % cols) + 0.5, z: ((i / cols) | 0) + 0.5 });
      }
    }
    if (this.dynamicHazardActive && this.dynamicHazardPos) {
      this.hazardPositions.push(this.dynamicHazardPos);
    }
    const alpha = this.activeTier > 0 ? 3.2 : 2.2;
    const rerouteMap = this.rerouteCostMultiplier > 1.0 ? this.rerouteCostMap : null;
    if (isCounterflow) {
      if (!this.counterFlowFields || this.counterFlowFields.cols !== cols || this.counterFlowFields.rows !== this.grid.rows) {
        this.counterFlowFields = createFlowFieldSet(cols, this.grid.rows);
      }
      const midX = cols >> 1;
      computeFlowFields(this.grid, this.flowFields, {
        enableBypassBranches,
        liveDensityGrid: this.densityGrid,
        congestionAlpha: alpha,
        beaconPenaltyMap: this.beaconPenaltyMap,
        rerouteCostMultiplierMap: rerouteMap,
        exitFilter: (ex) => ex >= midX,
        blockedExitMask: this.blockedExitMask,
      });
      computeFlowFields(this.grid, this.counterFlowFields, {
        enableBypassBranches,
        liveDensityGrid: this.densityGrid,
        congestionAlpha: alpha,
        beaconPenaltyMap: this.beaconPenaltyMap,
        rerouteCostMultiplierMap: rerouteMap,
        exitFilter: (ex) => ex < midX,
        blockedExitMask: this.blockedExitMask,
      });
    } else {
      this.counterFlowFields = null;
      computeFlowFields(this.grid, this.flowFields, {
        enableBypassBranches,
        liveDensityGrid: this.densityGrid,
        congestionAlpha: alpha,
        beaconPenaltyMap: this.beaconPenaltyMap,
        rerouteCostMultiplierMap: rerouteMap,
        blockedExitMask: this.blockedExitMask,
      });
    }
    this.rebuildWallSdf();
    this.rebuildExitCatchment();
  }

  /**
   * Labels distinct EXIT clusters (1..N), records cluster membership & coordinates,
   * and propagates active Exit Catchment Voronoi zones from unblocked EXIT clusters.
   */
  private rebuildExitCatchment(): void {
    const { cols, rows, cells } = this.grid;
    const total = cols * rows;
    const catchment = this.exitCatchmentGrid;
    const baseAt = this.baseExitClusterAt;
    catchment.fill(0);
    baseAt.fill(0);
    this.exitClusterCells.clear();

    const queue = this.bfsQueue;
    let tail = 0;
    let clusterId = 0;

    // 1. Connected-component label ALL EXIT cells deterministically
    for (let z = 0; z < rows; z++) {
      for (let x = 0; x < cols; x++) {
        const startIdx = z * cols + x;
        if (cells[startIdx] !== CellType.EXIT || baseAt[startIdx] !== 0) continue;
        clusterId = Math.min(255, clusterId + 1);
        const clusterList: Array<[number, number]> = [];
        let cHead = tail;
        baseAt[startIdx] = clusterId;
        queue[tail++] = startIdx;
        while (cHead < tail) {
          const cur = queue[cHead++];
          const cx = cur % cols;
          const cz = (cur / cols) | 0;
          clusterList.push([cx, cz]);
          if (cx > 0) {
            const n = cur - 1;
            if (cells[n] === CellType.EXIT && baseAt[n] === 0) {
              baseAt[n] = clusterId;
              queue[tail++] = n;
            }
          }
          if (cx + 1 < cols) {
            const n = cur + 1;
            if (cells[n] === CellType.EXIT && baseAt[n] === 0) {
              baseAt[n] = clusterId;
              queue[tail++] = n;
            }
          }
          if (cz > 0) {
            const n = cur - cols;
            if (cells[n] === CellType.EXIT && baseAt[n] === 0) {
              baseAt[n] = clusterId;
              queue[tail++] = n;
            }
          }
          if (cz + 1 < rows) {
            const n = cur + cols;
            if (cells[n] === CellType.EXIT && baseAt[n] === 0) {
              baseAt[n] = clusterId;
              queue[tail++] = n;
            }
          }
        }
        this.exitClusterCells.set(clusterId, clusterList);
      }
    }

    // 2. Seed Voronoi catchment BFS only from unblocked EXIT cells
    let head = 0;
    tail = 0;
    for (let i = 0; i < total; i++) {
      if (cells[i] === CellType.EXIT && !(this.blockedExitMask?.[i])) {
        catchment[i] = baseAt[i];
        queue[tail++] = i;
      }
    }

    while (head < tail && head < total) {
      const cur = queue[head++];
      const id = catchment[cur];
      const cx = cur % cols;
      const cz = (cur / cols) | 0;
      if (cx > 0) {
        const n = cur - 1;
        if (catchment[n] === 0 && this.isPassableCell(n)) {
          catchment[n] = id;
          queue[tail++] = n;
        }
      }
      if (cx + 1 < cols) {
        const n = cur + 1;
        if (catchment[n] === 0 && this.isPassableCell(n)) {
          catchment[n] = id;
          queue[tail++] = n;
        }
      }
      if (cz > 0) {
        const n = cur - cols;
        if (catchment[n] === 0 && this.isPassableCell(n)) {
          catchment[n] = id;
          queue[tail++] = n;
        }
      }
      if (cz + 1 < rows) {
        const n = cur + cols;
        if (catchment[n] === 0 && this.isPassableCell(n)) {
          catchment[n] = id;
          queue[tail++] = n;
        }
      }
    }
  }

  /**
   * Seals the highest-throughput (or largest catchment) exit cluster with a temporary
   * barrier mask and rebuilds flow fields + Wall SDF so agents reroute to surviving exits.
   */
  public failPrimaryExit(): {
    exitId: number;
    cells: Array<[number, number]>;
    bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  } | null {
    const { cols, rows } = this.grid;
    const candidates: Array<{ id: number; cells: Array<[number, number]>; score: number }> = [];

    for (const [id, coords] of this.exitClusterCells.entries()) {
      const isAlreadyBlocked = coords.every(([x, z]) => this.blockedExitMask?.[z * cols + x] === 1);
      if (isAlreadyBlocked) continue;
      let catchmentArea = 0;
      for (let i = 0; i < this.exitCatchmentGrid.length; i++) {
        if (this.exitCatchmentGrid[i] === id) catchmentArea++;
      }
      const deps = this.exitClusterDepartures[id];
      const score = deps * 1000 + catchmentArea;
      candidates.push({ id, cells: coords, score });
    }

    if (candidates.length <= 1) {
      // Cannot seal the sole surviving exit without trapping the entire crowd
      return null;
    }

    candidates.sort((a, b) => b.score - a.score);
    const chosen = candidates[0];

    if (!this.blockedExitMask || this.blockedExitMask.length !== cols * rows) {
      this.blockedExitMask = new Uint8Array(cols * rows);
    }

    let minX = cols;
    let maxX = -1;
    let minZ = rows;
    let maxZ = -1;
    for (const [x, z] of chosen.cells) {
      this.blockedExitMask[z * cols + x] = 1;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (z < minZ) minZ = z;
      if (z > maxZ) maxZ = z;
    }

    this.failedExitInfo = {
      exitId: chosen.id,
      cells: chosen.cells,
      bounds: { minX, maxX, minZ, maxZ },
    };

    this.rebuildGridCaches(this.activeTier >= 2);
    this.reassignAllBranches();
    this.rerouteAroundHazards();
    return this.failedExitInfo;
  }

  public restoreFailedExits(): void {
    this.blockedExitMask = null;
    this.failedExitInfo = null;
    this.rebuildGridCaches(this.activeTier >= 2);
    this.reassignAllBranches();
    this.rerouteAroundHazards();
  }

  public setDynamicHazard(enabled: boolean, startPos?: { x: number; z: number }): void {
    this.dynamicHazardActive = enabled;
    if (enabled) {
      const { cols, rows, cells } = this.grid;
      let startX = startPos ? Math.max(3, Math.min(cols - 4, Math.floor(startPos.x))) : Math.floor(cols * 0.48);
      let startZ = startPos ? Math.max(3, Math.min(rows - 4, Math.floor(startPos.z))) : Math.floor(rows * 0.5);
      outer: for (let r = 0; r < 18; r++) {
        for (let dz = -r; dz <= r; dz++) {
          for (let dx = -r; dx <= r; dx++) {
            const cx = Math.max(3, Math.min(cols - 4, startX + dx));
            const cz = Math.max(3, Math.min(rows - 4, startZ + dz));
            if (isWalkableCell(cells[cz * cols + cx]) && cells[cz * cols + cx] === CellType.FLOOR) {
              startX = cx;
              startZ = cz;
              break outer;
            }
          }
        }
      }
      this.dynamicHazardPos = { x: startX + 0.5, z: startZ + 0.5 };
      this.dynHazardHeading = Math.random() * Math.PI * 2;
      this.dynHazardSpeed = 2.1 + Math.random() * 1.1;
      this.dynHazardTurnRate = (Math.random() - 0.5) * 1.6;
      this.dynHazardDecisionTimer = 0.6;
      this.dynHazardVel = {
        vx: Math.sin(this.dynHazardHeading) * this.dynHazardSpeed,
        vz: Math.cos(this.dynHazardHeading) * this.dynHazardSpeed,
      };
      this.dynRecomputeTimer = 0;
    } else {
      this.dynamicHazardPos = null;
    }
    this.rebuildGridCaches(this.activeTier >= 2);
    this.rerouteAroundHazards();
  }

  public clearAllHazards(): number {
    let cleared = 0;
    const { cells } = this.grid;
    for (let i = 0; i < cells.length; i++) {
      if (cells[i] === CellType.HAZARD) {
        cells[i] = CellType.FLOOR;
        cleared++;
      }
    }
    if (this.dynamicHazardActive) {
      this.dynamicHazardActive = false;
      this.dynamicHazardPos = null;
      cleared++;
    }
    this.rebuildGridCaches(this.activeTier >= 2);
    return cleared;
  }

  public resetAgents(): void {
    this.buffer.activeCount = 0;
    this.selectedAgentIdx = null;
    this.onSelectedAgentRemoved?.(null);
    this.densityGrid.fill(0);
    this.cumulativeCrushGrid.fill(0);
    this.speedGrid.fill(0);
    this.exitClusterDepartures.fill(0);
    this.stuckTime.fill(0);
    this.freezeTimer.fill(0);
    this.counterGroup.fill(0);
    this.neuralGroupIds.fill(0);
    this.neuralStepTimer = 0;
    this.neuralSfm.resetResiduals();
    this.breakingPointPeople = null;
    this.transitHead = 0;
    this.transitCount = 0;
    this.exitRingHead = 0;
    this.exitRingCount = 0;
    this.spawnAccum = 0;
    this.burstQueueVisual = 0;
    this.stepAccumulator = 0;
    this.simTime = 0;
    this.exitedCount = 0;
    this.dynFlowTimer = 0;
    this.partnerIdx.fill(-1);
    this.jitterAccumRadPerSec = 0;
    this.jitterSampleCount = 0;
    this.lastJitterIndex = 0;
    this.lastCounterflowOrder = 0;
    this.rngState = 0x9e3779b9;

    if (this.simulationMode === 'ZONE_EXIT_ONLY') {
      this.populateAreaCrowd(this.targetPeople, this.crowdZone, this.crowdMask);
      return;
    }

    this.initialZoneCrowd = 0;
    const scale = this.getDensityScale();
    const initialCount = Math.min(
      this.spawnCells.length,
      Math.max(12, Math.round(Math.min(this.crowdRange[0], 140) / scale))
    );
    for (let i = 0; i < initialCount; i++) {
      this.spawnAgentAtEntrance(false);
    }
  }

  /**
   * Populates a pre-existing standing crowd strictly inside painted crowdMask cells,
   * the chosen rectangular area zone, or all reachable interior floor cells (never EXTERIOR_VOID),
   * and sets simulationMode = 'ZONE_EXIT_ONLY' so ZERO new inflow occurs while everyone evacuates.
   */
  public populateAreaCrowd(
    totalPeople: number,
    zone: CrowdZoneRect | null = this.crowdZone,
    mask: Uint8Array | null = this.crowdMask
  ): number {
    this.simulationMode = 'ZONE_EXIT_ONLY';
    this.crowdZone = zone;
    this.crowdMask = mask;
    this.targetPeople = Math.max(10, Math.round(totalPeople));
    this.buffer.activeCount = 0;
    this.selectedAgentIdx = null;
    this.onSelectedAgentRemoved?.(null);
    this.densityGrid.fill(0);
    this.cumulativeCrushGrid.fill(0);
    this.speedGrid.fill(0);
    this.exitClusterDepartures.fill(0);
    this.stuckTime.fill(0);
    this.freezeTimer.fill(0);
    this.counterGroup.fill(0);
    this.neuralGroupIds.fill(0);
    this.neuralStepTimer = 0;
    this.neuralSfm.resetResiduals();
    this.breakingPointPeople = null;
    this.transitHead = 0;
    this.transitCount = 0;
    this.exitRingHead = 0;
    this.exitRingCount = 0;
    this.spawnAccum = 0;
    this.burstQueueVisual = 0;
    this.stepAccumulator = 0;
    this.simTime = 0;
    this.exitedCount = 0;
    this.dynFlowTimer = 0;
    this.partnerIdx.fill(-1);
    this.jitterAccumRadPerSec = 0;
    this.jitterSampleCount = 0;
    this.lastJitterIndex = 0;
    this.lastCounterflowOrder = 0;
    this.rngState = 0x9e3779b9;

    const { cols, rows, cells, exteriorMask, isCounterflow } = this.grid;
    const validCells: number[] = [];

    if (mask && mask.length === cols * rows) {
      for (let z = 1; z < rows - 1; z++) {
        for (let x = 1; x < cols - 1; x++) {
          const idx = z * cols + x;
          if (exteriorMask && exteriorMask[idx] === 1) continue;
          const c = cells[idx];
          if (mask[idx] === 1 && (c === CellType.FLOOR || c === CellType.SPAWN) && this.flowFields.dist[0][idx] < 1e8) {
            validCells.push(idx);
          }
        }
      }
    }

    if (validCells.length === 0) {
      const minX = zone ? Math.max(1, Math.min(cols - 2, Math.min(zone.x0, zone.x1))) : 1;
      const maxX = zone ? Math.max(1, Math.min(cols - 2, Math.max(zone.x0, zone.x1))) : cols - 2;
      const minZ = zone ? Math.max(1, Math.min(rows - 2, Math.min(zone.z0, zone.z1))) : 1;
      const maxZ = zone ? Math.max(1, Math.min(rows - 2, Math.max(zone.z0, zone.z1))) : rows - 2;

      for (let z = minZ; z <= maxZ; z++) {
        for (let x = minX; x <= maxX; x++) {
          const idx = z * cols + x;
          if (exteriorMask && exteriorMask[idx] === 1) continue;
          const c = cells[idx];
          if ((c === CellType.FLOOR || c === CellType.SPAWN) && this.flowFields.dist[0][idx] < 1e8) {
            validCells.push(idx);
          }
        }
      }
    }

    // Fallback to any reachable interior floor cell across venue if drawn zone had zero reachable floor cells
    if (validCells.length === 0) {
      for (let z = 1; z < rows - 1; z++) {
        for (let x = 1; x < cols - 1; x++) {
          const idx = z * cols + x;
          if (exteriorMask && exteriorMask[idx] === 1) continue;
          if ((cells[idx] === CellType.FLOOR || cells[idx] === CellType.SPAWN) && this.flowFields.dist[0][idx] < 1e8) {
            validCells.push(idx);
          }
        }
      }
    }

    if (validCells.length === 0) {
      this.initialZoneCrowd = 0;
      return 0;
    }

    const scale = this.getDensityScale();
    const visualCount = Math.min(MAX_VISUAL_AGENTS, Math.max(1, Math.round(this.targetPeople / scale)));
    const midX = cols >> 1;
    const cellMeters = this.grid.widthMeters / Math.max(1, cols);
    this.partnerIdx.fill(-1);
    this.dynFlowTimer = 0;
    this.jitterAccumRadPerSec = 0;
    this.jitterSampleCount = 0;
    this.lastJitterIndex = 0;
    this.rngState = 0x9e3779b9;

    for (let k = 0; k < visualCount; k++) {
      this.sampleAgentTraits(k);
      const cellIdx = validCells[(k * 7919) % validCells.length];
      const cx = cellIdx % cols;
      const cz = (cellIdx / cols) | 0;
      const jitterX = (((k * 37) % 100) / 100 - 0.5) * 0.65;
      const jitterZ = (((k * 53) % 100) / 100 - 0.5) * 0.65;
      let px = cx + 0.5 + jitterX;
      let pz = cz + 0.5 + jitterZ;
      const grp = isCounterflow && cx >= midX ? 1 : 0;

      // ~28% of agents form 2-person social pairs seated side-by-side at 0.8-1.2 m
      if (
        k > 0 &&
        this.partnerIdx[k - 1] === -1 &&
        this.counterGroup[k - 1] === grp &&
        this.nextRand() < 0.40
      ) {
        const partnerCellX = this.buffer.x[k - 1];
        const partnerCellZ = this.buffer.z[k - 1];
        const sideOffsetCells = 0.92 / Math.max(0.25, cellMeters);
        const fDirX = this.flowFields.dirX[0][cellIdx];
        const fDirZ = this.flowFields.dirZ[0][cellIdx];
        const rx = -fDirZ;
        const rz = fDirX;
        const candX = partnerCellX + rx * sideOffsetCells;
        const candZ = partnerCellZ + rz * sideOffsetCells;
        const ccx = Math.max(1, Math.min(cols - 2, candX | 0));
        const ccz = Math.max(1, Math.min(rows - 2, candZ | 0));
        if (isWalkableCell(this.grid.cells[ccz * cols + ccx])) {
          px = candX;
          pz = candZ;
        }
        this.partnerIdx[k] = k - 1;
        this.partnerIdx[k - 1] = k;
        this.pairSideSign[k - 1] = -1;
        this.pairSideSign[k] = 1;
      }

      this.buffer.x[k] = px;
      this.buffer.z[k] = pz;
      this.buffer.vx[k] = 0;
      this.buffer.vz[k] = 0;
      this.buffer.stress[k] = 0;
      this.buffer.phase[k] = this.nextRand() * Math.PI * 2;
      this.buffer.branch[k] = this.assignBranchForAgent(k);
      this.counterGroup[k] = grp;
      this.neuralGroupIds[k] = grp;
      this.agentHeadingRad[k] = Math.atan2(
        this.flowFields.dirX[0][cellIdx] || 0,
        this.flowFields.dirZ[0][cellIdx] || 1
      );
      this.prevSteerAngleRad[k] = this.agentHeadingRad[k];
      this.age[k] = 0;
      this.stuckTime[k] = 0;
      this.freezeTimer[k] = 0;
    }
    this.buffer.activeCount = visualCount;
    this.initialZoneCrowd = visualCount * scale;
    return this.initialZoneCrowd;
  }

  public triggerSurge(extraPeople: number): void {
    const scale = this.getDensityScale();
    this.burstQueueVisual += Math.ceil(extraPeople / scale);
  }

  public getDensityScale(): number {
    const effectiveMax =
      this.simulationMode === 'ZONE_EXIT_ONLY'
        ? this.targetPeople
        : Math.max(this.targetPeople, this.crowdRange[1], this.incomingRatePerMin * 0.75);
    return effectiveMax > MAX_VISUAL_AGENTS
      ? Math.ceil(effectiveMax / MAX_VISUAL_AGENTS)
      : 1;
  }

  private isWithinMarshalBeaconRange(px: number, pz: number, rangeMeters = 3.5): boolean {
    if (this.marshalBeacons.length === 0) return false;
    const rangeCells = rangeMeters / Math.max(0.25, this.grid.widthMeters / Math.max(1, this.grid.cols));
    const rSq = rangeCells * rangeCells;
    for (let m = 0; m < this.marshalBeacons.length; m++) {
      const dx = px - this.marshalBeacons[m].x;
      const dz = pz - this.marshalBeacons[m].z;
      if (dx * dx + dz * dz <= rSq) return true;
    }
    return false;
  }

  public assignBranchForAgent(agentIdx: number): number {
    if (this.activeTier < 2 || this.interventionMode === 'NONE') return 0;
    const { cols, rows } = this.grid;
    const px = this.buffer.x[agentIdx];
    const pz = this.buffer.z[agentIdx];

    // In BEACON_FALLBACK mode without active reroute cost zone, bypass steering applies within 5.5 m of a beacon;
    // when an active REROUTE cost zone is deployed, allow upstream agents to peel into side corridors smoothly.
    if (
      this.interventionMode === 'BEACON_FALLBACK' &&
      this.rerouteCostMultiplier <= 1.0 &&
      !this.isWithinMarshalBeaconRange(px, pz, 5.5)
    ) {
      return 0;
    }

    const cx = Math.max(0, Math.min(cols - 1, px | 0));
    const cz = Math.max(0, Math.min(rows - 1, pz | 0));
    const idx = cz * cols + cx;

    const d0 = this.flowFields.dist[0][idx];
    const d1 = this.flowFields.dist[1][idx];
    const d2 = this.flowFields.dist[2][idx];
    const b0x = this.flowFields.dirX[0][idx];
    const b0z = this.flowFields.dirZ[0][idx];
    const dot1 = this.flowFields.dirX[1][idx] * b0x + this.flowFields.dirZ[1][idx] * b0z;
    const dot2 = this.flowFields.dirX[2][idx] * b0x + this.flowFields.dirZ[2][idx] * b0z;
    const valid1 = d1 < 1e8 && d1 <= d0 * 1.45 + 12 && dot1 >= -0.45;
    const valid2 = d2 < 1e8 && d2 <= d0 * 1.45 + 12 && dot2 >= -0.45;

    const splitCap =
      this.interventionMode === 'BEACON_FALLBACK'
        ? Math.min(0.50, Math.max(0.35, this.bypassSplitRatio))
        : this.bypassSplitRatio;

    const r = ((agentIdx * 73 + Math.floor(this.simTime * 11)) % 100) / 100;
    if (r < splitCap * 0.5 && valid1) return 1;
    if (r < splitCap && valid2) return 2;
    if (r < splitCap && valid1) return 1;
    return 0;
  }

  public reassignAllBranches(): void {
    const { cols, rows } = this.grid;
    const count = this.buffer.activeCount;
    for (let i = 0; i < count; i++) {
      this.buffer.branch[i] = this.activeTier < 2 ? 0 : this.assignBranchForAgent(i);
      if (this.activeTier >= 2) {
        const cx = Math.max(0, Math.min(cols - 1, this.buffer.x[i] | 0));
        const cz = Math.max(0, Math.min(rows - 1, this.buffer.z[i] | 0));
        const idx = cz * cols + cx;
        if (this.densityGrid[idx] > 3.5) {
          const activeFields =
            this.grid.isCounterflow && this.counterGroup[i] === 1 && this.counterFlowFields
              ? this.counterFlowFields
              : this.flowFields;
          const b = this.buffer.branch[i] <= 2 ? this.buffer.branch[i] : 0;
          const bvx = activeFields.dirX[b][idx];
          const bvz = activeFields.dirZ[b][idx];
          this.buffer.vx[i] = this.buffer.vx[i] * 0.4 + bvx * 1.6;
          this.buffer.vz[i] = this.buffer.vz[i] * 0.4 + bvz * 1.6;
        }
      }
    }
  }

  public rerouteAroundHazards(): void {
    if (this.hazardPositions.length === 0) return;
    const count = this.buffer.activeCount;
    const { cols, rows } = this.grid;
    for (let i = 0; i < count; i++) {
      const px = this.buffer.x[i];
      const pz = this.buffer.z[i];
      for (const h of this.hazardPositions) {
        const dist = Math.hypot(px - h.x, pz - h.z);
        if (dist < 10) {
          if (this.activeTier >= 2) {
            this.buffer.branch[i] = pz <= h.z ? 1 : 2;
          }
          const dx = px - h.x;
          const dz = pz - h.z;
          const len = Math.hypot(dx, dz) || 1;
          this.buffer.vx[i] += (dx / len) * 0.9;
          this.buffer.vz[i] += (dz / len) * 0.9;
        }
      }
      const cx = Math.max(0, Math.min(cols - 1, px | 0));
      const cz = Math.max(0, Math.min(rows - 1, pz | 0));
      if (this.flowFields.dist[this.buffer.branch[i]][cz * cols + cx] >= 1e8) {
        this.buffer.branch[i] = 0;
      }
    }
  }

  private spawnAgentAtEntrance(ignoreDensityGuard = false): boolean {
    if (this.buffer.activeCount >= MAX_VISUAL_AGENTS || this.spawnCells.length === 0) {
      return false;
    }

    let bestCell = this.spawnCells[this.spawnCursor % this.spawnCells.length];
    let bestScore = this.densityGrid[bestCell] + this.cellCounts[bestCell] * 1.5;
    const probeLimit = Math.min(this.spawnCells.length, 20);
    for (let k = 1; k < probeLimit; k++) {
      const candidate = this.spawnCells[(this.spawnCursor + k) % this.spawnCells.length];
      const score = this.densityGrid[candidate] + this.cellCounts[candidate] * 1.5;
      if (score < bestScore) {
        bestScore = score;
        bestCell = candidate;
      }
    }
    this.spawnCursor++;

    const spawnDensityLimit = this.activeTier >= 2 ? 2.1 : 3.2;
    if (!ignoreDensityGuard && (this.densityGrid[bestCell] >= spawnDensityLimit || this.cellCounts[bestCell] >= 3)) {
      return false;
    }

    const idx = this.buffer.activeCount;
    this.sampleAgentTraits(idx);
    const cols = this.grid.cols;
    const cellX = bestCell % cols;
    const cellZ = (bestCell / cols) | 0;
    let sx = cellX + 0.25 + this.nextRand() * 0.5;
    let sz = cellZ + 0.25 + this.nextRand() * 0.5;
    const isEastSpawn = Boolean(this.grid.isCounterflow && cellX >= (cols >> 1));
    const grp = isEastSpawn ? 1 : 0;

    // 25-30% of spawned pedestrians belong to 2-person social pairs
    if (
      idx > 0 &&
      this.partnerIdx[idx - 1] === -1 &&
      this.counterGroup[idx - 1] === grp &&
      this.nextRand() < 0.40
    ) {
      const cellMeters = this.grid.widthMeters / Math.max(1, cols);
      const sepCells = 0.92 / Math.max(0.25, cellMeters);
      const pDistSq =
        (this.buffer.x[idx - 1] - sx) * (this.buffer.x[idx - 1] - sx) +
        (this.buffer.z[idx - 1] - sz) * (this.buffer.z[idx - 1] - sz);
      if (pDistSq < 16.0) {
        const fx0 = this.flowFields.dirX[0][bestCell];
        const fz0 = this.flowFields.dirZ[0][bestCell];
        const candX = this.buffer.x[idx - 1] - fz0 * sepCells;
        const candZ = this.buffer.z[idx - 1] + fx0 * sepCells;
        const ccx = Math.max(1, Math.min(cols - 2, candX | 0));
        const ccz = Math.max(1, Math.min(this.grid.rows - 2, candZ | 0));
        if (isWalkableCell(this.grid.cells[ccz * cols + ccx])) {
          sx = candX;
          sz = candZ;
        }
        this.partnerIdx[idx] = idx - 1;
        this.partnerIdx[idx - 1] = idx;
        this.pairSideSign[idx - 1] = -1;
        this.pairSideSign[idx] = 1;
      }
    }

    this.buffer.x[idx] = sx;
    this.buffer.z[idx] = sz;
    this.buffer.vx[idx] = isEastSpawn ? -0.2 : 0.2;
    this.buffer.vz[idx] = 0;
    this.buffer.stress[idx] = 0;
    this.buffer.phase[idx] = this.nextRand() * Math.PI * 2;
    this.buffer.branch[idx] = this.assignBranchForAgent(idx);
    this.counterGroup[idx] = grp;
    this.neuralGroupIds[idx] = grp;
    const initAng = Math.atan2(
      this.flowFields.dirX[0][bestCell] || (isEastSpawn ? -1 : 1),
      this.flowFields.dirZ[0][bestCell] || 0
    );
    this.agentHeadingRad[idx] = initAng;
    this.prevSteerAngleRad[idx] = initAng;
    this.age[idx] = 0;
    this.stuckTime[idx] = 0;
    this.freezeTimer[idx] = 0;
    this.cellCounts[bestCell]++;

    this.buffer.activeCount++;
    return true;
  }

  private removeAgent(idx: number): void {
    const last = this.buffer.activeCount - 1;
    // Maintain bidirectional partnerIdx integrity on swap-remove
    const oldPartner = this.partnerIdx[idx];
    if (oldPartner >= 0 && oldPartner < this.buffer.activeCount && oldPartner !== idx) {
      this.partnerIdx[oldPartner] = -1;
    }
    if (idx !== last) {
      const pLast = this.partnerIdx[last];
      this.buffer.x[idx] = this.buffer.x[last];
      this.buffer.z[idx] = this.buffer.z[last];
      this.buffer.vx[idx] = this.buffer.vx[last];
      this.buffer.vz[idx] = this.buffer.vz[last];
      this.buffer.stress[idx] = this.buffer.stress[last];
      this.buffer.phase[idx] = this.buffer.phase[last];
      this.buffer.branch[idx] = this.buffer.branch[last];
      this.counterGroup[idx] = this.counterGroup[last];
      this.neuralGroupIds[idx] = this.neuralGroupIds[last];
      this.neuralGoalX[idx] = this.neuralGoalX[last];
      this.neuralGoalZ[idx] = this.neuralGoalZ[last];
      this.neuralVPrefMps[idx] = this.neuralVPrefMps[last];
      this.prefSpeed[idx] = this.prefSpeed[last];
      this.agentV0Mps[idx] = this.agentV0Mps[last];
      this.agentRadiusM[idx] = this.agentRadiusM[last];
      this.agentImpatience[idx] = this.agentImpatience[last];
      this.pairSideSign[idx] = this.pairSideSign[last];
      this.agentHeadingRad[idx] = this.agentHeadingRad[last];
      this.prevSteerAngleRad[idx] = this.prevSteerAngleRad[last];
      this.age[idx] = this.age[last];
      this.stuckTime[idx] = this.stuckTime[last];
      this.freezeTimer[idx] = this.freezeTimer[last];

      if (pLast === last || pLast === idx) {
        this.partnerIdx[idx] = -1;
      } else {
        this.partnerIdx[idx] = pLast;
        if (pLast >= 0 && pLast < last) {
          this.partnerIdx[pLast] = idx;
        }
      }
    }
    this.partnerIdx[last] = -1;
    this.neuralSfm.swapRemoveResidual(idx, last);
    if (this.selectedAgentIdx !== null) {
      if (this.selectedAgentIdx === idx) {
        this.selectedAgentIdx = null;
        this.onSelectedAgentRemoved?.(null);
      } else if (this.selectedAgentIdx === last) {
        this.selectedAgentIdx = idx;
        this.onSelectedAgentRemoved?.(idx);
      }
    }
    this.buffer.activeCount--;
  }

  private rescueStuckAgent(i: number): void {
    const { cols, rows, cells } = this.grid;
    const cx = Math.max(1, Math.min(cols - 2, this.buffer.x[i] | 0));
    const cz = Math.max(1, Math.min(rows - 2, this.buffer.z[i] | 0));
    let bestX = cx;
    let bestZ = cz;
    let bestDist = 1e9;

    for (let dz = -2; dz <= 2; dz++) {
      const nz = cz + dz;
      if (nz <= 0 || nz >= rows - 1) continue;
      for (let dx = -2; dx <= 2; dx++) {
        const nx = cx + dx;
        if (nx <= 0 || nx >= cols - 1) continue;
        const idx = nz * cols + nx;
        if (isWalkableCell(cells[idx]) && this.flowFields.dist[0][idx] < bestDist) {
          bestDist = this.flowFields.dist[0][idx];
          bestX = nx;
          bestZ = nz;
        }
      }
    }

    this.buffer.x[i] = bestX + 0.5;
    this.buffer.z[i] = bestZ + 0.5;
    this.stuckTime[i] = 0;
    // Pick clear branch
    this.buffer.branch[i] = this.activeTier >= 2 ? ((this.buffer.branch[i] + 1) % 3) : 0;
  }

  private updateDynamicHazard(dt: number): void {
    if (!this.dynamicHazardActive || !this.dynamicHazardPos) return;
    const { cols, rows, cells } = this.grid;

    // Randomized wander decision every 0.45..1.15s
    this.dynHazardDecisionTimer -= dt;
    if (this.dynHazardDecisionTimer <= 0) {
      this.dynHazardDecisionTimer = 0.45 + Math.random() * 0.7;
      this.dynHazardTurnRate = (Math.random() - 0.5) * 3.2;
      this.dynHazardSpeed = 1.8 + Math.random() * 1.6;
    }

    this.dynHazardHeading += this.dynHazardTurnRate * dt;

    let vx = Math.sin(this.dynHazardHeading) * this.dynHazardSpeed;
    let vz = Math.cos(this.dynHazardHeading) * this.dynHazardSpeed;

    // Look ahead 1.4 cells so the moving vehicle steers randomly into open corridors
    const lookX = this.dynamicHazardPos.x + Math.sin(this.dynHazardHeading) * 1.4;
    const lookZ = this.dynamicHazardPos.z + Math.cos(this.dynHazardHeading) * 1.4;
    const lgx = Math.max(1, Math.min(cols - 2, lookX | 0));
    const lgz = Math.max(1, Math.min(rows - 2, lookZ | 0));

    if (
      !isWalkableCell(cells[lgz * cols + lgx]) ||
      lookX < 3.5 ||
      lookX > cols - 3.5 ||
      lookZ < 2.5 ||
      lookZ > rows - 2.5
    ) {
      // Pick a random open walkable direction from 8 angles
      const baseAngle = this.dynHazardHeading + Math.PI * (0.65 + Math.random() * 0.7);
      for (let k = 0; k < 8; k++) {
        const candAngle = baseAngle + k * (Math.PI / 4);
        const cx = (this.dynamicHazardPos.x + Math.sin(candAngle) * 1.6) | 0;
        const cz = (this.dynamicHazardPos.z + Math.cos(candAngle) * 1.6) | 0;
        if (
          cx > 2 &&
          cx < cols - 3 &&
          cz > 2 &&
          cz < rows - 3 &&
          isWalkableCell(cells[cz * cols + cx])
        ) {
          this.dynHazardHeading = candAngle;
          break;
        }
      }
      vx = Math.sin(this.dynHazardHeading) * this.dynHazardSpeed;
      vz = Math.cos(this.dynHazardHeading) * this.dynHazardSpeed;
    }

    const nx = this.dynamicHazardPos.x + vx * dt;
    const nz = this.dynamicHazardPos.z + vz * dt;
    const ngx = Math.max(1, Math.min(cols - 2, nx | 0));
    const ngz = Math.max(1, Math.min(rows - 2, nz | 0));

    if (isWalkableCell(cells[ngz * cols + ngx])) {
      this.dynamicHazardPos = { x: nx, z: nz };
    }
    this.dynHazardVel = { vx, vz };

    // Refresh hazard list & flow field every 0.65s so crowds continuously steer around roaming obstacle
    this.dynRecomputeTimer += dt;
    if (this.dynRecomputeTimer >= 0.65) {
      this.dynRecomputeTimer = 0;
      this.rebuildGridCaches(this.activeTier >= 2);
    }
  }

  public stepSingleFrame(): void {
    this.stepFixed(FIXED_DT);
  }

  public step(rawDt: number): void {
    const clamped = Math.min(0.08, Math.max(0.0, rawDt));
    this.stepAccumulator += clamped * this.timeScale;
    let subSteps = 0;
    const maxSubSteps = this.timeScale >= 2 ? 6 : 3;
    while (this.stepAccumulator >= FIXED_DT && subSteps < maxSubSteps) {
      this.stepFixed(FIXED_DT);
      this.stepAccumulator -= FIXED_DT;
      subSteps++;
    }
    if (subSteps === maxSubSteps) {
      this.stepAccumulator = 0;
    }
  }

  private stepFixed(dt: number): void {
    this.simTime += dt;

    this.updateDynamicHazard(dt);

    // Recompute congestion-weighted Dijkstra flow fields cost(x,y) = 1 + alpha * max(0, rho - 1.5)^2 every 0.5 s (zero-GC)
    this.dynFlowTimer += dt;
    if (this.dynFlowTimer >= 0.5) {
      this.dynFlowTimer = 0;
      this.updateDynamicFlowFields();
    }

    const { cols, rows, widthMeters, cells, isCounterflow } = this.grid;
    const cellMeters = widthMeters / cols;
    const cellAreaM2 = cellMeters * cellMeters;
    const gridFreeSpeed = AGENT_FREE_SPEED_MPS / cellMeters;
    const densityScale = this.getDensityScale();
    const isPanic = this.behaviorMode === 'PANIC';
    const panicSpeedMult = isPanic ? 1.45 : 1.0;
    const panicPushMult = isPanic ? 1.65 : 1.0;

    // 1. Rate-based inflow (disabled in ZONE_EXIT_ONLY mode so ONLY area evacuation runs)
    if (this.simulationMode === 'INFLOW') {
      let ratePerSecVisual = (this.incomingRatePerMin / 60) / densityScale;
      if (this.activeTier >= 2) {
        const maxVisualPerSec =
          this.activeTier === 3
            ? Math.min(8.5, Math.max(3.5, this.exitCellsCount * 0.16))
            : Math.min(13.0, Math.max(5.0, this.exitCellsCount * 0.28));
        ratePerSecVisual = Math.min(ratePerSecVisual, maxVisualPerSec / densityScale);
        // Active turnstile metering gate-hold while upstream bottleneck drains below safe 3.2 ppl/m² threshold
        if (this.activeTier === 3 && this.lastMaxDensity > 3.2) {
          ratePerSecVisual = 0;
        }
      }

      if (this.arrivalMode === 'BURST') {
        this.burstCooldown -= dt;
        if (this.burstCooldown <= 0) {
          this.burstCooldown = 3.0;
          this.burstQueueVisual += Math.ceil(ratePerSecVisual * 2.6);
        }
        this.spawnAccum += ratePerSecVisual * 0.25 * dt;
      } else {
        this.spawnAccum += ratePerSecVisual * dt;
      }

      if (this.burstQueueVisual > 0) {
        const releaseRate = this.activeTier >= 3 ? 6 : 55;
        const burstRelease = Math.min(this.burstQueueVisual, Math.ceil(releaseRate * dt));
        if (this.activeTier < 3) {
          this.spawnAccum += burstRelease;
        }
        this.burstQueueVisual -= burstRelease;
      }

      const maxCapVisual = Math.min(
        MAX_VISUAL_AGENTS,
        Math.ceil(Math.max(this.crowdRange[1], 1500) / densityScale)
      );
      const toSpawn = Math.min(
        Math.floor(this.spawnAccum),
        Math.max(0, maxCapVisual - this.buffer.activeCount)
      );
      if (toSpawn > 0) {
        let spawned = 0;
        for (let s = 0; s < toSpawn; s++) {
          if (this.spawnAgentAtEntrance()) spawned++;
        }
        this.spawnAccum = Math.max(0, this.spawnAccum - spawned);
      }
    }

    // 2. Spatial Hash Grid
    this.cellHead.fill(-1);
    this.cellCounts.fill(0);
    this.cellSpeedAccum.fill(0);

    const count = this.buffer.activeCount;
    for (let i = 0; i < count; i++) {
      const cx = Math.max(0, Math.min(cols - 1, this.buffer.x[i] | 0));
      const cz = Math.max(0, Math.min(rows - 1, this.buffer.z[i] | 0));
      const cIdx = cz * cols + cx;
      this.agentNext[i] = this.cellHead[cIdx];
      this.cellHead[cIdx] = i;
      this.cellCounts[cIdx]++;
      this.cellSpeedAccum[cIdx] += Math.hypot(this.buffer.vx[i], this.buffer.vz[i]);
    }

    // 3. Density & Speed Grids
    let frameMaxDensity = 0;
    for (let z = 0; z < rows; z++) {
      for (let x = 0; x < cols; x++) {
        const idx = z * cols + x;
        if (!isWalkableCell(cells[idx])) {
          this.densityGrid[idx] = 0;
          this.speedGrid[idx] = 0;
          continue;
        }
        let weightedAgents = 0;
        let weightSum = 0;
        for (let dz = -1; dz <= 1; dz++) {
          const nz = z + dz;
          if (nz < 0 || nz >= rows) continue;
          for (let dx = -1; dx <= 1; dx++) {
            const nx = x + dx;
            if (nx < 0 || nx >= cols) continue;
            const nIdx = nz * cols + nx;
            if (!isWalkableCell(cells[nIdx])) continue;
            const w = dx === 0 && dz === 0 ? 1.0 : dx === 0 || dz === 0 ? 0.65 : 0.35;
            weightedAgents += this.cellCounts[nIdx] * w;
            weightSum += w;
          }
        }
        const effectiveArea = Math.max(cellAreaM2, weightSum * cellAreaM2);
        const cellD = (weightedAgents * densityScale) / effectiveArea;
        this.densityGrid[idx] = cellD;
        if (cellD >= 4.0) {
          this.cumulativeCrushGrid[idx] += dt;
        }
        if (cellD > frameMaxDensity) frameMaxDensity = cellD;
        const cnt = this.cellCounts[idx];
        this.speedGrid[idx] = cnt > 0 ? this.cellSpeedAccum[idx] / cnt : gridFreeSpeed;
      }
    }
    this.lastMaxDensity = frameMaxDensity;

    // 4. Social-Force + Smooth Wall-Sliding Steering (Hybrid Neural SFM + Analytical Safety Floors)
    const baseSep = this.activeTier >= 2 ? 0.78 : 0.66;
    const minSep = Math.min(1.05, baseSep * Math.sqrt(densityScale));
    const minSepSq = minSep * minSep;

    const neuralActive = this.neuralEnabled && this.neuralSfm.ready;
    const neuralResultCount = neuralActive ? this.neuralSfm.activeResultCount : 0;
    const neuralResiduals = this.neuralSfm.getLatestResiduals();

    for (let i = 0; i < count; i++) {
      const px = this.buffer.x[i];
      const pz = this.buffer.z[i];
      const cx = Math.max(0, Math.min(cols - 1, px | 0));
      const cz = Math.max(0, Math.min(rows - 1, pz | 0));
      const cIdx = cz * cols + cx;

      // Rescue if trapped on an obstacle cell
      if (!isWalkableCell(cells[cIdx])) {
        this.rescueStuckAgent(i);
        this.neuralGoalX[i] = 1;
        this.neuralGoalZ[i] = 0;
        continue;
      }

      const localDensity = this.densityGrid[cIdx];
      const activeFields =
        isCounterflow && this.counterGroup[i] === 1 && this.counterFlowFields
          ? this.counterFlowFields
          : this.flowFields;

      // Dynamic pressure relief: in BEACON_FALLBACK (no physical barriers), only apply bypass branching
      // within 3.5 m of a rendered MarshalBeacon (else congestion-weighted branch 0 drives smooth routing when rho > 2.0)
      const beaconControlled =
        this.interventionMode !== 'BEACON_FALLBACK' || this.isWithinMarshalBeaconRange(px, pz, 3.5);
      if (this.activeTier >= 2 && beaconControlled && localDensity > 2.0) {
        let bestB = this.buffer.branch[i];
        const b0x = activeFields.dirX[0][cIdx];
        const b0z = activeFields.dirZ[0][cIdx];
        if (bestB !== 0 && activeFields.dirX[bestB][cIdx] * b0x + activeFields.dirZ[bestB][cIdx] * b0z < -0.5) {
          bestB = 0;
        }
        const curVx = activeFields.dirX[bestB][cIdx];
        const curVz = activeFields.dirZ[bestB][cIdx];
        const curNear = this.densityGrid[Math.max(0, Math.min(rows - 1, Math.round(pz + curVz * 2.5))) * cols + Math.max(0, Math.min(cols - 1, Math.round(px + curVx * 2.5)))];
        const curFar = this.densityGrid[Math.max(0, Math.min(rows - 1, Math.round(pz + curVz * 7.5))) * cols + Math.max(0, Math.min(cols - 1, Math.round(px + curVx * 7.5)))];
        let bestAheadD = Math.max(localDensity, curNear, curFar);

        for (let b = 0; b <= 2; b++) {
          if (activeFields.dist[b][cIdx] >= 1e8) continue;
          const bvx = activeFields.dirX[b][cIdx];
          const bvz = activeFields.dirZ[b][cIdx];
          if (b !== 0 && bvx * b0x + bvz * b0z < -0.45) continue;
          const dNear = this.densityGrid[Math.max(0, Math.min(rows - 1, Math.round(pz + bvz * 2.5))) * cols + Math.max(0, Math.min(cols - 1, Math.round(px + bvx * 2.5)))];
          const dFar = this.densityGrid[Math.max(0, Math.min(rows - 1, Math.round(pz + bvz * 7.5))) * cols + Math.max(0, Math.min(cols - 1, Math.round(px + bvx * 7.5)))];
          const aheadD = Math.max(dNear, dFar);
          const switchMargin = 0.35 / Math.max(0.7, this.agentImpatience[i]);
          if (aheadD + switchMargin < bestAheadD) {
            bestAheadD = aheadD;
            bestB = b;
          }
        }
        this.buffer.branch[i] = bestB;
      } else if (this.activeTier < 2 || (!beaconControlled && this.buffer.branch[i] !== 0)) {
        this.buffer.branch[i] = 0;
      }

      const bIdx = this.buffer.branch[i] <= 2 ? this.buffer.branch[i] : 0;
      let flowVx = activeFields.dirX[bIdx][cIdx];
      let flowVz = activeFields.dirZ[bIdx][cIdx];
      if (flowVx === 0 && flowVz === 0 && bIdx !== 0) {
        flowVx = activeFields.dirX[0][cIdx];
        flowVz = activeFields.dirZ[0][cIdx];
      }

      // Localized Marshal Beacon directional guidance strictly within 3.5 m radius
      if (this.marshalBeacons.length > 0) {
        const beaconRangeCells = 3.5 / cellMeters;
        let nearestDist = beaconRangeCells;
        let steerX = 0;
        let steerZ = 0;
        for (let m = 0; m < this.marshalBeacons.length; m++) {
          const mb = this.marshalBeacons[m];
          const dxB = mb.x - px;
          const dzB = mb.z - pz;
          const dB = Math.hypot(dxB, dzB);
          if (dB < nearestDist) {
            nearestDist = dB;
            if (mb.dirAngleRad !== undefined) {
              steerX = Math.cos(mb.dirAngleRad);
              steerZ = Math.sin(mb.dirAngleRad);
            } else if (dB > 0.4) {
              steerX = dxB / dB;
              steerZ = dzB / dB;
            }
          }
        }
        if (steerX !== 0 || steerZ !== 0) {
          flowVx = flowVx * 0.65 + steerX * 0.35;
          flowVz = flowVz * 0.65 + steerZ * 0.35;
          const fLen = Math.hypot(flowVx, flowVz) || 1;
          flowVx /= fLen;
          flowVz /= fLen;
        }
      }

      // Panic Mode shock-freezing under severe crush (> 6.0 ppl/m²) — reproduces "faster-is-slower" arch locking
      if (isPanic && localDensity > 6.0) {
        if (this.freezeTimer[i] <= 0 && ((i + ((this.simTime * 10) | 0)) % 9 === 0)) {
          this.freezeTimer[i] = 0.65;
        }
      }
      if (this.freezeTimer[i] > 0) {
        this.freezeTimer[i] = Math.max(0, this.freezeTimer[i] - dt);
      }
      const isShockFrozen = isPanic && this.freezeTimer[i] > 0;

      const baseSpeedMps = this.agentV0Mps[i];
      const minFloorFactor = isPanic ? 0.14 : this.activeTier >= 2 ? 0.56 : 0.24;
      const congestionFactor =
        localDensity <= 2.5
          ? 1.0
          : Math.max(minFloorFactor, 1.0 - (localDensity - 2.5) / (this.activeTier >= 2 ? 7.0 : 5.2));

      // Stage SoA goal vector & empirical desired speed (m/s) for 10 Hz Neural SFM inference
      this.neuralGoalX[i] = flowVx;
      this.neuralGoalZ[i] = flowVz;
      const agentVPrefMps = Math.max(
        0.9,
        Math.min(2.2, baseSpeedMps * (isPanic ? 1.32 : this.activeTier >= 2 ? 1.08 : 1.0))
      );
      this.neuralVPrefMps[i] = agentVPrefMps;

      const useNeural = neuralActive && i < neuralResultCount && !isShockFrozen;
      const rIdx = i * 3;
      const wNeural = useNeural ? computeOodNeuralWeight(localDensity) : 0.0;
      const curVx = this.buffer.vx[i];
      const curVz = this.buffer.vz[i];
      // Empirical relaxation time tau in [0.25, 0.35] s (Section 2.2)
      const tauRelax = isPanic ? 0.25 : 0.29;
      const relaxGain = 1.0 / tauRelax;

      let fx: number;
      let fz: number;
      if (useNeural) {
        const vPrefCells = (agentVPrefMps * congestionFactor) / cellMeters;
        const desiredVx = flowVx * vPrefCells;
        const desiredVz = flowVz * vPrefCells;
        const resAx = Number.isFinite(neuralResiduals[rIdx]) ? neuralResiduals[rIdx] : 0;
        const resAz = Number.isFinite(neuralResiduals[rIdx + 1]) ? neuralResiduals[rIdx + 1] : 0;
        // OOD-blended Neural residual (tapers to 0.15 above 3.8 ppl/m^2)
        fx = (desiredVx - curVx) * relaxGain + (resAx * wNeural) / cellMeters;
        fz = (desiredVz - curVz) * relaxGain + (resAz * wNeural) / cellMeters;
      } else {
        const desiredSpeed = isShockFrozen
          ? 0.08
          : (baseSpeedMps / cellMeters) * panicSpeedMult * congestionFactor;
        const desiredVx = flowVx * desiredSpeed;
        const desiredVz = flowVz * desiredSpeed;
        fx = (desiredVx - curVx) * relaxGain;
        fz = (desiredVz - curVz) * relaxGain;
      }

      if (isPanic && localDensity > 4.5) {
        const jitterPhase = this.simTime * 18.0 + i * 2.13;
        fx += Math.sin(jitterPhase) * 2.4;
        fz += Math.cos(jitterPhase * 1.1) * 2.4;
      }

      // Asymmetric right-hand passing preference (+0.18 local right vector = (-flowVz, flowVx))
      const rightVecX = -flowVz;
      const rightVecZ = flowVx;

      // Neighbor repulsion + OOD damped contact friction + 2.5s TTC anticipatory lane avoidance
      let neighborPressure = 0;
      const oodMechanicalWeight = 1.0 - wNeural;
      const neuralContactScale = useNeural ? 0.45 + 0.55 * oodMechanicalWeight : 1.0;
      const oodMechanicalBoost = 1.0 + oodMechanicalWeight * 1.25;
      const ttcSearchHorizonSq = minSepSq * 14.0; // covers ~2.5s encounter reach cleanly
      const scanR = localDensity < 2.6 ? 2 : 1;
      const scaleSqrt = Math.sqrt(densityScale);
      const myPartner = this.partnerIdx[i];

      for (let dz = -scanR; dz <= scanR; dz++) {
        const nz = cz + dz;
        if (nz < 0 || nz >= rows) continue;
        for (let dx = -scanR; dx <= scanR; dx++) {
          const nx = cx + dx;
          if (nx < 0 || nx >= cols) continue;
          let other = this.cellHead[nz * cols + nx];
          while (other !== -1) {
            if (other !== i) {
              const rx = px - this.buffer.x[other];
              const rz = pz - this.buffer.z[other];
              const distSq = rx * rx + rz * rz;
              if (distSq < ttcSearchHorizonSq && distSq > 1e-6) {
                const dist = Math.sqrt(distSq);
                const ux = rx / dist;
                const uz = rz / dist;
                const ovx = this.buffer.vx[other];
                const ovz = this.buffer.vz[other];
                const relVx = curVx - ovx;
                const relVz = curVz - ovz;

                // Personal physical separation scaled by each individual's body radius
                const pairSepCells = ((this.agentRadiusM[i] + this.agentRadiusM[other]) / cellMeters) * scaleSqrt;
                const effSep = Math.max(minSep * 0.85, pairSepCells);

                // Anticipatory TTC check within 2.5s horizon (v_rel . p_rel < 0)
                const vpDot = relVx * rx + relVz * rz;
                if (vpDot < 0 && other !== myPartner) {
                  const vRelSq = relVx * relVx + relVz * relVz;
                  if (vRelSq > 1e-4) {
                    const ttc = -vpDot / vRelSq;
                    if (ttc > 0 && ttc <= 2.5) {
                      const missX = rx + relVx * ttc;
                      const missZ = rz + relVz * ttc;
                      const missDist = Math.hypot(missX, missZ);
                      const steerBand = effSep * 1.65;
                      if (missDist < steerBand) {
                        const urgencyTtc = (1.0 - ttc / 2.5) * (1.0 - missDist / steerBand);
                        const opposingDot = curVx * ovx + curVz * ovz;
                        const isHeadOn = opposingDot < -0.02 || (isCounterflow && this.counterGroup[i] !== this.counterGroup[other]);
                        if (isHeadOn) {
                          // Consistent right-hand passing preference (+0.18 lateral right bias)
                          // so opposing pedestrian streams self-organize into port-to-port lanes
                          const relRightOffset = rightVecX * (-rx) + rightVecZ * (-rz);
                          const latSign = relRightOffset <= 0.42 * effSep ? 1 : -1;
                          const latStrength = (latSign * 0.82 + 0.18) * urgencyTtc * (5.6 + (isPanic ? 1.5 : 0));
                          fx += rightVecX * latStrength + ux * urgencyTtc * 1.1;
                          fz += rightVecZ * latStrength + uz * urgencyTtc * 1.1;
                        } else {
                          // Anticipatory gentle lateral pass for faster commuter overtaking slower walker
                          const sideDot = -flowVz * missX + flowVx * missZ;
                          const latSign = sideDot >= 0 ? 1 : -1;
                          const passMag = urgencyTtc * 3.0;
                          fx += (-flowVz * latSign * 0.85 + ux * 0.45) * passMag;
                          fz += (flowVx * latSign * 0.85 + uz * 0.45) * passMag;
                        }
                      }
                    }
                  }
                }

                // Body-contact normal repulsion + OOD tangential sliding friction
                if (dist < effSep) {
                  const overlap = (effSep - dist) / effSep;
                  const reliefBoost = this.activeTier >= 2 && localDensity > 3.2 ? 2.1 : 1.0;
                  const push =
                    (overlap * 24.0 + overlap * overlap * 38.0) *
                    panicPushMult *
                    reliefBoost *
                    neuralContactScale *
                    oodMechanicalBoost;
                  fx += ux * push;
                  fz += uz * push;

                  // Damped relative velocity + tangential friction in heavy packs (> 3.8 ppl/m^2)
                  const vn = relVx * ux + relVz * uz;
                  if (vn < 0) {
                    const damp = -vn * (1.8 + oodMechanicalWeight * 3.5);
                    fx += ux * damp;
                    fz += uz * damp;
                  }
                  if (oodMechanicalWeight > 0.05) {
                    const tx = -uz;
                    const tz = ux;
                    const vt = relVx * tx + relVz * tz;
                    const friction = -vt * overlap * (2.4 * oodMechanicalWeight);
                    fx += tx * friction;
                    fz += tz * friction;
                  }
                  neighborPressure += overlap;
                }
              }
            }
            other = this.agentNext[other];
          }
        }
      }

      // 2-Person Social Pair cohesion spring (0.8-1.2 m side-by-side at rho < 2.5, relaxes in tight bottlenecks)
      if (myPartner >= 0 && myPartner < count && localDensity < 2.5) {
        const taper = 1.0 - localDensity / 2.5;
        const sideDistCells = (0.98 / cellMeters) * scaleSqrt;
        const sideS = this.pairSideSign[i] || 1;
        const targetPx = this.buffer.x[myPartner] + rightVecX * sideS * sideDistCells;
        const targetPz = this.buffer.z[myPartner] + rightVecZ * sideS * sideDistCells;
        const dpX = targetPx - px;
        const dpZ = targetPz - pz;
        const dpLen = Math.hypot(dpX, dpZ);
        if (dpLen > 0.08 && dpLen < 10.0) {
          const springPull = Math.min(3.5, dpLen * 2.2) * taper;
          fx += (dpX / dpLen) * springPull;
          fz += (dpZ / dpLen) * springPull;
        }
      }

      // Static hazard avoidance + predictive evasion & hard collision with moving Dynamic Object
      for (let hIdx = 0; hIdx < this.hazardPositions.length; hIdx++) {
        const h = this.hazardPositions[hIdx];
        const isDyn = this.dynamicHazardActive && h === this.dynamicHazardPos;
        const hx = px - h.x;
        const hz = pz - h.z;
        const hdSq = hx * hx + hz * hz;
        const avoidR = isDyn ? 4.6 : 3.0;
        if (hdSq < avoidR * avoidR && hdSq > 1e-5) {
          const hd = Math.sqrt(hdSq);
          const nx = hx / hd;
          const nz = hz / hd;
          const hForce = ((avoidR - hd) / avoidR) * (isDyn ? 48.0 : 34.0);
          fx += nx * hForce;
          fz += nz * hForce;
          if (isDyn) {
            // Lateral scatter perpendicular to vehicle path
            const side = nx * -this.dynHazardVel.vz + nz * this.dynHazardVel.vx >= 0 ? 1 : -1;
            fx += -nz * side * 16.0;
            fz += nx * side * 16.0;
          }
        }
      }

      // Soft wall & barricade repulsion
      for (let dz = -1; dz <= 1; dz++) {
        const nz = cz + dz;
        if (nz < 0 || nz >= rows) continue;
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dz === 0) continue;
          const nx = cx + dx;
          if (nx < 0 || nx >= cols) continue;
          const nCell = cells[nz * cols + nx];
          if (!isWalkableCell(nCell)) {
            const nearestX = Math.max(nx, Math.min(nx + 1, px));
            const nearestZ = Math.max(nz, Math.min(nz + 1, pz));
            const wx = px - nearestX;
            const wz = pz - nearestZ;
            const wDistSq = wx * wx + wz * wz;
            const wallPad = this.activeTier >= 2 ? 0.52 : 0.36;
            if (wDistSq < wallPad * wallPad) {
              const wDist = Math.max(0.02, Math.sqrt(wDistSq));
              const wForce = ((wallPad - wDist) / wallPad) * 32.0;
              fx += (wx / wDist) * wForce;
              fz += (wz / wDist) * wForce;
            }
          }
        }
      }

      let nvx = this.buffer.vx[i] + fx * dt;
      let nvz = this.buffer.vz[i] + fz * dt;

      // Dense-pack stabilization & Queue-Stance Damping (Section 2.2):
      // When speed < 0.20 m/s and rho > 2.5 ppl/m^2, dampen perpendicular jitter by 0.75
      // and lock heading slowly toward goal (alpha = 0.08). At moderate crawl (< 0.45 m/s) in
      // high compression, apply smooth partial viscous lateral damping so bodies don't bounce at 60Hz.
      const rawSpeedMps = Math.hypot(nvx, nvz) * cellMeters;
      const inQueueStance = rawSpeedMps < 0.20 && localDensity > 2.5;
      if (inQueueStance) {
        const vParallel = nvx * flowVx + nvz * flowVz;
        const vPerpX = nvx - vParallel * flowVx;
        const vPerpZ = nvz - vParallel * flowVz;
        nvx = vParallel * flowVx + vPerpX * 0.25;
        nvz = vParallel * flowVz + vPerpZ * 0.25;
      } else if (localDensity > 2.5 && rawSpeedMps < 0.45) {
        const vParallel = nvx * flowVx + nvz * flowVz;
        const vPerpX = nvx - vParallel * flowVx;
        const vPerpZ = nvz - vParallel * flowVz;
        nvx = vParallel * flowVx + vPerpX * 0.65;
        nvz = vParallel * flowVz + vPerpZ * 0.65;
      }

      // Speed-scaled Turn-Rate Clamping (max 3.2 rad/s while moving)
      const prevVx = this.buffer.vx[i];
      const prevVz = this.buffer.vz[i];
      const prevSpeedMps = Math.hypot(prevVx, prevVz) * cellMeters;
      if (!inQueueStance && prevSpeedMps > 0.12) {
        const speedMag = Math.hypot(nvx, nvz);
        if (speedMag > 1e-4) {
          const prevAng = Math.atan2(prevVx, prevVz);
          const nextAng = Math.atan2(nvx, nvz);
          const dAng = wrapAngleRad(nextAng - prevAng);
          const speedTurnScale = localDensity > 2.5 ? Math.min(1.0, Math.max(0.25, prevSpeedMps / 0.85)) : 1.0;
          const maxTurn = 3.2 * speedTurnScale * dt;
          if (Math.abs(dAng) > maxTurn) {
            const clampedAng = prevAng + (dAng > 0 ? maxTurn : -maxTurn);
            nvx = Math.sin(clampedAng) * speedMag;
            nvz = Math.cos(clampedAng) * speedMag;
          }
        }
      }

      const speed = Math.hypot(nvx, nvz);
      const maxSpeed = (baseSpeedMps / cellMeters) * (isPanic ? 1.45 : 1.15);
      if (speed > maxSpeed) {
        nvx = (nvx / speed) * maxSpeed;
        nvz = (nvz / speed) * maxSpeed;
      }

      if (inQueueStance) {
        const goalAng = Math.atan2(flowVx, flowVz);
        this.agentHeadingRad[i] = lerpAngleShort(this.agentHeadingRad[i], goalAng, 0.08);
      } else if (speed * cellMeters > 0.22) {
        const moveAng = Math.atan2(nvx, nvz);
        const turnRateVisual = localDensity > 2.5 ? Math.min(1.0, dt * 4.5) : Math.min(1.0, dt * 9.0);
        this.agentHeadingRad[i] = lerpAngleShort(this.agentHeadingRad[i], moveAng, turnRateVisual);
      } else if (localDensity > 2.5) {
        const goalAng = Math.atan2(flowVx, flowVz);
        this.agentHeadingRad[i] = lerpAngleShort(this.agentHeadingRad[i], goalAng, 0.08);
      }

      let npx = px + nvx * dt;
      let npz = pz + nvz * dt;

      // Hard physical collision resolution with the moving Dynamic Hazard Vehicle
      if (this.dynamicHazardActive && this.dynamicHazardPos) {
        const dx = npx - this.dynamicHazardPos.x;
        const dz = npz - this.dynamicHazardPos.z;
        const dist = Math.hypot(dx, dz);
        const vehicleRadius = 1.45;
        if (dist < vehicleRadius) {
          const nx = dist > 1e-4 ? dx / dist : 1;
          const nz = dist > 1e-4 ? dz / dist : 0;
          // Project pedestrian out onto vehicle bumper perimeter & impart kinetic impulse
          const candX = this.dynamicHazardPos.x + nx * (vehicleRadius + 0.08);
          const candZ = this.dynamicHazardPos.z + nz * (vehicleRadius + 0.08);
          const ccx = Math.max(0, Math.min(cols - 1, candX | 0));
          const ccz = Math.max(0, Math.min(rows - 1, candZ | 0));
          if (isWalkableCell(cells[ccz * cols + ccx])) {
            npx = candX;
            npz = candZ;
          }
          nvx = nvx * 0.35 + nx * 3.6 + this.dynHazardVel.vx * 0.7;
          nvz = nvz * 0.35 + nz * 3.6 + this.dynHazardVel.vz * 0.7;
          this.buffer.stress[i] = Math.min(1.0, this.buffer.stress[i] + 0.45);
        }
      }

      // Tangent wall sliding (eliminates corner bouncing & oscillation)
      const tcx = Math.max(0, Math.min(cols - 1, npx | 0));
      const tcz = Math.max(0, Math.min(rows - 1, npz | 0));
      if (!this.isPassableCell(tcz * cols + tcx)) {
        if (this.isPassableCell(cz * cols + tcx)) {
          npz = pz;
          nvz = 0;
        } else if (this.isPassableCell(tcz * cols + cx)) {
          npx = px;
          nvx = 0;
        } else {
          npx = px;
          npz = pz;
          nvx *= 0.25;
          nvz *= 0.25;
        }
      }

      this.buffer.x[i] = Math.max(0.5, Math.min(cols - 0.5, npx));
      this.buffer.z[i] = Math.max(0.5, Math.min(rows - 0.5, npz));
      this.buffer.vx[i] = nvx;
      this.buffer.vz[i] = nvz;
      this.age[i] += dt;

      // Track Jitter Index (mean heading-reversal rate in rad/s among agents in dense zones rho > 2.5)
      if (localDensity > 2.5) {
        const curHeading = this.agentHeadingRad[i];
        const deltaH = Math.abs(wrapAngleRad(curHeading - this.prevSteerAngleRad[i]));
        this.jitterAccumRadPerSec += deltaH / dt;
        this.jitterSampleCount++;
        this.prevSteerAngleRad[i] = curHeading;
      } else {
        this.prevSteerAngleRad[i] = this.agentHeadingRad[i];
      }

      // Detect and unstick corner-snagged NPCs in low-density areas
      const actualSpeed = Math.hypot(nvx, nvz);
      if (actualSpeed < 0.22 && localDensity < 2.2) {
        this.stuckTime[i] += dt;
        if (this.stuckTime[i] > 1.35) {
          this.rescueStuckAgent(i);
        }
      } else {
        this.stuckTime[i] = 0;
      }

      const speedStagnation = 1.0 - Math.min(1.0, actualSpeed / Math.max(0.2, gridFreeSpeed * 0.65));
      const hesitationOnnx =
        useNeural && Number.isFinite(neuralResiduals[rIdx + 2])
          ? Math.max(0, Math.min(1.0, neuralResiduals[rIdx + 2]))
          : speedStagnation;
      const stagnation = useNeural ? hesitationOnnx : speedStagnation;
      const densityStress = Math.max(0, Math.min(1.0, (localDensity - 1.4) / 4.1));
      const targetStress = Math.min(
        1.0,
        densityStress * 0.72 + stagnation * 0.28 + Math.min(0.25, neighborPressure * 0.08)
      );
      this.buffer.stress[i] += (targetStress - this.buffer.stress[i]) * Math.min(1, dt * 6);

      // Walk stride rate strictly proportional to actual forward motion (no moonwalking!)
      const strideRate =
        this.buffer.stress[i] > 0.68
          ? 7.5
          : actualSpeed > 0.15
          ? 2.2 + actualSpeed * 3.2
          : 0.4;
      this.buffer.phase[i] = (this.buffer.phase[i] + strideRate * dt) % (Math.PI * 2);
    }

    // 5. Permanent exit departures (zero-allocation ring buffer + counterflow directional exit check)
    const midX = cols >> 1;
    let i = 0;
    while (i < this.buffer.activeCount) {
      const cx = Math.max(0, Math.min(cols - 1, this.buffer.x[i] | 0));
      const cz = Math.max(0, Math.min(rows - 1, this.buffer.z[i] | 0));
      const cIdx = cz * cols + cx;
      const cell = cells[cIdx];
      const matchesCounterflowGoal =
        !isCounterflow ||
        (this.counterGroup[i] === 0 ? cx >= midX : cx < midX);

      if (cell === CellType.EXIT && !(this.blockedExitMask?.[cIdx]) && matchesCounterflowGoal) {
        const clId = this.baseExitClusterAt[cIdx];
        if (clId > 0) this.exitClusterDepartures[clId]++;
        this.transitSamples[this.transitHead] = this.age[i];
        this.transitHead = (this.transitHead + 1) % this.transitSamples.length;
        if (this.transitCount < this.transitSamples.length) this.transitCount++;
        this.exitTimeRing[this.exitRingHead] = this.simTime;
        this.exitRingHead = (this.exitRingHead + 1) % this.exitTimeRing.length;
        if (this.exitRingCount < this.exitTimeRing.length) this.exitRingCount++;
        this.exitedCount += densityScale;
        this.removeAgent(i);
      } else {
        i++;
      }
    }

    // 6. Trigger non-blocking ~10 Hz Neural SFM batch inference (matching training sample rate)
    if (this.neuralEnabled && this.neuralSfm.ready && this.buffer.activeCount > 0) {
      this.neuralStepTimer += dt;
      if (this.neuralStepTimer >= 0.1) {
        this.neuralStepTimer = 0;
        const urgency = isPanic ? 1.0 : this.activeTier >= 2 ? 0.45 : 0.25;
        this.neuralSfm.requestStepSoA(
          this.buffer.activeCount,
          this.buffer.x,
          this.buffer.z,
          this.buffer.vx,
          this.buffer.vz,
          this.neuralGoalX,
          this.neuralGoalZ,
          this.neuralVPrefMps,
          this.wallSdf,
          cellMeters,
          urgency,
          densityScale,
          isCounterflow ? this.neuralGroupIds : null
        );
      }
    }
  }

  /**
   * Zero-overhead on-demand inspection snapshot of the selected agent's 50-D ONNX
   * feature vector, Wall SDF clearance ray, and Neural SFM steering residual.
   */
  public getAgentXRay(agentIdx: number): NeuralXRaySnapshot | null {
    if (agentIdx < 0 || agentIdx >= this.buffer.activeCount) return null;

    const { cols, rows, widthMeters } = this.grid;
    const cellMeters = widthMeters / Math.max(1, cols);
    const gx = this.buffer.x[agentIdx];
    const gz = this.buffer.z[agentIdx];
    const vxCells = this.buffer.vx[agentIdx];
    const vzCells = this.buffer.vz[agentIdx];

    const cx = Math.max(0, Math.min(cols - 1, gx | 0));
    const cz = Math.max(0, Math.min(rows - 1, gz | 0));
    const cIdx = cz * cols + cx;

    const featBuf = this.neuralSfm.getFeatureBuffer();
    const stride = this.neuralSfm.getFeatureStride();
    const resBuf = this.neuralSfm.getLatestResiduals();
    const hasFeatures = agentIdx < this.neuralSfm.getBufferCapacity() && this.neuralSfm.activeResultCount > 0;
    const base = agentIdx * stride;

    const velX = hasFeatures ? featBuf[base] : vxCells * cellMeters;
    const velZ = hasFeatures ? featBuf[base + 1] : vzCells * cellMeters;
    const goalDirX =
      hasFeatures && (featBuf[base + 2] !== 0 || featBuf[base + 3] !== 0)
        ? featBuf[base + 2]
        : this.neuralGoalX[agentIdx];
    const goalDirZ =
      hasFeatures && (featBuf[base + 2] !== 0 || featBuf[base + 3] !== 0)
        ? featBuf[base + 3]
        : this.neuralGoalZ[agentIdx];

    const localDensity = hasFeatures ? featBuf[base + 5] : this.densityGrid[cIdx];

    let wallDirX = 0;
    let wallDirZ = 0;
    let wallDistM = 3.0;
    if (hasFeatures) {
      wallDirX = featBuf[base + 7];
      wallDirZ = featBuf[base + 8];
      wallDistM = featBuf[base + 9];
    } else if (this.wallSdf) {
      const sIdx = cz * this.wallSdf.width + cx;
      wallDirX = this.wallSdf.dx[sIdx];
      wallDirZ = this.wallSdf.dy[sIdx];
      wallDistM = this.wallSdf.dist[sIdx];
    }

    const neighbors: NeuralXRayNeighbor[] = [];
    if (hasFeatures && base + 49 < featBuf.length) {
      for (let k = 0; k < 8; k++) {
        const slot = base + 10 + k * 5;
        const dx = featBuf[slot];
        const dz = featBuf[slot + 1];
        const dvx = featBuf[slot + 2];
        const dvz = featBuf[slot + 3];
        if (dx === 0 && dz === 0 && dvx === 0 && dvz === 0) break;
        neighbors.push({
          dx,
          dz,
          dvx,
          dvz,
          sameGroup: featBuf[slot + 4] > 0.5,
        });
      }
    }

    const hasRes = this.neuralEnabled && agentIdx < this.neuralSfm.activeResultCount;
    const rIdx = agentIdx * 3;
    const residualAx = hasRes && Number.isFinite(resBuf[rIdx]) ? resBuf[rIdx] : 0;
    const residualAz = hasRes && Number.isFinite(resBuf[rIdx + 1]) ? resBuf[rIdx + 1] : 0;
    const hesitation = hasRes && Number.isFinite(resBuf[rIdx + 2]) ? resBuf[rIdx + 2] : 0;

    return {
      agentIdx,
      posX: gx * cellMeters,
      posZ: gz * cellMeters,
      velX,
      velZ,
      speedMps: Math.hypot(velX, velZ),
      goalDirX,
      goalDirZ,
      residualAx,
      residualAz,
      hesitation,
      localDensity,
      wallDirX,
      wallDirZ,
      wallDistM,
      neighbors,
    };
  }

  public getTelemetrySnapshot(): TelemetrySnapshot {
    const { cols, rows, cells } = this.grid;
    const densityScale = this.getDensityScale();
    const activePeople = this.buffer.activeCount * densityScale;

    let peakDensity = 0;
    let peakX = 0;
    let peakZ = 0;
    let highStressAgents = 0;
    let staticHazardCells = 0;

    for (let z = 0; z < rows; z++) {
      for (let x = 0; x < cols; x++) {
        const idx = z * cols + x;
        if (cells[idx] === CellType.HAZARD) staticHazardCells++;
        if (!isWalkableCell(cells[idx])) continue;
        const d = this.densityGrid[idx];
        if (d > peakDensity) {
          peakDensity = d;
          peakX = x + 0.5;
          peakZ = z + 0.5;
        }
      }
    }

    const cellMeters = this.grid.widthMeters / Math.max(1, cols);
    let speedSumMps = 0;
    let densitySum = 0;
    for (let i = 0; i < this.buffer.activeCount; i++) {
      if (this.buffer.stress[i] > 0.6) highStressAgents++;
      speedSumMps += Math.hypot(this.buffer.vx[i], this.buffer.vz[i]) * cellMeters;
      const acx = Math.max(0, Math.min(cols - 1, this.buffer.x[i] | 0));
      const acz = Math.max(0, Math.min(rows - 1, this.buffer.z[i] | 0));
      densitySum += this.densityGrid[acz * cols + acx];
    }
    const meanSpeedMps =
      this.buffer.activeCount > 0 ? speedSumMps / this.buffer.activeCount : 0;
    const meanDensity =
      this.buffer.activeCount > 0 ? densitySum / this.buffer.activeCount : 0;

    const stressShare =
      this.buffer.activeCount > 0 ? highStressAgents / this.buffer.activeCount : 0;
    const densityRisk = Math.max(0, Math.min(100, ((peakDensity - 1.5) / 4.5) * 100));
    const crushRiskPct = Math.round(
      Math.max(0, Math.min(100, densityRisk * 0.72 + stressShare * 100 * 0.28))
    );

    if (
      this.activeTier === 0 &&
      this.breakingPointPeople === null &&
      peakDensity > 5.0
    ) {
      this.breakingPointPeople = activePeople;
    }

    let avgTransitSec = 0;
    if (this.transitCount > 0) {
      let sum = 0;
      for (let k = 0; k < this.transitCount; k++) sum += this.transitSamples[k];
      avgTransitSec = sum / this.transitCount;
    } else if (this.buffer.activeCount > 0) {
      let sum = 0;
      for (let k = 0; k < this.buffer.activeCount; k++) sum += this.age[k];
      avgTransitSec = sum / this.buffer.activeCount;
    }

    const cutoff = this.simTime - 10.0;
    let recentExits = 0;
    for (let k = 0; k < this.exitRingCount; k++) {
      if (this.exitTimeRing[k] >= cutoff) recentExits++;
    }
    const windowSec = Math.min(10, Math.max(1, this.simTime));
    const throughputPerMin = Math.round((recentExits * densityScale / windowSec) * 60);

    return {
      activePeople,
      targetPeople: this.targetPeople,
      densityScale,
      peakDensity: Number(peakDensity.toFixed(2)),
      crushRiskPct,
      avgTransitSec: Number(avgTransitSec.toFixed(1)),
      breakingPointPeople: this.breakingPointPeople,
      activeTier: this.activeTier,
      hotspot: peakDensity >= 2.0 ? { x: peakX, z: peakZ } : null,
      directives: this.directives,
      dispatchOrders: this.dispatchOrders,
      throughputPerMin,
      hazardCount: Math.ceil(staticHazardCells / 5) + (this.dynamicHazardActive ? 1 : 0),
      dynamicHazardPos: this.dynamicHazardPos,
      simulationMode: this.simulationMode,
      exitedCount: this.exitedCount,
      initialAreaCrowd: this.initialZoneCrowd,
      elapsedSec: Number(this.simTime.toFixed(1)),
      meanSpeedMps: Number(meanSpeedMps.toFixed(2)),
      meanDensity: Number(meanDensity.toFixed(2)),
      neuralEnabled: this.neuralEnabled,
      neuralReady: this.neuralSfm.ready,
      neuralLatencyMs:
        this.neuralEnabled && this.neuralSfm.ready
          ? Number(this.neuralSfm.lastInferenceMs.toFixed(2))
          : 0,
      realism: this.computeRealismTelemetry(),
    };
  }

  /**
   * Computes lightweight Step 3 diagnostic metrics in O(activeCount) with zero allocations.
   */
  private computeRealismTelemetry(): RealismTelemetry {
    if (this.jitterSampleCount > 0) {
      const batchMean = this.jitterAccumRadPerSec / this.jitterSampleCount;
      this.lastJitterIndex =
        this.lastJitterIndex > 0 ? this.lastJitterIndex * 0.4 + batchMean * 0.6 : batchMean;
      this.jitterAccumRadPerSec = 0;
      this.jitterSampleCount = 0;
    }

    // Counter-flow lane order: measure lateral segregation of opposing streams (+vx vs -vx)
    // across horizontal corridor bands [0..1]
    const count = this.buffer.activeCount;
    let counterflowLaneOrder = 0;
    if (count > 8) {
      let eastSumZ = 0;
      let eastCnt = 0;
      let westSumZ = 0;
      let westCnt = 0;
      let eastCoherent = 0;
      let westCoherent = 0;
      for (let i = 0; i < count; i++) {
        const vx = this.buffer.vx[i];
        if (vx > 0.25) {
          eastSumZ += this.buffer.z[i];
          eastCnt++;
        } else if (vx < -0.25) {
          westSumZ += this.buffer.z[i];
          westCnt++;
        }
      }
      if (eastCnt >= 4 && westCnt >= 4) {
        const eastMeanZ = eastSumZ / eastCnt;
        const westMeanZ = westSumZ / westCnt;
        const sep = Math.abs(eastMeanZ - westMeanZ);
        for (let i = 0; i < count; i++) {
          const vx = this.buffer.vx[i];
          const pz = this.buffer.z[i];
          if (vx > 0.25 && Math.abs(pz - eastMeanZ) < Math.abs(pz - westMeanZ)) {
            eastCoherent++;
          } else if (vx < -0.25 && Math.abs(pz - westMeanZ) < Math.abs(pz - eastMeanZ)) {
            westCoherent++;
          }
        }
        const splitPurity = (eastCoherent + westCoherent) / (eastCnt + westCnt);
        const rawOrder = sep > 0.35 ? Math.max(0, (splitPurity - 0.5) * 2.0) : 0;
        this.lastCounterflowOrder = Math.max(0, Math.min(1, rawOrder));
        counterflowLaneOrder = this.lastCounterflowOrder;
      } else {
        // Unidirectional alignment coherence across flow field
        let aligned = 0;
        let moving = 0;
        const { cols, rows } = this.grid;
        for (let i = 0; i < count; i++) {
          const vx = this.buffer.vx[i];
          const vz = this.buffer.vz[i];
          const sp = Math.hypot(vx, vz);
          if (sp < 0.2) continue;
          const cx = Math.max(0, Math.min(cols - 1, this.buffer.x[i] | 0));
          const cz = Math.max(0, Math.min(rows - 1, this.buffer.z[i] | 0));
          const idx = cz * cols + cx;
          const b = this.buffer.branch[i] <= 2 ? this.buffer.branch[i] : 0;
          const dot = (vx * this.flowFields.dirX[b][idx] + vz * this.flowFields.dirZ[b][idx]) / sp;
          if (dot > 0.72) aligned++;
          moving++;
        }
        counterflowLaneOrder = moving > 0 ? aligned / moving : 0;
        this.lastCounterflowOrder = counterflowLaneOrder;
      }
    }

    return {
      jitterIndexRadPerSec: Number(this.lastJitterIndex.toFixed(3)),
      counterflowLaneOrder: Number(counterflowLaneOrder.toFixed(2)),
      verifiedDeltaPct: this.lastVerifiedDeltaPct,
      rolloutMs: this.lastRolloutMs,
      interventionMode: this.interventionMode,
      fallbackReason: this.fallbackReason,
      nominalFlow: this.nominalFlow,
      rerouteCostMultiplier: this.rerouteCostMultiplier,
      candidatesEvaluated: this.lastCandidatesEvaluated,
      rolloutHorizonSec: this.lastRolloutHorizonSec,
      seedUsed: this.lastSeedUsed,
      assemblyName: this.lastAssemblyName,
      barrierCount: this.lastBarrierCount,
      gantryCount: this.lastGantryCount,
      baselinePeakPplM2: this.lastBaselinePeakPplM2,
      verifiedPeakPplM2: this.lastVerifiedPeakPplM2,
      crushExposureDeltaPct: this.lastCrushExposureDeltaPct,
      budgetTier: this.lastBudgetTier,
      optimizerMode: this.lastOptimizerMode,
      hardwareBom: this.lastHardwareBom,
      safetyWarnings: this.lastSafetyWarnings,
      safeCapacity: this.lastSafeCapacity,
      upgradeDelta: this.lastUpgradeDelta,
      decisionMode: this.lastDecisionMode,
      diagnostics: this.lastDiagnostics,
      chaosAudit: this.lastChaosAudit,
    };
  }
}
