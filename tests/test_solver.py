"""Solver behaviour tests beyond the closed-form benchmarks."""

from __future__ import annotations

import math

import pytest

from framegenius.model import (
    DistributedLoad,
    Element,
    Model,
    NodalLoad,
    Node,
    Support,
)
from framegenius.solver import AnalysisError, analyze

E = 30e6
A = 0.09
I = 0.0054
EA = E * A
EI = E * I


def test_inclined_member_with_vertical_udl_balances() -> None:
    """A 5 m member at 3-4-5 slope carries a vertical UDL over its 4 m horizontal projection."""
    nodes = (Node(1, 0.0, 0.0), Node(2, 4.0, 3.0))
    elements = (Element(1, 1, 2, "frame", E, A, I),)
    supports = (Support(1, True, True, False), Support(2, False, True, False))
    w = 12.0
    model = Model(
        "inclined", nodes=nodes, elements=elements, supports=supports,
        distributed_loads=(DistributedLoad(1, 0.0, -w),),
    )
    res = analyze(model)
    assert res.equilibrium.ok
    # the load acts per metre of member length: 12 kN/m * 5 m = 60 kN, split evenly
    r1, r2 = res.nodes
    assert r1.ry == pytest.approx(30.0, rel=1e-9)
    assert r2.ry == pytest.approx(30.0, rel=1e-9)
    # member axial thrust along the incline balances the horizontal component
    member = res.members[0]
    assert member.length == pytest.approx(5.0)
    assert member.angle == pytest.approx(math.atan2(3.0, 4.0))
    # no horizontal external forces -> horizontal reactions cancel
    assert r1.rx + r2.rx == pytest.approx(0.0, abs=1e-9)


def test_symmetric_frame_gives_symmetric_response() -> None:
    nodes = (
        Node(1, 0, 0), Node(2, 0, 4), Node(3, 6, 4), Node(4, 6, 0),
    )
    elements = (
        Element(1, 1, 2, "frame", E, A, I),
        Element(2, 2, 3, "frame", E, A, I),
        Element(3, 3, 4, "frame", E, A, I),
    )
    supports = (Support(1, True, True, True), Support(4, True, True, True))
    model = Model(
        "symmetric", nodes=nodes, elements=elements, supports=supports,
        distributed_loads=(DistributedLoad(2, 0.0, -18.0),),
    )
    res = analyze(model)
    n = {r.node: r for r in res.nodes}
    assert n[2].ux == pytest.approx(-n[3].ux, abs=1e-12)
    assert n[2].uy == pytest.approx(n[3].uy, abs=1e-12)
    assert n[2].rz == pytest.approx(-n[3].rz, abs=1e-12)
    assert n[1].rx == pytest.approx(-n[4].rx, abs=1e-9)
    assert n[1].ry == pytest.approx(n[4].ry, rel=1e-12)
    assert n[1].rm == pytest.approx(-n[4].rm, rel=1e-12)
    assert abs(n[2].ux) < 1e-3  # only the small axial shortening of the beam causes sway


def test_truss_rotational_dofs_are_inactive() -> None:
    nodes = (Node(1, 0, 0), Node(2, 4, 3))
    elements = (Element(1, 1, 2, "truss", E, A, 0.0),)
    supports = (Support(1, True, True, True), Support(2, True, False, True))
    model = Model(
        "truss", nodes=nodes, elements=elements, supports=supports,
        nodal_loads=(NodalLoad(2, 0.0, -10.0),),
    )
    res = analyze(model)
    member = res.members[0]
    expected_axial = -10.0 * 5.0 / 3.0
    assert member.axial_i == pytest.approx(expected_axial, rel=1e-12)
    assert abs(member.moment_i) < 1e-12
    assert res.max_rotation == 0.0
    assert all(abs(r.rm) < 1e-9 for r in res.nodes)


def test_hinge_releases_end_moment() -> None:
    """A fixed-supported beam with a hinge at the left end behaves as a propped cantilever."""
    nodes = (Node(1, 0, 0), Node(2, 6, 0))
    elements = (Element(1, 1, 2, "frame", E, A, I, hinge_i=True),)
    supports = (Support(1, True, True, True), Support(2, True, True, True))
    model = Model(
        "hinge", nodes=nodes, elements=elements, supports=supports,
        distributed_loads=(DistributedLoad(1, 0.0, -20.0),),
    )
    res = analyze(model)
    member = res.members[0]
    assert member.moment_i == pytest.approx(0.0, abs=1e-9)
    assert member.moment_j == pytest.approx(-20.0 * 36.0 / 8.0, rel=1e-12)
    assert res.nodes[0].ry == pytest.approx(3.0 * 20.0 * 6.0 / 8.0, rel=1e-12)
    assert res.nodes[1].ry == pytest.approx(5.0 * 20.0 * 6.0 / 8.0, rel=1e-12)
    assert res.nodes[0].rm == pytest.approx(0.0, abs=1e-9)
    assert res.equilibrium.ok


def test_mechanism_is_reported_as_unstable() -> None:
    nodes = (Node(1, 0, 0), Node(2, 4, 0))
    elements = (Element(1, 1, 2, "frame", E, A, I),)
    supports = (Support(1, True, True, False), Support(2, False, False, False))
    model = Model("mechanism", nodes=nodes, elements=elements, supports=supports)
    with pytest.raises(AnalysisError) as info:
        analyze(model)
    assert "unstable" in str(info.value)


def test_determinism_and_station_count() -> None:
    nodes = (Node(1, 0, 0), Node(2, 6, 0))
    elements = (Element(1, 1, 2, "frame", E, A, I),)
    supports = (Support(1, True, True, False), Support(2, False, True, False))
    model = Model(
        "beam", nodes=nodes, elements=elements, supports=supports,
        distributed_loads=(DistributedLoad(1, 0.0, -20.0),),
    )
    first = analyze(model, stations=21)
    second = analyze(model, stations=21)
    assert first == second
    stations = first.members[0].stations
    assert len(stations) == 21
    assert stations[0].x == 0.0
    assert stations[-1].x == pytest.approx(6.0)
    assert max(s.moment for s in stations) == pytest.approx(90.0, rel=1e-12)
    assert max(s.moment for s in stations) == pytest.approx(first.max_moment)


def test_axial_bar_tension_and_elongation() -> None:
    nodes = (Node(1, 0, 0), Node(2, 3, 0))
    elements = (Element(1, 1, 2, "truss", E, A, 0.0),)
    supports = (Support(1, True, True, True),)
    model = Model(
        "bar", nodes=nodes, elements=elements, supports=supports,
        nodal_loads=(NodalLoad(2, 30.0, 0.0, 0.0),),
    )
    res = analyze(model)
    elongation = 30.0 * 3.0 / EA
    assert res.nodes[1].ux == pytest.approx(elongation, rel=1e-12)
    assert res.members[0].axial_i == pytest.approx(30.0, rel=1e-12)
    assert res.nodes[0].rx == pytest.approx(-30.0, rel=1e-12)


def test_point_moment_load_and_rotation() -> None:
    nodes = (Node(1, 0, 0), Node(2, 4, 0))
    elements = (Element(1, 1, 2, "frame", E, A, I),)
    supports = (Support(1, True, True, True),)
    model = Model(
        "moment", nodes=nodes, elements=elements, supports=supports,
        nodal_loads=(NodalLoad(2, 0.0, 0.0, 20.0),),
    )
    res = analyze(model)
    assert res.nodes[1].rz == pytest.approx(20.0 * 4.0 / EI, rel=1e-12)
    assert res.members[0].moment_i == pytest.approx(20.0, rel=1e-12)
    assert res.nodes[0].rm == pytest.approx(-20.0, rel=1e-12)
