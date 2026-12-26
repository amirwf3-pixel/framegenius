"""Model validation, JSON round-trip, and CLI tests."""

from __future__ import annotations

import json
from pathlib import Path

import pytest

from framegenius.cli import main
from framegenius.io import load_model, model_from_dict, model_to_dict, save_model
from framegenius.model import ModelError
from framegenius.report import markdown_report
from framegenius.solver import analyze

ROOT = Path(__file__).resolve().parent.parent
EXAMPLES = sorted((ROOT / "examples").glob("*.json"))


def _minimal() -> dict:
    return {
        "name": "beam",
        "nodes": [{"id": 1, "x": 0, "y": 0}, {"id": 2, "x": 4, "y": 0}],
        "elements": [{"id": 1, "i": 1, "j": 2, "type": "frame", "E": 30e6, "A": 0.09, "I": 0.0054}],
        "supports": [{"node": 1, "ux": True, "uy": True, "rz": True}],
        "nodal_loads": [{"node": 2, "fx": 0, "fy": -10, "mz": 0}],
        "distributed_loads": [],
    }


def test_every_example_loads_and_solves() -> None:
    assert len(EXAMPLES) >= 6
    for path in EXAMPLES:
        model = load_model(path)
        result = analyze(model)
        assert result.equilibrium.ok, path.name
        assert result.max_displacement >= 0.0


@pytest.mark.parametrize("path", EXAMPLES, ids=lambda p: p.stem)
def test_round_trip_is_lossless(path: Path) -> None:
    model = load_model(path)
    again = model_from_dict(model_to_dict(model))
    assert again == model


def test_save_and_load(tmp_path: Path) -> None:
    target = tmp_path / "beam.json"
    model = model_from_dict(_minimal())
    save_model(model, target)
    assert load_model(target) == model


@pytest.mark.parametrize(
    ("mutation", "message"),
    [
        (lambda d: d["nodes"].append({"id": 1, "x": 1, "y": 1}), "duplicate node id"),
        (lambda d: d["elements"][0].update(i=9), "undefined node"),
        (lambda d: d["elements"][0].update(i=2), "same"),
        (lambda d: d["elements"][0].update(type="shell"), "unknown type"),
        (lambda d: d["elements"][0].update(E=0), "E and A"),
        (lambda d: d["elements"][0].update(I=0), "I must be positive"),
        (lambda d: d["supports"].append({"node": 5, "ux": True}), "undefined node"),
        (lambda d: d["supports"].append({"node": 1, "ux": True}), "more than one support"),
        (lambda d: d["nodal_loads"].append({"node": 7, "fx": 1}), "undefined node"),
        (lambda d: d["distributed_loads"].append({"element": 5, "wy": -1}), "undefined element"),
        (lambda d: d.update(nodes=[]), "at least one node"),
        (lambda d: d.update(elements=[]), "at least one element"),
    ],
)
def test_validation_errors(mutation, message: str) -> None:
    raw = _minimal()
    mutation(raw)
    with pytest.raises(ModelError) as info:
        model_from_dict(raw)
    assert message in str(info.value)


def test_zero_length_element_rejected() -> None:
    raw = _minimal()
    raw["nodes"][1] = {"id": 2, "x": 0, "y": 0}
    with pytest.raises(ModelError):
        model_from_dict(raw)


def test_truss_with_distributed_load_rejected() -> None:
    raw = _minimal()
    raw["elements"][0] = {"id": 1, "i": 1, "j": 2, "type": "truss", "E": 30e6, "A": 0.01, "I": 0}
    raw["distributed_loads"] = [{"element": 1, "wx": 0, "wy": -5}]
    with pytest.raises(ModelError) as info:
        model_from_dict(raw)
    assert "truss" in str(info.value)


def test_non_numeric_rejected() -> None:
    raw = _minimal()
    raw["nodes"][0]["x"] = "zero"
    with pytest.raises(ModelError):
        model_from_dict(raw)


def test_cli_analyze_text_json_and_md(capsys) -> None:
    example = ROOT / "examples" / "simply-supported-beam.json"
    assert main(["analyze", str(example)]) == 0
    text = capsys.readouterr().out
    assert "equilibrium: OK" in text
    assert "max |M| = 90.000" in text

    assert main(["analyze", str(example), "--format", "json"]) == 0
    payload = json.loads(capsys.readouterr().out)
    assert payload["max_moment"] == pytest.approx(90.0)
    assert payload["equilibrium"]["ok"] is True

    assert main(["analyze", str(example), "--format", "md"]) == 0
    md = capsys.readouterr().out
    assert md.startswith("# FrameGenius report")
    assert "| Maximum bending moment | 90.000 kN·m |" in md


def test_cli_validate_and_examples(capsys) -> None:
    example = ROOT / "examples" / "portal-frame.json"
    assert main(["validate", str(example)]) == 0
    assert "OK" in capsys.readouterr().out
    assert main(["examples"]) == 0
    out = capsys.readouterr().out
    assert "portal-frame" in out


def test_cli_reports_invalid_json(tmp_path: Path, capsys) -> None:
    bad = tmp_path / "bad.json"
    bad.write_text("{not json", encoding="utf-8")
    assert main(["analyze", str(bad)]) == 1
    assert "invalid model" in capsys.readouterr().err


def test_cli_reports_unstable_model(tmp_path: Path, capsys) -> None:
    raw = _minimal()
    raw["supports"] = []
    path = tmp_path / "free.json"
    path.write_text(json.dumps(raw), encoding="utf-8")
    assert main(["analyze", str(path)]) == 2
    assert "analysis failed" in capsys.readouterr().err


def test_markdown_report_contains_tables() -> None:
    model = load_model(ROOT / "examples" / "portal-frame.json")
    md = markdown_report(analyze(model))
    assert "## Reactions" in md
    assert "## Nodal displacements" in md
    assert "## Member end forces" in md
    assert "Global equilibrium" in md
