import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import { analyzeFull } from './analyze';
import {
  DXF_LAYERS,
  envelopeCsv,
  membersCsv,
  modelDxf,
  reactionsCsv,
  resultsCsv,
  stationsCsv,
} from './export';
import type { FModel } from './types';

const here = dirname(fileURLToPath(import.meta.url));
const exampleDir = resolve(here, '../../../examples');
const loadExample = (name: string): FModel =>
  JSON.parse(readFileSync(resolve(exampleDir, name), 'utf-8')) as FModel;

function parseCsv(text: string): Array<Record<string, string>> {
  const lines = text.trimEnd().split('\n');
  const header = lines[0].split(',');
  return lines.slice(1).map((line) => {
    const cells = line.split(',');
    const row: Record<string, string> = {};
    header.forEach((h, i) => {
      row[h] = cells[i] ?? '';
    });
    return row;
  });
}

describe('CSV exports', () => {
  it('exports the simply supported beam', () => {
    const model = loadExample('simply-supported-beam.json');
    const full = analyzeFull(model);
    const files = resultsCsv(full);
    expect(Object.keys(files).sort()).toEqual([
      'displacements.csv',
      'envelope.csv',
      'members.csv',
      'reactions.csv',
      'stations.csv',
    ]);
    const members = parseCsv(files['members.csv']);
    expect(members).toHaveLength(2);
    expect(Number(members[0].max_moment_kNm)).toBeCloseTo(90, 4);
    expect(Number(members[0].length_m)).toBeCloseTo(3, 6);
    const reactions = parseCsv(files['reactions.csv']);
    expect(reactions).toHaveLength(2);
    expect(Number(reactions[0].ry_kN)).toBeCloseTo(60, 4);
    expect(Number(reactions[1].ry_kN)).toBeCloseTo(60, 4);
    const stations = parseCsv(files['stations.csv']);
    expect(stations).toHaveLength(full.primary.members.reduce((s, m) => s + m.stations.length, 0));
    expect(stations[0].source).toBe('D');
    expect(Number(stations[0].x_m)).toBeCloseTo(0, 6);
    const displacements = parseCsv(files['displacements.csv']);
    expect(displacements).toHaveLength(3);
    const mid = displacements.find((r) => r.node === '2');
    expect(Number(mid?.uy_mm)).toBeCloseTo(-2.427848, 4);
  });

  it('exports cases, combinations and the envelope', () => {
    const model = loadExample('frame-combinations.json');
    const full = analyzeFull(model);
    const files = resultsCsv(full);
    const members = parseCsv(files['members.csv']);
    const sources = new Set(members.map((r) => r.source));
    for (const name of [
      'D',
      'L',
      'W',
      'E',
      '1.4D',
      '1.2D+1.6L',
      '1.2D+1.0L+1.6W',
      '1.2D+1.0L-1.6W',
      '1.2D+1.0L+1.0E',
      '1.2D+1.0L-1.0E',
      '0.9D+1.6W',
      '0.9D-1.6W',
      '0.9D+1.0E',
      '0.9D-1.0E',
    ]) {
      expect(sources.has(name), `missing source ${name}`).toBe(true);
    }
    const env = parseCsv(files['envelope.csv']);
    expect(env).toHaveLength(3);
    expect(env[0].length_m).toBe('4');
    expect(members).toHaveLength(14 * 3);
    expect(envelopeCsv(full).startsWith('element,length_m,moment_max_kNm')).toBe(true);
    expect(membersCsv(full).startsWith('source,kind,element')).toBe(true);
    expect(stationsCsv(full).startsWith('source,kind,element,x_m')).toBe(true);
    expect(reactionsCsv(full).startsWith('source,kind,node,rx_kN')).toBe(true);
  });
});

describe('DXF export', () => {
  it('contains layers and entities', () => {
    const model = loadExample('frame-combinations.json');
    const full = analyzeFull(model);
    const combo = full.combinations.find((cr) => cr.name === '1.2D+1.0L+1.6W')?.result;
    expect(combo).toBeDefined();
    if (!combo) return;
    const dxf = modelDxf(model, {
      result: combo,
      diagrams: ['moment', 'shear'],
      source: combo.loadCase,
    });
    expect(dxf.startsWith('0\nSECTION\n2\nHEADER')).toBe(true);
    expect(dxf.trimEnd().endsWith('EOF')).toBe(true);
    // ASCII only
    expect(/^[\x00-\x7F]*$/.test(dxf)).toBe(true);
    for (const layer of ['MODEL', 'NODE', 'SUPPORT', 'LOAD', 'DIAGRAM_M', 'DIAGRAM_V', 'DEFORMED', 'TEXT']) {
      expect(dxf.includes(`\n2\n${layer}\n`) || dxf.includes(`\n8\n${layer}\n`)).toBe(true);
    }
    expect(dxf.split('\nLINE\n').length - 1).toBeGreaterThan(10);
    expect(dxf.split('\nPOLYLINE\n').length - 1).toBeGreaterThan(5);
    expect(dxf.split('\nTEXT\n').length - 1).toBeGreaterThan(5);
    expect(dxf.includes('1.2D+1.0L+1.6W')).toBe(false);
    expect(dxf.includes('kN')).toBe(true);
  });

  it('uses the ENVELOPE layer in envelope mode', () => {
    const model = loadExample('frame-combinations.json');
    const full = analyzeFull(model);
    const dxf = modelDxf(model, { envelope: full.envelope, diagrams: ['moment'], envelopeMode: true });
    expect(dxf.includes('\n8\nENVELOPE\n')).toBe(true);
    expect(dxf.includes('\n8\nDIAGRAM_M\n')).toBe(false);
    expect(/^[\x00-\x7F]*$/.test(dxf)).toBe(true);
  });

  it('declares the expected layer table', () => {
    expect(Object.keys(DXF_LAYERS)).toEqual([
      'MODEL',
      'NODE',
      'SUPPORT',
      'LOAD',
      'DIAGRAM_M',
      'DIAGRAM_V',
      'DIAGRAM_N',
      'DEFORMED',
      'ENVELOPE',
      'TEXT',
    ]);
  });
});
