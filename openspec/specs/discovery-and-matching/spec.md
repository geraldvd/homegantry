# discovery-and-matching Specification

## Purpose

Turns the containers that run, and the routes Traefik knows, into cards with the right name, icon and link, without configuration. Where the owner said something, the owner is right. Where HomeGantry is not sure, it does not guess.

## Requirements

### Requirement: Cards follow Docker

Each running container of a Compose project SHALL be on the dashboard without configuration, unless a rule below leaves it out, hides it or folds it, and changes in Docker SHALL reach open dashboards without a reload. Stopped containers SHALL be shown only with `HOMEGANTRY_SHOW_STOPPED=true`; containers outside Compose only with `HOMEGANTRY_COMPOSE_ONLY=false`.

#### Scenario: A container starts

- **WHEN** Docker reports a new container
- **THEN** its card appears on open dashboards

#### Scenario: A container is removed

- **WHEN** a container is gone
- **THEN** its card disappears from open dashboards

#### Scenario: A missed event

- **WHEN** Docker sent no event for a change
- **THEN** the regular scan still picks it up

### Requirement: Left out on purpose

By default HomeGantry SHALL leave out its own container, when it runs the official image, and every container with the label `homegantry.exclude` or `homegantry.hidden`, whatever the value is, except `false`, `no`, `off` or `0`. The label `homegantry.hidden` SHALL work whatever the other settings are.

#### Scenario: Excluded container

- **WHEN** a container has `homegantry.exclude=true` or `homegantry.hidden=true`
- **THEN** nobody sees it on the dashboard, editors included: no card, no helper, no place in the list of hidden services

#### Scenario: Unclear value

- **WHEN** the label `homegantry.hidden` has another value, or none
- **THEN** the container is left out

#### Scenario: Label says no

- **WHEN** a container has `homegantry.hidden=false`
- **THEN** the label changes nothing

### Requirement: Recognising a service

A container SHALL be recognised by its Compose service name, else its container name, else its image. The registry and the version in an image name SHALL not matter. A tool for a service, such as an exporter, SHALL not be taken for the service.

#### Scenario: Known image

- **WHEN** a container runs `ghcr.io/linuxserver/sonarr:4`
- **THEN** the card is called Sonarr, with its icon and category

#### Scenario: Look-alike

- **WHEN** a container runs `example/redis-exporter`
- **THEN** it is not taken for Redis and not hidden

#### Scenario: Unknown

- **WHEN** nothing matches
- **THEN** the card has the container name, a letter as icon and category Other

### Requirement: The owner wins

For name, icon and category, an edit in the dashboard SHALL beat a `homegantry.*` label, which beats a `homepage.*` label, which beats what HomeGantry recognised. For the description an edit SHALL win too. A name label SHALL switch recognition off for that container; `homegantry.name` also switches off the `homepage.*` labels, except the link. A description label on its own is ignored.

#### Scenario: Only a category label

- **WHEN** a recognised container has just `homegantry.category`
- **THEN** the category is the label and the rest stays recognised

#### Scenario: Edited and labelled

- **WHEN** a field has both an edit and a label
- **THEN** the edit is shown

#### Scenario: Homepage labels off

- **WHEN** `HOMEGANTRY_HOMEPAGE_COMPAT=false`
- **THEN** `homepage.*` labels have no effect

### Requirement: The right link

The link SHALL be the first that exists of: an edit, `homegantry.url`, `homepage.href`, the Traefik API, a Traefik rule in the labels, the first published web port. Of several hosts in one rule, the first exact name counts. A link to a port SHALL use `HOMEGANTRY_HOST`, or `localhost` when that is empty. A link from the Traefik API SHALL use `https` when the route does, with its fixed path. Without any of these the card SHALL have no link.

#### Scenario: Label and Traefik differ

- **WHEN** a container has `homegantry.url` and a Traefik route
- **THEN** the card opens the label address

#### Scenario: Rule without an exact host

- **WHEN** a rule has only a pattern, a wildcard or an excluded host
- **THEN** no link is made from it

#### Scenario: Port that is no website

- **WHEN** the only published port is UDP, or has a number known for something else, such as mail or a database
- **THEN** the card has no link

### Requirement: Databases and the like are hidden

Recognised infrastructure that is not a helper of an app SHALL be hidden by default. A `homegantry.name` label, or an edit that sets it to not hidden, SHALL show it.

#### Scenario: Database without an app

- **WHEN** a Compose project has a database and no recognised app
- **THEN** the database is hidden from visitors

#### Scenario: Shown on purpose

- **WHEN** an edit sets a hidden database to not hidden
- **THEN** it gets a card

### Requirement: Helpers fold into their app

In a Compose project with exactly one recognised app, databases, caches and containers with a helper name SHALL be shown on the card of that app and not as cards. The parts of an app that is known to have many containers SHALL fold into it also without a Compose project.

#### Scenario: App with a database

- **WHEN** a project has one app, its database and a backup container
- **THEN** there is one card with two helpers

#### Scenario: Two apps

- **WHEN** a project has two recognised apps and a database
- **THEN** nothing is folded

#### Scenario: A helper stops

- **WHEN** a helper stops, restarts or is unhealthy
- **THEN** it stays on the card with that status, also when stopped containers are not shown; the status of the app does not change

### Requirement: The owner decides about helpers

An edit, else the label `homegantry.partof`, SHALL decide where a container belongs: a container or Compose service name, or `none` to keep it off the cards of others. The setting to show helpers separately SHALL switch folding off completely.

#### Scenario: Target does not exist

- **WHEN** the named container does not exist
- **THEN** the container keeps its own card

#### Scenario: Two containers name each other

- **WHEN** two containers that both would have a card each say they belong to the other
- **THEN** at least one of them keeps a card and the other is on it: neither disappears

#### Scenario: Helpers shown separately

- **WHEN** the owner switches folding off
- **THEN** every container is judged on its own again

### Requirement: Services only Traefik knows

A Traefik route that does not come from a container SHALL get one card per Traefik service. A route that is defined on a container SHALL be part of its card, never a second one. Internal, disabled and purely redirecting routes, and services without a linkable host, SHALL get no card.

#### Scenario: Two routes, one service

- **WHEN** two routes from a file lead to the same service
- **THEN** there is one card

#### Scenario: Route without its container

- **WHEN** a container route is still listed and its container is not
- **THEN** there is no card

#### Scenario: Route removed

- **WHEN** a route disappears from Traefik
- **THEN** its card disappears

### Requirement: An outage does not empty the dashboard

When reading Docker fails, the last known cards SHALL stay and `/api/health` SHALL report Docker as disconnected. Services added by hand SHALL stay in any case. When Traefik does not answer, containers SHALL still be shown, without anything taken from Traefik. Both SHALL recover without a restart.

#### Scenario: Docker restarts

- **WHEN** Docker is gone for a while and comes back
- **THEN** the cards stay, and new changes arrive again afterwards

#### Scenario: Traefik fails

- **WHEN** the Traefik API is unreachable, slow, or answers with an error or something that is not a list
- **THEN** the containers are still there, and the log has one line about it

#### Scenario: The browser loses its connection

- **WHEN** an open dashboard loses HomeGantry for a while
- **THEN** it says Disconnected, connects again by itself and shows the current cards

#### Scenario: Traefik is back

- **WHEN** the API answers again
- **THEN** its services and badges return
