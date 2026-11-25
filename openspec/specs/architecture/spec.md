# Architecture

## Purpose

Records the headless core and adapter split, toolchain, runtime mapping, module layout, styling ownership, and lifecycle rules for palettable.

## Requirements

### Requirement: Headless core boundary

The system SHALL keep state, semantics, tool resolution, editing, drag decisions, the HTML end-result contract, and global CSS in core while adapters own only the rendering mechanism.

#### Scenario: Byte equivalent adapters

- **WHEN** vanilla and Vue render the same palette
- **THEN** their emitted DOM satisfies the same contract.

### Requirement: DOM free core

The system SHALL keep the core package DOM-free and compiler-enforced with host globals resolved only through the designated escape hatch.

#### Scenario: Core typecheck

- **WHEN** core is typechecked
- **THEN** DOM globals are unavailable and any accidental reference fails the build.

### Requirement: Global styling ownership

The system SHALL ship all stylesheets from core, import them once per app, and never inject styles at runtime.

#### Scenario: Single import

- **WHEN** the app boots
- **THEN** the four stylesheets load once and cover every instance.

### Requirement: Adapter lifecycle discipline

The system SHALL build adapter reactive mirrors during init and keep core-owned layout objects unproxied or route identity checks through core helpers.

#### Scenario: Proxy hazard avoidance

- **WHEN** a reactive adapter runs a drag session
- **THEN** identity comparisons remain valid across commits.

### Requirement: Operation contracts

The system SHALL implement layout mutation through structural methods with identity preservation, an op stream for reconciliation, and no batching API.

#### Scenario: Surgical rerender

- **WHEN** a commit emits an op
- **THEN** the adapter reconciles only the affected region.
