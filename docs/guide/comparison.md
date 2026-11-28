# Comparison

How HomeGantry differs from other self-hosted dashboards, and what it does not do. Every row about another project
comes from that project's own README or documentation (linked below); please
[open an issue](https://github.com/geraldvd/homegantry/issues) if something is wrong or out of date.

**Checked on 2026-11-28** against: Homepage v2.8.0, Homarr v2.14.0, Dashy 4.10.0, Glance v0.8.8, Heimdall v2.8.4
(the latest releases on that day). These projects change quickly; check their docs for the current state.

## In short

- **HomeGantry** builds the dashboard from what is running: it reads Docker (and optionally Traefik) and recognises
  services from a built-in knowledge base. You configure exceptions, not the dashboard. It is deliberately small:
  no widgets that call service APIs, one Docker host, read-only towards Docker.
- **Homepage** and **Glance** are configured in YAML and can add services from Docker labels you put on your
  containers; both have many widgets (Homepage: over 100 service integrations).
- **Homarr**, **Dashy** and **Heimdall** are configured mostly in the web UI (Dashy also in one YAML file). Homarr
  has users, groups and SSO and a Docker integration that can also start and stop containers.

If you want rich widgets (download queues, media stats, weather, calendars) or several Docker hosts on one page,
HomeGantry is not the right tool today; Homepage, Homarr, Dashy and Glance are.

## Feature comparison

|                                   | HomeGantry                                                                               | Homepage                                                                                                         | Homarr                                                                          | Dashy                                                                                 | Glance                                                                                         | Heimdall                                                           |
| --------------------------------- | ---------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| **Configuration**                 | None needed; labels or UI for overrides                                                  | YAML files, or Docker labels [¹](#sources)                                                                       | Web UI (drag and drop), stored in a database [²](#sources)                      | One YAML file, or the web UI [³](#sources)                                            | YAML files [⁴](#sources)                                                                       | Web UI, SQLite [⁵](#sources)                                       |
| **Docker discovery**              | Every running container (Compose projects by default), no labels needed                  | Containers that have `homepage.*` labels [¹](#sources)                                                           | Lists containers; you pick which become apps and enter their URLs [²](#sources) | Not documented                                                                        | `docker-containers` widget lists all containers; `glance.*` labels for name, URL [⁴](#sources) | Not documented                                                     |
| **Recognises services by image**  | Yes, knowledge base of 200+ services (name, icon, category)                              | No                                                                                                               | No                                                                              | No                                                                                    | No                                                                                             | Pick from a list of ~670 known apps when you add one [⁵](#sources) |
| **Reverse-proxy discovery**       | Traefik router labels or the Traefik API (also non-Docker routers)                       | Kubernetes Ingress, Traefik IngressRoute (needs an `href` annotation); Traefik widget shows counts [¹](#sources) | Not documented for Traefik                                                      | Not documented                                                                        | Not documented                                                                                 | Not documented                                                     |
| **Exposure badges**               | Public / SSO / Private / Unknown from Traefik middlewares (Traefik only, see [#26][i26]) | No                                                                                                               | No                                                                              | No                                                                                    | No                                                                                             | No                                                                 |
| **Status / health checks**        | HTTP check for every service with a URL, on by default                                   | Opt-in per service: `siteMonitor` (HTTP) or `ping` (ICMP), container status [¹](#sources)                        | Per app status check [²](#sources)                                              | Opt-in HTTP status check and ICMP ping [³](#sources)                                  | `monitor` widget (HTTP) [⁴](#sources)                                                          | Not documented                                                     |
| **Access control / editing**      | Read-only by default; edits need an admin token or a trusted forward-auth header         | Config is files; since v2.0 an optional password or OIDC gate for the whole site [¹](#sources)                   | Users, permissions and groups; credentials, LDAP or OIDC [²](#sources)          | Built-in users with guest/read-only access; Keycloak, OIDC, header auth [³](#sources) | Optional username/password [⁴](#sources)                                                       | Not described in the README                                        |
| **Widgets with API integrations** | No (non-goal)                                                                            | Yes, "over 100 service integrations" [¹](#sources)                                                               | Yes, about 50 integrations documented [²](#sources)                             | Yes, many widgets [³](#sources)                                                       | Yes, many widgets (feeds, weather, markets, ...) [⁴](#sources)                                 | "Enhanced apps" show live stats from an app's API [⁵](#sources)    |
| **Several Docker hosts**          | No, one host (non-goal for now)                                                          | Yes, several named instances [¹](#sources)                                                                       | Yes, lists of hosts/sockets [²](#sources)                                       | n/a                                                                                   | One socket per widget [⁴](#sources)                                                            | n/a                                                                |
| **Container control**             | Never (read-only)                                                                        | No                                                                                                               | Start, stop, restart, remove [²](#sources)                                      | No                                                                                    | No                                                                                             | No                                                                 |
| **Stack**                         | Node.js (Express) + React, MIT                                                           | JavaScript, GPL-3.0                                                                                              | TypeScript, Apache-2.0                                                          | Vue, MIT                                                                              | Go, AGPL-3.0                                                                                   | PHP, MIT                                                           |

[i26]: https://github.com/geraldvd/homegantry/issues/26

**Resources.** We have not measured the other projects and do not compare numbers. What they state themselves:
Glance: "Low memory usage … Single <20mb binary"; Dashy: "256MB of memory should be more than enough"; Homarr:
"Compatible with any major consumer hardware (x86, Raspberry Pi, old laptops, ...)". HomeGantry is one Node.js
container with five runtime dependencies and no database.

## What HomeGantry does not do

- **No widgets that call service APIs** (download queues, media stats, weather, calendars). Cards show a link, a
  description, a status and an exposure badge. This is a [non-goal](https://github.com/geraldvd/homegantry/blob/main/docs/MISSION.md#non-goals-for-now)
  to keep it small and keep credentials out of it.
- **One Docker host.** Multi-host agents are a non-goal for now; services on other machines can be added through
  Traefik discovery or as manual services.
- **Exposure badges need Traefik.** Caddy, Nginx Proxy Manager and others are not read yet
  ([#26](https://github.com/geraldvd/homegantry/issues/26)); without Traefik there are no badges.
- **No user accounts or roles.** One editor level (admin token or forward-auth header); everyone who can open the
  page can see the dashboard, so put it behind your proxy's login if the list of services is sensitive.
- **No bookmarks, search engines or information widgets** like Homepage's `bookmarks.yaml` and `widgets.yaml`.
- **No container control** (start/stop/remove): HomeGantry observes, it does not control.
- **Young project.** Pre-1.0 (first release 0.2.0 on 2026-11-28); expect breaking changes between minor versions.

Coming from Homepage? See [Migrating from Homepage](/guide/migrating-from-homepage): HomeGantry reads the common
`homepage.*` labels, so the two can run side by side.

## Sources

1. **Homepage** — [README](https://github.com/gethomepage/homepage) ("Easily configured via YAML files or through
   docker label discovery", "Over 100 service integrations"),
   [Docker configuration](https://gethomepage.dev/configs/docker/) (label discovery, several instances, Swarm),
   [Kubernetes](https://gethomepage.dev/configs/kubernetes/) (Ingress and IngressRoute discovery),
   [Services](https://gethomepage.dev/configs/services/) (`siteMonitor`, `ping`),
   [Traefik widget](https://gethomepage.dev/widgets/services/traefik/),
   [Installation](https://gethomepage.dev/installation/) (authorization gate since v2.0, `HOMEPAGE_ALLOWED_HOSTS`).
2. **Homarr** — [README](https://github.com/homarr-labs/homarr) ("no YAML involved", drag and drop, SSO),
   [Docker integration](https://homarr.dev/docs/integrations/docker),
   [Environment variables](https://homarr.dev/docs/advanced/environment-variables) (database, Docker hosts),
   [Single sign-on](https://homarr.dev/docs/advanced/single-sign-on), [App widget](https://homarr.dev/docs/widgets/app).
3. **Dashy** — [README](https://github.com/Lissy93/dashy) (YAML or UI configuration, status indicators, system
   requirements), [Authentication](https://github.com/Lissy93/dashy/blob/master/docs/authentication.md).
4. **Glance** — [README](https://github.com/glanceapp/glance),
   [Configuration](https://github.com/glanceapp/glance/blob/main/docs/configuration.md) (YAML, `docker-containers`
   and `monitor` widgets, `auth`).
5. **Heimdall** — [README](https://github.com/linuxserver/Heimdall) (enhanced apps, SQLite),
   [app list](https://apps.heimdall.site/).

Licenses, languages and release versions are from each project's GitHub repository on the same day.
