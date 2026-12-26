"""FrameGenius — 2D frame and truss analysis workbench (direct stiffness method)."""

from __future__ import annotations

from .io import load_model, model_from_dict, model_to_dict, save_model, validate_model
from .model import (
    DistributedLoad,
    Element,
    Model,
    ModelError,
    NodalLoad,
    Node,
    Support,
)
from .solver import (
    AnalysisError,
    AnalysisResult,
    Equilibrium,
    MemberResult,
    NodeResult,
    Station,
    analyze,
)

__version__ = "1.0.0"

__all__ = [
    "AnalysisError",
    "AnalysisResult",
    "DistributedLoad",
    "Element",
    "Equilibrium",
    "MemberResult",
    "Model",
    "ModelError",
    "NodalLoad",
    "Node",
    "NodeResult",
    "Station",
    "Support",
    "__version__",
    "analyze",
    "load_model",
    "model_from_dict",
    "model_to_dict",
    "save_model",
    "validate_model",
]
