/**
 * The files in the data directory: read back after a restart, saved as a whole, and an error when
 * saving fails.
 */
import fs from 'node:fs';
import path from 'node:path';
import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { container } from '../fixtures/containers.js';
import { loadApp, makeTempDir, type Env } from '../helpers.js';

const TOKEN = 'change-me-0123456789abcdefghij';
const auth = { Authorization: `Bearer ${TOKEN}` };

const jellyfin = (id = 'a'.repeat(64)) => ({
  ...container({ name: 'media-jellyfin-1', image: 'jellyfin/jellyfin', project: 'media' }),
  Id: id,
});

/** Start HomeGantry on `dir`; calling it again with the same directory is a restart. */
async function start(dir: string, containers = [jellyfin()], env: Env = {}) {
  const s = await loadApp(containers, {
    HOMEGANTRY_DATA_DIR: dir,
    HOMEGANTRY_ADMIN_TOKEN: TOKEN,
    ...env,
  });
  const names = async (): Promise<string[]> =>
    (await request(s.app).get('/api/services').expect(200)).body.map(
      (x: { name: string }) => x.name,
    );
  return { ...s, names };
}

const read = (dir: string, name: string) => fs.readFileSync(path.join(dir, name), 'utf-8');

afterEach(() => vi.restoreAllMocks());

describe('after a restart', () => {
  it('edits and manual services are back', async () => {
    const dir = makeTempDir();
    const first = await start(dir);
    const id = first.getServices()[0]!.id;
    await request(first.app)
      .put(`/api/services/${id}/override`)
      .set(auth)
      .send({ displayName: 'Movies' })
      .expect(200);
    await request(first.app)
      .post('/api/services/manual')
      .set(auth)
      .send({ displayName: 'Router', url: 'https://router.example.com' })
      .expect(201);

    const second = await start(dir);
    expect((await second.names()).sort()).toEqual(['Movies', 'Router']);
  });
});

describe('saving', () => {
  it('a failed save is an error without a path, and HomeGantry keeps running', async () => {
    const dir = makeTempDir();
    const s = await start(dir);
    const id = s.getServices()[0]!.id;
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(fs, 'writeFileSync').mockImplementation(() => {
      throw new Error(`EROFS: read-only file system, open '${dir}/overrides.json.tmp'`);
    });
    for (const [method, url, body] of [
      ['put', `/api/services/${id}/override`, { displayName: 'Movies' }],
      ['post', '/api/services/manual', { displayName: 'Router', url: 'https://r.example.com' }],
      ['patch', '/api/settings', { columns: 2 }],
      ['patch', '/api/stacks/media', { visible: false }],
    ] as const) {
      const res = await request(s.app)[method](url).set(auth).send(body);
      expect(res.status, url).toBe(500);
      expect(res.text).not.toContain(dir);
    }
    expect(error).toHaveBeenCalledWith(expect.any(String), expect.stringContaining('EROFS'));
    await request(s.app).get('/api/services').expect(200);
  });

  it('a save that stops halfway leaves the old file complete', async () => {
    const dir = makeTempDir();
    const s = await start(dir);
    s.stacksStore.set({ media: { visible: false } });
    const before = read(dir, 'stacks.json');
    const real = fs.writeFileSync;
    // Half of the content is written, then the process would be gone.
    vi.spyOn(fs, 'writeFileSync').mockImplementation((file, data) => {
      real(file, String(data).slice(0, 5));
      throw new Error('stopped');
    });
    expect(() => s.stacksStore.set({ media: { visible: true } })).toThrow('stopped');
    vi.restoreAllMocks();
    expect(read(dir, 'stacks.json')).toBe(before);
    const again = await start(dir);
    expect(again.getStackConfig('media')).toEqual({ visible: false });
  });
});

describe('a damaged file', () => {
  const FILES = ['overrides.json', 'manual-services.json', 'settings.json', 'stacks.json'];
  let log: ReturnType<typeof vi.spyOn>;

  /** Start on a directory with these files; the log is kept. */
  async function startWith(files: Record<string, string>, dir = makeTempDir()) {
    for (const [name, content] of Object.entries(files)) {
      fs.writeFileSync(path.join(dir, name), content);
    }
    log?.mockRestore();
    log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const s = await start(dir);
    const notices = async () => (await request(s.app).get('/api/notices').set(auth)).body;
    const logged = () => log.mock.calls.map((c: unknown[]) => c.join(' ')).join('\n');
    const hide = () =>
      request(s.app)
        .put(`/api/services/${s.getServices()[0]!.id}/override`)
        .set(auth)
        .send({ hidden: true });
    return { ...s, dir, notices, logged, hide };
  }

  it.each(FILES)('%s: starts, keeps a copy, logs it and tells editors', async (name) => {
    for (const content of [
      '{ "cut": ',
      '',
      'null',
      '"text"',
      name.startsWith('man') ? '{}' : '[]',
    ]) {
      const s = await startWith({ [name]: content });
      expect(await s.names(), content).toEqual(['Jellyfin']);
      await request(s.app).get('/api/settings').expect(200);
      await request(s.app).get('/api/stacks').expect(200);
      expect((await request(s.app).get('/api/health')).body.docker).toBe('connected');
      expect(read(s.dir, `${name}.damaged`)).toBe(content);
      expect(s.logged()).toContain(`${name} is damaged`);
      const hides = name === 'overrides.json' || name === 'stacks.json';
      expect(s.logged().includes('VISIBLE')).toBe(hides);
      expect(await s.notices()).toEqual([
        { kind: 'damaged', file: name, copy: `${name}.damaged`, hiddenMayShow: hides },
      ]);
    }
  });

  it('the other files still count', async () => {
    const s = await startWith({
      'settings.json': '{ cut',
      'stacks.json': JSON.stringify({ media: { visible: false } }),
    });
    expect(await s.names()).toEqual([]);
  });

  it('a save does not lose it, and the warning stays until the copy is removed', async () => {
    const first = await startWith({ 'overrides.json': '{ "a": { "hidden": true }' });
    await first.hide().expect(200);
    expect(await first.names()).toEqual([]);
    expect(read(first.dir, 'overrides.json.damaged')).toBe('{ "a": { "hidden": true }');

    const second = await startWith({}, first.dir);
    expect(second.logged()).toContain('overrides.json was damaged earlier');
    expect(await second.notices()).toHaveLength(1);
    fs.rmSync(path.join(first.dir, 'overrides.json.damaged'));
    expect(await second.notices()).toEqual([]);
    const third = await startWith({}, first.dir);
    expect(third.logged()).toBe('');
  });

  it('keeps a second damaged file apart, and the same one once', async () => {
    const a = await startWith({ 'overrides.json': 'one' });
    await startWith({}, a.dir);
    await startWith({ 'overrides.json': 'two' }, a.dir);
    expect(fs.readdirSync(a.dir).sort()).toEqual([
      'overrides.json',
      'overrides.json.damaged',
      'overrides.json.damaged-2',
    ]);
    expect(read(a.dir, 'overrides.json.damaged-2')).toBe('two');
  });

  it('without a copy a save is refused; it works once the copy can be made', async () => {
    const real = fs.writeFileSync;
    const write = vi.spyOn(fs, 'writeFileSync').mockImplementation((file, ...rest) => {
      if (String(file).includes('.damaged')) throw new Error('ENOSPC');
      real(file, ...(rest as [string]));
    });
    const dir = makeTempDir();
    real(path.join(dir, 'overrides.json'), 'broken');
    const s = await startWith({}, dir);
    expect(s.logged()).toContain('changes to it are refused');
    expect(await s.notices()).toHaveLength(1);
    await s.hide().expect(500);
    expect(read(dir, 'overrides.json')).toBe('broken');
    expect(await s.names()).toEqual(['Jellyfin']);
    write.mockRestore();
    await s.hide().expect(200);
    expect(read(dir, 'overrides.json.damaged')).toBe('broken');
  });

  it('does not write over a file that was repaired while HomeGantry runs', async () => {
    const s = await startWith({ 'overrides.json': 'broken' });
    fs.writeFileSync(path.join(s.dir, 'overrides.json'), '{"x":{"hidden":true}}');
    await s.hide().expect(500);
    expect(read(s.dir, 'overrides.json')).toBe('{"x":{"hidden":true}}');
    expect(s.logged()).toContain('restart HomeGantry');
  });

  it('a file that cannot be read is not replaced', async () => {
    const dir = makeTempDir();
    fs.mkdirSync(path.join(dir, 'overrides.json'));
    const s = await startWith({}, dir);
    expect(s.logged()).toContain('overrides.json is damaged');
    await s.hide().expect(500);
    expect(fs.statSync(path.join(dir, 'overrides.json')).isDirectory()).toBe(true);
  });

  it('one wrong entry does not take the others with it', async () => {
    const s = await startWith({
      'overrides.json': JSON.stringify({
        jellyfin: 'text',
        a: { displayName: 5, icon: 'film', newer: [1] },
        b: { hidden: 'yes', url: 'javascript:alert(1)' },
        c: { hidden: false },
      }),
      'stacks.json': JSON.stringify({
        x: { visible: 'no' },
        y: null,
        z: { visible: true, icon: 1 },
      }),
      'manual-services.json': JSON.stringify([
        { id: 'm1', displayName: 'Router', url: 'https://r.example.com', sortOrder: 'x' },
        null,
        { id: 'm2' },
      ]),
      'settings.json': JSON.stringify({ dashboardTitle: 'Lab', columns: 'four', layout: 'list' }),
    });
    expect(s.overridesStore.get()).toEqual({
      jellyfin: { hidden: true },
      a: { icon: 'film', newer: [1] },
      b: { hidden: true, url: 'javascript:alert(1)' },
      c: { hidden: false },
    });
    expect(s.stacksStore.get()).toEqual({
      x: { visible: false },
      y: { visible: false },
      z: { visible: true },
    });
    expect(s.manualServicesStore.get()).toMatchObject([
      { id: 'm1', displayName: 'Router', url: 'https://r.example.com', sortOrder: 0, icon: '' },
    ]);
    expect(s.settingsStore.get()).toEqual({ dashboardTitle: 'Lab', columns: 4, layout: 'list' });
    expect(await s.notices()).toHaveLength(4);
  });

  it('files of an older version, or none, give no message', async () => {
    const s = await startWith({
      'overrides.json': JSON.stringify({ a: { url: 'javascript:alert(1)' } }),
      'manual-services.json': JSON.stringify([
        {
          id: 'm1',
          displayName: 'Old',
          url: 'ftp://x',
          icon: '',
          category: 'Uncategorized',
          description: '',
          sortOrder: 0,
        },
      ]),
      'settings.json': JSON.stringify({
        dashboardTitle: 'x'.repeat(300),
        columns: 4,
        showStatus: true,
        layout: 'grid',
        showStopped: true,
      }),
      'stacks.json': JSON.stringify({ media: { visible: true } }),
    });
    expect(s.logged()).toBe('');
    expect(await s.notices()).toEqual([]);
    expect(fs.readdirSync(s.dir)).toHaveLength(4);
    expect((await startWith({})).logged()).toBe('');
  });

  it('visitors do not get the notices', async () => {
    const s = await startWith({ 'overrides.json': 'broken' });
    await request(s.app).get('/api/notices').expect(401);
    const readonly = await start(s.dir, [jellyfin()], { HOMEGANTRY_READONLY: 'yes' });
    await request(readonly.app).get('/api/notices').set(auth).expect(403);
  });
});
