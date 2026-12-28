import { config } from './config.js';
import { findByAlias, findByImage, findByRouteName } from './knowledge-base.js';
import type { ContainerInfo, KnownService, Service, ServiceOverride } from './types.js';
import { tcpCheckPort, webPort } from './ports.js';
import { resolveOverride, resolveRouteOverride } from './overrides.js';
import { parseRule } from './traefik-rule.js';
import type { TraefikRoute } from './traefik.js';
import { parseYesNo } from './yes-no.js';

// ---- helpers ----

/** Trailing words a container or Traefik name may carry, like "myapp-app" or "wordpress-1". */
const NAME_SUFFIXES = 'app|service|container|srv|svc|web|server';
/** Traefik router names also end in -secure, -https or -websecure; container names do not (#45). */
const ROUTER_SUFFIXES = `${NAME_SUFFIXES}|secure|https|websecure`;

function stripPrefixSuffix(name: string, router = false): string {
  // The words are anchored at the end, so "web" cannot eat part of "websecure" or "secure" a
  // longer word. Only the Traefik path asks for the router suffixes: a container called
  // "proxmox-secure" keeps its name.
  const suffix = new RegExp(`[-_](${router ? ROUTER_SUFFIXES : NAME_SUFFIXES})$`);
  return name
    .replace(/^(docker[-_]|compose[-_])/, '')
    .replace(suffix, '')
    .replace(/[-_]\d+$/, '');
}

/** The knowledge-base entry for a container: compose service, then container name, then image. */
export function findKnownService(
  input: Pick<MatchInput, 'name' | 'image' | 'compose_service'>,
): KnownService | undefined {
  return (
    (input.compose_service ? findByAlias(input.compose_service) : undefined) ??
    findByAlias(stripPrefixSuffix(input.name)) ??
    findByImage(input.image)
  );
}

// ---- labels ----

/**
 * The `homepage.*` labels read in Homepage compatibility mode (`HOMEGANTRY_HOMEPAGE_COMPAT`), and
 * the native label each one stands for. Every other `homepage.*` label is ignored. The migration
 * guide (docs/guide/migrating-from-homepage.md) lists the same mapping; a test keeps them in sync.
 */
export const HOMEPAGE_LABELS = {
  'homepage.name': 'homegantry.name',
  'homepage.href': 'homegantry.url',
  'homepage.icon': 'homegantry.icon',
  'homepage.group': 'homegantry.category',
  'homepage.description': 'homegantry.description',
} as const;

function getLabel(labels: Record<string, string>, key: string): string | undefined {
  return labels[key];
}

// ---- Traefik URL extraction ----

function extractTraefikUrl(labels: Record<string, string>): string | undefined {
  for (const [key, value] of Object.entries(labels)) {
    if (/^traefik\.http\.routers\..+\.rule$/i.test(key)) {
      const { host } = parseRule(value);
      if (host) return `https://${host}`;
    }
  }
  return undefined;
}

// ---- URL resolution with priority cascade ----

function resolveUrl(input: MatchInput, route?: TraefikRoute, known?: KnownService): string {
  // 1. homegantry.url label (explicit)
  const hgUrl = getLabel(input.labels, 'homegantry.url');
  if (hgUrl) return hgUrl;

  // 2. homepage.href label (compat)
  if (config.homepageCompat) {
    const hpHref = getLabel(input.labels, 'homepage.href');
    if (hpHref) return hpHref;
  }

  // 3. Traefik API (knows the real TLS setup and path)
  if (route?.url) return route.url;

  // 4. Traefik router rules in labels
  const traefikUrl = extractTraefikUrl(input.labels);
  if (traefikUrl) return traefikUrl;

  // 5. HOMEGANTRY_HOST (or localhost) + the first published web port. #49: UDP ports, known
  // non-HTTP ports and services without a web UI (`protocol` in the knowledge base) get none.
  const port = webPort(input.ports, known);
  if (port) return `http://${config.host || 'localhost'}:${port}`;

  // 6. No URL available
  return '#';
}

/**
 * True when `url` is the `localhost` link fallback (no HOMEGANTRY_HOST). That link is meant for a
 * browser on the Docker host; from inside the HomeGantry container it points at HomeGantry itself.
 */
export function isLocalhostFallback(input: MatchInput, url: string): boolean {
  return !config.host && input.ports.some((p) => url === `http://localhost:${p.public}`);
}

// ---- main matching function ----

export interface MatchInput {
  id: string;
  name: string;
  image: string;
  state: string;
  labels: Record<string, string>;
  traefikLabelKeys?: readonly string[];
  compose_project?: string;
  compose_service?: string;
  ports: ContainerInfo['ports'];
  /** Docker's health check result, from its status text (`Up 2 hours (unhealthy)`). */
  dockerHealth?: 'healthy' | 'unhealthy' | 'starting';
  /** Exit code of a stopped container, from its status text (`Exited (0) 1 hour ago`). */
  exitCode?: number;
}

/** A service for a Traefik router without a container (file provider and the like). */
export function matchRoute(route: TraefikRoute): Service {
  const candidates = [route.routerName, route.serviceName];
  let matched: KnownService | undefined;
  for (const candidate of candidates) {
    matched ??= findByRouteName(candidate) ?? findByRouteName(stripPrefixSuffix(candidate, true));
  }

  // By id only: the name fallback is for containers and could hit an unrelated one.
  const override = resolveRouteOverride(route.id);
  const hidden = override?.hidden ?? matched?.infrastructure ?? false;

  return {
    id: route.id,
    source: 'traefik',
    name: override?.displayName ?? matched?.name ?? route.routerName,
    description: override?.description ?? matched?.description ?? '',
    url: override?.url ?? route.url ?? '#',
    icon: override?.icon ?? matched?.icon ?? '',
    category: override?.category ?? matched?.category ?? 'Other',
    // Traefik only says the route exists; the health check says whether it answers.
    status: 'unknown',
    hidden,
    sortOrder: override?.sortOrder ?? 0,
    exposure: route.exposure,
    exposureSource: route.exposureSource,
    // #32: Traefik-only services have no labels, so the override is the only opt-out.
    ...(override?.healthcheck === false ? { healthcheckDisabled: true } : {}),
  };
}

/** True when a name label names the service: the knowledge base is skipped for it. */
export function namedByLabel(labels: Readonly<Record<string, string>>): boolean {
  return !!(labels['homegantry.name'] || (config.homepageCompat && labels['homepage.name']));
}

/** The knowledge-base entry `matchContainer` uses for a container (none when a label named it). */
export function knownServiceFor(input: MatchInput): KnownService | undefined {
  return namedByLabel(input.labels) ? undefined : findKnownService(input);
}

const PART_OF_VALUE = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,127}$/;

/**
 * M7: where the user said a container belongs: the `partOf` override, else the
 * `homegantry.partof` label. `none` keeps a separate card; anything else names the container or
 * Compose service to attach to. Invalid label values are ignored.
 */
export function explicitPartOf(
  input: Pick<MatchInput, 'id' | 'name' | 'labels'>,
): string | undefined {
  const override = resolveOverride(input.id, input.name)?.partOf;
  const value = (override ?? input.labels['homegantry.partof'])?.trim();
  if (!value || !PART_OF_VALUE.test(value)) return undefined;
  return value.toLowerCase() === 'none' ? 'none' : value;
}

/** True when the `homegantry.healthcheck=false` label turns the health check off. */
export function labelDisablesHealthcheck(labels: Readonly<Record<string, string>>): boolean {
  return parseYesNo(labels['homegantry.healthcheck'] ?? '') === false;
}

/** Health checks are off by label (`homegantry.healthcheck=false`) unless an override says otherwise. */
function healthcheckDisabled(labels: Record<string, string>, override?: ServiceOverride): boolean {
  if (override?.healthcheck !== undefined) return !override.healthcheck;
  return labelDisablesHealthcheck(labels);
}

export function matchContainer(input: MatchInput, route?: TraefikRoute): Service {
  const container: ContainerInfo = {
    name: input.name,
    image: input.image,
    state: input.state,
    compose_project: input.compose_project,
    compose_service: input.compose_service,
    ports: input.ports,
  };

  let name = input.name;
  let icon = '';
  let category = 'Other';
  let description = '';

  // Priority 1: HomeGantry labels (name, icon, category, description — URL handled by resolveUrl)
  const hgName = getLabel(input.labels, 'homegantry.name');
  const hgIcon = getLabel(input.labels, 'homegantry.icon');
  const hgCategory = getLabel(input.labels, 'homegantry.category');
  const hgDesc = getLabel(input.labels, 'homegantry.description');

  if (hgName || hgIcon || hgCategory) {
    if (hgName) name = hgName;
    if (hgIcon) icon = hgIcon;
    if (hgCategory) category = hgCategory;
    if (hgDesc) description = hgDesc;
  }

  // Priority 2: Homepage labels (compat mode)
  if (!hgName && config.homepageCompat) {
    const hpName = getLabel(input.labels, 'homepage.name');
    const hpIcon = getLabel(input.labels, 'homepage.icon');
    const hpGroup = getLabel(input.labels, 'homepage.group');
    const hpDesc = getLabel(input.labels, 'homepage.description');

    if (hpName || hpIcon || hpGroup) {
      if (hpName) name = hpName;
      // #13 (a): a homegantry.* label always beats its homepage.* counterpart.
      if (hpIcon && !icon) icon = hpIcon;
      if (hpGroup && !hgCategory) category = hpGroup;
      if (hpDesc && !description) description = hpDesc;
    }
  }

  // #13 (d): a category from a label (even "Other") beats the knowledge base.
  const hasLabelCategory = !!(
    hgCategory ||
    (!hgName && config.homepageCompat && getLabel(input.labels, 'homepage.group'))
  );

  // Only attempt knowledge-base matching if labels didn't resolve
  const resolvedByLabels = !!(
    hgName ||
    (config.homepageCompat && getLabel(input.labels, 'homepage.name'))
  );

  let matched: KnownService | undefined;

  if (!resolvedByLabels) {
    // Priority 3-5: compose service name, container name, Docker image
    matched = findKnownService(input);

    if (matched) {
      name = matched.name;
      icon = icon || matched.icon;
      if (!hasLabelCategory) category = matched.category;
      description = description || matched.description;
    }
  }

  // Resolve URL via priority cascade
  let url = resolveUrl(input, route, matched);

  // Don't expand icon slugs to full URLs — store the slug,
  // let the frontend handle CDN URL construction (fixes double-CDN bug)

  // Apply overrides
  const override = resolveOverride(input.id, input.name);
  if (override) {
    if (override.displayName !== undefined) name = override.displayName;
    if (override.url !== undefined) url = override.url;
    if (override.icon !== undefined) icon = override.icon;
    if (override.category !== undefined) category = override.category;
    if (override.description !== undefined) description = override.description;
  }

  // Auto-hide infrastructure services (unless user has explicitly set hidden)
  let hidden = override?.hidden ?? false;
  if (matched?.infrastructure && !hgName && override?.hidden === undefined) {
    hidden = true;
  }

  const status = input.state === 'running' ? 'running' : 'stopped';
  // #49: no link, but a non-HTTP TCP port: check that it accepts connections instead.
  const tcpPort = url === '#' ? tcpCheckPort(input.ports, matched) : undefined;
  const partOf = explicitPartOf(input);

  return {
    id: input.id,
    source: 'docker',
    name,
    description,
    url,
    icon,
    category,
    status,
    stack: input.compose_project,
    container,
    hidden,
    sortOrder: override?.sortOrder ?? 0,
    ...(route ? { exposure: route.exposure, exposureSource: route.exposureSource } : {}),
    ...(healthcheckDisabled(input.labels, override) ? { healthcheckDisabled: true } : {}),
    ...(tcpPort ? { tcpPort } : {}),
    ...(partOf ? { partOf } : {}),
  };
}
