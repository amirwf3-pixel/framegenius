import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import { analyze } from './analyze';
import type { AnalysisResult, FModel } from './types';

interface BenchmarkExpect {
  nodes?: Array<{ id: number; ux?: number | null; uy?: number | null; rz?: number | null }>;
  reactions?: Array<{ node: number; rx?: number; ry?: number; rm?: number }>;
  member_moments?: Array<{ element: number; moment_i?: number; moment_j?: number }>;
  member_axial?: Array<{ element: number; axial_i?: number; axial_j?: number }>;
  max_moment?: number;
  max_shear?: number;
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

describe('shared verification benchmarks', () => {
  it('contains the full fixture set', () => {
    expect(files.length).toBeGreaterThanOrEqual(8);
  });

  for (const file of files) {
    const data = JSON.parse(readFileSync(join(benchmarkDir, file), 'utf-8')) as BenchmarkFile;
    it(`${file.replace('.json', '')} — ${data.name}`, () => {
      const result: AnalysisResult = analyze(data.model, 33);
      const tol = data.tolerance ?? 1e-6;
      expect(result.equilibrium.ok).toBe(true);

      const nodes = new Map(result.nodes.map((n) => [n.node, n]));
      const members = new Map(result.members.map((m) => [m.element, m]));

      for (const item of data.expect.nodes ?? []) {
        const node = nodes.get(item.id);
        expect(node, `node ${item.id}`).toBeDefined();
        if (!node) continue;
        if (item.ux !== undefined && item.ux !== null) {
          expect(close(node.ux, item.ux, tol), `node ${item.id} ux = ${node.ux} vs ${item.ux}`).toBe(true);
        }
        if (item.uy !== undefined && item.uy !== null) {
          expect(close(node.uy, item.uy, tol), `node ${item.id} uy = ${node.uy} vs ${item.uy}`).toBe(true);
        }
        if (item.rz !== undefined && item.rz !== null) {
          expect(close(node.rz, item.rz, tol), `node ${item.id} rz = ${node.rz} vs ${item.rz}`).toBe(true);
        }
      }

      for (const item of data.expect.reactions ?? []) {
        const node = nodes.get(item.node);
        expect(node, `reaction node ${item.node}`).toBeDefined();
        if (!node) continue;
        if (item.rx !== undefined) {
          expect(close(node.rx, item.rx, tol), `reaction ${item.node} rx = ${node.rx} vs ${item.rx}`).toBe(true);
        }
        if (item.ry !== undefined) {
          expect(close(node.ry, item.ry, tol), `reaction ${item.node} ry = ${node.ry} vs ${item.ry}`).toBe(true);
        }
        if (item.rm !== undefined) {
          expect(close(node.rm, item.rm, tol), `reaction ${item.node} rm = ${node.rm} vs ${item.rm}`).toBe(true);
        }
      }

      for (const item of data.expect.member_moments ?? []) {
        const member = members.get(item.element);
        expect(member, `member ${item.element}`).toBeDefined();
        if (!member) continue;
        if (item.moment_i !== undefined) {
          expect(
            close(member.momentI, item.moment_i, tol),
            `member ${item.element} Mi = ${member.momentI} vs ${item.moment_i}`,
          ).toBe(true);
        }
        if (item.moment_j !== undefined) {
          expect(
            close(member.momentJ, item.moment_j, tol),
            `member ${item.element} Mj = ${member.momentJ} vs ${item.moment_j}`,
          ).toBe(true);
        }
      }

      for (const item of data.expect.member_axial ?? []) {
        const member = members.get(item.element);
        expect(member, `member ${item.element}`).toBeDefined();
        if (!member) continue;
        if (item.axial_i !== undefined) {
          expect(
            close(member.axialI, item.axial_i, tol),
            `member ${item.element} Ni = ${member.axialI} vs ${item.axial_i}`,
          ).toBe(true);
        }
        if (item.axial_j !== undefined) {
          expect(
            close(member.axialJ, item.axial_j, tol),
            `member ${item.element} Nj = ${member.axialJ} vs ${item.axial_j}`,
          ).toBe(true);
        }
      }

      if (data.expect.max_moment !== undefined) {
        expect(close(result.maxMoment, data.expect.max_moment, tol)).toBe(true);
      }
      if (data.expect.max_shear !== undefined) {
        expect(close(result.maxShear, data.expect.max_shear, tol)).toBe(true);
      }
    });
  }
});
