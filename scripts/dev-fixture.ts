/**
 * Development aid: run the HomeGantry backend against a fake Docker client and a fake Traefik API
 * that serve the example lab from server/demo/ (the same data as the tests and demo mode). Health
 * checks hit a local fake server, so every badge state is visible and the real health-check code
 * runs. No Docker socket is needed, nothing is written to ./data (a temporary data directory is
 * used) and no request leaves this machine, apart from the browser loading icons.
 *
 * Unlike demo mode (`HOMEGANTRY_DEMO=true`, read-only) editing works here when
 * HOMEGANTRY_ADMIN_TOKEN is set, and the real Traefik client and health checks are exercised.
 *
 * Not part of the shipped server: it lives outside server/ and is never built into dist/.
 *
 * The backend serves the UI from dist/client, so either build the client first or run the
 * Vite dev server next to it:
 *
 *   npm run build:client && npm run dev:fixture   # everything on :3000
 *   npm run dev:fixture                           # backend on :3000 ...
 *   npm run dev:client                            # ... plus Vite on :5173 (proxies /api to :3000)
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
// Type only (erased): the server modules are imported below, after the environment is set.
import type { Checker } from '../server/health.js';

const { demoTraefik, startFakeTraefik } = await import('../test/fixtures/traefik.js');
const { demoContainers } = await import('../server/demo/containers.js');
const { demoManualServices } = await import('../server/demo/manual.js');
const { exampleHealthState } = await import('../server/demo/health.js');
const traefik = await startFakeTraefik(demoTraefik);

if (!process.env.HOMEGANTRY_DATA_DIR) {
  // A fresh data directory with the example lab's manual services.
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'homegantry-fixture-'));
  fs.writeFileSync(
    path.join(dir, 'manual-services.json'),
    JSON.stringify(demoManualServices, null, 2),
  );
  process.env.HOMEGANTRY_DATA_DIR = dir;
}
process.env.HOMEGANTRY_HOST ??= '192.168.1.100';
process.env.HOMEGANTRY_SHOW_STOPPED ??= 'true';
// The example Nextcloud AIO has no Compose project, like a real one (as in demo mode).
process.env.HOMEGANTRY_COMPOSE_ONLY ??= 'false';
process.env.HOMEGANTRY_TRAEFIK_API_URL ??= traefik.url;
process.env.HOMEGANTRY_HEALTHCHECK_TIMEOUT ??= '1';

// Import after the environment is set: config and storage read it at import time.
await import('../server/check-config.js');
const { config } = await import('../server/config.js');
const { createApp } = await import('../server/app.js');
const { setDockerClient, startWatching } = await import('../server/docker.js');
const { demoDockerClient } = await import('../server/demo/docker.js');
const { startServiceHealthChecks } = await import('../server/routes.js');
const { checkUrl } = await import('../server/health.js');

// ---- fake backends for the health checks ----

function listen(server: http.Server | https.Server): Promise<number> {
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve((server.address() as AddressInfo).port));
  });
}

/** `/status/<code>` answers with that code, `/hang` never answers. */
const handler: http.RequestListener = (req, res) => {
  const code = /^\/status\/(\d{3})$/.exec(req.url ?? '')?.[1];
  if (code) res.writeHead(Number(code)).end();
};

/** A throwaway self-signed server for the "TLS error" badge; skipped without openssl. */
async function startSelfSigned(): Promise<number | undefined> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'homegantry-fixture-tls-'));
  const keyFile = path.join(dir, 'key.pem');
  const certFile = path.join(dir, 'cert.pem');
  try {
    execFileSync(
      'openssl',
      [
        'req',
        '-x509',
        '-newkey',
        'rsa:2048',
        '-nodes',
        '-keyout',
        keyFile,
        '-out',
        certFile,
        '-days',
        '1',
        '-subj',
        '/CN=localhost',
      ],
      { stdio: 'ignore' },
    );
    const options = { key: fs.readFileSync(keyFile), cert: fs.readFileSync(certFile) };
    return await listen(https.createServer(options, handler));
  } catch {
    return undefined;
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

const httpPort = await listen(http.createServer(handler));
const tlsPort = await startSelfSigned();
const local = (route: string) => `http://127.0.0.1:${httpPort}${route}`;

/** Where each example health state (server/demo/health.ts) is produced. */
const stateUrls = {
  up: local('/status/200'),
  'http-401': local('/status/401'),
  'http-503': local('/status/503'),
  timeout: local('/hang'),
  unreachable: 'http://127.0.0.1:1/',
  tls: tlsPort ? `https://127.0.0.1:${tlsPort}/` : local('/status/200'),
};

/** The real HTTP check, pointed at the local fake server instead of the service's own URL. */
const fixtureChecker: Checker = (target) =>
  checkUrl(stateUrls[exampleHealthState(target.id)] ?? stateUrls.up);

// ---- app ----

setDockerClient(demoDockerClient(demoContainers));

const app = createApp(path.resolve('dist/client'));
app.listen(config.port, () => {
  console.log(`[homegantry] fixture backend on http://localhost:${config.port}`);
  console.log(`[homegantry] data dir: ${config.dataDir}`);
  void startWatching().then(() => startServiceHealthChecks(fixtureChecker));
});
