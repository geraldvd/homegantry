/** What a visitor learns about hidden stacks: nothing, in the lists and in the live updates. */
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { container } from '../fixtures/containers.js';
import { loadApp, openSse, type Env } from '../helpers.js';

const TOKEN = 'change-me-0123456789abcdefghij';

/** `jellyfin` (media) with a helper of its own and one from the stack `backstage`. */
const lab = () => [
  container({ id: 'c1', name: 'jellyfin', image: 'jellyfin/jellyfin', project: 'media' }),
  container({ id: 'c2', name: 'media-worker', image: 'example/worker', project: 'media' }),
  container({
    id: 'c3',
    name: 'quiet-sync',
    image: 'example/sync',
    project: 'backstage',
    labels: { 'homegantry.partof': 'jellyfin', 'homegantry.url': 'https://quiet.example.com' },
  }),
  container({ id: 'c4', name: 'planner', image: 'example/planner', project: 'backstage' }),
];

async function setup(containers = lab(), env: Env = {}) {
  const s = await loadApp(containers, { HOMEGANTRY_ADMIN_TOKEN: TOKEN, ...env });
  const api = request.agent(s.app).set('Authorization', `Bearer ${TOKEN}`);
  const get = async (path: string) => (await request(s.app).get(path).expect(200)).body;
  return { ...s, api, get };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 30));

describe('the list of stacks', () => {
  it('names a hidden stack to editors only', async () => {
    const s = await setup();
    expect(Object.keys(await s.get('/api/stacks'))).toEqual(['backstage', 'media']);
    await s.api.patch('/api/stacks/backstage').send({ visible: false }).expect(200);
    expect(await s.get('/api/stacks')).toEqual({ media: { visible: true } });
    const all = await s.api.get('/api/stacks').expect(200);
    expect(all.body).toEqual({ backstage: { visible: false }, media: { visible: true } });
    expect(all.headers['cache-control']).toBe('no-store');
  });

  it('does not name a stack in which everything is hidden', async () => {
    const s = await setup([lab()[0]!, lab()[3]!]);
    await s.api.put('/api/services/c4/override').send({ hidden: true }).expect(200);
    expect(await s.get('/api/stacks')).toEqual({ media: { visible: true } });
  });

  it.each([
    ['read-only', { HOMEGANTRY_READONLY: 'true' }],
    ['no login set up', { HOMEGANTRY_ADMIN_TOKEN: '' }],
  ])('names no hidden stack to anybody: %s', async (_name, env: Env) => {
    const s = await setup(lab(), env);
    s.stacksStore.set({ backstage: { visible: false } });
    expect(await s.get('/api/stacks')).toEqual({ media: { visible: true } });
    if (env.HOMEGANTRY_READONLY) {
      const res = await s.api.get('/api/stacks').expect(200);
      expect(res.body).toEqual({ media: { visible: true } });
    }
  });

  it('ignores the token of another program when there is no admin token', async () => {
    const s = await loadApp(
      lab(),
      { HOMEGANTRY_ADMIN_TOKEN: '' },
      { failedAuthLimit: { windowMs: 60_000, max: 1 } },
    );
    for (let i = 0; i < 3; i++) {
      await request(s.app).get('/api/stacks').set('Authorization', 'Bearer other').expect(200);
    }
  });

  it('refuses a wrong token and counts it as a guess', async () => {
    const s = await loadApp(
      lab(),
      { HOMEGANTRY_ADMIN_TOKEN: TOKEN },
      { failedAuthLimit: { windowMs: 60_000, max: 2 } },
    );
    const guess = () => request(s.app).get('/api/stacks').set('Authorization', 'Bearer wrong');
    await guess().expect(401);
    await guess().expect(401);
    await guess().expect(429);
    // Somebody without a token still sees the dashboard.
    await request(s.app).get('/api/stacks').expect(200);
  });
});

describe('a helper from a hidden stack', () => {
  it('is not on the card in the list', async () => {
    const s = await setup();
    const names = async () =>
      (await s.get('/api/services'))
        .find((x: { id: string }) => x.id === 'c1')
        .helpers.map((h: { containerName: string }) => h.containerName);
    expect(await names()).toEqual(['media-worker', 'quiet-sync']);
    await s.api.patch('/api/stacks/backstage').send({ visible: false }).expect(200);
    expect(await names()).toEqual(['media-worker']);
    expect(JSON.stringify(await s.get('/api/services'))).not.toContain('quiet');
  });

  it('leaves an open dashboard when its stack is hidden, and comes back', async () => {
    const s = await setup();
    const sse = await openSse(s.app);
    await sse.waitFor(1);
    await s.api.patch('/api/stacks/backstage').send({ visible: false }).expect(200);
    await vi.waitFor(() => expect(sse.events.map((e) => e.type)).toContain('service_updated'));
    await settle();
    expect(JSON.stringify(sse.events.slice(1))).not.toMatch(/quiet|backstage|planner/);
    const card = sse.events.find((e) => e.type === 'service_updated')!.data;
    expect(card).toMatchObject({ id: 'c1', helpers: [{ containerName: 'media-worker' }] });

    const before = sse.events.length;
    await s.api.patch('/api/stacks/backstage').send({ visible: true }).expect(200);
    await settle();
    expect(JSON.stringify(sse.events.slice(before))).toContain('quiet-sync');
    sse.close();
  });

  it('is not in the first message of a new connection', async () => {
    const s = await setup();
    s.stacksStore.set({ backstage: { visible: false } });
    const sse = await openSse(s.app);
    await sse.waitFor(1);
    expect(JSON.stringify(sse.events)).not.toMatch(/quiet|backstage/);
    sse.close();
  });

  it('gives no sign when it stops', async () => {
    const s = await setup();
    s.stacksStore.set({ backstage: { visible: false } });
    const sse = await openSse(s.app);
    await sse.waitFor(1);
    s.fake.state.containers = lab().map((c) =>
      c.Id === 'c3' ? { ...c, State: 'exited', Status: 'Exited (1) 1 second ago' } : c,
    );
    await s.fullScan();
    await settle();
    expect(sse.events).toHaveLength(1);
    sse.close();
  });
});

describe('the live updates about stacks', () => {
  it('say nothing when a hidden stack is edited', async () => {
    const s = await setup();
    s.stacksStore.set({ backstage: { visible: false } });
    const sse = await openSse(s.app);
    await sse.waitFor(1);
    await s.api.patch('/api/stacks/backstage').send({ displayName: 'Quiet corner' }).expect(200);
    await settle();
    expect(sse.events).toHaveLength(1);
    sse.close();
  });

  it('say nothing about a hidden stack after a card went and came back', async () => {
    const s = await setup([
      lab()[0]!,
      lab()[3]!,
      container({ id: 'c5', name: 'radio', image: 'example/radio', project: 'music' }),
    ]);
    s.stacksStore.set({ backstage: { visible: false } });
    const sse = await openSse(s.app);
    await sse.waitFor(1);
    await s.api.put('/api/services/c5/override').send({ hidden: true }).expect(200);
    await s.api.put('/api/services/c5/override').send({ hidden: false }).expect(200);
    await sse.waitFor(3);
    await s.api.patch('/api/stacks/backstage').send({ displayName: 'Quiet corner' }).expect(200);
    await settle();
    expect(sse.events.map((e) => e.type).slice(1)).toEqual(['service_removed', 'service_updated']);
    sse.close();
  });

  it('give the new name of a stack that had no card for a while', async () => {
    const s = await setup([lab()[0]!, lab()[3]!]);
    const sse = await openSse(s.app);
    await sse.waitFor(1);
    await s.api.put('/api/services/c4/override').send({ hidden: true }).expect(200);
    await sse.waitFor(2);
    await s.api.patch('/api/stacks/backstage').send({ displayName: 'Garden' }).expect(200);
    await s.api.put('/api/services/c4/override').send({ hidden: false }).expect(200);
    await sse.waitFor(4);
    expect(sse.events.slice(2)).toMatchObject([
      { type: 'stacks_updated', data: { backstage: { displayName: 'Garden' } } },
      { type: 'service_updated', data: { id: 'c4' } },
    ]);
    sse.close();
  });

  it('say nothing about a hidden stack after the last card of another one went', async () => {
    const s = await setup([lab()[0]!, lab()[3]!]);
    s.stacksStore.set({ backstage: { visible: false } });
    const sse = await openSse(s.app);
    await sse.waitFor(1);
    await s.api.put('/api/services/c1/override').send({ hidden: true }).expect(200);
    await sse.waitFor(2);
    await s.api.patch('/api/stacks/backstage').send({ displayName: 'Quiet corner' }).expect(200);
    await settle();
    expect(sse.events.map((e) => e.type)).toEqual(['initial_state', 'service_removed']);
    sse.close();
  });

  it('give the name of a stack before its first card', async () => {
    const s = await setup([lab()[0]!, lab()[3]!]);
    s.stacksStore.set({ backstage: { visible: true, displayName: 'Back stage' } });
    await s.api.put('/api/services/c4/override').send({ hidden: true }).expect(200);
    const sse = await openSse(s.app);
    await sse.waitFor(1);
    await s.api.put('/api/services/c4/override').send({ hidden: false }).expect(200);
    await sse.waitFor(3);
    expect(sse.events[1]).toEqual({
      type: 'stacks_updated',
      data: {
        backstage: { visible: true, displayName: 'Back stage' },
        media: { visible: true },
      },
    });
    expect(sse.events[2]).toMatchObject({ type: 'service_updated', data: { id: 'c4' } });
    sse.close();
  });
});
