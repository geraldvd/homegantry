import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { exampleTraefik, type TraefikFixture } from '../../server/demo/traefik.js';

// The data lives with the demo (one source for tests, `npm run dev:fixture` and demo mode).
export { demoTraefik, exampleTraefik, type TraefikFixture } from '../../server/demo/traefik.js';

export interface FakeTraefikOptions {
  /** Required `Authorization` header value. */
  authorization?: string;
  /** Items per page (Traefik's `X-Next-Page` pagination). */
  pageSize?: number;
  /** Respond with this status instead of data. */
  status?: number;
  /** Respond with this raw body instead of data. */
  body?: string;
  /** Never respond. */
  hang?: boolean;
}

/** A fake Traefik API on an ephemeral port. `state`/`options` can change between requests. */
export async function startFakeTraefik(
  initial: TraefikFixture = exampleTraefik,
  initialOptions: FakeTraefikOptions = {},
) {
  const control = { state: initial, options: initialOptions };
  const requests: Array<{ url: string; authorization?: string }> = [];

  const server = http.createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://traefik.invalid');
    requests.push({ url: url.pathname + url.search, authorization: req.headers.authorization });
    const { options, state } = control;
    if (options.hang) return;
    if (options.authorization && req.headers.authorization !== options.authorization) {
      res.writeHead(401).end('unauthorized');
      return;
    }
    if (options.status) {
      res.writeHead(options.status).end('error');
      return;
    }
    if (options.body !== undefined) {
      res.writeHead(200, { 'Content-Type': 'application/json' }).end(options.body);
      return;
    }
    const kind = url.pathname.replace('/api/http/', '') as keyof TraefikFixture;
    const items = state[kind];
    if (!items) {
      res.writeHead(404).end('not found');
      return;
    }
    const size = options.pageSize ?? Number(url.searchParams.get('per_page') ?? 100);
    const page = Number(url.searchParams.get('page') ?? 1);
    const slice = items.slice((page - 1) * size, page * size);
    // Traefik sends X-Next-Page: 1 on the last page.
    const next = page * size < items.length ? page + 1 : 1;
    res
      .writeHead(200, { 'Content-Type': 'application/json', 'X-Next-Page': String(next) })
      .end(JSON.stringify(slice));
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${port}`,
    port,
    control,
    requests,
    close: () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  };
}
