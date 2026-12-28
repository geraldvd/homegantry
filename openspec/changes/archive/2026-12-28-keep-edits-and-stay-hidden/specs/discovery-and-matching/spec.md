## MODIFIED Requirements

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
