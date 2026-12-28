// @vitest-environment jsdom
/** Exposure badges of helpers, and the warning on a card whose helper is less protected. */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import HelpersDisclosure from '../../src/components/HelpersDisclosure';
import ServiceBadges from '../../src/components/ServiceBadges';
import { IconSourceProvider } from '../../src/context/IconSourceContext';
import type { ExposureLevel, HelperSummary, Service } from '../../src/types';

const helper = (name: string, exposure?: ExposureLevel): HelperSummary => ({
  id: name,
  name,
  icon: '',
  containerName: `c-${name}`,
  status: 'running',
  ...(exposure ? { exposure, exposureSource: 'Middleware: login' } : {}),
});

const app = (exposure: ExposureLevel | undefined, ...helpers: HelperSummary[]): Service => ({
  id: 'app',
  source: 'docker',
  name: 'App',
  description: '',
  url: 'https://app.example.com',
  icon: '',
  category: 'Other',
  status: 'running',
  hidden: false,
  sortOrder: 0,
  ...(exposure ? { exposure } : {}),
  helpers,
});

const warning = () => screen.queryByText(/^Helper: /);

afterEach(cleanup);

describe('warning on the card', () => {
  it.each([
    ['sso', 'public', 'Helper: Public'],
    ['private', 'public', 'Helper: Public'],
    ['private', 'sso', 'Helper: SSO'],
    ['private', 'unknown', 'Helper: Unknown'],
    ['sso', 'unknown', 'Helper: Unknown'],
    ['unknown', 'public', 'Helper: Public'],
    [undefined, 'public', 'Helper: Public'],
    [undefined, 'unknown', 'Helper: Unknown'],
  ] as const)('app %s with helper %s: %s', (own, other, text) => {
    render(<ServiceBadges service={app(own, helper('Admin', other))} showStatus={false} />);
    expect(warning()?.textContent).toBe(text);
    expect(warning()?.getAttribute('title')).toContain('Admin');
  });

  it.each([
    ['public', 'public'],
    ['public', 'unknown'],
    ['unknown', 'sso'],
    ['sso', 'sso'],
    ['sso', 'private'],
    [undefined, 'sso'],
    ['private', undefined],
    [undefined, undefined],
  ] as const)('app %s with helper %s: none', (own, other) => {
    render(<ServiceBadges service={app(own, helper('Admin', other))} showStatus={false} />);
    expect(warning()).toBeNull();
  });

  it('names every helper that is less protected and shows the most open one', () => {
    const service = app(
      'private',
      helper('A', 'sso'),
      helper('B', 'public'),
      helper('C', 'private'),
    );
    render(<ServiceBadges service={service} showStatus={false} />);
    expect(screen.getByText('Private')).toBeTruthy();
    expect(warning()?.textContent).toBe('Helper: Public');
    const title = warning()!.getAttribute('title')!;
    expect(title).toContain('A (SSO)');
    expect(title).toContain('B (Public)');
    expect(title).not.toContain('C (');
  });
});

it('each helper in the list has its own badge', () => {
  render(
    <IconSourceProvider>
      <HelpersDisclosure service={app('sso', helper('Admin', 'public'), helper('Cache'))} />
    </IconSourceProvider>,
  );
  fireEvent.click(screen.getByRole('button'));
  const [admin, cache] = screen.getAllByRole('listitem');
  expect(within(admin!).getByText('Public').getAttribute('title')).toContain('Middleware: login');
  expect(cache!.textContent).not.toMatch(/Public|SSO|Private|Unknown/);
});
