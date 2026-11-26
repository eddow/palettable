# drag-path-conformance Specification

## Purpose

Proves every head produces identical layout and visible movement through shared named drag paths.

## Requirements

### Requirement: Shared path discipline

Every drag path SHALL run as one shared spec with identical expectations on all heads, named fixtures and pointer actions, layout plus appearance assertions, and observation after a paint frame.

#### Scenario: Head registration

- **WHEN** a new head registers
- **THEN** it runs the shared specs with only fixture and surface setup differing.

### Requirement: Distant relocation and clamp

The system SHALL provide a shared spec that relocates to a distant gap then drives both free-span extremes and asserts clamp plus chrome drop and recovery.

#### Scenario: Clamp extremes

- **WHEN** the dragged toolbar reaches either free-span extreme
- **THEN** movement clamps and the dragged chrome drops until moving free again.

### Requirement: Direct jump versus armed edge

The system SHALL provide a shared spec proving a direct jump fires one endpoint event while a stepped crossing commits at the intermediate armed edge.

#### Scenario: Stepped crossing

- **WHEN** the pointer crosses an armed intermediate edge
- **THEN** the intermediate edge commits before the endpoint.

### Requirement: Cancel and release after commit

The system SHALL provide a shared spec proving cancel clears paint without duplication and release after a commit lands the cached split.

#### Scenario: Mid drag cancel

- **WHEN** the pointer leaves mid-drag
- **THEN** paint clears and no duplicate toolbar appears.
