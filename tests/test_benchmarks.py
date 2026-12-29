"""Shared verification benchmarks (the same fixtures are executed by the TypeScript solver)."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import pytest

from framegenius.io import model_from_dict
from framegenius.solver import AnalysisResult, analyze_full

BENCHMARK_DIR = Path(__file__).resolve().parent.parent / "benchmarks"
BENCHMARK_FILES = sorted(BENCHMARK_DIR.glob("*.json"))


def _close(actual: float, expected: float, tol: float) -> bool:
    return abs(actual - expected) <= tol * max(1.0, abs(expected))


def _check_expect(result: AnalysisResult, expect: dict[str, Any], tol: float) -> None:
    nodes = {n.node: n for n in result.nodes}
    members = {m.element: m for m in result.members}

    for item in expect.get("nodes", []):
        node = nodes[item["id"]]
        for key in ("ux", "uy", "rz"):
            if key in item and item[key] is not None:
                assert _close(getattr(node, key), item[key], tol), f"node {item['id']} {key}"

    for item in expect.get("reactions", []):
        node = nodes[item["node"]]
        for key in ("rx", "ry", "rm"):
            if key in item:
                assert _close(getattr(node, key), item[key], tol), f"reaction {item['node']} {key}"

    for item in expect.get("member_moments", []):
        member = members[item["element"]]
        for key in ("moment_i", "moment_j"):
            if key in item:
                assert _close(getattr(member, key), item[key], tol), f"member {item['element']} {key}"

    for item in expect.get("member_axial", []):
        member = members[item["element"]]
        for key in ("axial_i", "axial_j"):
            if key in item:
                assert _close(getattr(member, key), item[key], tol), f"member {item['element']} {key}"

    for item in expect.get("member_shears", []):
        member = members[item["element"]]
        for key in ("shear_i", "shear_j"):
            if key in item:
                assert _close(getattr(member, key), item[key], tol), f"member {item['element']} {key}"

    for item in expect.get("member_extrema", []):
        member = members[item["element"]]
        moments = [s.moment for s in member.stations]
        shears = [s.shear for s in member.stations]
        axials = [s.axial for s in member.stations]
        if "moment_max" in item:
            assert _close(max(moments), item["moment_max"], tol), f"member {item['element']} moment_max"
        if "moment_min" in item:
            assert _close(min(moments), item["moment_min"], tol), f"member {item['element']} moment_min"
        if "moment_max_x" in item:
            peak = max(member.stations, key=lambda s: s.moment)
            assert _close(peak.x, item["moment_max_x"], tol), f"member {item['element']} moment_max_x"
        if "moment_min_x" in item:
            trough = min(member.stations, key=lambda s: s.moment)
            assert _close(trough.x, item["moment_min_x"], tol), f"member {item['element']} moment_min_x"
        if "shear_max" in item:
            assert _close(max(shears), item["shear_max"], tol), f"member {item['element']} shear_max"
        if "shear_min" in item:
            assert _close(min(shears), item["shear_min"], tol), f"member {item['element']} shear_min"
        if "axial_max" in item:
            assert _close(max(axials), item["axial_max"], tol), f"member {item['element']} axial_max"
        if "axial_min" in item:
            assert _close(min(axials), item["axial_min"], tol), f"member {item['element']} axial_min"

    for key, actual in (
        ("max_moment", result.max_moment),
        ("max_shear", result.max_shear),
        ("max_axial", result.max_axial),
        ("max_displacement", result.max_displacement),
        ("max_rotation", result.max_rotation),
    ):
        if key in expect:
            assert _close(actual, expect[key], tol), key


def _check_envelope(env: Any, expect: dict[str, Any], tol: float) -> None:
    if "sources" in expect:
        assert list(env.sources) == expect["sources"]
    s = env.summary
    for attr in ("moment", "shear", "axial"):
        rng = getattr(s, attr)
        for bound in ("max", "min"):
            e = getattr(rng, bound)
            key = f"{attr}_{bound}"
            if key in expect:
                assert _close(e.value, expect[key], tol), key
            for suffix, actual in (("element", e.element), ("x", e.x), ("case", e.case)):
                k = f"{key}_{suffix}"
                if k in expect:
                    if suffix == "x":
                        assert actual is not None and _close(actual, expect[k], tol), k
                    else:
                        assert actual == expect[k], f"{k}: {actual} != {expect[k]}"
    disp = s.displacement
    if "disp_max" in expect:
        assert _close(disp.value, expect["disp_max"], tol), "disp_max"
    if "disp_max_node" in expect:
        assert disp.node == expect["disp_max_node"]
    if "disp_max_element" in expect:
        assert disp.element == expect["disp_max_element"]
    if "disp_max_x" in expect:
        assert disp.x is not None and _close(disp.x, expect["disp_max_x"], tol)
    if "disp_max_case" in expect:
        assert disp.case == expect["disp_max_case"]


@pytest.mark.parametrize("path", BENCHMARK_FILES, ids=lambda p: p.stem)
def test_benchmark(path: Path) -> None:
    data: dict[str, Any] = json.loads(path.read_text(encoding="utf-8"))
    full = analyze_full(model_from_dict(data["model"]))
    tol = float(data.get("tolerance", 1e-6))
    expect = data["expect"]

    assert full.primary.equilibrium.ok, f"equilibrium residual {full.primary.equilibrium}"
    for cr in full.results:
        assert cr.result.equilibrium.ok, f"{cr.name} equilibrium residual {cr.result.equilibrium}"

    if any(key in expect for key in ("cases", "combinations", "envelope")):
        cases = {cr.name: cr.result for cr in full.cases}
        combos = {cr.name: cr.result for cr in full.combinations}
        for name, exp in expect.get("cases", {}).items():
            assert name in cases, f"missing case {name}"
            _check_expect(cases[name], exp, tol)
        for name, exp in expect.get("combinations", {}).items():
            assert name in combos, f"missing combination {name}"
            _check_expect(combos[name], exp, tol)
        if "envelope" in expect:
            _check_envelope(full.envelope, expect["envelope"], tol)
    else:
        _check_expect(full.primary, expect, tol)


def test_benchmark_directory_is_populated() -> None:
    assert len(BENCHMARK_FILES) >= 15
