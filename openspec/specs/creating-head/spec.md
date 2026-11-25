# Custom heads

## Purpose

Defines the presenter contract for building custom heads including controls, command-box rendering, configurators, registry wiring, and styles.

## Requirements

### Requirement: Presenter only writes

The system SHALL require heads to read and mutate state only through core presenters and never write point values directly.

#### Scenario: Custom boolean control

- **WHEN** a custom control toggles
- **THEN** it calls the presenter callback and the core store mutates.

### Requirement: Contract rendering

The system SHALL pass heads exactly one context object and SHALL reuse the layout drawer portal, axis inversion, and collapse behavior.

#### Scenario: Drawer reuse

- **WHEN** a head renders a drawer trigger
- **THEN** it uses the layout drawer rather than a custom portal.

### Requirement: Registry fallback

The system SHALL resolve controls through the core fallback chain with per-family head spreads preserving unrelated fallbacks.

#### Scenario: Missing control id

- **WHEN** an item names an unknown control
- **THEN** resolution falls back or renders nothing inert rather than crashing.

### Requirement: Global head styles

The system SHALL import core layout and theme stylesheets once globally with specific selectors and no runtime injection.

#### Scenario: Custom head style

- **WHEN** a custom head styles itself
- **THEN** it avoids default-head class names and never injects per-instance styles.
