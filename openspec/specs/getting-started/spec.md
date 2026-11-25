# Developer setup

## Purpose

Defines the prerequisites, commands, demo tour, and first-palette workflow so contributors reach a working palette quickly.

## Requirements

### Requirement: Toolchain commands

The system SHALL document the install, dev, check, test, e2e, lint, build, and preview commands with their ports and effects.

#### Scenario: Fresh checkout

- **WHEN** a contributor follows the setup commands
- **THEN** install, checks, unit tests, and the demo all succeed.

### Requirement: Demo presets

The system SHALL ship the Stellar Outpost demo with read-write, command-first, and read-only preset loads plus inert edit-mode content and dimmed work zone.

#### Scenario: Preset tour

- **WHEN** a preset loads
- **THEN** its edit, command, and persistence behavior matches the documented mode.

### Requirement: First palette path

The system SHALL provide a minimal core plus adapter wiring path for a first palette.

#### Scenario: Minimal palette

- **WHEN** a consumer follows the first-palette example
- **THEN** a working palette mounts with documented imports only.
