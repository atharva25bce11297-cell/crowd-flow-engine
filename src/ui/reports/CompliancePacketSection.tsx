import { Building2, CheckSquare, FileCheck2, ShieldAlert, Users } from 'lucide-react';
import { COMPLIANCE_LEGAL_NOTICE } from '../../constants/legal';
import {
  ComplianceVenueMetrics,
  GroundCrewDeploymentPlan,
} from '../../engine/deploymentPlan';
import { VenueScenario } from '../../store/useProjectStore';
import { ChaosAuditReport, UnitSystem } from '../../types';
import { formatArea, formatLengthCompact } from '../../utils/units';

export type ComplianceTemplateId = 'india_noc' | 'uk_martyns_law' | 'global_insurance';
export type MartynsTier = 'standard' | 'enhanced';

interface CompliancePacketSectionProps {
  templateId: ComplianceTemplateId;
  martynsTier: MartynsTier;
  onChangeMartynsTier: (tier: MartynsTier) => void;
  firmName: string;
  clientName?: string;
  eventDateRef?: string;
  firmLogoDataUrl?: string | null;
  venueName: string;
  run: VenueScenario;
  baselinePeak: number | null;
  targetDemand: number;
  unitSystem: UnitSystem;
  metrics: ComplianceVenueMetrics;
  deploymentPlan: GroundCrewDeploymentPlan;
  chaosAudit: ChaosAuditReport | null;
  currency: 'USD' | 'INR';
  totalRent: number;
  totalBuy: number;
}

export function CompliancePacketSection({
  templateId,
  martynsTier,
  onChangeMartynsTier,
  firmName,
  clientName = '',
  eventDateRef = '',
  firmLogoDataUrl = null,
  venueName,
  run,
  baselinePeak,
  targetDemand,
  unitSystem,
  metrics,
  deploymentPlan,
  chaosAudit,
  currency,
  totalRent,
  totalBuy,
}: CompliancePacketSectionProps) {
  const safeCeiling = deploymentPlan.safeThresholdPeople;
  const rsetSec = run.metrics.rsetSec ?? Math.round(metrics.estimatedClearMinutes * 60);
  const asetSec = run.metrics.asetTargetSec;
  const rsetMargin = asetSec - rsetSec;
  const barrierReductionPct =
    baselinePeak && baselinePeak > 0.1
      ? Math.max(0, Math.round(((baselinePeak - run.metrics.peakDensity) / baselinePeak) * 100))
      : 0;

  return (
    <div className="space-y-4 rounded-[4px] border border-[var(--border-strong)] bg-[var(--bg-surface)] p-4">
      {/* Packet Header & Optional Sanitized White-Label Banner */}
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--border-hairline)] pb-3 print-avoid-break">
        <div className="space-y-1 min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2 text-[10px] font-mono uppercase tracking-[0.08em] text-[var(--accent-thermal)]">
            <FileCheck2 className="w-3.5 h-3.5" />
            <span>
              {templateId === 'india_noc'
                ? 'INDIA · POLICE NOC & NDMA BANDOBAST SUBMISSION PACKET (10-DAY ADVANCE FORMAT)'
                : templateId === 'uk_martyns_law'
                ? `UK · TERRORISM (PROTECTION OF PREMISES) / MARTYN'S LAW READINESS PACK`
                : 'GLOBAL · EVENT INSURANCE & LIFE-SAFETY EGRESS DOSSIER'}
            </span>
          </div>
          <h3 className="text-base font-semibold text-[var(--text-primary)]">
            {templateId === 'india_noc'
              ? `Local Authority Crowd NOC & Bandobast Brief — ${venueName}`
              : templateId === 'uk_martyns_law'
              ? `Martyn's Law Duty Readiness (${martynsTier === 'standard' ? 'Standard Tier 200–799' : 'Enhanced Tier 800+'}) — ${venueName}`
              : `Underwriter Egress, Resilience & Hardware Schedule — ${venueName}`}
          </h3>
        </div>

        <div className="flex flex-col items-start sm:items-end gap-1.5 max-w-full min-w-0">
          {(firmName || clientName || eventDateRef || firmLogoDataUrl) && (
            <div className="px-2.5 py-1.5 rounded-[3px] border border-[var(--border-strong)] bg-[var(--bg-surface-subtle)] text-[10px] font-mono text-[var(--text-primary)] flex flex-wrap items-center gap-2.5 max-w-full overflow-hidden">
              {firmLogoDataUrl && (
                <img
                  src={firmLogoDataUrl}
                  alt={firmName ? `${firmName} logo` : 'Agency firm logo'}
                  className="h-7 max-w-[88px] object-contain rounded-[2px] bg-[#FFFFFF] p-0.5 border border-[var(--border-hairline)] shrink-0"
                />
              )}
              <div className="space-y-0.5 text-left sm:text-right min-w-0 break-words">
                {firmName && (
                  <div className="flex items-center justify-end gap-1 font-semibold">
                    <Building2 className="w-3 h-3 text-[var(--accent-thermal)] shrink-0" />
                    <span>PREPARED BY: {firmName}</span>
                  </div>
                )}
                {clientName && (
                  <div className="text-[var(--text-secondary)]">PREPARED FOR: {clientName}</div>
                )}
                {eventDateRef && (
                  <div className="text-[var(--text-muted)]">REF / DATE: {eventDateRef}</div>
                )}
              </div>
            </div>
          )}

          {templateId === 'uk_martyns_law' && (
            <div
              role="group"
              aria-label="Martyn's Law venue tier"
              className="flex rounded-[3px] well-concrete p-0.5 text-[10px] font-mono print:hidden"
            >
              {(
                [
                  { id: 'standard', label: 'Standard (200–799)' },
                  { id: 'enhanced', label: 'Enhanced (800+)' },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => onChangeMartynsTier(t.id)}
                  className={`px-2 py-1 rounded-[2px] transition ${
                    martynsTier === t.id
                      ? 'bg-[var(--accent-primary)] text-[var(--action-primary-text)] font-semibold'
                      : 'text-[var(--text-muted)]'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* TEMPLATE 1: INDIA — POLICE NOC & NDMA BANDOBAST PACKET */}
      {templateId === 'india_noc' && (
        <div className="space-y-4 text-[11px]">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 font-mono tabular-nums">
            <div className="p-2.5 rounded-[3px] well-concrete">
              <div className="text-[9px] uppercase text-[var(--text-muted)]">Net Usable Floor Area</div>
              <div className="text-sm font-semibold text-[var(--text-primary)] mt-0.5">
                {formatArea(metrics.netUsableAreaM2, unitSystem)}
              </div>
            </div>
            <div className="p-2.5 rounded-[3px] well-concrete">
              <div className="text-[9px] uppercase text-[var(--text-muted)]">Aggregate Exit Width</div>
              <div className="text-sm font-semibold text-[var(--text-primary)] mt-0.5">
                {formatLengthCompact(metrics.aggregateExitWidthM, unitSystem, 1)} ({metrics.totalEgressCapacityPpm.toLocaleString()} ppl/min)
              </div>
            </div>
            <div className="p-2.5 rounded-[3px] well-concrete">
              <div className="text-[9px] uppercase text-[var(--text-muted)]">Safe Occupancy Ceiling</div>
              <div className="text-sm font-semibold text-[var(--status-pass)] mt-0.5">
                {safeCeiling.toLocaleString()} ppl (≤3.5/m²)
              </div>
            </div>
            <div className="p-2.5 rounded-[3px] well-concrete">
              <div className="text-[9px] uppercase text-[var(--text-muted)]">Approach Backlog Risk</div>
              <div className="text-sm font-semibold text-[var(--text-primary)] mt-0.5">
                {metrics.approachBacklogPeakPplM2 !== null
                  ? `${metrics.approachBacklogPeakPplM2.toFixed(1)} ppl/m² (${metrics.approachBacklogStatus})`
                  : `${run.metrics.peakDensity.toFixed(1)} ppl/m² (Run Chaos Audit)`}
              </div>
            </div>
          </div>

          {/* Aggregate Exit-Width Table */}
          <div className="space-y-1.5 print-avoid-break">
            <div className="text-[10px] font-mono uppercase tracking-[0.06em] text-[var(--text-muted)]">
              1. VERIFIED EXIT MOUTHS &amp; AGGREGATE FLOW CAPACITY TABLE
            </div>
            <div className="rounded-[3px] border border-[var(--border-hairline)] overflow-x-auto">
              <table className="w-full text-left border-collapse text-[10.5px] font-mono">
                <thead>
                  <tr className="bg-[var(--bg-surface-subtle)] border-b border-[var(--border-hairline)] text-[var(--text-muted)] uppercase text-[9.5px]">
                    <th className="py-1.5 px-2.5">Exit / Gate</th>
                    <th className="py-1.5 px-2">Compass Side</th>
                    <th className="py-1.5 px-2 text-right">Clear Width</th>
                    <th className="py-1.5 px-2.5 text-right">Est. Discharge</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-hairline)]">
                  {metrics.exitClusters.map((ex) => (
                    <tr key={ex.id}>
                      <td className="py-1.5 px-2.5 font-semibold text-[var(--text-primary)]">{ex.gateLabel}</td>
                      <td className="py-1.5 px-2 text-[var(--text-secondary)]">{ex.edgeLabel}</td>
                      <td className="py-1.5 px-2 text-right tabular-nums text-[var(--text-primary)]">
                        {formatLengthCompact(ex.widthM, unitSystem, 1)}
                      </td>
                      <td className="py-1.5 px-2.5 text-right tabular-nums text-[var(--status-pass)]">
                        {ex.flowCapacityPpm.toLocaleString()} ppl/min
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Marshal Post Roster & Bandobast Checkpoints */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="p-3 rounded-[3px] border border-[var(--border-hairline)] bg-[var(--bg-surface-subtle)] space-y-2 print-avoid-break">
              <div className="text-[10px] font-mono uppercase tracking-[0.06em] text-[var(--text-muted)] flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5 text-[var(--accent-thermal)]" />
                <span>2. MARSHAL / POLICE BANDOBAST POST ROSTER</span>
              </div>
              <ul className="space-y-1.5 text-[10.5px]">
                {metrics.marshalPosts.map((mp) => (
                  <li key={mp.postId} className="p-2 rounded-[2px] bg-[var(--bg-surface)] border border-[var(--border-hairline)]">
                    <div className="font-mono font-semibold text-[var(--text-primary)]">
                      {mp.postId} · {mp.station}
                    </div>
                    <div className="text-[var(--text-secondary)]">Location: {mp.offsetDesc}</div>
                    <div className="text-[var(--text-muted)]">Duty: {mp.duty}</div>
                  </li>
                ))}
              </ul>
            </div>

            <div className="p-3 rounded-[3px] border border-[var(--border-hairline)] bg-[var(--bg-surface-subtle)] space-y-2 print-avoid-break">
              <div className="text-[10px] font-mono uppercase tracking-[0.06em] text-[var(--text-muted)] flex items-center gap-1.5">
                <CheckSquare className="w-3.5 h-3.5 text-[var(--accent-thermal)]" />
                <span>3. FIRE / AMBULANCE CORRIDOR &amp; PHASE 5 SIGN-OFF</span>
              </div>
              <div className="space-y-1.5 text-[10.5px] text-[var(--text-primary)]">
                <div>[ ] Approach road &amp; outer queue chute clear of parked vehicles ≥ 50 m outside Entry Gate.</div>
                <div>[ ] Fire tender &amp; ambulance lane verified unobstructed (≥ 3.6 m perimeter / ≥ 1.8 m internal flanks).</div>
                <div>[ ] Labeled Barricade Plan (IDs {deploymentPlan.layoutRows.map((r) => r.calloutId).join(', ') || 'Baseline Clear'}) chalked from {deploymentPlan.anchorDatum.label}.</div>
                <div>[ ] Phase 5 Gate-Hold SOP acknowledged: pause outer admission immediately at {safeCeiling.toLocaleString()} count.</div>
                <div className="pt-2 border-t border-[var(--border-hairline)] grid grid-cols-2 gap-2 font-mono text-[9.5px] text-[var(--text-muted)]">
                  <div>Site Safety Officer Sign / Date: ________________</div>
                  <div>Police / Municipal Duty Insp.: ________________</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TEMPLATE 2: UK — MARTYN'S LAW READINESS PACK */}
      {templateId === 'uk_martyns_law' && (
        <div className="space-y-4 text-[11px]">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 font-mono tabular-nums">
            <div className="p-2.5 rounded-[3px] well-concrete">
              <div className="text-[9px] uppercase text-[var(--text-muted)]">Assessed Tier</div>
              <div className="text-sm font-semibold text-[var(--text-primary)] mt-0.5">
                {martynsTier === 'standard' ? 'Standard (200–799)' : 'Enhanced (800+)'}
              </div>
            </div>
            <div className="p-2.5 rounded-[3px] well-concrete">
              <div className="text-[9px] uppercase text-[var(--text-muted)]">Safe Capacity Redline</div>
              <div className="text-sm font-semibold text-[var(--status-pass)] mt-0.5">
                {safeCeiling.toLocaleString()} / {targetDemand.toLocaleString()} ppl
              </div>
            </div>
            <div className="p-2.5 rounded-[3px] well-concrete">
              <div className="text-[9px] uppercase text-[var(--text-muted)]">RSET / ASET Margin</div>
              <div className="text-sm font-semibold text-[var(--text-primary)] mt-0.5">
                {rsetSec}s / {asetSec}s ({rsetMargin >= 0 ? `+${rsetMargin}s` : `${rsetMargin}s`})
              </div>
            </div>
            <div className="p-2.5 rounded-[3px] well-concrete">
              <div className="text-[9px] uppercase text-[var(--text-muted)]">Peak Density Reduction</div>
              <div className="text-sm font-semibold text-[var(--status-pass)] mt-0.5">
                -{barrierReductionPct}% ({baselinePeak?.toFixed(1) ?? '--'} → {run.metrics.peakDensity.toFixed(1)})
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {[
              {
                title: '1. Evacuation Procedure (Egress)',
                metric: `Aggregate width ${formatLengthCompact(metrics.aggregateExitWidthM, unitSystem, 1)} across ${metrics.exitClusters.length} exits (est. ${metrics.totalEgressCapacityPpm.toLocaleString()} ppl/min).`,
                items: [
                  'Outward-swinging final exits unlocked & free of stanchion tip-over hazards (>= 2.5 ppl/m² rated gear only).',
                  `Secondary relief exit routing validated via ${chaosAudit ? 'Blocked-Exit Chaos Shock' : 'BFS multi-exit pathfinding'}.`,
                ],
              },
              {
                title: '2. Invacuation & Perimeter Hold',
                metric: `Gate-hold turnstile threshold calibrated at ${safeCeiling.toLocaleString()} inside (≤ 3.5 ppl/m² ceiling).`,
                items: [
                  'Stewards stationed upstream to halt external inflow in 3–5 minute containment waves during external incidents.',
                  'Approach queue segregated using weighted/steel dividers cleanly outside choke zones.',
                ],
              },
              {
                title: '3. Lockdown & Physical Vulnerability Reduction',
                metric: `${deploymentPlan.bom.reduce((a, b) => a + b.quantity, 0)} physical mitigation units staged; peak density reduced by ${barrierReductionPct}%.`,
                items: [
                  'Primary perimeter doors & rear relief corridors assigned named keyholders for rapid compartmental isolation.',
                  martynsTier === 'enhanced'
                    ? 'Enhanced Duty Evidence: CCTV/Zero-Camera clicker monitoring + written security coordinator risk review attached.'
                    : 'Standard Duty Evidence: Proportionate low-cost physical splitter/marshal procedure briefed to all front-of-house staff.',
                ],
              },
              {
                title: '4. Communication & Chaos Stress Evidence',
                metric: chaosAudit
                  ? `Venue Resilience Score: ${chaosAudit.resilienceScore}/100 (Grade ${chaosAudit.grade}).`
                  : 'Run 4-Scenario Chaos Audit in Simulate tab to attach resilience score.',
                items: [
                  'Pre-scripted PA evacuation/invacuation announcements assigned to Duty Manager & Floor Lead.',
                  'Live Marshal QR clicker channel synchronized to Safe Capacity Ceiling for simultaneous radio alerts.',
                ],
              },
            ].map((card) => (
              <div
                key={card.title}
                className="p-3 rounded-[3px] border border-[var(--border-hairline)] bg-[var(--bg-surface-subtle)] space-y-1.5"
              >
                <div className="font-mono text-[10px] font-semibold uppercase text-[var(--text-primary)]">
                  {card.title}
                </div>
                <div className="font-mono text-[10px] text-[var(--accent-thermal)]">{card.metric}</div>
                <ul className="space-y-1 text-[10.5px] text-[var(--text-secondary)]">
                  {card.items.map((item, idx) => (
                    <li key={idx}>[ ] {item}</li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TEMPLATE 3: GLOBAL — EVENT INSURANCE & EGRESS DOSSIER */}
      {templateId === 'global_insurance' && (
        <div className="space-y-3 text-[11px]">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 font-mono tabular-nums">
            <div className="p-2.5 rounded-[3px] well-concrete">
              <div className="text-[9px] uppercase text-[var(--text-muted)]">Worst Fruin LOS</div>
              <div className="text-sm font-semibold text-[var(--text-primary)] mt-0.5">
                LOS {run.metrics.worstLos} ({run.metrics.peakDensity.toFixed(2)} ppl/m²)
              </div>
            </div>
            <div className="p-2.5 rounded-[3px] well-concrete">
              <div className="text-[9px] uppercase text-[var(--text-muted)]">Resilience Audit</div>
              <div className="text-sm font-semibold text-[var(--text-primary)] mt-0.5">
                {chaosAudit ? `${chaosAudit.resilienceScore}/100 (${chaosAudit.grade})` : 'Pending 4-Shock Run'}
              </div>
            </div>
            <div className="p-2.5 rounded-[3px] well-concrete">
              <div className="text-[9px] uppercase text-[var(--text-muted)]">3D Snapshot Plate</div>
              <div className="text-sm font-semibold text-[var(--text-primary)] mt-0.5">
                {run.snapshotDataUrl ? 'Attached Below' : 'Capture in 3D Twin'}
              </div>
            </div>
            <div className="p-2.5 rounded-[3px] well-concrete">
              <div className="text-[9px] uppercase text-[var(--text-muted)]">Hardware Schedule ({currency})</div>
              <div className="text-sm font-semibold text-[var(--text-primary)] mt-0.5">
                {currency === 'INR'
                  ? `₹${totalRent.toLocaleString()}/d rent · ₹${totalBuy.toLocaleString()} buy`
                  : `$${totalRent.toLocaleString()}/d rent · $${totalBuy.toLocaleString()} buy`}
              </div>
            </div>
          </div>
          <p className="text-[10.5px] text-[var(--text-secondary)]">
            This underwriter package binds the deterministic simulation seed (#{run.seed}), RSET/ASET margin ({rsetSec}s / {asetSec}s), Safe Gate-Hold Ceiling ({safeCeiling.toLocaleString()} occupants), itemized allowlisted BOM, and tape-measure Crew Setup Manual below into one verifiable pre-event engineering record.
          </p>
        </div>
      )}

      {/* Mandatory Engineering Notice */}
      <div className="p-2.5 rounded-[3px] border border-[var(--border-strong)] bg-[var(--bg-surface-subtle)] flex items-start gap-2 text-[10.5px] text-[var(--text-secondary)] print-avoid-break">
        <ShieldAlert className="w-4 h-4 text-[var(--accent-thermal)] shrink-0 mt-0.5" />
        <span>{COMPLIANCE_LEGAL_NOTICE}</span>
      </div>
    </div>
  );
}
