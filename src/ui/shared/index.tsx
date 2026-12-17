import { LucideIcon } from 'lucide-react';
import { ButtonHTMLAttributes, Component, ErrorInfo, ReactNode } from 'react';
import { VENUE_PRESETS } from '../../presets/venues';
import { VenueProject } from '../../store/useProjectStore';
import { useSimStore } from '../../store/useSimStore';
import { CellType, NeuralXRaySnapshot } from '../../types';
import { formatLength } from '../../utils/units';
import { FloorLensSwitcher } from '../CommandHUD';
import { FruinLosMeter } from '../command/FruinLosMeter';
import { TelemetrySparkline } from '../command/TelemetrySparkline';

/* --------------------------------------------------------------------------
 * 0. WebGL Recovery / Unavailable Boundary (Redesign PRD §4 P0)
 * -------------------------------------------------------------------------- */
interface BoundaryState {
  hasError: boolean;
  message: string;
}

export class WebGLErrorBoundary extends Component<
  { children: ReactNode; fallback: (retry: () => void, message: string) => ReactNode },
  BoundaryState
> {
  state: BoundaryState = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): BoundaryState {
    return { hasError: true, message: error?.message || '3D graphics context unavailable' };
  }

  componentDidCatch(error: Error, _info: ErrorInfo) {
    this.setState({ hasError: true, message: error?.message || '3D WebGL error' });
  }

  retry = () => {
    this.setState({ hasError: false, message: '' });
  };

  render() {
    if (this.state.hasError) {
      return this.props.fallback(this.retry, this.state.message);
    }
    return this.props.children;
  }
}

/* --------------------------------------------------------------------------
 * 1. Button (Primary Charcoal, Thermal Action, Danger Outline, Ghost)
 * -------------------------------------------------------------------------- */
export type ButtonIntent = 'primary' | 'thermal' | 'danger' | 'ghost';

interface SharedButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  intent?: ButtonIntent;
  children: ReactNode;
}

export function Button({
  intent = 'primary',
  className = '',
  children,
  disabled,
  ...rest
}: SharedButtonProps) {
  const intentClass =
    intent === 'primary'
      ? 'action-primary text-[var(--action-primary-text)]'
      : intent === 'thermal'
      ? 'bg-[var(--accent-thermal)] text-[#F7F5F0] hover:opacity-95'
      : intent === 'danger'
      ? 'border border-[var(--status-fail)]/55 bg-[var(--status-fail-bg)]/60 text-[var(--status-fail)] hover:opacity-90'
      : 'well-concrete text-[var(--text-primary)] hover:border-[var(--border-strong)]';

  return (
    <button
      disabled={disabled}
      className={`inline-flex items-center justify-center gap-1.5 rounded-[4px] px-3 py-1.5 text-xs font-medium transition disabled:opacity-45 disabled:cursor-not-allowed ${intentClass} ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}

/* --------------------------------------------------------------------------
 * 2. AppRailNavItem
 * -------------------------------------------------------------------------- */
interface AppRailNavItemProps {
  icon: LucideIcon;
  label: string;
  active: boolean;
  onClick: () => void;
  title?: string;
}

export function AppRailNavItem({
  icon: Icon,
  label,
  active,
  onClick,
  title,
}: AppRailNavItemProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={active ? 'page' : undefined}
      title={title ?? label}
      className={`group relative w-full px-2.5 py-2 rounded-[4px] flex items-center gap-2.5 text-left transition ${
        active
          ? 'bg-[var(--accent-thermal)] text-[#FFFFFF] font-semibold shadow-sm'
          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-subtle)]'
      }`}
    >
      <Icon className="w-4 h-4 shrink-0" />
      <span className="text-xs leading-none truncate">{label}</span>
    </button>
  );
}

/* --------------------------------------------------------------------------
 * 3. ComplianceBadge (PASS / WARN / CRITICAL LOS F / DRAFT / NOT ASSESSED)
 * -------------------------------------------------------------------------- */
export type ComplianceVariant = 'PASS' | 'WARN' | 'FAIL' | 'DRAFT' | 'NOT_ASSESSED';

export function ComplianceBadge({
  variant,
  label,
}: {
  variant: ComplianceVariant;
  label: string;
}) {
  const cls =
    variant === 'PASS'
      ? 'bg-[var(--status-pass-bg)] text-[var(--status-pass)] border-[var(--status-pass)]/40'
      : variant === 'FAIL'
      ? 'bg-[var(--status-fail-bg)] text-[var(--status-fail)] border-[var(--status-fail)]/40'
      : variant === 'WARN'
      ? 'bg-[#D99B26]/15 text-[#B45309] dark:text-[#FBBF24] border-[#D99B26]/45'
      : 'well-concrete text-[var(--text-secondary)] border-[var(--border-hairline)]';

  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded-[2px] border text-[10px] font-mono font-semibold uppercase tracking-[0.06em] whitespace-nowrap ${cls}`}
    >
      {label}
    </span>
  );
}

/* --------------------------------------------------------------------------
 * 4. MetricReadout
 * -------------------------------------------------------------------------- */
export function MetricReadout({
  label,
  value,
  sublabel,
  tone = 'neutral',
}: {
  label: string;
  value: string;
  sublabel?: string;
  tone?: 'neutral' | 'safe' | 'warn' | 'fail';
}) {
  const valCls =
    tone === 'safe'
      ? 'text-[var(--status-pass)]'
      : tone === 'warn'
      ? 'text-[#D99B26]'
      : tone === 'fail'
      ? 'text-[var(--status-fail)]'
      : 'text-[var(--text-primary)]';

  return (
    <div className="p-2.5 rounded-[2px] well-concrete font-mono tabular-nums">
      <div className="text-[9.5px] uppercase tracking-[0.08em] text-[var(--text-muted)]">
        {label}
      </div>
      <div className={`text-sm font-semibold mt-0.5 ${valCls}`}>{value}</div>
      {sublabel && (
        <div className="text-[10px] text-[var(--text-secondary)] mt-0.5 truncate">{sublabel}</div>
      )}
    </div>
  );
}

/* --------------------------------------------------------------------------
 * 5–8. Named Exports Bridging Existing Core Instruments
 * -------------------------------------------------------------------------- */
export const FruinLosBar = FruinLosMeter;
export const SegmentedLensControl = FloorLensSwitcher;
export const TelemetrySparklineCard = TelemetrySparkline;

/* --------------------------------------------------------------------------
 * 9. VenuePortfolioCard
 * -------------------------------------------------------------------------- */
function MiniFloorplanThumb({ presetId }: { presetId: string }) {
  const preset = VENUE_PRESETS.find((p) => p.id === presetId) ?? VENUE_PRESETS[0];
  const { cols, rows, cells } = preset;
  const rects: Array<{ x: number; y: number; fill: string }> = [];

  for (let z = 0; z < rows; z += 2) {
    for (let x = 0; x < cols; x += 2) {
      const c = cells[z * cols + x];
      if (c === CellType.WALL) rects.push({ x, y: z, fill: '#78716C' });
      else if (c === CellType.EXIT) rects.push({ x, y: z, fill: '#0D9488' });
      else if (c === CellType.SPAWN) rects.push({ x, y: z, fill: '#D99B26' });
    }
  }

  return (
    <svg
      viewBox={`0 0 ${cols} ${rows}`}
      className="w-full h-24 rounded-[2px] border border-[var(--border-hairline)] bg-[var(--bg-surface-subtle)]"
      aria-label={`${preset.name} architectural schematic thumbnail`}
    >
      {rects.map((r, idx) => (
        <rect key={idx} x={r.x} y={r.y} width={2} height={2} fill={r.fill} />
      ))}
    </svg>
  );
}

export function VenuePortfolioCard({
  project,
  isActive,
  onLaunchTwin,
  onCompare,
  onEditStudio,
}: {
  project: VenueProject;
  isActive: boolean;
  onLaunchTwin: () => void;
  onCompare: () => void;
  onEditStudio: () => void;
}) {
  const latestScen = project.scenarios[project.scenarios.length - 1];
  const variant: ComplianceVariant =
    latestScen?.metrics.status === 'PASS'
      ? 'PASS'
      : latestScen?.metrics.status === 'FAIL'
      ? 'FAIL'
      : latestScen?.metrics.status === 'WARN'
      ? 'WARN'
      : 'DRAFT';

  const statusText =
    latestScen?.metrics.status === 'PASS'
      ? `PASS · RSET ${latestScen.metrics.rsetSec ?? '--'}s`
      : latestScen?.metrics.status === 'FAIL'
      ? `CRITICAL · LOS ${latestScen.metrics.worstLos}`
      : 'DRAFT';

  return (
    <article
      className={`rounded-[4px] panel-concrete p-5 flex flex-col justify-between gap-4 transition ${
        isActive ? 'border-[var(--accent-thermal)]' : ''
      }`}
    >
      <div className="space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-[var(--text-primary)]">
              {project.name}
            </h2>
            <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--text-secondary)] mt-1">
              <span className="px-2 py-0.5 rounded-[2px] well-concrete text-[var(--text-primary)] font-medium">
                {project.industry}
              </span>
              <span className="px-2 py-0.5 rounded-[2px] well-concrete font-mono tabular-nums">
                {project.scenarios.length} Scenarios
              </span>
              <span className="font-mono text-[11px] text-[var(--text-muted)] tabular-nums">
                {project.dimensionsLabel}
              </span>
            </div>
          </div>

          <ComplianceBadge variant={variant} label={statusText} />
        </div>

        <MiniFloorplanThumb presetId={project.presetId} />

        <div className="grid grid-cols-2 gap-2 text-[11px] font-mono">
          {project.scenarios.slice(0, 2).map((sc) => (
            <div key={sc.id} className="p-2 rounded-[2px] well-concrete truncate">
              <div className="text-[10px] text-[var(--text-muted)] truncate">{sc.name}</div>
              <div className="text-[var(--text-primary)] font-semibold mt-0.5 tabular-nums">
                {sc.metrics.peakDensity.toFixed(1)} ppl/m² · LOS {sc.metrics.worstLos}
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2 border-t border-[var(--border-hairline)]">
        <Button intent="primary" onClick={onLaunchTwin}>
          Launch 3D Twin
        </Button>
        <Button intent="ghost" onClick={onCompare}>
          Compare runs
        </Button>
        <Button intent="ghost" onClick={onEditStudio}>
          Edit in Studio
        </Button>
      </div>
    </article>
  );
}

/* --------------------------------------------------------------------------
 * 10. NeuralXRayCard (Accessible Textual Readout of Selected Agent X-Ray)
 * -------------------------------------------------------------------------- */
export function NeuralXRayCard({
  agentIdx,
  xray,
  onClear,
}: {
  agentIdx: number;
  xray: NeuralXRaySnapshot;
  onClear: () => void;
}) {
  const unitSystem = useSimStore((s) => s.unitSystem);
  const residualMag = Math.hypot(xray.residualAx, xray.residualAz);

  return (
    <div
      role="region"
      aria-label={`Neural X-Ray Inspection Agent ${agentIdx}`}
      className="pointer-events-auto w-[280px] rounded-[4px] panel-concrete p-3 space-y-2 text-[10.5px] font-mono shadow-lg"
    >
      <div className="flex items-center justify-between border-b border-[var(--border-hairline)] pb-1.5">
        <span className="font-semibold text-[var(--accent-thermal)]">
          NEURAL X-RAY · AGENT #{agentIdx}
        </span>
        <button
          type="button"
          onClick={onClear}
          className="px-1.5 py-0.5 rounded-[2px] well-concrete text-[var(--text-muted)] hover:text-[var(--text-primary)]"
          aria-label="Close Neural X-Ray card"
        >
          Close
        </button>
      </div>

      <div className="grid grid-cols-2 gap-1.5 tabular-nums">
        <div className="p-1.5 rounded-[2px] well-concrete">
          <div className="text-[9px] text-[var(--text-muted)]">SPEED / LOCAL ρ</div>
          <div className="font-semibold text-[var(--text-primary)]">
            {xray.speedMps.toFixed(2)} m/s · {xray.localDensity.toFixed(1)}/m²
          </div>
        </div>
        <div className="p-1.5 rounded-[2px] well-concrete">
          <div className="text-[9px] text-[var(--text-muted)]">WALL SDF CLEAR</div>
          <div className="font-semibold text-[var(--text-primary)]">
            {formatLength(xray.wallDistM, unitSystem, 2)}
          </div>
        </div>
        <div className="p-1.5 rounded-[2px] well-concrete">
          <div className="text-[9px] text-[var(--text-muted)]">TRACKED NEIGHBORS</div>
          <div className="font-semibold text-[var(--text-primary)]">
            {Math.min(8, xray.neighbors.length)} / 8 links
          </div>
        </div>
        <div className="p-1.5 rounded-[2px] well-concrete">
          <div className="text-[9px] text-[var(--text-muted)]">RESIDUAL / HESIT</div>
          <div className="font-semibold text-[var(--text-primary)]">
            {residualMag.toFixed(2)} m/s² · {(xray.hesitation * 100).toFixed(0)}%
          </div>
        </div>
      </div>

      <div className="text-[10px] text-[var(--text-secondary)]">
        Hesitation: {xray.hesitation > 0.55 || (xray.localDensity > 3.5 && xray.speedMps < 0.35) ? 'High arch-lock braking' : 'Nominal flow'}
      </div>
    </div>
  );
}
