import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import { EXAMPLES } from './examples';
import { analyze } from '../solver/analyze';
import type { FModel } from '../solver/types';

const here = dirname(fileURLToPath(import.meta.url));
const exampleDir = resolve(here, '../../../examples');
const files = readdirSync(exampleDir).filter((name) => name.endsWith('.json'));

describe('bundled examples', () => {
  it('models the Warren truss left support as a pin without changing reference results', () => {
    const example = EXAMPLES.find((item) => item.key === 'warren');
    expect(example).toBeDefined();
    const support = example?.model.supports.find((item) => item.node === 1);
    expect(support).toMatchObject({ ux: true, uy: true, rz: false });
    const res = analyze(example!.model);
    expect(res.equilibrium.ok).toBe(true);
    const n1 = res.nodes.find((node) => node.node === 1);
    const n3 = res.nodes.find((node) => node.node === 3);
    expect(n1?.ry).toBeCloseTo(20, 9);
    expect(n3?.ry).toBeCloseTo(20, 9);
    expect(n1?.rm).toBeCloseTo(0, 9);
    expect(res.members.find((member) => member.element === 1)?.axialI).toBeCloseTo(40 / 3, 9);
    expect(res.members.find((member) => member.element === 4)?.axialI).toBeCloseTo((-20 * Math.sqrt(13)) / 3, 9);
    expect(res.members.find((member) => member.element === 5)?.axialI).toBeCloseTo(0, 9);
  });

  it('match the shared JSON example files one-to-one', () => {
    expect(files.length).toBe(EXAMPLES.length);
    for (const file of files) {
      const json = JSON.parse(readFileSync(join(exampleDir, file), 'utf-8')) as FModel;
      const match = EXAMPLES.find((example) => example.model.name === json.name);
      expect(match, `no TypeScript example named "${json.name}"`).toBeDefined();
      expect(match?.model).toEqual(json);
    }
  });
});
