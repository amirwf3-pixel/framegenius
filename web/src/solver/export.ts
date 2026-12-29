import { effectiveLoadCases, loadCaseOf } from './analyze';
import { particularDisplacements, shapeFunctions } from './stiffness';
import type {
  AnalysisResult,
  Envelope,
  Extreme,
  FDistributedLoad,
  FElement,
  FModel,
  FNode,
  FullAnalysis,
  MemberResult,
} from './types';

function num(value: number, digits = 6): string {
  let v = value;
  if (Math.abs(v) < 1e-12) v = 0;
  let text = v.toFixed(digits);
  if (text.includes('.')) text = text.replace(/0+$/, '').replace(/\.$/, '');
  return text === '' || text === '-0' ? '0' : text;
}

function csvCell(value: string | number): string {
  const text = String(value);
  if (/[",\n\r]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

function csv(header: string[], rows: Array<Array<string | number>>): string {
  const lines = [header.map(csvCell).join(',')];
  for (const row of rows) lines.push(row.map(csvCell).join(','));
  return lines.join('\n') + '\n';
}

function peaks(m: MemberResult): [number, number, number, number, number, number] {
  let maxM = -Infinity;
  let minM = Infinity;
  let maxV = -Infinity;
  let minV = Infinity;
  let maxN = -Infinity;
  let minN = Infinity;
  for (const s of m.stations) {
    if (s.moment > maxM) maxM = s.moment;
    if (s.moment < minM) minM = s.moment;
    if (s.shear > maxV) maxV = s.shear;
    if (s.shear < minV) minV = s.shear;
    if (s.axial > maxN) maxN = s.axial;
    if (s.axial < minN) minN = s.axial;
  }
  if (!Number.isFinite(maxM)) return [0, 0, 0, 0, 0, 0];
  return [maxM, minM, maxV, minV, maxN, minN];
}

export function membersCsv(full: FullAnalysis): string {
  const header = [
    'source',
    'kind',
    'element',
    'member_type',
    'length_m',
    'axial_i_kN',
    'shear_i_kN',
    'moment_i_kNm',
    'axial_j_kN',
    'shear_j_kN',
    'moment_j_kNm',
    'max_moment_kNm',
    'min_moment_kNm',
    'max_shear_kN',
    'min_shear_kN',
    'max_axial_kN',
    'min_axial_kN',
  ];
  const rows: Array<Array<string | number>> = [];
  for (const cr of full.results) {
    for (const m of cr.result.members) {
      const [maxM, minM, maxV, minV, maxN, minN] = peaks(m);
      rows.push([
        cr.name,
        cr.kind,
        m.element,
        m.kind,
        num(m.length, 4),
        num(m.axialI, 4),
        num(m.shearI, 4),
        num(m.momentI, 4),
        num(m.axialJ, 4),
        num(m.shearJ, 4),
        num(m.momentJ, 4),
        num(maxM, 4),
        num(minM, 4),
        num(maxV, 4),
        num(minV, 4),
        num(maxN, 4),
        num(minN, 4),
      ]);
    }
  }
  return csv(header, rows);
}

export function stationsCsv(full: FullAnalysis): string {
  const header = ['source', 'kind', 'element', 'x_m', 'axial_kN', 'shear_kN', 'moment_kNm'];
  const rows: Array<Array<string | number>> = [];
  for (const cr of full.results) {
    for (const m of cr.result.members) {
      for (const s of m.stations) {
        rows.push([cr.name, cr.kind, m.element, num(s.x, 5), num(s.axial, 4), num(s.shear, 4), num(s.moment, 4)]);
      }
    }
  }
  return csv(header, rows);
}

export function reactionsCsv(full: FullAnalysis): string {
  const header = ['source', 'kind', 'node', 'rx_kN', 'ry_kN', 'rm_kNm', 'ux_mm', 'uy_mm', 'rz_mrad'];
  const rows: Array<Array<string | number>> = [];
  for (const cr of full.results) {
    for (const n of cr.result.nodes) {
      if (n.restrained[0] || n.restrained[1] || n.restrained[2]) {
        rows.push([
          cr.name,
          cr.kind,
          n.node,
          num(n.rx, 4),
          num(n.ry, 4),
          num(n.rm, 4),
          num(n.ux * 1000, 5),
          num(n.uy * 1000, 5),
          num(n.rz * 1000, 5),
        ]);
      }
    }
  }
  return csv(header, rows);
}

export function displacementsCsv(full: FullAnalysis): string {
  const header = ['source', 'kind', 'node', 'ux_mm', 'uy_mm', 'rz_mrad'];
  const rows: Array<Array<string | number>> = [];
  for (const cr of full.results) {
    for (const n of cr.result.nodes) {
      rows.push([cr.name, cr.kind, n.node, num(n.ux * 1000, 5), num(n.uy * 1000, 5), num(n.rz * 1000, 5)]);
    }
  }
  return csv(header, rows);
}

export function envelopeCsv(full: FullAnalysis): string {
  const header = [
    'element',
    'length_m',
    'moment_max_kNm',
    'moment_max_x_m',
    'moment_max_source',
    'moment_min_kNm',
    'moment_min_x_m',
    'moment_min_source',
    'shear_max_kN',
    'shear_max_x_m',
    'shear_max_source',
    'shear_min_kN',
    'shear_min_x_m',
    'shear_min_source',
    'axial_max_kN',
    'axial_max_x_m',
    'axial_max_source',
    'axial_min_kN',
    'axial_min_x_m',
    'axial_min_source',
  ];
  const rows: Array<Array<string | number>> = [];
  for (const em of full.envelope.members) {
    const pair = (e: Extreme) => [num(e.value, 4), num(e.x ?? 0, 4), e.case];
    rows.push([
      em.element,
      num(em.length, 4),
      ...pair(em.momentMax),
      ...pair(em.momentMin),
      ...pair(em.shearMax),
      ...pair(em.shearMin),
      ...pair(em.axialMax),
      ...pair(em.axialMin),
    ]);
  }
  return csv(header, rows);
}

export function resultsCsv(full: FullAnalysis): Record<string, string> {
  return {
    'members.csv': membersCsv(full),
    'stations.csv': stationsCsv(full),
    'reactions.csv': reactionsCsv(full),
    'displacements.csv': displacementsCsv(full),
    'envelope.csv': envelopeCsv(full),
  };
}

// ─────────────────────────────── DXF ───────────────────────────────

export const DXF_LAYERS: Record<string, number> = {
  MODEL: 7,
  NODE: 3,
  SUPPORT: 5,
  LOAD: 1,
  DIAGRAM_M: 6,
  DIAGRAM_V: 30,
  DIAGRAM_N: 4,
  DEFORMED: 1,
  ENVELOPE: 94,
  TEXT: 7,
};

class DxfBuilder {
  private parts: string[] = [];

  private pair(code: number, value: string | number): void {
    this.parts.push(`${code}\n${value}\n`);
  }

  line(layer: string, x1: number, y1: number, x2: number, y2: number): void {
    this.pair(0, 'LINE');
    this.pair(8, layer);
    this.pair(10, x1.toFixed(6));
    this.pair(20, y1.toFixed(6));
    this.pair(30, '0.0');
    this.pair(11, x2.toFixed(6));
    this.pair(21, y2.toFixed(6));
    this.pair(31, '0.0');
  }

  polyline(layer: string, points: Array<[number, number]>, closed = false): void {
    if (points.length < 2) return;
    this.pair(0, 'POLYLINE');
    this.pair(8, layer);
    this.pair(66, 1);
    this.pair(70, closed ? 1 : 0);
    this.pair(10, '0.0');
    this.pair(20, '0.0');
    this.pair(30, '0.0');
    for (const [x, y] of points) {
      this.pair(0, 'VERTEX');
      this.pair(8, layer);
      this.pair(10, x.toFixed(6));
      this.pair(20, y.toFixed(6));
      this.pair(30, '0.0');
    }
    this.pair(0, 'SEQEND');
    this.pair(8, layer);
  }

  circle(layer: string, x: number, y: number, r: number): void {
    this.pair(0, 'CIRCLE');
    this.pair(8, layer);
    this.pair(10, x.toFixed(6));
    this.pair(20, y.toFixed(6));
    this.pair(30, '0.0');
    this.pair(40, r.toFixed(6));
  }

  text(layer: string, x: number, y: number, height: number, value: string, rotation = 0): void {
    const clean = value.replace(/[\n\r]/g, ' ');
    this.pair(0, 'TEXT');
    this.pair(8, layer);
    this.pair(10, x.toFixed(6));
    this.pair(20, y.toFixed(6));
    this.pair(30, '0.0');
    this.pair(40, height.toFixed(6));
    this.pair(1, clean);
    if (rotation !== 0) this.pair(50, rotation.toFixed(3));
  }

  build(layers: Record<string, number>): string {
    const out: string[] = [];
    out.push('0\nSECTION\n2\nHEADER\n9\n$ACADVER\n1\nAC1009\n9\n$INSUNITS\n70\n6\n0\nENDSEC\n');
    out.push('0\nSECTION\n2\nTABLES\n0\nTABLE\n2\nLAYER\n70\n');
    out.push(`${Object.keys(layers).length}\n`);
    for (const [name, color] of Object.entries(layers)) {
      out.push(`0\nLAYER\n2\n${name}\n70\n0\n62\n${color}\n6\nCONTINUOUS\n`);
    }
    out.push('0\nENDTAB\n0\nENDSEC\n');
    out.push('0\nSECTION\n2\nENTITIES\n');
    out.push(...this.parts);
    out.push('0\nENDSEC\n0\nEOF\n');
    return out.join('');
  }
}

function arrow(b: DxfBuilder, layer: string, x1: number, y1: number, x2: number, y2: number, head: number): void {
  b.line(layer, x1, y1, x2, y2);
  const dx = x2 - x1;
  const dy = y2 - y1;
  const length = Math.hypot(dx, dy) || 1;
  const ux = dx / length;
  const uy = dy / length;
  const px = -uy;
  const py = ux;
  const bx = x2 - ux * head;
  const by = y2 - uy * head;
  const w = head * 0.4;
  b.polyline(
    layer,
    [
      [x2, y2],
      [bx + px * w, by + py * w],
      [bx - px * w, by - py * w],
    ],
    true,
  );
}

function sourceFactors(model: FModel, source?: string): Map<string, number> {
  const out = new Map<string, number>();
  if (source === undefined) {
    for (const lc of effectiveLoadCases(model)) out.set(lc.name, 1);
    return out;
  }
  for (const lc of effectiveLoadCases(model)) {
    if (lc.name === source) {
      out.set(lc.name, 1);
      return out;
    }
  }
  for (const combo of model.combinations ?? []) {
    if (combo.name === source) {
      for (const [name, factor] of Object.entries(combo.factors)) out.set(name, factor);
      return out;
    }
  }
  return out;
}

function distGlobalEnds(dl: FDistributedLoad, c: number, s: number): [[number, number], [number, number]] {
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

function pointGlobal(fx: number, fy: number, c: number, s: number, axes: string | undefined): [number, number] {
  if ((axes ?? 'global') === 'local') return [c * fx - s * fy, s * fx + c * fy];
  return [fx, fy];
}

function supportGlyph(
  b: DxfBuilder,
  x: number,
  y: number,
  ux: boolean,
  uy: boolean,
  rz: boolean,
  angleDeg: number,
  scale: number,
): void {
  const rad = (angleDeg * Math.PI) / 180;
  const px = Math.cos(rad);
  const py = Math.sin(rad);
  const dx = Math.sin(rad);
  const dy = -Math.cos(rad);
  const w = 0.035 * scale;
  const h = 0.045 * scale;
  const tick = 0.015 * scale;
  const g = (u: number, v: number): [number, number] => [x + u * px + v * dx, y + u * py + v * dy];
  const baseLine = (v: number, half: number) => {
    const p1 = g(-half, v);
    const p2 = g(half, v);
    b.line('SUPPORT', p1[0], p1[1], p2[0], p2[1]);
    const n = 5;
    for (let i = 0; i < n; i += 1) {
      const u = -half + (2 * half * i) / (n - 1);
      const a = g(u, v);
      const c = g(u - tick, v + tick);
      b.line('SUPPORT', a[0], a[1], c[0], c[1]);
    }
  };
  if (ux && uy && rz) {
    baseLine(h, w * 1.4);
  } else if (ux && uy) {
    b.polyline('SUPPORT', [g(0, 0), g(-w, h), g(w, h)], true);
    baseLine(h, w * 1.5);
  } else if (uy) {
    b.polyline('SUPPORT', [g(0, 0), g(-w, h * 0.8), g(w, h * 0.8)], true);
    const r = 0.012 * scale;
    const c1 = g(-w * 0.5, h * 0.8 + r);
    const c2 = g(w * 0.5, h * 0.8 + r);
    b.circle('SUPPORT', c1[0], c1[1], r);
    b.circle('SUPPORT', c2[0], c2[1], r);
    baseLine(h * 0.8 + 2 * r, w * 1.5);
  } else if (ux) {
    b.polyline('SUPPORT', [g(0, 0), g(-h, -w), g(-h, w)], true);
    const a = g(-h - 0.02 * scale, -w * 1.4);
    const c = g(-h - 0.02 * scale, w * 1.4);
    b.line('SUPPORT', a[0], a[1], c[0], c[1]);
  }
}

export interface DxfOptions {
  result?: AnalysisResult | null;
  envelope?: Envelope | null;
  diagrams?: Array<'moment' | 'shear' | 'axial'>;
  includeDeformed?: boolean;
  includeLoads?: boolean;
  includeSupports?: boolean;
  source?: string;
  envelopeMode?: boolean;
}

/** Build an ASCII DXF (R12) drawing of the model, loads and diagrams. */
export function modelDxf(model: FModel, options: DxfOptions = {}): string {
  const {
    result = null,
    envelope = null,
    diagrams = ['moment'],
    includeDeformed = true,
    includeLoads = true,
    includeSupports = true,
    source,
    envelopeMode = false,
  } = options;
  const b = new DxfBuilder();
  if (model.nodes.length === 0) return b.build(DXF_LAYERS);
  const xs = model.nodes.map((n) => n.x);
  const ys = model.nodes.map((n) => n.y);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const span = Math.max(maxX - minX, maxY - minY, 1);
  const textH = Math.max(0.018 * span, 0.08);
  const nodeR = Math.max(0.012 * span, 0.05);
  const nodesById = new Map<number, FNode>(model.nodes.map((n) => [n.id, n]));
  const elementsById = new Map<number, FElement>(model.elements.map((e) => [e.id, e]));

  for (const el of model.elements) {
    const a = nodesById.get(el.i);
    const c = nodesById.get(el.j);
    if (!a || !c) continue;
    b.line('MODEL', a.x, a.y, c.x, c.y);
    const length = Math.hypot(c.x - a.x, c.y - a.y) || 1;
    const nx = -(c.y - a.y) / length;
    const ny = (c.x - a.x) / length;
    const mx = 0.5 * (a.x + c.x) + nx * 0.02 * span;
    const my = 0.5 * (a.y + c.y) + ny * 0.02 * span;
    b.text('TEXT', mx, my, textH * 0.85, `E${el.id}`);
  }
  for (const n of model.nodes) {
    b.circle('NODE', n.x, n.y, nodeR);
    b.text('TEXT', n.x + nodeR * 1.4, n.y + nodeR * 1.4, textH, `N${n.id}`);
  }

  if (includeSupports) {
    for (const sup of model.supports) {
      const node = nodesById.get(sup.node);
      if (!node) continue;
      supportGlyph(b, node.x, node.y, sup.ux, sup.uy, sup.rz, sup.angle ?? 0, span);
      const sux = sup.settle_ux ?? 0;
      const suy = sup.settle_uy ?? 0;
      const srz = sup.settle_rz ?? 0;
      if (Math.abs(sux) > 1e-12 || Math.abs(suy) > 1e-12 || Math.abs(srz) > 1e-12) {
        b.text(
          'SUPPORT',
          node.x + 0.03 * span,
          node.y - 0.06 * span,
          textH * 0.8,
          `settle ux=${(sux * 1000).toFixed(1)} uy=${(suy * 1000).toFixed(1)} mm`,
        );
      }
    }
  }

  if (includeLoads) {
    const factors = sourceFactors(model, source);
    const arrowLen = 0.075 * span;
    const head = Math.max(0.012 * span, 0.05);
    for (const load of model.nodal_loads) {
      const alpha = factors.get(loadCaseOf(load)) ?? 0;
      if (alpha === 0) continue;
      const node = nodesById.get(load.node);
      if (!node) continue;
      const fx = alpha * load.fx;
      const fy = alpha * load.fy;
      const mz = alpha * load.mz;
      if (Math.abs(fx) > 1e-9) {
        const sign = fx > 0 ? 1 : -1;
        arrow(b, 'LOAD', node.x - sign * arrowLen, node.y, node.x - sign * head * 0.5, node.y, head);
        b.text('LOAD', node.x - sign * (arrowLen + 0.01 * span), node.y + 0.01 * span, textH, `${Math.abs(fx).toFixed(1)} kN`);
      }
      if (Math.abs(fy) > 1e-9) {
        const sign = fy > 0 ? 1 : -1;
        arrow(b, 'LOAD', node.x, node.y - sign * arrowLen, node.x, node.y - sign * head * 0.5, head);
        b.text('LOAD', node.x + 0.012 * span, node.y - sign * (arrowLen + 0.01 * span), textH, `${Math.abs(fy).toFixed(1)} kN`);
      }
      if (Math.abs(mz) > 1e-9) {
        const r = 0.03 * span;
        const pts: Array<[number, number]> = [];
        for (let i = 0; i < 13; i += 1) {
          const t = (i * Math.PI) / 8;
          pts.push([node.x + r * Math.cos(t), node.y + r * Math.sin(t)]);
        }
        b.polyline('LOAD', pts);
        b.text('LOAD', node.x + r * 1.2, node.y + r * 1.2, textH, `${Math.abs(mz).toFixed(1)} kN.m`);
      }
    }
    for (const dl of model.distributed_loads) {
      const alpha = factors.get(loadCaseOf(dl)) ?? 0;
      if (alpha === 0) continue;
      const elDl = elementsById.get(dl.element);
      if (!elDl) continue;
      const a = nodesById.get(elDl.i);
      const c = nodesById.get(elDl.j);
      if (!a || !c) continue;
      const length = Math.hypot(c.x - a.x, c.y - a.y) || 1;
      const ex = (c.x - a.x) / length;
      const ey = (c.y - a.y) / length;
      const a0 = dl.a ?? 0;
      const b0 = dl.b ?? length;
      if (b0 <= a0) continue;
      const [g1raw, g2raw] = distGlobalEnds(dl, ex, ey);
      const g1: [number, number] = [alpha * g1raw[0], alpha * g1raw[1]];
      const g2: [number, number] = [alpha * g2raw[0], alpha * g2raw[1]];
      const mags = [Math.hypot(g1[0], g1[1]), Math.hypot(g2[0], g2[1])];
      const maxMag = Math.max(mags[0], mags[1]);
      if (maxMag < 1e-9) continue;
      const count = 5;
      const tails: Array<[number, number]> = [];
      for (let i = 0; i < count; i += 1) {
        const t = a0 + ((b0 - a0) * i) / (count - 1);
        const px = a.x + ex * t;
        const py = a.y + ey * t;
        const frac = i / (count - 1);
        const gx = g1[0] + (g2[0] - g1[0]) * frac;
        const gy = g1[1] + (g2[1] - g1[1]) * frac;
        const mag = Math.hypot(gx, gy);
        if (mag < 1e-9) {
          tails.push([px, py]);
          continue;
        }
        const alen = (arrowLen * mag) / maxMag;
        const tx = px - (gx / mag) * alen;
        const ty = py - (gy / mag) * alen;
        tails.push([tx, ty]);
        arrow(b, 'LOAD', tx, ty, px, py, head * 0.8);
      }
      b.polyline('LOAD', tails);
      const mid = tails[Math.floor(tails.length / 2)];
      const label =
        Math.abs(mags[0] - mags[1]) < 1e-6
          ? `${mags[0].toFixed(1)} kN/m`
          : `${mags[0].toFixed(1)}->${mags[1].toFixed(1)} kN/m`;
      b.text('LOAD', mid[0], mid[1] + 0.012 * span, textH, label);
    }
    for (const pl of model.point_loads ?? []) {
      const alpha = factors.get(loadCaseOf(pl)) ?? 0;
      if (alpha === 0) continue;
      const elPl = elementsById.get(pl.element);
      if (!elPl) continue;
      const a = nodesById.get(elPl.i);
      const c = nodesById.get(elPl.j);
      if (!a || !c) continue;
      const length = Math.hypot(c.x - a.x, c.y - a.y) || 1;
      const ex = (c.x - a.x) / length;
      const ey = (c.y - a.y) / length;
      const [gx0, gy0] = pointGlobal(pl.fx, pl.fy, ex, ey, pl.axes);
      const gx = gx0 * alpha;
      const gy = gy0 * alpha;
      const mag = Math.hypot(gx, gy);
      if (mag < 1e-9) continue;
      const px = a.x + ex * pl.a;
      const py = a.y + ey * pl.a;
      const tx = px - (gx / mag) * arrowLen;
      const ty = py - (gy / mag) * arrowLen;
      arrow(b, 'LOAD', tx, ty, px, py, head);
      b.text('LOAD', tx, ty + 0.012 * span, textH, `P=${mag.toFixed(1)} kN`);
    }
  }

  const diagramLayers: Record<string, string> = { moment: 'DIAGRAM_M', shear: 'DIAGRAM_V', axial: 'DIAGRAM_N' };
  const diagramLabels: Record<string, string> = { moment: 'M', shear: 'V', axial: 'N' };
  const amp = 0.11 * span;
  if (envelopeMode && envelope) {
    let maxAbs = 0;
    for (const em of envelope.members) {
      for (const s of em.stations) {
        maxAbs = Math.max(
          maxAbs,
          Math.abs(s.momentMin),
          Math.abs(s.momentMax),
          Math.abs(s.shearMin),
          Math.abs(s.shearMax),
          Math.abs(s.axialMin),
          Math.abs(s.axialMax),
        );
      }
    }
    if (maxAbs > 1e-12) {
      diagrams.forEach((kind, di) => {
        if (!diagramLayers[kind]) return;
        const base = 0.04 * span + di * 0.15 * span;
        for (const em of envelope.members) {
          const elEnv = elementsById.get(em.element);
          if (!elEnv) continue;
          const a = nodesById.get(elEnv.i);
          const c = nodesById.get(elEnv.j);
          if (!a || !c) continue;
          const length = Math.hypot(c.x - a.x, c.y - a.y) || 1;
          const ex = (c.x - a.x) / length;
          const ey = (c.y - a.y) / length;
          const nx = -ey;
          const ny = ex;
          const maxPts: Array<[number, number]> = [];
          const minPts: Array<[number, number]> = [];
          for (const st of em.stations) {
            const t = st.x;
            const bx = a.x + ex * t + nx * base;
            const by = a.y + ey * t + ny * base;
            const vmax = kind === 'moment' ? st.momentMax : kind === 'shear' ? st.shearMax : st.axialMax;
            const vmin = kind === 'moment' ? st.momentMin : kind === 'shear' ? st.shearMin : st.axialMin;
            maxPts.push([bx + (nx * vmax) / maxAbs * amp, by + (ny * vmax) / maxAbs * amp]);
            minPts.push([bx + (nx * vmin) / maxAbs * amp, by + (ny * vmin) / maxAbs * amp]);
          }
          b.polyline('ENVELOPE', maxPts);
          b.polyline('ENVELOPE', minPts);
          const mid = maxPts[Math.floor(maxPts.length / 2)];
          b.text('ENVELOPE', mid[0], mid[1] + 0.01 * span, textH * 0.85, `${diagramLabels[kind]} env`);
        }
      });
    }
  } else if (result) {
    diagrams.forEach((kind, di) => {
      if (!diagramLayers[kind]) return;
      const layer = diagramLayers[kind];
      let maxAbs = 0;
      for (const m of result.members) {
        for (const s of m.stations) maxAbs = Math.max(maxAbs, Math.abs(s[kind]));
      }
      if (maxAbs <= 1e-12) return;
      const base = 0.04 * span + di * 0.15 * span;
      for (const m of result.members) {
        const elM = elementsById.get(m.element);
        if (!elM) continue;
        const a = nodesById.get(elM.i);
        const c = nodesById.get(elM.j);
        if (!a || !c) continue;
        const length = Math.hypot(c.x - a.x, c.y - a.y) || 1;
        const ex = (c.x - a.x) / length;
        const ey = (c.y - a.y) / length;
        const nx = -ey;
        const ny = ex;
        const ptsDiag: Array<[number, number]> = [];
        const basePts: Array<[number, number]> = [];
        let peakVal = 0;
        let peakPt: [number, number] = [a.x, a.y];
        for (const s of m.stations) {
          const t = s.x;
          const bx = a.x + ex * t + nx * base;
          const by = a.y + ey * t + ny * base;
          basePts.push([bx, by]);
          const val = s[kind];
          const px = bx + (nx * val) / maxAbs * amp;
          const py = by + (ny * val) / maxAbs * amp;
          ptsDiag.push([px, py]);
          if (Math.abs(val) > Math.abs(peakVal)) {
            peakVal = val;
            peakPt = [px, py];
          }
        }
        b.polyline(layer, basePts);
        b.polyline(layer, ptsDiag);
        b.text(layer, peakPt[0], peakPt[1] + 0.01 * span, textH * 0.85, `${diagramLabels[kind]}=${peakVal.toFixed(1)}`);
      }
    });
  }

  if (includeDeformed && result && result.maxDisplacement > 1e-12) {
    const deformScale = (0.06 * span) / result.maxDisplacement;
    for (const m of result.members) {
      const elDef = elementsById.get(m.element);
      if (!elDef) continue;
      const a = nodesById.get(elDef.i);
      const c = nodesById.get(elDef.j);
      if (!a || !c) continue;
      const L = m.length;
      const ex = (c.x - a.x) / L;
      const ey = (c.y - a.y) / L;
      const [uI, vI, tI, uJ, vJ, tJ] = m.localDisplacements;
      const ptsDef: Array<[number, number]> = [];
      const segments = 20;
      for (let idx = 0; idx <= segments; idx += 1) {
        const xi = idx / segments;
        let u: number;
        let v: number;
        if (m.kind === 'truss') {
          u = (1 - xi) * uI + xi * uJ;
          v = (1 - xi) * vI + xi * vJ;
        } else {
          const [n1, n2, n3, n4, n5, n6] = shapeFunctions(xi);
          u = n1 * uI + n4 * uJ;
          v = n2 * vI + n3 * L * tI + n5 * vJ + n6 * L * tJ;
          const [uP, vP] = particularDisplacements(m.loads, L, elDef.E, elDef.A, elDef.I, xi * L);
          u += uP;
          v += vP;
        }
        const wx = a.x + xi * (c.x - a.x) + deformScale * (ex * u - ey * v);
        const wy = a.y + xi * (c.y - a.y) + deformScale * (ey * u + ex * v);
        ptsDef.push([wx, wy]);
      }
      b.polyline('DEFORMED', ptsDef);
    }
  }

  return b.build(DXF_LAYERS);
}

export function memberPeaks(m: MemberResult): [number, number, number, number, number, number] {
  return peaks(m);
}
