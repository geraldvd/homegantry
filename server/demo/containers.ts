/**
 * The example lab: one source for the API tests (`test/fixtures/`), `npm run dev:fixture` and
 * demo mode (`HOMEGANTRY_DEMO=true`). Made up, generic values only: `example.com` hosts and
 * `192.168.1.x` addresses, never anything from a real lab.
 *
 * It lives in `server/` (not `test/`) because demo mode runs from the published image, which
 * only contains the built server.
 */
import type Dockerode from 'dockerode';

/**
 * Build a Docker `ContainerInfo` (as returned by `listContainers`) with sensible
 * defaults. Only example data: example.com / 192.168.1.100.
 */
export function container(opts: {
  id?: string;
  name: string;
  image: string;
  state?: string;
  /** Docker's status text, e.g. `Up 2 hours (unhealthy)` or `Exited (0) 3 hours ago`. */
  status?: string;
  labels?: Record<string, string>;
  project?: string | null;
  service?: string;
  ports?: Array<{ PrivatePort: number; PublicPort?: number; Type?: 'tcp' | 'udp' }>;
}): Dockerode.ContainerInfo {
  const labels: Record<string, string> = { ...(opts.labels ?? {}) };
  if (opts.project !== null) {
    labels['com.docker.compose.project'] ??= opts.project ?? 'default';
    labels['com.docker.compose.service'] ??= opts.service ?? opts.name;
  }
  return {
    Id: opts.id ?? `id-${opts.name}`,
    Names: [`/${opts.name}`],
    Image: opts.image,
    ImageID: 'sha256:0000',
    Command: '',
    Created: 0,
    State: opts.state ?? 'running',
    Status: opts.status ?? '',
    Ports: (opts.ports ?? []).map((p) => ({
      IP: '0.0.0.0',
      Type: 'tcp',
      ...p,
    })) as Dockerode.Port[],
    Labels: labels,
    HostConfig: { NetworkMode: 'bridge' },
    NetworkSettings: { Networks: {} },
    Mounts: [],
  };
}

/** A small, realistic-looking example lab used by the API tests and the dev screenshot fixture. */
export const exampleLab: Dockerode.ContainerInfo[] = [
  container({
    name: 'jellyfin',
    image: 'lscr.io/linuxserver/jellyfin:latest',
    project: 'media',
    labels: { 'traefik.http.routers.jellyfin.rule': 'Host(`jellyfin.example.com`)' },
  }),
  container({
    name: 'sonarr',
    image: 'lscr.io/linuxserver/sonarr:4',
    project: 'media',
    labels: { 'traefik.http.routers.sonarr.rule': 'Host(`sonarr.example.com`)' },
  }),
  container({
    name: 'radarr',
    image: 'ghcr.io/hotio/radarr:release',
    project: 'media',
    labels: { 'traefik.http.routers.radarr.rule': 'Host(`radarr.example.com`)' },
  }),
  container({
    name: 'prowlarr',
    image: 'lscr.io/linuxserver/prowlarr:latest',
    project: 'media',
    ports: [{ PrivatePort: 9696, PublicPort: 9696 }],
  }),
  container({
    name: 'grafana',
    image: 'grafana/grafana-oss:11.3.0',
    project: 'monitoring',
    labels: { 'traefik.http.routers.grafana.rule': 'Host(`grafana.example.com`)' },
  }),
  container({
    name: 'uptime-kuma',
    image: 'louislam/uptime-kuma:1',
    project: 'monitoring',
    ports: [{ PrivatePort: 3001, PublicPort: 3001 }],
  }),
  container({
    name: 'nextcloud',
    image: 'nextcloud:30-apache',
    project: 'cloud',
    labels: { 'traefik.http.routers.nextcloud.rule': 'Host(`cloud.example.com`)' },
  }),
  container({
    name: 'nextcloud-db',
    image: 'mariadb:11',
    project: 'cloud',
    service: 'db',
  }),
  container({
    name: 'immich-server',
    image: 'ghcr.io/immich-app/immich-server:release',
    project: 'cloud',
    ports: [{ PrivatePort: 2283, PublicPort: 2283 }],
  }),
  container({
    name: 'vaultwarden',
    image: 'vaultwarden/server:latest',
    project: 'security',
    labels: { 'traefik.http.routers.vault.rule': 'Host(`vault.example.com`)' },
  }),
  container({
    name: 'homeassistant',
    image: 'ghcr.io/home-assistant/home-assistant:stable',
    project: 'home',
    ports: [{ PrivatePort: 8123, PublicPort: 8123 }],
  }),
  container({
    name: 'wiki',
    image: 'example/wiki:1.0',
    project: 'tools',
    labels: {
      'homegantry.name': 'Team Wiki',
      'homegantry.icon': 'bookstack',
      'homegantry.category': 'Productivity',
      'homegantry.description': 'Notes and runbooks',
      'homegantry.url': 'https://wiki.example.com',
    },
  }),
];

/** Dev fixture and demo: services added in M3, and images the knowledge base does not recognise. */
export const knowledgeBaseExamples: Dockerode.ContainerInfo[] = [
  container({
    name: 'dawarich',
    image: 'freikin/dawarich:latest',
    project: 'home',
    ports: [{ PrivatePort: 3000, PublicPort: 3010 }],
  }),
  container({
    name: 'beszel',
    image: 'henrygd/beszel:latest',
    project: 'monitoring',
    ports: [{ PrivatePort: 8090, PublicPort: 8090 }],
  }),
  container({
    name: 'karakeep',
    image: 'ghcr.io/karakeep-app/karakeep:release',
    project: 'tools',
    ports: [{ PrivatePort: 3000, PublicPort: 3020 }],
  }),
  container({
    name: 'komodo',
    image: 'ghcr.io/moghtech/komodo-core:latest',
    project: 'tools',
    ports: [{ PrivatePort: 9120, PublicPort: 9120 }],
  }),
  container({
    name: 'custom-app',
    image: 'registry.example.com/team/custom-app:1.4',
    project: 'tools',
    ports: [{ PrivatePort: 8080, PublicPort: 8081 }],
  }),
];

/**
 * Dev fixture and demo: a few more stacks so the lab looks lived-in. Includes a stopped
 * container, a service with health checks switched off by label, and one configured with
 * Homepage labels (as after a migration).
 */
export const demoExtras: Dockerode.ContainerInfo[] = [
  container({
    name: 'paperless',
    image: 'ghcr.io/paperless-ngx/paperless-ngx:2',
    project: 'documents',
    labels: { 'traefik.http.routers.paperless.rule': 'Host(`docs.example.com`)' },
  }),
  container({
    name: 'stirling-pdf',
    image: 'stirlingtools/stirling-pdf:latest',
    project: 'documents',
    ports: [{ PrivatePort: 8080, PublicPort: 8085 }],
  }),
  container({
    name: 'forgejo',
    image: 'codeberg.org/forgejo/forgejo:9',
    project: 'dev',
    labels: { 'traefik.http.routers.git.rule': 'Host(`git.example.com`)' },
  }),
  container({
    name: 'n8n',
    image: 'n8nio/n8n:latest',
    project: 'dev',
    labels: { 'traefik.http.routers.n8n.rule': 'Host(`n8n.example.com`)' },
  }),
  container({
    name: 'adguardhome',
    image: 'adguard/adguardhome:latest',
    project: 'network',
    ports: [{ PrivatePort: 3000, PublicPort: 3053 }],
  }),
  container({
    name: 'syncthing',
    image: 'lscr.io/linuxserver/syncthing:latest',
    project: 'cloud',
    ports: [{ PrivatePort: 8384, PublicPort: 8384 }],
    labels: { 'homegantry.healthcheck': 'false' },
  }),
  container({
    name: 'mealie',
    image: 'ghcr.io/mealie-recipes/mealie:latest',
    project: 'home',
    labels: { 'traefik.http.routers.mealie.rule': 'Host(`recipes.example.com`)' },
  }),
  container({
    name: 'navidrome',
    image: 'deluan/navidrome:latest',
    project: 'media',
    ports: [{ PrivatePort: 4533, PublicPort: 4533 }],
    labels: {
      'homepage.group': 'Media',
      'homepage.name': 'Music',
      'homepage.icon': 'navidrome',
      'homepage.description': 'Music streaming',
    },
  }),
  container({
    name: 'audiobookshelf',
    image: 'ghcr.io/advplyr/audiobookshelf:latest',
    project: 'media',
    state: 'exited',
    ports: [{ PrivatePort: 80, PublicPort: 13378 }],
  }),
];

/** Every container of the example lab: what `npm run dev:fixture` and demo mode list. */
export const demoContainers: Dockerode.ContainerInfo[] = [
  ...exampleLab,
  ...knowledgeBaseExamples,
  ...demoExtras,
];
