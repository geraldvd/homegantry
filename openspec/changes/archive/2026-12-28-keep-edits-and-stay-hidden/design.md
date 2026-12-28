## Context

`server/storage.ts` keeps four JSON files. `overrides.json` maps a container id, a Traefik service id or (written by hand) a container name to the changed fields.
`resolveOverride` looks up the id and then the name. A container gets a new id whenever it is recreated.

## Decisions

**Key.** `compose:<project>/<service>` for a Compose container, `container:<name>` for another one (also when the service label is missing). Each part is percent-encoded. A colon cannot be in an id or name,
so new and old keys never mix. A whole name is compared, never a part of one. Traefik ids stay as they are.

**Scaled services.** Compose numbers its containers. Number 1, or no number, uses the key of the service; another number adds `/<number>`, and a container of `docker compose run` adds `/run`. The key never depends on what else runs.
The only container of a service, whatever its number (some update tools count up), also reads the key of the service, and an edit of it is saved there. Of these two, its own number wins, but hidden wins from shown.

**In doubt, hidden.** A container without a choice of its own about `hidden` is hidden when a lower number of the same service is hidden, or when an edit under `container:<its exact name>` hides it (it moved into Compose).
Names, links and icons are not taken over. When an editor shows or resets one container, the others that were hidden only because of it get `hidden` of their own first, so they stay hidden.
Alternative: one entry for the whole service. Rejected: today each container can be named or hidden on its own, and that would be lost.

**Moving.** After each successful scan, for all containers Docker lists (before any filter, so also for one that a label leaves out): an entry under the id moves to the key where an edit made now would be saved. When that key is taken, fields under the id win, and `hidden` is true if one of them says so.
When two containers have the same key and it is taken (old and new during a recreate), the old entry stays, and when it hides, the shared key hides too. Entries of containers that are not there stay. Entries written by hand under a plain name stay where they are and count for every field the dashboard has not set.
The old file is copied before the first write, to `overrides.json.before-names` (then `-2`, and so on; the same content is copied once). When copying or writing fails, the move holds in memory, the file stays as it was, and each scan tries again.

**Container renamed.** Outside Compose an entry also keeps the last container id. An entry with that id under another name is copied to the new name; when that name has an entry too, hidden wins. The old entry stays without the id, because update tools rename a container and then create a new one under the old name.

**Saving.** The API keeps using the container id. The server translates it, also for a container that was recreated under the same name while HomeGantry runs. Any other id of a container that is gone gets 404 instead of a promise that nobody can keep.
The edits file is written first and only then used, so a refused change has no effect. The other three files keep today's behaviour (doubt 5).

**Reading files.** A missing file means defaults. Anything else that cannot be read or parsed is damaged. The shape is checked by type only, not by the rules for new changes: links and long texts from old versions must
stay readable, and what leaves the server is filtered anyway. A wrong field is left out; a wrong entry among edits, or a wrong `hidden`, counts as hidden; a stack without a proper `visible` counts as hidden, as today.
Fields nobody knows are kept, for people who go back and forth between versions.
The damaged file is copied to `<file>.damaged` (`-2`, ...; the same content is copied once). A save first makes the copy if that failed at start. If it fails again, or the file on disk is no longer the damaged one (somebody repaired it), the save is refused and the log asks for a restart.

**Telling the owner.** A log line at each start and `GET /api/notices` for editors, guarded like the list of hidden services, for as long as a `.damaged` copy exists. Removing the copy is how the owner says "done". The page shows notices above the cards. Visitors get neither.
At each start, hidden entries under an id that no longer exists are listed in `overrides.json.unmatched-hidden` and marked in the edits file, so each is reported once, also after going back and upgrading again. The same log line and notice stay until that file is removed. The entry itself stays, and counts again if the container was only missing from that list. Many are leftovers of earlier updates; the text says so.
Without any login method, or with `HOMEGANTRY_READONLY`, there are no editors and the log is the only place.

**Yes/no options.** `server/config.ts` collects the invalid ones. A module that is loaded first ends the process with a message that names the option, not its value. Spaces around a value do not count. An empty value stays "no", as today (doubt 9). `yes` and `on` used to mean "no" for all eight options: in the upgrade guide.
Labels cannot stop HomeGantry: `homegantry.exclude` and `homegantry.hidden` count unless they say no; `homegantry.healthcheck` is off for every form of no.

**Helpers.** `HelperSummary` gets `exposure` and `exposureSource`, which the scan already knows. The page compares: private is stricter than SSO, then unknown, then public (the order of `server/exposure.ts`).
An app without a badge and a helper that is public or unknown gives the warning too.

**Hidden list.** `GET /api/services?includeHidden=true` exists and is for editors only. The drawer filters it. No new endpoint.

## Risks

- Going back to an older version: it does not know the new keys, so edits and hiding are gone until the copied file is put back. That copy has old ids, so it does not cover containers recreated since. In the upgrade guide.
- All containers updated together with HomeGantry: old ids are gone before they can be moved. The guide says to update HomeGantry first; the notice covers the rest.
- Another project or service name is another service, and so is a container that leaves Compose. Its edits do not follow. In the guide.
- Two containers with the same Compose project, service and number share one entry: showing one shows both. In the guide.
- An edit of a lone container with number 2 belongs to the service; when number 1 comes back beside it, number 1 has that edit. Hiding counts for both.
- Hiding the first container of a scaled service hides the others that have no choice of their own.
