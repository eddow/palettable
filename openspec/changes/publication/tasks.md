# Tasks

## 1. Baseline

- [x] 1.1 Fix Vue track registration after structural edits on reversed borders and verify both adapters map live tracks correctly
- [x] 1.2 Preserve object identity in the Vue lens and verify round-trip behavior
- [x] 1.3 Fix disposed lens reads for defined, undefined, and new keys and verify documented disposal behavior

## 2. Ownership

- [x] 2.1 Verify equivalent state and serialized layouts across adapters through the pair-test harness
- [x] 2.2 Make theme opt-in consistent across nested drawers, previews, selection, and details in both adapters
- [x] 2.3 Preserve shared theme setting ownership across vanilla IDE disposal
- [x] 2.4 Reconcile the theme guide with both demos and verify documented behavior

## 3. Entry points

- [x] 3.1 Exercise the enum-from API through both adapters and document consumer preset supply
- [ ] 3.2 Verify keyword behavior parity for tools and options including enum subsets in both adapters
- [ ] 3.3 Include all three libraries in the root build with Vue exports exercised through the package import
- [ ] 3.4 Pack each library and verify tarballs install in clean consumers
- [ ] 3.5 Mount minimal palettes per adapter and verify update, command, and save restore cycles
- [ ] 3.6 Run workspace checks, unit suites, and the full Playwright suite and record the commands

## 4. Publish

- [ ] 4.1 Confirm release versions, registry, scope, access, and distribution tag
- [ ] 4.2 Publish core then adapters and verify released versions in fresh consumers
