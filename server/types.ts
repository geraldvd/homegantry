export interface PortMapping {
  private: number;
  public: number;
  /** Set for UDP ports only (internal: the API returns `private` and `public`). */
  protocol?: 'udp';
}

export interface ContainerInfo {
  name: string;
  image: string;
  state: string;
  compose_project?: string;
  compose_service?: string;
  ports: PortMapping[];
}

/** How a service is reachable, derived from its reverse-proxy middlewares. */
export type ExposureLevel = 'public' | 'sso' | 'private' | 'unknown';

export interface Service {
  id: string;
  source: 'docker' | 'manual' | 'traefik';
  name: string;
  description: string;
  url: string;
  icon: string;
  category: string;
  status: string;
  stack?: string;
  container?: ContainerInfo;
  hidden: boolean;
  sortOrder: number;
  exposure?: ExposureLevel;
  /** Why the service has this exposure (badge tooltip); middleware names only. */
  exposureSource?: string;
  health?: ServiceHealth;
  /** Health checks are off for this service (label, override or manual setting). */
  healthcheckDisabled?: boolean;
  /**
   * Internal (#49): the service has no link, and this published non-HTTP port is checked with a
   * TCP connect instead. Not part of the API.
   */
  tcpPort?: number;
  /**
   * M7: the containers folded into this card (databases, caches, sidecars, the parts of a
   * multi-container app). They are not cards of their own and are not health-checked.
   */
  helpers?: HelperSummary[];
  /**
   * M7: where the user said this container belongs (`homegantry.partof` label or override):
   * `none` (always its own card) or the container or Compose service it attaches to.
   */
  partOf?: string;
}

/** A container folded into an app card (M7). */
export interface HelperSummary {
  id: string;
  name: string;
  icon: string;
  containerName: string;
  /** `completed`: a one-shot helper that exited with code 0. */
  status: 'running' | 'stopped' | 'restarting' | 'unhealthy' | 'completed';
  /** Its own link, if it has one (e.g. the Nextcloud AIO interface). */
  url?: string;
  /** Its own Traefik route: it can be less protected than its app. */
  exposure?: ExposureLevel;
  exposureSource?: string;
  /** Internal: its Compose project. Visitors do not get a helper of a hidden stack. */
  stack?: string;
}

export interface ServiceHealth {
  status: 'up' | 'down' | 'unknown';
  /** ISO timestamp of the last check. */
  checkedAt: string;
  reason?: 'timeout' | 'tls' | 'unreachable' | 'http';
  httpStatus?: number;
  /** `tcp` for a TCP connect check (#49); absent for an HTTP check. */
  check?: 'tcp';
}

export interface ServiceOverride {
  displayName?: string;
  url?: string;
  icon?: string;
  category?: string;
  description?: string;
  hidden?: boolean;
  sortOrder?: number;
  /** `false` turns health checks off; `true` turns them back on despite a label. */
  healthcheck?: boolean;
  /** M7: `none` keeps a separate card; a container or Compose service name attaches to it. */
  partOf?: string;
  /** Internal: the last id of a container outside Compose, to find it again after a rename. */
  containerId?: string;
  /** Internal: a hidden entry of a container that is gone; the owner has been told. */
  reported?: boolean;
}

/** `PUT /api/services/:id/override`: `null` resets a field to the auto-detected value. */
export type ServiceOverridePatch = { [K in keyof ServiceOverride]?: ServiceOverride[K] | null };

export interface ManualService {
  id: string;
  displayName: string;
  url: string;
  icon: string;
  category: string;
  description: string;
  sortOrder: number;
  /** `false` turns health checks off. */
  healthcheck?: boolean;
}

export interface StackConfig {
  visible: boolean;
  icon?: string;
  displayName?: string;
}

export interface DashboardSettings {
  dashboardTitle: string;
  columns: number;
  showStatus: boolean;
  layout: 'grid' | 'list';
  showStopped: boolean;
  groupBy: 'category' | 'stack' | 'host';
  /** M7: show helper containers as cards of their own instead of folding them (default off). */
  showHelpersSeparately?: boolean;
}

export interface KnownService {
  /** File name in `knowledge-base/` without `.yaml` (set in the generated JSON). */
  id?: string;
  name: string;
  description: string;
  icon: string;
  category: string;
  defaultPort?: number;
  /**
   * #49: the service has no web UI. Its ports get no link and no HTTP health check; `tcp` is
   * checked with a TCP connect instead, `udp` not at all.
   */
  protocol?: 'tcp' | 'udp';
  patterns: string[];
  aliases: string[];
  /** Traefik router/service names, for services that do not run in Docker. */
  traefik?: string[];
  infrastructure?: boolean;
  /**
   * M7: the id of the app this image only exists as a part of (`nextcloud` for Nextcloud AIO's
   * containers). Such containers fold into that app's card.
   */
  partOf?: string;
}

/** `GET /api/kb/coverage` (edit rights): image names only, never labels or other details. */
export interface KbCoverage {
  total: number;
  recognised: number;
  unrecognised: string[];
}

export type SSEEvent =
  | { type: 'initial_state'; data: Service[] }
  | { type: 'service_updated'; data: Service }
  | { type: 'service_removed'; data: { id: string } }
  | { type: 'settings_updated'; data: DashboardSettings }
  | { type: 'stacks_updated'; data: Record<string, StackConfig> }
  | { type: 'heartbeat'; data: Record<string, never> };
