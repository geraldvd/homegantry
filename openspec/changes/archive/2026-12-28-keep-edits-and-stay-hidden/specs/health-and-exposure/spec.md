## ADDED Requirements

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
