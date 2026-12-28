import { parseYesNo } from './yes-no.js';

function envString(key: string, fallback: string): string {
  return process.env[key] ?? fallback;
}

function envNumber(key: string, fallback: number): number {
  const v = process.env[key];
  if (v === undefined) return fallback;
  const n = Number(v);
  return Number.isNaN(n) ? fallback : n;
}

/** Yes/no options with a value that is neither; `check-config.ts` does not start with them. */
export const configErrors: string[] = [];

function envBool(key: string, fallback: boolean): boolean {
  const v = process.env[key];
  if (v === undefined) return fallback;
  if (v.trim() === '') return false;
  const parsed = parseYesNo(v);
  if (parsed === undefined) configErrors.push(key);
  return parsed ?? fallback;
}

/**
 * Demo mode (see docs/guide/demo.md): a made-up lab from server/demo/ instead of Docker and the
 * Traefik API, fixed health results instead of requests, read-only, nothing stored on disk.
 */
const demo = envBool('HOMEGANTRY_DEMO', false);

export const config = {
  demo,
  port: envNumber('HOMEGANTRY_PORT', 3000),
  // The demo lab's port-only services link to an example address unless set.
  host: envString('HOMEGANTRY_HOST', demo ? '192.168.1.100' : ''),
  title: envString('HOMEGANTRY_TITLE', 'HomeGantry'),
  dockerSocket: envString('HOMEGANTRY_DOCKER_SOCKET', '/var/run/docker.sock'),
  pollInterval: envNumber('HOMEGANTRY_POLL_INTERVAL', 60),
  // The demo shows its stopped example container unless set.
  showStopped: envBool('HOMEGANTRY_SHOW_STOPPED', demo),
  homepageCompat: envBool('HOMEGANTRY_HOMEPAGE_COMPAT', true),
  excludeSelf: envBool('HOMEGANTRY_EXCLUDE_SELF', true),
  dataDir: envString('HOMEGANTRY_DATA_DIR', './data'),
  logLevel: envString('HOMEGANTRY_LOG_LEVEL', 'info'),
  // The demo's Nextcloud AIO containers have no Compose project (M7), so it lists all by default.
  composeOnly: envBool('HOMEGANTRY_COMPOSE_ONLY', !demo),
  // `cdn`, `off` or a self-hosted base URL (see server/icons.ts).
  iconSource: envString('HOMEGANTRY_ICON_SOURCE', 'cdn'),
  // ---- security (see docs/guide/security.md) ----
  adminToken: envString('HOMEGANTRY_ADMIN_TOKEN', '').trim(),
  authHeader: envString('HOMEGANTRY_AUTH_HEADER', '').trim(),
  trustedProxies: envString('HOMEGANTRY_TRUSTED_PROXIES', ''),
  // Demo mode is always read-only, whatever HOMEGANTRY_READONLY, the token or the header say.
  readonly: envBool('HOMEGANTRY_READONLY', false) || demo,
  corsOrigins: envString('HOMEGANTRY_CORS_ORIGINS', '')
    .split(/[\s,]+/)
    .filter(Boolean),
  // ---- Traefik discovery (see docs/guide/traefik.md); credentials are never logged or returned ----
  traefikApiUrl: envString('HOMEGANTRY_TRAEFIK_API_URL', ''),
  traefikApiUsername: envString('HOMEGANTRY_TRAEFIK_API_USERNAME', ''),
  traefikApiPassword: envString('HOMEGANTRY_TRAEFIK_API_PASSWORD', ''),
  traefikApiToken: envString('HOMEGANTRY_TRAEFIK_API_TOKEN', '').trim(),
  traefikTimeout: envNumber('HOMEGANTRY_TRAEFIK_TIMEOUT', 5),
  exposureMap: envString('HOMEGANTRY_EXPOSURE_MAP', ''),
  // ---- HTTP health checks (see docs/guide/health-checks.md) ----
  healthcheck: envBool('HOMEGANTRY_HEALTHCHECK', true),
  healthcheckInterval: envNumber('HOMEGANTRY_HEALTHCHECK_INTERVAL', 60),
  healthcheckTimeout: envNumber('HOMEGANTRY_HEALTHCHECK_TIMEOUT', 5),
  healthcheckConcurrency: envNumber('HOMEGANTRY_HEALTHCHECK_CONCURRENCY', 8),
  healthcheckInsecureTls: envBool('HOMEGANTRY_HEALTHCHECK_INSECURE_TLS', false),
} as const;
