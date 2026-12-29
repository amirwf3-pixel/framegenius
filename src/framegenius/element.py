"""Element-level matrices for 2D frame and truss members (direct stiffness method).

Local degrees of freedom of an element are ordered as
``[u_i, v_i, θ_i, u_j, v_j, θ_j]`` where ``u`` is axial along local ``x'`` and
``v`` is transverse along local ``y'``.

Member loads are represented in local axes as a set of :class:`Trapezoid`
pieces (uniform, partial or trapezoidal distributed loads) and
:class:`PointForce` pieces (concentrated forces at a distance ``a`` from end
``i``).  Equivalent nodal loads use the consistent shape-function integrals;
internal forces follow from exact equilibrium of the segment ``[0, x]``.
"""

from __future__ import annotations

import math
from bisect import bisect_right
from dataclasses import dataclass
from functools import lru_cache
from typing import Sequence

from .linalg import solve_linear

DOF = 6
Matrix = list[list[float]]
Vector = list[float]

_GAUSS3_XI = (-math.sqrt(3.0 / 5.0), 0.0, math.sqrt(3.0 / 5.0))
_GAUSS3_W = (5.0 / 9.0, 8.0 / 9.0, 5.0 / 9.0)


@dataclass(frozen=True)
class Trapezoid:
    """Linearly varying local load on ``[a, b]``: ``(wx1, wy1)`` at ``a`` to ``(wx2, wy2)`` at ``b``."""

    a: float
    b: float
    wx1: float
    wx2: float
    wy1: float
    wy2: float


@dataclass(frozen=True)
class PointForce:
    """Concentrated local force ``(px, py)`` at distance ``a`` from end ``i``."""

    a: float
    px: float
    py: float


@dataclass(frozen=True)
class LocalLoads:
    distributed: tuple[Trapezoid, ...] = ()
    points: tuple[PointForce, ...] = ()


EMPTY_LOADS = LocalLoads()


def zeros(rows: int, cols: int) -> Matrix:
    return [[0.0] * cols for _ in range(rows)]


def direction(xi: float, yi: float, xj: float, yj: float) -> tuple[float, float, float]:
    """Return ``(L, c, s)`` for a member from ``(xi, yi)`` to ``(xj, yj)``."""
    dx = xj - xi
    dy = yj - yi
    length = (dx * dx + dy * dy) ** 0.5
    if length <= 1e-12:
        raise ValueError("zero-length element")
    return length, dx / length, dy / length


def local_frame_stiffness(E: float, A: float, I: float, L: float) -> Matrix:
    """6x6 elastic stiffness matrix of a 2D frame element in local axes."""
    ea = E * A / L
    eiz = E * I / L**3
    k = zeros(DOF, DOF)
    # axial
    k[0][0] = k[3][3] = ea
    k[0][3] = k[3][0] = -ea
    # transverse + bending
    k[1][1] = k[4][4] = 12.0 * eiz
    k[1][4] = k[4][1] = -12.0 * eiz
    k[1][2] = k[2][1] = 6.0 * eiz * L
    k[1][5] = k[5][1] = 6.0 * eiz * L
    k[2][4] = k[4][2] = -6.0 * eiz * L
    k[4][5] = k[5][4] = -6.0 * eiz * L
    k[2][2] = k[5][5] = 4.0 * eiz * L * L
    k[2][5] = k[5][2] = 2.0 * eiz * L * L
    return k


def local_truss_stiffness(E: float, A: float, L: float) -> Matrix:
    """6x6 stiffness matrix of a 2D truss element (axial action only)."""
    ea = E * A / L
    k = zeros(DOF, DOF)
    k[0][0] = k[3][3] = ea
    k[0][3] = k[3][0] = -ea
    return k


def transformation(c: float, s: float) -> Matrix:
    """Rotation matrix ``T`` with ``d_local = T d_global``."""
    r = [[c, s, 0.0], [-s, c, 0.0], [0.0, 0.0, 1.0]]
    t = zeros(DOF, DOF)
    for block in (0, 3):
        for a in range(3):
            for b in range(3):
                t[block + a][block + b] = r[a][b]
    return t


def matmul(a: Matrix, b: Matrix) -> Matrix:
    n, m, p = len(a), len(b), len(b[0])
    out = zeros(n, p)
    for r in range(n):
        row = out[r]
        for k in range(m):
            aik = a[r][k]
            if aik == 0.0:
                continue
            bk = b[k]
            for c in range(p):
                row[c] += aik * bk[c]
    return out


def transpose(a: Matrix) -> Matrix:
    return [list(row) for row in zip(*a)]


def matvec(a: Matrix, x: Vector) -> Vector:
    return [sum(a[r][c] * x[c] for c in range(len(x))) for r in range(len(a))]


def _shape_transverse(xi: float, L: float) -> tuple[float, float, float, float]:
    t2 = xi * xi
    t3 = t2 * xi
    n2 = 1.0 - 3.0 * t2 + 2.0 * t3
    n3 = L * (xi - 2.0 * t2 + t3)
    n5 = 3.0 * t2 - 2.0 * t3
    n6 = L * (-t2 + t3)
    return n2, n3, n5, n6


def trapezoid_equivalent_load(
    wx1: float, wx2: float, wy1: float, wy2: float, a: float, b: float, L: float
) -> Vector:
    """Consistent local nodal load vector for a trapezoidal load on ``[a, b]``.

    Three-point Gauss–Legendre quadrature is exact for the degree-4 integrands
    ``q(x)·N(x)``.  A uniform full-span load reduces to
    ``[wx·L/2, wy·L/2, wy·L²/12, wx·L/2, wy·L/2, −wy·L²/12]``.
    """
    q = [0.0] * DOF
    if b <= a or L <= 0.0:
        return q
    half = 0.5 * (b - a)
    mid = 0.5 * (a + b)
    span = b - a
    for xi_g, w_g in zip(_GAUSS3_XI, _GAUSS3_W):
        x = mid + half * xi_g
        t = (x - a) / span
        wx = wx1 + (wx2 - wx1) * t
        wy = wy1 + (wy2 - wy1) * t
        jac = half * w_g
        xi = x / L
        n1 = 1.0 - xi
        n4 = xi
        n2, n3, n5, n6 = _shape_transverse(xi, L)
        q[0] += jac * wx * n1
        q[1] += jac * wy * n2
        q[2] += jac * wy * n3
        q[3] += jac * wx * n4
        q[4] += jac * wy * n5
        q[5] += jac * wy * n6
    return q


def point_equivalent_load(px: float, py: float, a: float, L: float) -> Vector:
    """Consistent local nodal load vector for a point force at distance ``a``."""
    xi = a / L
    n1 = 1.0 - xi
    n4 = xi
    n2, n3, n5, n6 = _shape_transverse(xi, L)
    return [px * n1, py * n2, py * n3, px * n4, py * n5, py * n6]


def equivalent_load(loads: LocalLoads, L: float) -> Vector:
    """Sum of consistent local nodal loads for all pieces in ``loads``."""
    q = [0.0] * DOF
    for tr in loads.distributed:
        part = trapezoid_equivalent_load(tr.wx1, tr.wx2, tr.wy1, tr.wy2, tr.a, tr.b, L)
        for i in range(DOF):
            q[i] += part[i]
    for pf in loads.points:
        part = point_equivalent_load(pf.px, pf.py, pf.a, L)
        for i in range(DOF):
            q[i] += part[i]
    return q


def fixed_end_forces_from_loads(loads: LocalLoads, L: float) -> Vector:
    """Forces applied by fully fixed ends onto the member (``−equivalent_load``)."""
    return [-v for v in equivalent_load(loads, L)]


def local_equivalent_load(wlx: float, wly: float, L: float) -> Vector:
    """Consistent nodal load vector (local) for a uniform full-span load."""
    l2 = L * L
    return [
        wlx * L / 2.0,
        wly * L / 2.0,
        wly * l2 / 12.0,
        wlx * L / 2.0,
        wly * L / 2.0,
        -wly * l2 / 12.0,
    ]


def fixed_end_forces(wlx: float, wly: float, L: float) -> Vector:
    """Forces applied by fully fixed ends onto the member under a uniform local load."""
    return [-v for v in local_equivalent_load(wlx, wly, L)]


def _dot(a: Vector, b: Vector) -> float:
    return sum(u * v for u, v in zip(a, b))


def inverse_small(a: Matrix) -> Matrix:
    """Invert a 1x1 or 2x2 matrix (release condensation only needs those)."""
    n = len(a)
    inv: Matrix = [[0.0] * n for _ in range(n)]
    for col in range(n):
        e = [1.0 if row == col else 0.0 for row in range(n)]
        solved = solve_linear(a, e)
        for row in range(n):
            inv[row][col] = solved[row]
    return inv


def condense_releases(
    k: Matrix, f_fixed: Vector, released: tuple[int, ...]
) -> tuple[Matrix, Vector, Matrix, Matrix, Vector]:
    """Statically condense the released local DOFs out of ``k`` and ``f_fixed``.

    Returns ``(k_cond_full, f_cond_full, k_rc, k_rr, f_r)`` where the first two
    are 6x6 / length-6 arrays with zeros in the released positions, and the last
    three allow recovering the released displacements:
    ``d_r = -k_rr⁻¹ (k_rc d_c + f_r)``.
    """
    kept = [d for d in range(DOF) if d not in released]
    rel = list(released)
    k_rr = [[k[a][b] for b in rel] for a in rel]
    k_rc = [[k[a][b] for b in kept] for a in rel]
    k_cr = [[k[a][b] for b in rel] for a in kept]
    k_cc = [[k[a][b] for b in kept] for a in kept]
    f_c = [f_fixed[a] for a in kept]
    f_r = [f_fixed[a] for a in rel]

    inv_rr = inverse_small(k_rr)
    k_cr_inv = matmul(k_cr, inv_rr)  # kept x released
    k_cond = zeros(DOF, DOF)
    f_cond = [0.0] * DOF
    for a_idx, a in enumerate(kept):
        f_cond[a] = f_c[a_idx] - _dot(k_cr_inv[a_idx], f_r)
        for b_idx, b in enumerate(kept):
            val = k_cc[a_idx][b_idx]
            for r in range(len(rel)):
                val -= k_cr_inv[a_idx][r] * k_rc[r][b_idx]
            k_cond[a][b] = val
    return k_cond, f_cond, k_rc, k_rr, f_r


def recover_released(
    k_rc: Matrix, k_rr: Matrix, f_r: Vector, d_kept_full: Vector, released: tuple[int, ...]
) -> Vector:
    """Compute the released local displacements ``d_r`` and return the full 6-vector."""
    kept = [d for d in range(DOF) if d not in released]
    rel = list(released)
    d_c = [d_kept_full[a] for a in kept]
    rhs = [_dot(k_rc[r], d_c) + f_r[r] for r in range(len(rel))]
    inv_rr = inverse_small(k_rr)
    d_r = [-_dot(inv_rr[r], rhs) for r in range(len(rel))]
    full = list(d_kept_full)
    for idx, d in enumerate(rel):
        full[d] = d_r[idx]
    return full


def _trapezoid_cumulative(tr: Trapezoid, x: float) -> tuple[float, float, float]:
    """Return ``(∫₀ˣ wx dt, ∫₀ˣ wy dt, ∫₀ˣ wy(t)·(x−t) dt)`` for one trapezoid."""
    if x <= tr.a:
        return 0.0, 0.0, 0.0
    h = tr.b - tr.a
    if h <= 0.0:
        return 0.0, 0.0, 0.0
    kx = (tr.wx2 - tr.wx1) / h
    ky = (tr.wy2 - tr.wy1) / h
    if x <= tr.b:
        s = x - tr.a
        ix = tr.wx1 * s + 0.5 * kx * s * s
        iy = tr.wy1 * s + 0.5 * ky * s * s
        r = 0.5 * tr.wy1 * s * s + ky * s * s * s / 6.0
        return ix, iy, r
    ix_b = tr.wx1 * h + 0.5 * kx * h * h
    iy_b = tr.wy1 * h + 0.5 * ky * h * h
    r_b = 0.5 * tr.wy1 * h * h + ky * h * h * h / 6.0
    return ix_b, iy_b, r_b + (x - tr.b) * iy_b


def internal_forces_from_loads(f_local: Vector, loads: LocalLoads, x: float) -> tuple[float, float, float]:
    """Internal axial, shear and bending moment at station ``x`` from end ``i``.

    ``f_local`` holds the end forces applied by the nodes onto the member
    (local axes).  Returns ``(N, V, M)`` with tension positive, sagging
    moment positive and shear positive such that ``dM/dx = V``.
    """
    n_i, v_i, m_i = f_local[0], f_local[1], f_local[2]
    px = 0.0
    qy = 0.0
    r = 0.0
    for tr in loads.distributed:
        ix, iy, rr = _trapezoid_cumulative(tr, x)
        px += ix
        qy += iy
        r += rr
    for pf in loads.points:
        if x >= pf.a:
            px += pf.px
            qy += pf.py
            r += pf.py * (x - pf.a)
    axial = -(n_i + px)
    shear = v_i + qy
    moment = -m_i + v_i * x + r
    return axial, shear, moment


def _poly_interp(xs: Sequence[float], ys: Sequence[float]) -> list[float]:
    """Monomial coefficients of the polynomial through ``(xs[i], ys[i])``."""
    n = len(xs)
    coeffs = [0.0] * n
    for i in range(n):
        basis = [1.0]
        denom = 1.0
        for j in range(n):
            if j == i:
                continue
            denom *= xs[i] - xs[j]
            nxt = [0.0] * (len(basis) + 1)
            for k, c in enumerate(basis):
                nxt[k] -= xs[j] * c
                nxt[k + 1] += c
            basis = nxt
        scale = ys[i] / denom
        for k, c in enumerate(basis):
            coeffs[k] += scale * c
    return coeffs


@dataclass(frozen=True)
class ParticularSolution:
    """Piecewise-polynomial particular solution for member loads.

    On each interval between load breakpoints, ``N_p`` is at most quadratic and
    ``M_p`` at most cubic in the local coordinate ``s = x - x0``.  The axial and
    transverse displacements are their exact integrals:
    ``u_p(x) = ∫₀ˣ N_p/(EA) dt`` and ``v_p(x) = ∫₀ˣ (x−t) M_p/(EI) dt``.
    """

    L: float
    E: float
    A: float
    I: float
    breaks: tuple[float, ...]
    intervals: tuple[
        tuple[
            float,
            float,
            tuple[float, float, float],
            tuple[float, float, float, float],
            float,
            float,
            float,
        ],
        ...,
    ]

    def evaluate(self, x: float) -> tuple[float, float]:
        if x <= 0.0 or not self.intervals:
            return 0.0, 0.0
        if x > self.L:
            x = self.L
        idx = bisect_right(self.breaks, x) - 1
        if idx < 0:
            idx = 0
        elif idx >= len(self.intervals):
            idx = len(self.intervals) - 1
        x0, _x1, nc, mc, u0, a0, b0 = self.intervals[idx]
        s = x - x0
        s2 = s * s
        s3 = s2 * s
        s4 = s3 * s
        s5 = s4 * s
        n0, n1, n2 = nc
        m0, m1, m2, m3 = mc
        int_n = n0 * s + n1 * s2 / 2.0 + n2 * s3 / 3.0
        int_m = m0 * s + m1 * s2 / 2.0 + m2 * s3 / 3.0 + m3 * s4 / 4.0
        int_tm = m0 * s2 / 2.0 + m1 * s3 / 3.0 + m2 * s4 / 4.0 + m3 * s5 / 5.0
        u = u0 + int_n / (self.E * self.A)
        a = a0 + int_m
        b = b0 + x0 * int_m + int_tm
        v = (x * a - b) / (self.E * self.I)
        return u, v


def _build_particular_solution(
    loads: LocalLoads,
    L: float,
    E: float,
    A: float,
    I: float,
    f_fixed: Vector | None,
) -> ParticularSolution:
    if not loads.distributed and not loads.points:
        return ParticularSolution(L, E, A, I, (0.0, L), ())
    if f_fixed is None:
        f_fixed = fixed_end_forces_from_loads(loads, L)
    pts = {0.0, L}
    for tr in loads.distributed:
        if 0.0 < tr.a < L:
            pts.add(tr.a)
        if 0.0 < tr.b < L:
            pts.add(tr.b)
    for pf in loads.points:
        if 0.0 < pf.a < L:
            pts.add(pf.a)
    raw = sorted(pts)
    tol = 1e-12 * max(L, 1.0)
    breaks = [raw[0]]
    for x in raw[1:]:
        if x - breaks[-1] > tol:
            breaks.append(x)
    intervals: list[
        tuple[
            float,
            float,
            tuple[float, float, float],
            tuple[float, float, float, float],
            float,
            float,
            float,
        ]
    ] = []
    u0 = a0 = b0 = 0.0
    for x0, x1 in zip(breaks, breaks[1:]):
        h = x1 - x0
        s_n = (0.25 * h, 0.5 * h, 0.75 * h)
        n_vals = [internal_forces_from_loads(f_fixed, loads, x0 + s)[0] for s in s_n]
        nc = _poly_interp(s_n, n_vals)
        s_m = (0.2 * h, 0.4 * h, 0.6 * h, 0.8 * h)
        m_vals = [internal_forces_from_loads(f_fixed, loads, x0 + s)[2] for s in s_m]
        mc = _poly_interp(s_m, m_vals)
        intervals.append(
            (x0, x1, (nc[0], nc[1], nc[2]), (mc[0], mc[1], mc[2], mc[3]), u0, a0, b0)
        )
        n0, n1, n2 = nc
        m0, m1, m2, m3 = mc
        h2 = h * h
        h3 = h2 * h
        h4 = h3 * h
        h5 = h4 * h
        int_n = n0 * h + n1 * h2 / 2.0 + n2 * h3 / 3.0
        int_m = m0 * h + m1 * h2 / 2.0 + m2 * h3 / 3.0 + m3 * h4 / 4.0
        int_tm = m0 * h2 / 2.0 + m1 * h3 / 3.0 + m2 * h4 / 4.0 + m3 * h5 / 5.0
        u0 += int_n / (E * A)
        a0 += int_m
        b0 += x0 * int_m + int_tm
    return ParticularSolution(L, E, A, I, tuple(breaks), tuple(intervals))


@lru_cache(maxsize=4096)
def particular_solution(
    loads: LocalLoads, L: float, E: float, A: float, I: float
) -> ParticularSolution:
    """Cached particular solution for a member load pattern."""
    return _build_particular_solution(loads, L, E, A, I, None)


def particular_displacements(
    loads: LocalLoads,
    L: float,
    E: float,
    A: float,
    I: float,
    x: float,
    f_fixed: Vector | None = None,
) -> tuple[float, float]:
    """Axial and transverse displacement at ``x`` caused by member loads.

    The member is fixed at both ends (zero end displacements and rotations);
    the particular solution follows from ``u'' = N/(EA)`` and ``v'' = M/(EI)``
    with the fixed-end internal forces.  The piecewise-polynomial solution is
    built once per load pattern and evaluated in O(1) at any ``x``.
    """
    if x <= 0.0 or (not loads.distributed and not loads.points):
        return 0.0, 0.0
    if f_fixed is None:
        return particular_solution(loads, L, E, A, I).evaluate(x)
    return _build_particular_solution(loads, L, E, A, I, f_fixed).evaluate(x)


def internal_forces(
    f_local: Vector, wlx: float, wly: float, L: float, x: float
) -> tuple[float, float, float]:
    """Internal forces for a uniform full-span local load (legacy helper)."""
    loads = LocalLoads(distributed=(Trapezoid(0.0, L, wlx, wlx, wly, wly),))
    return internal_forces_from_loads(f_local, loads, x)


def load_breakpoints(loads: LocalLoads, L: float) -> list[float]:
    """Station positions where the internal-force diagram can change slope or jump."""
    pts: list[float] = [0.0, L]
    eps = 1e-6 * max(L, 1.0)
    for tr in loads.distributed:
        if 0.0 < tr.a < L:
            pts.append(tr.a)
        if 0.0 < tr.b < L:
            pts.append(tr.b)
    for pf in loads.points:
        if 0.0 < pf.a < L:
            pts.append(pf.a)
            if pf.a - eps > 0.0:
                pts.append(pf.a - eps)
    return pts


def zero_shear_points(f_local: Vector, loads: LocalLoads, L: float) -> list[float]:
    """Exact interior positions where the shear force vanishes (moment extrema).

    Between consecutive load breakpoints the shear is at most quadratic in ``x``;
    it is interpolated from three interior samples and its roots are solved
    analytically.  Adding these positions to the station grid makes reported
    peak moments exact rather than grid-limited.
    """
    breaks = {0.0, L}
    for tr in loads.distributed:
        if 0.0 < tr.a < L:
            breaks.add(tr.a)
        if 0.0 < tr.b < L:
            breaks.add(tr.b)
    for pf in loads.points:
        if 0.0 < pf.a < L:
            breaks.add(pf.a)
    xs = sorted(breaks)
    out: list[float] = []
    for x0, x1 in zip(xs, xs[1:]):
        h = x1 - x0
        if h <= 1e-12:
            continue
        d = h / 4.0
        v1 = internal_forces_from_loads(f_local, loads, x0 + d)[1]
        v2 = internal_forces_from_loads(f_local, loads, x0 + 2.0 * d)[1]
        v3 = internal_forces_from_loads(f_local, loads, x0 + 3.0 * d)[1]
        a_coef = (v3 - 2.0 * v2 + v1) / (2.0 * d * d)
        b_coef = (v3 - v1 - 8.0 * a_coef * d * d) / (2.0 * d)
        c_coef = v2 - 4.0 * a_coef * d * d - 2.0 * b_coef * d
        roots: list[float] = []
        if abs(a_coef) < 1e-12 * max(1.0, abs(b_coef)):
            if abs(b_coef) > 1e-12:
                roots.append(-c_coef / b_coef)
        else:
            disc = b_coef * b_coef - 4.0 * a_coef * c_coef
            if disc >= 0.0:
                sq = math.sqrt(disc)
                roots.append((-b_coef - sq) / (2.0 * a_coef))
                roots.append((-b_coef + sq) / (2.0 * a_coef))
        for u in roots:
            if 1e-9 * h < u < h * (1.0 - 1e-9):
                out.append(x0 + u)
    return out


def station_grid(
    L: float, count: int, loads_list: Sequence[LocalLoads], extra: Sequence[float] = ()
) -> list[float]:
    """Common station positions for one member across all load cases."""
    n = max(2, count)
    xs = [L * idx / (n - 1) for idx in range(n)]
    for loads in loads_list:
        xs.extend(load_breakpoints(loads, L))
    xs.extend(extra)
    clamped = [min(max(x, 0.0), L) for x in xs]
    clamped.sort()
    tol = 1e-9 * max(L, 1.0)
    uniq: list[float] = []
    for x in clamped:
        if not uniq or x - uniq[-1] > tol:
            uniq.append(x)
    if uniq[0] > tol:
        uniq.insert(0, 0.0)
    else:
        uniq[0] = 0.0
    if L - uniq[-1] > tol:
        uniq.append(L)
    else:
        uniq[-1] = L
    return uniq


def sample_at(
    f_local: Vector, loads: LocalLoads, xs: Sequence[float]
) -> list[tuple[float, float, float, float]]:
    """Return ``[(x, N, V, M), ...]`` at the given station positions."""
    out: list[tuple[float, float, float, float]] = []
    for x in xs:
        axial, shear, moment = internal_forces_from_loads(f_local, loads, x)
        out.append((x, axial, shear, moment))
    return out


def sample_stations(
    f_local: Vector, wlx: float, wly: float, L: float, count: int
) -> list[tuple[float, float, float, float]]:
    """Return ``[(x, N, V, M), ...]`` for a uniform full-span load (legacy helper)."""
    loads = LocalLoads(distributed=(Trapezoid(0.0, L, wlx, wlx, wly, wly),))
    xs = station_grid(L, count, [loads])
    return sample_at(f_local, loads, xs)


def shape_functions(xi: float) -> tuple[float, float, float, float, float, float]:
    """Hermite beam shape functions at ``ξ = x / L`` for ``[u, v, θ, u, v, θ]``."""
    t = xi
    t2 = t * t
    t3 = t2 * t
    return (1.0 - t, 1.0 - 3.0 * t2 + 2.0 * t3, t - 2.0 * t2 + t3, t, 3.0 * t2 - 2.0 * t3, -t2 + t3)
