import { SingularMatrixError, solveLinear } from './linalg';
import {
  DOF,
  condenseReleases,
  direction,
  fixedEndForces,
  localFrameStiffness,
  localTrussStiffness,
  matvec,
  recoverReleased,
  sampleStations,
  transformation,
  transpose,
  zeros,
  type Matrix,
} from './stiffness';
import type {
  AnalysisResult,
  Equilibrium,
  FElement,
  FModel,
  MemberResult,
  NodeResult,
} from './types';

export class AnalysisError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AnalysisError';
  }
}

interface ElementCache {
  element: FElement;
  length: number;
  c: number;
  s: number;
  T: Matrix;
  kLocal: Matrix;
  fFixed: number[];
  released: number[];
  kRc: Matrix;
  kRr: Matrix;
  fR: number[];
  wlx: number;
  wly: number;
  dofs: number[];
}

const DOF_NAMES = ['ux', 'uy', 'rz'] as const;

/** Return Tᵀ · k · T for a 6x6 element matrix k and rotation T. */
function matmulTt(k: Matrix, t: Matrix): Matrix {
  const out = zeros(DOF, DOF);
  const kt = zeros(DOF, DOF);
  for (let r = 0; r < DOF; r += 1) {
    for (let c = 0; c < DOF; c += 1) {
      let s = 0;
      for (let m = 0; m < DOF; m += 1) s += k[r][m] * t[m][c];
      kt[r][c] = s;
    }
  }
  for (let r = 0; r < DOF; r += 1) {
    for (let c = 0; c < DOF; c += 1) {
      let s = 0;
      for (let m = 0; m < DOF; m += 1) s += t[m][r] * kt[m][c];
      out[r][c] = s;
    }
  }
  return out;
}

function assemble(
  model: FModel,
  nodeIndex: Map<number, number>,
  nodeMap: Map<number, { id: number; x: number; y: number }>,
  ndof: number,
  dloads: Map<number, [number, number]>,
): { K: Matrix; F: number[]; caches: ElementCache[] } {
  const K = zeros(ndof, ndof);
  const F = new Array<number>(ndof).fill(0);
  const caches: ElementCache[] = [];

  for (const load of model.nodal_loads) {
    const k = nodeIndex.get(load.node);
    if (k === undefined) throw new AnalysisError(`بار نقطه‌ای به گرهٔ ناموجود ${load.node} ارجاع می‌دهد.`);
    F[3 * k] += load.fx;
    F[3 * k + 1] += load.fy;
    F[3 * k + 2] += load.mz;
  }

  for (const el of model.elements) {
    const ni = nodeMap.get(el.i);
    const nj = nodeMap.get(el.j);
    if (!ni || !nj) throw new AnalysisError(`عضو ${el.id} به گرهٔ ناموجود ارجاع می‌دهد.`);
    const [L, c, s] = direction(ni.x, ni.y, nj.x, nj.y);
    const T = transformation(c, s);
    const [wx, wy] = dloads.get(el.id) ?? [0, 0];
    const wlx = c * wx + s * wy;
    const wly = -s * wx + c * wy;

    let kLocal: Matrix;
    let fFixed: number[];
    let released: number[] = [];
    let kEff: Matrix;
    let fCond: number[];
    let kRc: Matrix = [];
    let kRr: Matrix = [];
    let fR: number[] = [];

    if (el.type === 'truss') {
      kLocal = localTrussStiffness(el.E, el.A, L);
      fFixed = new Array<number>(DOF).fill(0);
      kEff = kLocal;
      fCond = [...fFixed];
    } else {
      kLocal = localFrameStiffness(el.E, el.A, el.I, L);
      fFixed = fixedEndForces(wlx, wly, L);
      released = [];
      if (el.hinge_i) released.push(2);
      if (el.hinge_j) released.push(5);
      if (released.length > 0) {
        const condensed = condenseReleases(kLocal, fFixed, released);
        kEff = condensed.kCond;
        fCond = condensed.fCond;
        kRc = condensed.kRc;
        kRr = condensed.kRr;
        fR = condensed.fR;
      } else {
        kEff = kLocal;
        fCond = [...fFixed];
      }
    }

    const kGlob = matmulTt(kEff, T);
    const qGlob = matvec(transpose(T), fCond).map((v) => -v);
    const ii = 3 * (nodeIndex.get(el.i) as number);
    const jj = 3 * (nodeIndex.get(el.j) as number);
    const dofs = [ii, ii + 1, ii + 2, jj, jj + 1, jj + 2];
    for (let a = 0; a < DOF; a += 1) {
      const fa = dofs[a];
      F[fa] += qGlob[a];
      for (let b = 0; b < DOF; b += 1) K[fa][dofs[b]] += kGlob[a][b];
    }

    caches.push({
      element: el,
      length: L,
      c,
      s,
      T,
      kLocal,
      fFixed,
      released,
      kRc,
      kRr,
      fR,
      wlx,
      wly,
      dofs,
    });
  }
  return { K, F, caches };
}

function equilibriumCheck(
  model: FModel,
  nodeMap: Map<number, { id: number; x: number; y: number }>,
  nodes: NodeResult[],
  caches: ElementCache[],
): Equilibrium {
  let sumFx = 0;
  let sumFy = 0;
  let sumMz = 0;
  let scale = 1;
  const addForce = (x: number, y: number, fx: number, fy: number, mz: number) => {
    sumFx += fx;
    sumFy += fy;
    sumMz += mz + x * fy - y * fx;
    scale = Math.max(scale, Math.abs(fx), Math.abs(fy), Math.abs(mz));
  };
  for (const load of model.nodal_loads) {
    const node = nodeMap.get(load.node);
    if (node) addForce(node.x, node.y, load.fx, load.fy, load.mz);
  }
  for (const cache of caches) {
    const ni = nodeMap.get(cache.element.i);
    const nj = nodeMap.get(cache.element.j);
    if (!ni || !nj) continue;
    const wx = cache.c * cache.wlx - cache.s * cache.wly;
    const wy = cache.s * cache.wlx + cache.c * cache.wly;
    if (wx !== 0 || wy !== 0) {
      addForce((ni.x + nj.x) / 2, (ni.y + nj.y) / 2, wx * cache.length, wy * cache.length, 0);
    }
  }
  for (const nr of nodes) {
    if (nr.restrained[0] || nr.restrained[1] || nr.restrained[2]) {
      addForce(nr.x, nr.y, nr.rx, nr.ry, nr.rm);
    }
  }
  const residual = Math.max(Math.abs(sumFx), Math.abs(sumFy), Math.abs(sumMz) / scale);
  return {
    sumFx,
    sumFy,
    sumMz,
    residual,
    ok: residual / scale <= 1e-6,
  };
}

/** Validate the model and return a list of human-readable Persian problems (empty when valid). */
export function validateModel(model: FModel): string[] {
  const issues: string[] = [];
  if (model.nodes.length === 0) issues.push('مدل باید دست‌کم یک گره داشته باشد.');
  if (model.elements.length === 0) issues.push('مدل باید دست‌کم یک عضو داشته باشد.');
  const coords = new Map<number, [number, number]>();
  for (const n of model.nodes) {
    if (!Number.isFinite(n.x) || !Number.isFinite(n.y)) issues.push(`گرهٔ ${n.id}: مختصات نامعتبر است.`);
    coords.set(n.id, [n.x, n.y]);
  }
  for (const e of model.elements) {
    if (!coords.has(e.i) || !coords.has(e.j)) {
      issues.push(`عضو ${e.id}: گرهٔ ابتدا یا انتها وجود ندارد.`);
      continue;
    }
    const [xi, yi] = coords.get(e.i) as [number, number];
    const [xj, yj] = coords.get(e.j) as [number, number];
    if (Math.hypot(xj - xi, yj - yi) <= 1e-9) issues.push(`عضو ${e.id}: طول عضو صفر است.`);
    if (!(e.E > 0) || !(e.A > 0)) issues.push(`عضو ${e.id}: مدول الاستیسیته و سطح مقطع باید مثبت باشند.`);
    if (e.type === 'frame' && !(e.I > 0)) issues.push(`عضو ${e.id}: ممان اینرسی باید مثبت باشد.`);
  }
  for (const dl of model.distributed_loads) {
    const el = model.elements.find((e) => e.id === dl.element);
    if (!el) issues.push(`بار گسترده به عضو ناموجود ${dl.element} ارجاع می‌دهد.`);
    else if (el.type === 'truss') issues.push(`عضو ${dl.element}: بار گسترده روی عضو خرپایی مجاز نیست.`);
  }
  return issues;
}

/** Solve an elastic 2D frame/truss model with the direct stiffness method. */
export function analyze(model: FModel, stations = 33): AnalysisResult {
  if (model.nodes.length === 0) throw new AnalysisError('مدل گره ندارد.');
  if (model.elements.length === 0) throw new AnalysisError('مدل عضو ندارد.');

  const nodeIds = model.nodes.map((n) => n.id);
  const nodeIndex = new Map<number, number>();
  const nodeMap = new Map<number, { id: number; x: number; y: number }>();
  model.nodes.forEach((n, idx) => {
    nodeIndex.set(n.id, idx);
    nodeMap.set(n.id, n);
  });
  const ndof = 3 * nodeIds.length;

  const dloads = new Map<number, [number, number]>();
  for (const dl of model.distributed_loads) {
    const prev = dloads.get(dl.element) ?? [0, 0];
    dloads.set(dl.element, [prev[0] + dl.wx, prev[1] + dl.wy]);
  }

  const { K, F, caches } = assemble(model, nodeIndex, nodeMap, ndof, dloads);

  const fixed = new Array<boolean>(ndof).fill(false);
  for (const sup of model.supports) {
    const k = nodeIndex.get(sup.node);
    if (k === undefined) continue;
    fixed[3 * k] = fixed[3 * k] || sup.ux;
    fixed[3 * k + 1] = fixed[3 * k + 1] || sup.uy;
    fixed[3 * k + 2] = fixed[3 * k + 2] || sup.rz;
  }

  let maxDiag = 0;
  for (let i = 0; i < ndof; i += 1) maxDiag = Math.max(maxDiag, Math.abs(K[i][i]));
  if (maxDiag <= 0) throw new AnalysisError('سازه ناپایدار است: ماتریس سختی صفر است.');
  const diagTol = 1e-10 * maxDiag;
  const active: number[] = [];
  for (let i = 0; i < ndof; i += 1) {
    if (!fixed[i] && Math.abs(K[i][i]) > diagTol) active.push(i);
  }

  const ka = active.map((r) => active.map((c) => K[r][c]));
  const fa = active.map((r) => F[r]);
  let da: number[];
  try {
    da = solveLinear(ka, fa);
  } catch (err) {
    if (err instanceof SingularMatrixError) {
      const dof = active[err.pivot];
      const nodeId = nodeIds[Math.floor(dof / 3)];
      const dofName = DOF_NAMES[dof % 3];
      throw new AnalysisError(
        `سازه ناپایدار است: ماتریس سختی تکین است (تکیه‌گاه‌های گرهٔ ${nodeId} در راستای ${dofName} را بررسی کنید).`,
      );
    }
    throw err;
  }

  const d = new Array<number>(ndof).fill(0);
  active.forEach((dof, idx) => {
    d[dof] = da[idx];
  });

  const reactions = new Array<number>(ndof).fill(0);
  for (let r = 0; r < ndof; r += 1) {
    if (!fixed[r]) continue;
    let s = 0;
    for (let c = 0; c < ndof; c += 1) {
      if (K[r][c] !== 0 && d[c] !== 0) s += K[r][c] * d[c];
    }
    reactions[r] = s - F[r];
  }

  const nodes: NodeResult[] = nodeIds.map((nid, k) => {
    const node = nodeMap.get(nid) as { id: number; x: number; y: number };
    const fx = fixed[3 * k];
    const fy = fixed[3 * k + 1];
    const fz = fixed[3 * k + 2];
    return {
      node: nid,
      x: node.x,
      y: node.y,
      ux: d[3 * k],
      uy: d[3 * k + 1],
      rz: d[3 * k + 2],
      rx: fx ? reactions[3 * k] : 0,
      ry: fy ? reactions[3 * k + 1] : 0,
      rm: fz ? reactions[3 * k + 2] : 0,
      restrained: [fx, fy, fz],
    };
  });

  const members: MemberResult[] = caches.map((cache) => {
    const el = cache.element;
    const dEl = cache.dofs.map((dof) => d[dof]);
    const dLocalKept = matvec(cache.T, dEl);
    const dLocal =
      cache.released.length > 0
        ? recoverReleased(cache.kRc, cache.kRr, cache.fR, dLocalKept, cache.released)
        : dLocalKept;
    const kd = matvec(cache.kLocal, dLocal);
    const fLocal = kd.map((v, idx) => v + cache.fFixed[idx]);
    const fGlobal = matvec(transpose(cache.T), fLocal);
    const st = sampleStations(fLocal, cache.wlx, cache.wly, cache.length, stations);
    const first = st[0];
    const last = st[st.length - 1];
    return {
      element: el.id,
      kind: el.type,
      length: cache.length,
      angle: Math.atan2(cache.s, cache.c),
      axialI: first.axial,
      shearI: first.shear,
      momentI: first.moment,
      axialJ: last.axial,
      shearJ: last.shear,
      momentJ: last.moment,
      localDisplacements: dLocal,
      nodeForces: fGlobal,
      stations: st,
    };
  });

  const equilibrium = equilibriumCheck(model, nodeMap, nodes, caches);

  let maxDisplacement = 0;
  let maxRotation = 0;
  for (const nr of nodes) {
    maxDisplacement = Math.max(maxDisplacement, Math.hypot(nr.ux, nr.uy));
    maxRotation = Math.max(maxRotation, Math.abs(nr.rz));
  }
  let maxMoment = 0;
  let maxShear = 0;
  let maxAxial = 0;
  for (const m of members) {
    for (const s of m.stations) {
      maxMoment = Math.max(maxMoment, Math.abs(s.moment));
      maxShear = Math.max(maxShear, Math.abs(s.shear));
      maxAxial = Math.max(maxAxial, Math.abs(s.axial));
    }
  }

  return {
    nodes,
    members,
    equilibrium,
    maxDisplacement,
    maxRotation,
    maxMoment,
    maxShear,
    maxAxial,
  };
}
