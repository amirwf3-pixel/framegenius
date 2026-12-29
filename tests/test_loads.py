"""Member point loads, partial/trapezoidal distributed loads and local axes."""

from __future__ import annotations

import math

import pytest

from framegenius.element import (
    LocalLoads,
    PointForce,
    Trapezoid,
    equivalent_load,
    fixed_end_forces_from_loads,
    local_equivalent_load,
    point_equivalent_load,
    trapezoid_equivalent_load,
)
from framegenius.model import (
    DistributedLoad,
    Element,
    Model,
    ModelError,
    NodalLoad,
    Node,
    PointLoad,
    Support,
)
from framegenius.io import model_from_dict
from framegenius.solver import analyze

E = 30e6
A = 0.09
I = 0.0054
EI = E * I


def _beam(**kwargs: object) -> Model:
    return Model(
        "beam",
        nodes=(Node(1, 0.0, 0.0), Node(2, 6.0, 0.0)),
        elements=(Element(1, 1, 2, "frame", E, A, I),),
        supports=(Support(1, True, True, False), Support(2, False, True, False)),
        **kwargs,  # type: ignore[arg-type]
    )


def test_point_load_reactions_moment_and_rotations() -> None:
    a, L, P = 2.0, 6.0, 20.0
    b = L - a
    model = _beam(point_loads=(PointLoad(1, a, 0.0, -P),))
    res = analyze(model)
    r1, r2 = res.nodes
    assert r1.ry == pytest.approx(P * b / L, rel=1e-12)
    assert r2.ry == pytest.approx(P * a / L, rel=1e-12)
    assert res.max_moment == pytest.approx(P * a * b / L, rel=1e-12)
    assert r1.rz == pytest.approx(-P * a * b * (L + b) / (6 * EI * L), rel=1e-12)
    assert r2.rz == pytest.approx(P * a * b * (L + a) / (6 * EI * L), rel=1e-12)
    assert res.equilibrium.ok
    assert res.summary.moment.max.element == 1
    assert res.summary.moment.max.x == pytest.approx(a, abs=1e-9)


def test_point_load_shear_jump_and_stations() -> None:
    model = _beam(point_loads=(PointLoad(1, 2.0, 0.0, -20.0),))
    res = analyze(model)
    stations = res.members[0].stations
    xs = [s.x for s in stations]
    assert any(abs(x - 2.0) < 1e-12 for x in xs)
    before = min(stations, key=lambda s: abs(s.x - (2.0 - 1e-6 * 6.0)))
    at = min(stations, key=lambda s: abs(s.x - 2.0))
    assert before.shear == pytest.approx(40.0 / 3.0, rel=1e-9)
    assert at.shear == pytest.approx(-20.0 / 3.0, rel=1e-9)
    assert before.moment == pytest.approx(at.moment, abs=1e-4)
    assert at.moment == pytest.approx(80.0 / 3.0, rel=1e-9)


def test_point_load_local_axes_on_inclined_member() -> None:
    """Local transverse point load P=10 kN at midspan of a 5 m member (3-4-5 slope)."""
    model = Model(
        "inclined-point",
        nodes=(Node(1, 0.0, 0.0), Node(2, 4.0, 3.0)),
        elements=(Element(1, 1, 2, "frame", E, A, I),),
        supports=(Support(1, True, True, False), Support(2, False, True, False)),
        point_loads=(PointLoad(1, 2.5, 0.0, -10.0, axes="local"),),
    )
    res = analyze(model)
    # local (0,-10) -> global (6,-8) kN at midspan (2, 1.5)
    # moment about node 1: 4*R2y + 2*(-8) - 1.5*6 = 0 -> R2y = 6.25
    r1, r2 = res.nodes
    assert r2.ry == pytest.approx(6.25, rel=1e-12)
    assert r1.ry == pytest.approx(1.75, rel=1e-12)
    assert r1.rx == pytest.approx(-6.0, rel=1e-12)
    assert r2.rx == pytest.approx(0.0, abs=1e-9)
    assert res.equilibrium.ok


def test_point_load_global_components_on_inclined_member() -> None:
    model = Model(
        "inclined-global",
        nodes=(Node(1, 0.0, 0.0), Node(2, 4.0, 3.0)),
        elements=(Element(1, 1, 2, "frame", E, A, I),),
        supports=(Support(1, True, True, False), Support(2, False, True, False)),
        point_loads=(PointLoad(1, 2.5, 0.0, -10.0),),
    )
    res = analyze(model)
    # vertical -10 kN at midspan (2, 1.5): R2y = 5, R1y = 5, R1x = 0
    assert res.nodes[1].ry == pytest.approx(5.0, rel=1e-12)
    assert res.nodes[0].ry == pytest.approx(5.0, rel=1e-12)
    assert res.nodes[0].rx == pytest.approx(0.0, abs=1e-9)
    assert res.equilibrium.ok


def test_trapezoidal_full_span_matches_analytical() -> None:
    w1, w2, L = 10.0, 20.0, 6.0
    model = _beam(distributed_loads=(DistributedLoad(1, 0.0, -w1, wy2=-w2),))
    res = analyze(model)
    W = (w1 + w2) / 2 * L
    xc = L * (w1 + 2 * w2) / (3 * (w1 + w2))
    r1 = W * (L - xc) / L
    r2 = W * xc / L
    k = (w2 - w1) / L
    xstar = (-w1 + math.sqrt(w1 * w1 + 2 * k * r1)) / k
    mmax = r1 * xstar - w1 * xstar**2 / 2 - k * xstar**3 / 6
    assert res.nodes[0].ry == pytest.approx(r1, rel=1e-12)
    assert res.nodes[1].ry == pytest.approx(r2, rel=1e-12)
    assert res.max_moment == pytest.approx(mmax, rel=1e-12)
    assert res.summary.moment.max.x == pytest.approx(xstar, rel=1e-9)
    assert res.equilibrium.ok


def test_partial_trapezoidal_load_matches_analytical() -> None:
    w1, w2, L = 10.0, 20.0, 6.0
    a, b = 1.0, 4.0
    model = _beam(distributed_loads=(DistributedLoad(1, 0.0, -w1, wy2=-w2, a=a, b=b),))
    res = analyze(model)
    h = b - a
    k = (w2 - w1) / h
    W = (w1 + w2) / 2 * h
    xc = a + h * (w1 + 2 * w2) / (3 * (w1 + w2))
    r1 = W * (L - xc) / L
    r2 = W * xc / L
    u = (-w1 + math.sqrt(w1 * w1 + 2 * k * r1)) / k
    xstar = a + u
    mmax = r1 * xstar - (w1 * u**2 / 2 + k * u**3 / 6)
    assert res.nodes[0].ry == pytest.approx(r1, rel=1e-12)
    assert res.nodes[1].ry == pytest.approx(r2, rel=1e-12)
    assert res.max_moment == pytest.approx(mmax, rel=1e-12)
    assert res.summary.moment.max.x == pytest.approx(xstar, rel=1e-9)
    xs = [s.x for s in res.members[0].stations]
    assert any(abs(x - a) < 1e-12 for x in xs)
    assert any(abs(x - b) < 1e-12 for x in xs)
    assert res.equilibrium.ok


def test_local_transverse_load_on_inclined_member() -> None:
    model = Model(
        "inclined-local",
        nodes=(Node(1, 0.0, 0.0), Node(2, 4.0, 3.0)),
        elements=(Element(1, 1, 2, "frame", E, A, I),),
        supports=(Support(1, True, True, False), Support(2, False, True, False)),
        distributed_loads=(DistributedLoad(1, 0.0, -10.0, axes="local"),),
    )
    res = analyze(model)
    r1, r2 = res.nodes
    assert r1.rx == pytest.approx(-30.0, rel=1e-12)
    assert r1.ry == pytest.approx(8.75, rel=1e-12)
    assert r2.rx == pytest.approx(0.0, abs=1e-9)
    assert r2.ry == pytest.approx(31.25, rel=1e-12)
    assert res.max_moment == pytest.approx(31.25, rel=1e-12)
    assert res.equilibrium.ok


def test_uniform_load_is_special_case_of_trapezoid() -> None:
    legacy = _beam(distributed_loads=(DistributedLoad(1, 0.0, -20.0),))
    explicit = _beam(
        distributed_loads=(DistributedLoad(1, 0.0, -20.0, wx2=0.0, wy2=-20.0, a=0.0, b=6.0),)
    )
    r_legacy, r_explicit = analyze(legacy), analyze(explicit)
    assert r_legacy.nodes == r_explicit.nodes
    assert r_legacy.members == r_explicit.members
    assert r_legacy.equilibrium == r_explicit.equilibrium


def test_multiple_loads_on_same_member_superpose() -> None:
    p1 = _beam(point_loads=(PointLoad(1, 2.0, 0.0, -10.0),))
    p2 = _beam(point_loads=(PointLoad(1, 4.0, 0.0, -15.0),))
    both = _beam(point_loads=(PointLoad(1, 2.0, 0.0, -10.0), PointLoad(1, 4.0, 0.0, -15.0)))
    r1, r2, rb = analyze(p1), analyze(p2), analyze(both)
    assert rb.nodes[0].ry == pytest.approx(r1.nodes[0].ry + r2.nodes[0].ry, rel=1e-12)
    assert rb.nodes[1].ry == pytest.approx(r1.nodes[1].ry + r2.nodes[1].ry, rel=1e-12)
    assert rb.max_moment == pytest.approx(
        max(s.moment for s in rb.members[0].stations), rel=1e-12
    )
    assert rb.equilibrium.ok


def test_equivalent_load_integrates_total_force_and_moment() -> None:
    L = 6.0
    tr = Trapezoid(1.0, 4.0, 3.0, -2.0, -10.0, -20.0)
    q = trapezoid_equivalent_load(tr.wx1, tr.wx2, tr.wy1, tr.wy2, tr.a, tr.b, L)
    # total axial force = ∫ wx dx = (3 + (-2))/2 * 3 = 1.5
    assert q[0] + q[3] == pytest.approx(1.5, rel=1e-12)
    # total transverse force = ∫ wy dx = (-10 + -20)/2 * 3 = -45
    assert q[1] + q[4] == pytest.approx(-45.0, rel=1e-12)
    # moment about end i: q[2] + q[5] + L*q[4] = ∫ wy(x)·x dx
    h = 3.0
    i1 = h * h * (-10.0 + 2.0 * (-20.0)) / 6.0
    expected_moment = 1.0 * (-45.0) + i1
    assert q[2] + q[5] + L * q[4] == pytest.approx(expected_moment, rel=1e-12)


def test_equivalent_load_uniform_matches_legacy_formula() -> None:
    L = 6.0
    wlx, wly = 2.0, -20.0
    q = trapezoid_equivalent_load(wlx, wlx, wly, wly, 0.0, L, L)
    legacy = local_equivalent_load(wlx, wly, L)
    for a, b in zip(q, legacy):
        assert a == pytest.approx(b, rel=1e-12)
    pf = point_equivalent_load(0.0, -10.0, 2.0, L)
    assert pf[1] + pf[4] == pytest.approx(-10.0, rel=1e-12)
    assert pf[2] + pf[5] + L * pf[4] == pytest.approx(-20.0, rel=1e-12)


def test_fixed_end_forces_are_negative_equivalent_load() -> None:
    loads = LocalLoads(
        distributed=(Trapezoid(0.0, 6.0, 0.0, 0.0, -10.0, -20.0),),
        points=(PointForce(2.0, 0.0, -5.0),),
    )
    q = equivalent_load(loads, 6.0)
    f = fixed_end_forces_from_loads(loads, 6.0)
    assert f == [-v for v in q]


@pytest.mark.parametrize("a", [0.0, 6.0, -1.0, 7.0])
def test_point_load_position_validation(a: float) -> None:
    raw = {
        "nodes": [{"id": 1, "x": 0, "y": 0}, {"id": 2, "x": 6, "y": 0}],
        "elements": [{"id": 1, "i": 1, "j": 2, "type": "frame", "E": E, "A": A, "I": I}],
        "supports": [{"node": 1, "ux": True, "uy": True, "rz": False}],
        "point_loads": [{"element": 1, "a": a, "fx": 0, "fy": -10}],
    }
    with pytest.raises(ModelError) as info:
        model_from_dict(raw)
    assert "0 < a < L" in str(info.value)


def test_point_load_on_truss_rejected() -> None:
    raw = {
        "nodes": [{"id": 1, "x": 0, "y": 0}, {"id": 2, "x": 4, "y": 0}],
        "elements": [{"id": 1, "i": 1, "j": 2, "type": "truss", "E": E, "A": A, "I": 0}],
        "supports": [{"node": 1, "ux": True, "uy": True, "rz": True}],
        "point_loads": [{"element": 1, "a": 2, "fx": 0, "fy": -10}],
    }
    with pytest.raises(ModelError) as info:
        model_from_dict(raw)
    assert "truss" in str(info.value)


@pytest.mark.parametrize(
    ("a", "b"),
    [(2.0, 2.0), (3.0, 2.0), (-0.5, 2.0), (1.0, 6.5)],
)
def test_distributed_load_range_validation(a: float, b: float) -> None:
    raw = {
        "nodes": [{"id": 1, "x": 0, "y": 0}, {"id": 2, "x": 6, "y": 0}],
        "elements": [{"id": 1, "i": 1, "j": 2, "type": "frame", "E": E, "A": A, "I": I}],
        "supports": [{"node": 1, "ux": True, "uy": True, "rz": False}],
        "distributed_loads": [{"element": 1, "wx": 0, "wy": -10, "a": a, "b": b}],
    }
    with pytest.raises(ModelError) as info:
        model_from_dict(raw)
    assert "0 <= a < b <= L" in str(info.value)


def test_invalid_axes_rejected() -> None:
    raw = {
        "nodes": [{"id": 1, "x": 0, "y": 0}, {"id": 2, "x": 6, "y": 0}],
        "elements": [{"id": 1, "i": 1, "j": 2, "type": "frame", "E": E, "A": A, "I": I}],
        "supports": [{"node": 1, "ux": True, "uy": True, "rz": False}],
        "distributed_loads": [{"element": 1, "wx": 0, "wy": -10, "axes": "polar"}],
    }
    with pytest.raises(ModelError) as info:
        model_from_dict(raw)
    assert "axes" in str(info.value)


def test_point_load_combined_with_nodal_load() -> None:
    model = _beam(
        nodal_loads=(NodalLoad(2, 0.0, -10.0),),
        point_loads=(PointLoad(1, 3.0, 0.0, -10.0),),
    )
    res = analyze(model)
    # midspan point load 10 + tip load 10: R1 = 5, R2 = 5 + 10 = 15
    assert res.nodes[0].ry == pytest.approx(5.0, rel=1e-12)
    assert res.nodes[1].ry == pytest.approx(15.0, rel=1e-12)
    assert res.equilibrium.ok
