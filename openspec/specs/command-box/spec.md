# Command box

## Purpose

Defines the command-box entry builders, query model, combobox behavior, console modes, and add-to-toolbar flow.

## Requirements

### Requirement: Entry builders

The system SHALL provide command, add-item, derived-variant, catalogue, and enum-subset entry builders with humanized labels, keyword metadata, and spec-string runnable entries.

#### Scenario: Catalog search

- **WHEN** a consumer searches the catalogue
- **THEN** results include commands and add variants ranked by label match.

### Requirement: Headless query model

The system SHALL expose a pure query model with tokenized free and keyword queries, scored results, keyword suggestions, and selection navigation.

#### Scenario: Arrow navigation

- **WHEN** the user presses arrow keys in the command box
- **THEN** the selection moves through results without executing.

### Requirement: Toolbar combobox

The system SHALL render the toolbar commandBox tool as a commands combobox that executes commands inline and carries an edit-mode button when the palette is read-write.

#### Scenario: Inline execution

- **WHEN** the user confirms a command result
- **THEN** the command runs without opening the console modal.

### Requirement: Console modes

The system SHALL open the console in edit mode when a commandBox tool is present and in command-first mode otherwise, always stopping edition on close.

#### Scenario: Command first fallback

- **WHEN** no combobox is on the toolbar and the console opens
- **THEN** it shows its own run box with an edit toggle for read-write palettes.

### Requirement: Add to toolbar flow

The system SHALL implement add-to-toolbar as select an entry, configure a detached draft with a preview, then clone into a catalog session.

#### Scenario: Draft preview isolation

- **WHEN** the user interacts with the add preview
- **THEN** preview writes stay in the preview core and never mutate live values.
