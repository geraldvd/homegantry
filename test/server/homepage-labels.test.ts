/**
 * The Homepage label mapping in docs/guide/migrating-from-homepage.md must match the code: the
 * `HOMEPAGE_LABELS` constant, every `homepage.*` label the server reads, and what each one does.
 */
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { HOMEPAGE_LABELS } from '../../server/matcher.js';
import { container } from '../fixtures/containers.js';
import { loadServer } from '../helpers.js';

const GUIDE = path.resolve('docs/guide/migrating-from-homepage.md');

/** `homepage.x` → `homegantry.y` rows between the sync markers of the guide. */
function documentedMapping(): Record<string, string> {
  const text = fs.readFileSync(GUIDE, 'utf-8');
  const block = /<!-- homepage-labels:start[^>]*-->([\s\S]*?)<!-- homepage-labels:end -->/.exec(
    text,
  )?.[1];
  expect(block, 'sync markers in the migration guide').toBeDefined();
  const rows = [...block!.matchAll(/^\|\s*`(homepage\.[^`]+)`\s*\|\s*`(homegantry\.[^`]+)`/gm)];
  return Object.fromEntries(rows.map((m) => [m[1]!, m[2]!]));
}

/** Every `'homepage.…'` string literal in the server code. */
function labelsReadByServer(): string[] {
  const found = new Set<string>();
  for (const file of fs.readdirSync('server', { recursive: true }) as string[]) {
    if (!file.endsWith('.ts')) continue;
    const source = fs.readFileSync(path.join('server', file), 'utf-8');
    for (const m of source.matchAll(/'(homepage\.[a-zA-Z.]+)'/g)) found.add(m[1]!);
  }
  return [...found].sort();
}

describe('Homepage label mapping', () => {
  it('the migration guide lists exactly HOMEPAGE_LABELS', () => {
    expect(documentedMapping()).toEqual(HOMEPAGE_LABELS);
  });

  it('HOMEPAGE_LABELS lists every homepage.* label the server reads', () => {
    expect(labelsReadByServer()).toEqual(Object.keys(HOMEPAGE_LABELS).sort());
  });

  it.each(Object.entries(HOMEPAGE_LABELS))(
    '%s has the same effect as %s',
    async (homepageLabel, nativeLabel) => {
      const services = [];
      for (const label of [homepageLabel, nativeLabel]) {
        const s = await loadServer({ HOMEGANTRY_HOST: '192.168.1.100' });
        // The description label only counts together with a name label (both kinds).
        const prefix = label.split('.')[0];
        const labels: Record<string, string> = {
          [label]:
            label.endsWith('href') || label.endsWith('url') ? 'https://x.example.com' : 'Value',
          ...(label.endsWith('description') ? { [`${prefix}.name`]: 'Name' } : {}),
        };
        const info = container({ name: 'app', image: 'example/app:1', project: 'x', labels });
        const svc = s.matchContainer(
          {
            id: info.Id,
            name: 'app',
            image: info.Image,
            state: 'running',
            labels: info.Labels,
            compose_project: 'x',
            compose_service: 'app',
            ports: [],
          },
          undefined,
        );
        services.push(svc);
      }
      expect(services[0]).toEqual(services[1]);
    },
  );

  it('ignores homepage.* labels with HOMEGANTRY_HOMEPAGE_COMPAT=false', async () => {
    const s = await loadServer({ HOMEGANTRY_HOMEPAGE_COMPAT: 'false' });
    const svc = s.matchContainer({
      id: 'a',
      name: 'app',
      image: 'example/app:1',
      state: 'running',
      labels: { 'homepage.name': 'Renamed', 'homepage.href': 'https://x.example.com' },
      ports: [],
    });
    expect(svc.name).toBe('app');
    expect(svc.url).toBe('#');
  });
});
