import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

// Demo mode ships in releases since 0.3.0, so every demo example uses a release tag (#84).
const FILES = ['README.md', 'docs/guide/demo.md', 'examples/compose.demo.yaml'];
const read = (f: string) => fs.readFileSync(path.resolve(f), 'utf-8');

describe('demo examples', () => {
  it.each(FILES)('%s uses released image tags, not :main', (file) => {
    const tags = [...read(file).matchAll(/ghcr\.io\/geraldvd\/homegantry:([\w.-]+)/g)].map(
      (m) => m[1],
    );
    expect(tags.length).toBeGreaterThan(0);
    expect(tags.filter((t) => t === 'main')).toEqual([]);
  });

  it('README runs the demo from :latest', () => {
    expect(read('README.md')).toContain(
      '-e HOMEGANTRY_DEMO=true ghcr.io/geraldvd/homegantry:latest',
    );
  });
});
