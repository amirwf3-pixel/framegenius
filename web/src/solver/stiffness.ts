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

/** Internal axial (tension +), shear and sagging bending moment at station x from end i. */
export function internalForces(
  fLocal: number[],
  wlx: number,
  wly: number,
  _L: number,
  x: number,
): [number, number, number] {
  const [nI, vI, mI] = fLocal;
  const axial = -(nI + wlx * x);
  const shear = -(vI + wly * x);
  const moment = -mI + vI * x + (wly * x * x) / 2;
  return [axial, shear, moment];
}

export interface RawStation {
  x: number;
  axial: number;
  shear: number;
  moment: number;
}

export function sampleStations(
  fLocal: number[],
  wlx: number,
  wly: number,
  L: number,
  count: number,
): RawStation[] {
  const n = Math.max(2, count);
  const out: RawStation[] = [];
  for (let idx = 0; idx < n; idx += 1) {
    const x = (L * idx) / (n - 1);
    const [axial, shear, moment] = internalForces(fLocal, wlx, wly, L, x);
    out.push({ x, axial, shear, moment });
  }
  return out;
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
