/**
 * Which edit belongs to which container. A container gets a new id whenever it is recreated, so
 * edits are stored under a key that stays: `compose:<project>/<service>` (plus `/<number>` for the
 * other containers of a scaled service, `/run` for `docker compose run`) or `container:<name>`.
 *
 * Entries under a container id (saved by 0.5 and older) move to that key after a scan. Entries under
 * a plain container name (written by hand) stay and fill in what the dashboard did not set. Traefik
 * services keep their own id as key. When in doubt about hiding, a container stays hidden.
 */
import { overridesStore, type Notice } from './storage.js';
import { standaloneRoutes } from './traefik.js';
import type { ServiceOverride } from './types.js';

/** The container fields that say which service it is. */
export interface ContainerIdentity {
  id: string;
  name: string;
  labels: Readonly<Record<string, string>>;
}

interface Ref {
  id: string;
  name: string;
  /** `compose:<project>/<service>` or `container:<name>`. */
  base: string;
  compose: boolean;
  /** Compose's container number; 1 when there is none. */
  number: number;
  /** Started with `docker compose run`. */
  oneOff: boolean;
}

type Overrides = Record<string, ServiceOverride>;

const CONTAINER_ID = /^[0-9a-f]{64}$/;
const COPY_LABEL = 'before-names';
const UNMATCHED_LABEL = 'unmatched-hidden';

function toRef({ id, name, labels }: ContainerIdentity): Ref {
  const project = labels['com.docker.compose.project'];
  const service = labels['com.docker.compose.service'];
  const compose = Boolean(project && service);
  const number = Number(labels['com.docker.compose.container-number']);
  return {
    id,
    name,
    compose,
    base: compose
      ? `compose:${encodeURIComponent(project!)}/${encodeURIComponent(service!)}`
      : `container:${encodeURIComponent(name)}`,
    number: compose && Number.isSafeInteger(number) && number > 0 ? number : 1,
    oneOff: compose && labels['com.docker.compose.oneoff']?.toLowerCase() === 'true',
  };
}

/** The containers of the last scan, and every one seen since the start (a page can be outdated). */
let present = new Map<string, Ref>();
const seen = new Map<string, Ref & { alone: boolean }>();

function own(overrides: Overrides, key: string): ServiceOverride | undefined {
  return Object.hasOwn(overrides, key) ? overrides[key] : undefined;
}

function keyOf(ref: Ref): string {
  if (ref.oneOff) return `${ref.base}/run`;
  return ref.number > 1 ? `${ref.base}/${ref.number}` : ref.base;
}

/** The only container of its service, whatever its number (some update tools count up). */
function isAlone(ref: Ref): boolean {
  if (ref.oneOff) return false;
  return ![...present.values()].some(
    (other) => other.base === ref.base && !other.oneOff && other.number !== ref.number,
  );
}

/** Where the edits of a container are stored. */
function targetOf(ref: Ref): string {
  return isAlone(ref) ? ref.base : keyOf(ref);
}

/** Later ones win, except that hidden wins from shown. */
function merge(...entries: Array<ServiceOverride | undefined>): ServiceOverride {
  const merged: ServiceOverride = Object.assign({}, ...entries);
  if (entries.some((e) => e?.hidden === true)) merged.hidden = true;
  return merged;
}

/** What the dashboard saved for this container; without what it takes over from others. */
function savedFor(overrides: Overrides, ref: Ref): ServiceOverride {
  return merge(
    isAlone(ref) ? own(overrides, ref.base) : undefined,
    own(overrides, keyOf(ref)),
    own(overrides, ref.id),
  );
}

/** Hidden because of another entry: a lower number of the service, or its name outside Compose. */
function hiddenByAnother(overrides: Overrides, ref: Ref): boolean {
  if (!ref.compose) return false;
  if (own(overrides, `container:${encodeURIComponent(ref.name)}`)?.hidden) return true;
  if (own(overrides, ref.base)?.hidden) return true;
  const prefix = `${ref.base}/`;
  return Object.keys(overrides).some((key) => {
    if (!key.startsWith(prefix) || !overrides[key]!.hidden) return false;
    const number = Number(key.slice(prefix.length));
    return ref.oneOff || number < ref.number;
  });
}

function resolve(overrides: Overrides, ref: Ref): ServiceOverride | undefined {
  const saved = savedFor(overrides, ref);
  const result = { ...own(overrides, ref.name), ...saved };
  if (saved.hidden === undefined && hiddenByAnother(overrides, ref)) result.hidden = true;
  delete result.containerId;
  delete result.reported;
  return Object.keys(result).length > 0 ? result : undefined;
}

/** The edit that applies to a container. */
export function resolveOverride(id: string, name: string): ServiceOverride | undefined {
  const overrides = overridesStore.get();
  const ref = present.get(id);
  return ref ? resolve(overrides, ref) : (own(overrides, id) ?? own(overrides, name));
}

/** The edit of a Traefik service: by id only, a container name could be an unrelated one. */
export function resolveRouteOverride(id: string): ServiceOverride | undefined {
  return own(overridesStore.get(), id);
}

// ---- saving ----

function findRef(id: string): Ref | undefined {
  const refs = [...present.values()];
  const now = present.get(id);
  if (now) return now;
  // A page from before a recreate: the container that took its place under the same name, if any.
  // Another number only counts when both are the only container of the service.
  const before = seen.get(id);
  if (before) {
    const same = refs.filter((ref) => ref.base === before.base && ref.oneOff === before.oneOff);
    return (
      same.find((ref) => keyOf(ref) === keyOf(before)) ??
      (before.alone && same.length === 1 ? same[0] : undefined)
    );
  }
  if (standaloneRoutes().some((route) => route.id === id)) return undefined;
  return refs.find((ref) => ref.name === id);
}

/** False for the id of a container that is gone and not replaced: an edit would never apply. */
export function canSaveOverride(id: string): boolean {
  return !CONTAINER_ID.test(id) || findRef(id) !== undefined;
}

/**
 * Save what `change` makes of the current edit of a service (`undefined` removes it). Containers
 * that were hidden only because this one was, get that in their own entry and stay hidden.
 */
export function saveOverride(
  id: string,
  change: (current: ServiceOverride) => ServiceOverride | undefined,
): void {
  const before = overridesStore.get();
  const next = { ...before };
  const put = (key: string, entry: ServiceOverride | undefined) => {
    const fields = Object.keys(entry ?? {}).filter((field) => field !== 'containerId');
    if (entry && fields.length > 0) next[key] = entry;
    else delete next[key];
  };

  const ref = findRef(id);
  if (!ref) {
    put(id, change({ ...own(before, id) }));
    saveMoved(next);
    return;
  }

  const target = targetOf(ref);
  const entry = change(savedFor(before, ref));
  delete next[ref.id];
  delete next[keyOf(ref)];
  put(target, entry && !ref.compose ? { ...entry, containerId: ref.id } : entry);

  for (const other of present.values()) {
    if (other.base !== ref.base) continue;
    if (keyOf(other) === keyOf(ref)) {
      // It shares this entry, so an old entry of its own must not hide both again.
      const byId = own(next, other.id);
      if (byId?.hidden && !entry?.hidden) {
        const { hidden: _, ...fields } = byId;
        next[other.id] = fields;
      }
      continue;
    }
    if (savedFor(before, other).hidden !== undefined || !hiddenByAnother(before, other)) continue;
    if (!hiddenByAnother(next, other)) {
      next[keyOf(other)] = { ...own(next, keyOf(other)), hidden: true };
    }
  }
  saveMoved(next);
}

// ---- after a scan ----

let firstScan = true;
/** Entries changed after a scan that are not on disk yet; `old`: the file still has old ids. */
let unsaved: { old: boolean } | undefined;
let saveFailed = false;
/** The list of unmatched hidden entries could not be written. */
let unmatched = false;

/** Write the edits; a file with entries under old ids is copied first. */
function saveMoved(overrides: Overrides): void {
  if (unsaved?.old) overridesStore.keepCopy(COPY_LABEL);
  overridesStore.set(overrides);
  unsaved = undefined;
  saveFailed = false;
}

/**
 * Take in all containers Docker lists, before any filter, and move entries under an old id or name
 * to the key of the service. The old file is copied first. When that fails the move holds in
 * memory and the next scan tries again.
 */
export function syncOverrides(containers: readonly ContainerIdentity[]): void {
  // A container that is listed without a name keeps the name it had.
  present = new Map(
    containers.map((c) => [c.id, toRef({ ...c, name: c.name || (seen.get(c.id)?.name ?? '') })]),
  );
  for (const [id, ref] of present) seen.set(id, { ...ref, alone: isAlone(ref) });

  if (firstScan && present.size > 0) {
    firstScan = false;
    reportUnmatched();
  }
  const before = overridesStore.get();

  const next = moveEntries(before);
  if (next) {
    overridesStore.setInMemory(next.overrides);
    unsaved = { old: next.old || unsaved?.old === true };
  }
  if (!unsaved) return;
  try {
    saveMoved(overridesStore.get());
  } catch (err) {
    if (!saveFailed) {
      console.error(
        `[storage] edits could not be saved under the names of their services; trying again at each scan: ${(err as Error).message}`,
      );
    }
    saveFailed = true;
  }
}

/** The entries with everything moved, or `undefined` when there is nothing to do. */
function moveEntries(before: Overrides): { overrides: Overrides; old: boolean } | undefined {
  const next = { ...before };
  let changed = false;
  let old = false;
  const byKey = new Map<string, number>();
  for (const ref of present.values()) {
    byKey.set(targetOf(ref), (byKey.get(targetOf(ref)) ?? 0) + 1);
  }

  for (const ref of present.values()) {
    const key = targetOf(ref);
    const byId = own(next, ref.id);
    const taken = own(next, key);
    if (byId && taken && byKey.get(key)! > 1) {
      // Two containers with one key (old and new during a recreate): the entry under the id stays,
      // but what it hides is hidden for both.
      if (byId.hidden && !taken.hidden) {
        next[key] = { ...taken, hidden: true };
        changed = old = true;
      }
    } else if (byId) {
      const { reported: _, ...fields } = byId;
      next[key] = merge(taken, fields);
      delete next[ref.id];
      changed = old = true;
    }
    if (!ref.compose && followName(before, next, ref, key)) changed = true;
  }
  return changed ? { overrides: next, old } : undefined;
}

/**
 * Outside Compose an entry also keeps the last container id, to find it again after a rename. The
 * entry is copied to the new name; the old one stays without the id, because update tools rename a
 * container and then create a new one under the old name.
 */
function followName(before: Overrides, overrides: Overrides, ref: Ref, key: string): boolean {
  if (!ref.name) return false;
  let changed = false;
  // The entry at the new name can still belong to a container that has another name now. Only what
  // it hides counts here: two containers that swap names keep their own edits.
  const there = own(before, key)?.containerId;
  const othersEntry = there !== undefined && there !== ref.id && present.has(there);
  // Look in the entries from before this scan: several containers can change names at once.
  for (const [other, entry] of Object.entries(before)) {
    if (other === key || !other.startsWith('container:') || entry.containerId !== ref.id) continue;
    const { containerId: _, ...rest } = entry;
    const taken = own(overrides, key);
    overrides[key] = merge(othersEntry ? (taken?.hidden ? { hidden: true } : {}) : taken, rest);
    if (own(overrides, other)?.containerId === ref.id) overrides[other] = rest;
    changed = true;
  }
  const entry = own(overrides, key);
  if (entry && entry.containerId !== ref.id) {
    overrides[key] = { ...entry, containerId: ref.id };
    changed = true;
  }
  return changed;
}

/**
 * Hidden entries under the id of a container that no longer exists can never apply again: 0.5 saved
 * them, and the container was replaced before this start. They are listed in a file of their own and
 * marked, so the owner hears about each of them once. They stay in the edits file and still count if
 * the container was only missing from the first list.
 */
function reportUnmatched(): void {
  const before = overridesStore.get();
  const lost = Object.entries(before).filter(
    ([key, entry]) =>
      CONTAINER_ID.test(key) && !present.has(key) && entry.hidden === true && !entry.reported,
  );
  if (lost.length > 0) {
    try {
      overridesStore.keepCopy(COPY_LABEL);
      overridesStore.keepCopy(UNMATCHED_LABEL, JSON.stringify(Object.fromEntries(lost), null, 2));
      const marked = lost.map(([key, entry]) => [key, { ...entry, reported: true }]);
      overridesStore.set({ ...before, ...Object.fromEntries(marked) });
    } catch {
      // They are not marked, so the next start tries again.
      unmatched = true;
    }
  }
  if (!unmatched && overridesStore.copies(UNMATCHED_LABEL).length === 0) return;
  console.error(
    '[storage] some services were hidden under the id of a container that no longer exists. They may ' +
      'be VISIBLE now, or be left over from earlier updates. Check the dashboard; then remove ' +
      `overrides.json.${UNMATCHED_LABEL} from the data directory.`,
  );
}

/** The notices about those entries, until the owner removes the files that list them. */
export function overrideNotices(): Notice[] {
  const notice = { kind: 'unmatched-hidden', file: 'overrides.json', hiddenMayShow: true } as const;
  const copies = overridesStore.copies(UNMATCHED_LABEL);
  if (copies.length === 0) return unmatched ? [notice] : [];
  return copies.map((copy) => ({ ...notice, copy }));
}
