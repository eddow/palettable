# Layout and drag

## Purpose

Describes the border, track, toolbar, and parking layout model plus the adapter drag wiring so every head implements identical structure and behavior.

## Requirements

### Requirement: Border track toolbar model

The system SHALL model borders as lists of tracks, tracks as lists of toolbar slots, and toolbars as lists of items, with parking as an independent stack that owns its toolbars outright.

#### Scenario: Parking ownership

- **WHEN** a toolbar is parked
- **THEN** it is owned by parking alone and never shared with a border.

### Requirement: Track spacing invariant

The system SHALL keep the sum of stored spaces plus the implicit trailing gap equal to exactly one across every mutation.

#### Scenario: Gap split and merge

- **WHEN** a toolbar is inserted or removed
- **THEN** surrounding gaps are rewritten so the total stays conserved.

### Requirement: Drawer drag participation

The system SHALL allow drawer child toolbars to participate fully in edit-mode drag including cross-container merges while keeping empty drawer toolbars persistent.

#### Scenario: Border to drawer drop

- **WHEN** a border tool is dropped onto a drawer item-space
- **THEN** the tool commits into the drawer and the drawer stays open.

### Requirement: Adapter pointer sessions

The system SHALL run pointer drags live from pointerdown with window-level move and up handling, no pointer capture, and no activation threshold.

#### Scenario: Zero pixel click

- **WHEN** a pointer presses and releases without moving
- **THEN** the drag is a no-op rather than a cancellation.

### Requirement: Edit mode inspection

The system SHALL expose exactly one editable palette at a time with inert item content, guard-driven inspection, and a presentation-only configurator.

#### Scenario: Guard pointerdown

- **WHEN** a guard is pressed in edit mode
- **THEN** the item is inspected and highlighted without activating its control.
