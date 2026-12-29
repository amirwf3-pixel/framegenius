import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent, type RefObject } from 'react';
import { clamp, fmt, fmtInt, NUM_DECIMALS } from '../lib/format';
import { envelopeDisplayMembers, formatFactor, loadCaseOf, memberDisplacementAt } from '../solver/analyze';
import { deformedCurve } from '../solver/deformed';
import { internalForcesFromLoads } from '../solver/stiffness';
import type { AnalysisResult, Envelope, FDistributedLoad, FModel, FSupport, FullAnalysis, MemberResult } from '../solver/types';
import {
  bbox,
  patchNode,
  snap,
  withElement,
  withNode,
  type MemberDefaults,
  type Selection,
} from '../model/modelUtils';
import { IconClose, IconCursor, IconEnvelope, IconFit, IconLayers, IconMember, IconMinus, IconNodeAdd, IconPlus } from './Icons';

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
  onDiagramChange: (diagram: DiagramState) => void;
  full: FullAnalysis | null;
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

interface LabelCandidate {
  x: number;
  y: number;
  text: string;
  color: string;
  priority: number;
  node?: number | null;
}

interface LabelSeed {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface DiagramLabel {
  x: number;
  y: number;
  text: string;
  color: string;
}

const LABEL_OFFSETS: Array<[number, number]> = [
  [0, 0],
  [0, -14],
  [0, 14],
  [-16, 0],
  [16, 0],
  [-16, -14],
  [16, -14],
  [-16, 14],
  [16, 14],
  [0, -28],
  [0, 28],
  [-30, 0],
  [30, 0],
  [-30, -14],
  [30, -14],
  [-30, 14],
  [30, 14],
  [0, -42],
  [0, 42],
  [-44, 0],
  [44, 0],
  [-44, -14],
  [44, -14],
  [-44, 14],
  [44, 14],
  [-30, -28],
  [30, -28],
  [-30, 28],
  [30, 28],
  [-16, -28],
  [16, -28],
  [-16, 28],
  [16, 28],
  [0, -56],
  [0, 56],
  [-58, 0],
  [58, 0],
  [-58, -28],
  [58, -28],
  [-58, 28],
  [58, 28],
  [0, -70],
  [0, 70],
  [-72, 0],
  [72, 0],
  [-72, -28],
  [72, -28],
  [-72, 28],
  [72, 28],
  [0, -84],
  [0, 84],
  [-86, 0],
  [86, 0],
  [-100, 0],
  [100, 0],
];

function overlapArea(a: LabelSeed, b: LabelSeed): number {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return w > 0 && h > 0 ? w * h : 0;
}

function placeDiagramLabels(
  candidates: LabelCandidate[],
  size: { w: number; h: number },
  seeds: LabelSeed[],
  softSeeds: LabelSeed[] = [],
  maxLabels = 120,
): DiagramLabel[] {
  const placed = [...seeds];
  const placedTexts: Array<{ x: number; y: number; text: string; node?: number | null }> = [];
  const out: DiagramLabel[] = [];
  const sorted = [...candidates].sort((a, b) => a.priority - b.priority);
  for (const candidate of sorted) {
    if (out.length >= maxLabels) break;
    const w = candidate.text.length * 6.2 + 8;
    const h = 16;
    let chosen: { x: number; y: number } | null = null;
    let fallback: { x: number; y: number; hard: number; total: number } | null = null;
    for (const [dx, dy] of LABEL_OFFSETS) {
      const cx = clamp(candidate.x + dx, w / 2 + 4, size.w - w / 2 - 4);
      const cy = clamp(candidate.y + dy, 10, size.h - 10);
      if (
        placedTexts.some(
          (p) =>
            p.text === candidate.text &&
            ((candidate.node != null && p.node === candidate.node) || Math.hypot(p.x - cx, p.y - cy) < 18),
        )
      ) {
        continue;
      }
      const box = { x: cx - w / 2, y: cy - 8, w, h };
      const hard = placed.reduce((sum, p) => sum + overlapArea(box, p), 0);
      const soft = softSeeds.reduce((sum, p) => sum + overlapArea(box, p), 0);
      if (hard === 0 && soft === 0) {
        chosen = { x: cx, y: cy };
        break;
      }
      const total = hard + soft;
      if (!fallback || hard < fallback.hard || (hard === fallback.hard && total < fallback.total)) {
        fallback = { x: cx, y: cy, hard, total };
      }
    }
    if (!chosen && fallback) chosen = { x: fallback.x, y: fallback.y };
    if (!chosen) continue;
    placed.push({ x: chosen.x - w / 2, y: chosen.y - 8, w, h });
    placedTexts.push({ x: chosen.x, y: chosen.y, text: candidate.text, node: candidate.node });
    out.push({ x: chosen.x, y: chosen.y, text: candidate.text, color: candidate.color });
  }
  return out;
}

function localEndForces(member: MemberResult): number[] {
  const c = Math.cos(member.angle);
  const s = Math.sin(member.angle);
  const f = member.nodeForces;
  return [
    c * f[0] + s * f[1],
    -s * f[0] + c * f[1],
    f[2],
    c * f[3] + s * f[4],
    -s * f[3] + c * f[4],
    f[5],
  ];
}

function criticalValue(max: number, min: number): number {
  return Math.abs(min) > Math.abs(max) ? min : max;
}

function fmtRange(min: number, max: number, digits = 2): string {
  if (Math.abs(max - min) < 1e-9) return fmt(max, digits);
  return `${fmt(min, digits)} … ${fmt(max, digits)}`;
}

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
    <g className="load-arrow">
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
    <g className="load-arrow" stroke="var(--load)" fill="none">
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
        <line x1={-13} y1={0} x2={13} y2={0} strokeWidth={2.4} />
        {hatches(7, 0, 0, 26)}
      </>
    );
  } else if (sup.ux && sup.uy) {
    glyph = (
      <>
        <path d="M 0 0 L -9 13 L 9 13 Z" fill="var(--panel)" />
        <line x1={-14} y1={13} x2={14} y2={13} strokeWidth={1.6} />
        {hatches(6, 0, 13, 28)}
      </>
    );
  } else if (!sup.ux && sup.uy) {
    glyph = (
      <>
        <path d="M 0 0 L -9 11 L 9 11 Z" fill="var(--panel)" />
        <circle cx={-5} cy={15.5} r={3.2} fill="var(--panel)" />
        <circle cx={5} cy={15.5} r={3.2} fill="var(--panel)" />
        <line x1={-14} y1={20} x2={14} y2={20} strokeWidth={1.6} />
        {hatches(6, 0, 20, 28)}
      </>
    );
  } else if (sup.ux && !sup.uy) {
    glyph = (
      <>
        <path d="M 0 0 L -13 -9 L -13 9 Z" fill="var(--panel)" />
        <circle cx={-17.5} cy={-5} r={3.2} fill="var(--panel)" />
        <circle cx={-17.5} cy={5} r={3.2} fill="var(--panel)" />
        <line x1={-22} y1={-14} x2={-22} y2={14} strokeWidth={1.6} />
        {hatches(6, -22, 0, 28, true)}
      </>
    );
  } else {
    glyph = <circle cx={0} cy={0} r={10} strokeDasharray="3 3" />;
  }

  const settleUx = sup.settle_ux ?? 0;
  const settleUy = sup.settle_uy ?? 0;
  const settleRz = sup.settle_rz ?? 0;
  const hasSettle = Math.abs(settleUx) > 1e-12 || Math.abs(settleUy) > 1e-12 || Math.abs(settleRz) > 1e-12;

  const fixed = sup.ux && sup.uy && sup.rz;
  return (
    <g className={`support ${fixed ? 'support-fixed' : ''}`}>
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
  onDiagramChange,
  full,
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
  const [hudRects, setHudRects] = useState<LabelSeed[]>([]);
  const [view, setView] = useState<View>({ cx: 3, cy: 2, zoom: 70 });
  const [cursor, setCursor] = useState<P | null>(null);
  const [compact, setCompact] = useState(() => typeof window !== 'undefined' && window.matchMedia('(max-width: 1024px)').matches);
  const [draft, setDraft] = useState<{ from: number; cursor: P; target: number | null } | null>(null);
  const [hover, setHover] = useState<{ element: number; x: number; sx: number; sy: number } | null>(null);
  const dragRef = useRef<Drag>(null);
  const touchRef = useRef<{
    pointerId: number;
    element: number;
    x: number;
    startX: number;
    startY: number;
    moved: boolean;
  } | null>(null);
  const pinchRef = useRef<{ pointerIds: [number, number]; startDist: number; startView: View; startMid: P } | null>(null);
  const activePointersRef = useRef<Map<number, P>>(new Map());
  const didInitialFit = useRef(false);
  const contentRef = useRef<SVGGElement>(null);
  const fitPendingRef = useRef(0);
  const fitSafeRef = useRef<{ left: number; right: number; top: number; bottom: number } | null>(null);

  const elementsById = useMemo(() => new Map(model.elements.map((e) => [e.id, e])), [model.elements]);
  const nodesById = useMemo(() => new Map(model.nodes.map((n) => [n.id, n])), [model.nodes]);
  const supportsByNode = useMemo(() => new Map(model.supports.map((s) => [s.node, s])), [model.supports]);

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

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 1024px)');
    const update = () => setCompact(mq.matches);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);

  const measureHuds = useCallback(() => {
    const container = containerRef.current;
    if (!container) return;
    const rect = container.getBoundingClientRect();
    const next: LabelSeed[] = [];
    container.querySelectorAll<HTMLElement>('.hud, .canvas-error').forEach((hud) => {
      if (hud.offsetParent === null) return;
      const r = hud.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) return;
      next.push({ x: r.left - rect.left, y: r.top - rect.top, w: r.width, h: r.height });
    });
    setHudRects((prev) => {
      if (
        prev.length === next.length &&
        prev.every(
          (p, i) =>
            Math.abs(p.x - next[i].x) < 0.5 &&
            Math.abs(p.y - next[i].y) < 0.5 &&
            Math.abs(p.w - next[i].w) < 0.5 &&
            Math.abs(p.h - next[i].h) < 0.5,
        )
      ) {
        return prev;
      }
      return next;
    });
  }, []);

  useEffect(() => {
    measureHuds();
  }, [measureHuds, size.w, size.h, compact, viewSource, diagram.deformed, tool, error, draft !== null, model]);

  const fit = useCallback(() => {
    const box = bbox(model);
    if (!box || size.w < 50 || size.h < 50) return;
    const margin = 14;
    let left = 18;
    let right = 18;
    let top = 18;
    let bottom = 18;
    const container = containerRef.current;
    if (container) {
      const rect = container.getBoundingClientRect();
      const huds = container.querySelectorAll<HTMLElement>('.hud, .canvas-error');
      for (const hud of huds) {
        if (hud.offsetParent === null) continue;
        const r = hud.getBoundingClientRect();
        if (r.width <= 0 || r.height <= 0) continue;
        const x = r.left - rect.left;
        const y = r.top - rect.top;
        const cls = hud.classList;
        if (compact) {
          if (cls.contains('hud-tools') || cls.contains('hud-view') || cls.contains('hud-hint') || cls.contains('canvas-error')) {
            top = Math.max(top, y + r.height + margin);
          } else {
            bottom = Math.max(bottom, rect.height - y + margin);
          }
        } else {
          const cx = x + r.width / 2;
          if (cx < rect.width * 0.4) {
            left = Math.max(left, x + r.width + margin);
          } else if (cx > rect.width * 0.6) {
            right = Math.max(right, rect.width - x + margin);
          } else if (y + r.height / 2 < rect.height / 2) {
            top = Math.max(top, y + r.height + margin);
          } else {
            bottom = Math.max(bottom, rect.height - y + margin);
          }
        }
      }
    }
    if (diagram.loads) {
      if (compact) {
        left += 18;
        right += 18;
        top += 50;
        bottom += 18;
      } else {
        left += 34;
        right += 34;
        top += 34;
        bottom += 34;
      }
    }
    const availW = Math.max(60, size.w - left - right);
    const availH = Math.max(60, size.h - top - bottom);
    const zoom = clamp(Math.min(availW / box.width, availH / box.height), 10, 160);
    const safeCx = left + availW / 2;
    const safeCy = top + availH / 2;
    fitSafeRef.current = { left, right, top, bottom };
    fitPendingRef.current = 4;
    setView({
      cx: box.cx + (size.w / 2 - safeCx) / zoom,
      cy: box.cy + (safeCy - size.h / 2) / zoom,
      zoom,
    });
  }, [compact, diagram.loads, model, size.w, size.h]);

  useEffect(() => {
    if (fitPendingRef.current <= 0) return;
    const group = contentRef.current;
    const safe = fitSafeRef.current;
    if (!group || !safe || size.w < 50 || size.h < 50) return;
    const box = group.getBBox();
    if (!(box.width > 0 && box.height > 0)) return;
    const availW = Math.max(60, size.w - safe.left - safe.right);
    const availH = Math.max(60, size.h - safe.top - safe.bottom);
    const scale = Math.min(availW / box.width, availH / box.height);
    const desiredX = safe.left + availW / 2;
    const desiredY = safe.top + availH / 2;
    const boxCx = box.x + box.width / 2;
    const boxCy = box.y + box.height / 2;
    const worldCx = view.cx + (boxCx - size.w / 2) / view.zoom;
    const worldCy = view.cy - (boxCy - size.h / 2) / view.zoom;
    const zoom = clamp(view.zoom * scale, 10, 160);
    const cx = worldCx - (desiredX - size.w / 2) / zoom;
    const cy = worldCy + (desiredY - size.h / 2) / zoom;
    fitPendingRef.current -= 1;
    if (Math.abs(zoom - view.zoom) / view.zoom > 0.002 || Math.abs(cx - view.cx) * zoom > 0.5 || Math.abs(cy - view.cy) * zoom > 0.5) {
      setView({ cx, cy, zoom });
    } else {
      fitPendingRef.current = 0;
    }
  });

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
      setHover(null);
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

  const toS = useCallback(
    (x: number, y: number): P => ({
      x: size.w / 2 + (x - view.cx) * view.zoom,
      y: size.h / 2 - (y - view.cy) * view.zoom,
    }),
    [size.w, size.h, view],
  );
  const toW = useCallback(
    (sx: number, sy: number): [number, number] => [
      view.cx + (sx - size.w / 2) / view.zoom,
      view.cy - (sy - size.h / 2) / view.zoom,
    ],
    [size.w, size.h, view],
  );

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
      const a = nodesById.get(el.i);
      const b = nodesById.get(el.j);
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

  const projectOnElement = (elementId: number, wx: number, wy: number): number | null => {
    const el = elementsById.get(elementId);
    if (!el) return null;
    const a = nodesById.get(el.i);
    const b = nodesById.get(el.j);
    if (!a || !b) return null;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len2 = dx * dx + dy * dy;
    if (len2 < 1e-12) return null;
    const t = clamp(((wx - a.x) * dx + (wy - a.y) * dy) / len2, 0, 1);
    return t * Math.hypot(dx, dy);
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
    const isTouch = event.pointerType === 'touch';

    if (isTouch) {
      activePointersRef.current.set(event.pointerId, pt);
      if (activePointersRef.current.size === 2) {
        const entries = [...activePointersRef.current.entries()];
        const [id1, p1] = entries[0];
        const [id2, p2] = entries[1];
        pinchRef.current = {
          pointerIds: [id1, id2],
          startDist: Math.hypot(p2.x - p1.x, p2.y - p1.y),
          startView: view,
          startMid: { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 },
        };
        touchRef.current = null;
        dragRef.current = null;
        setHover(null);
        capture();
        return;
      }
    }

    if (event.button === 1 || (tool === 'select' && event.altKey)) {
      setHover(null);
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
      setHover(null);
      onSelect({ kind: 'node', id: nodeId });
      dragRef.current = { type: 'node', id: nodeId, moved: false };
      capture();
      return;
    }
    const elId = hitElement(pt.x, pt.y);
    if (elId !== null) {
      onSelect({ kind: 'element', id: elId });
      if (isTouch) {
        const x = projectOnElement(elId, wx, wy);
        if (x !== null) {
          const qx = Math.round(x * 100) / 100;
          setHover({ element: elId, x: qx, sx: pt.x, sy: pt.y });
          touchRef.current = {
            pointerId: event.pointerId,
            element: elId,
            x: qx,
            startX: pt.x,
            startY: pt.y,
            moved: false,
          };
          capture();
        }
      }
      return;
    }
    setHover(null);
    onSelect(null);
    dragRef.current = { type: 'pan', sx: pt.x, sy: pt.y, view };
    capture();
  };

  const onPointerMove = (event: ReactPointerEvent<SVGSVGElement>) => {
    const pt = pointFromEvent(event);
    const [wx, wy] = toW(pt.x, pt.y);
    setCursor({ x: wx, y: wy });

    if (event.pointerType === 'touch') {
      activePointersRef.current.set(event.pointerId, pt);
    }

    const pinch = pinchRef.current;
    if (pinch) {
      const p1 = activePointersRef.current.get(pinch.pointerIds[0]);
      const p2 = activePointersRef.current.get(pinch.pointerIds[1]);
      if (p1 && p2) {
        const dist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
        if (pinch.startDist > 1e-6 && dist > 1e-6) {
          const zoom = clamp(pinch.startView.zoom * (dist / pinch.startDist), 4, 420);
          const mid = { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 };
          const wx0 = pinch.startView.cx + (pinch.startMid.x - size.w / 2) / pinch.startView.zoom;
          const wy0 = pinch.startView.cy - (pinch.startMid.y - size.h / 2) / pinch.startView.zoom;
          setView({
            zoom,
            cx: wx0 - (mid.x - size.w / 2) / zoom,
            cy: wy0 + (mid.y - size.h / 2) / zoom,
          });
        }
        setHover(null);
        return;
      }
    }

    const touch = touchRef.current;
    if (touch && touch.pointerId === event.pointerId) {
      const dist = Math.hypot(pt.x - touch.startX, pt.y - touch.startY);
      if (!touch.moved && dist > 8) {
        touch.moved = true;
        setHover(null);
        dragRef.current = { type: 'pan', sx: touch.startX, sy: touch.startY, view };
      }
      if (!touch.moved) {
        const x = projectOnElement(touch.element, wx, wy);
        if (x !== null) {
          const qx = Math.round(x * 100) / 100;
          if (qx !== touch.x) {
            touch.x = qx;
            setHover({ element: touch.element, x: qx, sx: pt.x, sy: pt.y });
          } else if (hover && (Math.abs(hover.sx - pt.x) > 1 || Math.abs(hover.sy - pt.y) > 1)) {
            setHover({ ...hover, sx: pt.x, sy: pt.y });
          }
        }
        return;
      }
    }

    if (draft) {
      setDraft({ ...draft, cursor: { x: wx, y: wy }, target: hitNode(pt.x, pt.y) });
    }

    const drag = dragRef.current;
    if (!drag && tool === 'select' && event.pointerType !== 'touch') {
      const elId = hitElement(pt.x, pt.y);
      if (elId === null) {
        if (hover !== null) setHover(null);
      } else {
        const x = projectOnElement(elId, wx, wy);
        if (x !== null) {
          const qx = Math.round(x * 100) / 100;
          if (!hover || hover.element !== elId || hover.x !== qx) {
            setHover({ element: elId, x: qx, sx: pt.x, sy: pt.y });
          } else if (Math.abs(hover.sx - pt.x) > 1 || Math.abs(hover.sy - pt.y) > 1) {
            setHover({ ...hover, sx: pt.x, sy: pt.y });
          }
        }
      }
    } else if (hover !== null && event.pointerType !== 'touch') {
      setHover(null);
    }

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
    if (event.pointerType === 'touch') activePointersRef.current.delete(event.pointerId);
    const pinch = pinchRef.current;
    if (pinch && (pinch.pointerIds[0] === event.pointerId || pinch.pointerIds[1] === event.pointerId)) {
      pinchRef.current = null;
      activePointersRef.current.clear();
      dragRef.current = null;
      if (svgRef.current?.hasPointerCapture(event.pointerId)) {
        svgRef.current.releasePointerCapture(event.pointerId);
      }
      return;
    }
    const touch = touchRef.current;
    if (touch && touch.pointerId === event.pointerId) {
      touchRef.current = null;
      dragRef.current = null;
      if (svgRef.current?.hasPointerCapture(event.pointerId)) {
        svgRef.current.releasePointerCapture(event.pointerId);
      }
      return;
    }
    dragRef.current = null;
    if (svgRef.current?.hasPointerCapture(event.pointerId)) {
      svgRef.current.releasePointerCapture(event.pointerId);
    }
  };

  const zoomBy = (factor: number) => {
    setHover(null);
    setView((current) => ({ ...current, zoom: clamp(current.zoom * factor, 4, 420) }));
  };

  // ───────────────────────────── drawing ─────────────────────────────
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
      </g>
    );
  })();

  const loadLayout = useMemo(() => {
    const seeds: LabelSeed[] = [];
    const distributedNodes: React.ReactNode[] = [];
    const pointNodes: React.ReactNode[] = [];
    const nodalNodes: React.ReactNode[] = [];
    if (!diagram.loads) return { distributedNodes, pointNodes, nodalNodes, seeds };
    const factorOf = (loadCase: string | undefined): number => loadFactors[loadCase ?? 'D'] ?? 0;
    const addTextSeed = (x: number, y: number, text: string, anchor: 'start' | 'middle' | 'end') => {
      const w = text.length * 6.2 + 8;
      const left = anchor === 'middle' ? x - w / 2 : anchor === 'end' ? x - w : x;
      seeds.push({ x: left - 2, y: y - 13, w: w + 4, h: 18 });
    };
    const addSegmentSeed = (x1: number, y1: number, x2: number, y2: number, pad = 4) => {
      seeds.push({
        x: Math.min(x1, x2) - pad,
        y: Math.min(y1, y2) - pad,
        w: Math.abs(x2 - x1) + pad * 2,
        h: Math.abs(y2 - y1) + pad * 2,
      });
    };
    const addBoxSeed = (x: number, y: number, w: number, h: number) => {
      seeds.push({ x, y, w, h });
    };
    const placeLoadLabel = (x: number, y: number, text: string, anchor: 'start' | 'middle' | 'end') => {
      const w = text.length * 6.2 + 8;
      const clampX = (cx: number) =>
        anchor === 'middle'
          ? clamp(cx, w / 2 + 4, size.w - w / 2 - 4)
          : anchor === 'end'
            ? clamp(cx, w + 4, size.w - 4)
            : clamp(cx, 4, size.w - w - 4);
      const clampY = (cy: number) => clamp(cy, 14, size.h - 8);
      const boxAt = (cx: number, cy: number): LabelSeed => {
        const left = anchor === 'middle' ? cx - w / 2 : anchor === 'end' ? cx - w : cx;
        return { x: left - 2, y: cy - 13, w: w + 4, h: 18 };
      };
      const obstacles = [...hudRects, ...seeds];
      const offsets: Array<[number, number]> = [
        [0, 0],
        [0, 18],
        [0, 36],
        [0, 54],
        [0, -18],
        [0, -36],
        [0, 72],
        [28, 0],
        [-28, 0],
        [28, 18],
        [-28, 18],
        [28, 36],
        [-28, 36],
      ];
      let best: { x: number; y: number; overlap: number } | null = null;
      for (const [dx, dy] of offsets) {
        const cx = clampX(x + dx);
        const cy = clampY(y + dy);
        const overlap = obstacles.reduce((sum, p) => sum + overlapArea(boxAt(cx, cy), p), 0);
        if (overlap === 0) return { x: cx, y: cy };
        if (!best || overlap < best.overlap) best = { x: cx, y: cy, overlap };
      }
      return best ?? { x: clampX(x), y: clampY(y) };
    };

    model.distributed_loads.forEach((dl, idx) => {
      const alpha = factorOf(loadCaseOf(dl));
      if (alpha === 0) return;
      const el = elementsById.get(dl.element);
      if (!el) return;
      const a = nodesById.get(el.i);
      const b = nodesById.get(el.j);
      if (!a || !b) return;
      const L = Math.hypot(b.x - a.x, b.y - a.y);
      if (L < 1e-9) return;
      const c = (b.x - a.x) / L;
      const s = (b.y - a.y) / L;
      const [g1raw, g2raw] = globalDistEnds(dl, c, s);
      const g1: [number, number] = [alpha * g1raw[0], alpha * g1raw[1]];
      const g2: [number, number] = [alpha * g2raw[0], alpha * g2raw[1]];
      const mags = [Math.hypot(g1[0], g1[1]), Math.hypot(g2[0], g2[1])];
      const maxMag = Math.max(mags[0], mags[1]);
      if (maxMag < 1e-9) return;
      const a0 = dl.a ?? 0;
      const b0 = dl.b ?? L;
      if (b0 - a0 < 1e-9) return;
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
        addSegmentSeed(tail.x, tail.y, px, py, 4);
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
      const fullLabel = `${label}${isLocal ? ' · محلی' : ''}${partial ? ` · ${fmt(a0, 1)}–${fmt(b0, 1)} m` : ''}`;
      const preferred = placeLoadLabel(mid.x, mid.y - 12, fullLabel, 'middle');
      const lx = preferred.x;
      const ly = preferred.y;
      addTextSeed(lx, ly, fullLabel, 'middle');
      distributedNodes.push(
        <g key={`dist-${idx}`}>
          <path d={tailPath} fill="none" stroke="var(--load)" strokeWidth={1.7} />
          {arrows}
          <text x={lx} y={ly} textAnchor="middle" className="load-label">
            {fullLabel}
          </text>
        </g>,
      );
    });

    (model.point_loads ?? []).forEach((pl, idx) => {
      const alpha = factorOf(loadCaseOf(pl));
      if (alpha === 0) return;
      const el = elementsById.get(pl.element);
      if (!el) return;
      const a = nodesById.get(el.i);
      const b = nodesById.get(el.j);
      if (!a || !b) return;
      const L = Math.hypot(b.x - a.x, b.y - a.y);
      if (L < 1e-9) return;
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
      if (mag < 1e-9) return;
      const wx = a.x + c * pl.a;
      const wy = a.y + s * pl.a;
      const p = toS(wx, wy);
      const dir = { x: gx / mag, y: -gy / mag };
      const len = 44;
      const tail = { x: p.x - dir.x * len, y: p.y - dir.y * len };
      const label = `${fmt(mag, 1)} kN`;
      addSegmentSeed(tail.x, tail.y, p.x, p.y, 4);
      addBoxSeed(p.x - 5, p.y - 5, 10, 10);
      const preferred = placeLoadLabel(tail.x, tail.y - 12, label, 'middle');
      const lx = preferred.x;
      const ly = preferred.y;
      addTextSeed(lx, ly, label, 'middle');
      pointNodes.push(
        <g key={`pl-${idx}`}>
          <Arrow x1={tail.x} y1={tail.y} x2={p.x} y2={p.y} head={8} width={1.7} />
          <circle cx={p.x} cy={p.y} r={3} className="point-load-dot" />
          <text x={lx} y={ly} textAnchor="middle" className="load-label">
            {label}
          </text>
        </g>,
      );
    });

    model.nodal_loads.forEach((load, idx) => {
      const alpha = factorOf(loadCaseOf(load));
      if (alpha === 0) return;
      const node = nodesById.get(load.node);
      if (!node) return;
      const fx = alpha * load.fx;
      const fy = alpha * load.fy;
      const mz = alpha * load.mz;
      const p = toS(node.x, node.y);
      const items: React.ReactNode[] = [];
      const margin = 8;
      if (Math.abs(fx) > 1e-9) {
        const sign = Math.sign(fx);
        const avail = sign > 0 ? p.x - margin : size.w - margin - p.x;
        const length = clamp(avail - 8, 10, 42);
        const label = `${fmt(Math.abs(fx), 1)} kN`;
        addSegmentSeed(p.x - sign * length, p.y, p.x - sign * 6, p.y, 4);
        const preferred = placeLoadLabel(p.x - sign * (length + 8), p.y - 12, label, 'middle');
        const lx = preferred.x;
        const ly = preferred.y;
        addTextSeed(lx, ly, label, 'middle');
        items.push(
          <Arrow key="fx" x1={p.x - sign * length} y1={p.y} x2={p.x - sign * 6} y2={p.y} />,
          <text key="fx-l" x={lx} y={ly} textAnchor="middle" className="load-label">
            {label}
          </text>,
        );
      }
      if (Math.abs(fy) > 1e-9) {
        const sign = Math.sign(fy);
        const avail = sign > 0 ? size.h - margin - p.y : p.y - margin;
        const length = clamp(avail - 8, 10, 42);
        const label = `${fmt(Math.abs(fy), 1)} kN`;
        const labelW = label.length * 6.2 + 8;
        const preferRight = p.x + 8 + labelW <= size.w - 4;
        addSegmentSeed(p.x, p.y + sign * length, p.x, p.y + sign * 6, 4);
        const preferred = placeLoadLabel(
          preferRight ? p.x + 8 : p.x - 8,
          p.y + sign * (length + 12),
          label,
          preferRight ? 'start' : 'end',
        );
        const lx = preferred.x;
        const ly = preferred.y;
        addTextSeed(lx, ly, label, preferRight ? 'start' : 'end');
        items.push(
          <Arrow key="fy" x1={p.x} y1={p.y + sign * length} x2={p.x} y2={p.y + sign * 6} />,
          <text key="fy-l" x={lx} y={ly} textAnchor={preferRight ? 'start' : 'end'} className="load-label">
            {label}
          </text>,
        );
      }
      if (Math.abs(mz) > 1e-9) {
        const label = `${fmt(Math.abs(mz), 1)} kN·m`;
        const labelW = label.length * 6.2 + 8;
        const preferRight = p.x + 22 + labelW <= size.w - 4;
        addBoxSeed(p.x - 20, p.y - 20, 40, 40);
        const preferred = placeLoadLabel(
          preferRight ? p.x + 22 : p.x - 22,
          p.y + 22,
          label,
          preferRight ? 'start' : 'end',
        );
        const lx = preferred.x;
        const ly = preferred.y;
        addTextSeed(lx, ly, label, preferRight ? 'start' : 'end');
        items.push(
          <MomentArrow key="mz" x={p.x} y={p.y} value={mz} />,
          <text key="mz-l" x={lx} y={ly} textAnchor={preferRight ? 'start' : 'end'} className="load-label">
            {label}
          </text>,
        );
      }
      nodalNodes.push(<g key={`load-${idx}`}>{items}</g>);
    });

    return { distributedNodes, pointNodes, nodalNodes, seeds };
  }, [
    diagram.loads,
    elementsById,
    loadFactors,
    model.distributed_loads,
    model.nodal_loads,
    model.point_loads,
    nodesById,
    hudRects,
    size.h,
    size.w,
    toS,
  ]);

  const activeDiagramKinds = useMemo<Array<{ kind: DiagramKind; max: number }>>(() => {
    const showEnvelope = envelope !== null && viewSource === 'envelope';
    const active: Array<{ kind: DiagramKind; max: number }> = [];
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
        if (maxAbs > 1e-9) active.push({ kind, max: maxAbs });
      }
    } else if (result) {
      if (diagram.moment && result.maxMoment > 1e-9) active.push({ kind: 'moment', max: result.maxMoment });
      if (diagram.shear && result.maxShear > 1e-9) active.push({ kind: 'shear', max: result.maxShear });
      if (diagram.axial && result.maxAxial > 1e-9) active.push({ kind: 'axial', max: result.maxAxial });
    }
    return active;
  }, [diagram, envelope, result, viewSource]);

  const diagramLineSeeds = useMemo<LabelSeed[]>(() => {
    const seeds: LabelSeed[] = [];
    const addSegment = (x1: number, y1: number, x2: number, y2: number, pad = 3) => {
      seeds.push({
        x: Math.min(x1, x2) - pad,
        y: Math.min(y1, y2) - pad,
        w: Math.abs(x2 - x1) + pad * 2,
        h: Math.abs(y2 - y1) + pad * 2,
      });
    };
    const addPolyline = (points: P[], maxSegments = 8) => {
      if (points.length < 2) return;
      const segments = Math.min(maxSegments, points.length - 1);
      for (let s = 0; s < segments; s += 1) {
        const i0 = Math.floor((s * (points.length - 1)) / segments);
        const i1 = Math.floor(((s + 1) * (points.length - 1)) / segments);
        if (i1 > i0) addSegment(points[i0].x, points[i0].y, points[i1].x, points[i1].y);
      }
    };
    const activeDiagrams = activeDiagramKinds;
    if (activeDiagrams.length === 0) return seeds;
    const ampMax = activeDiagrams.length <= 1 ? 54 : activeDiagrams.length === 2 ? 36 : 28;
    const diagramGap = 26;
    const showEnvelope = envelope !== null && viewSource === 'envelope';
    if (showEnvelope && envelope) {
      const displayEnvelope = full ? envelopeDisplayMembers(full, 121) : null;
      activeDiagrams.forEach((d, di) => {
        const base = di * (ampMax + diagramGap);
        for (let memberIndex = 0; memberIndex < envelope.members.length; memberIndex += 1) {
          const em = envelope.members[memberIndex];
          const displayEm = displayEnvelope?.[memberIndex] ?? em;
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
          for (const s of displayEm.stations) {
            const t = s.x / em.length;
            const bx = pa.x + (pb.x - pa.x) * t + perp.x * base;
            const by = pa.y + (pb.y - pa.y) * t + perp.y * base;
            const vmax = d.kind === 'moment' ? s.momentMax : d.kind === 'shear' ? s.shearMax : s.axialMax;
            const vmin = d.kind === 'moment' ? s.momentMin : d.kind === 'shear' ? s.shearMin : s.axialMin;
            maxPts.push({ x: bx + perp.x * (vmax / d.max) * ampMax, y: by + perp.y * (vmax / d.max) * ampMax });
            minPts.push({ x: bx + perp.x * (vmin / d.max) * ampMax, y: by + perp.y * (vmin / d.max) * ampMax });
          }
          addPolyline(maxPts);
          addPolyline(minPts);
        }
      });
      return seeds;
    }
    if (!result) return seeds;
    activeDiagrams.forEach((d, di) => {
      const base = di * (ampMax + diagramGap);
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
        if (base > 0) addSegment(baseA.x, baseA.y, baseB.x, baseB.y);
        addPolyline(pts);
      }
    });
    return seeds;
  }, [activeDiagramKinds, elementsById, envelope, full, nodesById, result, toS, viewSource]);

  const labelSeeds = useMemo(() => {
    const hard: LabelSeed[] = [...loadLayout.seeds, ...hudRects];
    const soft: LabelSeed[] = [...diagramLineSeeds];
    for (const n of model.nodes) {
      const p = toS(n.x, n.y);
      soft.push({ x: p.x + 7, y: p.y - 20, w: 16, h: 14 });
    }
    for (const el of model.elements) {
      const a = nodesById.get(el.i);
      const b = nodesById.get(el.j);
      if (!a || !b) continue;
      const pa = toS(a.x, a.y);
      const pb = toS(b.x, b.y);
      const len = Math.hypot(pb.x - pa.x, pb.y - pa.y) || 1;
      const ux = (pb.x - pa.x) / len;
      const uy = (pb.y - pa.y) / len;
      const mid = { x: (pa.x + pb.x) / 2, y: (pa.y + pb.y) / 2 };
      const lp = { x: mid.x - uy * 15, y: mid.y + ux * 15 };
      soft.push({ x: lp.x - 12, y: lp.y - 10, w: 24, h: 18 });
    }
    for (const sup of model.supports) {
      const n = nodesById.get(sup.node);
      if (!n) continue;
      const p = toS(n.x, n.y);
      const horizontalRoller = sup.ux && !sup.uy;
      hard.push({
        x: horizontalRoller ? p.x - 34 : p.x - 22,
        y: p.y - 8,
        w: horizontalRoller ? 56 : 44,
        h: 38,
      });
      if (Math.abs(sup.angle ?? 0) > 1e-9) hard.push({ x: p.x - 34, y: p.y - 34, w: 68, h: 68 });
      if ((sup.settle_ux ?? 0) !== 0 || (sup.settle_uy ?? 0) !== 0 || (sup.settle_rz ?? 0) !== 0) {
        hard.push({ x: p.x + 10, y: p.y - 14, w: 90, h: 40 });
      }
    }
    return { hard, soft };
  }, [diagramLineSeeds, hudRects, loadLayout.seeds, model.elements, model.nodes, model.supports, nodesById, toS]);

  const diagramNodes = useMemo(() => {
    const showEnvelope = envelope !== null && viewSource === 'envelope';
    const activeDiagrams = activeDiagramKinds;
    const ampMax = activeDiagrams.length <= 1 ? 54 : activeDiagrams.length === 2 ? 36 : 28;
    const diagramGap = 26;

    if (showEnvelope && envelope) {
      const displayEnvelope = full ? envelopeDisplayMembers(full, 121) : null;
      return activeDiagrams.map((d, di) => {
        const base = di * (ampMax + diagramGap);
        const paths: React.ReactNode[] = [];
        const candidates: LabelCandidate[] = [];
        for (let memberIndex = 0; memberIndex < envelope.members.length; memberIndex += 1) {
          const em = envelope.members[memberIndex];
          const displayEm = displayEnvelope?.[memberIndex] ?? em;
          const el = elementsById.get(em.element);
          if (!el) continue;
          const a = nodesById.get(el.i);
          const b = nodesById.get(el.j);
          if (!a || !b) continue;
          const pa = toS(a.x, a.y);
          const pb = toS(b.x, b.y);
          const len = Math.hypot(pb.x - pa.x, pb.y - pa.y) || 1;
          const perp = { x: -(pb.y - pa.y) / len, y: (pb.x - pa.x) / len };
          const dir = { x: (pb.x - pa.x) / len, y: (pb.y - pa.y) / len };
          const maxPts: P[] = [];
          const minPts: P[] = [];
          const maxVals: number[] = [];
          const minVals: number[] = [];
          let peakVal = 0;
          let peakIdx = 0;
          let peakWhich: 'max' | 'min' = 'max';
          let spanVal = 0;
          let spanIdx = 0;
          for (const s of em.stations) {
            const t = s.x / em.length;
            const bx = pa.x + (pb.x - pa.x) * t + perp.x * base;
            const by = pa.y + (pb.y - pa.y) * t + perp.y * base;
            const vmax = d.kind === 'moment' ? s.momentMax : d.kind === 'shear' ? s.shearMax : s.axialMax;
            const vmin = d.kind === 'moment' ? s.momentMin : d.kind === 'shear' ? s.shearMin : s.axialMin;
            maxVals.push(vmax);
            minVals.push(vmin);
            maxPts.push({ x: bx + perp.x * (vmax / d.max) * ampMax, y: by + perp.y * (vmax / d.max) * ampMax });
            minPts.push({ x: bx + perp.x * (vmin / d.max) * ampMax, y: by + perp.y * (vmin / d.max) * ampMax });
            const crit = criticalValue(vmax, vmin);
            if (Math.abs(crit) > Math.abs(peakVal)) {
              peakVal = crit;
              peakIdx = maxVals.length - 1;
              peakWhich = Math.abs(vmin) > Math.abs(vmax) ? 'min' : 'max';
            }
            if (d.kind === 'moment' && s.momentMax > spanVal) {
              spanVal = s.momentMax;
              spanIdx = maxVals.length - 1;
            }
          }
          if (Math.abs(peakVal) < 1e-12) continue;
          const color = DIAGRAM_COLORS[d.kind];
          const smoothMaxPts: P[] = [];
          const smoothMinPts: P[] = [];
          for (const s of displayEm.stations) {
            const t = s.x / em.length;
            const bx = pa.x + (pb.x - pa.x) * t + perp.x * base;
            const by = pa.y + (pb.y - pa.y) * t + perp.y * base;
            const vmax = d.kind === 'moment' ? s.momentMax : d.kind === 'shear' ? s.shearMax : s.axialMax;
            const vmin = d.kind === 'moment' ? s.momentMin : d.kind === 'shear' ? s.shearMin : s.axialMin;
            smoothMaxPts.push({ x: bx + perp.x * (vmax / d.max) * ampMax, y: by + perp.y * (vmax / d.max) * ampMax });
            smoothMinPts.push({ x: bx + perp.x * (vmin / d.max) * ampMax, y: by + perp.y * (vmin / d.max) * ampMax });
          }
          const poly = [
            ...smoothMaxPts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`),
            ...[...smoothMinPts].reverse().map((p) => `L ${p.x} ${p.y}`),
            'Z',
          ].join(' ');
          const lineMax = smoothMaxPts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ');
          const lineMin = smoothMinPts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ');
          paths.push(
            <g key={`env-${d.kind}-${em.element}`}>
              <path d={poly} fill={color} fillOpacity={0.12} stroke="none" />
              <path data-envelope-line="max" d={lineMax} fill="none" stroke={color} strokeWidth={1.9} strokeLinejoin="round" />
              <path data-envelope-line="min" d={lineMin} fill="none" stroke={color} strokeWidth={1.9} strokeLinejoin="round" strokeDasharray="5 3" />
            </g>,
          );
          const maxRange = Math.max(...maxVals) - Math.min(...maxVals);
          const minRange = Math.max(...minVals) - Math.min(...minVals);
          const constTol = 1e-9 * Math.max(1, Math.abs(peakVal));
          if (maxRange <= constTol && minRange <= constTol) {
            const midMax = maxVals[0];
            const midMin = minVals[0];
            const midVal = Math.abs(midMax) >= Math.abs(midMin) ? midMax : midMin;
            const ord = base + (midVal / d.max) * ampMax;
            const side = ord >= base ? 1 : -1;
            const midP = { x: (pa.x + pb.x) / 2 + perp.x * ord, y: (pa.y + pb.y) / 2 + perp.y * ord };
            candidates.push({
              x: midP.x + perp.x * side * 10,
              y: midP.y + perp.y * side * 10,
              text: Math.abs(midMax - midMin) <= constTol ? fmt(midMax, 1) : fmtRange(midMin, midMax, 1),
              color,
              priority: 0,
              node: null,
            });
            continue;
          }
          const addCandidate = (
            idx: number,
            which: 'max' | 'min',
            value: number,
            priority: number,
            along: 'start' | 'end' | 'none',
            node: number | null,
          ) => {
            if (Math.abs(value) < 1e-9) return;
            const p = which === 'max' ? maxPts[idx] : minPts[idx];
            const ord = base + (value / d.max) * ampMax;
            const side = ord >= base ? 1 : -1;
            const shift = along === 'start' ? -8 : along === 'end' ? 8 : 0;
            candidates.push({
              x: p.x + perp.x * side * 10 + dir.x * shift,
              y: p.y + perp.y * side * 10 + dir.y * shift,
              text: fmt(value, 1),
              color,
              priority,
              node,
            });
          };
          const last = maxVals.length - 1;
          const firstCrit = criticalValue(maxVals[0], minVals[0]);
          const firstWhich = Math.abs(minVals[0]) > Math.abs(maxVals[0]) ? 'min' : 'max';
          const lastCrit = criticalValue(maxVals[last], minVals[last]);
          const lastWhich = Math.abs(minVals[last]) > Math.abs(maxVals[last]) ? 'min' : 'max';
          addCandidate(0, firstWhich, firstCrit, 0, 'start', el.i);
          addCandidate(last, lastWhich, lastCrit, 0, 'end', el.j);
          if (peakIdx !== 0 && peakIdx !== last) addCandidate(peakIdx, peakWhich, peakVal, 1, 'none', null);
          if (
            d.kind === 'moment' &&
            spanVal > 1e-9 &&
            spanIdx !== 0 &&
            spanIdx !== last &&
            spanIdx !== peakIdx &&
            Math.abs(spanVal - peakVal) > 1e-9
          ) {
            addCandidate(spanIdx, 'max', spanVal, 2, 'none', null);
          }
        }
        const labels = placeDiagramLabels(candidates, size, labelSeeds.hard, labelSeeds.soft);
        return (
          <g key={d.kind} className="diagram-layer">
            {paths}
            {labels.map((l, i) => (
              <text key={`lbl-${i}`} x={l.x} y={l.y + 3.5} textAnchor="middle" className="diagram-label" fill={l.color}>
                {l.text}
              </text>
            ))}
          </g>
        );
      });
    }
    if (!result) return null;
    return activeDiagrams.map((d, di) => {
      const base = di * (ampMax + diagramGap);
      const paths: React.ReactNode[] = [];
      const candidates: LabelCandidate[] = [];
      for (const member of result.members) {
        if (member.kind === 'truss' && d.kind !== 'axial') continue;
        const el = elementsById.get(member.element);
        if (!el) continue;
        const a = nodesById.get(el.i);
        const b = nodesById.get(el.j);
        if (!a || !b) continue;
        const pa = toS(a.x, a.y);
        const pb = toS(b.x, b.y);
        const len = Math.hypot(pb.x - pa.x, pb.y - pa.y) || 1;
        const dir = { x: (pb.x - pa.x) / len, y: (pb.y - pa.y) / len };
        const perp = { x: Math.sin(member.angle), y: Math.cos(member.angle) };
        const valueOf = (s: { axial: number; shear: number; moment: number }) =>
          d.kind === 'moment' ? s.moment : d.kind === 'shear' ? s.shear : s.axial;
        let peakVal = 0;
        let peakIdx = 0;
        let spanVal = 0;
        let spanIdx = 0;
        for (let si = 0; si < member.stations.length; si += 1) {
          const s = member.stations[si];
          const value = valueOf(s);
          if (Math.abs(value) > Math.abs(peakVal)) {
            peakVal = value;
            peakIdx = si;
          }
          if (d.kind === 'moment' && s.moment > spanVal) {
            spanVal = s.moment;
            spanIdx = si;
          }
        }
        if (Math.abs(peakVal) < 1e-12) continue;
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
        paths.push(
          <g key={`${d.kind}-${member.element}`}>
            {base > 0 ? (
              <line x1={baseA.x} y1={baseA.y} x2={baseB.x} y2={baseB.y} stroke={color} strokeWidth={1} opacity={0.45} />
            ) : null}
            <path d={poly} fill={color} fillOpacity={0.14} stroke="none" />
            <path d={curve} fill="none" stroke={color} strokeWidth={2} strokeLinejoin="round" />
          </g>,
        );
        let minVal = Infinity;
        let maxVal = -Infinity;
        for (const s of member.stations) {
          const value = valueOf(s);
          minVal = Math.min(minVal, value);
          maxVal = Math.max(maxVal, value);
        }
        const constTol = 1e-9 * Math.max(1, Math.abs(peakVal));
        if (maxVal - minVal <= constTol) {
          const midVal = (minVal + maxVal) / 2;
          const ord = base + (midVal / d.max) * ampMax;
          const side = ord >= base ? 1 : -1;
          const midP = { x: (pa.x + pb.x) / 2 + perp.x * ord, y: (pa.y + pb.y) / 2 + perp.y * ord };
          candidates.push({
            x: midP.x + perp.x * side * 10,
            y: midP.y + perp.y * side * 10,
            text: fmt(midVal, 1),
            color,
            priority: 0,
            node: null,
          });
          continue;
        }
        const addCandidate = (
          idx: number,
          value: number,
          priority: number,
          along: 'start' | 'end' | 'none',
          node: number | null,
        ) => {
          if (Math.abs(value) < 1e-9) return;
          const p = pts[idx];
          const ord = base + (value / d.max) * ampMax;
          const side = ord >= base ? 1 : -1;
          const shift = along === 'start' ? -8 : along === 'end' ? 8 : 0;
          candidates.push({
            x: p.x + perp.x * side * 10 + dir.x * shift,
            y: p.y + perp.y * side * 10 + dir.y * shift,
            text: fmt(value, 1),
            color,
            priority,
            node,
          });
        };
        const last = member.stations.length - 1;
        addCandidate(0, valueOf(member.stations[0]), 0, 'start', el.i);
        addCandidate(last, valueOf(member.stations[last]), 0, 'end', el.j);
        if (peakIdx !== 0 && peakIdx !== last) addCandidate(peakIdx, peakVal, 1, 'none', null);
        if (
          d.kind === 'moment' &&
          spanVal > 1e-9 &&
          spanIdx !== 0 &&
          spanIdx !== last &&
          spanIdx !== peakIdx &&
          Math.abs(spanVal - peakVal) > 1e-9
        ) {
          addCandidate(spanIdx, spanVal, 2, 'none', null);
        }
      }
      const labels = placeDiagramLabels(candidates, size, labelSeeds.hard, labelSeeds.soft);
      return (
        <g key={d.kind} className="diagram-layer">
          {paths}
          {labels.map((l, i) => (
            <text key={`lbl-${i}`} x={l.x} y={l.y + 3.5} textAnchor="middle" className="diagram-label" fill={l.color}>
              {l.text}
            </text>
          ))}
        </g>
      );
    });
  }, [activeDiagramKinds, elementsById, envelope, full, labelSeeds, nodesById, result, size, toS, viewSource]);

  // deformed shape
  const maxDisp = result?.maxDisplacement ?? 0;
  const deformScale = maxDisp > 1e-12 ? 34 / view.zoom / maxDisp : 1;
  const deformedNodes = useMemo(
    () =>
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
        : null,
    [deformScale, diagram.deformed, maxDisp, model, result, toS],
  );

  const supportNodes = useMemo(
    () =>
      model.nodes
        .map((n) => ({ node: n, support: supportsByNode.get(n.id) }))
        .filter((item): item is { node: typeof item.node; support: FSupport } => Boolean(item.support))
        .map(({ node, support }) => {
          const p = toS(node.x, node.y);
          return <SupportGlyph key={`sup-${node.id}`} x={p.x} y={p.y} sup={support} />;
        }),
    [model.nodes, supportsByNode, toS],
  );

  const memberNodes = useMemo(
    () =>
      model.elements.map((el) => {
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
      }),
    [model.elements, nodesById, selection, toS],
  );

  const nodeMarks = useMemo(
    () =>
      model.nodes.map((n) => {
        const p = toS(n.x, n.y);
        const selected = selection?.kind === 'node' && selection.id === n.id;
        const hovered = draft?.target === n.id;
        const supported = supportsByNode.has(n.id);
        return (
          <g key={`node-${n.id}`} pointerEvents="none">
            {selected || hovered ? <circle cx={p.x} cy={p.y} r={11} className="node-halo" /> : null}
            {!supported ? (
              <circle
                cx={p.x}
                cy={p.y}
                r={selected ? 5.4 : 4.4}
                className={`node-dot ${selected ? 'is-selected' : ''} ${hovered ? 'is-hovered' : ''}`}
              />
            ) : null}
            <text x={p.x + 9} y={p.y - 9} className="node-label">
              {fmtInt(n.id)}
            </text>
          </g>
        );
      }),
    [draft?.target, model.nodes, selection, supportsByNode, toS],
  );

  const hoverInfo = useMemo(() => {
    if (!hover) return null;
    const el = elementsById.get(hover.element);
    if (!el) return null;
    if (result) {
      const member = result.members.find((m) => m.element === hover.element);
      if (!member) return null;
      const [axial, shear, moment] = internalForcesFromLoads(localEndForces(member), member.loads, hover.x);
      const disp = memberDisplacementAt(member, el, hover.x);
      return { kind: 'case' as const, element: hover.element, x: hover.x, moment, shear, axial, disp };
    }
    if (envelope && full) {
      const sources = full.combinations.length > 0 ? full.combinations : full.cases;
      let momentMin = Infinity;
      let momentMax = -Infinity;
      let shearMin = Infinity;
      let shearMax = -Infinity;
      let axialMin = Infinity;
      let axialMax = -Infinity;
      let disp = 0;
      let found = false;
      for (const cr of sources) {
        const member = cr.result.members.find((m) => m.element === hover.element);
        if (!member) continue;
        const [axial, shear, moment] = internalForcesFromLoads(localEndForces(member), member.loads, hover.x);
        momentMin = Math.min(momentMin, moment);
        momentMax = Math.max(momentMax, moment);
        shearMin = Math.min(shearMin, shear);
        shearMax = Math.max(shearMax, shear);
        axialMin = Math.min(axialMin, axial);
        axialMax = Math.max(axialMax, axial);
        disp = Math.max(disp, memberDisplacementAt(member, el, hover.x));
        found = true;
      }
      if (found) {
        return {
          kind: 'envelope' as const,
          element: hover.element,
          x: hover.x,
          momentMin,
          momentMax,
          shearMin,
          shearMax,
          axialMin,
          axialMax,
          disp,
        };
      }
    }
    return null;
  }, [elementsById, envelope, full, hover, result]);

  const hoverMarker = hover
    ? (() => {
        const el = elementsById.get(hover.element);
        if (!el) return null;
        const a = nodesById.get(el.i);
        const b = nodesById.get(el.j);
        if (!a || !b) return null;
        const pa = toS(a.x, a.y);
        const pb = toS(b.x, b.y);
        const length = Math.hypot(b.x - a.x, b.y - a.y);
        if (length < 1e-12) return null;
        const t = clamp(hover.x / length, 0, 1);
        const px = pa.x + (pb.x - pa.x) * t;
        const py = pa.y + (pb.y - pa.y) * t;
        return (
          <g>
            <line x1={pa.x} y1={pa.y} x2={pb.x} y2={pb.y} className="member-hover-line" />
            <circle cx={px} cy={py} r={4.2} className="hover-point" />
          </g>
        );
      })()
    : null;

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
      <span>x</span> {fmt(cursor.x, NUM_DECIMALS.coord)} <span className="muted-inline">m</span>
      <span className="coord-sep" />
      <span>y</span> {fmt(cursor.y, NUM_DECIMALS.coord)} <span className="muted-inline">m</span>
    </div>
  ) : null;

  const tools: Array<{ id: Tool; label: string; icon: React.ReactNode; hint: string; key: string }> = [
    { id: 'select', label: 'انتخاب', icon: <IconCursor size={16} />, hint: 'انتخاب و جابه‌جایی گره‌ها (V)', key: 'V' },
    { id: 'node', label: 'گره', icon: <IconNodeAdd size={16} />, hint: 'افزودن گره روی شبکه (N)', key: 'N' },
    { id: 'element', label: 'عضو', icon: <IconMember size={16} />, hint: 'اتصال دو گره با عضو جدید (E)', key: 'E' },
  ];

  const hasEnvelope = Boolean(envelope);
  const envelopeView = viewSource === 'envelope' && envelope !== null;
  const viewOptions = [
    ...sources.map((src) => ({
      value: src.name,
      label: `${src.kind === 'combination' ? 'ترکیب' : 'حالت'} · ${src.name}`,
    })),
    ...(hasEnvelope ? [{ value: 'envelope', label: 'پوش (max/min)' }] : []),
  ];
  const activeSource = sources.find((s) => s.name === viewSource);
  const hoverAxialTag = hoverInfo
    ? hoverInfo.kind === 'case'
      ? hoverInfo.axial < 0
        ? 'فشاری'
        : hoverInfo.axial > 0
          ? 'کششی'
          : 'صفر'
      : hoverInfo.axialMax < 0
        ? 'فشاری'
        : hoverInfo.axialMin > 0
          ? 'کششی'
          : 'فشاری/کششی'
    : '';
  const hoverMomentText = hoverInfo
    ? hoverInfo.kind === 'case'
      ? `${fmt(hoverInfo.moment, NUM_DECIMALS.moment)} kN·m`
      : `${fmtRange(hoverInfo.momentMin, hoverInfo.momentMax, NUM_DECIMALS.moment)} kN·m`
    : '';
  const hoverShearText = hoverInfo
    ? hoverInfo.kind === 'case'
      ? `${fmt(hoverInfo.shear, NUM_DECIMALS.force)} kN`
      : `${fmtRange(hoverInfo.shearMin, hoverInfo.shearMax, NUM_DECIMALS.force)} kN`
    : '';
  const hoverAxialText = hoverInfo
    ? hoverInfo.kind === 'case'
      ? `${fmt(hoverInfo.axial, NUM_DECIMALS.force)} kN`
      : `${fmtRange(hoverInfo.axialMin, hoverInfo.axialMax, NUM_DECIMALS.force)} kN`
    : '';

  return (
    <div className="stage">
      <div className="stage-canvas" ref={containerRef}>
      <svg
        ref={svgRef}
        className="stage-svg"
        width={size.w}
        height={size.h}
        viewBox={`0 0 ${size.w} ${size.h}`}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onPointerLeave={(event) => {
          if (event.pointerType === 'touch') return;
          setCursor(null);
          setHover(null);
        }}
        style={{ cursor: tool === 'select' ? (dragRef.current?.type === 'pan' ? 'grabbing' : 'default') : 'crosshair' }}
      >
        {grid}
        <g ref={contentRef} className="fit-content">
          {diagramNodes}
          {deformedNodes}
          {memberNodes}
          {supportNodes}
          {loadLayout.distributedNodes}
          {loadLayout.pointNodes}
          {loadLayout.nodalNodes}
          {nodeMarks}
        </g>
        {hoverMarker}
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
            aria-label={item.label}
            aria-pressed={tool === item.id}
            className={`tool-btn ${tool === item.id ? 'is-active' : ''}`}
            onClick={() => onToolChange(item.id)}
          >
            {item.icon}
            <span>{item.label}</span>
          </button>
        ))}
      </div>

      <div className="hud hud-diagrams" role="toolbar" aria-label="نمایش نمودارها">
        {(
          [
            ['moment', 'M', 'لنگر خمشی M', 'var(--moment)', 'لنگر خمشی'],
            ['shear', 'V', 'برش V', 'var(--shear)', 'نیروی برشی'],
            ['axial', 'N', 'محوری N', 'var(--axial)', 'نیروی محوری'],
            ['deformed', 'δ', 'تغییرشکل', 'var(--deformed)', 'شکل تغییرشکل‌یافته'],
            ['loads', 'بار', 'بارها', 'var(--load)', 'بارها'],
          ] as const
        ).map(([key, label, aria, tone, title]) => {
          const disabled = envelopeView && (key === 'deformed' || key === 'loads');
          const disabledTitle =
            key === 'deformed'
              ? 'در نمای پوش، شکل تغییرشکل نمایش داده نمی‌شود'
              : 'در نمای پوش، بارها نمایش داده نمی‌شوند';
          return (
            <button
              key={key}
              type="button"
              title={disabled ? disabledTitle : title}
              aria-label={disabled ? `${aria} — ${disabledTitle}` : aria}
              aria-pressed={diagram[key]}
              aria-disabled={disabled}
              disabled={disabled}
              className={`diagram-btn ${diagram[key] ? 'is-active' : ''} ${disabled ? 'is-disabled' : ''}`}
              style={{ '--diagram-tone': tone } as React.CSSProperties}
              onClick={() => {
                if (disabled) return;
                onDiagramChange({ ...diagram, [key]: !diagram[key] });
              }}
            >
              <span className="diagram-dot" />
              {label}
            </button>
          );
        })}
      </div>

      <div className="hud hud-zoom" role="toolbar" aria-label="کنترل بزرگ‌نمایی">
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

      {hoverInfo && hover && !compact ? (
        <div
          className="hover-card"
          style={{
            left: clamp(hover.sx + 14, 8, Math.max(8, size.w - 236)),
            top: clamp(hover.sy + 14, 8, Math.max(8, size.h - 150)),
          }}
        >
          <div className="hover-title">
            <span>عضو {fmtInt(hoverInfo.element)}</span>
            <span className="hover-x">x = {fmt(hoverInfo.x, NUM_DECIMALS.coord)} m</span>
          </div>
          <div className="hover-row">
            <span className="hover-key">M</span>
            <span className="hover-val">{hoverMomentText}</span>
          </div>
          <div className="hover-row">
            <span className="hover-key">V</span>
            <span className="hover-val">{hoverShearText}</span>
          </div>
          <div className="hover-row">
            <span className="hover-key">N</span>
            <span className="hover-val">
              {hoverAxialText}{' '}
              <span className="hover-tag">{hoverAxialTag}</span>
            </span>
          </div>
          <div className="hover-row">
            <span className="hover-key">δ</span>
            <span className="hover-val">
              {fmt(hoverInfo.disp * 1000, NUM_DECIMALS.dispMm)} mm
              {hoverInfo.kind === 'envelope' ? ' (بیشینه)' : ''}
            </span>
          </div>
        </div>
      ) : null}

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
          <strong>تحلیل انجام نشد</strong>
          <span>{error}</span>
        </div>
      ) : null}
      </div>

      {hoverInfo && hover && compact ? (
        <div className="hover-bar" role="region" aria-label="اطلاعات عضو انتخاب‌شده">
          <div className="hover-bar-main">
            <span className="hover-bar-title">
              عضو {fmtInt(hoverInfo.element)}
              <span className="hover-x">x = {fmt(hoverInfo.x, NUM_DECIMALS.coord)} m</span>
            </span>
            <span className="hover-bar-item">
              <span className="hover-key">M</span>
              <span className="hover-val">{hoverMomentText}</span>
            </span>
            <span className="hover-bar-item">
              <span className="hover-key">V</span>
              <span className="hover-val">{hoverShearText}</span>
            </span>
            <span className="hover-bar-item">
              <span className="hover-key">N</span>
              <span className="hover-val">{hoverAxialText}</span>
              <span className="hover-tag">{hoverAxialTag}</span>
            </span>
            <span className="hover-bar-item">
              <span className="hover-key">δ</span>
              <span className="hover-val">{fmt(hoverInfo.disp * 1000, NUM_DECIMALS.dispMm)} mm</span>
              {hoverInfo.kind === 'envelope' ? <span className="hover-tag">بیشینه</span> : null}
            </span>
          </div>
          <button
            type="button"
            className="hover-bar-close"
            aria-label="بستن کارت لمس"
            title="بستن"
            onClick={() => setHover(null)}
          >
            <IconClose size={14} />
          </button>
        </div>
      ) : null}
    </div>
  );
}
