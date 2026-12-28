/**
 * Edits stay with their service: when a container is recreated, renamed or scaled, when the file is
 * from an older version, and when saving is not possible. In doubt a container stays hidden.
 */
import fs from 'node:fs';
import path from 'node:path';
import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { container } from '../fixtures/containers.js';
import { loadApp, makeTempDir, type Env } from '../helpers.js';

const TOKEN = 'change-me-0123456789abcdefghij';
/** A real-looking container id. */
const hex = (seed: string) => Buffer.from(seed.padEnd(32, '.')).toString('hex');

type Lab = ReturnType<typeof container>[];

/** A container of Compose service `service` in project `project`. */
function compose(
  seed: string,
  service: string,
  { number = 1, project = 'lab', name = '', labels = {} } = {},
) {
  return container({
    id: hex(seed),
    name: name || `${project}-${service}-${number}`,
    image: 'example/app',
    project,
    service,
    labels: { 'com.docker.compose.container-number': String(number), ...labels },
  });
}

/** A container started with `docker run`. */
const plain = (seed: string, name: string) =>
  container({ id: hex(seed), name, image: 'example/app', project: null });

async function start(
  lab: Lab,
  files: Record<string, unknown> = {},
  dir = makeTempDir(),
  env: Env = {},
) {
  for (const [name, content] of Object.entries(files)) {
    fs.writeFileSync(path.join(dir, name), JSON.stringify(content));
  }
  const s = await loadApp(lab, {
    HOMEGANTRY_DATA_DIR: dir,
    HOMEGANTRY_ADMIN_TOKEN: TOKEN,
    HOMEGANTRY_COMPOSE_ONLY: 'false',
    ...env,
  });
  const api = request.agent(s.app).set('Authorization', `Bearer ${TOKEN}`);
  return {
    ...s,
    dir,
    api,
    /** Container names on the dashboard of a visitor. */
    shown: async () =>
      (await request(s.app).get('/api/services').expect(200)).body
        .map((x: { container: { name: string } }) => x.container.name)
        .sort(),
    /** Card names on the dashboard of a visitor. */
    titles: async () =>
      (await request(s.app).get('/api/services').expect(200)).body
        .map((x: { name: string }) => x.name)
        .sort(),
    put: (seed: string, body: object) => api.put(`/api/services/${hex(seed)}/override`).send(body),
    now: async (next: Lab) => {
      s.fake.state.containers = next;
      await s.fullScan();
    },
    saved: () => JSON.parse(fs.readFileSync(path.join(dir, 'overrides.json'), 'utf-8')),
    notices: async () => (await api.get('/api/notices').expect(200)).body,
  };
}

afterEach(() => vi.restoreAllMocks());

describe('a recreated container', () => {
  it('keeps its edits and stays hidden (Compose)', async () => {
    const s = await start([compose('a1', 'app'), compose('b1', 'blog')]);
    await s.put('a1', { hidden: true }).expect(200);
    await s.put('b1', { displayName: 'My blog' }).expect(200);
    const events: unknown[] = [];
    s.dockerEvents.on('service_updated', (svc) => events.push(svc));
    await s.now([compose('a2', 'app'), compose('b2', 'blog')]);
    expect(await s.titles()).toEqual(['My blog']);
    // Not even for a moment: the new container is announced as hidden.
    expect(events).toContainEqual(expect.objectContaining({ id: hex('a2'), hidden: true }));
    expect(s.saved()).toEqual({
      'compose:lab/app': { hidden: true },
      'compose:lab/blog': { displayName: 'My blog' },
    });
  });

  it('stays hidden while old and new exist side by side', async () => {
    const s = await start([compose('a1', 'app')]);
    await s.put('a1', { hidden: true });
    await s.now([compose('a1', 'app', { name: 'a1a1_lab-app-1' }), compose('a2', 'app')]);
    expect(await s.shown()).toEqual([]);
  });

  it('keeps its edits outside Compose, by name', async () => {
    const s = await start([plain('a1', 'app')]);
    await s.put('a1', { displayName: 'Mine', hidden: false });
    await s.now([plain('a2', 'app')]);
    expect(await s.titles()).toEqual(['Mine']);
  });

  it('does not touch services that look alike', async () => {
    const lab = (n: number) => [
      compose(`a${n}`, 'app'),
      compose(`b${n}`, 'app-web'),
      compose(`c${n}`, 'app', { project: 'other' }),
      compose(`d${n}`, 'b/app', { project: 'x', name: 'odd-1' }),
      compose(`e${n}`, 'app', { project: 'x/b', name: 'odd-2' }),
      plain(`f${n}`, 'app'),
      plain(`g${n}`, 'constructor'),
    ];
    const s = await start(lab(1));
    await s.put('a1', { hidden: true }).expect(200);
    await s.put('d1', { hidden: true }).expect(200);
    await s.now(lab(2));
    expect(await s.shown()).toEqual([
      'app',
      'constructor',
      'lab-app-web-1',
      'odd-2',
      'other-app-1',
    ]);
  });

  it('a click on a page from before the recreate counts at once', async () => {
    const s = await start([compose('a1', 'app')]);
    await s.now([compose('a2', 'app')]);
    await s.put('a1', { hidden: true }).expect(200);
    expect(await s.shown()).toEqual([]);
    await s.put('unknown', { hidden: true }).expect(404);
    await s.api.delete(`/api/services/${hex('unknown')}/override`).expect(404);
  });

  it('resetting removes the edit for good', async () => {
    const s = await start([compose('a1', 'app')], {
      'overrides.json': { [hex('a1')]: { displayName: 'Old' } },
    });
    await s.api.delete(`/api/services/${hex('a1')}/override`).expect(200);
    expect(s.saved()).toEqual({});
    await s.now([compose('a2', 'app')]);
    expect(await s.titles()).toEqual(['lab-app-1']);
  });
});

describe('a renamed container outside Compose', () => {
  it('keeps its edits, also when HomeGantry was down and when it is recreated later', async () => {
    const first = await start([plain('a1', 'app')]);
    await first.put('a1', { hidden: true });
    const second = await start([plain('a1', 'renamed')], {}, first.dir);
    expect(await second.shown()).toEqual([]);
    await second.now([plain('a2', 'renamed')]);
    expect(await second.shown()).toEqual([]);
  });

  it('stays hidden when an update tool renames the old one and creates a new one', async () => {
    const s = await start([plain('a1', 'app')]);
    await s.put('a1', { hidden: true });
    await s.now([plain('a1', 'xkcdqwerty')]);
    expect(await s.shown()).toEqual([]);
    await s.now([plain('a1', 'xkcdqwerty'), plain('a2', 'app')]);
    expect(await s.shown()).toEqual([]);
    await s.now([plain('a2', 'app')]);
    expect(await s.shown()).toEqual([]);
  });

  it('stays hidden when it moves into a Compose project', async () => {
    const s = await start([plain('a1', 'app')]);
    await s.put('a1', { hidden: true });
    await s.now([compose('a2', 'web', { name: 'app' })]);
    expect(await s.shown()).toEqual([]);
    await s.put('a2', { hidden: false });
    expect(await s.shown()).toEqual(['app']);
  });
});

describe('a second rename and a name that is in use', () => {
  it('follows the newest entry after two renames, and a reset stays a reset', async () => {
    const s = await start([plain('a1', 'one')]);
    await s.put('a1', { displayName: 'Mine' });
    await s.now([plain('a1', 'two')]);
    await s.put('a1', { hidden: true });
    await s.now([plain('a1', 'three')]);
    expect(await s.shown()).toEqual([]);
    await s.api.delete(`/api/services/${hex('a1')}/override`).expect(200);
    await s.fullScan();
    expect(await s.titles()).toEqual(['three']);
  });

  it('a hidden container that takes over a name with an edit stays hidden', async () => {
    const s = await start([plain('a1', 'web'), plain('b1', 'web-new')]);
    await s.put('a1', { displayName: 'Web' });
    await s.put('b1', { hidden: true });
    await s.now([plain('b1', 'web')]);
    expect(await s.shown()).toEqual([]);
  });

  it('refuses an edit for a container that was replaced under another name', async () => {
    const s = await start([plain('a1', 'app')]);
    await s.now([plain('a1', 'xkcdqwerty'), plain('a2', 'app')]);
    await s.now([plain('a2', 'app')]);
    await s.put('a1', { hidden: true }).expect(404);
  });

  describe.each(['as listed', 'reversed'])(
    'several names change between two scans, %s',
    (order) => {
      const listed = (...lab: Lab) => (order === 'reversed' ? lab.reverse() : lab);

      it('two containers swap names: no edit is lost and nothing hidden is shown', async () => {
        const s = await start([plain('a1', 'aaa'), plain('b1', 'bbb')]);
        await s.put('a1', { hidden: true, displayName: 'Secret' });
        await s.put('b1', { displayName: 'Open' });
        await s.now(listed(plain('a1', 'bbb'), plain('b1', 'aaa')));
        expect(await s.shown()).toEqual([]);
        const names = Object.values(s.saved()).map(
          (e) => (e as { displayName: string }).displayName,
        );
        expect(names.sort()).toEqual(['Open', 'Secret']);
      });

      it('a swap does not mix the edits of the two', async () => {
        const s = await start([plain('a1', 'aaa'), plain('b1', 'bbb')]);
        await s.put('a1', { displayName: 'Alpha' });
        await s.put('b1', { icon: 'film' });
        await s.now(listed(plain('a1', 'bbb'), plain('b1', 'aaa')));
        expect(s.saved()).toEqual({
          'container:aaa': { icon: 'film', containerId: hex('b1') },
          'container:bbb': { displayName: 'Alpha', containerId: hex('a1') },
        });
      });

      it('a chain of renames keeps the hidden one hidden', async () => {
        const s = await start([plain('a1', 'one'), plain('b1', 'two')]);
        await s.put('a1', { displayName: 'First' });
        await s.put('b1', { hidden: true });
        await s.now(listed(plain('a1', 'two'), plain('b1', 'three')));
        expect(await s.shown()).not.toContain('three');
      });

      it('the old and the new container of an update tool are both hidden', async () => {
        const s = await start([plain('a1', 'web')]);
        await s.put('a1', { hidden: true });
        await s.now(listed(plain('a1', 'web-old'), plain('a2', 'web')));
        expect(await s.shown()).toEqual([]);
      });
    },
  );

  it('a container that is listed without a name does not pass its edit on', async () => {
    const nameless = (seed: string) => ({ ...plain(seed, 'x'), Names: [] });
    const s = await start([plain('a1', 'app')]);
    await s.put('a1', { hidden: true });
    await s.now([nameless('a1')]);
    expect(await s.shown()).toEqual([]);
    await s.now([plain('a1', 'app'), nameless('b1')]);
    expect(Object.keys(s.saved())).toEqual(['container:app']);
    expect(await s.shown()).toHaveLength(1);
  });

  it('goes by its own name, not by a link alias', async () => {
    const linked = { ...plain('a2', 'db'), Names: ['/web/db', '/db'] };
    const s = await start([plain('a1', 'db')]);
    await s.put('a1', { hidden: true });
    await s.now([linked]);
    expect(await s.shown()).toEqual([]);
  });
});

describe('a scaled service', () => {
  const scaled = (n: number, ...numbers: number[]) =>
    numbers.map((number) => compose(`w${number}-${n}`, 'web', { number }));

  it('a new container of a hidden service is hidden until an editor shows it', async () => {
    const s = await start(scaled(1, 1));
    await s.put('w1-1', { hidden: true, displayName: 'Web' });
    await s.now(scaled(1, 1, 2, 3));
    expect(await s.shown()).toEqual([]);
    await s.put('w2-1', { hidden: false });
    expect(await s.titles()).toEqual(['lab-web-2']);
    await s.now(scaled(2, 1, 2, 3));
    expect(await s.titles()).toEqual(['lab-web-2']);
  });

  it('hiding the second leaves the first visible, also after a recreate', async () => {
    const s = await start(scaled(1, 1, 2));
    await s.put('w2-1', { hidden: true });
    await s.now(scaled(2, 1, 2));
    expect(await s.shown()).toEqual(['lab-web-1']);
    await s.now(scaled(2, 1, 2, 3));
    expect(await s.shown()).toEqual(['lab-web-1']);
    await s.now(scaled(3, 1));
    expect(await s.shown()).toEqual(['lab-web-1']);
  });

  it.each(['show', 'reset'])(
    'the others stay hidden when an editor chooses %s for the first',
    async (how) => {
      const s = await start(scaled(1, 1));
      await s.put('w1-1', { hidden: true });
      await s.now(scaled(1, 1, 2, 3));
      if (how === 'show') await s.put('w1-1', { hidden: false });
      else await s.api.delete(`/api/services/${hex('w1-1')}/override`);
      expect(await s.shown()).toEqual(['lab-web-1']);
    },
  );

  it('a click on an old page counts for the only container that is left', async () => {
    const s = await start([compose('a1', 'app', { number: 2 })]);
    await s.now([compose('a2', 'app')]);
    await s.put('a1', { hidden: true }).expect(200);
    expect(await s.shown()).toEqual([]);
  });

  it('a click on an old page does not reach another container of the service', async () => {
    const s = await start([compose('a1', 'web'), compose('a2', 'web', { number: 2 })]);
    await s.put('a1', { hidden: true, displayName: 'One' }).expect(200);
    await s.now([compose('a1', 'web')]);
    await s.put('a2', { hidden: false, displayName: 'Two' }).expect(404);
    await s.api.delete(`/api/services/${hex('a2')}/override`).expect(404);
    expect(await s.shown()).toEqual([]);
    expect(s.saved()['compose:lab/web']).toEqual({ hidden: true, displayName: 'One' });
  });

  it('each can have its own name', async () => {
    const s = await start(scaled(1, 1, 2));
    await s.put('w1-1', { displayName: 'One' });
    await s.put('w2-1', { displayName: 'Two' });
    await s.now(scaled(2, 1, 2));
    expect(await s.titles()).toEqual(['One', 'Two']);
  });

  it('edits survive an update tool that counts up', async () => {
    const s = await start(scaled(1, 1));
    await s.put('w1-1', { displayName: 'Web' });
    await s.now(scaled(1, 1, 2));
    await s.now(scaled(1, 2));
    expect(await s.titles()).toEqual(['Web']);
    await s.put('w2-1', { hidden: true });
    await s.now(scaled(1, 3));
    expect(await s.shown()).toEqual([]);
    await s.now(scaled(2, 1));
    expect(await s.shown()).toEqual([]);
    await s.put('w1-2', { hidden: false });
    expect(await s.titles()).toEqual(['Web']);
  });

  it('an old choice for a second container does not show a hidden service', async () => {
    const s = await start(scaled(1, 2), {
      'overrides.json': {
        'compose:lab/web': { hidden: true },
        'compose:lab/web/2': { hidden: false },
      },
    });
    expect(await s.shown()).toEqual([]);
    await s.put('w2-1', { hidden: false });
    expect(await s.shown()).toEqual(['lab-web-2']);
    await s.put('w2-1', { hidden: true });
    expect(await s.shown()).toEqual([]);
  });

  it('a container of docker compose run follows a hidden service, not the other way round', async () => {
    const run = compose('r1', 'web', {
      name: 'lab-web-run-1',
      labels: { 'com.docker.compose.oneoff': 'True' },
    });
    const s = await start([...scaled(1, 1), run]);
    await s.put('r1', { hidden: true });
    expect(await s.shown()).toEqual(['lab-web-1']);
    await s.put('r1', { hidden: null });
    await s.put('w1-1', { hidden: true });
    expect(await s.shown()).toEqual([]);
  });
});

describe('a file of an older version', () => {
  it('works, moves to the names of the services, and is copied first', async () => {
    const old = {
      [hex('a1')]: { hidden: true },
      [hex('b1')]: { displayName: 'Blog', url: 'https://blog.example.com' },
      [hex('gone')]: { displayName: 'Gone' },
      [hex('p1')]: { icon: 'film' },
      'traefik-nas-file': { displayName: 'NAS' },
      'by-hand': { displayName: 'Hand' },
    };
    const s = await start(
      [compose('a1', 'app'), compose('b1', 'blog', { number: 2 }), plain('p1', 'app')],
      { 'overrides.json': old },
    );
    expect(await s.titles()).toEqual(['Blog', 'app']);
    expect(s.saved()).toEqual({
      'compose:lab/app': { hidden: true },
      'compose:lab/blog': old[hex('b1')],
      'container:app': { icon: 'film', containerId: hex('p1') },
      [hex('gone')]: { displayName: 'Gone' },
      'traefik-nas-file': { displayName: 'NAS' },
      'by-hand': { displayName: 'Hand' },
    });
    const copy = path.join(s.dir, 'overrides.json.before-names');
    expect(JSON.parse(fs.readFileSync(copy, 'utf-8'))).toEqual(old);
    // A second start moves nothing and makes no second copy.
    const again = await start(
      [compose('a2', 'app'), compose('b2', 'blog', { number: 2 })],
      {},
      s.dir,
    );
    expect(await again.titles()).toEqual(['Blog']);
    expect(fs.readdirSync(s.dir).sort()).toEqual(['overrides.json', 'overrides.json.before-names']);
  });

  it('two entries for one service: the one under the id wins, hidden wins from shown', async () => {
    const s = await start([compose('a1', 'app'), compose('b1', 'blog')], {
      'overrides.json': {
        'compose:lab/app': { displayName: 'New', hidden: true },
        [hex('a1')]: { displayName: 'Old', hidden: false },
        'compose:lab/blog': { displayName: 'New', icon: 'film' },
        [hex('b1')]: { displayName: 'Old' },
      },
    });
    expect(s.saved()).toEqual({
      'compose:lab/app': { displayName: 'Old', hidden: true },
      'compose:lab/blog': { displayName: 'Old', icon: 'film' },
    });
    expect(await s.titles()).toEqual(['Old']);
  });

  it('two containers with the same number keep their own old entries', async () => {
    const s = await start(
      [compose('a1', 'app', { name: 'x1' }), compose('a2', 'app', { name: 'x2' })],
      {
        'overrides.json': {
          [hex('a1')]: { displayName: 'One' },
          [hex('a2')]: { displayName: 'Two' },
        },
      },
    );
    expect(await s.titles()).toEqual(['One', 'Two']);
    expect(Object.keys(s.saved()).sort()).toEqual([hex('a2'), 'compose:lab/app']);
  });

  it('the only container of a service keeps its edit when it gets number 1 again', async () => {
    const s = await start([compose('a1', 'app', { number: 2 })], {
      'overrides.json': { [hex('a1')]: { hidden: true } },
    });
    await s.now([compose('a2', 'app')]);
    expect(await s.shown()).toEqual([]);
  });

  it('an old hidden entry also hides the new container while both exist', async () => {
    const s = await start([compose('a2', 'app'), compose('a1', 'app', { name: 'a1_lab-app-1' })], {
      'overrides.json': { 'compose:lab/app': { icon: 'film' }, [hex('a1')]: { hidden: true } },
    });
    expect(await s.shown()).toEqual([]);
    await s.now([compose('a2', 'app')]);
    expect(await s.shown()).toEqual([]);
  });

  it('a choice to show stays, also when the other container has an old hidden entry', async () => {
    const s = await start([compose('a1', 'app'), compose('a2', 'app', { name: 'a2_lab-app-1' })], {
      'overrides.json': { 'compose:lab/app': { icon: 'film' }, [hex('a2')]: { hidden: true } },
    });
    await s.put('a1', { hidden: false });
    await s.fullScan();
    expect(await s.shown()).toContain('lab-app-1');
  });

  it('is also copied before an edit of a Traefik service, when the first try failed', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const dir = makeTempDir();
    const old = JSON.stringify({ [hex('a1')]: { hidden: true } });
    fs.writeFileSync(path.join(dir, 'overrides.json'), old);
    const rename = vi.spyOn(fs, 'renameSync').mockImplementation(() => {
      throw new Error('ENOSPC');
    });
    const s = await start([compose('a1', 'app')], {}, dir);
    rename.mockRestore();
    await s.api.put('/api/services/traefik-nas-file/override').send({ icon: 'nas' }).expect(200);
    expect(fs.readFileSync(path.join(dir, 'overrides.json.before-names'), 'utf-8')).toBe(old);
  });

  it('an entry by hand under a name keeps working next to an edit', async () => {
    const s = await start([compose('a1', 'app')], {
      'overrides.json': { 'lab-app-1': { displayName: 'Hand', hidden: true } },
    });
    expect(await s.shown()).toEqual([]);
    await s.put('a1', { hidden: false, icon: 'film' });
    expect(await s.titles()).toEqual(['Hand']);
    expect(s.saved()['lab-app-1']).toEqual({ displayName: 'Hand', hidden: true });
  });

  it('moves the edit of a container that is left out', async () => {
    const label = { 'homegantry.hidden': 'true' };
    const s = await start(
      [compose('a1', 'app', { labels: label }), plain('p1', 'solo')],
      {
        'overrides.json': { [hex('a1')]: { hidden: true }, [hex('p1')]: { hidden: true } },
      },
      makeTempDir(),
      { HOMEGANTRY_COMPOSE_ONLY: 'true' },
    );
    expect(await s.notices()).toEqual([]);
    await s.now([compose('a2', 'app')]);
    expect(await s.shown()).toEqual([]);
    expect(Object.keys(s.saved())).toEqual(['compose:lab/app', 'container:solo']);
  });

  it('cannot be copied: unchanged, still used, and an edit is refused', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const real = fs.writeFileSync;
    const dir = makeTempDir();
    const old = JSON.stringify({ [hex('a1')]: { hidden: true } });
    real(path.join(dir, 'overrides.json'), old);
    const write = vi.spyOn(fs, 'writeFileSync').mockImplementation((file, ...rest) => {
      if (String(file).includes('before-names')) throw new Error('ENOSPC');
      real(file, ...(rest as [string]));
    });
    const s = await start([compose('a1', 'app'), compose('b1', 'blog')], {}, dir);
    await s.now([compose('a2', 'app'), compose('b1', 'blog')]);
    expect(await s.shown()).toEqual(['lab-blog-1']);
    await s.put('a2', { hidden: false }).expect(500);
    await s.fullScan();
    expect(await s.shown()).toEqual(['lab-blog-1']);
    expect(fs.readFileSync(path.join(dir, 'overrides.json'), 'utf-8')).toBe(old);
    expect(
      error.mock.calls.filter((c) => String(c[0]).includes('could not be saved')),
    ).toHaveLength(1);
    write.mockRestore();
    await s.fullScan();
    expect(s.saved()).toEqual({ 'compose:lab/app': { hidden: true } });
    expect(fs.readFileSync(path.join(dir, 'overrides.json.before-names'), 'utf-8')).toBe(old);
  });
});

describe('hidden entries of containers that are gone at the first run', () => {
  const file = {
    [hex('gone')]: { hidden: true, displayName: 'Vault' },
    [hex('old')]: { icon: 'x' },
  };

  it('are listed in a file of their own and reported until the owner removes it', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const s = await start([compose('a1', 'app')], { 'overrides.json': file });
    const notice = {
      kind: 'unmatched-hidden',
      file: 'overrides.json',
      copy: 'overrides.json.unmatched-hidden',
      hiddenMayShow: true,
    };
    expect(await s.notices()).toEqual([notice]);
    expect(error.mock.calls.join()).toContain('VISIBLE');
    expect(s.saved()).toEqual({ ...file, [hex('gone')]: { ...file[hex('gone')], reported: true } });
    const list = path.join(s.dir, notice.copy);
    expect(JSON.parse(fs.readFileSync(list, 'utf-8'))).toEqual({
      [hex('gone')]: file[hex('gone')],
    });

    error.mockClear();
    const second = await start([compose('a2', 'app')], {}, s.dir);
    expect(await second.notices()).toEqual([notice]);
    expect(error.mock.calls.join()).toContain('VISIBLE');
    fs.rmSync(list);
    expect(await second.notices()).toEqual([]);
    error.mockClear();
    const third = await start([compose('a3', 'app')], {}, s.dir);
    expect(await third.notices()).toEqual([]);
    expect(error).not.toHaveBeenCalled();
  });

  it('still count when the container was only missing from the first list', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const s = await start([compose('b1', 'other')], {
      'overrides.json': { [hex('a1')]: { hidden: true } },
    });
    const again = await start([compose('b1', 'other'), compose('a1', 'app')], {}, s.dir);
    expect(await again.shown()).toEqual(['lab-other-1']);
    expect(again.saved()).toEqual({ 'compose:lab/app': { hidden: true } });
  });

  it('are reported until every list is removed', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const s = await start([compose('a1', 'app')], { 'overrides.json': file });
    const list = path.join(s.dir, 'overrides.json.unmatched-hidden');
    fs.renameSync(list, `${list}-2`);
    expect(await s.notices()).toMatchObject([{ copy: 'overrides.json.unmatched-hidden-2' }]);
  });

  it('are reported again after going back to an older version and upgrading again', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const first = await start([compose('a1', 'app')], {
      'overrides.json': { [hex('a1')]: { hidden: true } },
    });
    // The old version runs, hides another service, and both containers are replaced.
    const second = await start(
      [compose('a2', 'app'), compose('b2', 'blog')],
      { 'overrides.json': { ...first.saved(), [hex('b1')]: { hidden: true } } },
      first.dir,
    );
    expect(await second.shown()).toEqual(['lab-blog-1']);
    expect(await second.notices()).toHaveLength(1);
  });

  it('are reported at the next start when the list could not be written', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const real = fs.writeFileSync;
    const dir = makeTempDir();
    real(path.join(dir, 'overrides.json'), JSON.stringify(file));
    const write = vi.spyOn(fs, 'writeFileSync').mockImplementation((name, ...rest) => {
      if (String(name).includes('unmatched')) throw new Error('ENOSPC');
      real(name, ...(rest as [string]));
    });
    expect(await (await start([compose('a1', 'app')], {}, dir)).notices()).toHaveLength(1);
    write.mockRestore();
    const again = await (await start([compose('a1', 'app')], {}, dir)).notices();
    expect(again).toMatchObject([{ copy: 'overrides.json.unmatched-hidden' }]);
  });

  it('gives no report when nothing hidden is lost', async () => {
    const s = await start([compose('a1', 'app')], {
      'overrides.json': { [hex('a1')]: { hidden: true }, [hex('old')]: { icon: 'x' } },
    });
    expect(await s.notices()).toEqual([]);
  });
});

it('a refused edit changes nothing', async () => {
  const s = await start([compose('a1', 'app')]);
  await s.put('a1', { hidden: true });
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(fs, 'renameSync').mockImplementation(() => {
    throw new Error('EROFS');
  });
  await s.put('a1', { hidden: false }).expect(500);
  await s.api.delete(`/api/services/${hex('a1')}/override`).expect(500);
  await s.fullScan();
  expect(await s.shown()).toEqual([]);
});
