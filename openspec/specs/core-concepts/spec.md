# Palettable core concepts

## Purpose

Defines the shared vocabulary and behavioral contracts for points, tools, controls, configurators, and context bags so adapters and documentation stay consistent.

## Requirements

### Requirement: Strict vocabulary

The system SHALL use point, tool, control, and configurator with their documented meanings and SHALL NOT use banned synonyms like editor or variant for controls.

#### Scenario: Glossary reference

- **WHEN** documentation or code names a toolbar-bound element
- **THEN** it uses point for the data definition, tool for the bound control, control for the front-end, and configurator for the configuration panel.

### Requirement: Point families

The system SHALL support run, boolean, enum, and number point families with the documented shapes and SHALL carry no default values in core.

#### Scenario: Skeleton value

- **WHEN** a value is absent from the store
- **THEN** the tool renders the skeleton state instead of a coerced false, zero, or empty string.

### Requirement: Point spec resolution

The system SHALL resolve tool specs in the documented forms including plain id, setter, toggle, and numeric step forms, and SHALL throw PaletteError for unknown or mismatched specs.

#### Scenario: Setter spec

- **WHEN** a toolbar item binds `alertLevel=red`
- **THEN** activating it writes the value or throws when the value is a skeleton.

### Requirement: Context bags routing

The system SHALL route valued reads and writes through the declared `uses` bags with dual-source precedence and SHALL disable context tools while their value is absent unless an explicit functional `can` overrides it.

#### Scenario: Unselected context

- **WHEN** a context tool has no selected bag value
- **THEN** it renders disabled and writes are rejected until the bag is hydrated.

### Requirement: Predefined enum values

The system SHALL allow any valued point to be presented as an enum with named presets including per-item enum subsets.

#### Scenario: Number as enum

- **WHEN** a number point is bound with preset options
- **THEN** selecting a preset writes the mapped source value.
