import { expect, test } from '@playwright/test'

test.beforeEach(async ({ page }) => {
	await page.goto('/')
	await page.evaluate(() => localStorage.clear())
	await page.reload()
	await expect(page.getByRole('heading', { name: 'Stellar Outpost' })).toBeVisible()
})

// The demo displays a `commandBox` combobox on the top toolbar, so the console
// opens in edit mode (running commands happens inline in the combobox).
async function openConsole(page: import('@playwright/test').Page) {
	await page.evaluate(() => {
		const btn = [...document.querySelectorAll('button')].find((b) =>
			b.textContent?.includes('Terminal')
		)
		;(btn as HTMLElement)?.click()
	})
	await expect(page.getByTestId('console-overlay')).toBeVisible()
}

// Hover isolation: hovering a drawer popup must paint the handle on exactly
// one toolbar — the innermost one under the cursor. CSS `:hover` matches
// ancestors of the hovered element, so without the
// `:not(:has(.palettable-drawer__popup:hover))` scope the outer border
// toolbar paints its own handle alongside the inner one.
//
// The demo's outer drawer lives on the left border (vertical bars take
// top/bottom handles); its child popup lays out horizontally, so inner bars
// take left/right handles. Hovering an inner tool must leave the outer bar
// borderless while the inner bar shows its handles, and hovering the outer
// bar background must show only the outer handles.
test('hovering a drawer popup paints only the inner toolbar handle', async ({ page }) => {
	await openConsole(page)
	await expect(page.locator('.palette-ide.editing').first()).toBeVisible()
	const border = page.locator('.toolbar-border[data-region="left"]').first()
	const drawerTrigger = page.getByRole('button', { name: 'More' }).first()
	await expect(drawerTrigger).toBeVisible()

	// Open the outer drawer via edit hover-open. The trigger is covered by
	// its edit guard, so a synthetic `pointerover` (bubbling to both the
	// drawer wrapper and the border bar, like the real hover) opens it
	// deterministically — the `:hover` assertions below still use the real
	// mouse position.
	await drawerTrigger.evaluate((node) => {
		node.dispatchEvent(new PointerEvent('pointerover', { bubbles: true }))
	})
	const popup = page.locator('.palettable-drawer__popup').first()
	await expect
		.poll(() => popup.evaluate((node) => !(node as HTMLElement).hidden), { timeout: 3000 })
		.toBe(true)

	const outerBar = border
		.locator(':scope > .toolbar-track > .toolbar-track-slot > .toolbar')
		.first()
	const innerBar = popup.locator(':scope > .toolbar-track > .toolbar-track-slot > .toolbar').first()
	await expect(innerBar).toBeVisible()

	const borderWidths = (bar: import('@playwright/test').Locator) =>
		bar.evaluate((node) => {
			const style = getComputedStyle(node as HTMLElement)
			return {
				top: style.borderTopWidth,
				right: style.borderRightWidth,
				bottom: style.borderBottomWidth,
				left: style.borderLeftWidth,
			}
		})

	// 1. Hovering a tool inside the popup: the inner bar shows its
	// left/right handles, the outer bar stays borderless. Move the mouse
	// (the guard-covered tools reject Playwright's strict hover).
	const firstTool = popup.locator('.toolbar-item').first()
	const toolBox = await firstTool.boundingBox()
	expect(toolBox).not.toBe(null)
	await page.mouse.move(toolBox!.x + toolBox!.width / 2, toolBox!.y + toolBox!.height / 2)
	await expect
		.poll(async () => (await borderWidths(innerBar)).left, { timeout: 3000 })
		.not.toBe('0px')
	expect(await borderWidths(outerBar)).toEqual({
		top: '0px',
		right: '0px',
		bottom: '0px',
		left: '0px',
	})

	// 2. Hovering the outer bar background (away from the popup): only the
	// outer vertical handles paint.
	const outerBox = await outerBar.boundingBox()
	expect(outerBox).not.toBe(null)
	await page.mouse.move(outerBox!.x + 2, outerBox!.y + 2)
	await expect
		.poll(async () => (await borderWidths(outerBar)).top, { timeout: 3000 })
		.not.toBe('0px')
})
