import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import { analyzeFull } from './analyze';
import type { AnalysisResult, Envelope, FModel } from './types';

interface BenchmarkExpect {
  nodes?: Array<{ id: number; ux?: number | null; uy?: number | null; rz?: number | null }>;
  reactions?: Array<{ node: number; rx?: number; ry?: number; rm?: number }>;
  member_moments?: Array<{ element: number; moment_i?: number; moment_j?: number }>;
  member_axial?: Array<{ element: number; axial_i?: number; axial_j?: number }>;
  member_shears?: Array<{ element: number; shear_i?: number; shear_j?: number }>;
  member_extrema?: Array<{
    element: number;
    moment_max?: number;
    moment_min?: number;
    moment_max_x?: number;
    moment_min_x?: number;
    shear_max?: number;
    shear_min?: number;
    axial_max?: number;
    axial_min?: number;
  }>;
  max_moment?: number;
  max_shear?: number;
  max_axial?: number;
  max_displacement?: number;
  max_rotation?: number;
  cases?: Record<string, BenchmarkExpect>;
  combinations?: Record<string, BenchmarkExpect>;
  envelope?: Record<string, number | string | null>;
}

interface BenchmarkFile {
  name: string;
  reference: string;
  tolerance?: number;
  model: FModel;
  expect: BenchmarkExpect;
}

const here = dirname(fileURLToPath(import.meta.url));
const benchmarkDir = resolve(here, '../../../benchmarks');
const files = readdirSync(benchmarkDir)
  .filter((name) => name.endsWith('.json'))
  .sort();

const close = (actual: number, expected: number, tol: number): boolean =>
  Math.abs(actual - expected) <= tol * Math.max(1, Math.abs(expected));

function checkExpect(result: AnalysisResult, exp: BenchmarkExpect, tol: number): void {
  const nodes = new Map(result.nodes.map((n) => [n.node, n]));
  const members = new Map(result.members.map((m) => [m.element, m]));

  for (const item of exp.nodes ?? []) {
    const node = nodes.get(item.id);
    expect(node, `node ${item.id}`).toBeDefined();
    if (!node) continue;
    for (const key of ['ux', 'uy', 'rz'] as const) {
      const expected = item[key];
      if (expected !== undefined && expected !== null) {
        expect(close(node[key], expected, tol), `node ${item.id} ${key} = ${node[key]} vs ${expected}`).toBe(true);
      }
    }
  }

  for (const item of exp.reactions ?? []) {
    const node = nodes.get(item.node);
    expect(node, `reaction node ${item.node}`).toBeDefined();
    if (!node) continue;
    for (const key of ['rx', 'ry', 'rm'] as const) {
      const expected = item[key];
      if (expected !== undefined) {
        expect(close(node[key], expected, tol), `reaction ${item.node} ${key} = ${node[key]} vs ${expected}`).toBe(true);
      }
    }
  }

  for (const item of exp.member_moments ?? []) {
    const member = members.get(item.element);
    expect(member, `member ${item.element}`).toBeDefined();
    if (!member) continue;
    if (item.moment_i !== undefined) {
      expect(close(member.momentI, item.moment_i, tol), `member ${item.element} Mi = ${member.momentI} vs ${item.moment_i}`).toBe(true);
    }
    if (item.moment_j !== undefined) {
      expect(close(member.momentJ, item.moment_j, tol), `member ${item.element} Mj = ${member.momentJ} vs ${item.moment_j}`).toBe(true);
    }
  }

  for (const item of exp.member_axial ?? []) {
    const member = members.get(item.element);
    expect(member, `member ${item.element}`).toBeDefined();
    if (!member) continue;
    if (item.axial_i !== undefined) {
      expect(close(member.axialI, item.axial_i, tol), `member ${item.element} Ni = ${member.axialI} vs ${item.axial_i}`).toBe(true);
    }
    if (item.axial_j !== undefined) {
      expect(close(member.axialJ, item.axial_j, tol), `member ${item.element} Nj = ${member.axialJ} vs ${item.axial_j}`).toBe(true);
    }
  }

  for (const item of exp.member_shears ?? []) {
    const member = members.get(item.element);
    expect(member, `member ${item.element}`).toBeDefined();
    if (!member) continue;
    if (item.shear_i !== undefined) {
      expect(close(member.shearI, item.shear_i, tol), `member ${item.element} Vi = ${member.shearI} vs ${item.shear_i}`).toBe(true);
    }
    if (item.shear_j !== undefined) {
      expect(close(member.shearJ, item.shear_j, tol), `member ${item.element} Vj = ${member.shearJ} vs ${item.shear_j}`).toBe(true);
    }
  }

  for (const item of exp.member_extrema ?? []) {
    const member = members.get(item.element);
    expect(member, `member ${item.element}`).toBeDefined();
    if (!member) continue;
    const moments = member.stations.map((s) => s.moment);
    const shears = member.stations.map((s) => s.shear);
    const axials = member.stations.map((s) => s.axial);
    if (item.moment_max !== undefined) {
      expect(close(Math.max(...moments), item.moment_max, tol), `member ${item.element} moment_max`).toBe(true);
    }
    if (item.moment_min !== undefined) {
      expect(close(Math.min(...moments), item.moment_min, tol), `member ${item.element} moment_min`).toBe(true);
    }
    if (item.moment_max_x !== undefined) {
      const peak = member.stations.reduce((a, b) => (b.moment > a.moment ? b : a));
      expect(close(peak.x, item.moment_max_x, tol), `member ${item.element} moment_max_x = ${peak.x} vs ${item.moment_max_x}`).toBe(true);
    }
    if (item.moment_min_x !== undefined) {
      const trough = member.stations.reduce((a, b) => (b.moment < a.moment ? b : a));
      expect(close(trough.x, item.moment_min_x, tol), `member ${item.element} moment_min_x = ${trough.x} vs ${item.moment_min_x}`).toBe(true);
    }
    if (item.shear_max !== undefined) {
      expect(close(Math.max(...shears), item.shear_max, tol), `member ${item.element} shear_max`).toBe(true);
    }
    if (item.shear_min !== undefined) {
      expect(close(Math.min(...shears), item.shear_min, tol), `member ${item.element} shear_min`).toBe(true);
    }
    if (item.axial_max !== undefined) {
      expect(close(Math.max(...axials), item.axial_max, tol), `member ${item.element} axial_max`).toBe(true);
    }
    if (item.axial_min !== undefined) {
      expect(close(Math.min(...axials), item.axial_min, tol), `member ${item.element} axial_min`).toBe(true);
    }
  }

  const scalars: Array<[string, number]> = [
    ['max_moment', result.maxMoment],
    ['max_shear', result.maxShear],
    ['max_axial', result.maxAxial],
    ['max_displacement', result.maxDisplacement],
    ['max_rotation', result.maxRotation],
  ];
  for (const [key, actual] of scalars) {
    const expected = (exp as Record<string, unknown>)[key];
    if (typeof expected === 'number') {
      expect(close(actual, expected, tol), `${key} = ${actual} vs ${expected}`).toBe(true);
    }
  }
}

function checkEnvelope(env: Envelope, exp: Record<string, number | string | null>, tol: number): void {
  if ('sources' in exp) {
    expect(env.sources).toEqual(exp.sources);
  }
  const summary = env.summary;
  for (const attr of ['moment', 'shear', 'axial'] as const) {
    const rng = summary[attr];
    for (const bound of ['max', 'min'] as const) {
      const e = rng[bound];
      const key = `${attr}_${bound}`;
      if (typeof exp[key] === 'number') {
        expect(close(e.value, exp[key] as number, tol), `${key} = ${e.value} vs ${exp[key]}`).toBe(true);
      }
      for (const suffix of ['element', 'x', 'case'] as const) {
        const k = `${key}_${suffix}`;
        if (k in exp) {
          if (suffix === 'x') {
            expect(e.x, k).not.toBeNull();
            expect(close(e.x as number, exp[k] as number, tol), `${k} = ${e.x} vs ${exp[k]}`).toBe(true);
          } else {
            expect(e[suffix], `${k}: ${e[suffix]} != ${exp[k]}`).toBe(exp[k]);
          }
        }
      }
    }
  }
  const disp = summary.displacement;
  if (typeof exp.disp_max === 'number') {
    expect(close(disp.value, exp.disp_max, tol), `disp_max = ${disp.value} vs ${exp.disp_max}`).toBe(true);
  }
  if ('disp_max_node' in exp) expect(disp.node).toBe(exp.disp_max_node);
  if ('disp_max_element' in exp) expect(disp.element).toBe(exp.disp_max_element);
  if ('disp_max_x' in exp) {
    expect(disp.x, 'disp_max_x').not.toBeNull();
    expect(close(disp.x as number, exp.disp_max_x as number, tol), `disp_max_x = ${disp.x} vs ${exp.disp_max_x}`).toBe(true);
  }
  if ('disp_max_case' in exp) expect(disp.case).toBe(exp.disp_max_case);
}

describe('shared verification benchmarks', () => {
  it('contains the full fixture set', () => {
    expect(files.length).toBeGreaterThanOrEqual(15);
  });

  for (const file of files) {
    const data = JSON.parse(readFileSync(join(benchmarkDir, file), 'utf-8')) as BenchmarkFile;
    it(`${file.replace('.json', '')} — ${data.name}`, () => {
      const full = analyzeFull(data.model, 33);
      const tol = data.tolerance ?? 1e-6;
      const expectData = data.expect;

      expect(full.primary.equilibrium.ok).toBe(true);
      for (const cr of full.results) {
        expect(cr.result.equilibrium.ok, `${cr.name} equilibrium residual ${cr.result.equilibrium.residual}`).toBe(true);
      }

      const hasCases = 'cases' in expectData || 'combinations' in expectData || 'envelope' in expectData;
      if (hasCases) {
        const cases = new Map(full.cases.map((cr) => [cr.name, cr.result]));
        const combos = new Map(full.combinations.map((cr) => [cr.name, cr.result]));
        for (const [name, exp] of Object.entries(expectData.cases ?? {})) {
          expect(cases.has(name), `missing case ${name}`).toBe(true);
          checkExpect(cases.get(name) as AnalysisResult, exp, tol);
        }
        for (const [name, exp] of Object.entries(expectData.combinations ?? {})) {
          expect(combos.has(name), `missing combination ${name}`).toBe(true);
          checkExpect(combos.get(name) as AnalysisResult, exp, tol);
        }
        if (expectData.envelope) checkEnvelope(full.envelope, expectData.envelope, tol);
      } else {
        checkExpect(full.primary, expectData, tol);
      }
    });
  }
});
