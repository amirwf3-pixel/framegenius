"""Small dense and banded linear-algebra helpers (pure Python, no third-party dependencies)."""

from __future__ import annotations


class SingularMatrixError(ArithmeticError):
    """Raised when a linear system is singular or numerically rank deficient."""

    def __init__(self, pivot: int) -> None:
        super().__init__(f"singular matrix at pivot {pivot}")
        self.pivot = pivot


def solve_linear(a: list[list[float]], b: list[float], pivot_tol: float = 1e-12) -> list[float]:
    """Solve ``a x = b`` by Gaussian elimination with partial pivoting."""
    n = len(b)
    if n == 0:
        return []
    if len(a) != n or any(len(row) != n for row in a):
        raise ValueError("matrix and right-hand side dimensions do not match")

    m = [list(row) + [b[i]] for i, row in enumerate(a)]
    scale = max((abs(v) for row in a for v in row), default=0.0) or 1.0

    for k in range(n):
        pivot_row = max(range(k, n), key=lambda r: abs(m[r][k]))
        if abs(m[pivot_row][k]) <= pivot_tol * scale:
            raise SingularMatrixError(k)
        if pivot_row != k:
            m[k], m[pivot_row] = m[pivot_row], m[k]
        piv = m[k][k]
        for r in range(k + 1, n):
            factor = m[r][k] / piv
            if factor == 0.0:
                continue
            m[r][k] = 0.0
            for c in range(k + 1, n + 1):
                m[r][c] -= factor * m[k][c]

    x = [0.0] * n
    for r in range(n - 1, -1, -1):
        s = m[r][n]
        for c in range(r + 1, n):
            s -= m[r][c] * x[c]
        x[r] = s / m[r][r]
    return x


def solve_multi(a: list[list[float]], b: list[list[float]], pivot_tol: float = 1e-12) -> list[list[float]]:
    """Solve ``a X = B`` for several right-hand sides; returns one column per RHS."""
    if not b:
        return []
    columns = [solve_linear(a, rhs, pivot_tol) for rhs in b]
    return columns


class Factorized:
    """Factorized linear system that can be solved repeatedly for many right-hand sides.

    Small systems (``n <= 80``) or systems with a wide bandwidth use a dense LU
    factorization with partial pivoting (identical to :func:`solve_linear`).
    Larger banded systems use an ``LDLᵀ`` factorization without pivoting, which
    is valid because the reduced stiffness matrix of a stable linear-elastic
    structure is symmetric positive definite.
    """

    def __init__(
        self,
        n: int,
        kind: str,
        *,
        lu: list[list[float]] | None = None,
        perm: list[int] | None = None,
        band: list[list[float]] | None = None,
        diag: list[float] | None = None,
        bw: int = 0,
        scale: float = 1.0,
    ) -> None:
        self.n = n
        self.kind = kind
        self.lu = lu if lu is not None else []
        self.perm = perm if perm is not None else []
        self.band = band if band is not None else []
        self.diag = diag if diag is not None else []
        self.bw = bw
        self.scale = scale


def bandwidth_of(a: list[list[float]]) -> int:
    """Half-bandwidth of a symmetric matrix stored densely."""
    n = len(a)
    bw = 0
    for i in range(n):
        row = a[i]
        for j in range(i):
            if row[j] != 0.0:
                bw = max(bw, i - j)
    return bw


def _factor_dense(a: list[list[float]], pivot_tol: float) -> Factorized:
    n = len(a)
    lu = [list(row) for row in a]
    perm = list(range(n))
    scale = max((abs(v) for row in a for v in row), default=0.0) or 1.0
    for k in range(n):
        pivot_row = max(range(k, n), key=lambda r: abs(lu[r][k]))
        if abs(lu[pivot_row][k]) <= pivot_tol * scale:
            raise SingularMatrixError(k)
        if pivot_row != k:
            lu[k], lu[pivot_row] = lu[pivot_row], lu[k]
            perm[k], perm[pivot_row] = perm[pivot_row], perm[k]
        piv = lu[k][k]
        row_k = lu[k]
        for r in range(k + 1, n):
            row_r = lu[r]
            factor = row_r[k] / piv
            if factor == 0.0:
                continue
            row_r[k] = factor
            for c in range(k + 1, n):
                row_r[c] -= factor * row_k[c]
    return Factorized(n=n, kind="dense", lu=lu, perm=perm, scale=scale)


def _solve_dense(f: Factorized, b: list[float]) -> list[float]:
    n = f.n
    lu = f.lu
    perm = f.perm
    y = [0.0] * n
    for i in range(n):
        s = b[perm[i]]
        row = lu[i]
        for j in range(i):
            s -= row[j] * y[j]
        y[i] = s
    x = [0.0] * n
    for i in range(n - 1, -1, -1):
        s = y[i]
        row = lu[i]
        for j in range(i + 1, n):
            s -= row[j] * x[j]
        x[i] = s / row[i]
    return x


def _factor_banded(a: list[list[float]], bw: int, pivot_tol: float) -> Factorized:
    n = len(a)
    scale = max((abs(v) for row in a for v in row), default=0.0) or 1.0
    band: list[list[float]] = [[0.0] * (min(i, bw) + 1) for i in range(n)]
    diag = [0.0] * n
    for j in range(n):
        s = a[j][j]
        bj = band[j]
        for m in range(1, len(bj)):
            l = bj[m]
            s -= l * l * diag[j - m]
        if s <= pivot_tol * scale:
            raise SingularMatrixError(j)
        diag[j] = s
        jmax = min(n - 1, j + bw)
        for i in range(j + 1, jmax + 1):
            bi = band[i]
            s = a[i][j]
            k0 = max(0, i - bw)
            for k in range(k0, j):
                s -= bi[i - k] * bj[j - k] * diag[k]
            bi[i - j] = s / diag[j]
    return Factorized(n=n, kind="banded", band=band, diag=diag, bw=bw, scale=scale)


def _solve_banded(f: Factorized, b: list[float]) -> list[float]:
    n = f.n
    band = f.band
    diag = f.diag
    bw = f.bw
    y = [0.0] * n
    for i in range(n):
        s = b[i]
        bi = band[i]
        for m in range(1, len(bi)):
            s -= bi[m] * y[i - m]
        y[i] = s
    x = [0.0] * n
    for i in range(n - 1, -1, -1):
        s = y[i] / diag[i]
        upper = min(bw, n - 1 - i)
        for m in range(1, upper + 1):
            s -= band[i + m][m] * x[i + m]
        x[i] = s
    return x


def factorize(
    a: list[list[float]], pivot_tol: float = 1e-12, bandwidth: int | None = None
) -> Factorized:
    """Factorize a symmetric square matrix for repeated solves."""
    n = len(a)
    if n == 0:
        return Factorized(n=0, kind="dense")
    if len(a) != n or any(len(row) != n for row in a):
        raise ValueError("matrix must be square")
    bw = bandwidth_of(a) if bandwidth is None else bandwidth
    if n <= 80 or bw * 2 > n:
        return _factor_dense(a, pivot_tol)
    return _factor_banded(a, bw, pivot_tol)


def solve_factored(f: Factorized, b: list[float]) -> list[float]:
    """Solve ``A x = b`` using a factorization returned by :func:`factorize`."""
    if f.n == 0:
        return []
    if f.kind == "dense":
        return _solve_dense(f, b)
    return _solve_banded(f, b)
