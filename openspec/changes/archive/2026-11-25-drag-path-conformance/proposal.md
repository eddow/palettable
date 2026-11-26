# Proposal

## Why

Heads must prove identical layout and visible movement through shared
drag paths. Three milestones pass; three risk paths remain uncovered.

## What Changes

- Keep the three passing shared conformance specs green on vanilla and Vue.
- Add shared specs for distant relocation plus clamp, direct jump versus armed edge, and cancel plus release-after-commit.
- Register future heads through the shared conformance projects.

## Capabilities

### New Capabilities

- `drag-path-conformance`: tracks shared drag-path specs and remaining movement coverage.

### Modified Capabilities

## Impact

- Affects `tests/e2e/` shared specs, Playwright projects, `openspec/specs/movements`, and `openspec/specs/layout-drag`.
