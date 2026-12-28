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
  const s = await loadApp(
    containers,
    {
      HOMEGANTRY_ADMIN_TOKEN: TOKEN,
      HOMEGANTRY_COMPOSE_ONLY: 'false',
      ...env,
    },
    { writeLimit: { windowMs: 60_000, max: 10_000 } },
  );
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

  it('that ran once takes only a helper that names it', async () => {
    const image = 'ghcr.io/immich-app/immich-server';
    const labels = { 'com.docker.compose.oneoff': 'True' };
    const s = await setup([
      c('i1', 'immich', image, { service: 'server' }),
      c('r1', 'photos-immich-run-0a1b2c', image, { service: 'server', labels }),
      c('ml', 'photos-immich-learning-1', 'ghcr.io/immich-app/immich-machine-learning'),
      c('x1', 'exporter', 'example/exporter', partOf('photos-immich-run-0a1b2c')),
    ]);
    await s.hide('r1');
    expect(await s.cards()).toEqual({ immich: ['photos-immich-learning-1'] });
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

  it.each([['app'], ['helper']])(
    'keeps its helper off another copy while the %s is recreated',
    async (which) => {
      const lab = ['anna', 'bert'].map((x) =>
        c(x, `photos-${x}-1`, 'ghcr.io/immich-app/immich-server', { service: x }),
      );
      const learning = (id: string, name: string) =>
        c(id, name, 'ghcr.io/immich-app/immich-machine-learning', { service: 'learning' });
      const helper = learning('ml', 'photos-anna-learning-1');
      const s = await setup([...lab, helper]);
      await s.hide('anna');
      const other = { 'photos-bert-1': [] };
      expect(await s.cards()).toEqual(other);
      const temporary = '0a1b2c3d4e5f_photos-anna-';
      const extra =
        which === 'app'
          ? c('new', `${temporary}1`, 'ghcr.io/immich-app/immich-server', { service: 'anna' })
          : learning('new', `${temporary}learning-1`);
      const old = which === 'app' ? 'anna' : 'ml';
      s.fake.state.containers = [extra, ...lab, helper];
      await s.fullScan();
      expect(await s.cards()).toEqual(other);
      s.fake.state.containers = [extra, ...lab, helper].filter((x) => x.Id !== old);
      await s.fullScan();
      expect(await s.cards()).toEqual(other);
    },
  );

  it.each([[['w1', 'w2']], [['w2', 'w1']]])(
    'judges each copy of a helper by its own setting (%j)',
    async (order) => {
      const copies = order.map((id) =>
        worker({
          id,
          name: `media-worker-${id}`,
          service: 'worker',
          labels: { 'com.docker.compose.container-number': id.slice(1) },
        }),
      );
      const s = await setup([app(), ...copies]);
      await s.api.put('/api/services/w1/override').send({ partOf: 'none' }).expect(200);
      await s.hide('a1');
      expect(await s.cards()).toEqual({ 'media-worker-w1': [] });
      s.fake.state.containers = [
        app({ id: 'a2', name: '0a1b2c3d4e5f_jellyfin', service: 'jellyfin' }),
        app(),
        ...copies,
      ];
      await s.fullScan();
      expect(await s.cards()).toEqual({ 'media-worker-w1': [] });
    },
  );

  it('hides its helper when it names a service with several containers itself', async () => {
    const copies = ['1', '2'].map((n) =>
      c(`d${n}`, `store-db-${n}`, 'example/store', { project: 'store', service: 'db' }),
    );
    const s = await setup([...copies, app(partOf('db')), worker()]);
    await s.hide('a1');
    expect(await s.cards()).toEqual({ 'store-db-1': [], 'store-db-2': [] });
  });

  it('leaves a container with a card of its own alone', async () => {
    const portal = c('p1', 'portal', 'example/portal', { project: 'other' });
    const s = await setup([portal, app(partOf('portal')), worker()]);
    expect(await s.cards()).toEqual({ portal: ['jellyfin'], 'media-worker': [] });
    await s.hide('p1');
    expect(await s.cards()).toEqual({ 'media-worker': [] });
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

it('hiding an app hides that app with its helpers and nothing else (random labs)', async () => {
  let seed = 7;
  const random = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
  const images = [
    'jellyfin/jellyfin',
    'ghcr.io/immich-app/immich-server',
    'ghcr.io/immich-app/immich-machine-learning',
    'linuxserver/sonarr',
    'postgres:16',
    'example/worker',
    'example/tool',
  ];
  const s = await setup([app()]);
  const scan = async (list: ReturnType<typeof container>[]) => {
    s.fake.state.containers = list;
    await s.fullScan();
    return s.cards();
  };
  /** Every name on the dashboard, as a card or on one. */
  const seen = (cards: Record<string, string[]>) =>
    Object.entries(cards)
      .flatMap(([name, helpers]) => [name, ...helpers])
      .sort();
  for (let lab = 0; lab < 100; lab++) {
    const size = 3 + random(6);
    const names = Array.from(
      { length: size },
      (_, i) =>
        `${['one', 'two'][random(2)]}-${['db', 'worker', 'web', 'learning'][random(4)]}-${i}`,
    );
    const make = (
      i: number,
      more: Record<string, string> = {},
      name = names[i]!,
      id = `l${lab}c${i}`,
    ) =>
      container({
        id,
        name,
        image: specs[i]!.image,
        project: specs[i]!.project,
        service: `s${lab}-${i}`,
        labels: { ...specs[i]!.labels, ...more },
      });
    const specs = names.map(() => ({
      image: images[random(images.length)]!,
      project: ['north', 'south'][random(2)]!,
      labels: (random(4) === 0
        ? { 'homegantry.partof': random(5) === 0 ? 'none' : names[random(size)]! }
        : {}) as Record<string, string>,
    }));
    // The dashboard folds two links deep; longer chains have a test of their own.
    for (const spec of specs) {
      const named = specs[names.indexOf(spec.labels['homegantry.partof'] ?? '')];
      if (named?.labels['homegantry.partof']) spec.labels = {};
    }
    const all = names.map((_, i) => make(i));
    const before = await scan(all);
    const shown = Object.keys(before);
    if (shown.length === 0) continue;
    const target = shown[random(shown.length)]!;
    const at = names.indexOf(target);
    const family = [target, ...before[target]!];
    // These are hidden by default when they are nobody's helper.
    const others = seen(before).filter(
      (x) => !family.includes(x) && !/postgres|learning/.test(specs[names.indexOf(x)]!.image),
    );
    const about = JSON.stringify({ target, names, specs });

    const check = (cards: Record<string, string[]>, how: string) => {
      const now = seen(cards);
      expect(
        now.filter((x) => family.includes(x)),
        `${how} shows ${about}`,
      ).toEqual([]);
      expect(
        others.filter((x) => !now.includes(x)),
        `${how} loses ${about}`,
      ).toEqual([]);
    };

    // By a label.
    const labelled = all.map((x, i) => (i === at ? make(i, { 'homegantry.hidden': 'true' }) : x));
    check(await scan(labelled), 'label');

    // By an edit, and while the app or one of its helpers is recreated.
    await scan(all);
    await s.hide(`l${lab}c${at}`);
    check(await s.cards(), 'edit');
    expect((await s.all())[target], `editor ${about}`).toEqual(before[target]);
    for (const name of [target, ...before[target]!]) {
      const i = names.indexOf(name);
      const extra = make(i, {}, `0a1b2c3d4e5f_${name}`, `l${lab}new`);
      check(await scan([extra, ...all]), `recreate ${name}`);
    }
  }
}, 60_000);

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
