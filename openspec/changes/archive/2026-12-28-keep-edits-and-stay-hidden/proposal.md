## Why

The owner confirmed several open points from `docs/spec-doubts.md` and asked for the settings that hide things or switch editing off to be as strict as they read.
Edits are kept under the id of a container, which changes with every image update. A saved file that is damaged or has the wrong shape is replaced by defaults without a word.
Hiding can only be undone outside the dashboard. A helper has no exposure badge of its own.

## What Changes

- Yes/no options accept `true/yes/on/1` and `false/no/off/0`. Any other value stops HomeGantry at start, with a message. **BREAKING**: `yes`, `on` and unknown values used to count as "no" silently.
- The label `homegantry.hidden` works as the guide says: the same as `homegantry.exclude`.
- Edits are saved under the Compose service, else the container name. Old entries move by themselves; the old file is copied first.
- A damaged saved file, or one of the wrong shape, is copied aside, logged and reported to editors.
- Helpers get their own exposure badge; the card warns when a helper is more open than its app.
- Editors get a list of hidden services, with a button to show them.

## Capabilities

### Modified Capabilities

- `saved-settings`: where edits are kept, moving old ones, damaged and wrong files.
- `access-and-safety`: strict yes/no options, the list of hidden services, notices for editors.
- `discovery-and-matching`: the hidden label.
- `health-and-exposure`: exposure of helpers.

## Impact

Server: config, storage, scanning, the override routes and one new read for editors. Client: settings drawer, badges, a notice.
Going back to an older version needs the copied file. Out of scope: every other point in `docs/spec-doubts.md`.
