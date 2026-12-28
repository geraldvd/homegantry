# health-and-exposure Specification

## Purpose

Says on each card whether the service answers and who can get to it. Where HomeGantry does not know, it says so. A badge that promises more protection than there is does more harm than one that promises less.

## Requirements

### Requirement: Up means it answers

A web check SHALL give "up" for every answer below HTTP 500, a login page or "not found" included. It SHALL not follow redirects.

#### Scenario: Login needed

- **WHEN** the service answers 401 or 403
- **THEN** it is up

#### Scenario: Redirect

- **WHEN** the service answers with a redirect
- **THEN** it is up, and the target is not contacted

### Requirement: Down means it does not

A web check SHALL give "down" for HTTP 500 and above, for no answer in time and for an address that cannot be reached. Before that it SHALL try a normal request (GET) when the light one (HEAD) is refused, gives a server error or is cut off.

#### Scenario: Server error

- **WHEN** the service answers 503 to both requests
- **THEN** it is down, with the code as reason

#### Scenario: No answer

- **WHEN** nothing comes back within the time limit
- **THEN** it is down with reason timeout

#### Scenario: Light request not supported

- **WHEN** the light request is refused and the normal one is answered
- **THEN** it is up

### Requirement: Unknown is not down

A certificate that cannot be verified SHALL give "unknown", never "up" or "down". A service without an address that HomeGantry can reach SHALL have no result.

#### Scenario: Own certificate

- **WHEN** the certificate is self-signed and the owner did not allow that
- **THEN** the card says TLS error

#### Scenario: Only a localhost link

- **WHEN** `HOMEGANTRY_HOST` is empty and the only link is a published port on `localhost`
- **THEN** it is not checked, because that address is HomeGantry itself

### Requirement: Ports without a website

A service without a link and with a published TCP port whose number is known for something other than the web SHALL be checked by connecting only, and only when `HOMEGANTRY_HOST` is set. UDP SHALL not be checked.

#### Scenario: Mail server

- **WHEN** its port accepts a connection
- **THEN** it is up, marked as a port check

#### Scenario: Closed port

- **WHEN** the connection is refused
- **THEN** it is down

#### Scenario: Only UDP

- **WHEN** a service has only UDP ports
- **THEN** it has no result

### Requirement: Not everything is checked

Stopped containers, hidden services, services in a hidden stack, helpers and services with checks switched off SHALL be left out of the checks, and `HOMEGANTRY_HEALTHCHECK=false` SHALL stop all checks. An edit SHALL beat the label `homegantry.healthcheck`. The owner can give another address to check with `homegantry.healthcheck.url`.

#### Scenario: Checks switched off

- **WHEN** an editor switches the check of a service off
- **THEN** its result is dropped and the next rounds leave it out

#### Scenario: Label says no, edit says yes

- **WHEN** a container has `homegantry.healthcheck=false` and an edit that switches checks on
- **THEN** it is checked

#### Scenario: Unusable address

- **WHEN** `homegantry.healthcheck.url` is not an `http` or `https` address
- **THEN** the link of the card is checked instead

### Requirement: A check tells little

A check SHALL send no credentials. Its result SHALL hold only the status, a fixed reason, the HTTP code, the time and the kind of check, never an error text.

#### Scenario: Address with a password

- **WHEN** the address of a service holds a user name and password
- **THEN** they are not sent

#### Scenario: Connection error

- **WHEN** the check fails with an error that names an internal address
- **THEN** visitors see only the fixed reason

### Requirement: Checks stay modest

No more checks than `HOMEGANTRY_HEALTHCHECK_CONCURRENCY` SHALL run at once, and a round SHALL not start while the previous one runs. While checks run, the time of the last check on an open dashboard SHALL keep moving when the result does not change.

#### Scenario: Slow services

- **WHEN** a round takes longer than the interval
- **THEN** the next round waits for it

#### Scenario: Nothing changes

- **WHEN** a service stays up for minutes
- **THEN** an open dashboard still shows a recent last check

### Requirement: One status per card

A stopped container SHALL be shown as Stopped, whatever its last result was. Otherwise the result decides. A running container without a result SHALL be Running, not Up. Traefik and manual services without a result SHALL show no status.

#### Scenario: Stopped after a good check

- **WHEN** a container stops after it was up
- **THEN** the card says Stopped

#### Scenario: Running but not answering

- **WHEN** the container runs and its check fails
- **THEN** the card says Down, and its tooltip says that the container runs

### Requirement: Exposure of one route

The strictest access rule on a route SHALL decide: private (address list), then SSO (login), then unknown, then public. Groups of rules SHALL be opened up. A rule of which HomeGantry knows neither the name nor the type SHALL count as unknown. Rules that keep nobody out SHALL not count, whatever they are called.

#### Scenario: No rules

- **WHEN** a route has no access rule, or only ones such as compression
- **THEN** it is public

#### Scenario: Unknown rule

- **WHEN** the only rule on a route is a plugin with an unknown name, or a rule Traefik did not report
- **THEN** it is unknown, not public, SSO or private

#### Scenario: Rule inside a group

- **WHEN** a group holds a login rule
- **THEN** the route is SSO

#### Scenario: Sounds like a login

- **WHEN** the only rule on a route is called `authentik-headers` and only sets headers
- **THEN** the route is public

### Requirement: The most open route decides

When several routes lead to one service, the most open one SHALL set the badge. Routes without a usable link and routes defined in another place SHALL count as well.

#### Scenario: One open side door

- **WHEN** a service has a route with login and one without
- **THEN** the badge says Public

#### Scenario: Side door without a link

- **WHEN** the open route matches only a path or a pattern
- **THEN** the badge still says Public

#### Scenario: Same name elsewhere

- **WHEN** a service of the same name exists at another Traefik provider
- **THEN** its routes do not count

### Requirement: Redirecting routes

A route that only sends visitors on from HTTP to HTTPS SHALL not count for the exposure. A route that has such a rule but does serve the service SHALL count.

#### Scenario: Normal setup

- **WHEN** an HTTP route redirects and the HTTPS route needs a login
- **THEN** the badge says SSO

#### Scenario: Rule on the HTTPS route

- **WHEN** an HTTPS route without login carries the redirect-to-HTTPS rule
- **THEN** the badge says Public

### Requirement: The owner can correct the classification

`HOMEGANTRY_EXPOSURE_MAP` SHALL beat the built-in names and types for the rule it names, first match first, with or without the provider in the name. Entries that make no sense SHALL be skipped with a warning; the others SHALL work. The members of a group SHALL be judged one by one.

#### Scenario: Looks like a login but is not

- **WHEN** the map says that `authelia-bypass` is public
- **THEN** a route with only that rule is public

#### Scenario: Old name

- **WHEN** the map uses `vpn-only`, the former name of private
- **THEN** it still means private

#### Scenario: Open list with an entry in the map

- **WHEN** the map says that `office-*` is private and the list `office-gate` lets everybody in
- **THEN** the route is private: the owner decides

### Requirement: No badge without knowledge

Without the Traefik API, while it does not answer, or for a service without a route, there SHALL be no exposure badge. An old badge SHALL not survive the next successful scan.

#### Scenario: Traefik goes down

- **WHEN** the API stops answering after badges were shown
- **THEN** the badges are gone after the next successful scan

### Requirement: A helper does not hide behind its app

A helper with a Traefik route SHALL have its own exposure badge in the list of helpers. When a helper is less strict than its app, the card itself SHALL say so without a click. The order is private, SSO, unknown, public. An app without a badge counts as strict when the helper is public or unknown.

#### Scenario: Public helper of an app with a login

- **WHEN** an app is SSO and one of its helpers is public
- **THEN** the card keeps its SSO badge and also warns about a public helper, for visitors too

#### Scenario: Not known

- **WHEN** an app is private and the exposure of a helper is unknown
- **THEN** the card warns, and says that it is not known

#### Scenario: Helper as strict as the app

- **WHEN** app and helper are both SSO, or the app is public
- **THEN** there is no warning

#### Scenario: No knowledge

- **WHEN** Traefik is not used, or a helper has no route
- **THEN** that helper has no badge and causes no warning

### Requirement: An open address list is public

An address list that lets every public IPv4 address or every public IPv6 address in SHALL not count as protection, also when the addresses are split over several entries. Private and reserved addresses may be missing from the list. HomeGantry SHALL keep only that verdict, never the addresses.

#### Scenario: Address list for everybody

- **WHEN** an address list holds `0.0.0.0/0` or `::/0`, or parts that together are the same
- **THEN** the route is public, and the tooltip says why

#### Scenario: Together with a login

- **WHEN** the route also needs a login
- **THEN** it is SSO

#### Scenario: Addresses not reported

- **WHEN** Traefik reports an address list without its addresses
- **THEN** the route is unknown, not private
