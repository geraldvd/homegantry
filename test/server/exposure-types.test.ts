/** What Traefik reports counts more than what a middleware is called. */
import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';
import { container } from '../fixtures/containers.js';
import { startFakeTraefik } from '../fixtures/traefik.js';
import { loadApp } from '../helpers.js';

let stop: (() => Promise<void>) | undefined;
afterEach(async () => {
  await stop?.();
  stop = undefined;
});

type Middleware = { name: string; type: string } & Record<string, unknown>;

/** The badge of an app whose only route has these middlewares (all of them, or `use`). */
async function badge(middlewares: Middleware[], { use = [] as string[], map = '' } = {}) {
  const traefik = await startFakeTraefik({
    routers: [
      {
        name: 'jellyfin@docker',
        provider: 'docker',
        status: 'enabled',
        rule: 'Host(`jellyfin.example.com`)',
        service: 'jellyfin',
        entryPoints: ['websecure'],
        tls: {},
        middlewares: use.length > 0 ? use : middlewares.map((m) => m.name),
      },
    ],
    services: [],
    middlewares,
  });
  stop = traefik.close;
  const lab = [
    container({
      name: 'jellyfin',
      image: 'jellyfin/jellyfin',
      project: 'media',
      labels: { 'traefik.http.routers.jellyfin.rule': 'Host(`jellyfin.example.com`)' },
    }),
  ];
  const s = await loadApp(lab, {
    HOMEGANTRY_TRAEFIK_API_URL: traefik.url,
    HOMEGANTRY_EXPOSURE_MAP: map,
  });
  const res = await request(s.app).get('/api/services').expect(200);
  return { ...res.body[0], text: res.text } as {
    exposure: string;
    exposureSource: string;
    text: string;
  };
}

const list = (name: string, sourceRange?: unknown, type = 'ipallowlist', key = 'ipAllowList') => ({
  name,
  type,
  [key]: sourceRange === undefined ? {} : { sourceRange },
});

describe('a name that promises more than the type', () => {
  it.each([
    ['authentik-headers@file', 'headers'],
    ['no-ipallowlist-just-compress@file', 'compress'],
    ['authelia-errors@docker', 'errors'],
    ['forwardauth-prefix@file', 'stripprefix'],
  ])('%s (%s) is public', async (name, type) => {
    expect((await badge([{ name, type }])).exposure).toBe('public');
  });

  it('a group is judged by its members', async () => {
    const chain = { name: 'authelia-chain@file', type: 'chain', chain: { middlewares: ['gzip'] } };
    const gzip = { name: 'gzip@file', type: 'compress' };
    const login = { name: 'gzip@file', type: 'forwardauth' };
    expect((await badge([chain, gzip], { use: [chain.name] })).exposure).toBe('public');
    await stop?.();
    expect((await badge([chain, login], { use: [chain.name] })).exposure).toBe('sso');
  });

  it('the map of the owner still wins', async () => {
    const map = 'authentik-headers=sso';
    const result = await badge([{ name: 'authentik-headers@file', type: 'headers' }], { map });
    expect(result.exposure).toBe('sso');
  });

  it('a plugin and a middleware that is not reported still go by name', async () => {
    expect((await badge([{ name: 'authentik@file', type: 'my-plugin' }])).exposure).toBe('sso');
    await stop?.();
    expect((await badge([], { use: ['authentik@file'] })).exposure).toBe('sso');
  });
});

describe('an address list', () => {
  it.each([
    [['0.0.0.0/0']],
    [['::/0']],
    [['192.168.1.0/24', '0.0.0.0/0']],
    [['0.0.0.0/1', '128.0.0.0/1']],
    [['128.0.0.0/1', '64.0.0.0/2', '0.0.0.0/2']],
    [['::/1', '8000::/1']],
    [['2000::/3']],
    [['2000::/4', '3000::/4']],
    [['::ffff:0:0/96']],
    [['::ffff:0.0.0.0/97', '::ffff:128.0.0.0/97']],
    [['203.0.113.7/0']],
    // Everything except private and reserved addresses.
    [['0.0.0.0/1', '128.0.0.0/2', '192.0.0.0/3']],
    [['0.0.0.0/0', 'nonsense']],
  ])('%j lets everybody in: public', async (ranges) => {
    const result = await badge([list('lan-ipallowlist@file', ranges)]);
    expect(result.exposure).toBe('public');
    expect(result.exposureSource).toBe('Address list lan-ipallowlist lets every address in');
    for (const range of ranges) expect(result.text).not.toContain(range);
  });

  it.each([
    [['192.168.1.0/24']],
    [['0.0.0.0']],
    [['0.0.0.0/32', '::/128']],
    [['0.0.0.0/1']],
    [['0.0.0.0/1', '128.0.0.0/2']],
    [['10.0.0.0/8', '172.16.0.0/12', '192.168.0.0/16', 'fd00::/8']],
    [['2000::/4', 'fd00::/8']],
    [['::ffff:0:0/97']],
    [['203.0.113.7', '2001:db8::1']],
  ])('%j does not: private', async (ranges) => {
    expect((await badge([list('office@file', ranges)])).exposure).toBe('private');
  });

  it('of Traefik 2 is judged the same', async () => {
    const open = list('office@file', ['0.0.0.0/0'], 'ipwhitelist', 'ipWhiteList');
    expect((await badge([open])).exposure).toBe('public');
  });

  it.each([[undefined], [[]], ['0.0.0.0/0'], [['nonsense', '192.168.1.0/24']], [[7]]])(
    'with addresses that cannot be read (%j) is unknown, whatever its name',
    async (ranges) => {
      expect((await badge([list('lan-ipallowlist@file', ranges)])).exposure).toBe('unknown');
    },
  );

  it('for everybody next to a login leaves the login', async () => {
    const login = { name: 'login@file', type: 'forwardauth' };
    const result = await badge([list('open@file', ['0.0.0.0/0']), login]);
    expect(result.exposure).toBe('sso');
    expect(result.exposureSource).not.toContain('open');
  });

  it('for everybody is private when the owner says so', async () => {
    const result = await badge([list('office-gate@file', ['0.0.0.0/0'])], {
      map: 'office-*=private',
    });
    expect(result.exposure).toBe('private');
  });
});
