# Development Protocol & Architectural Guidelines

## Documentation & Planning Workflow (`openspec/changes/` vs `openspec/specs/`)

The repository relies on a strict lifecycle for tracking tasks and recording architectural decisions:

* **The `openspec/changes/` Directory:** Houses all active proposals, roadmaps, and feature implementation checklists (`proposal.md` + `tasks.md` + delta `specs/` per change).
* **The `openspec/specs/` Directory:** Houses permanent behavior contracts covering foundational choices, architectural blueprints, security specs, and coding standards (one `spec.md` per capability with `## Purpose` + `## Requirements`).

### Execution Rule

When implementing features, tasks must be pulled directly from the active change under `openspec/changes/`. Once a task is fully implemented, verified, and tested:

1. **Check off** the completed item in that change's `tasks.md`.
2. **Archive** the change once complete (`openspec archive <name>`), which folds delta requirements into `openspec/specs/`.

## Local recipes

PLEASE FOCUS AND READ THESE 3 LINES!

- `tmp/` folder is git-ignored and should be used as temporary scripts, generated data, ... instead of `/tmp/`
- `git` can be used but read-only - no stash, commit, checkout, add, ...
- Always prefer generic edit tools to command-line hacks, tmp files and python scripts