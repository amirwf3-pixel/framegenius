"""Material and section presets (mirrored in ``web/src/solver/presets.ts``).

* Steel: ``E = 200 GPa``.
* Concrete (ACI 318 / Mabhas 9): ``E = 4700 √f'c`` MPa with ``f'c`` in MPa,
  i.e. ``E[GPa] = 4.7 √f'c``.
* Rectangular section ``b × h`` [mm]: ``A = b·h``, ``I = b·h³/12`` about the
  strong axis (``A`` in cm², ``I`` in cm⁴).
* Hot-rolled steel profiles IPE / HEA (EN 10365): tabulated ``A`` [cm²] and
  major-axis ``I`` [cm⁴].
"""

from __future__ import annotations

import math
from dataclasses import dataclass

STEEL_E_GPA = 200.0
CONCRETE_E_FACTOR = 4.7


@dataclass(frozen=True)
class SteelProfile:
    name: str
    family: str
    A_cm2: float
    I_cm4: float


_IPE: tuple[tuple[str, float, float], ...] = (
    ("IPE 100", 10.3, 171.0),
    ("IPE 120", 13.2, 318.0),
    ("IPE 140", 16.4, 541.0),
    ("IPE 160", 20.1, 869.0),
    ("IPE 180", 23.9, 1317.0),
    ("IPE 200", 28.5, 1943.0),
    ("IPE 220", 33.4, 2772.0),
    ("IPE 240", 39.1, 3892.0),
    ("IPE 270", 45.9, 5790.0),
    ("IPE 300", 53.8, 8356.0),
    ("IPE 330", 62.6, 11770.0),
    ("IPE 360", 72.7, 16270.0),
    ("IPE 400", 84.5, 23130.0),
    ("IPE 450", 98.8, 33740.0),
    ("IPE 500", 116.0, 48200.0),
    ("IPE 550", 134.0, 67120.0),
    ("IPE 600", 156.0, 92080.0),
)

_HEA: tuple[tuple[str, float, float], ...] = (
    ("HEA 100", 21.2, 349.2),
    ("HEA 120", 25.3, 606.1),
    ("HEA 140", 31.4, 1033.0),
    ("HEA 160", 38.8, 1672.0),
    ("HEA 180", 45.3, 2510.0),
    ("HEA 200", 53.8, 3692.0),
    ("HEA 220", 64.3, 5409.0),
    ("HEA 240", 76.8, 7763.0),
    ("HEA 260", 86.8, 10450.0),
    ("HEA 280", 97.3, 13670.0),
    ("HEA 300", 112.5, 18260.0),
    ("HEA 320", 124.4, 22930.0),
    ("HEA 340", 133.5, 27690.0),
    ("HEA 360", 142.8, 33090.0),
    ("HEA 400", 159.0, 45070.0),
    ("HEA 450", 178.0, 63720.0),
    ("HEA 500", 197.5, 86970.0),
)

STEEL_PROFILES: tuple[SteelProfile, ...] = tuple(
    SteelProfile(name=name, family="IPE", A_cm2=a, I_cm4=i) for name, a, i in _IPE
) + tuple(SteelProfile(name=name, family="HEA", A_cm2=a, I_cm4=i) for name, a, i in _HEA)

PROFILE_BY_NAME: dict[str, SteelProfile] = {p.name: p for p in STEEL_PROFILES}


def concrete_modulus_gpa(fc_mpa: float) -> float:
    """``E = 4700 √f'c`` MPa expressed in GPa (ACI 318 / Mabhas 9)."""
    return CONCRETE_E_FACTOR * math.sqrt(fc_mpa)


def rect_section(b_mm: float, h_mm: float) -> tuple[float, float]:
    """Return ``(A_cm2, I_cm4)`` for a rectangle ``b × h`` [mm]."""
    a_cm2 = (b_mm * h_mm) / 100.0
    i_cm4 = (b_mm * h_mm**3 / 12.0) / 1e4
    return a_cm2, i_cm4
