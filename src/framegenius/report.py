"""Human-readable summaries of an analysis result (text and Markdown)."""

from __future__ import annotations

from .solver import AnalysisResult


def _fmt(value: float, digits: int = 3) -> str:
    if abs(value) < 1e-12:
        value = 0.0
    return f"{value:.{digits}f}"


def summary_lines(result: AnalysisResult) -> list[str]:
    lines: list[str] = []
    m = result.model
    eq = result.equilibrium
    name = m.name or "Untitled model"
    lines.append(f"FrameGenius — {name}")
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
    lines.append(f"  equilibrium: {status} (residual ΣFx={eq.sum_fx:.2e}, ΣFy={eq.sum_fy:.2e}, ΣM={eq.sum_mz:.2e})")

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
