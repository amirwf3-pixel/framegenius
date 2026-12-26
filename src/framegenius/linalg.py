"""Small dense linear-algebra helpers (pure Python, no third-party dependencies)."""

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
