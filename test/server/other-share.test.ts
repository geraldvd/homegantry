/**
 * M7 coverage metric (#93): the share of cards in **Other** (no category: not recognised and not
 * categorised) on the demo data and on a typical homelab. The numbers before M7 were measured
 * with the same data on the 0.3 code (main before M7) and are reported in the M7 part 2 PR; this
 * test keeps the share from creeping back up.
 */
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import type Dockerode from 'dockerode';
import { demoContainers } from '../fixtures/containers.js';
import { typicalHomelab } from '../fixtures/homelab.js';
import { loadApp, type Env } from '../helpers.js';

const NO_CATEGORY = new Set(['', 'other', 'uncategorized']);

/** Cards a read-only visitor sees, and how many of them are in Other. */
async function otherShare(containers: Dockerode.ContainerInfo[], env: Env) {
  const s = await loadApp(containers, env);
  const { body } = await request(s.app).get('/api/services').expect(200);
  const cards = body as Array<{ name: string; category: string }>;
  const other = cards.filter((c) => NO_CATEGORY.has(c.category.trim().toLowerCase()));
  return { cards: cards.length, other: other.map((c) => c.name) };
}

/**
 * Measured on main before M7 (0.3 code) with the same data and settings: 17 of 44 cards (38.6 %)
 * on the demo data, 25 of 42 (59.5 %) on the typical homelab.
 */
const BEFORE = { demo: 17 / 44, homelab: 25 / 42 };

describe('M7 coverage metric: share of cards in Other', () => {
  it('demo data: 3 of 31 cards (was 17 of 44)', async () => {
    const after = await otherShare(demoContainers, {
      HOMEGANTRY_DEMO: 'true',
      HOMEGANTRY_COMPOSE_ONLY: 'false',
      HOMEGANTRY_SHOW_STOPPED: 'true',
    });
    // An own image, a NAS route without a knowledge-base entry and a manual service.
    expect(after).toEqual({ cards: 31, other: ['custom-app', 'nas', 'Printer'] });
    expect(after.other.length / after.cards).toBeLessThan(BEFORE.demo);
  });

  it('typical homelab: 2 of 27 cards (was 25 of 42)', async () => {
    const after = await otherShare(typicalHomelab, {
      HOMEGANTRY_COMPOSE_ONLY: 'false',
      HOMEGANTRY_SHOW_STOPPED: 'false',
    });
    // Only the two own apps the knowledge base cannot know.
    expect(after).toEqual({ cards: 27, other: ['team-api', 'team-web'] });
    expect(after.other.length / after.cards).toBeLessThan(BEFORE.homelab);
  });
});
