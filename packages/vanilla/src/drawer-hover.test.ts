/**
 * Drawer hover isolation + drawer-child edition (bug repro).
 *
 * Bug 1 — CSS `:hover` leaks: hovering a drawer popup also matches
 * `.toolbar:hover` on every ancestor `.toolbar` (CSS `:hover` matches
 * ancestors of the hovered element). The ancestor therefore paints its
 * edit handle while the inner toolbar paints its own — two "hovered"
 * toolbars at once, but only the innermost may carry the handle.
 *
 * Bug 2 — drawer-child clicks are dead in edit mode: the guard resolve
 * (`itemOfWrapper`) returned `undefined` for wrappers inside a drawer
 * popup, so clicking a drawer's item never inspected it for the edition
 * form, never started a drag, and never opened sub-drawers (the trigger
 * toggle stays covered by the guard).
 *
 * This test pins the DOM nesting that produces the leak (drawer popup
 * nested inside the border `.toolbar`) so the CSS fix can be verified
 * against it. The actual `:hover` matching is asserted in e2e (jsdom
 * never matches `:hover`); here we pin:
 *  - the popup (and its inner `.toolbar`) is a DOM descendant of the
 *    outer border `.toolbar`, i.e. the shape that triggers the leak;
 *  - the stylesheet isolates outer toolbars while a nested toolbar is
 *    hovered;
 *  - clicking a drawer-child guard inspects that item (edition form reads
 *    against the child tool), nested drawers open on hover and their own
 *    guards inspect too, and deleting an inspected drawer child removes it
 *    from the drawer (drawer location resolution).
 */

import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { ConsoleStore, PaletteCore } from '@palettable/core'
import { afterEach, describe, expect, it } from 'vitest'
import { createIDE } from './ide.js'

const paletteCssPath = resolve(
	dirname(fileURLToPath(import.meta.url)),
	'../../core/styles/palette.css'
)
let paletteCss = ''
try {
	paletteCss = readFileSync(paletteCssPath, 'utf8')
} catch {
	paletteCss = readFileSync(
		resolve(dirname(fileURLToPath(import.meta.url)), '../core/styles/palette.css'),
		'utf8'
	)
}

const hosts: HTMLElement[] = []
afterEach(() => {
	for (const host of hosts.splice(0)) host.remove()
})

function drawerSetup() {
	const core = new PaletteCore(
		[
			{ id: 'lamp', label: 'Lamp', type: 'boolean' },
			{ id: 'speed', label: 'Speed', type: 'number', constraints: { min: 0, max: 10 } },
			{ id: 'more', label: 'More', type: 'nothing' as never },
		],
		{
			initialValues: { lamp: false, speed: 1 },
			initialLayout: {
				version: 1,
				borders: {
					top: [
						[
							{
								space: 1,
								toolbar: [
									{ point: 'lamp', control: 'toggle' },
									{
										point: 'more',
										control: 'drawer',
										config: { label: 'More' },
										toolbar: [
											{ space: 1, toolbar: [{ point: 'speed', control: 'slider' }] },
											{
												space: 1,
												toolbar: [
													{
														point: 'more',
														control: 'drawer',
														config: { label: 'Inner' },
														toolbar: [
															{ space: 1, toolbar: [{ point: 'lamp', control: 'toggle' }] },
														],
													},
												],
											},
										],
									},
								],
							},
						],
					],
					right: [],
					bottom: [],
					left: [],
				},
			} as never,
		}
	)
	const consoleStore = new ConsoleStore()
	const host = document.createElement('div')
	document.body.append(host)
	hosts.push(host)
	const ide = createIDE(host, { core, consoleStore, isEditable: () => true })
	consoleStore.open('edit')
	return { core, consoleStore, ide, host }
}

describe('drawer hover isolation', () => {
	it('nested drawer toolbar lives inside the outer border toolbar', () => {
		const { ide, host } = drawerSetup()
		const trigger = host.querySelector('.palettable-drawer__trigger') as HTMLButtonElement
		trigger.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 }))
		const popup = host.querySelector('.palettable-drawer__popup') as HTMLElement
		expect(popup.hidden).toBe(false)
		const innerBar = popup.querySelector('.toolbar') as HTMLElement | null
		expect(innerBar).not.toBe(null)
		const outerBar = popup.closest('.toolbar') as HTMLElement | null
		// The leak shape: the drawer subtree (popup + inner bars) is DOM-nested
		// inside the outer border `.toolbar`, so a descendant hover matches
		// `.toolbar:hover` on the ancestor too.
		expect(outerBar).not.toBe(null)
		expect(outerBar).not.toBe(innerBar)
		ide.dispose()
	})

	it('clicking a drawer-child guard inspects that item for the configurator', () => {
		const { ide, host } = drawerSetup()
		const popup = host.querySelector('.palettable-drawer__popup') as HTMLElement
		const trigger = host.querySelector('.palettable-drawer__trigger') as HTMLButtonElement
		expect(popup.hidden).toBe(true)
		trigger.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 }))
		expect(popup.hidden).toBe(false)
		// Click (pointerdown on the guard) of the child item must select THAT
		// item for the edition form — not the drawer, not the border tool.
		const childGuard = popup.querySelector('[data-drawer-track] .toolbar-item-guard') as HTMLElement
		expect(childGuard instanceof HTMLElement).toBe(true)
		childGuard.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
		const childWrappers = [
			...popup.querySelectorAll('[data-drawer-track] .toolbar-item'),
		] as HTMLElement[]
		expect(childWrappers.length).toBeGreaterThan(0)
		const inspectedChild = childWrappers.find((node) => node.dataset.inspected === 'true')
		expect(inspectedChild?.dataset.point).toBe('speed')
		// … and the edition form must read against the child tool.
		const details = host.querySelector('[data-testid="console-details-panel"]')
		expect(details?.textContent).toContain('Inspect')
		ide.dispose()
	})

	it('a nested sub-drawer opens on hover and its own guard inspects it', () => {
		const { ide, host } = drawerSetup()
		const outerPopup = host.querySelector('.palettable-drawer__popup') as HTMLElement
		const outerTrigger = host.querySelector(
			'.toolbar-border .palettable-drawer__trigger'
		) as HTMLButtonElement
		outerTrigger.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 }))
		expect(outerPopup.hidden).toBe(false)
		// Hovering the nested drawer trigger opens the sub-drawer (edit
		// hover-open, same as top-level drawers).
		const innerTrigger = outerPopup.querySelector(
			'[data-drawer-track] .palettable-drawer__trigger'
		) as HTMLButtonElement
		expect(innerTrigger instanceof HTMLElement).toBe(true)
		innerTrigger.dispatchEvent(new PointerEvent('pointerover', { bubbles: true }))
		const popups = [...host.querySelectorAll('.palettable-drawer__popup')] as HTMLElement[]
		expect(popups).toHaveLength(2)
		expect(popups[1]?.hidden).toBe(false)
		// Clicking the nested drawer's own guard inspects the nested drawer
		// item itself (not the outer drawer, not the border tool). The
		// nested drawer item's guard lives on its own wrapper (the wrapper
		// holding the `.palettable-drawer` anchor in the outer popup).
		const innerWrapper = outerPopup.querySelector(
			'[data-drawer-track] .toolbar-item:has(> .toolbar-item-content > .palettable-drawer)'
		) as HTMLElement | null
		expect(innerWrapper instanceof HTMLElement).toBe(true)
		const wrapperGuard = innerWrapper?.querySelector(':scope > .toolbar-item-guard') as HTMLElement
		expect(wrapperGuard instanceof HTMLElement).toBe(true)
		wrapperGuard.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
		expect(innerWrapper?.dataset.inspected).toBe('true')
		ide.dispose()
	})

	it('deleting an inspected drawer child removes it from the drawer', () => {
		const { core, ide, host } = drawerSetup()
		const popup = host.querySelector('.palettable-drawer__popup') as HTMLElement
		const trigger = host.querySelector('.palettable-drawer__trigger') as HTMLButtonElement
		trigger.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 }))
		const childGuard = popup.querySelector('[data-drawer-track] .toolbar-item-guard') as HTMLElement
		childGuard.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
		const inspectedNow = [...host.querySelectorAll('[data-inspected]')] as HTMLElement[]
		expect(inspectedNow.map((node) => node.dataset.point)).toEqual(['speed'])
		// The edition form targets the drawer child; Delete removes exactly it.
		const deleteButton = host.querySelector(
			'[data-testid="configurator-delete"]'
		) as HTMLButtonElement | null
		expect(deleteButton instanceof HTMLElement).toBe(true)
		deleteButton?.click()
		// The speed tool is gone from the drawer; its emptied first bar is
		// pruned (drawer child tracks prune like border tracks, keeping one
		// empty bar only when it is the last), so the nested-drawer bar is
		// now the drawer's first slot.
		const live = core.layout.getLayout()
		const drawerItem = live.borders.top[0]?.[0]?.toolbar[1]
		expect(drawerItem).not.toBe(undefined)
		const childTrack = (drawerItem as { toolbar: { toolbar: unknown[] }[] }).toolbar
		expect(childTrack).toHaveLength(1)
		expect(childTrack[0]?.toolbar).toHaveLength(1)
		const survivor = childTrack[0]?.toolbar[0] as { point?: unknown } | undefined
		expect(survivor?.point).toBe('more')
		ide.dispose()
	})

	it('the stylesheet isolates the outer toolbar while a nested toolbar is hovered', () => {
		// Without an isolation rule, `:hover` on any element inside the drawer
		// popup matches `.toolbar:hover` on the ancestor border toolbar as
		// well as on the inner toolbar — two hovered toolbars at once.
		// The fix scopes every edit-hover toolbar rule with
		// `:not(:has(.palettable-drawer__popup:hover))` so only the innermost
		// hovered toolbar keeps its handle.
		const scoped = paletteCss.match(
			/\.toolbar:hover:not\(:has\(\.palettable-drawer__popup:hover\)\)/g
		)
		expect(scoped?.length).toBeGreaterThanOrEqual(4)
	})
})
