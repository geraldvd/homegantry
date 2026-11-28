/**
 * Health states of the example lab, by service id: one example of every badge. Services not
 * listed are up. `npm run dev:fixture` turns each state into a request to a local fake server
 * (so the real health-check code runs); demo mode turns it into a result directly and never
 * sends a request.
 */
import type { ServiceHealth } from '../types.js';

export type ExampleHealthState = 'up' | 'http-401' | 'http-503' | 'timeout' | 'unreachable' | 'tls';

export const exampleHealth: Readonly<Record<string, ExampleHealthState>> = {
  'id-radarr': 'http-401',
  'id-nextcloud': 'http-503',
  'id-prowlarr': 'timeout',
  'id-forgejo': 'http-503',
  'traefik-nas-file': 'unreachable',
  'traefik-proxmox-file': 'tls',
};

export function exampleHealthState(id: string): ExampleHealthState {
  return exampleHealth[id] ?? 'up';
}

/** The result the real health check gives for a state (see server/health.ts). */
export function healthResult(state: ExampleHealthState, checkedAt: string): ServiceHealth {
  switch (state) {
    case 'up':
      return { status: 'up', checkedAt, httpStatus: 200 };
    case 'http-401':
      return { status: 'up', checkedAt, httpStatus: 401 };
    case 'http-503':
      return { status: 'down', checkedAt, reason: 'http', httpStatus: 503 };
    case 'timeout':
      return { status: 'down', checkedAt, reason: 'timeout' };
    case 'unreachable':
      return { status: 'down', checkedAt, reason: 'unreachable' };
    case 'tls':
      return { status: 'unknown', checkedAt, reason: 'tls' };
  }
}

/** Demo mode's health check: a fixed result per service, no request. */
export async function demoHealthCheck(target: { id: string }): Promise<ServiceHealth> {
  return healthResult(exampleHealthState(target.id), new Date().toISOString());
}
