import { describe, expect, it } from 'vitest';

import { analyze, validateModel } from './analyze';
import type { FElement, FModel, FNode, FSupport } from './types';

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

const fixed = (nodeId: number, extra: Partial<FSupport> = {}): FSupport => ({
  node: nodeId,
  ux: true,
  uy: true,
  rz: true,
  ...extra,
});

describe('support settlement', () => {
  it('solves a fixed-fixed beam with a settled right support', () => {
    const delta = 0.01;
    const res = analyze(
      model({
        nodes: [node(1, 0, 0), node(2, 6, 0)],
        elements: [frame(1, 1, 2)],
        supports: [fixed(1), fixed(2, { settle_uy: -delta })],
      }),
    );
    const mEnd = (6 * EI * delta) / 36;
    const rEnd = (12 * EI * delta) / 216;
    const [n1, n2] = res.nodes;
    expect(n1.uy).toBeCloseTo(0, 12);
    expect(n2.uy).toBeCloseTo(-delta, 12);
    expect(n1.rz).toBeCloseTo(0, 12);
    expect(n2.rz).toBeCloseTo(0, 12);
    expect(n1.ry).toBeCloseTo(rEnd, 10);
    expect(n2.ry).toBeCloseTo(-rEnd, 10);
    expect(n1.rm).toBeCloseTo(mEnd, 10);
    expect(n2.rm).toBeCloseTo(mEnd, 10);
    const member = res.members[0];
    expect(member.momentI).toBeCloseTo(-mEnd, 10);
    expect(member.momentJ).toBeCloseTo(mEnd, 10);
    expect(res.maxMoment).toBeCloseTo(mEnd, 10);
    expect(res.equilibrium.ok).toBe(true);
  });

  it('turns a simply supported settlement into a rigid rotation', () => {
    const delta = 0.01;
    const res = analyze(
      model({
        nodes: [node(1, 0, 0), node(2, 6, 0)],
        elements: [frame(1, 1, 2)],
        supports: [
          { node: 1, ux: true, uy: true, rz: false },
          { node: 2, ux: false, uy: true, rz: false, settle_uy: -delta },
        ],
      }),
    );
    const [n1, n2] = res.nodes;
    expect(n2.uy).toBeCloseTo(-delta, 12);
    expect(n1.rz).toBeCloseTo(-delta / 6, 12);
    expect(n2.rz).toBeCloseTo(-delta / 6, 12);
    expect(res.maxMoment).toBeCloseTo(0, 9);
    expect(n1.ry).toBeCloseTo(0, 9);
    expect(n2.ry).toBeCloseTo(0, 9);
    expect(res.equilibrium.ok).toBe(true);
  });

  it('applies a prescribed rotation at the right end', () => {
    const res = analyze(
      model({
        nodes: [node(1, 0, 0), node(2, 6, 0)],
        elements: [frame(1, 1, 2)],
        supports: [fixed(1), fixed(2, { settle_rz: 0.001 })],
      }),
    );
    expect(res.members[0].momentI).toBeCloseTo((-2 * EI * 0.001) / 6, 8);
    expect(res.members[0].momentJ).toBeCloseTo((4 * EI * 0.001) / 6, 8);
    expect(res.equilibrium.ok).toBe(true);
  });
});

describe('inclined supports', () => {
  it('makes the roller reaction follow the support normal', () => {
    const theta = 30;
    const rad = (theta * Math.PI) / 180;
    const res = analyze(
      model({
        nodes: [node(1, 0, 0), node(2, 2, 0), node(3, 4, 0)],
        elements: [frame(1, 1, 2), frame(2, 2, 3)],
        supports: [
          { node: 1, ux: true, uy: true, rz: false },
          { node: 3, ux: false, uy: true, rz: false, angle: theta },
        ],
        nodal_loads: [{ node: 2, fx: 0, fy: -10, mz: 0 }],
      }),
    );
    const lam = 5 / Math.cos(rad);
    const [n1, , n3] = res.nodes;
    expect(n1.rx).toBeCloseTo(lam * Math.sin(rad), 10);
    expect(n1.ry).toBeCloseTo(5, 10);
    expect(n3.rx).toBeCloseTo(-lam * Math.sin(rad), 10);
    expect(n3.ry).toBeCloseTo(5, 10);
    expect(n3.rx / n3.ry).toBeCloseTo(-Math.tan(rad), 10);
    expect(n3.supportAngle).toBeCloseTo(theta, 12);
    expect(res.members[0].axialI).toBeCloseTo(-lam * Math.sin(rad), 10);
    expect(res.maxMoment).toBeCloseTo(10, 10);
    expect(res.equilibrium.ok).toBe(true);
  });

  it('projects settlement onto the inclined support normal', () => {
    const theta = 30;
    const rad = (theta * Math.PI) / 180;
    const res = analyze(
      model({
        nodes: [node(1, 0, 0), node(2, 4, 0)],
        elements: [frame(1, 1, 2)],
        supports: [
          fixed(1),
          { node: 2, ux: false, uy: true, rz: false, angle: theta, settle_uy: -0.01 },
        ],
      }),
    );
    const [, n2] = res.nodes;
    const normalDisp = n2.ux * -Math.sin(rad) + n2.uy * Math.cos(rad);
    expect(normalDisp).toBeCloseTo(-0.01 * Math.cos(rad), 8);
    expect(n2.rx / n2.ry).toBeCloseTo(-Math.tan(rad), 8);
    expect(n2.rm).toBeCloseTo(0, 9);
    expect(res.equilibrium.ok).toBe(true);
  });

  it('keeps a rotated fixed support equivalent to a standard fixed support', () => {
    const build = (angle: number) =>
      model({
        nodes: [node(1, 0, 0), node(2, 4, 0)],
        elements: [frame(1, 1, 2)],
        supports: [fixed(1, { angle })],
        nodal_loads: [{ node: 2, fx: 5, fy: -10, mz: 3 }],
      });
    const std = analyze(build(0));
    const rot = analyze(build(45));
    std.nodes.forEach((a, idx) => {
      const b = rot.nodes[idx];
      expect(a.ux).toBeCloseTo(b.ux, 12);
      expect(a.uy).toBeCloseTo(b.uy, 12);
      expect(a.rz).toBeCloseTo(b.rz, 12);
      expect(a.rx).toBeCloseTo(b.rx, 9);
      expect(a.ry).toBeCloseTo(b.ry, 9);
      expect(a.rm).toBeCloseTo(b.rm, 9);
    });
    expect(rot.equilibrium.ok).toBe(true);
  });

  it('treats 180° and 360° rollers like 0°', () => {
    const build = (angle: number) =>
      model({
        nodes: [node(1, 0, 0), node(2, 4, 0)],
        elements: [frame(1, 1, 2)],
        supports: [
          { node: 1, ux: true, uy: true, rz: false },
          { node: 2, ux: false, uy: true, rz: false, angle },
        ],
        nodal_loads: [{ node: 2, fx: 0, fy: -10, mz: 0 }],
      });
    const base = analyze(build(0));
    for (const angle of [180, 360]) {
      const res = analyze(build(angle));
      base.nodes.forEach((a, idx) => {
        const b = res.nodes[idx];
        expect(a.ux).toBeCloseTo(b.ux, 12);
        expect(a.uy).toBeCloseTo(b.uy, 12);
        expect(a.rx).toBeCloseTo(b.rx, 9);
        expect(a.ry).toBeCloseTo(b.ry, 9);
      });
      expect(res.equilibrium.ok).toBe(true);
    }
  });

  it('restrains horizontally for a 90° roller', () => {
    const res = analyze(
      model({
        nodes: [node(1, 0, 0), node(2, 0, 4)],
        elements: [frame(1, 1, 2)],
        supports: [
          { node: 1, ux: true, uy: true, rz: false },
          { node: 2, ux: false, uy: true, rz: false, angle: 90 },
        ],
        nodal_loads: [{ node: 2, fx: 0, fy: -10, mz: 0 }],
      }),
    );
    expect(res.nodes[1].rx).toBeCloseTo(0, 9);
    expect(res.nodes[1].ry).toBeCloseTo(0, 9);
    expect(res.nodes[0].ry).toBeCloseTo(10, 10);
    expect(res.members[0].axialI).toBeCloseTo(-10, 10);
    expect(res.equilibrium.ok).toBe(true);
  });
});

describe('support validation', () => {
  const base = (extra: Partial<FSupport>) =>
    model({
      nodes: [node(1, 0, 0), node(2, 4, 0)],
      elements: [frame(1, 1, 2)],
      supports: [fixed(1, extra)],
    });

  it('rejects out-of-range angles and settlements', () => {
    expect(validateModel(base({ angle: -1 })).some((m) => m.includes('زاویه'))).toBe(true);
    expect(validateModel(base({ angle: 361 })).some((m) => m.includes('زاویه'))).toBe(true);
    expect(validateModel(base({ settle_ux: 2 })).some((m) => m.includes('نشست ux'))).toBe(true);
    expect(validateModel(base({ settle_uy: -2 })).some((m) => m.includes('نشست uy'))).toBe(true);
    expect(validateModel(base({ settle_rz: 0.5 })).some((m) => m.includes('نشست rz'))).toBe(true);
  });

  it('accepts boundary angles', () => {
    for (const angle of [0, 360]) {
      expect(validateModel(base({ angle }))).toEqual([]);
    }
  });
});
