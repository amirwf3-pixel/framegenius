"""Data model for FrameGenius — 2D frames and trusses analysed by the direct stiffness method.

Conventions
-----------
* Units: force kN, length m, moment kN·m.  Member properties are
  ``E`` [kN/m²], ``A`` [m²] and ``I`` [m⁴].
* Global axes: ``x`` to the right, ``y`` upwards; counter-clockwise moments are positive.
* Member local axes: ``x'`` along ``i -> j``; ``y'`` is ``x'`` rotated 90° counter-clockwise.
* Internal force diagrams: axial tension positive, bending moment sagging positive.
"""

from __future__ import annotations

from dataclasses import dataclass, field


class ModelError(ValueError):
    """Raised when a model definition is malformed or incomplete."""


@dataclass(frozen=True)
class Node:
    id: int
    x: float
    y: float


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

    @property
    def is_truss(self) -> bool:
        return self.type == "truss"


@dataclass(frozen=True)
class Support:
    node: int
    ux: bool = False
    uy: bool = False
    rz: bool = False

    @property
    def is_restrained(self) -> bool:
        return self.ux or self.uy or self.rz


@dataclass(frozen=True)
class NodalLoad:
    node: int
    fx: float = 0.0
    fy: float = 0.0
    mz: float = 0.0


@dataclass(frozen=True)
class DistributedLoad:
    """Uniform distributed load over the full length of an element, global components [kN/m]."""

    element: int
    wx: float = 0.0
    wy: float = 0.0


@dataclass(frozen=True)
class Model:
    name: str = ""
    description: str = ""
    nodes: tuple[Node, ...] = field(default_factory=tuple)
    elements: tuple[Element, ...] = field(default_factory=tuple)
    supports: tuple[Support, ...] = field(default_factory=tuple)
    nodal_loads: tuple[NodalLoad, ...] = field(default_factory=tuple)
    distributed_loads: tuple[DistributedLoad, ...] = field(default_factory=tuple)
