"""Performance and stability checks on large multi-storey frames."""

from __future__ import annotations

import time

from framegenius.model import (
    Combination,
    DistributedLoad,
    Element,
    LoadCase,
    Model,
    NodalLoad,
    Node,
    Support,
)
from framegenius.solver import analyze_full


def _frame(stories: int, bays: int) -> Model:
    nodes: list[Node] = []
    nid = 0
    for level in range(stories + 1):
        for bay in range(bays + 1):
            nid += 1
            nodes.append(Node(nid, bay * 5.0, level * 3.2))
    elements: list[Element] = []
    eid = 0
    for level in range(stories):
        for bay in range(bays + 1):
            eid += 1
            elements.append(
                Element(
                    eid,
                    level * (bays + 1) + bay + 1,
                    (level + 1) * (bays + 1) + bay + 1,
                    "frame",
                    30e6,
                    0.16,
                    0.002133,
                )
            )
        for bay in range(bays):
            eid += 1
            elements.append(
                Element(
                    eid,
                    (level + 1) * (bays + 1) + bay + 1,
                    (level + 1) * (bays + 1) + bay + 2,
                    "frame",
                    30e6,
                    0.12,
                    0.0016,
                )
            )
    supports = tuple(Support(bay + 1, True, True, True) for bay in range(bays + 1))
    nodal: list[NodalLoad] = []
    dist: list[DistributedLoad] = []
    for level in range(stories):
        nodal.append(
            NodalLoad((level + 1) * (bays + 1) + 1, 10.0 + level * 2.0, 0.0, 0.0, load_case="W")
        )
        for bay in range(bays):
            beam_id = level * (2 * bays + 1) + (bays + 1) + bay + 1
            dist.append(DistributedLoad(beam_id, 0.0, -15.0, load_case="D"))
            dist.append(DistributedLoad(beam_id, 0.0, -8.0, load_case="L"))
    combos = (
        Combination("1.25D+1.6L", (("D", 1.25), ("L", 1.6))),
        Combination("1.25D+1.6L+1.6W", (("D", 1.25), ("L", 1.6), ("W", 1.6))),
        Combination("1.25D+1.6L-1.6W", (("D", 1.25), ("L", 1.6), ("W", -1.6))),
        Combination("0.9D+1.0W", (("D", 0.9), ("W", 1.0))),
        Combination("0.9D-1.0W", (("D", 0.9), ("W", -1.0))),
    )
    return Model(
        f"frame-{stories}x{bays}",
        nodes=tuple(nodes),
        elements=tuple(elements),
        supports=supports,
        nodal_loads=tuple(nodal),
        distributed_loads=tuple(dist),
        load_cases=(LoadCase("D"), LoadCase("L"), LoadCase("W")),
        combinations=combos,
    )


def test_90_member_frame_with_cases_and_combinations_is_fast() -> None:
    model = _frame(10, 4)
    assert len(model.elements) == 90
    t0 = time.perf_counter()
    full = analyze_full(model)
    elapsed = time.perf_counter() - t0
    assert elapsed < 3.0, f"90-member frame took {elapsed:.2f}s"
    assert len(full.cases) == 3
    assert len(full.combinations) == 5
    assert len(full.envelope.sources) == 5
    assert all(cr.result.equilibrium.ok for cr in full.results)
    assert full.envelope.summary.moment.max.value > 0.0
    assert full.envelope.summary.displacement.value > 0.0


def test_180_member_frame_solves_within_budget() -> None:
    model = _frame(20, 4)
    assert len(model.elements) == 180
    t0 = time.perf_counter()
    full = analyze_full(model)
    elapsed = time.perf_counter() - t0
    assert elapsed < 5.0, f"180-member frame took {elapsed:.2f}s"
    assert all(cr.result.equilibrium.ok for cr in full.results)
    # lateral sway grows with height in the wind case
    wind = next(cr.result for cr in full.cases if cr.name == "W")
    top = max(wind.nodes, key=lambda n: n.y)
    assert abs(top.ux) > 0.001
