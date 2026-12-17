import { ThroatAnalysis } from '../../engine/throatAnalyzer';

export type DrawTool =
  | 'SELECT'
  | 'WALL'
  | 'EXIT'
  | 'ENTRY'
  | 'BARRICADE'
  | 'TURNSTILE'
  | 'MEASURE'
  | 'CROWD'
  | 'ERASE';

export type FlowScenario = 'CONTINUOUS_INFLOW' | 'AREA_CROWD';
export type WavePattern = 'STEADY' | 'PULSE_BURST';

export interface SetupValidationState {
  isValid: boolean;
  entryCount: number;
  exitCount: number;
  crowdCellCount: number;
  barricadeCount: number;
  turnstileCount: number;
  totalFloorAreaM2: number;
  walkableAreaM2: number;
  estimatedPeakDensity: number;
  minThroat: ThroatAnalysis | null;
  blockingReason: string | null;
}

export interface SetupWorkbenchProps {
  onBackToLanding: () => void;
  onOpenMyVenues: () => void;
  onLaunchSimulation: () => void;
  onSaveLayout: () => Promise<void>;
}
