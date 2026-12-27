"""Shared input ranges and unit conversions.

The same limits are mirrored in ``web/src/solver/limits.ts`` so that the Python
core, the TypeScript solver and the web form validate every input identically.
"""

from __future__ import annotations

from dataclasses import dataclass

GPA_TO_KN_M2 = 1e6
CM2_TO_M2 = 1e-4
CM4_TO_M4 = 1e-8


@dataclass(frozen=True)
class Limit:
    min: float
    max: float
    step: float
    unit: str = ""


LIMITS: dict[str, Limit] = {
    "coord_m": Limit(-1000.0, 1000.0, 0.25, "m"),
    "E_GPa": Limit(1.0, 1000.0, 1.0, "GPa"),
    "A_cm2": Limit(0.1, 10000.0, 1.0, "cm²"),
    "I_cm4": Limit(0.01, 1e8, 100.0, "cm⁴"),
    "length_m": Limit(0.01, 3000.0, 0.25, "m"),
    "load_kN": Limit(-100000.0, 100000.0, 1.0, "kN"),
    "moment_kNm": Limit(-100000.0, 100000.0, 1.0, "kN·m"),
    "dist_kN_m": Limit(-100000.0, 100000.0, 1.0, "kN/m"),
    "angle_deg": Limit(0.0, 360.0, 1.0, "°"),
    "settle_m": Limit(-1.0, 1.0, 0.001, "m"),
    "settle_rad": Limit(-0.1, 0.1, 0.001, "rad"),
    "fc_MPa": Limit(10.0, 100.0, 1.0, "MPa"),
    "rect_mm": Limit(50.0, 5000.0, 10.0, "mm"),
    "factor": Limit(-10.0, 10.0, 0.05, ""),
    "stations": Limit(2.0, 1001.0, 1.0, ""),
}


def within(key: str, value: float) -> bool:
    """Return ``True`` when ``value`` lies inside the inclusive limit ``key``."""
    limit = LIMITS[key]
    lo_tol = 1e-9 * max(1.0, abs(limit.min))
    hi_tol = 1e-9 * max(1.0, abs(limit.max))
    return limit.min - lo_tol <= value <= limit.max + hi_tol


def limit_text(key: str) -> str:
    """Human-readable range such as ``1–1000 GPa``."""
    limit = LIMITS[key]
    unit = f" {limit.unit}" if limit.unit else ""
    return f"{_num(limit.min)}–{_num(limit.max)}{unit}"


def _num(value: float) -> str:
    if value == int(value):
        return str(int(value))
    return f"{value:g}"
