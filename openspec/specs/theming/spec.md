# Theming

## Purpose

Defines the four-stylesheet theming model, sizing rules, axis-aware controls, design tokens, and demo wiring.

## Requirements

### Requirement: Stylesheet split

The system SHALL split styles into core layout chrome, default-head structure, and one dark or light token theme imported once per app.

#### Scenario: Token only paint

- **WHEN** the default head paints a control
- **THEN** every paint value references a design token rather than a raw color.

### Requirement: Sizing invariants

The system SHALL keep every toolbar at the standardized perpendicular size at rest and add hover handles outside that size except for parking toolbars.

#### Scenario: Hover handle growth

- **WHEN** the pointer hovers a border toolbar
- **THEN** the toolbar grows by the handle size without reflowing its items.

### Requirement: Axis aware controls

The system SHALL adapt segmented, commandBox, slider, select, and button rendering to the toolbar axis without widening the toolbar.

#### Scenario: Vertical segmented

- **WHEN** a segmented control renders in a vertical toolbar
- **THEN** it shows icons at rest and reveals text as a non-hit overlay on hover.

### Requirement: Opt in theme tool

The system SHALL expose the theme tool only when opted in through settings and SHALL resolve system preference per call without a media change listener.

#### Scenario: Omitted theme

- **WHEN** no theme setting is provided
- **THEN** no theme row, configurator choice, or document-root write exists.
