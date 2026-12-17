import { UnitSystem } from '../types';

export const METERS_TO_FEET = 3.28084;
export const SQM_TO_SQFT = 10.7639104;

export function toDisplayLength(meters: number, unit: UnitSystem): number {
  return unit === 'imperial' ? meters * METERS_TO_FEET : meters;
}

export function toDisplayArea(sqMeters: number, unit: UnitSystem): number {
  return unit === 'imperial' ? sqMeters * SQM_TO_SQFT : sqMeters;
}

export function lengthUnitLabel(unit: UnitSystem): 'm' | 'ft' {
  return unit === 'imperial' ? 'ft' : 'm';
}

export function areaUnitLabel(unit: UnitSystem): 'm²' | 'ft²' {
  return unit === 'imperial' ? 'ft²' : 'm²';
}

export function formatLength(meters: number, unit: UnitSystem, decimals = 1): string {
  const val = toDisplayLength(meters, unit);
  return `${val.toFixed(decimals)} ${lengthUnitLabel(unit)}`;
}

export function formatLengthCompact(meters: number, unit: UnitSystem, decimals = 0): string {
  const val = toDisplayLength(meters, unit);
  return `${val.toFixed(decimals)}${lengthUnitLabel(unit)}`;
}

export function formatArea(sqMeters: number, unit: UnitSystem): string {
  const val = Math.round(toDisplayArea(sqMeters, unit));
  return `${val.toLocaleString()} ${areaUnitLabel(unit)}`;
}

export function formatDimensions(
  widthMeters: number,
  depthMeters: number,
  unit: UnitSystem,
  decimals = 1
): string {
  const w = toDisplayLength(widthMeters, unit).toFixed(decimals);
  const d = toDisplayLength(depthMeters, unit).toFixed(decimals);
  const u = lengthUnitLabel(unit);
  return `${w}${u} × ${d}${u}`;
}
