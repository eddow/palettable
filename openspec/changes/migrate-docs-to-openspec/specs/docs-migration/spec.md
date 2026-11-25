# Spec Delta

## Purpose

Move the permanent `docs/` guides into `openspec/specs/` and the active
`docs/specs/` roadmaps into `openspec/changes/` so OpenSpec becomes the
single source of truth for behavior and active work.

## ADDED Requirements

### Requirement: Guide specs exist

Each of the ten permanent guides SHALL exist as one validated spec under
`openspec/specs/` with `## Purpose` and `## Requirements` sections.

#### Scenario: Spec inventory

- **WHEN** `openspec list --specs` runs
- **THEN** it reports architecture, command-box, core-concepts, creating-head, default-head, getting-started, layout-drag, movements, testing, and theming.

### Requirement: Active work as changes

Each active roadmap SHALL exist as one change under `openspec/changes/`
with `proposal.md` and `tasks.md` tracking only the unfinished work.

#### Scenario: Change inventory

- **WHEN** `openspec list` runs
- **THEN** it reports migrate-docs-to-openspec, publication, and drag-path-conformance.

### Requirement: Pointer updates

`AGENTS.md` and `README.md` SHALL point to `openspec/specs/` for behavior
and `openspec/changes/` for active work instead of the old `docs/` paths.

#### Scenario: Fresh contributor

- **WHEN** a contributor reads `AGENTS.md` or `README.md`
- **THEN** they find OpenSpec paths and no live references to `docs/specs/`.
