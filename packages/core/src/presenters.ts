/**
 * `@palettable/core` — presenter view-models + SSR control/axis resolution (Phase 5).
 *
 * Extracted from the original reference UI's presenters. Presenters are pure
 * functions deriving everything a dumb head renderer needs — zero markup, zero
 * CSS. Heads stay dumb: never assign to `point.value` from a renderer (see
 * `docs/architecture.md §5`).
 *
 * Deltas from the reference:
 * - Input is plain data (point definition + current value + item config +
 *   surface), not live `PaletteTool` objects with getters/setters — the
 *   presenters never touch `run()` closures or `$state`. Mutation routes
 *   through returned spec strings / value callbacks the adapter wires to
 *   `PaletteCore` (`run(spec)`, `values.set`).
 * - `commandBoxPresenter` (which builds a `$state` model) and
 *   `configuratorPresenter.remove()` (which needs live toolbar/track/border
 *   object identity) stay adapter-owned — core has no runes and no live
 *   layout objects. The configurator's pure parts (label/icon/hint/tone,
 *   control choices, set-text/tone/control payloads) land here as
 *   `configuratorModel`.
 * - Presenters take the param-array display shape `(boundValues, boundBags)`
 *   (Context §2.2, §4 step 6); context flows down into drawer child tools
 *   (Context §1.2). `BoundDisplay.bags` carries the bags in `uses` order
 *   (`undefined` = unregistered) — `buttonPresenter` evaluates functional
 *   `can` against them unless an explicit `can` override is passed.
 *
 * SSR (§4.3): this module also lands `resolveControl()` — the
 * single-id fallback chain the render model needs — alongside the
 * config-surface list `controlChoicesFor()`. Plus `axisForRegion()` and the
 * drawer perpendicular-axis rule (moved from adapters so server/client
 * agree on control eligibility).
 */

import type { ValuesBag } from './context.js'
import type { ControlCapability, ControlDefaults, ControlRegistry } from './controls.js'
import { familyOfPoint } from './controls.js'
import type { PaletteRegion, SurfaceContext, ToolbarItem } from './layout.js'
import { isDrawerItem } from './layout.js'
import type { AnyPoint } from './points.js'
import { isActionPoint, isNothingPoint, isValuedPoint } from './points.js'
import type { Runnable } from './runnable.js'
import type { LocaleBundle } from './strings.js'
import type { EnumOption } from './type.js'
import type { AnyEnumFrom } from './virtual.js'
import { isEnumFromPoint, isInlineSpec, matchEnumOption, readEnumFrom } from './virtual.js'

/**
 * Render-time display dictionaries (optional — every field falls back).
 * Subset of `LocaleBundle` threaded through presenters so toolbar tools
 * follow the locale without a definition rebuild. Fallback chain:
 * `config.label/hint` → dictionary → `point.label` → `humanize(id)`;
 * options: dictionary → `option.label` → `option.value`.
 */
export type DisplayStrings = Pick<LocaleBundle, 'pointLabels' | 'pointHints' | 'optionLabels'>

/** Item `config` payload with head defaults (label/icon/hint/tone).
 *
 * Canonical per-item config contract (adapters read via the `*Of` helpers /
 * presenters below — never `config.xxx` inline):
 * - all heads: `icon/label/hint/tone`
 * - slider/drawerSlider: `showValue` (opt-out, default shown)
 * - select/segmented: `showText` (opt-out, default shown; icon-only)
 * - select only: `showFilter` (opt-in, default hidden)
 * - slider variant fallback: `sliderVariant` (`inline`/`drawer`, default
 *   `inline`; explicit `slider`/`drawerSlider` control ids win)
 * - status: `statusKey` (named bag key; default first non-empty string)
 * - drawer: `open` (see `DrawerToolbarItem` in `layout.ts`;
 *   default `toggle` via `drawerOpenOf`), `closeOnClick` (opt-in,
 *   default `false` via `drawerCloseOnClickOf`)
 * Absent key = default everywhere.
 *
 * Deliberately NOT config: enum `values`/`keywords` live on the point
 * definition (consumer-owned); enum subsets arrive via `VirtualPoints`
 * (`enum-from`), never per-item config.
 */
export type HeadItemConfig = {
	readonly icon?: string
	readonly label?: string
	readonly hint?: string
	readonly tone?: string
	/** Slider readout opt-out (`slider` / `drawerSlider` only; default shown). */
	readonly showValue?: boolean
	/** Select + segmented label opt-out (`select` / `segmented`; default shown). */
	readonly showText?: boolean
	/** Select listbox text-filter opt-in (`select` only; default hidden). */
	readonly showFilter?: boolean
	/** Slider range layout fallback (`inline` / `drawer`; default `inline`). */
	readonly sliderVariant?: string
	/** Status bag key (`status` only; default first non-empty string). */
	readonly statusKey?: string
}

/** Resolved head metadata for an item. */
export type HeadMeta = {
	readonly icon: string | undefined
	readonly label: string
	readonly hint: string | undefined
	readonly tone: 'neutral' | 'accent'
	readonly control: string | undefined
}

/** Read the item `config` payload with head defaults. */
export function headMeta(item: ToolbarItem, display?: DisplayStrings, point?: AnyPoint): HeadMeta {
	const config = ((item as { config?: unknown }).config ?? {}) as HeadItemConfig
	const rawPoint = (item as { point?: unknown }).point
	const pointId = typeof rawPoint === 'string' ? rawPoint : point?.id
	const dictLabel = pointId !== undefined ? display?.pointLabels?.[pointId] : undefined
	const dictHint = pointId !== undefined ? display?.pointHints?.[pointId] : undefined
	const configLabel = typeof config.label === 'string' ? config.label : undefined
	const configHint = typeof config.hint === 'string' ? config.hint : undefined
	const pointLabel =
		typeof point?.label === 'string' && point.label.length > 0 ? point.label : undefined
	return {
		icon: typeof config.icon === 'string' ? config.icon : undefined,
		label:
			(typeof dictLabel === 'string' && dictLabel.length > 0 ? dictLabel : undefined) ??
			configLabel ??
			pointLabel ??
			pointId ??
			((item as { control?: unknown }).control as string | undefined) ??
			'Item',
		hint:
			(typeof dictHint === 'string' && dictHint.length > 0 ? dictHint : undefined) ?? configHint,
		tone: config.tone === 'accent' ? 'accent' : 'neutral',
		control: (item as { control?: unknown }).control as string | undefined,
	}
}

/** Tooltip text: `label · suffix` (suffix is usually the hint or value). */
export function headTooltip(
	item: ToolbarItem,
	suffix?: string,
	display?: DisplayStrings,
	point?: AnyPoint
): string {
	const meta = headMeta(item, display, point)
	return suffix !== undefined ? `${meta.label} · ${suffix}` : meta.label
}

/** Drawer trigger open mode (`config.open`; default `toggle`).
 * Legacy `click` / `press` values normalize to `toggle` in `drawerOpenOf`. */
export type DrawerOpenMode = 'hover' | 'toggle'

/** Read the drawer open mode with default (`toggle`).
 * Only `'hover'` selects hover; everything else (absent, legacy
 * `'click'` / `'press'`, unknown) normalizes to `'toggle'`. */
export function drawerOpenOf(item: ToolbarItem): DrawerOpenMode {
	const config = (item as { config?: unknown }).config as { open?: unknown } | undefined
	const value = config?.open
	return value === 'hover' ? 'hover' : 'toggle'
}

/** Read the drawer close-on-click flag (`config.closeOnClick`; default `false`).
 * Strict opt-in: only `closeOnClick === true` closes ancestor drawers when a
 * command / toggle / segmented inside fires. */
export function drawerCloseOnClickOf(item: ToolbarItem): boolean {
	const config = (item as { config?: unknown }).config as { closeOnClick?: unknown } | undefined
	return config?.closeOnClick === true
}

/**
 * Axis for a docking region (`top`/`bottom` → `horizontal`,
 * `left`/`right` → `vertical`, `undefined` → `horizontal`).
 * Moved from adapters (SSR §4.3) so server/client agree on variant
 * eligibility. Replaces the adapter-owned `regionDirection`.
 */
export function axisForRegion(region: PaletteRegion | undefined): 'horizontal' | 'vertical' {
	return region === 'left' || region === 'right' ? 'vertical' : 'horizontal'
}

/**
 * Drawer perpendicular-axis rule: a drawer child toolbar renders
 * perpendicular to its parent (`horizontal` → `vertical` and vice versa).
 * Moved from adapters (was "enforced by adapters, opaque to the core").
 */
export function drawerChildAxis(axis: 'horizontal' | 'vertical'): 'horizontal' | 'vertical' {
	return axis === 'horizontal' ? 'vertical' : 'horizontal'
}

/** Child region following the perpendicular rule (`vertical` → `'left'`, else `'top'`). */
export function drawerChildRegion(axis: 'horizontal' | 'vertical'): PaletteRegion {
	return axis === 'vertical' ? 'left' : 'top'
}

/**
 * Center-seeking child region for a drawer popup ("which half of the IDE
 * are you in"). The child axis is perpendicular to the parent, so halves
 * measured along the PARENT axis are always compatible with the child
 * axis: a horizontal parent measures left/right (child axis vertical),
 * a vertical parent measures top/bottom (child axis horizontal).
 * Stamped as the popup's `--region` at open time; placement needs no
 * stamping — the popup queries the PARENT container's `--region`.
 */
export function drawerChildRegionFor(
	parentAxis: 'horizontal' | 'vertical',
	triggerCenter: number,
	ideCenter: number
): PaletteRegion {
	if (parentAxis === 'horizontal') return triggerCenter < ideCenter ? 'left' : 'right'
	return triggerCenter < ideCenter ? 'top' : 'bottom'
}

/**
 * Resolve the single control id for a point on a surface.
 * The canonical fallback chain (documented once, here): explicit item
 * `control` → family default → first eligible registry control → `undefined`
 * (no eligible control). SSR §4.3: the render model needs exactly one id,
 * not the choice list adapters interpret themselves.
 */
export function resolveControl(
	point: AnyPoint | undefined,
	surface: SurfaceContext,
	registry: ControlRegistry | undefined,
	defaults: ControlDefaults | undefined,
	currentControl: string | undefined
): string | undefined {
	const family = point === undefined ? 'item' : familyOfPoint(point)
	const controls = registry?.[family] ?? {}
	// Nothing-point 1:1 subset (`point.controls`) mirrors `controlChoicesFor`.
	const allowed =
		point !== undefined && isNothingPoint(point) && point.controls !== undefined
			? new Set(point.controls)
			: undefined
	const eligible = Object.values(controls).filter(
		(cap) =>
			!cap.hidden &&
			(allowed === undefined || allowed.has(cap.id)) &&
			(cap.supportedAxes === undefined ||
				cap.supportedAxes === 'both' ||
				cap.supportedAxes === surface.axis ||
				surface.axis === 'both')
	)
	if (currentControl !== undefined) {
		const explicit = eligible.find((cap) => cap.id === currentControl)
		if (explicit !== undefined) return explicit.id
		// Explicit control ineligible for this surface → fall through to the
		// first compact eligible control (the reference fallback), else
		// the first eligible control.
		const compact = eligible.find((cap) => cap.compact)
		return compact?.id ?? eligible[0]?.id
	}
	const fallback = defaults?.[family]
	if (fallback !== undefined && eligible.some((cap) => cap.id === fallback)) return fallback
	return eligible[0]?.id
}

/** Display inputs for one bound point: definition + current value + bags. */
export type BoundDisplay = {
	/** Definition — or the derived enum point synthesized for a virtual tool (see `resolveEnumBound`). */
	readonly point: AnyPoint | undefined
	/** Current value (root-bag value or enum-from key — resolved by the adapter). */
	readonly value: unknown
	/**
	 * Context bags in `uses` order (`undefined` = unregistered).
	 * `buttonPresenter` evaluates functional `can` against these when no
	 * explicit `can` override is passed.
	 */
	readonly bags?: readonly (ValuesBag | undefined)[]
	/**
	 * `enum-from` virtual backing this tool, when bound through
	 * `resolveEnumBound`. Select heads prefer this over `point` for options.
	 */
	readonly virtual?: AnyEnumFrom
	/** Display key of the current source value (`undefined` = skeleton). */
	readonly virtualKey?: string
}

/**
 * Enablement for a valued point (toggle/slider/select/…): an explicit
 * functional `can` wins; otherwise a **context tool** (`uses` non-empty) is
 * disabled while its value is skeleton (`undefined`) — the context is absent,
 * so there is nothing to write to (`writeValue` would throw). Root-only tools
 * (`uses` empty/omitted) stay enabled: the consumer hydrates the root store
 * first (strict skeleton throw on write).
 */
export function valuedCan(bound: BoundDisplay): boolean {
	const point = bound.point
	if (point === undefined) return true
	if (point.can !== undefined) return point.can(...(bound.bags ?? []))
	if (!isValuedPoint(point)) return true
	if ((point.uses ?? []).length === 0) return true
	return bound.value !== undefined
}

// ── Button (action) ─────────────────────────────────────────────────────────

export type ButtonPresenter = {
	readonly label: string
	readonly icon: string | undefined
	readonly title: string
	readonly tone: 'neutral' | 'accent'
	readonly can: boolean
	/** Runnable description to execute via `PaletteCore.run(runnable)`. */
	readonly run: Runnable
}

/** View-model for an action point: label/icon/hint/tone + `can` + `run` runnable. */
export function buttonPresenter(
	item: ToolbarItem,
	bound: BoundDisplay,
	runnable: Runnable,
	can?: boolean,
	display?: DisplayStrings
): ButtonPresenter {
	const meta = headMeta(item, display, bound.point)
	const resolved =
		can ??
		(bound.point !== undefined && isActionPoint(bound.point)
			? (bound.point.can?.(...(bound.bags ?? [])) ?? true)
			: true)
	return {
		label: meta.label,
		icon: meta.icon,
		title: headTooltip(item, meta.hint, display),
		tone: meta.tone,
		can: resolved,
		run: runnable,
	}
}

// ── Toggle (boolean) ────────────────────────────────────────────────────────

export type TogglePresenter = {
	readonly icon: string
	readonly title: string
	readonly tone: 'neutral' | 'accent'
	/** Pressed flag; `undefined` = skeleton (no value yet). */
	readonly pressed: boolean | undefined
	/**
	 * False when the tool is disabled: explicit `can` returned false, or a
	 * context tool (`uses` non-empty) is skeleton — adapter renders disabled.
	 */
	readonly can: boolean
	/** Runnable description toggling the value. */
	readonly toggle: Runnable
}

/** View-model for a boolean point: resolved icon + pressed flag + toggle runnable.
 * Skeleton: `bound.value === undefined` → `pressed: undefined` (no `false`
 * coercion hiding the skeleton — adapters render the unset state).
 */
export function togglePresenter(
	item: ToolbarItem,
	bound: BoundDisplay,
	display?: DisplayStrings
): TogglePresenter {
	const meta = headMeta(item, display, bound.point)
	const pressed = bound.value === undefined ? undefined : bound.value === true
	const icon =
		meta.icon ?? (typeof bound.point?.icon === 'string' ? bound.point.icon : pressed ? '●' : '○')
	const point = bound.point?.id ?? ''
	return {
		icon,
		title: headTooltip(item, meta.hint, display, bound.point),
		tone: meta.tone,
		pressed,
		can: valuedCan(bound),
		toggle: { kind: 'toggle', point },
	}
}

// ── Status (nothing-point) ──────────────────────────────────────────────────

export type StatusPresenter = {
	readonly label: string
	readonly icon: string | undefined
	readonly title: string
	readonly tone: 'neutral' | 'accent'
	readonly value: string
	/** False when the context bag is absent (`undefined` slot) — adapter renders disabled + placeholder. */
	readonly can: boolean
	readonly direction: 'horizontal' | 'vertical'
	/** Docking region, so axis-aware controls can pick the overlay side. */
	readonly region: PaletteRegion | undefined
}

/**
 * View-model for a status tool bound to a nothing-point (read-only display).
 * Reads display state from the resolved `uses` bags in order: the item
 * `config.statusKey` names the key to display (default: first non-empty
 * string value in the bag — the `missionTime` pattern). `undefined` slot =
 * context absent → `can: false`, value falls back to the tool label
 * (adapter renders disabled + placeholder). Opaque-string pass-through:
 * never formats time — `mm:ss` is demo-owned.
 */
export function statusPresenter(
	item: ToolbarItem,
	bound: BoundDisplay,
	surface: SurfaceContext,
	display?: DisplayStrings
): StatusPresenter {
	const meta = headMeta(item, display, bound.point)
	const bags = bound.bags ?? []
	const config = (item as { config?: unknown }).config as { statusKey?: unknown } | undefined
	const statusKey = typeof config?.statusKey === 'string' ? config.statusKey : undefined
	let value: string | undefined
	for (const bag of bags) {
		if (bag === undefined) continue
		if (statusKey !== undefined) {
			const candidate = bag.get(statusKey)
			if (typeof candidate === 'string' && candidate.length > 0) {
				value = candidate
				break
			}
			continue
		}
		for (const key of Object.keys(bag.asObject())) {
			const candidate = bag.get(key)
			if (typeof candidate === 'string' && candidate.length > 0) {
				value = candidate
				break
			}
		}
		if (value !== undefined) break
	}
	const can = bags.length === 0 || bags.some((bag) => bag !== undefined)
	return {
		label: meta.label,
		icon: meta.icon,
		title: headTooltip(item, meta.hint, display, bound.point),
		tone: meta.tone,
		value: value ?? meta.label,
		can,
		direction: surface.axis === 'vertical' ? 'vertical' : 'horizontal',
		region: surface.region,
	}
}

// ── Theme (nothing-point) ───────────────────────────────────────────────────────

/** Resolved UI theme: explicit `light`/`dark`, or `system` (adapter resolves via media query). */
export type ThemeValue = 'light' | 'dark' | 'system'

export type ThemePresenter = {
	readonly label: string
	readonly icon: string | undefined
	readonly title: string
	readonly tone: 'neutral' | 'accent'
	/** Current setting (adapter-provided system value); `undefined` = skeleton (no value yet). */
	readonly value: ThemeValue | undefined
	/** Icon of the current option (`light` → ☀️ …), resolved from the bound enum point; falls back to the tool icon. */
	readonly valueIcon: string | undefined
	/** Runnable description cycling to the next theme. */
	readonly cycle: Runnable
}

const THEME_ORDER: readonly ThemeValue[] = ['light', 'dark', 'system']

/** Resolved UI theme: explicit `light`/`dark`, or `system` (adapter resolves via media query). */
export type ResolvedTheme = 'light' | 'dark'

/** Resolve a theme setting to what renders (`system` follows the OS). */
export function resolveTheme(
	setting: ThemeValue | undefined,
	prefersLight: boolean
): ResolvedTheme {
	if (setting === 'light') return 'light'
	if (setting === 'dark') return 'dark'
	return prefersLight ? 'light' : 'dark'
}

/** View-model for a theme tool bound to an enum-shaped nothing-point. */
export function themePresenter(
	item: ToolbarItem,
	bound: BoundDisplay,
	display?: DisplayStrings
): ThemePresenter {
	const meta = headMeta(item, display, bound.point)
	const raw = typeof bound.value === 'string' ? bound.value : undefined
	const value = raw === 'light' || raw === 'dark' || raw === 'system' ? raw : undefined
	const options =
		bound.point !== undefined && bound.point.type === 'nothing'
			? ((bound.point.options ?? []) as readonly EnumOption[])
			: []
	const current = options.find((option) => option.value === value)
	const valueIcon = typeof current?.icon === 'string' ? current.icon : meta.icon
	const next = THEME_ORDER[(THEME_ORDER.indexOf(value ?? 'system') + 1) % THEME_ORDER.length]!
	return {
		label: meta.label,
		icon: meta.icon,
		title: headTooltip(item, meta.hint, display, bound.point),
		tone: meta.tone,
		value,
		valueIcon,
		cycle: { kind: 'set', point: bound.point?.id ?? '', value: next },
	}
}

// ── Select (enum) ───────────────────────────────────────────────────────────

export type SelectOption = {
	readonly value: string
	/** Merged display string (`icon label` / `label` / `icon`) — used by segmented tooltips. */
	readonly text: string
	/** Icon part, when the option declares one. */
	readonly icon: string | undefined
	/** Label part; `undefined` when `showText` hides text (icon-only). */
	readonly label: string | undefined
	/** Option enablement; `false` disables selection. */
	readonly can: boolean
}

/** Current option in raw (unfiltered) form — the closed select box source. */
export type SelectCurrent = {
	readonly value: string
	/** Raw declared icon; `undefined` when none. */
	readonly icon: string | undefined
	/** Raw label (`option.label ?? option.value`); always defined. */
	readonly label: string
}

/** Listbox row — always icon (when declared) + full text, ignoring `showText`. */
export type SelectListOption = {
	readonly value: string
	readonly icon: string | undefined
	readonly label: string
	readonly can: boolean
}

export type SelectPresenter = {
	readonly title: string
	readonly tone: 'neutral' | 'accent'
	readonly label: string
	/** Tool icon (`config.icon`); renders before the value icon, like numerics. */
	readonly toolIcon: string | undefined
	/** Current value icon (raw declared option icon);
	 * `undefined` when neither the option nor the tool declares one — the
	 * adapter removes the slot so no space is reserved. */
	readonly icon: string | undefined
	readonly direction: 'horizontal' | 'vertical'
	/** Docking region, so axis-aware controls can pick the overlay side. */
	readonly region: PaletteRegion | undefined
	/** Closed-box + segmented label visibility (`config.showText === false` hides it → icon-only). */
	readonly showText: boolean
	/** Listbox text-filter input (`config.showFilter === true` shows it; `select` only). */
	readonly showFilter: boolean
	/** Current value; `undefined` = skeleton (no option selected). */
	readonly value: string | undefined
	/** True when no option matches (`current === undefined`): skeleton or
	 * unknown value. The adapter renders a watermark (`?`) instead of the
	 * closed label so the trigger is never an empty box. */
	readonly isSkeleton: boolean
	/**
	 * False when the tool is disabled: explicit `can` returned false, or a
	 * context tool (`uses` non-empty) is skeleton — adapter renders disabled.
	 */
	readonly can: boolean
	/** Current option in raw form; `undefined` = skeleton or unknown value. */
	readonly current: SelectCurrent | undefined
	/** Options for `segmented` (label honours `showText`). */
	readonly options: readonly SelectOption[]
	/** Unfiltered rows for the select listbox (always full text). */
	readonly listOptions: readonly SelectListOption[]
	/** Runnable description selecting a value. */
	readonly select: (value: string) => Runnable
}

/** Icon part of an option; `undefined` when none declared. */
function choiceIcon(option: EnumOption): string | undefined {
	return typeof option.icon === 'string' ? option.icon : undefined
}

/** Label part of an option under `showText` (`undefined` = icon-only). */
function choiceLabel(
	option: EnumOption,
	showText: boolean,
	display?: DisplayStrings,
	pointId?: string
): string | undefined {
	if (!showText) return undefined
	return optionLabelText(option, display, pointId)
}

/** Dictionary-aware option text: dictionary → `option.label` → `option.value`. */
function optionLabelText(option: EnumOption, display?: DisplayStrings, pointId?: string): string {
	const override =
		pointId !== undefined ? display?.optionLabels?.[pointId]?.[option.value] : undefined
	if (typeof override === 'string' && override.length > 0) return override
	const label = (option as { label?: unknown }).label
	if (typeof label === 'string' && label.length > 0) return label
	return option.value
}

/** Merged display string for a single-node renderer (segmented tooltips).
 * Always icon + text (ignores `showText`): the tooltip is the fallback
 * readout when the label is hidden, so it must carry the text. */
function choiceText(
	option: EnumOption,
	_showText: boolean,
	display?: DisplayStrings,
	pointId?: string
): string {
	const label = optionLabelText(option, display, pointId)
	const icon = choiceIcon(option)
	return icon !== undefined ? `${icon} ${label}` : label
}

/**
 * Whether a select closed box / segmented shows its option labels. Opt-out
 * via `config.showText === false` (`select` / `segmented`; default shown, so
 * existing layouts are unchanged). Mirrors `showValueOf` for sliders. The
 * select *list* always shows full text regardless of this flag.
 */
function showTextOf(item: ToolbarItem): boolean {
	const config = (item as { config?: unknown }).config as { showText?: unknown } | undefined
	return config?.showText !== false
}

/**
 * Whether a select listbox shows its text-filter input. Opt-in via
 * `config.showFilter === true` (`select` only; default hidden, so existing
 * layouts are unchanged). Mirrors `showTextOf`/`showValueOf`. The adapter
 * filters rows from `listOptions` — core carries no filtering logic.
 */
function showFilterOf(item: ToolbarItem): boolean {
	const config = (item as { config?: unknown }).config as { showFilter?: unknown } | undefined
	return config?.showFilter === true
}

/**
 * Closed select-box label: `undefined` = icon-only trigger. The label shows
 * when text is enabled (`showText`); an option with no icon keeps its label
 * as a fallback so the trigger is never empty (mirrors the segmented
 * icon-less fallback).
 */
export function selectClosedLabel(
	view: Pick<SelectPresenter, 'showText' | 'current'>
): string | undefined {
	const current = view.current
	if (current === undefined) return undefined
	if (view.showText) return current.label
	if (current.icon === undefined) return current.label
	return undefined
}

/** View-model for an enum point: current icon/value + display-filtered options.
 * Skeleton: non-string `bound.value` (incl. `undefined`) → `value: undefined`.
 * Virtual-backed tools (`resolveEnumBound`) present their `enum-from`
 * options instead: `value` is the `virtualKey` and each option selects the
 * display key (core routes the runnable to the source value).
 */
export function selectPresenter(
	item: ToolbarItem,
	bound: BoundDisplay,
	surface: SurfaceContext,
	display?: DisplayStrings
): SelectPresenter {
	const meta = headMeta(item, display, bound.point)
	const virtual = bound.virtual
	if (virtual !== undefined && isEnumFromPoint(virtual))
		return selectVirtualPresenter(item, bound, virtual, surface, display, meta)
	const pointId = bound.point?.id ?? ''
	const value = typeof bound.value === 'string' ? bound.value : undefined
	const optionsList =
		bound.point !== undefined && isValuedPoint(bound.point) && bound.point.type === 'enum'
			? ((bound.point.constraints as { readonly options?: readonly EnumOption[] } | undefined)
					?.options ?? [])
			: []
	const showText = showTextOf(item)
	const current = optionsList.find((option) => option.value === value)
	const currentIcon = current !== undefined ? current.icon : undefined
	const toolIcon = meta.icon
	const currentEntry: SelectCurrent | undefined =
		current !== undefined
			? {
					value: current.value,
					icon: typeof current.icon === 'string' ? current.icon : undefined,
					label: optionLabelText(current, display, bound.point?.id),
				}
			: undefined
	return {
		title: headTooltip(item, meta.hint, display, bound.point),
		tone: meta.tone,
		label: meta.label,
		toolIcon,
		icon: typeof currentIcon === 'string' ? currentIcon : meta.icon,
		direction: surface.axis === 'vertical' ? 'vertical' : 'horizontal',
		region: surface.region,
		showText,
		showFilter: showFilterOf(item),
		value,
		isSkeleton: currentEntry === undefined,
		can: valuedCan(bound),
		current: currentEntry,
		options: optionsList.map((option) => ({
			value: option.value,
			text: choiceText(option, showText, display, bound.point?.id),
			icon: choiceIcon(option),
			label: choiceLabel(option, showText, display, bound.point?.id),
			can: option.can !== false,
		})),
		listOptions: optionsList.map((option) => ({
			value: option.value,
			icon: typeof option.icon === 'string' ? option.icon : undefined,
			label: optionLabelText(option, display, bound.point?.id),
			can: option.can !== false,
		})),
		select: (next: string): Runnable => ({ kind: 'set', point: pointId, value: next }),
	}
}

/**
 * Virtual-backed select view-model: the `enum-from` options present as the
 * enum list (display keys), the current value is the `virtualKey`, and
 * selecting a key runs a virtual `set` (core maps it to the source value).
 */
function selectVirtualPresenter(
	item: ToolbarItem,
	bound: BoundDisplay,
	virtual: AnyEnumFrom,
	surface: SurfaceContext,
	display: DisplayStrings | undefined,
	meta: HeadMeta
): SelectPresenter {
	const pointId = virtual.id
	const value = typeof bound.virtualKey === 'string' ? bound.virtualKey : undefined
	const optionsList = [...virtual.options]
	const showText = showTextOf(item)
	const matched =
		value !== undefined ? optionsList.find((option) => option.key === value) : undefined
	const currentEntry: SelectCurrent | undefined =
		matched !== undefined
			? {
					value: matched.key,
					icon: typeof matched.icon === 'string' ? matched.icon : undefined,
					label: optionLabelText(virtualOptionLabel(matched), display, pointId),
				}
			: undefined
	const currentIcon = matched !== undefined ? matched.icon : undefined
	return {
		title: headTooltip(item, meta.hint, display, bound.point),
		tone: meta.tone,
		label: meta.label,
		toolIcon: meta.icon,
		icon: typeof currentIcon === 'string' ? currentIcon : meta.icon,
		direction: surface.axis === 'vertical' ? 'vertical' : 'horizontal',
		region: surface.region,
		showText,
		showFilter: showFilterOf(item),
		value,
		isSkeleton: currentEntry === undefined,
		can: valuedCan(bound),
		current: currentEntry,
		options: optionsList.map((option) => ({
			value: option.key,
			text: choiceText(virtualOptionLabel(option), showText, display, pointId),
			icon: choiceIcon(virtualOptionLabel(option)),
			label: choiceLabel(virtualOptionLabel(option), showText, display, pointId),
			can: option.can !== false,
		})),
		listOptions: optionsList.map((option) => ({
			value: option.key,
			icon: typeof option.icon === 'string' ? option.icon : undefined,
			label: optionLabelText(virtualOptionLabel(option), display, pointId),
			can: option.can !== false,
		})),
		select: (next: string): Runnable => ({ kind: 'set', point: pointId, value: next }),
	}
}

/** View an `enum-from` option as an `EnumOption` keyed by display key. */
function virtualOptionLabel(option: {
	readonly key: string
	readonly label?: string
	readonly icon?: unknown
	readonly keywords?: readonly string[]
}): EnumOption {
	return { value: option.key, label: option.label, icon: option.icon as string | undefined }
}

// ── resolveEnumBound: inline + registered virtual tool binding ────────────────

/** Minimal core surface `resolveEnumBound` reads (avoids a core↔presenters cycle). */
export type EnumBoundCore = {
	getDefinition(id: string): AnyPoint | undefined
	getVirtual(id: string): AnyEnumFrom | undefined
	readValue(id: string): unknown
	resolveBags(uses: readonly string[] | undefined): readonly (ValuesBag | undefined)[]
}

/**
 * Resolve the enum binding for a toolbar item: a plain `enum` point, or an
 * `enum-from` virtual (registered by id, or inline on the item).
 *
 * Virtual tools present the `enum-from` options as the enum list: the bound
 * `value` is the source value, `virtualKey` is its display key, and `point`
 * is the source definition narrowed to the `enum` family so capability /
 * fallback chains agree. Selecting a key runs a virtual `set` runnable —
 * core maps it to the source value (`resolveEnumSourceValue`).
 */
export function resolveEnumBound(
	item: ToolbarItem,
	core: EnumBoundCore,
	pointId: string | undefined
): BoundDisplay {
	const spec = (item as { point?: unknown }).point
	const inline = isInlineSpec(spec) ? spec : undefined
	const virtual = inline ?? (pointId !== undefined ? core.getVirtual(pointId) : undefined)
	if (virtual === undefined || !isEnumFromPoint(virtual)) {
		const point = pointId !== undefined ? core.getDefinition(pointId) : undefined
		const bags = core.resolveBags(point?.uses)
		return { point, value: liveBoundValue(core, point), bags }
	}
	const source = core.getDefinition(virtual.source)
	const sourceValue = readSourceValue(core, virtual.source)
	const bags = core.resolveBags(source?.uses)
	const enumPoint =
		source !== undefined && isValuedPoint(source)
			? ({
					id: virtual.id,
					label: virtual.label,
					description: virtual.description,
					keywords: source.keywords ?? virtual.keywords,
					icon: virtual.icon ?? source.icon,
					type: 'enum',
					constraints: { options: virtual.options.map((option) => ({ value: option.key })) },
					uses: source.uses,
					can: source.can,
				} as AnyPoint)
			: undefined
	return {
		point: enumPoint,
		value: sourceValue,
		bags,
		virtual,
		virtualKey: readEnumFrom(virtual, sourceValue),
	}
}

/** Live bound value (lenient: missing bag / skeleton → `undefined`). */
function liveBoundValue(core: EnumBoundCore, point: AnyPoint | undefined): unknown {
	if (point === undefined || !isValuedPoint(point)) return undefined
	try {
		return core.readValue(point.id)
	} catch {
		return undefined
	}
}

/** Source value of an `enum-from` virtual (lenient: missing → `undefined`). */
function readSourceValue(core: EnumBoundCore, sourceId: string): unknown {
	try {
		return core.readValue(sourceId)
	} catch {
		return undefined
	}
}

/**
 * Definition + value ids a select/segmented tool subscribes to: the bound
 * point for plain enums, the virtual id + source id for `enum-from` tools
 * (source writes move the displayed key; virtual re-defines swap options).
 * Inline specs carry no registry entry — the source id alone is watched.
 */
export function enumWatchIds(
	item: ToolbarItem,
	core: Pick<EnumBoundCore, 'getVirtual'>,
	pointId: string | undefined
): {
	readonly definitionIds: readonly string[]
	readonly valueIds: readonly string[]
} {
	const spec = (item as { point?: unknown }).point
	if (isInlineSpec(spec)) return { definitionIds: [], valueIds: [spec.source] }
	if (pointId === undefined) return { definitionIds: [], valueIds: [] }
	const virtual = core.getVirtual(pointId)
	if (virtual !== undefined && isEnumFromPoint(virtual))
		return { definitionIds: [pointId, virtual.source], valueIds: [pointId, virtual.source] }
	return { definitionIds: [pointId], valueIds: [pointId] }
}

// ── Slider (number) ─────────────────────────────────────────────────────────

/**
 * How a slider exposes its range control.
 * - `inline`: the range is always visible in the toolbar.
 * - `drawer`: only the icon (and the value readout) show at rest; the range
 *   is revealed as an overlay beside the icon on hover/focus, so the toolbar
 *   never resizes.
 */
export type SliderVariant = 'inline' | 'drawer'

export type SliderPresenter = {
	readonly title: string
	readonly tone: 'neutral' | 'accent'
	readonly icon: string
	readonly direction: 'horizontal' | 'vertical'
	readonly region: PaletteRegion | undefined
	/** Range layout: `inline` in-toolbar, or `drawer` revealed on hover/focus. */
	readonly variant: SliderVariant
	/**
	 * Axis the range control runs along. An `inline` slider follows the
	 * toolbar axis (horizontal in a horizontal toolbar, vertical in a vertical
	 * one); a `drawer` slider uses the perpendicular axis, so the two variants
	 * never look alike.
	 */
	readonly rangeAxis: 'horizontal' | 'vertical'
	/** Value readout text (formatted for display, e.g. `1.5`). */
	readonly text: string
	/** Whether the numeric readout renders (`config.showValue === false` hides it). */
	readonly showValue: boolean
	readonly min: number
	readonly max: number
	readonly step: number
	/** Current value; `undefined` = skeleton (adapters render the unset state). */
	readonly value: number | undefined
	/**
	 * False when the tool is disabled: explicit `can` returned false, or a
	 * context tool (`uses` non-empty) is skeleton — adapter renders disabled.
	 */
	readonly can: boolean
}

/**
 * Resolve the slider range layout. An explicit slider control id
 * (`slider` → inline, `drawerSlider` → drawer) is authoritative — it is the
 * user's choice in the configurator. Otherwise `config.sliderVariant` applies,
 * and the default is `inline` (the range runs along the toolbar axis).
 */
function sliderVariantOf(item: ToolbarItem): SliderVariant {
	const control = (item as { control?: unknown }).control
	if (control === 'drawerSlider') return 'drawer'
	if (control === 'slider') return 'inline'
	const config = (item as { config?: unknown }).config as { sliderVariant?: unknown } | undefined
	const value = config?.sliderVariant
	if (value === 'inline' || value === 'drawer') return value
	return 'inline'
}

/**
 * Whether a slider shows its numeric readout. Opt-out via
 * `config.showValue === false` (slider / drawerSlider only; steppers always
 * show, stars never do). Default is shown, so existing layouts are unchanged.
 */
function showValueOf(item: ToolbarItem): boolean {
	const config = (item as { config?: unknown }).config as { showValue?: unknown } | undefined
	return config?.showValue !== false
}

/** View-model for a number point: bounds + value (adapter writes via `values.set`).
 * Skeleton: non-number `bound.value` (incl. `undefined`) → `value: undefined`
 * (no `0` fallback); `min`/`max`/`step` defaults from constraints stay.
 */
export function sliderPresenter(
	item: ToolbarItem,
	bound: BoundDisplay,
	surface: SurfaceContext,
	display?: DisplayStrings
): SliderPresenter {
	const meta = headMeta(item, display, bound.point)
	const constraints =
		bound.point !== undefined && isValuedPoint(bound.point) && bound.point.type === 'number'
			? ((bound.point.constraints as
					| { readonly min?: number; readonly max?: number; readonly step?: number }
					| undefined) ?? {})
			: {}
	const value = typeof bound.value === 'number' ? bound.value : undefined
	const direction = surface.axis === 'vertical' ? 'vertical' : 'horizontal'
	const variant = sliderVariantOf(item)
	return {
		title: headTooltip(item, `${meta.label} ${value}`, display, bound.point),
		tone: meta.tone,
		icon: meta.icon ?? 'A',
		direction,
		region: surface.region,
		variant,
		rangeAxis:
			variant === 'inline' ? direction : direction === 'vertical' ? 'horizontal' : 'vertical',
		text: value === undefined ? '' : String(value),
		showValue: showValueOf(item),
		min: constraints.min ?? 0,
		max: constraints.max ?? 100,
		step: constraints.step ?? 1,
		value,
		can: valuedCan(bound),
	}
}

// ── Configurator (pure parts) ───────────────────────────────────────────────

export type ConfiguratorModel = {
	readonly label: string
	readonly icon: string
	readonly hint: string
	readonly tone: 'neutral' | 'accent'
	readonly control: string | undefined
	readonly removable: boolean
}

/** Pure configurator view-model (label/icon/hint/tone/control; mutation stays adapter-owned). */
export function configuratorModel(
	item: ToolbarItem,
	display?: DisplayStrings,
	point?: AnyPoint
): ConfiguratorModel {
	const meta = headMeta(item, display, point)
	return {
		label: meta.label,
		icon: meta.icon ?? '',
		hint: meta.hint ?? '',
		tone: meta.tone,
		control: meta.control,
		removable: true,
	}
}

/** Config payload patch for `setText` / `setTone` (adapter applies to `item.config`). */
export function configuratorTextPatch(
	key: 'icon' | 'label' | 'hint',
	value: string
): Record<string, string> {
	return { [key]: value }
}

/** Config payload patch for tone (adapter applies to `item.config`). */
export function configuratorTonePatch(value: string): Record<string, string> {
	return { tone: value === 'accent' ? 'accent' : 'neutral' }
}

/**
 * Prune config keys when switching controls.
 * - slider / drawerSlider keep `showValue`, prune `showText` + `showFilter`.
 * - select keeps `showText` + `showFilter`, prunes `showValue`.
 * - segmented keeps `showText`, prunes `showValue` + `showFilter`.
 * - other enum controls prune `showValue` + `showText` + `showFilter`.
 * - drawer keeps `open` + `closeOnClick`, prunes every display key.
 * - status keeps `statusKey`, prunes every display key + `open` + `closeOnClick`.
 * - everything else prunes all display keys + `open` + `closeOnClick`.
 * `sliderVariant` needs no entry: it is a legacy fallback shadowed by the
 * explicit `slider` / `drawerSlider` control ids (`sliderVariantOf`).
 * Returns the keys to delete (adapter deletes them from `item.config`).
 */
export function configuratorControlCleanup(nextControl: string): readonly string[] {
	const isSlider = nextControl === 'slider' || nextControl === 'drawerSlider'
	const isEnum =
		nextControl === 'flip' ||
		nextControl === 'radio' ||
		nextControl === 'select' ||
		nextControl === 'segmented' ||
		nextControl === 'splitRadio'
	if (isSlider) return ['showText', 'showFilter']
	if (nextControl === 'select') return ['showValue']
	if (nextControl === 'segmented') return ['showValue', 'showFilter']
	if (isEnum) return ['showValue', 'showText', 'showFilter']
	if (nextControl === 'drawer')
		return ['showValue', 'showText', 'showFilter', 'sliderVariant', 'statusKey']
	if (nextControl === 'status')
		return ['showValue', 'showText', 'showFilter', 'sliderVariant', 'open', 'closeOnClick']
	return ['showValue', 'showText', 'showFilter', 'open', 'closeOnClick']
}

// ── Enum-from display helper ────────────────────────────────────────────────

/**
 * Resolve the display key of an `enum-from` virtual for a source value
 * (options order wins; `undefined` when no option matches).
 */
export function enumFromDisplayKey(
	options: readonly { readonly key: string; readonly value: unknown }[],
	sourceValue: unknown
): string | undefined {
	return matchEnumOption({ options } as never, sourceValue)?.key
}

/** Whether a toolbar item is a drawer (re-export for presenter consumers). */
export function isPresenterDrawerItem(item: ToolbarItem): boolean {
	return isDrawerItem(item)
}

export type { ControlCapability }
