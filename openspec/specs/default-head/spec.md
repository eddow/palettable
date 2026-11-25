# Default head

## Purpose

Defines the shipped default head controls, per-item configuration reference, enum-from presets, icons, strings, setup, and extension rules.

## Requirements

### Requirement: Control per family

The system SHALL ship one control per point family bound to core presenters with context tools disabled on skeleton and unknown tools rendered inert.

#### Scenario: Skeleton context tool

- **WHEN** a context tool has no bag value
- **THEN** it renders disabled rather than crashing or coercing.

### Requirement: Canonical item config

The system SHALL support the canonical per-item config keys with absent keys meaning defaults and adapters reading through presenters.

#### Scenario: Tone accent

- **WHEN** an item sets accent tone
- **THEN** every control paints the accent treatment.

### Requirement: Enum from presets

The system SHALL allow enum-from virtuals to bind any valued point to named presets with selection syncing in both directions.

#### Scenario: Source write sync

- **WHEN** the source value changes directly
- **THEN** the displayed preset selection moves to the matching key.

### Requirement: Extension discipline

The system SHALL extend or override the head per family with fallback spread so unrelated families keep rendering through the default head.

#### Scenario: Demo extension

- **WHEN** a consumer adds a custom number control
- **THEN** all other families continue to use the shipped head.
