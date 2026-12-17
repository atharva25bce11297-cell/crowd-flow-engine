export type UiThemeMode = 'dark' | 'print';

export interface WarmConcretePalette {
  mode: UiThemeMode;
  bgStage: string;
  bgPanelSolid: string;
  bgRecessedSolid: string;
  borderHex: string;
  textPrimary: string;
  textMuted: string;
  actionPrimary: string;
  actionPrimaryText: string;
  wallBody: string;
  wallCap: string;
  thermalSafe: string;
  thermalWarn: string;
  thermalCrush: string;
  floorSurface: string;
  gridMinor: string;
  gridMajor: string;
  keyLightColor: string;
  keyLightIntensity: number;
  rimLightColor: string;
  rimLightIntensity: number;
  ambientIntensity: number;
}

export const THEME_TOKENS: Record<UiThemeMode, WarmConcretePalette> = {
  dark: {
    mode: 'dark',
    bgStage: '#11100F',
    bgPanelSolid: '#1A1917',
    bgRecessedSolid: '#24221F',
    borderHex: '#45413B',
    textPrimary: '#F4F1EA',
    textMuted: '#A8A29E',
    actionPrimary: '#F4F1EA',
    actionPrimaryText: '#11100F',
    wallBody: '#363C47',
    wallCap: '#4B5363',
    thermalSafe: '#2DD4BF',
    thermalWarn: '#FBBF24',
    thermalCrush: '#F06430',
    floorSurface: '#1D2128',
    gridMinor: '#2E3440',
    gridMajor: '#3B4252',
    keyLightColor: '#FFF3E0',
    keyLightIntensity: 1.65,
    rimLightColor: '#CBD5E1',
    rimLightIntensity: 0.55,
    ambientIntensity: 0.45,
  },
  print: {
    mode: 'print',
    bgStage: '#F7F5F0',
    bgPanelSolid: '#FAF8F4',
    bgRecessedSolid: '#ECE8DF',
    borderHex: '#C7C1B5',
    textPrimary: '#18181B',
    textMuted: '#57534E',
    actionPrimary: '#18181B',
    actionPrimaryText: '#F7F5F0',
    wallBody: '#C7C1B5',
    wallCap: '#1E1D1A',
    thermalSafe: '#0F766E',
    thermalWarn: '#B45309',
    thermalCrush: '#C2410C',
    floorSurface: '#EDE9DF',
    gridMinor: '#DDD7CA',
    gridMajor: '#C9C2B3',
    keyLightColor: '#FFF3E0',
    keyLightIntensity: 1.4,
    rimLightColor: '#CBD5E1',
    rimLightIntensity: 0.42,
    ambientIntensity: 0.56,
  },
};

const TWIN_THEME_STORAGE_KEY = 'crowdflow_twin_theme_v2';

export function readInitialUiTheme(): UiThemeMode {
  if (typeof window === 'undefined') return 'print';
  try {
    const saved = window.localStorage.getItem(TWIN_THEME_STORAGE_KEY);
    if (saved === 'dark' || saved === 'print') return saved;
  } catch {
    // ignore storage restriction
  }
  return 'print';
}

export function applyDomTheme(mode: UiThemeMode): void {
  if (typeof document !== 'undefined') {
    document.documentElement.setAttribute('data-theme', mode);
  }
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(TWIN_THEME_STORAGE_KEY, mode);
    } catch {
      // ignore storage restriction
    }
  }
}
