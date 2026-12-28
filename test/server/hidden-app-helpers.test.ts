/** The helpers of a hidden app are hidden with it, and nothing else moves. */
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { container } from '../fixtures/containers.js';
import { loadApp, openSse, type Env } from '../helpers.js';

const TOKEN = 'change-me-0123456789abcdefghij';

type Options = Parameters<typeof container>[0];
const c = (id: string, name: string, image: string, more: Partial<Options> = {}) =>
  container({ id, name, image, project: 'media', ...more });
const app = (more: Partial<Options> = {}) => c('a1', 'jellyfin', 'jellyfin/jellyfin', more);
const worker = (more: Partial<Options> = {}) => c('w1', 'media-worker', 'example/worker', more);
const partOf = (value: string) => ({ labels: { 'homegantry.partof': value } });

async function setup(containers: ReturnType<typeof container>[], env: Env = {}) {
  const s = await loadApp(containers, {
    HOMEGANTRY_ADMIN_TOKEN: TOKEN,
    HOMEGANTRY_COMPOSE_ONLY: 'false',
    ...env,
  });
  const api = request.agent(s.app).set('Authorization', `Bearer ${TOKEN}`);
  type Card = { container: { name: string }; helpers?: { containerName: string }[] };
  const cards = async (path = '/api/services') =>
    Object.fromEntries(
      ((await api.get(path).expect(200)).body as Card[]).map((x) => [
        x.container.name,
        (x.helpers ?? []).map((h) => h.containerName),
      ]),
    );
  return {
    ...s,
    api,
    cards,
    all: () => cards('/api/services?includeHidden=true'),
    hide: (id: string, hidden = true) =>
      api.put(`/api/services/${id}/override`).send({ hidden }).expect(200),
  };
}

describe('hiding an app', () => {
  it('hides its helper, also on an open dashboard, until it is shown again', async () => {
    const s = await setup([app(), worker()]);
    const sse = await openSse(s.app);
    await sse.waitFor(1);
    await s.hide('a1');
    expect(await s.cards()).toEqual({});
    expect(await s.all()).toEqual({ jellyfin: ['media-worker'] });
    await sse.waitFor(2);
    expect(sse.events.slice(1)).toEqual([{ type: 'service_removed', data: { id: 'a1' } }]);
    sse.close();
    await s.hide('a1', false);
    expect(await s.cards()).toEqual({ jellyfin: ['media-worker'] });
  });

  it('hides a helper the owner attached to it', async () => {
    const s = await setup([app(), c('x1', 'exporter', 'example/exporter', partOf('jellyfin'))]);
    await s.hide('a1');
    expect(await s.cards()).toEqual({});
  });

  it('keeps a container that always has its own card', async () => {
    const s = await setup([app(), worker(partOf('none'))]);
    await s.hide('a1');
    expect(await s.cards()).toEqual({ 'media-worker': [] });
  });

  it('hides only the app when helpers are shown separately', async () => {
    const s = await setup([app(), worker()]);
    await s.api.patch('/api/settings').send({ showHelpersSeparately: true }).expect(200);
    await s.hide('a1');
    expect(await s.cards()).toEqual({ 'media-worker': [] });
  });

  it('does not move its helper to the card of another copy', async () => {
    const immich = (id: string, project: string) => [
      c(id, `${project}-immich`, 'ghcr.io/immich-app/immich-server', { project }),
      c(`${id}m`, `${project}-learning`, 'ghcr.io/immich-app/immich-machine-learning', { project }),
    ];
    const s = await setup([...immich('i1', 'one'), ...immich('i2', 'two')]);
    expect(await s.cards()).toEqual({
      'one-immich': ['one-learning'],
      'two-immich': ['two-learning'],
    });
    await s.hide('i1');
    expect(await s.cards()).toEqual({ 'two-immich': ['two-learning'] });
  });

  it('keeps its helpers hidden when the app is scaled or run once more', async () => {
    const extra = c('x1', 'exporter', 'example/exporter', partOf('media-jellyfin-1'));
    const named = c('x2', 'reporter', 'example/reporter', partOf('jellyfin'));
    const numbered = (id: string, name: string, n: string, oneoff = 'False') =>
      app({
        id,
        name,
        service: 'jellyfin',
        labels: {
          'com.docker.compose.container-number': n,
          'com.docker.compose.oneoff': oneoff,
        },
      });
    const first = numbered('a1', 'media-jellyfin-1', '1');
    const s = await setup([first, worker(), extra, named]);
    await s.hide('a1');
    expect(await s.cards()).toEqual({});

    s.fake.state.containers = [
      numbered('a2', 'media-jellyfin-2', '2'),
      first,
      worker(),
      extra,
      named,
    ];
    await s.fullScan();
    expect(await s.cards()).toEqual({});

    s.fake.state.containers = [numbered('r1', 'tmp', '1', 'True'), first, worker(), extra, named];
    await s.fullScan();
    expect(await s.cards()).toEqual({});
    await s.hide('r1', false);
    expect(await s.cards()).toEqual({ tmp: [] });
  });

  it('that ran once leaves the helpers of the visible app alone', async () => {
    const once = app({
      id: 'r1',
      name: 'media-jellyfin-run-0a1b2c',
      service: 'jellyfin',
      labels: { 'com.docker.compose.oneoff': 'True' },
    });
    const extra = c('x1', 'exporter', 'example/exporter', partOf('jellyfin'));
    const s = await setup([app(), once, worker(), extra]);
    const before = await s.cards();
    await s.hide('r1');
    delete before['media-jellyfin-run-0a1b2c'];
    expect(await s.cards()).toEqual(before);
    expect(before).toEqual({ jellyfin: ['exporter'], 'media-worker': [] });
  });

  it('that is stopped keeps it in the list for editors while a helper runs', async () => {
    const s = await setup([app(), worker()], { HOMEGANTRY_SHOW_STOPPED: 'false' });
    await s.hide('a1');
    const stopped = { ...app(), State: 'exited', Status: 'Exited (0) 1 minute ago' };
    s.fake.state.containers = [stopped, worker()];
    await s.fullScan();
    expect(await s.cards()).toEqual({});
    expect(await s.all()).toEqual({ jellyfin: ['media-worker'] });
    const done = { ...worker(), State: 'exited', Status: 'Exited (0) 1 minute ago' };
    s.fake.state.containers = [stopped, done];
    await s.fullScan();
    expect(await s.all()).toEqual({});
  });

  it('keeps its helper hidden while the app is recreated', async () => {
    const s = await setup([app(), worker()]);
    await s.hide('a1');
    s.fake.state.containers = [
      app({ name: '0a1b_jellyfin', service: 'jellyfin' }),
      app({ id: 'a2' }),
      worker(),
    ];
    await s.fullScan();
    expect(await s.cards()).toEqual({});
  });
});

describe('a helper of a helper', () => {
  const exporter = c('x1', 'exporter', 'example/exporter', partOf('db'));
  const db = c('d1', 'db', 'postgres:16');

  it('goes with the app', async () => {
    const s = await setup([app(), db, exporter]);
    expect(await s.cards()).toEqual({ jellyfin: ['exporter', 'db'] });
    await s.hide('a1');
    expect(await s.cards()).toEqual({});
  });

  it('goes with the app through several others, in any order', async () => {
    const link = (id: string, to: string) => c(id, id, `example/${id}`, partOf(to));
    const chain = [link('n1', 'jellyfin'), link('n2', 'n1'), link('n3', 'n2'), link('n4', 'n3')];
    for (const order of [chain, [...chain].reverse()]) {
      const s = await setup([app(), ...order]);
      await s.hide('a1');
      expect(await s.cards()).toEqual({});
    }
  });

  it('goes with the helper it belongs to', async () => {
    const s = await setup([app(), db, exporter]);
    await s.hide('d1');
    expect(await s.cards()).toEqual({ jellyfin: [] });
  });
});

describe('an app that a label leaves out', () => {
  it.each(['homegantry.hidden', 'homegantry.exclude'])(
    '%s: takes its helper along',
    async (key) => {
      const s = await setup([app({ labels: { [key]: 'true' } }), worker()]);
      expect(await s.cards()).toEqual({});
      expect(await s.all()).toEqual({});
    },
  );

  it('takes a helper along that names it', async () => {
    const hidden = app({ project: 'other', labels: { 'homegantry.hidden': 'true' } });
    const s = await setup([hidden, worker(partOf('jellyfin'))]);
    expect(await s.all()).toEqual({});
  });

  it('does not change what is folded on other cards', async () => {
    const extra = c('s1', 'sonarr', 'linuxserver/sonarr', {
      labels: { 'homegantry.hidden': 'true' },
    });
    const s = await setup([app(), extra, worker()]);
    expect(await s.cards()).toEqual({ jellyfin: ['media-worker'] });
    // Hiding the other one by an edit still hides its helper.
    await s.hide('a1');
    expect(await s.cards()).toEqual({});
  });

  it('in another project does not take the helper of a visible app', async () => {
    const s = await setup([
      c('b1', 'blog-app-1', 'example/blog', { project: 'blog', service: 'app' }),
      c('b2', 'blog-mailer-1', 'example/mailer', { project: 'blog', ...partOf('app') }),
      c('o1', 'app', 'example/other', { project: 'other', labels: { 'homegantry.hidden': '1' } }),
    ]);
    expect(await s.cards()).toEqual({ 'blog-app-1': ['blog-mailer-1'] });
  });

  it('is named in the log with the helpers it takes along, once', async () => {
    const info = vi.spyOn(console, 'log').mockImplementation(() => {});
    const s = await setup([app({ labels: { 'homegantry.hidden': 'true' } }), worker()]);
    await s.fullScan();
    const lines = info.mock.calls.map(String).filter((l) => l.includes('media-worker'));
    expect(lines).toHaveLength(1);
    info.mockRestore();
  });

  it('counts only when the label works', async () => {
    const s = await setup([app({ labels: { 'homegantry.exclude': 'true' } }), worker()], {
      HOMEGANTRY_EXCLUDE_SELF: 'false',
    });
    expect(await s.cards()).toEqual({ jellyfin: ['media-worker'] });
  });
});

it('containers that are left out for another reason hide nothing', async () => {
  const standalone = app({ project: null as never, labels: { 'homegantry.hidden': 'true' } });
  const s = await setup([standalone, worker(partOf('jellyfin'))], {
    HOMEGANTRY_COMPOSE_ONLY: 'true',
  });
  expect(await s.cards()).toEqual({ 'media-worker': [] });
});
