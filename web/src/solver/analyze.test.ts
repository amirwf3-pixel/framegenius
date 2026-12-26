import { describe, expect, it } from 'vitest';

import { AnalysisError, analyze, validateModel } from './analyze';
import { deformedCurve } from './deformed';
import type { FElement, FModel, FNode } from './types';

const E = 30e6;
const A = 0.09;
const I = 0.0054;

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

const node = (id: number, x: number, y: number): FNode => ({ id, x, y });
const frame = (id: number, i: number, j: number, extra: Partial<FElement> = {}): FElement => ({
  id,
  i,
  j,
  type: 'frame',
  E,
  A,
  I,
  hinge_i: false,
  hinge_j: false,
  ...extra,
});

describe('analyze — behaviour', () => {
  it('solves the simply supported beam with an exact midspan deflection', () => {
    const m = model({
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
    const mid = res.nodes.find((n) => n.node === 2);
    expect(mid).toBeDefined();
    expect(mid?.uy).toBeCloseTo((-5 * 20 * 6 ** 4) / (384 * E * I), 10);
    expect(res.maxMoment).toBeCloseTo(90, 9);
    expect(res.equilibrium.ok).toBe(true);
  });

  it('keeps a symmetric frame symmetric under symmetric load', () => {
    const m = model({
      nodes: [node(1, 0, 0), node(2, 0, 4), node(3, 6, 4), node(4, 6, 0)],
      elements: [frame(1, 1, 2), frame(2, 2, 3), frame(3, 3, 4)],
      supports: [
        { node: 1, ux: true, uy: true, rz: true },
        { node: 4, ux: true, uy: true, rz: true },
      ],
      distributed_loads: [{ element: 2, wx: 0, wy: -18 }],
    });
    const res = analyze(m);
    const [n1, n2, n3, n4] = res.nodes;
    expect(n2.ux).toBeCloseTo(-n3.ux, 12);
    expect(n2.uy).toBeCloseTo(n3.uy, 12);
    expect(n2.rz).toBeCloseTo(-n3.rz, 12);
    expect(n1.rx).toBeCloseTo(-n4.rx, 9);
    expect(n1.ry).toBeCloseTo(n4.ry, 9);
    expect(n1.rm).toBeCloseTo(-n4.rm, 9);
    expect(res.equilibrium.ok).toBe(true);
  });

  it('releases the bending moment at a hinged end', () => {
    const m = model({
      nodes: [node(1, 0, 0), node(2, 6, 0)],
      elements: [frame(1, 1, 2, { hinge_i: true })],
      supports: [
        { node: 1, ux: true, uy: true, rz: true },
        { node: 2, ux: true, uy: true, rz: true },
      ],
      distributed_loads: [{ element: 1, wx: 0, wy: -20 }],
    });
    const res = analyze(m);
    const member = res.members[0];
    expect(member.momentI).toBeCloseTo(0, 9);
    expect(member.momentJ).toBeCloseTo(-90, 9);
    expect(res.nodes[0].ry).toBeCloseTo(45, 9);
    expect(res.nodes[1].ry).toBeCloseTo(75, 9);
    expect(res.nodes[0].rm).toBeCloseTo(0, 9);
  });

  it('leaves truss rotations at zero and carries only axial force', () => {
    const m = model({
      nodes: [node(1, 0, 0), node(2, 4, 3)],
      elements: [{ id: 1, i: 1, j: 2, type: 'truss', E, A, I: 0, hinge_i: false, hinge_j: false }],
      supports: [
        { node: 1, ux: true, uy: true, rz: true },
        { node: 2, ux: true, uy: false, rz: true },
      ],
      nodal_loads: [{ node: 2, fx: 0, fy: -10, mz: 0 }],
    });
    const res = analyze(m);
    const member = res.members[0];
    expect(member.axialI).toBeCloseTo((-10 * 5) / 3, 9);
    expect(member.momentI).toBeCloseTo(0, 12);
    expect(res.maxRotation).toBe(0);
  });

  it('reports mechanisms with a readable Persian message', () => {
    const m = model({
      nodes: [node(1, 0, 0), node(2, 4, 0)],
      elements: [frame(1, 1, 2)],
      supports: [{ node: 1, ux: true, uy: true, rz: false }],
    });
    expect(() => analyze(m)).toThrowError(AnalysisError);
    try {
      analyze(m);
    } catch (err) {
      expect((err as Error).message).toContain('سازه ناپایدار است');
    }
  });

  it('applies a nodal moment through a cantilever', () => {
    const m = model({
      nodes: [node(1, 0, 0), node(2, 4, 0)],
      elements: [frame(1, 1, 2)],
      supports: [{ node: 1, ux: true, uy: true, rz: true }],
      nodal_loads: [{ node: 2, fx: 0, fy: 0, mz: 20 }],
    });
    const res = analyze(m);
    expect(res.nodes[1].rz).toBeCloseTo((20 * 4) / (E * I), 12);
    expect(res.members[0].momentI).toBeCloseTo(20, 12);
    expect(res.nodes[0].rm).toBeCloseTo(-20, 12);
  });

  it('is deterministic', () => {
    const m = model({
      nodes: [node(1, 0, 0), node(2, 3, 0), node(3, 6, 0)],
      elements: [frame(1, 1, 2), frame(2, 2, 3)],
      supports: [
        { node: 1, ux: true, uy: true, rz: false },
        { node: 3, ux: false, uy: true, rz: false },
      ],
      distributed_loads: [{ element: 1, wx: 0, wy: -20 }],
    });
    expect(analyze(m)).toEqual(analyze(m));
  });
});

describe('deformed shape', () => {
  it('starts and ends at the displaced nodes and bends for a beam', () => {
    const m = model({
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
    const curve = deformedCurve(m, res.members[0], 500, 21);
    expect(curve).toHaveLength(21);
    expect(curve[0].x).toBeCloseTo(0, 9);
    expect(curve[0].y).toBeCloseTo(0, 9);
    expect(curve[20].x).toBeCloseTo(3, 6);
    // the midspan of element 1 hangs below the chord (sagging)
    expect(curve[10].y).toBeLessThan(-500 * 0.001);
    expect(curve[0].y).toBeCloseTo(0, 9);
  });
});

describe('validateModel', () => {
  it('accepts the built-in examples', () => {
    const ok = model({
      nodes: [node(1, 0, 0), node(2, 4, 0)],
      elements: [frame(1, 1, 2)],
      supports: [{ node: 1, ux: true, uy: true, rz: true }],
    });
    expect(validateModel(ok)).toEqual([]);
  });

  it('flags zero-length members and truss distributed loads', () => {
    const bad = model({
      nodes: [node(1, 0, 0), node(2, 0, 0)],
      elements: [frame(1, 1, 2, { type: 'truss' })],
      distributed_loads: [{ element: 1, wx: 0, wy: -5 }],
    });
    const issues = validateModel(bad);
    expect(issues.some((msg) => msg.includes('طول عضو صفر'))).toBe(true);
    expect(issues.some((msg) => msg.includes('خرپایی'))).toBe(true);
  });

  it('flags missing members', () => {
    expect(validateModel(model({}))).toHaveLength(2);
  });
});
