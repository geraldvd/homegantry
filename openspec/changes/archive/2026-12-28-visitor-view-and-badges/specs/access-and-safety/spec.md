## MODIFIED Requirements

### Requirement: Visitors do not get hidden services

The service list and the live updates SHALL give someone without edit rights no card of a hidden service or of a service in a hidden stack, and no helper of a hidden stack on another card. The list of stacks and its live updates SHALL name only stacks of which they get a card. The list with hidden services, the list of unrecognised images and the notices about saved files SHALL need edit rights.

#### Scenario: A service is hidden while a dashboard is open

- **WHEN** the owner hides a service
- **THEN** open dashboards are told only to remove it, without its new data

#### Scenario: A hidden helper

- **WHEN** an editor hides a container that would be a helper of an app
- **THEN** it is not in the list of helpers of that app either

#### Scenario: Asking for hidden services

- **WHEN** someone without edit rights asks for the list with hidden services
- **THEN** the request is refused as a whole, not answered with a shorter list

#### Scenario: A hidden container goes away

- **WHEN** a container that was never shown to a visitor is removed
- **THEN** the visitor is told nothing

#### Scenario: A helper from a hidden stack

- **WHEN** a container of a hidden stack is a helper on the card of another stack
- **THEN** visitors get that card without its name, link and badge, and an open dashboard changes as soon as the stack is hidden

#### Scenario: A hidden stack

- **WHEN** a stack is hidden, or everything in it is
- **THEN** its name is not in the list of stacks for visitors

#### Scenario: Editing a hidden stack

- **WHEN** an editor gives a hidden stack another name or icon
- **THEN** open dashboards are told nothing

#### Scenario: The editor shows it again

- **WHEN** an editor opens the settings
- **THEN** all stacks are there, with the hidden ones switched off, and can be shown again

#### Scenario: Wrong token

- **WHEN** someone asks for the stacks with a wrong token
- **THEN** the request is refused and counts as a wrong guess

### Requirement: Editors can show hidden services again

The settings SHALL show editors the services that are hidden, by an edit or by default, each with a button to show it. A stopped container is listed only when stopped containers are shown, and services of a hidden stack only when the stack is shown. A helper that is hidden with its app comes back with that app and is not listed on its own. Visitors SHALL not get the list.

#### Scenario: Shown again

- **WHEN** an editor hides a service, opens the settings and chooses to show it
- **THEN** it leaves the list and its card is back on every open dashboard

#### Scenario: Could not be saved

- **WHEN** the server refuses the change
- **THEN** the service stays in the list and a message says so

#### Scenario: A visitor

- **WHEN** someone without edit rights opens the dashboard or asks for the list
- **THEN** the page has no list and the request is refused

#### Scenario: Nothing hidden

- **WHEN** no service is hidden
- **THEN** the list says so
