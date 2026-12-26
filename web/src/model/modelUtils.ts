import type { FDistributedLoad, FElement, FModel, FNodalLoad, FNode, FSupport, MemberType } from '../solver/types';

export type Selection = { kind: 'node'; id: number } | { kind: 'element'; id: number } | null;

export interface MemberDefaults {
  type: MemberType;
  E_GPa: number;
  A_cm2: number;
  I_cm4: number;
}

export const DEFAULT_MEMBER: MemberDefaults = { type: 'frame', E_GPa: 30, A_cm2: 900, I_cm4: 540000 };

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

export function elementFromDefaults(
  id: number,
  i: number,
  j: number,
  defaults: MemberDefaults,
): FElement {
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

export function withElement(model: FModel, i: number, j: number, defaults: MemberDefaults): { model: FModel; id: number } | null {
  if (i === j) return null;
  const a = model.nodes.find((n) => n.id === i);
  const b = model.nodes.find((n) => n.id === j);
  if (!a || !b) return null;
  if (Math.hypot(a.x - b.x, a.y - b.y) < 1e-9) return null;
  const duplicate = model.elements.some(
    (e) => (e.i === i && e.j === j) || (e.i === j && e.j === i),
  );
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
  };
}

export function withoutElement(model: FModel, id: number): FModel {
  return {
    ...model,
    elements: model.elements.filter((e) => e.id !== id),
    distributed_loads: model.distributed_loads.filter((d) => d.element !== id),
  };
}

export function patchNode(model: FModel, id: number, patch: Partial<FNode>): FModel {
  return { ...model, nodes: model.nodes.map((n) => (n.id === id ? { ...n, ...patch } : n)) };
}

export function patchElement(model: FModel, id: number, patch: Partial<FElement>): FModel {
  return { ...model, elements: model.elements.map((e) => (e.id === id ? { ...e, ...patch } : e)) };
}

export function setSupport(model: FModel, node: number, patch: Partial<Omit<FSupport, 'node'>>): FModel {
  const existing = model.supports.find((s) => s.node === node);
  const next: FSupport = {
    node,
    ux: patch.ux ?? existing?.ux ?? false,
    uy: patch.uy ?? existing?.uy ?? false,
    rz: patch.rz ?? existing?.rz ?? false,
  };
  const others = model.supports.filter((s) => s.node !== node);
  if (!next.ux && !next.uy && !next.rz) return { ...model, supports: others };
  return { ...model, supports: [...others, next] };
}

export function setNodalLoad(
  model: FModel,
  node: number,
  patch: Partial<Omit<FNodalLoad, 'node'>>,
): FModel {
  const existing = model.nodal_loads.find((l) => l.node === node);
  const next: FNodalLoad = {
    node,
    fx: patch.fx ?? existing?.fx ?? 0,
    fy: patch.fy ?? existing?.fy ?? 0,
    mz: patch.mz ?? existing?.mz ?? 0,
  };
  const others = model.nodal_loads.filter((l) => l.node !== node);
  if (next.fx === 0 && next.fy === 0 && next.mz === 0) return { ...model, nodal_loads: others };
  return { ...model, nodal_loads: [...others, next] };
}

export function setDistributedLoad(
  model: FModel,
  element: number,
  patch: Partial<Omit<FDistributedLoad, 'element'>>,
): FModel {
  const existing = model.distributed_loads.find((d) => d.element === element);
  const next: FDistributedLoad = {
    element,
    wx: patch.wx ?? existing?.wx ?? 0,
    wy: patch.wy ?? existing?.wy ?? 0,
  };
  const others = model.distributed_loads.filter((d) => d.element !== element);
  if (next.wx === 0 && next.wy === 0) return { ...model, distributed_loads: others };
  return { ...model, distributed_loads: [...others, next] };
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
    return {
      id: num(item.id, idx + 1),
      i: num(item.i),
      j: num(item.j),
      type,
      E: num(item.E, 30e6),
      A: num(item.A, 0.09),
      I: type === 'frame' ? num(item.I, 0.0054) : 0,
      hinge_i: Boolean(item.hinge_i),
      hinge_j: Boolean(item.hinge_j),
    };
  });
  const supports: FSupport[] = Array.isArray(obj.supports)
    ? (obj.supports as Array<Record<string, unknown>>).map((s) => ({
        node: num(s.node),
        ux: Boolean(s.ux),
        uy: Boolean(s.uy),
        rz: Boolean(s.rz),
      }))
    : [];
  const nodalLoads: FNodalLoad[] = Array.isArray(obj.nodal_loads)
    ? (obj.nodal_loads as Array<Record<string, unknown>>).map((l) => ({
        node: num(l.node),
        fx: num(l.fx),
        fy: num(l.fy),
        mz: num(l.mz),
      }))
    : [];
  const distributedLoads: FDistributedLoad[] = Array.isArray(obj.distributed_loads)
    ? (obj.distributed_loads as Array<Record<string, unknown>>).map((d) => ({
        element: num(d.element),
        wx: num(d.wx),
        wy: num(d.wy),
      }))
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
  return {
    model: {
      name: typeof obj.name === 'string' ? obj.name : 'مدل واردشده',
      description: typeof obj.description === 'string' ? obj.description : '',
      nodes,
      elements,
      supports: keptSupports,
      nodal_loads: nodalLoads.filter((l) => nodeIds.has(l.node)),
      distributed_loads: distributedLoads.filter((d) => elementIds.has(d.element)),
    },
  };
}
