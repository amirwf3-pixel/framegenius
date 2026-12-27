const FA_DIGITS = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];

export function toFaDigits(text: string): string {
  return text.replace(/[0-9]/g, (d) => FA_DIGITS[Number(d)]);
}

/** Format a number with Persian digits, thousands separator and fixed decimals. */
export function fmt(value: number, digits = 2): string {
  if (!Number.isFinite(value)) return '—';
  const v = Math.abs(value) < 1e-12 ? 0 : value;
  if (v !== 0 && Math.abs(v) < 10 ** -digits / 2) {
    return toFaDigits(v.toExponential(2).replace('-', '−'));
  }
  const sign = v < 0 ? '−' : '';
  const fixed = Math.abs(v).toFixed(digits);
  const [intPart, fracPart] = fixed.split('.');
  const grouped = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, '٬');
  return toFaDigits(`${sign}${grouped}${fracPart === undefined ? '' : `٫${fracPart}`}`);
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

const SUP_DIGITS = ['⁰', '¹', '²', '³', '⁴', '⁵', '⁶', '⁷', '⁸', '⁹'];

/** Compact scientific formatting with Persian digits for matrices and vectors. */
export function fmtSci(value: number, digits = 2): string {
  if (!Number.isFinite(value)) return '—';
  const v = Math.abs(value) < 1e-12 ? 0 : value;
  if (v === 0) return '۰';
  const exp = Math.floor(Math.log10(Math.abs(v)));
  if (exp >= -3 && exp < 5) return fmt(v, Math.max(0, digits));
  const mant = v / 10 ** exp;
  const sup = String(exp)
    .replace('-', '⁻')
    .replace(/[0-9]/g, (d) => SUP_DIGITS[Number(d)]);
  return `${fmt(mant, digits)}×۱۰${sup}`;
}

/** Latin fixed-point number for CSV-like text and inputs. */
export function fmtLatin(value: number, digits = 3): string {
  if (!Number.isFinite(value)) return '0';
  const v = Math.abs(value) < 1e-12 ? 0 : value;
  return String(Number(v.toFixed(digits)));
}
