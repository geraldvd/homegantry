// @vitest-environment jsdom
/**
 * M7: helpers folded into their app card ("+N helpers", status, warning marker), detach/attach in
 * the edit dialog, the "Show helpers as separate cards" setting and the hint in the Other group.
 */
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import axe from 'axe-core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../../src/App';
import type { DashboardSettings, HelperSummary, Service } from '../../src/types';

if (!window.localStorage) {
  const data = new Map<string, string>();
  Object.defineProperty(window, 'localStorage', {
    configurable: true,
    value: {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => void data.set(k, String(v)),
      removeItem: (k: string) => void data.delete(k),
      clear: () => data.clear(),
    },
  });
}
Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', {
  configurable: true,
  value: () => null,
});

const TOKEN = 'change-me-0123456789abcdefghij';
const checkedAt = '2026-01-01T12:00:00.000Z';

const helper = (
  name: string,
  status: HelperSummary['status'],
  extra: Partial<HelperSummary> = {},
) =>
  ({
    id: `id-${name}`,
    name,
    icon: '',
    containerName: `app-${name.toLowerCase()}`,
    status,
    ...extra,
  }) satisfies HelperSummary;

const svc = (name: string, extra: Partial<Service> = {}): Service => ({
  id: `id-${name.toLowerCase()}`,
  source: 'docker',
  name,
  description: '',
  url: `https://${name.toLowerCase()}.example.com`,
  icon: '',
  category: 'Storage',
  status: 'running',
  hidden: false,
  sortOrder: 0,
  container: {
    name: name.toLowerCase(),
    image: `example/${name.toLowerCase()}`,
    state: 'running',
    ports: [],
  },
  ...extra,
});

let services: Service[] = [];

const SETTINGS: DashboardSettings = {
  dashboardTitle: 'HomeGantry',
  columns: 4,
  showStatus: true,
  layout: 'grid',
  showStopped: false,
  groupBy: 'category',
  showHelpersSeparately: false,
};

class FakeEventSource {
  onopen: (() => void) | null = null;
  onerror: (() => void) | null = null;
  constructor(public url: string) {}
  set onmessage(fn: (ev: { data: string }) => void) {
    queueMicrotask(() => fn({ data: JSON.stringify({ type: 'initial_state', data: services }) }));
  }
  close() {}
}

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

let fetchMock: ReturnType<typeof vi.fn>;

const writes = () =>
  fetchMock.mock.calls
    .filter(([, init]) => init?.method && init.method !== 'GET')
    .map(([url, init]) => ({
      url: String(url),
      method: init!.method,
      body: JSON.parse(init!.body),
    }));

beforeEach(() => {
  services = [
    svc('Nextcloud', {
      health: { status: 'up', checkedAt, httpStatus: 200 },
      helpers: [
        helper('PostgreSQL', 'running'),
        helper('Redis', 'stopped'),
        helper('Nextcloud AIO', 'running', { url: 'http://192.168.1.100:8080' }),
      ],
    }),
    svc('Dawarich', {
      category: 'Home',
      helpers: [helper('Dump', 'completed'), helper('DB', 'running')],
    }),
    svc('Grafana', { category: 'Monitoring' }),
    svc('custom-app', { category: 'Other', partOf: 'none' }),
  ];
  vi.stubGlobal('EventSource', FakeEventSource);
  sessionStorage.clear();
  window.localStorage.clear();
  fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const tokenOk = new Headers(init?.headers).get('Authorization') === `Bearer ${TOKEN}`;
    if (url === '/api/auth') {
      return json(200, {
        canEdit: tokenOk,
        method: tokenOk ? 'token' : null,
        readonly: false,
        methods: { token: true, header: false },
      });
    }
    if (url === '/api/ui-config') return json(200, { icons: { mode: 'off' }, version: '0.3.0' });
    if (url === '/api/stacks') return json(200, {});
    if (url === '/api/settings' && !init?.method) return json(200, SETTINGS);
    if (url === '/api/kb/coverage') return json(200, { total: 0, recognised: 0, unrecognised: [] });
    if (init?.method && init.method !== 'GET') {
      if (url === '/api/settings')
        return json(200, { ...SETTINGS, ...JSON.parse(init.body as string) });
      return json(200, { ok: true });
    }
    return json(404, { error: 'not found' });
  });
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

async function renderApp({ unlocked = false } = {}) {
  if (unlocked) sessionStorage.setItem('homegantry.adminToken', TOKEN);
  render(<App />);
  await waitFor(() => expect(document.querySelector('[data-card]')).not.toBeNull());
  if (unlocked) await screen.findByText('+ Add Service');
  await act(async () => {});
}

async function expectNoAxeViolations() {
  const result = await axe.run(document.body, { rules: { 'color-contrast': { enabled: false } } });
  expect(result.violations.map((v) => v.id)).toEqual([]);
}

const toggleFor = (name: string) =>
  screen.getByRole('button', { name: new RegExp(`helpers of ${name}`, 'i') });

describe('helpers on the app card', () => {
  it('shows "+N helpers", collapsed by default', async () => {
    await renderApp();
    const toggle = toggleFor('Nextcloud');
    expect(toggle.textContent).toContain('+3 helpers');
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByRole('list', { name: 'Helpers of Nextcloud' })).toBeNull();
  });

  it('expanding lists each helper with its status', async () => {
    await renderApp();
    fireEvent.click(toggleFor('Nextcloud'));
    expect(toggleFor('Nextcloud').getAttribute('aria-expanded')).toBe('true');
    const list = screen.getByRole('list', { name: 'Helpers of Nextcloud' });
    const rows = within(list)
      .getAllByRole('listitem')
      .map((li) => li.textContent);
    expect(rows).toEqual([
      expect.stringMatching(/PostgreSQL.*app-postgresql.*Running/),
      expect.stringMatching(/Redis.*app-redis.*Stopped/),
      expect.stringMatching(/Nextcloud AIO.*Running/),
    ]);
    // A helper with its own interface links to it.
    const link = within(list).getByRole('link', { name: /Nextcloud AIO/ });
    expect(link.getAttribute('href')).toBe('http://192.168.1.100:8080');
    await expectNoAxeViolations();
  });

  it('a stopped helper shows a warning marker on the app card; the app itself is not Down', async () => {
    await renderApp();
    const toggle = toggleFor('Nextcloud');
    expect(toggle.textContent).toMatch(/1 needs attention/);
    expect(toggle.getAttribute('title')).toMatch(/stopped, restarting or unhealthy/);
    expect(toggle.querySelector('[data-helper-warning]')).not.toBeNull();
    const card = screen.getByRole('link', { name: /^Nextcloud/ });
    expect(within(card).getByText('Up')).toBeTruthy();
    expect(within(card).queryByText('Down')).toBeNull();
  });

  it('no warning when every helper runs or finished its one-shot job', async () => {
    await renderApp();
    const toggle = toggleFor('Dawarich');
    expect(toggle.textContent).toContain('+2 helpers');
    expect(toggle.textContent).not.toMatch(/attention/);
    expect(toggle.querySelector('[data-helper-warning]')).toBeNull();
    fireEvent.click(toggle);
    expect(screen.getByRole('list', { name: 'Helpers of Dawarich' }).textContent).toMatch(
      /Finished/,
    );
  });

  it('helpers with the same name are told apart by their container name', async () => {
    services[0]!.helpers = [
      helper('AIO component', 'running', { id: 'a', containerName: 'nextcloud-aio-imaginary' }),
      helper('AIO component', 'running', { id: 'b', containerName: 'nextcloud-aio-talk' }),
      helper('Redis', 'running'),
    ];
    await renderApp();
    fireEvent.click(toggleFor('Nextcloud'));
    const rows = within(screen.getByRole('list', { name: 'Helpers of Nextcloud' }))
      .getAllByRole('listitem')
      .map((li) => li.textContent);
    // (Each row starts with the letter avatar's initial: icons are off in this test.)
    expect(rows).toEqual([
      'Anextcloud-aio-imaginaryRunning',
      'Anextcloud-aio-talkRunning',
      'RRedis app-redisRunning',
    ]);
  });

  it('cards without helpers have no toggle', async () => {
    await renderApp();
    expect(screen.queryByRole('button', { name: /helpers of Grafana/i })).toBeNull();
  });

  it('works in the list layout too', async () => {
    SETTINGS.layout = 'list';
    try {
      await renderApp();
      fireEvent.click(toggleFor('Nextcloud'));
      expect(screen.getByRole('list', { name: 'Helpers of Nextcloud' })).toBeTruthy();
    } finally {
      SETTINGS.layout = 'grid';
    }
  });
});

describe('detach and attach in the edit dialog', () => {
  const openEdit = async (name: string) => {
    fireEvent.click(screen.getByRole('button', { name: `Edit ${name}` }));
    return screen.getByRole('dialog');
  };

  it('detaches a helper (partOf: none)', async () => {
    await renderApp({ unlocked: true });
    const dialog = await openEdit('Nextcloud');
    const helpers = within(dialog).getByRole('list', { name: 'Helpers' });
    await act(async () => {
      fireEvent.click(within(helpers).getByRole('button', { name: 'Detach Redis' }));
    });
    expect(writes()).toContainEqual({
      url: '/api/services/id-Redis/override',
      method: 'PUT',
      body: { partOf: 'none' },
    });
    await expectNoAxeViolations();
  });

  it('attaches a container to another app card', async () => {
    await renderApp({ unlocked: true });
    const dialog = await openEdit('Grafana');
    const select = within(dialog).getByLabelText('Card') as HTMLSelectElement;
    expect(select.value).toBe('');
    const options = [...select.options].map((o) => o.textContent);
    expect(options).toEqual([
      'Automatic',
      'Always its own card',
      'Helper of custom-app',
      'Helper of Dawarich',
      'Helper of Nextcloud',
    ]);
    fireEvent.change(select, { target: { value: 'nextcloud' } });
    await act(async () => {
      fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
    });
    expect(writes()).toContainEqual({
      url: '/api/services/id-grafana/override',
      method: 'PUT',
      body: { partOf: 'nextcloud' },
    });
  });

  it('shows a detached container as "Always its own card" and resets it to automatic', async () => {
    await renderApp({ unlocked: true });
    const dialog = await openEdit('custom-app');
    const select = within(dialog).getByLabelText('Card') as HTMLSelectElement;
    expect(select.value).toBe('none');
    fireEvent.change(select, { target: { value: '' } });
    await act(async () => {
      fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
    });
    expect(writes()).toContainEqual({
      url: '/api/services/id-custom-app/override',
      method: 'PUT',
      body: { partOf: null },
    });
  });

  it('an unchanged card choice sends nothing', async () => {
    await renderApp({ unlocked: true });
    const dialog = await openEdit('Grafana');
    await act(async () => {
      fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
    });
    expect(writes()).toEqual([]);
  });
});

describe('setting: Show helpers as separate cards', () => {
  it('is off by default and saves the change', async () => {
    await renderApp({ unlocked: true });
    fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
    const drawer = screen.getByRole('dialog', { name: 'Settings' });
    const toggle = within(drawer).getByRole('switch', { name: 'Show helpers as separate cards' });
    expect(toggle.getAttribute('aria-checked')).toBe('false');
    await act(async () => {
      fireEvent.click(toggle);
    });
    expect(writes().find((w) => w.url === '/api/settings')!.body).toEqual({
      showHelpersSeparately: true,
    });
  });
});

describe('the Other group explains how to name your own apps', () => {
  it('shows one line with the labels, the edit dialog and a docs link', async () => {
    await renderApp();
    const other = screen.getByRole('region', { name: /Other/ });
    const hint = within(other)
      .getByText(/homegantry\.category/)
      .closest('p')!;
    expect(hint.textContent).toMatch(/homegantry\.icon/);
    expect(hint.textContent).toMatch(/edit dialog/);
    const link = within(hint).getByRole('link');
    expect(link.getAttribute('href')).toBe(
      'https://homegantry.com/guide/knowledge-base#your-own-apps',
    );
    // Only in the Other group.
    const storage = screen.getByRole('region', { name: /Storage/ });
    expect(within(storage).queryByText(/homegantry\.category/)).toBeNull();
  });

  it('is not shown when grouping by stack or host', async () => {
    SETTINGS.groupBy = 'stack';
    try {
      await renderApp();
      expect(screen.queryByText(/homegantry\.category/)).toBeNull();
    } finally {
      SETTINGS.groupBy = 'category';
    }
  });
});
