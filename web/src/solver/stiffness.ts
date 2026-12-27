import { solveLinear } from './linalg';

export type Matrix = number[][];

export const DOF = 6;

export function zeros(rows: number, cols: number): Matrix {
  return Array.from({ length: rows }, () => new Array<number>(cols).fill(0));
}

export function direction(xi: number, yi: number, xj: number, yj: number): [number, number, number] {
  const dx = xj - xi;
  const dy = yj - yi;
  const length = Math.hypot(dx, dy);
  if (length <= 1e-12) throw new Error('zero-length element');
  return [length, dx / length, dy / length];
}

export function localFrameStiffness(E: number, A: number, I: number, L: number): Matrix {
  const ea = (E * A) / L;
  const eiz = (E * I) / (L * L * L);
  const k = zeros(DOF, DOF);
  k[0][0] = ea;
  k[3][3] = ea;
  k[0][3] = -ea;
  k[3][0] = -ea;

  k[1][1] = 12 * eiz;
  k[4][4] = 12 * eiz;
  k[1][4] = -12 * eiz;
  k[4][1] = -12 * eiz;
  k[1][2] = 6 * eiz * L;
  k[2][1] = 6 * eiz * L;
  k[1][5] = 6 * eiz * L;
  k[5][1] = 6 * eiz * L;
  k[2][4] = -6 * eiz * L;
  k[4][2] = -6 * eiz * L;
  k[4][5] = -6 * eiz * L;
  k[5][4] = -6 * eiz * L;
  k[2][2] = 4 * eiz * L * L;
  k[5][5] = 4 * eiz * L * L;
  k[2][5] = 2 * eiz * L * L;
  k[5][2] = 2 * eiz * L * L;
  return k;
}

export function localTrussStiffness(E: number, A: number, L: number): Matrix {
  const ea = (E * A) / L;
  const k = zeros(DOF, DOF);
  k[0][0] = ea;
  k[3][3] = ea;
  k[0][3] = -ea;
  k[3][0] = -ea;
  return k;
}

/** Rotation matrix T with d_local = T d_global. */
export function transformation(c: number, s: number): Matrix {
  const r = [
    [c, s, 0],
    [-s, c, 0],
    [0, 0, 1],
  ];
  const t = zeros(DOF, DOF);
  for (const block of [0, 3]) {
    for (let a = 0; a < 3; a += 1) {
      for (let b = 0; b < 3; b += 1) t[block + a][block + b] = r[a][b];
    }
  }
  return t;
}

export function matmul(a: Matrix, b: Matrix): Matrix {
  const n = a.length;
  const m = b.length;
  const p = b[0].length;
  const out = zeros(n, p);
  for (let r = 0; r < n; r += 1) {
    for (let k = 0; k < m; k += 1) {
      const aik = a[r][k];
      if (aik === 0) continue;
      for (let c = 0; c < p; c += 1) out[r][c] += aik * b[k][c];
    }
  }
  return out;
}

export function transpose(a: Matrix): Matrix {
  const rows = a.length;
  const cols = a[0].length;
  const out = zeros(cols, rows);
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) out[c][r] = a[r][c];
  }
  return out;
}

export function matvec(a: Matrix, x: number[]): number[] {
  return a.map((row) => row.reduce((sum, value, idx) => sum + value * x[idx], 0));
}

const dot = (a: number[], b: number[]): number => a.reduce((sum, value, idx) => sum + value * b[idx], 0);

// ───────────────────────── member loads ─────────────────────────

export interface Trapezoid {
  a: number;
  b: number;
  wx1: number;
  wx2: number;
  wy1: number;
  wy2: number;
}

export interface PointForce {
  a: number;
  px: number;
  py: number;
}

export interface LocalLoads {
  distributed: Trapezoid[];
  points: PointForce[];
}

export const EMPTY_LOADS: LocalLoads = { distributed: [], points: [] };

const GAUSS3_XI = [-Math.sqrt(3 / 5), 0, Math.sqrt(3 / 5)];
const GAUSS3_W = [5 / 9, 8 / 9, 5 / 9];

function shapeTransverse(xi: number, L: number): [number, number, number, number] {
  const t2 = xi * xi;
  const t3 = t2 * xi;
  return [
    1 - 3 * t2 + 2 * t3,
    L * (xi - 2 * t2 + t3),
    3 * t2 - 2 * t3,
    L * (-t2 + t3),
  ];
}

/** Consistent local nodal load vector for a trapezoidal load on [a, b]. */
export function trapezoidEquivalentLoad(
  wx1: number,
  wx2: number,
  wy1: number,
  wy2: number,
  a: number,
  b: number,
  L: number,
): number[] {
  const q = new Array<number>(DOF).fill(0);
  if (b <= a || L <= 0) return q;
  const half = 0.5 * (b - a);
  const mid = 0.5 * (a + b);
  const span = b - a;
  for (let g = 0; g < 3; g += 1) {
    const x = mid + half * GAUSS3_XI[g];
    const t = (x - a) / span;
    const wx = wx1 + (wx2 - wx1) * t;
    const wy = wy1 + (wy2 - wy1) * t;
    const jac = half * GAUSS3_W[g];
    const xi = x / L;
    const n1 = 1 - xi;
    const n4 = xi;
    const [n2, n3, n5, n6] = shapeTransverse(xi, L);
    q[0] += jac * wx * n1;
    q[1] += jac * wy * n2;
    q[2] += jac * wy * n3;
    q[3] += jac * wx * n4;
    q[4] += jac * wy * n5;
    q[5] += jac * wy * n6;
  }
  return q;
}

/** Consistent local nodal load vector for a point force at distance a. */
export function pointEquivalentLoad(px: number, py: number, a: number, L: number): number[] {
  const xi = a / L;
  const n1 = 1 - xi;
  const n4 = xi;
  const [n2, n3, n5, n6] = shapeTransverse(xi, L);
  return [px * n1, py * n2, py * n3, px * n4, py * n5, py * n6];
}

export function equivalentLoad(loads: LocalLoads, L: number): number[] {
  const q = new Array<number>(DOF).fill(0);
  for (const tr of loads.distributed) {
    const part = trapezoidEquivalentLoad(tr.wx1, tr.wx2, tr.wy1, tr.wy2, tr.a, tr.b, L);
    for (let i = 0; i < DOF; i += 1) q[i] += part[i];
  }
  for (const pf of loads.points) {
    const part = pointEquivalentLoad(pf.px, pf.py, pf.a, L);
    for (let i = 0; i < DOF; i += 1) q[i] += part[i];
  }
  return q;
}

export function fixedEndForcesFromLoads(loads: LocalLoads, L: number): number[] {
  return equivalentLoad(loads, L).map((v) => -v);
}

/** Consistent nodal load vector (local) replacing a uniform load over the member. */
export function localEquivalentLoad(wlx: number, wly: number, L: number): number[] {
  const l2 = L * L;
  return [(wlx * L) / 2, (wly * L) / 2, (wly * l2) / 12, (wlx * L) / 2, (wly * L) / 2, (-wly * l2) / 12];
}

/** Forces applied by fully fixed ends onto the member under a uniform local load. */
export function fixedEndForces(wlx: number, wly: number, L: number): number[] {
  return localEquivalentLoad(wlx, wly, L).map((v) => -v);
}

function inverseSmall(a: Matrix): Matrix {
  const n = a.length;
  const inv = zeros(n, n);
  for (let col = 0; col < n; col += 1) {
    const e = Array.from({ length: n }, (_, row) => (row === col ? 1 : 0));
    const solved = solveLinear(a, e);
    for (let row = 0; row < n; row += 1) inv[row][col] = solved[row];
  }
  return inv;
}

export interface ReleaseData {
  kCond: Matrix;
  fCond: number[];
  kRc: Matrix;
  kRr: Matrix;
  fR: number[];
}

/** Statically condense the released local rotational DOFs out of k and f_fixed. */
export function condenseReleases(k: Matrix, fFixed: number[], released: number[]): ReleaseData {
  const kept: number[] = [];
  for (let d = 0; d < DOF; d += 1) if (!released.includes(d)) kept.push(d);
  const rel = [...released];

  const kRr = rel.map((a) => rel.map((b) => k[a][b]));
  const kRc = rel.map((a) => kept.map((b) => k[a][b]));
  const kCr = kept.map((a) => rel.map((b) => k[a][b]));
  const kCc = kept.map((a) => kept.map((b) => k[a][b]));
  const fC = kept.map((a) => fFixed[a]);
  const fR = rel.map((a) => fFixed[a]);

  const invRr = inverseSmall(kRr);
  const kCrInv = matmul(kCr, invRr);
  const kCond = zeros(DOF, DOF);
  const fCond = new Array<number>(DOF).fill(0);
  kept.forEach((a, aIdx) => {
    fCond[a] = fC[aIdx] - dot(kCrInv[aIdx], fR);
    kept.forEach((b, bIdx) => {
      let value = kCc[aIdx][bIdx];
      for (let r = 0; r < rel.length; r += 1) value -= kCrInv[aIdx][r] * kRc[r][bIdx];
      kCond[a][b] = value;
    });
  });
  return { kCond, fCond, kRc, kRr, fR };
}

/** Recover the released local displacements and return the complete 6-vector. */
export function recoverReleased(
  kRc: Matrix,
  kRr: Matrix,
  fR: number[],
  dKeptFull: number[],
  released: number[],
): number[] {
  const kept: number[] = [];
  for (let d = 0; d < DOF; d += 1) if (!released.includes(d)) kept.push(d);
  const dC = kept.map((a) => dKeptFull[a]);
  const rhs = kRc.map((row, r) => dot(row, dC) + fR[r]);
  const invRr = inverseSmall(kRr);
  const dR = invRr.map((row) => -dot(row, rhs));
  const full = [...dKeptFull];
  released.forEach((d, idx) => {
    full[d] = dR[idx];
  });
  return full;
}

function trapezoidCumulative(tr: Trapezoid, x: number): [number, number, number] {
  if (x <= tr.a) return [0, 0, 0];
  const h = tr.b - tr.a;
  if (h <= 0) return [0, 0, 0];
  const kx = (tr.wx2 - tr.wx1) / h;
  const ky = (tr.wy2 - tr.wy1) / h;
  if (x <= tr.b) {
    const s = x - tr.a;
    const ix = tr.wx1 * s + 0.5 * kx * s * s;
    const iy = tr.wy1 * s + 0.5 * ky * s * s;
    const r = 0.5 * tr.wy1 * s * s + (ky * s * s * s) / 6;
    return [ix, iy, r];
  }
  const ixB = tr.wx1 * h + 0.5 * kx * h * h;
  const iyB = tr.wy1 * h + 0.5 * ky * h * h;
  const rB = 0.5 * tr.wy1 * h * h + (ky * h * h * h) / 6;
  return [ixB, iyB, rB + (x - tr.b) * iyB];
}

/** Internal axial (tension +), shear and sagging bending moment at station x from end i. */
export function internalForcesFromLoads(fLocal: number[], loads: LocalLoads, x: number): [number, number, number] {
  const [nI, vI, mI] = fLocal;
  let px = 0;
  let qy = 0;
  let r = 0;
  for (const tr of loads.distributed) {
    const [ix, iy, rr] = trapezoidCumulative(tr, x);
    px += ix;
    qy += iy;
    r += rr;
  }
  for (const pf of loads.points) {
    if (x >= pf.a) {
      px += pf.px;
      qy += pf.py;
      r += pf.py * (x - pf.a);
    }
  }
  const axial = -(nI + px);
  const shear = vI + qy;
  const moment = -mI + vI * x + r;
  return [axial, shear, moment];
}

/**
 * Axial and transverse displacement at x caused by member loads on a member
 * fixed at both ends (zero end displacements and rotations).  Integration is
 * exact for piecewise-polynomial loads via three-point Gauss–Legendre quadrature
 * on each interval between load breakpoints.
 */
export function particularDisplacements(
  loads: LocalLoads,
  L: number,
  E: number,
  A: number,
  I: number,
  x: number,
  fFixed?: number[],
): [number, number] {
  if (x <= 0 || (loads.distributed.length === 0 && loads.points.length === 0)) return [0, 0];
  const f = fFixed ?? fixedEndForcesFromLoads(loads, L);
  const pts = new Set<number>([0, x]);
  for (const tr of loads.distributed) {
    if (tr.a > 0 && tr.a < x) pts.add(tr.a);
    if (tr.b > 0 && tr.b < x) pts.add(tr.b);
  }
  for (const pf of loads.points) {
    if (pf.a > 0 && pf.a < x) pts.add(pf.a);
  }
  const xs = [...pts].sort((a, b) => a - b);
  let u = 0;
  let v = 0;
  for (let idx = 0; idx < xs.length - 1; idx += 1) {
    const t0 = xs[idx];
    const t1 = xs[idx + 1];
    const half = 0.5 * (t1 - t0);
    const mid = 0.5 * (t0 + t1);
    for (let g = 0; g < 3; g += 1) {
      const t = mid + half * GAUSS3_XI[g];
      const [axial, , moment] = internalForcesFromLoads(f, loads, t);
      const jac = half * GAUSS3_W[g];
      u += (jac * axial) / (E * A);
      v += (jac * (x - t) * moment) / (E * I);
    }
  }
  return [u, v];
}

/** Internal forces for a uniform full-span local load (legacy helper). */
export function internalForces(
  fLocal: number[],
  wlx: number,
  wly: number,
  L: number,
  x: number,
): [number, number, number] {
  return internalForcesFromLoads(fLocal, { distributed: [{ a: 0, b: L, wx1: wlx, wx2: wlx, wy1: wly, wy2: wly }], points: [] }, x);
}

export function loadBreakpoints(loads: LocalLoads, L: number): number[] {
  const pts: number[] = [0, L];
  const eps = 1e-6 * Math.max(L, 1);
  for (const tr of loads.distributed) {
    if (tr.a > 0 && tr.a < L) pts.push(tr.a);
    if (tr.b > 0 && tr.b < L) pts.push(tr.b);
  }
  for (const pf of loads.points) {
    if (pf.a > 0 && pf.a < L) {
      pts.push(pf.a);
      if (pf.a - eps > 0) pts.push(pf.a - eps);
    }
  }
  return pts;
}

/** Exact interior positions where the shear force vanishes (moment extrema). */
export function zeroShearPoints(fLocal: number[], loads: LocalLoads, L: number): number[] {
  const breaks = new Set<number>([0, L]);
  for (const tr of loads.distributed) {
    if (tr.a > 0 && tr.a < L) breaks.add(tr.a);
    if (tr.b > 0 && tr.b < L) breaks.add(tr.b);
  }
  for (const pf of loads.points) {
    if (pf.a > 0 && pf.a < L) breaks.add(pf.a);
  }
  const xs = [...breaks].sort((a, b) => a - b);
  const out: number[] = [];
  for (let idx = 0; idx < xs.length - 1; idx += 1) {
    const x0 = xs[idx];
    const x1 = xs[idx + 1];
    const h = x1 - x0;
    if (h <= 1e-12) continue;
    const d = h / 4;
    const v1 = internalForcesFromLoads(fLocal, loads, x0 + d)[1];
    const v2 = internalForcesFromLoads(fLocal, loads, x0 + 2 * d)[1];
    const v3 = internalForcesFromLoads(fLocal, loads, x0 + 3 * d)[1];
    const aCoef = (v3 - 2 * v2 + v1) / (2 * d * d);
    const bCoef = (v3 - v1 - 8 * aCoef * d * d) / (2 * d);
    const cCoef = v2 - 4 * aCoef * d * d - 2 * bCoef * d;
    const roots: number[] = [];
    if (Math.abs(aCoef) < 1e-12 * Math.max(1, Math.abs(bCoef))) {
      if (Math.abs(bCoef) > 1e-12) roots.push(-cCoef / bCoef);
    } else {
      const disc = bCoef * bCoef - 4 * aCoef * cCoef;
      if (disc >= 0) {
        const sq = Math.sqrt(disc);
        roots.push((-bCoef - sq) / (2 * aCoef));
        roots.push((-bCoef + sq) / (2 * aCoef));
      }
    }
    for (const u of roots) {
      if (u > 1e-9 * h && u < h * (1 - 1e-9)) out.push(x0 + u);
    }
  }
  return out;
}

export function stationGrid(L: number, count: number, loadsList: LocalLoads[], extra: number[] = []): number[] {
  const n = Math.max(2, count);
  const xs: number[] = [];
  for (let idx = 0; idx < n; idx += 1) xs.push((L * idx) / (n - 1));
  for (const loads of loadsList) xs.push(...loadBreakpoints(loads, L));
  xs.push(...extra);
  const clamped = xs.map((x) => Math.min(Math.max(x, 0), L)).sort((a, b) => a - b);
  const tol = 1e-9 * Math.max(L, 1);
  const uniq: number[] = [];
  for (const x of clamped) {
    if (uniq.length === 0 || x - uniq[uniq.length - 1] > tol) uniq.push(x);
  }
  if (uniq[0] > tol) uniq.unshift(0);
  else uniq[0] = 0;
  if (L - uniq[uniq.length - 1] > tol) uniq.push(L);
  else uniq[uniq.length - 1] = L;
  return uniq;
}

export interface RawStation {
  x: number;
  axial: number;
  shear: number;
  moment: number;
}

export function sampleAt(fLocal: number[], loads: LocalLoads, xs: number[]): RawStation[] {
  return xs.map((x) => {
    const [axial, shear, moment] = internalForcesFromLoads(fLocal, loads, x);
    return { x, axial, shear, moment };
  });
}

export function sampleStations(
  fLocal: number[],
  wlx: number,
  wly: number,
  L: number,
  count: number,
): RawStation[] {
  const loads: LocalLoads = {
    distributed: [{ a: 0, b: L, wx1: wlx, wx2: wlx, wy1: wly, wy2: wly }],
    points: [],
  };
  return sampleAt(fLocal, loads, stationGrid(L, count, [loads]));
}

/** Hermite beam shape functions at xi = x/L for [u, v, theta, u, v, theta]. */
export function shapeFunctions(xi: number): [number, number, number, number, number, number] {
  const t2 = xi * xi;
  const t3 = t2 * xi;
  return [
    1 - xi,
    1 - 3 * t2 + 2 * t3,
    xi - 2 * t2 + t3,
    xi,
    3 * t2 - 2 * t3,
    -t2 + t3,
  ];
}
