# HomeGantry

[![CI](https://github.com/geraldvd/homegantry/actions/workflows/ci.yml/badge.svg)](https://github.com/geraldvd/homegantry/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

**A homelab dashboard that builds itself from your running Docker containers: no YAML to maintain.**

HomeGantry reads Docker (and optionally Traefik), recognises 250+ self-hosted services by their image, and shows
each one with its link, icon, health status and whether it is public, behind SSO or private. Labels and the UI are
only for exceptions. Read-only by default, one small container.

![HomeGantry in demo mode: services grouped by category with health and exposure badges](docs/public/demo-desktop.png)

<p>
  <img src="docs/public/m4-search.png" alt="Search results for 'media'" width="62%" />
  <img src="docs/public/demo-phone.png" alt="HomeGantry on a phone" width="22%" />
</p>

<sub>Screenshots from demo mode: a made-up lab with `example.com` hosts.</sub>

> **Status: pre-1.0** (latest release 0.3.0). Expect breaking changes between minor versions; see the
> [CHANGELOG](CHANGELOG.md).

## Try it in 60 seconds

**Just look** — the demo needs no Docker socket and changes nothing:

```bash
docker run --rm -p 3000:3000 -e HOMEGANTRY_DEMO=true ghcr.io/geraldvd/homegantry:latest
```

Open [http://localhost:3000](http://localhost:3000).
_Public demo: coming soon._

**On your own lab** — save as `compose.yaml` and run `docker compose up -d`:

```yaml
services:
  homegantry:
    image: ghcr.io/geraldvd/homegantry:0.3
    ports:
      - '3000:3000'
    volumes:
      - /var/run/docker.sock:/var/run/docker.sock:ro
      - homegantry_data:/data
    environment:
      - HOMEGANTRY_HOST=192.168.1.100 # your Docker host's address, for links to published ports
    restart: unless-stopped

volumes:
  homegantry_data:
```

Your containers appear at [http://localhost:3000](http://localhost:3000) without further configuration. For a
setup you keep, use the [read-only socket proxy](examples/compose.socket-proxy.yaml) instead of mounting the socket.
Needs Docker Engine 20.10+ and Compose v2; images for `linux/amd64` and `linux/arm64`.

## Features

- **Zero-config discovery** — every running Compose container, recognised from a knowledge base of 250+ services
  (name, icon, category); one small YAML file per service to add more
- **One card per app** — databases, caches, backup sidecars and the containers of apps like Nextcloud All-in-One fold
  into their app's card, with their status and a warning when one is down
- **Traefik aware** — links from router rules or the Traefik API, which also finds non-Docker services (a NAS,
  Proxmox, ...)
- **Exposure badges** — Public, SSO or Private, derived from each route's Traefik middlewares
- **Health checks** — one clear status per card (Up, Down, TLS error, Stopped), opt-out per service
- **Fast search and keyboard navigation** — `/` to search, arrows between cards, Enter to open, `?` for shortcuts
- **Grouping** — by category, Compose stack or host, with collapsible groups; usable from 360 px wide
- **Real-time** — Server-Sent Events, no polling or page refresh
- **Homepage compatible** — reads `homepage.*` labels, so you can [migrate](docs/guide/migrating-from-homepage.md)
  gradually
- **Manual services and overrides** — add anything that is not a container, rename or hide what is
- **Secure by default** — read-only unless you unlock editing; the API never returns env vars, mounts or
  secret-looking labels; HomeGantry never starts, stops or removes containers
- **Icons your way** — dashboard-icons from a CDN, your own mirror, or off (no external requests)

**What it does not do:** widgets that call service APIs, several Docker hosts, user accounts. See the
[comparison with Homepage, Homarr, Dashy, Glance and Heimdall](docs/guide/comparison.md).

## Learn more

The full documentation, with search: **<https://homegantry.com/>**. The same pages as Markdown:

- [Comparison](docs/guide/comparison.md) — how HomeGantry differs from other dashboards, and its limits
- [Migrating from Homepage](docs/guide/migrating-from-homepage.md) — label mapping, `services.yaml`, side-by-side run
- [Security model](docs/guide/security.md) — who can read and edit, socket proxy, forward auth, what the API never
  returns ([report a vulnerability](SECURITY.md))
- [Demo mode](docs/guide/demo.md) — try it without Docker, or host a public demo
- [Getting started](docs/guide/getting-started.md) · [Configuration](docs/guide/configuration.md) ·
  [Docker labels](docs/guide/docker-labels.md) · [Knowledge base](docs/guide/knowledge-base.md) ·
  [Traefik](docs/guide/traefik.md) · [Health checks](docs/guide/health-checks.md) ·
  [Using the dashboard](docs/guide/using-the-dashboard.md)
- [Deployment](docs/guide/deployment.md) · [Reverse proxy](docs/guide/reverse-proxy.md) ·
  [Releases and upgrading](docs/guide/releases.md)

## Security

HomeGantry is **read-only by default**: anyone who can open the dashboard can look, but every change (overrides,
manual services, stacks, settings) is refused until you enable editing with one of:

- `HOMEGANTRY_ADMIN_TOKEN` (at least 24 characters): click **Unlock editing** in the UI and enter it, or send it as
  `Authorization: Bearer <token>`;
- `HOMEGANTRY_AUTH_HEADER` + `HOMEGANTRY_TRUSTED_PROXIES`: let your forward-auth proxy (Authelia, Authentik, ...) tell
  HomeGantry who is signed in.

`HOMEGANTRY_READONLY=true` switches editing off completely. Details: [Security model](docs/guide/security.md). To
report a vulnerability, see [SECURITY.md](SECURITY.md).

## Configuration

| Variable                     | Default      | Description                                                    |
| ---------------------------- | ------------ | -------------------------------------------------------------- |
| `HOMEGANTRY_HOST`            | _(empty)_    | Host/IP for building service URLs (e.g. `192.168.1.100`)       |
| `HOMEGANTRY_TITLE`           | `HomeGantry` | Dashboard title                                                |
| `HOMEGANTRY_POLL_INTERVAL`   | `60`         | Seconds between full Docker rescans                            |
| `HOMEGANTRY_SHOW_STOPPED`    | `false`      | Show stopped containers                                        |
| `HOMEGANTRY_HOMEPAGE_COMPAT` | `true`       | Read `homepage.*` Docker labels                                |
| `HOMEGANTRY_EXCLUDE_SELF`    | `true`       | Hide the HomeGantry container                                  |
| `HOMEGANTRY_COMPOSE_ONLY`    | `true`       | Only show containers from Compose projects                     |
| `HOMEGANTRY_ICON_SOURCE`     | `cdn`        | Icons: `cdn`, a self-hosted base URL, or `off`                 |
| `HOMEGANTRY_ADMIN_TOKEN`     | _(empty)_    | Token that unlocks editing (≥ 24 characters)                   |
| `HOMEGANTRY_AUTH_HEADER`     | _(empty)_    | Forward-auth header that allows editing (e.g. `Remote-User`)   |
| `HOMEGANTRY_TRUSTED_PROXIES` | _(empty)_    | IPs/CIDRs of the proxy allowed to set that header              |
| `HOMEGANTRY_READONLY`        | `false`      | Disable editing completely                                     |
| `HOMEGANTRY_TRAEFIK_API_URL` | _(empty)_    | Traefik API for discovery (e.g. `http://traefik:8080`)         |
| `HOMEGANTRY_EXPOSURE_MAP`    | _(empty)_    | Middleware-to-exposure mapping (`my-sso=sso,office-*=private`) |
| `HOMEGANTRY_HEALTHCHECK`     | `true`       | HTTP health checks                                             |
| `HOMEGANTRY_DEMO`            | `false`      | Demo mode: made-up lab, no Docker or Traefik, read-only        |

All options: [configuration reference](docs/guide/configuration.md).

### Image tags

| Tag                    | What it is                                                                     |
| ---------------------- | ------------------------------------------------------------------------------ |
| `0.3` (recommended)    | The newest `0.3.x` release: fixes, no breaking changes. Pin this one.          |
| `0.3.0`                | Exactly that release.                                                          |
| `latest`               | The newest release. Moves only on a release, never on a plain merge to `main`. |
| `main`, `sha-<commit>` | Development builds of `main`. Not for production.                              |

Each [GitHub release](https://github.com/geraldvd/homegantry/releases) has its notes and the SBOM of its image;
every image is scanned for known vulnerabilities and carries SBOM and provenance attestations. Details:
[Releases and upgrading](docs/guide/releases.md).

## Docker labels

Labels are optional overrides:

```yaml
labels:
  homegantry.name: 'My Service'
  homegantry.icon: 'plex'
  homegantry.url: 'https://plex.example.com'
  homegantry.category: 'Media'
```

Homepage labels (`homepage.name`, `homepage.href`, ...) are read too. See [Docker labels](docs/guide/docker-labels.md).

## Development

```bash
git clone https://github.com/geraldvd/homegantry.git
cd homegantry
npm install
npm run dev
```

This starts the Express backend and the Vite dev server (`http://localhost:5173`, hot reload). No Docker?
`npm run dev:fixture` serves the example lab. Checks: `npm run typecheck`, `npm run lint`, `npm test`,
`npm run build`. See [CONTRIBUTING.md](CONTRIBUTING.md); the project's direction is in
[MISSION.md](docs/MISSION.md) and its decisions in [DECISIONS.md](docs/DECISIONS.md).

## License

[MIT](LICENSE)
