## ADDED Requirements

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

## MODIFIED Requirements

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
