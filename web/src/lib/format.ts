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

/** Format a nonzero value with at least `significant` significant digits. */
function fmtSignificant(value: number, significant = 3): string {
  if (!Number.isFinite(value)) return '—';
  if (value === 0) return '۰';
  const abs = Math.abs(value);
  const exp = Math.floor(Math.log10(abs));
  if (exp >= -3 && exp < 6) {
    const decimals = Math.max(0, significant - 1 - exp);
    return formatFixed(value, decimals);
  }
  const mantissa = value / 10 ** exp;
  return `${formatFixed(mantissa, Math.max(0, significant - 1))}×۱۰${superscript(exp)}`;
}

/**
 * Choose one common power-of-ten factor so significant nonzero entries are at
 * least 1 (and therefore show at least three significant digits with two
 * decimals). Tiny numerical noise is ignored when choosing the factor, but is
 * still formatted with three significant digits by `fmtScaled`.
 */
export function matrixScale(rows: number[][]): MatrixScale {
  let maxAbs = 0;
  for (const row of rows) {
    for (const value of row) {
      if (Number.isFinite(value)) maxAbs = Math.max(maxAbs, Math.abs(value));
    }
  }
  if (maxAbs === 0) return { factor: 1, exponent: 0, label: fmtPow10(0) };
  const threshold = maxAbs * 1e-9;
  let minSignificant = maxAbs;
  for (const row of rows) {
    for (const value of row) {
      const abs = Math.abs(value);
      if (Number.isFinite(value) && abs > threshold && abs < minSignificant) minSignificant = abs;
    }
  }
  const exponent = Math.floor(Math.log10(minSignificant));
  return { factor: 10 ** exponent, exponent, label: fmtPow10(exponent) };
}

/** Format a value divided by the common matrix factor; never collapse a nonzero to zero. */
export function fmtScaled(value: number, factor: number, digits = 2): string {
  if (!Number.isFinite(value)) return '—';
  if (value === 0) return '۰';
  const scaled = value / factor;
  if (Math.abs(scaled) >= 1) return formatFixed(scaled, digits);
  return fmtSignificant(scaled, Math.max(3, digits + 1));
}

/** Format a scaled matrix/vector value, showing zero when inside result tolerance. */
export function fmtScaledTol(value: number, factor: number, digits: number, tol: number): string {
  if (Number.isFinite(value) && Math.abs(value) <= tol) return '۰';
  return fmtScaled(value, factor, digits);
}

export interface ParsedNumberInput {
  value: number | null;
  error: string | null;
}

/** Parse Persian or English numeric input, including decimal separators and minus signs. */
export function parseNumberInput(raw: string, min?: number, max?: number): ParsedNumberInput {
  const trimmed = raw.trim();
  if (trimmed === '') return { value: null, error: 'مقدار را وارد کنید.' };
  const normalized = trimmed
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/[−–—]/g, '-')
    .replace(/٫/g, '.');
  if (!/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(normalized)) {
    return { value: null, error: 'عدد معتبر وارد کنید (ارقام فارسی یا انگلیسی).' };
  }
  const value = Number(normalized);
  if (!Number.isFinite(value)) return { value: null, error: 'عدد معتبر وارد کنید (ارقام فارسی یا انگلیسی).' };
  if (min !== undefined && value < min) return { value: null, error: `مقدار باید حداقل ${fmt(min, 2)} باشد.` };
  if (max !== undefined && value > max) return { value: null, error: `مقدار باید حداکثر ${fmt(max, 2)} باشد.` };
  return { value, error: null };
}

export interface ResultTolerance {
  force: number;
  moment: number;
  disp: number;
  rotation: number;
}

/** Display tolerances derived from the solver equilibrium scale. */
export function resultTolerance(scale: number): ResultTolerance {
  const s = Math.max(scale, 1);
  const force = 1e-6 * s;
  return { force, moment: force * s, disp: 1e-9, rotation: 1e-9 };
}

/** Format a result value, showing zero when it is numerical noise inside tolerance. */
export function fmtTol(value: number, digits: number, tol: number): string {
  if (Number.isFinite(value) && Math.abs(value) <= tol) return formatFixed(0, digits);
  return fmt(value, digits);
}

export interface EquilibriumLike {
  sumFx: number;
  sumFy: number;
  sumMz: number;
  residual: number;
  ok: boolean;
  scale: number;
}

export interface EquilibriumDisplay {
  ok: boolean;
  sumFx: string;
  sumFy: string;
  sumMz: string;
  residual: string;
}

/**
 * Display equilibrium sums as zero when they are inside the solver tolerance
 * (residual / scale <= 1e-6). Above tolerance, show the real values and keep
 * the warning state.
 */
export function equilibriumDisplay(eq: EquilibriumLike): EquilibriumDisplay {
  const scale = Math.max(eq.scale, 1);
  const forceTol = 1e-6 * scale;
  const momentTol = forceTol * scale;
  const show = (value: number, tol: number) => (Math.abs(value) <= tol ? '۰' : fmt(value, NUM_DECIMALS.equilibrium));
  return {
    ok: eq.ok,
    sumFx: show(eq.sumFx, forceTol),
    sumFy: show(eq.sumFy, forceTol),
    sumMz: show(eq.sumMz, momentTol),
    residual: eq.ok ? '۰' : fmt(eq.residual, NUM_DECIMALS.equilibrium),
  };
}

/** Latin fixed-point number for CSV-like text and inputs. */
export function fmtLatin(value: number, digits = 3): string {
  if (!Number.isFinite(value)) return '0';
  const v = Math.abs(value) < 1e-12 ? 0 : value;
  return String(Number(v.toFixed(digits)));
}
