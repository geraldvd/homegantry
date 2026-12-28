## ADDED Requirements

### Requirement: Edits belong to the service, not to the container

An edit SHALL stay with its service when the container is recreated. A container of a Compose project SHALL be known by its project and service, any other container by its name. Only the whole name counts, never a part of it. Another project, service or container name is another service.

#### Scenario: Image update

- **WHEN** an edited or hidden container is replaced by a new one of the same Compose service
- **THEN** the edit applies to the new one at once, and a hidden one is never shown

#### Scenario: Container outside Compose

- **WHEN** such a container is recreated under the same name
- **THEN** its edit still applies

#### Scenario: Names that look alike

- **WHEN** `app` is hidden and `app-web` runs too, or another project has a service with the same name
- **THEN** only `app` of that project is hidden

#### Scenario: Recreated while the page is open

- **WHEN** an editor hides a service whose container was replaced after the page was loaded
- **THEN** the service is hidden at once, or the change is refused (404) when no container with that name is there any more

#### Scenario: Container renamed

- **WHEN** a container outside Compose is renamed, also while HomeGantry is not running
- **THEN** its edit still applies, also when it is recreated under the new name

#### Scenario: Renamed to a name that has an edit

- **WHEN** a hidden container outside Compose gets the name of a removed container that had an edit
- **THEN** it stays hidden

### Requirement: Scaled services in doubt stay hidden

Each container of a scaled Compose service SHALL be editable on its own. A container without its own choice about hiding SHALL be hidden when a container of the same service with a lower number is hidden. Other edits SHALL not be taken over from another container that is still there.

#### Scenario: One more container

- **WHEN** a hidden service is scaled up
- **THEN** the new container is hidden too, until an editor shows it

#### Scenario: Only the second one hidden

- **WHEN** an editor hides the second of two containers
- **THEN** the first stays visible, and the second is still hidden after a recreate

#### Scenario: One of them shown again

- **WHEN** a service with three containers is hidden and an editor shows the first
- **THEN** the other two stay hidden

#### Scenario: The number changes

- **WHEN** a service with one container is updated and the new container has another number
- **THEN** its edits still apply, also those from before the upgrade

### Requirement: Old edits move safely

Edits that an older version saved under a container id, or that were written by hand under a container name, SHALL keep working. Those under an id SHALL move to the service by themselves. Before a move the old file SHALL be copied in the data directory. Nothing SHALL be thrown away: an edit whose container is not there stays in the file.

#### Scenario: First start after the upgrade

- **WHEN** the file has edits under the ids of containers that exist
- **THEN** they apply, a copy of the old file exists, and they still apply after the containers are recreated

#### Scenario: Two edits for one service

- **WHEN** a service has an old and a new entry and one of them hides it
- **THEN** it is hidden

#### Scenario: The copy cannot be made

- **WHEN** the data directory cannot be written
- **THEN** the old file is unchanged and its edits still apply, also to a container that is recreated while HomeGantry runs

#### Scenario: Container that is left out

- **WHEN** a container with an old edit is left out by a label or by `HOMEGANTRY_COMPOSE_ONLY`
- **THEN** its edit moves too, and applies when the container is back on the dashboard

#### Scenario: The container is already gone

- **WHEN** a hidden entry belongs to a container id that no longer exists when HomeGantry starts, also after going back to an older version and upgrading again
- **THEN** the log and a notice for editors say that hidden services may be visible again, until the owner removes the file with these entries

### Requirement: The owner hears about a damaged file

HomeGantry SHALL write an error in the log that names a damaged file, and show editors a notice, at every start until the owner removes the copy. When hidden services may have become visible, both SHALL say so.

#### Scenario: After the next start

- **WHEN** the edits file was damaged, an editor saved an edit, and HomeGantry starts again
- **THEN** the log and the notice are still there, because the earlier edits are still missing

#### Scenario: A visitor looks

- **WHEN** someone without edit rights opens the dashboard
- **THEN** they see no notice, and asking for the notices is refused

## MODIFIED Requirements

### Requirement: A failed save is not called saved

When a change cannot be written, the server SHALL answer with an error and not with a confirmation. The error SHALL not show where the files are; HomeGantry SHALL keep running.

#### Scenario: Read-only data directory

- **WHEN** an editor saves while the directory cannot be written
- **THEN** the answer is an error (500) without a path, the reason is in the log, and the dashboard still works

#### Scenario: Refused edit

- **WHEN** an edit of a container cannot be written, for example to show a hidden service
- **THEN** nothing changes on any dashboard

#### Scenario: Damaged file that could not be copied

- **WHEN** a damaged file could not be copied aside and an editor saves
- **THEN** the save is refused (500) and the damaged file is unchanged

#### Scenario: Repaired while HomeGantry runs

- **WHEN** the owner repairs a damaged file and an editor saves before a restart
- **THEN** the save is refused (500), the repaired file is unchanged and the log asks for a restart

### Requirement: Files from older versions keep working

Files written by an older version SHALL be read without a manual step. The dashboard SHALL open with the default for a setting that did not exist yet. A saved link that would be refused today SHALL not reach a browser.

#### Scenario: Setting that is newer than the file

- **WHEN** the settings file has no choice about showing helpers
- **THEN** helpers are folded, the default

#### Scenario: Old unsafe link

- **WHEN** a saved service has a `javascript:` link
- **THEN** it is shown without a link

#### Scenario: Old category

- **WHEN** a saved service has the category "Uncategorized"
- **THEN** it is in the group Other

#### Scenario: Edits under a container id

- **WHEN** the edits file was written by version 0.5 or older
- **THEN** every edit of a container that exists works without a manual step

### Requirement: A damaged file does not stop HomeGantry

Saved files SHALL be checked at start. When a file cannot be read, is not valid JSON or has the wrong shape, HomeGantry SHALL start, keep every part it can use, use defaults for the rest, and leave the other files alone. Before anything is written over the file, its content SHALL be copied in the data directory. What is unclear about hiding SHALL count as hidden.

#### Scenario: Damaged settings

- **WHEN** the settings file is cut off
- **THEN** the dashboard works with default settings, and stacks and edits are still there

#### Scenario: Damaged edits

- **WHEN** the edits file is cut off or empty, and an editor then saves an edit
- **THEN** a copy with the damaged content is still in the data directory, and nothing of it is lost

#### Scenario: Wrong shape

- **WHEN** a file holds valid JSON of another kind, such as `null` or a list instead of an object
- **THEN** it is treated as damaged, and the service list and the health page work as usual

#### Scenario: One wrong entry

- **WHEN** one edit of many has a wrong value
- **THEN** the other edits apply; an edit that is not readable at all, or has an unclear value for hiding, hides its service

#### Scenario: No file

- **WHEN** a file does not exist
- **THEN** there is no error and no notice
