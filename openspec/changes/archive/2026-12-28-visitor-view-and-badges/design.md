## Context

`/api/events` has no login: a browser cannot send a token with it, so everybody gets what a visitor may see. `foldHelpers` decides which container is a helper of which app. `resolveExposure` judges the rules of a route.

## Decisions

**Stacks for visitors.** `GET /api/stacks` answers by rights, at the same address: an editor gets all stacks, others only the stacks of cards they get. A stack in which everything is hidden is not named either. The answer is never cached.
A wrong token is refused and counted, as everywhere, so the answer cannot be used to guess it. Alternative: a parameter such as `includeHidden`. Rejected: scripts and tests of editors read the plain address today.
The settings drawer reads the list when it opens and after a change, because the live updates carry the list of visitors.
A connection remembers which list it sent. It gets a new one when an edit of a stack changes it, and before a card of a stack that the page does not know, so the page has its name. A service that disappears sends no list. After a lost connection the page reads the list again.

**Helpers from a hidden stack.** The helper keeps the name of its stack inside the server. What a visitor gets of a card is made in one place (`server/visibility.ts`), for the list, the live updates and the question whether a card changed. When a stack is hidden or shown, cards that carry its helpers are sent again.
Editors see the same card, because the live updates are the same for everybody.

**Helpers of a hidden app.** The rules for folding stay as they are. Before folding, each container is followed along the links "belongs to", as they are when nobody hides anything. When one of those links is hidden by an edit or a label, the container goes with it. The rest is folded without it.
The links are looked at twice: without the containers that a label leaves out (what the editor saw when hiding), and with them. All containers of a Compose service (copies, and the old and the new one while recreating) count as one app. It is hidden when all of them are. A container of `docker compose run` does not count, unless there is nothing else.
A visible app comes before one in another project that a label leaves out.
Only containers left out by a label that works count here, not those left out by `HOMEGANTRY_COMPOSE_ONLY` or as HomeGantry itself. Infrastructure that is hidden by default is not a hidden app.
Alternative: fold once as if nothing were hidden. Rejected: it changes which apps count in a project, and moves helpers that have nothing to do with it.
An app that a label leaves out takes its helpers out of the dashboard altogether, also for editors. A helper the editor hid keeps its own entry in the list of hidden services.

**Types before names.** `HOMEGANTRY_EXPOSURE_MAP` comes first. Then the built-in names are skipped when Traefik reports a type that keeps nobody out, a group with members (its members are judged) or an address list for everybody. Otherwise nothing changes.

**Address lists.** The ranges are judged when Traefik's answer is read (`server/ip-ranges.ts`). Only the verdict is kept, never a range. "Everybody" means that the ranges together hold every public IPv4 address, or every public IPv6 address (`2000::/3`).
So halves count, and so does a list that leaves out only private or reserved addresses. A bare address is one address. `1.2.3.4/0` is everybody. IPv4 written as IPv6 (`::ffff:0:0/96`) counts as IPv4. The ranges are compared as numbers; no new dependency.
Ranges that Traefik did not report, or that cannot be read: unknown. The tooltip of an open list says that the list lets every address in.

## Risks

- Badges can become less protected at the upgrade, and helper cards can disappear. Both in the upgrade notes, with how to change it.
- Scripts that read `/api/stacks` without a login get fewer stacks. In the upgrade notes.
