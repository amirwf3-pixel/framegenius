import { describe, expect, it } from 'vitest';

import { validateModel } from './analyze';
import { LIMITS, limitText, within } from './limits';
import { PROFILE_BY_NAME, STEEL_E_GPA, STEEL_PROFILES, concreteModulusGpa, rectSection } from './presets';
import type { FElement, FModel } from './types';

const E = 30e6;
const A = 0.09;
const I = 0.0054;

function raw(overrides: Partial<FModel> = {}): FModel {
  return {
    name: 'test',
    nodes: [
      { id: 1, x: 0, y: 0 },
      { id: 2, x: 6, y: 0 },
    ],
    elements: [{ id: 1, i: 1, j: 2, type: 'frame', E, A, I, hinge_i: false, hinge_j: false }],
    supports: [{ node: 1, ux: true, uy: true, rz: false }],
    nodal_loads: [],
    distributed_loads: [],
    point_loads: [],
    ...overrides,
  };
}

const withElement = (patch: Partial<FElement>): FModel =>
  raw({ elements: [{ id: 1, i: 1, j: 2, type: 'frame', E, A, I, hinge_i: false, hinge_j: false, ...patch }] });

describe('material and section presets', () => {
  it('computes steel and concrete moduli', () => {
    expect(STEEL_E_GPA).toBe(200);
    expect(concreteModulusGpa(30)).toBeCloseTo(4.7 * Math.sqrt(30), 12);
    expect(concreteModulusGpa(30)).toBeCloseTo(25.74296, 5);
    expect(concreteModulusGpa(40)).toBeCloseTo(29.7254, 4);
    expect(concreteModulusGpa(30) * 1000).toBeCloseTo(4700 * Math.sqrt(30), 10);
  });

  it('computes rectangle properties', () => {
    const [a, i] = rectSection(300, 500);
    expect(a).toBeCloseTo(1500, 10);
    expect(i).toBeCloseTo(312500, 10);
    const [a2, i2] = rectSection(200, 200);
    expect(a2).toBeCloseTo(400, 10);
    expect(i2).toBeCloseTo((200 * 200 ** 3) / 12 / 1e4, 10);
  });

  it('ships a verified steel profile table', () => {
    expect(STEEL_PROFILES.length).toBeGreaterThanOrEqual(30);
    const ipe300 = PROFILE_BY_NAME['IPE 300'];
    expect([ipe300.family, ipe300.A_cm2, ipe300.I_cm4]).toEqual(['IPE', 53.8, 8356]);
    const hea300 = PROFILE_BY_NAME['HEA 300'];
    expect([hea300.family, hea300.A_cm2, hea300.I_cm4]).toEqual(['HEA', 112.5, 18260]);
    for (const profile of STEEL_PROFILES) {
      expect(within('A_cm2', profile.A_cm2)).toBe(true);
      expect(within('I_cm4', profile.I_cm4)).toBe(true);
    }
  });

  it('accepts material and section metadata', () => {
    expect(
      validateModel(
        withElement({
          E: 25.74296e6,
          A: 0.18,
          I: 0.0054,
          material: { preset: 'concrete', fc: 30 },
          section: { preset: 'rect', b: 300, h: 600 },
        }),
      ),
    ).toEqual([]);
    expect(
      validateModel(
        withElement({
          E: 200e6,
          A: 0.00538,
          I: 0.00008356,
          material: { preset: 'steel' },
          section: { preset: 'steel', profile: 'IPE 300' },
        }),
      ),
    ).toEqual([]);
  });
});

describe('shared input ranges', () => {
  it('exposes the limit helpers', () => {
    expect(within('E_GPa', 1) && within('E_GPa', 1000)).toBe(true);
    expect(within('E_GPa', 0.99) || within('E_GPa', 1000.1)).toBe(false);
    expect(limitText('E_GPa')).toBe('1–1000 GPa');
    expect(limitText('A_cm2')).toBe('0.1–10000 cm²');
    expect(LIMITS.coord_m.min).toBe(-1000);
    expect(LIMITS.coord_m.max).toBe(1000);
  });

  it('flags out-of-range element, node and load values', () => {
    const cases: Array<[FModel, string]> = [
      [withElement({ E: 0.5e6 }), 'E'],
      [withElement({ E: 1001e6 }), 'E'],
      [withElement({ A: 0.5e-5 }), 'A'],
      [withElement({ A: 1.01 }), 'A'],
      [withElement({ I: 1e-11 }), 'I'],
      [withElement({ I: 1.01e4 }), 'I'],
      [raw({ nodes: [{ id: 1, x: -1001, y: 0 }, { id: 2, x: 6, y: 0 }] }), 'x'],
      [raw({ nodes: [{ id: 1, x: 0, y: 0 }, { id: 2, x: 6, y: 1001 }] }), 'y'],
      [raw({ nodes: [{ id: 1, x: 0, y: 0 }, { id: 2, x: 0.005, y: 0 }] }), 'طول'],
      [raw({ nodal_loads: [{ node: 2, fx: 100001, fy: 0, mz: 0 }] }), 'fx'],
      [raw({ nodal_loads: [{ node: 2, fx: 0, fy: -100001, mz: 0 }] }), 'fy'],
      [raw({ nodal_loads: [{ node: 2, fx: 0, fy: 0, mz: 100001 }] }), 'mz'],
      [raw({ distributed_loads: [{ element: 1, wx: 0, wy: -100001 }] }), 'wy'],
      [raw({ distributed_loads: [{ element: 1, wx: 0, wy: -10, wy2: 100001 }] }), 'wy2'],
      [raw({ point_loads: [{ element: 1, a: 2, fx: 100001, fy: 0 }] }), 'fx'],
      [withElement({ material: { preset: 'concrete', fc: 5 } }), "f'c"],
      [withElement({ material: { preset: 'concrete' } }), "f'c"],
      [withElement({ material: { preset: 'wood' as unknown as 'steel' } }), 'نوع مصالح'],
      [withElement({ section: { preset: 'rect', b: 10, h: 500 } }), 'عرض مقطع'],
      [withElement({ section: { preset: 'rect', b: 300 } }), 'b و h'],
      [withElement({ section: { preset: 'steel', profile: 'IPE 999' } }), 'IPE 999'],
      [withElement({ section: { preset: 'tube' as unknown as 'rect' } }), 'نوع مقطع'],
    ];
    for (const [m, needle] of cases) {
      const issues = validateModel(m);
      expect(issues.some((msg) => msg.includes(needle)), `${needle} not in ${JSON.stringify(issues)}`).toBe(true);
    }
  });

  it('accepts boundary values', () => {
    const cases: FModel[] = [
      withElement({ E: 1e6, A: 1e-5, I: 1e-10 }),
      withElement({ E: 1e9, A: 1, I: 1 }),
      raw({ nodes: [{ id: 1, x: -1000, y: -1000 }, { id: 2, x: 1000, y: 1000 }] }),
      raw({ nodal_loads: [{ node: 2, fx: 100000, fy: -100000, mz: 100000 }] }),
      raw({ distributed_loads: [{ element: 1, wx: 100000, wy: -100000, wx2: -100000, wy2: 100000 }] }),
      raw({ point_loads: [{ element: 1, a: 3, fx: -100000, fy: 100000 }] }),
      raw({
        supports: [
          { node: 1, ux: true, uy: true, rz: true, angle: 360, settle_ux: 1, settle_uy: -1, settle_rz: 0.1 },
        ],
      }),
      withElement({
        material: { preset: 'concrete', fc: 100 },
        section: { preset: 'rect', b: 50, h: 5000 },
      }),
    ];
    for (const m of cases) expect(validateModel(m)).toEqual([]);
  });
});
