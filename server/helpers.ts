/**
 * M7: helper containers fold into the card of the app they belong to (docs/guide/knowledge-base.md,
 * "Helper containers"). A container is folded into an app when, in this order:
 *
 * 1. the user says so: the `partOf` override or the `homegantry.partof` label names the
 *    container or Compose service to attach to (`none` keeps a separate card);
 * 2. the knowledge base says so: its entry (or a `partOf` entry matching its image) has
 *    `partOf: <app id>`, and exactly one container of that app is found (same Compose project
 *    first, then the longest shared name prefix);
 * 3. the generic Compose rule: in a project with exactly one recognised app, containers that are
 *    infrastructure (databases, caches) or have a helper name (`HELPER_NAMES`) attach to it. With
 *    zero or several apps nothing is folded.
 *
 * A container hidden by an override is never folded, and helpers never nest. The helpers of a
 * hidden app are hidden with it (`hiddenOwner`).
 */
import { findPartOfByImage } from './knowledge-base.js';
import type { MatchInput } from './matcher.js';
import type { HelperSummary, KnownService, Service } from './types.js';
import { parseYesNo } from './yes-no.js';

/**
 * Compose service / container names of helpers: the name itself (`db`), or a name ending in
 * `-<name>`, `_<name>` or `.<name>` (`app_db`, `db-dump`). A trailing replica number is ignored.
 */
export const HELPER_NAMES = [
  'db',
  'database',
  'postgres',
  'postgresql',
  'mysql',
  'mariadb',
  'mongo',
  'mongodb',
  'redis',
  'valkey',
  'cache',
  'memcached',
  'broker',
  'dump',
  'backup',
  'cron',
  'worker',
  'migrate',
  'init',
] as const;

export function isHelperName(name: string | undefined): boolean {
  if (!name) return false;
  const n = name.toLowerCase().replace(/[-_.]\d+$/, '');
  return HELPER_NAMES.some(
    (h) => n === h || n.endsWith(`-${h}`) || n.endsWith(`_${h}`) || n.endsWith(`.${h}`),
  );
}

/** One container as the folding sees it. */
export interface FoldItem {
  service: Service;
  input: MatchInput;
  /** The knowledge-base entry that named it (none when a label did). */
  known?: KnownService;
  /** `homegantry.name` / `homepage.name`: the user named it, so it counts as an app. */
  namedByLabel: boolean;
  /** `partOf` override or label (see `explicitPartOf`). */
  explicit?: string;
  /** Hidden by an override: never folded. */
  hiddenByUser: boolean;
  /** Left out by a label: it gets no card, but its helpers go with it. */
  leftOut?: boolean;
  /** When it stands for several containers of one Compose service: the names of all. */
  otherNames?: string[];
}

function kbId(item: FoldItem): string | undefined {
  return item.known?.id;
}

/** The app id the knowledge base attaches this container to. */
function kbPartOf(item: FoldItem): string | undefined {
  const own = item.known?.partOf;
  if (own) return own;
  // An entry of its own that is a real app (aio-apache is Nextcloud) is not a helper.
  if (item.known && !item.known.infrastructure) return undefined;
  const viaImage = findPartOfByImage(item.input.image);
  return viaImage && viaImage !== kbId(item) ? viaImage : undefined;
}

function names(item: FoldItem): string[] {
  return [item.input.compose_service, item.input.name].filter((n): n is string => !!n);
}

/** A recognised app: named by the knowledge base or a label, not infrastructure, no helper name. */
function isApp(item: FoldItem): boolean {
  if (names(item).some(isHelperName)) return false;
  if (item.known) return !item.known.infrastructure && !item.known.partOf;
  return item.namedByLabel;
}

function isHelperLike(item: FoldItem): boolean {
  return Boolean(item.known?.infrastructure) || names(item).some(isHelperName);
}

function segments(name: string): string[] {
  return name.toLowerCase().split(/[-_.]/);
}

function sharedPrefix(a: string, b: string): number {
  const x = segments(a);
  const y = segments(b);
  let n = 0;
  while (n < x.length && n < y.length && x[n] === y[n]) n++;
  return n;
}

/** The one candidate in the helper's project, else the one sharing the longest name prefix. */
function pickApp(helper: FoldItem, candidates: FoldItem[]): FoldItem | undefined {
  const sameProject = candidates.filter(
    (c) => c.input.compose_project === helper.input.compose_project,
  );
  const pool = sameProject.length > 0 ? sameProject : candidates;
  if (pool.length <= 1) return pool[0];
  const scored = pool.map((c) => ({ c, n: sharedPrefix(c.input.name, helper.input.name) }));
  const best = Math.max(...scored.map((s) => s.n));
  const top = scored.filter((s) => s.n === best);
  return best > 0 && top.length === 1 ? top[0]!.c : undefined;
}

const sameProjectAs = (a: FoldItem) => (b: FoldItem) =>
  a.input.compose_project === b.input.compose_project;

/** Without what a label leaves out in another project: a visible app comes first. */
function nearby(items: readonly FoldItem[], helper: FoldItem): FoldItem[] {
  return items.filter((i) => !i.leftOut || sameProjectAs(helper)(i));
}

/** The container a `partOf` value names: a container name, else a Compose service. */
function findTarget(
  items: readonly FoldItem[],
  helper: FoldItem,
  value: string,
): FoldItem | undefined {
  const others = items.filter((i) => i !== helper);
  const byName = others.find((i) => i.input.name === value || i.otherNames?.includes(value));
  if (byName) return byName;
  const byService = others.filter((i) => i.input.compose_service === value);
  const sameProject = byService.filter(sameProjectAs(helper));
  if (sameProject.length === 1) return sameProject[0];
  return byService.length === 1 ? byService[0] : undefined;
}

/** The status shown for a helper. */
export function helperStatus(input: MatchInput): HelperSummary['status'] {
  if (input.state === 'running')
    return input.dockerHealth === 'unhealthy' ? 'unhealthy' : 'running';
  if (input.state === 'restarting') return 'restarting';
  if (input.state === 'exited' && input.exitCode === 0) return 'completed';
  return 'stopped';
}

function summary(item: FoldItem): HelperSummary {
  const { service, input } = item;
  return {
    id: service.id,
    name: service.name,
    icon: service.icon,
    containerName: input.name,
    status: helperStatus(input),
    ...(service.stack ? { stack: service.stack } : {}),
    ...(service.url !== '#' ? { url: service.url } : {}),
    ...(service.exposure
      ? { exposure: service.exposure, exposureSource: service.exposureSource }
      : {}),
  };
}

/** Which container belongs to which, by the rules above; not yet flattened. */
function findLinks(items: readonly FoldItem[]): Map<FoldItem, FoldItem> {
  const appOf = new Map<FoldItem, FoldItem>();
  const decided = new Set<FoldItem>();
  const eligible = (i: FoldItem) => !i.hiddenByUser && i.explicit !== 'none';

  // 1. The user: override or label.
  for (const item of items) {
    if (!item.explicit) continue;
    decided.add(item);
    if (item.explicit === 'none' || item.hiddenByUser) continue;
    const target =
      findTarget(nearby(items, item), item, item.explicit) ??
      findTarget(items, item, item.explicit);
    if (target && !target.hiddenByUser) appOf.set(item, target);
  }

  // 2. The knowledge base: partOf.
  for (const item of items) {
    if (decided.has(item) || !eligible(item)) continue;
    const app = kbPartOf(item);
    if (!app) continue;
    decided.add(item);
    const candidates = items.filter(
      (c) => c !== item && kbId(c) === app && isApp(c) && !c.hiddenByUser,
    );
    const target = pickApp(item, candidates);
    if (target) appOf.set(item, target);
  }

  // 3. Compose projects with exactly one recognised app.
  const projects = new Map<string, FoldItem[]>();
  for (const item of items) {
    const project = item.input.compose_project;
    if (!project) continue;
    projects.set(project, [...(projects.get(project) ?? []), item]);
  }
  for (const members of projects.values()) {
    // A container kept separate (`none`) can still be the app; one folded elsewhere cannot.
    const apps = members.filter((m) => !appOf.has(m) && isApp(m));
    if (apps.length !== 1 || apps[0]!.hiddenByUser) continue;
    for (const m of members) {
      if (m === apps[0] || decided.has(m) || !eligible(m) || !isHelperLike(m)) continue;
      appOf.set(m, apps[0]!);
    }
  }
  return appOf;
}

/** The same for all containers of a Compose service: copies, and old and new while recreating. */
function serviceKey({ input }: FoldItem): string {
  const { compose_project: project, compose_service: service } = input;
  return project && service ? JSON.stringify([project, service]) : input.id;
}

/** Started with `docker compose run`, next to the service itself. */
const ranOnce = ({ input }: FoldItem) =>
  parseYesNo(input.labels['com.docker.compose.oneoff'] ?? '') === true;

/** While Compose recreates a container, one of the two has its short id in front of the name. */
const plainName = (name: string) => name.replace(/^[0-9a-f]{12}_/, '');

/**
 * For every container that belongs to a hidden one, directly or through others: that hidden one.
 * The links are those that apply when nothing is hidden, so hiding an app does not change what
 * belongs to it. They are looked for twice: per container, and with all containers of a Compose
 * service as one, because a second copy of an app would hide which app is meant.
 */
function hiddenOwners(items: readonly FoldItem[]): Map<FoldItem, FoldItem> {
  const isHidden = (i: FoldItem) => i.hiddenByUser || i.leftOut === true;
  const owners = new Map<FoldItem, FoldItem>();
  if (!items.some(isHidden)) return owners;

  const services = new Map<string, FoldItem[]>();
  for (const item of items) {
    const key = serviceKey(item);
    services.set(key, [...(services.get(key) ?? []), item]);
  }
  /** Per service the hidden container its helpers go to, when all its containers are hidden. */
  const ownerOf = new Map<FoldItem, FoldItem>();
  const merged = new Map<FoldItem, FoldItem[]>();
  for (const all of services.values()) {
    // What ran once does not count, unless there is nothing else.
    const regular = all.filter((i) => !ranOnce(i));
    const counted = regular.length > 0 ? regular : all;
    const shown = (i: FoldItem) => ({ ...asShown(i), otherNames: all.map((x) => x.input.name) });
    const entry = {
      ...counted.map(shown).reduce((a, b) => (b.input.name.length < a.input.name.length ? b : a)),
      leftOut: counted.every((i) => i.leftOut),
    };
    merged.set(entry, all);
    if (!counted.every(isHidden)) continue;
    const owner = counted.find((i) => i.hiddenByUser && !i.leftOut) ?? counted[0]!;
    for (const item of [entry, ...all]) ownerOf.set(item, owner);
  }

  const single = new Map(items.map((i) => [asShown(i), i]));
  const singleLinks = findLinks([...single.keys()]);
  for (const [entry, item] of single) {
    const owner = follow(entry, singleLinks, (at, from) => {
      const target = single.get(at)!;
      // Hidden on its own, next to one that is not: only when it is named.
      return (
        ownerOf.get(target) ?? (isHidden(target) && isNamed(from, target) ? target : undefined)
      );
    });
    if (owner) owners.set(item, owner);
  }

  const entries = [...merged.keys()];
  const links = findLinks(entries);
  for (const [entry, all] of merged) {
    // Copies can have settings of their own.
    for (const explicit of new Set(all.map((i) => i.explicit))) {
      const own = explicit === entry.explicit ? entry : { ...entry, explicit };
      const ownLinks =
        own === entry ? links : findLinks(entries.map((e) => (e === entry ? own : e)));
      const owner = follow(own, ownLinks, (at) => ownerOf.get(at));
      if (!owner) continue;
      for (const item of all) {
        if (item.explicit === explicit && !owners.has(item)) owners.set(item, owner);
      }
    }
  }
  return owners;
}

/** A copy as it is when nobody hides it. */
function asShown(item: FoldItem): FoldItem {
  const { input } = item;
  return {
    ...item,
    hiddenByUser: false,
    input: { ...input, name: plainName(input.name) },
    otherNames: [input.name],
  };
}

const isNamed = (helper: FoldItem, target: FoldItem) => helper.explicit === target.input.name;

/** Follow the links from `start` until one leads to a hidden container. */
function follow(
  start: FoldItem,
  links: ReadonlyMap<FoldItem, FoldItem>,
  hiddenAt: (at: FoldItem, from: FoldItem) => FoldItem | undefined,
): FoldItem | undefined {
  const seen = new Set<FoldItem>();
  for (let from = start; !seen.has(from);) {
    seen.add(from);
    const at = links.get(from);
    if (!at || seen.has(at)) return undefined;
    const owner = hiddenAt(at, from);
    if (owner) return owner;
    from = at;
  }
  return undefined;
}

/**
 * Decide which containers are helpers of which app. Returns the cards (apps carry `helpers`), for
 * every folded container the id of the card it was folded into, and the names of the helpers that
 * are gone with an app a label leaves out.
 */
export function foldHelpers(all: readonly FoldItem[]): {
  cards: Service[];
  folded: Map<string, string>;
  gone: string[];
} {
  // The helpers of a hidden app go with it: on its card, or off the dashboard when a label leaves
  // the app out. First as the editor saw it, then with the containers that a label leaves out.
  const items = all.filter((i) => !i.leftOut);
  const owners = new Map([...hiddenOwners(all), ...hiddenOwners(items)]);
  for (const item of owners.keys()) if (item.hiddenByUser || item.leftOut) owners.delete(item);

  // The others are folded as if those were not there.
  const appOf = findLinks(items.filter((i) => !owners.has(i)));

  // Helpers never nest: attaching to a helper means attaching to its app (one level), and a
  // container that has helpers itself is not folded.
  for (const [helper, app] of [...appOf]) {
    const parent = appOf.get(app);
    if (parent && parent !== helper) appOf.set(helper, parent);
    else if (parent) appOf.delete(helper);
  }
  for (const [helper, app] of [...appOf]) {
    if (appOf.has(app)) appOf.delete(helper);
  }

  const gone = new Set<FoldItem>();
  for (const [item, owner] of owners) {
    if (owner.leftOut) gone.add(item);
    else appOf.set(item, owner);
  }

  const helpersOf = new Map<FoldItem, FoldItem[]>();
  for (const [helper, app] of appOf) helpersOf.set(app, [...(helpersOf.get(app) ?? []), helper]);

  const cards: Service[] = [];
  const folded = new Map<string, string>();
  for (const item of items) {
    if (gone.has(item)) continue;
    const app = appOf.get(item);
    if (app) {
      folded.set(item.service.id, app.service.id);
      continue;
    }
    const helpers = helpersOf.get(item);
    if (!helpers) {
      cards.push(item.service);
      continue;
    }
    const list = helpers
      .map(summary)
      .sort(
        (a, b) => a.name.localeCompare(b.name) || a.containerName.localeCompare(b.containerName),
      );
    cards.push({ ...item.service, helpers: list });
  }
  return { cards, folded, gone: [...gone].map((i) => i.input.name).sort() };
}
