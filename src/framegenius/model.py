"""Data model for FrameGenius — 2D frames and trusses analysed by the direct stiffness method.

Conventions
-----------
* Units: force kN, length m, moment kN·m.  Member properties are
  ``E`` [kN/m²], ``A`` [m²] and ``I`` [m⁴].
* Global axes: ``x`` to the right, ``y`` upwards; counter-clockwise moments are positive.
* Member local axes: ``x'`` along ``i -> j``; ``y'`` is ``x'`` rotated 90° counter-clockwise.
* Internal force diagrams: axial tension positive, bending moment sagging positive.
* Loads belong to a named load case (default ``"D"``); combinations are linear
  superpositions of load cases.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Sequence

DEFAULT_LOAD_CASE = "D"
DEFAULT_LOAD_CASE_TITLE = "بار مرده"


class ModelError(ValueError):
    """Raised when a model definition is malformed or incomplete."""


@dataclass(frozen=True)
class Node:
    id: int
    x: float
    y: float


@dataclass(frozen=True)
class MaterialSpec:
    """Optional material metadata kept for a transparent preset workflow."""

    preset: str = "custom"  # "steel" | "concrete" | "custom"
    fc: float | None = None  # concrete cylinder strength f'c [MPa]


@dataclass(frozen=True)
class SectionSpec:
    """Optional section metadata kept for a transparent preset workflow."""

    preset: str = "custom"  # "rect" | "steel" | "custom"
    b: float | None = None  # rectangle width [mm]
    h: float | None = None  # rectangle depth [mm]
    profile: str | None = None  # steel profile name, e.g. "IPE 300"


@dataclass(frozen=True)
class Element:
    id: int
    i: int
    j: int
    type: str = "frame"
    E: float = 0.0
    A: float = 0.0
    I: float = 0.0
    hinge_i: bool = False
    hinge_j: bool = False
    material: MaterialSpec | None = None
    section: SectionSpec | None = None

    @property
    def is_truss(self) -> bool:
        return self.type == "truss"


@dataclass(frozen=True)
class Support:
    node: int
    ux: bool = False
    uy: bool = False
    rz: bool = False
    angle: float = 0.0  # support-local axes rotated CCW from global [deg]
    settle_ux: float = 0.0  # prescribed global displacement [m]
    settle_uy: float = 0.0  # prescribed global displacement [m]
    settle_rz: float = 0.0  # prescribed rotation [rad]

    @property
    def is_restrained(self) -> bool:
        return self.ux or self.uy or self.rz

    @property
    def has_settlement(self) -> bool:
        return self.settle_ux != 0.0 or self.settle_uy != 0.0 or self.settle_rz != 0.0


@dataclass(frozen=True)
class NodalLoad:
    node: int
    fx: float = 0.0
    fy: float = 0.0
    mz: float = 0.0
    load_case: str = DEFAULT_LOAD_CASE


@dataclass(frozen=True)
class DistributedLoad:
    """Uniform, partial or trapezoidal distributed load on a frame member.

    ``wx, wy`` are the intensity components [kN/m] at the start of the loaded
    range and ``wx2, wy2`` at its end (default: equal to the start, i.e. a
    uniform load).  ``a`` and ``b`` delimit the loaded range [m] along the
    member (default: full length).  ``axes`` is ``"global"`` or ``"local"``.
    """

    element: int
    wx: float = 0.0
    wy: float = 0.0
    wx2: float | None = None
    wy2: float | None = None
    a: float | None = None
    b: float | None = None
    axes: str = "global"
    load_case: str = DEFAULT_LOAD_CASE

    def start(self) -> tuple[float, float]:
        return self.wx, self.wy

    def end(self) -> tuple[float, float]:
        return (
            self.wx if self.wx2 is None else self.wx2,
            self.wy if self.wy2 is None else self.wy2,
        )

    @property
    def is_uniform(self) -> bool:
        return self.end() == (self.wx, self.wy)


@dataclass(frozen=True)
class PointLoad:
    """Concentrated force on a frame member at distance ``a`` [m] from node ``i``."""

    element: int
    a: float
    fx: float = 0.0
    fy: float = 0.0
    axes: str = "global"
    load_case: str = DEFAULT_LOAD_CASE


@dataclass(frozen=True)
class LoadCase:
    name: str
    title: str = ""


@dataclass(frozen=True)
class Combination:
    name: str
    factors: tuple[tuple[str, float], ...] = ()

    def factor_map(self) -> dict[str, float]:
        return dict(self.factors)


@dataclass(frozen=True)
class Model:
    name: str = ""
    description: str = ""
    nodes: tuple[Node, ...] = field(default_factory=tuple)
    elements: tuple[Element, ...] = field(default_factory=tuple)
    supports: tuple[Support, ...] = field(default_factory=tuple)
    nodal_loads: tuple[NodalLoad, ...] = field(default_factory=tuple)
    distributed_loads: tuple[DistributedLoad, ...] = field(default_factory=tuple)
    point_loads: tuple[PointLoad, ...] = field(default_factory=tuple)
    load_cases: tuple[LoadCase, ...] = field(default_factory=tuple)
    combinations: tuple[Combination, ...] = field(default_factory=tuple)


DEFAULT_COMBINATION_TEMPLATES: tuple[tuple[str, tuple[tuple[str, float], ...]], ...] = (
    ("1.4D", (("D", 1.4),)),
    ("1.2D+1.6L", (("D", 1.2), ("L", 1.6))),
    ("1.2D+1.0L+1.6W", (("D", 1.2), ("L", 1.0), ("W", 1.6))),
    ("1.2D+1.0L-1.6W", (("D", 1.2), ("L", 1.0), ("W", -1.6))),
    ("1.2D+1.0L+1.0E", (("D", 1.2), ("L", 1.0), ("E", 1.0))),
    ("1.2D+1.0L-1.0E", (("D", 1.2), ("L", 1.0), ("E", -1.0))),
    ("0.9D+1.6W", (("D", 0.9), ("W", 1.6))),
    ("0.9D-1.6W", (("D", 0.9), ("W", -1.6))),
    ("0.9D+1.0E", (("D", 0.9), ("E", 1.0))),
    ("0.9D-1.0E", (("D", 0.9), ("E", -1.0))),
)


def effective_load_cases(model: Model) -> tuple[LoadCase, ...]:
    """Explicit load cases, or the cases referenced by the loads (default ``D``)."""
    if model.load_cases:
        return model.load_cases
    names: list[str] = []
    for loads in (model.nodal_loads, model.distributed_loads, model.point_loads):
        for load in loads:
            if load.load_case not in names:
                names.append(load.load_case)
    if not names:
        names = [DEFAULT_LOAD_CASE]
    return tuple(LoadCase(name=name) for name in names)


def format_factor(value: float) -> str:
    """Format a combination factor with at least one decimal (``1.0``, ``1.25``)."""
    text = f"{value:.3f}".rstrip("0")
    if text.endswith("."):
        text += "0"
    return text


def combination_name(factors: Sequence[tuple[str, float]]) -> str:
    """Build a readable combination label such as ``1.2D+1.0L-1.6W``."""
    parts: list[str] = []
    for case, value in factors:
        if value == 0.0:
            continue
        magnitude = format_factor(abs(value))
        if value < 0:
            sign = "-"
        elif parts:
            sign = "+"
        else:
            sign = ""
        parts.append(f"{sign}{magnitude}{case}")
    return "".join(parts) or "0"


def default_combinations_for(case_names: Sequence[str]) -> tuple[Combination, ...]:
    """Expanded D/L/W/E templates based on Mabhas 9 (5th ed., table 9-7-1), filtered to the cases present.

    Table 9-7-1 has seven equations including Lr/S/R terms; this application has
    no Lr/S/R load cases, so those terms are omitted and reversible W/E
    directions are listed separately (see ``docs/load-combinations.md``).
    """
    available = set(case_names)
    out: list[Combination] = []
    for name, factors in DEFAULT_COMBINATION_TEMPLATES:
        if all(case in available for case, _ in factors):
            out.append(Combination(name=name, factors=factors))
    if not out and case_names:
        first = case_names[0]
        factors = ((first, 1.4),)
        out.append(Combination(name=combination_name(factors), factors=factors))
    return tuple(out)
