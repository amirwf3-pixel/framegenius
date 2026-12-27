"""Human-readable summaries and JSON serialization of analysis results."""

from __future__ import annotations

from typing import Any

from .model import effective_load_cases
from .solver import (
    AnalysisResult,
    Envelope,
    Extreme,
    FullAnalysis,
    Range,
    Summary,
    Trace,
    TraceMember,
)


def _fmt(value: float, digits: int = 3) -> str:
    if abs(value) < 1e-12:
        value = 0.0
    return f"{value:.{digits}f}"


def _location(e: Extreme) -> str:
    parts: list[str] = []
    if e.element is not None:
        parts.append(f"el {e.element}")
        if e.x is not None:
            parts.append(f"x={e.x:.3f} m")
    if e.node is not None:
        parts.append(f"node {e.node}")
    if e.case:
        parts.append(f"[{e.case}]")
    return " ".join(parts)


def _extreme_line(label: str, e: Extreme, unit: str, scale: float = 1.0, digits: int = 3) -> str:
    return f"  {label:<22} {_fmt(e.value * scale, digits):>12} {unit:<7} {_location(e)}"


def summary_lines(result: AnalysisResult) -> list[str]:
    lines: list[str] = []
    m = result.model
    eq = result.equilibrium
    name = m.name or "Untitled model"
    lines.append(f"FrameGenius — {name}")
    lines.append(f"  load case: {result.load_case} ({result.kind})")
    lines.append(f"  nodes: {len(m.nodes)}   elements: {len(m.elements)}")
    lines.append(
        f"  max |u| = {_fmt(result.max_displacement * 1000.0)} mm"
        f"   max |θ| = {result.max_rotation:.3e} rad"
    )
    lines.append(
        f"  max |M| = {_fmt(result.max_moment)} kN·m"
        f"   max |V| = {_fmt(result.max_shear)} kN"
        f"   max |N| = {_fmt(result.max_axial)} kN"
    )
    status = "OK" if eq.ok else "NOT BALANCED"
    lines.append(
        f"  equilibrium: {status} (residual ΣFx={eq.sum_fx:.2e}, ΣFy={eq.sum_fy:.2e}, ΣM={eq.sum_mz:.2e})"
    )

    s = result.summary
    lines.append("")
    lines.append("Extrema (max / min with location)")
    lines.append(_extreme_line("M max", s.moment.max, "kN·m"))
    lines.append(_extreme_line("M min", s.moment.min, "kN·m"))
    lines.append(_extreme_line("V max", s.shear.max, "kN"))
    lines.append(_extreme_line("V min", s.shear.min, "kN"))
    lines.append(_extreme_line("N max", s.axial.max, "kN"))
    lines.append(_extreme_line("N min", s.axial.min, "kN"))
    lines.append(_extreme_line("|u| max", s.displacement, "mm", 1000.0))
    lines.append(_extreme_line("ux max", s.ux.max, "mm", 1000.0))
    lines.append(_extreme_line("ux min", s.ux.min, "mm", 1000.0))
    lines.append(_extreme_line("uy max", s.uy.max, "mm", 1000.0))
    lines.append(_extreme_line("uy min", s.uy.min, "mm", 1000.0))
    lines.append(_extreme_line("θ max", s.rz.max, "mrad", 1000.0))
    lines.append(_extreme_line("θ min", s.rz.min, "mrad", 1000.0))
    lines.append(_extreme_line("Rx max", s.rx.max, "kN"))
    lines.append(_extreme_line("Rx min", s.rx.min, "kN"))
    lines.append(_extreme_line("Ry max", s.ry.max, "kN"))
    lines.append(_extreme_line("Ry min", s.ry.min, "kN"))
    lines.append(_extreme_line("Mz max", s.rm.max, "kN·m"))
    lines.append(_extreme_line("Mz min", s.rm.min, "kN·m"))

    lines.append("")
    lines.append("Reactions")
    lines.append(f"  {'node':>4} {'Rx [kN]':>12} {'Ry [kN]':>12} {'Mz [kN·m]':>12}")
    for nr in result.nodes:
        if nr.restrained[0] or nr.restrained[1] or nr.restrained[2]:
            lines.append(f"  {nr.node:>4} {_fmt(nr.rx):>12} {_fmt(nr.ry):>12} {_fmt(nr.rm):>12}")

    lines.append("")
    lines.append("Nodal displacements")
    lines.append(f"  {'node':>4} {'ux [mm]':>12} {'uy [mm]':>12} {'θ [mrad]':>12}")
    for nr in result.nodes:
        lines.append(
            f"  {nr.node:>4} {_fmt(nr.ux * 1000.0):>12} {_fmt(nr.uy * 1000.0):>12} {_fmt(nr.rz * 1000.0):>12}"
        )

    lines.append("")
    lines.append("Member end forces (local: axial tension +, moment sagging +)")
    lines.append(
        f"  {'el':>4} {'L [m]':>7} {'N_i':>10} {'V_i':>10} {'M_i':>10} {'N_j':>10} {'V_j':>10} {'M_j':>10}"
    )
    for mr in result.members:
        lines.append(
            f"  {mr.element:>4} {_fmt(mr.length, 2):>7} {_fmt(mr.axial_i):>10} {_fmt(mr.shear_i):>10} "
            f"{_fmt(mr.moment_i):>10} {_fmt(mr.axial_j):>10} {_fmt(mr.shear_j):>10} {_fmt(mr.moment_j):>10}"
        )
    return lines


def full_summary_lines(full: FullAnalysis) -> list[str]:
    lines = summary_lines(full.primary)
    if len(full.cases) > 1 or full.combinations:
        lines.append("")
        lines.append("Load cases")
        for cr in full.cases:
            r = cr.result
            status = "OK" if r.equilibrium.ok else "NOT BALANCED"
            lines.append(
                f"  {cr.name:<18} max|M|={_fmt(r.max_moment)} kN·m  max|V|={_fmt(r.max_shear)} kN  "
                f"max|N|={_fmt(r.max_axial)} kN  max|u|={_fmt(r.max_displacement * 1000.0)} mm  [{status}]"
            )
        if full.combinations:
            lines.append("")
            lines.append("Combinations")
            for cr in full.combinations:
                r = cr.result
                status = "OK" if r.equilibrium.ok else "NOT BALANCED"
                lines.append(
                    f"  {cr.name:<18} max|M|={_fmt(r.max_moment)} kN·m  max|V|={_fmt(r.max_shear)} kN  "
                    f"max|N|={_fmt(r.max_axial)} kN  max|u|={_fmt(r.max_displacement * 1000.0)} mm  [{status}]"
                )
        env = full.envelope
        lines.append("")
        lines.append(f"Envelope over: {', '.join(env.sources)}")
        lines.append(_extreme_line("M max", env.summary.moment.max, "kN·m"))
        lines.append(_extreme_line("M min", env.summary.moment.min, "kN·m"))
        lines.append(_extreme_line("V max", env.summary.shear.max, "kN"))
        lines.append(_extreme_line("V min", env.summary.shear.min, "kN"))
        lines.append(_extreme_line("N max", env.summary.axial.max, "kN"))
        lines.append(_extreme_line("N min", env.summary.axial.min, "kN"))
        lines.append(_extreme_line("|u| max", env.summary.displacement, "mm", 1000.0))
    return lines


def markdown_report(result: AnalysisResult) -> str:
    m = result.model
    eq = result.equilibrium
    out: list[str] = []
    out.append(f"# FrameGenius report — {m.name or 'Untitled model'}")
    if m.description:
        out.append("")
        out.append(m.description)
    out.append("")
    out.append("## Summary")
    out.append("")
    out.append("| Quantity | Value |")
    out.append("|---|---|")
    out.append(f"| Load case | {result.load_case} ({result.kind}) |")
    out.append(f"| Maximum nodal displacement | {_fmt(result.max_displacement * 1000.0)} mm |")
    out.append(f"| Maximum nodal rotation | {result.max_rotation:.4e} rad |")
    out.append(f"| Maximum bending moment | {_fmt(result.max_moment)} kN·m |")
    out.append(f"| Maximum shear force | {_fmt(result.max_shear)} kN |")
    out.append(f"| Maximum axial force | {_fmt(result.max_axial)} kN |")
    out.append(
        f"| Global equilibrium | {'✓ ΣF = 0, ΣM = 0' if eq.ok else '✗ residual'} "
        f"(ΣFx={eq.sum_fx:.2e} kN, ΣFy={eq.sum_fy:.2e} kN, ΣM={eq.sum_mz:.2e} kN·m) |"
    )
    out.append("")
    out.append("## Summary extrema")
    out.append("")
    out.append("| Quantity | Value | Unit | Location |")
    out.append("|---|---:|---|---|")
    s = result.summary
    rows: list[tuple[str, Extreme, str, float]] = [
        ("M max", s.moment.max, "kN·m", 1.0),
        ("M min", s.moment.min, "kN·m", 1.0),
        ("V max", s.shear.max, "kN", 1.0),
        ("V min", s.shear.min, "kN", 1.0),
        ("N max", s.axial.max, "kN", 1.0),
        ("N min", s.axial.min, "kN", 1.0),
        ("|u| max", s.displacement, "mm", 1000.0),
        ("ux max", s.ux.max, "mm", 1000.0),
        ("ux min", s.ux.min, "mm", 1000.0),
        ("uy max", s.uy.max, "mm", 1000.0),
        ("uy min", s.uy.min, "mm", 1000.0),
        ("θ max", s.rz.max, "mrad", 1000.0),
        ("θ min", s.rz.min, "mrad", 1000.0),
        ("Rx max", s.rx.max, "kN", 1.0),
        ("Rx min", s.rx.min, "kN", 1.0),
        ("Ry max", s.ry.max, "kN", 1.0),
        ("Ry min", s.ry.min, "kN", 1.0),
        ("Mz max", s.rm.max, "kN·m", 1.0),
        ("Mz min", s.rm.min, "kN·m", 1.0),
    ]
    for label, e, unit, scale in rows:
        out.append(f"| {label} | {_fmt(e.value * scale)} | {unit} | {_location(e)} |")
    out.append("")
    out.append("## Reactions")
    out.append("")
    out.append("| Node | Rx [kN] | Ry [kN] | Mz [kN·m] |")
    out.append("|---:|---:|---:|---:|")
    for nr in result.nodes:
        if nr.restrained[0] or nr.restrained[1] or nr.restrained[2]:
            out.append(f"| {nr.node} | {_fmt(nr.rx)} | {_fmt(nr.ry)} | {_fmt(nr.rm)} |")
    out.append("")
    out.append("## Nodal displacements")
    out.append("")
    out.append("| Node | ux [mm] | uy [mm] | θ [mrad] |")
    out.append("|---:|---:|---:|---:|")
    for nr in result.nodes:
        out.append(
            f"| {nr.node} | {_fmt(nr.ux * 1000.0)} | {_fmt(nr.uy * 1000.0)} | {_fmt(nr.rz * 1000.0)} |"
        )
    out.append("")
    out.append("## Member end forces")
    out.append("")
    out.append("| Element | Length [m] | N_i [kN] | V_i [kN] | M_i [kN·m] | N_j [kN] | V_j [kN] | M_j [kN·m] |")
    out.append("|---:|---:|---:|---:|---:|---:|---:|---:|")
    for mr in result.members:
        out.append(
            f"| {mr.element} | {_fmt(mr.length, 2)} | {_fmt(mr.axial_i)} | {_fmt(mr.shear_i)} | "
            f"{_fmt(mr.moment_i)} | {_fmt(mr.axial_j)} | {_fmt(mr.shear_j)} | {_fmt(mr.moment_j)} |"
        )
    out.append("")
    out.append("_Sign conventions: axial tension positive; bending moment sagging positive._")
    out.append("")
    return "\n".join(out)


def markdown_full_report(full: FullAnalysis) -> str:
    m = full.model
    out: list[str] = []
    out.append(f"# FrameGenius report — {m.name or 'Untitled model'}")
    if m.description:
        out.append("")
        out.append(m.description)
    out.append("")
    out.append("## Summary")
    out.append("")
    out.append("| Quantity | Value |")
    out.append("|---|---|")
    primary = full.primary
    eq = primary.equilibrium
    out.append(f"| Primary load case | {primary.load_case} |")
    out.append(f"| Maximum nodal displacement | {_fmt(primary.max_displacement * 1000.0)} mm |")
    out.append(f"| Maximum nodal rotation | {primary.max_rotation:.4e} rad |")
    out.append(f"| Maximum bending moment | {_fmt(primary.max_moment)} kN·m |")
    out.append(f"| Maximum shear force | {_fmt(primary.max_shear)} kN |")
    out.append(f"| Maximum axial force | {_fmt(primary.max_axial)} kN |")
    out.append(
        f"| Global equilibrium | {'✓ ΣF = 0, ΣM = 0' if eq.ok else '✗ residual'} "
        f"(ΣFx={eq.sum_fx:.2e} kN, ΣFy={eq.sum_fy:.2e} kN, ΣM={eq.sum_mz:.2e} kN·m) |"
    )
    out.append("")
    out.append("## Load cases and combinations")
    out.append("")
    out.append("| Source | Kind | Factors | max |M| [kN·m] | max |V| [kN] | max |N| [kN] | max |u| [mm] | Equilibrium |")
    out.append("|---|---|---|---:|---:|---:|---:|---|")
    for cr in full.results:
        r = cr.result
        factors = " ".join(f"{factor:g}·{case}" for case, factor in cr.factors)
        out.append(
            f"| {cr.name} | {cr.kind} | {factors} | {_fmt(r.max_moment)} | {_fmt(r.max_shear)} | "
            f"{_fmt(r.max_axial)} | {_fmt(r.max_displacement * 1000.0)} | {'OK' if r.equilibrium.ok else 'NOT BALANCED'} |"
        )
    env = full.envelope
    out.append("")
    out.append(f"## Envelope ({', '.join(env.sources)})")
    out.append("")
    out.append("| Quantity | Value | Unit | Location |")
    out.append("|---|---:|---|---|")
    es = env.summary
    env_rows: list[tuple[str, Extreme, str, float]] = [
        ("M max", es.moment.max, "kN·m", 1.0),
        ("M min", es.moment.min, "kN·m", 1.0),
        ("V max", es.shear.max, "kN", 1.0),
        ("V min", es.shear.min, "kN", 1.0),
        ("N max", es.axial.max, "kN", 1.0),
        ("N min", es.axial.min, "kN", 1.0),
        ("|u| max", es.displacement, "mm", 1000.0),
    ]
    for label, e, unit, scale in env_rows:
        out.append(f"| {label} | {_fmt(e.value * scale)} | {unit} | {_location(e)} |")
    out.append("")
    out.append("### Envelope by member")
    out.append("")
    out.append(
        "| Element | L [m] | M max [kN·m] | x [m] | Source | M min [kN·m] | x [m] | Source | "
        "V max [kN] | V min [kN] | N max [kN] | N min [kN] |"
    )
    out.append("|---:|---:|---:|---:|---|---:|---:|---|---:|---:|---:|---:|")
    for em in env.members:
        out.append(
            f"| {em.element} | {_fmt(em.length, 2)} | {_fmt(em.moment_max.value)} | "
            f"{_fmt(em.moment_max.x or 0.0, 2)} | {em.moment_max.case} | {_fmt(em.moment_min.value)} | "
            f"{_fmt(em.moment_min.x or 0.0, 2)} | {em.moment_min.case} | {_fmt(em.shear_max.value)} | "
            f"{_fmt(em.shear_min.value)} | {_fmt(em.axial_max.value)} | {_fmt(em.axial_min.value)} |"
        )
    out.append("")
    out.append("## Summary extrema (primary case)")
    out.append("")
    out.append("| Quantity | Value | Unit | Location |")
    out.append("|---|---:|---|---|")
    s = primary.summary
    rows: list[tuple[str, Extreme, str, float]] = [
        ("M max", s.moment.max, "kN·m", 1.0),
        ("M min", s.moment.min, "kN·m", 1.0),
        ("V max", s.shear.max, "kN", 1.0),
        ("V min", s.shear.min, "kN", 1.0),
        ("N max", s.axial.max, "kN", 1.0),
        ("N min", s.axial.min, "kN", 1.0),
        ("|u| max", s.displacement, "mm", 1000.0),
        ("ux max", s.ux.max, "mm", 1000.0),
        ("ux min", s.ux.min, "mm", 1000.0),
        ("uy max", s.uy.max, "mm", 1000.0),
        ("uy min", s.uy.min, "mm", 1000.0),
        ("θ max", s.rz.max, "mrad", 1000.0),
        ("θ min", s.rz.min, "mrad", 1000.0),
        ("Rx max", s.rx.max, "kN", 1.0),
        ("Rx min", s.rx.min, "kN", 1.0),
        ("Ry max", s.ry.max, "kN", 1.0),
        ("Ry min", s.ry.min, "kN", 1.0),
        ("Mz max", s.rm.max, "kN·m", 1.0),
        ("Mz min", s.rm.min, "kN·m", 1.0),
    ]
    for label, e, unit, scale in rows:
        out.append(f"| {label} | {_fmt(e.value * scale)} | {unit} | {_location(e)} |")
    out.append("")
    out.append("## Reactions")
    out.append("")
    out.append("| Node | Rx [kN] | Ry [kN] | Mz [kN·m] |")
    out.append("|---:|---:|---:|---:|")
    for nr in primary.nodes:
        if nr.restrained[0] or nr.restrained[1] or nr.restrained[2]:
            out.append(f"| {nr.node} | {_fmt(nr.rx)} | {_fmt(nr.ry)} | {_fmt(nr.rm)} |")
    out.append("")
    out.append("## Nodal displacements")
    out.append("")
    out.append("| Node | ux [mm] | uy [mm] | θ [mrad] |")
    out.append("|---:|---:|---:|---:|")
    for nr in primary.nodes:
        out.append(
            f"| {nr.node} | {_fmt(nr.ux * 1000.0)} | {_fmt(nr.uy * 1000.0)} | {_fmt(nr.rz * 1000.0)} |"
        )
    out.append("")
    out.append("## Member end forces")
    out.append("")
    out.append("| Element | Length [m] | N_i [kN] | V_i [kN] | M_i [kN·m] | N_j [kN] | V_j [kN] | M_j [kN·m] |")
    out.append("|---:|---:|---:|---:|---:|---:|---:|---:|")
    for mr in primary.members:
        out.append(
            f"| {mr.element} | {_fmt(mr.length, 2)} | {_fmt(mr.axial_i)} | {_fmt(mr.shear_i)} | "
            f"{_fmt(mr.moment_i)} | {_fmt(mr.axial_j)} | {_fmt(mr.shear_j)} | {_fmt(mr.moment_j)} |"
        )
    out.append("")
    out.append("_Sign conventions: axial tension positive; bending moment sagging positive._")
    out.append("")
    return "\n".join(out)


def extreme_to_dict(e: Extreme) -> dict[str, Any]:
    return {
        "value": e.value,
        "element": e.element,
        "x": e.x,
        "node": e.node,
        "case": e.case,
    }


def range_to_dict(r: Range) -> dict[str, Any]:
    return {"max": extreme_to_dict(r.max), "min": extreme_to_dict(r.min)}


def summary_to_dict(s: Summary) -> dict[str, Any]:
    return {
        "moment": range_to_dict(s.moment),
        "shear": range_to_dict(s.shear),
        "axial": range_to_dict(s.axial),
        "ux": range_to_dict(s.ux),
        "uy": range_to_dict(s.uy),
        "rz": range_to_dict(s.rz),
        "displacement": extreme_to_dict(s.displacement),
        "rx": range_to_dict(s.rx),
        "ry": range_to_dict(s.ry),
        "rm": range_to_dict(s.rm),
    }


def result_to_dict(result: AnalysisResult) -> dict[str, Any]:
    return {
        "load_case": result.load_case,
        "kind": result.kind,
        "factors": [[case, factor] for case, factor in result.factors],
        "nodes": [
            {
                "node": nr.node,
                "x": nr.x,
                "y": nr.y,
                "ux": nr.ux,
                "uy": nr.uy,
                "rz": nr.rz,
                "rx": nr.rx,
                "ry": nr.ry,
                "rm": nr.rm,
                "restrained": list(nr.restrained),
                "support_angle": nr.support_angle,
            }
            for nr in result.nodes
        ],
        "members": [
            {
                "element": mr.element,
                "kind": mr.kind,
                "length": mr.length,
                "angle": mr.angle,
                "axial_i": mr.axial_i,
                "shear_i": mr.shear_i,
                "moment_i": mr.moment_i,
                "axial_j": mr.axial_j,
                "shear_j": mr.shear_j,
                "moment_j": mr.moment_j,
                "local_displacements": list(mr.local_displacements),
                "node_forces": list(mr.node_forces),
                "stations": [
                    {"x": s.x, "axial": s.axial, "shear": s.shear, "moment": s.moment}
                    for s in mr.stations
                ],
            }
            for mr in result.members
        ],
        "equilibrium": {
            "sum_fx": result.equilibrium.sum_fx,
            "sum_fy": result.equilibrium.sum_fy,
            "sum_mz": result.equilibrium.sum_mz,
            "residual": result.equilibrium.residual,
            "ok": result.equilibrium.ok,
            "scale": result.equilibrium.scale,
        },
        "max_displacement": result.max_displacement,
        "max_rotation": result.max_rotation,
        "max_moment": result.max_moment,
        "max_shear": result.max_shear,
        "max_axial": result.max_axial,
        "inactive_dofs": list(result.inactive_dofs),
        "summary": summary_to_dict(result.summary),
    }


def envelope_to_dict(env: Envelope) -> dict[str, Any]:
    return {
        "sources": list(env.sources),
        "summary": summary_to_dict(env.summary),
        "members": [
            {
                "element": em.element,
                "length": em.length,
                "axial_min": extreme_to_dict(em.axial_min),
                "axial_max": extreme_to_dict(em.axial_max),
                "shear_min": extreme_to_dict(em.shear_min),
                "shear_max": extreme_to_dict(em.shear_max),
                "moment_min": extreme_to_dict(em.moment_min),
                "moment_max": extreme_to_dict(em.moment_max),
                "stations": [
                    {
                        "x": s.x,
                        "axial_min": s.axial_min,
                        "axial_max": s.axial_max,
                        "shear_min": s.shear_min,
                        "shear_max": s.shear_max,
                        "moment_min": s.moment_min,
                        "moment_max": s.moment_max,
                    }
                    for s in em.stations
                ],
            }
            for em in env.members
        ],
        "nodes": [
            {
                "node": en.node,
                "ux_min": extreme_to_dict(en.ux_min),
                "ux_max": extreme_to_dict(en.ux_max),
                "uy_min": extreme_to_dict(en.uy_min),
                "uy_max": extreme_to_dict(en.uy_max),
                "rz_min": extreme_to_dict(en.rz_min),
                "rz_max": extreme_to_dict(en.rz_max),
            }
            for en in env.nodes
        ],
        "reactions": [
            {
                "node": er.node,
                "rx_min": extreme_to_dict(er.rx_min),
                "rx_max": extreme_to_dict(er.rx_max),
                "ry_min": extreme_to_dict(er.ry_min),
                "ry_max": extreme_to_dict(er.ry_max),
                "rm_min": extreme_to_dict(er.rm_min),
                "rm_max": extreme_to_dict(er.rm_max),
            }
            for er in env.reactions
        ],
    }


def full_to_dict(full: FullAnalysis) -> dict[str, Any]:
    out: dict[str, Any] = {"name": full.model.name, "description": full.model.description}
    out.update(result_to_dict(full.primary))
    out["load_cases"] = [
        {"name": lc.name, "title": lc.title} for lc in effective_load_cases(full.model)
    ]
    out["cases"] = [
        {
            "name": cr.name,
            "kind": cr.kind,
            "factors": [[case, factor] for case, factor in cr.factors],
            "result": result_to_dict(cr.result),
        }
        for cr in full.cases
    ]
    out["combinations"] = [
        {
            "name": cr.name,
            "kind": cr.kind,
            "factors": [[case, factor] for case, factor in cr.factors],
            "result": result_to_dict(cr.result),
        }
        for cr in full.combinations
    ]
    out["envelope"] = envelope_to_dict(full.envelope)
    return out


def _trace_member_to_dict(m: TraceMember) -> dict[str, Any]:
    return {
        "element": m.element,
        "kind": m.kind,
        "length": m.length,
        "axial_i": m.axial_i,
        "shear_i": m.shear_i,
        "moment_i": m.moment_i,
        "axial_j": m.axial_j,
        "shear_j": m.shear_j,
        "moment_j": m.moment_j,
        "f_local": list(m.f_local),
        "f_global": list(m.f_global),
    }


def trace_to_dict(trace: Trace) -> dict[str, Any]:
    return {
        "source": trace.source,
        "kind": trace.kind,
        "factors": [[case, factor] for case, factor in trace.factors],
        "ndof": trace.ndof,
        "active_dofs": list(trace.active_dofs),
        "restrained_dofs": list(trace.restrained_dofs),
        "inactive_dofs": list(trace.inactive_dofs),
        "dof_labels": list(trace.dof_labels),
        "truncated": trace.truncated,
        "matrix_limit": trace.matrix_limit,
        "K": [list(row) for row in trace.K] if trace.K is not None else None,
        "F": list(trace.F) if trace.F is not None else None,
        "K_reduced": [list(row) for row in trace.K_reduced] if trace.K_reduced is not None else None,
        "F_reduced": list(trace.F_reduced) if trace.F_reduced is not None else None,
        "d_reduced": list(trace.d_reduced) if trace.d_reduced is not None else None,
        "d_full": list(trace.d_full) if trace.d_full is not None else None,
        "reactions": list(trace.reactions) if trace.reactions is not None else None,
        "prescribed": list(trace.prescribed) if trace.prescribed is not None else None,
        "K_stats": {
            "size": trace.K_stats.size,
            "nonzeros": trace.K_stats.nonzeros,
            "max_abs": trace.K_stats.max_abs,
            "min_diag": trace.K_stats.min_diag,
            "max_diag": trace.K_stats.max_diag,
        },
        "K_reduced_stats": {
            "size": trace.K_reduced_stats.size,
            "nonzeros": trace.K_reduced_stats.nonzeros,
            "max_abs": trace.K_reduced_stats.max_abs,
            "min_diag": trace.K_reduced_stats.min_diag,
            "max_diag": trace.K_reduced_stats.max_diag,
        },
        "member_count": trace.member_count,
        "members": [_trace_member_to_dict(m) for m in trace.members],
        "equilibrium": {
            "sum_fx": trace.equilibrium.sum_fx,
            "sum_fy": trace.equilibrium.sum_fy,
            "sum_mz": trace.equilibrium.sum_mz,
            "residual": trace.equilibrium.residual,
            "ok": trace.equilibrium.ok,
            "scale": trace.equilibrium.scale,
        },
        "notes": list(trace.notes),
    }
