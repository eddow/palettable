# Proposal

## Why

`docs/` holds permanent behavior and `docs/specs/` holds active roadmaps,
but OpenSpec is now the source of truth. Keeping both invites drift between
prose guides and validated specs.

## What Changes

- Convert the ten permanent guides into validated specs under `openspec/specs/`.
- Convert the three active roadmaps into tracked changes under `openspec/changes/`.
- Update `AGENTS.md` and `README.md` pointers to the OpenSpec layout.
- Retire the `docs/` source files once the migration is verified.

## Capabilities

### New Capabilities

- `docs-migration`: tracks the one-time migration of guides and roadmaps into OpenSpec.

### Modified Capabilities

## Impact

- Affects `docs/`, `openspec/specs/`, `openspec/changes/`, `AGENTS.md`, `README.md`.
- No runtime code changes.
