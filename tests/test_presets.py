"""Material/section presets, shared input ranges and validation boundaries."""

from __future__ import annotations

import math

import pytest

from framegenius.io import model_from_dict
from framegenius.limits import LIMITS, limit_text, within
from framegenius.model import ModelError
from framegenius.presets import (
    PROFILE_BY_NAME,
    STEEL_E_GPA,
    STEEL_PROFILES,
    concrete_modulus_gpa,
    rect_section,
)

E = 30e6
A = 0.09
I = 0.0054


def _raw(**overrides: object) -> dict[str, object]:
    base: dict[str, object] = {
        "nodes": [{"id": 1, "x": 0, "y": 0}, {"id": 2, "x": 6, "y": 0}],
        "elements": [{"id": 1, "i": 1, "j": 2, "type": "frame", "E": E, "A": A, "I": I}],
        "supports": [{"node": 1, "ux": True, "uy": True, "rz": False}],
        "nodal_loads": [],
        "distributed_loads": [],
        "point_loads": [],
    }
    base.update(overrides)
    return base


def test_steel_and_concrete_presets() -> None:
    assert STEEL_E_GPA == 200.0
    assert concrete_modulus_gpa(30.0) == pytest.approx(4.7 * math.sqrt(30.0), rel=1e-12)
    assert concrete_modulus_gpa(30.0) == pytest.approx(25.74296, rel=1e-5)
    assert concrete_modulus_gpa(40.0) == pytest.approx(29.7254, rel=1e-5)
    # ACI 318: E = 4700 √f'c MPa -> f'c=30 gives 25 743 MPa = 25.743 GPa
    assert concrete_modulus_gpa(30.0) * 1000.0 == pytest.approx(4700.0 * math.sqrt(30.0), rel=1e-12)


def test_rect_section_properties() -> None:
    a, i = rect_section(300.0, 500.0)
    assert a == pytest.approx(1500.0, rel=1e-12)
    assert i == pytest.approx(312500.0, rel=1e-12)
    a2, i2 = rect_section(200.0, 200.0)
    assert a2 == pytest.approx(400.0, rel=1e-12)
    assert i2 == pytest.approx(200.0 * 200.0**3 / 12.0 / 1e4, rel=1e-12)


def test_steel_profile_table() -> None:
    assert len(STEEL_PROFILES) >= 30
    ipe300 = PROFILE_BY_NAME["IPE 300"]
    assert (ipe300.family, ipe300.A_cm2, ipe300.I_cm4) == ("IPE", 53.8, 8356.0)
    hea300 = PROFILE_BY_NAME["HEA 300"]
    assert (hea300.family, hea300.A_cm2, hea300.I_cm4) == ("HEA", 112.5, 18260.0)
    for profile in STEEL_PROFILES:
        assert within("A_cm2", profile.A_cm2)
        assert within("I_cm4", profile.I_cm4)


def test_material_and_section_metadata_round_trip() -> None:
    raw = _raw(
        elements=[
            {
                "id": 1,
                "i": 1,
                "j": 2,
                "type": "frame",
                "E": 25.74296e6,
                "A": 0.18,
                "I": 0.0054,
                "material": {"preset": "concrete", "fc": 30.0},
                "section": {"preset": "rect", "b": 300.0, "h": 600.0},
            }
        ]
    )
    model = model_from_dict(raw)
    assert model.elements[0].material is not None
    assert model.elements[0].material.preset == "concrete"
    assert model.elements[0].material.fc == 30.0
    assert model.elements[0].section is not None
    assert model.elements[0].section.profile is None
    steel = _raw(
        elements=[
            {
                "id": 1,
                "i": 1,
                "j": 2,
                "type": "frame",
                "E": 200e6,
                "A": 0.00538,
                "I": 0.00008356,
                "material": {"preset": "steel"},
                "section": {"preset": "steel", "profile": "IPE 300"},
            }
        ]
    )
    model_from_dict(steel)


@pytest.mark.parametrize(
    ("mutation", "message"),
    [
        (lambda d: d["elements"][0].update(E=0.5e6), "E must be between"),
        (lambda d: d["elements"][0].update(E=1001e6), "E must be between"),
        (lambda d: d["elements"][0].update(A=0.5e-5), "A must be between"),
        (lambda d: d["elements"][0].update(A=1.01), "A must be between"),
        (lambda d: d["elements"][0].update(I=1e-11), "I must be between"),
        (lambda d: d["elements"][0].update(I=1.01e4), "I must be between"),
        (lambda d: d["nodes"][0].update(x=-1001), "x must be between"),
        (lambda d: d["nodes"][1].update(y=1001), "y must be between"),
        (lambda d: d["nodes"][1].update(x=0.005), "greater than 0.01 m"),
        (lambda d: d["nodal_loads"].append({"node": 2, "fx": 100001}), "fx must be between"),
        (lambda d: d["nodal_loads"].append({"node": 2, "fy": -100001}), "fy must be between"),
        (lambda d: d["nodal_loads"].append({"node": 2, "mz": 100001}), "mz must be between"),
        (lambda d: d["distributed_loads"].append({"element": 1, "wy": -100001}), "wy must be between"),
        (
            lambda d: d["distributed_loads"].append({"element": 1, "wy": -10, "wy2": 100001}),
            "wy2 must be between",
        ),
        (lambda d: d["point_loads"].append({"element": 1, "a": 2, "fx": 100001}), "fx must be between"),
        (
            lambda d: d["elements"][0].update(material={"preset": "concrete", "fc": 5}),
            "f'c must be between",
        ),
        (
            lambda d: d["elements"][0].update(material={"preset": "concrete"}),
            "requires f'c",
        ),
        (
            lambda d: d["elements"][0].update(material={"preset": "wood"}),
            "unknown material preset",
        ),
        (
            lambda d: d["elements"][0].update(section={"preset": "rect", "b": 10, "h": 500}),
            "section b must be between",
        ),
        (
            lambda d: d["elements"][0].update(section={"preset": "rect", "b": 300}),
            "requires b and h",
        ),
        (
            lambda d: d["elements"][0].update(section={"preset": "steel", "profile": "IPE 999"}),
            "unknown steel profile",
        ),
        (
            lambda d: d["elements"][0].update(section={"preset": "tube"}),
            "unknown section preset",
        ),
    ],
)
def test_range_and_preset_validation(mutation, message: str) -> None:
    raw = _raw()
    mutation(raw)
    with pytest.raises(ModelError) as info:
        model_from_dict(raw)
    assert message in str(info.value)


def test_boundary_values_are_accepted() -> None:
    cases = [
        {"elements": [{"id": 1, "i": 1, "j": 2, "type": "frame", "E": 1e6, "A": 1e-5, "I": 1e-10}]},
        {"elements": [{"id": 1, "i": 1, "j": 2, "type": "frame", "E": 1e9, "A": 1.0, "I": 1.0}]},
        {"nodes": [{"id": 1, "x": -1000, "y": -1000}, {"id": 2, "x": 1000, "y": 1000}]},
        {"nodal_loads": [{"node": 2, "fx": 100000, "fy": -100000, "mz": 100000}]},
        {"distributed_loads": [{"element": 1, "wx": 100000, "wy": -100000, "wx2": -100000, "wy2": 100000}]},
        {"point_loads": [{"element": 1, "a": 3, "fx": -100000, "fy": 100000}]},
        {"supports": [{"node": 1, "ux": True, "uy": True, "rz": True, "angle": 360, "settle_ux": 1, "settle_uy": -1, "settle_rz": 0.1}]},
        {"elements": [{"id": 1, "i": 1, "j": 2, "type": "frame", "E": E, "A": A, "I": I, "material": {"preset": "concrete", "fc": 100}, "section": {"preset": "rect", "b": 50, "h": 5000}}]},
    ]
    for overrides in cases:
        raw = _raw()
        raw.update(overrides)
        model_from_dict(raw)


def test_limit_helpers() -> None:
    assert within("E_GPa", 1.0) and within("E_GPa", 1000.0)
    assert not within("E_GPa", 0.99) and not within("E_GPa", 1000.1)
    assert limit_text("E_GPa") == "1–1000 GPa"
    assert limit_text("A_cm2") == "0.1–10000 cm²"
    assert LIMITS["coord_m"].min == -1000.0 and LIMITS["coord_m"].max == 1000.0
