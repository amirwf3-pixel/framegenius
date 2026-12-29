"""CSV and DXF exports for FrameGenius results and models."""

from __future__ import annotations

import csv
import io
import math
from typing import Any, Iterable, Sequence

from .element import particular_displacements, shape_functions
from .model import DistributedLoad, Model, PointLoad, effective_load_cases
from .solver import AnalysisResult, Envelope, FullAnalysis, MemberResult


def _num(value: float, digits: int = 6) -> str:
    if abs(value) < 1e-12:
        value = 0.0
    text = f"{value:.{digits}f}".rstrip("0").rstrip(".")
    return "0" if text in ("", "-0") else text


def _csv(header: Sequence[str], rows: Iterable[Sequence[Any]]) -> str:
    buf = io.StringIO()
    writer = csv.writer(buf, lineterminator="\n")
    writer.writerow(header)
    for row in rows:
        writer.writerow(row)
    return buf.getvalue()


def members_csv(full: FullAnalysis) -> str:
    header = [
        "source",
        "kind",
        "element",
        "member_type",
        "length_m",
        "axial_i_kN",
        "shear_i_kN",
        "moment_i_kNm",
        "axial_j_kN",
        "shear_j_kN",
        "moment_j_kNm",
        "max_moment_kNm",
        "min_moment_kNm",
        "max_shear_kN",
        "min_shear_kN",
        "max_axial_kN",
        "min_axial_kN",
    ]
    rows: list[list[Any]] = []
    for cr in full.results:
        for m in cr.result.members:
            moments = [s.moment for s in m.stations]
            shears = [s.shear for s in m.stations]
            axials = [s.axial for s in m.stations]
            rows.append(
                [
                    cr.name,
                    cr.kind,
                    m.element,
                    m.kind,
                    _num(m.length, 4),
                    _num(m.axial_i, 4),
                    _num(m.shear_i, 4),
                    _num(m.moment_i, 4),
                    _num(m.axial_j, 4),
                    _num(m.shear_j, 4),
                    _num(m.moment_j, 4),
                    _num(max(moments), 4),
                    _num(min(moments), 4),
                    _num(max(shears), 4),
                    _num(min(shears), 4),
                    _num(max(axials), 4),
                    _num(min(axials), 4),
                ]
            )
    return _csv(header, rows)


def stations_csv(full: FullAnalysis) -> str:
    header = ["source", "kind", "element", "x_m", "axial_kN", "shear_kN", "moment_kNm"]
    rows: list[list[Any]] = []
    for cr in full.results:
        for m in cr.result.members:
            for s in m.stations:
                rows.append(
                    [
                        cr.name,
                        cr.kind,
                        m.element,
                        _num(s.x, 5),
                        _num(s.axial, 4),
                        _num(s.shear, 4),
                        _num(s.moment, 4),
                    ]
                )
    return _csv(header, rows)


def reactions_csv(full: FullAnalysis) -> str:
    header = [
        "source",
        "kind",
        "node",
        "rx_kN",
        "ry_kN",
        "rm_kNm",
        "ux_mm",
        "uy_mm",
        "rz_mrad",
    ]
    rows: list[list[Any]] = []
    for cr in full.results:
        for n in cr.result.nodes:
            if n.restrained[0] or n.restrained[1] or n.restrained[2]:
                rows.append(
                    [
                        cr.name,
                        cr.kind,
                        n.node,
                        _num(n.rx, 4),
                        _num(n.ry, 4),
                        _num(n.rm, 4),
                        _num(n.ux * 1000.0, 5),
                        _num(n.uy * 1000.0, 5),
                        _num(n.rz * 1000.0, 5),
                    ]
                )
    return _csv(header, rows)


def displacements_csv(full: FullAnalysis) -> str:
    header = ["source", "kind", "node", "ux_mm", "uy_mm", "rz_mrad"]
    rows: list[list[Any]] = []
    for cr in full.results:
        for n in cr.result.nodes:
            rows.append(
                [
                    cr.name,
                    cr.kind,
                    n.node,
                    _num(n.ux * 1000.0, 5),
                    _num(n.uy * 1000.0, 5),
                    _num(n.rz * 1000.0, 5),
                ]
            )
    return _csv(header, rows)


def envelope_csv(full: FullAnalysis) -> str:
    header = [
        "element",
        "length_m",
        "moment_max_kNm",
        "moment_max_x_m",
        "moment_max_source",
        "moment_min_kNm",
        "moment_min_x_m",
        "moment_min_source",
        "shear_max_kN",
        "shear_max_x_m",
        "shear_max_source",
        "shear_min_kN",
        "shear_min_x_m",
        "shear_min_source",
        "axial_max_kN",
        "axial_max_x_m",
        "axial_max_source",
        "axial_min_kN",
        "axial_min_x_m",
        "axial_min_source",
    ]
    rows: list[list[Any]] = []
    for em in full.envelope.members:
        rows.append(
            [
                em.element,
                _num(em.length, 4),
                _num(em.moment_max.value, 4),
                _num(em.moment_max.x or 0.0, 4),
                em.moment_max.case,
                _num(em.moment_min.value, 4),
                _num(em.moment_min.x or 0.0, 4),
                em.moment_min.case,
                _num(em.shear_max.value, 4),
                _num(em.shear_max.x or 0.0, 4),
                em.shear_max.case,
                _num(em.shear_min.value, 4),
                _num(em.shear_min.x or 0.0, 4),
                em.shear_min.case,
                _num(em.axial_max.value, 4),
                _num(em.axial_max.x or 0.0, 4),
                em.axial_max.case,
                _num(em.axial_min.value, 4),
                _num(em.axial_min.x or 0.0, 4),
                em.axial_min.case,
            ]
        )
    return _csv(header, rows)


def results_csv(full: FullAnalysis) -> dict[str, str]:
    """Return ``filename -> CSV text`` for members, stations, reactions, displacements and envelope."""
    return {
        "members.csv": members_csv(full),
        "stations.csv": stations_csv(full),
        "reactions.csv": reactions_csv(full),
        "displacements.csv": displacements_csv(full),
        "envelope.csv": envelope_csv(full),
    }


# ─────────────────────────────── DXF ───────────────────────────────

DXF_LAYERS: dict[str, int] = {
    "MODEL": 7,
    "NODE": 3,
    "SUPPORT": 5,
    "LOAD": 1,
    "DIAGRAM_M": 6,
    "DIAGRAM_V": 30,
    "DIAGRAM_N": 4,
    "DEFORMED": 1,
    "ENVELOPE": 94,
    "TEXT": 7,
}


class _DxfBuilder:
    def __init__(self) -> None:
        self.parts: list[str] = []

    def _pair(self, code: int, value: Any) -> None:
        self.parts.append(f"{code}\n{value}\n")

    def line(self, layer: str, x1: float, y1: float, x2: float, y2: float) -> None:
        self._pair(0, "LINE")
        self._pair(8, layer)
        self._pair(10, f"{x1:.6f}")
        self._pair(20, f"{y1:.6f}")
        self._pair(30, "0.0")
        self._pair(11, f"{x2:.6f}")
        self._pair(21, f"{y2:.6f}")
        self._pair(31, "0.0")

    def polyline(self, layer: str, points: Sequence[tuple[float, float]], closed: bool = False) -> None:
        if len(points) < 2:
            return
        self._pair(0, "POLYLINE")
        self._pair(8, layer)
        self._pair(66, 1)
        self._pair(70, 1 if closed else 0)
        self._pair(10, "0.0")
        self._pair(20, "0.0")
        self._pair(30, "0.0")
        for x, y in points:
            self._pair(0, "VERTEX")
            self._pair(8, layer)
            self._pair(10, f"{x:.6f}")
            self._pair(20, f"{y:.6f}")
            self._pair(30, "0.0")
        self._pair(0, "SEQEND")
        self._pair(8, layer)

    def circle(self, layer: str, x: float, y: float, r: float) -> None:
        self._pair(0, "CIRCLE")
        self._pair(8, layer)
        self._pair(10, f"{x:.6f}")
        self._pair(20, f"{y:.6f}")
        self._pair(30, "0.0")
        self._pair(40, f"{r:.6f}")

    def text(self, layer: str, x: float, y: float, height: float, value: str, rotation: float = 0.0) -> None:
        clean = value.replace("\n", " ").replace("\r", " ")
        self._pair(0, "TEXT")
        self._pair(8, layer)
        self._pair(10, f"{x:.6f}")
        self._pair(20, f"{y:.6f}")
        self._pair(30, "0.0")
        self._pair(40, f"{height:.6f}")
        self._pair(1, clean)
        if rotation != 0.0:
            self._pair(50, f"{rotation:.3f}")

    def build(self, layers: dict[str, int]) -> str:
        out: list[str] = []
        out.append("0\nSECTION\n2\nHEADER\n9\n$ACADVER\n1\nAC1009\n9\n$INSUNITS\n70\n6\n0\nENDSEC\n")
        out.append("0\nSECTION\n2\nTABLES\n0\nTABLE\n2\nLAYER\n70\n")
        out.append(f"{len(layers)}\n")
        for name, color in layers.items():
            out.append(
                f"0\nLAYER\n2\n{name}\n70\n0\n62\n{color}\n6\nCONTINUOUS\n"
            )
        out.append("0\nENDTAB\n0\nENDSEC\n")
        out.append("0\nSECTION\n2\nENTITIES\n")
        out.extend(self.parts)
        out.append("0\nENDSEC\n0\nEOF\n")
        return "".join(out)


def _arrow(b: _DxfBuilder, layer: str, x1: float, y1: float, x2: float, y2: float, head: float) -> None:
    b.line(layer, x1, y1, x2, y2)
    dx = x2 - x1
    dy = y2 - y1
    length = math.hypot(dx, dy) or 1.0
    ux = dx / length
    uy = dy / length
    px = -uy
    py = ux
    bx = x2 - ux * head
    by = y2 - uy * head
    w = head * 0.4
    b.polyline(
        layer,
        [(x2, y2), (bx + px * w, by + py * w), (bx - px * w, by - py * w)],
        closed=True,
    )


def _source_factors(model: Model, source: str | None) -> dict[str, float]:
    if source is None:
        return {lc.name: 1.0 for lc in effective_load_cases(model)}
    for lc in effective_load_cases(model):
        if lc.name == source:
            return {lc.name: 1.0}
    for combo in model.combinations:
        if combo.name == source:
            return dict(combo.factors)
    return {}


def _dist_global_ends(
    dl: DistributedLoad, c: float, s: float
) -> tuple[tuple[float, float], tuple[float, float]]:
    wx1, wy1 = dl.wx, dl.wy
    wx2, wy2 = dl.end()
    if dl.axes == "local":
        return (
            (c * wx1 - s * wy1, s * wx1 + c * wy1),
            (c * wx2 - s * wy2, s * wx2 + c * wy2),
        )
    return (wx1, wy1), (wx2, wy2)


def _point_global(pl: PointLoad, c: float, s: float) -> tuple[float, float]:
    if pl.axes == "local":
        return c * pl.fx - s * pl.fy, s * pl.fx + c * pl.fy
    return pl.fx, pl.fy


def _support_glyph(
    b: _DxfBuilder,
    x: float,
    y: float,
    ux: bool,
    uy: bool,
    rz: bool,
    angle_deg: float,
    scale: float,
) -> None:
    rad = math.radians(angle_deg)
    px, py = math.cos(rad), math.sin(rad)
    dx, dy = math.sin(rad), -math.cos(rad)
    w = 0.035 * scale
    h = 0.045 * scale
    tick = 0.015 * scale

    def g(u: float, v: float) -> tuple[float, float]:
        return x + u * px + v * dx, y + u * py + v * dy

    def base_line(v: float, half: float) -> None:
        b.line("SUPPORT", *g(-half, v), *g(half, v))
        n = 5
        for i in range(n):
            u = -half + (2 * half) * i / (n - 1)
            b.line("SUPPORT", *g(u, v), *g(u - tick, v + tick))

    if ux and uy and rz:
        base_line(h, w * 1.4)
    elif ux and uy:
        b.polyline("SUPPORT", [g(0, 0), g(-w, h), g(w, h)], closed=True)
        base_line(h, w * 1.5)
    elif uy:
        b.polyline("SUPPORT", [g(0, 0), g(-w, h * 0.8), g(w, h * 0.8)], closed=True)
        r = 0.012 * scale
        b.circle("SUPPORT", *g(-w * 0.5, h * 0.8 + r), r)
        b.circle("SUPPORT", *g(w * 0.5, h * 0.8 + r), r)
        base_line(h * 0.8 + 2 * r, w * 1.5)
    elif ux:
        b.polyline("SUPPORT", [g(0, 0), g(-h, -w), g(-h, w)], closed=True)
        b.line("SUPPORT", *g(-h - 0.02 * scale, -w * 1.4), *g(-h - 0.02 * scale, w * 1.4))


def model_dxf(
    model: Model,
    result: AnalysisResult | None = None,
    envelope: Envelope | None = None,
    diagrams: Sequence[str] = ("moment",),
    include_deformed: bool = True,
    include_loads: bool = True,
    include_supports: bool = True,
    source: str | None = None,
    envelope_mode: bool = False,
) -> str:
    """Build an ASCII DXF (R12) drawing of the model, loads and diagrams."""
    b = _DxfBuilder()
    if not model.nodes:
        return b.build(DXF_LAYERS)
    xs = [n.x for n in model.nodes]
    ys = [n.y for n in model.nodes]
    min_x, max_x = min(xs), max(xs)
    min_y, max_y = min(ys), max(ys)
    span = max(max_x - min_x, max_y - min_y, 1.0)
    text_h = max(0.018 * span, 0.08)
    node_r = max(0.012 * span, 0.05)
    nodes_by_id = {n.id: n for n in model.nodes}
    elements_by_id = {e.id: e for e in model.elements}

    # members and nodes
    for el in model.elements:
        a = nodes_by_id.get(el.i)
        c = nodes_by_id.get(el.j)
        if a is None or c is None:
            continue
        b.line("MODEL", a.x, a.y, c.x, c.y)
        length = math.hypot(c.x - a.x, c.y - a.y) or 1.0
        nx = -(c.y - a.y) / length
        ny = (c.x - a.x) / length
        mx = 0.5 * (a.x + c.x) + nx * 0.02 * span
        my = 0.5 * (a.y + c.y) + ny * 0.02 * span
        b.text("TEXT", mx, my, text_h * 0.85, f"E{el.id}")
    for n in model.nodes:
        b.circle("NODE", n.x, n.y, node_r)
        b.text("TEXT", n.x + node_r * 1.4, n.y + node_r * 1.4, text_h, f"N{n.id}")

    # supports
    if include_supports:
        for sup in model.supports:
            node = nodes_by_id.get(sup.node)
            if node is None:
                continue
            _support_glyph(b, node.x, node.y, sup.ux, sup.uy, sup.rz, sup.angle, span)
            if sup.has_settlement:
                b.text(
                    "SUPPORT",
                    node.x + 0.03 * span,
                    node.y - 0.06 * span,
                    text_h * 0.8,
                    f"settle ux={sup.settle_ux * 1000:.1f} uy={sup.settle_uy * 1000:.1f} mm",
                )

    # loads
    if include_loads:
        factors = _source_factors(model, source)
        arrow_len = 0.075 * span
        head = max(0.012 * span, 0.05)
        for load in model.nodal_loads:
            alpha = factors.get(load.load_case, 0.0)
            if alpha == 0.0:
                continue
            node = nodes_by_id.get(load.node)
            if node is None:
                continue
            fx = alpha * load.fx
            fy = alpha * load.fy
            mz = alpha * load.mz
            if abs(fx) > 1e-9:
                sign = 1.0 if fx > 0 else -1.0
                _arrow(b, "LOAD", node.x - sign * arrow_len, node.y, node.x - sign * head * 0.5, node.y, head)
                b.text("LOAD", node.x - sign * (arrow_len + 0.01 * span), node.y + 0.01 * span, text_h, f"{abs(fx):.1f} kN")
            if abs(fy) > 1e-9:
                sign = 1.0 if fy > 0 else -1.0
                _arrow(b, "LOAD", node.x, node.y - sign * arrow_len, node.x, node.y - sign * head * 0.5, head)
                b.text("LOAD", node.x + 0.012 * span, node.y - sign * (arrow_len + 0.01 * span), text_h, f"{abs(fy):.1f} kN")
            if abs(mz) > 1e-9:
                r = 0.03 * span
                pts = [
                    (node.x + r * math.cos(t), node.y + r * math.sin(t))
                    for t in [i * math.pi / 8 for i in range(13)]
                ]
                b.polyline("LOAD", pts)
                b.text("LOAD", node.x + r * 1.2, node.y + r * 1.2, text_h, f"{abs(mz):.1f} kN.m")
        for dl in model.distributed_loads:
            alpha = factors.get(dl.load_case, 0.0)
            if alpha == 0.0:
                continue
            el_dl = elements_by_id.get(dl.element)
            if el_dl is None:
                continue
            a = nodes_by_id.get(el_dl.i)
            c = nodes_by_id.get(el_dl.j)
            if a is None or c is None:
                continue
            length = math.hypot(c.x - a.x, c.y - a.y) or 1.0
            ex = (c.x - a.x) / length
            ey = (c.y - a.y) / length
            a0 = 0.0 if dl.a is None else dl.a
            b0 = length if dl.b is None else dl.b
            if b0 <= a0:
                continue
            g1, g2 = _dist_global_ends(dl, ex, ey)
            g1 = (alpha * g1[0], alpha * g1[1])
            g2 = (alpha * g2[0], alpha * g2[1])
            mags = [math.hypot(*g1), math.hypot(*g2)]
            max_mag = max(mags)
            if max_mag < 1e-9:
                continue
            count = 5
            tails: list[tuple[float, float]] = []
            for i in range(count):
                t = a0 + (b0 - a0) * i / (count - 1)
                px = a.x + ex * t
                py = a.y + ey * t
                frac = i / (count - 1)
                gx = g1[0] + (g2[0] - g1[0]) * frac
                gy = g1[1] + (g2[1] - g1[1]) * frac
                mag = math.hypot(gx, gy)
                if mag < 1e-9:
                    tails.append((px, py))
                    continue
                alen = arrow_len * mag / max_mag
                tx = px - gx / mag * alen
                ty = py - gy / mag * alen
                tails.append((tx, ty))
                _arrow(b, "LOAD", tx, ty, px, py, head * 0.8)
            b.polyline("LOAD", tails)
            mid = tails[len(tails) // 2]
            label = f"{mags[0]:.1f} kN/m" if abs(mags[0] - mags[1]) < 1e-6 else f"{mags[0]:.1f}->{mags[1]:.1f} kN/m"
            b.text("LOAD", mid[0], mid[1] + 0.012 * span, text_h, label)
        for pl in model.point_loads:
            alpha = factors.get(pl.load_case, 0.0)
            if alpha == 0.0:
                continue
            el_pl = elements_by_id.get(pl.element)
            if el_pl is None:
                continue
            a = nodes_by_id.get(el_pl.i)
            c = nodes_by_id.get(el_pl.j)
            if a is None or c is None:
                continue
            length = math.hypot(c.x - a.x, c.y - a.y) or 1.0
            ex = (c.x - a.x) / length
            ey = (c.y - a.y) / length
            gx, gy = _point_global(pl, ex, ey)
            gx *= alpha
            gy *= alpha
            mag = math.hypot(gx, gy)
            if mag < 1e-9:
                continue
            px = a.x + ex * pl.a
            py = a.y + ey * pl.a
            tx = px - gx / mag * arrow_len
            ty = py - gy / mag * arrow_len
            _arrow(b, "LOAD", tx, ty, px, py, head)
            b.text("LOAD", tx, ty + 0.012 * span, text_h, f"P={mag:.1f} kN")

    # diagrams
    diagram_layers = {"moment": "DIAGRAM_M", "shear": "DIAGRAM_V", "axial": "DIAGRAM_N"}
    diagram_labels = {"moment": "M", "shear": "V", "axial": "N"}
    amp = 0.11 * span
    if envelope_mode and envelope is not None:
        max_abs = 0.0
        for em in envelope.members:
            for s in em.stations:
                for attr in ("moment", "shear", "axial"):
                    max_abs = max(max_abs, abs(getattr(s, f"{attr}_min")), abs(getattr(s, f"{attr}_max")))
        if max_abs > 1e-12:
            for di, kind in enumerate(diagrams):
                if kind not in diagram_layers:
                    continue
                base = 0.04 * span + di * 0.15 * span
                for em in envelope.members:
                    el_env = elements_by_id.get(em.element)
                    if el_env is None:
                        continue
                    a = nodes_by_id.get(el_env.i)
                    c = nodes_by_id.get(el_env.j)
                    if a is None or c is None:
                        continue
                    length = math.hypot(c.x - a.x, c.y - a.y) or 1.0
                    ex = (c.x - a.x) / length
                    ey = (c.y - a.y) / length
                    nx, ny = -ey, ex
                    max_pts: list[tuple[float, float]] = []
                    min_pts: list[tuple[float, float]] = []
                    for st_env in em.stations:
                        t = st_env.x
                        bx = a.x + ex * t + nx * base
                        by = a.y + ey * t + ny * base
                        vmax = getattr(st_env, f"{kind}_max")
                        vmin = getattr(st_env, f"{kind}_min")
                        max_pts.append((bx + nx * vmax / max_abs * amp, by + ny * vmax / max_abs * amp))
                        min_pts.append((bx + nx * vmin / max_abs * amp, by + ny * vmin / max_abs * amp))
                    b.polyline("ENVELOPE", max_pts)
                    b.polyline("ENVELOPE", min_pts)
                    b.text(
                        "ENVELOPE",
                        max_pts[len(max_pts) // 2][0],
                        max_pts[len(max_pts) // 2][1] + 0.01 * span,
                        text_h * 0.85,
                        f"{diagram_labels[kind]} env",
                    )
    elif result is not None:
        for di, kind in enumerate(diagrams):
            if kind not in diagram_layers:
                continue
            layer = diagram_layers[kind]
            max_abs = 0.0
            for m in result.members:
                for st_d in m.stations:
                    max_abs = max(max_abs, abs(float(getattr(st_d, kind))))
            if max_abs <= 1e-12:
                continue
            base = 0.04 * span + di * 0.15 * span
            for m in result.members:
                el_m = elements_by_id.get(m.element)
                if el_m is None:
                    continue
                a = nodes_by_id.get(el_m.i)
                c = nodes_by_id.get(el_m.j)
                if a is None or c is None:
                    continue
                length = math.hypot(c.x - a.x, c.y - a.y) or 1.0
                ex = (c.x - a.x) / length
                ey = (c.y - a.y) / length
                nx, ny = -ey, ex
                pts_diag: list[tuple[float, float]] = []
                base_pts: list[tuple[float, float]] = []
                peak_val = 0.0
                peak_pt = (a.x, a.y)
                for st_d in m.stations:
                    t = st_d.x
                    bx = a.x + ex * t + nx * base
                    by = a.y + ey * t + ny * base
                    base_pts.append((bx, by))
                    val = float(getattr(st_d, kind))
                    px = bx + nx * val / max_abs * amp
                    py = by + ny * val / max_abs * amp
                    pts_diag.append((px, py))
                    if abs(val) > abs(peak_val):
                        peak_val = val
                        peak_pt = (px, py)
                b.polyline(layer, base_pts)
                b.polyline(layer, pts_diag)
                b.text(
                    layer,
                    peak_pt[0],
                    peak_pt[1] + 0.01 * span,
                    text_h * 0.85,
                    f"{diagram_labels[kind]}={peak_val:.1f}",
                )

    # deformed shape
    if include_deformed and result is not None and result.max_displacement > 1e-12:
        deform_scale = 0.06 * span / result.max_displacement
        for m in result.members:
            el_def = elements_by_id.get(m.element)
            if el_def is None:
                continue
            a = nodes_by_id.get(el_def.i)
            c = nodes_by_id.get(el_def.j)
            if a is None or c is None:
                continue
            L = m.length
            ex = (c.x - a.x) / L
            ey = (c.y - a.y) / L
            u_i, v_i, t_i, u_j, v_j, t_j = m.local_displacements
            pts_def: list[tuple[float, float]] = []
            segments = 20
            for idx in range(segments + 1):
                xi = idx / segments
                if m.kind == "truss":
                    u = (1 - xi) * u_i + xi * u_j
                    v = (1 - xi) * v_i + xi * v_j
                else:
                    n1, n2, n3, n4, n5, n6 = shape_functions(xi)
                    u = n1 * u_i + n4 * u_j
                    v = n2 * v_i + n3 * L * t_i + n5 * v_j + n6 * L * t_j
                    u_p, v_p = particular_displacements(
                        m.loads, L, el_def.E, el_def.A, el_def.I, xi * L
                    )
                    u += u_p
                    v += v_p
                wx = a.x + xi * (c.x - a.x) + deform_scale * (ex * u - ey * v)
                wy = a.y + xi * (c.y - a.y) + deform_scale * (ey * u + ex * v)
                pts_def.append((wx, wy))
            b.polyline("DEFORMED", pts_def)

    return b.build(DXF_LAYERS)


def member_peaks(m: MemberResult) -> tuple[float, float, float, float, float, float]:
    """Return ``(max_moment, min_moment, max_shear, min_shear, max_axial, min_axial)``."""
    moments = [s.moment for s in m.stations]
    shears = [s.shear for s in m.stations]
    axials = [s.axial for s in m.stations]
    return (
        max(moments),
        min(moments),
        max(shears),
        min(shears),
        max(axials),
        min(axials),
    )
