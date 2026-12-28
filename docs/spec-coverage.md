# Spec coverage

Which test guards which rule of the specs in `openspec/specs/`. State: version 0.5.3 plus the changes `keep-edits-and-stay-hidden` and `visitor-view-and-badges`. Checked by reading the tests, not by their names.

- **Tested**: the rule and its scenarios have tests, and no gap was found.
- **Partly tested**: the main rule has a test; what is missing is named.
- **Proven by breaking it**: the code was broken on purpose in one or more places of this requirement, a test listed here failed,
  and the code was restored. It proves that spot, not every detail.

| Requirements | Tested | Partly tested | No test | Proven by breaking it |
| ------------ | ------ | ------------- | ------- | --------------------- |
| 53           | 40     | 13            | 0       | 52                    |

## Missing tests, worst first

Ordered by the damage when it breaks and nobody notices. "Tried" means: the code was broken this way and every related test stayed green.

1. **The admin token is never logged** (access-and-safety). Tried.
2. **The default limits of 10 wrong tokens and 120 changes** (access-and-safety). Tried with 10,000 and 120,000.
3. **The page follows live changes** (saved-settings, discovery-and-matching). Tried: a page that ignores removed services, settings or stacks
   keeps every test green.
4. **`HOMEGANTRY_EXPOSURE_MAP`: first match first, and names with the provider** (health-and-exposure). Tried. The badge would be wrong for owners who rely on the order.
5. **Docker closing the event stream leads to a reconnect** (discovery-and-matching). Tried. Changes would arrive only with the regular scan.
6. **Two containers that name each other keep a card** (discovery-and-matching). Tried. Both would disappear.
7. **Services in a hidden stack are not checked** (health-and-exposure). Tried.
8. **A server error on the light request leads to a normal one** (health-and-exposure). Tried. Working services would be called down.
9. **Secret-looking labels are dropped when read** (access-and-safety). Tried. A second line of defence: the fixed list of fields still holds.
10. **A save refused with 401 makes the browser forget the token** (access-and-safety). Tried.
11. **HomeGantry only lists and listens** (access-and-safety). The type in `server/docker.ts` allows just these two calls, so the type check helps.
12. **An internal Traefik service on a normal host name gets no card** (discovery-and-matching). Tried.
13. **The server contacts nothing but Docker, Traefik and the checked addresses** (access-and-safety). Only tested for demo mode.
14. **The page connects again, and services added by hand stay during an outage** (discovery-and-matching).

## access-and-safety

### Read-only until enabled

Tested, proven by breaking it.

- `test/server/auth.test.ts`: `rejected without any auth configured (403)`
- `test/server/auth.test.ts`: `READONLY rejects even a correct token and header (403)`
- `test/server/auth.test.ts`: `a token shorter than 24 characters is refused (token auth stays off)`
- `test/server/security.test.ts`: `securitySummary reports a short token, a header without proxies and bad CIDRs`

### Admin token

Partly tested, proven by breaking it.

- `test/server/auth.test.ts`: `accepted with the correct token`
- `test/server/auth.test.ts`: `rejected with a wrong token (401)`
- `test/client/app.test.tsx`: `unlocks with the correct token, stores it for the session and sends it on edits`
- `test/client/app.test.tsx`: `drops a stale stored token and falls back to read-only`
- **No test** for the browser forgetting the token when a save is refused while the page is open, and the token also being kept beyond the tab.

### Login header only from trusted proxies

Tested, proven by breaking it.

- `test/server/auth.test.ts`: `accepted with the auth header from a trusted proxy`
- `test/server/auth.test.ts`: `header ignored from an untrusted IP (401)`
- `test/server/auth.test.ts`: `the header is ignored when no trusted proxies are configured`
- `test/server/auth.test.ts`: `an empty auth header value is not enough`

### Checked before anything happens

Tested, proven by breaking it.

- `test/server/auth.test.ts`: `a rejected request does not change anything`
- `test/server/auth.test.ts`: `unknown mutating /api paths are rejected too`
- `test/server/security.test.ts`: `does not parse the body of an unauthorised request`

### Other websites are kept out

Tested, proven by breaking it.

- `test/server/security.test.ts`: `rejects a cross-origin write even with a valid token`
- `test/server/security.test.ts`: `falls back to the Referer header`
- `test/server/security.test.ts`: `rejects the opaque "null" origin`
- `test/server/security.test.ts`: `lets a configured origin pass the same-origin check on writes`
- `test/server/security.test.ts`: `is off by default`

### Guessing and flooding are limited

Partly tested, proven by breaking it.

- `test/server/security.test.ts`: `blocks a client after too many failed token attempts, even with the right token`
- `test/server/security.test.ts`: `limits mutating requests per client IP with 429 + Retry-After`
- `test/server/security.test.ts`: `clientIp uses X-Forwarded-For only behind a trusted proxy`
- **No test** for the numbers 10 and 120: the tests set their own limits, and 10,000 wrong tokens as the default goes unnoticed.

### Visitors do not get hidden services

Tested, proven by breaking it.

- `test/server/sse-visibility.test.ts`: `tells clients to drop a service that becomes hidden, without sending its data`
- `test/server/sse-visibility.test.ts`: `does not reveal the removal of a service this client was never shown`
- `test/server/sse-visibility.test.ts`: `does not send updates for services in an invisible stack`
- `test/server/auth.test.ts`: `anonymous: 401 when editing is enabled, and nothing is listed`
- `test/server/auth.test.ts`: `anonymous /api/services still works and leaves hidden services out`
- `test/server/icons-coverage.test.ts`: `is 401 without a token when editing is enabled`
- `test/server/visitor-list.test.ts`: `leaves out the services of a hidden stack`
- `test/server/visitor-list.test.ts`: `does not name a hidden container as a helper of its app`
- `test/server/visitor-stacks.test.ts`: `names a hidden stack to editors only`
- `test/server/visitor-stacks.test.ts`: `refuses a wrong token and counts it as a guess`
- `test/server/visitor-stacks.test.ts`: `is not on the card in the list`
- `test/server/visitor-stacks.test.ts`: `leaves an open dashboard when its stack is hidden, and comes back`
- `test/server/visitor-stacks.test.ts`: `gives no sign when it stops`
- `test/server/saved-files.test.ts`: `visitors do not get the notices`

### Only known fields leave the server

Partly tested, proven by breaking it.

- `test/server/no-secrets.test.ts`: `GET /api/services returns only allow-listed fields`
- `test/server/no-secrets.test.ts`: `SSE initial_state and service_updated carry the same sanitised data`
- `test/server/sanitize.test.ts`: `returns only allow-listed fields, also for nested container info`
- `test/server/traefik.test.ts`: `never returns credentials or middleware configuration via REST or SSE`
- **No test** for dropping secret-looking labels as soon as they are read: "strips secret-looking labels before they are stored for re-matching" stays green without it, because it looks only at what is sent.

### Only safe links

Tested, proven by breaking it.

- `test/server/urls.test.ts`: `filters a javascript: URL from a label in REST and SSE`
- `test/server/urls.test.ts`: `strips userinfo from a label URL in REST and SSE`
- `test/server/urls.test.ts`: `filters a pre-M1 stored override`
- `test/server/urls.test.ts`: `filters a pre-M1 stored manual service`

### Secrets stay out of the logs

Partly tested, proven by breaking it.

- `test/server/traefik.test.ts`: `accepts credentials embedded in the URL and never logs them`
- `test/server/traefik.test.ts`: `never returns credentials or middleware configuration via REST or SSE`
- `test/server/traefik.test.ts`: `does not follow redirects with credentials`
- `test/server/health.test.ts`: `never logs userinfo, query strings or credentials`
- **No test** for the admin token: writing it to the log at start goes unnoticed.

### HomeGantry only observes

Partly tested.

- `test/server/docker.test.ts`: `startWatching scans, subscribes to container events and rescans on events`
- **No test** for the addresses the server contacts, or a direct test of what it asks Docker. The pretend Docker in the tests knows only "list" and "events", so any other call fails there, but only on a path that a test runs.

### The browser is told to be strict

Tested, proven by breaking it.

- `test/server/security.test.ts`: `are set on API responses and the SPA`
- `test/server/icons-coverage.test.ts`: `leaves no external source in the CSP`
- `test/server/icons-coverage.test.ts`: `an invalid value (not a url) fails closed`
- `test/server/icons-coverage.test.ts`: `drops explicit icon URLs from REST, keeps slugs`
- `test/client/icons.test.tsx`: `renders no image and no URL when the source is off`

### Demo mode is safe in public

Tested, proven by breaking it.

- `test/server/demo.test.ts`: `never creates a Docker client, calls the Traefik API or sends a health check`
- `test/server/demo.test.ts`: `refuses every write, even with a valid token or auth header`
- `test/server/demo.test.ts`: `keeps stores in memory only: nothing is written to or read from the data directory`

### Yes and no are never guessed

Tested, proven by breaking it.

- `test/server/config-storage.test.ts`: the tests for each yes/no option
- `test/server/startup.test.ts`: `stops with a message that names every wrong option, without its value`
- `test/server/hidden-label.test.ts`: `homegantry.healthcheck is off for every way to write no`

### Editors can show hidden services again

Tested, proven by breaking it.

- `test/client/hidden-services.test.tsx`: `names each hidden service with its container, by name`
- `test/client/hidden-services.test.tsx`: `Show saves it, takes it off the list and moves the focus to the next one`
- `test/client/hidden-services.test.tsx`: `says so when it could not be saved, and keeps it in the list`
- `test/client/hidden-services.test.tsx`: `a visitor gets no list and no notices, and the page does not ask for them`
- `test/client/stack-settings.test.tsx`: `a stack stays in the settings when it is hidden, and can be shown again`

## discovery-and-matching

### Cards follow Docker

Partly tested, proven by breaking it.

- `test/server/docker.test.ts`: `emits service_updated for new/changed and service_removed for gone containers`
- `test/server/docker.test.ts`: `lists all containers but shows only running ones by default`
- `test/server/docker.test.ts`: `skips non-Compose containers by default, keeps them with HOMEGANTRY_COMPOSE_ONLY=false`
- `test/server/docker.test.ts`: `startWatching scans, subscribes to container events and rescans on events`
- **No test** for the browser: a page that ignores "service removed" keeps every test green.

### Left out on purpose

Tested, proven by breaking it.

- `test/server/docker.test.ts`: `excludes itself (homegantry image or homegantry.exclude label) by default`
- `test/server/hidden-label.test.ts`: `homegantry.hidden=%j`
- `test/server/hidden-label.test.ts`: `homegantry.hidden works with HOMEGANTRY_EXCLUDE_SELF=false`
- `test/server/hidden-label.test.ts`: `an edit does not bring it back`
- `test/server/hidden-label.test.ts`: `homegantry.exclude reads the same values`
- `test/server/hidden-label.test.ts`: `%s=false changes nothing`

### Recognising a service

Tested, proven by breaking it.

- `test/server/matcher.test.ts`: `matches registry-prefixed image ghcr.io/linuxserver/sonarr:latest`
- `test/server/matcher.test.ts`: `does not match the look-alike example/redis-exporter:1 (#13 c)`
- `test/server/matcher.test.ts`: `prefers the compose service name over the image`
- `test/server/matcher.test.ts`: `falls back to the container name and category Other for unknown images`

### The owner wins

Tested, proven by breaking it.

- `test/server/matcher.test.ts`: `a stored override still beats every label`
- `test/server/matcher.test.ts`: `homegantry.icon beats homepage.icon when no name label is set (#13 a)`
- `test/server/matcher.test.ts`: `homegantry.category beats the knowledge base (#13 d)`
- `test/server/matcher.test.ts`: `homegantry.name skips the knowledge base entirely`
- `test/server/matcher.test.ts`: `homegantry.description alone is ignored`
- `test/server/matcher.test.ts`: `ignores homepage.* labels when HOMEGANTRY_HOMEPAGE_COMPAT=false`

### The right link

Tested, proven by breaking it.

- `test/server/matcher.test.ts`: `homegantry.url beats homepage.href beats Traefik`
- `test/server/matcher.test.ts`: `Traefik beats the published port`
- `test/server/traefik.test.ts`: `explicit URL labels beat Traefik`
- `test/server/matcher.test.ts`: `applies stored overrides by container id, then by name`
- `test/server/traefik.test.ts`: ``!Host(`x.example.com`) && Host(`a.example.com`)``
- `test/server/traefik.test.ts`: ``finds no host in HostRegexp(`.+`)``
- `test/server/non-http-ports.test.ts`: `never links a UDP port and does not check it`
- `test/server/non-http-ports.test.ts`: `skips non-HTTP ports and links the first web port (SMTP 1025 + web UI 8025)`
- `test/server/matcher.test.ts`: `uses HOMEGANTRY_HOST for the published-port URL`
- `test/server/traefik.test.ts`: `builds http URLs with a path for non-TLS routers`

### Databases and the like are hidden

Tested, proven by breaking it.

- `test/server/matcher.test.ts`: `auto-hides postgres:16`
- `test/server/matcher.test.ts`: `does not auto-hide when homegantry.name is set`
- `test/server/matcher.test.ts`: `an explicit hidden=false override un-hides an infrastructure service`
- `test/server/helpers.test.ts`: `a project without a recognised app folds nothing`

### Helpers fold into their app

Tested, proven by breaking it.

- `test/server/helpers.test.ts`: `app + PostGIS database + db-dump sidecar render as one card`
- `test/server/helpers.test.ts`: `a project with two apps folds nothing`
- `test/server/helpers.test.ts`: `renders as one Nextcloud card in Storage with "+N helpers"`
- `test/server/helpers.test.ts`: `keeps a stopped helper with its app even when stopped containers are not shown`
- `test/server/helpers.test.ts`: `lists each helper with its status; a stopped helper puts a warning on the app, not Down`

### The owner decides about helpers

Partly tested, proven by breaking it.

- `test/server/helpers.test.ts`: `the override beats the label`
- `test/server/helpers.test.ts`: `homegantry.partof=<compose service> attaches within the project`
- `test/server/helpers.test.ts`: `homegantry.partof=none keeps a separate card (and the label is shown to the edit dialog)`
- `test/server/helpers.test.ts`: `an unknown partof target folds nothing`
- `test/server/helpers.test.ts`: `"Show helpers as separate cards" (default off) shows every container as before`
- **No test** for two containers that name each other: letting both disappear goes unnoticed.

### Helpers go with a hidden app

Tested, proven by breaking it.

- `test/server/hidden-app-helpers.test.ts`: `hides its helper, also on an open dashboard, until it is shown again`
- `test/server/hidden-app-helpers.test.ts`: `keeps a container that always has its own card`
- `test/server/hidden-app-helpers.test.ts`: `does not move its helper to the card of another copy`
- `test/server/hidden-app-helpers.test.ts`: `keeps its helpers hidden when the app is scaled or run once more`
- `test/server/hidden-app-helpers.test.ts`: `that ran once leaves the helpers of the visible app alone`
- `test/server/hidden-app-helpers.test.ts`: `that is stopped keeps it in the list for editors while a helper runs`
- `test/server/hidden-app-helpers.test.ts`: `goes with the app through several others, in any order`
- `test/server/hidden-app-helpers.test.ts`: `%s: takes its helper along`
- `test/server/hidden-app-helpers.test.ts`: `in another project does not take the helper of a visible app`

### Services only Traefik knows

Partly tested, proven by breaking it.

- `test/server/traefik.test.ts`: `shows one service per backend and the loosest exposure of its routers`
- `test/server/traefik.test.ts`: `merges Docker-provider routers with their container (no duplicates)`
- `test/server/traefik.test.ts`: `ignores a Docker router without a running container`
- `test/server/traefik.test.ts`: `skips disabled routers and routers of disabled services`
- `test/server/traefik.test.ts`: `removes a standalone service when its router disappears`
- **No test** for an internal Traefik service on a route with a normal host name.

### An outage does not empty the dashboard

Partly tested, proven by breaking it.

- `test/server/docker.test.ts`: `marks Docker disconnected and keeps the previous services when a scan fails`
- `test/server/docker.test.ts`: `reconnects to the event stream with backoff after an error`
- `test/server/traefik.test.ts`: `falls back to Docker on HTTP 500 with one log line`
- `test/server/traefik.test.ts`: `times out on an API that never answers`
- `test/server/traefik.test.ts`: `drops Traefik data while down and recovers afterwards`
- **No test** for reconnecting when Docker closes the event stream without an error, as a restart does; the browser connecting again; services added by hand during an outage.

## health-and-exposure

### Up means it answers

Tested, proven by breaking it.

- `test/server/health.test.ts`: `HTTP 401 is up`
- `test/server/health.test.ts`: `HTTP 404 is up`
- `test/server/health.test.ts`: `does not follow redirects`

### Down means it does not

Partly tested, proven by breaking it.

- `test/server/health.test.ts`: `HTTP 503 is down`
- `test/server/health.test.ts`: `reports a timeout`
- `test/server/health.test.ts`: `reports a refused connection`
- `test/server/health.test.ts`: `falls back to GET when HEAD is not allowed`
- `test/server/health.test.ts`: `falls back to GET when HEAD breaks the server`
- **No test** for the second try when only the light request gets a server error (500 and above).

### Unknown is not down

Tested, proven by breaking it.

- `test/server/health.test.ts`: `reports a TLS error as such`
- `test/server/health.test.ts`: `does not probe the synthesised localhost URL and shows no badge`

### Ports without a website

Tested, proven by breaking it.

- `test/server/non-http-ports.test.ts`: `a TURN/SMTP container that accepts TCP connections is Up, not Down`
- `test/server/non-http-ports.test.ts`: `a closed TCP port is Down (unreachable), from a TCP check`
- `test/server/non-http-ports.test.ts`: `a UDP-only TURN port gets no check at all`
- `test/server/non-http-ports.test.ts`: `without HOMEGANTRY_HOST there is no TCP check (localhost is HomeGantry itself)`

### Not everything is checked

Partly tested, proven by breaking it.

- `test/server/health.test.ts`: `skips stopped containers, hidden services and services without a URL`
- `test/server/m4-api.test.ts`: `healthcheck: false stops probing a service and drops its result at once`
- `test/server/m4-api.test.ts`: `healthcheck: true in an override beats the homegantry.healthcheck=false label`
- `test/server/helpers.test.ts`: `sends no check to a folded helper, even with a URL label`
- `test/server/health.test.ts`: `honours the homegantry.healthcheck.url label`
- `test/server/health.test.ts`: `ignores the unsafe health URL javascript:alert(1)`
- `test/server/health.test.ts`: `HOMEGANTRY_HEALTHCHECK=false turns checks off`
- **No test** for services in a hidden stack: checking them anyway goes unnoticed.

### A check tells little

Tested, proven by breaking it.

- `test/server/health.test.ts`: `sends no credentials from the URL`
- `test/server/health.test.ts`: `drops unexpected fields from a health result`

### Checks stay modest

Tested, proven by breaking it.

- `test/server/health.test.ts`: `limits concurrency`
- `test/server/health.test.ts`: `does not overlap runs on the interval and stops cleanly`
- `test/server/m4-api.test.ts`: `re-announces an unchanged result at most every 30 seconds`
- `test/server/m4-api.test.ts`: `pushes the new checkedAt over SSE`

### One status per card

Tested, proven by breaking it.

- `test/client/view-logic.test.ts`: `a stopped container is "Stopped", whatever the last health result was`
- `test/client/view-logic.test.ts`: `a running container with a failed check is "Down" and says the container runs`
- `test/client/view-logic.test.ts`: `a running container without a result is "Running"`
- `test/client/view-logic.test.ts`: `a health result decides for Traefik and manual services; without one there is no status`

### Exposure of one route

Tested, proven by breaking it.

- `test/server/exposure.test.ts`: `the strictest middleware wins`
- `test/server/exposure.test.ts`: `an unrecognised middleware gives unknown`
- `test/server/exposure.test.ts`: `a middleware Traefik did not report gives unknown`
- `test/server/exposure.test.ts`: `middlewares that do not restrict access keep a router public`
- `test/server/exposure.test.ts`: `follows a chain, resolving members against the chain provider`
- `test/server/exposure-types.test.ts`: `%s (%s) is public`
- `test/server/exposure-types.test.ts`: `a group is judged by its members`

### An open address list is public

Tested, proven by breaking it.

- `test/server/exposure-types.test.ts`: `%j lets everybody in: public`
- `test/server/exposure-types.test.ts`: `%j does not: private`
- `test/server/exposure-types.test.ts`: `with addresses that cannot be read (%j) is unknown, whatever its name`
- `test/server/exposure-types.test.ts`: `for everybody next to a login leaves the login`

### The most open route decides

Tested, proven by breaking it.

- `test/server/traefik.test.ts`: `shows one service per backend and the loosest exposure of its routers`
- `test/server/traefik.test.ts`: ``standalone service with an open PathPrefix(`/app`) router is public``
- `test/server/traefik.test.ts`: ``an open file router PathPrefix(`/app`) on a Docker service makes the container public``
- `test/server/traefik.test.ts`: `does not mix up equally named services of different providers`

### Redirecting routes

Tested, proven by breaking it.

- `test/server/traefik.test.ts`: `keeps ignoring an HTTP-only router that redirects to https`
- `test/server/traefik.test.ts`: `counts a TLS router with redirectScheme https (no false SSO)`

### The owner can correct the classification

Partly tested, proven by breaking it.

- `test/server/exposure.test.ts`: `takes precedence over the defaults and the type`
- `test/server/exposure.test.ts`: `maps exact names and globs, ignoring case and the provider`
- `test/server/exposure.test.ts`: `skips invalid entries with a warning that does not crash`
- `test/server/exposure.test.ts`: `accepts 'vpn-only' in HOMEGANTRY_EXPOSURE_MAP as 'private'`
- `test/server/exposure-types.test.ts`: `the map of the owner still wins`
- **No test** for "first match first" and a pattern with the provider in the name: both were broken without a test noticing.

### No badge without knowledge

Tested, proven by breaking it.

- `test/server/traefik.test.ts`: `drops Traefik data while down and recovers afterwards`
- `test/server/traefik.test.ts`: `stays Docker-only without HOMEGANTRY_TRAEFIK_API_URL`
- `test/client/badges.test.tsx`: `is absent without Traefik data`

### A helper does not hide behind its app

Tested, proven by breaking it.

- `test/server/helper-exposure.test.ts`: `is in the list and the live updates, only for a helper with a route`
- `test/server/helper-exposure.test.ts`: `is absent without the Traefik API`
- `test/client/helper-exposure.test.tsx`: `names every helper that is less protected and shows the most open one`
- `test/client/helper-exposure.test.tsx`: `each helper in the list has its own badge`

## saved-settings

### Changes survive a restart

Tested, proven by breaking it.

- `test/server/config-storage.test.ts`: `loads existing JSON files from the data directory`
- `test/server/routes.test.ts`: `persists overrides to the data directory`
- `test/server/routes.test.ts`: `PATCH merges, persists and emits settings_updated`
- `test/server/saved-files.test.ts`: `edits and manual services are back`

### A save is all or nothing

Tested, proven by breaking it.

- `test/server/saved-files.test.ts`: `a save that stops halfway leaves the old file complete`

### A failed save is not called saved

Tested, proven by breaking it.

- `test/server/saved-files.test.ts`: `a failed save is an error without a path, and HomeGantry keeps running`
- `test/server/saved-files.test.ts`: `without a copy a save is refused; it works once the copy can be made`
- `test/server/saved-files.test.ts`: `does not write over a file that was repaired while HomeGantry runs`
- `test/server/override-keys.test.ts`: `a refused edit changes nothing`
- Doubt 5: manual services and stacks still look changed after a failed save.

### Only what was changed is kept

Tested, proven by breaking it.

- `test/client/m4-ux.test.tsx`: `only sends the fields that changed`
- `test/client/m4-ux.test.tsx`: `saving an unchanged dialog stores nothing`
- `test/client/m4-ux.test.tsx`: `#31 clearing the URL sends an explicit reset (null)`
- `test/server/m4-api.test.ts`: `url: null drops the stored URL and returns to the auto-detected one`
- `test/server/m4-api.test.ts`: `removes the override entry when its last field is reset`
- `test/server/m4-api.test.ts`: `turning checks back on removes the override field instead of storing true`

### Nonsense is refused

Tested, proven by breaking it.

- `test/server/validation.test.ts`: `returns 400 with the failing fields`
- `test/server/validation.test.ts`: `rejects unknown field`
- `test/server/validation.test.ts`: `rejects javascript: URL`
- `test/server/validation.test.ts`: `cannot pollute the object prototype via __proto__`
- `test/server/security.test.ts`: `rejects malformed JSON with a JSON 400 (no stack trace)`

### Files from older versions keep working

Tested, proven by breaking it.

- `test/server/sanitize.test.ts`: `keeps only known settings fields`
- `test/server/urls.test.ts`: `filters a pre-M1 stored override`
- `test/server/urls.test.ts`: `filters a pre-M1 stored manual service`
- `test/client/view-logic.test.ts`: `groups by category with "Other" (empty, Other, Uncategorized) last`
- `test/server/saved-files.test.ts`: `files of an older version, or none, give no message`
- `test/server/override-keys.test.ts`: `works, moves to the names of the services, and is copied first`

### A damaged file does not stop HomeGantry

Tested, proven by breaking it.

- `test/server/config-storage.test.ts`: `loads existing JSON files from the data directory`
- `test/server/saved-files.test.ts`: `%s: starts, keeps a copy, logs it and tells editors`
- `test/server/saved-files.test.ts`: `the other files still count`
- `test/server/saved-files.test.ts`: `one wrong entry does not take the others with it`
- `test/server/saved-files.test.ts`: `keeps a second damaged file apart, and the same one once`
- `test/server/saved-files.test.ts`: `a file that cannot be read is not replaced`

### Everybody sees the change

Partly tested, proven by breaking it.

- `test/server/routes.test.ts`: `sends the initial state then forwards service, settings and stack events`
- `test/server/routes.test.ts`: `PATCH merges, persists and emits settings_updated`
- `test/server/sse-visibility.test.ts`: `removes and restores services when a stack is toggled`
- **No test** for the browser: a page that ignores changed settings or stacks keeps every test green.

### Edits belong to the service, not to the container

Tested, proven by breaking it.

- `test/server/override-keys.test.ts`: `keeps its edits and stays hidden (Compose)`
- `test/server/override-keys.test.ts`: `keeps its edits outside Compose, by name`
- `test/server/override-keys.test.ts`: `does not touch services that look alike`
- `test/server/override-keys.test.ts`: `a click on a page from before the recreate counts at once`
- `test/server/override-keys.test.ts`: `refuses an edit for a container that was replaced under another name`
- `test/server/override-keys.test.ts`: `keeps its edits, also when HomeGantry was down and when it is recreated later`
- `test/server/override-keys.test.ts`: `a hidden container that takes over a name with an edit stays hidden`
- `test/server/override-keys.test.ts`: `two containers swap names: no edit is lost and nothing hidden is shown`

### Scaled services in doubt stay hidden

Tested, proven by breaking it.

- `test/server/override-keys.test.ts`: `a new container of a hidden service is hidden until an editor shows it`
- `test/server/override-keys.test.ts`: `hiding the second leaves the first visible, also after a recreate`
- `test/server/override-keys.test.ts`: `edits survive an update tool that counts up`
- `test/server/override-keys.test.ts`: `an old choice for a second container does not show a hidden service`
- `test/server/override-keys.test.ts`: `the only container of a service keeps its edit when it gets number 1 again`

### Old edits move safely

Tested, proven by breaking it.

- `test/server/override-keys.test.ts`: `works, moves to the names of the services, and is copied first`
- `test/server/override-keys.test.ts`: `two entries for one service: the one under the id wins, hidden wins from shown`
- `test/server/override-keys.test.ts`: `moves the edit of a container that is left out`
- `test/server/override-keys.test.ts`: `cannot be copied: unchanged, still used, and an edit is refused`
- `test/server/override-keys.test.ts`: `are listed in a file of their own and reported until the owner removes it`
- `test/server/override-keys.test.ts`: `are reported again after going back to an older version and upgrading again`

### The owner hears about a damaged file

Tested, proven by breaking it.

- `test/server/saved-files.test.ts`: `a save does not lose it, and the warning stays until the copy is removed`
- `test/server/saved-files.test.ts`: `visitors do not get the notices`
- `test/client/hidden-services.test.tsx`: `are shown above the cards`
