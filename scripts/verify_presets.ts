import { VENUE_PRESETS } from '../src/presets/venues';
import { analyzeLiveThroats } from '../src/ui/setup/LiveThroatAnalyzer';
import { analyzeStructuralThroat } from '../src/engine/throatAnalyzer';

const COMMERCIAL_FOUR = [
  'railway-platform-fob',
  'political-rally-ground',
  'festival-shrine-turn',
  'central-pinch',
  'stadium-plaza',
  'festival-lturn',
  'expo-maze',
];

let failed = false;

console.log('=== CrowdFlow Preset Geometry & BFS Connectivity Verification ===');

for (const preset of VENUE_PRESETS) {
  const live = analyzeLiveThroats(preset, 1200, 90);
  const throat = analyzeStructuralThroat(preset);
  const narrowestPassageMeters = throat?.minThroatMeters ?? null;
  const isCommercial = COMMERCIAL_FOUR.includes(preset.id);
  const isStructured = preset.id !== 'blank-canvas';

  const passEnclosure = live.perimeterEnclosed;
  const passConnectivity = live.allExitsReachable;
  const passThroat = isStructured
    ? narrowestPassageMeters !== null && narrowestPassageMeters >= 1.2
    : true;

  const ok = passEnclosure && passConnectivity && passThroat;
  if (!ok) failed = true;

  console.log(
    `${ok ? 'PASS' : 'FAIL'} | ${preset.id.padEnd(20)} | enclosed=${String(passEnclosure).padEnd(5)} | bfsExit=${String(passConnectivity).padEnd(5)} | narrowest=${
      narrowestPassageMeters !== null ? `${narrowestPassageMeters.toFixed(1)}m` : 'Open Floor'
    }${isCommercial ? ' [COMMERCIAL]' : ''}`
  );
}

for (const reqId of COMMERCIAL_FOUR) {
  if (!VENUE_PRESETS.some((p) => p.id === reqId)) {
    console.error(`FAIL | Missing required commercial preset: ${reqId}`);
    failed = true;
  }
}

if (failed) {
  console.error('Preset geometry verification FAILED.');
  process.exit(1);
}

console.log('All preset venues passed BFS exit connectivity and throat width checks.');
