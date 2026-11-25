# Testing

## Purpose

Defines the unit, adapter, and end-to-end testing inventory, conformance rules, and quality gates for palettable.

## Requirements

### Requirement: Core unit coverage

The system SHALL cover store, palette, layout, drag, command-box, console, presenters, render, context, controls, virtuals, and keys with node Vitest suites.

#### Scenario: Core suite run

- **WHEN** the core test command runs
- **THEN** all suites pass under the node environment.

### Requirement: Shared browser conformance

The system SHALL run every adapter conformance path as one shared spec with identical expectations on all heads and no head-specific branches or skips.

#### Scenario: New drag path

- **WHEN** a new drag behavior is added
- **THEN** it ships as a shared spec passing on vanilla and Vue.

### Requirement: Quality gates

The system SHALL require typecheck, lint, unit suites, and the full Playwright suite to pass before release work proceeds.

#### Scenario: Gate failure

- **WHEN** any gate fails
- **THEN** the failure is fixed and recorded before publication tasks continue.
