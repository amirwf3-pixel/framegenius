"""Reading, writing and validating FrameGenius model files (JSON).

Schema version 2 adds optional fields (member point loads, partial/trapezoidal
distributed loads, load cases, combinations, support settlements, inclined
supports, material/section metadata).  Version 1 files without those fields
load unchanged and behave as a single default load case ``D``.
"""

from __future__ import annotations

import json
import math
from pathlib import Path
from typing import Any

from .limits import (
    CM2_TO_M2,
    CM4_TO_M4,
    GPA_TO_KN_M2,
    LIMITS,
    limit_text,
    within,
)
from .model import (
    DEFAULT_LOAD_CASE,
    Combination,
    DistributedLoad,
    Element,
    LoadCase,
    MaterialSpec,
    Model,
    ModelError,
    NodalLoad,
    Node,
    PointLoad,
    SectionSpec,
    Support,
    effective_load_cases,
)
from .presets import PROFILE_BY_NAME

SCHEMA_VERSION = 2


def _as_number(value: Any, label: str) -> float:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise ModelError(f"{label} must be a number")
    number = float(value)
    if not math.isfinite(number):
        raise ModelError(f"{label} must be finite")
    return number


def _as_optional_number(value: Any, label: str) -> float | None:
    if value is None:
        return None
    return _as_number(value, label)


def _as_bool(value: Any) -> bool:
    return bool(value) if value is not None else False


def _as_int(value: Any, label: str) -> int:
    if isinstance(value, bool) or not isinstance(value, (int, float)) or int(value) != value:
        raise ModelError(f"{label} must be an integer")
    return int(value)


def _as_text(value: Any, label: str, default: str = "") -> str:
    if value is None:
        return default
    if not isinstance(value, str):
        raise ModelError(f"{label} must be a string")
    return value


def _parse_material(raw: Any, label: str) -> MaterialSpec | None:
    if raw is None:
        return None
    if not isinstance(raw, dict):
        raise ModelError(f"{label} must be an object")
    preset = _as_text(raw.get("preset"), f"{label}.preset", "custom").lower()
    fc = _as_optional_number(raw.get("fc"), f"{label}.fc")
    return MaterialSpec(preset=preset, fc=fc)


def _parse_section(raw: Any, label: str) -> SectionSpec | None:
    if raw is None:
        return None
    if not isinstance(raw, dict):
        raise ModelError(f"{label} must be an object")
    preset = _as_text(raw.get("preset"), f"{label}.preset", "custom").lower()
    b = _as_optional_number(raw.get("b"), f"{label}.b")
    h = _as_optional_number(raw.get("h"), f"{label}.h")
    profile_raw = raw.get("profile")
    profile = None if profile_raw is None else _as_text(profile_raw, f"{label}.profile")
    return SectionSpec(preset=preset, b=b, h=h, profile=profile)


def _parse_load_cases(raw: Any) -> tuple[LoadCase, ...]:
    if raw is None:
        return ()
    if not isinstance(raw, list):
        raise ModelError("load_cases must be a list")
    out: list[LoadCase] = []
    for idx, item in enumerate(raw):
        if isinstance(item, str):
            out.append(LoadCase(name=item))
        elif isinstance(item, dict):
            out.append(
                LoadCase(
                    name=_as_text(item.get("name"), f"load_cases[{idx}].name"),
                    title=_as_text(item.get("title"), f"load_cases[{idx}].title", ""),
                )
            )
        else:
            raise ModelError(f"load_cases[{idx}] must be a string or an object")
    return tuple(out)


def _parse_combinations(raw: Any) -> tuple[Combination, ...]:
    if raw is None:
        return ()
    if not isinstance(raw, list):
        raise ModelError("combinations must be a list")
    out: list[Combination] = []
    for idx, item in enumerate(raw):
        if not isinstance(item, dict):
            raise ModelError(f"combinations[{idx}] must be an object")
        name = _as_text(item.get("name"), f"combinations[{idx}].name")
        factors_raw = item.get("factors")
        pairs: list[tuple[str, float]] = []
        if isinstance(factors_raw, dict):
            for case, value in factors_raw.items():
                pairs.append((str(case), _as_number(value, f"combinations[{idx}].factors.{case}")))
        elif isinstance(factors_raw, list):
            for j, pair in enumerate(factors_raw):
                if not isinstance(pair, (list, tuple)) or len(pair) != 2:
                    raise ModelError(f"combinations[{idx}].factors[{j}] must be [case, factor]")
                pairs.append(
                    (
                        _as_text(pair[0], f"combinations[{idx}].factors[{j}][0]"),
                        _as_number(pair[1], f"combinations[{idx}].factors[{j}][1]"),
                    )
                )
        else:
            raise ModelError(f"combinations[{idx}].factors must be an object or a list")
        out.append(Combination(name=name, factors=tuple(pairs)))
    return tuple(out)


def model_from_dict(raw: dict[str, Any]) -> Model:
    """Build a :class:`Model` from a decoded JSON object and validate it."""
    if not isinstance(raw, dict):
        raise ModelError("model file must contain a JSON object")

    nodes_raw = raw.get("nodes") or []
    elements_raw = raw.get("elements") or []
    supports_raw = raw.get("supports") or []
    loads_raw = raw.get("nodal_loads") or []
    dist_raw = raw.get("distributed_loads") or []
    point_raw = raw.get("point_loads") or []

    nodes = tuple(
        Node(
            id=_as_int(n.get("id"), "node.id"),
            x=_as_number(n.get("x", 0.0), "node.x"),
            y=_as_number(n.get("y", 0.0), "node.y"),
        )
        for n in nodes_raw
    )
    elements = tuple(
        Element(
            id=_as_int(e.get("id"), "element.id"),
            i=_as_int(e.get("i"), "element.i"),
            j=_as_int(e.get("j"), "element.j"),
            type=str(e.get("type", "frame")).lower(),
            E=_as_number(e.get("E", 0.0), "element.E"),
            A=_as_number(e.get("A", 0.0), "element.A"),
            I=_as_number(e.get("I", 0.0), "element.I"),
            hinge_i=_as_bool(e.get("hinge_i", False)),
            hinge_j=_as_bool(e.get("hinge_j", False)),
            material=_parse_material(e.get("material"), f"element {e.get('id')}.material"),
            section=_parse_section(e.get("section"), f"element {e.get('id')}.section"),
        )
        for e in elements_raw
    )
    supports = tuple(
        Support(
            node=_as_int(s.get("node"), "support.node"),
            ux=_as_bool(s.get("ux", False)),
            uy=_as_bool(s.get("uy", False)),
            rz=_as_bool(s.get("rz", False)),
            angle=_as_number(s.get("angle", 0.0), "support.angle"),
            settle_ux=_as_number(s.get("settle_ux", 0.0), "support.settle_ux"),
            settle_uy=_as_number(s.get("settle_uy", 0.0), "support.settle_uy"),
            settle_rz=_as_number(s.get("settle_rz", 0.0), "support.settle_rz"),
        )
        for s in supports_raw
    )
    nodal_loads = tuple(
        NodalLoad(
            node=_as_int(l.get("node"), "nodal_load.node"),
            fx=_as_number(l.get("fx", 0.0), "nodal_load.fx"),
            fy=_as_number(l.get("fy", 0.0), "nodal_load.fy"),
            mz=_as_number(l.get("mz", 0.0), "nodal_load.mz"),
            load_case=_as_text(l.get("load_case"), "nodal_load.load_case", DEFAULT_LOAD_CASE),
        )
        for l in loads_raw
    )
    distributed = tuple(
        DistributedLoad(
            element=_as_int(dl.get("element"), "distributed_load.element"),
            wx=_as_number(dl.get("wx", 0.0), "distributed_load.wx"),
            wy=_as_number(dl.get("wy", 0.0), "distributed_load.wy"),
            wx2=_as_optional_number(dl.get("wx2"), "distributed_load.wx2"),
            wy2=_as_optional_number(dl.get("wy2"), "distributed_load.wy2"),
            a=_as_optional_number(dl.get("a"), "distributed_load.a"),
            b=_as_optional_number(dl.get("b"), "distributed_load.b"),
            axes=_as_text(dl.get("axes"), "distributed_load.axes", "global").lower(),
            load_case=_as_text(dl.get("load_case"), "distributed_load.load_case", DEFAULT_LOAD_CASE),
        )
        for dl in dist_raw
    )
    point_loads = tuple(
        PointLoad(
            element=_as_int(pl.get("element"), "point_load.element"),
            a=_as_number(pl.get("a"), "point_load.a"),
            fx=_as_number(pl.get("fx", 0.0), "point_load.fx"),
            fy=_as_number(pl.get("fy", 0.0), "point_load.fy"),
            axes=_as_text(pl.get("axes"), "point_load.axes", "global").lower(),
            load_case=_as_text(pl.get("load_case"), "point_load.load_case", DEFAULT_LOAD_CASE),
        )
        for pl in point_raw
    )

    model = Model(
        name=_as_text(raw.get("name"), "name", ""),
        description=_as_text(raw.get("description"), "description", ""),
        nodes=nodes,
        elements=elements,
        supports=supports,
        nodal_loads=nodal_loads,
        distributed_loads=distributed,
        point_loads=point_loads,
        load_cases=_parse_load_cases(raw.get("load_cases")),
        combinations=_parse_combinations(raw.get("combinations")),
    )
    validate_model(model)
    return model


def model_to_dict(model: Model) -> dict[str, Any]:
    out: dict[str, Any] = {
        "schema_version": SCHEMA_VERSION,
        "name": model.name,
        "description": model.description,
    }
    if model.load_cases:
        out["load_cases"] = [
            {"name": lc.name, **({"title": lc.title} if lc.title else {})} for lc in model.load_cases
        ]
    if model.combinations:
        out["combinations"] = [
            {"name": c.name, "factors": {case: factor for case, factor in c.factors}}
            for c in model.combinations
        ]
    out["nodes"] = [{"id": n.id, "x": n.x, "y": n.y} for n in model.nodes]
    elements: list[dict[str, Any]] = []
    for e in model.elements:
        item: dict[str, Any] = {
            "id": e.id,
            "i": e.i,
            "j": e.j,
            "type": e.type,
            "E": e.E,
            "A": e.A,
            "I": e.I,
            "hinge_i": e.hinge_i,
            "hinge_j": e.hinge_j,
        }
        if e.material is not None:
            mat: dict[str, Any] = {"preset": e.material.preset}
            if e.material.fc is not None:
                mat["fc"] = e.material.fc
            item["material"] = mat
        if e.section is not None:
            sec: dict[str, Any] = {"preset": e.section.preset}
            if e.section.b is not None:
                sec["b"] = e.section.b
            if e.section.h is not None:
                sec["h"] = e.section.h
            if e.section.profile is not None:
                sec["profile"] = e.section.profile
            item["section"] = sec
        elements.append(item)
    out["elements"] = elements
    supports: list[dict[str, Any]] = []
    for s in model.supports:
        item = {"node": s.node, "ux": s.ux, "uy": s.uy, "rz": s.rz}
        if s.angle != 0.0:
            item["angle"] = s.angle
        if s.settle_ux != 0.0:
            item["settle_ux"] = s.settle_ux
        if s.settle_uy != 0.0:
            item["settle_uy"] = s.settle_uy
        if s.settle_rz != 0.0:
            item["settle_rz"] = s.settle_rz
        supports.append(item)
    out["supports"] = supports
    nodal: list[dict[str, Any]] = []
    for l in model.nodal_loads:
        item = {"node": l.node, "fx": l.fx, "fy": l.fy, "mz": l.mz}
        if l.load_case != DEFAULT_LOAD_CASE:
            item["load_case"] = l.load_case
        nodal.append(item)
    out["nodal_loads"] = nodal
    dist: list[dict[str, Any]] = []
    for d in model.distributed_loads:
        item = {"element": d.element, "wx": d.wx, "wy": d.wy}
        if d.wx2 is not None:
            item["wx2"] = d.wx2
        if d.wy2 is not None:
            item["wy2"] = d.wy2
        if d.a is not None:
            item["a"] = d.a
        if d.b is not None:
            item["b"] = d.b
        if d.axes != "global":
            item["axes"] = d.axes
        if d.load_case != DEFAULT_LOAD_CASE:
            item["load_case"] = d.load_case
        dist.append(item)
    out["distributed_loads"] = dist
    points: list[dict[str, Any]] = []
    for p in model.point_loads:
        item = {"element": p.element, "a": p.a, "fx": p.fx, "fy": p.fy}
        if p.axes != "global":
            item["axes"] = p.axes
        if p.load_case != DEFAULT_LOAD_CASE:
            item["load_case"] = p.load_case
        points.append(item)
    out["point_loads"] = points
    return out


def _check_range(value: float, key: str, label: str) -> None:
    if not within(key, value):
        raise ModelError(f"{label} must be between {limit_text(key)}")


def validate_model(model: Model) -> None:
    """Raise :class:`ModelError` when the model is inconsistent or out of range."""
    if not model.nodes:
        raise ModelError("model must contain at least one node")
    node_ids: set[int] = set()
    coords: dict[int, tuple[float, float]] = {}
    for node in model.nodes:
        if node.id in node_ids:
            raise ModelError(f"duplicate node id {node.id}")
        node_ids.add(node.id)
        _check_range(node.x, "coord_m", f"node {node.id}: x")
        _check_range(node.y, "coord_m", f"node {node.id}: y")
        coords[node.id] = (node.x, node.y)

    if not model.elements:
        raise ModelError("model must contain at least one element")
    element_ids: set[int] = set()
    lengths: dict[int, float] = {}
    for el in model.elements:
        if el.id in element_ids:
            raise ModelError(f"duplicate element id {el.id}")
        element_ids.add(el.id)
        if el.type not in ("frame", "truss"):
            raise ModelError(f"element {el.id}: unknown type '{el.type}' (use 'frame' or 'truss')")
        if el.i not in node_ids or el.j not in node_ids:
            raise ModelError(f"element {el.id}: references an undefined node")
        if el.i == el.j:
            raise ModelError(f"element {el.id}: start and end node are the same")
        xi, yi = coords[el.i]
        xj, yj = coords[el.j]
        length = math.hypot(xj - xi, yj - yi)
        if length <= 1e-9:
            raise ModelError(f"element {el.id}: zero length")
        if length <= LIMITS["length_m"].min:
            raise ModelError(
                f"element {el.id}: length must be greater than {LIMITS['length_m'].min:g} m"
            )
        _check_range(length, "length_m", f"element {el.id}: length")
        lengths[el.id] = length
        if el.E <= 0 or el.A <= 0:
            raise ModelError(f"element {el.id}: E and A must be positive")
        if el.type == "frame" and el.I <= 0:
            raise ModelError(f"element {el.id}: I must be positive for a frame element")
        _check_range(el.E / GPA_TO_KN_M2, "E_GPa", f"element {el.id}: E")
        _check_range(el.A / CM2_TO_M2, "A_cm2", f"element {el.id}: A")
        if el.type == "frame":
            _check_range(el.I / CM4_TO_M4, "I_cm4", f"element {el.id}: I")
        if el.material is not None:
            if el.material.preset not in ("steel", "concrete", "custom"):
                raise ModelError(
                    f"element {el.id}: unknown material preset '{el.material.preset}'"
                )
            if el.material.preset == "concrete":
                if el.material.fc is None:
                    raise ModelError(f"element {el.id}: concrete material requires f'c")
                _check_range(el.material.fc, "fc_MPa", f"element {el.id}: concrete f'c")
        if el.section is not None:
            if el.section.preset not in ("rect", "steel", "custom"):
                raise ModelError(f"element {el.id}: unknown section preset '{el.section.preset}'")
            if el.section.preset == "rect":
                if el.section.b is None or el.section.h is None:
                    raise ModelError(f"element {el.id}: rectangular section requires b and h")
                _check_range(el.section.b, "rect_mm", f"element {el.id}: section b")
                _check_range(el.section.h, "rect_mm", f"element {el.id}: section h")
            if el.section.preset == "steel":
                if el.section.profile is None or el.section.profile not in PROFILE_BY_NAME:
                    raise ModelError(
                        f"element {el.id}: unknown steel profile '{el.section.profile}'"
                    )

    seen_support: set[int] = set()
    for sup in model.supports:
        if sup.node not in node_ids:
            raise ModelError(f"support references undefined node {sup.node}")
        if sup.node in seen_support:
            raise ModelError(f"node {sup.node}: more than one support definition")
        seen_support.add(sup.node)
        _check_range(sup.angle, "angle_deg", f"support node {sup.node}: angle")
        _check_range(sup.settle_ux, "settle_m", f"support node {sup.node}: settlement ux")
        _check_range(sup.settle_uy, "settle_m", f"support node {sup.node}: settlement uy")
        _check_range(sup.settle_rz, "settle_rad", f"support node {sup.node}: settlement rz")

    explicit_cases = {lc.name for lc in model.load_cases}
    for lc in model.load_cases:
        if not lc.name.strip():
            raise ModelError("load case name must not be empty")
    if len(explicit_cases) != len(model.load_cases):
        seen: set[str] = set()
        for lc in model.load_cases:
            if lc.name in seen:
                raise ModelError(f"duplicate load case '{lc.name}'")
            seen.add(lc.name)

    def check_case(name: str, label: str) -> None:
        if not name.strip():
            raise ModelError(f"{label}: load case must not be empty")
        if explicit_cases and name not in explicit_cases:
            raise ModelError(f"{label}: unknown load case '{name}'")

    for load in model.nodal_loads:
        if load.node not in node_ids:
            raise ModelError(f"nodal load references undefined node {load.node}")
        _check_range(load.fx, "load_kN", f"nodal load on node {load.node}: fx")
        _check_range(load.fy, "load_kN", f"nodal load on node {load.node}: fy")
        _check_range(load.mz, "moment_kNm", f"nodal load on node {load.node}: mz")
        check_case(load.load_case, f"nodal load on node {load.node}")

    for dl in model.distributed_loads:
        if dl.element not in element_ids:
            raise ModelError(f"distributed load references undefined element {dl.element}")
        element = next(e for e in model.elements if e.id == dl.element)
        if element.type == "truss":
            raise ModelError(f"element {dl.element}: distributed loads are not supported on truss members")
        if dl.axes not in ("global", "local"):
            raise ModelError(
                f"distributed load on element {dl.element}: unknown axes '{dl.axes}' (use 'global' or 'local')"
            )
        _check_range(dl.wx, "dist_kN_m", f"distributed load on element {dl.element}: wx")
        _check_range(dl.wy, "dist_kN_m", f"distributed load on element {dl.element}: wy")
        wx2, wy2 = dl.end()
        _check_range(wx2, "dist_kN_m", f"distributed load on element {dl.element}: wx2")
        _check_range(wy2, "dist_kN_m", f"distributed load on element {dl.element}: wy2")
        length = lengths[dl.element]
        a = 0.0 if dl.a is None else dl.a
        b = length if dl.b is None else dl.b
        tol = 1e-9 * max(length, 1.0)
        if a < -tol or b > length + tol or b - a <= tol:
            raise ModelError(
                f"distributed load on element {dl.element}: range must satisfy 0 <= a < b <= L "
                f"(L = {length:g} m)"
            )
        check_case(dl.load_case, f"distributed load on element {dl.element}")

    for pl in model.point_loads:
        if pl.element not in element_ids:
            raise ModelError(f"point load references undefined element {pl.element}")
        element = next(e for e in model.elements if e.id == pl.element)
        if element.type == "truss":
            raise ModelError(f"element {pl.element}: point loads are not supported on truss members")
        if pl.axes not in ("global", "local"):
            raise ModelError(
                f"point load on element {pl.element}: unknown axes '{pl.axes}' (use 'global' or 'local')"
            )
        _check_range(pl.fx, "load_kN", f"point load on element {pl.element}: fx")
        _check_range(pl.fy, "load_kN", f"point load on element {pl.element}: fy")
        length = lengths[pl.element]
        if not (0.0 < pl.a < length):
            raise ModelError(
                f"point load on element {pl.element}: a must satisfy 0 < a < L (L = {length:g} m)"
            )
        check_case(pl.load_case, f"point load on element {pl.element}")

    case_names = {lc.name for lc in effective_load_cases(model)}
    seen_combos: set[str] = set()
    for combo in model.combinations:
        if not combo.name.strip():
            raise ModelError("combination name must not be empty")
        if combo.name in seen_combos:
            raise ModelError(f"duplicate combination '{combo.name}'")
        seen_combos.add(combo.name)
        if not combo.factors:
            raise ModelError(f"combination '{combo.name}': at least one factor is required")
        nonzero = False
        for case, factor in combo.factors:
            if case not in case_names:
                raise ModelError(f"combination '{combo.name}': unknown load case '{case}'")
            _check_range(factor, "factor", f"combination '{combo.name}': factor for '{case}'")
            if factor != 0.0:
                nonzero = True
        if not nonzero:
            raise ModelError(f"combination '{combo.name}': at least one non-zero factor is required")


def load_model(path: str | Path) -> Model:
    data = json.loads(Path(path).read_text(encoding="utf-8"))
    return model_from_dict(data)


def save_model(model: Model, path: str | Path) -> None:
    Path(path).write_text(
        json.dumps(model_to_dict(model), indent=2, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )


def load_raw(path: str | Path) -> dict[str, Any]:
    data: dict[str, Any] = json.loads(Path(path).read_text(encoding="utf-8"))
    return data
