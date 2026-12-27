"""Calculation trace: matrices, reduced system, solution and end forces."""

from __future__ import annotations

from pathlib import Path

import pytest

from framegenius.io import load_model
from framegenius.model import DistributedLoad, Element, Model, Node, Support
from framegenius.solver import AnalysisError, analyze, analyze_full, calculation_trace

ROOT = Path(__file__).resolve().parent.parent


def test_trace_small_model_matches_analysis() -> None:
    model = load_model(ROOT / "examples" / "simply-supported-beam.json")
    res = analyze(model)
    trace = calculation_trace(model)
    assert trace.source == "D"
    assert trace.kind == "case"
    assert trace.ndof == 9
    assert len(trace.active_dofs) == 6  # 3 nodes × 3 - 3 restraints
    assert len(trace.restrained_dofs) == 3
    assert trace.truncated is False
    assert trace.K is not None and len(trace.K) == 9 and len(trace.K[0]) == 9
    assert trace.F is not None and len(trace.F) == 9
    assert trace.K_reduced is not None and len(trace.K_reduced) == 6
    assert trace.F_reduced is not None and len(trace.F_reduced) == 6
    assert trace.d_reduced is not None and len(trace.d_reduced) == 6
    assert trace.d_full is not None and len(trace.d_full) == 9
    assert trace.reactions is not None and len(trace.reactions) == 9
    assert trace.K_stats.size == 9
    assert trace.K_stats.nonzeros > 0
    assert trace.K_reduced_stats.size == 6
    assert trace.equilibrium.ok
    # displacements match the analysis result
    for idx, nr in enumerate(res.nodes):
        assert trace.d_full[3 * idx] == pytest.approx(nr.ux, rel=1e-12, abs=1e-15)
        assert trace.d_full[3 * idx + 1] == pytest.approx(nr.uy, rel=1e-12, abs=1e-15)
        assert trace.d_full[3 * idx + 2] == pytest.approx(nr.rz, rel=1e-12, abs=1e-15)
        assert trace.reactions[3 * idx] == pytest.approx(nr.rx, rel=1e-9, abs=1e-9)
        assert trace.reactions[3 * idx + 1] == pytest.approx(nr.ry, rel=1e-9, abs=1e-9)
    # end forces match
    assert len(trace.members) == 2
    for tm, mr in zip(trace.members, res.members):
        assert tm.element == mr.element
        assert tm.moment_i == pytest.approx(mr.moment_i, rel=1e-12, abs=1e-12)
        assert tm.moment_j == pytest.approx(mr.moment_j, rel=1e-12, abs=1e-12)
        assert tm.axial_i == pytest.approx(mr.axial_i, rel=1e-12, abs=1e-12)
        assert tm.shear_j == pytest.approx(mr.shear_j, rel=1e-12, abs=1e-12)


def test_trace_for_combination_matches_superposition() -> None:
    model = load_model(ROOT / "examples" / "frame-combinations.json")
    full = analyze_full(model)
    combo = next(cr.result for cr in full.combinations if cr.name == "1.25D+1.6L+1.6W")
    trace = calculation_trace(model, "1.25D+1.6L+1.6W")
    assert trace.kind == "combination"
    assert trace.factors == (("D", 1.25), ("L", 1.6), ("W", 1.6))
    assert trace.equilibrium.ok
    assert trace.d_full is not None
    for idx, nr in enumerate(combo.nodes):
        assert trace.d_full[3 * idx] == pytest.approx(nr.ux, rel=1e-9, abs=1e-12)
        assert trace.d_full[3 * idx + 1] == pytest.approx(nr.uy, rel=1e-9, abs=1e-12)
    for tm, mr in zip(trace.members, combo.members):
        assert tm.moment_i == pytest.approx(mr.moment_i, rel=1e-9, abs=1e-9)
        assert tm.moment_j == pytest.approx(mr.moment_j, rel=1e-9, abs=1e-9)
        assert tm.axial_i == pytest.approx(mr.axial_i, rel=1e-9, abs=1e-9)


def test_trace_with_settlement_shows_prescribed_displacements() -> None:
    model = load_model(ROOT / "examples" / "beam-settlement.json")
    trace = calculation_trace(model)
    assert trace.prescribed is not None
    assert any(abs(v) > 1e-6 for v in trace.prescribed)
    assert trace.equilibrium.ok
    assert trace.reactions is not None
    assert abs(trace.reactions[4]) > 1.0  # vertical reaction at node 2


def test_trace_large_model_is_summarised() -> None:
    nodes = []
    elements = []
    supports = []
    nid = 0
    for level in range(11):
        for bay in range(5):
            nid += 1
            nodes.append(Node(nid, bay * 4.0, level * 3.0))
    eid = 0
    for level in range(10):
        for bay in range(5):
            eid += 1
            a = level * 5 + bay + 1
            b = (level + 1) * 5 + bay + 1
            elements.append(Element(eid, a, b, "frame", 30e6, 0.09, 0.0054))
        for bay in range(4):
            eid += 1
            a = (level + 1) * 5 + bay + 1
            b = (level + 1) * 5 + bay + 2
            elements.append(Element(eid, a, b, "frame", 30e6, 0.09, 0.0054))
    for bay in range(5):
        supports.append(Support(bay + 1, True, True, True))
    model = Model(
        "large",
        nodes=tuple(nodes),
        elements=tuple(elements),
        supports=tuple(supports),
        distributed_loads=tuple(
            DistributedLoad(e.id, 0.0, -10.0) for e in elements if e.id > 50
        ),
    )
    trace = calculation_trace(model, matrix_limit=12)
    assert trace.ndof == 165
    assert trace.truncated is True
    assert trace.K is None and trace.F is None and trace.K_reduced is None
    assert trace.d_full is None and trace.reactions is None
    assert trace.K_stats.size == 165
    assert trace.K_reduced_stats.size > 100
    assert trace.member_count == len(elements)
    assert len(trace.members) == 25
    assert trace.notes
    assert trace.equilibrium.ok


def test_trace_unknown_source_raises() -> None:
    model = load_model(ROOT / "examples" / "simply-supported-beam.json")
    with pytest.raises(AnalysisError):
        calculation_trace(model, "nope")
