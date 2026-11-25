# Toolbar movement and reorganisation

## Purpose

Defines the drag engine rules for toolbar movement, restructuring, slide, and gap highlights so adapters share one movement behavior.

## Requirements

### Requirement: Preview is moving

The system SHALL treat an activated drag as uncommittable-to-cancel such that release commits whatever is on screen and origin removal happens only after the element is added elsewhere.

#### Scenario: Release commits screen state

- **WHEN** a drag is released
- **THEN** the visible arrangement becomes the committed layout.

### Requirement: Derived drag mode

The system SHALL derive the drag mode from whether anything besides the dragged tools remains in the origin toolbar, cache it, and recompute it after every structural commit.

#### Scenario: Restructure becomes slide

- **WHEN** extracted tools land in their own toolbar
- **THEN** later gap hovers relocate that toolbar instead of re-extracting.

### Requirement: Highlight gated commits

The system SHALL restructure only on highlighted drop zones and SHALL refuse commits on dark gaps including dragged-tool-adjacent gaps and would-be-emptied neighbors.

#### Scenario: Dark gap hover

- **WHEN** the pointer hovers a dark gap
- **THEN** no structure changes and the gap stays unpainted for that gap.

### Requirement: Slide zone behavior

The system SHALL treat the dragged slot plus its two flanking track gaps as one paint-only slide zone that never commits while sliding.

#### Scenario: Flanking gap hover during slide

- **WHEN** the pointer hovers a flanking gap of the sliding toolbar
- **THEN** neighbor edges paint and no relocation commits.

### Requirement: Stack gap dwell commits

The system SHALL commit stack gap drops only through the hover dwell timer with cancel on gap change, border leave, or drag end and exactly one fire per hover.

#### Scenario: Dwell fire

- **WHEN** the pointer holds directly on a stack gap for the configured duration
- **THEN** a new single-toolbar track is created at that stack index.
