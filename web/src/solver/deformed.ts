import { particularDisplacements, shapeFunctions } from './stiffness';
import type { FModel, MemberResult } from './types';

export interface Point {
  x: number;
  y: number;
}

/**
 * Sample the displaced shape of a member (world coordinates) for plotting.
 * `scale` multiplies the real displacements so that they become visible.
 */
export function deformedCurve(
  model: FModel,
  member: MemberResult,
  scale: number,
  segments = 28,
): Point[] {
  const el = model.elements.find((e) => e.id === member.element);
  if (!el) return [];
  const ni = model.nodes.find((n) => n.id === el.i);
  const nj = model.nodes.find((n) => n.id === el.j);
  if (!ni || !nj) return [];

  const L = member.length;
  const c = Math.cos(member.angle);
  const s = Math.sin(member.angle);
  const [uI, vI, tI, uJ, vJ, tJ] = member.localDisplacements;
  const out: Point[] = [];
  const n = Math.max(2, segments);
  for (let idx = 0; idx < n; idx += 1) {
    const xi = idx / (n - 1);
    let u: number;
    let v: number;
    if (member.kind === 'truss') {
      u = (1 - xi) * uI + xi * uJ;
      v = (1 - xi) * vI + xi * vJ;
    } else {
      const [n1, n2, n3, n4, n5, n6] = shapeFunctions(xi);
      u = n1 * uI + n4 * uJ;
      v = n2 * vI + n3 * L * tI + n5 * vJ + n6 * L * tJ;
      const [uP, vP] = particularDisplacements(member.loads, L, el.E, el.A, el.I, xi * L);
      u += uP;
      v += vP;
    }
    const dx = c * u - s * v;
    const dy = s * u + c * v;
    const p = xi;
    out.push({
      x: ni.x + p * (nj.x - ni.x) + scale * dx,
      y: ni.y + p * (nj.y - ni.y) + scale * dy,
    });
  }
  return out;
}
