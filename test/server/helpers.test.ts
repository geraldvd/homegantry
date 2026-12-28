/**
 * M7 (#93) item 3: helper containers (databases, caches, dump/backup sidecars, the many
 * containers of Nextcloud All-in-One) fold into the card of the app they belong to.
 */
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { HELPER_NAMES, isHelperName } from '../../server/helpers.js';
import { container } from '../fixtures/containers.js';
import { aioContainers, appWithDbAndDump } from '../fixtures/homelab.js';
import { loadApp, openSse, type Env } from '../helpers.js';

const TOKEN = 'change-me-0123456789abcdefghij';
const auth = { Authorization: `Bearer ${TOKEN}` };

interface ApiHelper {
  id: string;
  name: string;
  status: string;
  containerName: string;
  url?: string;
}
interface ApiService {
  id: string;
  name: string;
  category: string;
  status: string;
  hidden: boolean;
  url: string;
  helpers?: ApiHelper[];
  partOf?: string;
  health?: unknown;
}

async function setup(containers: ReturnType<typeof container>[], env: Env = {}) {
  const s = await loadApp(containers, {
    HOMEGANTRY_COMPOSE_ONLY: 'false',
    HOMEGANTRY_ADMIN_TOKEN: TOKEN,
    ...env,
  });
  const list = async (includeHidden = false): Promise<ApiService[]> =>
    (
      await request(s.app)
        .get(`/api/services${includeHidden ? '?includeHidden=true' : ''}`)
        .set(auth)
        .expect(200)
    ).body;
  return { ...s, list };
}

const byId = (services: ApiService[], id: string) => services.find((s) => s.id === id);

describe('helper names (compose rule)', () => {
  it('defines the list of helper service names', () => {
    expect(HELPER_NAMES).toEqual(
      expect.arrayContaining(['db', 'database', 'redis', 'cache', 'dump', 'backup', 'cron']),
    );
  });

  it.each([
    'db',
    'DB',
    'database',
    'redis',
    'app-db',
    'app_db',
    'dawarich_db',
    'db-dump',
    'app-backup',
    'nextcloud-cron',
    'immich_redis',
    'immich_postgres',
    'paperless-db-1',
    'app-worker',
    'app.cache',
  ])('%s is a helper name', (name) => {
    expect(isHelperName(name)).toBe(true);
  });

  it.each([
    'app',
    'jellyfin',
    'dbeaver',
    'redis-commander',
    'backup-ui',
    'database-admin',
    'mydb',
    'cronicle',
    '',
    undefined,
  ])('%s is not', (name) => {
    expect(isHelperName(name)).toBe(false);
  });
});

describe('Nextcloud All-in-One (partOf in the knowledge base)', () => {
  it('renders as one Nextcloud card in Storage with "+N helpers"', async () => {
    const { list } = await setup(aioContainers());
    const services = await list();
    expect(services).toHaveLength(1);
    const [card] = services;
    expect(card).toMatchObject({
      id: 'id-nextcloud-aio-apache',
      name: 'Nextcloud',
      category: 'Storage',
      url: 'https://files.example.com',
    });
    expect(card!.helpers).toHaveLength(11);
    expect(card!.helpers!.map((h) => h.containerName)).toContain('nextcloud-aio-mastercontainer');
  });

  it('the database and Redis helpers do not appear anywhere else, not even for editors', async () => {
    const { list } = await setup(aioContainers());
    for (const services of [await list(), await list(true)]) {
      const ids = services.map((s) => s.id);
      expect(ids).toEqual(['id-nextcloud-aio-apache']);
    }
    const helpers = (await list())[0]!.helpers!;
    expect(helpers.find((h) => h.id === 'id-nextcloud-aio-database')).toMatchObject({
      name: 'PostgreSQL',
      status: 'running',
    });
    expect(helpers.find((h) => h.id === 'id-nextcloud-aio-redis')).toMatchObject({
      name: 'Redis',
    });
  });

  it('the master container is a helper with its own link (the AIO interface)', async () => {
    const { list } = await setup(aioContainers());
    const master = (await list())[0]!.helpers!.find(
      (h) => h.containerName === 'nextcloud-aio-mastercontainer',
    );
    expect(master).toMatchObject({ name: 'Nextcloud AIO', url: 'http://192.168.1.100:8080' });
  });

  it('attaches AIO helpers to the AIO Nextcloud, not to another Nextcloud in a Compose stack', async () => {
    const { list } = await setup([
      container({ id: 'other', name: 'nextcloud', image: 'nextcloud:30', project: 'cloud' }),
      ...aioContainers(),
    ]);
    const services = await list();
    expect(services.map((s) => s.id).sort()).toEqual(['id-nextcloud-aio-apache', 'other']);
    expect(byId(services, 'other')!.helpers).toBeUndefined();
    expect(byId(services, 'id-nextcloud-aio-apache')!.helpers).toHaveLength(11);
  });

  it('without its app, a partOf helper stays a card of its own', async () => {
    const { list } = await setup(
      aioContainers().filter((c) => c.Names[0] !== '/nextcloud-aio-apache'),
    );
    const services = await list(true);
    expect(services.find((s) => s.name === 'Nextcloud AIO')).toBeDefined();
    expect(services.every((s) => !s.helpers)).toBe(true);
  });

  it('Immich machine learning folds into Immich', async () => {
    const { list } = await setup([
      container({ id: 'srv', name: 'immich_server', image: 'ghcr.io/immich-app/immich-server' }),
      container({
        id: 'ml',
        name: 'immich_machine_learning',
        image: 'ghcr.io/immich-app/immich-machine-learning',
      }),
    ]);
    const services = await list(true);
    expect(services.map((s) => s.id)).toEqual(['srv']);
    expect(services[0]!.helpers!.map((h) => h.id)).toEqual(['ml']);
  });
});

describe('Compose stacks (generic rule)', () => {
  it('app + PostGIS database + db-dump sidecar render as one card', async () => {
    const { list } = await setup(appWithDbAndDump());
    const services = await list(true);
    expect(services).toHaveLength(1);
    expect(services[0]).toMatchObject({ id: 'id-tracker-app', name: 'Dawarich' });
    expect(services[0]!.helpers!.map((h) => h.containerName).sort()).toEqual([
      'tracker-db-dump',
      'tracker_db',
    ]);
  });

  it('a project with two apps folds nothing', async () => {
    const { list } = await setup([
      container({ id: 'jf', name: 'jellyfin', image: 'jellyfin/jellyfin', project: 'media' }),
      container({ id: 'so', name: 'sonarr', image: 'linuxserver/sonarr', project: 'media' }),
      container({ id: 'db', name: 'media-db', image: 'postgres:16', project: 'media' }),
      container({ id: 'bk', name: 'media-backup', image: 'example/backup', project: 'media' }),
    ]);
    const services = await list(true);
    expect(services.map((s) => s.id).sort()).toEqual(['bk', 'db', 'jf', 'so']);
    expect(services.every((s) => !s.helpers)).toBe(true);
    // As before M7: the database is still hidden as infrastructure.
    expect(byId(services, 'db')!.hidden).toBe(true);
  });

  it('a project without a recognised app folds nothing', async () => {
    const { list } = await setup([
      container({ id: 'app', name: 'custom', image: 'registry.example.com/x/app', project: 'x' }),
      container({ id: 'db', name: 'custom-db', image: 'postgres:16', project: 'x' }),
    ]);
    expect((await list(true)).every((s) => !s.helpers)).toBe(true);
  });

  it('folds a cron container of the same app (service name "cron")', async () => {
    const { list } = await setup([
      container({ id: 'app', name: 'nextcloud', image: 'nextcloud:30', project: 'nc' }),
      container({
        id: 'cron',
        name: 'nc-cron',
        service: 'cron',
        image: 'nextcloud:30',
        project: 'nc',
      }),
      container({
        id: 'redis',
        name: 'nc-redis',
        service: 'redis',
        image: 'redis:7',
        project: 'nc',
      }),
    ]);
    const services = await list(true);
    expect(services.map((s) => s.id)).toEqual(['app']);
    expect(services[0]!.helpers!.map((h) => h.id).sort()).toEqual(['cron', 'redis']);
  });

  it('does not fold an unrelated container without a helper name', async () => {
    const { list } = await setup([
      container({ id: 'app', name: 'dawarich', image: 'freikin/dawarich', project: 'p' }),
      container({ id: 'tool', name: 'some-tool', image: 'example/tool', project: 'p' }),
    ]);
    const services = await list(true);
    expect(services.map((s) => s.id).sort()).toEqual(['app', 'tool']);
  });
});

describe('helper status', () => {
  it('lists each helper with its status; a stopped helper puts a warning on the app, not Down', async () => {
    const { list } = await setup(
      aioContainers({
        state: { redis: 'exited', talk: 'restarting' },
        status: { redis: 'Exited (137) 5 minutes ago', imaginary: 'Up 2 hours (unhealthy)' },
      }),
    );
    const [card] = await list();
    const status = Object.fromEntries(card!.helpers!.map((h) => [h.containerName, h.status]));
    expect(status).toMatchObject({
      'nextcloud-aio-redis': 'stopped',
      'nextcloud-aio-talk': 'restarting',
      'nextcloud-aio-imaginary': 'unhealthy',
      'nextcloud-aio-database': 'running',
    });
    expect(card!.status).toBe('running');
  });

  it('keeps a stopped helper with its app even when stopped containers are not shown', async () => {
    const s = await setup(
      appWithDbAndDump().map((c, i) => (i === 2 ? { ...c, State: 'exited' } : c)),
    );
    expect(s.config.showStopped).toBe(false);
    const [card] = await s.list();
    expect(card!.helpers!.find((h) => h.containerName === 'tracker-db-dump')!.status).toBe(
      'stopped',
    );
    // Stopped containers that are not helpers stay out, as before.
    s.fake.state.containers = [
      ...appWithDbAndDump(),
      container({ id: 'off', name: 'off', image: 'jellyfin/jellyfin', state: 'exited' }),
    ];
    await s.fullScan();
    expect((await s.list(true)).map((x) => x.id)).not.toContain('off');
  });

  it('a one-shot helper that finished (exit code 0) is "completed", not a warning', async () => {
    const containers = appWithDbAndDump();
    containers[2] = { ...containers[2]!, State: 'exited', Status: 'Exited (0) 1 hour ago' };
    const { list } = await setup(containers);
    const [card] = await list();
    expect(card!.helpers!.find((h) => h.containerName === 'tracker-db-dump')!.status).toBe(
      'completed',
    );
  });
});

describe('helpers are not health-checked', () => {
  const servers: http.Server[] = [];
  afterEach(async () => {
    for (const srv of servers.splice(0)) await new Promise((r) => srv.close(r));
  });

  it('sends no check to a folded helper, even with a URL label', async () => {
    const seen: string[] = [];
    const srv = http.createServer((req, res) => {
      seen.push(req.url ?? '');
      res.writeHead(200).end();
    });
    servers.push(srv);
    await new Promise<void>((resolve) => srv.listen(0, '127.0.0.1', resolve));
    const { port } = srv.address() as AddressInfo;
    const containers = appWithDbAndDump();
    containers[2]!.Labels['homegantry.url'] = `http://127.0.0.1:${port}/helper`;
    containers[0]!.Labels['homegantry.url'] = `http://127.0.0.1:${port}/app`;
    await setup(containers);
    const routes = await import('../../server/routes.js');
    await routes.checkServicesNow();
    expect(seen).toEqual(['/app']);
  });
});

describe('overrides: homegantry.partof label, edit dialog, setting', () => {
  it('homegantry.partof=<container> attaches a container from another project', async () => {
    const { list } = await setup([
      container({ id: 'jf', name: 'jellyfin', image: 'jellyfin/jellyfin', project: 'media' }),
      container({
        id: 'x',
        name: 'subtitle-fetcher',
        image: 'example/fetcher',
        project: 'tools',
        labels: { 'homegantry.partof': 'jellyfin' },
      }),
    ]);
    const services = await list(true);
    expect(services.map((s) => s.id)).toEqual(['jf']);
    expect(services[0]!.helpers!.map((h) => h.id)).toEqual(['x']);
  });

  it('homegantry.partof=<compose service> attaches within the project', async () => {
    const { list } = await setup([
      container({
        id: 'a',
        name: 'p-web-1',
        service: 'web',
        image: 'jellyfin/jellyfin',
        project: 'p',
      }),
      container({
        id: 'b',
        name: 'p-other-1',
        service: 'other',
        image: 'grafana/grafana',
        project: 'p',
      }),
      container({
        id: 'c',
        name: 'p-sidecar-1',
        image: 'example/sidecar',
        project: 'p',
        labels: { 'homegantry.partof': 'web' },
      }),
    ]);
    const services = await list(true);
    expect(byId(services, 'a')!.helpers!.map((h) => h.id)).toEqual(['c']);
    expect(byId(services, 'b')!.helpers).toBeUndefined();
  });

  it('homegantry.partof=none keeps a separate card (and the label is shown to the edit dialog)', async () => {
    const containers = appWithDbAndDump();
    containers[2]!.Labels['homegantry.partof'] = 'none';
    const { list } = await setup(containers);
    const services = await list(true);
    expect(services.map((s) => s.id).sort()).toEqual(['id-tracker-app', 'id-tracker-db-dump']);
    expect(byId(services, 'id-tracker-app')!.helpers!.map((h) => h.id)).toEqual(['id-tracker-db']);
    expect(byId(services, 'id-tracker-db-dump')!.partOf).toBe('none');
  });

  it('an unknown partof target folds nothing', async () => {
    const { list } = await setup([
      container({
        id: 'x',
        name: 'x',
        image: 'example/x',
        labels: { 'homegantry.partof': 'does-not-exist' },
      }),
    ]);
    expect((await list(true)).map((s) => s.id)).toEqual(['x']);
  });

  it('detach and attach in the UI (override partOf) work and persist', async () => {
    const s = await setup([
      ...appWithDbAndDump(),
      container({ id: 'jf', name: 'jellyfin', image: 'jellyfin/jellyfin', project: 'media' }),
    ]);
    // Detach the dump sidecar.
    await request(s.app)
      .put('/api/services/id-tracker-db-dump/override')
      .set(auth)
      .send({ partOf: 'none' })
      .expect(200);
    let services = await s.list(true);
    expect(byId(services, 'id-tracker-db-dump')).toMatchObject({ partOf: 'none' });
    expect(byId(services, 'id-tracker-app')!.helpers!.map((h) => h.id)).toEqual(['id-tracker-db']);

    // Attach it to Jellyfin instead.
    await request(s.app)
      .put('/api/services/id-tracker-db-dump/override')
      .set(auth)
      .send({ partOf: 'jellyfin' })
      .expect(200);
    services = await s.list(true);
    expect(byId(services, 'jf')!.helpers!.map((h) => h.id)).toEqual(['id-tracker-db-dump']);

    // Stored in the data directory.
    const stored = JSON.parse(fs.readFileSync(path.join(s.dataDir, 'overrides.json'), 'utf-8'));
    expect(stored['compose:tracker/db-dump']).toEqual({ partOf: 'jellyfin' });

    // `null` goes back to automatic.
    await request(s.app)
      .put('/api/services/id-tracker-db-dump/override')
      .set(auth)
      .send({ partOf: null })
      .expect(200);
    services = await s.list(true);
    expect(byId(services, 'id-tracker-app')!.helpers).toHaveLength(2);
    expect(byId(services, 'jf')!.helpers).toBeUndefined();
  });

  it('the override beats the label', async () => {
    const containers = appWithDbAndDump();
    containers[2]!.Labels['homegantry.partof'] = 'none';
    const s = await setup(containers);
    s.overridesStore.set({ 'id-tracker-db-dump': { partOf: 'app' } });
    s.rematchService('id-tracker-db-dump');
    expect(byId(await s.list(true), 'id-tracker-app')!.helpers).toHaveLength(2);
  });

  it.each(['', 'a b', '../x', 'x'.repeat(200)])('rejects partOf %j', async (partOf) => {
    const s = await setup(appWithDbAndDump());
    await request(s.app)
      .put('/api/services/id-tracker-db-dump/override')
      .set(auth)
      .send({ partOf })
      .expect(400);
  });

  it('"Show helpers as separate cards" (default off) shows every container as before', async () => {
    const s = await setup(appWithDbAndDump());
    expect((await request(s.app).get('/api/settings')).body.showHelpersSeparately).toBe(false);
    const sse = await openSse(s.app);
    try {
      await sse.waitFor(1);
      await request(s.app)
        .patch('/api/settings')
        .set(auth)
        .send({ showHelpersSeparately: true })
        .expect(200);
      const services = await s.list(true);
      expect(services.map((x) => x.id).sort()).toEqual([
        'id-tracker-app',
        'id-tracker-db',
        'id-tracker-db-dump',
      ]);
      expect(services.every((x) => !x.helpers)).toBe(true);
      // The database is hidden as infrastructure again; the open dashboard is told.
      expect(byId(services, 'id-tracker-db')!.hidden).toBe(true);
      await vi.waitFor(() =>
        expect(sse.events).toContainEqual(
          expect.objectContaining({
            type: 'service_updated',
            data: expect.objectContaining({ id: 'id-tracker-db-dump' }),
          }),
        ),
      );
      // Persisted with the settings.
      const stored = JSON.parse(fs.readFileSync(path.join(s.dataDir, 'settings.json'), 'utf-8'));
      expect(stored.showHelpersSeparately).toBe(true);
    } finally {
      sse.close();
    }
  });
});
