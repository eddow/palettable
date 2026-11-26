import type { Page } from '@playwright/test'
import { expect, test } from '@playwright/test'

// Drag-path conformance: direct jump vs armed edge (2.2).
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
async function pressA(page: Page): Promise<Point> {
	const guardA = page
		.locator('.toolbar-border[data-region="left"]')
		.first()
		.locator(
			'> .toolbar-track > .toolbar-track-slot > .toolbar > .toolbar-item > .toolbar-item-guard'
		)
		.first()
	await expect(guardA).toBeVisible()
	const box = await guardA.boundingBox()
	if (!box) throw new Error('guard not measurable')
	const press: Point = { x: box.x + box.width / 2, y: box.y + box.height / 2 }
	await page.mouse.move(press.x, press.y)
	await page.mouse.down()
	await page.evaluate(() => new Promise((r) => requestAnimationFrame(r)))
	return press
}
test('direct jump fires one endpoint event, stepped crossing commits mid-way', async ({
	page,
}, testInfo) => {
	const head = testInfo.project.name
	const failNow = async (step: string, detail: string, extra?: string): Promise<never> => {
		const structure = await trackStructure(page)
		throw new Error(
			`${detail} :: head=${head} step=${step} structure=${JSON.stringify(structure)}${extra ? ` ${extra}` : ''}`
		)
	}
	await loadFixture(page)
	await openConsole(page)
	await expect(page.locator('.palette-ide.editing').first()).toBeVisible()
	expect(await trackStructure(page)).toEqual([[POINT_A, POINT_B, POINT_C]])
	const border = page.locator('.toolbar-border[data-region="left"]').first()
	let mouseDown = false
	const up = async () => {
		if (!mouseDown) return
		mouseDown = false
		await page.mouse.up()
	}
	try {
		await test.step('direct jump', async () => {
			await pressA(page)
			mouseDown = true
			const gapBox = await border
				.locator(
					':scope > .toolbar-track > .toolbar-track-space.toolbar-drop-zone[data-track-space-index="1"]'
				)
				.first()
				.boundingBox()
			if (!gapBox) return await hold(failNow('direct', 'trailing gap not measurable'))
			await page.mouse.move(gapBox.x + gapBox.width / 2, gapBox.y + gapBox.height / 2)
			await expect
				.poll(() => trackStructure(page), { timeout: 3000 })
				.toEqual([[POINT_B, POINT_C], [POINT_A]])
			await up()
			await page.waitForTimeout(150)
			if (
				JSON.stringify(await trackStructure(page)) !==
				JSON.stringify([[POINT_B, POINT_C], [POINT_A]])
			)
				await failNow('direct', 'endpoint holds [B,C] | [A]')
		})
		await test.step('stepped crossing', async () => {
			await page.reload()
			await expect(page.getByRole('heading', { name: 'Stellar Outpost' })).toBeVisible()
			await page.getByTestId('load-layout').click()
			await openConsole(page)
			expect(await trackStructure(page)).toEqual([[POINT_A, POINT_B, POINT_C]])
			const press = await pressA(page)
			mouseDown = true
			const gapBox = await border
				.locator(
					':scope > .toolbar-track > .toolbar-track-space.toolbar-drop-zone[data-track-space-index="1"]'
				)
				.first()
				.boundingBox()
			if (!gapBox) return await hold(failNow('stepped', 'trailing gap not measurable'))
			// Same endpoints as the direct jump, but walked in small steps:
			// the path crosses highlighted item gaps, so an intermediate
			// armed edge (merge/reorder/extract) commits before the endpoint.
			const end = { x: gapBox.x + gapBox.width / 2, y: gapBox.y + gapBox.height / 2 }
			const steps = 12
			let committedAt: number | null = null
			for (let i = 1; i <= steps; i += 1) {
				await page.mouse.move(
					press.x + ((end.x - press.x) * i) / steps,
					press.y + ((end.y - press.y) * i) / steps
				)
				await page.waitForTimeout(120)
				if (
					JSON.stringify(await trackStructure(page)) !==
					JSON.stringify([[POINT_A, POINT_B, POINT_C]])
				) {
					committedAt = i
					break
				}
			}
			if (committedAt === null || committedAt >= steps)
				await failNow('stepped', 'intermediate edge commits mid-way')
			await up()
		})
	} finally {
		await up().catch(() => {})
	}
})
