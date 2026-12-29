import { describe, expect, it } from 'vitest';

import {
  AnalysisError,
  analyze,
  analyzeCase,
  analyzeFull,
  combinationName,
  defaultCombinationsFor,
  effectiveLoadCases,
  validateModel,
} from './analyze';
import type { FElement, FModel, FNode, FSupport } from './types';

const E = 30e6;
const A = 0.09;
const I = 0.0054;

const node = (id: number, x: number, y: number): FNode => ({ id, x, y });
const frame = (id: number, i: number, j: number, e = E, a = A, iMoment = I): FElement => ({
  id,
  i,
  j,
  type: 'frame',
  E: e,
  A: a,
  I: iMoment,
  hinge_i: false,
  hinge_j: false,
});

function model(partial: Partial<FModel>): FModel {
  return {
    name: 'test',
    nodes: [],
    elements: [],
    supports: [],
    nodal_loads: [],
    distributed_loads: [],
    ...partial,
  };
}

function beam(partial: Partial<FModel>): FModel {
  return model({
    nodes: [node(1, 0, 0), node(2, 6, 0)],
    elements: [frame(1, 1, 2)],
    supports: [
      { node: 1, ux: true, uy: true, rz: false },
      { node: 2, ux: false, uy: true, rz: false },
    ],
    ...partial,
  });
}

function portal(): FModel {
  const e = 1e9;
  const a = 1;
  const i = 0.000162;
  const supports: FSupport[] = [
    { node: 1, ux: true, uy: true, rz: true },
    { node: 4, ux: true, uy: true, rz: true },
  ];
  return model({
    name: 'portal',
    nodes: [node(1, 0, 0), node(2, 0, 4), node(3, 6, 4), node(4, 6, 0)],
    elements: [frame(1, 1, 2, e, a, i), frame(2, 2, 3, e, a, i), frame(3, 3, 4, e, a, i)],
    supports,
    nodal_loads: [{ node: 2, fx: 20, fy: 0, mz: 0, load_case: 'W' }],
    distributed_loads: [{ element: 2, wx: 0, wy: -20, load_case: 'D' }],
    load_cases: [{ name: 'D', title: 'Dead' }, { name: 'W', title: 'Wind' }],
    combinations: [
      { name: '1.25D+1.6W', factors: { D: 1.25, W: 1.6 } },
      { name: '0.9D-1.0W', factors: { D: 0.9, W: -1 } },
    ],
  });
}

describe('load cases', () => {
  it('uses a single default case when no load cases are declared', () => {
    const m = beam({ distributed_loads: [{ element: 1, wx: 0, wy: -20 }] });
    expect(effectiveLoadCases(m).map((lc) => lc.name)).toEqual(['D']);
    const full = analyzeFull(m);
    expect(full.cases).toHaveLength(1);
    expect(full.cases[0].name).toBe('D');
    expect(full.combinations).toEqual([]);
    expect(full.envelope.sources).toEqual(['D']);
    expect(analyze(m)).toEqual(full.primary);
    expect(analyzeCase(m)).toEqual(full.primary);
  });

  it('solves load cases independently', () => {
    const m = beam({
      point_loads: [{ element: 1, a: 3, fx: 0, fy: -10, load_case: 'D' }],
      distributed_loads: [{ element: 1, wx: 0, wy: -20, load_case: 'L' }],
      load_cases: [{ name: 'D' }, { name: 'L' }],
    });
    const full = analyzeFull(m);
    const cases = new Map(full.cases.map((cr) => [cr.name, cr.result]));
    expect([...cases.keys()].sort()).toEqual(['D', 'L']);
    expect(cases.get('D')?.maxMoment).toBeCloseTo(15, 10);
    expect(cases.get('L')?.maxMoment).toBeCloseTo(90, 10);
    expect(cases.get('D')?.equilibrium.ok).toBe(true);
    expect(cases.get('L')?.equilibrium.ok).toBe(true);
  });

  it('returns the first case from analyze and supports analyzeCase by name', () => {
    const m = beam({
      point_loads: [{ element: 1, a: 3, fx: 0, fy: -10, load_case: 'D' }],
      distributed_loads: [{ element: 1, wx: 0, wy: -20, load_case: 'L' }],
      load_cases: [{ name: 'D' }, { name: 'L' }],
    });
    expect(analyze(m).loadCase).toBe('D');
    expect(analyze(m).maxMoment).toBeCloseTo(15, 10);
    const resL = analyzeCase(m, 'L');
    expect(resL.loadCase).toBe('L');
    expect(resL.maxMoment).toBeCloseTo(90, 10);
    expect(() => analyzeCase(m, 'X')).toThrowError(AnalysisError);
  });

  it('raises for a combination referencing an unknown case', () => {
    const m = beam({
      nodal_loads: [{ node: 2, fx: 0, fy: -10, mz: 0, load_case: 'D' }],
      combinations: [{ name: '1.0D+1.0X', factors: { D: 1, X: 1 } }],
    });
    expect(() => analyzeFull(m)).toThrowError(/ناموجود/);
  });

  it('builds default combination templates and names', () => {
    expect(defaultCombinationsFor(['D', 'L', 'W', 'E']).map((c) => c.name)).toEqual([
      '1.4D',
      '1.2D+1.6L',
      '1.2D+1.0L+1.6W',
      '1.2D+1.0L-1.6W',
      '1.2D+1.0L+1.0E',
      '1.2D+1.0L-1.0E',
      '0.9D+1.6W',
      '0.9D-1.6W',
      '0.9D+1.0E',
      '0.9D-1.0E',
    ]);
    expect(defaultCombinationsFor(['D', 'L']).map((c) => c.name)).toEqual(['1.4D', '1.2D+1.6L']);
    expect(defaultCombinationsFor(['D']).map((c) => c.name)).toEqual(['1.4D']);
    expect(combinationName([['D', 1.2], ['L', 1.0], ['W', -1.6]])).toBe('1.2D+1.0L-1.6W');
    expect(combinationName([['D', 0.9], ['E', -1]])).toBe('0.9D-1.0E');
    expect(combinationName([['D', 2]])).toBe('2.0D');
  });

  it('validates combinations and load case references', () => {
    const base = beam({
      load_cases: [{ name: 'D' }],
      combinations: [{ name: '1.25D', factors: { D: 1.25 } }],
    });
    expect(validateModel(base)).toEqual([]);
    expect(
      validateModel({ ...base, combinations: [{ name: '1.0X', factors: { X: 1 } }] }).some((m) =>
        m.includes('تعریف نشده'),
      ),
    ).toBe(true);
    expect(
      validateModel({ ...base, combinations: [{ name: '20D', factors: { D: 20 } }] }).some((m) =>
        m.includes('ضریب'),
      ),
    ).toBe(true);
    expect(
      validateModel({ ...base, combinations: [{ name: '0D', factors: { D: 0 } }] }).some((m) =>
        m.includes('غیرصفر'),
      ),
    ).toBe(true);
    expect(
      validateModel({
        ...base,
        combinations: [
          { name: 'c', factors: { D: 1 } },
          { name: 'c', factors: { D: 2 } },
        ],
      }).some((m) => m.includes('تکراری')),
    ).toBe(true);
    expect(
      validateModel({
        ...base,
        nodal_loads: [{ node: 2, fx: 0, fy: -10, mz: 0, load_case: 'L' }],
      }).some((m) => m.includes('تعریف نشده')),
    ).toBe(true);
  });

  it('includes point loads in load cases and combinations', () => {
    const m = beam({
      point_loads: [{ element: 1, a: 2, fx: 0, fy: -20, load_case: 'L' }],
      load_cases: [{ name: 'D' }, { name: 'L' }],
      combinations: [{ name: '1.6L', factors: { L: 1.6 } }],
    });
    const full = analyzeFull(m);
    const cases = new Map(full.cases.map((cr) => [cr.name, cr.result]));
    expect(cases.get('D')?.maxMoment).toBeCloseTo(0, 12);
    expect(cases.get('L')?.maxMoment).toBeCloseTo(80 / 3, 10);
    const combo = full.combinations[0].result;
    expect(combo.maxMoment).toBeCloseTo((1.6 * 80) / 3, 10);
    expect(combo.equilibrium.ok).toBe(true);
  });
});

describe('combinations and envelope', () => {
  it('superposes cases and matches a direct solve through the trace', () => {
    const m = portal();
    const full = analyzeFull(m);
    const combos = new Map(full.combinations.map((cr) => [cr.name, cr.result]));
    const cases = new Map(full.cases.map((cr) => [cr.name, cr.result]));
    expect([...combos.keys()].sort()).toEqual(['0.9D-1.0W', '1.25D+1.6W']);
    for (const [name, factors] of [
      ['1.25D+1.6W', [['D', 1.25], ['W', 1.6]]],
      ['0.9D-1.0W', [['D', 0.9], ['W', -1]]],
    ] as Array<[string, Array<[string, number]>]>) {
      const res = combos.get(name);
      expect(res).toBeDefined();
      if (!res) continue;
      expect(res.kind).toBe('combination');
      expect(res.loadCase).toBe(name);
      expect(res.factors).toEqual(factors);
      expect(res.equilibrium.ok).toBe(true);
      res.nodes.forEach((n, idx) => {
        const expectedUx = factors.reduce((s, [c, f]) => s + f * (cases.get(c)?.nodes[idx].ux ?? 0), 0);
        const expectedRy = factors.reduce((s, [c, f]) => s + f * (cases.get(c)?.nodes[idx].ry ?? 0), 0);
        expect(n.ux).toBeCloseTo(expectedUx, 12);
        expect(n.ry).toBeCloseTo(expectedRy, 9);
      });
    }
  });

  it('matches analytical combination values', () => {
    const full = analyzeFull(portal());
    const combos = new Map(full.combinations.map((cr) => [cr.name, cr.result]));
    const c1 = combos.get('1.25D+1.6W');
    expect(c1).toBeDefined();
    if (!c1) return;
    expect(c1.nodes[0].rx).toBeCloseTo(5.09375, 2);
    expect(c1.nodes[0].ry).toBeCloseTo(66.4666667, 2);
    expect(c1.nodes[0].rm).toBeCloseTo(10.275, 2);
    expect(c1.nodes[3].rm).toBeCloseTo(66.525, 2);
    expect(c1.members[1].momentJ).toBeCloseTo(-81.85, 2);
    expect(c1.members[2].momentJ).toBeCloseTo(66.525, 2);
    expect(c1.maxMoment).toBeCloseTo(81.85, 2);
    const c2 = combos.get('0.9D-1.0W');
    expect(c2).toBeDefined();
    if (!c2) return;
    expect(c2.nodes[0].rx).toBeCloseTo(25.1875, 2);
    expect(c2.nodes[0].rm).toBeCloseTo(-44.25, 2);
    expect(c2.members[0].momentI).toBeCloseTo(44.25, 2);
    expect(c2.members[1].momentJ).toBeCloseTo(-24.5, 2);
    expect(c2.maxMoment).toBeCloseTo(56.5, 2);
  });

  it('picks envelope max/min with the governing combination', () => {
    const full = analyzeFull(portal());
    const env = full.envelope;
    expect(env.sources).toEqual(['1.25D+1.6W', '0.9D-1.0W']);
    const s = env.summary;
    expect(s.moment.max.value).toBeCloseTo(66.525, 2);
    expect(s.moment.max.element).toBe(3);
    expect(s.moment.max.x).toBeCloseTo(4, 6);
    expect(s.moment.max.case).toBe('1.25D+1.6W');
    expect(s.moment.min.value).toBeCloseTo(-81.85, 2);
    expect(s.moment.min.element).toBe(2);
    expect(s.moment.min.x).toBeCloseTo(6, 6);
    expect(s.moment.min.case).toBe('1.25D+1.6W');
    expect(s.shear.max.value).toBeCloseTo(66.4666667, 2);
    expect(s.shear.max.element).toBe(2);
    expect(s.shear.max.x).toBeCloseTo(0, 6);
    expect(s.shear.min.value).toBeCloseTo(-83.5333333, 2);
    expect(s.shear.min.element).toBe(2);
    expect(s.shear.min.x).toBeCloseTo(6, 6);
    expect(s.axial.max.value).toBeCloseTo(-5.1875, 2);
    expect(s.axial.max.case).toBe('0.9D-1.0W');
    expect(s.axial.min.value).toBeCloseTo(-83.5333333, 2);
    expect(s.axial.min.case).toBe('1.25D+1.6W');
    expect(s.displacement.case).toBe('1.25D+1.6W');
    expect(s.displacement.element).toBe(2);
    expect(s.displacement.x).toBeCloseTo(2.775389, 3);
    expect(s.displacement.node).toBeNull();
    const combos = full.combinations.map((cr) => cr.result);
    env.members.forEach((em, mIdx) => {
      expect(em.stations).toHaveLength(combos[0].members[mIdx].stations.length);
      em.stations.forEach((st, si) => {
        const values = combos.map((c) => c.members[mIdx].stations[si].moment);
        expect(st.momentMin).toBeCloseTo(Math.min(...values), 10);
        expect(st.momentMax).toBeCloseTo(Math.max(...values), 10);
        expect(st.x).toBeCloseTo(combos[0].members[mIdx].stations[si].x, 12);
      });
    });
    const node2 = env.nodes.find((n) => n.node === 2);
    expect(node2?.uxMax.case).toBe('1.25D+1.6W');
    expect(node2?.uxMax.value).toBeCloseTo(Math.max(...combos.map((c) => c.nodes[1].ux)), 12);
    const react1 = env.reactions.find((r) => r.node === 1);
    expect(react1?.rxMax.case).toBe('0.9D-1.0W');
    expect(react1?.rxMax.value).toBeCloseTo(25.1875, 2);
  });

  it('uses cases for the envelope when no combinations exist', () => {
    const m = beam({
      nodal_loads: [{ node: 2, fx: 0, fy: -10, mz: 0, load_case: 'D' }],
      distributed_loads: [{ element: 1, wx: 0, wy: -20, load_case: 'L' }],
      load_cases: [{ name: 'D' }, { name: 'L' }],
    });
    const full = analyzeFull(m);
    expect(full.combinations).toEqual([]);
    expect(full.envelope.sources).toEqual(['D', 'L']);
    expect(full.envelope.summary.moment.max.value).toBeCloseTo(90, 10);
    expect(full.envelope.summary.moment.max.case).toBe('L');
  });

  it('reports summary extrema with locations', () => {
    const m = model({
      name: 'two-element-beam',
      nodes: [node(1, 0, 0), node(2, 3, 0), node(3, 6, 0)],
      elements: [frame(1, 1, 2), frame(2, 2, 3)],
      supports: [
        { node: 1, ux: true, uy: true, rz: false },
        { node: 3, ux: false, uy: true, rz: false },
      ],
      distributed_loads: [
        { element: 1, wx: 0, wy: -20 },
        { element: 2, wx: 0, wy: -20 },
      ],
    });
    const res = analyze(m);
    const s = res.summary;
    expect(s.moment.max.value).toBeCloseTo(90, 10);
    expect(s.moment.max.element).toBe(1);
    expect(s.moment.max.x).toBeCloseTo(3, 8);
    expect(s.moment.min.value).toBeCloseTo(0, 9);
    expect(s.shear.max.value).toBeCloseTo(60, 10);
    expect(s.shear.min.value).toBeCloseTo(-60, 10);
    expect(s.displacement.node).toBe(2);
    expect(s.displacement.value).toBeCloseTo(res.maxDisplacement, 12);
    expect(s.uy.min.node).toBe(2);
    expect(s.uy.min.value).toBeCloseTo(res.nodes[1].uy, 12);
    expect(s.ry.max.value).toBeCloseTo(60, 10);
    expect(s.ry.max.node).toBe(1);
    expect(s.rz.max.node).toBe(3);
    expect(s.rz.min.node).toBe(1);
    expect(s.moment.max.case).toBe('D');
  });
});
