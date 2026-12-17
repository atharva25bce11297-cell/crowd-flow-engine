import { motion } from 'framer-motion';
import {
  Camera,
  Crosshair,
  Eye,
  Map as MapIcon,
  Maximize2,
  Pause,
  Play,
  RotateCcw,
  SkipForward,
  Zap,
} from 'lucide-react';
import { useSimStore } from '../../store/useSimStore';

const SPEED_OPTIONS = [0.25, 0.5, 1, 2, 4] as const;
const SPRING_PILL = { type: 'spring' as const, stiffness: 420, damping: 32 };

/**
 * Compact Single-Row Floating Bottom Transport Dock:
 * Play/Step/Reset, 0.25x-4x Speed, [Normal|Panic], Inflow/Exit Slider, Core Cameras + 1st-Person.
 */
export function BottomTransportDock() {
  const isPlaying = useSimStore((s) => s.isPlaying);
  const togglePlaying = useSimStore((s) => s.togglePlaying);
  const stepSingleFrame = useSimStore((s) => s.stepSingleFrame);
  const resetSimulation = useSimStore((s) => s.resetSimulation);

  const timeScale = useSimStore((s) => s.timeScale);
  const setTimeScale = useSimStore((s) => s.setTimeScale);

  const behaviorMode = useSimStore((s) => s.behaviorMode);
  const setBehaviorMode = useSimStore((s) => s.setBehaviorMode);

  const simulationMode = useSimStore((s) => s.simulationMode);
  const setSimulationMode = useSimStore((s) => s.setSimulationMode);
  const incomingRatePerMin = useSimStore((s) => s.incomingRatePerMin);
  const setIncomingRatePerMin = useSimStore((s) => s.setIncomingRatePerMin);
  const areaCrowdCount = useSimStore((s) => s.areaCrowdCount);
  const setAreaCrowdCount = useSimStore((s) => s.setAreaCrowdCount);
  const crowdZone = useSimStore((s) => s.crowdZone);
  const triggerSurge = useSimStore((s) => s.triggerSurge);

  const cameraPreset = useSimStore((s) => s.cameraPreset);
  const setCameraPreset = useSimStore((s) => s.setCameraPreset);

  const isExitOnly = simulationMode === 'ZONE_EXIT_ONLY';

  return (
    <div className="pointer-events-auto max-w-full px-2.5 py-1.5 rounded-[4px] panel-concrete flex flex-wrap items-center justify-center gap-2">
      {/* Playback: Play/Pause, Step, Reset */}
      <div className="flex items-center gap-0.5 shrink-0">
        <button
          type="button"
          onClick={togglePlaying}
          className="w-7 h-7 rounded action-primary flex items-center justify-center transition"
          title={isPlaying ? 'Pause (Space)' : 'Play (Space)'}
          aria-label={isPlaying ? 'Pause' : 'Play'}
        >
          {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
        </button>

        <button
          type="button"
          onClick={stepSingleFrame}
          className="w-7 h-7 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-black/10 flex items-center justify-center transition"
          title="Step Single 60Hz Frame"
          aria-label="Step Frame"
        >
          <SkipForward className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          onClick={resetSimulation}
          className="w-7 h-7 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-black/10 flex items-center justify-center transition"
          title="Reset Simulation"
          aria-label="Reset Simulation"
        >
          <RotateCcw className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="w-px h-5 bg-[var(--border-hairline)] shrink-0" />

      {/* Speed Multipliers: 0.25x | 0.5x | 1x | 2x | 4x with Spring Pill */}
      <div
        role="group"
        aria-label="Simulation speed multiplier"
        className="flex rounded well-concrete p-0.5 shrink-0"
      >
        {SPEED_OPTIONS.map((spd) => {
          const active = timeScale === spd;
          return (
            <button
              key={spd}
              type="button"
              onClick={() => setTimeScale(spd)}
              className={`relative px-1.5 py-0.5 rounded-[2px] text-[10.5px] font-mono tabular-nums transition ${
                active
                  ? 'text-[var(--action-primary-text)] font-semibold'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              {active && (
                <motion.span
                  layoutId="sim-speed-pill"
                  transition={SPRING_PILL}
                  className="absolute inset-0 rounded-[2px] bg-[var(--action-primary)]"
                />
              )}
              <span className="relative z-10">{spd}x</span>
            </button>
          );
        })}
      </div>

      <div className="w-px h-5 bg-[var(--border-hairline)] shrink-0" />

      {/* Behavioral State Toggle: Normal | Panic with Spring Pill */}
      <div
        role="group"
        aria-label="Agent behavioral state"
        className="flex rounded well-concrete p-0.5 shrink-0"
      >
        {(['NORMAL', 'PANIC'] as const).map((mode) => {
          const active = behaviorMode === mode;
          return (
            <button
              key={mode}
              type="button"
              onClick={() => setBehaviorMode(mode)}
              className={`relative px-2 py-0.5 rounded-[2px] text-[10.5px] font-mono transition ${
                active
                  ? mode === 'PANIC'
                    ? 'text-[var(--thermal-crush)] font-semibold'
                    : 'text-[var(--action-primary-text)] font-semibold'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
              title={
                mode === 'PANIC'
                  ? 'Trigger 1.45x rush speed, heightened shoulder push & faster-is-slower arch freezing'
                  : 'Standard pedestrian flow behavior'
              }
            >
              {active && (
                <motion.span
                  layoutId="sim-behavior-pill"
                  transition={SPRING_PILL}
                  className={`absolute inset-0 rounded-[2px] ${
                    mode === 'PANIC'
                      ? 'bg-[var(--thermal-crush)]/20 border border-[var(--thermal-crush)]/45'
                      : 'bg-[var(--action-primary)]'
                  }`}
                />
              )}
              <span className="relative z-10">{mode === 'PANIC' ? 'Panic' : 'Normal'}</span>
            </button>
          );
        })}
      </div>

      <div className="w-px h-5 bg-[var(--border-hairline)] shrink-0" />

      {/* Compact Inflow / Area Crowd Inline Slider + Surge */}
      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={() =>
            isExitOnly
              ? setSimulationMode('INFLOW')
              : setSimulationMode('ZONE_EXIT_ONLY', areaCrowdCount, crowdZone)
          }
          className={`px-2 py-0.5 rounded border text-[10px] font-mono transition ${
            isExitOnly
              ? 'border-[var(--thermal-safe)]/50 bg-[var(--thermal-safe)]/15 text-[var(--thermal-safe)]'
              : 'well-concrete text-[var(--text-muted)] hover:text-[var(--text-primary)]'
          }`}
          title="Switch Continuous Inflow vs Exit-Only Evacuation"
        >
          {isExitOnly ? 'Exit Only' : 'Inflow'}
        </button>

        {!isExitOnly ? (
          <>
            <input
              type="range"
              min={60}
              max={3600}
              step={60}
              value={incomingRatePerMin}
              onChange={(e) => setIncomingRatePerMin(Number(e.target.value))}
              className="w-16 h-1 bg-[var(--border-hairline)] rounded cursor-pointer"
              aria-label="Incoming flow rate"
            />
            <span className="text-[10.5px] font-mono text-[var(--text-primary)] tabular-nums w-14 text-right">
              {incomingRatePerMin}/m
            </span>
            <button
              type="button"
              onClick={() => triggerSurge(250)}
              className="px-1.5 py-0.5 rounded well-concrete hover:opacity-90 text-[10.5px] font-mono text-[var(--thermal-warn)] flex items-center gap-0.5 transition"
              title="Inject +250 person surge wave at Entry Gates"
            >
              <Zap className="w-3 h-3" />+250
            </button>
          </>
        ) : (
          <>
            <input
              type="range"
              min={40}
              max={2500}
              step={20}
              value={areaCrowdCount}
              onChange={(e) => setAreaCrowdCount(Number(e.target.value))}
              className="w-16 h-1 bg-[var(--border-hairline)] rounded cursor-pointer"
              aria-label="Area crowd size"
            />
            <span className="text-[10.5px] font-mono text-[var(--thermal-safe)] tabular-nums w-14 text-right">
              {areaCrowdCount} ppl
            </span>
          </>
        )}
      </div>

      <div className="w-px h-5 bg-[var(--border-hairline)] shrink-0" />

      {/* Streamlined Camera Presets with Spring Pill: Drone | Hotspot | Top-Down + Quiet 1st-Person */}
      <div className="flex items-center gap-0.5 p-0.5 rounded well-concrete shrink-0">
        {(
          [
            {
              id: 'DRONE',
              active: cameraPreset === 'OVERVIEW' || cameraPreset === 'FREE_VIEW',
              onClick: () => setCameraPreset('OVERVIEW'),
              icon: Camera,
              label: 'Drone',
              activeClass: 'text-[var(--action-primary-text)] font-semibold',
              pillClass: 'bg-[var(--action-primary)]',
            },
            {
              id: 'LOCK_ON',
              active: cameraPreset === 'LOCK_ON',
              onClick: () => setCameraPreset('LOCK_ON'),
              icon: Crosshair,
              label: 'Hotspot',
              activeClass: 'text-[#FAF8F3] font-semibold',
              pillClass: 'bg-[var(--thermal-warn)]',
            },
            {
              id: 'TOP_DOWN',
              active: cameraPreset === 'TOP_DOWN',
              onClick: () => setCameraPreset('TOP_DOWN'),
              icon: MapIcon,
              label: 'Top-Down',
              activeClass: 'text-[var(--thermal-safe)] font-semibold',
              pillClass: 'bg-[var(--thermal-safe)]/20 border border-[var(--thermal-safe)]/40',
            },
          ] as const
        ).map((cam) => {
          const Icon = cam.icon;
          return (
            <button
              key={cam.id}
              type="button"
              onClick={cam.onClick}
              className={`relative px-2 py-1 rounded text-[11px] font-medium flex items-center gap-1 transition whitespace-nowrap ${
                cam.active
                  ? cam.activeClass
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              {cam.active && (
                <motion.span
                  layoutId="sim-camera-pill"
                  transition={SPRING_PILL}
                  className={`absolute inset-0 rounded ${cam.pillClass}`}
                />
              )}
              <Icon className="w-3 h-3 relative z-10" />
              <span className="relative z-10">{cam.label}</span>
            </button>
          );
        })}

        <button
          type="button"
          onClick={() => setCameraPreset('OVERVIEW')}
          className="px-2 py-1 rounded text-[10.5px] font-mono text-[var(--text-primary)] well-concrete hover:opacity-90 flex items-center gap-1 transition whitespace-nowrap"
          title="Fit entire venue perimeter & exits into view"
          aria-label="Fit Venue"
        >
          <Maximize2 className="w-3 h-3 text-[var(--accent-thermal)]" />
          <span>Fit Venue</span>
        </button>

        <button
          type="button"
          onClick={() => setCameraPreset('FIRST_PERSON')}
          className={`w-7 h-7 rounded flex items-center justify-center transition ${
            cameraPreset === 'FIRST_PERSON'
              ? 'bg-[var(--thermal-safe)]/20 text-[var(--thermal-safe)]'
              : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
          }`}
          title="1st-Person Corridor View"
          aria-label="1st-Person View"
        >
          <Eye className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}
