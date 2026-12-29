#!/usr/bin/env python3
"""Compare the bundled portal frame with an independent PyNiteFEA 3.4.0 model.

Run from the repository root after installing docs/verification/requirements.txt:

    PYTHONPATH=src python docs/verification/pynite_portal.py

The FrameGenius input is examples/portal-frame.json.  The PyNite model is
assembled independently from that input; no FrameGenius stiffness matrix or
result is reused by PyNite.  Units are kN and m throughout.
"""

from __future__ import annotations

import argparse
import json
import math
import sys
from importlib.metadata import version
from pathlib import Path
from typing import Callable

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "src"))

from framegenius import analyze, load_model  # noqa: E402
from Pynite import FEModel3D  # noqa: E402

CASE = "D"
# 4.7*sqrt(30) MPa = 25.742960... GPa, exactly the bundled example value.
E = 4.7 * math.sqrt(30.0) * 1e6  # kN/m²
A = 0.18  # m²
I = 0.0054  # m⁴; b=0.30 m and h=0.60 m


def build_pynite(fg_model: object) -> FEModel3D:
    """Build a 2D portal in PyNite's 3D API, restraining out-of-plane DOFs."""
    # The script is deliberately specific to the requested portal benchmark.
    if len(fg_model.nodes) != 4 or len(fg_model.elements) != 3:  # type: ignore[attr-defined]
        raise ValueError("The verification model must be examples/portal-frame.json")
    for element in fg_model.elements:  # type: ignore[attr-defined]
        if element.type != "frame" or not (
            math.isclose(element.E, E, rel_tol=1e-12)
            and math.isclose(element.A, A, rel_tol=1e-12)
            and math.isclose(element.I, I, rel_tol=1e-12)
        ):
            raise ValueError("Portal member properties differ from the requested benchmark")

    model = FEModel3D()
    # G and nu are required by PyNite's material API.  Out-of-plane DOFs are
    # restrained, and the beam flexure is Euler–Bernoulli (no shear deformation).
    model.add_material("concrete", E=E, G=E / 2.4, nu=0.2, rho=0.0)
    model.add_section("rect_300x600", A=A, Iy=I, Iz=I, J=I)
    for node in fg_model.nodes:  # type: ignore[attr-defined]
        model.add_node(str(node.id), node.x, node.y, 0.0)
    for element in fg_model.elements:  # type: ignore[attr-defined]
        model.add_member(str(element.id), str(element.i), str(element.j), "concrete", "rect_300x600")

    supports = {support.node: support for support in fg_model.supports}  # type: ignore[attr-defined]
    for node in fg_model.nodes:  # type: ignore[attr-defined]
        support = supports.get(node.id)
        if support and (
            support.angle
            or support.settle_ux
            or support.settle_uy
            or support.settle_rz
        ):
            raise ValueError("This benchmark uses fixed, zero-settlement, unrotated supports")
        model.def_support(
            str(node.id),
            support_DX=bool(support and support.ux),
            support_DY=bool(support and support.uy),
            support_DZ=True,
            support_RX=True,
            support_RY=True,
            support_RZ=bool(support and support.rz),
        )

    def check_case(case: str | None) -> str:
        name = case or CASE
        if name != CASE:
            raise ValueError("This benchmark contains one load case, D")
        return name

    for load in fg_model.nodal_loads:  # type: ignore[attr-defined]
        case = check_case(load.load_case)
        for direction, value in (("FX", load.fx), ("FY", load.fy), ("MZ", load.mz)):
            if value:
                model.add_node_load(str(load.node), direction, value, case=case)

    for load in fg_model.distributed_loads:  # type: ignore[attr-defined]
        if load.axes != "global":
            raise ValueError("This benchmark uses global distributed-load axes")
        case = check_case(load.load_case)
        for direction, start, end in (
            ("FX", load.wx, load.wx2 if load.wx2 is not None else load.wx),
            ("FY", load.wy, load.wy2 if load.wy2 is not None else load.wy),
        ):
            if start or end:
                model.add_member_dist_load(
                    str(load.element), direction, start, end, x1=load.a, x2=load.b, case=case
                )

    for load in fg_model.point_loads:  # type: ignore[attr-defined]
        if load.axes != "global":
            raise ValueError("This benchmark uses global point-load axes")
        case = check_case(load.load_case)
        for direction, value in (("FX", load.fx), ("FY", load.fy)):
            if value:
                model.add_member_pt_load(str(load.element), direction, value, load.a, case=case)

    model.add_load_combo(CASE, {CASE: 1.0})
    model.analyze_linear(check_stability=True, check_statics=False)
    return model


def extreme(
    function: Callable[[float], float],
    start: float,
    end: float,
    *,
    maximize: bool,
    interior: bool = False,
    samples: int = 400,
) -> tuple[float, float]:
    """Find a sampled global extreme, then refine its bracket by golden section."""
    step = (end - start) / samples
    first = start + step if interior else start
    last = end - step if interior else end
    xs = [first + (last - first) * i / samples for i in range(samples + 1)]
    values = [function(x) for x in xs]
    index = max(range(len(xs)), key=values.__getitem__) if maximize else min(range(len(xs)), key=values.__getitem__)
    best_x, best_value = xs[index], values[index]

    def better(candidate: float, incumbent: float) -> bool:
        return candidate > incumbent if maximize else candidate < incumbent

    if 0 < index < len(xs) - 1:
        left, right = xs[index - 1], xs[index + 1]
        ratio = (math.sqrt(5.0) - 1.0) / 2.0
        c = right - ratio * (right - left)
        d = left + ratio * (right - left)
        fc, fd = function(c), function(d)
        for _ in range(70):
            if better(fc, fd):
                right, d, fd = d, c, fc
                c = right - ratio * (right - left)
                fc = function(c)
            else:
                left, c, fc = c, d, fd
                d = left + ratio * (right - left)
                fd = function(d)
        candidate_x = (left + right) / 2.0
        candidate_value = function(candidate_x)
        if better(candidate_value, best_value):
            best_x, best_value = candidate_x, candidate_value
    return best_x, best_value


def displacement_magnitude(member: object, x: float) -> float:
    """Magnitude is invariant under the in-plane local/global rotation."""
    dx = float(member.deflection("dx", x, CASE))  # type: ignore[attr-defined]
    dy = float(member.deflection("dy", x, CASE))  # type: ignore[attr-defined]
    return math.hypot(dx, dy)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--json", type=Path, help="also write the full-precision comparison as JSON")
    args = parser.parse_args()

    fg_model = load_model(ROOT / "examples" / "portal-frame.json")
    fg_result = analyze(fg_model, stations=201)
    pynite = build_pynite(fg_model)
    fg_nodes = {node.node: node for node in fg_result.nodes}
    pynite_nodes = pynite.nodes
    fg_beam = next(member for member in fg_result.members if member.element == 2)
    pynite_beam = pynite.members["2"]

    fg_span = max(
        (station for station in fg_beam.stations if 0.0 < station.x < fg_beam.length),
        key=lambda station: station.moment,
    )
    pynite_span_x, pynite_span_signed = extreme(
        lambda x: float(pynite_beam.moment("Mz", x, CASE)),
        0.0,
        pynite_beam.L(),
        maximize=False,
        interior=True,
    )

    displacement_candidates = []
    for member in pynite.members.values():
        displacement_candidates.append(
            extreme(
                lambda x, current=member: displacement_magnitude(current, x),
                0.0,
                member.L(),
                maximize=True,
            )
        )
    pynite_delta_x, pynite_delta = max(displacement_candidates, key=lambda item: item[1])
    fg_delta = fg_result.summary.displacement

    # PyNite's local Mz sign is opposite to FrameGenius's sagging-positive
    # convention for this member orientation.  Convert only the comparison
    # value; retain the raw row and values in the JSON output.
    pynite_span_fg = -pynite_span_signed
    rows = [
        ("Rx1 [kN]", fg_nodes[1].rx, float(pynite_nodes["1"].RxnFX[CASE])),
        ("Ry1 [kN]", fg_nodes[1].ry, float(pynite_nodes["1"].RxnFY[CASE])),
        ("M1 [kN·m]", fg_nodes[1].rm, float(pynite_nodes["1"].RxnMZ[CASE])),
        ("Rx4 [kN]", fg_nodes[4].rx, float(pynite_nodes["4"].RxnFX[CASE])),
        ("Ry4 [kN]", fg_nodes[4].ry, float(pynite_nodes["4"].RxnFY[CASE])),
        ("M4 [kN·m]", fg_nodes[4].rm, float(pynite_nodes["4"].RxnMZ[CASE])),
        ("δmax [mm]", fg_delta.value * 1000.0, pynite_delta * 1000.0),
        ("Mspan (FG sign) [kN·m]", fg_span.moment, pynite_span_fg),
        ("Mspan raw sign [kN·m]", fg_span.moment, pynite_span_signed),
        ("x(Mspan) [m]", float(fg_span.x), pynite_span_x),
    ]
    pynite_version = version("PyNiteFEA")
    if pynite_version != "3.4.0":
        raise RuntimeError(f"PyNiteFEA 3.4.0 is required; found {pynite_version}")

    print(f"PyNiteFEA {pynite_version} · FrameGenius · units: kN, m")
    print("Reference (rounded): Rx1=1.64, Ry1=52.02, M1=14.23, Rx4=-31.64, Ry4=67.98, M4=57.90")
    print("Reference (rounded): δmax=1.39 mm, Mspan=46.86 kN·m at x=2.601 m")
    print("Diff = FrameGenius − PyNite. PyNite Mspan is converted to the FrameGenius sign; raw values remain in JSON.")
    print("| Quantity | FrameGenius | PyNite | Diff |")
    print("|---|---:|---:|---:|")
    display_rows = [row for row in rows if row[0] != "Mspan raw sign [kN·m]"]
    for label, fg_value, pynite_value in display_rows:
        difference = fg_value - pynite_value
        difference_text = (
            "0"
            if difference == 0
            else (f"{difference:+.6f}" if abs(difference) >= 1e-6 else f"{difference:+.2e}")
        )
        print(f"| {label} | {fg_value:.6f} | {pynite_value:.6f} | {difference_text} |")
    print(f"δmax location: FrameGenius x={float(fg_delta.x):.6f} m; PyNite x={pynite_delta_x:.6f} m")
    print(f"Raw signed Mspan: FrameGenius={fg_span.moment:.9f}; PyNite={pynite_span_signed:.9f} kN·m")

    if args.json:
        payload = {
            "pynite_version": pynite_version,
            "units": {"force": "kN", "length": "m"},
            "rows": [
                {"quantity": label, "framegenius": fg_value, "pynite": pynite_value, "diff_fg_minus_pynite": fg_value - pynite_value}
                for label, fg_value, pynite_value in rows
            ],
            "raw_signed_mspan": {"framegenius": fg_span.moment, "pynite": pynite_span_signed},
            "delta_location": {"framegenius_x": fg_delta.x, "pynite_x": pynite_delta_x},
        }
        args.json.parent.mkdir(parents=True, exist_ok=True)
        args.json.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
