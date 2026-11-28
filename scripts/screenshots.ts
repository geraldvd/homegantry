/**
 * Regenerate the README and docs screenshots (docs/public/) from a running HomeGantry, normally in
 * demo mode. Drives a local Chromium over the Chrome DevTools Protocol with Node's built-in
 * WebSocket, so it needs no npm dependency, only a Chromium/Chrome binary.
 *
 *   HOMEGANTRY_DEMO=true npm start                       # or examples/compose.demo.yaml, on :3000
 *   npm run screenshots -- http://localhost:3000
 *
 * Shots of a non-demo instance (the security pages: locked and unlocked, keyboard focus, the
 * settings drawer) need a second instance with a token, e.g.
 *   npm run build:client
 *   HOMEGANTRY_PORT=3001 HOMEGANTRY_ADMIN_TOKEN=change-me-screenshots-0123456789 npm run dev:fixture
 *   npm run screenshots -- http://localhost:3000 http://localhost:3001 change-me-screenshots-0123456789
 *
 * Every image in docs/public comes from SHOTS below; test/release/screenshots.test.ts checks that
 * the README and docs reference no other image.
 *
 * Options (environment): CHROMIUM (browser binary, default `chromium`), SCREENSHOT_DIR (default
 * docs/public). It also prints whether any page scrolls horizontally (#54: 360 and 820 px).
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const [demoUrl = 'http://localhost:3000', editUrl, editToken] = process.argv.slice(2);
const outDir = path.resolve(process.env.SCREENSHOT_DIR ?? 'docs/public');
const browserBin = process.env.CHROMIUM ?? 'chromium';

interface Shot {
  file: string;
  width: number;
  height: number;
  /** Phone/tablet: touch emulation and a 2× device pixel ratio. */
  mobile?: boolean;
  /** Path and query on the instance. */
  path?: string;
  /** Use the editing instance (with its token, unless `locked`). */
  edit?: boolean;
  /** On the editing instance: do not unlock editing (shows "Unlock editing"). */
  locked?: boolean;
  /** JavaScript run after the dashboard has loaded. */
  action?: string;
  /** Only print the overflow check, write no file. */
  check?: boolean;
}

const openSettings = `document.querySelector('[aria-label="Settings"]').click()`;
/** Expand the helpers of the first card that has them (M7). */
const expandHelpers = `document.querySelector('button[aria-label*=" helpers of "]').click()`;
/** Keyboard focus on the fifth card, with the visible focus ring. */
const focusCard = `document.querySelectorAll('[data-card]')[4].focus({ focusVisible: true })`;

/**
 * Every screenshot in docs/public. A test (test/release/screenshots.test.ts) checks that each
 * image the README and docs reference is listed here.
 */
const SHOTS: Shot[] = [
  { file: 'demo-desktop.png', width: 1440, height: 900 },
  { file: 'demo-phone.png', width: 390, height: 844, mobile: true },
  { file: 'm4-group-category.png', width: 1280, height: 800 },
  { file: 'm4-search.png', width: 1280, height: 800, path: '/?q=media' },
  { file: 'm4-phone.png', width: 360, height: 780, mobile: true },
  { file: 'm4-tablet.png', width: 820, height: 1180, mobile: true },
  // M7: a Nextcloud AIO card with its helpers, and a card whose helper has stopped.
  {
    file: 'm7-helpers.png',
    width: 1280,
    height: 620,
    path: '/?q=nextcloud',
    action: expandHelpers,
  },
  {
    file: 'm7-helper-warning.png',
    width: 1280,
    height: 440,
    path: '/?q=dawarich',
    action: expandHelpers,
  },
  // #85: the editing instance, locked (read-only with "Unlock editing") and unlocked.
  { file: 'security-read-only.png', width: 1400, height: 820, edit: true, locked: true },
  { file: 'security-unlocked.png', width: 1400, height: 820, edit: true },
  {
    file: 'm4-keyboard-focus.png',
    width: 1280,
    height: 820,
    edit: true,
    locked: true,
    action: focusCard,
  },
  {
    file: 'm4-phone-settings.png',
    width: 360,
    height: 780,
    mobile: true,
    edit: true,
    action: openSettings,
  },
  // #54: only checked for horizontal scrolling, not saved.
  {
    file: 'check-tablet-settings',
    check: true,
    width: 820,
    height: 1180,
    mobile: true,
    edit: true,
    action: openSettings,
  },
];

// ---- a minimal CDP client ----

type Pending = { resolve: (v: unknown) => void; reject: (e: Error) => void };

async function launch() {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'homegantry-shots-'));
  const proc = spawn(
    browserBin,
    [
      '--headless=new',
      '--remote-debugging-port=0',
      `--user-data-dir=${profile}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--hide-scrollbars',
      '--force-dark-mode',
      'about:blank',
    ],
    { stdio: ['ignore', 'ignore', 'pipe'] },
  );
  const wsUrl = await new Promise<string>((resolve, reject) => {
    let buf = '';
    proc.stderr.on('data', (chunk: Buffer) => {
      buf += chunk.toString();
      const m = /DevTools listening on (ws:\/\/\S+)/.exec(buf);
      if (m) resolve(m[1]!);
    });
    proc.on('exit', () => reject(new Error(`${browserBin} exited: ${buf}`)));
  });
  const ws = new WebSocket(wsUrl);
  await new Promise((resolve, reject) => {
    ws.onopen = resolve;
    ws.onerror = reject;
  });
  let nextId = 1;
  const pending = new Map<number, Pending>();
  ws.onmessage = (ev) => {
    const msg = JSON.parse(String(ev.data)) as { id?: number; result?: unknown; error?: unknown };
    const p = msg.id ? pending.get(msg.id) : undefined;
    if (!p) return;
    pending.delete(msg.id!);
    if (msg.error) p.reject(new Error(JSON.stringify(msg.error)));
    else p.resolve(msg.result);
  };
  const send = <T = Record<string, unknown>>(
    method: string,
    params: Record<string, unknown> = {},
    sessionId?: string,
  ) =>
    new Promise<T>((resolve, reject) => {
      const id = nextId++;
      pending.set(id, { resolve: resolve as (v: unknown) => void, reject });
      ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
    });
  const close = () => {
    ws.close();
    proc.kill();
    fs.rmSync(profile, { recursive: true, force: true });
  };
  return { send, close };
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const browser = await launch();
  try {
    for (const shot of SHOTS) {
      if (shot.edit && !editUrl) {
        console.log(`skip ${shot.file} (no editing instance given)`);
        continue;
      }
      const base = shot.edit ? editUrl! : demoUrl;
      const { targetId } = await browser.send<{ targetId: string }>('Target.createTarget', {
        url: 'about:blank',
      });
      const { sessionId } = await browser.send<{ sessionId: string }>('Target.attachToTarget', {
        targetId,
        flatten: true,
      });
      const page = <T = Record<string, unknown>>(method: string, params = {}) =>
        browser.send<T>(method, params, sessionId);
      const evaluate = async (expression: string) =>
        (
          await page<{ result: { value?: unknown } }>('Runtime.evaluate', {
            expression,
            returnByValue: true,
            awaitPromise: true,
          })
        ).result.value;

      await page('Emulation.setDeviceMetricsOverride', {
        width: shot.width,
        height: shot.height,
        deviceScaleFactor: shot.mobile ? 2 : 1,
        mobile: Boolean(shot.mobile),
      });
      if (shot.mobile) await page('Emulation.setTouchEmulationEnabled', { enabled: true });
      await page('Page.enable');
      if (shot.edit && !shot.locked) {
        await page('Page.navigate', { url: base });
        await sleep(500);
        await evaluate(
          `sessionStorage.setItem('homegantry.adminToken', ${JSON.stringify(editToken ?? '')})`,
        );
      }
      await page('Page.navigate', { url: `${base}${shot.path ?? '/'}` });
      for (let i = 0; i < 50; i++) {
        if (await evaluate(`!!document.querySelector('[data-card]')`)) break;
        await sleep(200);
      }
      // Let icons, health results and the version arrive.
      await sleep(2500);
      if (shot.action) {
        await evaluate(shot.action);
        await sleep(500);
      }
      const overflow = await evaluate(
        'document.documentElement.scrollWidth - document.documentElement.clientWidth',
      );
      if (!shot.check) {
        const { data } = await page<{ data: string }>('Page.captureScreenshot', { format: 'png' });
        fs.writeFileSync(path.join(outDir, shot.file), Buffer.from(data, 'base64'));
      }
      console.log(`${shot.file}: ${shot.width}×${shot.height}, horizontal overflow ${overflow} px`);
      await browser.send('Target.closeTarget', { targetId });
    }
  } finally {
    browser.close();
  }
}

await main();
