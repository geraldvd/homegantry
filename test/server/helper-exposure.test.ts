/** A helper with its own Traefik route has its own exposure, next to the one of its app. */
import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';
import { container } from '../fixtures/containers.js';
import { startFakeTraefik } from '../fixtures/traefik.js';
import { loadApp, openSse } from '../helpers.js';

let stop: (() => Promise<void>) | undefined;
afterEach(async () => {
  await stop?.();
  stop = undefined;
});

const router = (name: string, middlewares: string[] = []) => ({
  name: `${name}@docker`,
  provider: 'docker',
  status: 'enabled',
  rule: `Host(\`${name}.example.com\`)`,
  service: name,
  entryPoints: ['websecure'],
  tls: {},
  middlewares,
});

const routed = (name: string, image: string) =>
  container({
    name,
    image,
    project: 'media',
    labels: { [`traefik.http.routers.${name}.rule`]: `Host(\`${name}.example.com\`)` },
  });

const lab = () => [
  routed('jellyfin', 'jellyfin/jellyfin'),
  routed('media-worker', 'example/worker'),
  container({ name: 'media-cache', image: 'redis:7', project: 'media' }),
];

describe('exposure of helpers', () => {
  it('is in the list and the live updates, only for a helper with a route', async () => {
    const traefik = await startFakeTraefik({
      routers: [router('jellyfin', ['login@docker']), router('media-worker')],
      services: [],
      middlewares: [{ name: 'login@docker', type: 'forwardauth' }],
    } as never);
    stop = traefik.close;
    const s = await loadApp(lab(), { HOMEGANTRY_TRAEFIK_API_URL: traefik.url });
    const res = await request(s.app).get('/api/services').expect(200);
    expect(res.body).toHaveLength(1);
    expect(res.body[0].exposure).toBe('sso');
    const helpers = Object.fromEntries(
      res.body[0].helpers.map((h: { containerName: string }) => [h.containerName, h]),
    );
    expect(helpers['media-worker']).toMatchObject({
      exposure: 'public',
      exposureSource: 'No access middleware on the router',
    });
    expect(helpers['media-cache']).not.toHaveProperty('exposure');
    const sse = await openSse(s.app);
    await sse.waitFor(1);
    expect(sse.events[0]!.data).toEqual(res.body);
    sse.close();
  });

  it('is absent without the Traefik API', async () => {
    const s = await loadApp(lab());
    expect((await request(s.app).get('/api/services')).text).not.toContain('exposure');
  });
});
