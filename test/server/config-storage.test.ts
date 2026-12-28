import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { loadServer, makeTempDir } from '../helpers.js';

describe('config', () => {
  it('uses documented defaults', async () => {
    const { config } = await loadServer();
    expect(config).toMatchObject({
      port: 3000,
      host: '',
      title: 'HomeGantry',
      dockerSocket: '/var/run/docker.sock',
      pollInterval: 60,
      showStopped: false,
      homepageCompat: true,
      excludeSelf: true,
      logLevel: 'info',
      composeOnly: true,
    });
  });

  it('parses numbers and booleans from the environment', async () => {
    const { config } = await loadServer({
      HOMEGANTRY_PORT: '8080',
      HOMEGANTRY_POLL_INTERVAL: 'not-a-number',
      HOMEGANTRY_SHOW_STOPPED: '1',
      HOMEGANTRY_HOMEPAGE_COMPAT: 'TRUE',
      HOMEGANTRY_EXCLUDE_SELF: 'no',
      HOMEGANTRY_HOST: '192.168.1.100',
    });
    expect(config).toMatchObject({
      port: 8080,
      pollInterval: 60,
      showStopped: true,
      homepageCompat: true,
      excludeSelf: false,
      host: '192.168.1.100',
    });
  });

  const OPTIONS = {
    HOMEGANTRY_DEMO: 'demo',
    HOMEGANTRY_SHOW_STOPPED: 'showStopped',
    HOMEGANTRY_HOMEPAGE_COMPAT: 'homepageCompat',
    HOMEGANTRY_EXCLUDE_SELF: 'excludeSelf',
    HOMEGANTRY_COMPOSE_ONLY: 'composeOnly',
    HOMEGANTRY_READONLY: 'readonly',
    HOMEGANTRY_HEALTHCHECK: 'healthcheck',
    HOMEGANTRY_HEALTHCHECK_INSECURE_TLS: 'healthcheckInsecureTls',
  } as const;

  it.each(Object.entries(OPTIONS))('%s reads every way to write yes and no', async (key, field) => {
    for (const value of ['true', 'yes', 'on', '1', 'YES', ' On ']) {
      const s = await loadServer({ [key]: value });
      expect(s.config[field], value).toBe(true);
      expect(s.configErrors).toEqual([]);
    }
    for (const value of ['false', 'no', 'off', '0', 'No', '']) {
      const s = await loadServer({ [key]: value });
      expect(s.config[field], value).toBe(false);
      expect(s.configErrors).toEqual([]);
    }
    expect((await loadServer({ [key]: 'ture' })).configErrors).toEqual([key]);
  });
});

describe('storage', () => {
  it('loads existing JSON files from the data directory', async () => {
    const dir = makeTempDir();
    fs.writeFileSync(path.join(dir, 'stacks.json'), JSON.stringify({ media: { visible: false } }));
    fs.writeFileSync(path.join(dir, 'settings.json'), '{ not json');
    vi.resetModules();
    vi.stubEnv('HOMEGANTRY_DATA_DIR', dir);
    const storage = await import('../../server/storage.js');
    expect(storage.getStackConfig('media')).toEqual({ visible: false });
    expect(storage.getStackConfig('other')).toEqual({ visible: true });
    // Corrupt files fall back to defaults.
    expect(storage.settingsStore.get().dashboardTitle).toBe('HomeGantry');
  });

  it('writes atomically and creates the data directory if missing', async () => {
    const s = await loadServer();
    const nested = path.join(s.dataDir, 'nested');
    vi.resetModules();
    vi.stubEnv('HOMEGANTRY_DATA_DIR', nested);
    const storage = await import('../../server/storage.js');
    storage.manualServicesStore.set([]);
    expect(fs.readdirSync(nested)).toEqual(['manual-services.json']);
  });
});
