import { SingularMatrixError, factorize, solveFactored, type Factorized } from './linalg';
import { CM2_TO_M2, CM4_TO_M4, GPA_TO_KN_M2, limitText, within } from './limits';
import { PROFILE_BY_NAME } from './presets';
import {
  DOF,
  EMPTY_LOADS,
  condenseReleases,
  direction,
  fixedEndForcesFromLoads,
  internalForcesFromLoads,
  localFrameStiffness,
  localTrussStiffness,
  matvec,
  particularDisplacements,
  recoverReleased,
  sampleAt,
  shapeFunctions,
  stationGrid,
  transformation,
  transpose,
  zeroShearPoints,
  zeros,
  type LocalLoads,
  type Matrix,
  type PointForce,
  type RawStation,
  type Trapezoid,
} from './stiffness';
import type {
  AnalysisResult,
  CaseResult,
  Envelope,
  EnvelopeMember,
  EnvelopeNode,
  EnvelopeReaction,
  EnvelopeStation,
  Equilibrium,
  Extreme,
  FCombination,
  FDistributedLoad,
  FElement,
  FLoadCase,
  FModel,
  FNode,
  FSupport,
  FullAnalysis,
  MatrixStats,
  MemberResult,
  NodeResult,
  Range,
  Station,
  Summary,
  Trace,
  TraceMember,
} from './types';

export class AnalysisError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AnalysisError';
  }
}

export const DEFAULT_LOAD_CASE = 'D';

export function loadCaseOf(load: { load_case?: string }): string {
  return load.load_case && load.load_case.trim() !== '' ? load.load_case : DEFAULT_LOAD_CASE;
}

export function effectiveLoadCases(model: FModel): FLoadCase[] {
  if (model.load_cases && model.load_cases.length > 0) return model.load_cases;
  const names: string[] = [];
  const add = (name: string) => {
    if (!names.includes(name)) names.push(name);
  };
  for (const l of model.nodal_loads) add(loadCaseOf(l));
  for (const l of model.distributed_loads) add(loadCaseOf(l));
  for (const l of model.point_loads ?? []) add(loadCaseOf(l));
  if (names.length === 0) names.push(DEFAULT_LOAD_CASE);
  return names.map((name) => ({ name }));
}

export function distEnd(dl: FDistributedLoad): [number, number] {
  return [dl.wx2 ?? dl.wx, dl.wy2 ?? dl.wy];
}

export function formatFactor(value: number): string {
  let text = value.toFixed(3).replace(/0+$/, '');
  if (text.endsWith('.')) text += '0';
  return text;
}

export function combinationName(factors: Array<[string, number]>): string {
  const parts: string[] = [];
  for (const [name, value] of factors) {
    if (value === 0) continue;
    const magnitude = formatFactor(Math.abs(value));
    const sign = value < 0 ? '-' : parts.length > 0 ? '+' : '';
    parts.push(`${sign}${magnitude}${name}`);
  }
  return parts.join('') || '0';
}

// Expanded D/L/W/E templates based on Mabhas 9 (5th ed., table 9-7-1).
// Table 9-7-1 has seven equations including Lr/S/R terms; those load cases are
// not supported here, so the terms are omitted and reversible W/E directions
// are listed separately. See docs/load-combinations.md.
export const DEFAULT_COMBINATION_TEMPLATES: Array<{ name: string; factors: Array<[string, number]> }> = [
  { name: '1.4D', factors: [['D', 1.4]] },
  { name: '1.2D+1.6L', factors: [['D', 1.2], ['L', 1.6]] },
  { name: '1.2D+1.0L+1.6W', factors: [['D', 1.2], ['L', 1.0], ['W', 1.6]] },
  { name: '1.2D+1.0L-1.6W', factors: [['D', 1.2], ['L', 1.0], ['W', -1.6]] },
  { name: '1.2D+1.0L+1.0E', factors: [['D', 1.2], ['L', 1.0], ['E', 1.0]] },
  { name: '1.2D+1.0L-1.0E', factors: [['D', 1.2], ['L', 1.0], ['E', -1.0]] },
  { name: '0.9D+1.6W', factors: [['D', 0.9], ['W', 1.6]] },
  { name: '0.9D-1.6W', factors: [['D', 0.9], ['W', -1.6]] },
  { name: '0.9D+1.0E', factors: [['D', 0.9], ['E', 1.0]] },
  { name: '0.9D-1.0E', factors: [['D', 0.9], ['E', -1.0]] },
];

export function defaultCombinationsFor(caseNames: string[]): FCombination[] {
  const available = new Set(caseNames);
  const out: FCombination[] = [];
  for (const tpl of DEFAULT_COMBINATION_TEMPLATES) {
    if (tpl.factors.every(([name]) => available.has(name))) {
      out.push({ name: tpl.name, factors: Object.fromEntries(tpl.factors) });
    }
  }
  if (out.length === 0 && caseNames.length > 0) {
    const first = caseNames[0];
    const factors: Array<[string, number]> = [[first, 1.4]];
    out.push({ name: combinationName(factors), factors: { [first]: 1.4 } });
  }
  return out;
}

interface ElementGeom {
  element: FElement;
  length: number;
  c: number;
  s: number;
  T: Matrix;
  kLocal: Matrix;
  released: number[];
  kRc: Matrix;
  kRr: Matrix;
  kEff: Matrix;
  kGlob: Matrix;
  dofs: number[];
  nodeI: FNode;
  nodeJ: FNode;
}

interface Prepared {
  model: FModel;
  nodeIds: number[];
  nodeIndex: Map<number, number>;
  nodeMap: Map<number, FNode>;
  ndof: number;
  geoms: ElementGeom[];
  geomsById: Map<number, ElementGeom>;
  K: Matrix;
  fixed: boolean[];
  prescribed: number[];
  active: number[];
  inactive: number[];
  factor: Factorized;
  supportRotations: Map<number, Matrix>;
  supportByNode: Map<number, FSupport>;
  caseNames: string[];
  caseLoads: Map<string, Map<number, LocalLoads>>;
  stationXs: Map<number, number[]>;
}

const DOF_NAMES = ['ux', 'uy', 'rz'] as const;

/** Return Tᵀ · k · T for a 6x6 element matrix k and rotation T. */
function matmulTt(k: Matrix, t: Matrix): Matrix {
  const out = zeros(DOF, DOF);
  const kt = zeros(DOF, DOF);
  for (let r = 0; r < DOF; r += 1) {
    for (let c = 0; c < DOF; c += 1) {
      let s = 0;
      for (let m = 0; m < DOF; m += 1) if (k[r][m] !== 0) s += k[r][m] * t[m][c];
      kt[r][c] = s;
    }
  }
  for (let r = 0; r < DOF; r += 1) {
    for (let c = 0; c < DOF; c += 1) {
      let s = 0;
      for (let m = 0; m < DOF; m += 1) if (t[m][r] !== 0) s += t[m][r] * kt[m][c];
      out[r][c] = s;
    }
  }
  return out;
}

function rotation(angleDeg: number): Matrix {
  const rad = (angleDeg * Math.PI) / 180;
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  return [
    [c, s, 0],
    [-s, c, 0],
    [0, 0, 1],
  ];
}

function rotateStiffness(K: Matrix, k: number, R: Matrix): void {
  const ndof = K.length;
  const base = 3 * k;
  const rows = [K[base].slice(), K[base + 1].slice(), K[base + 2].slice()];
  for (let i = 0; i < 3; i += 1) {
    const ri = R[i];
    const out = K[base + i];
    for (let c = 0; c < ndof; c += 1) {
      out[c] = ri[0] * rows[0][c] + ri[1] * rows[1][c] + ri[2] * rows[2][c];
    }
  }
  for (let r = 0; r < ndof; r += 1) {
    const row = K[r];
    const old0 = row[base];
    const old1 = row[base + 1];
    const old2 = row[base + 2];
    for (let j = 0; j < 3; j += 1) {
      const rj = R[j];
      row[base + j] = old0 * rj[0] + old1 * rj[1] + old2 * rj[2];
    }
  }
}

function transformVector(vec: number[], rotations: Map<number, Matrix>): number[] {
  const out = vec.slice();
  for (const [k, R] of rotations) {
    const base = 3 * k;
    const v0 = vec[base];
    const v1 = vec[base + 1];
    const v2 = vec[base + 2];
    for (let i = 0; i < 3; i += 1) out[base + i] = R[i][0] * v0 + R[i][1] * v1 + R[i][2] * v2;
  }
  return out;
}

function untransformVector(vec: number[], rotations: Map<number, Matrix>): number[] {
  const out = vec.slice();
  for (const [k, R] of rotations) {
    const base = 3 * k;
    const v0 = vec[base];
    const v1 = vec[base + 1];
    const v2 = vec[base + 2];
    for (let i = 0; i < 3; i += 1) out[base + i] = R[0][i] * v0 + R[1][i] * v1 + R[2][i] * v2;
  }
  return out;
}

function resolveLocalLoads(
  model: FModel,
  geomsById: Map<number, ElementGeom>,
  caseName: string,
): Map<number, LocalLoads> {
  const dist = new Map<number, Trapezoid[]>();
  const pts = new Map<number, PointForce[]>();
  for (const dl of model.distributed_loads) {
    if (loadCaseOf(dl) !== caseName) continue;
    const geom = geomsById.get(dl.element);
    if (!geom) throw new AnalysisError(`بار گسترده به عضو ناموجود ${dl.element} ارجاع می‌دهد.`);
    if (geom.element.type === 'truss') {
      throw new AnalysisError(`عضو ${dl.element}: بار گسترده روی عضو خرپایی مجاز نیست.`);
    }
    const { length: L, c, s } = geom;
    const a = dl.a ?? 0;
    const b = dl.b ?? L;
    const [wx2, wy2] = distEnd(dl);
    let lx1: number;
    let ly1: number;
    let lx2: number;
    let ly2: number;
    if ((dl.axes ?? 'global') === 'local') {
      lx1 = dl.wx;
      ly1 = dl.wy;
      lx2 = wx2;
      ly2 = wy2;
    } else {
      lx1 = c * dl.wx + s * dl.wy;
      ly1 = -s * dl.wx + c * dl.wy;
      lx2 = c * wx2 + s * wy2;
      ly2 = -s * wx2 + c * wy2;
    }
    const list = dist.get(dl.element) ?? [];
    list.push({ a, b, wx1: lx1, wx2: lx2, wy1: ly1, wy2: ly2 });
    dist.set(dl.element, list);
  }
  for (const pl of model.point_loads ?? []) {
    if (loadCaseOf(pl) !== caseName) continue;
    const geom = geomsById.get(pl.element);
    if (!geom) throw new AnalysisError(`بار متمرکز به عضو ناموجود ${pl.element} ارجاع می‌دهد.`);
    if (geom.element.type === 'truss') {
      throw new AnalysisError(`عضو ${pl.element}: بار متمرکز روی عضو خرپایی مجاز نیست.`);
    }
    let px: number;
    let py: number;
    if ((pl.axes ?? 'global') === 'local') {
      px = pl.fx;
      py = pl.fy;
    } else {
      px = geom.c * pl.fx + geom.s * pl.fy;
      py = -geom.s * pl.fx + geom.c * pl.fy;
    }
    const list = pts.get(pl.element) ?? [];
    list.push({ a: pl.a, px, py });
    pts.set(pl.element, list);
  }
  const out = new Map<number, LocalLoads>();
  const ids = new Set<number>([...dist.keys(), ...pts.keys()]);
  for (const eid of ids) {
    out.set(eid, { distributed: dist.get(eid) ?? [], points: pts.get(eid) ?? [] });
  }
  return out;
}

function prepare(model: FModel, stations: number): Prepared {
  if (model.nodes.length === 0) throw new AnalysisError('مدل گره ندارد.');
  if (model.elements.length === 0) throw new AnalysisError('مدل عضو ندارد.');

  const nodeIds = model.nodes.map((n) => n.id);
  const nodeIndex = new Map<number, number>();
  const nodeMap = new Map<number, FNode>();
  model.nodes.forEach((n, idx) => {
    nodeIndex.set(n.id, idx);
    nodeMap.set(n.id, n);
  });
  const ndof = 3 * nodeIds.length;
  const geoms: ElementGeom[] = [];
  const K = zeros(ndof, ndof);

  for (const el of model.elements) {
    const ni = nodeMap.get(el.i);
    const nj = nodeMap.get(el.j);
    if (!ni || !nj) throw new AnalysisError(`عضو ${el.id} به گرهٔ ناموجود ارجاع می‌دهد.`);
    const [L, c, s] = direction(ni.x, ni.y, nj.x, nj.y);
    const T = transformation(c, s);
    let kLocal: Matrix;
    let released: number[] = [];
    let kEff: Matrix;
    let kRc: Matrix = [];
    let kRr: Matrix = [];
    if (el.type === 'truss') {
      kLocal = localTrussStiffness(el.E, el.A, L);
      kEff = kLocal;
    } else {
      kLocal = localFrameStiffness(el.E, el.A, el.I, L);
      released = [];
      if (el.hinge_i) released.push(2);
      if (el.hinge_j) released.push(5);
      if (released.length > 0) {
        const condensed = condenseReleases(kLocal, new Array<number>(DOF).fill(0), released);
        kEff = condensed.kCond;
        kRc = condensed.kRc;
        kRr = condensed.kRr;
      } else {
        kEff = kLocal;
      }
    }
    const kGlob = matmulTt(kEff, T);
    const ii = 3 * (nodeIndex.get(el.i) as number);
    const jj = 3 * (nodeIndex.get(el.j) as number);
    const dofs = [ii, ii + 1, ii + 2, jj, jj + 1, jj + 2];
    for (let a = 0; a < DOF; a += 1) {
      const fa = dofs[a];
      for (let b = 0; b < DOF; b += 1) K[fa][dofs[b]] += kGlob[a][b];
    }
    geoms.push({
      element: el,
      length: L,
      c,
      s,
      T,
      kLocal,
      released,
      kRc,
      kRr,
      kEff,
      kGlob,
      dofs,
      nodeI: ni,
      nodeJ: nj,
    });
  }
  const geomsById = new Map<number, ElementGeom>();
  for (const g of geoms) geomsById.set(g.element.id, g);

  const supportByNode = new Map<number, FSupport>();
  for (const sup of model.supports) supportByNode.set(sup.node, sup);
  const supportRotations = new Map<number, Matrix>();
  const fixed = new Array<boolean>(ndof).fill(false);
  const prescribed = new Array<number>(ndof).fill(0);
  for (const sup of model.supports) {
    const k = nodeIndex.get(sup.node);
    if (k === undefined) continue;
    const angle = (((sup.angle ?? 0) % 360) + 360) % 360;
    const R = Math.abs(angle) > 1e-12 ? rotation(angle) : null;
    if (R) {
      supportRotations.set(k, R);
      rotateStiffness(K, k, R);
    }
    fixed[3 * k] = fixed[3 * k] || sup.ux;
    fixed[3 * k + 1] = fixed[3 * k + 1] || sup.uy;
    fixed[3 * k + 2] = fixed[3 * k + 2] || sup.rz;
    const sg = [sup.settle_ux ?? 0, sup.settle_uy ?? 0, sup.settle_rz ?? 0];
    const sl = R
      ? [0, 1, 2].map((i) => R[i][0] * sg[0] + R[i][1] * sg[1] + R[i][2] * sg[2])
      : sg;
    for (let i = 0; i < 3; i += 1) {
      if (fixed[3 * k + i]) prescribed[3 * k + i] = sl[i];
    }
  }

  let maxDiag = 0;
  for (let i = 0; i < ndof; i += 1) maxDiag = Math.max(maxDiag, Math.abs(K[i][i]));
  if (maxDiag <= 0) throw new AnalysisError('سازه ناپایدار است: ماتریس سختی صفر است.');
  const diagTol = 1e-10 * maxDiag;
  const inactive: number[] = [];
  const active: number[] = [];
  for (let i = 0; i < ndof; i += 1) {
    if (!fixed[i] && Math.abs(K[i][i]) <= diagTol) inactive.push(i);
    else if (!fixed[i]) active.push(i);
  }
  const activeIndex = new Map<number, number>();
  active.forEach((dof, idx) => activeIndex.set(dof, idx));
  let bw = 0;
  for (const g of geoms) {
    const idxs = g.dofs.filter((d) => activeIndex.has(d)).map((d) => activeIndex.get(d) as number);
    if (idxs.length > 0) bw = Math.max(bw, Math.max(...idxs) - Math.min(...idxs));
  }
  const ka = active.map((r) => active.map((c) => K[r][c]));
  let factor: Factorized;
  try {
    factor = factorize(ka, 1e-12, bw);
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

  const caseNames = effectiveLoadCases(model).map((lc) => lc.name);
  const caseLoads = new Map<string, Map<number, LocalLoads>>();
  for (const name of caseNames) caseLoads.set(name, resolveLocalLoads(model, geomsById, name));
  const stationXs = new Map<number, number[]>();
  for (const g of geoms) {
    const loadsList = caseNames.map((name) => caseLoads.get(name)?.get(g.element.id) ?? EMPTY_LOADS);
    stationXs.set(g.element.id, stationGrid(g.length, stations, loadsList));
  }

  return {
    model,
    nodeIds,
    nodeIndex,
    nodeMap,
    ndof,
    geoms,
    geomsById,
    K,
    fixed,
    prescribed,
    active,
    inactive,
    factor,
    supportRotations,
    supportByNode,
    caseNames,
    caseLoads,
    stationXs,
  };
}

function assembleF(prep: Prepared, caseName: string): number[] {
  const F = new Array<number>(prep.ndof).fill(0);
  for (const load of prep.model.nodal_loads) {
    if (loadCaseOf(load) !== caseName) continue;
    const k = prep.nodeIndex.get(load.node);
    if (k === undefined) throw new AnalysisError(`بار نقطه‌ای به گرهٔ ناموجود ${load.node} ارجاع می‌دهد.`);
    F[3 * k] += load.fx;
    F[3 * k + 1] += load.fy;
    F[3 * k + 2] += load.mz;
  }
  const loadsByEl = prep.caseLoads.get(caseName);
  for (const g of prep.geoms) {
    const loads = loadsByEl?.get(g.element.id) ?? EMPTY_LOADS;
    if (loads.distributed.length === 0 && loads.points.length === 0) continue;
    const fFixed = fixedEndForcesFromLoads(loads, g.length);
    let fCond: number[];
    if (g.released.length > 0) {
      fCond = condenseReleases(g.kLocal, fFixed, g.released).fCond;
    } else {
      fCond = fFixed;
    }
    const qGlob = matvec(transpose(g.T), fCond).map((v) => -v);
    for (let a = 0; a < DOF; a += 1) F[g.dofs[a]] += qGlob[a];
  }
  return F;
}

function reducedRhs(prep: Prepared, F: number[]): number[] {
  const prescribedDofs: number[] = [];
  for (let i = 0; i < prep.ndof; i += 1) {
    if (prep.fixed[i] && prep.prescribed[i] !== 0) prescribedDofs.push(i);
  }
  return prep.active.map((r) => {
    let s = F[r];
    const row = prep.K[r];
    for (const c of prescribedDofs) s -= row[c] * prep.prescribed[c];
    return s;
  });
}

function reactions(prep: Prepared, dS: number[], F: number[]): number[] {
  const internalS = new Array<number>(prep.ndof).fill(0);
  for (let r = 0; r < prep.ndof; r += 1) {
    if (!prep.fixed[r]) continue;
    const row = prep.K[r];
    let s = 0;
    for (let c = 0; c < prep.ndof; c += 1) {
      if (row[c] !== 0 && dS[c] !== 0) s += row[c] * dS[c];
    }
    internalS[r] = s - F[r];
  }
  return untransformVector(internalS, prep.supportRotations);
}

function nodeResults(prep: Prepared, dG: number[], rG: number[]): NodeResult[] {
  return prep.nodeIds.map((nid, k) => {
    const node = prep.nodeMap.get(nid) as FNode;
    const sup = prep.supportByNode.get(nid);
    const restrained: [boolean, boolean, boolean] = sup ? [sup.ux, sup.uy, sup.rz] : [false, false, false];
    const angle = sup ? ((((sup.angle ?? 0) % 360) + 360) % 360) : 0;
    return {
      node: nid,
      x: node.x,
      y: node.y,
      ux: dG[3 * k],
      uy: dG[3 * k + 1],
      rz: dG[3 * k + 2],
      rx: rG[3 * k],
      ry: rG[3 * k + 1],
      rm: rG[3 * k + 2],
      restrained,
      supportAngle: angle,
    };
  });
}

function memberResults(prep: Prepared, dG: number[], loadsByEl: Map<number, LocalLoads>): MemberResult[] {
  return prep.geoms.map((g) => {
    const el = g.element;
    const dEl = g.dofs.map((dof) => dG[dof]);
    const dLocalKept = matvec(g.T, dEl);
    const loads = loadsByEl.get(el.id) ?? EMPTY_LOADS;
    const fFixed = fixedEndForcesFromLoads(loads, g.length);
    let dLocal: number[];
    if (g.released.length > 0) {
      const fR = condenseReleases(g.kLocal, fFixed, g.released).fR;
      dLocal = recoverReleased(g.kRc, g.kRr, fR, dLocalKept, g.released);
    } else {
      dLocal = dLocalKept;
    }
    const kd = matvec(g.kLocal, dLocal);
    const fLocal = kd.map((v, idx) => v + fFixed[idx]);
    const fGlobal = matvec(transpose(g.T), fLocal);
    const xs = prep.stationXs.get(el.id) as number[];
    const st: Station[] = sampleAt(fLocal, loads, xs);
    const first = st[0];
    const last = st[st.length - 1];
    return {
      element: el.id,
      kind: el.type,
      length: g.length,
      angle: Math.atan2(g.s, g.c),
      axialI: first.axial,
      shearI: first.shear,
      momentI: first.moment,
      axialJ: last.axial,
      shearJ: last.shear,
      momentJ: last.moment,
      localDisplacements: dLocal,
      nodeForces: fGlobal,
      stations: st,
      loads,
    };
  });
}

function equilibriumCheck(
  model: FModel,
  geomsById: Map<number, ElementGeom>,
  nodeMap: Map<number, FNode>,
  nodes: NodeResult[],
  factorMap: Map<string, number>,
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
    const alpha = factorMap.get(loadCaseOf(load)) ?? 0;
    if (alpha === 0) continue;
    const node = nodeMap.get(load.node);
    if (node) addForce(node.x, node.y, alpha * load.fx, alpha * load.fy, alpha * load.mz);
  }
  for (const dl of model.distributed_loads) {
    const alpha = factorMap.get(loadCaseOf(dl)) ?? 0;
    if (alpha === 0) continue;
    const g = geomsById.get(dl.element);
    if (!g) continue;
    const { length: L, c, s } = g;
    const a = dl.a ?? 0;
    const b = dl.b ?? L;
    const h = b - a;
    if (h <= 0) continue;
    const [wx2, wy2] = distEnd(dl);
    let gx1: number;
    let gy1: number;
    let gx2: number;
    let gy2: number;
    if ((dl.axes ?? 'global') === 'local') {
      gx1 = c * dl.wx - s * dl.wy;
      gy1 = s * dl.wx + c * dl.wy;
      gx2 = c * wx2 - s * wy2;
      gy2 = s * wx2 + c * wy2;
    } else {
      gx1 = dl.wx;
      gy1 = dl.wy;
      gx2 = wx2;
      gy2 = wy2;
    }
    const i0x = (alpha * h * (gx1 + gx2)) / 2;
    const i1x = (alpha * h * h * (gx1 + 2 * gx2)) / 6;
    const i0y = (alpha * h * (gy1 + gy2)) / 2;
    const i1y = (alpha * h * h * (gy1 + 2 * gy2)) / 6;
    const xi = g.nodeI.x;
    const yi = g.nodeI.y;
    const mx = xi * i0y + c * (a * i0y + i1y);
    const my = yi * i0x + s * (a * i0x + i1x);
    addForce(0, 0, i0x, i0y, mx - my);
  }
  for (const pl of model.point_loads ?? []) {
    const alpha = factorMap.get(loadCaseOf(pl)) ?? 0;
    if (alpha === 0) continue;
    const g = geomsById.get(pl.element);
    if (!g) continue;
    let gx: number;
    let gy: number;
    if ((pl.axes ?? 'global') === 'local') {
      gx = g.c * pl.fx - g.s * pl.fy;
      gy = g.s * pl.fx + g.c * pl.fy;
    } else {
      gx = pl.fx;
      gy = pl.fy;
    }
    addForce(g.nodeI.x + g.c * pl.a, g.nodeI.y + g.s * pl.a, alpha * gx, alpha * gy, 0);
  }
  for (const nr of nodes) {
    if (nr.restrained[0] || nr.restrained[1] || nr.restrained[2]) {
      addForce(nr.x, nr.y, nr.rx, nr.ry, nr.rm);
    }
  }
  const residual = Math.max(Math.abs(sumFx), Math.abs(sumFy), Math.abs(sumMz) / Math.max(scale, 1));
  return {
    sumFx,
    sumFy,
    sumMz,
    residual,
    ok: residual / scale <= 1e-6,
    scale,
  };
}

function forceRange(members: MemberResult[], attr: 'moment' | 'shear' | 'axial', caseName: string): Range {
  let bestMax: Extreme | null = null;
  let bestMin: Extreme | null = null;
  for (const m of members) {
    for (const s of m.stations) {
      const v = s[attr];
      if (bestMax === null || v > bestMax.value) {
        bestMax = { value: v, element: m.element, x: s.x, node: null, case: caseName };
      }
      if (bestMin === null || v < bestMin.value) {
        bestMin = { value: v, element: m.element, x: s.x, node: null, case: caseName };
      }
    }
  }
  const zero: Extreme = { value: 0, element: null, x: null, node: null, case: caseName };
  return { max: bestMax ?? zero, min: bestMin ?? zero };
}

function nodeRange(
  nodes: NodeResult[],
  attr: 'ux' | 'uy' | 'rz' | 'rx' | 'ry' | 'rm',
  caseName: string,
  onlyRestrained = false,
): Range {
  let bestMax: Extreme | null = null;
  let bestMin: Extreme | null = null;
  for (const n of nodes) {
    if (onlyRestrained && !(n.restrained[0] || n.restrained[1] || n.restrained[2])) continue;
    const v = n[attr];
    if (bestMax === null || v > bestMax.value) {
      bestMax = { value: v, element: null, x: null, node: n.node, case: caseName };
    }
    if (bestMin === null || v < bestMin.value) {
      bestMin = { value: v, element: null, x: null, node: n.node, case: caseName };
    }
  }
  const zero: Extreme = { value: 0, element: null, x: null, node: null, case: caseName };
  return { max: bestMax ?? zero, min: bestMin ?? zero };
}

export function memberDisplacementAt(member: MemberResult, el: FElement, x: number): number {
  const L = member.length;
  const xi = x / L;
  const [uI, vI, tI, uJ, vJ, tJ] = member.localDisplacements;
  let u: number;
  let v: number;
  if (member.kind === 'truss') {
    u = (1 - xi) * uI + xi * uJ;
    v = (1 - xi) * vI + xi * vJ;
  } else {
    const [n1, n2, n3, n4, n5, n6] = shapeFunctions(xi);
    u = n1 * uI + n4 * uJ;
    v = n2 * vI + n3 * L * tI + n5 * vJ + n6 * L * tJ;
    const [uP, vP] = particularDisplacements(member.loads, L, el.E, el.A, el.I, x);
    u += uP;
    v += vP;
  }
  const c = Math.cos(member.angle);
  const s = Math.sin(member.angle);
  return Math.hypot(c * u - s * v, s * u + c * v);
}

function maxMemberDisplacement(members: MemberResult[], model: FModel, caseName: string): Extreme {
  const elements = new Map(model.elements.map((e) => [e.id, e]));
  let best: { value: number; member: MemberResult; x: number } | null = null;
  for (const member of members) {
    const el = elements.get(member.element);
    if (!el) continue;
    const L = member.length;
    const xs = member.stations.map((s) => s.x);
    const n = 17;
    for (let i = 0; i < n; i += 1) xs.push((L * i) / (n - 1));
    const uniq = [...new Set(xs)].sort((a, b) => a - b);
    const vals = uniq.map((x) => memberDisplacementAt(member, el, x));
    let idx = 0;
    for (let i = 1; i < vals.length; i += 1) if (vals[i] > vals[idx]) idx = i;
    let xBest = uniq[idx];
    let vBest = vals[idx];
    const lo = idx > 0 ? uniq[idx - 1] : uniq[idx];
    const hi = idx + 1 < uniq.length ? uniq[idx + 1] : uniq[idx];
    if (hi > lo) {
      const gr = (Math.sqrt(5) - 1) / 2;
      let a = lo;
      let b = hi;
      let c = b - gr * (b - a);
      let d = a + gr * (b - a);
      let fc = memberDisplacementAt(member, el, c);
      let fd = memberDisplacementAt(member, el, d);
      for (let it = 0; it < 28; it += 1) {
        if (fc > fd) {
          b = d;
          d = c;
          fd = fc;
          c = b - gr * (b - a);
          fc = memberDisplacementAt(member, el, c);
        } else {
          a = c;
          c = d;
          fc = fd;
          d = a + gr * (b - a);
          fd = memberDisplacementAt(member, el, d);
        }
      }
      const xRef = 0.5 * (a + b);
      const vRef = memberDisplacementAt(member, el, xRef);
      if (vRef > vBest) {
        xBest = xRef;
        vBest = vRef;
      }
    }
    if (best === null || vBest > best.value) best = { value: vBest, member, x: xBest };
  }
  if (best === null) return { value: 0, element: null, x: null, node: null, case: caseName };
  const el = elements.get(best.member.element) as FElement;
  const tol = 1e-9 * Math.max(best.member.length, 1);
  let node: number | null = null;
  if (best.x <= tol) node = el.i;
  else if (best.member.length - best.x <= tol) node = el.j;
  return { value: best.value, element: best.member.element, x: best.x, node, case: caseName };
}

function buildSummary(caseName: string, nodes: NodeResult[], members: MemberResult[], model: FModel): Summary {
  let disp = maxMemberDisplacement(members, model, caseName);
  if (disp.value <= 0) {
    for (const n of nodes) {
      const mag = Math.hypot(n.ux, n.uy);
      if (mag > disp.value) {
        disp = { value: mag, element: null, x: null, node: n.node, case: caseName };
      }
    }
  }
  return {
    moment: forceRange(members, 'moment', caseName),
    shear: forceRange(members, 'shear', caseName),
    axial: forceRange(members, 'axial', caseName),
    ux: nodeRange(nodes, 'ux', caseName),
    uy: nodeRange(nodes, 'uy', caseName),
    rz: nodeRange(nodes, 'rz', caseName),
    displacement: disp,
    rx: nodeRange(nodes, 'rx', caseName, true),
    ry: nodeRange(nodes, 'ry', caseName, true),
    rm: nodeRange(nodes, 'rm', caseName, true),
  };
}

function maxAbsStations(members: MemberResult[], attr: 'moment' | 'shear' | 'axial'): number {
  let out = 0;
  for (const m of members) for (const s of m.stations) out = Math.max(out, Math.abs(s[attr]));
  return out;
}

function solveCase(prep: Prepared, caseName: string): AnalysisResult {
  const FGlobal = assembleF(prep, caseName);
  const F = transformVector(FGlobal, prep.supportRotations);
  const fa = reducedRhs(prep, F);
  const da = solveFactored(prep.factor, fa);
  const dS = new Array<number>(prep.ndof).fill(0);
  for (let i = 0; i < prep.ndof; i += 1) if (prep.fixed[i]) dS[i] = prep.prescribed[i];
  prep.active.forEach((dof, idx) => {
    dS[dof] = da[idx];
  });
  const dG = untransformVector(dS, prep.supportRotations);
  const rG = reactions(prep, dS, F);
  const nodes = nodeResults(prep, dG, rG);
  const members = memberResults(prep, dG, prep.caseLoads.get(caseName) ?? new Map());
  const equilibrium = equilibriumCheck(
    prep.model,
    prep.geomsById,
    prep.nodeMap,
    nodes,
    new Map([[caseName, 1]]),
  );
  let maxRotation = 0;
  for (const nr of nodes) {
    maxRotation = Math.max(maxRotation, Math.abs(nr.rz));
  }
  const summary = buildSummary(caseName, nodes, members, prep.model);
  const inactiveDofs = prep.inactive.map((i) => `node ${prep.nodeIds[Math.floor(i / 3)]}:${DOF_NAMES[i % 3]}`);
  return {
    loadCase: caseName,
    kind: 'case',
    factors: [[caseName, 1]],
    nodes,
    members,
    equilibrium,
    maxDisplacement: summary.displacement.value,
    maxRotation,
    maxMoment: maxAbsStations(members, 'moment'),
    maxShear: maxAbsStations(members, 'shear'),
    maxAxial: maxAbsStations(members, 'axial'),
    inactiveDofs,
    summary,
  };
}

function refineGrid(prep: Prepared, results: AnalysisResult[]): Map<number, number[]> {
  const grid = new Map<number, number[]>();
  for (const g of prep.geoms) {
    const eid = g.element.id;
    const base = prep.stationXs.get(eid) ?? [];
    const extra: number[] = [];
    for (const res of results) {
      const member = res.members.find((m) => m.element === eid);
      if (!member) continue;
      const loads = member.loads;
      if (loads.distributed.length === 0 && loads.points.length === 0) continue;
      const fLocal = [-member.axialI, member.shearI, -member.momentI, 0, 0, 0];
      extra.push(...zeroShearPoints(fLocal, loads, g.length));
    }
    if (extra.length === 0) {
      grid.set(eid, base);
      continue;
    }
    const xs = [...base, ...extra].sort((a, b) => a - b);
    const tol = 1e-9 * Math.max(g.length, 1);
    const uniq: number[] = [];
    for (const x of xs) {
      if (uniq.length === 0 || x - uniq[uniq.length - 1] > tol) uniq.push(x);
    }
    grid.set(eid, uniq);
  }
  return grid;
}

function refineResult(prep: Prepared, result: AnalysisResult, grid: Map<number, number[]>): AnalysisResult {
  const members = result.members.map((m) => {
    const xs = grid.get(m.element);
    if (!xs) return m;
    const loads = m.loads;
    const fLocal = [-m.axialI, m.shearI, -m.momentI, 0, 0, 0];
    const st: Station[] = sampleAt(fLocal, loads, xs);
    const first = st[0];
    const last = st[st.length - 1];
    return {
      ...m,
      axialI: first.axial,
      shearI: first.shear,
      momentI: first.moment,
      axialJ: last.axial,
      shearJ: last.shear,
      momentJ: last.moment,
      stations: st,
    };
  });
  const summary = buildSummary(result.loadCase, result.nodes, members, prep.model);
  return {
    ...result,
    members,
    maxDisplacement: summary.displacement.value,
    maxMoment: maxAbsStations(members, 'moment'),
    maxShear: maxAbsStations(members, 'shear'),
    maxAxial: maxAbsStations(members, 'axial'),
    summary,
  };
}

function combineResults(
  model: FModel,
  caseResults: Map<string, AnalysisResult>,
  combo: FCombination,
): AnalysisResult {
  const factors: Array<[string, number]> = Object.entries(combo.factors);
  if (factors.length === 0) throw new AnalysisError(`ترکیب «${combo.name}» ضریبی ندارد.`);
  for (const [name] of factors) {
    if (!caseResults.has(name)) {
      throw new AnalysisError(`ترکیب «${combo.name}» به حالت بار ناموجود «${name}» ارجاع می‌دهد.`);
    }
  }
  const first = caseResults.get(factors[0][0]) as AnalysisResult;
  const nodes: NodeResult[] = first.nodes.map((base, idx) => {
    let ux = 0;
    let uy = 0;
    let rz = 0;
    let rx = 0;
    let ry = 0;
    let rm = 0;
    for (const [name, alpha] of factors) {
      const nr = (caseResults.get(name) as AnalysisResult).nodes[idx];
      ux += alpha * nr.ux;
      uy += alpha * nr.uy;
      rz += alpha * nr.rz;
      rx += alpha * nr.rx;
      ry += alpha * nr.ry;
      rm += alpha * nr.rm;
    }
    return { ...base, ux, uy, rz, rx, ry, rm };
  });
  const members: MemberResult[] = first.members.map((base, idx) => {
    let axialI = 0;
    let shearI = 0;
    let momentI = 0;
    let axialJ = 0;
    let shearJ = 0;
    let momentJ = 0;
    const ld = new Array<number>(6).fill(0);
    const nf = new Array<number>(6).fill(0);
    const stationVals: Array<Array<[number, number, number]>> = [];
    const dist: Trapezoid[] = [];
    const pts: PointForce[] = [];
    for (const [name, alpha] of factors) {
      const mr = (caseResults.get(name) as AnalysisResult).members[idx];
      axialI += alpha * mr.axialI;
      shearI += alpha * mr.shearI;
      momentI += alpha * mr.momentI;
      axialJ += alpha * mr.axialJ;
      shearJ += alpha * mr.shearJ;
      momentJ += alpha * mr.momentJ;
      for (let k = 0; k < 6; k += 1) {
        ld[k] += alpha * mr.localDisplacements[k];
        nf[k] += alpha * mr.nodeForces[k];
      }
      for (const tr of mr.loads.distributed) {
        dist.push({
          a: tr.a,
          b: tr.b,
          wx1: alpha * tr.wx1,
          wx2: alpha * tr.wx2,
          wy1: alpha * tr.wy1,
          wy2: alpha * tr.wy2,
        });
      }
      for (const pf of mr.loads.points) {
        pts.push({ a: pf.a, px: alpha * pf.px, py: alpha * pf.py });
      }
      stationVals.push(mr.stations.map((s) => [alpha * s.axial, alpha * s.shear, alpha * s.moment]));
    }
    const stations: Station[] = base.stations.map((s0, si) => {
      let axial = 0;
      let shear = 0;
      let moment = 0;
      for (const vals of stationVals) {
        axial += vals[si][0];
        shear += vals[si][1];
        moment += vals[si][2];
      }
      return { x: s0.x, axial, shear, moment };
    });
    return {
      ...base,
      axialI,
      shearI,
      momentI,
      axialJ,
      shearJ,
      momentJ,
      localDisplacements: ld,
      nodeForces: nf,
      stations,
      loads: { distributed: dist, points: pts },
    };
  });
  let sumFx = 0;
  let sumFy = 0;
  let sumMz = 0;
  let scale = 1;
  for (const [name, alpha] of factors) {
    const eq = (caseResults.get(name) as AnalysisResult).equilibrium;
    sumFx += alpha * eq.sumFx;
    sumFy += alpha * eq.sumFy;
    sumMz += alpha * eq.sumMz;
    scale = Math.max(scale, Math.abs(alpha) * eq.scale);
  }
  const residual = Math.max(Math.abs(sumFx), Math.abs(sumFy), Math.abs(sumMz) / scale);
  const equilibrium: Equilibrium = {
    sumFx,
    sumFy,
    sumMz,
    residual,
    ok: residual / scale <= 1e-6,
    scale,
  };
  let maxRotation = 0;
  for (const nr of nodes) {
    maxRotation = Math.max(maxRotation, Math.abs(nr.rz));
  }
  const summary = buildSummary(combo.name, nodes, members, model);
  return {
    loadCase: combo.name,
    kind: 'combination',
    factors,
    nodes,
    members,
    equilibrium,
    maxDisplacement: summary.displacement.value,
    maxRotation,
    maxMoment: maxAbsStations(members, 'moment'),
    maxShear: maxAbsStations(members, 'shear'),
    maxAxial: maxAbsStations(members, 'axial'),
    inactiveDofs: first.inactiveDofs,
    summary,
  };
}

function memberExtreme(
  names: string[],
  results: AnalysisResult[],
  memberIndex: number,
  element: number,
  attr: 'moment' | 'shear' | 'axial',
  wantMax: boolean,
): Extreme {
  let best: Extreme | null = null;
  for (let i = 0; i < results.length; i += 1) {
    const res = results[i];
    for (const s of res.members[memberIndex].stations) {
      const v = s[attr];
      if (best === null || (wantMax ? v > best.value : v < best.value)) {
        best = { value: v, element, x: s.x, node: null, case: names[i] };
      }
    }
  }
  return best ?? { value: 0, element, x: null, node: null, case: names[0] };
}

function nodeExtreme(
  names: string[],
  results: AnalysisResult[],
  nodeIndex: number,
  node: number,
  attr: 'ux' | 'uy' | 'rz' | 'rx' | 'ry' | 'rm',
  wantMax: boolean,
): Extreme {
  let best: Extreme | null = null;
  for (let i = 0; i < results.length; i += 1) {
    const v = results[i].nodes[nodeIndex][attr];
    if (best === null || (wantMax ? v > best.value : v < best.value)) {
      best = { value: v, element: null, x: null, node, case: names[i] };
    }
  }
  return best ?? { value: 0, element: null, x: null, node, case: names[0] };
}

function buildEnvelope(sources: CaseResult[]): Envelope {
  const names = sources.map((s) => s.name);
  const results = sources.map((s) => s.result);
  const first = results[0];

  const members: EnvelopeMember[] = first.members.map((baseM, mi) => {
    const stations: EnvelopeStation[] = baseM.stations.map((baseS, si) => {
      const ax = results.map((r) => r.members[mi].stations[si].axial);
      const sh = results.map((r) => r.members[mi].stations[si].shear);
      const mo = results.map((r) => r.members[mi].stations[si].moment);
      return {
        x: baseS.x,
        axialMin: Math.min(...ax),
        axialMax: Math.max(...ax),
        shearMin: Math.min(...sh),
        shearMax: Math.max(...sh),
        momentMin: Math.min(...mo),
        momentMax: Math.max(...mo),
      };
    });
    return {
      element: baseM.element,
      length: baseM.length,
      axialMin: memberExtreme(names, results, mi, baseM.element, 'axial', false),
      axialMax: memberExtreme(names, results, mi, baseM.element, 'axial', true),
      shearMin: memberExtreme(names, results, mi, baseM.element, 'shear', false),
      shearMax: memberExtreme(names, results, mi, baseM.element, 'shear', true),
      momentMin: memberExtreme(names, results, mi, baseM.element, 'moment', false),
      momentMax: memberExtreme(names, results, mi, baseM.element, 'moment', true),
      stations,
    };
  });

  const nodes: EnvelopeNode[] = first.nodes.map((baseN, ni) => ({
    node: baseN.node,
    uxMin: nodeExtreme(names, results, ni, baseN.node, 'ux', false),
    uxMax: nodeExtreme(names, results, ni, baseN.node, 'ux', true),
    uyMin: nodeExtreme(names, results, ni, baseN.node, 'uy', false),
    uyMax: nodeExtreme(names, results, ni, baseN.node, 'uy', true),
    rzMin: nodeExtreme(names, results, ni, baseN.node, 'rz', false),
    rzMax: nodeExtreme(names, results, ni, baseN.node, 'rz', true),
  }));

  const reactions: EnvelopeReaction[] = [];
  first.nodes.forEach((baseN, ni) => {
    if (!(baseN.restrained[0] || baseN.restrained[1] || baseN.restrained[2])) return;
    reactions.push({
      node: baseN.node,
      rxMin: nodeExtreme(names, results, ni, baseN.node, 'rx', false),
      rxMax: nodeExtreme(names, results, ni, baseN.node, 'rx', true),
      ryMin: nodeExtreme(names, results, ni, baseN.node, 'ry', false),
      ryMax: nodeExtreme(names, results, ni, baseN.node, 'ry', true),
      rmMin: nodeExtreme(names, results, ni, baseN.node, 'rm', false),
      rmMax: nodeExtreme(names, results, ni, baseN.node, 'rm', true),
    });
  });

  const pickExtreme = (attr: keyof Summary, wantMax: boolean): Extreme => {
    let best: Extreme | null = null;
    for (let i = 0; i < results.length; i += 1) {
      const rng = results[i].summary[attr] as Range;
      const e = wantMax ? rng.max : rng.min;
      if (best === null || (wantMax ? e.value > best.value : e.value < best.value)) {
        best = { value: e.value, element: e.element, x: e.x, node: e.node, case: names[i] };
      }
    }
    return best ?? { value: 0, element: null, x: null, node: null, case: names[0] };
  };
  const pickPair = (attr: 'moment' | 'shear' | 'axial' | 'ux' | 'uy' | 'rz' | 'rx' | 'ry' | 'rm'): Range => ({
    max: pickExtreme(attr, true),
    min: pickExtreme(attr, false),
  });
  let dispBest: Extreme | null = null;
  for (let i = 0; i < results.length; i += 1) {
    const e = results[i].summary.displacement;
    if (dispBest === null || e.value > dispBest.value) {
      dispBest = { value: e.value, element: e.element, x: e.x, node: e.node, case: names[i] };
    }
  }
  const summary: Summary = {
    moment: pickPair('moment'),
    shear: pickPair('shear'),
    axial: pickPair('axial'),
    ux: pickPair('ux'),
    uy: pickPair('uy'),
    rz: pickPair('rz'),
    displacement: dispBest ?? { value: 0, element: null, x: null, node: null, case: names[0] },
    rx: pickPair('rx'),
    ry: pickPair('ry'),
    rm: pickPair('rm'),
  };
  return { sources: names, members, nodes, reactions, summary };
}

/**
 * Resample the envelope for drawing only, using enough stations to keep the
 * max/min curves smooth. The authoritative envelope values and summary are
 * left untouched; original stations are included so peaks are preserved.
 */
export function envelopeDisplayMembers(full: FullAnalysis, samples = 121): EnvelopeMember[] {
  const sources = full.combinations.length > 0 ? full.combinations : full.cases;
  if (sources.length === 0) return full.envelope.members;
  const count = Math.max(2, Math.round(samples));
  return full.envelope.members.map((em, memberIndex) => {
    const base = sources[0].result.members[memberIndex];
    if (!base) return em;
    const xs = new Set<number>();
    for (let i = 0; i < count; i += 1) xs.add((base.length * i) / (count - 1));
    for (const station of em.stations) xs.add(station.x);
    const sorted = [...xs].sort((a, b) => a - b);
    const stations: EnvelopeStation[] = sorted.map((x) => {
      let axialMin = Infinity;
      let axialMax = -Infinity;
      let shearMin = Infinity;
      let shearMax = -Infinity;
      let momentMin = Infinity;
      let momentMax = -Infinity;
      for (const cr of sources) {
        const member = cr.result.members[memberIndex];
        if (!member) continue;
        const f = member.nodeForces;
        const c = Math.cos(member.angle);
        const s = Math.sin(member.angle);
        const fLocal = [
          c * f[0] + s * f[1],
          -s * f[0] + c * f[1],
          f[2],
          c * f[3] + s * f[4],
          -s * f[3] + c * f[4],
          f[5],
        ];
        const [axial, shear, moment] = internalForcesFromLoads(fLocal, member.loads, x);
        axialMin = Math.min(axialMin, axial);
        axialMax = Math.max(axialMax, axial);
        shearMin = Math.min(shearMin, shear);
        shearMax = Math.max(shearMax, shear);
        momentMin = Math.min(momentMin, moment);
        momentMax = Math.max(momentMax, moment);
      }
      return { x, axialMin, axialMax, shearMin, shearMax, momentMin, momentMax };
    });
    return { ...em, stations };
  });
}

/** Solve one load case (the first/default case when loadCase is omitted). */
export function analyzeCase(model: FModel, loadCase?: string, stations = 33): AnalysisResult {
  const prep = prepare(model, stations);
  const name = loadCase ?? prep.caseNames[0];
  if (!prep.caseNames.includes(name)) throw new AnalysisError(`حالت بار «${name}» یافت نشد.`);
  const raw = solveCase(prep, name);
  const grid = refineGrid(prep, [raw]);
  return refineResult(prep, raw, grid);
}

/** Solve the first (or only) load case of a model. */
export function analyze(model: FModel, stations = 33): AnalysisResult {
  return analyzeCase(model, undefined, stations);
}

/** Solve every load case, every combination and build the envelope. */
export function analyzeFull(model: FModel, stations = 33): FullAnalysis {
  const prep = prepare(model, stations);
  const rawCases = prep.caseNames.map((name) => [name, solveCase(prep, name)] as const);
  const grid = refineGrid(prep, rawCases.map(([, r]) => r));
  const caseResults = new Map<string, AnalysisResult>();
  const cases: CaseResult[] = [];
  for (const [name, raw] of rawCases) {
    const res = refineResult(prep, raw, grid);
    caseResults.set(name, res);
    cases.push({ name, kind: 'case', factors: [[name, 1]], result: res });
  }
  const combinations: CaseResult[] = [];
  for (const combo of model.combinations ?? []) {
    const res = combineResults(model, caseResults, combo);
    combinations.push({
      name: combo.name,
      kind: 'combination',
      factors: Object.entries(combo.factors),
      result: res,
    });
  }
  if (combinations.length > 0) {
    const gridAll = refineGrid(prep, [...cases.map((cr) => cr.result), ...combinations.map((cr) => cr.result)]);
    for (let i = 0; i < cases.length; i += 1) {
      cases[i] = { ...cases[i], result: refineResult(prep, cases[i].result, gridAll) };
    }
    for (let i = 0; i < combinations.length; i += 1) {
      combinations[i] = { ...combinations[i], result: refineResult(prep, combinations[i].result, gridAll) };
    }
  }
  const sources = combinations.length > 0 ? combinations : cases;
  const envelope = buildEnvelope(sources);
  return {
    model,
    cases,
    combinations,
    envelope,
    primary: cases[0].result,
    results: [...cases, ...combinations],
  };
}

function matrixStats(a: number[][]): MatrixStats {
  const n = a.length;
  let nonzeros = 0;
  let maxAbs = 0;
  let minDiag = 0;
  let maxDiag = 0;
  for (let i = 0; i < n; i += 1) {
    const row = a[i];
    for (const v of row) {
      if (v !== 0) nonzeros += 1;
      maxAbs = Math.max(maxAbs, Math.abs(v));
    }
    const d = i < row.length ? Math.abs(row[i]) : 0;
    if (i === 0 || d < minDiag) minDiag = d;
    if (d > maxDiag) maxDiag = d;
  }
  return { size: n, nonzeros, maxAbs, minDiag, maxDiag };
}

/** Return a reviewable calculation trace for a load case or combination. */
export function calculationTrace(
  model: FModel,
  source?: string,
  stations = 33,
  matrixLimit = 12,
): Trace {
  const prep = prepare(model, stations);
  const combos = new Map<string, FCombination>();
  for (const c of model.combinations ?? []) combos.set(c.name, c);
  let sourceName: string;
  let kind: 'case' | 'combination';
  let factors: Array<[string, number]>;
  if (source === undefined) {
    sourceName = prep.caseNames[0];
    kind = 'case';
    factors = [[sourceName, 1]];
  } else if (prep.caseNames.includes(source)) {
    sourceName = source;
    kind = 'case';
    factors = [[sourceName, 1]];
  } else if (combos.has(source)) {
    const combo = combos.get(source) as FCombination;
    sourceName = source;
    kind = 'combination';
    factors = Object.entries(combo.factors);
    for (const [name] of factors) {
      if (!prep.caseNames.includes(name)) {
        throw new AnalysisError(`ترکیب «${source}» به حالت بار ناموجود «${name}» ارجاع می‌دهد.`);
      }
    }
  } else {
    throw new AnalysisError(`حالت بار یا ترکیب «${source}» یافت نشد.`);
  }

  const ndof = prep.ndof;
  const FGlobal = new Array<number>(ndof).fill(0);
  for (const [name, alpha] of factors) {
    const Fc = assembleF(prep, name);
    for (let i = 0; i < ndof; i += 1) FGlobal[i] += alpha * Fc[i];
  }
  const F = transformVector(FGlobal, prep.supportRotations);
  const fa = reducedRhs(prep, F);
  const da = solveFactored(prep.factor, fa);
  const dS = new Array<number>(ndof).fill(0);
  for (let i = 0; i < ndof; i += 1) if (prep.fixed[i]) dS[i] = prep.prescribed[i];
  prep.active.forEach((dof, idx) => {
    dS[dof] = da[idx];
  });
  const dG = untransformVector(dS, prep.supportRotations);
  const rG = reactions(prep, dS, F);
  const nodes = nodeResults(prep, dG, rG);

  const combinedLoads = new Map<number, LocalLoads>();
  for (const g of prep.geoms) {
    const dist: Trapezoid[] = [];
    const pts: PointForce[] = [];
    for (const [name, alpha] of factors) {
      const loads = prep.caseLoads.get(name)?.get(g.element.id) ?? EMPTY_LOADS;
      for (const tr of loads.distributed) {
        dist.push({
          a: tr.a,
          b: tr.b,
          wx1: alpha * tr.wx1,
          wx2: alpha * tr.wx2,
          wy1: alpha * tr.wy1,
          wy2: alpha * tr.wy2,
        });
      }
      for (const pf of loads.points) pts.push({ a: pf.a, px: alpha * pf.px, py: alpha * pf.py });
    }
    combinedLoads.set(g.element.id, { distributed: dist, points: pts });
  }

  const traceMembers: TraceMember[] = prep.geoms.map((g) => {
    const el = g.element;
    const dEl = g.dofs.map((dof) => dG[dof]);
    const dLocalKept = matvec(g.T, dEl);
    const loads = combinedLoads.get(el.id) ?? EMPTY_LOADS;
    const fFixed = fixedEndForcesFromLoads(loads, g.length);
    let dLocal: number[];
    if (g.released.length > 0) {
      const fR = condenseReleases(g.kLocal, fFixed, g.released).fR;
      dLocal = recoverReleased(g.kRc, g.kRr, fR, dLocalKept, g.released);
    } else {
      dLocal = dLocalKept;
    }
    const kd = matvec(g.kLocal, dLocal);
    const fLocal = kd.map((v, idx) => v + fFixed[idx]);
    const fGlobal = matvec(transpose(g.T), fLocal);
    const xs = prep.stationXs.get(el.id) as number[];
    const samples: RawStation[] = sampleAt(fLocal, loads, xs);
    const first = samples[0];
    const last = samples[samples.length - 1];
    return {
      element: el.id,
      kind: el.type,
      length: g.length,
      axialI: first.axial,
      shearI: first.shear,
      momentI: first.moment,
      axialJ: last.axial,
      shearJ: last.shear,
      momentJ: last.moment,
      fLocal,
      fGlobal,
      kLocal: g.kLocal.map((row) => row.slice()),
      transform: g.T.map((row) => row.slice()),
      fFixed: fFixed.slice(),
      dLocal: dLocal.slice(),
    };
  });

  const equilibrium = equilibriumCheck(
    model,
    prep.geomsById,
    prep.nodeMap,
    nodes,
    new Map(factors),
  );
  const dofLabels = Array.from({ length: ndof }, (_, i) => `${prep.nodeIds[Math.floor(i / 3)]}:${DOF_NAMES[i % 3]}`);
  const ka = prep.active.map((r) => prep.active.map((c) => prep.K[r][c]));
  const kStats = matrixStats(prep.K);
  const krStats = matrixStats(ka);
  const truncated = ndof > matrixLimit;
  const notes: string[] = [];
  let KOut: number[][] | null;
  let FOut: number[] | null;
  let KRedOut: number[][] | null;
  let FRedOut: number[] | null;
  let dRedOut: number[] | null;
  let dFullOut: number[] | null;
  let rOut: number[] | null;
  let presOut: number[] | null;
  let membersOut: TraceMember[];
  if (truncated) {
    KOut = null;
    FOut = null;
    KRedOut = null;
    FRedOut = null;
    dRedOut = null;
    dFullOut = null;
    rOut = null;
    presOut = null;
    notes.push('مدل بزرگ است؛ ماتریس‌ها خلاصه شده‌اند (ndof > matrix_limit).');
    membersOut = traceMembers.slice(0, 25);
    if (traceMembers.length > 25) {
      notes.push(`نیروهای انتهایی فقط برای ۲۵ عضو از ${traceMembers.length} عضو نمایش داده شده‌اند.`);
    }
  } else {
    KOut = prep.K.map((row) => row.slice());
    FOut = F.slice();
    KRedOut = ka;
    FRedOut = fa.slice();
    dRedOut = da.slice();
    dFullOut = dG.slice();
    rOut = rG.slice();
    presOut = prep.prescribed.slice();
    membersOut = traceMembers;
  }
  return {
    source: sourceName,
    kind,
    factors,
    ndof,
    activeDofs: prep.active.slice(),
    restrainedDofs: prep.fixed.map((f, i) => (f ? i : -1)).filter((i) => i >= 0),
    inactiveDofs: prep.inactive.slice(),
    dofLabels,
    truncated,
    matrixLimit,
    K: KOut,
    F: FOut,
    KReduced: KRedOut,
    FReduced: FRedOut,
    dReduced: dRedOut,
    dFull: dFullOut,
    reactions: rOut,
    prescribed: presOut,
    KStats: kStats,
    KReducedStats: krStats,
    memberCount: traceMembers.length,
    members: membersOut,
    equilibrium,
    notes,
  };
}

// ───────────────────────────── validation ─────────────────────────────

function checkRange(value: number, key: string, label: string, issues: string[]): void {
  if (!within(key, value)) issues.push(`${label} باید بین ${limitText(key)} باشد.`);
}

/** Validate the model and return a list of human-readable Persian problems (empty when valid). */
export function validateModel(model: FModel): string[] {
  const issues: string[] = [];
  if (model.nodes.length === 0) issues.push('مدل باید دست‌کم یک گره داشته باشد.');
  if (model.elements.length === 0) issues.push('مدل باید دست‌کم یک عضو داشته باشد.');
  const coords = new Map<number, [number, number]>();
  const nodeIds = new Set<number>();
  for (const n of model.nodes) {
    if (nodeIds.has(n.id)) issues.push(`گرهٔ ${n.id}: شناسهٔ تکراری است.`);
    nodeIds.add(n.id);
    if (!Number.isFinite(n.x) || !Number.isFinite(n.y)) {
      issues.push(`گرهٔ ${n.id}: مختصات نامعتبر است.`);
    } else {
      checkRange(n.x, 'coord_m', `گرهٔ ${n.id}: x`, issues);
      checkRange(n.y, 'coord_m', `گرهٔ ${n.id}: y`, issues);
    }
    coords.set(n.id, [n.x, n.y]);
  }
  const lengths = new Map<number, number>();
  const elementIds = new Set<number>();
  for (const e of model.elements) {
    if (elementIds.has(e.id)) issues.push(`عضو ${e.id}: شناسهٔ تکراری است.`);
    elementIds.add(e.id);
    if (!coords.has(e.i) || !coords.has(e.j)) {
      issues.push(`عضو ${e.id}: گرهٔ ابتدا یا انتها وجود ندارد.`);
      continue;
    }
    if (e.i === e.j) issues.push(`عضو ${e.id}: گرهٔ ابتدا و انتها یکی است.`);
    const [xi, yi] = coords.get(e.i) as [number, number];
    const [xj, yj] = coords.get(e.j) as [number, number];
    const length = Math.hypot(xj - xi, yj - yi);
    if (length <= 1e-9) {
      issues.push(`عضو ${e.id}: طول عضو صفر است.`);
    } else if (length <= 0.01) {
      issues.push(`عضو ${e.id}: طول عضو باید بیشتر از ۰٫۰۱ متر باشد.`);
    } else {
      checkRange(length, 'length_m', `عضو ${e.id}: طول`, issues);
    }
    lengths.set(e.id, length);
    if (!(e.E > 0) || !(e.A > 0)) {
      issues.push(`عضو ${e.id}: مدول الاستیسیته و سطح مقطع باید مثبت باشند.`);
    } else {
      checkRange(e.E / GPA_TO_KN_M2, 'E_GPa', `عضو ${e.id}: E`, issues);
      checkRange(e.A / CM2_TO_M2, 'A_cm2', `عضو ${e.id}: A`, issues);
    }
    if (e.type === 'frame') {
      if (!(e.I > 0)) issues.push(`عضو ${e.id}: ممان اینرسی باید مثبت باشد.`);
      else checkRange(e.I / CM4_TO_M4, 'I_cm4', `عضو ${e.id}: I`, issues);
    }
    if (e.material) {
      if (!['steel', 'concrete', 'custom'].includes(e.material.preset)) {
        issues.push(`عضو ${e.id}: نوع مصالح نامعتبر است.`);
      } else if (e.material.preset === 'concrete') {
        if (e.material.fc === undefined) issues.push(`عضو ${e.id}: بتن به مقاومت f'c نیاز دارد.`);
        else checkRange(e.material.fc, 'fc_MPa', `عضو ${e.id}: f'c`, issues);
      }
    }
    if (e.section) {
      if (!['rect', 'steel', 'custom'].includes(e.section.preset)) {
        issues.push(`عضو ${e.id}: نوع مقطع نامعتبر است.`);
      } else if (e.section.preset === 'rect') {
        if (e.section.b === undefined || e.section.h === undefined) {
          issues.push(`عضو ${e.id}: مقطع مستطیلی به b و h نیاز دارد.`);
        } else {
          checkRange(e.section.b, 'rect_mm', `عضو ${e.id}: عرض مقطع b`, issues);
          checkRange(e.section.h, 'rect_mm', `عضو ${e.id}: ارتفاع مقطع h`, issues);
        }
      } else if (e.section.preset === 'steel') {
        if (!e.section.profile || !PROFILE_BY_NAME[e.section.profile]) {
          issues.push(`عضو ${e.id}: پروفیل فولادی «${e.section.profile ?? ''}» شناخته نشد.`);
        }
      }
    }
  }
  const supportNodes = new Set<number>();
  for (const sup of model.supports) {
    if (!nodeIds.has(sup.node)) {
      issues.push(`تکیه‌گاه به گرهٔ ناموجود ${sup.node} ارجاع می‌دهد.`);
      continue;
    }
    if (supportNodes.has(sup.node)) issues.push(`گرهٔ ${sup.node}: بیش از یک تکیه‌گاه تعریف شده است.`);
    supportNodes.add(sup.node);
    checkRange(sup.angle ?? 0, 'angle_deg', `تکیه‌گاه گرهٔ ${sup.node}: زاویه`, issues);
    checkRange(sup.settle_ux ?? 0, 'settle_m', `تکیه‌گاه گرهٔ ${sup.node}: نشست ux`, issues);
    checkRange(sup.settle_uy ?? 0, 'settle_m', `تکیه‌گاه گرهٔ ${sup.node}: نشست uy`, issues);
    checkRange(sup.settle_rz ?? 0, 'settle_rad', `تکیه‌گاه گرهٔ ${sup.node}: نشست rz`, issues);
  }
  const explicitCases = new Set((model.load_cases ?? []).map((lc) => lc.name));
  const seenCases = new Set<string>();
  for (const lc of model.load_cases ?? []) {
    if (lc.name.trim() === '') issues.push('نام حالت بار نباید خالی باشد.');
    else if (seenCases.has(lc.name)) issues.push(`حالت بار «${lc.name}» تکراری است.`);
    seenCases.add(lc.name);
  }
  const checkCase = (name: string, label: string) => {
    if (name.trim() === '') issues.push(`${label}: حالت بار نباید خالی باشد.`);
    else if (explicitCases.size > 0 && !explicitCases.has(name)) {
      issues.push(`${label}: حالت بار «${name}» تعریف نشده است.`);
    }
  };
  for (const load of model.nodal_loads) {
    if (!nodeIds.has(load.node)) {
      issues.push(`بار نقطه‌ای به گرهٔ ناموجود ${load.node} ارجاع می‌دهد.`);
      continue;
    }
    checkRange(load.fx, 'load_kN', `بار گرهی گرهٔ ${load.node}: fx`, issues);
    checkRange(load.fy, 'load_kN', `بار گرهی گرهٔ ${load.node}: fy`, issues);
    checkRange(load.mz, 'moment_kNm', `بار گرهی گرهٔ ${load.node}: mz`, issues);
    checkCase(loadCaseOf(load), `بار گرهی گرهٔ ${load.node}`);
  }
  for (const dl of model.distributed_loads) {
    const el = model.elements.find((e) => e.id === dl.element);
    if (!el) {
      issues.push(`بار گسترده به عضو ناموجود ${dl.element} ارجاع می‌دهد.`);
      continue;
    }
    if (el.type === 'truss') {
      issues.push(`عضو ${dl.element}: بار گسترده روی عضو خرپایی مجاز نیست.`);
      continue;
    }
    if (dl.axes !== undefined && dl.axes !== 'global' && dl.axes !== 'local') {
      issues.push(`بار گستردهٔ عضو ${dl.element}: محورها باید global یا local باشد.`);
    }
    checkRange(dl.wx, 'dist_kN_m', `بار گستردهٔ عضو ${dl.element}: wx`, issues);
    checkRange(dl.wy, 'dist_kN_m', `بار گستردهٔ عضو ${dl.element}: wy`, issues);
    const [wx2, wy2] = distEnd(dl);
    checkRange(wx2, 'dist_kN_m', `بار گستردهٔ عضو ${dl.element}: wx2`, issues);
    checkRange(wy2, 'dist_kN_m', `بار گستردهٔ عضو ${dl.element}: wy2`, issues);
    const L = lengths.get(dl.element) ?? 0;
    const a = dl.a ?? 0;
    const b = dl.b ?? L;
    const tol = 1e-9 * Math.max(L, 1);
    if (a < -tol || b > L + tol || b - a <= tol) {
      issues.push(`بار گستردهٔ عضو ${dl.element}: بازه باید 0 ≤ a < b ≤ L باشد (L = ${L.toFixed(2)} m).`);
    }
    checkCase(loadCaseOf(dl), `بار گستردهٔ عضو ${dl.element}`);
  }
  for (const pl of model.point_loads ?? []) {
    const el = model.elements.find((e) => e.id === pl.element);
    if (!el) {
      issues.push(`بار متمرکز به عضو ناموجود ${pl.element} ارجاع می‌دهد.`);
      continue;
    }
    if (el.type === 'truss') {
      issues.push(`عضو ${pl.element}: بار متمرکز روی عضو خرپایی مجاز نیست.`);
      continue;
    }
    if (pl.axes !== undefined && pl.axes !== 'global' && pl.axes !== 'local') {
      issues.push(`بار متمرکز عضو ${pl.element}: محورها باید global یا local باشد.`);
    }
    checkRange(pl.fx, 'load_kN', `بار متمرکز عضو ${pl.element}: fx`, issues);
    checkRange(pl.fy, 'load_kN', `بار متمرکز عضو ${pl.element}: fy`, issues);
    const L = lengths.get(pl.element) ?? 0;
    if (!(pl.a > 0 && pl.a < L)) {
      issues.push(`بار متمرکز عضو ${pl.element}: a باید 0 < a < L باشد (L = ${L.toFixed(2)} m).`);
    }
    checkCase(loadCaseOf(pl), `بار متمرکز عضو ${pl.element}`);
  }
  const caseNames = new Set(effectiveLoadCases(model).map((lc) => lc.name));
  const seenCombos = new Set<string>();
  for (const combo of model.combinations ?? []) {
    if (combo.name.trim() === '') issues.push('نام ترکیب نباید خالی باشد.');
    else if (seenCombos.has(combo.name)) issues.push(`ترکیب «${combo.name}» تکراری است.`);
    seenCombos.add(combo.name);
    const entries = Object.entries(combo.factors);
    if (entries.length === 0) issues.push(`ترکیب «${combo.name}»: دست‌کم یک ضریب لازم است.`);
    let nonzero = false;
    for (const [name, factor] of entries) {
      if (!caseNames.has(name)) {
        issues.push(`ترکیب «${combo.name}»: حالت بار «${name}» تعریف نشده است.`);
      }
      checkRange(factor, 'factor', `ترکیب «${combo.name}»: ضریب ${name}`, issues);
      if (factor !== 0) nonzero = true;
    }
    if (entries.length > 0 && !nonzero) {
      issues.push(`ترکیب «${combo.name}»: دست‌کم یک ضریب غیرصفر لازم است.`);
    }
  }
  return issues;
}
