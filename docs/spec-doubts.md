# Spec doubts

Behaviour that is **not** in the specs because it is not clear that it is meant this way. Each has a proposed answer; the owner decides.
When it is decided, it becomes a requirement or a fix and leaves this list. A number that is missing is solved or was decided elsewhere.
State: version 0.5.3 plus the changes `keep-edits-and-stay-hidden` and `visitor-view-and-badges`. "Tried" means that it was seen happening, with made-up
containers and files. A reviewer is one of the two review agents that checked the specs.

## Medium

### 5. After a failed save a manual service or stack still looks changed

- **Now:** a manual service or the setting of a stack is changed in memory before the file is written (`server/routes.ts`). With a
  read-only data directory the editor gets an error, but the dashboard shows the change until a restart. Edits of services and the
  dashboard settings no longer do this.
- **Expected:** refused is refused: nothing changes.
- **How we know:** tried with a directory without write rights, before the change for edits.
- **Proposed:** change a copy, write it, then use it, as for edits.

### 8. A crash-looping container disappears

- **Now:** Docker states "restarting" and "paused" count as stopped, so by default there is no card (`server/docker.ts`).
- **Expected:** a service that keeps crashing is what a dashboard should show.
- **How we know:** tried with both states.
- **Proposed:** keep "restarting" on the dashboard with that status. Leave "paused" as it is.

### 9. An empty environment variable is not "not set"

- **Now:** `HOMEGANTRY_POLL_INTERVAL=` becomes 0 and scans without pause, `HOMEGANTRY_HEALTHCHECK_TIMEOUT=` becomes 0 and nearly everything
  is down, `HOMEGANTRY_HEALTHCHECK=` switches checks off, `HOMEGANTRY_COMPOSE_ONLY=` shows all containers (`server/config.ts`).
- **Expected:** the default. Compose files often pass empty variables on.
- **How we know:** the values were read from the configuration with empty variables. What they lead to follows from the code.
- **Proposed:** empty means default, and a minimum of 5 seconds for the scan.

### 10. A helper of a hidden database cannot be seen anywhere

- **Now:** a container with `homegantry.partof` that names a database that is hidden by default is folded into a card that nobody sees until an editor shows the
  database in the settings.
  A database with `partof=none` also stays hidden, although the guide speaks of a card of its own.
- **How we know:** tried: the list was empty.
- **Proposed:** a named target counts as shown on purpose, so the database gets its card.

### 11. Some failed saves are silent

- **Now:** the Hide button, the dashboard settings and the stack settings ignore an error of the server (`src/components/ServiceActions.tsx`, `src/components/SettingsDrawer.tsx`). Only the edit dialog shows it.
- **Expected:** the editor is told that it was not saved.
- **How we know:** tried by a reviewer: an error 500 gave no message.
- **How bad:** medium, together with doubt 5.
- **Proposed:** one shared message for every failed save.

### 12. "Show stopped containers" in the settings does nothing by default

- **Now:** the server already left stopped containers out because of `HOMEGANTRY_SHOW_STOPPED` (`server/docker.ts`). The other way round, the first save stores all settings, and later changes to that variable or the title no longer count.
- **Expected:** the switch works.
- **How we know:** tried: setting on, stopped container not in the list.
- **How bad:** medium: a visible switch without effect.
- **Proposed:** the server always sends stopped containers with their status and the setting decides; the variable is only the first value.

### 13. A running helper disappears when its app stops

- **Now:** it is folded into the card of the app, and that card is not shown (`server/docker.ts`, `rebuild`).
- **Expected:** a running container can be seen somewhere.
- **How we know:** tried.
- **How bad:** medium.
- **Proposed:** keep the card of a stopped app when it has a running helper, as editors already see for an app they hid.

### 14. Docker can hang without anybody noticing

- **Now:** there is no time limit on a request to Docker, and `/api/health` keeps saying "connected". It can also say so when events work but listing does not.
- **Expected:** "disconnected" after some seconds.
- **How we know:** tried by a reviewer with a pretend Docker.
- **How bad:** medium: old cards look current.
- **Proposed:** a time limit, and "connected" only after a successful scan.

## Small

### 15. `homegantry.exclude=true` depends on another setting

- **Now:** with `HOMEGANTRY_EXCLUDE_SELF=false` the label has no effect on any container (`server/docker.ts`).
- **How we know:** tried.
- **Proposed:** the label always works.

### 16. A Traefik rule can be lost because of its name

- **Now:** labels with `key`, `token` and the like in their name are dropped before the rule is read. The label of a router called
  `keycloak` contains "key", so without the Traefik API the card links to the port (`server/docker.ts`).
- **How we know:** tried. With the Traefik API it was fixed and has a test.
- **Proposed:** read the host from the rule before dropping labels.

### 18. Settings from an older version may be incomplete for open dashboards

- **Now:** a settings file from before the grouping choice is sent without that field. The page fills it in when it loads, but not when a
  setting changes while it is open (`src/context/ServiceContext.tsx`, `settings_updated`).
- **How we know:** the missing field was seen in the answer of the server; the effect in the browser was read in the code, not tried.
- **Proposed:** the server fills in the defaults.

### 19. The last result of a stopped container stays in the API

- **Now:** `/api/services` gives "up" for a stopped container until the next round of checks. The page itself says Stopped.
- **How we know:** tried.
- **Proposed:** drop the result when the container stops.

### 20. Settings are not read again after a lost connection

- **Now:** the page then gets the current cards and stack names, but settings only at the next change or reload (`src/context/ServiceContext.tsx`).
- **How we know:** tried by a reviewer.
- **Proposed:** read them again on every connection.

### 21. A slow scan can overwrite a newer one

- **Now:** two scans can run at the same time and the last to finish wins (`server/docker.ts`). A new card can disappear, or a removed one come back, until the next scan.
- **How we know:** tried by a reviewer with a delayed pretend Docker.
- **Proposed:** one scan at a time, and one more afterwards when something happened.

### 22. Every image with "homegantry" in its name is left out

- **Now:** `example/homegantry-backup` gets no card, and HomeGantry under another image name does (`server/docker.ts`).
- **How we know:** tried by a reviewer.
- **Proposed:** compare the whole image name, or recognise the own container by its id.

### 23. Ports are judged by the number on the outside

- **Now:** a database on `15432:5432` gets a web link, a web page on `9092:3000` gets none (`server/ports.ts`).
- **How we know:** tried by a reviewer.
- **Proposed:** look at the port inside the container.

### 24. Any one word before a database name counts as that database

- **Now:** `example/session-redis` is taken for Redis and hidden. It is meant for names such as `aio-redis` (`server/image-ref.ts`, `BUNDLE_PREFIX`).
- **How we know:** tried by a reviewer.
- **Proposed:** accept a short list of words only.

### 25. A label description can lose from a Homepage label

- **Now:** with `homegantry.description`, `homepage.description` and `homepage.icon` together, the Homepage text is shown.
- **How we know:** tried by a reviewer.
- **Proposed:** `homegantry.*` wins here too.

### 26. A check that is running can put a dropped result back

- **Now:** when checks are switched off, or a service is hidden, during a round, it can still be contacted once and show a result until the next round (`server/health.ts`).
- **How we know:** tried by a reviewer.
- **Proposed:** look again just before sending and before storing.

### 27. A Traefik route in a file that points to a container gives a second card

- **Now:** a route to `app@docker` that is not defined on the container gets its own card (`server/traefik.ts`, `buildRoutes`).
- **How we know:** tried by a reviewer.
- **Proposed:** decide whether a second address deserves a card. If not, show it on the first.

### 28. The display name of a stack cannot be cleared

- **Now:** the page sends an empty change and the old name stays.
- **How we know:** found by a reviewer.
- **Proposed:** send an explicit reset, as for services.

### 29. A Compose project called "constructor" is never shown

- **Now:** the name is looked up among the built-in properties of an object (`server/storage.ts`, `getStackConfig`).
- **How we know:** tried by a reviewer.
- **Proposed:** look only at own entries.

### 30. `HOMEGANTRY_LOG_LEVEL` does nothing

- **Now:** it is documented and read (`server/config.ts`), but nothing uses it.
- **How we know:** read in the code.
- **Proposed:** remove it from the guide, or make it work.

### 31. Hide does nothing for a service that was added by hand

- **Now:** the card of a manual service has a Hide button. The server accepts the change, but a manual service has no hidden state, so
  the card stays (`server/routes.ts`, `manualToService`).
- **How we know:** read in the code.
- **Proposed:** let hiding work for manual services too, or leave the button out.
