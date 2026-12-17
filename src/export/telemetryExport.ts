import { DeploymentRow } from '../engine/deploymentPlan';
import { triggerBlobDownload } from './tacticalBrief';
import {
  ChaosAuditReport,
  DensityPoint,
  RerouteDirective,
  TelemetryPoint,
  VenueGrid,
} from '../types';

function csvSafeCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return '';
  let text = String(value);
  if (/^[=+\-@\t\r]/.test(text)) {
    text = `'${text}`;
  }
  if (/[",\n\r]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

export interface RawTelemetryExportInput {
  venueName: string;
  scenarioName: string;
  seed: number;
  grid: VenueGrid;
  telemetryHistory: TelemetryPoint[];
  densityHistory: DensityPoint[];
  seriesFallback?: number[];
  chaosAudit: ChaosAuditReport | null;
  directives: RerouteDirective[];
  layoutRows: DeploymentRow[];
}

export function buildRawTelemetryPayload(input: RawTelemetryExportInput) {
  const cellM = input.grid.widthMeters / Math.max(1, input.grid.cols);
  const perSecondCurve =
    input.telemetryHistory.length > 0
      ? input.telemetryHistory.map((pt) => ({
          simTimeSec: Number(pt.simTime.toFixed(2)),
          peakDensityPplM2: Number(pt.peakDensity.toFixed(3)),
          meanDensityPplM2: Number(pt.meanDensity.toFixed(3)),
          throughputPpm: Math.round(pt.throughputPpm),
          meanSpeedMps: Number(pt.meanSpeedMps.toFixed(3)),
        }))
      : input.densityHistory.length > 0
      ? input.densityHistory.map((pt, idx) => ({
          simTimeSec: idx,
          peakDensityPplM2: Number(pt.density.toFixed(3)),
          meanDensityPplM2: Number((pt.density * 0.55).toFixed(3)),
          throughputPpm: null,
          meanSpeedMps: null,
        }))
      : (input.seriesFallback ?? []).map((d, idx) => ({
          simTimeSec: idx * 3,
          peakDensityPplM2: Number(d.toFixed(3)),
          meanDensityPplM2: Number((d * 0.55).toFixed(3)),
          throughputPpm: null,
          meanSpeedMps: null,
        }));

  const rowByDirective = new Map(input.layoutRows.map((r) => [r.directiveId, r]));
  const barrierCoordinates = input.directives.map((d, idx) => {
    const row = rowByDirective.get(d.id);
    const worldXM = Number(((d.gridX - input.grid.cols * 0.5) * cellM).toFixed(2));
    const worldZM = Number(((d.gridZ - input.grid.rows * 0.5) * cellM).toFixed(2));
    const angleDeg = row?.angleDeg ?? Math.round((((d.angleRad ?? 0) * 180) / Math.PI + 360) % 180);
    return {
      calloutId: row?.calloutId ?? d.calloutId ?? `B${idx + 1}`,
      directiveType: d.type,
      hardwareId: d.hardwareId ?? 'steel_barricade',
      hardwareName: row?.hardwareName ?? d.label,
      unitCount: d.unitCount ?? 1,
      modularLengthM: Number((d.modularLengthM ?? 2.0).toFixed(2)),
      gridX: Number(d.gridX.toFixed(2)),
      gridZ: Number(d.gridZ.toFixed(2)),
      worldXM,
      worldZM,
      angleDeg,
      anchorOffsetDesc: row?.anchorOffsetDesc ?? '',
      wallClearanceDesc: row?.wallClearanceDesc ?? '',
      minFlankClearanceM: row?.minFlankClearanceM ?? null,
    };
  });

  return {
    schema: 'crowdflow.agency.telemetry.v1',
    exportedAt: new Date().toISOString(),
    venue: {
      name: input.venueName,
      scenarioName: input.scenarioName,
      seed: input.seed,
      cols: input.grid.cols,
      rows: input.grid.rows,
      widthMeters: input.grid.widthMeters,
      cellWidthMeters: Number(cellM.toFixed(3)),
    },
    densityCurve: perSecondCurve,
    chaosAudit: input.chaosAudit
      ? {
          resilienceScore: input.chaosAudit.resilienceScore,
          grade: input.chaosAudit.grade,
          weakestScenarioTitle: input.chaosAudit.weakestScenarioTitle,
          summary: input.chaosAudit.summary,
          scenarios: input.chaosAudit.scenarios,
        }
      : null,
    modularBarrierCoordinates: barrierCoordinates,
  };
}

export function downloadRawTelemetryJson(input: RawTelemetryExportInput): void {
  const payload = buildRawTelemetryPayload(input);
  const slug = input.venueName.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 32) || 'venue';
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  triggerBlobDownload(blob, `crowdflow-telemetry-${slug}.json`);
}

export function downloadRawTelemetryCsv(input: RawTelemetryExportInput): void {
  const payload = buildRawTelemetryPayload(input);
  const lines: string[] = [];

  lines.push('SECTION,FIELD_A,FIELD_B,FIELD_C,FIELD_D,FIELD_E,FIELD_F,FIELD_G,FIELD_H');
  lines.push(
    [
      'META',
      csvSafeCell(payload.venue.name),
      csvSafeCell(payload.venue.scenarioName),
      `seed=${payload.venue.seed}`,
      `span_m=${payload.venue.widthMeters}`,
      `grid=${payload.venue.cols}x${payload.venue.rows}`,
      csvSafeCell(payload.exportedAt),
      '',
      '',
    ].join(',')
  );

  lines.push('DENSITY_CURVE,sim_time_sec,peak_density_ppl_m2,mean_density_ppl_m2,throughput_ppm,mean_speed_mps,,,');
  for (const pt of payload.densityCurve) {
    lines.push(
      [
        'DENSITY_CURVE',
        csvSafeCell(pt.simTimeSec),
        csvSafeCell(pt.peakDensityPplM2),
        csvSafeCell(pt.meanDensityPplM2),
        csvSafeCell(pt.throughputPpm),
        csvSafeCell(pt.meanSpeedMps),
        '',
        '',
        '',
      ].join(',')
    );
  }

  if (payload.chaosAudit) {
    lines.push(
      'CHAOS_AUDIT,scenario_id,title,shock_summary,peak_density_ppl_m2,crush_exposure_sec,trapped_count,status,score'
    );
    for (const sc of payload.chaosAudit.scenarios) {
      lines.push(
        [
          'CHAOS_AUDIT',
          csvSafeCell(sc.id),
          csvSafeCell(sc.title),
          csvSafeCell(sc.shockSummary),
          csvSafeCell(sc.peakDensityPplM2),
          csvSafeCell(sc.crushExposureSec),
          csvSafeCell(sc.trappedCount),
          csvSafeCell(sc.status),
          csvSafeCell(sc.score),
        ].join(',')
      );
    }
  }

  lines.push(
    'BARRIER_COORDS,callout_id,hardware_id,units,length_m,grid_x,grid_z,world_x_m,world_z_m_angle_deg'
  );
  for (const b of payload.modularBarrierCoordinates) {
    lines.push(
      [
        'BARRIER_COORDS',
        csvSafeCell(b.calloutId),
        csvSafeCell(b.hardwareId),
        csvSafeCell(b.unitCount),
        csvSafeCell(b.modularLengthM),
        csvSafeCell(b.gridX),
        csvSafeCell(b.gridZ),
        csvSafeCell(b.worldXM),
        csvSafeCell(`${b.worldZM}m @ ${b.angleDeg}deg | ${b.anchorOffsetDesc}`),
      ].join(',')
    );
  }

  const slug = input.venueName.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 32) || 'venue';
  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8' });
  triggerBlobDownload(blob, `crowdflow-telemetry-${slug}.csv`);
}
