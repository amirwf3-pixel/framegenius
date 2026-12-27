import { describe, expect, it } from 'vitest';

import { analyzeFull } from './analyze';
import type { FCombination, FDistributedLoad, FElement, FLoadCase, FModel, FNodalLoad, FNode, FSupport } from './types';

function frameModel(stories: number, bays: number): FModel {
  const nodes: FNode[] = [];
  let nid = 0;
  for (let level = 0; level <= stories; level += 1) {
    for (let bay = 0; bay <= bays; bay += 1) {
      nid += 1;
      nodes.push({ id: nid, x: bay * 5, y: level * 3.2 });
    }
  }
  const elements: FElement[] = [];
  let eid = 0;
  for (let level = 0; level < stories; level += 1) {
    for (let bay = 0; bay <= bays; bay += 1) {
      eid += 1;
      elements.push({
        id: eid,
        i: level * (bays + 1) + bay + 1,
        j: (level + 1) * (bays + 1) + bay + 1,
        type: 'frame',
        E: 30e6,
        A: 0.16,
        I: 0.002133,
        hinge_i: false,
        hinge_j: false,
      });
    }
    for (let bay = 0; bay < bays; bay += 1) {
      eid += 1;
      elements.push({
        id: eid,
        i: (level + 1) * (bays + 1) + bay + 1,
        j: (level + 1) * (bays + 1) + bay + 2,
        type: 'frame',
        E: 30e6,
        A: 0.12,
        I: 0.0016,
        hinge_i: false,
        hinge_j: false,
      });
    }
  }
  const supports: FSupport[] = [];
  for (let bay = 0; bay <= bays; bay += 1) supports.push({ node: bay + 1, ux: true, uy: true, rz: true });
  const nodal: FNodalLoad[] = [];
  const dist: FDistributedLoad[] = [];
  for (let level = 0; level < stories; level += 1) {
    nodal.push({ node: (level + 1) * (bays + 1) + 1, fx: 10 + level * 2, fy: 0, mz: 0, load_case: 'W' });
    for (let bay = 0; bay < bays; bay += 1) {
      const beamId = level * (2 * bays + 1) + (bays + 1) + bay + 1;
      dist.push({ element: beamId, wx: 0, wy: -15, load_case: 'D' });
      dist.push({ element: beamId, wx: 0, wy: -8, load_case: 'L' });
    }
  }
  const loadCases: FLoadCase[] = [{ name: 'D' }, { name: 'L' }, { name: 'W' }];
  const combinations: FCombination[] = [
    { name: '1.25D+1.6L', factors: { D: 1.25, L: 1.6 } },
    { name: '1.25D+1.6L+1.6W', factors: { D: 1.25, L: 1.6, W: 1.6 } },
    { name: '1.25D+1.6L-1.6W', factors: { D: 1.25, L: 1.6, W: -1.6 } },
    { name: '0.9D+1.0W', factors: { D: 0.9, W: 1 } },
    { name: '0.9D-1.0W', factors: { D: 0.9, W: -1 } },
  ];
  return {
    name: `frame-${stories}x${bays}`,
    nodes,
    elements,
    supports,
    nodal_loads: nodal,
    distributed_loads: dist,
    load_cases: loadCases,
    combinations,
  };
}

describe('performance on large frames', () => {
  it('solves a 90-member frame with cases and combinations quickly', () => {
    const model = frameModel(10, 4);
    expect(model.elements).toHaveLength(90);
    const t0 = performance.now();
    const full = analyzeFull(model);
    const elapsed = (performance.now() - t0) / 1000;
    expect(elapsed).toBeLessThan(3);
    expect(full.cases).toHaveLength(3);
    expect(full.combinations).toHaveLength(5);
    expect(full.envelope.sources).toHaveLength(5);
    expect(full.results.every((cr) => cr.result.equilibrium.ok)).toBe(true);
    expect(full.envelope.summary.moment.max.value).toBeGreaterThan(0);
    expect(full.envelope.summary.displacement.value).toBeGreaterThan(0);
  });

  it('solves a 180-member frame within budget', () => {
    const model = frameModel(20, 4);
    expect(model.elements).toHaveLength(180);
    const t0 = performance.now();
    const full = analyzeFull(model);
    const elapsed = (performance.now() - t0) / 1000;
    expect(elapsed).toBeLessThan(5);
    expect(full.results.every((cr) => cr.result.equilibrium.ok)).toBe(true);
    const wind = full.cases.find((cr) => cr.name === 'W')?.result;
    expect(wind).toBeDefined();
    if (!wind) return;
    const top = wind.nodes.reduce((a, b) => (b.y > a.y ? b : a));
    expect(Math.abs(top.ux)).toBeGreaterThan(0.001);
  });
});
