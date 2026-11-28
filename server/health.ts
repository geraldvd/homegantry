/**
 * HTTP health checks: HEAD, falling back to GET, with a timeout and bounded concurrency.
 *
 * Any answer below 500 counts as up (a login page or 404 still means the service responds).
 * Redirects are not followed. Results carry a fixed reason, never a raw error message, because
 * those can contain addresses. Logged URLs have no userinfo or query string.
 */
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import { config } from './config.js';
import type { ServiceHealth } from './types.js';
import { redactUrl, safeHttpUrl } from './urls.js';

export interface HealthTarget {
  id: string;
  url: string;
}

type OnChange = (id: string) => void;

/** How one target is checked: an HTTP request, or (demo mode) a fixed result. */
export type Checker = (target: HealthTarget) => Promise<ServiceHealth>;

const httpChecker: Checker = (target) =>
  target.url.startsWith('tcp://') ? checkTcp(target.url) : checkUrl(target.url);

const MIN_INTERVAL_SECONDS = 5;
const TLS_ERROR =
  /^(CERT_|UNABLE_TO_|DEPTH_ZERO|SELF_SIGNED|ERR_TLS|ERR_SSL|HOSTNAME_MISMATCH|EPROTO)/;

/**
 * #30: an unchanged result is announced again after this long, so an open dashboard sees a fresh
 * "last checked" time without an SSE event per service on every round.
 */
export const HEALTH_REFRESH_MS = 30_000;

const results = new Map<string, ServiceHealth>();
/** When each service's result was last announced (`onChange`). */
const announced = new Map<string, number>();
let timer: ReturnType<typeof setInterval> | null = null;
let running = false;

interface Probe {
  health: ServiceHealth;
  /** The connection was reset: some servers do this on HEAD. */
  reset?: boolean;
}

function probe(url: string, method: 'HEAD' | 'GET'): Promise<Probe> {
  const checkedAt = new Date().toISOString();
  return new Promise((resolve) => {
    let settled = false;
    const finish = (result: Probe) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      resolve(result);
      req.destroy();
    };

    const client = url.startsWith('https:') ? https : http;
    const req = client.request(url, {
      method,
      agent: false,
      headers: { 'User-Agent': 'HomeGantry-healthcheck', Accept: '*/*' },
      ...(url.startsWith('https:') ? { rejectUnauthorized: !config.healthcheckInsecureTls } : {}),
    });

    const timeout = setTimeout(
      () => finish({ health: { status: 'down', checkedAt, reason: 'timeout' } }),
      Math.max(config.healthcheckTimeout, 0.01) * 1000,
    );

    req.on('response', (res) => {
      const httpStatus = res.statusCode ?? 0;
      res.resume();
      finish({
        health:
          httpStatus < 500
            ? { status: 'up', checkedAt, httpStatus }
            : { status: 'down', checkedAt, reason: 'http', httpStatus },
      });
    });

    req.on('error', (err: NodeJS.ErrnoException) => {
      const code = err.code ?? '';
      if (TLS_ERROR.test(code)) {
        finish({ health: { status: 'unknown', checkedAt, reason: 'tls' } });
        return;
      }
      finish({
        health: { status: 'down', checkedAt, reason: 'unreachable' },
        reset: code === 'ECONNRESET',
      });
    });

    req.end();
  });
}

/** Check one URL. Never rejects; credentials in the URL are not sent. */
export async function checkUrl(url: string): Promise<ServiceHealth> {
  const safe = safeHttpUrl(url);
  if (!safe) return { status: 'unknown', checkedAt: new Date().toISOString() };
  const head = await probe(safe, 'HEAD');
  const status = head.health.httpStatus ?? 0;
  if (status === 405 || status >= 500 || head.reset) return (await probe(safe, 'GET')).health;
  return head.health;
}

/**
 * #49: check a non-HTTP port (`tcp://host:port`) by opening a TCP connection and closing it
 * again. Nothing is sent. Never rejects.
 */
export function checkTcp(url: string): Promise<ServiceHealth> {
  const checkedAt = new Date().toISOString();
  let target: URL;
  try {
    target = new URL(url);
  } catch {
    return Promise.resolve({ status: 'unknown', checkedAt, check: 'tcp' });
  }
  const host = target.hostname.replace(/^\[(.*)\]$/, '$1');
  const port = Number(target.port);
  if (target.protocol !== 'tcp:' || !host || !Number.isInteger(port) || port < 1) {
    return Promise.resolve({ status: 'unknown', checkedAt, check: 'tcp' });
  }
  return new Promise((resolve) => {
    const socket = net.connect({ host, port });
    const finish = (health: ServiceHealth) => {
      clearTimeout(timeout);
      socket.destroy();
      resolve(health);
    };
    const timeout = setTimeout(
      () => finish({ status: 'down', checkedAt, reason: 'timeout', check: 'tcp' }),
      Math.max(config.healthcheckTimeout, 0.01) * 1000,
    );
    socket.once('connect', () => finish({ status: 'up', checkedAt, check: 'tcp' }));
    socket.once('error', () =>
      finish({ status: 'down', checkedAt, reason: 'unreachable', check: 'tcp' }),
    );
  });
}

/** Form of a target that is safe to log. */
function logTarget(url: string): string {
  return url.startsWith('tcp://') ? url : redactUrl(url);
}

export function getHealth(id: string): ServiceHealth | undefined {
  return results.get(id);
}

/** Drop a service's result now (its checks were switched off). */
export function forgetHealth(id: string): void {
  results.delete(id);
  announced.delete(id);
}

function sameResult(a: ServiceHealth | undefined, b: ServiceHealth): boolean {
  return a?.status === b.status && a.reason === b.reason && a.httpStatus === b.httpStatus;
}

async function checkTarget(
  target: HealthTarget,
  onChange: OnChange | undefined,
  check: Checker,
): Promise<void> {
  const health = await check(target);
  const previous = results.get(target.id);
  results.set(target.id, health);
  const now = Date.now();
  if (sameResult(previous, health)) {
    const last = announced.get(target.id);
    if (last !== undefined && now - last < HEALTH_REFRESH_MS) return;
  } else if (health.status !== 'up' && !config.demo) {
    // #86: demo mode's results are made up; logging them would only fill a public demo's logs.
    const detail = health.httpStatus ? `${health.reason} ${health.httpStatus}` : health.reason;
    console.warn(`[health] ${logTarget(target.url)} is ${health.status} (${detail})`);
  }
  announced.set(target.id, now);
  onChange?.(target.id);
}

/** Check all targets, a limited number at a time, and forget services no longer checked. */
export async function runHealthChecks(
  targets: readonly HealthTarget[],
  onChange?: OnChange,
  check: Checker = httpChecker,
): Promise<void> {
  const wanted = new Set(targets.map((t) => t.id));
  for (const id of [...results.keys()]) {
    if (!wanted.has(id)) {
      forgetHealth(id);
      onChange?.(id);
    }
  }

  let next = 0;
  const worker = async () => {
    while (next < targets.length) {
      const target = targets[next++]!;
      await checkTarget(target, onChange, check);
    }
  };
  const workers = Math.min(Math.max(1, Math.floor(config.healthcheckConcurrency)), targets.length);
  await Promise.all(Array.from({ length: workers }, worker));
}

/** Run now and then on the configured interval; a slow run is never overlapped. */
export function startHealthChecks(
  getTargets: () => readonly HealthTarget[] | Promise<readonly HealthTarget[]>,
  onChange: OnChange,
  check: Checker = httpChecker,
): void {
  stopHealthChecks();
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      await runHealthChecks(await getTargets(), onChange, check);
    } catch {
      // A failed run is retried on the next tick; the error may contain addresses.
      console.error('[health] check run failed');
    } finally {
      running = false;
    }
  };
  void tick();
  const seconds = Math.max(config.healthcheckInterval, MIN_INTERVAL_SECONDS);
  timer = setInterval(() => void tick(), seconds * 1000);
  timer.unref?.();
}

export function stopHealthChecks(): void {
  if (timer) clearInterval(timer);
  timer = null;
}
