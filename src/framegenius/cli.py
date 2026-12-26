"""Command-line interface: ``framegenius analyze model.json``."""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

from . import __version__
from .io import load_model, model_from_dict, model_to_dict, validate_model
from .model import ModelError
from .report import markdown_report, summary_lines
from .solver import AnalysisError, AnalysisResult, analyze

EXAMPLES_DIR = Path(__file__).resolve().parent.parent.parent / "examples"


def _result_to_dict(result: AnalysisResult) -> dict[str, object]:
    return {
        "name": result.model.name,
        "nodes": [nr.__dict__ for nr in result.nodes],
        "members": [
            {
                "element": mr.element,
                "kind": mr.kind,
                "length": mr.length,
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
        },
        "max_displacement": result.max_displacement,
        "max_rotation": result.max_rotation,
        "max_moment": result.max_moment,
        "max_shear": result.max_shear,
        "max_axial": result.max_axial,
    }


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
        f"{len(model.elements)} elements, {len(model.supports)} supports"
    )
    return 0


def _cmd_analyze(args: argparse.Namespace) -> int:
    try:
        model = load_model(args.model)
    except (OSError, json.JSONDecodeError, ModelError) as exc:
        print(f"invalid model: {exc}", file=sys.stderr)
        return 1
    try:
        result = analyze(model, stations=args.stations)
    except AnalysisError as exc:
        print(f"analysis failed: {exc}", file=sys.stderr)
        return 2
    if args.format == "json":
        print(json.dumps(_result_to_dict(result), indent=2, ensure_ascii=False))
    elif args.format == "md":
        print(markdown_report(result))
    else:
        print("\n".join(summary_lines(result)))
    return 0 if result.equilibrium.ok else 3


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
