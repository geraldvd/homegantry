import Dockerode from 'dockerode';
import { EventEmitter } from 'node:events';
import { config } from './config.js';
import { demoDockerClient } from './demo/docker.js';
import { foldHelpers, type FoldItem } from './helpers.js';
import { repositoryName } from './image-ref.js';
import {
  explicitPartOf,
  findKnownService,
  isLocalhostFallback,
  knownServiceFor,
  matchContainer,
  matchRoute,
  namedByLabel,
  type MatchInput,
} from './matcher.js';
import { resolveOverride, syncOverrides } from './overrides.js';
import { stripSecretLabels } from './sanitize.js';
import { settingsStore } from './storage.js';
import {
  isTraefikEnabled,
  refreshTraefik,
  routeForContainer,
  standaloneRoutes,
  traefikAvailable,
} from './traefik.js';
import type { KbCoverage, Service } from './types.js';
import { visitorCard } from './visibility.js';
import { parseYesNo } from './yes-no.js';

/** The subset of the Dockerode API that HomeGantry uses (read-only). */
export type DockerClient = Pick<Dockerode, 'listContainers' | 'getEvents'>;

/**
 * `DOCKER_HOST` (e.g. `tcp://socket-proxy:2375` for a read-only socket proxy) wins over
 * `HOMEGANTRY_DOCKER_SOCKET`; Dockerode reads it itself when given no options.
 */
export function createDockerClient(): Dockerode {
  if (process.env.DOCKER_HOST) return new Dockerode();
  return new Dockerode({ socketPath: config.dockerSocket });
}

// Demo mode never creates a Dockerode client, so no socket or TCP connection is ever opened.
let docker: DockerClient = config.demo ? demoDockerClient() : createDockerClient();

/** Replace the Docker client (used by tests and the dev fixture; no real socket needed). */
export function setDockerClient(client: DockerClient): void {
  docker = client;
}

let services = new Map<string, Service>();
let connected = false;
let eventStream: NodeJS.ReadableStream | null = null;
let pollTimer: ReturnType<typeof setInterval> | null = null;

export const dockerEvents = new EventEmitter();

// Match input cache for rematch support
const matchInputCache = new Map<string, MatchInput>();

// ---- helpers ----

function containerName(info: Dockerode.ContainerInfo): string {
  // A legacy link adds an alias like `/web/db` next to the own name `/db`.
  const names = (info.Names ?? []).map((name) => name.replace(/^\//, ''));
  return names.find((name) => !name.includes('/')) ?? names[0] ?? '';
}

function containerToMatchInput(info: Dockerode.ContainerInfo): MatchInput {
  const name = containerName(info);
  // Secret-looking labels never enter HomeGantry's state (they are not needed for matching).
  const labels = stripSecretLabels(info.Labels ?? {});
  const ports = (info.Ports ?? [])
    .filter((p) => p.PublicPort && p.PrivatePort)
    .map((p) => ({
      private: p.PrivatePort!,
      public: p.PublicPort!,
      // #49: a UDP port never gets a link or an HTTP check.
      ...(p.Type === 'udp' ? { protocol: 'udp' as const } : {}),
    }));

  return {
    id: info.Id,
    name,
    image: info.Image ?? '',
    state: info.State ?? 'unknown',
    labels,
    // Keys only: a router called "keycloak" must still match, though its labels look secret.
    traefikLabelKeys: Object.keys(info.Labels ?? {}).filter((key) =>
      /^traefik\.http\.(routers|services)\./i.test(key),
    ),
    compose_project: labels['com.docker.compose.project'],
    compose_service: labels['com.docker.compose.service'],
    ports,
    ...dockerStatus(info.Status ?? ''),
  };
}

/** Docker health and exit code from the status text (`Up 2 hours (unhealthy)`, `Exited (0) …`). */
function dockerStatus(status: string): Pick<MatchInput, 'dockerHealth' | 'exitCode'> {
  const health = /\((healthy|unhealthy|health: starting)\)/.exec(status)?.[1];
  const exit = /^Exited \((\d+)\)/.exec(status)?.[1];
  return {
    ...(health
      ? { dockerHealth: health === 'health: starting' ? 'starting' : (health as 'healthy') }
      : {}),
    ...(exit !== undefined ? { exitCode: Number(exit) } : {}),
  };
}

/** A label that hides its container counts unless it says no: when in doubt, stay hidden. */
function hidesContainer(value: string | undefined): boolean {
  return value !== undefined && parseYesNo(value) !== false;
}

// ---- scanning ----

/**
 * Refresh Traefik data for this scan. While the API is down the scan does not wait for it (Docker
 * stays responsive); when it comes back, one more scan picks up the new routes.
 */
async function syncTraefik(): Promise<void> {
  if (!isTraefikEnabled()) return;
  const pending = refreshTraefik();
  if (traefikAvailable() === false) {
    void pending.then((changed) => {
      if (changed) void fullScan();
    });
    return;
  }
  await pending;
}

export async function fullScan(): Promise<void> {
  try {
    await syncTraefik();
    // All containers, also stopped ones: a stopped helper still shows on its app card (M7).
    // Stopped containers that are not folded are left out below unless they are shown.
    const containers = await docker.listContainers({ all: true });
    // Before any filter: also a container that is left out keeps its edits.
    syncOverrides(
      containers.map((c) => ({
        id: c.Id,
        name: containerName(c),
        labels: c.Labels ?? {},
      })),
    );
    const inputs: MatchInput[] = [];
    const hidden: MatchInput[] = [];

    for (const info of containers) {
      const input = containerToMatchInput(info);
      const labels = info.Labels ?? {};
      // Optionally exclude self (the homegantry container)
      if (config.excludeSelf && info.Image?.includes('homegantry')) continue;
      // Compose-only filter: skip containers without compose project label
      if (config.composeOnly && !input.compose_project) continue;
      const byLabel =
        hidesContainer(labels['homegantry.hidden']) ||
        (config.excludeSelf && hidesContainer(labels['homegantry.exclude']));
      (byLabel ? hidden : inputs).push(input);
    }

    scanned = inputs;
    leftOut = hidden;
    matchInputCache.clear();
    for (const input of inputs) matchInputCache.set(input.id, input);
    connected = true;
    rebuild();
  } catch (err) {
    connected = false;
    console.error('[docker] scan failed:', (err as Error).message);
  }
}

/** Containers of the last scan, in Docker's order (after the self and Compose-only filters). */
let scanned: MatchInput[] = [];
/** Containers that a label leaves out: only used to leave out their helpers too. */
let leftOut: MatchInput[] = [];
/** Folded helper container id → id of the app card it is shown on. */
let folded = new Map<string, string>();
/** The last names that were logged as left out together with their app. */
let loggedGone = '';

function foldItem(input: MatchInput): FoldItem {
  const override = resolveOverride(input.id, input.name);
  return {
    service: matchContainer(input, routeForContainer(input)),
    input,
    known: knownServiceFor(input),
    namedByLabel: namedByLabel(input.labels),
    explicit: explicitPartOf(input),
    hiddenByUser: override?.hidden === true,
  };
}

/**
 * Match every scanned container, fold helpers into their app cards (unless the setting shows
 * them separately) and announce what changed. Also run after an override or setting changes.
 */
function rebuild(): void {
  const items = scanned.map(foldItem);
  const separate = settingsStore.get().showHelpersSeparately === true;
  const result = separate
    ? { cards: items.map((i) => i.service), folded: new Map<string, string>(), gone: [] }
    : foldHelpers([...items, ...leftOut.map((i) => ({ ...foldItem(i), leftOut: true }))]);

  const gone = result.gone.join(', ');
  if (gone && gone !== loggedGone) {
    console.log(`[docker] not on the dashboard, a label hides the app they belong to: ${gone}`);
  }
  loggedGone = gone;

  const hiddenByUser = new Set(items.filter((i) => i.hiddenByUser).map((i) => i.service.id));
  const prev = services;
  const next = new Map<string, Service>();
  for (const card of result.cards) {
    // A stopped container is only listed when stopped containers are shown (as before M7).
    // Editors keep a hidden one while a helper of it runs, or they could not find that helper.
    const needed =
      hiddenByUser.has(card.id) &&
      card.helpers?.some((h) => h.status !== 'stopped' && h.status !== 'completed');
    if (!config.showStopped && card.status !== 'running' && !needed) continue;
    next.set(card.id, card);
  }
  for (const route of standaloneRoutes()) {
    next.set(route.id, matchRoute(route));
  }
  services = next;
  folded = new Map([...result.folded].filter(([, app]) => next.has(app)));

  for (const [id] of prev) {
    if (!next.has(id)) dockerEvents.emit('service_removed', { id });
  }
  for (const [id, svc] of next) {
    const old = prev.get(id);
    // As a visitor sees it: a change in a hidden stack gives no sign.
    if (!old || JSON.stringify(visitorCard(old)) !== JSON.stringify(visitorCard(svc))) {
      dockerEvents.emit('service_updated', svc);
    }
  }
}

/** Rebuild the cards now, e.g. after "Show helpers as separate cards" changed. */
export function rebuildServices(): void {
  rebuild();
}

// ---- event watching ----

async function watchEvents(backoff = 1000): Promise<void> {
  try {
    const stream = await docker.getEvents({
      filters: {
        type: ['container'],
        event: ['start', 'stop', 'die', 'destroy', 'rename', 'health_status'],
      },
    });
    eventStream = stream;
    connected = true;

    stream.on('data', () => {
      // On any relevant container event, do a full rescan
      // Debounce slightly to avoid rapid consecutive rescans
      void fullScan();
    });

    stream.on('error', (err: Error) => {
      console.error('[docker] event stream error:', err.message);
      connected = false;
      scheduleReconnect(backoff);
    });

    stream.on('end', () => {
      connected = false;
      scheduleReconnect(backoff);
    });
  } catch (err) {
    connected = false;
    console.error('[docker] failed to connect events:', (err as Error).message);
    scheduleReconnect(backoff);
  }
}

function scheduleReconnect(backoff: number): void {
  const next = Math.min(backoff * 2, 30_000);
  setTimeout(() => {
    void watchEvents(next);
  }, backoff);
}

// ---- public API ----

export function getServices(): Service[] {
  return Array.from(services.values());
}

export function isConnected(): boolean {
  return connected;
}

/**
 * Re-match after an override of `id` changed. Rebuilds every card, because an override can move
 * a helper to another card (M7), and announces what changed. Returns the service, or for a
 * folded helper the card it is shown on; `undefined` for an unknown id.
 */
export function rematchService(id: string): Service | undefined {
  // Also for an unknown id: the edit can be for the container that replaced it.
  rebuild();
  return services.get(id) ?? services.get(folded.get(id) ?? '');
}

/** Non-secret labels of a container service (health-check opt-out and URL). */
export function getServiceLabels(id: string): Readonly<Record<string, string>> {
  return matchInputCache.get(id)?.labels ?? {};
}

/** True when the service's URL is only the `localhost` link fallback (not checkable from here). */
export function usesLocalhostFallback(svc: Service): boolean {
  const input = matchInputCache.get(svc.id);
  return input !== undefined && isLocalhostFallback(input, svc.url);
}

/** How many current containers the knowledge base recognises, and the images it does not. */
export function getKbCoverage(): KbCoverage {
  const inputs = shownInputs();
  const missing = inputs.filter((input) => !findKnownService(input));
  return {
    total: inputs.length,
    recognised: inputs.length - missing.length,
    unrecognised: [...new Set(missing.map((input) => repositoryName(input.image)))].sort(),
  };
}

/** The containers on the dashboard: cards and the helpers folded into them. */
function shownInputs(): MatchInput[] {
  return scanned.filter((input) => services.has(input.id) || folded.has(input.id));
}

/** Returns sorted unique stack names from current services (and their helpers). */
export function getDiscoveredStacks(): string[] {
  const stacks = new Set<string>();
  for (const input of shownInputs()) {
    if (input.compose_project) stacks.add(input.compose_project);
  }
  return [...stacks].sort();
}

export async function startWatching(): Promise<void> {
  await fullScan();
  void watchEvents();

  // Periodic reconciliation
  pollTimer = setInterval(() => {
    void fullScan();
  }, config.pollInterval * 1000);
}

export function stopWatching(): void {
  if (pollTimer) {
    clearInterval(pollTimer);
    pollTimer = null;
  }
  if (eventStream) {
    (eventStream as NodeJS.ReadableStream & { destroy?: () => void }).destroy?.();
    eventStream = null;
  }
}
