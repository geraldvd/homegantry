/**
 * M7 fixtures: a Nextcloud All-in-One install (created by its master container, no Compose
 * project) and a "typical homelab" with the stacks people actually run. Made up, generic values
 * only: `example.com` hosts, no real lab's names.
 */
import type Dockerode from 'dockerode';
import { container } from './containers.js';

const AIO = 'ghcr.io/nextcloud-releases';

/**
 * Every container of a Nextcloud AIO install, as its master container creates them: no Compose
 * labels, a shared `nextcloud-aio-` name prefix. The Apache container is the web entry point.
 */
export function aioContainers(
  opts: { state?: Partial<Record<string, string>>; status?: Partial<Record<string, string>> } = {},
): Dockerode.ContainerInfo[] {
  const aio = (name: string, image: string, extra: Parameters<typeof container>[0] | object = {}) =>
    container({
      id: `id-nextcloud-aio-${name}`,
      name: `nextcloud-aio-${name}`,
      image: `${AIO}/${image}:latest`,
      project: null,
      state: opts.state?.[name] ?? 'running',
      status: opts.status?.[name],
      ...extra,
    });
  return [
    container({
      id: 'id-nextcloud-aio-mastercontainer',
      name: 'nextcloud-aio-mastercontainer',
      image: `${AIO}/all-in-one:latest`,
      project: null,
      ports: [{ PrivatePort: 8080, PublicPort: 8080 }],
    }),
    aio('apache', 'aio-apache', {
      ports: [{ PrivatePort: 11000, PublicPort: 11000 }],
      labels: { 'traefik.http.routers.files.rule': 'Host(`files.example.com`)' },
    }),
    aio('nextcloud', 'aio-nextcloud'),
    aio('database', 'aio-postgresql'),
    aio('redis', 'aio-redis'),
    aio('imaginary', 'aio-imaginary'),
    aio('notify-push', 'aio-notify-push'),
    aio('whiteboard', 'aio-whiteboard'),
    aio('talk', 'aio-talk', { ports: [{ PrivatePort: 3478, PublicPort: 3478 }] }),
    aio('collabora', 'aio-collabora'),
    aio('watchtower', 'aio-watchtower'),
    aio('domaincheck', 'aio-domaincheck'),
  ];
}

/** A Compose stack: one recognised app, its PostGIS database and a dump sidecar. */
export function appWithDbAndDump(project = 'tracker'): Dockerode.ContainerInfo[] {
  return [
    container({
      id: `id-${project}-app`,
      name: `${project}-app`,
      service: 'app',
      image: 'freikin/dawarich:latest',
      project,
      ports: [{ PrivatePort: 3000, PublicPort: 3010 }],
    }),
    container({
      id: `id-${project}-db`,
      name: `${project}_db`,
      service: `${project}_db`,
      image: 'postgis/postgis:17-3.5-alpine',
      project,
    }),
    container({
      id: `id-${project}-db-dump`,
      name: `${project}-db-dump`,
      service: 'db-dump',
      image: 'example/postgres-dump:1',
      project,
    }),
  ];
}

/**
 * A typical homelab: media, photos, documents, a Nextcloud AIO, home automation and a few own
 * apps, about 50 containers. Used for the M7 coverage metric (share of cards in **Other**).
 */
export const typicalHomelab: Dockerode.ContainerInfo[] = [
  ...aioContainers(),
  ...appWithDbAndDump(),
  // media
  container({ name: 'jellyfin', image: 'lscr.io/linuxserver/jellyfin:latest', project: 'media' }),
  container({ name: 'sonarr', image: 'lscr.io/linuxserver/sonarr:latest', project: 'media' }),
  container({ name: 'radarr', image: 'lscr.io/linuxserver/radarr:latest', project: 'media' }),
  container({ name: 'prowlarr', image: 'lscr.io/linuxserver/prowlarr:latest', project: 'media' }),
  container({ name: 'qbittorrent', image: 'lscr.io/linuxserver/qbittorrent', project: 'media' }),
  // photos: Immich with its machine learning, Redis and database
  container({
    name: 'immich_server',
    service: 'immich-server',
    image: 'ghcr.io/immich-app/immich-server:release',
    project: 'immich',
  }),
  container({
    name: 'immich_machine_learning',
    service: 'immich-machine-learning',
    image: 'ghcr.io/immich-app/immich-machine-learning:release',
    project: 'immich',
  }),
  container({
    name: 'immich_redis',
    service: 'redis',
    image: 'docker.io/valkey/valkey:8-bookworm',
    project: 'immich',
  }),
  container({
    name: 'immich_postgres',
    service: 'database',
    image: 'ghcr.io/immich-app/postgres:14-vectorchord0.4.3-pgvectors0.2.0',
    project: 'immich',
  }),
  // documents: Paperless-ngx with broker, database, Gotenberg and Tika
  container({
    name: 'paperless-webserver-1',
    service: 'webserver',
    image: 'ghcr.io/paperless-ngx/paperless-ngx:latest',
    project: 'paperless',
  }),
  container({
    name: 'paperless-broker-1',
    service: 'broker',
    image: 'docker.io/library/redis:7',
    project: 'paperless',
  }),
  container({
    name: 'paperless-db-1',
    service: 'db',
    image: 'docker.io/library/postgres:16',
    project: 'paperless',
  }),
  container({
    name: 'paperless-gotenberg-1',
    service: 'gotenberg',
    image: 'docker.io/gotenberg/gotenberg:8',
    project: 'paperless',
  }),
  container({
    name: 'paperless-tika-1',
    service: 'tika',
    image: 'docker.io/apache/tika:latest',
    project: 'paperless',
  }),
  // a Git forge with its database
  container({ name: 'forgejo', image: 'codeberg.org/forgejo/forgejo:9', project: 'git' }),
  container({ name: 'forgejo-db', service: 'db', image: 'postgres:16', project: 'git' }),
  // a URL shortener with its web client and database
  container({ name: 'shlink', image: 'shlinkio/shlink:stable', project: 'links' }),
  container({
    name: 'shlink-web',
    service: 'shlink-web-client',
    image: 'shlinkio/shlink-web-client:stable',
    project: 'links',
  }),
  container({ name: 'shlink-db', service: 'db', image: 'mariadb:11', project: 'links' }),
  // notebooks (a locally built image) and diagrams
  container({ name: 'jupyterhub', image: 'jupyterhub:latest', project: 'lab' }),
  container({ name: 'drawio', image: 'jgraph/drawio:latest', project: 'tools' }),
  // chat: a Matrix homeserver and a TURN server
  container({
    name: 'continuwuity',
    image: 'forgejo.ellis.link/continuwuation/continuwuity:latest',
    project: 'chat',
  }),
  container({
    name: 'coturn',
    image: 'coturn/coturn:latest',
    project: 'chat',
    ports: [{ PrivatePort: 3478, PublicPort: 3478 }],
  }),
  // mail relay
  container({
    name: 'smtp-relay',
    image: 'boky/postfix:latest',
    project: 'mail',
    ports: [{ PrivatePort: 587, PublicPort: 587 }],
  }),
  // home automation
  container({
    name: 'homeassistant',
    image: 'ghcr.io/home-assistant/home-assistant:stable',
    project: 'home',
  }),
  container({ name: 'mosquitto', image: 'eclipse-mosquitto:2', project: 'home' }),
  container({ name: 'zigbee2mqtt', image: 'koenkk/zigbee2mqtt:latest', project: 'home' }),
  // infrastructure
  container({ name: 'traefik', image: 'traefik:v3.2', project: 'proxy' }),
  container({ name: 'authelia', image: 'authelia/authelia:4', project: 'auth' }),
  container({ name: 'authelia-redis', service: 'redis', image: 'redis:7', project: 'auth' }),
  container({ name: 'vaultwarden', image: 'vaultwarden/server:latest', project: 'security' }),
  container({ name: 'uptime-kuma', image: 'louislam/uptime-kuma:1', project: 'monitoring' }),
  container({ name: 'portainer', image: 'portainer/portainer-ce:latest', project: 'admin' }),
  container({ name: 'watchtower', image: 'nickfedor/watchtower:latest', project: 'admin' }),
  // a one-shot permissions fixer that finished
  container({
    name: 'fix-permissions',
    image: 'busybox:1.36',
    project: 'admin',
    state: 'exited',
    status: 'Exited (0) 3 hours ago',
  }),
  // own apps the knowledge base cannot know
  container({ name: 'team-api', image: 'registry.example.com/team/api:2.1', project: 'own' }),
  container({ name: 'team-web', image: 'registry.example.com/team/web:2.1', project: 'own' }),
];
