export const enum CellType {
  FLOOR = 0,
  WALL = 1,
  SPAWN = 2,
  EXIT = 3,
  BARRICADE = 4, // Auto-placed or CAD-drawn Barricade
  HAZARD = 5,    // Live obstacle
  TURNSTILE = 6, // Metered turnstile gate portal
}

export interface VenueVisualTheme {
  mode: 'DEFAULT_URBAN' | 'CUSTOM_IMAGE';
  pavementColor: string;
  buildingColor: string;
  rooftopColor: string;
  floorTextureUrl?: string;
  wallTextureUrl?: string;
  cellColors?: Uint8Array; // Length = cols * rows * 3 (RGB per cell from imported image)
}

export interface VenueGrid {
  id: string;
  name: string;
  cols: number;           // Default: 80 for rich built-in venues (max 80x56 on upload)
  rows: number;           // Default: 52 for rich built-in venues
  widthMeters: number;    // User-calibrated real-world width
  cells: Uint8Array;      // Length = cols * rows
  exteriorMask?: Uint8Array; // 1 = EXTERIOR_VOID outside outer walls (never spawn agents there)
  autoInverted?: boolean; // Set when dark blueprint polarity was auto-inverted
  isCounterflow?: boolean; // True for bidirectional opposing stream interchange venues
  sourceCropFrac?: { x: number; y: number; w: number; h: number }; // Normalized auto-crop sub-rect for ghost underlay
  theme?: VenueVisualTheme;
}

export interface AgentBuffer {
  maxCount: number;       // Pre-allocated pool size (2000)
  activeCount: number;    // Currently active visual agents
  x: Float32Array;        // World X in grid coordinates
  z: Float32Array;        // World Z in grid coordinates
  vx: Float32Array;       // Velocity X
  vz: Float32Array;       // Velocity Z
  stress: Float32Array;   // 0.0 (free flow) to 1.0 (critical crush)
  phase: Float32Array;    // Stride animation phase
  branch: Uint8Array;     // Assigned corridor branch (0 = main, 1 = north, 2 = south)
  headingRad?: Float32Array; // Smoothed visual heading (rad) with Queue-Stance low-pass lock
}

export type InterventionMode = 'NONE' | 'PHYSICAL' | 'BEACON_FALLBACK';

export type HardwareId =
  | 'stanchion_belt'
  | 'cones_tape'
  | 'tables_planters'
  | 'steel_barricade'
  | 'water_barrier'
  | 'anti_crush_stage'
  | 'directional_marshal'
  | 'overhead_truss';

export type BudgetTier = 'low_cost' | 'mid_venue' | 'high_capex';

export type OptimizerMode = 'recommended' | 'byoi';

export type ByoiInventoryKey =
  | 'steel_barricade'
  | 'water_barrier'
  | 'stanchion_belt'
  | 'cones_tape'
  | 'tables_planters'
  | 'directional_marshal';

export type UserInventory = Record<ByoiInventoryKey, number>;

export interface HardwareBomLine {
  hardwareId: HardwareId;
  name: string;
  unitLengthM: number;
  quantity: number;
  structuralRatingLabel: string;
  calloutIds: string[];
  rentUsdSubtotal: number | null;
  rentInrSubtotal: number | null;
  buyUsdSubtotal: number | null;
  buyInrSubtotal: number | null;
}

export interface SafeCapacityResult {
  comfortableCapacity: number; // <= 2.5 ppl/m² (LOS C/D)
  maxSafeThreshold: number; // < 3.5 ppl/m² (LOS E ceiling / Gate-Hold Redline)
  targetDemand: number;
  comfortablePeakPplM2: number;
  maxSafePeakPplM2: number;
  exceedsSafeThreshold: boolean;
  evalMs: number;
}

export interface HardwareUpgradeDelta {
  hardwareId: HardwareId;
  name: string;
  additionalUnits: number;
  unitLengthM: number;
  rentUsdSubtotal: number | null;
  rentInrSubtotal: number | null;
  buyUsdSubtotal: number | null;
  buyInrSubtotal: number | null;
  projectedSafeThreshold: number;
  previousSafeThreshold: number;
  reachesTargetDemand: boolean;
}

export type OptimizerDecisionMode = 'NOMINAL' | 'ADVISORY_SMOOTHING' | 'FULL_SAFETY';

export type ChaosScenarioId =
  | 'normal_surge'
  | 'blocked_primary_exit'
  | 'approach_backlog'
  | 'emergency_counterflow';

export interface ChaosScenarioResult {
  id: ChaosScenarioId;
  title: string;
  shockSummary: string;
  peakDensityPplM2: number;
  crushExposureSec: number;
  trappedCount: number;
  exitedCount: number;
  status: 'PASS' | 'WARN' | 'FAIL';
  score: number;
}

export interface ChaosAuditReport {
  resilienceScore: number;
  grade: 'A' | 'B' | 'C' | 'D' | 'F';
  weakestScenarioId: ChaosScenarioId;
  weakestScenarioTitle: string;
  summary: string;
  recommendation: string | null;
  evaluatedMs: number;
  scenarios: ChaosScenarioResult[];
}

export interface SolverDiagnosticEntry {
  id: string;
  name: string;
  status: 'SELECTED' | 'REJECTED';
  baselinePeakPplM2: number;
  candidatePeakPplM2: number;
  peakDropPct: number;
  crushDropPct: number;
  reason: string;
}

export interface RealismTelemetry {
  jitterIndexRadPerSec: number;
  counterflowLaneOrder: number; // 0..1 lateral segregation score in bidirectional flows
  verifiedDeltaPct: number | null; // Rollout-verified peak density delta (%)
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
}

export interface RerouteDirective {
  id: string;
  calloutId?: string;
  type:
    | 'SPLITTER'
    | 'STAGED_BAFFLE'
    | 'BYPASS_GANTRY'
    | 'LANE_DIVIDER'
    | 'CORNER_BAFFLE'
    | 'ENTRY_METERING'
    | 'METERING_BAFFLE';
  gridX: number;
  gridZ: number;
  angleRad: number;
  label: string;
  hardwareId?: HardwareId;
  unitCount?: number;
  modularLengthM?: number;
  zonePeakDensity?: number;
}

export interface TelemetrySnapshot {
  activePeople: number;
  targetPeople: number;
  densityScale: number;         // 1 for <= 2000 people; > 1 for macro-scaling
  peakDensity: number;          // True people per square meter
  crushRiskPct: number;         // 0 to 100
  avgTransitSec: number;
  breakingPointPeople: number | null;
  activeTier: 0 | 1 | 2 | 3;    // 0 = Baseline, 1-3 = Adaptive Re-Routing Tier
  hotspot: { x: number; z: number } | null;
  directives: RerouteDirective[];
  dispatchOrders: string[];
  throughputPerMin: number;
  hazardCount: number;
  dynamicHazardPos: { x: number; z: number } | null;
  simulationMode: SimulationMode;
  exitedCount: number;
  initialAreaCrowd: number;
  elapsedSec: number;
  meanSpeedMps: number;
  meanDensity: number;
  neuralEnabled: boolean;
  neuralReady: boolean;
  neuralLatencyMs: number;
  realism?: RealismTelemetry;
}

export interface NeuralXRayNeighbor {
  dx: number; // relative meters
  dz: number;
  dvx: number;
  dvz: number;
  sameGroup: boolean;
}

export interface NeuralXRaySnapshot {
  agentIdx: number;
  posX: number; // world meters
  posZ: number; // world meters
  velX: number; // m/s
  velZ: number; // m/s
  speedMps: number;
  goalDirX: number; // unit vector
  goalDirZ: number;
  residualAx: number; // m/s² from ONNX output[0]
  residualAz: number; // m/s² from ONNX output[1]
  hesitation: number; // [0..1] from ONNX output[2]
  localDensity: number; // ppl/m²
  wallDirX: number; // unit vector toward nearest wall
  wallDirZ: number;
  wallDistM: number; // meters (capped at 3.0m)
  neighbors: NeuralXRayNeighbor[]; // up to 8 nearest neighbors from featureBuf
}

export interface TelemetryPoint {
  simTime: number;
  peakDensity: number; // ppl/m²
  throughputPpm: number; // ppl/min
  meanSpeedMps: number;
  meanDensity: number;
}

export interface InterventionMarker {
  simTime: number;
  label: string;
  severity: 'info' | 'warning' | 'critical';
}

export interface OperationalEvent {
  id: string;
  simTime: number;
  message: string;
  level: 'info' | 'warning' | 'critical';
}

export interface EvacuationSample {
  simTime: number;
  pctCleared: number;
}

export type ArrivalMode = 'STEADY' | 'BURST';
export type BehaviorMode = 'NORMAL' | 'PANIC';
export type SimulationMode = 'INFLOW' | 'ZONE_EXIT_ONLY';
export type FloorLens = 'thermal' | 'crush' | 'flow' | 'catchment' | 'none';
export interface CrowdZoneRect {
  x0: number;
  z0: number;
  x1: number;
  z1: number;
}
export interface MarshalBeacon {
  id: string;
  x: number;
  z: number;
  dirAngleRad?: number;
  active?: boolean;
}
export type CameraPreset =
  | 'FREE_VIEW'
  | 'OVERVIEW'
  | 'STREET_LEVEL'
  | 'FIRST_PERSON'
  | 'LOCK_ON'
  | 'SIDE_PROFILE'
  | 'TOP_DOWN';
export type ViewportTool =
  | 'ORBIT'
  | 'MEASURE'
  | 'PLACE_CUSTOM_BARRIER'
  | 'DRAW_BARRIER'
  | 'BEACON'
  | 'HAZARD'
  | 'DYNAMIC_HAZARD'
  | 'SET_SPAWN'
  | 'SET_EXIT'
  | 'CROWD_ZONE';

export type ManualBarrierHardwareId =
  | 'steel_barricade'
  | 'water_barrier'
  | 'stanchion_belt'
  | 'directional_marshal';

export interface ManualPlacementVerdict {
  status: 'HELPFUL' | 'PARTIAL' | 'HARMFUL' | 'NEUTRAL';
  baselinePeakPplM2: number;
  placedPeakPplM2: number;
  peakDeltaPct: number;
  trappedCount: number;
  rolloutMs: number;
  horizonSec: number;
  headline: string;
  guidance: string;
}
export type UnitSystem = 'metric' | 'imperial';
export type TwinInspectorTab = 'solve' | 'place' | 'verdict';
export type AppPage =
  | 'INTRO'
  | 'VENUES'
  | 'STUDIO'
  | 'TWIN'
  | 'GEAR'
  | 'COMPARE'
  | 'REPORTS'
  | 'VALIDATION'
  | 'TERMS'
  | 'PRIVACY'
  | 'REFUNDS'
  | 'LIVE'
  | 'REVIEW'
  | 'SETUP'
  | 'SIM'
  | 'DASHBOARD'
  | 'METHODOLOGY';

export interface SharedDossierChaosItem {
  title: string;
  shock_summary: string;
  peak_density: number;
  crush_exposure_sec: number;
  status: 'PASS' | 'WARN' | 'FAIL';
}

export interface SharedDossierBomItem {
  hardware_name: string;
  rating: string;
  quantity: number;
  callouts: string[];
  rent_subtotal: number | null;
  buy_subtotal: number | null;
}

export interface SharedDossierSnapshot {
  firm_name: string;
  client_name: string;
  event_date_ref: string;
  firm_logo_data_url?: string | null;
  venue_name: string;
  scenario_name: string;
  seed: number;
  compliance_template: 'india_noc' | 'uk_martyns_law' | 'global_insurance';
  martyns_tier: 'standard' | 'enhanced';
  unit_system: UnitSystem;
  currency: 'USD' | 'INR';
  peak_density_before: number;
  peak_density_after: number;
  worst_los: 'A' | 'B' | 'C' | 'D' | 'E' | 'F';
  rset_sec: number | null;
  aset_target_sec: number;
  safe_capacity_ceiling: number | null;
  comfortable_capacity: number | null;
  target_demand: number;
  resilience_score: number | null;
  resilience_grade: 'A' | 'B' | 'C' | 'D' | 'F' | null;
  resilience_summary: string | null;
  chaos_scenarios: SharedDossierChaosItem[];
  compliance_summary: {
    template_label: string;
    net_usable_area_m2: number;
    aggregate_exit_width_m: number;
    egress_capacity_ppm: number;
    notes: string[];
  };
  bom_summary: SharedDossierBomItem[];
  snapshot_thumbnail_url?: string | null;
}

export interface CreateSharedDossierResponse {
  share_id: string;
  review_path: string;
  expires_at: string;
  created_at: string;
}

export interface PublicSharedDossierResponse {
  share_id: string;
  expires_at: string;
  created_at: string;
  dossier: SharedDossierSnapshot;
}

export type LiveAlertState = 'NOMINAL' | 'CAUTION_85' | 'GATE_HOLD_100';

export interface LiveAuditEventRecord {
  gate: string;
  delta: number;
  resulting_occupancy: number;
  alert_state: LiveAlertState;
  recorded_at: string;
}

export interface LiveEventState {
  session_id: string;
  venue_name: string;
  safe_capacity_ceiling: number;
  comfortable_capacity: number;
  current_occupancy: number;
  percent_full: number;
  alert_state: LiveAlertState;
  gate_names: string[];
  gate_counts: Record<string, number>;
  expires_at: string;
  created_at: string;
  recent_events: LiveAuditEventRecord[];
  isOfflineSandbox?: boolean;
}

export interface CreateLiveSessionResponse {
  session_id: string;
  venue_name: string;
  join_path: string;
  lead_path: string;
  safe_capacity_ceiling: number;
  comfortable_capacity: number;
  gate_names: string[];
  expires_at: string;
  created_at: string;
  isOfflineSandbox?: boolean;
}

export type PlanTier = 'free' | 'event_pass' | 'pro' | 'agency';
export type BillingPlanId = 'event_pass' | 'pro_monthly' | 'agency_monthly';
export type DevSandboxPlanId = 'explorer' | BillingPlanId;

export interface UserProfile {
  id: string;
  email: string;
  display_name: string;
  full_name?: string;
  role?: 'user' | 'admin';
  plan_tier?: PlanTier;
  is_pro?: boolean;
  organization?: string | null;
  created_at?: string;
}

export interface EntitlementLimits {
  max_agents: number;
  max_venues: number | null;
  neural_sfm: boolean;
  topological_optimizer: boolean;
  auto_blueprint_trace: boolean;
  unlimited_scenarios: boolean;
  clean_dossier: boolean;
  chaos_audit?: boolean;
  byoi_and_threshold?: boolean;
  compliance_packets?: boolean;
  live_marshal_qr?: boolean;
  white_label_dossier?: boolean;
  share_review_links?: boolean;
  export_telemetry_data?: boolean;
  canUploadCustomBlueprint?: boolean;
  canUseNeuralSfm?: boolean;
  canRunChaosAudit?: boolean;
  canUseFullByoiAndThreshold?: boolean;
  canAccessCompliancePackets?: boolean;
  canLaunchLiveQr?: boolean;
  canShareReviewLinks?: boolean;
  canWhiteLabelBrand?: boolean;
  canExportTelemetryData?: boolean;
}

export interface BillingMeResponse {
  authenticated: boolean;
  plan_tier?: PlanTier;
  maxAgents?: number;
  canUploadCustomBlueprint?: boolean;
  canUseNeuralSfm?: boolean;
  canRunChaosAudit?: boolean;
  canUseFullByoiAndThreshold?: boolean;
  canAccessCompliancePackets?: boolean;
  canLaunchLiveQr?: boolean;
  canShareReviewLinks?: boolean;
  canWhiteLabelBrand?: boolean;
  canExportTelemetryData?: boolean;
  user: UserProfile | null;
  entitlement: {
    plan_tier: PlanTier;
    status: 'active' | 'past_due' | 'canceled' | 'inactive';
    provider: 'dodo' | 'razorpay' | null;
    currency: 'USD' | 'INR';
    current_period_end: string | null;
    pricing: {
      event_pass?: { USD: number; INR: number };
      pro_monthly: { USD: number; INR: number };
      agency_monthly?: { USD: number; INR: number };
    };
    limits: EntitlementLimits;
  };
}

export interface SavedRunRecord {
  id: string;
  venue_id: string;
  crowd_size: number;
  arrival_mode: string;
  baseline_peak_density: number;
  optimized_peak_density: number;
  crush_risk_before: number;
  crush_risk_after: number;
  avg_transit_sec?: number | null;
  active_tier: number;
  output_image_url: string;
  created_at: string;
  directives?: RerouteDirective[];
  dispatch_notes?: string[];
}

export interface SavedVenueItem {
  id: string;
  parent_venue_id?: string | null;
  name: string;
  cols: number;
  rows: number;
  width_meters: number;
  original_blueprint_url?: string | null;
  version: number;
  created_at: string;
  updated_at: string;
  run_count?: number;
  cells?: number[];
  latest_run?: SavedRunRecord | null;
}

export interface DensityPoint {
  t: number;
  density: number;
  rerouteActive: boolean;
}
