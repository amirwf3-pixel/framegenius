import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import { analyzeFull, envelopeDisplayMembers } from './analyze';
import type { FModel } from './types';

const here = dirname(fileURLToPath(import.meta.url));
const exampleDir = resolve(here, '../../../examples');
const loadExample = (name: string): FModel =>
  JSON.parse(readFileSync(resolve(exampleDir, name), 'utf-8')) as FModel;

describe('envelope display sampling', () => {
  it('adds enough stations for a smooth envelope without changing authoritative maxima', () => {
    const model = loadExample('frame-combinations.json');
    const full = analyzeFull(model, 41);
    const before = {
      momentMax: full.envelope.summary.moment.max.value,
      momentMin: full.envelope.summary.moment.min.value,
      shearMax: full.envelope.summary.shear.max.value,
      axialMax: full.envelope.summary.axial.max.value,
    };
    const display = envelopeDisplayMembers(full, 121);
    expect(display).toHaveLength(full.envelope.members.length);
    display.forEach((member, index) => {
      const original = full.envelope.members[index];
      expect(member.stations.length).toBeGreaterThan(original.stations.length);
      expect(member.stations.length).toBeGreaterThanOrEqual(121);
      for (const station of original.stations) {
        const match = member.stations.find((item) => Math.abs(item.x - station.x) < 1e-9);
        expect(match).toBeDefined();
        expect(match?.momentMax).toBeCloseTo(station.momentMax, 9);
        expect(match?.momentMin).toBeCloseTo(station.momentMin, 9);
        expect(match?.shearMax).toBeCloseTo(station.shearMax, 9);
        expect(match?.axialMax).toBeCloseTo(station.axialMax, 9);
      }
    });
    expect(full.envelope.summary.moment.max.value).toBe(before.momentMax);
    expect(full.envelope.summary.moment.min.value).toBe(before.momentMin);
    expect(full.envelope.summary.shear.max.value).toBe(before.shearMax);
    expect(full.envelope.summary.axial.max.value).toBe(before.axialMax);
  });
});
