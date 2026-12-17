import { AlertTriangle, ArrowLeft, Download, OctagonAlert, Radio, ShieldCheck } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import {
  downloadLiveAuditLogCsv,
  fetchLiveEventState,
  liveEventStreamUrl,
  postLiveEventTick,
} from '../../services/liveOpsApi';
import { readLiveTokenFromPathname, useSimStore } from '../../store/useSimStore';
import { LiveEventState } from '../../types';

export function LiveMarshalPage() {
  const setPage = useSimStore((s) => s.setPage);
  const token = readLiveTokenFromPathname();

  const [state, setState] = useState<LiveEventState | null>(null);
  const [selectedGate, setSelectedGate] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [tickBusy, setTickBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [liveConnected, setLiveConnected] = useState(false);
  const prevAlertRef = useRef<string>('NOMINAL');

  useEffect(() => {
    if (!token) {
      setLoading(false);
      setError('Missing live event session token in URL.');
      return;
    }

    let cancelled = false;
    let pollTimer: number | null = null;
    let evtSource: EventSource | null = null;

    const applyNextState = (next: LiveEventState) => {
      if (cancelled) return;
      if (
        prevAlertRef.current !== 'GATE_HOLD_100' &&
        next.alert_state === 'GATE_HOLD_100' &&
        typeof navigator !== 'undefined' &&
        'vibrate' in navigator
      ) {
        try {
          navigator.vibrate([200, 100, 200]);
        } catch {
          // ignore vibration unsupported
        }
      }
      prevAlertRef.current = next.alert_state;
      setState(next);
      setSelectedGate((cur) => (cur && next.gate_names.includes(cur) ? cur : next.gate_names[0] ?? 'Main Gate'));
      setError(null);
      setLoading(false);
    };

    const loadOnce = async () => {
      try {
        const initial = await fetchLiveEventState(token);
        applyNextState(initial);
      } catch (err) {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : 'Unable to load live event session.');
        setLoading(false);
      }
    };

    void loadOnce();

    const streamUrl = liveEventStreamUrl(token);
    if (streamUrl && typeof EventSource !== 'undefined') {
      evtSource = new EventSource(streamUrl);
      evtSource.onopen = () => {
        if (!cancelled) setLiveConnected(true);
      };
      evtSource.onmessage = (evt) => {
        try {
          const parsed = JSON.parse(evt.data) as LiveEventState;
          applyNextState(parsed);
        } catch {
          // ignore malformed keepalive
        }
      };
      evtSource.onerror = () => {
        if (!cancelled) setLiveConnected(false);
      };
    }

    // 2s fallback / multi-tab refresh poll
    pollTimer = window.setInterval(() => {
      if (!liveConnected || !streamUrl) {
        void fetchLiveEventState(token)
          .then(applyNextState)
          .catch(() => {
            // keep latest known state during transient hiccup
          });
      }
    }, 2000);

    return () => {
      cancelled = true;
      if (evtSource) evtSource.close();
      if (pollTimer !== null) window.clearInterval(pollTimer);
    };
  }, [token]);

  const handleTick = async (delta: -5 | -1 | 1 | 5) => {
    if (!token || !selectedGate || tickBusy) return;
    setTickBusy(true);
    try {
      const updated = await postLiveEventTick(token, selectedGate, delta);
      if (
        prevAlertRef.current !== 'GATE_HOLD_100' &&
        updated.alert_state === 'GATE_HOLD_100' &&
        typeof navigator !== 'undefined' &&
        'vibrate' in navigator
      ) {
        try {
          navigator.vibrate([200, 100, 200]);
        } catch {
          // ignore
        }
      }
      prevAlertRef.current = updated.alert_state;
      setState(updated);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to record tick.');
    } finally {
      setTickBusy(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F7F6F2] text-[#141413] flex items-center justify-center p-6 font-mono text-xs">
        Connecting to Zero-Camera Gate Counter...
      </div>
    );
  }

  if (error || !state) {
    return (
      <div className="min-h-screen bg-[#F7F6F2] text-[#141413] flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-[6px] bg-[#FFFFFF] border border-[#DFDCD3] p-6 space-y-4 shadow-sm">
          <div className="text-xs font-mono uppercase tracking-[0.08em] text-[#C83E2B] font-semibold">
            LIVE MARSHAL COMPANION
          </div>
          <h1 className="text-lg font-semibold">Session Unavailable</h1>
          <p className="text-xs text-[#52504A]">{error ?? 'Live event session could not be loaded.'}</p>
          <button
            type="button"
            onClick={() => {
              window.history.pushState(null, '', '/app/reports');
              setPage('REPORTS');
            }}
            className="h-9 px-4 rounded-[4px] bg-[#141413] text-[#FFFFFF] text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Return to Crew Field Sheet</span>
          </button>
        </div>
      </div>
    );
  }

  const pct = Math.min(130, Math.max(0, state.percent_full));
  const isHold = state.alert_state === 'GATE_HOLD_100';
  const isCaution = state.alert_state === 'CAUTION_85';

  return (
    <div className="min-h-screen w-full overflow-x-hidden bg-[#F7F6F2] text-[#141413] pb-10">
      <div className="max-w-xl mx-auto px-3.5 sm:px-4 py-4 space-y-4">
        {/* Top Nav + Zero-PII Badge */}
        <header className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => {
              window.history.pushState(null, '', '/app/reports');
              setPage('REPORTS');
            }}
            className="h-8 px-2.5 rounded-[4px] bg-[#FFFFFF] border border-[#DFDCD3] text-xs font-medium text-[#141413] inline-flex items-center gap-1.5"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Field Sheet</span>
          </button>

          <span className="px-2 py-1 rounded-[3px] bg-[#EFECE4] border border-[#DFDCD3] font-mono text-[10px] font-semibold text-[#52504A] inline-flex items-center gap-1.5">
            <Radio className={`w-3 h-3 ${liveConnected ? 'text-[#2E6F5E]' : 'text-[#52504A]'}`} />
            <span>{state.isOfflineSandbox ? 'SANDBOX PREVIEW' : liveConnected ? 'SSE LIVE · ZERO PII' : 'POLL SYNC · ZERO PII'}</span>
          </span>
        </header>

        {/* Active Phase 5 Alert Banner */}
        {isHold ? (
          <div
            role="alert"
            className="p-4 rounded-[6px] bg-[#991B1B] text-[#FFFFFF] border border-[#7F1D1D] shadow-md flex items-start gap-3"
          >
            <OctagonAlert className="w-6 h-6 shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <div className="text-sm font-bold tracking-wide uppercase">
                PHASE 5 GATE-HOLD ACTIVE — PAUSE ENTRY FOR 3–5 MIN
              </div>
              <div className="text-xs opacity-95">
                Live occupancy ({state.current_occupancy.toLocaleString()}) reached Safe Ceiling ({state.safe_capacity_ceiling.toLocaleString()}). Hold perimeter turnstiles &amp; radio Sector Lead.
              </div>
            </div>
          </div>
        ) : isCaution ? (
          <div
            role="status"
            className="p-3.5 rounded-[6px] bg-[#FEF3C7] text-[#92400E] border border-[#F59E0B] flex items-start gap-2.5"
          >
            <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <div className="text-xs font-bold uppercase tracking-wide">
                APPROACHING CEILING — PREPARE GATE HOLD
              </div>
              <div className="text-[11px]">
                At {state.percent_full.toFixed(0)}% of Safe Capacity Ceiling. Ready relief bypass signage.
              </div>
            </div>
          </div>
        ) : (
          <div className="p-3 rounded-[6px] bg-[#E8F3EF] text-[#1F5648] border border-[#2E6F5E]/35 flex items-center gap-2 text-xs font-medium">
            <ShieldCheck className="w-4 h-4 shrink-0" />
            <span>FLOW NOMINAL — Under Safe Capacity Ceiling ({state.comfortable_capacity.toLocaleString()} comfortable target).</span>
          </div>
        )}

        {/* Occupancy Progress Card */}
        <section className="p-4 rounded-[8px] bg-[#FFFFFF] border border-[#DFDCD3] space-y-3 shadow-sm">
          <div className="flex items-start justify-between gap-2 min-w-0">
            <div className="min-w-0">
              <div className="text-[10px] font-mono uppercase tracking-[0.08em] text-[#52504A]">
                LIVE GATE OCCUPANCY
              </div>
              <h1 className="text-base font-semibold text-[#141413] break-words">{state.venue_name}</h1>
            </div>
            <span className="font-mono text-xs font-bold text-[#52504A] tabular-nums shrink-0">
              {state.percent_full.toFixed(0)}%
            </span>
          </div>

          <div className="flex items-baseline justify-between font-mono tabular-nums">
            <span className="text-3xl font-bold text-[#141413]">
              {state.current_occupancy.toLocaleString()}
            </span>
            <span className="text-sm text-[#52504A]">
              / {state.safe_capacity_ceiling.toLocaleString()} Safe Ceiling
            </span>
          </div>

          <div className="h-3.5 w-full rounded-full bg-[#EFECE4] overflow-hidden border border-[#DFDCD3]">
            <div
              className={`h-full transition-all duration-150 ${
                isHold ? 'bg-[#C83E2B]' : isCaution ? 'bg-[#D97706]' : 'bg-[#2E6F5E]'
              }`}
              style={{ width: `${Math.min(100, pct)}%` }}
            />
          </div>
        </section>

        {/* Gate Selector Pills */}
        <section className="p-4 rounded-[8px] bg-[#FFFFFF] border border-[#DFDCD3] space-y-3 shadow-sm">
          <div className="text-[10px] font-mono uppercase tracking-[0.08em] text-[#52504A]">
            ASSIGNED GATE POST ({selectedGate})
          </div>
          <div className="flex flex-wrap gap-1.5">
            {state.gate_names.map((gate) => {
              const active = gate === selectedGate;
              return (
                <button
                  key={gate}
                  type="button"
                  onClick={() => setSelectedGate(gate)}
                  className={`px-3 py-2 rounded-[5px] border text-xs font-medium transition ${
                    active
                      ? 'bg-[#141413] text-[#FFFFFF] border-[#141413] font-semibold'
                      : 'bg-[#F7F6F2] text-[#141413] border-[#DFDCD3] hover:border-[#141413]'
                  }`}
                >
                  {gate}{' '}
                  <span className="font-mono text-[10px] opacity-80 tabular-nums">
                    ({state.gate_counts[gate] ?? 0})
                  </span>
                </button>
              );
            })}
          </div>

          {/* Big Thumb-Friendly Tap Buttons */}
          <div className="grid grid-cols-3 gap-2.5 pt-1">
            <button
              type="button"
              disabled={tickBusy}
              onClick={() => void handleTick(1)}
              className="h-20 rounded-[6px] bg-[#1E293B] hover:bg-[#0F172A] active:scale-[0.98] text-[#FFFFFF] font-mono text-lg font-bold flex flex-col items-center justify-center transition disabled:opacity-50"
            >
              <span>+1</span>
              <span className="text-[10px] font-sans font-medium uppercase tracking-wider opacity-85">
                Entry
              </span>
            </button>

            <button
              type="button"
              disabled={tickBusy}
              onClick={() => void handleTick(-1)}
              className="h-20 rounded-[6px] bg-[#EFECE4] hover:bg-[#E5E1D6] active:scale-[0.98] border border-[#C9C4B8] text-[#141413] font-mono text-lg font-bold flex flex-col items-center justify-center transition disabled:opacity-50"
            >
              <span>-1</span>
              <span className="text-[10px] font-sans font-medium uppercase tracking-wider text-[#52504A]">
                Exit
              </span>
            </button>

            <button
              type="button"
              disabled={tickBusy}
              onClick={() => void handleTick(5)}
              className="h-20 rounded-[6px] bg-[#2E6F5E] hover:bg-[#24594B] active:scale-[0.98] text-[#FFFFFF] font-mono text-lg font-bold flex flex-col items-center justify-center transition disabled:opacity-50"
            >
              <span>+5</span>
              <span className="text-[10px] font-sans font-medium uppercase tracking-wider opacity-85">
                Group
              </span>
            </button>
          </div>
        </section>

        {/* Audit Log Download + Recent Taps */}
        <section className="p-4 rounded-[8px] bg-[#FFFFFF] border border-[#DFDCD3] space-y-3 shadow-sm">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-mono uppercase tracking-[0.08em] text-[#52504A]">
              AFTER-ACTION AUDIT LOG ({state.recent_events.length} RECENT)
            </span>
            <button
              type="button"
              onClick={() => token && void downloadLiveAuditLogCsv(token, state)}
              className="h-8 px-3 rounded-[4px] bg-[#141413] text-[#FFFFFF] text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download Audit CSV</span>
            </button>
          </div>

          {state.recent_events.length === 0 ? (
            <div className="text-xs text-[#52504A] py-2">
              No gate counts recorded yet. Tap +1 Entry or +5 Group above to begin timestamped logging.
            </div>
          ) : (
            <div className="divide-y divide-[#DFDCD3] max-h-56 overflow-y-auto text-[11px] font-mono">
              {state.recent_events.slice(0, 12).map((evt, idx) => (
                <div key={idx} className="py-1.5 flex items-center justify-between gap-2 tabular-nums min-w-0">
                  <span className="text-[#52504A] truncate min-w-0">
                    {new Date(evt.recorded_at).toLocaleTimeString()} · {evt.gate}
                  </span>
                  <span className="font-semibold text-[#141413] shrink-0">
                    {evt.delta > 0 ? `+${evt.delta}` : evt.delta} → {evt.resulting_occupancy} ({evt.alert_state})
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
