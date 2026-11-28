/**
 * M6 demo mode (`HOMEGANTRY_DEMO=true`): a made-up lab, safe to put on the internet. It never
 * touches the Docker socket, the Traefik API or the network, editing is refused whatever else is
 * configured, and nothing is ever written to (or read from) the data directory.
 */
import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import path from 'node:path';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as demoData from '../../server/demo/containers.js';
import { container } from '../../server/demo/containers.js';
import { demoDockerClient } from '../../server/demo/docker.js';
import * as demoTraefikData from '../../server/demo/traefik.js';
import { exampleHealth } from '../../server/demo/health.js';
import { demoManualServices } from '../../server/demo/manual.js';
import * as fixtureContainers from '../fixtures/containers.js';
import * as fixtureTraefik from '../fixtures/traefik.js';
import { startFakeTraefik, type TraefikFixture } from '../fixtures/traefik.js';
import { loadServer, makeTempDir } from '../helpers.js';

const dockerode = vi.hoisted(() => ({ constructed: 0 }));
vi.mock('dockerode', () => ({
  default: class {
    constructor() {
      dockerode.constructed++;
    }
    listContainers() {
      return Promise.reject(new Error('no Docker in this test'));
    }
    getEvents() {
      return Promise.reject(new Error('no Docker in this test'));
    }
  },
}));

const TOKEN = 'change-me-0123456789abcdefghij';
const cleanups: Array<() => unknown> = [];

beforeEach(() => {
  // Keep the test output readable (and let the #86 tests read what was logged).
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'log').mockImplementation(() => {});
});

afterEach(async () => {
  for (const fn of cleanups.splice(0).reverse()) await fn();
  vi.restoreAllMocks();
  dockerode.constructed = 0;
});

/** A TCP server standing in for a Docker daemon (`DOCKER_HOST`): counts every connection. */
async function startFakeDaemon() {
  let connections = 0;
  const server = net.createServer((socket) => {
    connections++;
    socket.destroy();
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  cleanups.push(() => new Promise((resolve) => server.close(resolve)));
  return { port: (server.address() as net.AddressInfo).port, connections: () => connections };
}

/**
 * Load the server with Docker (TCP) and the Traefik API configured and reachable, so a request to
 * either would be seen. `demo` switches demo mode on.
 */
async function loadWithBackends(
  demo: boolean,
  env: Record<string, string> = {},
  traefikData?: TraefikFixture,
) {
  const daemon = await startFakeDaemon();
  const traefik = await startFakeTraefik(traefikData);
  cleanups.push(() => traefik.close());
  const server = await loadServer({
    ...(demo ? { HOMEGANTRY_DEMO: 'true' } : {}),
    DOCKER_HOST: `tcp://127.0.0.1:${daemon.port}`,
    HOMEGANTRY_TRAEFIK_API_URL: traefik.url,
    HOMEGANTRY_HEALTHCHECK_TIMEOUT: '0.2',
    ...env,
  });
  const routes = await import('../../server/routes.js');
  const health = await import('../../server/health.js');
  cleanups.push(() => {
    server.stopWatching();
    health.stopHealthChecks();
  });
  return { ...server, ...routes, ...health, daemon, traefik };
}

/** Spies on every way the server could open a connection. */
function spyOnNetwork() {
  return {
    connect: vi.spyOn(net.Socket.prototype, 'connect'),
    fetch: vi.spyOn(globalThis, 'fetch'),
    http: vi.spyOn(http, 'request'),
    https: vi.spyOn(https, 'request'),
  };
}

async function demoApp(env: Record<string, string> = {}) {
  const s = await loadWithBackends(true, env);
  await s.fullScan();
  await s.checkServicesNow();
  const clientDir = path.join(s.dataDir, 'client');
  fs.mkdirSync(clientDir);
  fs.writeFileSync(path.join(clientDir, 'index.html'), '<!doctype html><title>HomeGantry</title>');
  return { ...s, app: s.createApp(clientDir) };
}

describe('demo mode: no Docker, Traefik or network access', () => {
  it('never creates a Docker client, calls the Traefik API or sends a health check', async () => {
    const s = await loadWithBackends(true);
    const net = spyOnNetwork();

    await s.startWatching();
    await s.refreshTraefik({ force: true });
    await s.fullScan();
    await s.checkServicesNow();
    s.startServiceHealthChecks();
    await new Promise((r) => setTimeout(r, 300));

    expect(s.getServices().length).toBeGreaterThan(20);
    expect(dockerode.constructed).toBe(0);
    expect(s.daemon.connections()).toBe(0);
    expect(s.traefik.requests).toEqual([]);
    expect(net.connect).not.toHaveBeenCalled();
    expect(net.fetch).not.toHaveBeenCalled();
    expect(net.http).not.toHaveBeenCalled();
    expect(net.https).not.toHaveBeenCalled();
  });

  it('(control) the same setup without demo mode does reach Docker, Traefik and the network', async () => {
    // No routes: the health check must only ever reach the local service below.
    const s = await loadWithBackends(false, {}, { routers: [], services: [], middlewares: [] });
    const net = spyOnNetwork();
    await s.refreshTraefik({ force: true });
    // One local service, so the health check has something to request (never a real host).
    s.setDockerClient(
      demoDockerClient([
        container({
          name: 'app',
          image: 'example/app:1',
          project: 'x',
          labels: { 'homegantry.url': s.traefik.url },
        }),
      ]),
    );
    await s.fullScan();
    await s.checkServicesNow();

    expect(dockerode.constructed).toBeGreaterThan(0);
    expect(s.traefik.requests.length).toBeGreaterThan(0);
    expect(net.fetch).toHaveBeenCalled();
    expect(net.http.mock.calls.length + net.https.mock.calls.length).toBeGreaterThan(0);
  });

  it('logs that it runs in demo mode', async () => {
    const s = await loadWithBackends(true);
    const auth = await import('../../server/auth.js');
    expect(auth.securitySummary().info.join('\n')).toMatch(/demo mode/);
    expect(s.config.demo).toBe(true);
  });
});

describe('demo mode: quiet logs (#86)', () => {
  it('does not log the made-up health transitions of the example lab', async () => {
    const s = await loadWithBackends(true);
    await s.startWatching();
    await s.checkServicesNow();
    await s.checkServicesNow();
    s.stopWatching();
    const logged = [
      ...vi.mocked(console.warn).mock.calls,
      ...vi.mocked(console.log).mock.calls,
    ].map((args) => args.join(' '));
    expect(logged.filter((line) => /\[(health|traefik|docker)\]/.test(line))).toEqual([]);
    // The lab does have "down" examples: they are shown, only not logged.
    expect(Object.values(exampleHealth).filter((state) => state !== 'up').length).toBeGreaterThan(
      0,
    );
  });

  it('(control) outside demo mode a service going down is logged', async () => {
    const s = await loadWithBackends(false, {}, { routers: [], services: [], middlewares: [] });
    s.setDockerClient(
      demoDockerClient([
        container({
          name: 'app',
          image: 'example/app:1',
          project: 'x',
          // Nothing listens on port 9 (discard) on the loopback address.
          labels: { 'homegantry.url': 'http://127.0.0.1:9' },
        }),
      ]),
    );
    await s.fullScan();
    await s.checkServicesNow();
    const warned = vi.mocked(console.warn).mock.calls.map((args) => args.join(' '));
    expect(warned.some((line) => line.includes('[health]'))).toBe(true);
  });

  it('logs one line at start that demo mode is on', async () => {
    await loadWithBackends(true);
    const auth = await import('../../server/auth.js');
    const { errors, info } = auth.securitySummary();
    expect(errors).toEqual([]);
    expect(info).toHaveLength(1);
    expect(info[0]).toMatch(/^demo mode/);
  });
});

describe('demo mode: the example lab', () => {
  it('shows about 30 cards across stacks, categories and hosts', async () => {
    const { app } = await demoApp();
    const { body } = await request(app).get('/api/services').expect(200);
    expect(body.length).toBeGreaterThanOrEqual(20);
    expect(body.length).toBeLessThanOrEqual(32);
    const stacks = new Set(body.map((s: { stack?: string }) => s.stack).filter(Boolean));
    const categories = new Set(body.map((s: { category: string }) => s.category));
    const hosts = new Set(
      body
        .map((s: { url: string }) => (URL.canParse(s.url) ? new URL(s.url).hostname : ''))
        .filter(Boolean),
    );
    expect(stacks.size).toBeGreaterThanOrEqual(5);
    expect(categories.size).toBeGreaterThanOrEqual(5);
    expect(hosts.size).toBeGreaterThanOrEqual(5);
  });

  it('has every exposure level, every health state, manual services and a stopped container', async () => {
    const { app } = await demoApp();
    const { body } = await request(app).get('/api/services').expect(200);
    const exposures = new Set(body.map((s: { exposure?: string }) => s.exposure));
    for (const level of ['public', 'sso', 'private', 'unknown']) expect(exposures).toContain(level);

    const health = body.map((s: { health?: { status: string; reason?: string } }) =>
      s.health ? `${s.health.status}:${s.health.reason ?? ''}` : 'none',
    );
    for (const state of ['up:', 'down:http', 'down:timeout', 'down:unreachable', 'unknown:tls']) {
      expect(health).toContain(state);
    }
    expect(body.some((s: { healthcheckDisabled?: boolean }) => s.healthcheckDisabled)).toBe(true);
    expect(body.filter((s: { source: string }) => s.source === 'manual')).toHaveLength(
      demoManualServices.length,
    );
    expect(body.filter((s: { source: string }) => s.source === 'traefik').length).toBeGreaterThan(
      0,
    );
    expect(body.some((s: { status: string }) => s.status === 'stopped')).toBe(true);
  });

  it('M7: folds the AIO-like install and the Dawarich database + dump stack', async () => {
    const { app } = await demoApp();
    const { body } = await request(app).get('/api/services').expect(200);
    type Card = {
      id: string;
      name: string;
      helpers?: Array<{ containerName: string; status: string }>;
    };
    const aio = (body as Card[]).find((s) => s.id === 'id-nextcloud-aio-apache');
    expect(aio).toMatchObject({ name: 'Nextcloud' });
    expect(aio!.helpers).toHaveLength(11);
    const dawarich = (body as Card[]).find((s) => s.id === 'id-dawarich');
    expect(dawarich!.helpers!.map((h) => [h.containerName, h.status])).toEqual([
      ['dawarich-db-dump', 'stopped'],
      ['dawarich_db', 'running'],
    ]);
    // Neither shows up as a card of its own.
    const ids = (body as Card[]).map((s) => s.id);
    expect(ids).not.toContain('id-nextcloud-aio-database');
    expect(ids).not.toContain('id-dawarich-db-dump');
  });

  it('uses only example hosts and addresses', async () => {
    const { app } = await demoApp();
    const { body } = await request(app).get('/api/services').expect(200);
    for (const svc of body as Array<{ url: string }>) {
      if (svc.url === '#') continue;
      const host = new URL(svc.url).hostname;
      expect(host, svc.url).toMatch(/(^|\.)example\.com$|^192\.168\.1\.\d{1,3}$/);
    }
  });

  it('tells the client it is a demo (and only in demo mode)', async () => {
    const { app } = await demoApp();
    const { body } = await request(app).get('/api/ui-config').expect(200);
    expect(body.demo).toBe(true);
    const normal = await loadServer({ HOMEGANTRY_DEMO: 'false' });
    const { publicUiConfig } = await import('../../server/sanitize.js');
    expect(normal.config.demo).toBe(false);
    expect(publicUiConfig()).not.toHaveProperty('demo');
  });
});

describe('demo mode: edits cannot persist', () => {
  // Every way of enabling editing at once: demo mode must still refuse.
  const EDIT_ENV = {
    HOMEGANTRY_ADMIN_TOKEN: TOKEN,
    HOMEGANTRY_AUTH_HEADER: 'Remote-User',
    HOMEGANTRY_TRUSTED_PROXIES: '127.0.0.1, ::1',
    HOMEGANTRY_READONLY: 'false',
  };

  it('refuses every write, even with a valid token or auth header', async () => {
    const { app, dataDir } = await demoApp(EDIT_ENV);
    const before = (await request(app).get('/api/services')).body;
    const writes = [
      request(app).put('/api/services/id-jellyfin/override').send({ hidden: true }),
      request(app).delete('/api/services/id-jellyfin/override'),
      request(app)
        .post('/api/services/manual')
        .send({ displayName: 'X', url: 'https://x.example.com' }),
      request(app).put('/api/services/manual/demo-router').send({ displayName: 'X' }),
      request(app).delete('/api/services/manual/demo-router'),
      request(app).patch('/api/settings').send({ columns: 2 }),
      request(app).patch('/api/stacks/media').send({ visible: false }),
    ];
    for (const write of writes) {
      const res = await write.set('Authorization', `Bearer ${TOKEN}`).set('Remote-User', 'alice');
      expect(res.status).toBe(403);
      expect(res.body.error).toMatch(/demo mode/);
    }
    const auth = await request(app).get('/api/auth').set('Authorization', `Bearer ${TOKEN}`);
    expect(auth.body).toMatchObject({ canEdit: false, readonly: true });
    expect(auth.body.methods).toEqual({ token: false, header: false });
    expect((await request(app).get('/api/services')).body).toEqual(before);
    expect(fs.readdirSync(dataDir).filter((f) => f !== 'client')).toEqual([]);
  });

  it('keeps stores in memory only: nothing is written to or read from the data directory', async () => {
    const dir = makeTempDir();
    fs.writeFileSync(
      path.join(dir, 'overrides.json'),
      JSON.stringify({ 'id-jellyfin': { hidden: true } }),
    );
    fs.writeFileSync(path.join(dir, 'settings.json'), JSON.stringify({ dashboardTitle: 'Mine' }));
    const s = await demoApp({ HOMEGANTRY_DATA_DIR: dir });

    expect(s.overridesStore.get()).toEqual({});
    expect(s.settingsStore.get().dashboardTitle).toBe('HomeGantry');
    const { body } = await request(s.app).get('/api/services');
    expect(body.map((x: { id: string }) => x.id)).toContain('id-jellyfin');

    // Even a direct store write stays in memory.
    s.settingsStore.set({ ...s.settingsStore.get(), columns: 2 });
    s.manualServicesStore.set([]);
    expect(fs.readdirSync(dir).sort()).toEqual(['overrides.json', 'settings.json']);
    expect(JSON.parse(fs.readFileSync(path.join(dir, 'settings.json'), 'utf-8'))).toEqual({
      dashboardTitle: 'Mine',
    });
  });
});

describe('one source for the example lab', () => {
  it('the test fixtures re-export the demo data (same objects, not a copy)', () => {
    expect(fixtureContainers.exampleLab).toBe(demoData.exampleLab);
    expect(fixtureContainers.knowledgeBaseExamples).toBe(demoData.knowledgeBaseExamples);
    expect(fixtureContainers.container).toBe(demoData.container);
    expect(fixtureContainers.helperExamples).toBe(demoData.helperExamples);
    expect(fixtureContainers.aioContainers).toBe(demoData.aioContainers);
    expect(fixtureTraefik.exampleTraefik).toBe(demoTraefikData.exampleTraefik);
    expect(demoData.demoContainers).toEqual([
      ...demoData.exampleLab,
      ...demoData.knowledgeBaseExamples,
      ...demoData.demoExtras,
      ...demoData.helperExamples,
    ]);
  });

  it('npm run dev:fixture serves the same data', () => {
    const script = fs.readFileSync(path.resolve('scripts/dev-fixture.ts'), 'utf-8');
    for (const name of [
      'demoContainers',
      'demoTraefik',
      'demoManualServices',
      'exampleHealthState',
    ]) {
      expect(script, name).toContain(name);
    }
    expect(script).not.toMatch(/container\(\{/);
  });

  it('demo mode lists exactly the shared containers, routes and manual services', async () => {
    const { app } = await demoApp();
    const { body } = await request(app).get('/api/services');
    const ids = new Set(body.map((s: { id: string }) => s.id));
    // M7: and every helper folded into a card.
    for (const s of body as Array<{ helpers?: Array<{ id: string }> }>) {
      for (const h of s.helpers ?? []) ids.add(h.id);
    }
    // Every container except the hidden infrastructure one (MariaDB).
    for (const c of demoData.demoContainers.filter((c) => c.Image !== 'mariadb:11')) {
      expect(ids, c.Id).toContain(c.Id);
    }
    for (const m of demoManualServices) expect(ids).toContain(m.id);
    expect(ids).toContain('traefik-proxmox-file');
  });
});
