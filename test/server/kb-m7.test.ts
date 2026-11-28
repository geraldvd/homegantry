/**
 * M7 (#93) items 1 and 2: images the knowledge base missed by a naming difference, missing
 * services, and the pass over the most-pulled self-hosted images on Docker Hub it did not know.
 */
import { describe, expect, it } from 'vitest';
import { findByImage } from '../../server/knowledge-base.js';
import { loadServer } from '../helpers.js';

/** Item 1: images of services already in the knowledge base. */
const NAMING_VARIANTS: Array<[image: string, name: string]> = [
  // Nextcloud All-in-One: the master container, its web entry point, its other containers.
  ['ghcr.io/nextcloud-releases/all-in-one:latest', 'Nextcloud AIO'],
  ['nextcloud/all-in-one:latest', 'Nextcloud AIO'],
  ['ghcr.io/nextcloud-releases/aio-apache:latest', 'Nextcloud'],
  ['ghcr.io/nextcloud-releases/aio-nextcloud:latest', 'Nextcloud AIO component'],
  ['ghcr.io/nextcloud-releases/aio-imaginary:latest', 'Nextcloud AIO component'],
  ['ghcr.io/nextcloud-releases/aio-notify-push:latest', 'Nextcloud AIO component'],
  ['ghcr.io/nextcloud-releases/aio-whiteboard:latest', 'Nextcloud AIO component'],
  ['ghcr.io/nextcloud-releases/aio-talk:latest', 'Nextcloud AIO component'],
  ['ghcr.io/nextcloud-releases/aio-collabora:latest', 'Nextcloud AIO component'],
  ['ghcr.io/nextcloud-releases/aio-watchtower:latest', 'Nextcloud AIO component'],
  // PostgreSQL variants.
  ['postgis/postgis:16-3.4', 'PostgreSQL'],
  ['pgvector/pgvector:pg16', 'PostgreSQL'],
  ['ghcr.io/nextcloud-releases/aio-postgresql:latest', 'PostgreSQL'],
  ['tensorchord/pgvecto-rs:pg14-v0.2.0', 'PostgreSQL'],
  ['ghcr.io/immich-app/postgres:14-vectorchord0.4.3-pgvectors0.2.0', 'PostgreSQL'],
  ['timescale/timescaledb:latest-pg16', 'PostgreSQL'],
  ['timescale/timescaledb-ha:pg16', 'PostgreSQL'],
  // Redis variants.
  ['ghcr.io/nextcloud-releases/aio-redis:latest', 'Redis'],
];

/** Item 2: services that were missing. */
const MISSING_SERVICES: Array<[image: string, name: string]> = [
  ['jgraph/drawio:latest', 'draw.io'],
  ['jupyterhub/jupyterhub:5', 'JupyterHub'],
  ['quay.io/jupyterhub/jupyterhub:5', 'JupyterHub'],
  // A locally built image called "jupyterhub" (no namespace, no registry).
  ['jupyterhub:latest', 'JupyterHub'],
  ['shlinkio/shlink:stable', 'Shlink'],
  ['shlinkio/shlink-web-client:stable', 'Shlink Web Client'],
  ['forgejo.ellis.link/continuwuation/continuwuity:latest', 'Continuwuity'],
  ['ghcr.io/continuwuity/continuwuity:latest', 'Continuwuity'],
  ['girlbossceo/conduwuit:latest', 'conduwuit'],
  ['ghcr.io/girlbossceo/conduwuit:latest', 'conduwuit'],
  ['matrixconduit/matrix-conduit:latest', 'Conduit'],
  ['registry.gitlab.com/famedly/conduit/matrix-conduit:latest', 'Conduit'],
  ['boky/postfix:latest', 'Postfix'],
  ['juanluisbaptiste/postfix:latest', 'Postfix'],
  ['busybox:1.36', 'BusyBox'],
  ['alpine:3.20', 'Alpine Linux'],
];

/**
 * Item 2: the most-pulled self-hosted images on Docker Hub that the knowledge base did not
 * recognise (pull counts checked on Docker Hub, November 2026; listed in the M7 part 1 PR).
 */
const MOST_PULLED: Array<[image: string, name: string]> = [
  ['httpd:2.4', 'Apache HTTP Server'],
  ['registry:2', 'Docker Registry'],
  ['wordpress:6', 'WordPress'],
  ['sonarqube:community', 'SonarQube'],
  ['atmoz/sftp:latest', 'SFTP'],
  ['ghost:5', 'Ghost'],
  ['confluentinc/cp-kafka:7.7.0', 'Apache Kafka'],
  ['bitnami/kafka:3.8', 'Apache Kafka'],
  ['zookeeper:3.9', 'ZooKeeper'],
  ['mailhog/mailhog:latest', 'MailHog'],
  ['axllent/mailpit:latest', 'Mailpit'],
  ['kibana:8.15.0', 'Kibana'],
  ['docker.elastic.co/kibana/kibana:8.15.0', 'Kibana'],
  ['lscr.io/linuxserver/duckdns:latest', 'DuckDNS'],
  ['sonatype/nexus3:latest', 'Nexus Repository'],
  ['matomo:5', 'Matomo'],
  ['collabora/code:latest', 'Collabora Online'],
  ['onlyoffice/documentserver:8', 'ONLYOFFICE Docs'],
  ['dperson/samba:latest', 'Samba'],
  ['lscr.io/linuxserver/swag:latest', 'SWAG'],
  ['guacamole/guacamole:1.5.5', 'Apache Guacamole'],
  ['guacamole/guacd:1.5.5', 'Guacamole daemon'],
  ['lscr.io/linuxserver/ddclient:latest', 'ddclient'],
  // Popular images of services the knowledge base already had.
  ['coturn/coturn:latest', 'coturn'],
  ['nickfedor/watchtower:latest', 'Watchtower'],
  ['weejewel/wg-easy:latest', 'WireGuard'],
];

/** Coverage candidates from the review of #94: images of services the knowledge base already has. */
const REVIEW_CANDIDATES: Array<[image: string, name: string]> = [
  ['wurstmeister/kafka:2.13-2.8.1', 'Apache Kafka'],
  ['opensearchproject/opensearch:2', 'OpenSearch'],
  ['yandex/clickhouse-server:22', 'ClickHouse'],
  ['bitnami/mongodb-sharded:7', 'MongoDB'],
  ['quay.io/prometheus/prometheus:v2.54.1', 'Prometheus'],
  ['gethomepage/homepage:latest', 'Homepage'],
];

describe('knowledge base M7: review coverage candidates', () => {
  it.each(REVIEW_CANDIDATES)('%s is %s', (image, name) => {
    expect(findByImage(image)?.name).toBe(name);
  });
});

describe('knowledge base M7: every image of items 1–2 matches the right entry', () => {
  it.each([...NAMING_VARIANTS, ...MISSING_SERVICES, ...MOST_PULLED])('%s is %s', (image, name) => {
    expect(findByImage(image)?.name).toBe(name);
  });
});

describe('knowledge base M7: the bundle prefix only applies to infrastructure entries', () => {
  // Review of #94: `<word>-<library name>` is a bundled database or cache (aio-redis), but for an
  // app name it is usually a different product (schema-registry, php-nginx).
  it.each([
    'bitnami/schema-registry:7',
    'apicurio/apicurio-registry:3',
    'confluentinc/cp-schema-registry:7.7.0',
    'webdevops/php-nginx:8.3',
    'trafex/php-nginx:latest',
    'tiangolo/uwsgi-nginx:python3.12',
    'example/blog-ghost:1',
    'example/site-wordpress:1',
    'example/php-httpd:1',
  ])('%s is not recognised', (image) => {
    expect(findByImage(image)).toBeUndefined();
  });

  it.each([
    ['ghcr.io/nextcloud-releases/aio-redis:latest', 'Redis'],
    ['ghcr.io/nextcloud-releases/aio-postgresql:latest', 'PostgreSQL'],
    ['example/docker-redis:7', 'Redis'],
  ])('%s still matches %s', (image, name) => {
    expect(findByImage(image)?.name).toBe(name);
  });
});

describe('knowledge base M7: infrastructure and one-shot helpers stay hidden', () => {
  const base = { id: 'abc', name: 'container', state: 'running', labels: {}, ports: [] };

  it.each([
    'busybox:1.36',
    'alpine:3.20',
    'postgis/postgis:16-3.4',
    'pgvector/pgvector:pg16',
    'ghcr.io/nextcloud-releases/aio-postgresql:latest',
    'ghcr.io/nextcloud-releases/aio-redis:latest',
    'ghcr.io/nextcloud-releases/aio-imaginary:latest',
    'zookeeper:3.9',
    'bitnami/kafka:3.8',
    'guacamole/guacd:1.5.5',
  ])('%s is hidden by default', async (image) => {
    const { matchContainer } = await loadServer();
    expect(matchContainer({ ...base, image }).hidden).toBe(true);
  });

  it.each([
    'jgraph/drawio:latest',
    'shlinkio/shlink:stable',
    'ghcr.io/nextcloud-releases/all-in-one:latest',
    'ghcr.io/nextcloud-releases/aio-apache:latest',
    'boky/postfix:latest',
    'coturn/coturn:latest',
  ])('%s is shown', async (image) => {
    const { matchContainer } = await loadServer();
    expect(matchContainer({ ...base, image }).hidden).toBe(false);
  });
});
