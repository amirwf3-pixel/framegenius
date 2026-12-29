"""Load cases, linear combinations, envelopes and summary extrema."""

from __future__ import annotations

import pytest

from framegenius.model import (
    Combination,
    DistributedLoad,
    Element,
    LoadCase,
    Model,
    ModelError,
    NodalLoad,
    Node,
    PointLoad,
    Support,
    combination_name,
    default_combinations_for,
    effective_load_cases,
)
from framegenius.io import model_from_dict
from framegenius.solver import AnalysisError, analyze, analyze_case, analyze_full, calculation_trace

E = 30e6
A = 0.09
I = 0.0054


def _beam(**kwargs: object) -> Model:
    return Model(
        "beam",
        nodes=(Node(1, 0.0, 0.0), Node(2, 6.0, 0.0)),
        elements=(Element(1, 1, 2, "frame", E, A, I),),
        supports=(Support(1, True, True, False), Support(2, False, True, False)),
        **kwargs,  # type: ignore[arg-type]
    )


def _portal() -> Model:
    e, a, i = 1e9, 1.0, 0.000162
    return Model(
        "portal",
        nodes=(Node(1, 0, 0), Node(2, 0, 4), Node(3, 6, 4), Node(4, 6, 0)),
        elements=(
            Element(1, 1, 2, "frame", e, a, i),
            Element(2, 2, 3, "frame", e, a, i),
            Element(3, 3, 4, "frame", e, a, i),
        ),
        supports=(Support(1, True, True, True), Support(4, True, True, True)),
        nodal_loads=(NodalLoad(2, 20.0, 0.0, 0.0, load_case="W"),),
        distributed_loads=(DistributedLoad(2, 0.0, -20.0, load_case="D"),),
        load_cases=(LoadCase("D", "Dead"), LoadCase("W", "Wind")),
        combinations=(
            Combination("1.25D+1.6W", (("D", 1.25), ("W", 1.6))),
            Combination("0.9D-1.0W", (("D", 0.9), ("W", -1.0))),
        ),
    )


def test_model_without_load_cases_uses_single_default_case() -> None:
    model = _beam(distributed_loads=(DistributedLoad(1, 0.0, -20.0),))
    assert [lc.name for lc in effective_load_cases(model)] == ["D"]
    full = analyze_full(model)
    assert len(full.cases) == 1
    assert full.cases[0].name == "D"
    assert full.combinations == ()
    assert full.envelope.sources == ("D",)
    assert analyze(model) == full.primary
    assert analyze_case(model) == full.primary


def test_load_cases_are_solved_independently() -> None:
    model = _beam(
        point_loads=(PointLoad(1, 3.0, 0.0, -10.0, load_case="D"),),
        distributed_loads=(DistributedLoad(1, 0.0, -20.0, load_case="L"),),
        load_cases=(LoadCase("D"), LoadCase("L")),
    )
    full = analyze_full(model)
    cases = {cr.name: cr.result for cr in full.cases}
    assert set(cases) == {"D", "L"}
    # D: tip load 10 kN on a 6 m simply supported beam -> Mmax = PL/4 = 15 kN·m
    assert cases["D"].max_moment == pytest.approx(15.0, rel=1e-12)
    # L: UDL 20 kN/m -> Mmax = wL²/8 = 90 kN·m
    assert cases["L"].max_moment == pytest.approx(90.0, rel=1e-12)
    assert cases["D"].equilibrium.ok and cases["L"].equilibrium.ok


def test_combinations_superpose_cases_and_match_direct_solve() -> None:
    model = _portal()
    full = analyze_full(model)
    combos = {cr.name: cr.result for cr in full.combinations}
    cases = {cr.name: cr.result for cr in full.cases}
    assert set(combos) == {"1.25D+1.6W", "0.9D-1.0W"}
    for name, factors in (("1.25D+1.6W", (("D", 1.25), ("W", 1.6))), ("0.9D-1.0W", (("D", 0.9), ("W", -1.0)))):
        res = combos[name]
        assert res.kind == "combination"
        assert res.load_case == name
        assert res.factors == factors
        assert res.equilibrium.ok
        # displacements and reactions are linear in the factors
        for idx, node in enumerate(res.nodes):
            expected_ux = sum(f * cases[c].nodes[idx].ux for c, f in factors)
            expected_ry = sum(f * cases[c].nodes[idx].ry for c, f in factors)
            assert node.ux == pytest.approx(expected_ux, rel=1e-12, abs=1e-15)
            assert node.ry == pytest.approx(expected_ry, rel=1e-12, abs=1e-12)
        # direct solve through the trace reproduces the superposed result
        trace = calculation_trace(model, name)
        assert trace.kind == "combination"
        assert trace.equilibrium.ok
        assert trace.members[0].moment_i == pytest.approx(res.members[0].moment_i, rel=1e-9, abs=1e-9)
        assert trace.members[1].moment_j == pytest.approx(res.members[1].moment_j, rel=1e-9, abs=1e-9)
        assert trace.d_full is not None
        assert trace.d_full[3] == pytest.approx(res.nodes[1].ux, rel=1e-9, abs=1e-12)


def test_combination_analytical_values() -> None:
    full = analyze_full(_portal())
    combos = {cr.name: cr.result for cr in full.combinations}
    c1 = combos["1.25D+1.6W"]
    assert c1.nodes[0].rx == pytest.approx(5.09375, rel=1e-3)
    assert c1.nodes[0].ry == pytest.approx(66.4666667, rel=1e-3)
    assert c1.nodes[0].rm == pytest.approx(10.275, rel=1e-3)
    assert c1.nodes[3].rm == pytest.approx(66.525, rel=1e-3)
    assert c1.members[1].moment_j == pytest.approx(-81.85, rel=1e-3)
    assert c1.members[2].moment_j == pytest.approx(66.525, rel=1e-3)
    assert c1.max_moment == pytest.approx(81.85, rel=1e-3)
    c2 = combos["0.9D-1.0W"]
    assert c2.nodes[0].rx == pytest.approx(25.1875, rel=1e-3)
    assert c2.nodes[0].rm == pytest.approx(-44.25, rel=1e-3)
    assert c2.members[0].moment_i == pytest.approx(44.25, rel=1e-3)
    assert c2.members[1].moment_j == pytest.approx(-24.5, rel=1e-3)
    assert c2.max_moment == pytest.approx(56.5, rel=1e-3)


def test_envelope_picks_max_min_with_governing_combination() -> None:
    full = analyze_full(_portal())
    env = full.envelope
    assert env.sources == ("1.25D+1.6W", "0.9D-1.0W")
    s = env.summary
    assert s.moment.max.value == pytest.approx(66.525, rel=1e-3)
    assert s.moment.max.element == 3
    assert s.moment.max.x == pytest.approx(4.0)
    assert s.moment.max.case == "1.25D+1.6W"
    assert s.moment.min.value == pytest.approx(-81.85, rel=1e-3)
    assert s.moment.min.element == 2
    assert s.moment.min.x == pytest.approx(6.0)
    assert s.moment.min.case == "1.25D+1.6W"
    assert s.shear.max.value == pytest.approx(66.4666667, rel=1e-3)
    assert s.shear.max.element == 2
    assert s.shear.max.x == pytest.approx(0.0)
    assert s.shear.min.value == pytest.approx(-83.5333333, rel=1e-3)
    assert s.shear.min.element == 2
    assert s.shear.min.x == pytest.approx(6.0)
    assert s.axial.max.value == pytest.approx(-5.1875, rel=1e-3)
    assert s.axial.max.case == "0.9D-1.0W"
    assert s.axial.min.value == pytest.approx(-83.5333333, rel=1e-3)
    assert s.axial.min.case == "1.25D+1.6W"
    assert s.displacement.case == "1.25D+1.6W"
    assert s.displacement.element == 2
    assert s.displacement.x == pytest.approx(2.775389, rel=1e-3)
    assert s.displacement.node is None
    # member envelope stations are aligned across combinations
    combos = [cr.result for cr in full.combinations]
    for em, m_idx in zip(env.members, range(len(env.members))):
        assert len(em.stations) == len(combos[0].members[m_idx].stations)
        for si, st in enumerate(em.stations):
            values = [c.members[m_idx].stations[si].moment for c in combos]
            assert st.moment_min == pytest.approx(min(values), rel=1e-12, abs=1e-12)
            assert st.moment_max == pytest.approx(max(values), rel=1e-12, abs=1e-12)
            assert st.x == pytest.approx(combos[0].members[m_idx].stations[si].x)
    # node and reaction envelopes
    node2 = next(n for n in env.nodes if n.node == 2)
    assert node2.ux_max.case == "1.25D+1.6W"
    assert node2.ux_max.value == pytest.approx(max(c.nodes[1].ux for c in combos), rel=1e-12)
    react1 = next(r for r in env.reactions if r.node == 1)
    assert react1.rx_max.case == "0.9D-1.0W"
    assert react1.rx_max.value == pytest.approx(25.1875, rel=1e-3)


def test_envelope_uses_cases_when_no_combinations() -> None:
    model = _beam(
        nodal_loads=(NodalLoad(2, 0.0, -10.0, load_case="D"),),
        distributed_loads=(DistributedLoad(1, 0.0, -20.0, load_case="L"),),
        load_cases=(LoadCase("D"), LoadCase("L")),
    )
    full = analyze_full(model)
    assert full.combinations == ()
    assert full.envelope.sources == ("D", "L")
    assert full.envelope.summary.moment.max.value == pytest.approx(90.0, rel=1e-12)
    assert full.envelope.summary.moment.max.case == "L"


def test_summary_extrema_locations() -> None:
    model = Model(
        "two-element-beam",
        nodes=(Node(1, 0.0, 0.0), Node(2, 3.0, 0.0), Node(3, 6.0, 0.0)),
        elements=(Element(1, 1, 2, "frame", E, A, I), Element(2, 2, 3, "frame", E, A, I)),
        supports=(Support(1, True, True, False), Support(3, False, True, False)),
        distributed_loads=(DistributedLoad(1, 0.0, -20.0), DistributedLoad(2, 0.0, -20.0)),
    )
    res = analyze(model)
    s = res.summary
    assert s.moment.max.value == pytest.approx(90.0, rel=1e-12)
    assert s.moment.max.element == 1
    assert s.moment.max.x == pytest.approx(3.0, rel=1e-9)
    assert s.moment.min.value == pytest.approx(0.0, abs=1e-9)
    assert s.shear.max.value == pytest.approx(60.0, rel=1e-12)
    assert s.shear.min.value == pytest.approx(-60.0, rel=1e-12)
    assert s.displacement.node == 2
    assert s.displacement.value == pytest.approx(res.max_displacement, rel=1e-12)
    assert s.uy.min.node == 2
    assert s.uy.min.value == pytest.approx(res.nodes[1].uy, rel=1e-12)
    assert s.ry.max.value == pytest.approx(60.0, rel=1e-12)
    assert s.ry.max.node == 1
    assert s.rz.max.node == 3
    assert s.rz.min.node == 1
    assert s.moment.max.case == "D"


def test_analyze_returns_first_case_for_multi_case_model() -> None:
    model = _beam(
        point_loads=(PointLoad(1, 3.0, 0.0, -10.0, load_case="D"),),
        distributed_loads=(DistributedLoad(1, 0.0, -20.0, load_case="L"),),
        load_cases=(LoadCase("D"), LoadCase("L")),
    )
    res = analyze(model)
    assert res.load_case == "D"
    assert res.max_moment == pytest.approx(15.0, rel=1e-12)
    res_l = analyze_case(model, "L")
    assert res_l.load_case == "L"
    assert res_l.max_moment == pytest.approx(90.0, rel=1e-12)
    with pytest.raises(AnalysisError):
        analyze_case(model, "X")


def test_combination_with_unknown_case_raises() -> None:
    model = _beam(
        nodal_loads=(NodalLoad(2, 0.0, -10.0, load_case="D"),),
        combinations=(Combination("1.0D+1.0X", (("D", 1.0), ("X", 1.0))),),
    )
    with pytest.raises(AnalysisError) as info:
        analyze_full(model)
    assert "unknown load case" in str(info.value)


def test_default_combination_templates_and_names() -> None:
    all_cases = default_combinations_for(["D", "L", "W", "E"])
    assert [c.name for c in all_cases] == [
        "1.4D",
        "1.2D+1.6L",
        "1.2D+1.0L+1.6W",
        "1.2D+1.0L-1.6W",
        "1.2D+1.0L+1.0E",
        "1.2D+1.0L-1.0E",
        "0.9D+1.6W",
        "0.9D-1.6W",
        "0.9D+1.0E",
        "0.9D-1.0E",
    ]
    dl = default_combinations_for(["D", "L"])
    assert [c.name for c in dl] == ["1.4D", "1.2D+1.6L"]
    single = default_combinations_for(["D"])
    assert [c.name for c in single] == ["1.4D"]
    assert combination_name((("D", 1.2), ("L", 1.0), ("W", -1.6))) == "1.2D+1.0L-1.6W"
    assert combination_name((("D", 0.9), ("E", -1.0))) == "0.9D-1.0E"
    assert combination_name((("D", 2.0),)) == "2.0D"


def test_combination_validation_errors() -> None:
    base = {
        "nodes": [{"id": 1, "x": 0, "y": 0}, {"id": 2, "x": 6, "y": 0}],
        "elements": [{"id": 1, "i": 1, "j": 2, "type": "frame", "E": E, "A": A, "I": I}],
        "supports": [{"node": 1, "ux": True, "uy": True, "rz": False}],
        "load_cases": [{"name": "D"}],
        "combinations": [{"name": "1.25D", "factors": {"D": 1.25}}],
    }
    model_from_dict(base)
    bad_case = dict(base, combinations=[{"name": "1.0X", "factors": {"X": 1.0}}])
    with pytest.raises(ModelError) as info:
        model_from_dict(bad_case)
    assert "unknown load case" in str(info.value)
    bad_factor = dict(base, combinations=[{"name": "20D", "factors": {"D": 20.0}}])
    with pytest.raises(ModelError) as info:
        model_from_dict(bad_factor)
    assert "factor" in str(info.value)
    zero = dict(base, combinations=[{"name": "0D", "factors": {"D": 0.0}}])
    with pytest.raises(ModelError) as info:
        model_from_dict(zero)
    assert "non-zero" in str(info.value)
    dup = dict(base, combinations=[{"name": "c", "factors": {"D": 1.0}}, {"name": "c", "factors": {"D": 2.0}}])
    with pytest.raises(ModelError) as info:
        model_from_dict(dup)
    assert "duplicate combination" in str(info.value)


def test_load_referencing_unknown_case_rejected_when_cases_declared() -> None:
    raw = {
        "nodes": [{"id": 1, "x": 0, "y": 0}, {"id": 2, "x": 6, "y": 0}],
        "elements": [{"id": 1, "i": 1, "j": 2, "type": "frame", "E": E, "A": A, "I": I}],
        "supports": [{"node": 1, "ux": True, "uy": True, "rz": False}],
        "load_cases": [{"name": "D"}],
        "nodal_loads": [{"node": 2, "fx": 0, "fy": -10, "load_case": "L"}],
    }
    with pytest.raises(ModelError) as info:
        model_from_dict(raw)
    assert "unknown load case" in str(info.value)


def test_point_load_in_load_case() -> None:
    model = _beam(
        point_loads=(PointLoad(1, 2.0, 0.0, -20.0, load_case="L"),),
        load_cases=(LoadCase("D"), LoadCase("L")),
        combinations=(Combination("1.6L", (("L", 1.6),)),),
    )
    full = analyze_full(model)
    cases = {cr.name: cr.result for cr in full.cases}
    assert cases["D"].max_moment == pytest.approx(0.0, abs=1e-12)
    assert cases["L"].max_moment == pytest.approx(80.0 / 3.0, rel=1e-12)
    combo = full.combinations[0].result
    assert combo.max_moment == pytest.approx(1.6 * 80.0 / 3.0, rel=1e-12)
    assert combo.equilibrium.ok
