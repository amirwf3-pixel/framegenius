"""Element-level matrices for 2D frame and truss members (direct stiffness method).

Local degrees of freedom of an element are ordered as
``[u_i, v_i, θ_i, u_j, v_j, θ_j]`` where ``u`` is axial along local ``x'`` and
``v`` is transverse along local ``y'``.
"""

from __future__ import annotations

from .linalg import solve_linear

DOF = 6
Matrix = list[list[float]]
Vector = list[float]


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


def local_equivalent_load(wlx: float, wly: float, L: float) -> Vector:
    """Consistent nodal load vector (local) that replaces a uniform load over the member.

    A uniform load ``(wlx, wly)`` acting along the member produces the same nodal
    displacements and end forces as the fixed-end forces reversed::

        q = [wlx·L/2, wly·L/2,  wly·L²/12,  wlx·L/2, wly·L/2, -wly·L²/12]
    """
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


def internal_forces(
    f_local: Vector, wlx: float, wly: float, L: float, x: float
) -> tuple[float, float, float]:
    """Internal axial, shear and bending moment at station ``x`` from end ``i``.

    ``f_local`` holds the end forces applied by the nodes onto the member
    (local axes).  Returns ``(N, V, M)`` with tension positive and sagging
    moment positive.
    """
    n_i, v_i, m_i = f_local[0], f_local[1], f_local[2]
    axial = -(n_i + wlx * x)
    shear = -(v_i + wly * x)
    moment = -m_i + v_i * x + wly * x * x / 2.0
    return axial, shear, moment


def sample_stations(
    f_local: Vector, wlx: float, wly: float, L: float, count: int
) -> list[tuple[float, float, float, float]]:
    """Return ``[(x, N, V, M), ...]`` at ``count`` evenly spaced stations including both ends."""
    if count < 2:
        count = 2
    out: list[tuple[float, float, float, float]] = []
    for idx in range(count):
        x = L * idx / (count - 1)
        axial, shear, moment = internal_forces(f_local, wlx, wly, L, x)
        out.append((x, axial, shear, moment))
    return out


def shape_functions(xi: float) -> tuple[float, float, float, float, float, float]:
    """Hermite beam shape functions at ``ξ = x / L`` for ``[u, v, θ, u, v, θ]``."""
    t = xi
    t2 = t * t
    t3 = t2 * t
    return (1.0 - t, 1.0 - 3.0 * t2 + 2.0 * t3, t - 2.0 * t2 + t3, t, 3.0 * t2 - 2.0 * t3, -t2 + t3)
