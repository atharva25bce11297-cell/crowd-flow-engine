import {
  CreateLiveSessionResponse,
  LiveAlertState,
  LiveAuditEventRecord,
  LiveEventState,
} from '../types';

const API_BASE = (
  (
    import.meta as unknown as {
      env?: { VITE_API_BASE_URL?: string; VITE_API_BASE?: string };
    }
  ).env?.VITE_API_BASE_URL ||
  (
    import.meta as unknown as {
      env?: { VITE_API_BASE_URL?: string; VITE_API_BASE?: string };
    }
  ).env?.VITE_API_BASE ||
  ''
).replace(/\/+$/, '');

const SANDBOX_PREFIX = 'sandbox-';
const SANDBOX_STORAGE_KEY = 'cf_live_sandbox_sessions_v1';

function computeAlert(occ: number, ceiling: number): LiveAlertState {
  if (ceiling <= 0 || occ >= ceiling) return 'GATE_HOLD_100';
  if (occ * 100 >= ceiling * 85) return 'CAUTION_85';
  return 'NOMINAL';
}

function readSandboxMap(): Record<string, LiveEventState> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(SANDBOX_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as Record<string, LiveEventState>) : {};
  } catch {
    return {};
  }
}

function writeSandboxMap(map: Record<string, LiveEventState>): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SANDBOX_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // ignore storage quota
  }
}

export function createOfflineSandboxLiveSession(payload: {
  venue_name: string;
  safe_capacity_ceiling: number;
  comfortable_capacity: number;
  gate_names: string[];
}): CreateLiveSessionResponse {
  const token = `${SANDBOX_PREFIX}${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36)}`;
  const now = new Date().toISOString();
  const expiresAt = new Date(Date.now() + 48 * 3600 * 1000).toISOString();
  const gateNames = payload.gate_names.length > 0 ? payload.gate_names : ['Main Gate', 'North Relief Gate'];
  const gateCounts: Record<string, number> = {};
  for (const g of gateNames) gateCounts[g] = 0;

  const state: LiveEventState = {
    session_id: token,
    venue_name: payload.venue_name,
    safe_capacity_ceiling: Math.max(20, Math.round(payload.safe_capacity_ceiling)),
    comfortable_capacity: Math.max(10, Math.round(payload.comfortable_capacity)),
    current_occupancy: 0,
    percent_full: 0,
    alert_state: 'NOMINAL',
    gate_names: gateNames,
    gate_counts: gateCounts,
    expires_at: expiresAt,
    created_at: now,
    recent_events: [],
    isOfflineSandbox: true,
  };
  const all = readSandboxMap();
  all[token] = state;
  writeSandboxMap(all);

  return {
    session_id: token,
    venue_name: state.venue_name,
    join_path: `/live/${token}`,
    lead_path: `/live/${token}`,
    safe_capacity_ceiling: state.safe_capacity_ceiling,
    comfortable_capacity: state.comfortable_capacity,
    gate_names: state.gate_names,
    expires_at: expiresAt,
    created_at: now,
    isOfflineSandbox: true,
  };
}

export async function createLiveEventSession(payload: {
  venue_name: string;
  safe_capacity_ceiling: number;
  comfortable_capacity: number;
  gate_names: string[];
  ttl_hours?: number;
  organization_header?: string;
}): Promise<CreateLiveSessionResponse> {
  const res = await fetch(`${API_BASE}/api/live/sessions`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      venue_name: payload.venue_name,
      safe_capacity_ceiling: Math.max(20, Math.round(payload.safe_capacity_ceiling)),
      comfortable_capacity: Math.max(10, Math.round(payload.comfortable_capacity)),
      gate_names: payload.gate_names,
      ttl_hours: payload.ttl_hours ?? 48,
      ...(payload.organization_header ? { organization_header: payload.organization_header } : {}),
    }),
  });
  if (!res.ok) {
    let detail = `Failed to start live session (${res.status})`;
    try {
      const body = await res.json();
      if (body?.detail) detail = String(body.detail);
    } catch {
      // keep fallback
    }
    throw new Error(detail);
  }
  return (await res.json()) as CreateLiveSessionResponse;
}

export async function fetchLiveEventState(token: string): Promise<LiveEventState> {
  if (token.startsWith(SANDBOX_PREFIX)) {
    const found = readSandboxMap()[token];
    if (!found) throw new Error('Offline sandbox session not found on this device.');
    return found;
  }

  const res = await fetch(`${API_BASE}/api/live/${encodeURIComponent(token)}/state`);
  if (!res.ok) {
    if (res.status === 410) throw new Error('This live event QR session has expired (410).');
    if (res.status === 404) throw new Error('Live event session not found (404).');
    throw new Error(`Unable to load live event state (${res.status}).`);
  }
  return (await res.json()) as LiveEventState;
}

export async function postLiveEventTick(
  token: string,
  gate: string,
  delta: -5 | -1 | 1 | 5
): Promise<LiveEventState> {
  if (token.startsWith(SANDBOX_PREFIX)) {
    const all = readSandboxMap();
    const cur = all[token];
    if (!cur) throw new Error('Offline sandbox session not found.');
    const nextOcc = Math.max(0, cur.current_occupancy + delta);
    const nextGates = {
      ...cur.gate_counts,
      [gate]: Math.max(0, (cur.gate_counts[gate] ?? 0) + delta),
    };
    const nextAlert = computeAlert(nextOcc, cur.safe_capacity_ceiling);
    const evt: LiveAuditEventRecord = {
      gate,
      delta,
      resulting_occupancy: nextOcc,
      alert_state: nextAlert,
      recorded_at: new Date().toISOString(),
    };
    const nextState: LiveEventState = {
      ...cur,
      current_occupancy: nextOcc,
      percent_full: Number(((nextOcc / Math.max(1, cur.safe_capacity_ceiling)) * 100).toFixed(1)),
      alert_state: nextAlert,
      gate_counts: nextGates,
      recent_events: [evt, ...cur.recent_events].slice(0, 40),
      isOfflineSandbox: true,
    };
    all[token] = nextState;
    writeSandboxMap(all);
    return nextState;
  }

  const res = await fetch(`${API_BASE}/api/live/${encodeURIComponent(token)}/tick`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ gate, delta }),
  });
  if (!res.ok) {
    let detail = `Tick failed (${res.status})`;
    try {
      const body = await res.json();
      if (body?.detail) detail = String(body.detail);
    } catch {
      // ignore
    }
    throw new Error(detail);
  }
  return (await res.json()) as LiveEventState;
}

export function liveEventStreamUrl(token: string): string | null {
  if (token.startsWith(SANDBOX_PREFIX)) return null;
  return `${API_BASE}/api/live/${encodeURIComponent(token)}/stream`;
}

export async function downloadLiveAuditLogCsv(token: string, state: LiveEventState): Promise<void> {
  let csvContent = '';
  if (token.startsWith(SANDBOX_PREFIX)) {
    const rows = [
      'recorded_at,venue_name,gate,delta,resulting_occupancy,safe_capacity_ceiling,alert_state',
      ...state.recent_events
        .slice()
        .reverse()
        .map(
          (e) =>
            `"${e.recorded_at}","${state.venue_name.replace(/"/g, '""')}","${e.gate.replace(/"/g, '""')}",${e.delta},${e.resulting_occupancy},${state.safe_capacity_ceiling},${e.alert_state}`
        ),
    ];
    csvContent = rows.join('\n');
  } else {
    const res = await fetch(
      `${API_BASE}/api/live/${encodeURIComponent(token)}/audit-log?format=csv`
    );
    if (!res.ok) throw new Error(`Unable to export CSV (${res.status})`);
    csvContent = await res.text();
  }

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `crowdflow-live-audit-${state.session_id.slice(0, 8)}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
