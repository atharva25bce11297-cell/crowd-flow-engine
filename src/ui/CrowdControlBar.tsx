import { Flame, Gauge, Lock, LogOut, RotateCcw, Users, Zap } from 'lucide-react';
import { useEntitlementStore } from '../store/useEntitlementStore';
import { useSimStore } from '../store/useSimStore';

export function CrowdControlBar() {
  const simulationMode = useSimStore((s) => s.simulationMode);
  const setSimulationMode = useSimStore((s) => s.setSimulationMode);
  const areaCrowdCount = useSimStore((s) => s.areaCrowdCount);
  const setAreaCrowdCount = useSimStore((s) => s.setAreaCrowdCount);
  const crowdZone = useSimStore((s) => s.crowdZone);
  const deployAreaCrowdAndSimulateExit = useSimStore((s) => s.deployAreaCrowdAndSimulateExit);

  const incomingRatePerMin = useSimStore((s) => s.incomingRatePerMin);
  const setIncomingRatePerMin = useSimStore((s) => s.setIncomingRatePerMin);
  const crowdRange = useSimStore((s) => s.crowdRange);
  const triggerSurge = useSimStore((s) => s.triggerSurge);
  const arrivalMode = useSimStore((s) => s.arrivalMode);
  const setArrivalMode = useSimStore((s) => s.setArrivalMode);
  const telemetry = useSimStore((s) => s.telemetry);
  const maxAgents = useEntitlementStore((s) => s.limits.max_agents);
  const openUpgradeModal = useEntitlementStore((s) => s.openUpgradeModal);

  const isExitOnly = simulationMode === 'ZONE_EXIT_ONLY';
  const evacuatedPct =
    telemetry.initialAreaCrowd > 0
      ? Math.min(
          100,
          Math.round((telemetry.exitedCount / Math.max(1, telemetry.initialAreaCrowd)) * 100)
        )
      : 0;
  const evacuationDone = isExitOnly && telemetry.activePeople === 0 && telemetry.exitedCount > 0;

  return (
    <div className="pointer-events-auto w-[min(100%,860px)] px-4 py-2.5 rounded-lg bg-[#11141B]/95 backdrop-blur-md border border-[#1E232E] shadow-xl flex flex-wrap items-center justify-between gap-3">
      {/* Simulation Scenario Mode Switch: Continuous Inflow vs Area Crowd Exit Only */}
      <div
        role="group"
        aria-label="Crowd flow mode"
        className="flex rounded bg-[#0B0D11] p-0.5 border border-[#2D3545] shrink-0"
      >
        <button
          type="button"
          onClick={() => {
            if (isExitOnly) setSimulationMode('INFLOW');
          }}
          className={`px-2 py-1 rounded-[3px] text-[11px] font-mono font-medium transition ${
            !isExitOnly
              ? 'bg-[#1E232E] text-[#F3F4F6]'
              : 'text-[#6B7280] hover:text-[#9CA3AF]'
          }`}
          title="Continuous stream of incoming people from Entry Gates toward Exit Portals"
        >
          Inflow
        </button>
        <button
          type="button"
          onClick={() => setSimulationMode('ZONE_EXIT_ONLY', areaCrowdCount, crowdZone)}
          className={`flex items-center gap-1 px-2 py-1 rounded-[3px] text-[11px] font-mono font-medium transition ${
            isExitOnly
              ? 'bg-[#22D3EE]/20 text-[#22D3EE]'
              : 'text-[#6B7280] hover:text-[#9CA3AF]'
          }`}
          title="Place crowd inside selected area with zero new inflow and simulate only their exit"
        >
          <LogOut className="w-3 h-3" />
          Exit Only
        </button>
      </div>

      {!isExitOnly ? (
        <>
          {/* Live Incoming Arrival Rate Slider */}
          <div className="flex-1 min-w-[200px] flex flex-col gap-1">
            <div className="flex items-center justify-between text-xs">
              <span className="flex items-center gap-1.5 font-medium text-[#F3F4F6]">
                <Gauge className="w-3.5 h-3.5 text-[#10B981]" />
                Incoming Flow Rate
              </span>
              <div className="flex items-center gap-2 font-mono tabular-nums">
                <span className="text-[#10B981] font-semibold">
                  {incomingRatePerMin.toLocaleString()} ppl/min
                </span>
                <span className="text-[10px] text-[#9CA3AF]">
                  ({(incomingRatePerMin / 60).toFixed(1)}/s)
                </span>
              </div>
            </div>
            <input
              type="range"
              min={60}
              max={3600}
              step={60}
              value={incomingRatePerMin}
              onChange={(e) => setIncomingRatePerMin(Number(e.target.value))}
              className="w-full cursor-pointer"
            />
          </div>

          {/* Active Inside Venue & Target Range Badge */}
          <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-[#0B0D11] border border-[#1E232E] text-xs font-mono tabular-nums">
            <Users className="w-3.5 h-3.5 text-[#22D3EE]" />
            <span className="text-[#F3F4F6] font-semibold">{telemetry.activePeople.toLocaleString()}</span>
            <span className="text-[#6B7280] text-[10px]">
              inside ({crowdRange[0].toLocaleString()}–{crowdRange[1].toLocaleString()})
            </span>
          </div>
          {maxAgents <= 500 && (
            <button
              type="button"
              onClick={() =>
                openUpgradeModal(
                  'Free Explorer is capped at 500 live agents. Unlock 2,500–5,000 scale with Event Pass or Venue Pro.',
                  'event_pass'
                )
              }
              className="px-2 py-1 rounded bg-[#E85D2A]/15 border border-[#E85D2A]/45 text-[#FDBA74] text-[10px] font-mono inline-flex items-center gap-1 hover:bg-[#E85D2A]/25 transition"
              title="Preview capped at 500 agents — click to unlock 2,500+ scale"
            >
              <Lock className="w-2.5 h-2.5" />
              <span>500 Cap</span>
            </button>
          )}

          {/* Instant Surge Wave Buttons */}
          <div className="flex items-center gap-1.5">
            <span className="text-[10px] uppercase tracking-wider text-[#6B7280] mr-0.5 hidden sm:inline">
              Wave:
            </span>
            {[100, 250, 500].map((amt) => (
              <button
                key={amt}
                onClick={() => triggerSurge(amt)}
                className="flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-[#0B0D11] hover:bg-[#161B24] border border-[#2D3545] text-[#F3F4F6] font-mono text-xs font-semibold tabular-nums transition"
                title={`Inject an immediate +${amt} person wave at entry gates`}
              >
                <Zap className="w-3 h-3 text-[#F59E0B]" />+{amt}
              </button>
            ))}
          </div>

          {/* Arrival Mode */}
          <button
            onClick={() => setArrivalMode(arrivalMode === 'STEADY' ? 'BURST' : 'STEADY')}
            className={`flex items-center gap-1 px-2.5 py-1.5 rounded-md border text-xs font-medium transition ${
              arrivalMode === 'BURST'
                ? 'bg-[#F59E0B]/15 text-[#F59E0B] border-[#F59E0B] font-semibold'
                : 'bg-[#0B0D11] border-[#2D3545] text-[#9CA3AF] hover:text-[#F3F4F6]'
            }`}
            title="Toggle incoming stream vs pulsed bursts"
          >
            <Flame className="w-3.5 h-3.5" />
            {arrivalMode === 'BURST' ? 'Pulse' : 'Steady'}
          </button>
        </>
      ) : (
        <>
          {/* Area Crowd Size Control */}
          <div className="flex-1 min-w-[190px] flex flex-col gap-1">
            <div className="flex items-center justify-between text-xs">
              <span className="flex items-center gap-1.5 font-medium text-[#F3F4F6]">
                <Users className="w-3.5 h-3.5 text-[#22D3EE]" />
                Area Crowd Size
              </span>
              <span className="font-mono text-[#22D3EE] font-semibold tabular-nums">
                {areaCrowdCount.toLocaleString()} ppl
              </span>
            </div>
            <input
              type="range"
              min={40}
              max={maxAgents}
              step={20}
              value={Math.min(areaCrowdCount, maxAgents)}
              onChange={(e) => setAreaCrowdCount(Number(e.target.value))}
              className="w-full cursor-pointer"
            />
          </div>

          {/* Live Evacuation Clearance Progress */}
          <div className="flex items-center gap-2.5 px-3 py-1.5 rounded-md bg-[#0B0D11] border border-[#1E232E] text-xs font-mono tabular-nums">
            <span className={evacuationDone ? 'text-[#10B981] font-semibold' : 'text-[#F3F4F6]'}>
              {evacuationDone
                ? `CLEARED IN ${telemetry.elapsedSec.toFixed(1)}s`
                : `Remaining ${telemetry.activePeople.toLocaleString()}`}
            </span>
            <span className="text-[#2D3545]">|</span>
            <span className="text-[#10B981]">
              Exited {telemetry.exitedCount.toLocaleString()} ({evacuatedPct}%)
            </span>
          </div>

          <button
            type="button"
            onClick={() => deployAreaCrowdAndSimulateExit(crowdZone, areaCrowdCount)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#F3F4F6] hover:bg-white text-[#0B0D11] text-xs font-semibold transition"
            title="Re-populate crowd inside the selected area and restart exit simulation"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Seed Area Crowd
          </button>
        </>
      )}
    </div>
  );
}
