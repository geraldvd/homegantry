/** What a visitor gets in the service list while something is hidden. */
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { container } from '../fixtures/containers.js';
import { appWithDbAndDump } from '../fixtures/homelab.js';
import { loadApp } from '../helpers.js';

const TOKEN = 'change-me-0123456789abcdefghij';

async function setup(containers: ReturnType<typeof container>[]) {
  const s = await loadApp(containers, { HOMEGANTRY_ADMIN_TOKEN: TOKEN });
  const api = request.agent(s.app).set('Authorization', `Bearer ${TOKEN}`);
  const visitor = async () => (await request(s.app).get('/api/services').expect(200)).body;
  return { ...s, api, visitor };
}

describe('the list of a visitor', () => {
  it('leaves out the services of a hidden stack', async () => {
    const s = await setup([
      container({ name: 'jellyfin', image: 'jellyfin/jellyfin', project: 'media' }),
      container({ name: 'wiki', image: 'example/wiki', project: 'office' }),
    ]);
    await s.api.patch('/api/stacks/office').send({ visible: false }).expect(200);
    const body = await s.visitor();
    expect(body.map((x: { name: string }) => x.name)).toEqual(['Jellyfin']);
    expect(JSON.stringify(body)).not.toContain('wiki');
  });

  it('does not name a hidden container as a helper of its app', async () => {
    const lab = appWithDbAndDump();
    const s = await setup(lab);
    const card = (await s.visitor()).find((x: { helpers?: unknown[] }) => x.helpers);
    const helper = card.helpers[0] as { id: string; containerName: string };
    await s.api.put(`/api/services/${helper.id}/override`).send({ hidden: true }).expect(200);
    const after = await s.visitor();
    expect(after.find((x: { id: string }) => x.id === card.id).helpers).toHaveLength(
      card.helpers.length - 1,
    );
    expect(JSON.stringify(after)).not.toContain(`"${helper.containerName}"`);
  });
});
