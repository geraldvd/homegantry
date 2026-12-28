import { Router, type Request, type Response } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { canSaveOverride, overrideNotices, saveOverride } from './overrides.js';
import { manualServicesStore, settingsStore, stacksStore, storageNotices } from './storage.js';
import {
  getServices,
  isConnected,
  dockerEvents,
  rematchService,
  rebuildServices,
  getDiscoveredStacks,
  getKbCoverage,
  getServiceLabels,
  usesLocalhostFallback,
} from './docker.js';
import { config } from './config.js';
import { demoHealthCheck } from './demo/health.js';
import {
  forgetHealth,
  getHealth,
  runHealthChecks,
  startHealthChecks,
  type Checker,
  type HealthTarget,
} from './health.js';
import { safeHttpUrl } from './urls.js';
import { isVisible, stackVisible, visitorCard } from './visibility.js';
import { version } from './version.js';
import { labelDisablesHealthcheck } from './matcher.js';
import type {
  Service,
  ServiceOverride,
  ServiceOverridePatch,
  ManualService,
  DashboardSettings,
  StackConfig,
  SSEEvent,
} from './types.js';
import {
  publicManualService,
  publicService,
  publicSettings,
  publicStack,
  publicStacks,
  publicUiConfig,
} from './sanitize.js';
import {
  idParams,
  manualCreateBody,
  manualUpdateBody,
  overrideBody,
  servicesQuery,
  settingsBody,
  stackBody,
  stackParams,
  validate,
} from './validation.js';

export const router = Router();

// ---- helpers ----

function manualToService(m: ManualService): Service {
  return {
    id: m.id,
    source: 'manual',
    name: m.displayName,
    description: m.description,
    url: m.url,
    icon: m.icon,
    category: m.category,
    status: 'running',
    hidden: false,
    sortOrder: m.sortOrder,
    ...(m.healthcheck === false ? { healthcheckDisabled: true } : {}),
  };
}

function withHealth(s: Service): Service {
  const health = getHealth(s.id);
  return health ? { ...s, health } : s;
}

function mergeServices(includeHidden: boolean): Service[] {
  const docker = getServices();
  const manual = manualServicesStore.get().map(manualToService);
  const all = [...docker, ...manual];
  const shown = includeHidden
    ? all.filter((s) => stackVisible(s.stack))
    : all.filter(isVisible).map(visitorCard);
  return shown.map(withHealth);
}

/** The stacks on the dashboard with their settings. */
function allStacks(): Record<string, StackConfig> {
  const stored = stacksStore.get();
  return Object.fromEntries(getDiscoveredStacks().map((n) => [n, stored[n] ?? { visible: true }]));
}

/** Only the stacks of which a visitor sees a card. */
function visitorStacks(stacks: Record<string, StackConfig>): Record<string, StackConfig> {
  const withCard = new Set(
    getServices()
      .filter(isVisible)
      .map((s) => s.stack),
  );
  const discovered = new Set(getDiscoveredStacks());
  return Object.fromEntries(
    Object.entries(stacks).filter(([name]) => withCard.has(name) || !discovered.has(name)),
  );
}

// ---- health checks ----

function healthTargets(): HealthTarget[] {
  const targets: HealthTarget[] = [];
  for (const s of mergeServices(false)) {
    if (s.source === 'docker' && s.status !== 'running') continue;
    // Label, override (#32) or manual setting; see matcher.ts.
    if (s.healthcheckDisabled) continue;
    const labels = getServiceLabels(s.id);
    const labelUrl = safeHttpUrl(labels['homegantry.healthcheck.url']);
    if (!labelUrl && usesLocalhostFallback(s)) continue;
    const url = labelUrl ?? safeHttpUrl(s.url);
    if (url) targets.push({ id: s.id, url });
    // #49: a non-HTTP port is checked with a TCP connect. Needs HOMEGANTRY_HOST: inside the
    // container, localhost is HomeGantry itself.
    else if (s.tcpPort && config.host) targets.push({ id: s.id, url: tcpUrl(s.tcpPort) });
  }
  return targets;
}

function tcpUrl(port: number): string {
  return `tcp://${config.host.includes(':') ? `[${config.host}]` : config.host}:${port}`;
}

function announceHealth(id: string): void {
  const svc = mergeServices(true).find((s) => s.id === id);
  if (svc) dockerEvents.emit('service_updated', svc);
}

/** Demo mode shows fixed results and never sends a request (server/demo/health.ts). */
const checker: Checker | undefined = config.demo ? demoHealthCheck : undefined;
const checksEnabled = config.demo || config.healthcheck;

/** Run one round of health checks now. */
export async function checkServicesNow(): Promise<void> {
  if (checksEnabled) await runHealthChecks(healthTargets(), announceHealth, checker);
}

/**
 * Start the periodic health checks (unless HOMEGANTRY_HEALTHCHECK=false). `check` replaces the
 * HTTP request (`npm run dev:fixture` points it at a local fake server).
 */
export function startServiceHealthChecks(check: Checker | undefined = checker): void {
  if (checksEnabled) startHealthChecks(healthTargets, announceHealth, check);
}

// ---- Service routes ----

// `?includeHidden=true` is only reached with edit rights (guardHiddenServices in security.ts).
router.get('/api/services', validate({ query: servicesQuery }), (_req: Request, res: Response) => {
  const includeHidden = _req.query.includeHidden === 'true';
  res.json(mergeServices(includeHidden).map(publicService));
});

router.put(
  '/api/services/:id/override',
  validate({ params: idParams, body: overrideBody }),
  (req: Request, res: Response) => {
    const id = req.params.id as string;
    const body = req.body as ServiceOverridePatch;
    if (!canSaveOverride(id)) {
      res.status(404).json({ error: 'this container is gone; reload the page' });
      return;
    }
    saveOverride(id, (current) => {
      const next: Record<string, unknown> = { ...current };
      // #31: `null` removes the field, so the service is back to its auto-detected value.
      for (const [field, value] of Object.entries(body)) {
        if (value === null) delete next[field];
        else if (value !== undefined) next[field] = value;
      }
      // Checks are on by default: `healthcheck: true` only needs storing to beat a
      // `homegantry.healthcheck=false` label. Otherwise turning checks back on removes the field.
      if (next.healthcheck === true && !labelDisablesHealthcheck(getServiceLabels(id))) {
        delete next.healthcheck;
      }
      return next as ServiceOverride;
    });
    // #32: switching checks off removes the result now, not on the next round.
    if (body.healthcheck === false) forgetHealth(id);

    // Re-match with the new override; every card that changed is announced over SSE (an
    // override can also move a helper to another card, or be for a container that was replaced).
    rematchService(id);

    res.json({ ok: true });
  },
);

router.delete(
  '/api/services/:id/override',
  validate({ params: idParams }),
  (req: Request, res: Response) => {
    const id = req.params.id as string;
    if (!canSaveOverride(id)) {
      res.status(404).json({ error: 'this container is gone; reload the page' });
      return;
    }
    saveOverride(id, () => undefined);

    // Re-match without the override; changed cards are announced over SSE.
    rematchService(id);

    res.json({ ok: true });
  },
);

router.post(
  '/api/services/manual',
  validate({ body: manualCreateBody }),
  (req: Request, res: Response) => {
    const body = req.body as Omit<ManualService, 'id'>;
    const manual = manualServicesStore.get();
    const entry: ManualService = { ...body, id: uuidv4() };
    manual.push(entry);
    manualServicesStore.set(manual);

    // Emit SSE for new manual service
    dockerEvents.emit('service_updated', manualToService(entry));

    res.status(201).json(publicManualService(entry));
  },
);

router.put(
  '/api/services/manual/:id',
  validate({ params: idParams, body: manualUpdateBody }),
  (req: Request, res: Response) => {
    const id = req.params.id as string;
    const body = req.body as Partial<ManualService>;
    const manual = manualServicesStore.get();
    const idx = manual.findIndex((m) => m.id === id);
    if (idx === -1) {
      res.status(404).json({ error: 'not found' });
      return;
    }
    manual[idx] = { ...manual[idx]!, ...body, id };
    // On is the default for manual services, so `true` is not stored.
    if (manual[idx].healthcheck === true) delete manual[idx].healthcheck;
    manualServicesStore.set(manual);
    if (body.healthcheck === false) forgetHealth(id);

    // Emit SSE for updated manual service
    dockerEvents.emit('service_updated', manualToService(manual[idx]!));

    res.json(publicManualService(manual[idx]!));
  },
);

router.delete(
  '/api/services/manual/:id',
  validate({ params: idParams }),
  (req: Request, res: Response) => {
    const id = req.params.id as string;
    const manual = manualServicesStore.get();
    const idx = manual.findIndex((m) => m.id === id);
    if (idx === -1) {
      res.status(404).json({ error: 'not found' });
      return;
    }
    manual.splice(idx, 1);
    manualServicesStore.set(manual);

    // Emit SSE for removed service
    dockerEvents.emit('service_removed', { id });

    res.json({ ok: true });
  },
);

// ---- Stacks API ----

// `canEdit` is set by readStacks in security.ts: visitors do not get the names of hidden stacks.
router.get('/api/stacks', (_req: Request, res: Response) => {
  const stacks = allStacks();
  res.json(publicStacks(res.locals.canEdit === true ? stacks : visitorStacks(stacks)));
});

router.patch(
  '/api/stacks/:name',
  validate({ params: stackParams, body: stackBody }),
  (req: Request, res: Response) => {
    const name = req.params.name as string;
    const body = req.body as Partial<StackConfig>;
    const stacks = stacksStore.get();
    stacks[name] = { ...{ visible: true }, ...stacks[name], ...body };
    stacksStore.set(stacks);

    // Emit stacks_updated
    dockerEvents.emit('stacks_updated', allStacks());

    res.json(publicStack(stacks[name]));
  },
);

// ---- SSE ----

router.get('/api/events', (_req: Request, res: Response) => {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    Connection: 'keep-alive',
  });

  const send = (event: SSEEvent) => {
    res.write(`data: ${JSON.stringify(event)}\n\n`);
  };

  // Every event goes through the same allow-lists as the REST API.
  const initial = mergeServices(false);
  send({ type: 'initial_state', data: initial.map(publicService) });

  // Services this client currently knows about: one that stops being visible is removed from
  // its dashboard without sending the new data.
  const helperIds = (s: Service) => (s.helpers ?? []).map((h) => h.id).join();
  const shown = new Map(initial.map((s) => [s.id, helperIds(s)]));
  // The stacks it knows, for their names and icons.
  let stacks = visitorStacks(allStacks());
  // The same, without those of which the last card went: that is not a change to report later.
  let current = stacks;
  const sendStacks = (next: Record<string, StackConfig>) => {
    stacks = current = next;
    send({ type: 'stacks_updated', data: publicStacks(next) });
  };

  const removed = (id: string) => {
    const left = visitorStacks(allStacks());
    current = Object.fromEntries(Object.entries(current).filter(([n]) => Object.hasOwn(left, n)));
    send({ type: 'service_removed', data: { id } });
  };

  // Forward docker events
  const onUpdated = (svc: Service) => {
    if (isVisible(svc)) {
      const card = visitorCard(svc);
      if (svc.stack && !Object.hasOwn(stacks, svc.stack)) sendStacks(visitorStacks(allStacks()));
      // Back again: no news for the next edit of a stack.
      else if (svc.stack && !Object.hasOwn(current, svc.stack)) {
        current = visitorStacks(allStacks());
      }
      shown.set(svc.id, helperIds(card));
      send({ type: 'service_updated', data: publicService(withHealth(card)) });
    } else if (shown.delete(svc.id)) {
      removed(svc.id);
    }
  };
  const onRemoved = (data: { id: string }) => {
    // Only for services this client was shown: the id of a hidden service stays private.
    if (shown.delete(data.id)) removed(data.id);
  };
  const onSettings = (data: DashboardSettings) => {
    send({ type: 'settings_updated', data: publicSettings(data) });
  };
  const onStacksUpdated = (data: Record<string, StackConfig>) => {
    const next = visitorStacks(data);
    if (JSON.stringify(next) !== JSON.stringify(current)) sendStacks(next);
    stacks = current = next;
    // A toggled stack changes which services are visible, and the helpers on other cards.
    for (const svc of getServices()) {
      const now = isVisible(svc) ? helperIds(visitorCard(svc)) : undefined;
      if (now !== shown.get(svc.id)) onUpdated(svc);
    }
  };

  dockerEvents.on('service_updated', onUpdated);
  dockerEvents.on('service_removed', onRemoved);
  dockerEvents.on('settings_updated', onSettings);
  dockerEvents.on('stacks_updated', onStacksUpdated);

  // Heartbeat
  const heartbeat = setInterval(() => {
    send({ type: 'heartbeat', data: {} });
  }, 30_000);

  _req.on('close', () => {
    clearInterval(heartbeat);
    dockerEvents.off('service_updated', onUpdated);
    dockerEvents.off('service_removed', onRemoved);
    dockerEvents.off('settings_updated', onSettings);
    dockerEvents.off('stacks_updated', onStacksUpdated);
  });
});

// ---- Settings ----

router.get('/api/settings', (_req: Request, res: Response) => {
  res.json(publicSettings(settingsStore.get()));
});

router.patch('/api/settings', validate({ body: settingsBody }), (req: Request, res: Response) => {
  const current = settingsStore.get();
  const updated: DashboardSettings = { ...current, ...(req.body as Partial<DashboardSettings>) };
  settingsStore.set(updated);
  dockerEvents.emit('settings_updated', updated);
  // M7: folding helpers on or off changes which cards exist.
  if (Boolean(updated.showHelpersSeparately) !== Boolean(current.showHelpersSeparately)) {
    rebuildServices();
  }
  res.json(publicSettings(updated));
});

// ---- Client configuration and knowledge-base coverage ----

router.get('/api/ui-config', (_req: Request, res: Response) => {
  res.json(publicUiConfig());
});

// Only reached with edit rights (guardCoverage in security.ts).
router.get('/api/kb/coverage', (_req: Request, res: Response) => {
  res.json(getKbCoverage());
});

// Only reached with edit rights (guardNotices in security.ts).
router.get('/api/notices', (_req: Request, res: Response) => {
  res.json([...storageNotices(), ...overrideNotices()]);
});

// ---- Health ----

router.get('/api/health', (_req: Request, res: Response) => {
  res.json({
    status: 'ok',
    docker: isConnected() ? 'connected' : 'disconnected',
    version,
  });
});
