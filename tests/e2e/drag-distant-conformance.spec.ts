import type { Page } from '@playwright/test'
import { expect, test } from '@playwright/test'

// Drag-path conformance: distant relocation + free-span clamp (task 2.1).
const TOL = 2
const POINT_A = 'autoOxygen'
const POINT_B = 'shieldGenerator'
const POINT_C = 'fastMode'
type Point = { readonly x: number; readonly y: number }
/**
 * Unreachable-marker for the gesture: `await hold(...)` attaches diagnostics
 * and throws, so code after it is provably unreachable and narrowing holds.
 * (An `asserts value is T` wrapper cannot do this — awaiting a
 * `Promise<never>` return does not narrow.)
 */
async function hold<T>(failure: Promise<never>): Promise<T> {
	return await failure
}
async function loadFixture(page: Page) {
	await page.goto('/')
	await page.evaluate(() => {
		const key = 'palettable-demo-layout-v1'
		const command = (control: 'commandBox' | 'button') =>
			control === 'commandBox'
				? {
						point: 'console',
						control: 'commandBox',
						config: { icon: '⌘', label: 'Command', hint: 'Search and run a command' },
					}
				: {
						point: 'console',
						control: 'button',
						config: { icon: '💻', label: 'Terminal', hint: 'Head button (run)' },
					}
		localStorage.clear()
		localStorage.setItem(
			key,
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
async function draggedPoint(page: Page): Promise<string | null> {
	return page.evaluate(
		(): string | null =>
			document
				.querySelector('.toolbar-border[data-region="left"] .toolbar[data-dragged="true"]')
				?.querySelector('.toolbar-item')
				?.getAttribute('data-point') ?? null
	)
}
test('distant relocation plus free-span clamp', async ({ page }, testInfo) => {
	const head = testInfo.project.name
	const failNow = async (
		step: string,
		_p: Point,
		detail: string,
		extra?: string
	): Promise<never> => {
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
	const guardA = border
		.locator(
			'> .toolbar-track > .toolbar-track-slot > .toolbar > .toolbar-item > .toolbar-item-guard'
		)
		.first()
	await expect(guardA).toBeVisible()
	const guardBox = await guardA.boundingBox()
	if (!guardBox) throw new Error('guard not measurable')
	const press: Point = { x: guardBox.x + guardBox.width / 2, y: guardBox.y + guardBox.height / 2 }
	let mouseDown = false
	const down = async () => {
		await page.mouse.down()
		mouseDown = true
	}
	const up = async () => {
		if (!mouseDown) return
		mouseDown = false
		await page.mouse.up()
	}
	try {
		await page.mouse.move(press.x, press.y)
		await down()
		await page.evaluate(() => new Promise((r) => requestAnimationFrame(r)))
		if (
			JSON.stringify(await trackStructure(page)) !== JSON.stringify([[POINT_A, POINT_B, POINT_C]])
		)
			await failNow('press', press, 'press moves nothing')
		const gapBox = await border
			.locator(
				':scope > .toolbar-track > .toolbar-track-space.toolbar-drop-zone[data-track-space-index="1"]'
			)
			.first()
			.boundingBox()
		if (!gapBox) return await hold(failNow('relocate', press, 'trailing gap not measurable'))
		const far: Point = { x: gapBox.x + gapBox.width / 2, y: gapBox.y + gapBox.height / 2 }
		await page.mouse.move(far.x, far.y)
		await expect
			.poll(() => trackStructure(page), { timeout: 3000 })
			.toEqual([[POINT_B, POINT_C], [POINT_A]])
		await expect.poll(() => draggedPoint(page), { timeout: 3000 }).toBe(POINT_A)
		const relocated = await page.evaluate(() => {
			const track = document.querySelector('.toolbar-border[data-region="left"] > .toolbar-track')
			if (!(track instanceof HTMLElement)) return null
			const bars = [...track.querySelectorAll(':scope > .toolbar-track-slot > .toolbar')]
			const last = bars[bars.length - 1]
			if (!(last instanceof HTMLElement)) return null
			const match = /translate3d\(\s*0px\s*,\s*(-?[\d.]+)px/.exec(last.style.transform)
			return match ? Number(match[1]) : 0
		})
		if (relocated === null)
			return await hold(failNow('relocate', far, 'relocated delta unreadable'))
		const span = await page.evaluate(() => {
			const track = document.querySelector('.toolbar-border[data-region="left"] > .toolbar-track')
			if (!(track instanceof HTMLElement)) return null
			const bars = [...track.querySelectorAll(':scope > .toolbar-track-slot > .toolbar')]
			if (bars.length !== 2) return null
			const bar = bars[1]
			if (!(bar instanceof HTMLElement)) return null
			const slot = bar.closest('.toolbar-track-slot')
			if (!(slot instanceof HTMLElement)) return null
			const before = slot.previousElementSibling
			const after = slot.nextElementSibling
			if (!(before instanceof HTMLElement) || !(after instanceof HTMLElement)) return null
			const r = (n: HTMLElement) => n.getBoundingClientRect()
			const bb = r(bar)
			const ba = r(after)
			return {
				top: bb.y,
				height: bb.height,
				x: bb.x + bb.width / 2,
				edge: ba.y + ba.height - bb.height,
				start: r(before).y,
				width: bb.width,
			}
		})
		if (!span) return await hold(failNow('clamp', far, 'span not measurable'))
		const travel = span.edge - span.start
		if (!(travel > TOL * 10)) await failNow('clamp', far, 'span too small')
		const restingTop = span.top
		const axisX = span.x
		// Boundary probe downward through the trailing free span (the slide
		// zone of the trailing singleton): the bar follows until the frame
		// edge, then pins and drops `data-dragged`. Upward travel would cross
		// the remnant's item gaps (a merge on both heads) — the trailing span
		// is the pure slide direction. Monotonic follow, no commit; the
		// first pin is the clamp.
		// NOTE: `boundingBox` ignores CSS transforms, so the follow/clamp is
		// read via `getBoundingClientRect` (transform-aware) + the parsed
		// `translate3d` delta. Boundary probe downward in 20px steps: the
		// delta grows while following, then pins with `data-dragged` dropped
		// at the clamp. Small steps: past the span end the singleton would
		// relocate out of the track, so the clamp is caught, never overshot.
		const geom = () =>
			page.evaluate(() => {
				const track = document.querySelector('.toolbar-border[data-region="left"] > .toolbar-track')
				if (!(track instanceof HTMLElement)) return null
				const bars = [...track.querySelectorAll(':scope > .toolbar-track-slot > .toolbar')]
				const last = bars[bars.length - 1]
				if (!(last instanceof HTMLElement)) return null
				const tools = [...last.querySelectorAll(':scope > .toolbar-item')]
					.map((w) => w.getAttribute('data-point'))
					.join(',')
				const match = /translate3d\(\s*0px\s*,\s*(-?[\d.]+)px/.exec(last.style.transform)
				return { y: last.getBoundingClientRect().y, delta: match ? Number(match[1]) : 0, tools }
			})
		let previousDelta: number | null = null
		let clampedDelta: number | null = null
		for (let i = 1; i <= 12; i += 1) {
			const y = restingTop + i * 20
			await page.mouse.move(axisX, y, { steps: 2 })
			await page.waitForTimeout(200)
			const structure = await trackStructure(page)
			if (JSON.stringify(structure) !== JSON.stringify([[POINT_B, POINT_C], [POINT_A]]))
				await failNow('clamp', far, 'slide commits nothing', `at y=${y}`)
			const bar = await geom()
			if (!bar || bar.tools !== POINT_A)
				return await hold(failNow('clamp', far, 'singleton stays trailing'))
			if ((await draggedPoint(page)) === null) {
				clampedDelta = bar.delta
				break
			}
			if (previousDelta !== null && !(bar.delta > previousDelta + TOL))
				await failNow('clamp', far, 'bar follows down', `delta=${bar.delta}`)
			previousDelta = bar.delta
		}
		if (clampedDelta === null) return await hold(failNow('clamp', far, 'trailing extreme clamps'))
		const pinnedDelta: number = clampedDelta
		// Hold at the pin: the bar must not creep and the chrome must stay
		// dropped while the pointer rests past the edge.
		await page.waitForTimeout(300)
		const still = await geom()
		if (still === null || Math.abs(still.delta - pinnedDelta) > TOL * 2)
			return await hold(
				failNow('clamp', far, 'clamp holds', `delta=${still?.delta} pin=${pinnedDelta}`)
			)
		if ((await draggedPoint(page)) !== null) await failNow('clamp', far, 'chrome stays dropped')
		if (
			JSON.stringify(await trackStructure(page)) !== JSON.stringify([[POINT_B, POINT_C], [POINT_A]])
		)
			await failNow('clamp', far, 'clamped hover commits nothing')
		await page.mouse.move(axisX, far.y, { steps: 3 })
		await page.waitForTimeout(250)
		const freed = await geom()
		if (freed === null || Math.abs(freed.delta - relocated) > TOL * 6)
			return await hold(
				failNow('clamp', far, 'moving free recovers', `delta=${freed?.delta} free=${relocated}`)
			)
		if ((await draggedPoint(page)) !== POINT_A) await failNow('clamp', far, 'chrome recovers')
		// Release from the recovered pointer position (pointer space ≠ bar
		// space, so release without moving): the resting bar must land
		// inside the free span (cached split lands, no snap-back past the
		// held position).
		await up()
		await page.waitForTimeout(100)
		if (
			JSON.stringify(await trackStructure(page)) !== JSON.stringify([[POINT_B, POINT_C], [POINT_A]])
		)
			await failNow('release', far, 'order retained')
		const after = await page.evaluate(() => {
			const track = document.querySelector('.toolbar-border[data-region="left"] > .toolbar-track')
			if (!(track instanceof HTMLElement)) return null
			const bars = [...track.querySelectorAll(':scope > .toolbar-track-slot > .toolbar')]
			const last = bars[bars.length - 1]
			if (!(last instanceof HTMLElement)) return null
			return last.getBoundingClientRect().y
		})
		// The cached split lands: the resting bar stays inside the free span
		// (no snap-back toward extraction, no jump past the held position).
		if (after === null || after < span.start - TOL * 4 || after > span.edge + TOL * 4)
			await failNow('release', far, 'rests inside the free span', `rest=${after}`)
		if ((await draggedPoint(page)) !== null) await failNow('release', far, 'chrome clears')
	} finally {
		await up().catch(() => {})
	}
})
