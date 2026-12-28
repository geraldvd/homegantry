## ADDED Requirements

### Requirement: Helpers go with a hidden app

A container that is a helper of an app SHALL be hidden with that app, whether an edit or a label hides it. Hiding an app SHALL not move its helpers to another card. Showing the app again SHALL bring them back.

#### Scenario: Hiding an app

- **WHEN** an editor hides an app that has a worker as a helper
- **THEN** neither the app nor the worker has a card or is a helper elsewhere, for visitors and on open dashboards

#### Scenario: Hidden by a label

- **WHEN** `homegantry.hidden` or `homegantry.exclude` leaves out the app
- **THEN** its helpers are left out too

#### Scenario: Kept on purpose

- **WHEN** a container is set to always have its own card
- **THEN** it keeps that card when the app is hidden

#### Scenario: Helper of a helper

- **WHEN** a container belongs to a helper, and that helper or its app is hidden
- **THEN** the container is hidden too

#### Scenario: The app is recreated or scaled

- **WHEN** a hidden app has several containers of the same Compose service, all hidden
- **THEN** its helpers stay hidden

#### Scenario: Only a container that ran once is hidden

- **WHEN** a container of `docker compose run` is hidden and the app itself is not
- **THEN** the helpers of the app stay where they are

#### Scenario: The hidden app is stopped

- **WHEN** an app the editor hid is stopped while a helper runs, and stopped containers are not shown
- **THEN** the app stays in the list of hidden services with that helper

#### Scenario: Another app of the same kind

- **WHEN** two copies of an app run and one is hidden
- **THEN** the helpers of the hidden one do not appear on the card of the other

#### Scenario: Helpers shown separately

- **WHEN** the owner switched folding off
- **THEN** hiding an app hides only that app

## MODIFIED Requirements

### Requirement: The owner decides about helpers

An edit, else the label `homegantry.partof`, SHALL decide where a container belongs: a container or Compose service name, or `none` to keep it off the cards of others. The setting to show helpers separately SHALL switch folding off completely.

#### Scenario: Target does not exist

- **WHEN** the named container does not exist, and no label leaves it out
- **THEN** the container keeps its own card

#### Scenario: Two containers name each other

- **WHEN** two containers that both would have a card each say they belong to the other
- **THEN** at least one of them keeps a card and the other is on it: neither disappears

#### Scenario: Helpers shown separately

- **WHEN** the owner switches folding off
- **THEN** every container is judged on its own again
