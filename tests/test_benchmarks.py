"""Shared verification benchmarks (the same fixtures are executed by the TypeScript solver)."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import pytest

from framegenius.io import model_from_dict
from framegenius.solver import analyze

BENCHMARK_DIR = Path(__file__).resolve().parent.parent / "benchmarks"
BENCHMARK_FILES = sorted(BENCHMARK_DIR.glob("*.json"))


def _close(actual: float, expected: float, tol: float) -> bool:
    return abs(actual - expected) <= tol * max(1.0, abs(expected))


@pytest.mark.parametrize("path", BENCHMARK_FILES, ids=lambda p: p.stem)
def test_benchmark(path: Path) -> None:
    data: dict[str, Any] = json.loads(path.read_text(encoding="utf-8"))
    result = analyze(model_from_dict(data["model"]))
    tol = float(data.get("tolerance", 1e-6))
    expect = data["expect"]
    nodes = {n.node: n for n in result.nodes}
    members = {m.element: m for m in result.members}

    assert result.equilibrium.ok, f"equilibrium residual {result.equilibrium}"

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

    for key, actual in (("max_moment", result.max_moment), ("max_shear", result.max_shear)):
        if key in expect:
            assert _close(actual, expect[key], tol), key


def test_benchmark_directory_is_populated() -> None:
    assert len(BENCHMARK_FILES) >= 8
