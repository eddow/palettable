# Proposal

## Why

The first public release needs byte-equivalent vanilla and Vue adapters,
proven entry points, and installable packages before publishing.

## What Changes

- Restore a reliable baseline with the completed Vue track, lens, and disposal fixes.
- Verify ownership across both adapters through the pair-test harness.
- Prove the published entry points including enum-from, build, packing, install, and full gates.
- Publish core then adapters and verify the released versions in clean consumers.

## Capabilities

### New Capabilities

- `publication`: tracks release readiness of core, vanilla, and Vue packages.

### Modified Capabilities

## Impact

- Affects `packages/core`, `packages/vanilla`, `packages/vue`, build and publish config, `tmp/` consumer probes.
