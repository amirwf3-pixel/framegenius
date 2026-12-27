"""Support settlements and inclined (rotated) supports."""

from __future__ import annotations

import math

import pytest

from framegenius.io import model_from_dict
from framegenius.model import Element, Model, ModelError, NodalLoad, Node, Support
from framegenius.solver import analyze

E = 30e6
A = 0.09
I = 0.0054
EI = E * I


def test_fixed_fixed_beam_settlement() -> None:
    delta = 0.01
    model = Model(
        "settlement",
        nodes=(Node(1, 0.0, 0.0), Node(2, 6.0, 0.0)),
        elements=(Element(1, 1, 2, "frame", E, A, I),),
        supports=(
            Support(1, True, True, True),
            Support(2, True, True, True, settle_uy=-delta),
        ),
    )
    res = analyze(model)
    m_end = 6.0 * EI * delta / 36.0
    r_end = 12.0 * EI * delta / 216.0
    n1, n2 = res.nodes
    assert n1.uy == pytest.approx(0.0, abs=1e-12)
    assert n2.uy == pytest.approx(-delta, rel=1e-12)
    assert n1.rz == pytest.approx(0.0, abs=1e-12)
    assert n2.rz == pytest.approx(0.0, abs=1e-12)
    assert n1.ry == pytest.approx(r_end, rel=1e-12)
    assert n2.ry == pytest.approx(-r_end, rel=1e-12)
    assert n1.rm == pytest.approx(m_end, rel=1e-12)
    assert n2.rm == pytest.approx(m_end, rel=1e-12)
    member = res.members[0]
    assert member.moment_i == pytest.approx(-m_end, rel=1e-12)
    assert member.moment_j == pytest.approx(m_end, rel=1e-12)
    assert res.max_moment == pytest.approx(m_end, rel=1e-12)
    assert res.equilibrium.ok


def test_simply_supported_beam_settlement_is_rigid_rotation() -> None:
    delta = 0.01
    model = Model(
        "ss-settlement",
        nodes=(Node(1, 0.0, 0.0), Node(2, 6.0, 0.0)),
        elements=(Element(1, 1, 2, "frame", E, A, I),),
        supports=(
            Support(1, True, True, False),
            Support(2, False, True, False, settle_uy=-delta),
        ),
    )
    res = analyze(model)
    n1, n2 = res.nodes
    assert n2.uy == pytest.approx(-delta, rel=1e-12)
    assert n1.rz == pytest.approx(-delta / 6.0, rel=1e-12)
    assert n2.rz == pytest.approx(-delta / 6.0, rel=1e-12)
    assert res.max_moment == pytest.approx(0.0, abs=1e-9)
    assert n1.ry == pytest.approx(0.0, abs=1e-9)
    assert n2.ry == pytest.approx(0.0, abs=1e-9)
    assert res.equilibrium.ok


def test_settlement_rotation_and_horizontal() -> None:
    model = Model(
        "settle-rz",
        nodes=(Node(1, 0.0, 0.0), Node(2, 6.0, 0.0)),
        elements=(Element(1, 1, 2, "frame", E, A, I),),
        supports=(
            Support(1, True, True, True),
            Support(2, True, True, True, settle_rz=0.001),
        ),
    )
    res = analyze(model)
    # end moments for a prescribed rotation θ at the right end: −2EIθ/L and +4EIθ/L
    assert res.members[0].moment_i == pytest.approx(-2.0 * EI * 0.001 / 6.0, rel=1e-9)
    assert res.members[0].moment_j == pytest.approx(4.0 * EI * 0.001 / 6.0, rel=1e-9)
    assert res.equilibrium.ok


def test_inclined_roller_reactions_follow_normal_direction() -> None:
    theta = 30.0
    model = Model(
        "inclined-roller",
        nodes=(Node(1, 0.0, 0.0), Node(2, 2.0, 0.0), Node(3, 4.0, 0.0)),
        elements=(Element(1, 1, 2, "frame", E, A, I), Element(2, 2, 3, "frame", E, A, I)),
        supports=(
            Support(1, True, True, False),
            Support(3, False, True, False, angle=theta),
        ),
        nodal_loads=(NodalLoad(2, 0.0, -10.0),),
    )
    res = analyze(model)
    lam = 5.0 / math.cos(math.radians(theta))
    n1, _, n3 = res.nodes
    assert n1.rx == pytest.approx(lam * math.sin(math.radians(theta)), rel=1e-12)
    assert n1.ry == pytest.approx(5.0, rel=1e-12)
    assert n3.rx == pytest.approx(-lam * math.sin(math.radians(theta)), rel=1e-12)
    assert n3.ry == pytest.approx(5.0, rel=1e-12)
    assert n3.rx / n3.ry == pytest.approx(-math.tan(math.radians(theta)), rel=1e-12)
    assert n3.support_angle == pytest.approx(theta)
    assert res.members[0].axial_i == pytest.approx(-lam * math.sin(math.radians(theta)), rel=1e-12)
    assert res.max_moment == pytest.approx(10.0, rel=1e-12)
    assert res.equilibrium.ok


def test_inclined_roller_with_settlement() -> None:
    theta = 30.0
    model = Model(
        "inclined-settlement",
        nodes=(Node(1, 0.0, 0.0), Node(2, 4.0, 0.0)),
        elements=(Element(1, 1, 2, "frame", E, A, I),),
        supports=(
            Support(1, True, True, True),
            Support(2, False, True, False, angle=theta, settle_uy=-0.01),
        ),
    )
    res = analyze(model)
    n1, n2 = res.nodes
    # prescribed normal displacement = global (0, -0.01) · n, n = (-sinθ, cosθ)
    normal_disp = n2.ux * (-math.sin(math.radians(theta))) + n2.uy * math.cos(math.radians(theta))
    assert normal_disp == pytest.approx(-0.01 * math.cos(math.radians(theta)), rel=1e-9)
    assert n2.rx / n2.ry == pytest.approx(-math.tan(math.radians(theta)), rel=1e-9)
    assert n2.rm == pytest.approx(0.0, abs=1e-9)
    assert res.equilibrium.ok


def test_rotated_fixed_support_equals_standard_fixed_support() -> None:
    def build(angle: float) -> Model:
        return Model(
            "fixed",
            nodes=(Node(1, 0.0, 0.0), Node(2, 4.0, 0.0)),
            elements=(Element(1, 1, 2, "frame", E, A, I),),
            supports=(Support(1, True, True, True, angle=angle),),
            nodal_loads=(NodalLoad(2, 5.0, -10.0, 3.0),),
        )

    std = analyze(build(0.0))
    rot = analyze(build(45.0))
    for a, b in zip(std.nodes, rot.nodes):
        assert a.ux == pytest.approx(b.ux, abs=1e-12)
        assert a.uy == pytest.approx(b.uy, abs=1e-12)
        assert a.rz == pytest.approx(b.rz, abs=1e-12)
        assert a.rx == pytest.approx(b.rx, abs=1e-9)
        assert a.ry == pytest.approx(b.ry, abs=1e-9)
        assert a.rm == pytest.approx(b.rm, abs=1e-9)
    assert rot.equilibrium.ok


def test_angle_180_and_360_are_equivalent_to_zero_for_roller() -> None:
    def build(angle: float) -> Model:
        return Model(
            "roller",
            nodes=(Node(1, 0.0, 0.0), Node(2, 4.0, 0.0)),
            elements=(Element(1, 1, 2, "frame", E, A, I),),
            supports=(Support(1, True, True, False), Support(2, False, True, False, angle=angle)),
            nodal_loads=(NodalLoad(2, 0.0, -10.0),),
        )

    base = analyze(build(0.0))
    for angle in (180.0, 360.0):
        res = analyze(build(angle))
        for a, b in zip(base.nodes, res.nodes):
            assert a.ux == pytest.approx(b.ux, abs=1e-12)
            assert a.uy == pytest.approx(b.uy, abs=1e-12)
            assert a.rx == pytest.approx(b.rx, abs=1e-9)
            assert a.ry == pytest.approx(b.ry, abs=1e-9)
        assert res.equilibrium.ok


def test_inclined_roller_90_degrees_restrains_horizontal() -> None:
    model = Model(
        "wall-roller",
        nodes=(Node(1, 0.0, 0.0), Node(2, 0.0, 4.0)),
        elements=(Element(1, 1, 2, "frame", E, A, I),),
        supports=(Support(1, True, True, False), Support(2, False, True, False, angle=90.0)),
        nodal_loads=(NodalLoad(2, 0.0, -10.0),),
    )
    res = analyze(model)
    # normal at 90° is (−1, 0): horizontal restraint, vertical (local x') free
    assert res.nodes[1].rx == pytest.approx(0.0, abs=1e-9)
    assert res.nodes[1].ry == pytest.approx(0.0, abs=1e-9)
    assert res.nodes[0].ry == pytest.approx(10.0, rel=1e-12)
    assert res.members[0].axial_i == pytest.approx(-10.0, rel=1e-12)
    assert res.equilibrium.ok


@pytest.mark.parametrize(
    ("field", "value", "message"),
    [
        ("angle", -1.0, "angle"),
        ("angle", 361.0, "angle"),
        ("settle_ux", 2.0, "settlement ux"),
        ("settle_uy", -2.0, "settlement uy"),
        ("settle_rz", 0.5, "settlement rz"),
    ],
)
def test_support_range_validation(field: str, value: float, message: str) -> None:
    raw = {
        "nodes": [{"id": 1, "x": 0, "y": 0}, {"id": 2, "x": 4, "y": 0}],
        "elements": [{"id": 1, "i": 1, "j": 2, "type": "frame", "E": E, "A": A, "I": I}],
        "supports": [{"node": 1, "ux": True, "uy": True, "rz": True, field: value}],
    }
    with pytest.raises(ModelError) as info:
        model_from_dict(raw)
    assert message in str(info.value)


def test_support_angle_boundaries_accepted() -> None:
    for angle in (0.0, 360.0):
        raw = {
            "nodes": [{"id": 1, "x": 0, "y": 0}, {"id": 2, "x": 4, "y": 0}],
            "elements": [{"id": 1, "i": 1, "j": 2, "type": "frame", "E": E, "A": A, "I": I}],
            "supports": [{"node": 1, "ux": True, "uy": True, "rz": True, "angle": angle}],
        }
        model_from_dict(raw)
