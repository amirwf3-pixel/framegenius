const FA_DIGITS = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];
const SUP_DIGITS = ['⁰', '¹', '²', '³', '⁴', '⁵', '⁶', '⁷', '⁸', '⁹'];

export const NUM_DECIMALS = {
  coord: 3,
  length: 2,
  force: 2,
  moment: 2,
  dispMm: 2,
  rotationMrad: 3,
  equilibrium: 6,
  matrix: 2,
} as const;

export function toFaDigits(text: string): string {
  return text.replace(/[0-9]/g, (d) => FA_DIGITS[Number(d)]);
}

function formatFixed(value: number, digits: number): string {
  const v = value === 0 ? 0 : value;
  const sign = v < 0 ? '−' : '';
  const fixed = Math.abs(v).toFixed(digits);
  const [intPart, fracPart] = fixed.split('.');
  return toFaDigits(`${sign}${intPart}${fracPart === undefined ? '' : `٫${fracPart}`}`);
}

function superscript(exp: number): string {
  return String(exp)
    .replace('-', '⁻')
    .replace(/[0-9]/g, (d) => SUP_DIGITS[Number(d)]);
}

/** Format a number with Persian digits and fixed decimals; tiny nonzeros stay visible. */
export function fmt(value: number, digits = 2): string {
  if (!Number.isFinite(value)) return '—';
  const v = value === 0 ? 0 : value;
  if (v !== 0 && (Math.abs(v) < 0.5 * 10 ** -digits || Math.abs(v) >= 1e21)) return fmtSci(v, digits);
  return formatFixed(v, digits);
}

export function fmtInt(value: number): string {
  return fmt(value, 0);
}

/** Compact auto-digits formatting for KPI numbers. */
export function fmtAuto(value: number): string {
  const abs = Math.abs(value);
  if (abs === 0) return toFaDigits('0');
  if (abs < 1) return fmt(value, 3);
  if (abs < 100) return fmt(value, 2);
  return fmt(value, 1);
}

/** Editable numeric text for inputs (Latin digits, no grouping). */
export function editable(value: number, digits = 4): string {
  if (!Number.isFinite(value)) return '';
  const rounded = Number(value.toFixed(digits));
  return String(rounded);
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** Compact scientific formatting with Persian digits for matrices and vectors. */
export function fmtSci(value: number, digits = 2): string {
  if (!Number.isFinite(value)) return '—';
  const v = value === 0 ? 0 : value;
  if (v === 0) return '۰';
  const exp = Math.floor(Math.log10(Math.abs(v)));
  if (exp >= -3 && exp < 5 && Math.abs(v) >= 0.5 * 10 ** -digits) {
    return formatFixed(v, digits);
  }
  const mant = v / 10 ** exp;
  return `${formatFixed(mant, digits)}×۱۰${superscript(exp)}`;
}

/** Power-of-ten label for a common matrix scale factor. */
export function fmtPow10(exp: number): string {
  if (exp === 0) return '۱';
  return `×۱۰${superscript(exp)}`;
}

export interface MatrixScale {
  factor: number;
  exponent: number;
  label: string;
}

/** Choose one common power-of-ten factor for a matrix or vector. */
export function matrixScale(rows: number[][]): MatrixScale {
  let maxAbs = 0;
  for (const row of rows) {
    for (const value of row) {
      if (Number.isFinite(value)) maxAbs = Math.max(maxAbs, Math.abs(value));
    }
  }
  if (maxAbs === 0) return { factor: 1, exponent: 0, label: fmtPow10(0) };
  const exponent = Math.floor(Math.log10(maxAbs));
  return { factor: 10 ** exponent, exponent, label: fmtPow10(exponent) };
}

/** Format a value divided by the common matrix factor; never collapse a nonzero to zero. */
export function fmtScaled(value: number, factor: number, digits = 2): string {
  if (!Number.isFinite(value)) return '—';
  if (value === 0) return '۰';
  const scaled = value / factor;
  if (Math.abs(scaled) >= 0.5 * 10 ** -digits) return formatFixed(scaled, digits);
  if (scaled === 0) return fmtSci(value, digits);
  return fmtSci(scaled, digits);
}

/** Latin fixed-point number for CSV-like text and inputs. */
export function fmtLatin(value: number, digits = 3): string {
  if (!Number.isFinite(value)) return '0';
  const v = Math.abs(value) < 1e-12 ? 0 : value;
  return String(Number(v.toFixed(digits)));
}
