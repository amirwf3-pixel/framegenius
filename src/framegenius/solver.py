"""Linear-elastic 2D frame and truss analysis by the direct stiffness method."""

from __future__ import annotations

from dataclasses import dataclass

from .element import (
    DOF,
    Matrix,
    Vector,
    condense_releases,
    direction,
    fixed_end_forces,
    local_frame_stiffness,
    local_truss_stiffness,
    matvec,
    recover_released,
    sample_stations,
    transformation,
    transpose,
)
from .linalg import SingularMatrixError, solve_linear
from .model import Element, Model, Node


class AnalysisError(RuntimeError):
    """Raised when the structure cannot be solved (for example, it is a mechanism)."""


@dataclass(frozen=True)
class Station:
    x: float
    axial: float
    shear: float
    moment: float


@dataclass(frozen=True)
class NodeResult:
    node: int
    x: float
    y: float
    ux: float
    uy: float
    rz: float
    rx: float
    ry: float
    rm: float
    restrained: tuple[bool, bool, bool]


@dataclass(frozen=True)
class MemberResult:
    element: int
    kind: str
    length: float
    angle: float
    axial_i: float
    shear_i: float
    moment_i: float
    axial_j: float
    shear_j: float
    moment_j: float
    local_displacements: tuple[float, float, float, float, float, float]
    node_forces: tuple[float, float, float, float, float, float]
    stations: tuple[Station, ...]


@dataclass(frozen=True)
class Equilibrium:
    sum_fx: float
    sum_fy: float
    sum_mz: float
    residual: float
    ok: bool


@dataclass(frozen=True)
class AnalysisResult:
    model: Model
    nodes: tuple[NodeResult, ...]
    members: tuple[MemberResult, ...]
    equilibrium: Equilibrium
    max_displacement: float
    max_rotation: float
    max_moment: float
    max_shear: float
    max_axial: float
    inactive_dofs: tuple[str, ...]


@dataclass(frozen=True)
class _ElementCache:
    element: Element
    length: float
    c: float
    s: float
    T: Matrix
    k_local: Matrix
    f_fixed: Vector
    released: tuple[int, ...]
    k_rc: Matrix
    k_rr: Matrix
    f_r: Vector
    wlx: float
    wly: float
    dofs: tuple[int, ...]


_DOF_NAMES = ("ux", "uy", "rz")


def _assemble(
    model: Model,
    node_index: dict[int, int],
    node_map: dict[int, Node],
    ndof: int,
    dloads: dict[int, tuple[float, float]],
) -> tuple[list[list[float]], list[float], list[_ElementCache]]:
    K: list[list[float]] = [[0.0] * ndof for _ in range(ndof)]
    F: list[float] = [0.0] * ndof
    caches: list[_ElementCache] = []

    for load in model.nodal_loads:
        k = node_index[load.node]
        F[3 * k] += load.fx
        F[3 * k + 1] += load.fy
        F[3 * k + 2] += load.mz

    for el in model.elements:
        ni = node_map[el.i]
        nj = node_map[el.j]
        L, c, s = direction(ni.x, ni.y, nj.x, nj.y)
        T = transformation(c, s)
        wx, wy = dloads.get(el.id, (0.0, 0.0))
        wlx = c * wx + s * wy
        wly = -s * wx + c * wy

        if el.is_truss:
            k_local = local_truss_stiffness(el.E, el.A, L)
            f_fixed = [0.0] * DOF
            released: tuple[int, ...] = ()
            k_eff = k_local
            f_cond = list(f_fixed)
            k_rc: Matrix = []
            k_rr: Matrix = []
            f_r: Vector = []
        else:
            k_local = local_frame_stiffness(el.E, el.A, el.I, L)
            f_fixed = fixed_end_forces(wlx, wly, L)
            released = tuple(d for d, flag in ((2, el.hinge_i), (5, el.hinge_j)) if flag)
            if released:
                k_eff, f_cond, k_rc, k_rr, f_r = condense_releases(k_local, f_fixed, released)
            else:
                k_eff = k_local
                f_cond = list(f_fixed)
                k_rc, k_rr, f_r = [], [], []

        # K_global = Tᵀ · k_eff · T ;  equivalent nodal loads q_global = -Tᵀ · f_cond
        k_glob = _matmul_tt(k_eff, T)
        q_glob = [-v for v in matvec(transpose(T), f_cond)]
        dofs = (
            3 * node_index[el.i],
            3 * node_index[el.i] + 1,
            3 * node_index[el.i] + 2,
            3 * node_index[el.j],
            3 * node_index[el.j] + 1,
            3 * node_index[el.j] + 2,
        )
        for a in range(DOF):
            fa = dofs[a]
            F[fa] += q_glob[a]
            row = K[fa]
            ka = k_glob[a]
            for b in range(DOF):
                row[dofs[b]] += ka[b]

        caches.append(
            _ElementCache(
                element=el,
                length=L,
                c=c,
                s=s,
                T=T,
                k_local=k_local,
                f_fixed=f_fixed,
                released=released,
                k_rc=k_rc,
                k_rr=k_rr,
                f_r=f_r,
                wlx=wlx,
                wly=wly,
                dofs=dofs,
            )
        )
    return K, F, caches


def _matmul_tt(k: Matrix, t: Matrix) -> Matrix:
    """Return ``Tᵀ · k · T`` for a symmetric 6x6 ``k`` and rotation ``T``."""
    kt = [[0.0] * DOF for _ in range(DOF)]
    for r in range(DOF):
        for c in range(DOF):
            s = 0.0
            for m in range(DOF):
                if k[r][m] != 0.0:
                    s += k[r][m] * t[m][c]
            kt[r][c] = s
    out = [[0.0] * DOF for _ in range(DOF)]
    for r in range(DOF):
        for c in range(DOF):
            s = 0.0
            for m in range(DOF):
                if t[m][r] != 0.0:
                    s += t[m][r] * kt[m][c]
            out[r][c] = s
    return out


def analyze(model: Model, stations: int = 33) -> AnalysisResult:
    """Solve a linear-elastic 2D frame/truss model and return displacements and forces."""
    if not model.nodes:
        raise AnalysisError("model has no nodes")
    if not model.elements:
        raise AnalysisError("model has no elements")

    node_ids = [n.id for n in model.nodes]
    node_index = {nid: k for k, nid in enumerate(node_ids)}
    node_map = {n.id: n for n in model.nodes}
    ndof = 3 * len(node_ids)

    dloads: dict[int, tuple[float, float]] = {}
    for dl in model.distributed_loads:
        prev = dloads.get(dl.element, (0.0, 0.0))
        dloads[dl.element] = (prev[0] + dl.wx, prev[1] + dl.wy)

    K, F, caches = _assemble(model, node_index, node_map, ndof, dloads)

    fixed = [False] * ndof
    for sup in model.supports:
        k = node_index[sup.node]
        fixed[3 * k] = fixed[3 * k] or sup.ux
        fixed[3 * k + 1] = fixed[3 * k + 1] or sup.uy
        fixed[3 * k + 2] = fixed[3 * k + 2] or sup.rz

    max_diag = max((abs(K[i][i]) for i in range(ndof)), default=0.0)
    if max_diag <= 0.0:
        raise AnalysisError("structure is unstable: the stiffness matrix is identically zero")
    diag_tol = 1e-10 * max_diag
    inactive = tuple(
        i for i in range(ndof) if not fixed[i] and abs(K[i][i]) <= diag_tol
    )
    active = [i for i in range(ndof) if not fixed[i] and abs(K[i][i]) > diag_tol]
    inactive_set = set(inactive)

    ka = [[K[r][c] for c in active] for r in active]
    fa = [F[r] for r in active]
    try:
        da = solve_linear(ka, fa)
    except SingularMatrixError as exc:
        dof = active[exc.pivot]
        node_id = node_ids[dof // 3]
        label = f"node {node_id} ({_DOF_NAMES[dof % 3]})"
        raise AnalysisError(
            f"structure is unstable: the stiffness matrix is singular (check supports near {label})"
        ) from exc

    d = [0.0] * ndof
    for idx, value in zip(active, da):
        d[idx] = value

    internal = [0.0] * ndof
    for r in range(ndof):
        restrained_row = fixed[r]
        if not restrained_row:
            continue
        s = 0.0
        row = K[r]
        for c in range(ndof):
            if row[c] != 0.0 and d[c] != 0.0:
                s += row[c] * d[c]
        internal[r] = s - F[r]

    node_results: list[NodeResult] = []
    for k, nid in enumerate(node_ids):
        node = node_map[nid]
        rx = internal[3 * k] if fixed[3 * k] else 0.0
        ry = internal[3 * k + 1] if fixed[3 * k + 1] else 0.0
        rm = internal[3 * k + 2] if fixed[3 * k + 2] else 0.0
        node_results.append(
            NodeResult(
                node=nid,
                x=node.x,
                y=node.y,
                ux=d[3 * k],
                uy=d[3 * k + 1],
                rz=d[3 * k + 2],
                rx=rx,
                ry=ry,
                rm=rm,
                restrained=(fixed[3 * k], fixed[3 * k + 1], fixed[3 * k + 2]),
            )
        )

    member_results: list[MemberResult] = []
    for cache in caches:
        el = cache.element
        d_el = [d[dof] for dof in cache.dofs]
        d_local_kept = matvec(cache.T, d_el)
        if cache.released:
            d_local = recover_released(
                cache.k_rc, cache.k_rr, cache.f_r, d_local_kept, cache.released
            )
        else:
            d_local = d_local_kept
        f_local = [a + b for a, b in zip(matvec(cache.k_local, d_local), cache.f_fixed)]
        f_global = matvec(transpose(cache.T), f_local)
        samples = sample_stations(f_local, cache.wlx, cache.wly, cache.length, stations)
        st = tuple(Station(x=x, axial=n, shear=v, moment=m) for x, n, v, m in samples)
        first, last = st[0], st[-1]
        member_results.append(
            MemberResult(
                element=el.id,
                kind=el.type,
                length=cache.length,
                angle=0.0 if cache.c == 0.0 and cache.s == 0.0 else _angle(cache.c, cache.s),
                axial_i=first.axial,
                shear_i=first.shear,
                moment_i=first.moment,
                axial_j=last.axial,
                shear_j=last.shear,
                moment_j=last.moment,
                local_displacements=(
                    d_local[0],
                    d_local[1],
                    d_local[2],
                    d_local[3],
                    d_local[4],
                    d_local[5],
                ),
                node_forces=(
                    f_global[0],
                    f_global[1],
                    f_global[2],
                    f_global[3],
                    f_global[4],
                    f_global[5],
                ),
                stations=st,
            )
        )

    equilibrium = _equilibrium_check(model, node_map, node_index, node_results, caches)

    max_disp = 0.0
    max_rot = 0.0
    for nr in node_results:
        mag = (nr.ux * nr.ux + nr.uy * nr.uy) ** 0.5
        max_disp = max(max_disp, mag)
        max_rot = max(max_rot, abs(nr.rz))

    max_moment = max((abs(s.moment) for m in member_results for s in m.stations), default=0.0)
    max_shear = max((abs(s.shear) for m in member_results for s in m.stations), default=0.0)
    max_axial = max((abs(s.axial) for m in member_results for s in m.stations), default=0.0)

    inactive_labels = tuple(
        f"node {node_ids[i // 3]}:{_DOF_NAMES[i % 3]}" for i in sorted(inactive_set)
    )
    return AnalysisResult(
        model=model,
        nodes=tuple(node_results),
        members=tuple(member_results),
        equilibrium=equilibrium,
        max_displacement=max_disp,
        max_rotation=max_rot,
        max_moment=max_moment,
        max_shear=max_shear,
        max_axial=max_axial,
        inactive_dofs=inactive_labels,
    )


def _angle(c: float, s: float) -> float:
    import math

    return math.atan2(s, c)


def _equilibrium_check(
    model: Model,
    node_map: dict[int, Node],
    node_index: dict[int, int],
    node_results: list[NodeResult],
    caches: list[_ElementCache],
) -> Equilibrium:
    sx = 0.0
    sy = 0.0
    sm = 0.0
    scale = 1.0

    def add_force(x: float, y: float, fx: float, fy: float, mz: float) -> None:
        nonlocal sx, sy, sm, scale
        sx += fx
        sy += fy
        sm += mz + x * fy - y * fx
        scale = max(scale, abs(fx), abs(fy), abs(mz))

    for load in model.nodal_loads:
        node = node_map[load.node]
        add_force(node.x, node.y, load.fx, load.fy, load.mz)
    for cache in caches:
        el = cache.element
        ni = node_map[el.i]
        nj = node_map[el.j]
        wx, wy = cache.c * cache.wlx - cache.s * cache.wly, cache.s * cache.wlx + cache.c * cache.wly
        if wx != 0.0 or wy != 0.0:
            rx, ry = wx * cache.length, wy * cache.length
            add_force(
                0.5 * (ni.x + nj.x), 0.5 * (ni.y + nj.y), rx, ry, 0.0
            )
    for nr in node_results:
        if nr.restrained[0] or nr.restrained[1] or nr.restrained[2]:
            add_force(nr.x, nr.y, nr.rx, nr.ry, nr.rm)

    residual = max(abs(sx), abs(sy), abs(sm) / max(scale, 1.0))
    relative = residual / scale
    return Equilibrium(
        sum_fx=sx,
        sum_fy=sy,
        sum_mz=sm,
        residual=residual,
        ok=relative <= 1e-6,
    )
