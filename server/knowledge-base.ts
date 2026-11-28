/**
 * Runtime lookups in the knowledge base. The data is generated from `knowledge-base/*.yaml` at
 * build time (`npm run kb:build`), so the server needs no YAML parser.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { imageMatchQuality } from './image-ref.js';
import type { KnownService } from './types.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function load(): KnownService[] {
  try {
    const raw = fs.readFileSync(path.join(__dirname, 'knowledge-base.generated.json'), 'utf-8');
    return JSON.parse(raw) as KnownService[];
  } catch {
    console.warn('[homegantry] knowledge base not found; run `npm run kb:build`');
    return [];
  }
}

const knownServices = load();

function normalise(s: string): string {
  return s.toLowerCase().replace(/[-_.\s]/g, '');
}

export function findByAlias(alias: string): KnownService | undefined {
  const norm = normalise(alias);
  return knownServices.find((ks) => ks.aliases.some((a) => normalise(a) === norm));
}

/** A Traefik router/service name: the entry's `traefik` names first, then its aliases. */
export function findByRouteName(name: string): KnownService | undefined {
  const norm = normalise(name);
  return (
    knownServices.find((ks) => ks.traefik?.some((t) => normalise(t) === norm)) ?? findByAlias(name)
  );
}

const QUALITY_SCORE = { exact: 2000, variant: 1000, glob: 0 } as const;

/**
 * The entry with the most specific matching pattern: an exact repository before a variant
 * (vendor organisation, bundle prefix) before a glob, then the longest pattern.
 *
 * The bundle prefix (`aio-redis` is Redis) only applies to infrastructure entries: a bundled
 * database or cache keeps its name, but `<word>-<app>` is usually another product
 * (`schema-registry`, `php-nginx`).
 */
export function findByImage(image: string): KnownService | undefined {
  return bestImageMatch(knownServices, image);
}

/**
 * M7: the app an image belongs to, from the most specific `partOf` entry whose pattern matches,
 * even when a more specific entry names the image (`aio-postgresql` is PostgreSQL, and part of
 * Nextcloud through the `aio-*` entry).
 */
export function findPartOfByImage(image: string): string | undefined {
  return bestImageMatch(
    knownServices.filter((e) => e.partOf),
    image,
  )?.partOf;
}

function bestImageMatch(entries: readonly KnownService[], image: string): KnownService | undefined {
  let best: { entry: KnownService; score: number } | undefined;
  for (const entry of entries) {
    const bundlePrefix = entry.infrastructure === true;
    for (const pattern of entry.patterns) {
      const quality = imageMatchQuality(pattern, image, { bundlePrefix });
      if (!quality) continue;
      const score = QUALITY_SCORE[quality] + pattern.length;
      if (!best || score > best.score) best = { entry, score };
    }
  }
  return best?.entry;
}
