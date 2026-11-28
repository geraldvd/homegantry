/**
 * #49: a container whose only published port does not speak HTTP (TURN 3478, SMTP 25/587/1025,
 * ...) gets no link and no HTTP health check, so a healthy service is never shown as Down. A
 * TCP port is checked with a TCP connect instead; an explicit URL still forces HTTP.
 */
import net from 'node:net';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NON_HTTP_PORTS } from '../../server/ports.js';
import { container } from '../fixtures/containers.js';
import { loadApp, loadServer } from '../helpers.js';
import type { MatchInput } from '../../server/matcher.js';

const servers: net.Server[] = [];
const sockets = new Set<net.Socket>();

beforeEach(() => {
  // Down results are logged; keep the test output readable.
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(async () => {
  for (const socket of sockets) socket.destroy();
  sockets.clear();
  for (const server of servers.splice(0)) await new Promise((r) => server.close(r));
  vi.restoreAllMocks();
});

/** A TCP server that accepts connections and says nothing (like an SMTP or TURN port). */
async function tcpListener(): Promise<number> {
  const server = net.createServer((socket) => {
    sockets.add(socket);
    socket.on('error', () => {});
    socket.destroy();
  });
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return (server.address() as net.AddressInfo).port;
}

function input(overrides: Partial<MatchInput>): MatchInput {
  return {
    id: 'abc',
    name: 'some-container',
    image: 'example/unknown:1',
    state: 'running',
    labels: {},
    ports: [],
    ...overrides,
  };
}

async function match(overrides: Partial<MatchInput>) {
  const { matchContainer } = await loadServer({ HOMEGANTRY_HOST: '192.168.1.100' });
  return matchContainer(input(overrides));
}

describe('#49: no link for non-HTTP ports', () => {
  it.each([25, 465, 587, 1025, 3478, 5349, 1883, 5432, 3306, 6379])(
    'port %i is a known non-HTTP port',
    (port) => {
      expect(NON_HTTP_PORTS.has(port)).toBe(true);
    },
  );

  it.each([80, 443, 3000, 8080, 8096, 9000])('port %i is not', (port) => {
    expect(NON_HTTP_PORTS.has(port)).toBe(false);
  });

  it('a TURN server on 3478 gets no URL and a TCP check', async () => {
    const svc = await match({ image: 'coturn/coturn', ports: [{ private: 3478, public: 3478 }] });
    expect(svc.url).toBe('#');
    expect(svc.tcpPort).toBe(3478);
  });

  it('an SMTP relay of an unknown image on 1025 gets no URL and a TCP check', async () => {
    const svc = await match({ ports: [{ private: 1025, public: 1025 }] });
    expect(svc.url).toBe('#');
    expect(svc.tcpPort).toBe(1025);
  });

  it('skips non-HTTP ports and links the first web port (SMTP 1025 + web UI 8025)', async () => {
    const svc = await match({
      ports: [
        { private: 1025, public: 1025 },
        { private: 8025, public: 8025 },
      ],
    });
    expect(svc.url).toBe('http://192.168.1.100:8025');
    expect(svc.tcpPort).toBeUndefined();
  });

  it('never links a UDP port and does not check it', async () => {
    const svc = await match({ ports: [{ private: 3478, public: 3478, protocol: 'udp' }] });
    expect(svc.url).toBe('#');
    expect(svc.tcpPort).toBeUndefined();
    const other = await match({ ports: [{ private: 9999, public: 9999, protocol: 'udp' }] });
    expect(other.url).toBe('#');
  });

  it('a knowledge-base entry with protocol: tcp gets no link on any port', async () => {
    const svc = await match({ image: 'boky/postfix', ports: [{ private: 587, public: 2525 }] });
    expect(svc).toMatchObject({ name: 'Postfix', url: '#', tcpPort: 2525 });
  });

  it('an explicit homegantry.url label still sets the URL', async () => {
    const svc = await match({
      ports: [{ private: 3478, public: 3478 }],
      labels: { 'homegantry.url': 'https://turn.example.com' },
    });
    expect(svc.url).toBe('https://turn.example.com');
    expect(svc.tcpPort).toBeUndefined();
  });

  it('a Traefik route still sets the URL', async () => {
    const svc = await match({
      ports: [{ private: 25, public: 25 }],
      labels: { 'traefik.http.routers.mail.rule': 'Host(`mail.example.com`)' },
    });
    expect(svc.url).toBe('https://mail.example.com');
  });

  it('records UDP ports from Docker (and keeps them out of the API)', async () => {
    const s = await loadApp([
      container({
        name: 'turn',
        image: 'coturn/coturn',
        ports: [
          { PrivatePort: 3478, PublicPort: 3478, Type: 'udp' },
          { PrivatePort: 3478, PublicPort: 3478 },
        ],
      }),
    ]);
    expect(s.getServices()[0]!.container!.ports).toEqual([
      { private: 3478, public: 3478, protocol: 'udp' },
      { private: 3478, public: 3478 },
    ]);
    const { body } = await request(s.app).get('/api/services');
    expect(body[0].container.ports).toEqual([
      { private: 3478, public: 3478 },
      { private: 3478, public: 3478 },
    ]);
  });
});

describe('#49: health checks for non-HTTP ports', () => {
  async function checked(containers: ReturnType<typeof container>[], host = '127.0.0.1') {
    const s = await loadApp(containers, {
      HOMEGANTRY_HOST: host,
      HOMEGANTRY_HEALTHCHECK_TIMEOUT: '0.5',
    });
    const routes = await import('../../server/routes.js');
    await routes.checkServicesNow();
    const { body } = await request(s.app).get('/api/services');
    return body as Array<{ id: string; url: string; health?: Record<string, unknown> }>;
  }

  it('a TURN/SMTP container that accepts TCP connections is Up, not Down', async () => {
    const port = await tcpListener();
    const body = await checked([
      container({
        id: 'smtp',
        name: 'smtp',
        image: 'boky/postfix',
        ports: [{ PrivatePort: 587, PublicPort: port }],
      }),
    ]);
    expect(body[0]).toMatchObject({ url: '#', health: { status: 'up', check: 'tcp' } });
  });

  it('a closed TCP port is Down (unreachable), from a TCP check', async () => {
    const port = await tcpListener();
    await new Promise((r) => servers.pop()!.close(r));
    const body = await checked([
      container({
        id: 'turn',
        name: 'turn',
        image: 'coturn/coturn',
        ports: [{ PrivatePort: 3478, PublicPort: port }],
      }),
    ]);
    expect(body[0]!.health).toMatchObject({ status: 'down', reason: 'unreachable', check: 'tcp' });
  });

  it('a UDP-only TURN port gets no check at all', async () => {
    const body = await checked([
      container({
        id: 'turn',
        name: 'turn',
        image: 'coturn/coturn',
        ports: [{ PrivatePort: 3478, PublicPort: 3478, Type: 'udp' }],
      }),
    ]);
    expect(body[0]!.health).toBeUndefined();
  });

  it('without HOMEGANTRY_HOST there is no TCP check (localhost is HomeGantry itself)', async () => {
    const port = await tcpListener();
    const body = await checked(
      [
        container({
          id: 'smtp',
          name: 'smtp',
          image: 'boky/postfix',
          ports: [{ PrivatePort: 587, PublicPort: port }],
        }),
      ],
      '',
    );
    expect(body[0]!.health).toBeUndefined();
  });

  it('an explicit URL label forces an HTTP check on a non-HTTP port', async () => {
    const port = await tcpListener();
    const body = await checked([
      container({
        id: 'smtp',
        name: 'smtp',
        image: 'boky/postfix',
        ports: [{ PrivatePort: 587, PublicPort: port }],
        labels: { 'homegantry.url': `http://127.0.0.1:${port}` },
      }),
    ]);
    // The listener closes without an HTTP answer: an HTTP check, so no `check: 'tcp'`.
    expect(body[0]!.health).toMatchObject({ status: 'down' });
    expect(body[0]!.health).not.toHaveProperty('check');
  });
});
