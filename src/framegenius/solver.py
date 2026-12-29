"""Linear-elastic 2D frame and truss analysis by the direct stiffness method.

The solver supports load cases, linear load combinations, envelopes, member
point loads, partial/trapezoidal distributed loads, support settlements and
inclined (rotated) supports.  The stiffness matrix is assembled and factorized
once; every load case is then solved with a single back-substitution and
combinations are obtained by exact linear superposition.
"""

from __future__ import annotations

import math
from dataclasses import dataclass

from .element import (
    DOF,
    EMPTY_LOADS,
    LocalLoads,
    Matrix,
    ParticularSolution,
    PointForce,
    Trapezoid,
    condense_releases,
    direction,
    fixed_end_forces_from_loads,
    local_frame_stiffness,
    local_truss_stiffness,
    matvec,
    particular_solution,
    recover_released,
    sample_at,
    shape_functions,
    station_grid,
    transformation,
    transpose,
    zero_shear_points,
)
from .linalg import Factorized, SingularMatrixError, factorize, solve_factored
from .model import (
    DEFAULT_LOAD_CASE,
    Combination,
    Element,
    Model,
    Node,
    Support,
    effective_load_cases,
)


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
    support_angle: float = 0.0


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
    loads: LocalLoads = EMPTY_LOADS


@dataclass(frozen=True)
class Equilibrium:
    sum_fx: float
    sum_fy: float
    sum_mz: float
    residual: float
    ok: bool
    scale: float = 1.0


@dataclass(frozen=True)
class Extreme:
    value: float
    element: int | None = None
    x: float | None = None
    node: int | None = None
    case: str = ""


@dataclass(frozen=True)
class Range:
    max: Extreme
    min: Extreme


@dataclass(frozen=True)
class Summary:
    moment: Range
    shear: Range
    axial: Range
    ux: Range
    uy: Range
    rz: Range
    displacement: Extreme
    rx: Range
    ry: Range
    rm: Range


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
    summary: Summary
    load_case: str = DEFAULT_LOAD_CASE
    kind: str = "case"
    factors: tuple[tuple[str, float], ...] = ()


@dataclass(frozen=True)
class EnvelopeStation:
    x: float
    axial_min: float
    axial_max: float
    shear_min: float
    shear_max: float
    moment_min: float
    moment_max: float


@dataclass(frozen=True)
class EnvelopeMember:
    element: int
    length: float
    axial_min: Extreme
    axial_max: Extreme
    shear_min: Extreme
    shear_max: Extreme
    moment_min: Extreme
    moment_max: Extreme
    stations: tuple[EnvelopeStation, ...]


@dataclass(frozen=True)
class EnvelopeNode:
    node: int
    ux_min: Extreme
    ux_max: Extreme
    uy_min: Extreme
    uy_max: Extreme
    rz_min: Extreme
    rz_max: Extreme


@dataclass(frozen=True)
class EnvelopeReaction:
    node: int
    rx_min: Extreme
    rx_max: Extreme
    ry_min: Extreme
    ry_max: Extreme
    rm_min: Extreme
    rm_max: Extreme


@dataclass(frozen=True)
class Envelope:
    sources: tuple[str, ...]
    members: tuple[EnvelopeMember, ...]
    nodes: tuple[EnvelopeNode, ...]
    reactions: tuple[EnvelopeReaction, ...]
    summary: Summary


@dataclass(frozen=True)
class CaseResult:
    name: str
    kind: str
    factors: tuple[tuple[str, float], ...]
    result: AnalysisResult


@dataclass(frozen=True)
class FullAnalysis:
    model: Model
    cases: tuple[CaseResult, ...]
    combinations: tuple[CaseResult, ...]
    envelope: Envelope

    @property
    def primary(self) -> AnalysisResult:
        return self.cases[0].result

    @property
    def results(self) -> tuple[CaseResult, ...]:
        return self.cases + self.combinations


@dataclass(frozen=True)
class MatrixStats:
    size: int
    nonzeros: int
    max_abs: float
    min_diag: float
    max_diag: float


@dataclass(frozen=True)
class TraceMember:
    element: int
    kind: str
    length: float
    axial_i: float
    shear_i: float
    moment_i: float
    axial_j: float
    shear_j: float
    moment_j: float
    f_local: tuple[float, float, float, float, float, float]
    f_global: tuple[float, float, float, float, float, float]


@dataclass(frozen=True)
class Trace:
    source: str
    kind: str
    factors: tuple[tuple[str, float], ...]
    ndof: int
    active_dofs: tuple[int, ...]
    restrained_dofs: tuple[int, ...]
    inactive_dofs: tuple[int, ...]
    dof_labels: tuple[str, ...]
    truncated: bool
    matrix_limit: int
    K: tuple[tuple[float, ...], ...] | None
    F: tuple[float, ...] | None
    K_reduced: tuple[tuple[float, ...], ...] | None
    F_reduced: tuple[float, ...] | None
    d_reduced: tuple[float, ...] | None
    d_full: tuple[float, ...] | None
    reactions: tuple[float, ...] | None
    prescribed: tuple[float, ...] | None
    K_stats: MatrixStats
    K_reduced_stats: MatrixStats
    member_count: int
    members: tuple[TraceMember, ...]
    equilibrium: Equilibrium
    notes: tuple[str, ...]


@dataclass(frozen=True)
class _ElementGeom:
    element: Element
    length: float
    c: float
    s: float
    T: Matrix
    k_local: Matrix
    released: tuple[int, ...]
    k_rc: Matrix
    k_rr: Matrix
    k_eff: Matrix
    k_glob: Matrix
    dofs: tuple[int, ...]
    node_i: Node
    node_j: Node


@dataclass(frozen=True)
class _Prepared:
    model: Model
    node_ids: tuple[int, ...]
    node_index: dict[int, int]
    node_map: dict[int, Node]
    ndof: int
    geoms: tuple[_ElementGeom, ...]
    geoms_by_id: dict[int, _ElementGeom]
    K: list[list[float]]
    fixed: list[bool]
    prescribed: list[float]
    active: list[int]
    inactive: tuple[int, ...]
    factor: Factorized
    support_rotations: dict[int, Matrix]
    support_by_node: dict[int, Support]
    case_names: tuple[str, ...]
    case_loads: dict[str, dict[int, LocalLoads]]
    station_xs: dict[int, tuple[float, ...]]


_DOF_NAMES = ("ux", "uy", "rz")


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


def _rotation(angle_deg: float) -> Matrix:
    rad = math.radians(angle_deg)
    c = math.cos(rad)
    s = math.sin(rad)
    return [[c, s, 0.0], [-s, c, 0.0], [0.0, 0.0, 1.0]]


def _rotate_stiffness(K: list[list[float]], k: int, R: Matrix) -> None:
    """Apply ``K ← T K Tᵀ`` in place for a single node rotation ``R``."""
    ndof = len(K)
    base = 3 * k
    rows = [K[base + i][:] for i in range(3)]
    for i in range(3):
        ri = R[i]
        out = K[base + i]
        for c in range(ndof):
            out[c] = ri[0] * rows[0][c] + ri[1] * rows[1][c] + ri[2] * rows[2][c]
    for r in range(ndof):
        row = K[r]
        old0, old1, old2 = row[base], row[base + 1], row[base + 2]
        for j in range(3):
            rj = R[j]
            row[base + j] = old0 * rj[0] + old1 * rj[1] + old2 * rj[2]


def _transform_vector(vec: list[float], rotations: dict[int, Matrix]) -> list[float]:
    """``v' = T v`` for rotated support nodes."""
    out = list(vec)
    for k, R in rotations.items():
        base = 3 * k
        v0, v1, v2 = vec[base], vec[base + 1], vec[base + 2]
        for i in range(3):
            out[base + i] = R[i][0] * v0 + R[i][1] * v1 + R[i][2] * v2
    return out


def _untransform_vector(vec: list[float], rotations: dict[int, Matrix]) -> list[float]:
    """``v = Tᵀ v'`` for rotated support nodes."""
    out = list(vec)
    for k, R in rotations.items():
        base = 3 * k
        v0, v1, v2 = vec[base], vec[base + 1], vec[base + 2]
        for i in range(3):
            out[base + i] = R[0][i] * v0 + R[1][i] * v1 + R[2][i] * v2
    return out


def _resolve_local_loads(
    model: Model, geoms_by_id: dict[int, _ElementGeom], case_name: str
) -> dict[int, LocalLoads]:
    dist: dict[int, list[Trapezoid]] = {}
    pts: dict[int, list[PointForce]] = {}
    for dl in model.distributed_loads:
        if dl.load_case != case_name:
            continue
        geom = geoms_by_id.get(dl.element)
        if geom is None:
            raise AnalysisError(f"distributed load references undefined element {dl.element}")
        if geom.element.is_truss:
            raise AnalysisError(f"element {dl.element}: distributed loads are not supported on truss members")
        L, c, s = geom.length, geom.c, geom.s
        a = 0.0 if dl.a is None else dl.a
        b = L if dl.b is None else dl.b
        wx1, wy1 = dl.wx, dl.wy
        wx2, wy2 = dl.end()
        if dl.axes == "local":
            lx1, ly1, lx2, ly2 = wx1, wy1, wx2, wy2
        else:
            lx1 = c * wx1 + s * wy1
            ly1 = -s * wx1 + c * wy1
            lx2 = c * wx2 + s * wy2
            ly2 = -s * wx2 + c * wy2
        dist.setdefault(dl.element, []).append(Trapezoid(a, b, lx1, lx2, ly1, ly2))
    for pl in model.point_loads:
        if pl.load_case != case_name:
            continue
        geom = geoms_by_id.get(pl.element)
        if geom is None:
            raise AnalysisError(f"point load references undefined element {pl.element}")
        if geom.element.is_truss:
            raise AnalysisError(f"element {pl.element}: point loads are not supported on truss members")
        if pl.axes == "local":
            px, py = pl.fx, pl.fy
        else:
            px = geom.c * pl.fx + geom.s * pl.fy
            py = -geom.s * pl.fx + geom.c * pl.fy
        pts.setdefault(pl.element, []).append(PointForce(pl.a, px, py))
    out: dict[int, LocalLoads] = {}
    for eid in set(dist) | set(pts):
        out[eid] = LocalLoads(tuple(dist.get(eid, ())), tuple(pts.get(eid, ())))
    return out


def _prepare(model: Model, stations: int) -> _Prepared:
    if not model.nodes:
        raise AnalysisError("model has no nodes")
    if not model.elements:
        raise AnalysisError("model has no elements")

    node_ids = tuple(n.id for n in model.nodes)
    node_index = {nid: k for k, nid in enumerate(node_ids)}
    node_map = {n.id: n for n in model.nodes}
    ndof = 3 * len(node_ids)

    geoms: list[_ElementGeom] = []
    K: list[list[float]] = [[0.0] * ndof for _ in range(ndof)]
    for el in model.elements:
        ni = node_map.get(el.i)
        nj = node_map.get(el.j)
        if ni is None or nj is None:
            raise AnalysisError(f"element {el.id} references an undefined node")
        L, c, s = direction(ni.x, ni.y, nj.x, nj.y)
        T = transformation(c, s)
        if el.is_truss:
            k_local = local_truss_stiffness(el.E, el.A, L)
            released: tuple[int, ...] = ()
            k_eff = k_local
            k_rc: Matrix = []
            k_rr: Matrix = []
        else:
            k_local = local_frame_stiffness(el.E, el.A, el.I, L)
            released = tuple(d for d, flag in ((2, el.hinge_i), (5, el.hinge_j)) if flag)
            if released:
                k_eff, _, k_rc, k_rr, _ = condense_releases(k_local, [0.0] * DOF, released)
            else:
                k_eff = k_local
                k_rc = []
                k_rr = []
        k_glob = _matmul_tt(k_eff, T)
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
            row = K[fa]
            k_row = k_glob[a]
            for b in range(DOF):
                row[dofs[b]] += k_row[b]
        geoms.append(
            _ElementGeom(
                element=el,
                length=L,
                c=c,
                s=s,
                T=T,
                k_local=k_local,
                released=released,
                k_rc=k_rc,
                k_rr=k_rr,
                k_eff=k_eff,
                k_glob=k_glob,
                dofs=dofs,
                node_i=ni,
                node_j=nj,
            )
        )
    geoms_by_id = {g.element.id: g for g in geoms}

    support_by_node = {sup.node: sup for sup in model.supports}
    support_rotations: dict[int, Matrix] = {}
    fixed = [False] * ndof
    prescribed = [0.0] * ndof
    for sup in model.supports:
        k = node_index.get(sup.node)
        if k is None:
            continue
        angle = sup.angle % 360.0
        R = _rotation(angle) if abs(angle) > 1e-12 else None
        if R is not None:
            support_rotations[k] = R
            _rotate_stiffness(K, k, R)
        fixed[3 * k] = fixed[3 * k] or sup.ux
        fixed[3 * k + 1] = fixed[3 * k + 1] or sup.uy
        fixed[3 * k + 2] = fixed[3 * k + 2] or sup.rz
        sg = (sup.settle_ux, sup.settle_uy, sup.settle_rz)
        if R is not None:
            sl = [R[i][0] * sg[0] + R[i][1] * sg[1] + R[i][2] * sg[2] for i in range(3)]
        else:
            sl = [sg[0], sg[1], sg[2]]
        for i in range(3):
            if fixed[3 * k + i]:
                prescribed[3 * k + i] = sl[i]

    max_diag = max((abs(K[i][i]) for i in range(ndof)), default=0.0)
    if max_diag <= 0.0:
        raise AnalysisError("structure is unstable: the stiffness matrix is identically zero")
    diag_tol = 1e-10 * max_diag
    inactive = tuple(i for i in range(ndof) if not fixed[i] and abs(K[i][i]) <= diag_tol)
    active = [i for i in range(ndof) if not fixed[i] and abs(K[i][i]) > diag_tol]
    active_index = {dof: idx for idx, dof in enumerate(active)}
    bw = 0
    for g in geoms:
        idxs = [active_index[d] for d in g.dofs if d in active_index]
        if idxs:
            bw = max(bw, max(idxs) - min(idxs))
    k_red = [[K[r][c] for c in active] for r in active]
    try:
        factor = factorize(k_red, bandwidth=bw)
    except SingularMatrixError as exc:
        dof = active[exc.pivot]
        node_id = node_ids[dof // 3]
        label = f"node {node_id} ({_DOF_NAMES[dof % 3]})"
        raise AnalysisError(
            f"structure is unstable: the stiffness matrix is singular (check supports near {label})"
        ) from exc

    case_names = tuple(lc.name for lc in effective_load_cases(model))
    case_loads = {name: _resolve_local_loads(model, geoms_by_id, name) for name in case_names}
    station_xs: dict[int, tuple[float, ...]] = {}
    for g in geoms:
        loads_list = [case_loads[name].get(g.element.id, EMPTY_LOADS) for name in case_names]
        station_xs[g.element.id] = tuple(station_grid(g.length, stations, loads_list))

    return _Prepared(
        model=model,
        node_ids=node_ids,
        node_index=node_index,
        node_map=node_map,
        ndof=ndof,
        geoms=tuple(geoms),
        geoms_by_id=geoms_by_id,
        K=K,
        fixed=fixed,
        prescribed=prescribed,
        active=active,
        inactive=inactive,
        factor=factor,
        support_rotations=support_rotations,
        support_by_node=support_by_node,
        case_names=case_names,
        case_loads=case_loads,
        station_xs=station_xs,
    )


def _assemble_F(prep: _Prepared, case_name: str) -> list[float]:
    ndof = prep.ndof
    F = [0.0] * ndof
    for load in prep.model.nodal_loads:
        if load.load_case != case_name:
            continue
        k = prep.node_index.get(load.node)
        if k is None:
            raise AnalysisError(f"nodal load references undefined node {load.node}")
        F[3 * k] += load.fx
        F[3 * k + 1] += load.fy
        F[3 * k + 2] += load.mz
    loads_by_el = prep.case_loads.get(case_name, {})
    for g in prep.geoms:
        loads = loads_by_el.get(g.element.id, EMPTY_LOADS)
        if not loads.distributed and not loads.points:
            continue
        f_fixed = fixed_end_forces_from_loads(loads, g.length)
        if g.released:
            _, f_cond, _, _, _ = condense_releases(g.k_local, f_fixed, g.released)
        else:
            f_cond = f_fixed
        q_glob = [-v for v in matvec(transpose(g.T), f_cond)]
        for a in range(DOF):
            F[g.dofs[a]] += q_glob[a]
    return F


def _reduced_rhs(prep: _Prepared, F: list[float]) -> list[float]:
    prescribed_dofs = [i for i in range(prep.ndof) if prep.fixed[i] and prep.prescribed[i] != 0.0]
    fa: list[float] = []
    for r in prep.active:
        s = F[r]
        row = prep.K[r]
        for c in prescribed_dofs:
            s -= row[c] * prep.prescribed[c]
        fa.append(s)
    return fa


def _reactions(prep: _Prepared, d_s: list[float], F: list[float]) -> list[float]:
    ndof = prep.ndof
    internal_s = [0.0] * ndof
    for r in range(ndof):
        if not prep.fixed[r]:
            continue
        row = prep.K[r]
        s = 0.0
        for c in range(ndof):
            if row[c] != 0.0 and d_s[c] != 0.0:
                s += row[c] * d_s[c]
        internal_s[r] = s - F[r]
    return _untransform_vector(internal_s, prep.support_rotations)


def _node_results(prep: _Prepared, d_g: list[float], r_g: list[float]) -> list[NodeResult]:
    out: list[NodeResult] = []
    for k, nid in enumerate(prep.node_ids):
        node = prep.node_map[nid]
        sup = prep.support_by_node.get(nid)
        restrained = (sup.ux, sup.uy, sup.rz) if sup is not None else (False, False, False)
        angle = (sup.angle % 360.0) if sup is not None else 0.0
        out.append(
            NodeResult(
                node=nid,
                x=node.x,
                y=node.y,
                ux=d_g[3 * k],
                uy=d_g[3 * k + 1],
                rz=d_g[3 * k + 2],
                rx=r_g[3 * k],
                ry=r_g[3 * k + 1],
                rm=r_g[3 * k + 2],
                restrained=restrained,
                support_angle=angle,
            )
        )
    return out


def _member_results(
    prep: _Prepared, d_g: list[float], loads_by_el: dict[int, LocalLoads]
) -> list[MemberResult]:
    out: list[MemberResult] = []
    for g in prep.geoms:
        el = g.element
        d_el = [d_g[dof] for dof in g.dofs]
        d_local_kept = matvec(g.T, d_el)
        loads = loads_by_el.get(el.id, EMPTY_LOADS)
        f_fixed = fixed_end_forces_from_loads(loads, g.length)
        if g.released:
            _, _, _, _, f_r = condense_releases(g.k_local, f_fixed, g.released)
            d_local = recover_released(g.k_rc, g.k_rr, f_r, d_local_kept, g.released)
        else:
            d_local = d_local_kept
        f_local = [a + b for a, b in zip(matvec(g.k_local, d_local), f_fixed)]
        f_global = matvec(transpose(g.T), f_local)
        xs = prep.station_xs[el.id]
        samples = sample_at(f_local, loads, xs)
        st = tuple(Station(x=x, axial=n, shear=v, moment=m) for x, n, v, m in samples)
        first, last = st[0], st[-1]
        out.append(
            MemberResult(
                element=el.id,
                kind=el.type,
                length=g.length,
                angle=math.atan2(g.s, g.c),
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
                loads=loads,
            )
        )
    return out


def _equilibrium_check(
    model: Model,
    geoms_by_id: dict[int, _ElementGeom],
    node_map: dict[int, Node],
    node_results: list[NodeResult],
    factor_map: dict[str, float],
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
        alpha = factor_map.get(load.load_case, 0.0)
        if alpha == 0.0:
            continue
        node = node_map[load.node]
        add_force(node.x, node.y, alpha * load.fx, alpha * load.fy, alpha * load.mz)
    for dl in model.distributed_loads:
        alpha = factor_map.get(dl.load_case, 0.0)
        if alpha == 0.0:
            continue
        g = geoms_by_id.get(dl.element)
        if g is None:
            continue
        L, c, s = g.length, g.c, g.s
        a = 0.0 if dl.a is None else dl.a
        b = L if dl.b is None else dl.b
        h = b - a
        if h <= 0.0:
            continue
        wx1, wy1 = dl.wx, dl.wy
        wx2, wy2 = dl.end()
        if dl.axes == "local":
            gx1 = c * wx1 - s * wy1
            gy1 = s * wx1 + c * wy1
            gx2 = c * wx2 - s * wy2
            gy2 = s * wx2 + c * wy2
        else:
            gx1, gy1, gx2, gy2 = wx1, wy1, wx2, wy2
        i0x = alpha * h * (gx1 + gx2) / 2.0
        i1x = alpha * h * h * (gx1 + 2.0 * gx2) / 6.0
        i0y = alpha * h * (gy1 + gy2) / 2.0
        i1y = alpha * h * h * (gy1 + 2.0 * gy2) / 6.0
        xi, yi = g.node_i.x, g.node_i.y
        mx = xi * i0y + c * (a * i0y + i1y)
        my = yi * i0x + s * (a * i0x + i1x)
        add_force(0.0, 0.0, i0x, i0y, mx - my)
    for pl in model.point_loads:
        alpha = factor_map.get(pl.load_case, 0.0)
        if alpha == 0.0:
            continue
        g = geoms_by_id.get(pl.element)
        if g is None:
            continue
        if pl.axes == "local":
            gx = g.c * pl.fx - g.s * pl.fy
            gy = g.s * pl.fx + g.c * pl.fy
        else:
            gx, gy = pl.fx, pl.fy
        px = g.node_i.x + g.c * pl.a
        py = g.node_i.y + g.s * pl.a
        add_force(px, py, alpha * gx, alpha * gy, 0.0)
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
        scale=scale,
    )


def _force_ranges(
    members: tuple[MemberResult, ...], case: str
) -> tuple[Range, Range, Range]:
    """Moment, shear and axial ranges in one pass over all member stations."""
    m_max = m_min = s_max = s_min = a_max = a_min = None
    for m in members:
        eid = m.element
        for s in m.stations:
            v = s.moment
            if m_max is None or v > m_max.value:
                m_max = Extreme(value=v, element=eid, x=s.x, case=case)
            if m_min is None or v < m_min.value:
                m_min = Extreme(value=v, element=eid, x=s.x, case=case)
            v = s.shear
            if s_max is None or v > s_max.value:
                s_max = Extreme(value=v, element=eid, x=s.x, case=case)
            if s_min is None or v < s_min.value:
                s_min = Extreme(value=v, element=eid, x=s.x, case=case)
            v = s.axial
            if a_max is None or v > a_max.value:
                a_max = Extreme(value=v, element=eid, x=s.x, case=case)
            if a_min is None or v < a_min.value:
                a_min = Extreme(value=v, element=eid, x=s.x, case=case)
    if m_max is None or m_min is None or s_max is None or s_min is None or a_max is None or a_min is None:
        zero = Extreme(value=0.0, case=case)
        rng = Range(max=zero, min=zero)
        return rng, rng, rng
    return Range(max=m_max, min=m_min), Range(max=s_max, min=s_min), Range(max=a_max, min=a_min)


def _node_range(
    nodes: tuple[NodeResult, ...], attr: str, case: str, only_restrained: bool = False
) -> Range:
    best_max: Extreme | None = None
    best_min: Extreme | None = None
    for n in nodes:
        if only_restrained and not (n.restrained[0] or n.restrained[1] or n.restrained[2]):
            continue
        v = float(getattr(n, attr))
        if best_max is None or v > best_max.value:
            best_max = Extreme(value=v, node=n.node, case=case)
        if best_min is None or v < best_min.value:
            best_min = Extreme(value=v, node=n.node, case=case)
    if best_max is None or best_min is None:
        zero = Extreme(value=0.0, case=case)
        return Range(max=zero, min=zero)
    return Range(max=best_max, min=best_min)


def _member_displacement_at(
    member: MemberResult,
    el: Element,
    x: float,
    particular: ParticularSolution | None = None,
) -> float:
    """Total displacement magnitude at ``x`` along a member (Hermite + particular)."""
    L = member.length
    xi = x / L
    u_i, v_i, t_i, u_j, v_j, t_j = member.local_displacements
    if member.kind == "truss":
        u = (1.0 - xi) * u_i + xi * u_j
        v = (1.0 - xi) * v_i + xi * v_j
    else:
        n1, n2, n3, n4, n5, n6 = shape_functions(xi)
        u = n1 * u_i + n4 * u_j
        v = n2 * v_i + n3 * L * t_i + n5 * v_j + n6 * L * t_j
        if particular is None:
            particular = particular_solution(member.loads, L, el.E, el.A, el.I)
        u_p, v_p = particular.evaluate(x)
        u += u_p
        v += v_p
    c = math.cos(member.angle)
    s = math.sin(member.angle)
    return math.hypot(c * u - s * v, s * u + c * v)


def _max_member_displacement(
    members: tuple[MemberResult, ...], model: Model, case: str
) -> Extreme:
    """Search every member for the maximum displacement magnitude."""
    elements = {e.id: e for e in model.elements}
    best: tuple[float, MemberResult, float] | None = None
    for member in members:
        el = elements.get(member.element)
        if el is None:
            continue
        L = member.length
        particular = (
            particular_solution(member.loads, L, el.E, el.A, el.I)
            if member.kind != "truss"
            else None
        )
        xs = [s.x for s in member.stations]
        if len(xs) < 17:
            n = 9
            xs.extend(L * i / (n - 1) for i in range(n))
        xs = sorted(set(xs))
        vals = [_member_displacement_at(member, el, x, particular) for x in xs]
        idx = max(range(len(vals)), key=vals.__getitem__)
        x_best = xs[idx]
        v_best = vals[idx]
        lo = xs[idx - 1] if idx > 0 else xs[idx]
        hi = xs[idx + 1] if idx + 1 < len(xs) else xs[idx]
        if hi > lo:
            gr = (math.sqrt(5.0) - 1.0) / 2.0
            a, b = lo, hi
            c = b - gr * (b - a)
            d = a + gr * (b - a)
            fc = _member_displacement_at(member, el, c, particular)
            fd = _member_displacement_at(member, el, d, particular)
            for _ in range(16):
                if fc > fd:
                    b = d
                    d = c
                    fd = fc
                    c = b - gr * (b - a)
                    fc = _member_displacement_at(member, el, c, particular)
                else:
                    a = c
                    c = d
                    fc = fd
                    d = a + gr * (b - a)
                    fd = _member_displacement_at(member, el, d, particular)
            x_ref = 0.5 * (a + b)
            v_ref = _member_displacement_at(member, el, x_ref, particular)
            if v_ref > v_best:
                x_best, v_best = x_ref, v_ref
        if best is None or v_best > best[0]:
            best = (v_best, member, x_best)
    if best is None:
        return Extreme(value=0.0, case=case)
    value, member, x = best
    node: int | None = None
    el = elements[member.element]
    tol = 1e-9 * max(member.length, 1.0)
    if x <= tol:
        node = el.i
    elif member.length - x <= tol:
        node = el.j
    return Extreme(value=value, element=member.element, x=x, node=node, case=case)


def _placeholder_summary(case: str) -> Summary:
    """Cheap placeholder used before the final station refinement."""
    zero = Extreme(value=0.0, case=case)
    rng = Range(max=zero, min=zero)
    return Summary(
        moment=rng,
        shear=rng,
        axial=rng,
        ux=rng,
        uy=rng,
        rz=rng,
        displacement=zero,
        rx=rng,
        ry=rng,
        rm=rng,
    )


def _summary(
    case: str, nodes: tuple[NodeResult, ...], members: tuple[MemberResult, ...], model: Model
) -> Summary:
    disp = _max_member_displacement(members, model, case)
    if disp.value <= 0.0:
        for n in nodes:
            mag = math.hypot(n.ux, n.uy)
            if mag > disp.value:
                disp = Extreme(value=mag, node=n.node, case=case)
    moment, shear, axial = _force_ranges(members, case)
    return Summary(
        moment=moment,
        shear=shear,
        axial=axial,
        ux=_node_range(nodes, "ux", case),
        uy=_node_range(nodes, "uy", case),
        rz=_node_range(nodes, "rz", case),
        displacement=disp,
        rx=_node_range(nodes, "rx", case, only_restrained=True),
        ry=_node_range(nodes, "ry", case, only_restrained=True),
        rm=_node_range(nodes, "rm", case, only_restrained=True),
    )


def _solve_case(prep: _Prepared, case_name: str, stations: int) -> AnalysisResult:
    model = prep.model
    F_global = _assemble_F(prep, case_name)
    F = _transform_vector(F_global, prep.support_rotations)
    fa = _reduced_rhs(prep, F)
    da = solve_factored(prep.factor, fa)
    d_s = [0.0] * prep.ndof
    for i in range(prep.ndof):
        if prep.fixed[i]:
            d_s[i] = prep.prescribed[i]
    for idx, dof in enumerate(prep.active):
        d_s[dof] = da[idx]
    d_g = _untransform_vector(d_s, prep.support_rotations)
    r_g = _reactions(prep, d_s, F)
    node_results = _node_results(prep, d_g, r_g)
    loads_by_el = prep.case_loads.get(case_name, {})
    member_results = _member_results(prep, d_g, loads_by_el)
    equilibrium = _equilibrium_check(
        model, prep.geoms_by_id, prep.node_map, node_results, {case_name: 1.0}
    )
    nodes_t = tuple(node_results)
    members_t = tuple(member_results)
    max_rot = max((abs(n.rz) for n in nodes_t), default=0.0)
    inactive_labels = tuple(
        f"node {prep.node_ids[i // 3]}:{_DOF_NAMES[i % 3]}" for i in sorted(prep.inactive)
    )
    return AnalysisResult(
        model=model,
        nodes=nodes_t,
        members=members_t,
        equilibrium=equilibrium,
        max_displacement=0.0,
        max_rotation=max_rot,
        max_moment=0.0,
        max_shear=0.0,
        max_axial=0.0,
        inactive_dofs=inactive_labels,
        summary=_placeholder_summary(case_name),
        load_case=case_name,
        kind="case",
        factors=((case_name, 1.0),),
    )


def _combine_results(
    model: Model, case_results: dict[str, AnalysisResult], combo: Combination
) -> AnalysisResult:
    factors = combo.factors
    if not factors:
        raise AnalysisError(f"combination '{combo.name}' has no factors")
    for name, _ in factors:
        if name not in case_results:
            raise AnalysisError(f"combination '{combo.name}' references unknown load case '{name}'")
    first = case_results[factors[0][0]]

    nodes: list[NodeResult] = []
    for idx, base_n in enumerate(first.nodes):
        ux = uy = rz = rx = ry = rm = 0.0
        for name, alpha in factors:
            nr = case_results[name].nodes[idx]
            ux += alpha * nr.ux
            uy += alpha * nr.uy
            rz += alpha * nr.rz
            rx += alpha * nr.rx
            ry += alpha * nr.ry
            rm += alpha * nr.rm
        nodes.append(
            NodeResult(
                node=base_n.node,
                x=base_n.x,
                y=base_n.y,
                ux=ux,
                uy=uy,
                rz=rz,
                rx=rx,
                ry=ry,
                rm=rm,
                restrained=base_n.restrained,
                support_angle=base_n.support_angle,
            )
        )

    members: list[MemberResult] = []
    for idx, base_m in enumerate(first.members):
        axial_i = shear_i = moment_i = axial_j = shear_j = moment_j = 0.0
        ld = [0.0] * 6
        nf = [0.0] * 6
        station_vals: list[list[tuple[float, float, float]]] = []
        dist: list[Trapezoid] = []
        pts: list[PointForce] = []
        for name, alpha in factors:
            mr = case_results[name].members[idx]
            axial_i += alpha * mr.axial_i
            shear_i += alpha * mr.shear_i
            moment_i += alpha * mr.moment_i
            axial_j += alpha * mr.axial_j
            shear_j += alpha * mr.shear_j
            moment_j += alpha * mr.moment_j
            for k in range(6):
                ld[k] += alpha * mr.local_displacements[k]
                nf[k] += alpha * mr.node_forces[k]
            for tr in mr.loads.distributed:
                dist.append(
                    Trapezoid(
                        tr.a,
                        tr.b,
                        alpha * tr.wx1,
                        alpha * tr.wx2,
                        alpha * tr.wy1,
                        alpha * tr.wy2,
                    )
                )
            for pf in mr.loads.points:
                pts.append(PointForce(pf.a, alpha * pf.px, alpha * pf.py))
            station_vals.append([(alpha * s.axial, alpha * s.shear, alpha * s.moment) for s in mr.stations])
        st: list[Station] = []
        for si, s0 in enumerate(base_m.stations):
            a_val = sum(v[si][0] for v in station_vals)
            sh_val = sum(v[si][1] for v in station_vals)
            mo_val = sum(v[si][2] for v in station_vals)
            st.append(Station(x=s0.x, axial=a_val, shear=sh_val, moment=mo_val))
        members.append(
            MemberResult(
                element=base_m.element,
                kind=base_m.kind,
                length=base_m.length,
                angle=base_m.angle,
                axial_i=axial_i,
                shear_i=shear_i,
                moment_i=moment_i,
                axial_j=axial_j,
                shear_j=shear_j,
                moment_j=moment_j,
                local_displacements=(ld[0], ld[1], ld[2], ld[3], ld[4], ld[5]),
                node_forces=(nf[0], nf[1], nf[2], nf[3], nf[4], nf[5]),
                stations=tuple(st),
                loads=LocalLoads(tuple(dist), tuple(pts)),
            )
        )

    sum_fx = sum(alpha * case_results[name].equilibrium.sum_fx for name, alpha in factors)
    sum_fy = sum(alpha * case_results[name].equilibrium.sum_fy for name, alpha in factors)
    sum_mz = sum(alpha * case_results[name].equilibrium.sum_mz for name, alpha in factors)
    scale = max(
        1.0,
        sum(abs(alpha) * case_results[name].equilibrium.scale for name, alpha in factors),
    )
    residual = max(abs(sum_fx), abs(sum_fy), abs(sum_mz) / scale)
    eq = Equilibrium(
        sum_fx=sum_fx,
        sum_fy=sum_fy,
        sum_mz=sum_mz,
        residual=residual,
        ok=residual / scale <= 1e-6,
        scale=scale,
    )
    nodes_t = tuple(nodes)
    members_t = tuple(members)
    max_rot = max((abs(n.rz) for n in nodes_t), default=0.0)
    return AnalysisResult(
        model=model,
        nodes=nodes_t,
        members=members_t,
        equilibrium=eq,
        max_displacement=0.0,
        max_rotation=max_rot,
        max_moment=0.0,
        max_shear=0.0,
        max_axial=0.0,
        inactive_dofs=first.inactive_dofs,
        summary=_placeholder_summary(combo.name),
        load_case=combo.name,
        kind="combination",
        factors=factors,
    )


def _member_extreme(
    names: tuple[str, ...],
    results: list[AnalysisResult],
    member_index: int,
    element: int,
    attr: str,
    want_max: bool,
) -> Extreme:
    best: Extreme | None = None
    for name, res in zip(names, results):
        for s in res.members[member_index].stations:
            v = float(getattr(s, attr))
            if best is None or (v > best.value if want_max else v < best.value):
                best = Extreme(value=v, element=element, x=s.x, case=name)
    return best if best is not None else Extreme(value=0.0, element=element, case=names[0])


def _node_extreme(
    names: tuple[str, ...],
    results: list[AnalysisResult],
    node_index: int,
    node: int,
    attr: str,
    want_max: bool,
) -> Extreme:
    best: Extreme | None = None
    for name, res in zip(names, results):
        v = float(getattr(res.nodes[node_index], attr))
        if best is None or (v > best.value if want_max else v < best.value):
            best = Extreme(value=v, node=node, case=name)
    return best if best is not None else Extreme(value=0.0, node=node, case=names[0])


def _envelope(sources: list[CaseResult]) -> Envelope:
    names = tuple(s.name for s in sources)
    results = [s.result for s in sources]
    first = results[0]

    env_members: list[EnvelopeMember] = []
    for mi, base_m in enumerate(first.members):
        stations: list[EnvelopeStation] = []
        for si, base_s in enumerate(base_m.stations):
            ax = [r.members[mi].stations[si].axial for r in results]
            sh = [r.members[mi].stations[si].shear for r in results]
            mo = [r.members[mi].stations[si].moment for r in results]
            stations.append(
                EnvelopeStation(
                    x=base_s.x,
                    axial_min=min(ax),
                    axial_max=max(ax),
                    shear_min=min(sh),
                    shear_max=max(sh),
                    moment_min=min(mo),
                    moment_max=max(mo),
                )
            )
        env_members.append(
            EnvelopeMember(
                element=base_m.element,
                length=base_m.length,
                axial_min=_member_extreme(names, results, mi, base_m.element, "axial", False),
                axial_max=_member_extreme(names, results, mi, base_m.element, "axial", True),
                shear_min=_member_extreme(names, results, mi, base_m.element, "shear", False),
                shear_max=_member_extreme(names, results, mi, base_m.element, "shear", True),
                moment_min=_member_extreme(names, results, mi, base_m.element, "moment", False),
                moment_max=_member_extreme(names, results, mi, base_m.element, "moment", True),
                stations=tuple(stations),
            )
        )

    env_nodes: list[EnvelopeNode] = []
    for ni, base_n in enumerate(first.nodes):
        env_nodes.append(
            EnvelopeNode(
                node=base_n.node,
                ux_min=_node_extreme(names, results, ni, base_n.node, "ux", False),
                ux_max=_node_extreme(names, results, ni, base_n.node, "ux", True),
                uy_min=_node_extreme(names, results, ni, base_n.node, "uy", False),
                uy_max=_node_extreme(names, results, ni, base_n.node, "uy", True),
                rz_min=_node_extreme(names, results, ni, base_n.node, "rz", False),
                rz_max=_node_extreme(names, results, ni, base_n.node, "rz", True),
            )
        )

    env_reactions: list[EnvelopeReaction] = []
    for ni, base_n in enumerate(first.nodes):
        if not (base_n.restrained[0] or base_n.restrained[1] or base_n.restrained[2]):
            continue
        env_reactions.append(
            EnvelopeReaction(
                node=base_n.node,
                rx_min=_node_extreme(names, results, ni, base_n.node, "rx", False),
                rx_max=_node_extreme(names, results, ni, base_n.node, "rx", True),
                ry_min=_node_extreme(names, results, ni, base_n.node, "ry", False),
                ry_max=_node_extreme(names, results, ni, base_n.node, "ry", True),
                rm_min=_node_extreme(names, results, ni, base_n.node, "rm", False),
                rm_max=_node_extreme(names, results, ni, base_n.node, "rm", True),
            )
        )

    def pick_extreme(attr: str, want_max: bool) -> Extreme:
        best: Extreme | None = None
        for name, res in zip(names, results):
            rng: Range = getattr(res.summary, attr)
            e = rng.max if want_max else rng.min
            if best is None or (e.value > best.value if want_max else e.value < best.value):
                best = Extreme(value=e.value, element=e.element, x=e.x, node=e.node, case=name)
        if best is None:
            best = Extreme(value=0.0, case=names[0])
        return best

    def pick_pair(attr: str) -> Range:
        return Range(max=pick_extreme(attr, True), min=pick_extreme(attr, False))

    disp_best: Extreme | None = None
    for name, res in zip(names, results):
        e = res.summary.displacement
        if disp_best is None or e.value > disp_best.value:
            disp_best = Extreme(value=e.value, element=e.element, x=e.x, node=e.node, case=name)
    if disp_best is None:
        disp_best = Extreme(value=0.0, case=names[0])

    summary = Summary(
        moment=pick_pair("moment"),
        shear=pick_pair("shear"),
        axial=pick_pair("axial"),
        ux=pick_pair("ux"),
        uy=pick_pair("uy"),
        rz=pick_pair("rz"),
        displacement=disp_best,
        rx=pick_pair("rx"),
        ry=pick_pair("ry"),
        rm=pick_pair("rm"),
    )
    return Envelope(
        sources=names,
        members=tuple(env_members),
        nodes=tuple(env_nodes),
        reactions=tuple(env_reactions),
        summary=summary,
    )


def _refine_grid(prep: _Prepared, results: list[AnalysisResult]) -> dict[int, tuple[float, ...]]:
    """Add exact zero-shear positions (moment extrema) to the shared station grid."""
    grid: dict[int, tuple[float, ...]] = {}
    member_maps = [{m.element: m for m in res.members} for res in results]
    for g in prep.geoms:
        eid = g.element.id
        base = list(prep.station_xs[eid])
        extra: list[float] = []
        for mmap in member_maps:
            member = mmap.get(eid)
            if member is None:
                continue
            loads = member.loads
            if not loads.distributed and not loads.points:
                continue
            f_local = [-member.axial_i, member.shear_i, -member.moment_i, 0.0, 0.0, 0.0]
            extra.extend(zero_shear_points(f_local, loads, g.length))
        if not extra:
            grid[eid] = tuple(base)
            continue
        xs = sorted(base + extra)
        tol = 1e-9 * max(g.length, 1.0)
        uniq: list[float] = []
        for x in xs:
            if not uniq or x - uniq[-1] > tol:
                uniq.append(x)
        grid[eid] = tuple(uniq)
    return grid


def _refine_result(
    prep: _Prepared, result: AnalysisResult, grid: dict[int, tuple[float, ...]]
) -> AnalysisResult:
    members: list[MemberResult] = []
    for m in result.members:
        xs = grid.get(m.element)
        if xs is None:
            members.append(m)
            continue
        loads = m.loads
        f_local = [-m.axial_i, m.shear_i, -m.moment_i, 0.0, 0.0, 0.0]
        samples = sample_at(f_local, loads, xs)
        st = tuple(Station(x=x, axial=n, shear=v, moment=mo) for x, n, v, mo in samples)
        first, last = st[0], st[-1]
        members.append(
            MemberResult(
                element=m.element,
                kind=m.kind,
                length=m.length,
                angle=m.angle,
                axial_i=first.axial,
                shear_i=first.shear,
                moment_i=first.moment,
                axial_j=last.axial,
                shear_j=last.shear,
                moment_j=last.moment,
                local_displacements=m.local_displacements,
                node_forces=m.node_forces,
                stations=st,
                loads=loads,
            )
        )
    members_t = tuple(members)
    summary = _summary(result.load_case, result.nodes, members_t, result.model)
    max_moment = max(abs(summary.moment.max.value), abs(summary.moment.min.value))
    max_shear = max(abs(summary.shear.max.value), abs(summary.shear.min.value))
    max_axial = max(abs(summary.axial.max.value), abs(summary.axial.min.value))
    return AnalysisResult(
        model=result.model,
        nodes=result.nodes,
        members=members_t,
        equilibrium=result.equilibrium,
        max_displacement=summary.displacement.value,
        max_rotation=result.max_rotation,
        max_moment=max_moment,
        max_shear=max_shear,
        max_axial=max_axial,
        inactive_dofs=result.inactive_dofs,
        summary=summary,
        load_case=result.load_case,
        kind=result.kind,
        factors=result.factors,
    )


def analyze_case(model: Model, load_case: str | None = None, stations: int = 33) -> AnalysisResult:
    """Solve one load case (the first/default case when ``load_case`` is ``None``)."""
    prep = _prepare(model, stations)
    name = prep.case_names[0] if load_case is None else load_case
    if name not in prep.case_names:
        raise AnalysisError(f"unknown load case '{name}'")
    raw = _solve_case(prep, name, stations)
    grid = _refine_grid(prep, [raw])
    return _refine_result(prep, raw, grid)


def analyze(model: Model, stations: int = 33) -> AnalysisResult:
    """Solve the first (or only) load case of a model.

    For models with several load cases or combinations use :func:`analyze_full`
    or :func:`analyze_case`.
    """
    return analyze_case(model, None, stations)


def analyze_full(model: Model, stations: int = 33) -> FullAnalysis:
    """Solve every load case, every combination and build the envelope."""
    prep = _prepare(model, stations)
    raw_cases = [(name, _solve_case(prep, name, stations)) for name in prep.case_names]
    raw_case_results = {name: res for name, res in raw_cases}
    raw_combinations: list[CaseResult] = []
    for combo in model.combinations:
        res = _combine_results(model, raw_case_results, combo)
        raw_combinations.append(
            CaseResult(name=combo.name, kind="combination", factors=combo.factors, result=res)
        )
    grid = _refine_grid(
        prep, [res for _, res in raw_cases] + [cr.result for cr in raw_combinations]
    )
    cases = [
        CaseResult(
            name=name,
            kind="case",
            factors=((name, 1.0),),
            result=_refine_result(prep, raw, grid),
        )
        for name, raw in raw_cases
    ]
    combinations = [
        CaseResult(
            name=cr.name,
            kind=cr.kind,
            factors=cr.factors,
            result=_refine_result(prep, cr.result, grid),
        )
        for cr in raw_combinations
    ]
    sources = combinations if combinations else cases
    envelope = _envelope(sources)
    return FullAnalysis(
        model=model,
        cases=tuple(cases),
        combinations=tuple(combinations),
        envelope=envelope,
    )


def _matrix_stats(a: list[list[float]]) -> MatrixStats:
    n = len(a)
    nonzeros = 0
    max_abs = 0.0
    min_diag = 0.0
    max_diag = 0.0
    for i, row in enumerate(a):
        for v in row:
            if v != 0.0:
                nonzeros += 1
            av = abs(v)
            if av > max_abs:
                max_abs = av
        d = abs(row[i]) if i < len(row) else 0.0
        if i == 0 or d < min_diag:
            min_diag = d
        if d > max_diag:
            max_diag = d
    return MatrixStats(size=n, nonzeros=nonzeros, max_abs=max_abs, min_diag=min_diag, max_diag=max_diag)


def calculation_trace(
    model: Model,
    source: str | None = None,
    stations: int = 33,
    matrix_limit: int = 12,
) -> Trace:
    """Return a reviewable calculation trace for a load case or combination."""
    prep = _prepare(model, stations)
    combo_by_name = {c.name: c for c in model.combinations}
    if source is None:
        source_name = prep.case_names[0]
        kind = "case"
        factors: tuple[tuple[str, float], ...] = ((source_name, 1.0),)
    elif source in prep.case_names:
        source_name = source
        kind = "case"
        factors = ((source_name, 1.0),)
    elif source in combo_by_name:
        combo = combo_by_name[source]
        source_name = source
        kind = "combination"
        factors = combo.factors
        for name, _ in factors:
            if name not in prep.case_names:
                raise AnalysisError(f"combination '{source}' references unknown load case '{name}'")
    else:
        raise AnalysisError(f"unknown load case or combination '{source}'")

    ndof = prep.ndof
    F_global = [0.0] * ndof
    for name, alpha in factors:
        Fc = _assemble_F(prep, name)
        for i in range(ndof):
            F_global[i] += alpha * Fc[i]
    F = _transform_vector(F_global, prep.support_rotations)
    fa = _reduced_rhs(prep, F)
    da = solve_factored(prep.factor, fa)
    d_s = [0.0] * ndof
    for i in range(ndof):
        if prep.fixed[i]:
            d_s[i] = prep.prescribed[i]
    for idx, dof in enumerate(prep.active):
        d_s[dof] = da[idx]
    d_g = _untransform_vector(d_s, prep.support_rotations)
    r_g = _reactions(prep, d_s, F)
    node_results = _node_results(prep, d_g, r_g)

    combined_loads: dict[int, LocalLoads] = {}
    for g in prep.geoms:
        dist: list[Trapezoid] = []
        pts: list[PointForce] = []
        for name, alpha in factors:
            loads = prep.case_loads.get(name, {}).get(g.element.id, EMPTY_LOADS)
            for tr in loads.distributed:
                dist.append(
                    Trapezoid(
                        tr.a,
                        tr.b,
                        alpha * tr.wx1,
                        alpha * tr.wx2,
                        alpha * tr.wy1,
                        alpha * tr.wy2,
                    )
                )
            for pf in loads.points:
                pts.append(PointForce(pf.a, alpha * pf.px, alpha * pf.py))
        combined_loads[g.element.id] = LocalLoads(tuple(dist), tuple(pts))

    trace_members: list[TraceMember] = []
    for g in prep.geoms:
        el = g.element
        d_el = [d_g[dof] for dof in g.dofs]
        d_local_kept = matvec(g.T, d_el)
        loads = combined_loads[el.id]
        f_fixed = fixed_end_forces_from_loads(loads, g.length)
        if g.released:
            _, _, _, _, f_r = condense_releases(g.k_local, f_fixed, g.released)
            d_local = recover_released(g.k_rc, g.k_rr, f_r, d_local_kept, g.released)
        else:
            d_local = d_local_kept
        f_local = [a + b for a, b in zip(matvec(g.k_local, d_local), f_fixed)]
        f_global = matvec(transpose(g.T), f_local)
        xs = prep.station_xs[el.id]
        samples = sample_at(f_local, loads, xs)
        first, last = samples[0], samples[-1]
        trace_members.append(
            TraceMember(
                element=el.id,
                kind=el.type,
                length=g.length,
                axial_i=first[1],
                shear_i=first[2],
                moment_i=first[3],
                axial_j=last[1],
                shear_j=last[2],
                moment_j=last[3],
                f_local=(
                    f_local[0],
                    f_local[1],
                    f_local[2],
                    f_local[3],
                    f_local[4],
                    f_local[5],
                ),
                f_global=(
                    f_global[0],
                    f_global[1],
                    f_global[2],
                    f_global[3],
                    f_global[4],
                    f_global[5],
                ),
            )
        )

    equilibrium = _equilibrium_check(
        model, prep.geoms_by_id, prep.node_map, node_results, dict(factors)
    )
    dof_labels = tuple(f"{prep.node_ids[i // 3]}:{_DOF_NAMES[i % 3]}" for i in range(ndof))
    ka = [[prep.K[r][c] for c in prep.active] for r in prep.active]
    k_stats = _matrix_stats(prep.K)
    kr_stats = _matrix_stats(ka)
    truncated = ndof > matrix_limit
    notes: list[str] = []
    if truncated:
        K_out = F_out = K_red_out = F_red_out = d_red_out = d_full_out = r_out = pres_out = None
        notes.append("large model: matrices are summarised (ndof > matrix_limit)")
        members_out = tuple(trace_members[:25])
        if len(trace_members) > 25:
            notes.append(f"member end forces limited to the first 25 of {len(trace_members)} members")
    else:
        K_out = tuple(tuple(row) for row in prep.K)
        F_out = tuple(F)
        K_red_out = tuple(tuple(row) for row in ka)
        F_red_out = tuple(fa)
        d_red_out = tuple(da)
        d_full_out = tuple(d_g)
        r_out = tuple(r_g)
        pres_out = tuple(prep.prescribed)
        members_out = tuple(trace_members)
    return Trace(
        source=source_name,
        kind=kind,
        factors=factors,
        ndof=ndof,
        active_dofs=tuple(prep.active),
        restrained_dofs=tuple(i for i in range(ndof) if prep.fixed[i]),
        inactive_dofs=tuple(prep.inactive),
        dof_labels=dof_labels,
        truncated=truncated,
        matrix_limit=matrix_limit,
        K=K_out,
        F=F_out,
        K_reduced=K_red_out,
        F_reduced=F_red_out,
        d_reduced=d_red_out,
        d_full=d_full_out,
        reactions=r_out,
        prescribed=pres_out,
        K_stats=k_stats,
        K_reduced_stats=kr_stats,
        member_count=len(trace_members),
        members=members_out,
        equilibrium=equilibrium,
        notes=tuple(notes),
    )
