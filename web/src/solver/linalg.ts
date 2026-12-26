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
