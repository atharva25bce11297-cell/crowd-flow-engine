import { Check, Copy, ExternalLink, Lock, QrCode, Radio } from 'lucide-react';
import QRCode from 'qrcode';
import { useEffect, useState } from 'react';
import {
  createLiveEventSession,
  createOfflineSandboxLiveSession,
} from '../../services/liveOpsApi';
import { useEntitlementStore } from '../../store/useEntitlementStore';
import { CreateLiveSessionResponse } from '../../types';

interface LiveMarshalQrCardProps {
  venueName: string;
  safeCapacityCeiling: number;
  comfortableCapacity: number;
  gateNames: string[];
  organizationHeader?: string;
}

export function LiveMarshalQrCard({
  venueName,
  safeCapacityCeiling,
  comfortableCapacity,
  gateNames,
  organizationHeader,
}: LiveMarshalQrCardProps) {
  const authenticated = useEntitlementStore((s) => s.authenticated);
  const canLaunchLiveQr = useEntitlementStore((s) =>
    Boolean(s.limits.canLaunchLiveQr ?? s.limits.live_marshal_qr ?? s.limits.clean_dossier)
  );
  const openUpgradeModal = useEntitlementStore((s) => s.openUpgradeModal);

  const [session, setSession] = useState<CreateLiveSessionResponse | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const origin =
    typeof window !== 'undefined' && window.location.origin
      ? window.location.origin
      : 'https://crowdflow-engine.com';
  const joinUrl = session ? `${origin}${session.join_path}` : `${origin}/live/preview-pending`;

  useEffect(() => {
    let cancelled = false;
    void QRCode.toString(joinUrl, {
      type: 'svg',
      margin: 1,
      width: 148,
      color: { dark: '#141413', light: '#FFFFFF' },
    })
      .then((svgText) => {
        if (cancelled) return;
        const encoded = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgText)}`;
        setQrDataUrl(encoded);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl(null);
      });
    return () => {
      cancelled = true;
    };
  }, [joinUrl]);

  const handleLaunchBackend = async () => {
    setError(null);
    if (!canLaunchLiveQr || !authenticated) {
      openUpgradeModal(
        'Launch Live Event Session (Zero-Camera Marshal QR) unlocks with Single-Event Permit Pass ($9 / ₹399) or Venue Pro.',
        'event_pass'
      );
      return;
    }
    setBusy(true);
    try {
      const created = await createLiveEventSession({
        venue_name: venueName,
        safe_capacity_ceiling: safeCapacityCeiling,
        comfortable_capacity: comfortableCapacity,
        gate_names: gateNames,
        ttl_hours: 48,
        organization_header: organizationHeader || undefined,
      });
      setSession(created);
    } catch (err) {
      setError(
        err instanceof Error
          ? `${err.message} — or click "Local Sandbox Preview" below to test offline.`
          : 'Backend live server unavailable — try Local Sandbox Preview.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleLaunchSandbox = () => {
    setError(null);
    const created = createOfflineSandboxLiveSession({
      venue_name: venueName,
      safe_capacity_ceiling: safeCapacityCeiling,
      comfortable_capacity: comfortableCapacity,
      gate_names: gateNames,
    });
    setSession(created);
  };

  const handleOpenLivePage = () => {
    if (!session || typeof window === 'undefined') return;
    window.history.pushState(null, '', session.join_path);
    window.dispatchEvent(new PopStateEvent('popstate'));
  };

  const handleCopy = async () => {
    if (!session) return;
    try {
      await navigator.clipboard.writeText(joinUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard restrictions
    }
  };

  return (
    <div className="p-4 rounded-[4px] border border-[var(--border-strong)] bg-[var(--bg-surface)] space-y-3 print-avoid-break">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-[0.08em] text-[var(--accent-thermal)]">
            <Radio className="w-3.5 h-3.5" />
            <span>ZERO-CAMERA LIVE MARSHAL QR · NO APP · NO CAMERAS · ZERO PII</span>
          </div>
          <h4 className="text-sm font-semibold text-[var(--text-primary)]">
            Event-Day Gate Clicker &amp; Safe Ceiling Sync ({safeCapacityCeiling.toLocaleString()} max active)
          </h4>
          <p className="text-[11px] text-[var(--text-secondary)] max-w-2xl">
            Gate marshals scan this short-lived QR code with any phone browser to tap +1 / -1 / +5 entries across{' '}
            <strong>{gateNames.join(', ')}</strong>. At 85% and 100%, every phone receives an instant Phase 5 Gate-Hold alert.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 print:hidden">
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleLaunchBackend()}
            className="h-8 px-3 rounded-[4px] action-primary text-[11px] font-semibold inline-flex items-center gap-1.5 disabled:opacity-55"
          >
            {!canLaunchLiveQr ? (
              <Lock className="w-3.5 h-3.5" />
            ) : (
              <QrCode className="w-3.5 h-3.5" />
            )}
            <span>
              {!canLaunchLiveQr
                ? 'Launch Live Event Session (Pro)'
                : busy
                ? 'Creating Token...'
                : session
                ? 'Rotate Event QR'
                : 'Launch Live Event Session'}
            </span>
          </button>
          {canLaunchLiveQr && (
            <button
              type="button"
              onClick={handleLaunchSandbox}
              className="h-8 px-2.5 rounded-[4px] well-concrete text-[10.5px] font-mono text-[var(--text-primary)] hover:opacity-90"
              title="Test the mobile /live/:token clicker locally without a backend server"
            >
              Offline Sandbox QR
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="p-2 rounded-[3px] border border-[#D99B26]/50 bg-[#D99B26]/10 text-[10.5px] text-[var(--text-primary)]">
          {error}
        </div>
      )}

      <div className="relative">
        <div
          className={`grid grid-cols-1 sm:grid-cols-[156px_1fr] gap-4 items-center p-3 rounded-[4px] bg-[var(--bg-surface-subtle)] border border-[var(--border-hairline)] ${
            !canLaunchLiveQr ? 'blur-[2.5px] pointer-events-none select-none opacity-60' : ''
          }`}
          aria-hidden={!canLaunchLiveQr}
        >
          <div className="w-[148px] h-[148px] rounded-[4px] bg-[#FFFFFF] border border-[#DFDCD3] p-1.5 flex items-center justify-center mx-auto sm:mx-0">
            {qrDataUrl ? (
              <img
                src={qrDataUrl}
                alt="Zero-Camera Live Marshal QR Code"
                className="w-full h-full object-contain"
              />
            ) : (
              <QrCode className="w-12 h-12 text-[#52504A]" />
            )}
          </div>

          <div className="space-y-2 text-[11px]">
            <div className="font-mono text-[10px] uppercase tracking-[0.06em] text-[var(--text-muted)]">
              {session
                ? session.isOfflineSandbox
                  ? 'ACTIVE SANDBOX TOKEN (LOCAL DEVICE PREVIEW)'
                  : `ACTIVE ZERO-PII SESSION · EXPIRES ${new Date(session.expires_at).toLocaleString()}`
                : 'SAMPLE QR PREVIEW — CLICK "LAUNCH LIVE EVENT SESSION" BEFORE PRINT'}
            </div>
            <div className="p-2 rounded-[3px] bg-[var(--bg-surface)] border border-[var(--border-hairline)] font-mono text-[10.5px] text-[var(--text-primary)] break-all">
              {joinUrl}
            </div>
            <div className="flex flex-wrap items-center gap-2 print:hidden">
              {session ? (
                <>
                  <button
                    type="button"
                    onClick={handleOpenLivePage}
                    className="h-7 px-2.5 rounded-[3px] action-primary text-[10.5px] font-semibold inline-flex items-center gap-1"
                  >
                    <span>Open Mobile Gate Clicker</span>
                    <ExternalLink className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleCopy()}
                    className="h-7 px-2.5 rounded-[3px] well-concrete text-[10.5px] font-mono inline-flex items-center gap-1 text-[var(--text-primary)]"
                  >
                    {copied ? <Check className="w-3 h-3 text-[var(--status-pass)]" /> : <Copy className="w-3 h-3" />}
                    <span>{copied ? 'Copied' : 'Copy Join URL'}</span>
                  </button>
                </>
              ) : (
                <span className="text-[10.5px] text-[var(--text-muted)]">
                  Contains an opaque cryptographic session key only — zero venue secrets, cameras, or attendee data.
                </span>
              )}
            </div>
          </div>
        </div>

        {!canLaunchLiveQr && (
          <div className="absolute inset-0 flex items-center justify-center p-4 print:hidden">
            <div className="max-w-md w-full rounded-[6px] panel-concrete border border-[var(--accent-thermal)]/55 p-4 text-center space-y-2 shadow-xl">
              <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-[3px] bg-[var(--accent-thermal)]/12 text-[var(--accent-thermal)] font-mono text-[10px] font-semibold uppercase">
                <Lock className="w-3 h-3" />
                <span>Live Marshal QR Locked</span>
              </div>
              <p className="text-xs text-[var(--text-primary)] font-medium">
                Generate short-lived zero-PII QR gate clickers with automated 85% &amp; 100% Phase 5 Gate-Hold alerts.
              </p>
              <button
                type="button"
                onClick={() =>
                  openUpgradeModal(
                    'Launch Live Event Session (QR) unlocks with ₹399 Event Pass ($9) or ₹200/mo Venue Pro.',
                    'event_pass'
                  )
                }
                className="h-8 px-4 rounded-[4px] action-primary text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <Lock className="w-3.5 h-3.5" />
                <span>Unlock Live Event QR</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
