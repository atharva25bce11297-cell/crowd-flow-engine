import { Cpu } from 'lucide-react';
import { useEntitlementStore } from '../../store/useEntitlementStore';
import { useSimStore } from '../../store/useSimStore';

/**
 * Dieter Rams control-room switch & live telemetry pill for toggling
 * between the browser WASM Neural SFM kernel and the analytical SFM fallback.
 */
export function NeuralSfmControlCard() {
  const neuralEnabled = useSimStore((s) => s.neuralEnabled);
  const setNeuralEnabled = useSimStore((s) => s.setNeuralEnabled);
  const openAuthModal = useSimStore((s) => s.openAuthModal);
  const telemetry = useSimStore((s) => s.telemetry);
  const authenticated = useEntitlementStore((s) => s.authenticated);
  const neuralEntitled = useEntitlementStore((s) => s.limits.neural_sfm);
  const openUpgradeModal = useEntitlementStore((s) => s.openUpgradeModal);

  const isActiveAndReady = neuralEnabled && telemetry.neuralReady;
  const isLoading = neuralEnabled && neuralEntitled && !telemetry.neuralReady;
  const latencyMs = isActiveAndReady ? telemetry.neuralLatencyMs : 0;

  const statusLabel = isActiveAndReady
    ? 'NEURAL SFM · WASM'
    : isLoading
    ? 'LOADING ONNX...'
    : 'ANALYTICAL SFM';

  const subtitleLabel = isActiveAndReady
    ? '50-D SoA ONNX · 10 Hz residual'
    : !neuralEnabled
    ? 'Closed-form relaxation + repulsion'
    : authenticated
    ? 'Analytical active · Pro unlocks Neural SFM'
    : 'Analytical active · Sign in for Neural SFM';

  return (
    <section className="px-4 py-3 space-y-2 shrink-0" aria-label="Steering Kernel Control">
      <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-[0.08em]">
        <span className="text-[var(--text-muted)] flex items-center gap-1.5">
          <span
            className={`inline-block w-2 h-2 rounded-full transition-colors ${
              isActiveAndReady
                ? 'bg-[#E85D2A] shadow-[0_0_8px_rgba(232,93,42,0.65)]'
                : isLoading
                ? 'bg-[var(--thermal-warn)] animate-pulse'
                : 'bg-[var(--text-muted)]/45'
            }`}
            aria-hidden="true"
          />
          <span>STEERING KERNEL</span>
        </span>
        <span className="px-1.5 py-0.5 rounded well-concrete text-[var(--text-primary)] tabular-nums normal-case">
          {latencyMs.toFixed(2)} ms
        </span>
      </div>

      <div className="p-2.5 rounded well-concrete flex items-center justify-between gap-2.5">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-[11px] font-mono font-semibold text-[var(--text-primary)] truncate">
            <Cpu
              className={`w-3.5 h-3.5 shrink-0 ${
                isActiveAndReady ? 'text-[#E85D2A]' : 'text-[var(--text-muted)]'
              }`}
            />
            <span className="truncate">{statusLabel}</span>
          </div>
          <div className="text-[10px] font-mono text-[var(--text-muted)] mt-0.5 truncate">
            {subtitleLabel}
          </div>
        </div>

        <button
          type="button"
          role="switch"
          aria-checked={neuralEnabled}
          aria-label="Toggle Neural SFM Steering Kernel"
          onClick={() => {
            if (!authenticated) {
              openAuthModal('TWIN', 'Sign in to unlock the 50-D ONNX Neural SFM kernel.');
              return;
            }
            if (!neuralEntitled) {
              openUpgradeModal('Unlock 50-D ONNX Neural SFM');
              return;
            }
            setNeuralEnabled(!neuralEnabled);
          }}
          className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#E85D2A] ${
            neuralEnabled
              ? 'bg-[#E85D2A] border-[#E85D2A]'
              : 'bg-[var(--bg-recessed-solid)] border-[var(--border-hairline)]'
          }`}
        >
          <span
            className={`pointer-events-none inline-block h-3.5 w-3.5 rounded-full bg-[#F4F1EA] shadow transition-transform ${
              neuralEnabled ? 'translate-x-4' : 'translate-x-0.5'
            }`}
          />
        </button>
      </div>
    </section>
  );
}
