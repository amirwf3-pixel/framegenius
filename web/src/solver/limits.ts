/** Shared input ranges and unit conversions (mirrored in src/framegenius/limits.py). */

export interface Limit {
  min: number;
  max: number;
  step: number;
  unit: string;
}

export const GPA_TO_KN_M2 = 1e6;
export const CM2_TO_M2 = 1e-4;
export const CM4_TO_M4 = 1e-8;

export const LIMITS: Record<string, Limit> = {
  coord_m: { min: -1000, max: 1000, step: 0.25, unit: 'm' },
  E_GPa: { min: 1, max: 1000, step: 1, unit: 'GPa' },
  A_cm2: { min: 0.1, max: 10000, step: 1, unit: 'cm²' },
  I_cm4: { min: 0.01, max: 1e8, step: 100, unit: 'cm⁴' },
  length_m: { min: 0.01, max: 3000, step: 0.25, unit: 'm' },
  load_kN: { min: -100000, max: 100000, step: 1, unit: 'kN' },
  moment_kNm: { min: -100000, max: 100000, step: 1, unit: 'kN·m' },
  dist_kN_m: { min: -100000, max: 100000, step: 1, unit: 'kN/m' },
  angle_deg: { min: 0, max: 360, step: 1, unit: '°' },
  settle_m: { min: -1, max: 1, step: 0.001, unit: 'm' },
  settle_rad: { min: -0.1, max: 0.1, step: 0.001, unit: 'rad' },
  fc_MPa: { min: 10, max: 100, step: 1, unit: 'MPa' },
  rect_mm: { min: 50, max: 5000, step: 10, unit: 'mm' },
  factor: { min: -10, max: 10, step: 0.05, unit: '' },
  stations: { min: 2, max: 1001, step: 1, unit: '' },
};

export function within(key: string, value: number): boolean {
  const limit = LIMITS[key];
  if (!limit || !Number.isFinite(value)) return false;
  const loTol = 1e-9 * Math.max(1, Math.abs(limit.min));
  const hiTol = 1e-9 * Math.max(1, Math.abs(limit.max));
  return value >= limit.min - loTol && value <= limit.max + hiTol;
}

function num(value: number): string {
  return Number.isInteger(value) ? String(value) : String(Number(value.toPrecision(6)));
}

/** Human-readable range such as ``1–1000 GPa``. */
export function limitText(key: string): string {
  const limit = LIMITS[key];
  if (!limit) return '';
  const unit = limit.unit ? ` ${limit.unit}` : '';
  return `${num(limit.min)}–${num(limit.max)}${unit}`;
}

export function clampToLimit(key: string, value: number): number {
  const limit = LIMITS[key];
  if (!limit) return value;
  return Math.min(limit.max, Math.max(limit.min, value));
}
