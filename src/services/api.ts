import {
  BillingMeResponse,
  BillingPlanId,
  CreateSharedDossierResponse,
  DevSandboxPlanId,
  PublicSharedDossierResponse,
  RerouteDirective,
  SavedRunRecord,
  SavedVenueItem,
  SharedDossierSnapshot,
  UserProfile,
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

function normalizeUser(raw: UserProfile): UserProfile {
  const dn = raw.display_name || raw.full_name || 'Operator';
  return { ...raw, display_name: dn, full_name: dn };
}

/**
 * Zero-Trust API client:
 * - Strictly relies on HttpOnly; Secure; SameSite=Lax cookies via `credentials: 'include'`.
 * - Never stores JWTs or user IDs in localStorage or URL query strings.
 */
async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (!(init.body instanceof FormData) && !headers.has('Content-Type') && init.body) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    credentials: 'include',
    headers,
  });
  if (!res.ok) {
    let msg = `Request failed (${res.status})`;
    try {
      const errBody = await res.json();
      if (errBody?.detail) {
        msg = typeof errBody.detail === 'string' ? errBody.detail : JSON.stringify(errBody.detail);
      }
    } catch {
      // keep default status error
    }
    throw new Error(msg);
  }
  return (await res.json()) as T;
}

export async function registerAccount(payload: {
  email: string;
  password: string;
  display_name: string;
  turnstile_token: string;
}): Promise<{ user: UserProfile }> {
  const data = await apiFetch<{ user: UserProfile }>('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return { user: normalizeUser(data.user) };
}

export async function loginAccount(payload: {
  email: string;
  password: string;
  turnstile_token: string;
}): Promise<{ user: UserProfile }> {
  const data = await apiFetch<{ user: UserProfile }>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return { user: normalizeUser(data.user) };
}

export async function logoutAccount(): Promise<void> {
  try {
    await apiFetch('/api/auth/logout', { method: 'POST' });
  } catch {
    // clear local UI state even if offline
  }
}

export async function fetchCurrentUser(): Promise<UserProfile | null> {
  try {
    const res = await apiFetch<{ user: UserProfile }>('/api/auth/me');
    return normalizeUser(res.user);
  } catch {
    return null;
  }
}

export async function fetchBillingMe(): Promise<BillingMeResponse | null> {
  try {
    const res = await fetch(`${API_BASE}/api/billing/me`, { credentials: 'include' });
    if (res.status === 401 || res.status === 403) {
      return {
        authenticated: false,
        user: null,
        entitlement: {
          plan_tier: 'free',
          status: 'inactive',
          provider: null,
          currency: 'USD',
          current_period_end: null,
          pricing: { pro_monthly: { USD: 300, INR: 20000 } },
          limits: {
            max_agents: 500,
            max_venues: 1,
            neural_sfm: false,
            topological_optimizer: false,
            auto_blueprint_trace: false,
            unlimited_scenarios: false,
            clean_dossier: false,
          },
        },
      };
    }
    if (!res.ok) return null;
    const data = (await res.json()) as BillingMeResponse;
    return {
      ...data,
      user: data.user ? normalizeUser(data.user) : null,
    };
  } catch {
    return null;
  }
}

export async function createBillingCheckout(payload: {
  plan_id: BillingPlanId;
  currency: 'USD' | 'INR';
  quantity?: number;
  provider?: 'dodo' | 'razorpay';
}): Promise<{
  checkout_url: string;
  session_id: string;
  provider: string;
  currency: string;
  total_minor_units: number;
}> {
  return apiFetch('/api/billing/checkout', {
    method: 'POST',
    body: JSON.stringify({
      plan_id: payload.plan_id,
      currency: payload.currency,
      quantity: payload.quantity ?? 1,
      ...(payload.provider ? { provider: payload.provider } : {}),
    }),
  });
}

export async function createBillingPortal(): Promise<{ portal_url: string }> {
  return apiFetch('/api/billing/portal', { method: 'POST' });
}

export async function redeemProCode(code: string): Promise<{ redeemed: boolean; plan_tier: string; status: string }> {
  return apiFetch('/api/billing/redeem', {
    method: 'POST',
    body: JSON.stringify({ code }),
  });
}

export async function sandboxActivatePro(
  currency: 'USD' | 'INR',
  planId: DevSandboxPlanId = 'pro_monthly'
): Promise<{
  processed: boolean;
  plan_tier: string;
  status: string;
}> {
  return apiFetch('/api/billing/sandbox-activate', {
    method: 'POST',
    body: JSON.stringify({ plan_id: planId, currency, quantity: 1 }),
  });
}

/**
 * Fetches Pro-only ONNX Neural SFM weights via short-lived pre-signed URL or direct authenticated stream.
 * Returns null cleanly when free/unauthenticated so the engine stays in open Analytical SFM mode.
 */
export async function fetchProNeuralModelBuffer(): Promise<ArrayBuffer | null> {
  try {
    const res = await fetch(`${API_BASE}/api/pro/neural-session`, {
      method: 'POST',
      credentials: 'include',
    });
    if (!res.ok) return null;
    const ctype = res.headers.get('content-type') || '';
    if (ctype.includes('application/json')) {
      const payload = (await res.json()) as { mode?: string; url?: string };
      if (payload.url) {
        const binRes = await fetch(payload.url, { cache: 'no-store' });
        if (!binRes.ok) return null;
        return await binRes.arrayBuffer();
      }
      return null;
    }
    return await res.arrayBuffer();
  } catch {
    return null;
  }
}

export async function fetchCalibrationSummary(): Promise<unknown | null> {
  try {
    const res = await fetch(`${API_BASE}/api/calibration/summary`, {
      credentials: 'include',
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

export async function exportProDossier(payload: {
  venue_name: string;
  scenario_name: string;
  seed_id: string;
  baseline_peak_density: number;
  mitigated_peak_density: number;
  rset_sec?: number | null;
  aset_sec?: number;
  min_throat_m?: number;
  notes?: string[];
}): Promise<{ dossier_id: string; watermarked: boolean; html: string; peak_delta_pct: number }> {
  return apiFetch('/api/pro/export-dossier', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function createSharedDossier(
  payload: SharedDossierSnapshot & { ttl_days?: number }
): Promise<CreateSharedDossierResponse> {
  return apiFetch<CreateSharedDossierResponse>('/api/share/dossier', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function fetchSharedDossier(token: string): Promise<PublicSharedDossierResponse> {
  const res = await fetch(`${API_BASE}/api/share/${encodeURIComponent(token)}`, {
    cache: 'no-store',
  });
  if (!res.ok) {
    let msg = `Unable to load shared review (${res.status})`;
    try {
      const errBody = await res.json();
      if (errBody?.detail) msg = String(errBody.detail);
    } catch {
      // ignore parse failure
    }
    throw new Error(msg);
  }
  return (await res.json()) as PublicSharedDossierResponse;
}

export async function saveVenueRevision(payload: {
  name: string;
  cols: number;
  rows: number;
  width_meters: number;
  cells: number[];
  parent_venue_id?: string | null;
  original_blueprint_data_url?: string | null;
}): Promise<SavedVenueItem> {
  const res = await apiFetch<{ venue: SavedVenueItem }>('/api/venues', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return res.venue;
}

export async function listSavedVenues(): Promise<SavedVenueItem[]> {
  const res = await apiFetch<{ venues: SavedVenueItem[] }>('/api/venues');
  return res.venues;
}

export async function getSavedVenue(venueId: string): Promise<SavedVenueItem> {
  const res = await apiFetch<{ venue: SavedVenueItem }>(`/api/venues/${venueId}`);
  return res.venue;
}

export async function deleteSavedVenue(venueId: string): Promise<void> {
  await apiFetch<{ deleted: boolean }>(`/api/venues/${venueId}`, { method: 'DELETE' });
}

export async function saveSimulationRun(payload: {
  venue_id: string;
  crowd_size: number;
  arrival_mode: string;
  baseline_peak_density: number;
  optimized_peak_density: number;
  crush_risk_before: number;
  crush_risk_after: number;
  avg_transit_sec?: number | null;
  active_tier: number;
  directives_json: RerouteDirective[];
  dispatch_notes_json: string[];
  output_image_data_url: string;
}): Promise<SavedRunRecord> {
  const res = await apiFetch<{ run: SavedRunRecord }>('/api/runs', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return res.run;
}

export async function listVenueRuns(venueId: string): Promise<SavedRunRecord[]> {
  const res = await apiFetch<{ runs: SavedRunRecord[] }>(`/api/venues/${venueId}/runs`);
  return res.runs;
}

export interface ServerParsedBlueprint {
  cols: number;
  rows: number;
  widthMeters: number;
  name: string;
  cells: number[];
  exteriorMask?: number[];
  autoInverted?: boolean;
  isCadLineArt: boolean;
  theme: {
    mode: 'CUSTOM_IMAGE';
    pavementColor: string;
    buildingColor: string;
    rooftopColor: string;
    floorTextureUrl?: string | null;
    cellColors?: number[] | null;
  };
}

/** Calls Pro/Free sanitized blueprint parser cleanly */
export async function parseBlueprintOnServer(
  file: File,
  threshold: number,
  widthMeters: number,
  name: string,
  invert?: boolean,
  proOnly = false
): Promise<ServerParsedBlueprint | null> {
  try {
    const form = new FormData();
    form.append('file', file);
    form.append('threshold', String(threshold));
    form.append('width_meters', String(widthMeters));
    form.append('name', name);
    if (invert !== undefined) {
      form.append('invert', String(invert));
    }

    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 3500);
    const endpoint = proOnly ? '/api/pro/parse-blueprint' : '/api/blueprints/parse';
    const res = await fetch(`${API_BASE}${endpoint}`, {
      method: 'POST',
      credentials: 'include',
      body: form,
      signal: ctrl.signal,
    });
    clearTimeout(timer);
    if (!res.ok) return null;
    return (await res.json()) as ServerParsedBlueprint;
  } catch {
    return null;
  }
}

export interface ServerOptimizeResponse {
  activeTier: 0 | 1 | 2 | 3;
  cells: number[];
  directives: RerouteDirective[];
  dispatchOrders: string[];
  diagnosisSummary: string;
  estimatedPostPeakDensity: number;
  estimatedRiskAfterPct: number;
  avgTransitSec: number;
  candidatesEvaluated: number;
  lossScore: number;
}

/** Calls Server/Pro optimizer endpoint via HttpOnly cookie */
export async function optimizeLayoutOnServer(payload: {
  cols: number;
  rows: number;
  width_meters: number;
  cells: number[];
  density_grid?: number[];
  active_people: number;
  peak_density: number;
  incoming_rate_per_min: number;
  throughput_per_min: number;
  hotspot?: { x: number; z: number } | null;
}, proOnly = false): Promise<ServerOptimizeResponse | null> {
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 3500);
    const endpoint = proOnly ? '/api/pro/optimize-layout' : '/api/optimize';
    const res = await fetch(`${API_BASE}${endpoint}`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: ctrl.signal,
    });
    clearTimeout(timer);
    if (!res.ok) return null;
    return (await res.json()) as ServerOptimizeResponse;
  } catch {
    return null;
  }
}
