# access-and-safety Specification

## Purpose

Lets anyone who can reach the dashboard look at it safely, and only the owner change it. HomeGantry reads Docker and never controls it. There is one level of rights above looking: editing.

## Requirements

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

### Requirement: Admin token

A request with the correct admin token SHALL be allowed to edit; a missing or wrong token SHALL not. The browser SHALL keep the token for the current tab only.

#### Scenario: Correct token

- **WHEN** a change is sent with the correct token
- **THEN** it is carried out

#### Scenario: Wrong token

- **WHEN** a change is sent with a wrong token or none while token login is on
- **THEN** it is refused (401)

#### Scenario: Token no longer valid

- **WHEN** the browser holds a token and the server answers that it is wrong
- **THEN** the browser forgets it and the dashboard is read-only again

### Requirement: Login header only from trusted proxies

The login header SHALL count only on a connection that comes directly from an address in `HOMEGANTRY_TRUSTED_PROXIES`, and only when it is not empty.

#### Scenario: Signed in through the proxy

- **WHEN** a trusted proxy passes the header with a user name
- **THEN** the request may edit

#### Scenario: Header sent by someone else

- **WHEN** the same header comes from any other address, or no trusted proxies are set
- **THEN** it is ignored and the change is refused

#### Scenario: Nobody signed in

- **WHEN** a trusted proxy passes an empty header
- **THEN** the change is refused

### Requirement: Checked before anything happens

Every request under `/api` that can change something SHALL pass the access checks before its content is read, also on paths that do not exist. A refused change SHALL leave everything as it was.

#### Scenario: Refused change

- **WHEN** a change is refused for any reason
- **THEN** no saved setting, service or stack is different afterwards

#### Scenario: New or unknown path

- **WHEN** a change is sent to an `/api` path nobody made a rule for
- **THEN** it is refused like any other

### Requirement: Other websites are kept out

A change that a browser sends from another website SHALL be refused, also with valid rights, and another website SHALL not be able to read the API through the browser of a visitor, unless the owner allowed that website in `HOMEGANTRY_CORS_ORIGINS`.

#### Scenario: Hostile page

- **WHEN** a page on another website makes the browser of a signed-in owner send a change
- **THEN** it is refused (403) and nothing changes

#### Scenario: Script without a browser

- **WHEN** a script sends a change without an origin
- **THEN** it is judged on its token or header alone

### Requirement: Guessing and flooding are limited

After 10 wrong tokens from one client in a period of 15 minutes, further logins from that client SHALL be refused until that period ends. One client SHALL be able to send at most 120 changes per period of one minute. A client is recognised by the forwarded address only behind a trusted proxy.

#### Scenario: Too many guesses

- **WHEN** a client that used up its guesses sends the correct token
- **THEN** it is refused (429) and told when to try again

#### Scenario: Invented address

- **WHEN** a client that is no trusted proxy sends its own forwarded address
- **THEN** it is ignored: the limit counts the real connection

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

### Requirement: Only known fields leave the server

Everything sent to a browser SHALL be built from a fixed list of fields. Environment variables, mounts and the label set of a container SHALL never be sent, and of Traefik no address lists, addresses of login servers or addresses behind the proxy. Labels whose name looks like a secret SHALL be dropped as soon as they are read.

#### Scenario: Docker returns more than needed

- **WHEN** the container data holds environment variables, mounts or a label such as `app.secret`
- **THEN** none of their values is in the service list or the live updates

#### Scenario: A new internal field

- **WHEN** the server gains a field that is not on the list
- **THEN** browsers do not receive it

### Requirement: Only safe links

Links and icon addresses SHALL reach a browser only as `http` or `https` addresses without user name and password, also when they come from a label or were saved by an older version.

#### Scenario: Script as a link

- **WHEN** a label or saved value holds a `javascript:` address
- **THEN** the card is shown without a link

#### Scenario: Password in a link

- **WHEN** a link is `https://user:password@app.example.com`
- **THEN** visitors get `https://app.example.com`

### Requirement: Secrets stay out of the logs

The log SHALL never contain the admin token, the Traefik login, or the user name, password or query string of a checked address. The Traefik login SHALL go only to the configured Traefik address and never to a browser.

#### Scenario: Traefik is down

- **WHEN** reading Traefik fails while its address contains a login
- **THEN** the log line names the address without the login

#### Scenario: Traefik redirects

- **WHEN** the Traefik address answers with a redirect to another address
- **THEN** the redirect is not followed and the login is not sent there

#### Scenario: A check fails

- **WHEN** a service with a password or token in its address is down
- **THEN** the log shows the address without them

### Requirement: HomeGantry only observes

HomeGantry SHALL only list containers and listen to container events. It SHALL never start, stop, create, change or remove a container. The server SHALL contact only Docker, the configured Traefik address and the addresses it checks, and send no usage data.

#### Scenario: Read-only socket proxy

- **WHEN** Docker is reached through a proxy that allows only listing containers and events
- **THEN** cards appear and follow changes as usual

#### Scenario: Editing a service

- **WHEN** an editor changes, hides or deletes something on the dashboard
- **THEN** no container is touched

### Requirement: The browser is told to be strict

Every page SHALL forbid being shown inside another site and running scripts from elsewhere. With `HOMEGANTRY_ICON_SOURCE=off`, or a value that is not valid, the browser SHALL load nothing from other hosts.

#### Scenario: Icons off

- **WHEN** the icon source is `off` and a label holds an icon address on another host
- **THEN** that address is not sent and the card shows a letter

#### Scenario: Typing mistake

- **WHEN** the icon source is not a valid value
- **THEN** it counts as `off`

### Requirement: Demo mode is safe in public

With `HOMEGANTRY_DEMO=true` HomeGantry SHALL show a made-up lab, contact no Docker, Traefik or service, refuse every change, and neither read nor write the data directory.

#### Scenario: Demo with everything else set

- **WHEN** demo mode is on while a Docker address, a Traefik address and a valid token are set
- **THEN** no connection is made and the change is refused

### Requirement: Yes and no are never guessed

Every yes/no option SHALL accept `true`, `yes`, `on` and `1`, and `false`, `no`, `off` and `0`, in capitals or not. With any other value HomeGantry SHALL not start, and SHALL name the option and the accepted values. An option that is not set has its default; an empty one means no.

#### Scenario: Typing mistake

- **WHEN** `HOMEGANTRY_READONLY=ture`
- **THEN** HomeGantry stops at once with a message that names `HOMEGANTRY_READONLY`, and answers no request

#### Scenario: Several mistakes

- **WHEN** two options have an unknown value
- **THEN** the message names both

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
