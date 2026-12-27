import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type RefObject } from 'react';
import { clamp, fmt, fmtInt } from '../lib/format';
import { formatFactor, loadCaseOf } from '../solver/analyze';
import { deformedCurve } from '../solver/deformed';
import type { AnalysisResult, Envelope, FDistributedLoad, FModel, FSupport } from '../solver/types';
import {
  bbox,
  patchNode,
  snap,
  withElement,
  withNode,
  type MemberDefaults,
  type Selection,
} from '../model/modelUtils';
import { IconCursor, IconEnvelope, IconFit, IconLayers, IconMember, IconMinus, IconNodeAdd, IconPlus } from './Icons';

export type Tool = 'select' | 'node' | 'element';

export interface DiagramState {
  moment: boolean;
  shear: boolean;
  axial: boolean;
  deformed: boolean;
  loads: boolean;
}

export interface ViewSource {
  name: string;
  kind: 'case' | 'combination';
  factors: Array<[string, number]>;
}

type DiagramKind = 'moment' | 'shear' | 'axial';

interface CanvasViewProps {
  model: FModel;
  result: AnalysisResult | null;
  envelope: Envelope | null;
  error: string | null;
  selection: Selection;
  onSelect: (selection: Selection) => void;
  tool: Tool;
  onToolChange: (tool: Tool) => void;
  diagram: DiagramState;
  defaults: MemberDefaults;
  onModelChange: (next: FModel, record: boolean) => void;
  fitKey: number;
  svgRef: RefObject<SVGSVGElement | null>;
  sources: ViewSource[];
  viewSource: string;
  onViewSourceChange: (value: string) => void;
  loadFactors: Record<string, number>;
}

interface View {
  cx: number;
  cy: number;
  zoom: number;
}

interface P {
  x: number;
  y: number;
}

type Drag =
  | { type: 'pan'; sx: number; sy: number; view: View }
  | { type: 'node'; id: number; moved: boolean }
  | null;

const DIAGRAM_COLORS: Record<DiagramKind, string> = {
  moment: 'var(--moment)',
  shear: 'var(--shear)',
  axial: 'var(--axial)',
};

function niceStep(raw: number): number {
  const pow = 10 ** Math.floor(Math.log10(raw));
  for (const k of [1, 2, 5, 10]) {
    if (k * pow >= raw) return k * pow;
  }
  return 10 * pow;
}

function distToSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  if (len2 === 0) return Math.hypot(px - ax, py - ay);
  let t = ((px - ax) * dx + (py - ay) * dy) / len2;
  t = clamp(t, 0, 1);
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

function Arrow({
  x1,
  y1,
  x2,
  y2,
  color = 'var(--load)',
  width = 1.7,
  head = 8,
}: {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  color?: string;
  width?: number;
  head?: number;
}) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  const px = -uy;
  const py = ux;
  const bx = x2 - ux * head;
  const by = y2 - uy * head;
  const w = head * 0.4;
  return (
    <g>
      <line
        x1={x1}
        y1={y1}
        x2={x2 - ux * head * 0.6}
        y2={y2 - uy * head * 0.6}
        stroke={color}
        strokeWidth={width}
        strokeLinecap="round"
      />
      <polygon points={`${x2},${y2} ${bx + px * w},${by + py * w} ${bx - px * w},${by - py * w}`} fill={color} />
    </g>
  );
}

function MomentArrow({ x, y, value }: { x: number; y: number; value: number }) {
  const r = 16;
  const sweep = Math.PI * 1.45;
  const a0 = Math.PI / 3;
  const dir = value > 0 ? 1 : -1;
  const a1 = a0 - dir * sweep;
  const p0 = { x: x + r * Math.cos(a0), y: y + r * Math.sin(a0) };
  const p1 = { x: x + r * Math.cos(a1), y: y + r * Math.sin(a1) };
  const arcSweep = dir > 0 ? 0 : 1;
  const tx = dir > 0 ? Math.sin(a1) : -Math.sin(a1);
  const ty = dir > 0 ? -Math.cos(a1) : Math.cos(a1);
  const size = 7;
  const bx = p1.x - tx * size;
  const by = p1.y - ty * size;
  const nx = -ty;
  const ny = tx;
  return (
    <g stroke="var(--load)" fill="none">
      <path
        d={`M ${p0.x} ${p0.y} A ${r} ${r} 0 ${sweep > Math.PI ? 1 : 0} ${arcSweep} ${p1.x} ${p1.y}`}
        strokeWidth={1.7}
        strokeLinecap="round"
      />
      <polygon
        points={`${p1.x},${p1.y} ${bx + nx * size * 0.42},${by + ny * size * 0.42} ${bx - nx * size * 0.42},${by - ny * size * 0.42}`}
        fill="var(--load)"
        stroke="none"
      />
    </g>
  );
}

function SupportGlyph({ x, y, sup }: { x: number; y: number; sup: FSupport }) {
  const angle = sup.angle ?? 0;
  const hatches = (count: number, x0: number, y0: number, len: number, vertical = false) => {
    const step = len / (count - 1);
    return Array.from({ length: count }, (_, idx) => {
      const pos = -len / 2 + idx * step;
      return vertical ? (
        <line key={idx} x1={x0} y1={y0 + pos} x2={x0 - 6} y2={y0 + pos + 5} />
      ) : (
        <line key={idx} x1={x0 + pos} y1={y0} x2={x0 + pos - 5} y2={y0 + 6} />
      );
    });
  };

  let glyph: React.ReactNode;
  if (sup.ux && sup.uy && sup.rz) {
    glyph = (
      <>
        <line x1={-12} y1={6} x2={12} y2={6} strokeWidth={2} />
        {hatches(6, 0, 6, 24)}
      </>
    );
  } else if (sup.ux && sup.uy) {
    glyph = (
      <>
        <path d="M 0 5 L -9 18 L 9 18 Z" fill="var(--panel)" />
        <line x1={-14} y1={18} x2={14} y2={18} strokeWidth={1.6} />
        {hatches(6, 0, 18, 28)}
      </>
    );
  } else if (!sup.ux && sup.uy) {
    glyph = (
      <>
        <path d="M 0 5 L -9 16 L 9 16 Z" fill="var(--panel)" />
        <circle cx={-5} cy={20.5} r={3.2} fill="var(--panel)" />
        <circle cx={5} cy={20.5} r={3.2} fill="var(--panel)" />
        <line x1={-14} y1={25} x2={14} y2={25} strokeWidth={1.6} />
        {hatches(6, 0, 25, 28)}
      </>
    );
  } else if (sup.ux && !sup.uy) {
    glyph = (
      <>
        <path d="M -5 0 L -18 -9 L -18 9 Z" fill="var(--panel)" />
        <circle cx={-22.5} cy={-5} r={3.2} fill="var(--panel)" />
        <circle cx={-22.5} cy={5} r={3.2} fill="var(--panel)" />
        <line x1={-27} y1={-14} x2={-27} y2={14} strokeWidth={1.6} />
        {hatches(6, -27, 0, 28, true)}
      </>
    );
  } else {
    glyph = <circle cx={0} cy={0} r={10} strokeDasharray="3 3" />;
  }

  const settleUx = sup.settle_ux ?? 0;
  const settleUy = sup.settle_uy ?? 0;
  const settleRz = sup.settle_rz ?? 0;
  const hasSettle = Math.abs(settleUx) > 1e-12 || Math.abs(settleUy) > 1e-12 || Math.abs(settleRz) > 1e-12;

  return (
    <g className="support">
      <g transform={`translate(${x} ${y}) rotate(${-angle})`}>{glyph}</g>
      {Math.abs(angle) > 1e-9 ? (
        <g transform={`translate(${x} ${y})`}>
          <line x1={0} y1={0} x2={Math.cos((angle * Math.PI) / 180) * 26} y2={-Math.sin((angle * Math.PI) / 180) * 26} className="support-axis" />
          <text x={Math.cos((angle * Math.PI) / 180) * 30} y={-Math.sin((angle * Math.PI) / 180) * 30 + 4} textAnchor="middle" className="support-angle-label">
            {fmt(angle, 0)}°
          </text>
        </g>
      ) : null}
      {hasSettle ? (
        <g transform={`translate(${x} ${y})`} className="settle-mark">
          <line x1={18} y1={-4} x2={18} y2={14} strokeWidth={1.6} />
          <polygon points="18,18 13.5,10 22.5,10" fill="var(--settle)" />
          <text x={26} y={10} textAnchor="start" className="settle-label">
            {Math.abs(settleUy) > 1e-12
              ? `Δ ${fmt(Math.abs(settleUy) * 1000, 1)} mm`
              : Math.abs(settleUx) > 1e-12
                ? `Δx ${fmt(Math.abs(settleUx) * 1000, 1)} mm`
                : `θ ${fmt(Math.abs(settleRz) * 1000, 2)} mrad`}
          </text>
        </g>
      ) : null}
    </g>
  );
}

function globalDistEnds(dl: FDistributedLoad, c: number, s: number): [[number, number], [number, number]] {
  const wx1 = dl.wx;
  const wy1 = dl.wy;
  const wx2 = dl.wx2 ?? dl.wx;
  const wy2 = dl.wy2 ?? dl.wy;
  if ((dl.axes ?? 'global') === 'local') {
    return [
      [c * wx1 - s * wy1, s * wx1 + c * wy1],
      [c * wx2 - s * wy2, s * wx2 + c * wy2],
    ];
  }
  return [
    [wx1, wy1],
    [wx2, wy2],
  ];
}

export function CanvasView({
  model,
  result,
  envelope,
  error,
  selection,
  onSelect,
  tool,
  onToolChange,
  diagram,
  defaults,
  onModelChange,
  fitKey,
  svgRef,
  sources,
  viewSource,
  onViewSourceChange,
  loadFactors,
}: CanvasViewProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [view, setView] = useState<View>({ cx: 3, cy: 2, zoom: 70 });
  const [cursor, setCursor] = useState<P | null>(null);
  const [draft, setDraft] = useState<{ from: number; cursor: P; target: number | null } | null>(null);
  const dragRef = useRef<Drag>(null);
  const didInitialFit = useRef(false);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      const rect = entries[0].contentRect;
      setSize({ w: Math.max(1, Math.round(rect.width)), h: Math.max(1, Math.round(rect.height)) });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const fit = useCallback(() => {
    const box = bbox(model);
    if (!box || size.w < 50 || size.h < 50) return;
    const padX = 92;
    const padY = 104;
    const zoom = clamp(Math.min((size.w - 2 * padX) / box.width, (size.h - 2 * padY) / box.height), 10, 160);
    setView({ cx: box.cx, cy: box.cy, zoom });
  }, [model, size.w, size.h]);

  useEffect(() => {
    fit();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fitKey]);

  useEffect(() => {
    if (!didInitialFit.current && size.w > 50 && size.h > 50) {
      didInitialFit.current = true;
      fit();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [size.w, size.h]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const rect = el.getBoundingClientRect();
      const sx = event.clientX - rect.left;
      const sy = event.clientY - rect.top;
      const factor = Math.exp(-event.deltaY * 0.0014);
      setView((current) => {
        const zoom = clamp(current.zoom * factor, 4, 420);
        const wx = current.cx + (sx - size.w / 2) / current.zoom;
        const wy = current.cy - (sy - size.h / 2) / current.zoom;
        return {
          zoom,
          cx: wx - (sx - size.w / 2) / zoom,
          cy: wy + (sy - size.h / 2) / zoom,
        };
      });
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [size.w, size.h]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setDraft(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const toS = (x: number, y: number): P => ({
    x: size.w / 2 + (x - view.cx) * view.zoom,
    y: size.h / 2 - (y - view.cy) * view.zoom,
  });
  const toW = (sx: number, sy: number): [number, number] => [
    view.cx + (sx - size.w / 2) / view.zoom,
    view.cy - (sy - size.h / 2) / view.zoom,
  ];

  const hitNode = (sx: number, sy: number): number | null => {
    let best: number | null = null;
    let bestDist = clamp(view.zoom * 0.16, 12, 28);
    for (const n of model.nodes) {
      const p = toS(n.x, n.y);
      const d = Math.hypot(p.x - sx, p.y - sy);
      if (d < bestDist) {
        bestDist = d;
        best = n.id;
      }
    }
    return best;
  };

  const hitElement = (sx: number, sy: number): number | null => {
    let best: number | null = null;
    let bestDist = clamp(view.zoom * 0.07, 8, 14);
    for (const el of model.elements) {
      const a = model.nodes.find((n) => n.id === el.i);
      const b = model.nodes.find((n) => n.id === el.j);
      if (!a || !b) continue;
      const pa = toS(a.x, a.y);
      const pb = toS(b.x, b.y);
      const d = distToSegment(sx, sy, pa.x, pa.y, pb.x, pb.y);
      if (d < bestDist) {
        bestDist = d;
        best = el.id;
      }
    }
    return best;
  };

  const pointFromEvent = (event: ReactPointerEvent<SVGSVGElement>): P => {
    const rect = svgRef.current?.getBoundingClientRect();
    return {
      x: event.clientX - (rect?.left ?? 0),
      y: event.clientY - (rect?.top ?? 0),
    };
  };

  const onPointerDown = (event: ReactPointerEvent<SVGSVGElement>) => {
    if (!svgRef.current) return;
    if (event.button !== 0 && event.button !== 1) return;
    const pt = pointFromEvent(event);
    const [wx, wy] = toW(pt.x, pt.y);
    const capture = () => svgRef.current?.setPointerCapture(event.pointerId);

    if (event.button === 1 || (tool === 'select' && event.altKey)) {
      dragRef.current = { type: 'pan', sx: pt.x, sy: pt.y, view };
      capture();
      return;
    }

    if (tool === 'node') {
      const hit = hitNode(pt.x, pt.y);
      if (hit === null) {
        const created = withNode(model, snap(wx), snap(wy));
        onModelChange(created.model, true);
        onSelect({ kind: 'node', id: created.id });
      }
      return;
    }

    if (tool === 'element') {
      const hit = hitNode(pt.x, pt.y);
      if (draft) {
        if (hit !== null && hit !== draft.from) {
          const created = withElement(model, draft.from, hit, defaults);
          if (created) {
            onModelChange(created.model, true);
            onSelect({ kind: 'element', id: created.id });
          }
        }
        setDraft(null);
        return;
      }
      if (hit !== null) {
        setDraft({ from: hit, cursor: { x: wx, y: wy }, target: null });
        onSelect({ kind: 'node', id: hit });
      }
      return;
    }

    const nodeId = hitNode(pt.x, pt.y);
    if (nodeId !== null) {
      onSelect({ kind: 'node', id: nodeId });
      dragRef.current = { type: 'node', id: nodeId, moved: false };
      capture();
      return;
    }
    const elId = hitElement(pt.x, pt.y);
    if (elId !== null) {
      onSelect({ kind: 'element', id: elId });
      return;
    }
    onSelect(null);
    dragRef.current = { type: 'pan', sx: pt.x, sy: pt.y, view };
    capture();
  };

  const onPointerMove = (event: ReactPointerEvent<SVGSVGElement>) => {
    const pt = pointFromEvent(event);
    const [wx, wy] = toW(pt.x, pt.y);
    setCursor({ x: wx, y: wy });

    if (draft) {
      setDraft({ ...draft, cursor: { x: wx, y: wy }, target: hitNode(pt.x, pt.y) });
    }

    const drag = dragRef.current;
    if (!drag) return;
    if (drag.type === 'pan') {
      const dx = (pt.x - drag.sx) / drag.view.zoom;
      const dy = (pt.y - drag.sy) / drag.view.zoom;
      setView({ zoom: drag.view.zoom, cx: drag.view.cx - dx, cy: drag.view.cy + dy });
    } else if (drag.type === 'node') {
      const nx = snap(wx);
      const ny = snap(wy);
      const current = model.nodes.find((n) => n.id === drag.id);
      if (current && (Math.abs(current.x - nx) > 1e-9 || Math.abs(current.y - ny) > 1e-9)) {
        onModelChange(patchNode(model, drag.id, { x: nx, y: ny }), !drag.moved);
        drag.moved = true;
      }
    }
  };

  const onPointerUp = (event: ReactPointerEvent<SVGSVGElement>) => {
    dragRef.current = null;
    if (svgRef.current?.hasPointerCapture(event.pointerId)) {
      svgRef.current.releasePointerCapture(event.pointerId);
    }
  };

  const zoomBy = (factor: number) => {
    setView((current) => ({ ...current, zoom: clamp(current.zoom * factor, 4, 420) }));
  };

  // ───────────────────────────── drawing ─────────────────────────────
  const elementsById = new Map(model.elements.map((e) => [e.id, e]));
  const nodesById = new Map(model.nodes.map((n) => [n.id, n]));
  const supportsByNode = new Map(model.supports.map((s) => [s.node, s]));

  const grid = (() => {
    const [xMin, yMax] = toW(0, 0);
    const [xMax, yMin] = toW(size.w, size.h);
    const step = niceStep(28 / view.zoom);
    const minorLines: React.ReactNode[] = [];
    const majorLines: React.ReactNode[] = [];
    const startX = Math.floor(xMin / step) * step;
    const startY = Math.floor(yMin / step) * step;
    const countX = Math.min(400, Math.ceil((xMax - xMin) / step) + 1);
    const countY = Math.min(400, Math.ceil((yMax - yMin) / step) + 1);
    for (let i = 0; i < countX; i += 1) {
      const p = toS(startX + i * step, 0);
      if (i % 5 === 0) {
        majorLines.push(<line key={`mx${i}`} x1={p.x} y1={0} x2={p.x} y2={size.h} className="grid-major" />);
      } else {
        minorLines.push(<line key={`x${i}`} x1={p.x} y1={0} x2={p.x} y2={size.h} className="grid-minor" />);
      }
    }
    for (let i = 0; i < countY; i += 1) {
      const p = toS(0, startY + i * step);
      if (i % 5 === 0) {
        majorLines.push(<line key={`my${i}`} x1={0} y1={p.y} x2={size.w} y2={p.y} className="grid-major" />);
      } else {
        minorLines.push(<line key={`y${i}`} x1={0} y1={p.y} x2={size.w} y2={p.y} className="grid-minor" />);
      }
    }
    const origin = toS(0, 0);
    return (
      <g>
        {minorLines}
        {majorLines}
        {origin.x >= 0 && origin.x <= size.w ? (
          <line x1={origin.x} y1={0} x2={origin.x} y2={size.h} className="grid-axis" />
        ) : null}
        {origin.y >= 0 && origin.y <= size.h ? (
          <line x1={0} y1={origin.y} x2={size.w} y2={origin.y} className="grid-axis" />
        ) : null}
        <text x={origin.x - 10} y={origin.y + 16} textAnchor="end" className="canvas-muted">
          ۰
        </text>
      </g>
    );
  })();

  // diagrams
  const showEnvelope = envelope !== null && viewSource === 'envelope';
  const activeDiagrams: Array<{ kind: DiagramKind; max: number }> = [];
  if (showEnvelope && envelope) {
    for (const kind of ['moment', 'shear', 'axial'] as const) {
      if (!diagram[kind]) continue;
      let maxAbs = 0;
      for (const em of envelope.members) {
        for (const s of em.stations) {
          maxAbs = Math.max(
            maxAbs,
            Math.abs(kind === 'moment' ? s.momentMax : kind === 'shear' ? s.shearMax : s.axialMax),
            Math.abs(kind === 'moment' ? s.momentMin : kind === 'shear' ? s.shearMin : s.axialMin),
          );
        }
      }
      if (maxAbs > 1e-9) activeDiagrams.push({ kind, max: maxAbs });
    }
  } else if (result) {
    if (diagram.moment && result.maxMoment > 1e-9) activeDiagrams.push({ kind: 'moment', max: result.maxMoment });
    if (diagram.shear && result.maxShear > 1e-9) activeDiagrams.push({ kind: 'shear', max: result.maxShear });
    if (diagram.axial && result.maxAxial > 1e-9) activeDiagrams.push({ kind: 'axial', max: result.maxAxial });
  }
  const ampMax = activeDiagrams.length <= 1 ? 54 : activeDiagrams.length === 2 ? 36 : 28;
  const diagramGap = 26;

  const diagramNodes = (() => {
    if (showEnvelope && envelope) {
      return activeDiagrams.map((d, di) => {
        const base = di * (ampMax + diagramGap);
        const paths: React.ReactNode[] = [];
        for (const em of envelope.members) {
          const el = elementsById.get(em.element);
          if (!el) continue;
          const a = nodesById.get(el.i);
          const b = nodesById.get(el.j);
          if (!a || !b) continue;
          const pa = toS(a.x, a.y);
          const pb = toS(b.x, b.y);
          const len = Math.hypot(pb.x - pa.x, pb.y - pa.y) || 1;
          const perp = { x: -(pb.y - pa.y) / len, y: (pb.x - pa.x) / len };
          const maxPts: P[] = [];
          const minPts: P[] = [];
          let peak = 0;
          let peakX = 0;
          let spanPeak = 0;
          let spanX = 0;
          for (const s of em.stations) {
            const t = s.x / em.length;
            const bx = pa.x + (pb.x - pa.x) * t + perp.x * base;
            const by = pa.y + (pb.y - pa.y) * t + perp.y * base;
            const vmax = d.kind === 'moment' ? s.momentMax : d.kind === 'shear' ? s.shearMax : s.axialMax;
            const vmin = d.kind === 'moment' ? s.momentMin : d.kind === 'shear' ? s.shearMin : s.axialMin;
            maxPts.push({ x: bx + perp.x * (vmax / d.max) * ampMax, y: by + perp.y * (vmax / d.max) * ampMax });
            minPts.push({ x: bx + perp.x * (vmin / d.max) * ampMax, y: by + perp.y * (vmin / d.max) * ampMax });
            if (Math.abs(vmax) > Math.abs(peak)) {
              peak = vmax;
              peakX = s.x;
            }
            if (Math.abs(vmin) > Math.abs(peak)) {
              peak = vmin;
              peakX = s.x;
            }
            if (d.kind === 'moment' && s.momentMax > spanPeak) {
              spanPeak = s.momentMax;
              spanX = s.x;
            }
          }
          if (Math.abs(peak) < 1e-12) continue;
          const color = DIAGRAM_COLORS[d.kind];
          const poly = [
            ...maxPts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`),
            ...[...minPts].reverse().map((p) => `L ${p.x} ${p.y}`),
            'Z',
          ].join(' ');
          const lineMax = maxPts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ');
          const lineMin = minPts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ');
          const t = peakX / em.length;
          const lx = pa.x + (pb.x - pa.x) * t + perp.x * (base + (peak / d.max) * ampMax + 9);
          const ly = pa.y + (pb.y - pa.y) * t + perp.y * (base + (peak / d.max) * ampMax + 9);
          const showSpan = d.kind === 'moment' && spanPeak > 1e-9 && Math.abs(spanPeak - peak) > 1e-9;
          const ts = spanX / em.length;
          const lxs = pa.x + (pb.x - pa.x) * ts + perp.x * (base + (spanPeak / d.max) * ampMax + 9);
          const lys = pa.y + (pb.y - pa.y) * ts + perp.y * (base + (spanPeak / d.max) * ampMax + 9);
          paths.push(
            <g key={`env-${d.kind}-${em.element}`}>
              <path d={poly} fill={color} fillOpacity={0.12} stroke="none" />
              <path d={lineMax} fill="none" stroke={color} strokeWidth={1.9} strokeLinejoin="round" />
              <path d={lineMin} fill="none" stroke={color} strokeWidth={1.9} strokeLinejoin="round" strokeDasharray="5 3" />
              <text x={lx} y={ly} textAnchor="middle" className="diagram-label" fill={color}>
                {fmt(peak, 1)}
              </text>
              {showSpan ? (
                <text x={lxs} y={lys} textAnchor="middle" className="diagram-label" fill={color}>
                  {fmt(spanPeak, 1)}
                </text>
              ) : null}
            </g>,
          );
        }
        return <g key={d.kind}>{paths}</g>;
      });
    }
    if (!result) return null;
    return activeDiagrams.map((d, di) => {
      const base = di * (ampMax + diagramGap);
      const paths: React.ReactNode[] = [];
      for (const member of result.members) {
        if (member.kind === 'truss' && d.kind !== 'axial') continue;
        const el = elementsById.get(member.element);
        if (!el) continue;
        const a = nodesById.get(el.i);
        const b = nodesById.get(el.j);
        if (!a || !b) continue;
        const pa = toS(a.x, a.y);
        const pb = toS(b.x, b.y);
        const perp = { x: Math.sin(member.angle), y: Math.cos(member.angle) };
        const valueOf = (s: { axial: number; shear: number; moment: number }) =>
          d.kind === 'moment' ? s.moment : d.kind === 'shear' ? s.shear : s.axial;
        let peak = 0;
        let peakStation = member.stations[0];
        let spanPeak = 0;
        let spanStation = member.stations[0];
        for (const s of member.stations) {
          if (Math.abs(valueOf(s)) > Math.abs(peak)) {
            peak = valueOf(s);
            peakStation = s;
          }
          if (d.kind === 'moment' && s.moment > spanPeak) {
            spanPeak = s.moment;
            spanStation = s;
          }
        }
        if (Math.abs(peak) < 1e-12) continue;
        const pts = member.stations.map((s) => {
          const t = s.x / member.length;
          const ord = base + (valueOf(s) / d.max) * ampMax;
          return {
            x: pa.x + (pb.x - pa.x) * t + perp.x * ord,
            y: pa.y + (pb.y - pa.y) * t + perp.y * ord,
          };
        });
        const baseA = { x: pa.x + perp.x * base, y: pa.y + perp.y * base };
        const baseB = { x: pb.x + perp.x * base, y: pb.y + perp.y * base };
        const poly = [
          `M ${baseA.x} ${baseA.y}`,
          ...pts.map((p) => `L ${p.x} ${p.y}`),
          `L ${baseB.x} ${baseB.y}`,
          'Z',
        ].join(' ');
        const curve = [`M ${baseA.x} ${baseA.y}`, ...pts.map((p) => `L ${p.x} ${p.y}`), `L ${baseB.x} ${baseB.y}`].join(' ');
        const color = DIAGRAM_COLORS[d.kind];
        const t = peakStation.x / member.length;
        const ord = base + (peak / d.max) * ampMax;
        const lx = pa.x + (pb.x - pa.x) * t + perp.x * (ord + 9);
        const ly = pa.y + (pb.y - pa.y) * t + perp.y * (ord + 9);
        const showSpan = d.kind === 'moment' && spanPeak > 1e-9 && Math.abs(spanPeak - peak) > 1e-9;
        const ts = spanStation.x / member.length;
        const ords = base + (spanPeak / d.max) * ampMax;
        const sx = pa.x + (pb.x - pa.x) * ts + perp.x * (ords + 9);
        const sy = pa.y + (pb.y - pa.y) * ts + perp.y * (ords + 9);
        paths.push(
          <g key={`${d.kind}-${member.element}`}>
            {base > 0 ? (
              <line x1={baseA.x} y1={baseA.y} x2={baseB.x} y2={baseB.y} stroke={color} strokeWidth={1} opacity={0.45} />
            ) : null}
            <path d={poly} fill={color} fillOpacity={0.14} stroke="none" />
            <path d={curve} fill="none" stroke={color} strokeWidth={2} strokeLinejoin="round" />
            <text x={lx} y={ly} textAnchor="middle" className="diagram-label" fill={color}>
              {fmt(peak, 1)}
            </text>
            {showSpan ? (
              <text x={sx} y={sy} textAnchor="middle" className="diagram-label" fill={color}>
                {fmt(spanPeak, 1)}
              </text>
            ) : null}
          </g>,
        );
      }
      return <g key={d.kind}>{paths}</g>;
    });
  })();

  // deformed shape
  const maxDisp = result?.maxDisplacement ?? 0;
  const deformScale = maxDisp > 1e-12 ? 34 / view.zoom / maxDisp : 1;
  const deformedNodes =
    result && diagram.deformed && maxDisp > 1e-12
      ? result.members.map((member) => {
          const curve = deformedCurve(model, member, deformScale, 26);
          if (curve.length < 2) return null;
          const points = curve.map((p) => {
            const s = toS(p.x, p.y);
            return `${s.x.toFixed(2)},${s.y.toFixed(2)}`;
          });
          return <polyline key={`def-${member.element}`} points={points.join(' ')} className="deformed-line" />;
        })
      : null;

  const supportNodes = model.nodes
    .map((n) => ({ node: n, support: supportsByNode.get(n.id) }))
    .filter((item): item is { node: typeof item.node; support: FSupport } => Boolean(item.support))
    .map(({ node, support }) => {
      const p = toS(node.x, node.y);
      return <SupportGlyph key={`sup-${node.id}`} x={p.x} y={p.y} sup={support} />;
    });

  const factorOf = (loadCase: string | undefined): number => loadFactors[loadCase ?? 'D'] ?? 0;

  const distributedLoadNodes = diagram.loads
    ? model.distributed_loads.map((dl, idx) => {
        const alpha = factorOf(loadCaseOf(dl));
        if (alpha === 0) return null;
        const el = elementsById.get(dl.element);
        if (!el) return null;
        const a = nodesById.get(el.i);
        const b = nodesById.get(el.j);
        if (!a || !b) return null;
        const L = Math.hypot(b.x - a.x, b.y - a.y);
        if (L < 1e-9) return null;
        const c = (b.x - a.x) / L;
        const s = (b.y - a.y) / L;
        const [g1raw, g2raw] = globalDistEnds(dl, c, s);
        const g1: [number, number] = [alpha * g1raw[0], alpha * g1raw[1]];
        const g2: [number, number] = [alpha * g2raw[0], alpha * g2raw[1]];
        const mags = [Math.hypot(g1[0], g1[1]), Math.hypot(g2[0], g2[1])];
        const maxMag = Math.max(mags[0], mags[1]);
        if (maxMag < 1e-9) return null;
        const a0 = dl.a ?? 0;
        const b0 = dl.b ?? L;
        if (b0 - a0 < 1e-9) return null;
        const pa = toS(a.x, a.y);
        const pb = toS(b.x, b.y);
        const segLen = Math.hypot(pb.x - pa.x, pb.y - pa.y);
        const count = clamp(Math.round((segLen * (b0 - a0)) / L / 26) + 1, 3, 11);
        const maxLen = 34;
        const tails: P[] = [];
        const arrows: React.ReactNode[] = [];
        for (let i = 0; i < count; i += 1) {
          const frac = count === 1 ? 0.5 : i / (count - 1);
          const t = a0 + (b0 - a0) * frac;
          const px = pa.x + (pb.x - pa.x) * (t / L);
          const py = pa.y + (pb.y - pa.y) * (t / L);
          const gx = g1[0] + (g2[0] - g1[0]) * frac;
          const gy = g1[1] + (g2[1] - g1[1]) * frac;
          const mag = Math.hypot(gx, gy);
          if (mag < 1e-9) {
            tails.push({ x: px, y: py });
            continue;
          }
          const dir = { x: gx / mag, y: -gy / mag };
          const len = Math.max(10, (maxLen * mag) / maxMag);
          const tail = { x: px - dir.x * len, y: py - dir.y * len };
          tails.push(tail);
          arrows.push(<Arrow key={i} x1={tail.x} y1={tail.y} x2={px} y2={py} head={7} width={1.4} />);
        }
        const tailPath = tails.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ');
        const mid = tails[Math.floor(tails.length / 2)];
        const uniform = Math.abs(mags[0] - mags[1]) < 1e-6;
        const label = uniform
          ? `${fmt(mags[0], 1)} kN/m`
          : `${fmt(mags[0], 1)}→${fmt(mags[1], 1)} kN/m`;
        const isLocal = dl.axes === 'local';
        const partial = a0 > 1e-9 || b0 < L - 1e-9;
        return (
          <g key={`dist-${idx}`}>
            <path d={tailPath} fill="none" stroke="var(--load)" strokeWidth={1.7} />
            {arrows}
            <text x={mid.x} y={mid.y - 8} textAnchor="middle" className="load-label">
              {label}
              {isLocal ? ' · محلی' : ''}
              {partial ? ` · ${fmt(a0, 1)}–${fmt(b0, 1)} m` : ''}
            </text>
          </g>
        );
      })
    : null;

  const pointLoadNodes = diagram.loads
    ? (model.point_loads ?? []).map((pl, idx) => {
        const alpha = factorOf(loadCaseOf(pl));
        if (alpha === 0) return null;
        const el = elementsById.get(pl.element);
        if (!el) return null;
        const a = nodesById.get(el.i);
        const b = nodesById.get(el.j);
        if (!a || !b) return null;
        const L = Math.hypot(b.x - a.x, b.y - a.y);
        if (L < 1e-9) return null;
        const c = (b.x - a.x) / L;
        const s = (b.y - a.y) / L;
        let gx = pl.fx;
        let gy = pl.fy;
        if (pl.axes === 'local') {
          gx = c * pl.fx - s * pl.fy;
          gy = s * pl.fx + c * pl.fy;
        }
        gx *= alpha;
        gy *= alpha;
        const mag = Math.hypot(gx, gy);
        if (mag < 1e-9) return null;
        const wx = a.x + c * pl.a;
        const wy = a.y + s * pl.a;
        const p = toS(wx, wy);
        const dir = { x: gx / mag, y: -gy / mag };
        const len = 44;
        const tail = { x: p.x - dir.x * len, y: p.y - dir.y * len };
        return (
          <g key={`pl-${idx}`}>
            <Arrow x1={tail.x} y1={tail.y} x2={p.x} y2={p.y} head={8} width={1.7} />
            <circle cx={p.x} cy={p.y} r={3} className="point-load-dot" />
            <text x={tail.x} y={tail.y - 6} textAnchor="middle" className="load-label">
              {fmt(mag, 1)} kN
            </text>
          </g>
        );
      })
    : null;

  const nodalLoadNodes = diagram.loads
    ? model.nodal_loads.map((load, idx) => {
        const alpha = factorOf(loadCaseOf(load));
        if (alpha === 0) return null;
        const node = nodesById.get(load.node);
        if (!node) return null;
        const fx = alpha * load.fx;
        const fy = alpha * load.fy;
        const mz = alpha * load.mz;
        const p = toS(node.x, node.y);
        const items: React.ReactNode[] = [];
        const length = 42;
        if (Math.abs(fx) > 1e-9) {
          const sign = Math.sign(fx);
          items.push(
            <Arrow key="fx" x1={p.x - sign * length} y1={p.y} x2={p.x - sign * 6} y2={p.y} />,
            <text key="fx-l" x={p.x - sign * (length + 6)} y={p.y - 6} textAnchor="middle" className="load-label">
              {fmt(Math.abs(fx), 1)} kN
            </text>,
          );
        }
        if (Math.abs(fy) > 1e-9) {
          const sign = Math.sign(fy);
          items.push(
            <Arrow key="fy" x1={p.x} y1={p.y + sign * length} x2={p.x} y2={p.y + sign * 6} />,
            <text key="fy-l" x={p.x + 8} y={p.y + sign * (length + 4)} textAnchor="start" className="load-label">
              {fmt(Math.abs(fy), 1)} kN
            </text>,
          );
        }
        if (Math.abs(mz) > 1e-9) {
          items.push(
            <MomentArrow key="mz" x={p.x} y={p.y} value={mz} />,
            <text key="mz-l" x={p.x + 22} y={p.y + 22} textAnchor="start" className="load-label">
              {fmt(Math.abs(mz), 1)} kN·m
            </text>,
          );
        }
        return <g key={`load-${idx}`}>{items}</g>;
      })
    : null;

  const memberNodes = model.elements.map((el) => {
    const a = nodesById.get(el.i);
    const b = nodesById.get(el.j);
    if (!a || !b) return null;
    const pa = toS(a.x, a.y);
    const pb = toS(b.x, b.y);
    const selected = selection?.kind === 'element' && selection.id === el.id;
    const len = Math.hypot(pb.x - pa.x, pb.y - pa.y) || 1;
    const ux = (pb.x - pa.x) / len;
    const uy = (pb.y - pa.y) / len;
    const mid = { x: (pa.x + pb.x) / 2, y: (pa.y + pb.y) / 2 };
    const labelPos = { x: mid.x - uy * 15, y: mid.y + ux * 15 };
    const hingeSize = 4.5;
    const hinges: React.ReactNode[] = [];
    if (el.type === 'frame' && el.hinge_i) {
      hinges.push(<circle key="hi" cx={pa.x + ux * 10} cy={pa.y + uy * 10} r={hingeSize} className="hinge" />);
    }
    if (el.type === 'frame' && el.hinge_j) {
      hinges.push(<circle key="hj" cx={pb.x - ux * 10} cy={pb.y - uy * 10} r={hingeSize} className="hinge" />);
    }
    return (
      <g key={`el-${el.id}`} pointerEvents="none">
        {selected ? <line x1={pa.x} y1={pa.y} x2={pb.x} y2={pb.y} className="member-halo" /> : null}
        <line
          x1={pa.x}
          y1={pa.y}
          x2={pb.x}
          y2={pb.y}
          className={`member ${el.type === 'truss' ? 'member-truss' : ''} ${selected ? 'is-selected' : ''}`}
        />
        {hinges}
        <g transform={`translate(${labelPos.x} ${labelPos.y})`}>
          <rect x={-10} y={-8} width={20} height={15} rx={5} className={`member-tag ${selected ? 'is-selected' : ''}`} />
          <text x={0} y={3.5} textAnchor="middle" className="member-tag-text">
            {fmtInt(el.id)}
          </text>
        </g>
      </g>
    );
  });

  const nodeMarks = model.nodes.map((n) => {
    const p = toS(n.x, n.y);
    const selected = selection?.kind === 'node' && selection.id === n.id;
    const hovered = draft?.target === n.id;
    return (
      <g key={`node-${n.id}`} pointerEvents="none">
        {selected ? <circle cx={p.x} cy={p.y} r={11} className="node-halo" /> : null}
        <circle
          cx={p.x}
          cy={p.y}
          r={selected ? 5.4 : 4.4}
          className={`node-dot ${selected ? 'is-selected' : ''} ${hovered ? 'is-hovered' : ''}`}
        />
        <text x={p.x + 9} y={p.y - 9} className="node-label">
          {fmtInt(n.id)}
        </text>
      </g>
    );
  });

  const draftLine = draft
    ? (() => {
        const fromNode = nodesById.get(draft.from);
        if (!fromNode) return null;
        const pa = toS(fromNode.x, fromNode.y);
        const targetNode = draft.target !== null ? nodesById.get(draft.target) : null;
        const endWorld = targetNode ? { x: targetNode.x, y: targetNode.y } : { x: snap(draft.cursor.x), y: snap(draft.cursor.y) };
        const pe = toS(endWorld.x, endWorld.y);
        return (
          <g pointerEvents="none">
            <line x1={pa.x} y1={pa.y} x2={pe.x} y2={pe.y} className="draft-line" />
            <circle cx={pe.x} cy={pe.y} r={5} className="draft-end" />
          </g>
        );
      })()
    : null;

  const cursorCoords = cursor ? (
    <div className="hud hud-coords" dir="ltr">
      <span>x</span> {fmt(cursor.x, 2)} <span className="muted-inline">m</span>
      <span className="coord-sep" />
      <span>y</span> {fmt(cursor.y, 2)} <span className="muted-inline">m</span>
    </div>
  ) : null;

  const tools: Array<{ id: Tool; label: string; icon: React.ReactNode; hint: string; key: string }> = [
    { id: 'select', label: 'انتخاب', icon: <IconCursor size={16} />, hint: 'انتخاب و جابه‌جایی گره‌ها (V)', key: 'V' },
    { id: 'node', label: 'گره', icon: <IconNodeAdd size={16} />, hint: 'افزودن گره روی شبکه (N)', key: 'N' },
    { id: 'element', label: 'عضو', icon: <IconMember size={16} />, hint: 'اتصال دو گره با عضو جدید (E)', key: 'E' },
  ];

  const hasEnvelope = Boolean(envelope);
  const viewOptions = [
    ...sources.map((src) => ({
      value: src.name,
      label: `${src.kind === 'combination' ? 'ترکیب' : 'حالت'} · ${src.name}`,
    })),
    ...(hasEnvelope ? [{ value: 'envelope', label: 'پوش (max/min)' }] : []),
  ];
  const activeSource = sources.find((s) => s.name === viewSource);

  return (
    <div className="stage" ref={containerRef}>
      <svg
        ref={svgRef}
        className="stage-svg"
        width={size.w}
        height={size.h}
        viewBox={`0 0 ${size.w} ${size.h}`}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerLeave={() => setCursor(null)}
        style={{ cursor: tool === 'select' ? (dragRef.current?.type === 'pan' ? 'grabbing' : 'default') : 'crosshair' }}
      >
        {grid}
        {diagramNodes}
        {deformedNodes}
        {supportNodes}
        {memberNodes}
        {distributedLoadNodes}
        {pointLoadNodes}
        {nodalLoadNodes}
        {nodeMarks}
        {draftLine}
      </svg>

      <div className="hud hud-view">
        <label className="view-select">
          <span className="view-select-icon">{viewSource === 'envelope' ? <IconEnvelope size={15} /> : <IconLayers size={15} />}</span>
          <select
            aria-label="نمای نتایج"
            value={viewSource}
            onChange={(event) => onViewSourceChange(event.target.value)}
          >
            {viewOptions.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </label>
        {activeSource && activeSource.kind === 'combination' ? (
          <span className="view-factors" dir="ltr">
            {activeSource.factors.map(([name, f]) => `${formatFactor(f)}${name}`).join(' + ')}
          </span>
        ) : null}
      </div>

      <div className="hud hud-tools" role="toolbar" aria-label="ابزارهای ترسیم">
        {tools.map((item) => (
          <button
            key={item.id}
            type="button"
            title={item.hint}
            aria-pressed={tool === item.id}
            className={`tool-btn ${tool === item.id ? 'is-active' : ''}`}
            onClick={() => onToolChange(item.id)}
          >
            {item.icon}
            <span>{item.label}</span>
          </button>
        ))}
      </div>

      <div className="hud hud-zoom">
        <button type="button" title="بزرگ‌نمایی" aria-label="بزرگ‌نمایی" onClick={() => zoomBy(1.25)}>
          <IconPlus size={16} />
        </button>
        <button type="button" title="کوچک‌نمایی" aria-label="کوچک‌نمایی" onClick={() => zoomBy(0.8)}>
          <IconMinus size={16} />
        </button>
        <span className="hud-divider" />
        <button type="button" title="تنظیم دید روی مدل" aria-label="تنظیم دید روی مدل" onClick={fit}>
          <IconFit size={16} />
        </button>
      </div>

      {cursorCoords}

      {diagram.deformed && result && maxDisp > 1e-12 ? (
        <div className="hud hud-note">
          بزرگ‌نمایی تغییرشکل: <span dir="ltr">×{fmt(deformScale, 0)}</span>
        </div>
      ) : null}

      {tool === 'element' ? (
        <div className="hud hud-hint">{draft ? 'گرهٔ دوم را انتخاب کنید' : 'گرهٔ شروع عضو را انتخاب کنید'}</div>
      ) : null}

      {error ? (
        <div className="canvas-error" role="alert">
          {error}
        </div>
      ) : null}
    </div>
  );
}
