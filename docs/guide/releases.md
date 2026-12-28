# Releases and upgrading

HomeGantry uses [semantic versioning](https://semver.org/). Until 1.0, a new **minor** version (`0.3.0`) may contain
breaking changes; a new **patch** version (`0.2.1`) only contains fixes, including dependency and base-image security
updates.

## Image tags

Images are published to the GitHub Container Registry as `ghcr.io/geraldvd/homegantry`, for `linux/amd64` and
`linux/arm64` (Raspberry Pi 4/5 and other 64-bit ARM boards). Docker picks the right one automatically.

| Tag              | Moves when                      | Use it for                                          |
| ---------------- | ------------------------------- | --------------------------------------------------- |
| `0.3`            | a `0.3.x` patch release         | **Recommended.** Fixes without breaking changes.    |
| `0.3.0`          | never                           | An exact, reproducible version.                     |
| `latest`         | every release (not every merge) | Always the newest release, including breaking ones. |
| `main`           | every merge to `main`           | Trying unreleased changes. Not for production.      |
| `sha-<commit>`   | never                           | One exact build of `main`.                          |
| `1` (from 1.0.0) | every `1.x.y` release           | Major-version pinning, once there is a 1.0.         |

Pin a minor version in your compose file:

```yaml
services:
  homegantry:
    image: ghcr.io/geraldvd/homegantry:0.3
```

The running version is shown in the dashboard footer (it links to the release notes) and in `GET /api/health`:

```bash
curl -s http://localhost:3000/api/health
# {"status":"ok","docker":"connected","version":"0.3.0"}
```

## What changed

- [CHANGELOG.md](https://github.com/geraldvd/homegantry/blob/main/CHANGELOG.md) lists every release.
- Each [GitHub release](https://github.com/geraldvd/homegantry/releases) has the same notes. Read them before moving
  to a new minor version: breaking changes are listed first.

## Upgrading

```bash
# 1. Point the image at the new version (or keep 0.3 / latest)
#    image: ghcr.io/geraldvd/homegantry:0.3
# 2. Pull and recreate the container
docker compose pull homegantry
docker compose up -d homegantry
```

Your overrides, manual services, stacks and settings live in the `/data` volume and are kept. To go back, set the
previous tag again and repeat step 2 (from a version after 0.5 to 0.5 or older, see below).

### From 0.5 or older

**Update HomeGantry first, on its own, and let it start once before you update other containers.** Older versions saved
your edits under the id of a container, which changes when it is recreated. At its first start the new version moves
them to the name of the service. It can only do that for containers that still have the id they had.

- The old file is kept as `overrides.json.before-names` in the data directory. To go back to 0.5, stop HomeGantry and
  put that copy back as `overrides.json` before you start the old version (with several copies, the one with the highest
  number). Without it, 0.5 does not find your edits and **services you had hidden are visible**. The copy only works for
  containers that were not recreated since the upgrade, and has no later edits. For the others, add a line with the
  container name before the start, such as `"my-app": { "hidden": true }`.
- If services were hidden under an id that no longer exists, the log and a notice for editors say so, and
  `overrides.json.unmatched-hidden` lists them. These can be leftovers of earlier image updates. Check the dashboard,
  hide again what should be hidden, and remove that file.
- An entry you wrote by hand under a container name now also hides when the dashboard saved something for that container.
- If you hid one container of a scaled service, the containers with a higher number are now hidden too. Show them again
  in the settings, under **Hidden services**.
- [Yes/no options](/guide/configuration) now accept `yes` and `on`. They used to count as "no". Check these eight if
  you wrote them that way: `HOMEGANTRY_READONLY`, `HOMEGANTRY_DEMO`, `HOMEGANTRY_SHOW_STOPPED`,
  `HOMEGANTRY_HOMEPAGE_COMPAT`, `HOMEGANTRY_EXCLUDE_SELF`, `HOMEGANTRY_COMPOSE_ONLY`, `HOMEGANTRY_HEALTHCHECK` and
  `HOMEGANTRY_HEALTHCHECK_INSECURE_TLS`. With a value it does not know, HomeGantry does not start; the log names it.
- The helpers of a hidden app no longer have a card of their own. If you want to keep one, show the app for a moment (start
  it first when it is stopped, and show its stack), open the edit dialog, **Detach** the helper, and hide the app again. A
  database or cache is then listed under **Hidden services** in the settings; show it there.
- When a label hides the app, its helpers are gone for editors too; the log names them. In a project where the hidden
  container is the only app HomeGantry knows, a worker of another app can be among them. To keep one, give it the label
  `homegantry.partof: 'none'`. If you attached it to the app in the dashboard, that edit wins: take the label off the app
  for a moment, **Detach** the helper, and put the label back.
- Containers of a hidden stack are no longer shown to visitors as helpers on cards of other stacks.
- [Exposure badges](/guide/traefik#exposure-badges) can change from **SSO** or **Private** to **Public** or **Unknown**:
  a middleware that only sounds like a login, and an IP allow-list that lets everybody in, no longer count. The access
  itself has not changed. If the badge is wrong, set it with `HOMEGANTRY_EXPOSURE_MAP`.
- `GET /api/stacks` without an editor login gives only the stacks that visitors see. A script that needs all of them has
  to send the admin token; with `HOMEGANTRY_READONLY=true` or without a login nobody gets the others. A request with a
  wrong token is refused when an admin token is set up.
- Reload dashboards that are still open in a browser. In an old page a stack you hide disappears from the settings.
- Containers with the label `homegantry.hidden` are no longer on the dashboard. The same goes for `homegantry.exclude`
  with a value other than `true`, except `false`, `no`, `off` or `0`.

## Damaged files

HomeGantry checks its files in the data directory at every start. If one cannot be read, it starts with what it can use,
keeps the content as `<file>.damaged`, and says so in the log and in a notice for editors. **Services you had hidden may
be visible then**: without an [editor login](/guide/security#read-only-by-default) the log is the only place that tells you.

To repair it, stop HomeGantry, correct the `.damaged` copy, put it back under the original name and start HomeGantry
again. Do not repair a file while HomeGantry runs: a later save can replace it. Remove the `.damaged` copy when you are
done; that ends the message.

## SBOM and provenance

Every release image is scanned for known vulnerabilities in CI (the release is not pushed with a fixable critical or
high finding) and comes with a software bill of materials (SBOM):

- **Release asset**: each [GitHub release](https://github.com/geraldvd/homegantry/releases) has
  `homegantry-<version>-linux-amd64.spdx.json` and `homegantry-<version>-linux-arm64.spdx.json` (SPDX JSON).
- **Image attestations**: the SBOM and a [SLSA provenance](https://slsa.dev/) statement (how and from which commit the
  image was built) are attached to the image in the registry. Read them with Docker Buildx:

```bash
docker buildx imagetools inspect ghcr.io/geraldvd/homegantry:0.3.0 \
  --format '{{ json (index .SBOM "linux/amd64").SPDX }}'
docker buildx imagetools inspect ghcr.io/geraldvd/homegantry:0.3.0 \
  --format '{{ json (index .Provenance "linux/amd64").SLSA }}'
```

Security fixes go into the latest release only (see
[SECURITY.md](https://github.com/geraldvd/homegantry/blob/main/SECURITY.md)).
