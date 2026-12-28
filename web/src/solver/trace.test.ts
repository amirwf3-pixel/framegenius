import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import { AnalysisError, analyze, analyzeFull, calculationTrace } from './analyze';
import type { FElement, FModel, FNode, FSupport } from './types';

const here = dirname(fileURLToPath(import.meta.url));
const exampleDir = resolve(here, '../../../examples');
const loadExample = (name: string): FModel =>
  JSON.parse(readFileSync(resolve(exampleDir, name), 'utf-8')) as FModel;

describe('calculation trace', () => {
  it('matches the analysis for a small model', () => {
    const model = loadExample('simply-supported-beam.json');
    const res = analyze(model);
    const trace = calculationTrace(model);
    expect(trace.source).toBe('D');
    expect(trace.kind).toBe('case');
    expect(trace.ndof).toBe(9);
    expect(trace.activeDofs).toHaveLength(6);
    expect(trace.restrainedDofs).toHaveLength(3);
    expect(trace.truncated).toBe(false);
    expect(trace.K).not.toBeNull();
    expect(trace.K?.length).toBe(9);
    expect(trace.K?.[0].length).toBe(9);
    expect(trace.F).toHaveLength(9);
    expect(trace.KReduced).toHaveLength(6);
    expect(trace.FReduced).toHaveLength(6);
    expect(trace.dReduced).toHaveLength(6);
    expect(trace.dFull).toHaveLength(9);
    expect(trace.reactions).toHaveLength(9);
    expect(trace.KStats.size).toBe(9);
    expect(trace.KStats.nonzeros).toBeGreaterThan(0);
    expect(trace.KReducedStats.size).toBe(6);
    expect(trace.equilibrium.ok).toBe(true);
    res.nodes.forEach((nr, idx) => {
      expect(trace.dFull?.[3 * idx]).toBeCloseTo(nr.ux, 12);
      expect(trace.dFull?.[3 * idx + 1]).toBeCloseTo(nr.uy, 12);
      expect(trace.dFull?.[3 * idx + 2]).toBeCloseTo(nr.rz, 12);
      expect(trace.reactions?.[3 * idx]).toBeCloseTo(nr.rx, 8);
      expect(trace.reactions?.[3 * idx + 1]).toBeCloseTo(nr.ry, 8);
    });
    expect(trace.members).toHaveLength(2);
    trace.members.forEach((tm, idx) => {
      const mr = res.members[idx];
      expect(tm.element).toBe(mr.element);
      expect(tm.momentI).toBeCloseTo(mr.momentI, 10);
      expect(tm.momentJ).toBeCloseTo(mr.momentJ, 10);
      expect(tm.axialI).toBeCloseTo(mr.axialI, 10);
      expect(tm.shearJ).toBeCloseTo(mr.shearJ, 10);
      expect(tm.kLocal).toHaveLength(6);
      expect(tm.kLocal[0]).toHaveLength(6);
      expect(tm.transform).toHaveLength(6);
      expect(tm.transform[0]).toHaveLength(6);
      expect(tm.fFixed).toHaveLength(6);
      expect(tm.dLocal).toHaveLength(6);
      for (let row = 0; row < 6; row += 1) {
        for (let col = 0; col < 6; col += 1) {
          const kd = tm.kLocal[row].reduce((sum, value, k) => sum + value * tm.dLocal[k], 0);
          expect(kd + tm.fFixed[row]).toBeCloseTo(tm.fLocal[row], 8);
        }
      }
    });
  });

  it('solves a combination directly and matches superposition', () => {
    const model = loadExample('frame-combinations.json');
    const full = analyzeFull(model);
    const combo = full.combinations.find((cr) => cr.name === '1.2D+1.0L+1.6W')?.result;
    expect(combo).toBeDefined();
    if (!combo) return;
    const trace = calculationTrace(model, '1.2D+1.0L+1.6W');
    expect(trace.kind).toBe('combination');
    expect(trace.factors).toEqual([
      ['D', 1.2],
      ['L', 1.0],
      ['W', 1.6],
    ]);
    expect(trace.equilibrium.ok).toBe(true);
    expect(trace.dFull).not.toBeNull();
    combo.nodes.forEach((nr, idx) => {
      expect(trace.dFull?.[3 * idx]).toBeCloseTo(nr.ux, 8);
      expect(trace.dFull?.[3 * idx + 1]).toBeCloseTo(nr.uy, 8);
    });
    trace.members.forEach((tm, idx) => {
      const mr = combo.members[idx];
      expect(tm.momentI).toBeCloseTo(mr.momentI, 7);
      expect(tm.momentJ).toBeCloseTo(mr.momentJ, 7);
      expect(tm.axialI).toBeCloseTo(mr.axialI, 7);
    });
  });

  it('shows prescribed displacements for settlement', () => {
    const model = loadExample('beam-settlement.json');
    const trace = calculationTrace(model);
    expect(trace.prescribed).not.toBeNull();
    expect(trace.prescribed?.some((v) => Math.abs(v) > 1e-6)).toBe(true);
    expect(trace.equilibrium.ok).toBe(true);
    expect(Math.abs(trace.reactions?.[4] ?? 0)).toBeGreaterThan(1);
  });

  it('summarises large models', () => {
    const nodes: FNode[] = [];
    const elements: FElement[] = [];
    const supports: FSupport[] = [];
    let nid = 0;
    for (let level = 0; level < 11; level += 1) {
      for (let bay = 0; bay < 5; bay += 1) {
        nid += 1;
        nodes.push({ id: nid, x: bay * 4, y: level * 3 });
      }
    }
    let eid = 0;
    for (let level = 0; level < 10; level += 1) {
      for (let bay = 0; bay < 5; bay += 1) {
        eid += 1;
        const a = level * 5 + bay + 1;
        const b = (level + 1) * 5 + bay + 1;
        elements.push({ id: eid, i: a, j: b, type: 'frame', E: 30e6, A: 0.09, I: 0.0054, hinge_i: false, hinge_j: false });
      }
      for (let bay = 0; bay < 4; bay += 1) {
        eid += 1;
        const a = (level + 1) * 5 + bay + 1;
        const b = (level + 1) * 5 + bay + 2;
        elements.push({ id: eid, i: a, j: b, type: 'frame', E: 30e6, A: 0.09, I: 0.0054, hinge_i: false, hinge_j: false });
      }
    }
    for (let bay = 0; bay < 5; bay += 1) supports.push({ node: bay + 1, ux: true, uy: true, rz: true });
    const model: FModel = {
      name: 'large',
      nodes,
      elements,
      supports,
      nodal_loads: [],
      distributed_loads: elements.filter((e) => e.id > 50).map((e) => ({ element: e.id, wx: 0, wy: -10 })),
    };
    const trace = calculationTrace(model, undefined, 33, 12);
    expect(trace.ndof).toBe(165);
    expect(trace.truncated).toBe(true);
    expect(trace.K).toBeNull();
    expect(trace.F).toBeNull();
    expect(trace.KReduced).toBeNull();
    expect(trace.dFull).toBeNull();
    expect(trace.reactions).toBeNull();
    expect(trace.KStats.size).toBe(165);
    expect(trace.KReducedStats.size).toBeGreaterThan(100);
    expect(trace.memberCount).toBe(elements.length);
    expect(trace.members).toHaveLength(25);
    expect(trace.notes.length).toBeGreaterThan(0);
    expect(trace.equilibrium.ok).toBe(true);
  });

  it('raises for an unknown source', () => {
    const model = loadExample('simply-supported-beam.json');
    expect(() => calculationTrace(model, 'nope')).toThrowError(AnalysisError);
  });
});
