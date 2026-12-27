"""Command-line interface: ``framegenius analyze|csv|dxf|trace|validate|examples|export``."""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

from . import __version__
from .export import model_dxf, results_csv
from .io import load_model, model_to_dict
from .model import ModelError
from .report import (
    full_summary_lines,
    full_to_dict,
    markdown_full_report,
    trace_to_dict,
)
from .solver import AnalysisError, Trace, analyze_full, calculation_trace

EXAMPLES_DIR = Path(__file__).resolve().parent.parent.parent / "examples"


def _print_examples() -> int:
    if not EXAMPLES_DIR.is_dir():
        print("No examples directory found next to the installation.", file=sys.stderr)
        return 1
    for path in sorted(EXAMPLES_DIR.glob("*.json")):
        try:
            data = json.loads(path.read_text(encoding="utf-8"))
            title = data.get("name", path.stem)
            desc = data.get("description", "")
        except (OSError, json.JSONDecodeError):
            title, desc = path.stem, ""
        print(f"- {path.stem}: {title}")
        if desc:
            print(f"    {desc}")
    return 0


def _cmd_validate(args: argparse.Namespace) -> int:
    try:
        model = load_model(args.model)
    except (OSError, json.JSONDecodeError, ModelError) as exc:
        print(f"invalid model: {exc}", file=sys.stderr)
        return 1
    print(
        f"OK — {model.name or 'Untitled'}: {len(model.nodes)} nodes, "
        f"{len(model.elements)} elements, {len(model.supports)} supports, "
        f"{len(model.point_loads)} point loads, {len(model.combinations)} combinations"
    )
    return 0


def _cmd_analyze(args: argparse.Namespace) -> int:
    try:
        model = load_model(args.model)
    except (OSError, json.JSONDecodeError, ModelError) as exc:
        print(f"invalid model: {exc}", file=sys.stderr)
        return 1
    try:
        full = analyze_full(model, stations=args.stations)
    except AnalysisError as exc:
        print(f"analysis failed: {exc}", file=sys.stderr)
        return 2
    if args.format == "json":
        print(json.dumps(full_to_dict(full), indent=2, ensure_ascii=False))
    elif args.format == "md":
        print(markdown_full_report(full))
    else:
        print("\n".join(full_summary_lines(full)))
    all_ok = all(cr.result.equilibrium.ok for cr in full.results)
    return 0 if all_ok else 3


def _cmd_csv(args: argparse.Namespace) -> int:
    try:
        model = load_model(args.model)
    except (OSError, json.JSONDecodeError, ModelError) as exc:
        print(f"invalid model: {exc}", file=sys.stderr)
        return 1
    try:
        full = analyze_full(model, stations=args.stations)
    except AnalysisError as exc:
        print(f"analysis failed: {exc}", file=sys.stderr)
        return 2
    out_dir = Path(args.out)
    out_dir.mkdir(parents=True, exist_ok=True)
    files = results_csv(full)
    for name, text in files.items():
        (out_dir / name).write_text(text, encoding="utf-8")
    print(f"wrote {len(files)} CSV files to {out_dir}: {', '.join(sorted(files))}")
    return 0


def _cmd_dxf(args: argparse.Namespace) -> int:
    try:
        model = load_model(args.model)
    except (OSError, json.JSONDecodeError, ModelError) as exc:
        print(f"invalid model: {exc}", file=sys.stderr)
        return 1
    try:
        full = analyze_full(model, stations=args.stations)
    except AnalysisError as exc:
        print(f"analysis failed: {exc}", file=sys.stderr)
        return 2
    source = args.source
    result = None
    envelope = None
    if args.envelope:
        envelope = full.envelope
        source = None
    else:
        chosen = None
        if source is None:
            chosen = full.primary
        else:
            for cr in full.results:
                if cr.name == source:
                    chosen = cr.result
                    break
        if chosen is None:
            print(f"unknown source '{source}'", file=sys.stderr)
            return 1
        result = chosen
    diagrams = tuple(d.strip().lower() for d in args.diagrams.split(",") if d.strip())
    dxf = model_dxf(
        model,
        result=result,
        envelope=envelope,
        diagrams=diagrams,
        include_deformed=not args.no_deformed,
        include_loads=not args.no_loads,
        source=source,
        envelope_mode=args.envelope,
    )
    if args.out:
        Path(args.out).write_text(dxf, encoding="utf-8")
        print(f"wrote DXF to {args.out}")
    else:
        sys.stdout.write(dxf)
    return 0


def _trace_lines(trace: Trace) -> list[str]:
    lines: list[str] = []
    lines.append(f"FrameGenius calculation trace — {trace.source} ({trace.kind})")
    lines.append(f"  DOFs: {trace.ndof} total, {len(trace.active_dofs)} active, {len(trace.restrained_dofs)} restrained, {len(trace.inactive_dofs)} inactive")
    lines.append(
        f"  K: {trace.K_stats.size}x{trace.K_stats.size}, nonzeros={trace.K_stats.nonzeros}, "
        f"max|K|={trace.K_stats.max_abs:.4e}, diag=[{trace.K_stats.min_diag:.4e}, {trace.K_stats.max_diag:.4e}]"
    )
    lines.append(
        f"  K_reduced: {trace.K_reduced_stats.size}x{trace.K_reduced_stats.size}, "
        f"nonzeros={trace.K_reduced_stats.nonzeros}, max|K|={trace.K_reduced_stats.max_abs:.4e}"
    )
    if trace.truncated:
        lines.append("  (large model: matrices summarised)")
    else:
        if trace.F is not None:
            lines.append("  F [kN, kN·m]: " + " ".join(f"{v:.4g}" for v in trace.F))
        if trace.d_reduced is not None:
            lines.append("  d_reduced: " + " ".join(f"{v:.6g}" for v in trace.d_reduced))
        if trace.d_full is not None:
            lines.append("  d_full [m, rad]: " + " ".join(f"{v:.6g}" for v in trace.d_full))
        if trace.reactions is not None:
            lines.append("  reactions [kN, kN·m]: " + " ".join(f"{v:.4g}" for v in trace.reactions))
    lines.append(f"  member end forces (local N_i, V_i, M_i, N_j, V_j, M_j) — {trace.member_count} members")
    for m in trace.members:
        lines.append(
            f"    el {m.element}: N_i={m.axial_i:.4g} V_i={m.shear_i:.4g} M_i={m.moment_i:.4g} "
            f"N_j={m.axial_j:.4g} V_j={m.shear_j:.4g} M_j={m.moment_j:.4g}"
        )
    eq = trace.equilibrium
    lines.append(
        f"  equilibrium: {'OK' if eq.ok else 'NOT BALANCED'} "
        f"(ΣFx={eq.sum_fx:.2e}, ΣFy={eq.sum_fy:.2e}, ΣM={eq.sum_mz:.2e})"
    )
    for note in trace.notes:
        lines.append(f"  note: {note}")
    return lines


def _cmd_trace(args: argparse.Namespace) -> int:
    try:
        model = load_model(args.model)
    except (OSError, json.JSONDecodeError, ModelError) as exc:
        print(f"invalid model: {exc}", file=sys.stderr)
        return 1
    try:
        trace = calculation_trace(model, source=args.source, stations=args.stations)
    except AnalysisError as exc:
        print(f"analysis failed: {exc}", file=sys.stderr)
        return 2
    if args.format == "json":
        print(json.dumps(trace_to_dict(trace), indent=2, ensure_ascii=False))
    else:
        print("\n".join(_trace_lines(trace)))
    return 0


def _cmd_export(args: argparse.Namespace) -> int:
    """Normalise a model file (pretty JSON) in place or to stdout."""
    try:
        model = load_model(args.model)
    except (OSError, json.JSONDecodeError, ModelError) as exc:
        print(f"invalid model: {exc}", file=sys.stderr)
        return 1
    text = json.dumps(model_to_dict(model), indent=2, ensure_ascii=False) + "\n"
    if args.output:
        Path(args.output).write_text(text, encoding="utf-8")
    else:
        sys.stdout.write(text)
    return 0


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="framegenius",
        description="2D frame and truss analysis — direct stiffness method (kN, m, kN·m).",
    )
    parser.add_argument("--version", action="version", version=f"framegenius {__version__}")
    sub = parser.add_subparsers(dest="command", required=True)

    p_an = sub.add_parser("analyze", help="solve a model JSON file and print results")
    p_an.add_argument("model", help="path to the model JSON file")
    p_an.add_argument("--format", choices=("text", "json", "md"), default="text")
    p_an.add_argument("--stations", type=int, default=33, help="number of diagram stations per member")
    p_an.set_defaults(func=_cmd_analyze)

    p_csv = sub.add_parser("csv", help="export members, stations, reactions, displacements and envelope CSV files")
    p_csv.add_argument("model")
    p_csv.add_argument("--out", required=True, help="output directory")
    p_csv.add_argument("--stations", type=int, default=33)
    p_csv.set_defaults(func=_cmd_csv)

    p_dxf = sub.add_parser("dxf", help="export an ASCII DXF drawing of the model and diagrams")
    p_dxf.add_argument("model")
    p_dxf.add_argument("--out", help="output DXF path (default: stdout)")
    p_dxf.add_argument("--source", help="load case or combination name (default: primary case)")
    p_dxf.add_argument("--diagrams", default="moment", help="comma-separated list: moment,shear,axial")
    p_dxf.add_argument("--envelope", action="store_true", help="draw the envelope instead of a single result")
    p_dxf.add_argument("--no-deformed", action="store_true")
    p_dxf.add_argument("--no-loads", action="store_true")
    p_dxf.add_argument("--stations", type=int, default=33)
    p_dxf.set_defaults(func=_cmd_dxf)

    p_tr = sub.add_parser("trace", help="print the calculation trace for a load case or combination")
    p_tr.add_argument("model")
    p_tr.add_argument("--source", help="load case or combination name (default: primary case)")
    p_tr.add_argument("--format", choices=("text", "json"), default="text")
    p_tr.add_argument("--stations", type=int, default=33)
    p_tr.set_defaults(func=_cmd_trace)

    p_val = sub.add_parser("validate", help="check a model JSON file for errors")
    p_val.add_argument("model")
    p_val.set_defaults(func=_cmd_validate)

    p_ex = sub.add_parser("examples", help="list the bundled example models")
    p_ex.set_defaults(func=lambda args: _print_examples())

    p_export = sub.add_parser("export", help="normalise a model file")
    p_export.add_argument("model")
    p_export.add_argument("-o", "--output")
    p_export.set_defaults(func=_cmd_export)

    return parser


def main(argv: list[str] | None = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)
    func = args.func
    result: int = func(args)
    return result


if __name__ == "__main__":  # pragma: no cover
    raise SystemExit(main())
