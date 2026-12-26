"""Reading, writing and validating FrameGenius model files (JSON)."""

from __future__ import annotations

import json
import math
from pathlib import Path
from typing import Any

from .model import (
    DistributedLoad,
    Element,
    Model,
    ModelError,
    NodalLoad,
    Node,
    Support,
)


def _as_number(value: Any, label: str) -> float:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise ModelError(f"{label} must be a number")
    number = float(value)
    if not math.isfinite(number):
        raise ModelError(f"{label} must be finite")
    return number


def _as_bool(value: Any) -> bool:
    return bool(value) if value is not None else False


def _as_int(value: Any, label: str) -> int:
    if isinstance(value, bool) or not isinstance(value, (int, float)) or int(value) != value:
        raise ModelError(f"{label} must be an integer")
    return int(value)


def model_from_dict(raw: dict[str, Any]) -> Model:
    """Build a :class:`Model` from a decoded JSON object and validate it."""
    if not isinstance(raw, dict):
        raise ModelError("model file must contain a JSON object")

    nodes_raw = raw.get("nodes") or []
    elements_raw = raw.get("elements") or []
    supports_raw = raw.get("supports") or []
    loads_raw = raw.get("nodal_loads") or []
    dist_raw = raw.get("distributed_loads") or []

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
        )
        for e in elements_raw
    )
    supports = tuple(
        Support(
            node=_as_int(s.get("node"), "support.node"),
            ux=_as_bool(s.get("ux", False)),
            uy=_as_bool(s.get("uy", False)),
            rz=_as_bool(s.get("rz", False)),
        )
        for s in supports_raw
    )
    nodal_loads = tuple(
        NodalLoad(
            node=_as_int(l.get("node"), "nodal_load.node"),
            fx=_as_number(l.get("fx", 0.0), "nodal_load.fx"),
            fy=_as_number(l.get("fy", 0.0), "nodal_load.fy"),
            mz=_as_number(l.get("mz", 0.0), "nodal_load.mz"),
        )
        for l in loads_raw
    )
    distributed = tuple(
        DistributedLoad(
            element=_as_int(dl.get("element"), "distributed_load.element"),
            wx=_as_number(dl.get("wx", 0.0), "distributed_load.wx"),
            wy=_as_number(dl.get("wy", 0.0), "distributed_load.wy"),
        )
        for dl in dist_raw
    )

    model = Model(
        name=str(raw.get("name", "")),
        description=str(raw.get("description", "")),
        nodes=nodes,
        elements=elements,
        supports=supports,
        nodal_loads=nodal_loads,
        distributed_loads=distributed,
    )
    validate_model(model)
    return model


def model_to_dict(model: Model) -> dict[str, Any]:
    return {
        "name": model.name,
        "description": model.description,
        "nodes": [{"id": n.id, "x": n.x, "y": n.y} for n in model.nodes],
        "elements": [
            {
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
            for e in model.elements
        ],
        "supports": [
            {"node": s.node, "ux": s.ux, "uy": s.uy, "rz": s.rz} for s in model.supports
        ],
        "nodal_loads": [
            {"node": l.node, "fx": l.fx, "fy": l.fy, "mz": l.mz} for l in model.nodal_loads
        ],
        "distributed_loads": [
            {"element": d.element, "wx": d.wx, "wy": d.wy} for d in model.distributed_loads
        ],
    }


def validate_model(model: Model) -> None:
    """Raise :class:`ModelError` when the model is inconsistent."""
    if not model.nodes:
        raise ModelError("model must contain at least one node")
    node_ids: set[int] = set()
    coords: dict[int, tuple[float, float]] = {}
    for node in model.nodes:
        if node.id in node_ids:
            raise ModelError(f"duplicate node id {node.id}")
        node_ids.add(node.id)
        coords[node.id] = (node.x, node.y)

    if not model.elements:
        raise ModelError("model must contain at least one element")
    element_ids: set[int] = set()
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
        if math.hypot(xj - xi, yj - yi) <= 1e-9:
            raise ModelError(f"element {el.id}: zero length")
        if el.E <= 0 or el.A <= 0:
            raise ModelError(f"element {el.id}: E and A must be positive")
        if el.type == "frame" and el.I <= 0:
            raise ModelError(f"element {el.id}: I must be positive for a frame element")

    seen_support: set[int] = set()
    for sup in model.supports:
        if sup.node not in node_ids:
            raise ModelError(f"support references undefined node {sup.node}")
        if sup.node in seen_support:
            raise ModelError(f"node {sup.node}: more than one support definition")
        seen_support.add(sup.node)

    for load in model.nodal_loads:
        if load.node not in node_ids:
            raise ModelError(f"nodal load references undefined node {load.node}")

    for dl in model.distributed_loads:
        if dl.element not in element_ids:
            raise ModelError(f"distributed load references undefined element {dl.element}")
        element = next(e for e in model.elements if e.id == dl.element)
        if element.type == "truss":
            raise ModelError(f"element {dl.element}: distributed loads are not supported on truss members")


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
