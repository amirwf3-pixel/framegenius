import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import { EXAMPLES } from './examples';
import type { FModel } from '../solver/types';

const here = dirname(fileURLToPath(import.meta.url));
const exampleDir = resolve(here, '../../../examples');
const files = readdirSync(exampleDir).filter((name) => name.endsWith('.json'));

describe('bundled examples', () => {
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
