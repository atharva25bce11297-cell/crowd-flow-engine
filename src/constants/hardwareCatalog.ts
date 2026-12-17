import { BudgetTier, HardwareBomLine, HardwareId, RerouteDirective } from '../types';

export interface HardwareSpec {
  id: HardwareId;
  name: string;
  shortName: string;
  unitLengthM: number;
  maxSafeDensityPplM2: number;
  /** True when the ceiling is strict `< limit` (e.g. stanchions < 2.5, cones < 1.8) */
  strictExclusiveCeiling: boolean;
  structuralRatingLabel: string;
  rentUsdPerDay: number | null;
  rentInrPerDay: number | null;
  buyUsd: number | null;
  buyInr: number | null;
  isOwnedDefault?: boolean;
  variantNote?: string;
  setupRule: string;
  budgetTiers: BudgetTier[];
}

export const HARDWARE_CATALOG: Record<HardwareId, HardwareSpec> = {
  stanchion_belt: {
    id: 'stanchion_belt',
    name: 'Retractable Belt Stanchions ("Q-Managers")',
    shortName: 'Belt Stanchions',
    unitLengthM: 2.0,
    maxSafeDensityPplM2: 2.5,
    strictExclusiveCeiling: true,
    structuralRatingLabel: '< 2.5 ppl/m² (Tip-over limit)',
    rentUsdPerDay: 8,
    rentInrPerDay: 200,
    buyUsd: 95,
    buyInr: 1900,
    variantNote: '2.0 m belt span · Weighted base',
    setupRule: 'Space posts at <= 2.0 m intervals; strictly keep out of zones >= 2.5 ppl/m² (tip-over hazard).',
    budgetTiers: ['low_cost', 'mid_venue', 'high_capex'],
  },
  cones_tape: {
    id: 'cones_tape',
    name: 'Weighted Traffic Cones + Caution Tape',
    shortName: 'Cones + Tape',
    unitLengthM: 2.0,
    maxSafeDensityPplM2: 1.8,
    strictExclusiveCeiling: true,
    structuralRatingLabel: '< 1.8 ppl/m² (Advisory only)',
    rentUsdPerDay: 3,
    rentInrPerDay: 80,
    buyUsd: 18,
    buyInr: 450,
    variantNote: '2.0 m ribbon span · Visual lane guide',
    setupRule: 'Advisory visual divider only; deploy strictly in free-flow lanes < 1.8 ppl/m² with weighted cone collars.',
    budgetTiers: [],
  },
  tables_planters: {
    id: 'tables_planters',
    name: 'Weighted Tables / Structural Planters (BYOI)',
    shortName: 'Weighted Tables / Planters',
    unitLengthM: 1.8,
    maxSafeDensityPplM2: 2.5,
    strictExclusiveCeiling: true,
    structuralRatingLabel: '< 2.5 ppl/m² (Upstream centerline)',
    rentUsdPerDay: 0,
    rentInrPerDay: 0,
    buyUsd: 0,
    buyInr: 0,
    isOwnedDefault: true,
    variantNote: '1.8 m improvised module · Zero rental cost',
    setupRule: 'Ballast tables or planters cleanly along upstream centerline (< 2.5 ppl/m²); lock folding legs before crowd arrival.',
    budgetTiers: [],
  },
  steel_barricade: {
    id: 'steel_barricade',
    name: 'Interlocking Galvanized Steel Barricades (Bridge Feet)',
    shortName: 'Steel Barricades',
    unitLengthM: 2.0,
    maxSafeDensityPplM2: 4.5,
    strictExclusiveCeiling: false,
    structuralRatingLabel: '<= 4.5 ppl/m² (Bridge-foot interlock)',
    rentUsdPerDay: 25,
    rentInrPerDay: 650,
    buyUsd: 115,
    buyInr: 4800,
    variantNote: '2.0 m modular unit (2.5 m US variant)',
    setupRule: 'Pin and lock male/female side hooks in unbroken runs; orient flat bridge feet perpendicular to pedestrian stream.',
    budgetTiers: ['low_cost', 'mid_venue', 'high_capex'],
  },
  water_barrier: {
    id: 'water_barrier',
    name: 'Water-Filled LLDPE/HDPE Jersey Barriers',
    shortName: 'Water-Filled Barriers',
    unitLengthM: 1.5,
    maxSafeDensityPplM2: 4.5,
    strictExclusiveCeiling: false,
    structuralRatingLabel: '<= 4.5 ppl/m² (Ballasted HDPE)',
    rentUsdPerDay: 40,
    rentInrPerDay: 800,
    buyUsd: 180,
    buyInr: 3500,
    variantNote: '1.5 m module (1.0–2.0 m interlocking)',
    setupRule: 'Position empty shells to exact layout marks first, pin interlocks, then fill to full rated water ballast and seal caps.',
    budgetTiers: ['mid_venue', 'high_capex'],
  },
  anti_crush_stage: {
    id: 'anti_crush_stage',
    name: 'Anti-Crush Aluminum Stage Barriers (5 kN/m)',
    shortName: '5 kN/m Stage Barriers',
    unitLengthM: 1.0,
    maxSafeDensityPplM2: Infinity,
    strictExclusiveCeiling: false,
    structuralRatingLabel: '> 4.5 ppl/m² (5 kN/m rated)',
    rentUsdPerDay: 65,
    rentInrPerDay: 2500,
    buyUsd: null,
    buyInr: null,
    variantNote: '1.0 m high-load aluminum panels',
    setupRule: 'Bolt deck plates flush, lock front anti-tip gussets toward oncoming pressure, and inspect drop pins before opening.',
    budgetTiers: ['high_capex'],
  },
  directional_marshal: {
    id: 'directional_marshal',
    name: 'High-Vis Human Marshal + Pole Sign',
    shortName: 'Human Marshals',
    unitLengthM: 0,
    maxSafeDensityPplM2: Infinity,
    strictExclusiveCeiling: false,
    structuralRatingLabel: 'Any density · 0 m footprint',
    rentUsdPerDay: 120,
    rentInrPerDay: 1500,
    buyUsd: null,
    buyInr: null,
    variantNote: 'Point wayfinding station + high-vis pole',
    setupRule: 'Station 6–8 m upstream of divergence splits with >= 2.2 m pole clearance and radio channel parity.',
    budgetTiers: ['low_cost', 'mid_venue', 'high_capex'],
  },
  overhead_truss: {
    id: 'overhead_truss',
    name: 'Rented Aluminum Goalpost Truss + Directional Banner',
    shortName: 'Goalpost Truss Banners',
    unitLengthM: 4.0,
    maxSafeDensityPplM2: Infinity,
    strictExclusiveCeiling: false,
    structuralRatingLabel: 'Any density · >= 2.4 m clear span',
    rentUsdPerDay: 180,
    rentInrPerDay: 8500,
    buyUsd: null,
    buyInr: null,
    variantNote: '4.0 m span · Overhead wayfinding truss',
    setupRule: 'Ballast truss baseplates clear of clear aisle (>= 1.8 m); verify minimum 2.4 m underside headroom above floor.',
    budgetTiers: ['mid_venue', 'high_capex'],
  },
};

export const BUDGET_TIER_META: Record<
  BudgetTier,
  { label: string; shortLabel: string; summary: string }
> = {
  low_cost: {
    label: 'Low Cost / Campus Rental',
    shortLabel: 'Low Cost',
    summary: 'Steel barricades (2.0m), upstream belt stanchions (<2.5 ppl/m²), human marshals.',
  },
  mid_venue: {
    label: 'Mid Cost / Commercial Venue',
    shortLabel: 'Mid Venue',
    summary: 'Adds 1.5m water-filled HDPE barriers + 4.0m goalpost truss directional banners.',
  },
  high_capex: {
    label: 'High Load / Stadium CapEx',
    shortLabel: 'High Load',
    summary: 'Unlocks 5 kN/m anti-crush aluminum barriers (>4.5 ppl/m²) and permanent gantries.',
  },
};

export const PHYSICAL_BARRIER_PRIORITY: HardwareId[] = [
  'anti_crush_stage',
  'water_barrier',
  'steel_barricade',
  'stanchion_belt',
  'tables_planters',
  'cones_tape',
];

export function isHardwareSafeAtDensity(id: HardwareId, densityPplM2: number): boolean {
  const spec = HARDWARE_CATALOG[id];
  if (!Number.isFinite(spec.maxSafeDensityPplM2)) return true;
  return spec.strictExclusiveCeiling
    ? densityPplM2 < spec.maxSafeDensityPplM2
    : densityPplM2 <= spec.maxSafeDensityPplM2;
}

export function getAllowedHardwareForBudget(tier: BudgetTier): HardwareId[] {
  return (Object.keys(HARDWARE_CATALOG) as HardwareId[]).filter((id) =>
    HARDWARE_CATALOG[id].budgetTiers.includes(tier)
  );
}

/**
 * Snaps a target physical span (meters) cleanly to exact commercial modular unit multiples
 * (1.0 m, 1.5 m, 1.8 m, 2.0 m) so zero custom cut barriers are ever required.
 */
export function snapSpanToModularUnits(
  spanMeters: number,
  unitLengthM: number,
  minUnits = 1
): { unitCount: number; modularLengthM: number } {
  if (unitLengthM <= 0) {
    return { unitCount: Math.max(1, minUnits), modularLengthM: 0 };
  }
  const unitCount = Math.max(minUnits, Math.round(spanMeters / unitLengthM));
  return {
    unitCount,
    modularLengthM: Number((unitCount * unitLengthM).toFixed(2)),
  };
}

/**
 * Selects the strongest safe physical barrier allowed under the active budget tier or BYOI stock
 * for a zone experiencing `zoneDensityPplM2`. Returns null when no allowed barrier meets safety limits.
 */
export function selectSafeBarrierForZone(
  zoneDensityPplM2: number,
  options: {
    budgetTier: BudgetTier;
    preferLightGuide?: boolean;
    forbidLightBarriers?: boolean;
    availableInventory?: Partial<Record<HardwareId, number>>;
    requiredUnits?: number;
  }
): HardwareId | null {
  const minUnitsNeeded = options.requiredUnits ?? 1;
  const order: HardwareId[] =
    options.preferLightGuide && !options.forbidLightBarriers
      ? ['stanchion_belt', 'steel_barricade', 'water_barrier', 'anti_crush_stage', 'tables_planters', 'cones_tape']
      : ['anti_crush_stage', 'water_barrier', 'steel_barricade', 'stanchion_belt', 'tables_planters', 'cones_tape'];

  for (const id of order) {
    if (
      options.forbidLightBarriers &&
      (id === 'stanchion_belt' || id === 'cones_tape' || id === 'tables_planters')
    ) {
      continue;
    }
    if (!isHardwareSafeAtDensity(id, zoneDensityPplM2)) continue;
    if (options.availableInventory) {
      const remaining = options.availableInventory[id] ?? 0;
      if (remaining < minUnitsNeeded) continue;
      return id;
    }
    if (HARDWARE_CATALOG[id].budgetTiers.includes(options.budgetTier)) {
      return id;
    }
  }
  return null;
}

/**
 * Aggregates an itemized Bill of Materials (BOM) directly from deployed or manually placed directives.
 */
export function buildBomFromDirectives(directives: RerouteDirective[]): HardwareBomLine[] {
  const counts = new Map<HardwareId, number>();
  const callouts = new Map<HardwareId, Set<string>>();

  for (const d of directives) {
    if (!d.hardwareId) continue;
    const qty = Math.max(1, d.unitCount ?? 1);
    counts.set(d.hardwareId, (counts.get(d.hardwareId) ?? 0) + qty);
    let set = callouts.get(d.hardwareId);
    if (!set) {
      set = new Set<string>();
      callouts.set(d.hardwareId, set);
    }
    if (d.calloutId) set.add(d.calloutId);
  }

  const bom: HardwareBomLine[] = [];
  for (const [id, quantity] of counts.entries()) {
    const spec = HARDWARE_CATALOG[id];
    bom.push({
      hardwareId: id,
      name: spec.name,
      unitLengthM: spec.unitLengthM,
      quantity,
      structuralRatingLabel: spec.structuralRatingLabel,
      calloutIds: Array.from(callouts.get(id) ?? []),
      rentUsdSubtotal: spec.rentUsdPerDay !== null ? spec.rentUsdPerDay * quantity : null,
      rentInrSubtotal: spec.rentInrPerDay !== null ? spec.rentInrPerDay * quantity : null,
      buyUsdSubtotal: spec.buyUsd !== null ? spec.buyUsd * quantity : null,
      buyInrSubtotal: spec.buyInr !== null ? spec.buyInr * quantity : null,
    });
  }
  return bom;
}
