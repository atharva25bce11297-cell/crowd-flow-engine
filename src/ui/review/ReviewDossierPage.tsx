import {
  Building2,
  Calendar,
  FileCheck2,
  Printer,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { COMPLIANCE_LEGAL_NOTICE, ENGINEERING_DISCLAIMER, FZ_JUELICH_ATTRIBUTION } from '../../constants/legal';
import { fetchSharedDossier } from '../../services/api';
import { readReviewTokenFromPathname, useSimStore } from '../../store/useSimStore';
import { PublicSharedDossierResponse } from '../../types';
import { formatArea, formatLengthCompact } from '../../utils/units';

function isSafeImageDataUrl(url?: string | null): boolean {
  if (!url) return false;
  return /^data:image\/(png|jpeg|webp|svg\+xml);base64,[A-Za-z0-9+/=]+$/i.test(url.trim());
}

export function ReviewDossierPage() {
  const setPage = useSimStore((s) => s.setPage);
  const token = readReviewTokenFromPathname();

  const [data, setData] = useState<PublicSharedDossierResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!token) {
      setError('Missing client review token in URL.');
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    void fetchSharedDossier(token)
      .then((res) => {
        if (cancelled) return;
        setData(res);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : 'Unable to load shared client review.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [token]);

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F7F6F2] text-[#141413] flex items-center justify-center p-6 font-mono text-xs">
        Loading Executive Safety Review Dossier...
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="min-h-screen bg-[#F7F6F2] text-[#141413] flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-[6px] bg-[#FFFFFF] border border-[#DFDCD3] p-6 space-y-4 shadow-sm">
          <div className="text-[11px] font-mono uppercase tracking-[0.08em] text-[#C83E2B] font-semibold">
            CLIENT SAFETY REVIEW
          </div>
          <h1 className="text-lg font-semibold text-[#141413]">Review Link Unavailable</h1>
          <p className="text-xs text-[#52504A] leading-relaxed">
            {error ?? 'This shared review link is invalid or has expired.'}
          </p>
          <button
            type="button"
            onClick={() => {
              window.history.pushState(null, '', '/');
              setPage('INTRO');
            }}
            className="h-9 px-4 rounded-[4px] bg-[#141413] text-[#FFFFFF] text-xs font-semibold"
          >
            Open CrowdFlow Engine
          </button>
        </div>
      </div>
    );
  }

  const d = data.dossier;
  const rsetMargin = d.rset_sec !== null ? Math.round(d.aset_target_sec - d.rset_sec) : null;
  const deltaPct =
    d.peak_density_before > 0.05
      ? Math.max(0, Math.round(((d.peak_density_before - d.peak_density_after) / d.peak_density_before) * 100))
      : 0;
  const isPass = d.peak_density_after < 3.5 && d.worst_los !== 'F';
  const curSym = d.currency === 'INR' ? '₹' : '$';

  return (
    <div className="min-h-screen w-full overflow-x-hidden bg-[#F7F6F2] text-[#141413] py-6 sm:py-8 px-3.5 sm:px-8 print:bg-[#FFFFFF] print:p-0">
      <div className="max-w-[960px] mx-auto space-y-6">
        {/* Top Utility Strip (Hidden on Print) */}
        <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
          <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-[4px] bg-[#EFECE4] border border-[#DFDCD3] text-[10.5px] font-mono text-[#52504A]">
            <ShieldCheck className="w-3.5 h-3.5 text-[#2E6F5E]" />
            <span>READ-ONLY CLIENT REVIEW · ZERO LOGIN · EXPIRES {new Date(data.expires_at).toLocaleDateString()}</span>
          </div>

          <button
            type="button"
            onClick={() => window.print()}
            className="h-9 px-4 rounded-[4px] bg-[#141413] text-[#FFFFFF] text-xs font-semibold inline-flex items-center gap-1.5 hover:opacity-90 transition"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print / Save Executive PDF</span>
          </button>
        </div>

        {/* Executive Presentation Sheet */}
        <article className="rounded-[6px] bg-[#FFFFFF] border border-[#DFDCD3] p-4 sm:p-8 space-y-6 shadow-sm print:shadow-none print:border-0 print:p-0">
          {/* White-Label Cover Header */}
          <header className="border-b-2 border-[#141413] pb-5 space-y-4 print-avoid-break">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="flex items-center gap-3.5 min-w-0">
                {isSafeImageDataUrl(d.firm_logo_data_url) && (
                  <img
                    src={d.firm_logo_data_url ?? undefined}
                    alt={`${d.firm_name || 'Agency'} logo`}
                    className="h-12 max-w-[140px] object-contain rounded-[4px] border border-[#DFDCD3] bg-[#FCFBF8] p-1 shrink-0"
                  />
                )}
                <div className="space-y-1 min-w-0">
                  <div className="text-[10px] font-mono uppercase tracking-[0.10em] text-[#C84B24] font-semibold">
                    EXECUTIVE CROWD SAFETY &amp; EGRESS REVIEW DOSSIER
                  </div>
                  <h1 className="text-xl sm:text-3xl font-semibold tracking-[-0.03em] text-[#141413] break-words">
                    {d.venue_name}
                  </h1>
                  <div className="text-xs font-mono text-[#52504A]">
                    Scenario: {d.scenario_name} · Deterministic Seed #{d.seed}
                  </div>
                </div>
              </div>

              <span
                className={`px-3 py-1.5 rounded-[3px] font-mono text-xs font-bold uppercase tracking-[0.06em] border ${
                  isPass
                    ? 'bg-[#E8F3EF] text-[#1F5648] border-[#2E6F5E]/40'
                    : 'bg-[#FEF3C7] text-[#92400E] border-[#D99B26]/50'
                }`}
              >
                {isPass ? 'PASS (MODELED)' : `REVIEW · LOS ${d.worst_los}`}
              </span>
            </div>

            {/* Prepared By / Prepared For / Event Date Cover Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
              <div className="p-3 rounded-[4px] bg-[#F7F6F2] border border-[#DFDCD3] space-y-0.5">
                <div className="text-[9.5px] font-mono uppercase tracking-[0.06em] text-[#6B6860] flex items-center gap-1">
                  <Building2 className="w-3 h-3 text-[#C84B24]" />
                  <span>Prepared By</span>
                </div>
                <div className="text-xs font-semibold text-[#141413]">
                  {d.firm_name || 'Licensed Crowd Safety Consultancy'}
                </div>
              </div>
              <div className="p-3 rounded-[4px] bg-[#F7F6F2] border border-[#DFDCD3] space-y-0.5">
                <div className="text-[9.5px] font-mono uppercase tracking-[0.06em] text-[#6B6860] flex items-center gap-1">
                  <UserCheck className="w-3 h-3 text-[#C84B24]" />
                  <span>Prepared For (Client / Authority)</span>
                </div>
                <div className="text-xs font-semibold text-[#141413]">
                  {d.client_name || 'Municipal / Venue Review Board'}
                </div>
              </div>
              <div className="p-3 rounded-[4px] bg-[#F7F6F2] border border-[#DFDCD3] space-y-0.5">
                <div className="text-[9.5px] font-mono uppercase tracking-[0.06em] text-[#6B6860] flex items-center gap-1">
                  <Calendar className="w-3 h-3 text-[#C84B24]" />
                  <span>Event Date / Ref ID</span>
                </div>
                <div className="text-xs font-semibold font-mono text-[#141413]">
                  {d.event_date_ref || new Date(data.created_at).toLocaleDateString()}
                </div>
              </div>
            </div>
          </header>

          {/* Key Quantitative Outcomes */}
          <section className="grid grid-cols-2 sm:grid-cols-4 gap-3 font-mono tabular-nums">
            <div className="p-3 rounded-[4px] bg-[#FCFBF8] border border-[#DFDCD3]">
              <div className="text-[9.5px] uppercase text-[#6B6860]">Peak Density (Before → After)</div>
              <div className="text-base font-bold text-[#141413] mt-1">
                {d.peak_density_before.toFixed(1)} → {d.peak_density_after.toFixed(2)} ppl/m²
              </div>
              <div className="text-[10px] text-[#2E6F5E] font-semibold mt-0.5">
                -{deltaPct}% mitigation · LOS {d.worst_los}
              </div>
            </div>

            <div className="p-3 rounded-[4px] bg-[#FCFBF8] border border-[#DFDCD3]">
              <div className="text-[9.5px] uppercase text-[#6B6860]">Safe Capacity Ceiling</div>
              <div className="text-base font-bold text-[#141413] mt-1">
                {d.safe_capacity_ceiling !== null ? d.safe_capacity_ceiling.toLocaleString() : '--'} ppl
              </div>
              <div className="text-[10px] text-[#52504A] mt-0.5">
                Demand: {d.target_demand.toLocaleString()} ppl (≤3.5/m²)
              </div>
            </div>

            <div className="p-3 rounded-[4px] bg-[#FCFBF8] border border-[#DFDCD3]">
              <div className="text-[9.5px] uppercase text-[#6B6860]">RSET vs ASET Target</div>
              <div className="text-base font-bold text-[#141413] mt-1">
                {d.rset_sec !== null ? `${d.rset_sec}s` : 'Modeled'} / {d.aset_target_sec}s
              </div>
              <div className="text-[10px] text-[#52504A] mt-0.5">
                {rsetMargin !== null ? `Margin: ${rsetMargin >= 0 ? '+' : ''}${rsetMargin}s` : 'Inflow containment'}
              </div>
            </div>

            <div className="p-3 rounded-[4px] bg-[#FCFBF8] border border-[#DFDCD3]">
              <div className="text-[9.5px] uppercase text-[#6B6860]">Resilience Audit</div>
              <div className="text-base font-bold text-[#141413] mt-1">
                {d.resilience_score !== null ? `${d.resilience_score}/100` : 'Pending'}
              </div>
              <div className="text-[10px] text-[#52504A] mt-0.5">
                {d.resilience_grade ? `Grade ${d.resilience_grade}` : '4-Shock Stress Suite'}
              </div>
            </div>
          </section>

          {/* 3D Snapshot Plate */}
          {isSafeImageDataUrl(d.snapshot_thumbnail_url) && (
            <section className="rounded-[4px] border border-[#DFDCD3] bg-[#FCFBF8] overflow-hidden print-avoid-break">
              <div className="px-3 py-1.5 border-b border-[#DFDCD3] bg-[#EFECE4] flex items-center justify-between text-[10px] font-mono text-[#52504A]">
                <span>3D ARCHITECTURAL DIGITAL TWIN SNAPSHOT</span>
                <span>VERIFIED SCENARIO PLATE</span>
              </div>
              <div className="p-2 bg-[#EAE6DF] flex items-center justify-center">
                <img
                  src={d.snapshot_thumbnail_url ?? undefined}
                  alt={`3D simulation snapshot of ${d.venue_name}`}
                  className="max-h-[340px] w-auto object-contain rounded-[2px]"
                />
              </div>
            </section>
          )}

          {/* Compliance Template Summary */}
          <section className="p-4 rounded-[4px] bg-[#FCFBF8] border border-[#DFDCD3] space-y-3">
            <div className="flex items-center gap-2 text-[10.5px] font-mono uppercase tracking-[0.08em] text-[#C84B24] font-semibold">
              <FileCheck2 className="w-3.5 h-3.5" />
              <span>{d.compliance_summary.template_label || 'REGULATORY COMPLIANCE SUMMARY'}</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 font-mono text-xs tabular-nums">
              <div className="p-2.5 rounded-[3px] bg-[#FFFFFF] border border-[#DFDCD3]">
                <div className="text-[9.5px] uppercase text-[#6B6860]">Net Usable Floor</div>
                <div className="font-semibold mt-0.5">
                  {formatArea(d.compliance_summary.net_usable_area_m2 || 0, d.unit_system)}
                </div>
              </div>
              <div className="p-2.5 rounded-[3px] bg-[#FFFFFF] border border-[#DFDCD3]">
                <div className="text-[9.5px] uppercase text-[#6B6860]">Aggregate Exit Width</div>
                <div className="font-semibold mt-0.5">
                  {formatLengthCompact(d.compliance_summary.aggregate_exit_width_m || 0, d.unit_system, 1)}
                </div>
              </div>
              <div className="p-2.5 rounded-[3px] bg-[#FFFFFF] border border-[#DFDCD3]">
                <div className="text-[9.5px] uppercase text-[#6B6860]">Egress Discharge Cap</div>
                <div className="font-semibold mt-0.5">
                  {(d.compliance_summary.egress_capacity_ppm || 0).toLocaleString()} ppl/min
                </div>
              </div>
            </div>
            {d.compliance_summary.notes?.length > 0 && (
              <ul className="space-y-1 text-xs text-[#3F3E3A]">
                {d.compliance_summary.notes.map((note, idx) => (
                  <li key={idx}>• {note}</li>
                ))}
              </ul>
            )}
          </section>

          {/* 4-Scenario Chaos Audit Table */}
          {d.chaos_scenarios.length > 0 && (
            <section className="space-y-2 print-avoid-break">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-[10.5px] font-mono uppercase tracking-[0.08em] text-[#52504A] font-semibold">
                  4-SCENARIO AUTOMATED CHAOS &amp; RESILIENCE AUDIT
                </div>
                {d.resilience_score !== null && (
                  <span className="px-2 py-0.5 rounded-[2px] bg-[#EFECE4] border border-[#DFDCD3] font-mono text-[10px] font-semibold">
                    SCORE {d.resilience_score}/100 ({d.resilience_grade ?? 'B'})
                  </span>
                )}
              </div>
              {d.resilience_summary && (
                <p className="text-xs text-[#52504A]">{d.resilience_summary}</p>
              )}
              <div className="rounded-[4px] border border-[#DFDCD3] overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-[#EFECE4] border-b border-[#DFDCD3] font-mono text-[10px] uppercase text-[#52504A]">
                      <th className="py-2 px-3">Shock Scenario</th>
                      <th className="py-2 px-3">Condition</th>
                      <th className="py-2 px-3 text-right">Peak Density</th>
                      <th className="py-2 px-3 text-right">Crush Exp.</th>
                      <th className="py-2 px-3 text-right">Verdict</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#DFDCD3]">
                    {d.chaos_scenarios.map((sc, idx) => (
                      <tr key={idx}>
                        <td className="py-2 px-3 font-medium text-[#141413]">{sc.title}</td>
                        <td className="py-2 px-3 text-[#52504A]">{sc.shock_summary}</td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums">
                          {sc.peak_density.toFixed(2)} ppl/m²
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums">
                          {sc.crush_exposure_sec.toFixed(1)}s
                        </td>
                        <td className="py-2 px-3 text-right font-mono font-semibold">{sc.status}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {/* BOM Summary */}
          <section className="space-y-2 print-avoid-break">
            <div className="text-[10.5px] font-mono uppercase tracking-[0.08em] text-[#52504A] font-semibold">
              MITIGATION HARDWARE BILL OF MATERIALS ({d.currency})
            </div>
            {d.bom_summary.length === 0 ? (
              <div className="p-3 rounded-[4px] bg-[#FCFBF8] border border-[#DFDCD3] text-xs text-[#52504A]">
                Zero physical barriers staged — baseline structural capacity review.
              </div>
            ) : (
              <div className="rounded-[4px] border border-[#DFDCD3] overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-[#EFECE4] border-b border-[#DFDCD3] font-mono text-[10px] uppercase text-[#52504A]">
                      <th className="py-2 px-3">Hardware Class</th>
                      <th className="py-2 px-3">Callouts</th>
                      <th className="py-2 px-3 text-right">Qty</th>
                      <th className="py-2 px-3 text-right">1-Day Rent</th>
                      <th className="py-2 px-3 text-right">Buy Est.</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#DFDCD3]">
                    {d.bom_summary.map((line, idx) => (
                      <tr key={idx}>
                        <td className="py-2 px-3">
                          <div className="font-medium text-[#141413]">{line.hardware_name}</div>
                          <div className="text-[10px] font-mono text-[#6B6860]">{line.rating}</div>
                        </td>
                        <td className="py-2 px-3 font-mono text-[#C84B24] font-semibold">
                          {line.callouts.join(', ') || '—'}
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums">{line.quantity}</td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums">
                          {line.rent_subtotal !== null ? `${curSym}${line.rent_subtotal.toLocaleString()}` : 'RFQ'}
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums">
                          {line.buy_subtotal !== null ? `${curSym}${line.buy_subtotal.toLocaleString()}` : 'Rental Only'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Engineering Boundary Footer */}
          <footer className="pt-4 border-t border-[#DFDCD3] space-y-1.5 text-[10.5px] text-[#52504A] leading-relaxed">
            <div className="p-2.5 rounded-[3px] bg-[#FCFBF8] border border-[#DFDCD3] flex items-start gap-2">
              <ShieldAlert className="w-4 h-4 text-[#C84B24] shrink-0 mt-0.5" />
              <span>{COMPLIANCE_LEGAL_NOTICE}</span>
            </div>
            <p>{ENGINEERING_DISCLAIMER}</p>
            <p className="font-mono text-[10px] text-[#6B6860]">
              {FZ_JUELICH_ATTRIBUTION.shortText} · Review Share ID: {data.share_id}
            </p>
          </footer>
        </article>
      </div>
    </div>
  );
}
