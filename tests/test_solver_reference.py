"""Reference solutions for the direct-stiffness solver (beams, truss and portal frame)."""

from __future__ import annotations

import math

import pytest

from framegenius.element import (
    LocalLoads,
    PointForce,
    Trapezoid,
    particular_displacements,
    particular_solution,
    shape_functions,
)
from framegenius.model import (
    DistributedLoad,
    Element,
    Model,
    NodalLoad,
    Node,
    Support,
)
from framegenius.solver import analyze

E = 30e6
E_CONC = 4700.0 * math.sqrt(30.0) * 1000.0
A = 0.18
I = 0.0054


def _portal(e: float) -> Model:
    return Model(
        "portal",
        nodes=(Node(1, 0.0, 0.0), Node(2, 0.0, 4.0), Node(3, 6.0, 4.0), Node(4, 6.0, 0.0)),
        elements=(
            Element(1, 1, 2, "frame", e, A, I),
            Element(2, 2, 3, "frame", e, A, I),
            Element(3, 3, 4, "frame", e, A, I),
        ),
        supports=(Support(1, True, True, True), Support(4, True, True, True)),
        nodal_loads=(NodalLoad(2, 30.0, 0.0, 0.0),),
        distributed_loads=(DistributedLoad(2, 0.0, -20.0),),
    )


def test_simply_supported_beam_udl() -> None:
    model = Model(
        "simple-beam",
        nodes=(Node(1, 0.0, 0.0), Node(2, 6.0, 0.0)),
        elements=(Element(1, 1, 2, "frame", E, A, I),),
        supports=(Support(1, True, True, False), Support(2, False, True, False)),
        distributed_loads=(DistributedLoad(1, 0.0, -20.0),),
    )
    res = analyze(model)
    assert res.equilibrium.ok
    assert res.nodes[0].ry == pytest.approx(60.0, rel=1e-12)
    assert res.nodes[1].ry == pytest.approx(60.0, rel=1e-12)
    assert res.max_moment == pytest.approx(90.0, rel=1e-12)
    assert res.summary.moment.max.value == pytest.approx(90.0, rel=1e-12)
    assert res.summary.moment.max.x == pytest.approx(3.0, rel=1e-9)
    assert res.members[0].shear_i == pytest.approx(60.0, rel=1e-12)
    assert res.members[0].shear_j == pytest.approx(-60.0, rel=1e-12)
    expected = 5.0 * 20.0 * 6.0**4 / (384.0 * E * I)
    assert res.max_displacement == pytest.approx(expected, rel=1e-9)
    assert res.summary.displacement.element == 1
    assert res.summary.displacement.x == pytest.approx(3.0, rel=1e-6)


def test_cantilever_tip_point_load() -> None:
    steel_e, steel_a, steel_i = 200e6, 0.01, 0.0002
    model = Model(
        "cantilever",
        nodes=(Node(1, 0.0, 0.0), Node(2, 4.0, 0.0)),
        elements=(Element(1, 1, 2, "frame", steel_e, steel_a, steel_i),),
        supports=(Support(1, True, True, True),),
        nodal_loads=(NodalLoad(2, 0.0, -15.0),),
    )
    res = analyze(model)
    assert res.equilibrium.ok
    assert res.nodes[0].ry == pytest.approx(15.0, rel=1e-12)
    assert res.nodes[0].rm == pytest.approx(60.0, rel=1e-12)
    assert res.members[0].moment_i == pytest.approx(-60.0, rel=1e-12)
    assert res.members[0].shear_i == pytest.approx(15.0, rel=1e-12)
    assert res.nodes[1].uy == pytest.approx(-15.0 * 4.0**3 / (3.0 * steel_e * steel_i), rel=1e-12)
    assert res.nodes[1].rz == pytest.approx(-15.0 * 4.0**2 / (2.0 * steel_e * steel_i), rel=1e-12)
    assert res.max_displacement == pytest.approx(0.008, rel=1e-9)
    assert res.summary.displacement.node == 2


def test_fixed_fixed_beam_udl() -> None:
    model = Model(
        "fixed-fixed",
        nodes=(Node(1, 0.0, 0.0), Node(2, 6.0, 0.0)),
        elements=(Element(1, 1, 2, "frame", E, A, I),),
        supports=(Support(1, True, True, True), Support(2, True, True, True)),
        distributed_loads=(DistributedLoad(1, 0.0, -20.0),),
    )
    res = analyze(model)
    assert res.equilibrium.ok
    assert res.nodes[0].ry == pytest.approx(60.0, rel=1e-12)
    assert res.nodes[1].ry == pytest.approx(60.0, rel=1e-12)
    assert res.nodes[0].rm == pytest.approx(60.0, rel=1e-12)
    assert res.nodes[1].rm == pytest.approx(-60.0, rel=1e-12)
    assert res.members[0].moment_i == pytest.approx(-60.0, rel=1e-12)
    assert res.members[0].moment_j == pytest.approx(-60.0, rel=1e-12)
    mid = next(s for s in res.members[0].stations if abs(s.x - 3.0) < 1e-9)
    assert mid.moment == pytest.approx(30.0, rel=1e-12)
    assert res.members[0].shear_i == pytest.approx(60.0, rel=1e-12)
    assert res.members[0].shear_j == pytest.approx(-60.0, rel=1e-12)
    expected = 20.0 * 6.0**4 / (384.0 * E * I)
    assert res.max_displacement == pytest.approx(expected, rel=1e-9)
    assert res.summary.displacement.element == 1
    assert res.summary.displacement.x == pytest.approx(3.0, rel=1e-6)


def test_two_bar_truss_with_bottom_chord() -> None:
    model = Model(
        "truss",
        nodes=(Node(1, 0.0, 0.0), Node(2, 4.0, 0.0), Node(3, 2.0, 3.0)),
        elements=(
            Element(1, 1, 3, "truss", 200e6, 0.002, 0.0),
            Element(2, 2, 3, "truss", 200e6, 0.002, 0.0),
            Element(3, 1, 2, "truss", 200e6, 0.002, 0.0),
        ),
        supports=(Support(1, True, True, True), Support(2, False, True, True)),
        nodal_loads=(NodalLoad(3, 0.0, -20.0),),
    )
    res = analyze(model)
    assert res.equilibrium.ok
    assert res.nodes[0].rx == pytest.approx(0.0, abs=1e-9)
    assert res.nodes[0].ry == pytest.approx(10.0, rel=1e-12)
    assert res.nodes[1].ry == pytest.approx(10.0, rel=1e-12)
    expected_diag = -10.0 * math.sqrt(13.0) / 3.0
    assert res.members[0].axial_i == pytest.approx(expected_diag, rel=1e-12)
    assert res.members[1].axial_i == pytest.approx(expected_diag, rel=1e-12)
    assert res.members[2].axial_i == pytest.approx(20.0 / 3.0, rel=1e-12)
    assert res.nodes[2].ux == pytest.approx(3.3333333333333335e-05, rel=1e-9)
    assert res.nodes[2].uy == pytest.approx(-0.00015242268494731071, rel=1e-9)
    assert res.max_displacement == pytest.approx(0.00015602495312499936, rel=1e-9)
    assert res.summary.displacement.node == 3


def test_reference_portal_frame() -> None:
    res = analyze(_portal(E_CONC))
    assert res.equilibrium.ok
    n1, _, _, n4 = res.nodes
    assert n1.rx == pytest.approx(1.6413975, rel=1e-6)
    assert n1.ry == pytest.approx(52.0212766, rel=1e-6)
    assert n1.rm == pytest.approx(14.2312655, rel=1e-6)
    assert n4.rx == pytest.approx(-31.6413975, rel=1e-6)
    assert n4.ry == pytest.approx(67.9787234, rel=1e-6)
    assert n4.rm == pytest.approx(57.8963941, rel=1e-6)

    m1, m2, m3 = res.members
    assert m1.axial_i == pytest.approx(-52.0212766, rel=1e-6)
    assert m1.shear_i == pytest.approx(-1.6413975, rel=1e-6)
    assert m1.moment_i == pytest.approx(-14.2312655, rel=1e-6)
    assert m1.moment_j == pytest.approx(-20.7968555, rel=1e-6)
    assert m2.axial_i == pytest.approx(-31.6413975, rel=1e-6)
    assert m2.shear_i == pytest.approx(52.0212766, rel=1e-6)
    assert m2.moment_i == pytest.approx(-20.7968555, rel=1e-6)
    assert m2.shear_j == pytest.approx(-67.9787234, rel=1e-6)
    assert m2.moment_j == pytest.approx(-68.6691959, rel=1e-6)
    assert m3.axial_i == pytest.approx(-67.9787234, rel=1e-6)
    assert m3.shear_i == pytest.approx(31.6413975, rel=1e-6)
    assert m3.moment_i == pytest.approx(-68.6691959, rel=1e-6)
    assert m3.moment_j == pytest.approx(57.8963941, rel=1e-6)

    span = next(s for s in m2.stations if abs(s.shear) < 1e-6)
    assert span.x == pytest.approx(2.60106383, rel=1e-6)
    assert span.moment == pytest.approx(46.8584750, rel=1e-6)
    assert res.max_displacement == pytest.approx(0.0013943325746729037, rel=1e-6)
    assert res.summary.displacement.element == 2
    assert res.summary.displacement.x == pytest.approx(2.7290289, rel=1e-5)

    # mid-beam total deflection = Hermite + particular solution
    x = 3.0
    L = m2.length
    xi = x / L
    u_i, v_i, t_i, u_j, v_j, t_j = m2.local_displacements
    n1, n2, n3, n4, n5, n6 = shape_functions(xi)
    v_hermite = n2 * v_i + n3 * L * t_i + n5 * v_j + n6 * L * t_j
    _, v_particular = particular_displacements(m2.loads, L, E_CONC, A, I, x)
    assert v_particular == pytest.approx(-0.00048556964317833864, rel=1e-9)
    assert v_hermite + v_particular == pytest.approx(-0.001031575689055411, rel=1e-6)


def test_portal_concrete_modulus_scales_displacements_only() -> None:
    res30 = analyze(_portal(E))
    res_conc = analyze(_portal(E_CONC))
    for n30, nc in zip(res30.nodes, res_conc.nodes):
        assert nc.rx == pytest.approx(n30.rx, rel=1e-12)
        assert nc.ry == pytest.approx(n30.ry, rel=1e-12)
        assert nc.rm == pytest.approx(n30.rm, rel=1e-12)
    for m30, mc in zip(res30.members, res_conc.members):
        assert mc.axial_i == pytest.approx(m30.axial_i, rel=1e-12)
        assert mc.shear_i == pytest.approx(m30.shear_i, rel=1e-12)
        assert mc.moment_i == pytest.approx(m30.moment_i, rel=1e-12)
        assert mc.shear_j == pytest.approx(m30.shear_j, rel=1e-12)
        assert mc.moment_j == pytest.approx(m30.moment_j, rel=1e-12)
    ratio = E / E_CONC
    assert res_conc.max_displacement == pytest.approx(res30.max_displacement * ratio, rel=1e-12)
    assert res_conc.summary.displacement.x == pytest.approx(res30.summary.displacement.x, rel=1e-12)


def test_particular_solution_cache_key_tracks_member_properties_and_orientation() -> None:
    L = 6.0
    loads = LocalLoads(distributed=(Trapezoid(0.0, L, 0.0, 0.0, -20.0, -20.0),), points=())
    base = particular_solution(loads, L, E, A, I)
    assert particular_solution(loads, L, E, A, I) is base
    assert particular_solution(loads, L, E * 2.0, A, I) is not base
    assert particular_solution(loads, L, E, A * 2.0, I) is not base
    assert particular_solution(loads, L, E, A, I * 2.0) is not base
    assert particular_solution(loads, L * 2.0, E, A, I) is not base
    other_loads = LocalLoads(distributed=(Trapezoid(0.0, L, 0.0, 0.0, -10.0, -10.0),), points=())
    assert particular_solution(other_loads, L, E, A, I) is not base

    _, v_base = base.evaluate(3.0)
    _, v_e2 = particular_solution(loads, L, E * 2.0, A, I).evaluate(3.0)
    assert v_e2 == pytest.approx(v_base / 2.0, rel=1e-12)
    _, v_i2 = particular_solution(loads, L, E, A, I * 2.0).evaluate(3.0)
    assert v_i2 == pytest.approx(v_base / 2.0, rel=1e-12)
    _, v_a2 = particular_solution(loads, L, E, A * 2.0, I).evaluate(3.0)
    assert v_a2 == pytest.approx(v_base, rel=1e-12)

    # A global vertical load on a horizontal member is transverse; on a vertical
    # member it is axial.  The local loads (and therefore the cache key) differ.
    horizontal = LocalLoads(distributed=(Trapezoid(0.0, L, 0.0, 0.0, -20.0, -20.0),), points=())
    vertical = LocalLoads(distributed=(Trapezoid(0.0, L, -20.0, -20.0, 0.0, 0.0),), points=())
    assert particular_solution(vertical, L, E, A, I) is not particular_solution(horizontal, L, E, A, I)
    _, v_h = particular_solution(horizontal, L, E, A, I).evaluate(3.0)
    u_v, v_v = particular_solution(vertical, L, E, A, I).evaluate(3.0)
    assert v_h != pytest.approx(0.0, abs=1e-12)
    assert v_v == pytest.approx(0.0, abs=1e-12)
    assert u_v != pytest.approx(0.0, abs=1e-12)


def test_particular_displacements_closed_form() -> None:
    L = 6.0
    udl = LocalLoads(distributed=(Trapezoid(0.0, L, 0.0, 0.0, -20.0, -20.0),), points=())
    _, v_mid = particular_displacements(udl, L, E, A, I, 3.0)
    assert v_mid == pytest.approx(-20.0 * L**4 / (384.0 * E * I), rel=1e-12)
    _, v_end = particular_displacements(udl, L, E, A, I, L)
    assert v_end == pytest.approx(0.0, abs=1e-12)

    a, b = 2.0, 4.0
    point = LocalLoads(distributed=(), points=(PointForce(a, 0.0, -20.0),))
    _, v_point = particular_displacements(point, L, E, A, I, a)
    assert v_point == pytest.approx(-20.0 * a**3 * b**3 / (3.0 * E * I * L**3), rel=1e-12)
    _, v_point_end = particular_displacements(point, L, E, A, I, L)
    assert v_point_end == pytest.approx(0.0, abs=1e-12)

    partial = LocalLoads(distributed=(Trapezoid(1.0, 4.0, 0.0, 0.0, -10.0, -20.0),), points=())
    _, v_partial_end = particular_displacements(partial, L, E, A, I, L)
    assert v_partial_end == pytest.approx(0.0, abs=1e-12)
