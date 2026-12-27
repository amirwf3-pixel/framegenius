"""CSV and DXF exports."""

from __future__ import annotations

import csv
import io
from pathlib import Path

import pytest

from framegenius.export import envelope_csv, members_csv, model_dxf, reactions_csv, results_csv, stations_csv
from framegenius.io import load_model
from framegenius.solver import analyze_full

ROOT = Path(__file__).resolve().parent.parent


def _rows(text: str) -> list[dict[str, str]]:
    return list(csv.DictReader(io.StringIO(text)))


def test_csv_exports_for_simply_supported_beam() -> None:
    model = load_model(ROOT / "examples" / "simply-supported-beam.json")
    full = analyze_full(model)
    files = results_csv(full)
    assert set(files) == {"members.csv", "stations.csv", "reactions.csv", "displacements.csv", "envelope.csv"}
    members = _rows(files["members.csv"])
    assert len(members) == 2
    assert float(members[0]["max_moment_kNm"]) == pytest.approx(90.0, rel=1e-6)
    assert float(members[0]["length_m"]) == pytest.approx(3.0)
    reactions = _rows(files["reactions.csv"])
    assert len(reactions) == 2
    assert float(reactions[0]["ry_kN"]) == pytest.approx(60.0, rel=1e-6)
    assert float(reactions[1]["ry_kN"]) == pytest.approx(60.0, rel=1e-6)
    stations = _rows(files["stations.csv"])
    assert len(stations) == sum(len(m.stations) for m in full.primary.members)
    assert stations[0]["source"] == "D"
    assert float(stations[0]["x_m"]) == pytest.approx(0.0)
    displacements = _rows(files["displacements.csv"])
    assert len(displacements) == 3
    mid = next(r for r in displacements if r["node"] == "2")
    assert float(mid["uy_mm"]) == pytest.approx(-2.427848, abs=1e-4)


def test_csv_exports_for_cases_and_envelope() -> None:
    model = load_model(ROOT / "examples" / "frame-combinations.json")
    full = analyze_full(model)
    files = results_csv(full)
    members = _rows(files["members.csv"])
    sources = {r["source"] for r in members}
    assert {
        "D",
        "L",
        "W",
        "E",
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
    } <= sources
    env = _rows(files["envelope.csv"])
    assert len(env) == 3
    assert env[0]["moment_max_source"] in {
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
    }
    assert float(env[0]["length_m"]) == pytest.approx(4.0)
    # every source has 3 member rows
    assert len(members) == 14 * 3
    # envelope csv matches the envelope summary
    assert envelope_csv(full).startswith("element,length_m,moment_max_kNm")
    assert members_csv(full).startswith("source,kind,element")
    assert stations_csv(full).startswith("source,kind,element,x_m")
    assert reactions_csv(full).startswith("source,kind,node,rx_kN")


def test_dxf_contains_layers_and_entities() -> None:
    model = load_model(ROOT / "examples" / "frame-combinations.json")
    full = analyze_full(model)
    combo = next(cr.result for cr in full.combinations if cr.name == "1.2D+1.0L+1.6W")
    dxf = model_dxf(model, result=combo, diagrams=("moment", "shear"), source=combo.load_case)
    assert dxf.startswith("0\nSECTION\n2\nHEADER")
    assert dxf.rstrip().endswith("EOF")
    assert dxf.isascii()
    for layer in ("MODEL", "NODE", "SUPPORT", "LOAD", "DIAGRAM_M", "DIAGRAM_V", "DEFORMED", "TEXT"):
        assert f"\n2\n{layer}\n" in dxf or f"\n8\n{layer}\n" in dxf
    assert dxf.count("\nLINE\n") > 10
    assert dxf.count("\nPOLYLINE\n") > 5
    assert dxf.count("\nTEXT\n") > 5
    assert "1.2D+1.0L+1.6W" not in dxf  # ASCII labels only
    assert "kN" in dxf


def test_dxf_envelope_mode_uses_envelope_layer() -> None:
    model = load_model(ROOT / "examples" / "frame-combinations.json")
    full = analyze_full(model)
    dxf = model_dxf(model, envelope=full.envelope, diagrams=("moment",), envelope_mode=True)
    assert "\n8\nENVELOPE\n" in dxf
    assert "\n8\nDIAGRAM_M\n" not in dxf
    assert dxf.isascii()


def test_dxf_with_ezdxf_if_available(tmp_path: Path) -> None:
    ezdxf = pytest.importorskip("ezdxf")
    model = load_model(ROOT / "examples" / "frame-combinations.json")
    full = analyze_full(model)
    combo = next(cr.result for cr in full.combinations if cr.name == "1.2D+1.6L")
    dxf = model_dxf(model, result=combo, diagrams=("moment", "shear", "axial"), source=combo.load_case)
    path = tmp_path / "model.dxf"
    path.write_text(dxf, encoding="ascii")
    doc = ezdxf.readfile(path)
    layers = {layer.dxf.name for layer in doc.layers}
    assert {"MODEL", "NODE", "SUPPORT", "LOAD", "DIAGRAM_M", "DIAGRAM_V", "DIAGRAM_N", "DEFORMED"} <= layers
    entities = list(doc.modelspace())
    assert len(entities) > 30
    kinds = {e.dxftype() for e in entities}
    assert {"LINE", "POLYLINE", "TEXT"} <= kinds
    # model member lines span the 6 m × 4 m portal geometry
    xs = []
    ys = []
    for e in entities:
        if e.dxftype() == "LINE" and e.dxf.layer == "MODEL":
            xs.extend([e.dxf.start.x, e.dxf.end.x])
            ys.extend([e.dxf.start.y, e.dxf.end.y])
    assert min(xs) == pytest.approx(0.0, abs=1e-6)
    assert max(xs) == pytest.approx(6.0, abs=1e-6)
    assert min(ys) == pytest.approx(0.0, abs=1e-6)
    assert max(ys) == pytest.approx(4.0, abs=1e-6)
