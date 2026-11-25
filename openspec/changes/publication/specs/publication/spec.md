# Spec Delta

## Purpose

Tracks the remaining verification and publishing work for the first public release of core, vanilla, and Vue packages.

## ADDED Requirements

### Requirement: Keyword behavior parity

The system SHALL expose identical keyword behavior in vanilla and Vue for tool and option filtering including enum subsets by keyword.

#### Scenario: Alias keyword search

- **WHEN** a user searches by an alias differing from the visible label
- **THEN** both adapters return the same matching tools and options.

### Requirement: Published entry bundles

The system SHALL include all three libraries in the root build with exported Vue component and types exercised through the package import.

#### Scenario: Package import exercise

- **WHEN** the Vue demo builds against the published entry
- **THEN** the IDE component and types resolve without source imports.

### Requirement: Packed artifact verification

The system SHALL verify packed tarballs install in clean consumers with correct manifests, runtime versions, license, file lists, ESM, CJS, declarations, stylesheets, and browser bundle resolution.

#### Scenario: Tarball install

- **WHEN** each library tarball installs in a clean consumer under `tmp/`
- **THEN** all advertised entry points resolve.

### Requirement: Minimal adapter examples

The system SHALL provide minimal install examples per adapter covering value update, command execution, and save restore cycles.

#### Scenario: Consumer smoke

- **WHEN** a consumer follows the install and quick-start for either adapter
- **THEN** value update, command execution, and edit save restore all work.

### Requirement: Full gate record

The system SHALL record passing workspace checks, unit suites, and the full Playwright suite including both adapter and default-head projects.

#### Scenario: Release gates

- **WHEN** the documented gate commands run
- **THEN** typecheck, unit, and browser suites all pass.

### Requirement: Versioned publish and verify

The system SHALL publish core first then adapters against the released core and verify the released versions from the registry in fresh consumers.

#### Scenario: Registry verification

- **WHEN** the released versions install from the registry
- **THEN** both documented examples work and the roadmap closes.
