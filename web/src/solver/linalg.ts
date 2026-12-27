export class SingularMatrixError extends Error {
  readonly pivot: number;

  constructor(pivot: number) {
    super(`singular matrix at pivot ${pivot}`);
    this.pivot = pivot;
  }
}

/** Solve a x = b with Gaussian elimination and partial pivoting. */
export function solveLinear(a: number[][], b: number[], pivotTol = 1e-12): number[] {
  const n = b.length;
  if (n === 0) return [];
  const m: number[][] = a.map((row, idx) => [...row, b[idx]]);
  let scale = 0;
  for (const row of a) {
    for (const v of row) scale = Math.max(scale, Math.abs(v));
  }
  if (scale === 0) scale = 1;

  for (let k = 0; k < n; k += 1) {
    let pivotRow = k;
    let best = Math.abs(m[k][k]);
    for (let r = k + 1; r < n; r += 1) {
      const v = Math.abs(m[r][k]);
      if (v > best) {
        best = v;
        pivotRow = r;
      }
    }
    if (best <= pivotTol * scale) throw new SingularMatrixError(k);
    if (pivotRow !== k) {
      const tmp = m[k];
      m[k] = m[pivotRow];
      m[pivotRow] = tmp;
    }
    const piv = m[k][k];
    for (let r = k + 1; r < n; r += 1) {
      const factor = m[r][k] / piv;
      if (factor === 0) continue;
      m[r][k] = 0;
      for (let c = k + 1; c <= n; c += 1) m[r][c] -= factor * m[k][c];
    }
  }

  const x = new Array<number>(n).fill(0);
  for (let r = n - 1; r >= 0; r -= 1) {
    let s = m[r][n];
    for (let c = r + 1; c < n; c += 1) s -= m[r][c] * x[c];
    x[r] = s / m[r][r];
  }
  return x;
}

export interface Factorized {
  n: number;
  kind: 'dense' | 'banded';
  lu: number[][];
  perm: number[];
  band: number[][];
  diag: number[];
  bw: number;
  scale: number;
}

export function bandwidthOf(a: number[][]): number {
  const n = a.length;
  let bw = 0;
  for (let i = 0; i < n; i += 1) {
    for (let j = 0; j < i; j += 1) {
      if (a[i][j] !== 0) bw = Math.max(bw, i - j);
    }
  }
  return bw;
}

function factorDense(a: number[][], pivotTol: number): Factorized {
  const n = a.length;
  const lu = a.map((row) => [...row]);
  const perm = Array.from({ length: n }, (_, i) => i);
  let scale = 0;
  for (const row of a) for (const v of row) scale = Math.max(scale, Math.abs(v));
  if (scale === 0) scale = 1;
  for (let k = 0; k < n; k += 1) {
    let pivotRow = k;
    let best = Math.abs(lu[k][k]);
    for (let r = k + 1; r < n; r += 1) {
      const v = Math.abs(lu[r][k]);
      if (v > best) {
        best = v;
        pivotRow = r;
      }
    }
    if (best <= pivotTol * scale) throw new SingularMatrixError(k);
    if (pivotRow !== k) {
      const tmp = lu[k];
      lu[k] = lu[pivotRow];
      lu[pivotRow] = tmp;
      const tp = perm[k];
      perm[k] = perm[pivotRow];
      perm[pivotRow] = tp;
    }
    const piv = lu[k][k];
    const rowK = lu[k];
    for (let r = k + 1; r < n; r += 1) {
      const rowR = lu[r];
      const factor = rowR[k] / piv;
      if (factor === 0) continue;
      rowR[k] = factor;
      for (let c = k + 1; c < n; c += 1) rowR[c] -= factor * rowK[c];
    }
  }
  return { n, kind: 'dense', lu, perm, band: [], diag: [], bw: 0, scale };
}

function solveDense(f: Factorized, b: number[]): number[] {
  const { n, lu, perm } = f;
  const y = new Array<number>(n).fill(0);
  for (let i = 0; i < n; i += 1) {
    let s = b[perm[i]];
    const row = lu[i];
    for (let j = 0; j < i; j += 1) s -= row[j] * y[j];
    y[i] = s;
  }
  const x = new Array<number>(n).fill(0);
  for (let i = n - 1; i >= 0; i -= 1) {
    let s = y[i];
    const row = lu[i];
    for (let j = i + 1; j < n; j += 1) s -= row[j] * x[j];
    x[i] = s / row[i];
  }
  return x;
}

function factorBanded(a: number[][], bw: number, pivotTol: number): Factorized {
  const n = a.length;
  let scale = 0;
  for (const row of a) for (const v of row) scale = Math.max(scale, Math.abs(v));
  if (scale === 0) scale = 1;
  const band: number[][] = Array.from({ length: n }, (_, i) => new Array<number>(Math.min(i, bw) + 1).fill(0));
  const diag = new Array<number>(n).fill(0);
  for (let j = 0; j < n; j += 1) {
    let s = a[j][j];
    const bj = band[j];
    for (let m = 1; m < bj.length; m += 1) {
      const l = bj[m];
      s -= l * l * diag[j - m];
    }
    if (s <= pivotTol * scale) throw new SingularMatrixError(j);
    diag[j] = s;
    const jmax = Math.min(n - 1, j + bw);
    for (let i = j + 1; i <= jmax; i += 1) {
      const bi = band[i];
      let acc = a[i][j];
      const k0 = Math.max(0, i - bw);
      for (let k = k0; k < j; k += 1) acc -= bi[i - k] * bj[j - k] * diag[k];
      bi[i - j] = acc / diag[j];
    }
  }
  return { n, kind: 'banded', lu: [], perm: [], band, diag, bw, scale };
}

function solveBanded(f: Factorized, b: number[]): number[] {
  const { n, band, diag, bw } = f;
  const y = new Array<number>(n).fill(0);
  for (let i = 0; i < n; i += 1) {
    let s = b[i];
    const bi = band[i];
    for (let m = 1; m < bi.length; m += 1) s -= bi[m] * y[i - m];
    y[i] = s;
  }
  const x = new Array<number>(n).fill(0);
  for (let i = n - 1; i >= 0; i -= 1) {
    let s = y[i] / diag[i];
    const upper = Math.min(bw, n - 1 - i);
    for (let m = 1; m <= upper; m += 1) s -= band[i + m][m] * x[i + m];
    x[i] = s;
  }
  return x;
}

/** Factorize a symmetric square matrix for repeated solves. */
export function factorize(a: number[][], pivotTol = 1e-12, bandwidth?: number): Factorized {
  const n = a.length;
  if (n === 0) {
    return { n: 0, kind: 'dense', lu: [], perm: [], band: [], diag: [], bw: 0, scale: 1 };
  }
  const bw = bandwidth ?? bandwidthOf(a);
  if (n <= 80 || bw * 2 > n) return factorDense(a, pivotTol);
  return factorBanded(a, bw, pivotTol);
}

export function solveFactored(f: Factorized, b: number[]): number[] {
  if (f.n === 0) return [];
  return f.kind === 'dense' ? solveDense(f, b) : solveBanded(f, b);
}
