import { DEFAULT_LOAD_CASE, combinationName, defaultCombinationsFor, effectiveLoadCases } from '../solver/analyze';
import { concreteModulusGpa, PROFILE_BY_NAME, rectSection, STEEL_E_GPA } from '../solver/presets';
import type {
  FCombination,
  FDistributedLoad,
  FElement,
  FLoadCase,
  FMaterial,
  FModel,
  FNodalLoad,
  FNode,
  FPointLoad,
  FSection,
  FSupport,
  MemberType,
} from '../solver/types';

export type Selection = { kind: 'node'; id: number } | { kind: 'element'; id: number } | null;

export interface MemberDefaults {
  type: MemberType;
  E_GPa: number;
  A_cm2: number;
  I_cm4: number;
}

export const DEFAULT_MEMBER: MemberDefaults = { type: 'frame', E_GPa: 30, A_cm2: 1800, I_cm4: 540000 };

export const GPa_TO_KN_M2 = 1e6;
export const CM2_TO_M2 = 1e-4;
export const CM4_TO_M4 = 1e-8;

export const SNAP = 0.25;

export function snap(value: number): number {
  return Math.round(value / SNAP) * SNAP;
}

export function nextId(items: Array<{ id: number }>): number {
  return items.reduce((max, item) => Math.max(max, item.id), 0) + 1;
}

export function elementFromDefaults(id: number, i: number, j: number, defaults: MemberDefaults): FElement {
  return {
    id,
    i,
    j,
    type: defaults.type,
    E: defaults.E_GPa * GPa_TO_KN_M2,
    A: defaults.A_cm2 * CM2_TO_M2,
    I: defaults.type === 'frame' ? defaults.I_cm4 * CM4_TO_M4 : 0,
    hinge_i: false,
    hinge_j: false,
  };
}

export function withNode(model: FModel, x: number, y: number): { model: FModel; id: number } {
  const id = nextId(model.nodes);
  return {
    id,
    model: { ...model, nodes: [...model.nodes, { id, x, y }] },
  };
}

export function withElement(
  model: FModel,
  i: number,
  j: number,
  defaults: MemberDefaults,
): { model: FModel; id: number } | null {
  if (i === j) return null;
  const a = model.nodes.find((n) => n.id === i);
  const b = model.nodes.find((n) => n.id === j);
  if (!a || !b) return null;
  if (Math.hypot(a.x - b.x, a.y - b.y) < 1e-9) return null;
  const duplicate = model.elements.some((e) => (e.i === i && e.j === j) || (e.i === j && e.j === i));
  if (duplicate) return null;
  const id = nextId(model.elements);
  return {
    id,
    model: { ...model, elements: [...model.elements, elementFromDefaults(id, i, j, defaults)] },
  };
}

export function withoutNode(model: FModel, id: number): FModel {
  const removedElements = model.elements.filter((e) => e.i === id || e.j === id).map((e) => e.id);
  return {
    ...model,
    nodes: model.nodes.filter((n) => n.id !== id),
    elements: model.elements.filter((e) => e.i !== id && e.j !== id),
    supports: model.supports.filter((s) => s.node !== id),
    nodal_loads: model.nodal_loads.filter((l) => l.node !== id),
    distributed_loads: model.distributed_loads.filter((d) => !removedElements.includes(d.element)),
    point_loads: (model.point_loads ?? []).filter((p) => !removedElements.includes(p.element)),
  };
}

export function withoutElement(model: FModel, id: number): FModel {
  return {
    ...model,
    elements: model.elements.filter((e) => e.id !== id),
    distributed_loads: model.distributed_loads.filter((d) => d.element !== id),
    point_loads: (model.point_loads ?? []).filter((p) => p.element !== id),
  };
}

export function patchNode(model: FModel, id: number, patch: Partial<FNode>): FModel {
  return { ...model, nodes: model.nodes.map((n) => (n.id === id ? { ...n, ...patch } : n)) };
}

export function patchElement(model: FModel, id: number, patch: Partial<FElement>): FModel {
  return { ...model, elements: model.elements.map((e) => (e.id === id ? { ...e, ...patch } : e)) };
}

function cleanSupport(support: FSupport): FSupport {
  const out: FSupport = { node: support.node, ux: support.ux, uy: support.uy, rz: support.rz };
  const angle = support.angle ?? 0;
  if (Math.abs(angle) > 1e-12) out.angle = angle;
  if (support.settle_ux) out.settle_ux = support.settle_ux;
  if (support.settle_uy) out.settle_uy = support.settle_uy;
  if (support.settle_rz) out.settle_rz = support.settle_rz;
  return out;
}

export function setSupport(model: FModel, node: number, patch: Partial<Omit<FSupport, 'node'>>): FModel {
  const existing = model.supports.find((s) => s.node === node);
  const next = cleanSupport({
    node,
    ux: patch.ux ?? existing?.ux ?? false,
    uy: patch.uy ?? existing?.uy ?? false,
    rz: patch.rz ?? existing?.rz ?? false,
    angle: patch.angle ?? existing?.angle,
    settle_ux: patch.settle_ux ?? existing?.settle_ux,
    settle_uy: patch.settle_uy ?? existing?.settle_uy,
    settle_rz: patch.settle_rz ?? existing?.settle_rz,
  });
  const others = model.supports.filter((s) => s.node !== node);
  if (!next.ux && !next.uy && !next.rz) return { ...model, supports: others };
  return { ...model, supports: [...others, next] };
}

function cleanNodalLoad(load: FNodalLoad): FNodalLoad {
  const out: FNodalLoad = { node: load.node, fx: load.fx, fy: load.fy, mz: load.mz };
  if (load.load_case && load.load_case !== DEFAULT_LOAD_CASE) out.load_case = load.load_case;
  return out;
}

export function setNodalLoad(model: FModel, node: number, patch: Partial<Omit<FNodalLoad, 'node'>>): FModel {
  const existing = model.nodal_loads.find((l) => l.node === node);
  const next = cleanNodalLoad({
    node,
    fx: patch.fx ?? existing?.fx ?? 0,
    fy: patch.fy ?? existing?.fy ?? 0,
    mz: patch.mz ?? existing?.mz ?? 0,
    load_case: patch.load_case ?? existing?.load_case,
  });
  const others = model.nodal_loads.filter((l) => l.node !== node);
  if (next.fx === 0 && next.fy === 0 && next.mz === 0) return { ...model, nodal_loads: others };
  return { ...model, nodal_loads: [...others, next] };
}

export function addNodalLoad(model: FModel, node: number, loadCase: string): { model: FModel; index: number } {
  const load: FNodalLoad = { node, fx: 0, fy: 0, mz: 0 };
  if (loadCase !== DEFAULT_LOAD_CASE) load.load_case = loadCase;
  return { model: { ...model, nodal_loads: [...model.nodal_loads, load] }, index: model.nodal_loads.length };
}

export function updateNodalLoad(model: FModel, index: number, patch: Partial<FNodalLoad>): FModel {
  const current = model.nodal_loads[index];
  if (!current) return model;
  const next = cleanNodalLoad({ ...current, ...patch });
  return { ...model, nodal_loads: model.nodal_loads.map((l, i) => (i === index ? next : l)) };
}

export function removeNodalLoad(model: FModel, index: number): FModel {
  return { ...model, nodal_loads: model.nodal_loads.filter((_, i) => i !== index) };
}

function cleanDistributed(load: FDistributedLoad): FDistributedLoad {
  const out: FDistributedLoad = { element: load.element, wx: load.wx, wy: load.wy };
  if (load.wx2 !== undefined && load.wx2 !== load.wx) out.wx2 = load.wx2;
  if (load.wy2 !== undefined && load.wy2 !== load.wy) out.wy2 = load.wy2;
  if (load.a !== undefined && load.a !== 0) out.a = load.a;
  if (load.b !== undefined) out.b = load.b;
  if (load.axes === 'local') out.axes = 'local';
  if (load.load_case && load.load_case !== DEFAULT_LOAD_CASE) out.load_case = load.load_case;
  return out;
}

export function setDistributedLoad(
  model: FModel,
  element: number,
  patch: Partial<Omit<FDistributedLoad, 'element'>>,
): FModel {
  const existing = model.distributed_loads.find((d) => d.element === element);
  const next = cleanDistributed({
    element,
    wx: patch.wx ?? existing?.wx ?? 0,
    wy: patch.wy ?? existing?.wy ?? 0,
    wx2: patch.wx2 ?? existing?.wx2,
    wy2: patch.wy2 ?? existing?.wy2,
    a: patch.a ?? existing?.a,
    b: patch.b ?? existing?.b,
    axes: patch.axes ?? existing?.axes,
    load_case: patch.load_case ?? existing?.load_case,
  });
  const others = model.distributed_loads.filter((d) => d.element !== element);
  if (next.wx === 0 && next.wy === 0 && (next.wx2 ?? 0) === 0 && (next.wy2 ?? 0) === 0) {
    return { ...model, distributed_loads: others };
  }
  return { ...model, distributed_loads: [...others, next] };
}

export function addDistributedLoad(
  model: FModel,
  element: number,
  loadCase: string,
  length: number,
): { model: FModel; index: number } {
  const load: FDistributedLoad = { element, wx: 0, wy: 0, b: Number(length.toFixed(4)) };
  if (loadCase !== DEFAULT_LOAD_CASE) load.load_case = loadCase;
  return { model: { ...model, distributed_loads: [...model.distributed_loads, load] }, index: model.distributed_loads.length };
}

export function updateDistributedLoad(
  model: FModel,
  index: number,
  patch: Partial<FDistributedLoad>,
): FModel {
  const current = model.distributed_loads[index];
  if (!current) return model;
  const next = cleanDistributed({ ...current, ...patch });
  return { ...model, distributed_loads: model.distributed_loads.map((d, i) => (i === index ? next : d)) };
}

export function removeDistributedLoad(model: FModel, index: number): FModel {
  return { ...model, distributed_loads: model.distributed_loads.filter((_, i) => i !== index) };
}

function cleanPointLoad(load: FPointLoad): FPointLoad {
  const out: FPointLoad = { element: load.element, a: load.a, fx: load.fx, fy: load.fy };
  if (load.axes === 'local') out.axes = 'local';
  if (load.load_case && load.load_case !== DEFAULT_LOAD_CASE) out.load_case = load.load_case;
  return out;
}

export function addPointLoad(
  model: FModel,
  element: number,
  loadCase: string,
  length: number,
): { model: FModel; index: number } {
  const load: FPointLoad = { element, a: Number((length / 2).toFixed(4)), fx: 0, fy: 0 };
  if (loadCase !== DEFAULT_LOAD_CASE) load.load_case = loadCase;
  const pointLoads = [...(model.point_loads ?? []), load];
  return { model: { ...model, point_loads: pointLoads }, index: pointLoads.length - 1 };
}

export function updatePointLoad(model: FModel, index: number, patch: Partial<FPointLoad>): FModel {
  const current = (model.point_loads ?? [])[index];
  if (!current) return model;
  const next = cleanPointLoad({ ...current, ...patch });
  return { ...model, point_loads: (model.point_loads ?? []).map((p, i) => (i === index ? next : p)) };
}

export function removePointLoad(model: FModel, index: number): FModel {
  return { ...model, point_loads: (model.point_loads ?? []).filter((_, i) => i !== index) };
}

// ───────────────────────────── load cases & combinations ─────────────────────────────

export function addLoadCase(model: FModel, name: string, title?: string): FModel {
  const existing = effectiveLoadCases(model);
  const clean = name.trim();
  if (clean === '' || existing.some((lc) => lc.name === clean)) return model;
  const next: FLoadCase = { name: clean };
  if (title && title.trim() !== '') next.title = title.trim();
  return { ...model, load_cases: [...existing, next] };
}

export function updateLoadCase(
  model: FModel,
  oldName: string,
  patch: { name?: string; title?: string },
): FModel {
  const existing = effectiveLoadCases(model);
  const newName = patch.name !== undefined ? patch.name.trim() : oldName;
  if (newName === '') return model;
  if (newName !== oldName && existing.some((lc) => lc.name === newName)) return model;
  const loadCases = existing.map((lc) => {
    if (lc.name !== oldName) return lc;
    const out: FLoadCase = { name: newName };
    const title = patch.title !== undefined ? patch.title.trim() : lc.title;
    if (title) out.title = title;
    return out;
  });
  const rename = <T extends { load_case?: string }>(load: T): T => {
    if (newName === oldName || (load.load_case ?? DEFAULT_LOAD_CASE) !== oldName) return load;
    const copy = { ...load };
    if (newName === DEFAULT_LOAD_CASE) delete copy.load_case;
    else copy.load_case = newName;
    return copy;
  };
  const combinations = (model.combinations ?? []).map((combo) => {
    if (newName === oldName || !(oldName in combo.factors)) return combo;
    const factors: Record<string, number> = {};
    for (const [key, value] of Object.entries(combo.factors)) {
      factors[key === oldName ? newName : key] = value;
    }
    return { ...combo, factors };
  });
  return {
    ...model,
    load_cases: loadCases,
    nodal_loads: model.nodal_loads.map(rename),
    distributed_loads: model.distributed_loads.map(rename),
    point_loads: (model.point_loads ?? []).map(rename),
    combinations: combinations.length > 0 ? combinations : undefined,
  };
}

export function removeLoadCase(model: FModel, name: string): FModel {
  const existing = effectiveLoadCases(model);
  if (existing.length <= 1) return model;
  const loadCases = existing.filter((lc) => lc.name !== name);
  const keep = <T extends { load_case?: string }>(load: T): boolean => (load.load_case ?? DEFAULT_LOAD_CASE) !== name;
  const combinations = (model.combinations ?? [])
    .map((combo) => {
      const factors: Record<string, number> = {};
      for (const [key, value] of Object.entries(combo.factors)) {
        if (key !== name) factors[key] = value;
      }
      return { ...combo, factors };
    })
    .filter((combo) => Object.keys(combo.factors).length > 0);
  return {
    ...model,
    load_cases: loadCases,
    nodal_loads: model.nodal_loads.filter(keep),
    distributed_loads: model.distributed_loads.filter(keep),
    point_loads: (model.point_loads ?? []).filter(keep),
    combinations: combinations.length > 0 ? combinations : undefined,
  };
}

export function addCombination(model: FModel, factors: Record<string, number>): FModel {
  const entries = Object.entries(factors).filter(([, value]) => value !== 0);
  if (entries.length === 0) return model;
  const name = combinationName(entries);
  const existing = model.combinations ?? [];
  if (existing.some((c) => c.name === name)) return model;
  return { ...model, combinations: [...existing, { name, factors: Object.fromEntries(entries) }] };
}

export function updateCombination(model: FModel, index: number, factors: Record<string, number>): FModel {
  const existing = model.combinations ?? [];
  if (!existing[index]) return model;
  const entries = Object.entries(factors).filter(([, value]) => value !== 0);
  if (entries.length === 0) return removeCombination(model, index);
  const name = combinationName(entries);
  return {
    ...model,
    combinations: existing.map((combo, i) => (i === index ? { name, factors: Object.fromEntries(entries) } : combo)),
  };
}

export function removeCombination(model: FModel, index: number): FModel {
  const existing = model.combinations ?? [];
  const next = existing.filter((_, i) => i !== index);
  return { ...model, combinations: next.length > 0 ? next : undefined };
}

export function addDefaultCombinations(model: FModel): FModel {
  const names = effectiveLoadCases(model).map((lc) => lc.name);
  const templates = defaultCombinationsFor(names);
  const existing = model.combinations ?? [];
  const additions: FCombination[] = templates.filter((tpl) => !existing.some((c) => c.name === tpl.name));
  if (additions.length === 0) return model;
  return { ...model, combinations: [...existing, ...additions] };
}

// ───────────────────────────── material & section presets ─────────────────────────────

export function withMaterial(model: FModel, elementId: number, material: FMaterial): FModel {
  const el = model.elements.find((e) => e.id === elementId);
  if (!el) return model;
  if (material.preset === 'steel') {
    return patchElement(model, elementId, { E: STEEL_E_GPA * GPa_TO_KN_M2, material: { preset: 'steel' } });
  }
  if (material.preset === 'concrete') {
    const fc = material.fc ?? 30;
    return patchElement(model, elementId, {
      E: concreteModulusGpa(fc) * GPa_TO_KN_M2,
      material: { preset: 'concrete', fc },
    });
  }
  return patchElement(model, elementId, { material: { preset: 'custom' } });
}

export function withSection(model: FModel, elementId: number, section: FSection): FModel {
  const el = model.elements.find((e) => e.id === elementId);
  if (!el) return model;
  if (section.preset === 'rect') {
    const b = section.b ?? 300;
    const h = section.h ?? 600;
    const [aCm2, iCm4] = rectSection(b, h);
    return patchElement(model, elementId, {
      A: aCm2 * CM2_TO_M2,
      I: el.type === 'frame' ? iCm4 * CM4_TO_M4 : 0,
      section: { preset: 'rect', b, h },
    });
  }
  if (section.preset === 'steel' && section.profile) {
    const profile = PROFILE_BY_NAME[section.profile];
    if (!profile) return model;
    return patchElement(model, elementId, {
      A: profile.A_cm2 * CM2_TO_M2,
      I: el.type === 'frame' ? profile.I_cm4 * CM4_TO_M4 : 0,
      section: { preset: 'steel', profile: profile.name },
    });
  }
  return patchElement(model, elementId, { section: { preset: 'custom' } });
}

// ───────────────────────────── duplicate ─────────────────────────────

export function duplicateSelection(model: FModel, selection: Selection): { model: FModel; selection: Selection } | null {
  if (!selection) return null;
  if (selection.kind === 'node') {
    const node = model.nodes.find((n) => n.id === selection.id);
    if (!node) return null;
    const created = withNode(model, snap(node.x + 1), snap(node.y + 1));
    return { model: created.model, selection: { kind: 'node', id: created.id } };
  }
  const el = model.elements.find((e) => e.id === selection.id);
  if (!el) return null;
  const a = model.nodes.find((n) => n.id === el.i);
  const b = model.nodes.find((n) => n.id === el.j);
  if (!a || !b) return null;
  const offset = 1;
  const first = withNode(model, snap(a.x), snap(a.y + offset));
  const second = withNode(first.model, snap(b.x), snap(b.y + offset));
  const created = withElement(second.model, first.id, second.id, {
    type: el.type,
    E_GPa: el.E / GPa_TO_KN_M2,
    A_cm2: el.A / CM2_TO_M2,
    I_cm4: el.type === 'frame' ? el.I / CM4_TO_M4 : DEFAULT_MEMBER.I_cm4,
  });
  if (!created) return null;
  const next = patchElement(created.model, created.id, {
    hinge_i: el.hinge_i,
    hinge_j: el.hinge_j,
    ...(el.material ? { material: el.material } : {}),
    ...(el.section ? { section: el.section } : {}),
  });
  return { model: next, selection: { kind: 'element', id: created.id } };
}

export interface BBox {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  width: number;
  height: number;
  cx: number;
  cy: number;
}

export function bbox(model: FModel): BBox | null {
  if (model.nodes.length === 0) return null;
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const n of model.nodes) {
    minX = Math.min(minX, n.x);
    maxX = Math.max(maxX, n.x);
    minY = Math.min(minY, n.y);
    maxY = Math.max(maxY, n.y);
  }
  return {
    minX,
    maxX,
    minY,
    maxY,
    width: Math.max(maxX - minX, 1),
    height: Math.max(maxY - minY, 1),
    cx: (minX + maxX) / 2,
    cy: (minY + maxY) / 2,
  };
}

const num = (v: unknown, fallback = 0): number => {
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : fallback;
};

const optionalNum = (v: unknown): number | undefined => {
  if (v === undefined || v === null || v === '') return undefined;
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : undefined;
};

function parseMaterial(raw: unknown): FMaterial | undefined {
  if (typeof raw !== 'object' || raw === null) return undefined;
  const item = raw as Record<string, unknown>;
  if (item.preset === 'steel') return { preset: 'steel' };
  if (item.preset === 'concrete') {
    const fc = optionalNum(item.fc);
    return fc === undefined ? { preset: 'concrete' } : { preset: 'concrete', fc };
  }
  if (item.preset === 'custom') return { preset: 'custom' };
  return undefined;
}

function parseSection(raw: unknown): FSection | undefined {
  if (typeof raw !== 'object' || raw === null) return undefined;
  const item = raw as Record<string, unknown>;
  if (item.preset === 'rect') {
    const b = optionalNum(item.b);
    const h = optionalNum(item.h);
    const out: FSection = { preset: 'rect' };
    if (b !== undefined) out.b = b;
    if (h !== undefined) out.h = h;
    return out;
  }
  if (item.preset === 'steel') {
    const out: FSection = { preset: 'steel' };
    if (typeof item.profile === 'string') out.profile = item.profile;
    return out;
  }
  if (item.preset === 'custom') return { preset: 'custom' };
  return undefined;
}

/** Parse an imported JSON file into a valid model, or return a readable error. */
export function sanitizeModel(raw: unknown): { model: FModel } | { error: string } {
  if (typeof raw !== 'object' || raw === null) return { error: 'فایل مدل باید یک شیء JSON باشد.' };
  const obj = raw as Record<string, unknown>;
  if (!Array.isArray(obj.nodes) || !Array.isArray(obj.elements)) {
    return { error: 'ساختار فایل معتبر نیست: کلیدهای nodes و elements لازم است.' };
  }
  const nodes: FNode[] = obj.nodes.map((n, idx) => {
    const item = n as Record<string, unknown>;
    return { id: num(item.id, idx + 1), x: num(item.x), y: num(item.y) };
  });
  const elements: FElement[] = obj.elements.map((e, idx) => {
    const item = e as Record<string, unknown>;
    const type = item.type === 'truss' ? 'truss' : 'frame';
    const out: FElement = {
      id: num(item.id, idx + 1),
      i: num(item.i),
      j: num(item.j),
      type,
      E: num(item.E, 30e6),
      A: num(item.A, 0.18),
      I: type === 'frame' ? num(item.I, 0.0054) : 0,
      hinge_i: Boolean(item.hinge_i),
      hinge_j: Boolean(item.hinge_j),
    };
    const material = parseMaterial(item.material);
    if (material) out.material = material;
    const section = parseSection(item.section);
    if (section) out.section = section;
    return out;
  });
  const supports: FSupport[] = Array.isArray(obj.supports)
    ? (obj.supports as Array<Record<string, unknown>>).map((s) => {
        const out: FSupport = {
          node: num(s.node),
          ux: Boolean(s.ux),
          uy: Boolean(s.uy),
          rz: Boolean(s.rz),
        };
        const angle = optionalNum(s.angle);
        if (angle !== undefined && angle !== 0) out.angle = angle;
        const settleUx = optionalNum(s.settle_ux);
        if (settleUx !== undefined && settleUx !== 0) out.settle_ux = settleUx;
        const settleUy = optionalNum(s.settle_uy);
        if (settleUy !== undefined && settleUy !== 0) out.settle_uy = settleUy;
        const settleRz = optionalNum(s.settle_rz);
        if (settleRz !== undefined && settleRz !== 0) out.settle_rz = settleRz;
        return out;
      })
    : [];
  const loadCaseOfRaw = (value: unknown): string | undefined => {
    if (typeof value !== 'string') return undefined;
    const trimmed = value.trim();
    return trimmed === '' ? undefined : trimmed;
  };
  const nodalLoads: FNodalLoad[] = Array.isArray(obj.nodal_loads)
    ? (obj.nodal_loads as Array<Record<string, unknown>>).map((l) => {
        const out: FNodalLoad = { node: num(l.node), fx: num(l.fx), fy: num(l.fy), mz: num(l.mz) };
        const lc = loadCaseOfRaw(l.load_case);
        if (lc) out.load_case = lc;
        return out;
      })
    : [];
  const distributedLoads: FDistributedLoad[] = Array.isArray(obj.distributed_loads)
    ? (obj.distributed_loads as Array<Record<string, unknown>>).map((d) => {
        const out: FDistributedLoad = { element: num(d.element), wx: num(d.wx), wy: num(d.wy) };
        const wx2 = optionalNum(d.wx2);
        if (wx2 !== undefined) out.wx2 = wx2;
        const wy2 = optionalNum(d.wy2);
        if (wy2 !== undefined) out.wy2 = wy2;
        const a = optionalNum(d.a);
        if (a !== undefined) out.a = a;
        const b = optionalNum(d.b);
        if (b !== undefined) out.b = b;
        if (d.axes === 'local' || d.axes === 'global') out.axes = d.axes;
        const lc = loadCaseOfRaw(d.load_case);
        if (lc) out.load_case = lc;
        return out;
      })
    : [];
  const pointLoads: FPointLoad[] = Array.isArray(obj.point_loads)
    ? (obj.point_loads as Array<Record<string, unknown>>).map((p) => {
        const out: FPointLoad = { element: num(p.element), a: num(p.a), fx: num(p.fx), fy: num(p.fy) };
        if (p.axes === 'local' || p.axes === 'global') out.axes = p.axes;
        const lc = loadCaseOfRaw(p.load_case);
        if (lc) out.load_case = lc;
        return out;
      })
    : [];
  const loadCases: FLoadCase[] = Array.isArray(obj.load_cases)
    ? (obj.load_cases as Array<Record<string, unknown>>)
        .map((lc) => {
          const name = typeof lc.name === 'string' ? lc.name.trim() : '';
          if (name === '') return null;
          const out: FLoadCase = { name };
          if (typeof lc.title === 'string' && lc.title.trim() !== '') out.title = lc.title.trim();
          return out;
        })
        .filter((lc): lc is FLoadCase => lc !== null)
    : [];
  const combinations: FCombination[] = Array.isArray(obj.combinations)
    ? (obj.combinations as Array<Record<string, unknown>>)
        .map((combo) => {
          const name = typeof combo.name === 'string' ? combo.name.trim() : '';
          if (name === '' || typeof combo.factors !== 'object' || combo.factors === null) return null;
          const factors: Record<string, number> = {};
          for (const [key, value] of Object.entries(combo.factors as Record<string, unknown>)) {
            const n = optionalNum(value);
            if (n !== undefined) factors[key] = n;
          }
          if (Object.keys(factors).length === 0) return null;
          return { name, factors };
        })
        .filter((combo): combo is FCombination => combo !== null)
    : [];
  const nodeIds = new Set(nodes.map((n) => n.id));
  for (const e of elements) {
    if (!nodeIds.has(e.i) || !nodeIds.has(e.j)) {
      return { error: `عضو ${e.id} به گرهٔ ناموجود ارجاع می‌دهد.` };
    }
  }
  const elementIds = new Set(elements.map((e) => e.id));
  const supportsFiltered = supports.filter((s) => nodeIds.has(s.node));
  const keptSupports = supportsFiltered.filter(
    (s, idx) => supportsFiltered.findIndex((o) => o.node === s.node) === idx,
  );
  const model: FModel = {
    name: typeof obj.name === 'string' ? obj.name : 'مدل واردشده',
    description: typeof obj.description === 'string' ? obj.description : '',
    nodes,
    elements,
    supports: keptSupports,
    nodal_loads: nodalLoads.filter((l) => nodeIds.has(l.node)),
    distributed_loads: distributedLoads.filter((d) => elementIds.has(d.element)),
  };
  const keptPointLoads = pointLoads.filter((p) => elementIds.has(p.element));
  if (keptPointLoads.length > 0) model.point_loads = keptPointLoads;
  if (loadCases.length > 0) model.load_cases = loadCases;
  if (combinations.length > 0) model.combinations = combinations;
  return { model };
}
