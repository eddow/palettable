import type { Page } from '@playwright/test'
import { expect, test } from '@playwright/test'

// Drag-path conformance: cancel plus release-after-commit (2.3).
const POINT_A = 'autoOxygen'
const POINT_B = 'shieldGenerator'
const POINT_C = 'fastMode'
type Point = { readonly x: number; readonly y: number }
/**
 * Unreachable-marker for the gesture: `await hold(...)` attaches diagnostics
 * and throws, so code after it is provably unreachable and narrowing holds.
 */
async function hold<T>(failure: Promise<never>): Promise<T> {
	return await failure
}
async function loadFixture(page: Page) {
	await page.goto('/')
	await page.evaluate(() => {
		const command = (control: 'commandBox' | 'button') =>
			control === 'commandBox'
				? {
						point: 'console',
						control: 'commandBox',
						config: { icon: 'x', label: 'Command', hint: 'h' },
					}
				: {
						point: 'console',
						control: 'button',
						config: { icon: 'y', label: 'Terminal', hint: 'h' },
					}
		localStorage.clear()
		localStorage.setItem(
			'palettable-demo-layout-v1',
			JSON.stringify({
				version: 1,
				borders: {
					top: [[{ space: 1, toolbar: [command('commandBox')] }]],
					right: [],
					bottom: [[{ space: 1, toolbar: [command('button')] }]],
					left: [
						[
							{
								space: 0.5,
								toolbar: [
									{ point: 'autoOxygen', control: 'toggle' },
									{ point: 'shieldGenerator', control: 'toggle' },
									{ point: 'fastMode', control: 'toggle' },
								],
							},
						],
					],
				},
				parking: [],
			})
		)
	})
	await page.reload()
	await expect(page.getByRole('heading', { name: 'Stellar Outpost' })).toBeVisible()
	await page.getByTestId('load-layout').click()
	await expect(page.locator('.toolbar-border[data-region="left"] .toolbar').first()).toBeVisible()
}
async function openConsole(page: Page) {
	await page.evaluate(() => {
		const btn = [...document.querySelectorAll('button')].find((b) =>
			b.textContent?.includes('Terminal')
		)
		if (!(btn instanceof HTMLElement)) throw new Error('console Terminal button not found')
		btn.click()
	})
	await expect(page.getByTestId('console-overlay')).toBeVisible()
}
async function trackStructure(page: Page): Promise<string[][]> {
	return page.evaluate((): string[][] => {
		const track = document.querySelector('.toolbar-border[data-region="left"] > .toolbar-track')
		if (!track) return []
		return [...track.querySelectorAll(':scope > .toolbar-track-slot > .toolbar')].map((bar) =>
			[...bar.querySelectorAll(':scope > .toolbar-item')].map(
				(item) => item.getAttribute('data-point') ?? '?'
			)
		)
	})
}
async function highlightedCount(page: Page): Promise<number> {
	return page.evaluate(
		(): number =>
			document.querySelectorAll(
				'.toolbar-border[data-region="left"] .toolbar-drop-zone.highlighted'
			).length
	)
}
async function ownership(page: Page): Promise<Record<string, number>> {
	return page.evaluate((): Record<string, number> => {
		const counts: Record<string, number> = {}
		for (const node of document.querySelectorAll('.toolbar-item')) {
			if (!(node instanceof HTMLElement)) continue
			const key = node.getAttribute('data-point') ?? '?'
			counts[key] = (counts[key] ?? 0) + 1
		}
		return counts
	})
}
test('mid-drag cancel clears paint without duplication', async ({ page }, testInfo) => {
	const head = testInfo.project.name
	const failNow = async (step: string, detail: string): Promise<never> => {
		const structure = await trackStructure(page)
		throw new Error(`${detail} :: head=${head} step=${step} structure=${JSON.stringify(structure)}`)
	}
	await loadFixture(page)
	await openConsole(page)
	await expect(page.locator('.palette-ide.editing').first()).toBeVisible()
	expect(await trackStructure(page)).toEqual([[POINT_A, POINT_B, POINT_C]])
	const border = page.locator('.toolbar-border[data-region="left"]').first()
	const guardA = border
		.locator(
			'> .toolbar-track > .toolbar-track-slot > .toolbar > .toolbar-item > .toolbar-item-guard'
		)
		.first()
	await expect(guardA).toBeVisible()
	const guardBox = await guardA.boundingBox()
	if (!guardBox) throw new Error('guard not measurable')
	const press: Point = {
		x: guardBox.x + guardBox.width / 2,
		y: guardBox.y + guardBox.height / 2,
	}
	let mouseDown = false
	const up = async () => {
		if (!mouseDown) return
		mouseDown = false
		await page.mouse.up()
	}
	try {
		// Extract A into the trailing track gap (a commit lands mid-gesture),
		// then leave the border for the work-zone centre (a null hover):
		// paint clears, no toolbar duplicates, the landed order stays.
		await page.mouse.move(press.x, press.y)
		await page.mouse.down()
		mouseDown = true
		await page.evaluate(() => new Promise((r) => requestAnimationFrame(r)))
		const gapBox = await border
			.locator(
				':scope > .toolbar-track > .toolbar-track-space.toolbar-drop-zone[data-track-space-index="1"]'
			)
			.first()
			.boundingBox()
		if (!gapBox) return await hold(failNow('extract', 'trailing gap not measurable'))
		await page.mouse.move(gapBox.x + gapBox.width / 2, gapBox.y + gapBox.height / 2)
		await expect
			.poll(() => trackStructure(page), { timeout: 3000 })
			.toEqual([[POINT_B, POINT_C], [POINT_A]])
		const centre = await page.getByTestId('work-zone').boundingBox()
		if (!centre) return await hold(failNow('cancel', 'work-zone not measurable'))
		await page.mouse.move(centre.x + centre.width / 2, centre.y + centre.height / 2, {
			steps: 4,
		})
		await page.waitForTimeout(250)
		if ((await highlightedCount(page)) !== 0) await failNow('cancel', 'paint clears on leave')
		if (
			JSON.stringify(await trackStructure(page)) !== JSON.stringify([[POINT_B, POINT_C], [POINT_A]])
		)
			await failNow('cancel', 'landed order stays, no duplicate toolbar')
		const owners = await ownership(page)
		for (const point of [POINT_A, POINT_B, POINT_C]) {
			if (owners[point] !== 1) await failNow('cancel', `${point} keeps one owner`)
		}
		// Release after the commit: the cached slide split lands, the
		// relocated singleton rests in the free span, chrome clears.
		await up()
		await page.waitForTimeout(150)
		if (
			JSON.stringify(await trackStructure(page)) !== JSON.stringify([[POINT_B, POINT_C], [POINT_A]])
		)
			await failNow('release', 'release keeps the committed order')
		if ((await highlightedCount(page)) !== 0) await failNow('release', 'highlights clear')
		const dragged = await page.evaluate(
			(): string | null =>
				document
					.querySelector('.toolbar-border[data-region="left"] .toolbar[data-dragged="true"]')
					?.querySelector('.toolbar-item')
					?.getAttribute('data-point') ?? null
		)
		if (dragged !== null) await failNow('release', 'dragged chrome clears')
		const ownersAfter = await ownership(page)
		for (const point of [POINT_A, POINT_B, POINT_C]) {
			if (ownersAfter[point] !== 1) await failNow('release', `${point} keeps one owner`)
		}
	} finally {
		await up().catch(() => {})
	}
})
