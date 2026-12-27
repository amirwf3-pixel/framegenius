import { describe, expect, it } from 'vitest';

import { fmt, fmtInt, fmtLatin, fmtPow10, fmtScaled, fmtSci, matrixScale } from './format';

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

  it('formats matrix values with one common power-of-ten factor', () => {
    const scale = matrixScale([
      [313350, -26064.75],
      [0, 1e-11],
    ]);
    expect(scale.exponent).toBe(5);
    expect(scale.label).toBe('×۱۰⁵');
    expect(fmtScaled(313350, scale.factor, 2)).toBe('۳٫۱۳');
    expect(fmtScaled(-26064.75, scale.factor, 2)).toBe('−۰٫۲۶');
    expect(fmtScaled(0, scale.factor, 2)).toBe('۰');
    expect(fmtScaled(1e-11, scale.factor, 2)).toBe('۱٫۰۰×۱۰⁻¹⁶');
  });

  it('labels powers of ten with Persian superscripts', () => {
    expect(fmtPow10(0)).toBe('۱');
    expect(fmtPow10(5)).toBe('×۱۰⁵');
    expect(fmtPow10(-3)).toBe('×۱۰⁻³');
  });

  it('keeps Latin digits for export-like text', () => {
    expect(fmtLatin(1234.5, 2)).toBe('1234.5');
  });
});
