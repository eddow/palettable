# palettable

[![npm version core](https://img.shields.io/npm/v/@palettable/core.svg)](todo) [![npm version vanilla](https://img.shields.io/npm/v/@palettable/vanilla.svg)](todo) [![npm downloads](https://img.shields.io/npm/dm/@palettable/core.svg)](todo) [![CI](https://github.com/eddow/palettable/actions/workflows/ci.yml/badge.svg)](todo) [![License: AGPL-3.0](https://img.shields.io/badge/License-AGPL--3.0-blue.svg)](https://github.com/eddow/palettable/blob/main/LICENSE) [![GitHub stars](https://img.shields.io/github/stars/eddow/palettable.svg)](https://github.com/eddow/palettable) [![Live Demo](https://img.shields.io/badge/Live_Demo-todo-black)](todo)

Headless palette primitives + heads — editable toolbars for any app.

The palette owns state, a11y semantics, tool resolution, editing, drag/drop,
the HTML end-result contract, and all CSS files under `packages/core/styles/`.
Adapters own only the rendering mechanism (plain-DOM templates vs framework
components) — different production, byte-equivalent DOM. Define **points** (what is controlled), bind them to toolbars as **tools** (controls), and configure each tool with a **configurator** (config panel) choosing its **control** (front-end).

- Framework-agnostic core (`@palettable/core`): vanilla TS, no DOM runtime, SSR-safe.
- Thin adapters render the core: vanilla DOM (`@palettable/vanilla`), Vue planned.
- Ships a default head (minimal presentation), a command-box (Ctrl-Shift-P style), a developer console for live editing, drawers, drag/drop reorganisation, persistence, and theming.

## Vocabulary

| Term | Meaning |
| ---- | ------- |
| **point** | A data definition in `tools` — no layout. `action` (runnable, e.g. `saveGame`), `boolean` / `enum` / `number` (valued with restorable default), `nothing` (context-only). Never placed on a toolbar itself — placed *as* a tool. |
| **tool** | A toolbar-bound control (`{ point: spec, control?, config? }`) resolved through the registry to a presenter + head component. Buttons, toggles, selects, sliders, steppers are tools. |
| **control** | The tool's chosen front-end (`'button'`, `'toggle'`, …). The core only manipulates control ids + capabilities; adapters map ids to components. |
| **configurator** | The tool's configuration panel (label/icon/hint/control/tone/delete). Rendered in the console *Details* panel, not on the toolbar. |
| **pointless tool** | Binds no point: `status` (read-only readout), `commandBox` (inline command runner), `drawer` (nested toolbar, axis-inverted popup). |

Tool specs: `pointId` (resolve), `pointId=value` (setter runner, e.g. `alertLevel=red`), `pointId:action` (action runner, e.g. `gameSpeed:inc`).

## Packages

| Package | Description |
| ------- | ----------- |
| `packages/core` (`@palettable/core`) | Headless primitives: points, store, layout tree, keys, command-box builders, console store, presenters/view-models, SSR render model, `palette.css` + `head-default.css` + `head-dark.css`/`head-light.css`. No DOM runtime. |
| `packages/vanilla` (`@palettable/vanilla`) | Vanilla-DOM adapter + demo + default head. Owns the rendering mechanism (DOM rendering, pointer math, drag sessions, head components) — never core, never the DOM contract. |
| `packages/vue` | Planned second reactive adapter. |

## Prerequisites

Node 24.x, pnpm 11.x. Install once:

```sh
pnpm install
```

## Commands

| Command | What it does |
| ------- | ------------ |
| `pnpm dev` / `pnpm dev:vanilla` | Vanilla demo dev server (`:4174`) |
| `pnpm build` | Build core + vanilla |
| `pnpm check` | Typecheck all packages |
| `pnpm test` | Unit tests all packages (Vitest) |
| `pnpm test:e2e` | Playwright conformance suite (`tests/e2e/`) |
| `pnpm lint` / `pnpm lint:fix` | Biome check / fix (tabs, single quotes) |
| `pnpm preview:vanilla` | Preview production builds |

Scratch files go in `tmp/` (git-ignored), never `/tmp`.

## Minimal usage

Core only (framework-agnostic):

```ts
import { PaletteCore } from '@palettable/core'

const core = new PaletteCore([
	{ id: 'saveGame', label: 'Save game', type: 'action', run() {} },
	{ id: 'theme', label: 'Theme', type: 'enum', value: 'dark', default: 'dark', values: [{ value: 'light' }, { value: 'dark' }] },
])

core.run('saveGame')
core.values.set('theme', 'light')
```

Vanilla adapter:

```ts
import { VanillaAdapter } from '@palettable/vanilla'

const adapter = new VanillaAdapter([
	{ id: 'saveGame', label: 'Save game', type: 'action', run() {} },
])
document.querySelector('#app')?.append(adapter.root)
adapter.mount()
```

## Demos

The demo renders the **Stellar Outpost** space-colony sim — all four borders plus center content, three preset loads (R/W + command box, R/W command-first, R-O + command box), drawers, console (`` ` ``), parking, save/load via `localStorage`.

- Vanilla: `packages/vanilla/demo/main.ts` + `index.html` → dev on `:4174`

`tests/e2e/` is the adapter conformance suite: Playwright specs assert concrete DOM.

## Features

- **Layout**: `Ide` + four borders → tracks → `{ space, toolbar }` slots → items. Track spacing sums to 1 (stored gaps + implicit trailing gap). Parking is an independent toolbar stack with ownership guarantees.
- **Drag/drop**: preview-is-moving sessions (`slide` vs `restructure`), toolbar moves, tool→track singleton creation, tool→toolbar merge, gap dwell, parking drops. Pointer math lives in adapters; commits go through structural methods (`moveItem`, `moveToolbar`, …).
- **Command-box**: real combobox running commands inline (Ctrl-Shift-P style). Entry builders (`paletteCommandEntries`, `paletteAddItemEntries`, `paletteDerivedVariants`, `paletteCatalogEntries`) + scored search model (`free`/`keywords`/`categories`, `#cat` prefix).
- **Console**: quake-style modal for edition + command-first fallback. Opens in edit mode when a command-box is toolbar-bound, else command-first with an edit toggle (R/W only).
- **Drawers**: nested toolbars in axis-inverted popups (hierarchical sibling, `open`/`placement` from item `config`, global collapse signal).
- **Virtual points**: end-user-derived `enum-from` (any value as enum/subset) and `stash` (push-aside/pop-back toggle) — registered or inline per item.
- **Context tools**: `uses` bags (`ValuesBag`), functional `can`, `evaluateCan`/`subscribeCan` (flips only), `subscribeContext` — root bag is core-owned, context bags are host-owned.
- **SSR**: pure sync render model (definitions + virtuals + layout + values → render tree), atomic snapshots, config pinning, value codecs, JSON-stable output, no `run`/`set`/DOM/timers on the render path.
- **Theming**: four global stylesheets, imported once — `palette.css` (core layout + edit chrome, drawer paint via `--pd-drawer-*` tokens) + `head-default.css` (default-head structure) + `head-dark.css`/`head-light.css` (one theme; `.palette-default-theme-light` synced onto `<html>`).
- **Persistence**: `serialize` → JSON → `validate` → `hydrate` round-trips (layout + parking + inline virtuals).
- **Keys**: normalized keystroke map (`Ctrl`/`Alt`/`Shift`/`Meta` order, `cmd`→`Meta`, `escape`→`Esc`), spec-prefix matching, IDE-root `keydown` resolution.

## Docs

Start with `openspec/specs/getting-started/spec.md` (setup, demo tour, first palette), then:

- `openspec/specs/architecture/spec.md` — decisions, runtime mapping, phase history
- `openspec/specs/core-concepts/spec.md` — points, tools, specs, registry, `uses` contract
- `openspec/specs/layout-drag/spec.md` — borders/tracks/spacing, drag sessions
- `openspec/specs/movements/spec.md` — toolbar movement & reorganisation principles
- `openspec/specs/command-box/spec.md` — entries, model, add/catalog flows
- `openspec/specs/default-head/spec.md` — shipped head, extension/override patterns
- `openspec/specs/creating-head/spec.md` — presenter contract, custom tools
- `openspec/specs/theming/spec.md` — stylesheets, tokens, demo wiring
- `openspec/specs/testing/spec.md` — unit + e2e inventory, gotchas

Active work follows the [publication change](openspec/changes/publication/).
Verified architectural decisions and usage instructions live in `openspec/specs/`.

## Testing

- Core unit (Vitest, node): `pnpm --filter @palettable/core test`
- Vanilla unit: `pnpm --filter @palettable/vanilla test`
- E2E (Playwright): `pnpm test:e2e` — see `openspec/specs/testing/spec.md` for the full inventory.

## Status

Core, vanilla and Vue are in development for their first public release.
Both adapters have a Stellar Outpost demo and run the shared browser suite.

## License

GNU Affero General Public License v3.0 — see `LICENSE`.
