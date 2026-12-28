// @vitest-environment jsdom
/** Editors keep hidden stacks in the settings, although the live updates leave them out. */
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import App from '../../src/App';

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
type Stacks = Record<string, { visible: boolean; displayName?: string }>;

let stacks: Stacks;
let tokenAccepted: boolean;
let sources: FakeEventSource[];

class FakeEventSource {
  onopen: (() => void) | null = null;
  onerror: (() => void) | null = null;
  onmessage: ((ev: { data: string }) => void) | null = null;
  constructor() {
    sources.push(this);
    queueMicrotask(() => {
      this.onopen?.();
      this.send('initial_state', [card]);
    });
  }
  send(type: string, data: unknown) {
    this.onmessage?.({ data: JSON.stringify({ type, data }) });
  }
  close() {}
}

const card = {
  id: 'c1',
  source: 'docker',
  name: 'App',
  description: '',
  url: '#',
  icon: '',
  category: 'Other',
  status: 'running',
  hidden: false,
  sortOrder: 0,
  stack: 'media',
};

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const forVisitors = () =>
  Object.fromEntries(Object.entries(stacks).filter(([name, s]) => s.visible && name !== 'attic'));

beforeEach(() => {
  // Everything in `attic` is hidden, so visitors do not get it either.
  stacks = { media: { visible: true }, backstage: { visible: false }, attic: { visible: true } };
  tokenAccepted = true;
  sources = [];
  sessionStorage.clear();
  sessionStorage.setItem('homegantry.adminToken', TOKEN);
  vi.stubGlobal('EventSource', FakeEventSource);
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const sent = new Headers(init?.headers).get('Authorization');
      if (sent && !tokenAccepted && url !== '/api/settings')
        return json(401, { error: 'invalid token' });
      const canEdit = sent === `Bearer ${TOKEN}`;
      if (url === '/api/auth') {
        const methods = { token: true, header: false };
        return json(200, { canEdit, method: canEdit ? 'token' : null, readonly: false, methods });
      }
      if (url === '/api/ui-config') return json(200, { icons: { mode: 'off' }, version: '0.6.0' });
      if (url === '/api/settings') return json(200, { groupBy: 'stack' });
      if (url === '/api/stacks') return json(200, canEdit ? stacks : forVisitors());
      if (init?.method === 'PATCH') {
        const name = url.split('/').at(-1)!;
        const before = JSON.stringify(forVisitors());
        stacks = { ...stacks, [name]: { ...stacks[name]!, ...JSON.parse(String(init.body)) } };
        if (JSON.stringify(forVisitors()) !== before) {
          sources.at(-1)!.send('stacks_updated', forVisitors());
        }
        return json(200, stacks[name]);
      }
      return url.startsWith('/api/services') || url === '/api/notices'
        ? json(200, [])
        : json(404, {});
    }),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const toggle = (name: string) => screen.findByRole('switch', { name: `Show stack ${name}` });

it('a stack stays in the settings when it is hidden, and can be shown again', async () => {
  render(<App />);
  await screen.findByText('+ Add Service');
  // Somebody else changed a stack: the page now has the list of a visitor.
  act(() => sources[0]!.send('stacks_updated', forVisitors()));
  fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
  expect((await toggle('backstage')).getAttribute('aria-checked')).toBe('false');

  fireEvent.click(await toggle('media'));
  await waitFor(async () =>
    expect((await toggle('media')).getAttribute('aria-checked')).toBe('false'),
  );
  fireEvent.click(await toggle('backstage'));
  await waitFor(async () =>
    expect((await toggle('backstage')).getAttribute('aria-checked')).toBe('true'),
  );
});

it('a change that no visitor notices shows in the settings', async () => {
  render(<App />);
  await screen.findByText('+ Add Service');
  fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
  fireEvent.click(await toggle('attic'));
  await waitFor(async () =>
    expect((await toggle('attic')).getAttribute('aria-checked')).toBe('false'),
  );
});

it('the names of stacks are read again after a lost connection', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  render(<App />);
  await screen.findByRole('heading', { name: /media/i });
  stacks = { media: { visible: true, displayName: 'Films' } };
  await act(async () => {
    sources[0]!.onerror?.();
    await vi.advanceTimersByTimeAsync(1500);
  });
  expect(await screen.findByRole('heading', { name: /Films/ })).toBeTruthy();
});

it('a token that is no longer valid does not cost the names of stacks', async () => {
  stacks = { media: { visible: true, displayName: 'Films' } };
  tokenAccepted = false;
  render(<App />);
  expect(await screen.findByRole('heading', { name: /Films/ })).toBeTruthy();
});
