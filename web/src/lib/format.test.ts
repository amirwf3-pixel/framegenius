import { describe, expect, it } from 'vitest';

import { equilibriumDisplay, fmt, fmtInt, fmtLatin, fmtPow10, fmtScaled, fmtScaledTol, fmtSci, fmtTol, matrixScale, parseNumberInput, resultTolerance } from './format';

describe('Persian number formatting', () => {
  it('uses Persian digits, fixed decimals and no thousands separator', () => {
    expect(fmt(1234.5, 2)).toBe('۱۲۳۴٫۵۰');
    expect(fmt(-68.669, 2)).toBe('−۶۸٫۶۷');
    expect(fmt(0, 2)).toBe('۰٫۰۰');
    expect(fmtInt(1200)).toBe('۱۲۰۰');
  });

  it('keeps tiny nonzero values visible instead of showing zero', () => {
    expect(fmt(0.001, 2)).toBe('۱٫۰۰×۱۰⁻³');
    expect(fmtSci(1e-13, 2)).toBe('۱٫۰۰×۱۰⁻¹³');
    expect(fmtSci(0.004, 2)).toBe('۴٫۰۰×۱۰⁻³');
    expect(fmtSci(0.005, 2)).toBe('۰٫۰۱');
  });

  it('formats matrix values with one common power-of-ten factor and three significant digits', () => {
    const scale = matrixScale([
      [313350, -26064.75],
      [0, 1e-11],
    ]);
    expect(scale.exponent).toBe(4);
    expect(scale.label).toBe('×۱۰⁴');
    expect(fmtScaled(313350, scale.factor, 2)).toBe('۳۱٫۳۴');
    expect(fmtScaled(-26064.75, scale.factor, 2)).toBe('−۲٫۶۱');
    expect(fmtScaled(0, scale.factor, 2)).toBe('۰');
    expect(fmtScaled(1e-11, scale.factor, 2)).toBe('۱٫۰۰×۱۰⁻¹⁵');
    expect(fmtScaled(0.5, 1, 2)).toBe('۰٫۵۰۰');
    expect(fmtScaled(0.0004, 1, 2)).toBe('۴٫۰۰×۱۰⁻⁴');
  });

  it('chooses the matrix factor from the smallest significant nonzero entry', () => {
    const scale = matrixScale([
      [0.03, 2.69],
      [-0.06, 1.82],
    ]);
    expect(scale.exponent).toBe(-2);
    expect(scale.label).toBe('×۱۰⁻²');
    expect(fmtScaled(0.03, scale.factor, 2)).toBe('۳٫۰۰');
    expect(fmtScaled(2.69, scale.factor, 2)).toBe('۲۶۹٫۰۰');
    expect(matrixScale([[0, 0]]).label).toBe('۱');
  });

  it('shows equilibrium sums as zero inside the solver tolerance and values above it', () => {
    const ok = equilibriumDisplay({ sumFx: 1e-12, sumFy: -2e-12, sumMz: 3e-12, residual: 3e-12, ok: true, scale: 100 });
    expect(ok).toEqual({ ok: true, sumFx: '۰', sumFy: '۰', sumMz: '۰', residual: '۰' });
    const bad = equilibriumDisplay({ sumFx: 0.5, sumFy: -0.25, sumMz: 1.5, residual: 0.5, ok: false, scale: 100 });
    expect(bad.ok).toBe(false);
    expect(bad.sumFx).toBe('۰٫۵۰۰۰۰۰');
    expect(bad.sumFy).toBe('−۰٫۲۵۰۰۰۰');
    expect(bad.sumMz).toBe('۱٫۵۰۰۰۰۰');
    expect(bad.residual).toBe('۰٫۵۰۰۰۰۰');
  });

  it('shows result values inside solver tolerance as zero', () => {
    const tol = resultTolerance(100);
    expect(tol.force).toBeCloseTo(1e-4, 12);
    expect(tol.moment).toBeCloseTo(1e-2, 12);
    expect(fmtTol(1.42e-14, 2, tol.force)).toBe('۰٫۰۰');
    expect(fmtTol(-1e-12, 2, tol.force)).toBe('۰٫۰۰');
    expect(fmtTol(0.5, 2, tol.force)).toBe('۰٫۵۰');
    expect(fmtTol(1e-8, 2, tol.disp * 1000)).toBe('۰٫۰۰');
    expect(fmtTol(0.01, 2, tol.disp * 1000)).toBe('۰٫۰۱');
    expect(fmtScaledTol(1e-14, 1e-6, 2, tol.force)).toBe('۰');
    expect(fmtScaledTol(0.5, 1e-6, 2, tol.force)).toBe('۵۰۰۰۰۰٫۰۰');
  });

  it('labels powers of ten with Persian superscripts', () => {
    expect(fmtPow10(0)).toBe('۱');
    expect(fmtPow10(5)).toBe('×۱۰⁵');
    expect(fmtPow10(-3)).toBe('×۱۰⁻³');
  });

  it('keeps Latin digits for export-like text', () => {
    expect(fmtLatin(1234.5, 2)).toBe('1234.5');
  });

  it('parses Persian and English numeric input and reports invalid or out-of-range values', () => {
    expect(parseNumberInput('۱۲٫۵')).toEqual({ value: 12.5, error: null });
    expect(parseNumberInput('-۲۰')).toEqual({ value: -20, error: null });
    expect(parseNumberInput('−0.25')).toEqual({ value: -0.25, error: null });
    expect(parseNumberInput('abc').error).toContain('عدد معتبر');
    expect(parseNumberInput('').error).toContain('مقدار را وارد کنید');
    expect(parseNumberInput('5', 0, 3).error).toContain('حداکثر');
    expect(parseNumberInput('-5', 0, 3).error).toContain('حداقل');
  });
});
