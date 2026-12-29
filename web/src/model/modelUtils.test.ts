import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import {
  addCombination,
  addDefaultCombinations,
  addDistributedLoad,
  addLoadCase,
  addNodalLoad,
  addPointLoad,
  duplicateSelection,
  removeCombination,
  removeDistributedLoad,
  removeLoadCase,
  removeNodalLoad,
  removePointLoad,
  sanitizeModel,
  setSupport,
  updateCombination,
  updateDistributedLoad,
  updateLoadCase,
  updateNodalLoad,
  updatePointLoad,
  withElement,
  withMaterial,
  withNode,
  withSection,
  withoutElement,
  withoutNode,
  DEFAULT_MEMBER,
  type MemberDefaults,
} from './modelUtils';
import { validateModel } from '../solver/analyze';
import type { FModel } from '../solver/types';

const here = dirname(fileURLToPath(import.meta.url));
const exampleDir = resolve(here, '../../../examples');
const files = readdirSync(exampleDir).filter((name) => name.endsWith('.json'));

function beam(): FModel {
  return {
    name: 'beam',
    nodes: [
      { id: 1, x: 0, y: 0 },
      { id: 2, x: 6, y: 0 },
    ],
    elements: [
      { id: 1, i: 1, j: 2, type: 'frame', E: 30e6, A: 0.09, I: 0.0054, hinge_i: false, hinge_j: false },
    ],
    supports: [
      { node: 1, ux: true, uy: true, rz: false },
      { node: 2, ux: false, uy: true, rz: false },
    ],
    nodal_loads: [],
    distributed_loads: [],
  };
}

describe('sanitizeModel v2', () => {
  it('round-trips every shared example without losing data', () => {
    for (const file of files) {
      const json = JSON.parse(readFileSync(join(exampleDir, file), 'utf-8')) as FModel;
      const outcome = sanitizeModel(json);
      expect('model' in outcome, file).toBe(true);
      if (!('model' in outcome)) continue;
      expect(outcome.model, file).toEqual(json);
      expect(validateModel(outcome.model), file).toEqual([]);
    }
  });

  it('rejects non-object and malformed input', () => {
    expect(sanitizeModel(null)).toEqual({ error: 'فایل مدل باید یک شیء JSON باشد.' });
    expect(sanitizeModel({ nodes: [] })).toEqual({
      error: 'ساختار فایل معتبر نیست: کلیدهای nodes و elements لازم است.',
    });
    const bad = sanitizeModel({
      nodes: [{ id: 1, x: 0, y: 0 }],
      elements: [{ id: 1, i: 1, j: 9, type: 'frame', E: 1, A: 1, I: 1 }],
    });
    expect(bad).toEqual({ error: 'عضو 1 به گرهٔ ناموجود ارجاع می‌دهد.' });
  });

  it('drops dangling loads and duplicate supports', () => {
    const outcome = sanitizeModel({
      nodes: [{ id: 1, x: 0, y: 0 }],
      elements: [],
      supports: [
        { node: 1, ux: true, uy: true, rz: true },
        { node: 1, ux: false, uy: true, rz: false },
        { node: 5, ux: true, uy: true, rz: true },
      ],
      nodal_loads: [{ node: 9, fx: 1, fy: 1, mz: 0 }],
      distributed_loads: [{ element: 9, wx: 0, wy: -1 }],
      point_loads: [{ element: 9, a: 1, fx: 0, fy: -1 }],
    });
    expect('model' in outcome).toBe(true);
    if (!('model' in outcome)) return;
    expect(outcome.model.supports).toHaveLength(1);
    expect(outcome.model.nodal_loads).toEqual([]);
    expect(outcome.model.distributed_loads).toEqual([]);
    expect(outcome.model.point_loads ?? []).toEqual([]);
  });
});

describe('load editing operations', () => {
  it('adds, updates and removes nodal loads by index', () => {
    let m = beam();
    const added = addNodalLoad(m, 2, 'L');
    m = added.model;
    expect(m.nodal_loads).toHaveLength(1);
    expect(m.nodal_loads[0].load_case).toBe('L');
    m = updateNodalLoad(m, added.index, { fy: -10 });
    expect(m.nodal_loads[0].fy).toBe(-10);
    m = removeNodalLoad(m, added.index);
    expect(m.nodal_loads).toEqual([]);
  });

  it('keeps the default load case implicit', () => {
    const m = addNodalLoad(beam(), 2, 'D').model;
    expect(m.nodal_loads[0].load_case).toBeUndefined();
  });

  it('adds, updates and removes distributed loads with ranges', () => {
    let m = beam();
    const added = addDistributedLoad(m, 1, 'D', 6);
    m = added.model;
    expect(m.distributed_loads[0]).toEqual({ element: 1, wx: 0, wy: 0, b: 6 });
    m = updateDistributedLoad(m, added.index, { wy: -10, wy2: -20, a: 1, b: 4 });
    expect(m.distributed_loads[0]).toEqual({ element: 1, wx: 0, wy: -10, wy2: -20, a: 1, b: 4 });
    m = updateDistributedLoad(m, added.index, { axes: 'local' });
    expect(m.distributed_loads[0].axes).toBe('local');
    m = removeDistributedLoad(m, added.index);
    expect(m.distributed_loads).toEqual([]);
  });

  it('adds, updates and removes member point loads', () => {
    let m = beam();
    const added = addPointLoad(m, 1, 'L', 6);
    m = added.model;
    expect(m.point_loads?.[0]).toEqual({ element: 1, a: 3, fx: 0, fy: 0, load_case: 'L' });
    m = updatePointLoad(m, added.index, { a: 2, fy: -20 });
    expect(m.point_loads?.[0]).toEqual({ element: 1, a: 2, fx: 0, fy: -20, load_case: 'L' });
    m = removePointLoad(m, added.index);
    expect(m.point_loads).toEqual([]);
  });

  it('removes attached loads when deleting nodes or elements', () => {
    let m = beam();
    m = addPointLoad(m, 1, 'D', 6).model;
    m = addDistributedLoad(m, 1, 'D', 6).model;
    const withoutEl = withoutElement(m, 1);
    expect(withoutEl.point_loads).toEqual([]);
    expect(withoutEl.distributed_loads).toEqual([]);
    const withoutN = withoutNode(m, 2);
    expect(withoutN.point_loads).toEqual([]);
    expect(withoutN.distributed_loads).toEqual([]);
  });
});

describe('load cases and combinations', () => {
  it('adds, renames and removes load cases with their loads', () => {
    let m = beam();
    m = addLoadCase(m, 'L', 'بار زنده');
    expect(m.load_cases).toEqual([{ name: 'D' }, { name: 'L', title: 'بار زنده' }]);
    m = addNodalLoad(m, 2, 'L').model;
    m = updateNodalLoad(m, 0, { fy: -10 });
    m = addCombination(m, { D: 1.2, L: 1.6 });
    expect(m.combinations?.[0].name).toBe('1.2D+1.6L');
    m = updateLoadCase(m, 'L', { name: 'Q' });
    expect(m.load_cases?.map((lc) => lc.name)).toEqual(['D', 'Q']);
    expect(m.nodal_loads[0].load_case).toBe('Q');
    expect(m.combinations?.[0].factors).toEqual({ D: 1.2, Q: 1.6 });
    m = removeLoadCase(m, 'Q');
    expect(m.load_cases?.map((lc) => lc.name)).toEqual(['D']);
    expect(m.nodal_loads).toEqual([]);
    expect(m.combinations?.[0].factors).toEqual({ D: 1.2 });
  });

  it('refuses to remove the last load case', () => {
    const m = beam();
    expect(removeLoadCase(m, 'D')).toBe(m);
  });

  it('adds default combinations for the declared cases', () => {
    let m = beam();
    m = addLoadCase(m, 'L');
    m = addLoadCase(m, 'W');
    m = addDefaultCombinations(m);
    expect(m.combinations?.map((c) => c.name)).toEqual([
      '1.4D',
      '1.2D+1.6L',
      '1.2D+1.0L+1.6W',
      '1.2D+1.0L-1.6W',
      '0.9D+1.6W',
      '0.9D-1.6W',
    ]);
    expect(addDefaultCombinations(m)).toBe(m);
  });

  it('updates and removes combinations', () => {
    let m = addCombination(beam(), { D: 1.25 });
    m = updateCombination(m, 0, { D: 0.9, W: -1 });
    expect(m.combinations?.[0]).toEqual({ name: '0.9D-1.0W', factors: { D: 0.9, W: -1 } });
    m = removeCombination(m, 0);
    expect(m.combinations).toBeUndefined();
  });
});

describe('supports, presets and duplicate', () => {
  it('preserves angle and settlement when patching a support', () => {
    let m = setSupport(beam(), 2, { angle: 30, settle_uy: -0.01 });
    expect(m.supports[1]).toEqual({ node: 2, ux: false, uy: true, rz: false, angle: 30, settle_uy: -0.01 });
    m = setSupport(m, 2, { rz: true });
    expect(m.supports[1].angle).toBe(30);
    expect(m.supports[1].settle_uy).toBe(-0.01);
    m = setSupport(m, 2, { uy: false, rz: false });
    expect(m.supports.some((s) => s.node === 2)).toBe(false);
  });

  it('applies steel and concrete material presets', () => {
    let m = withMaterial(beam(), 1, { preset: 'steel' });
    expect(m.elements[0].E).toBe(200e6);
    expect(m.elements[0].material).toEqual({ preset: 'steel' });
    m = withMaterial(m, 1, { preset: 'concrete', fc: 30 });
    expect(m.elements[0].E).toBeCloseTo(4.7 * Math.sqrt(30) * 1e6, 3);
    expect(m.elements[0].material).toEqual({ preset: 'concrete', fc: 30 });
  });

  it('applies rectangular and steel profile section presets', () => {
    let m = withSection(beam(), 1, { preset: 'rect', b: 300, h: 600 });
    expect(m.elements[0].A).toBeCloseTo(0.18, 10);
    expect(m.elements[0].I).toBeCloseTo(0.0054, 10);
    expect(m.elements[0].section).toEqual({ preset: 'rect', b: 300, h: 600 });
    m = withSection(m, 1, { preset: 'steel', profile: 'IPE 300' });
    expect(m.elements[0].A).toBeCloseTo(0.00538, 10);
    expect(m.elements[0].I).toBeCloseTo(8.356e-5, 10);
    expect(m.elements[0].section).toEqual({ preset: 'steel', profile: 'IPE 300' });
    expect(withSection(m, 1, { preset: 'steel', profile: 'IPE 999' })).toBe(m);
  });

  it('duplicates nodes and elements with an offset', () => {
    const m = beam();
    const dupNode = duplicateSelection(m, { kind: 'node', id: 1 });
    expect(dupNode?.model.nodes).toHaveLength(3);
    expect(dupNode?.model.nodes[2]).toEqual({ id: 3, x: 1, y: 1 });
    const dupEl = duplicateSelection(m, { kind: 'element', id: 1 });
    expect(dupEl?.model.nodes).toHaveLength(4);
    expect(dupEl?.model.elements).toHaveLength(2);
    expect(dupEl?.model.elements[1].type).toBe('frame');
    expect(dupEl?.model.elements[1].E).toBe(30e6);
    expect(duplicateSelection(m, null)).toBeNull();
  });

  it('creates nodes and elements with defaults', () => {
    let m = beam();
    const n = withNode(m, 3, 4);
    m = n.model;
    expect(n.id).toBe(3);
    const defaults: MemberDefaults = { ...DEFAULT_MEMBER, type: 'truss' };
    const el = withElement(m, 2, 3, defaults);
    expect(el?.model.elements[1].type).toBe('truss');
    expect(el?.model.elements[1].I).toBe(0);
    expect(withElement(m, 1, 2, defaults)).toBeNull();
  });
});
