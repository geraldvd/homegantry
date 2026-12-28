## Why

Hiding should mean the same everywhere: on the cards, in the lists of helpers and in the list of stacks. An exposure badge should follow what Traefik reports, not what a rule is called.

## What Changes

- Visitors get only the stacks of which they see a card. Editors get all stacks in the settings, through a request that needs edit rights.
- A helper from a hidden stack is left out of the card a visitor gets.
- The helpers of a hidden app are hidden with it, also when a label hides the app.
- A type that Traefik reports decides before the built-in names. `HOMEGANTRY_EXPOSURE_MAP` still comes first.
- An address list that lets everybody in is public.

## Capabilities

### Modified Capabilities

- `access-and-safety`: what visitors get of hidden stacks.
- `discovery-and-matching`: helpers of a hidden app.
- `health-and-exposure`: types before names, open address lists.

## Impact

Server: folding, the stacks route, live updates, reading Traefik. Client: the settings drawer asks for all stacks. No stored data changes.
Out of scope: every point in `docs/spec-doubts.md`, and showing helpers as separate cards, where each container is judged on its own.
