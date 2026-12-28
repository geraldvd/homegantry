/** `homegantry.hidden` and `homegantry.exclude`: the container is not on the dashboard at all. */
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { container } from '../fixtures/containers.js';
import { loadApp, openSse, type Env } from '../helpers.js';

const TOKEN = 'change-me-0123456789abcdefghij';

async function setup(labels: Record<string, string>, env: Env = {}) {
  const s = await loadApp(
    [
      container({ name: 'app', image: 'jellyfin/jellyfin', project: 'media' }),
      container({ name: 'secret-db', image: 'postgres:16', project: 'media', labels }),
      container({ name: 'secret-ui', image: 'example/ui', project: 'media', labels }),
    ],
    { HOMEGANTRY_ADMIN_TOKEN: TOKEN, ...env },
  );
  const all = async () =>
    (
      await request(s.app)
        .get('/api/services?includeHidden=true')
        .set('Authorization', `Bearer ${TOKEN}`)
        .expect(200)
    ).text;
  return { ...s, all };
}

describe('labels that hide a container', () => {
  it.each(['true', 'yes', 'on', '1', 'TRUE', '', 'ture'])('homegantry.hidden=%j', async (value) => {
    const s = await setup({ 'homegantry.hidden': value });
    expect(await s.all()).not.toContain('secret');
    const sse = await openSse(s.app);
    await sse.waitFor(1);
    expect(JSON.stringify(sse.events)).not.toContain('secret');
    sse.close();
  });

  it('homegantry.hidden works with HOMEGANTRY_EXCLUDE_SELF=false', async () => {
    const s = await setup({ 'homegantry.hidden': 'true' }, { HOMEGANTRY_EXCLUDE_SELF: 'false' });
    expect(await s.all()).not.toContain('secret');
  });

  it('an edit does not bring it back', async () => {
    const s = await setup({ 'homegantry.hidden': 'true' });
    s.overridesStore.set({ 'secret-ui': { hidden: false } });
    await s.fullScan();
    expect(await s.all()).not.toContain('secret');
  });

  it('homegantry.exclude reads the same values', async () => {
    expect(await (await setup({ 'homegantry.exclude': 'yes' })).all()).not.toContain('secret');
  });

  it.each(['homegantry.hidden', 'homegantry.exclude'])('%s=false changes nothing', async (key) => {
    for (const value of ['false', 'no', 'Off', '0']) {
      expect(await (await setup({ [key]: value })).all(), value).toContain('secret-ui');
    }
  });

  it('homegantry.healthcheck is off for every way to write no', async () => {
    for (const value of ['false', 'no', 'off', '0']) {
      const s = await setup({ 'homegantry.healthcheck': value });
      const ui = s.getServices().find((x) => x.container?.name === 'secret-ui');
      expect(ui?.healthcheckDisabled, value).toBe(true);
    }
  });
});
