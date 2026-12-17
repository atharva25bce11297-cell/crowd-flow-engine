import { HARDWARE_CATALOG } from '../constants/hardwareCatalog';
import { PROCUREMENT_DISCLOSURE, VENDOR_LAST_VERIFIED_DATE } from '../constants/vendorCatalog';
import {
  BudgetTier,
  CellType,
  ChaosAuditReport,
  HardwareBomLine,
  HardwareId,
  RerouteDirective,
  SafeCapacityResult,
  UnitSystem,
  VenueGrid,
} from '../types';
import { analyzeStructuralThroat } from './throatAnalyzer';
import { computeLocalMinGapMeters } from './optimizerAssemblies';
import { formatLength, formatLengthCompact } from '../utils/units';

export interface AnchorDatum {
  label: string;
  gridX: number;
  gridZ: number;
}

export interface DeploymentRow {
  calloutId: string;
  directiveId: string;
  gridX: number;
  gridZ: number;
  hardwareId: HardwareId | null;
  hardwareName: string;
  unitCount: number;
  modularLengthM: number;
  anchorOffsetDesc: string;
  wallClearanceDesc: string;
  angleDeg: number;
  minFlankClearanceM: number;
  setupInstruction: string;
}

export interface DeploymentPhase {
  phaseNumber: 1 | 2 | 3 | 4 | 5 | 6;
  title: string;
  summary: string;
  bullets: string[];
  checklist?: string[];
}

export function sanitizeOrganizationHeader(raw: string): string {
  const withoutTags = raw.replace(/<[^>]*>/g, ' ');
  const cleaned = withoutTags
    .replace(/[<>&"'`\x00-\x1f\x7f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned.slice(0, 64);
}

export interface ComplianceExitMetric {
  id: string;
  gateLabel: string;
  edgeLabel: string;
  widthM: number;
  flowCapacityPpm: number;
}

export interface ComplianceVenueMetrics {
  netUsableAreaM2: number;
  aggregateExitWidthM: number;
  totalEgressCapacityPpm: number;
  estimatedClearMinutes: number;
  approachBacklogPeakPplM2: number | null;
  approachBacklogStatus: 'PASS' | 'WARN' | 'FAIL' | 'NOT_AUDITED';
  exitClusters: ComplianceExitMetric[];
  marshalPosts: Array<{ postId: string; station: string; offsetDesc: string; duty: string }>;
}

export function computeComplianceVenueMetrics(options: {
  grid: VenueGrid;
  layoutRows: DeploymentRow[];
  targetDemand: number;
  chaosAudit?: ChaosAuditReport | null;
}): ComplianceVenueMetrics {
  const { grid, layoutRows, targetDemand, chaosAudit } = options;
  const { cols, rows, cells, widthMeters, exteriorMask } = grid;
  const cellM = widthMeters / Math.max(1, cols);
  const cellAreaM2 = cellM * cellM;

  let walkableCount = 0;
  for (let i = 0; i < cols * rows; i++) {
    if (exteriorMask && exteriorMask[i] === 1) continue;
    const c = cells[i];
    if (c === CellType.FLOOR || c === CellType.SPAWN || c === CellType.EXIT) {
      walkableCount++;
    }
  }
  const netUsableAreaM2 = Math.max(12, Math.round(walkableCount * cellAreaM2));

  const visited = new Uint8Array(cols * rows);
  const exitClusters: ComplianceExitMetric[] = [];
  for (let z = 0; z < rows; z++) {
    for (let x = 0; x < cols; x++) {
      const idx = z * cols + x;
      if (cells[idx] !== CellType.EXIT || visited[idx]) continue;
      const queue = [idx];
      visited[idx] = 1;
      let sumX = 0;
      let sumZ = 0;
      let minX = x;
      let maxX = x;
      let minZ = z;
      let maxZ = z;

      for (let q = 0; q < queue.length; q++) {
        const cur = queue[q];
        const cx = cur % cols;
        const cz = (cur / cols) | 0;
        sumX += cx;
        sumZ += cz;
        if (cx < minX) minX = cx;
        if (cx > maxX) maxX = cx;
        if (cz < minZ) minZ = cz;
        if (cz > maxZ) maxZ = cz;
        for (let dz = -1; dz <= 1; dz++) {
          for (let dx = -1; dx <= 1; dx++) {
            const nx = cx + dx;
            const nz = cz + dz;
            if (nx < 0 || nx >= cols || nz < 0 || nz >= rows) continue;
            const nIdx = nz * cols + nx;
            if (!visited[nIdx] && cells[nIdx] === CellType.EXIT) {
              visited[nIdx] = 1;
              queue.push(nIdx);
            }
          }
        }
      }

      const cx = sumX / Math.max(1, queue.length);
      const cz = sumZ / Math.max(1, queue.length);
      const rx = cx / Math.max(1, cols);
      const rz = cz / Math.max(1, rows);
      const edgeLabel =
        rx > 0.72 ? 'East Edge' : rx < 0.28 ? 'West Edge' : rz < 0.35 ? 'North Edge' : rz > 0.65 ? 'South Edge' : 'Interior';
      const spanCells = Math.max(maxX - minX + 1, maxZ - minZ + 1);
      const widthM = Number(Math.max(cellM, spanCells * cellM).toFixed(1));
      const flowCapacityPpm = Math.round(widthM * 72);
      exitClusters.push({
        id: `exit-${exitClusters.length + 1}`,
        gateLabel: `Gate E${exitClusters.length + 1}`,
        edgeLabel,
        widthM,
        flowCapacityPpm,
      });
    }
  }

  exitClusters.sort((a, b) => b.widthM - a.widthM);
  const aggregateExitWidthM = Number(
    exitClusters.reduce((acc, c) => acc + c.widthM, 0).toFixed(1)
  );
  const totalEgressCapacityPpm = exitClusters.reduce((acc, c) => acc + c.flowCapacityPpm, 0);
  const estimatedClearMinutes =
    totalEgressCapacityPpm > 0
      ? Number((Math.max(100, targetDemand) / totalEgressCapacityPpm).toFixed(1))
      : 0;

  const backlogScenario = chaosAudit?.scenarios.find((s) => s.id === 'approach_backlog') ?? null;
  const marshalRows = layoutRows.filter((r) => r.hardwareId === 'directional_marshal');
  const marshalPosts =
    marshalRows.length > 0
      ? marshalRows.map((r, i) => ({
          postId: r.calloutId || `M${i + 1}`,
          station: r.hardwareName,
          offsetDesc: r.anchorOffsetDesc,
          duty: 'Count wave entries & divert surplus toward outer relief exit',
        }))
      : [
          {
            postId: 'MP-1',
            station: 'Primary Throat Approach Split',
            offsetDesc: '3.5 m–5.0 m upstream of primary narrowest neck',
            duty: 'Split incoming stream evenly across left/right flanks',
          },
          {
            postId: 'MP-2',
            station: 'Outer Relief Gate Threshold',
            offsetDesc: exitClusters[1] ? `${exitClusters[1].gateLabel} (${exitClusters[1].edgeLabel})` : 'Secondary flank exit',
            duty: 'Wave relief stream & execute Phase 5 Gate-Hold at redline',
          },
        ];

  return {
    netUsableAreaM2,
    aggregateExitWidthM,
    totalEgressCapacityPpm,
    estimatedClearMinutes,
    approachBacklogPeakPplM2: backlogScenario ? backlogScenario.peakDensityPplM2 : null,
    approachBacklogStatus: backlogScenario ? backlogScenario.status : 'NOT_AUDITED',
    exitClusters,
    marshalPosts,
  };
}

export interface GroundCrewDeploymentPlan {
  venueName: string;
  anchorDatum: AnchorDatum;
  primaryThroatWidthM: number | null;
  layoutRows: DeploymentRow[];
  bom: HardwareBomLine[];
  phases: DeploymentPhase[];
  safeThresholdPeople: number;
  comfortableCapacityPeople: number;
  disclaimer: string;
  vendorLastVerified: string;
}

/**
 * Automatically selects the clearest real-world reference datum on the floorplan
 * (largest contiguous Primary Exit cluster, falling back to North-West perimeter wall corner).
 */
export function detectAnchorDatum(grid: VenueGrid): AnchorDatum {
  const { cols, rows, cells } = grid;
  const visited = new Uint8Array(cols * rows);
  let bestClusterSize = 0;
  let bestCx = 0;
  let bestCz = 0;

  for (let z = 0; z < rows; z++) {
    for (let x = 0; x < cols; x++) {
      const idx = z * cols + x;
      if (cells[idx] !== CellType.EXIT || visited[idx]) continue;
      const queue: number[] = [idx];
      visited[idx] = 1;
      let sumX = 0;
      let sumZ = 0;
      let count = 0;
      while (queue.length > 0) {
        const cur = queue.pop()!;
        const cx = cur % cols;
        const cz = (cur / cols) | 0;
        sumX += cx + 0.5;
        sumZ += cz + 0.5;
        count++;
        for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = cx + dx;
          const nz = cz + dz;
          if (nx < 0 || nx >= cols || nz < 0 || nz >= rows) continue;
          const nIdx = nz * cols + nx;
          if (!visited[nIdx] && cells[nIdx] === CellType.EXIT) {
            visited[nIdx] = 1;
            queue.push(nIdx);
          }
        }
      }
      if (count > bestClusterSize) {
        bestClusterSize = count;
        bestCx = sumX / count;
        bestCz = sumZ / count;
      }
    }
  }

  if (bestClusterSize > 0) {
    const rx = bestCx / Math.max(1, cols);
    const rz = bestCz / Math.max(1, rows);
    const edgeLabel =
      rx > 0.72 ? 'East' : rx < 0.28 ? 'West' : rz < 0.35 ? 'North' : rz > 0.65 ? 'South' : 'Main';
    return {
      label: `Center of Primary ${edgeLabel} Exit`,
      gridX: bestCx,
      gridZ: bestCz,
    };
  }

  return {
    label: 'North-West Interior Wall Corner',
    gridX: 1.5,
    gridZ: 1.5,
  };
}

function measureWallClearancesM(
  grid: VenueGrid,
  gx: number,
  gz: number
): { northM: number; southM: number; westM: number; eastM: number } {
  const { cols, rows, cells, widthMeters } = grid;
  const cellMeters = widthMeters / Math.max(1, cols);
  const cx = Math.max(0, Math.min(cols - 1, Math.round(gx)));
  const cz = Math.max(0, Math.min(rows - 1, Math.round(gz)));

  const scan = (dx: number, dz: number) => {
    for (let s = 1; s < Math.max(cols, rows); s++) {
      const nx = cx + dx * s;
      const nz = cz + dz * s;
      if (nx < 0 || nx >= cols || nz < 0 || nz >= rows || cells[nz * cols + nx] === CellType.WALL) {
        return Math.max(0.5, s * cellMeters);
      }
    }
    return 0;
  };

  return {
    northM: scan(0, -1),
    southM: scan(0, 1),
    westM: scan(-1, 0),
    eastM: scan(1, 0),
  };
}

function formatOffsetFromAnchor(
  dxMeters: number,
  dzMeters: number,
  anchorLabel: string,
  unitSystem: UnitSystem
): string {
  const parts: string[] = [];
  if (Math.abs(dxMeters) >= 0.3) {
    const dirX = dxMeters >= 0 ? 'East' : 'West';
    parts.push(`${formatLength(Math.abs(dxMeters), unitSystem, 1)} ${dirX}`);
  }
  if (Math.abs(dzMeters) >= 0.3) {
    const dirZ = dzMeters >= 0 ? 'South' : 'North';
    parts.push(`${formatLength(Math.abs(dzMeters), unitSystem, 1)} ${dirZ}`);
  }
  if (parts.length === 0) {
    return `Aligned at ${anchorLabel}`;
  }
  return `${parts.join(', ')} of ${anchorLabel}`;
}

export function buildGroundCrewDeploymentPlan(options: {
  grid: VenueGrid;
  directives: RerouteDirective[];
  bom?: HardwareBomLine[];
  safeCapacity?: SafeCapacityResult | null;
  targetDemand?: number;
  unitSystem?: UnitSystem;
  budgetTier?: BudgetTier;
}): GroundCrewDeploymentPlan {
  const {
    grid,
    directives,
    bom = [],
    safeCapacity = null,
    targetDemand = 1200,
    unitSystem = 'metric',
  } = options;

  const { cols, widthMeters } = grid;
  const cellMeters = widthMeters / Math.max(1, cols);
  const anchorDatum = detectAnchorDatum(grid);
  const throat = analyzeStructuralThroat(grid);
  const primaryThroatWidthM = throat?.minThroatMeters ?? null;

  const counters = { a: 0, m: 0, d: 0, g: 0 };
  const layoutRows: DeploymentRow[] = [];

  for (const dir of directives) {
    // Only operational physical/equipment stations appear in crew assembly table (skip floor guidance arrow decals without hardware)
    const isCrewElement =
      Boolean(dir.hardwareId) ||
      dir.type === 'SPLITTER' ||
      dir.type === 'METERING_BAFFLE' ||
      dir.type === 'BYPASS_GANTRY' ||
      dir.type === 'ENTRY_METERING' ||
      dir.type === 'STAGED_BAFFLE';
    if (!isCrewElement) continue;

    let callout = dir.calloutId;
    if (!callout) {
      if (dir.type === 'BYPASS_GANTRY') callout = `G${++counters.g}`;
      else if (dir.type === 'METERING_BAFFLE') callout = `M${++counters.m}`;
      else if (dir.type === 'ENTRY_METERING') callout = 'M0';
      else if (dir.type === 'LANE_DIVIDER') callout = `D${++counters.d}`;
      else callout = `A${++counters.a}`;
    }

    const dxM = (dir.gridX - anchorDatum.gridX) * cellMeters;
    const dzM = (dir.gridZ - anchorDatum.gridZ) * cellMeters;
    const walls = measureWallClearancesM(grid, dir.gridX, dir.gridZ);
    const nearestNS =
      walls.northM <= walls.southM
        ? `${formatLengthCompact(walls.northM, unitSystem, 1)} from North wall`
        : `${formatLengthCompact(walls.southM, unitSystem, 1)} from South wall`;
    const nearestEW =
      walls.westM <= walls.eastM
        ? `${formatLengthCompact(walls.westM, unitSystem, 1)} from West wall`
        : `${formatLengthCompact(walls.eastM, unitSystem, 1)} from East wall`;

    const hwId = dir.hardwareId ?? null;
    const spec = hwId ? HARDWARE_CATALOG[hwId] : null;
    const unitCount = dir.unitCount ?? 1;
    const modularLenM =
      dir.modularLengthM ?? (spec ? Number((spec.unitLengthM * unitCount).toFixed(1)) : 0);

    const measuredGap = computeLocalMinGapMeters(
      grid,
      Math.max(1, Math.min(grid.cols - 2, Math.round(dir.gridX))),
      Math.max(1, Math.min(grid.rows - 2, Math.round(dir.gridZ))),
      1.5
    );
    const minFlankClearanceM = Number(Math.max(1.8, Math.min(measuredGap, 4.5)).toFixed(1));
    const angleDeg = Math.round(((dir.angleRad ?? 0) * 180) / Math.PI);

    layoutRows.push({
      calloutId: callout,
      directiveId: dir.id,
      gridX: dir.gridX,
      gridZ: dir.gridZ,
      hardwareId: hwId,
      hardwareName: spec ? spec.shortName : dir.label,
      unitCount,
      modularLengthM: modularLenM,
      anchorOffsetDesc: formatOffsetFromAnchor(dxM, dzM, anchorDatum.label, unitSystem),
      wallClearanceDesc: `${nearestNS} · ${nearestEW} (≥ ${formatLengthCompact(minFlankClearanceM, unitSystem, 1)} flank)`,
      angleDeg,
      minFlankClearanceM,
      setupInstruction: spec
        ? spec.setupRule
        : 'Confirm clear sightline and keep walkway unobstructed on both flanks.',
    });
  }

  // Order downstream -> upstream by callout role (Gantries / Throat -> Splitters -> Metering Chicanes -> Entry)
  const priorityOrder = (c: string) =>
    c.startsWith('G') ? 1 : c.startsWith('A') ? 2 : c.startsWith('D') ? 3 : c === 'M0' ? 5 : 4;
  layoutRows.sort((a, b) => priorityOrder(a.calloutId) - priorityOrder(b.calloutId));

  const safeThresholdPeople = safeCapacity?.maxSafeThreshold ?? Math.min(targetDemand, 750);
  const comfortableCapacityPeople = safeCapacity?.comfortableCapacity ?? Math.round(safeThresholdPeople * 0.6);

  // Dynamically filter hardware rules in Phase 3 strictly to gear present in BOM / layoutRows
  const deployedHwIds = new Set<HardwareId>();
  for (const item of bom) deployedHwIds.add(item.hardwareId);
  for (const row of layoutRows) {
    if (row.hardwareId) deployedHwIds.add(row.hardwareId);
  }

  const phase3Bullets: string[] = [];
  if (deployedHwIds.has('overhead_truss')) {
    phase3Bullets.push(`[Truss Banners] ${HARDWARE_CATALOG.overhead_truss.setupRule}`);
  }
  if (deployedHwIds.has('directional_marshal')) {
    phase3Bullets.push(`[Marshals] ${HARDWARE_CATALOG.directional_marshal.setupRule}`);
  }
  if (deployedHwIds.has('anti_crush_stage')) {
    phase3Bullets.push(`[5 kN/m Stage Barriers] ${HARDWARE_CATALOG.anti_crush_stage.setupRule}`);
  }
  if (deployedHwIds.has('water_barrier')) {
    phase3Bullets.push(`[Water-Filled Barriers] ${HARDWARE_CATALOG.water_barrier.setupRule}`);
  }
  if (deployedHwIds.has('steel_barricade')) {
    phase3Bullets.push(`[Steel Barricades] ${HARDWARE_CATALOG.steel_barricade.setupRule}`);
  }
  if (deployedHwIds.has('stanchion_belt')) {
    phase3Bullets.push(`[Belt Stanchions] ${HARDWARE_CATALOG.stanchion_belt.setupRule}`);
  }
  if (deployedHwIds.has('tables_planters')) {
    phase3Bullets.push(`[Tables / Planters] ${HARDWARE_CATALOG.tables_planters.setupRule}`);
  }
  if (deployedHwIds.has('cones_tape')) {
    phase3Bullets.push(`[Cones + Caution Tape] ${HARDWARE_CATALOG.cones_tape.setupRule}`);
  }
  if (phase3Bullets.length === 0) {
    phase3Bullets.push(
      'No rigid physical barriers required in current run. Maintain painted directional floor chevrons and keep all main egress lanes completely clear.'
    );
  }

  const phases: DeploymentPhase[] = [
    {
      phaseNumber: 1,
      title: 'Phase 1 — Pre-Setup Verification & Anchor Datum',
      summary: 'Establish physical Zero Point and confirm blueprint tape calibration before staging gear.',
      bullets: [
        `Zero Point (Anchor Datum): Mark chalk datum directly at ${anchorDatum.label}. All tape-measure offsets in Phase 2 radiate from this point.`,
        primaryThroatWidthM !== null
          ? `Throat Verification: Pull laser/steel tape across primary structural pinch; verify ${formatLength(primaryThroatWidthM, unitSystem, 1)} (±0.2 m / ±8 in) clear width before placing barriers.`
          : 'Perimeter Verification: Confirm open concourse clear span and unobstructed exit sightlines before marking lines.',
        'Walk all emergency egress corridors end-to-end and verify floor surface is dry and debris-free.',
      ],
    },
    {
      phaseNumber: 2,
      title: 'Phase 2 — Floor Marking Layout Table (Tape-Measure Offsets)',
      summary: `${layoutRows.length} marked stations anchored from ${anchorDatum.label} (no raw grid indices).`,
      bullets:
        layoutRows.length > 0
          ? layoutRows.map(
              (r) =>
                `[${r.calloutId}] ${r.hardwareName} (${r.unitCount}× · ${
                  r.modularLengthM > 0 ? formatLengthCompact(r.modularLengthM, unitSystem, 1) : 'Point Station'
                }) @ ${r.anchorOffsetDesc} · ${r.wallClearanceDesc} · Angle ${r.angleDeg}°`
            )
          : [
              'Flow Nominal / Operational Hold Only: Mark entry queue hold line 6 m upstream of main concourse doors; no internal floor obstructions required.',
            ],
    },
    {
      phaseNumber: 3,
      title: 'Phase 3 — Hardware-Specific Installation Order (Downstream → Upstream)',
      summary: 'Stage downstream signage and bypass flank portals first, working upstream toward entry gates.',
      bullets: phase3Bullets,
    },
    {
      phaseNumber: 4,
      title: 'Phase 4 — Mandatory Clearance & Fire-Safety Walk Test',
      summary: 'Supervisor physical sign-off required prior to opening venue doors.',
      bullets: [
        `Complete every mandatory life-safety walk item with a rolling wheel or ${formatLength(1.8, unitSystem, 1)} spacer gauge.`,
      ],
      checklist: [
        `[ ] Verified >= ${formatLength(1.8, unitSystem, 1)} open clear flank passage around every splitter, chicane, and gantry leg.`,
        '[ ] All outward-swinging emergency exit leaves, fire extinguishers, hose reels, and ADA ramps 100% unobstructed.',
        '[ ] Rigid barrier feet, interlocking hooks, truss ballast weights, or water plugs locked and inspected.',
        ...(deployedHwIds.has('stanchion_belt') || deployedHwIds.has('cones_tape')
          ? ['[ ] Verified all belt stanchions and tape dividers sit strictly upstream in < 2.5 ppl/m² open concourse zones.']
          : []),
      ],
    },
    {
      phaseNumber: 5,
      title: 'Phase 5 — Live Gate-Hold Contingency Protocol',
      summary: `Redline threshold calibrated at ${safeThresholdPeople.toLocaleString()} occupants (< 3.5 ppl/m² ceiling).`,
      bullets: [
        `Gate-Hold Trigger: Radio "HOLD OUTER ENTRY" to pause perimeter turnstiles for 3–5 minutes immediately if live occupancy reaches ${safeThresholdPeople.toLocaleString()} occupants (Comfortable target: ${comfortableCapacityPeople.toLocaleString()}).`,
        'Back-Up Trigger: If entry queues stall past upstream metering point M1/A1 or central throat speed drops below slow shuffle (< 0.4 m/s), dispatch roving marshals to wave excess stream cleanly toward outer bypass portals.',
      ],
    },
    {
      phaseNumber: 6,
      title: 'Phase 6 — Teardown Sequence',
      summary: 'Reverse installation strictly after crowd density dissipates.',
      bullets: [
        `Occupancy Gate: Wait until live hall headcount falls below 10% of peak (< ~${Math.max(25, Math.round(safeThresholdPeople * 0.1)).toLocaleString()} occupants) before removing any hardware.`,
        'Strike Order (Upstream → Downstream): Lower overhead banners/trusses only when aisle is clear, unhook steel bridge-foot panels, drain water-filled jersey barriers to floor drains/pumps, and coil retractable belt stanchions last.',
      ],
    },
  ];

  return {
    venueName: grid.name,
    anchorDatum,
    primaryThroatWidthM,
    layoutRows,
    bom,
    phases,
    safeThresholdPeople,
    comfortableCapacityPeople,
    disclaimer: PROCUREMENT_DISCLOSURE,
    vendorLastVerified: VENDOR_LAST_VERIFIED_DATE,
  };
}
