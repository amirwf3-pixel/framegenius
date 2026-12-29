import { describe, expect, it } from 'vitest';

import { AnalysisError, analyze, validateModel } from './analyze';
import {
  equivalentLoad,
  fixedEndForcesFromLoads,
  localEquivalentLoad,
  pointEquivalentLoad,
  trapezoidEquivalentLoad,
  type LocalLoads,
} from './stiffness';
import type { FElement, FModel, FNode } from './types';

const E = 30e6;
const A = 0.09;
const I = 0.0054;
const EI = E * I;

const node = (id: number, x: number, y: number): FNode => ({ id, x, y });
const frame = (id: number, i: number, j: number): FElement => ({
  id,
  i,
  j,
  type: 'frame',
  E,
  A,
  I,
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

describe('member point loads', () => {
  it('matches the analytical reactions, moment and rotations', () => {
    const a = 2;
    const L = 6;
    const P = 20;
    const b = L - a;
    const res = analyze(beam({ point_loads: [{ element: 1, a, fx: 0, fy: -P }] }));
    const [r1, r2] = res.nodes;
    expect(r1.ry).toBeCloseTo((P * b) / L, 10);
    expect(r2.ry).toBeCloseTo((P * a) / L, 10);
    expect(res.maxMoment).toBeCloseTo((P * a * b) / L, 10);
    expect(r1.rz).toBeCloseTo((-P * a * b * (L + b)) / (6 * EI * L), 12);
    expect(r2.rz).toBeCloseTo((P * a * b * (L + a)) / (6 * EI * L), 12);
    expect(res.equilibrium.ok).toBe(true);
    expect(res.summary.moment.max.element).toBe(1);
    expect(res.summary.moment.max.x).toBeCloseTo(a, 9);
  });

  it('creates a shear jump at the load point and keeps the moment continuous', () => {
    const res = analyze(beam({ point_loads: [{ element: 1, a: 2, fx: 0, fy: -20 }] }));
    const stations = res.members[0].stations;
    const xs = stations.map((s) => s.x);
    expect(xs.some((x) => Math.abs(x - 2) < 1e-12)).toBe(true);
    const before = stations.reduce((best, s) => (Math.abs(s.x - (2 - 1e-6 * 6)) < Math.abs(best.x - (2 - 1e-6 * 6)) ? s : best));
    const at = stations.reduce((best, s) => (Math.abs(s.x - 2) < Math.abs(best.x - 2) ? s : best));
    expect(before.shear).toBeCloseTo(40 / 3, 8);
    expect(at.shear).toBeCloseTo(-20 / 3, 8);
    expect(before.moment).toBeCloseTo(at.moment, 3);
    expect(at.moment).toBeCloseTo(80 / 3, 8);
  });

  it('transforms local axes on an inclined member', () => {
    const res = analyze(
      model({
        nodes: [node(1, 0, 0), node(2, 4, 3)],
        elements: [frame(1, 1, 2)],
        supports: [
          { node: 1, ux: true, uy: true, rz: false },
          { node: 2, ux: false, uy: true, rz: false },
        ],
        point_loads: [{ element: 1, a: 2.5, fx: 0, fy: -10, axes: 'local' }],
      }),
    );
    const [r1, r2] = res.nodes;
    expect(r2.ry).toBeCloseTo(6.25, 10);
    expect(r1.ry).toBeCloseTo(1.75, 10);
    expect(r1.rx).toBeCloseTo(-6, 10);
    expect(r2.rx).toBeCloseTo(0, 9);
    expect(res.equilibrium.ok).toBe(true);
  });

  it('applies global components on an inclined member', () => {
    const res = analyze(
      model({
        nodes: [node(1, 0, 0), node(2, 4, 3)],
        elements: [frame(1, 1, 2)],
        supports: [
          { node: 1, ux: true, uy: true, rz: false },
          { node: 2, ux: false, uy: true, rz: false },
        ],
        point_loads: [{ element: 1, a: 2.5, fx: 0, fy: -10 }],
      }),
    );
    expect(res.nodes[1].ry).toBeCloseTo(5, 10);
    expect(res.nodes[0].ry).toBeCloseTo(5, 10);
    expect(res.nodes[0].rx).toBeCloseTo(0, 9);
    expect(res.equilibrium.ok).toBe(true);
  });

  it('superposes multiple point loads on the same member', () => {
    const p1 = analyze(beam({ point_loads: [{ element: 1, a: 2, fx: 0, fy: -10 }] }));
    const p2 = analyze(beam({ point_loads: [{ element: 1, a: 4, fx: 0, fy: -15 }] }));
    const both = analyze(
      beam({
        point_loads: [
          { element: 1, a: 2, fx: 0, fy: -10 },
          { element: 1, a: 4, fx: 0, fy: -15 },
        ],
      }),
    );
    expect(both.nodes[0].ry).toBeCloseTo(p1.nodes[0].ry + p2.nodes[0].ry, 10);
    expect(both.nodes[1].ry).toBeCloseTo(p1.nodes[1].ry + p2.nodes[1].ry, 10);
    expect(both.equilibrium.ok).toBe(true);
  });

  it('combines a member point load with a nodal load', () => {
    const res = analyze(
      beam({
        nodal_loads: [{ node: 2, fx: 0, fy: -10, mz: 0 }],
        point_loads: [{ element: 1, a: 3, fx: 0, fy: -10 }],
      }),
    );
    expect(res.nodes[0].ry).toBeCloseTo(5, 10);
    expect(res.nodes[1].ry).toBeCloseTo(15, 10);
    expect(res.equilibrium.ok).toBe(true);
  });
});

describe('trapezoidal and partial distributed loads', () => {
  it('matches the analytical full-span trapezoid', () => {
    const w1 = 10;
    const w2 = 20;
    const L = 6;
    const res = analyze(beam({ distributed_loads: [{ element: 1, wx: 0, wy: -w1, wy2: -w2 }] }));
    const W = ((w1 + w2) / 2) * L;
    const xc = (L * (w1 + 2 * w2)) / (3 * (w1 + w2));
    const r1 = (W * (L - xc)) / L;
    const r2 = (W * xc) / L;
    const k = (w2 - w1) / L;
    const xstar = (-w1 + Math.sqrt(w1 * w1 + 2 * k * r1)) / k;
    const mmax = r1 * xstar - (w1 * xstar ** 2) / 2 - (k * xstar ** 3) / 6;
    expect(res.nodes[0].ry).toBeCloseTo(r1, 10);
    expect(res.nodes[1].ry).toBeCloseTo(r2, 10);
    expect(res.maxMoment).toBeCloseTo(mmax, 10);
    expect(res.summary.moment.max.x).toBeCloseTo(xstar, 8);
    expect(res.equilibrium.ok).toBe(true);
  });

  it('matches the analytical partial trapezoid and adds breakpoints', () => {
    const w1 = 10;
    const w2 = 20;
    const L = 6;
    const a = 1;
    const b = 4;
    const res = analyze(beam({ distributed_loads: [{ element: 1, wx: 0, wy: -w1, wy2: -w2, a, b }] }));
    const h = b - a;
    const k = (w2 - w1) / h;
    const W = ((w1 + w2) / 2) * h;
    const xc = a + (h * (w1 + 2 * w2)) / (3 * (w1 + w2));
    const r1 = (W * (L - xc)) / L;
    const r2 = (W * xc) / L;
    const u = (-w1 + Math.sqrt(w1 * w1 + 2 * k * r1)) / k;
    const xstar = a + u;
    const mmax = r1 * xstar - ((w1 * u ** 2) / 2 + (k * u ** 3) / 6);
    expect(res.nodes[0].ry).toBeCloseTo(r1, 10);
    expect(res.nodes[1].ry).toBeCloseTo(r2, 10);
    expect(res.maxMoment).toBeCloseTo(mmax, 10);
    expect(res.summary.moment.max.x).toBeCloseTo(xstar, 8);
    const xs = res.members[0].stations.map((s) => s.x);
    expect(xs.some((x) => Math.abs(x - a) < 1e-12)).toBe(true);
    expect(xs.some((x) => Math.abs(x - b) < 1e-12)).toBe(true);
    expect(res.equilibrium.ok).toBe(true);
  });

  it('applies a local transverse load on an inclined member', () => {
    const res = analyze(
      model({
        nodes: [node(1, 0, 0), node(2, 4, 3)],
        elements: [frame(1, 1, 2)],
        supports: [
          { node: 1, ux: true, uy: true, rz: false },
          { node: 2, ux: false, uy: true, rz: false },
        ],
        distributed_loads: [{ element: 1, wx: 0, wy: -10, axes: 'local' }],
      }),
    );
    const [r1, r2] = res.nodes;
    expect(r1.rx).toBeCloseTo(-30, 10);
    expect(r1.ry).toBeCloseTo(8.75, 10);
    expect(r2.rx).toBeCloseTo(0, 9);
    expect(r2.ry).toBeCloseTo(31.25, 10);
    expect(res.maxMoment).toBeCloseTo(31.25, 10);
    expect(res.equilibrium.ok).toBe(true);
  });

  it('treats a uniform load as a special case of the trapezoid', () => {
    const legacy = analyze(beam({ distributed_loads: [{ element: 1, wx: 0, wy: -20 }] }));
    const explicit = analyze(
      beam({ distributed_loads: [{ element: 1, wx: 0, wy: -20, wx2: 0, wy2: -20, a: 0, b: 6 }] }),
    );
    expect(legacy.nodes).toEqual(explicit.nodes);
    expect(legacy.members).toEqual(explicit.members);
    expect(legacy.equilibrium).toEqual(explicit.equilibrium);
  });

  it('integrates total force and moment in the equivalent load', () => {
    const L = 6;
    const q = trapezoidEquivalentLoad(3, -2, -10, -20, 1, 4, L);
    expect(q[0] + q[3]).toBeCloseTo(1.5, 10);
    expect(q[1] + q[4]).toBeCloseTo(-45, 10);
    const h = 3;
    const i1 = (h * h * (-10 + 2 * -20)) / 6;
    expect(q[2] + q[5] + L * q[4]).toBeCloseTo(1 * -45 + i1, 10);
  });

  it('matches the legacy uniform formula and the point equivalent load', () => {
    const L = 6;
    const q = trapezoidEquivalentLoad(2, 2, -20, -20, 0, L, L);
    const legacy = localEquivalentLoad(2, -20, L);
    for (let i = 0; i < 6; i += 1) expect(q[i]).toBeCloseTo(legacy[i], 10);
    const pf = pointEquivalentLoad(0, -10, 2, L);
    expect(pf[1] + pf[4]).toBeCloseTo(-10, 10);
    expect(pf[2] + pf[5] + L * pf[4]).toBeCloseTo(-20, 10);
  });

  it('makes fixed-end forces the negative equivalent load', () => {
    const loads: LocalLoads = {
      distributed: [{ a: 0, b: 6, wx1: 0, wx2: 0, wy1: -10, wy2: -20 }],
      points: [{ a: 2, px: 0, py: -5 }],
    };
    const q = equivalentLoad(loads, 6);
    const f = fixedEndForcesFromLoads(loads, 6);
    expect(f).toEqual(q.map((v) => -v));
  });
});

describe('load validation', () => {
  it('rejects point loads outside 0 < a < L', () => {
    for (const a of [0, 6, -1, 7]) {
      const issues = validateModel(beam({ point_loads: [{ element: 1, a, fx: 0, fy: -10 }] }));
      expect(issues.some((msg) => msg.includes('0 < a < L'))).toBe(true);
    }
  });

  it('rejects point loads on truss members', () => {
    const m = model({
      nodes: [node(1, 0, 0), node(2, 4, 0)],
      elements: [{ id: 1, i: 1, j: 2, type: 'truss', E, A, I: 0, hinge_i: false, hinge_j: false }],
      supports: [{ node: 1, ux: true, uy: true, rz: true }],
      point_loads: [{ element: 1, a: 2, fx: 0, fy: -10 }],
    });
    const issues = validateModel(m);
    expect(issues.some((msg) => msg.includes('خرپایی'))).toBe(true);
    expect(() => analyze(m)).toThrowError(AnalysisError);
  });

  it('rejects invalid distributed load ranges and axes', () => {
    for (const [a, b] of [
      [2, 2],
      [3, 2],
      [-0.5, 2],
      [1, 6.5],
    ]) {
      const issues = validateModel(beam({ distributed_loads: [{ element: 1, wx: 0, wy: -10, a, b }] }));
      expect(issues.some((msg) => msg.includes('0 ≤ a < b ≤ L'))).toBe(true);
    }
    const badAxes = validateModel(
      beam({ distributed_loads: [{ element: 1, wx: 0, wy: -10, axes: 'polar' as unknown as 'global' }] }),
    );
    expect(badAxes.some((msg) => msg.includes('global یا local'))).toBe(true);
  });
});
