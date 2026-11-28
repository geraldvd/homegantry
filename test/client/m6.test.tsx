// @vitest-environment jsdom
/**
 * M6: the demo banner, manual services without a category (#53) and touch-sized switches in the
 * settings drawer (#54).
 */
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import axe from 'axe-core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../../src/App';
import { groupServices } from '../../src/lib/grouping';
import type { DashboardSettings, Service } from '../../src/types';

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

const svc = (name: string, extra: Partial<Service> = {}): Service => ({
  id: `id-${name.toLowerCase()}`,
  source: 'docker',
  name,
  description: '',
  url: `https://${name.toLowerCase()}.example.com`,
  icon: '',
  category: 'Media',
  status: 'running',
  hidden: false,
  sortOrder: 0,
  ...extra,
});

const SERVICES: Service[] = [
  svc('Jellyfin'),
  svc('Grafana', { category: 'Monitoring' }),
  svc('Router', { id: 'm-router', source: 'manual', category: 'Uncategorized' }),
  svc('Printer', { id: 'm-printer', source: 'manual', category: '' }),
];

const SETTINGS: DashboardSettings = {
  dashboardTitle: 'HomeGantry',
  columns: 4,
  showStatus: true,
  layout: 'grid',
  showStopped: false,
  groupBy: 'category',
};

class FakeEventSource {
  onopen: (() => void) | null = null;
  onerror: (() => void) | null = null;
  constructor(public url: string) {}
  set onmessage(fn: (ev: { data: string }) => void) {
    queueMicrotask(() => fn({ data: JSON.stringify({ type: 'initial_state', data: SERVICES }) }));
  }
  close() {}
}

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

let demo = false;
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
  demo = false;
  vi.stubGlobal('EventSource', FakeEventSource);
  sessionStorage.clear();
  window.localStorage.clear();
  fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const tokenOk = new Headers(init?.headers).get('Authorization') === `Bearer ${TOKEN}`;
    if (url === '/api/auth') {
      return json(200, {
        canEdit: !demo && tokenOk,
        method: !demo && tokenOk ? 'token' : null,
        readonly: demo,
        methods: { token: !demo, header: false },
      });
    }
    if (url === '/api/ui-config') {
      return json(200, {
        icons: { mode: 'off' },
        version: '0.2.0',
        ...(demo ? { demo: true } : {}),
      });
    }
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

describe('demo banner', () => {
  it('is shown in demo mode and links to the repository', async () => {
    demo = true;
    await renderApp();
    const link = await screen.findByRole('link', { name: 'Get HomeGantry on GitHub' });
    expect(link.getAttribute('href')).toBe('https://github.com/geraldvd/homegantry');
    expect(link.getAttribute('rel')).toContain('noopener');
    expect(screen.getByText('Demo')).toBeTruthy();
    expect(screen.getByText('Read-only').closest('[title]')!.getAttribute('title')).toMatch(/Demo/);
    // No way to start editing in the demo.
    expect(screen.queryByRole('button', { name: 'Unlock editing' })).toBeNull();
    await expectNoAxeViolations();
  });

  it('is not shown outside demo mode', async () => {
    await renderApp();
    await act(async () => {});
    expect(screen.queryByText('Get HomeGantry on GitHub')).toBeNull();
  });
});

describe('#53 manual services without a category', () => {
  it('the add dialog stores an empty category, not "Uncategorized"', async () => {
    await renderApp({ unlocked: true });
    fireEvent.click(screen.getByRole('button', { name: 'Add service' }));
    const dialog = screen.getByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText('Name'), { target: { value: 'NAS' } });
    fireEvent.change(within(dialog).getByLabelText('URL'), {
      target: { value: 'http://192.168.1.30' },
    });
    await act(async () => {
      fireEvent.click(within(dialog).getByRole('button', { name: 'Add Service' }));
    });
    const post = writes().find((w) => w.method === 'POST')!;
    expect(post.url).toBe('/api/services/manual');
    expect(post.body.category).toBe('');
  });

  it('the edit dialog keeps an empty category empty (no "Uncategorized" on save)', async () => {
    await renderApp({ unlocked: true });
    const card = screen.getByRole('link', { name: /^Printer/ });
    card.focus();
    fireEvent.keyDown(card, { key: 'e' });
    const dialog = screen.getByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText('Name'), {
      target: { value: 'Office printer' },
    });
    await act(async () => {
      fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
    });
    const put = writes().find((w) => w.method === 'PUT')!;
    expect(put.url).toBe('/api/services/manual/m-printer');
    expect(put.body.category).toBe('');
  });

  it('"Uncategorized" is not offered as a suggestion', async () => {
    await renderApp({ unlocked: true });
    fireEvent.click(screen.getByRole('button', { name: 'Add service' }));
    const dialog = screen.getByRole('dialog');
    fireEvent.focus(within(dialog).getByLabelText('Category'));
    const options = within(dialog)
      .getAllByRole('button')
      .map((b) => b.textContent);
    expect(options).toContain('Media');
    expect(options).toContain('Monitoring');
    expect(options).not.toContain('Uncategorized');
  });

  it('empty and old "Uncategorized" entries are both grouped under Other', () => {
    const groups = groupServices(SERVICES, 'category', {});
    const other = groups.at(-1)!;
    expect(other.label).toBe('Other');
    expect(other.services.map((s) => s.name).sort()).toEqual(['Printer', 'Router']);
  });
});

describe('#54 settings drawer switches', () => {
  it('are at least 44 px wide and keep role, name and state', async () => {
    await renderApp({ unlocked: true });
    fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
    const drawer = screen.getByRole('dialog', { name: 'Settings' });
    const toggle = within(drawer).getByRole('switch', { name: 'Show Status' });
    expect(toggle.getAttribute('aria-checked')).toBe('true');
    // Tailwind w-11 = 2.75rem = 44 px; h-7 = 28 px.
    expect(toggle.className).toMatch(/(^|\s)w-11(\s|$)/);
    expect(toggle.className).toMatch(/(^|\s)h-7(\s|$)/);
    await act(async () => {
      fireEvent.click(toggle);
    });
    expect(writes().find((w) => w.url === '/api/settings')!.body).toEqual({ showStatus: false });
    await expectNoAxeViolations();
  });
});
