import { CheckCircle2, Lock, Mail, ShieldCheck, User, X } from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import { loginAccount, registerAccount } from '../../services/api';
import { useEntitlementStore } from '../../store/useEntitlementStore';
import { simEngine, useSimStore } from '../../store/useSimStore';

declare global {
  interface Window {
    turnstile?: {
      render: (
        container: HTMLElement,
        options: {
          sitekey: string;
          theme?: 'light' | 'dark' | 'auto';
          appearance?: 'always' | 'execute' | 'interaction-only';
          callback: (token: string) => void;
          'expired-callback'?: () => void;
          'error-callback'?: () => void;
        }
      ) => string;
      reset: (widgetId?: string) => void;
      remove: (widgetId?: string) => void;
    };
  }
}

const CONFIGURED_TURNSTILE_SITE_KEY = (
  (import.meta as unknown as { env?: { VITE_TURNSTILE_SITE_KEY?: string } }).env
    ?.VITE_TURNSTILE_SITE_KEY || ''
).trim();

const TURNSTILE_SCRIPT_SRC =
  'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
const DEV_TURNSTILE_TOKEN = 'dev-turnstile-token-ok';

let turnstileScriptPromise: Promise<NonNullable<Window['turnstile']>> | null = null;

function loadTurnstileApi(): Promise<NonNullable<Window['turnstile']>> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Browser window unavailable for Turnstile.'));
  }
  if (window.turnstile) {
    return Promise.resolve(window.turnstile);
  }
  if (turnstileScriptPromise) {
    return turnstileScriptPromise;
  }

  turnstileScriptPromise = new Promise((resolve, reject) => {
    let settled = false;
    let pollId: number | undefined;
    let timeoutId: number | undefined;

    const cleanup = () => {
      if (pollId !== undefined) window.clearInterval(pollId);
      if (timeoutId !== undefined) window.clearTimeout(timeoutId);
    };

    const succeed = () => {
      if (settled || !window.turnstile) return;
      settled = true;
      cleanup();
      resolve(window.turnstile);
    };

    const existingScript = document.querySelector<HTMLScriptElement>(
      'script[src*="challenges.cloudflare.com/turnstile/v0/api.js"]'
    );
    const script = existingScript ?? document.createElement('script');

    const fail = (message: string) => {
      if (settled) return;
      settled = true;
      cleanup();
      turnstileScriptPromise = null;
      if (script.parentNode) {
        script.parentNode.removeChild(script);
      }
      reject(new Error(message));
    };

    const onLoad = () => {
      if (window.turnstile) {
        succeed();
        return;
      }
      pollId = window.setInterval(() => {
        if (window.turnstile) succeed();
      }, 50);
    };

    const onError = () => {
      fail(
        'Cloudflare Turnstile script failed to load. It may be blocked by a browser shield or ad-blocker.'
      );
    };

    script.addEventListener('load', onLoad, { once: true });
    script.addEventListener('error', onError, { once: true });

    if (!existingScript) {
      script.src = TURNSTILE_SCRIPT_SRC;
      script.async = true;
      script.defer = true;
      document.head.appendChild(script);
    } else if (window.turnstile) {
      succeed();
      return;
    }

    timeoutId = window.setTimeout(() => {
      if (window.turnstile) {
        succeed();
      } else {
        fail(
          'Cloudflare Turnstile security check timed out or was blocked by a browser shield/ad-blocker.'
        );
      }
    }, 10000);
  });

  return turnstileScriptPromise;
}

/**
 * Zero-Trust Operator Authentication Modal:
 * - Embeds Cloudflare Turnstile when VITE_TURNSTILE_SITE_KEY is configured,
 *   or provides a clean dev-mode Turnstile fallback when unset.
 * - Enforces display_name regex allowlist & >=10 char password rule
 * - Uses HttpOnly cookie session via backend (zero tokens stored in localStorage/URLs)
 */
export function AuthModal() {
  const authModalOpen = useSimStore((s) => s.authModalOpen);
  const authInitialMode = useSimStore((s) => s.authInitialMode);
  const authPromptReason = useSimStore((s) => s.authPromptReason);
  const closeAuthModal = useSimStore((s) => s.closeAuthModal);
  const setUser = useSimStore((s) => s.setUser);
  const refreshEntitlement = useEntitlementStore((s) => s.refreshEntitlement);

  const [mode, setMode] = useState<'LOGIN' | 'REGISTER'>('LOGIN');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [turnstileToken, setTurnstileToken] = useState('');
  const [turnstileReady, setTurnstileReady] = useState(false);
  const [turnstileError, setTurnstileError] = useState<string | null>(null);
  const [devVerified, setDevVerified] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const turnstileBoxRef = useRef<HTMLDivElement>(null);
  const widgetIdRef = useRef<string | undefined>(undefined);

  const isDevFallback = !CONFIGURED_TURNSTILE_SITE_KEY;

  const resetTurnstileWidget = () => {
    setTurnstileToken('');
    if (!isDevFallback && widgetIdRef.current && window.turnstile) {
      try {
        window.turnstile.reset(widgetIdRef.current);
      } catch {
        // ignore reset errors if widget unmounted
      }
    }
  };

  useEffect(() => {
    if (authModalOpen) {
      setMode(authInitialMode);
      setError(null);
    }
  }, [authModalOpen, authInitialMode]);

  useEffect(() => {
    if (!authModalOpen) {
      setTurnstileToken('');
      setTurnstileReady(false);
      setTurnstileError(null);
      setDevVerified(false);
      return;
    }

    if (isDevFallback) {
      setDevVerified(true);
      setTurnstileToken(DEV_TURNSTILE_TOKEN);
      setTurnstileReady(true);
      setTurnstileError(null);
      return;
    }

    let cancelled = false;
    setTurnstileToken('');
    setTurnstileReady(false);
    setTurnstileError(null);

    void loadTurnstileApi()
      .then((turnstile) => {
        if (cancelled) return;
        const el = turnstileBoxRef.current;
        if (!el) return;

        if (widgetIdRef.current) {
          try {
            turnstile.remove(widgetIdRef.current);
          } catch {
            // ignore
          }
          widgetIdRef.current = undefined;
        }
        el.innerHTML = '';

        widgetIdRef.current = turnstile.render(el, {
          sitekey: CONFIGURED_TURNSTILE_SITE_KEY,
          theme: 'light',
          callback: (token: string) => {
            setTurnstileToken(token);
            setTurnstileError(null);
          },
          'expired-callback': () => {
            setTurnstileToken('');
          },
          'error-callback': () => {
            setTurnstileToken('');
            setTurnstileError(
              'Cloudflare Turnstile verification could not complete. Check browser shields/ad-blockers and retry.'
            );
          },
        });
        setTurnstileReady(true);
      })
      .catch((err) => {
        if (cancelled) return;
        setTurnstileReady(false);
        setTurnstileToken('');
        setTurnstileError(
          err instanceof Error
            ? err.message
            : 'Unable to load Cloudflare Turnstile security check.'
        );
      });

    return () => {
      cancelled = true;
      if (widgetIdRef.current && window.turnstile) {
        try {
          window.turnstile.remove(widgetIdRef.current);
        } catch {
          // ignore
        }
        widgetIdRef.current = undefined;
      }
      setTurnstileReady(false);
    };
  }, [authModalOpen, isDevFallback]);

  if (!authModalOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (mode === 'REGISTER' && !/^[a-zA-Z0-9 _.-]{2,40}$/.test(displayName.trim())) {
      setError('Display name must be 2–40 safe alphanumeric characters (no scripts/tags).');
      return;
    }
    if (!turnstileToken) {
      setError('Please complete the Cloudflare Turnstile verification check first.');
      return;
    }

    setLoading(true);
    try {
      if (mode === 'LOGIN') {
        const res = await loginAccount({
          email,
          password,
          turnstile_token: turnstileToken,
        });
        setUser(res.user);
      } else {
        const res = await registerAccount({
          email,
          password,
          display_name: displayName.trim(),
          turnstile_token: turnstileToken,
        });
        setUser(res.user);
      }
      await refreshEntitlement(true);
      const ent = useEntitlementStore.getState();
      if (ent.authenticated && ent.limits.neural_sfm) {
        void simEngine.neuralSfm.init(true);
      }
      closeAuthModal();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
      resetTurnstileWidget();
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[2px] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Operator Authentication"
    >
      <div className="max-w-md w-full max-h-[90vh] overflow-y-auto rounded-[6px] panel-concrete p-5 sm:p-6 space-y-4 text-[var(--text-primary)]">
        <div className="flex items-center justify-between border-b border-[var(--border-hairline)] pb-3">
          <div>
            <h2 className="text-base font-semibold text-[var(--text-primary)]">
              {mode === 'LOGIN' ? 'Operator Sign In' : 'Create Safety Operator Profile'}
            </h2>
            <p className="text-xs text-[var(--text-secondary)] mt-0.5">
              {authPromptReason || 'HttpOnly session security · Zero PII in URLs'}
            </p>
          </div>
          <button
            type="button"
            onClick={closeAuthModal}
            className="p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)] transition"
            aria-label="Close authentication modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-2 p-0.5 rounded well-concrete">
          <button
            type="button"
            onClick={() => {
              if (mode !== 'LOGIN') {
                setMode('LOGIN');
                setError(null);
                resetTurnstileWidget();
              }
            }}
            className={`py-1.5 rounded-[3px] text-xs font-medium transition ${
              mode === 'LOGIN'
                ? 'bg-[var(--action-primary)] text-[var(--action-primary-text)] font-semibold'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => {
              if (mode !== 'REGISTER') {
                setMode('REGISTER');
                setError(null);
                resetTurnstileWidget();
              }
            }}
            className={`py-1.5 rounded-[3px] text-xs font-medium transition ${
              mode === 'REGISTER'
                ? 'bg-[var(--action-primary)] text-[var(--action-primary-text)] font-semibold'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            Sign Up
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          {mode === 'REGISTER' && (
            <div>
              <label className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1">
                Display Name
              </label>
              <div className="relative">
                <User className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-3 top-2.5" />
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={40}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Alex Rivera"
                  className="w-full pl-9 pr-3 py-2 rounded-[4px] well-concrete text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--thermal-safe)]"
                />
              </div>
            </div>
          )}

          <div>
            <label className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1">
              Work Email
            </label>
            <div className="relative">
              <Mail className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-3 top-2.5" />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="operator@venue.org"
                className="w-full pl-9 pr-3 py-2 rounded-[4px] well-concrete text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--thermal-safe)]"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1">
              Password {mode === 'REGISTER' ? '(min 10 chars)' : ''}
            </label>
            <div className="relative">
              <Lock className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-3 top-2.5" />
              <input
                type="password"
                required
                minLength={mode === 'REGISTER' ? 10 : 1}
                maxLength={128}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••••••"
                className="w-full pl-9 pr-3 py-2 rounded-[4px] well-concrete text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--thermal-safe)]"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-wider text-[var(--text-muted)]">
              <span className="flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-[var(--thermal-safe)]" />
                <span>Cloudflare Turnstile</span>
              </span>
              {isDevFallback && <span>DEV SANDBOX MODE</span>}
            </div>

            {isDevFallback ? (
              <button
                type="button"
                onClick={() => {
                  const next = !devVerified;
                  setDevVerified(next);
                  setTurnstileToken(next ? DEV_TURNSTILE_TOKEN : '');
                }}
                aria-pressed={devVerified}
                className="w-full min-h-[48px] rounded-[4px] border border-[var(--border-hairline)] well-concrete px-3 py-2 flex items-center justify-between text-xs transition hover:border-[var(--border-strong)]"
              >
                <span className="flex items-center gap-2 text-[var(--text-primary)]">
                  <CheckCircle2
                    className={`w-4 h-4 ${
                      devVerified ? 'text-[var(--status-pass)]' : 'text-[var(--text-muted)]'
                    }`}
                  />
                  <span>
                    {devVerified
                      ? 'Verified (Dev Turnstile Fallback)'
                      : 'Click to verify (Dev Turnstile Fallback)'}
                  </span>
                </span>
                <span className="text-[10px] font-mono text-[var(--text-muted)]">
                  VITE_TURNSTILE_SITE_KEY unset
                </span>
              </button>
            ) : (
              <div className="relative min-h-[65px] rounded-[4px] border border-[var(--border-hairline)] well-concrete flex items-center justify-center px-2 py-1.5">
                {!turnstileReady && !turnstileError && (
                  <span className="pointer-events-none absolute inset-0 flex items-center justify-center text-[11px] font-mono text-[var(--text-muted)]">
                    Loading security check...
                  </span>
                )}
                {turnstileError && (
                  <span className="relative z-10 text-[11px] text-[var(--status-fail)] text-center px-2">
                    {turnstileError}
                  </span>
                )}
                <div
                  ref={turnstileBoxRef}
                  className={
                    turnstileError
                      ? 'hidden'
                      : 'w-full flex items-center justify-center min-h-[65px]'
                  }
                />
              </div>
            )}
          </div>

          {error && (
            <div className="p-2.5 rounded-[4px] bg-[var(--status-fail-bg)] border border-[var(--status-fail)]/45 text-[var(--status-fail)] text-xs">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 rounded-[4px] action-primary disabled:opacity-60 text-xs font-semibold transition"
          >
            {loading
              ? 'Verifying & Signing In...'
              : mode === 'LOGIN'
              ? 'Sign In to Workspace'
              : 'Create Account & Continue'}
          </button>
        </form>

        <p className="text-[11px] text-[var(--text-muted)] text-center">
          Explorer Free ($0 / ₹0) stays available for Analytical SFM simulations &amp; preset venues.
        </p>
      </div>
    </div>
  );
}
