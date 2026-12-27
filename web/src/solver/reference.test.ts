import { describe, expect, it } from 'vitest';

import { analyze } from './analyze';
import { deformedCurve } from './deformed';
import { particularDisplacements, shapeFunctions, type LocalLoads } from './stiffness';
import type { FElement, FModel, FNode } from './types';

const E = 30e6;
const E_CONC = 4.7 * Math.sqrt(30) * 1e6;
const A = 0.18;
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
const truss = (id: number, i: number, j: number): FElement => ({
  id,
  i,
  j,
  type: 'truss',
  E: 200e6,
  A: 0.002,
  I: 0,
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

function portal(e: number): FModel {
  return model({
    nodes: [node(1, 0, 0), node(2, 0, 4), node(3, 6, 4), node(4, 6, 0)],
    elements: [frame(1, 1, 2, e), frame(2, 2, 3, e), frame(3, 3, 4, e)],
    supports: [
      { node: 1, ux: true, uy: true, rz: true },
      { node: 4, ux: true, uy: true, rz: true },
    ],
    nodal_loads: [{ node: 2, fx: 30, fy: 0, mz: 0 }],
    distributed_loads: [{ element: 2, wx: 0, wy: -20 }],
  });
}

describe('solver reference solutions', () => {
  it('solves a simply supported beam under a uniform load', () => {
    const m = model({
      nodes: [node(1, 0, 0), node(2, 6, 0)],
      elements: [frame(1, 1, 2)],
      supports: [
        { node: 1, ux: true, uy: true, rz: false },
        { node: 2, ux: false, uy: true, rz: false },
      ],
      distributed_loads: [{ element: 1, wx: 0, wy: -20 }],
    });
    const res = analyze(m);
    expect(res.equilibrium.ok).toBe(true);
    expect(res.nodes[0].ry).toBeCloseTo(60, 10);
    expect(res.nodes[1].ry).toBeCloseTo(60, 10);
    expect(res.maxMoment).toBeCloseTo(90, 10);
    expect(res.summary.moment.max.value).toBeCloseTo(90, 10);
    expect(res.summary.moment.max.x).toBeCloseTo(3, 8);
    expect(res.members[0].shearI).toBeCloseTo(60, 10);
    expect(res.members[0].shearJ).toBeCloseTo(-60, 10);
    const expected = (5 * 20 * 6 ** 4) / (384 * E * I);
    expect(res.maxDisplacement).toBeCloseTo(expected, 12);
    expect(res.summary.displacement.element).toBe(1);
    expect(res.summary.displacement.x).toBeCloseTo(3, 5);
  });

  it('solves a cantilever with a tip point load', () => {
    const steelE = 200e6;
    const steelA = 0.01;
    const steelI = 0.0002;
    const m = model({
      nodes: [node(1, 0, 0), node(2, 4, 0)],
      elements: [frame(1, 1, 2, steelE, steelA, steelI)],
      supports: [{ node: 1, ux: true, uy: true, rz: true }],
      nodal_loads: [{ node: 2, fx: 0, fy: -15, mz: 0 }],
    });
    const res = analyze(m);
    expect(res.equilibrium.ok).toBe(true);
    expect(res.nodes[0].ry).toBeCloseTo(15, 10);
    expect(res.nodes[0].rm).toBeCloseTo(60, 10);
    expect(res.members[0].momentI).toBeCloseTo(-60, 10);
    expect(res.members[0].shearI).toBeCloseTo(15, 10);
    expect(res.nodes[1].uy).toBeCloseTo((-15 * 4 ** 3) / (3 * steelE * steelI), 12);
    expect(res.nodes[1].rz).toBeCloseTo((-15 * 4 ** 2) / (2 * steelE * steelI), 12);
    expect(res.maxDisplacement).toBeCloseTo(0.008, 12);
    expect(res.summary.displacement.node).toBe(2);
  });

  it('solves a fixed-fixed beam under a uniform load', () => {
    const m = model({
      nodes: [node(1, 0, 0), node(2, 6, 0)],
      elements: [frame(1, 1, 2)],
      supports: [
        { node: 1, ux: true, uy: true, rz: true },
        { node: 2, ux: true, uy: true, rz: true },
      ],
      distributed_loads: [{ element: 1, wx: 0, wy: -20 }],
    });
    const res = analyze(m);
    expect(res.equilibrium.ok).toBe(true);
    expect(res.nodes[0].ry).toBeCloseTo(60, 10);
    expect(res.nodes[1].ry).toBeCloseTo(60, 10);
    expect(res.nodes[0].rm).toBeCloseTo(60, 10);
    expect(res.nodes[1].rm).toBeCloseTo(-60, 10);
    expect(res.members[0].momentI).toBeCloseTo(-60, 10);
    expect(res.members[0].momentJ).toBeCloseTo(-60, 10);
    const mid = res.members[0].stations.find((s) => Math.abs(s.x - 3) < 1e-9);
    expect(mid?.moment).toBeCloseTo(30, 10);
    expect(res.members[0].shearI).toBeCloseTo(60, 10);
    expect(res.members[0].shearJ).toBeCloseTo(-60, 10);
    const expected = (20 * 6 ** 4) / (384 * E * I);
    expect(res.maxDisplacement).toBeCloseTo(expected, 12);
    expect(res.summary.displacement.element).toBe(1);
    expect(res.summary.displacement.x).toBeCloseTo(3, 5);
  });

  it('solves a two-bar truss with a bottom chord', () => {
    const m = model({
      nodes: [node(1, 0, 0), node(2, 4, 0), node(3, 2, 3)],
      elements: [truss(1, 1, 3), truss(2, 2, 3), truss(3, 1, 2)],
      supports: [
        { node: 1, ux: true, uy: true, rz: true },
        { node: 2, ux: false, uy: true, rz: true },
      ],
      nodal_loads: [{ node: 3, fx: 0, fy: -20, mz: 0 }],
    });
    const res = analyze(m);
    expect(res.equilibrium.ok).toBe(true);
    expect(res.nodes[0].rx).toBeCloseTo(0, 8);
    expect(res.nodes[0].ry).toBeCloseTo(10, 10);
    expect(res.nodes[1].ry).toBeCloseTo(10, 10);
    const expectedDiag = (-10 * Math.sqrt(13)) / 3;
    expect(res.members[0].axialI).toBeCloseTo(expectedDiag, 10);
    expect(res.members[1].axialI).toBeCloseTo(expectedDiag, 10);
    expect(res.members[2].axialI).toBeCloseTo(20 / 3, 10);
    expect(res.nodes[2].ux).toBeCloseTo(3.3333333333333335e-5, 12);
    expect(res.nodes[2].uy).toBeCloseTo(-0.00015242268494731071, 12);
    expect(res.maxDisplacement).toBeCloseTo(0.00015602495312499936, 12);
    expect(res.summary.displacement.node).toBe(3);
  });

  it('solves the reference portal frame with A = 0.18 m² and concrete E', () => {
    const res = analyze(portal(E_CONC));
    expect(res.equilibrium.ok).toBe(true);
    const [n1, , , n4] = res.nodes;
    expect(n1.rx).toBeCloseTo(1.6413975, 5);
    expect(n1.ry).toBeCloseTo(52.0212766, 5);
    expect(n1.rm).toBeCloseTo(14.2312655, 5);
    expect(n4.rx).toBeCloseTo(-31.6413975, 5);
    expect(n4.ry).toBeCloseTo(67.9787234, 5);
    expect(n4.rm).toBeCloseTo(57.8963941, 5);

    const [m1, m2, m3] = res.members;
    expect(m1.axialI).toBeCloseTo(-52.0212766, 5);
    expect(m1.shearI).toBeCloseTo(-1.6413975, 5);
    expect(m1.momentI).toBeCloseTo(-14.2312655, 5);
    expect(m1.momentJ).toBeCloseTo(-20.7968555, 5);
    expect(m2.axialI).toBeCloseTo(-31.6413975, 5);
    expect(m2.shearI).toBeCloseTo(52.0212766, 5);
    expect(m2.momentI).toBeCloseTo(-20.7968555, 5);
    expect(m2.shearJ).toBeCloseTo(-67.9787234, 5);
    expect(m2.momentJ).toBeCloseTo(-68.6691959, 5);
    expect(m3.axialI).toBeCloseTo(-67.9787234, 5);
    expect(m3.shearI).toBeCloseTo(31.6413975, 5);
    expect(m3.momentI).toBeCloseTo(-68.6691959, 5);
    expect(m3.momentJ).toBeCloseTo(57.8963941, 5);

    const span = m2.stations.find((s) => Math.abs(s.shear) < 1e-6);
    expect(span?.x).toBeCloseTo(2.60106383, 5);
    expect(span?.moment).toBeCloseTo(46.858475, 5);
    expect(res.maxDisplacement).toBeCloseTo(0.0013943325746729037, 8);
    expect(res.summary.displacement.element).toBe(2);
    expect(res.summary.displacement.x).toBeCloseTo(2.7290289, 4);

    const x = 3;
    const L = m2.length;
    const xi = x / L;
    const [, vI, tI, , vJ, tJ] = m2.localDisplacements;
    const [, n2s, n3s, , n5s, n6s] = shapeFunctions(xi);
    const vHermite = n2s * vI + n3s * L * tI + n5s * vJ + n6s * L * tJ;
    const [, vParticular] = particularDisplacements(m2.loads, L, E_CONC, A, I, x);
    expect(vParticular).toBeCloseTo(-0.00048556964317833864, 12);
    expect(vHermite + vParticular).toBeCloseTo(-0.001031575689055411, 8);
  });

  it('keeps portal forces unchanged when concrete E scales all members', () => {
    const res30 = analyze(portal(E));
    const resConc = analyze(portal(E_CONC));
    res30.nodes.forEach((n30, i) => {
      const nc = resConc.nodes[i];
      expect(nc.rx).toBeCloseTo(n30.rx, 12);
      expect(nc.ry).toBeCloseTo(n30.ry, 12);
      expect(nc.rm).toBeCloseTo(n30.rm, 12);
    });
    res30.members.forEach((m30, i) => {
      const mc = resConc.members[i];
      expect(mc.axialI).toBeCloseTo(m30.axialI, 12);
      expect(mc.shearI).toBeCloseTo(m30.shearI, 12);
      expect(mc.momentI).toBeCloseTo(m30.momentI, 12);
      expect(mc.shearJ).toBeCloseTo(m30.shearJ, 12);
      expect(mc.momentJ).toBeCloseTo(m30.momentJ, 12);
    });
    const ratio = E / E_CONC;
    expect(resConc.maxDisplacement).toBeCloseTo(res30.maxDisplacement * ratio, 12);
    expect(resConc.summary.displacement.x).not.toBeNull();
    expect(resConc.summary.displacement.x ?? NaN).toBeCloseTo(res30.summary.displacement.x ?? NaN, 12);
  });

  it('matches closed-form particular displacements and includes them in the deformed curve', () => {
    const L = 6;
    const udl: LocalLoads = {
      distributed: [{ a: 0, b: L, wx1: 0, wx2: 0, wy1: -20, wy2: -20 }],
      points: [],
    };
    const [, vMid] = particularDisplacements(udl, L, E, A, I, 3);
    expect(vMid).toBeCloseTo((-20 * L ** 4) / (384 * E * I), 14);
    const [, vEnd] = particularDisplacements(udl, L, E, A, I, L);
    expect(vEnd).toBeCloseTo(0, 12);

    const a = 2;
    const b = 4;
    const point: LocalLoads = { distributed: [], points: [{ a, px: 0, py: -20 }] };
    const [, vPoint] = particularDisplacements(point, L, E, A, I, a);
    expect(vPoint).toBeCloseTo((-20 * a ** 3 * b ** 3) / (3 * E * I * L ** 3), 14);
    const [, vPointEnd] = particularDisplacements(point, L, E, A, I, L);
    expect(vPointEnd).toBeCloseTo(0, 12);

    const partial: LocalLoads = {
      distributed: [{ a: 1, b: 4, wx1: 0, wx2: 0, wy1: -10, wy2: -20 }],
      points: [],
    };
    const [, vPartialEnd] = particularDisplacements(partial, L, E, A, I, L);
    expect(vPartialEnd).toBeCloseTo(0, 12);

    const fixed = model({
      nodes: [node(1, 0, 0), node(2, 6, 0)],
      elements: [frame(1, 1, 2)],
      supports: [
        { node: 1, ux: true, uy: true, rz: true },
        { node: 2, ux: true, uy: true, rz: true },
      ],
      distributed_loads: [{ element: 1, wx: 0, wy: -20 }],
    });
    const res = analyze(fixed);
    const curve = deformedCurve(fixed, res.members[0], 1, 13);
    const mid = curve[6];
    expect(mid.x).toBeCloseTo(3, 10);
    expect(mid.y).toBeCloseTo((-20 * L ** 4) / (384 * E * I), 12);
  });
});
