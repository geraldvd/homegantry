// @vitest-environment jsdom
/** Editors can show hidden services again, and hear about damaged saved files. Visitors get neither. */
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import axe from 'axe-core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../../src/App';
import type { Service } from '../../src/types';

if (!window.localStorage) {
  Object.defineProperty(window, 'localStorage', {
    configurable: true,
    value: { getItem: () => null, setItem: () => {}, removeItem: () => {}, clear: () => {} },
  });
}
Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', {
  configurable: true,
  value: () => null,
});

const TOKEN = 'change-me-0123456789abcdefghij';

const svc = (name: string, hidden = false): Service => ({
  id: `id-${name.toLowerCase()}`,
  source: 'docker',
  name,
  description: '',
  url: '#',
  icon: '',
  category: 'Other',
  status: 'running',
  hidden,
  sortOrder: 0,
  container: {
    name: `lab-${name.toLowerCase()}-1`,
    image: 'example/x',
    state: 'running',
    ports: [],
  },
});

let services: Service[];
let notices: unknown[];
let refuse: boolean;
let fetchMock: ReturnType<typeof vi.fn>;

class FakeEventSource {
  onopen = null;
  onerror = null;
  set onmessage(fn: (ev: { data: string }) => void) {
    const data = services.filter((s) => !s.hidden);
    queueMicrotask(() => fn({ data: JSON.stringify({ type: 'initial_state', data }) }));
  }
  close() {}
}

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const calls = () => fetchMock.mock.calls.map(([url, init]) => `${init?.method ?? 'GET'} ${url}`);

beforeEach(() => {
  services = [svc('App'), svc('Wiki', true), svc('Database', true)];
  notices = [];
  refuse = false;
  sessionStorage.clear();
  vi.stubGlobal('EventSource', FakeEventSource);
  fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const ok = new Headers(init?.headers).get('Authorization') === `Bearer ${TOKEN}`;
    if (url === '/api/auth') {
      return json(200, {
        canEdit: ok,
        method: ok ? 'token' : null,
        readonly: false,
        methods: { token: true, header: false },
      });
    }
    if (url === '/api/ui-config') return json(200, { icons: { mode: 'off' }, version: '0.6.0' });
    if (url === '/api/stacks') return json(200, {});
    if (url === '/api/services?includeHidden=true') return ok ? json(200, services) : json(401, {});
    if (url === '/api/notices') return ok ? json(200, notices) : json(401, {});
    if (init?.method === 'PUT')
      return refuse ? json(500, { error: 'internal error' }) : json(200, { ok: true });
    return json(404, { error: 'not found' });
  });
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

async function open({ unlocked = true } = {}) {
  if (unlocked) sessionStorage.setItem('homegantry.adminToken', TOKEN);
  render(<App />);
  await waitFor(() => expect(document.querySelector('[data-card]')).not.toBeNull());
  if (!unlocked) return act(async () => {});
  await screen.findByText('+ Add Service');
  fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
  await act(async () => {});
}

const rows = () =>
  within(screen.getByRole('list', { name: 'Hidden services' }))
    .getAllByRole('listitem')
    .map((li) => li.textContent);

describe('the list of hidden services', () => {
  it('names each hidden service with its container, by name', async () => {
    await open();
    expect(rows()).toEqual([
      expect.stringMatching(/Database.*lab-database-1.*Show/),
      expect.stringMatching(/Wiki.*lab-wiki-1.*Show/),
    ]);
    const result = await axe.run(document.body, {
      rules: { 'color-contrast': { enabled: false } },
    });
    expect(result.violations.map((v) => v.id)).toEqual([]);
  });

  it('Show saves it, takes it off the list and moves the focus to the next one', async () => {
    await open();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Show Database' }));
    });
    const put = fetchMock.mock.calls.find(([, init]) => init?.method === 'PUT')!;
    expect(put[0]).toBe('/api/services/id-database/override');
    expect(JSON.parse(put[1].body)).toEqual({ hidden: false });
    expect(rows()).toHaveLength(1);
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Show Wiki' }));
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Show Wiki' }));
    });
    expect(screen.getByText('No hidden services.')).toBeTruthy();
    expect(screen.getByRole('dialog').contains(document.activeElement)).toBe(true);
  });

  it('says so when it could not be saved, and keeps it in the list', async () => {
    refuse = true;
    await open();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Show Wiki' }));
    });
    expect(screen.getByRole('alert').textContent).toMatch(/Wiki/);
    expect(rows()).toHaveLength(2);
  });

  it('says when nothing is hidden', async () => {
    services = [svc('App')];
    await open();
    expect(screen.getByText('No hidden services.')).toBeTruthy();
  });
});

describe('notices about saved files', () => {
  it('are shown above the cards', async () => {
    notices = [
      {
        kind: 'damaged',
        file: 'overrides.json',
        copy: 'overrides.json.damaged',
        hiddenMayShow: true,
      },
      { kind: 'damaged', file: 'settings.json', hiddenMayShow: false },
      {
        kind: 'unmatched-hidden',
        file: 'overrides.json',
        copy: 'overrides.json.unmatched-hidden',
        hiddenMayShow: true,
      },
    ];
    await open();
    const texts = within(screen.getByRole('complementary', { name: 'Notices', hidden: true }))
      .getAllByRole('listitem', { hidden: true })
      .map((li) => li.textContent);
    expect(texts[0]).toMatch(
      /overrides\.json.*damaged.*may be visible now.*overrides\.json\.damaged/s,
    );
    expect(texts[1]).toMatch(/settings\.json.*could not be copied/s);
    expect(texts[1]).not.toMatch(/visible/);
    expect(texts[2]).toMatch(/hidden.*no longer exists.*unmatched-hidden/s);
  });

  it('are absent when there are none', async () => {
    await open();
    expect(screen.queryByRole('complementary', { name: 'Notices', hidden: true })).toBeNull();
  });
});

it('a visitor gets no list and no notices, and the page does not ask for them', async () => {
  notices = [{ kind: 'damaged', file: 'overrides.json', hiddenMayShow: true }];
  await open({ unlocked: false });
  expect(screen.queryByRole('button', { name: 'Settings' })).toBeNull();
  expect(document.body.textContent).not.toMatch(/Wiki|damaged/);
  expect(calls().join()).not.toMatch(/includeHidden|notices/);
});
