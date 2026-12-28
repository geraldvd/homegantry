import fs from 'node:fs';
import path from 'node:path';
import { config } from './config.js';
import { demoManualServices } from './demo/manual.js';
import {
  checkManualServices,
  checkOverrides,
  checkSettings,
  checkStacks,
  type Check,
} from './stored-shape.js';
import type { ServiceOverride, ManualService, DashboardSettings, StackConfig } from './types.js';

/** Something editors should know about a saved file (`GET /api/notices`). */
export interface Notice {
  kind: 'damaged' | 'unmatched-hidden';
  file: string;
  /** The file with the earlier content; the notice stays until the owner removes it. */
  copy?: string;
  /** Services that were hidden may be visible now. */
  hiddenMayShow: boolean;
}

/** 1 for `<first>`, n for `<first>-n`, otherwise 0. */
function copyNumber(name: string, first: string): number {
  if (name === first) return 1;
  const rest = name.startsWith(`${first}-`) ? name.slice(first.length + 1) : '';
  return /^[1-9]\d*$/.test(rest) ? Number(rest) : 0;
}

/** The copies `<file>.<label>`, `<file>.<label>-2`, ... of a file, oldest first. */
function copiesOf(filePath: string, label: string): string[] {
  const dir = path.dirname(filePath);
  const first = `${path.basename(filePath)}.${label}`;
  let names: string[] = [];
  try {
    names = fs.readdirSync(dir);
  } catch {
    // No data directory yet, or one that cannot be listed.
  }
  return names
    .filter((name) => copyNumber(name, first) > 0)
    .sort((a, b) => copyNumber(a, first) - copyNumber(b, first))
    .map((name) => path.join(dir, name));
}

/** Keep `content` next to the file under a new name; the same content is kept once. */
function keepCopy(filePath: string, label: string, content: Buffer): void {
  const copies = copiesOf(filePath, label);
  if (copies.some((copy) => fs.readFileSync(copy).equals(content))) return;
  const first = `${filePath}.${label}`;
  // After the last one, so the highest number is the newest.
  let n = copies.length > 0 ? copyNumber(copies.at(-1)!, first) + 1 : 1;
  const name = () => (n > 1 ? `${first}-${n}` : first);
  while (fs.existsSync(name())) n++;
  const tmp = `${name()}.tmp`;
  fs.writeFileSync(tmp, content);
  fs.renameSync(tmp, name());
}

interface StoreOptions<T> {
  defaultValue: T;
  check: Check<T>;
  /** Losing this file can make hidden services visible. */
  hides?: boolean;
}

/**
 * A JSON file in the data directory, cached in memory. In demo mode it is memory only: nothing is
 * read from or written to disk, so a demo always starts from the example lab.
 */
class JsonStore<T> {
  private cache: T;
  private readonly filePath: string;
  private readonly persist = !config.demo;
  /** The damaged content found at start (`null`: not even readable), until the first save. */
  private damaged: { content: Buffer | null } | undefined;

  constructor(
    private readonly filename: string,
    private readonly options: StoreOptions<T>,
  ) {
    this.filePath = path.resolve(config.dataDir, filename);
    this.cache = options.defaultValue;
    if (this.persist) this.load();
  }

  private load(): void {
    const { defaultValue, check } = this.options;
    let content: Buffer | null = null;
    try {
      content = fs.readFileSync(this.filePath);
      const checked = check(JSON.parse(content.toString('utf-8')), defaultValue);
      this.cache = checked.value;
      if (checked.ok) return this.logOldDamage();
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') return this.logOldDamage();
    }
    this.damaged = { content };
    let kept = 'its content is kept in a copy next to it';
    try {
      this.keepDamaged();
    } catch {
      kept = 'it could not be copied, so changes to it are refused';
    }
    console.error(
      `[storage] ${this.filename} is damaged; ${kept}. What could not be read is not used.${this.hiddenHint()}`,
    );
  }

  private hiddenHint(): string {
    return this.options.hides ? ' Services that were hidden may be VISIBLE now.' : '';
  }

  /** The copy of an earlier damaged file is still there: the owner has not dealt with it. */
  private logOldDamage(): void {
    if (copiesOf(this.filePath, 'damaged').length === 0) return;
    console.error(
      `[storage] ${this.filename} was damaged earlier and a copy is still there. Remove the copy when you are done with it.${this.hiddenHint()}`,
    );
  }

  private keepDamaged(): void {
    if (!this.damaged?.content) throw new Error(`${this.filename} cannot be read`);
    keepCopy(this.filePath, 'damaged', this.damaged.content);
  }

  /** Never write over a damaged file without a copy, or over one that was repaired meanwhile. */
  private beforeWrite(): void {
    if (!this.damaged) return;
    let now: Buffer | null = null;
    try {
      now = fs.readFileSync(this.filePath);
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') return;
    }
    const { content } = this.damaged;
    if (now && !(content && now.equals(content))) {
      throw new Error(`${this.filename} changed since the start; restart HomeGantry to use it`);
    }
    this.keepDamaged();
  }

  get(): T {
    return this.cache;
  }

  /** The file is written first: when that fails, the value in use does not change. */
  set(value: T): void {
    if (this.persist) {
      this.beforeWrite();
      const dir = path.dirname(this.filePath);
      fs.mkdirSync(dir, { recursive: true });
      const tmp = this.filePath + '.tmp';
      fs.writeFileSync(tmp, JSON.stringify(value, null, 2));
      fs.renameSync(tmp, this.filePath);
      this.damaged = undefined;
    }
    this.cache = value;
  }

  /** Use a value that is not written yet. */
  setInMemory(value: T): void {
    this.cache = value;
  }

  /** Keep a copy of the file as it is on disk (or `content`) next to it. */
  keepCopy(label: string, content?: string): void {
    if (!this.persist) return;
    if (content !== undefined) return keepCopy(this.filePath, label, Buffer.from(content));
    if (fs.existsSync(this.filePath)) {
      keepCopy(this.filePath, label, fs.readFileSync(this.filePath));
    }
  }

  /** The names of the copies with this label. */
  copies(label: string): string[] {
    return this.persist ? copiesOf(this.filePath, label).map((p) => path.basename(p)) : [];
  }

  notice(): Notice | undefined {
    if (!this.persist) return undefined;
    const copy = copiesOf(this.filePath, 'damaged').at(-1);
    if (!copy && !this.damaged) return undefined;
    return {
      kind: 'damaged',
      file: this.filename,
      ...(copy ? { copy: path.basename(copy) } : {}),
      hiddenMayShow: this.options.hides === true,
    };
  }
}

export const overridesStore = new JsonStore<Record<string, ServiceOverride>>('overrides.json', {
  defaultValue: {},
  check: checkOverrides,
  hides: true,
});

export const manualServicesStore = new JsonStore<ManualService[]>('manual-services.json', {
  defaultValue: config.demo ? structuredClone([...demoManualServices]) : [],
  check: checkManualServices,
});

export const settingsStore = new JsonStore<DashboardSettings>('settings.json', {
  defaultValue: {
    dashboardTitle: config.title,
    columns: 4,
    showStatus: true,
    layout: 'grid',
    showStopped: config.showStopped,
    groupBy: 'category',
    showHelpersSeparately: false,
  },
  check: checkSettings,
});

export const stacksStore = new JsonStore<Record<string, StackConfig>>('stacks.json', {
  defaultValue: {},
  check: checkStacks,
  hides: true,
});

/** What editors should know about the saved files. */
export function storageNotices(): Notice[] {
  return [overridesStore, manualServicesStore, settingsStore, stacksStore]
    .map((store) => store.notice())
    .filter((n) => n !== undefined);
}

export function getStackConfig(name: string): StackConfig {
  const stacks = stacksStore.get();
  return stacks[name] ?? { visible: true };
}
