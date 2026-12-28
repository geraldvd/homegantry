## ADDED Requirements

### Requirement: Yes and no are never guessed

Every yes/no option SHALL accept `true`, `yes`, `on` and `1`, and `false`, `no`, `off` and `0`, in capitals or not. With any other value HomeGantry SHALL not start, and SHALL name the option and the accepted values. An option that is not set has its default; an empty one means no.

#### Scenario: Typing mistake

- **WHEN** `HOMEGANTRY_READONLY=ture`
- **THEN** HomeGantry stops at once with a message that names `HOMEGANTRY_READONLY`, and answers no request

#### Scenario: Several mistakes

- **WHEN** two options have an unknown value
- **THEN** the message names both

### Requirement: Editors can show hidden services again

The settings SHALL show editors the services that are hidden, by an edit or by default, each with a button to show it. A stopped container is listed only when stopped containers are shown, and services of a hidden stack only when the stack is shown. Visitors SHALL not get the list.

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

## MODIFIED Requirements

### Requirement: Read-only until enabled

HomeGantry SHALL refuse every change until the owner sets an admin token of at least 24 characters, or a login header together with trusted proxies. `HOMEGANTRY_READONLY=true` (or `yes`, `on`, `1`) SHALL refuse every change, whatever else is set.

#### Scenario: Fresh install

- **WHEN** someone sends a change and no login method is set
- **THEN** it is refused (403), and the answer says how to enable editing

#### Scenario: Token too short

- **WHEN** the admin token has fewer than 24 characters
- **THEN** it does not work as a login, and the log says at start that it is ignored

#### Scenario: Read-only mode

- **WHEN** a change arrives with a correct token or login header while `HOMEGANTRY_READONLY` is `true`, `yes`, `on` or `1`
- **THEN** it is refused (403)

### Requirement: Visitors do not get hidden services

The service list and the live updates SHALL give someone without edit rights no card of a hidden service or of a service in a hidden stack. The list with hidden services, the list of unrecognised images and the notices about saved files SHALL need edit rights.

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
