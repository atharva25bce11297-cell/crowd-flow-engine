import { CellType, VenueGrid } from '../types';

const COLS = 80;
const ROWS = 52;

function createBlankGrid(id: string, name: string, widthMeters: number): VenueGrid {
  const cells = new Uint8Array(COLS * ROWS);
  for (let x = 0; x < COLS; x++) {
    cells[x] = CellType.WALL;
    cells[(ROWS - 1) * COLS + x] = CellType.WALL;
  }
  for (let z = 0; z < ROWS; z++) {
    cells[z * COLS] = CellType.WALL;
    cells[z * COLS + (COLS - 1)] = CellType.WALL;
  }
  return { id, name, cols: COLS, rows: ROWS, widthMeters, cells };
}

function fillRect(
  cells: Uint8Array,
  x0: number,
  z0: number,
  x1: number,
  z1: number,
  type: CellType
): void {
  const minX = Math.max(0, Math.min(x0, x1));
  const maxX = Math.min(COLS - 1, Math.max(x0, x1));
  const minZ = Math.max(0, Math.min(z0, z1));
  const maxZ = Math.min(ROWS - 1, Math.max(z0, z1));
  for (let z = minZ; z <= maxZ; z++) {
    for (let x = minX; x <= maxX; x++) {
      cells[z * COLS + x] = type;
    }
  }
}

/** Map 1 (Flagship Default): Railway Platform & FOB Interchange (1,400 surge, 3.2m FOB stair mouth + relief wing) */
function buildRailwayPlatformFob(): VenueGrid {
  const grid = createBlankGrid(
    'railway-platform-fob',
    'Railway Platform & FOB Interchange',
    64
  );
  grid.isCounterflow = true;
  const { cells } = grid;

  // Dual platform train-arrival discharge zones aligned with the central 3.2m FOB stair axis (0.8m/cell)
  fillRect(cells, 12, 13, 15, 22, CellType.SPAWN);
  fillRect(cells, 12, 29, 15, 38, CellType.SPAWN);

  // Train boarding doors (West platform bays) + opposing FOB boarding arrival counter-stream (East)
  fillRect(cells, 2, 15, 3, 18, CellType.EXIT);
  fillRect(cells, 2, 33, 3, 36, CellType.EXIT);
  fillRect(cells, 73, 21, 74, 24, CellType.SPAWN);
  fillRect(cells, 73, 27, 74, 30, CellType.SPAWN);

  // Primary center Foot Overbridge exit + underutilized North/South outer relief stairs
  fillRect(cells, 76, 21, 77, 30, CellType.EXIT);
  fillRect(cells, 76, 2, 77, 6, CellType.EXIT);
  fillRect(cells, 76, 45, 77, 49, CellType.EXIT);

  // Central FOB stair enclosure creating a 3.2m (4-cell @ 0.8m/cell: z=24..27) bottleneck mouth
  fillRect(cells, 46, 15, 56, 23, CellType.WALL);
  fillRect(cells, 46, 28, 56, 36, CellType.WALL);

  // Upstream ticketing/pillar obstructions creating approach interference while leaving wide clear relief stairs
  fillRect(cells, 26, 16, 28, 18, CellType.WALL);
  fillRect(cells, 26, 33, 28, 35, CellType.WALL);

  grid.theme = {
    mode: 'DEFAULT_URBAN',
    pavementColor: '#8E97A2',
    buildingColor: '#B8947C',
    rooftopColor: '#525861',
  };
  return grid;
}

/** Map 2: Political Rally & Public Speech Ground (32m x 24m open maidan, 1,800 egress, central road gate + relief) */
function buildPoliticalRallyGround(): VenueGrid {
  const grid = createBlankGrid(
    'political-rally-ground',
    'Political Rally & Public Speech Ground',
    48
  );
  const { cells } = grid;

  // Elevated Front Stage & VIP security barricade enclosure (West apron, 0.6m/cell -> 48m x 31.2m venue)
  fillRect(cells, 1, 8, 8, 43, CellType.WALL);

  // Post-speech egress surge distributed across wide 32m x 24m open rally maidan (x=10..62 is 31.8m, z=6..45 is 24.0m)
  fillRect(cells, 11, 10, 42, 41, CellType.SPAWN);

  // Central Main-Road Exit Gate + underused North/South outer relief gates
  fillRect(cells, 76, 20, 77, 30, CellType.EXIT);
  fillRect(cells, 76, 3, 77, 7, CellType.EXIT);
  fillRect(cells, 76, 44, 77, 48, CellType.EXIT);

  // Mid-field AV/sound control towers
  fillRect(cells, 46, 15, 48, 18, CellType.WALL);
  fillRect(cells, 46, 33, 48, 36, CellType.WALL);

  // Perimeter security gatehouse cheeks pinching the direct Main-Road throat to 3.0m (z=23..27 @ 0.6m/cell)
  fillRect(cells, 63, 10, 66, 22, CellType.WALL);
  fillRect(cells, 63, 28, 66, 41, CellType.WALL);

  grid.theme = {
    mode: 'DEFAULT_URBAN',
    pavementColor: '#979E95',
    buildingColor: '#C5B8A5',
    rooftopColor: '#4E565F',
  };
  return grid;
}

/** Map 3: Festival / Shrine 90-Degree Checkpoint Corridor (3.0m blind 90-deg corner, 1,100 surge + outer relief) */
function buildFestivalShrineTurn(): VenueGrid {
  const grid = createBlankGrid(
    'festival-shrine-turn',
    'Festival / Shrine 90° Checkpoint Corridor',
    48
  );
  const { cells } = grid;

  // Wide West approach plaza
  fillRect(cells, 2, 10, 4, 29, CellType.SPAWN);

  // South Security Exit & outer East relief exit apron
  fillRect(cells, 43, 48, 70, 49, CellType.EXIT);

  // Inner courtyard mass
  fillRect(cells, 1, 31, 38, 50, CellType.WALL);

  // Shrine / checkpoint enclosure forming a tight 3.0m (5 cells @ 0.6m/cell) 90-degree blind corner
  fillRect(cells, 26, 15, 48, 25, CellType.WALL);
  fillRect(cells, 44, 26, 48, 41, CellType.WALL);

  // Outer relief lane framing pier (keeps North/East relief corridor open >= 4.8m wide)
  fillRect(cells, 62, 16, 65, 19, CellType.WALL);

  grid.theme = {
    mode: 'DEFAULT_URBAN',
    pavementColor: '#9D9B93',
    buildingColor: '#C6A382',
    rooftopColor: '#5A4E46',
  };
  return grid;
}

/** Map 4: Grand Terminal Concourse (West-to-East central pinch + twin outer arcades) */
function buildGrandTerminalConcourse(): VenueGrid {
  const grid = createBlankGrid('central-pinch', 'Grand Terminal Concourse', 60);
  const { cells } = grid;

  fillRect(cells, 2, 7, 3, 15, CellType.SPAWN);
  fillRect(cells, 2, 20, 4, 31, CellType.SPAWN);
  fillRect(cells, 2, 36, 3, 44, CellType.SPAWN);

  fillRect(cells, 76, 10, 77, 19, CellType.EXIT);
  fillRect(cells, 76, 22, 77, 29, CellType.EXIT);
  fillRect(cells, 76, 32, 77, 41, CellType.EXIT);

  fillRect(cells, 12, 13, 14, 15, CellType.WALL);
  fillRect(cells, 12, 36, 14, 38, CellType.WALL);

  fillRect(cells, 24, 12, 55, 14, CellType.WALL);
  fillRect(cells, 24, 37, 55, 39, CellType.WALL);

  fillRect(cells, 30, 15, 49, 22, CellType.WALL);
  fillRect(cells, 30, 29, 49, 36, CellType.WALL);

  fillRect(cells, 24, 1, 25, 3, CellType.WALL);
  fillRect(cells, 54, 1, 55, 3, CellType.WALL);
  fillRect(cells, 24, 48, 25, 50, CellType.WALL);
  fillRect(cells, 54, 48, 55, 50, CellType.WALL);

  fillRect(cells, 63, 18, 65, 20, CellType.WALL);
  fillRect(cells, 63, 31, 65, 33, CellType.WALL);
  grid.theme = {
    mode: 'DEFAULT_URBAN',
    pavementColor: '#969EA8',
    buildingColor: '#C9BCA9',
    rooftopColor: '#5B6470',
  };
  return grid;
}

/** Map 2: Rail Foot-Overbridge Hub (Elevated central skybridge + outer skywalks) */
function buildRailwayOverbridgeHub(): VenueGrid {
  const grid = createBlankGrid('railway-overbridge', 'Rail Foot-Overbridge Hub', 64);
  const { cells } = grid;

  fillRect(cells, 2, 12, 3, 21, CellType.SPAWN);
  fillRect(cells, 2, 30, 3, 39, CellType.SPAWN);

  fillRect(cells, 76, 14, 77, 22, CellType.EXIT);
  fillRect(cells, 76, 29, 77, 37, CellType.EXIT);

  fillRect(cells, 1, 24, 10, 27, CellType.WALL);
  fillRect(cells, 22, 11, 57, 13, CellType.WALL);
  fillRect(cells, 22, 38, 57, 40, CellType.WALL);

  fillRect(cells, 32, 14, 46, 22, CellType.WALL);
  fillRect(cells, 32, 29, 46, 37, CellType.WALL);

  fillRect(cells, 17, 16, 18, 17, CellType.WALL);
  fillRect(cells, 17, 34, 18, 35, CellType.WALL);
  fillRect(cells, 62, 17, 63, 18, CellType.WALL);
  fillRect(cells, 62, 33, 63, 34, CellType.WALL);

  fillRect(cells, 22, 1, 23, 3, CellType.WALL);
  fillRect(cells, 56, 1, 57, 3, CellType.WALL);
  fillRect(cells, 22, 48, 23, 50, CellType.WALL);
  fillRect(cells, 56, 48, 57, 50, CellType.WALL);
  grid.theme = {
    mode: 'DEFAULT_URBAN',
    pavementColor: '#8F98A3',
    buildingColor: '#B8917B',
    rooftopColor: '#57534E',
  };
  return grid;
}

/** Map 3: Stadium Gatehouse Plaza (Turnstile choke + spacious outer concourses) */
function buildStadiumGatehousePlaza(): VenueGrid {
  const grid = createBlankGrid('stadium-plaza', 'Stadium Gatehouse Plaza', 75);
  const { cells } = grid;

  fillRect(cells, 2, 9, 3, 42, CellType.SPAWN);
  fillRect(cells, 76, 11, 77, 20, CellType.EXIT);
  fillRect(cells, 76, 31, 77, 40, CellType.EXIT);

  fillRect(cells, 13, 17, 15, 20, CellType.WALL);
  fillRect(cells, 13, 31, 15, 34, CellType.WALL);

  fillRect(cells, 25, 13, 54, 21, CellType.WALL);
  fillRect(cells, 25, 30, 54, 38, CellType.WALL);

  fillRect(cells, 35, 22, 44, 23, CellType.WALL);
  fillRect(cells, 35, 28, 44, 29, CellType.WALL);

  fillRect(cells, 25, 1, 26, 3, CellType.WALL);
  fillRect(cells, 53, 1, 54, 3, CellType.WALL);
  fillRect(cells, 25, 48, 26, 50, CellType.WALL);
  fillRect(cells, 53, 48, 54, 50, CellType.WALL);

  fillRect(cells, 63, 24, 66, 27, CellType.WALL);
  grid.theme = {
    mode: 'DEFAULT_URBAN',
    pavementColor: '#99A1AB',
    buildingColor: '#B5C0CC',
    rooftopColor: '#4E5866',
  };
  return grid;
}

/** Map 4: Metro Cross-Interchange Atrium (North-to-South vertical flow + East/West galleries) */
function buildMetroVerticalAtrium(): VenueGrid {
  const grid = createBlankGrid('metro-vertical', 'Metro Cross-Interchange Atrium', 58);
  const { cells } = grid;

  // North arrival gates -> South exit gates
  fillRect(cells, 16, 2, 63, 3, CellType.SPAWN);
  fillRect(cells, 18, 48, 61, 49, CellType.EXIT);

  // Horizontal mezzanine walls creating West gallery (x=2..13), Center escalator pinch (x=37..42), East gallery (x=66..77)
  fillRect(cells, 14, 17, 36, 20, CellType.WALL);
  fillRect(cells, 43, 17, 65, 20, CellType.WALL);

  // Inner escalator core cheeks
  fillRect(cells, 31, 21, 36, 30, CellType.WALL);
  fillRect(cells, 43, 21, 48, 30, CellType.WALL);

  // Lower concourse piers & outer gallery framing
  fillRect(cells, 14, 31, 30, 33, CellType.WALL);
  fillRect(cells, 49, 31, 65, 33, CellType.WALL);

  fillRect(cells, 1, 24, 3, 26, CellType.WALL);
  fillRect(cells, 76, 24, 78, 26, CellType.WALL);
  fillRect(cells, 24, 9, 26, 11, CellType.WALL);
  fillRect(cells, 53, 9, 55, 11, CellType.WALL);
  grid.theme = {
    mode: 'DEFAULT_URBAN',
    pavementColor: '#929AA5',
    buildingColor: '#C2B7A7',
    rooftopColor: '#525B66',
  };
  return grid;
}

/** Map 5: Festival L-Turn Promenade (West entry -> 90° bend -> South exit with outer bypass loop) */
function buildFestivalLTurn(): VenueGrid {
  const grid = createBlankGrid('festival-lturn', 'Festival L-Turn Promenade', 62);
  const { cells } = grid;

  // West entrance promenade
  fillRect(cells, 2, 8, 3, 25, CellType.SPAWN);
  // South festival stage egress
  fillRect(cells, 45, 48, 68, 49, CellType.EXIT);

  // Inner courtyard corner block forcing a tight L-turn pinch unless routed via North/East outer ring
  fillRect(cells, 1, 32, 34, 50, CellType.WALL);

  // Inner stage/vendor block creating the inner tight corner (z=16..26, x=28..42) vs wide outer boulevard
  fillRect(cells, 26, 15, 44, 27, CellType.WALL);

  // Narrow pinch near inner turn
  fillRect(cells, 35, 28, 38, 36, CellType.WALL);
  fillRect(cells, 45, 28, 48, 35, CellType.WALL);

  // Outer plaza columns
  fillRect(cells, 58, 12, 61, 15, CellType.WALL);
  fillRect(cells, 64, 28, 67, 31, CellType.WALL);
  grid.theme = {
    mode: 'DEFAULT_URBAN',
    pavementColor: '#9AA2AC',
    buildingColor: '#BE9D83',
    rooftopColor: '#57534E',
  };
  return grid;
}

/** Map 6: Expo Hall Twin-Portal Maze (Multi-pavilion exhibition floor with 4 staggered halls) */
function buildExpoTwinMaze(): VenueGrid {
  const grid = createBlankGrid('expo-maze', 'Expo Hall Twin-Portal Maze', 70);
  const { cells } = grid;

  fillRect(cells, 2, 10, 3, 41, CellType.SPAWN);
  fillRect(cells, 76, 7, 77, 15, CellType.EXIT);
  fillRect(cells, 76, 36, 77, 44, CellType.EXIT);

  // Staggered exhibition booths
  fillRect(cells, 16, 8, 24, 18, CellType.WALL);
  fillRect(cells, 16, 33, 24, 43, CellType.WALL);

  // Central registration choke block
  fillRect(cells, 34, 18, 45, 23, CellType.WALL);
  fillRect(cells, 34, 28, 45, 33, CellType.WALL);

  // Mid-east exhibition pavilions
  fillRect(cells, 54, 10, 62, 21, CellType.WALL);
  fillRect(cells, 54, 30, 62, 41, CellType.WALL);

  // Center-east info desk
  fillRect(cells, 66, 24, 68, 27, CellType.WALL);
  grid.theme = {
    mode: 'DEFAULT_URBAN',
    pavementColor: '#949CA6',
    buildingColor: '#BDB5AA',
    rooftopColor: '#475569',
  };
  return grid;
}

/** Map 7: Bidirectional Counterflow (Subway Interchange with opposing West & East commuter streams) */
function buildBidirectionalCounterflow(): VenueGrid {
  const grid = createBlankGrid('counterflow-sub', 'Bidirectional Counterflow (Subway Interchange)', 60);
  grid.isCounterflow = true;
  const { cells } = grid;

  // West bank: upper Spawn -> lower Exit; East bank: lower Spawn -> upper Exit so streams cross & braid in center
  fillRect(cells, 2, 10, 3, 21, CellType.SPAWN);
  fillRect(cells, 2, 30, 3, 41, CellType.EXIT);

  fillRect(cells, 76, 10, 77, 21, CellType.EXIT);
  fillRect(cells, 76, 30, 77, 41, CellType.SPAWN);

  // Structural metro platform columns framing the central collision plaza
  fillRect(cells, 18, 12, 21, 16, CellType.WALL);
  fillRect(cells, 18, 35, 21, 39, CellType.WALL);
  fillRect(cells, 58, 12, 61, 16, CellType.WALL);
  fillRect(cells, 58, 35, 61, 39, CellType.WALL);

  // Central concourse side kiosks forcing head-on commuter braiding through middle corridor
  fillRect(cells, 34, 1, 45, 13, CellType.WALL);
  fillRect(cells, 34, 38, 45, 50, CellType.WALL);

  grid.theme = {
    mode: 'DEFAULT_URBAN',
    pavementColor: '#8B94A1',
    buildingColor: '#1E2530',
    rooftopColor: '#CBD5E1',
  };
  return grid;
}

/** Map 8: Empty Canvas (Blank Floorplan drafting starter mat with default West Entry & East Exit) */
function buildEmptyBlankCanvas(): VenueGrid {
  const grid = createBlankGrid('blank-canvas', 'Empty Canvas (Blank Floorplan)', 60);
  const { cells } = grid;

  fillRect(cells, 2, 22, 3, 29, CellType.SPAWN);
  fillRect(cells, 76, 22, 77, 29, CellType.EXIT);

  grid.theme = {
    mode: 'DEFAULT_URBAN',
    pavementColor: '#8E96A3',
    buildingColor: '#1E2530',
    rooftopColor: '#CBD5E1',
  };
  return grid;
}

export interface PresetMetaInfo {
  difficulty: 'Standard' | 'High Surge' | 'Counterflow' | 'Sandbox';
  protocol: string;
  defaultDemand: number;
  defaultRatePerMin: number;
}

export const PRESET_META: Record<string, PresetMetaInfo> = {
  'railway-platform-fob': {
    difficulty: 'Counterflow',
    protocol: 'Dual platform surge into 3.2m FOB stair mouth + boarding counter-flow; deploy splitters to relieve central choke via outer stairs.',
    defaultDemand: 1400,
    defaultRatePerMin: 1120,
  },
  'political-rally-ground': {
    difficulty: 'High Surge',
    protocol: 'Post-speech 1,800-person maidan egress toward Main-Road Gate; place upstream V-splitter or marshals to activate outer relief gates.',
    defaultDemand: 1800,
    defaultRatePerMin: 1450,
  },
  'festival-shrine-turn': {
    difficulty: 'High Surge',
    protocol: '90-degree blind 3.0m security turn prone to corner-shear arching; deflect surge onto outer relief lane.',
    defaultDemand: 1100,
    defaultRatePerMin: 980,
  },
  'central-pinch': {
    difficulty: 'High Surge',
    protocol: 'Baseline peak-hour rush (>4.0 ppl/m²) through 4.5m central arcade pinch; deploy Adaptive Re-Routing to peel crowd into outer wings.',
    defaultDemand: 1850,
    defaultRatePerMin: 1320,
  },
  'railway-overbridge': {
    difficulty: 'High Surge',
    protocol: 'Toggle PANIC mode at bridge choke, then engage Auto-Fix to place upstream splitter.',
    defaultDemand: 1400,
    defaultRatePerMin: 1050,
  },
  'stadium-plaza': {
    difficulty: 'High Surge',
    protocol: 'Push Arrival Rate above 1,800/min, then deploy Tier-3 metering & bypass gantries.',
    defaultDemand: 1800,
    defaultRatePerMin: 1380,
  },
  'metro-vertical': {
    difficulty: 'Standard',
    protocol: 'Drop a Barrier inside center escalator throat to verify live flow-field rerouting.',
    defaultDemand: 1200,
    defaultRatePerMin: 900,
  },
  'festival-lturn': {
    difficulty: 'Standard',
    protocol: 'Use Draw Barrier Line to angle inner L-turn corner and cut crush pressure.',
    defaultDemand: 1150,
    defaultRatePerMin: 880,
  },
  'expo-maze': {
    difficulty: 'High Surge',
    protocol: 'Activate Area Crowd evacuation inside West halls and compare baseline vs Auto-Fix.',
    defaultDemand: 1400,
    defaultRatePerMin: 1020,
  },
  'counterflow-sub': {
    difficulty: 'Counterflow',
    protocol: 'Watch opposing commuter streams braid centrally, then deploy median V-splitter.',
    defaultDemand: 1200,
    defaultRatePerMin: 920,
  },
  'blank-canvas': {
    difficulty: 'Sandbox',
    protocol: 'Draft custom walls/corridors from scratch or test Draw Barrier Line at 60 FPS.',
    defaultDemand: 600,
    defaultRatePerMin: 480,
  },
};

export function getPresetDemandConfig(presetId: string): {
  crowdRange: [number, number];
  incomingRatePerMin: number;
} {
  const meta = PRESET_META[presetId];
  const demand = meta?.defaultDemand ?? 1200;
  const rate = meta?.defaultRatePerMin ?? 900;
  return {
    crowdRange: [Math.max(150, Math.round(demand * 0.3)), demand],
    incomingRatePerMin: rate,
  };
}

export const VENUE_PRESETS: VenueGrid[] = [
  buildRailwayPlatformFob(),
  buildPoliticalRallyGround(),
  buildFestivalShrineTurn(),
  buildGrandTerminalConcourse(),
  buildRailwayOverbridgeHub(),
  buildStadiumGatehousePlaza(),
  buildMetroVerticalAtrium(),
  buildFestivalLTurn(),
  buildExpoTwinMaze(),
  buildBidirectionalCounterflow(),
  buildEmptyBlankCanvas(),
];

export function cloneVenueGrid(grid: VenueGrid): VenueGrid {
  return {
    ...grid,
    cells: new Uint8Array(grid.cells),
    exteriorMask: grid.exteriorMask ? new Uint8Array(grid.exteriorMask) : undefined,
    theme: grid.theme
      ? {
          ...grid.theme,
          cellColors: grid.theme.cellColors ? new Uint8Array(grid.theme.cellColors) : undefined,
        }
      : undefined,
  };
}

export function renderPresetBlueprintPNG(preset: VenueGrid): string {
  const scale = 12;
  const canvas = document.createElement('canvas');
  canvas.width = preset.cols * scale;
  canvas.height = preset.rows * scale;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  ctx.fillStyle = '#F8FAFC';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 1;
  for (let x = 0; x <= preset.cols; x += 2) {
    ctx.beginPath();
    ctx.moveTo(x * scale, 0);
    ctx.lineTo(x * scale, canvas.height);
    ctx.stroke();
  }
  for (let z = 0; z <= preset.rows; z += 2) {
    ctx.beginPath();
    ctx.moveTo(0, z * scale);
    ctx.lineTo(canvas.width, z * scale);
    ctx.stroke();
  }

  ctx.fillStyle = '#CBD5E1';
  ctx.font = 'bold 18px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(preset.name.toUpperCase(), canvas.width / 2, canvas.height / 2 + 6);

  ctx.fillStyle = '#05080F';
  for (let z = 0; z < preset.rows; z++) {
    for (let x = 0; x < preset.cols; x++) {
      const cell = preset.cells[z * preset.cols + x];
      if (cell === CellType.WALL) {
        ctx.fillRect(x * scale, z * scale, scale, scale);
      }
    }
  }

  for (let z = 0; z < preset.rows; z++) {
    for (let x = 0; x < preset.cols; x++) {
      const cell = preset.cells[z * preset.cols + x];
      if (cell === CellType.SPAWN) {
        ctx.fillStyle = '#93C5FD';
        ctx.fillRect(x * scale + 2, z * scale + 2, scale - 4, scale - 4);
      } else if (cell === CellType.EXIT) {
        ctx.fillStyle = '#86EFAC';
        ctx.fillRect(x * scale + 2, z * scale + 2, scale - 4, scale - 4);
      }
    }
  }

  return canvas.toDataURL('image/png');
}
