import type { Locator, Page } from '@playwright/test'
import { expect, test } from '@playwright/test'

/**
 * Drag-path conformance — second path: merge A back after slide.
 *
 * Single press on A's edit guard: extract into a singleton in the leading
 * track gap, slide toward the remnant, merge into its leading item gap,
 * release. Every checkpoint asserts layout AND visible movement, on both
 * heads (vanilla + vue projects) with identical expectations.
 *
 * Spec: openspec/changes/drag-path-conformance/specs/drag-path-conformance/spec.md ("Second path").
 */

const LAYOUT_KEY = 'palettable-demo-layout-v1'
const TOL = 2 // CSS px geometry tolerance

const POINT_A = 'autoOxygen'
const POINT_B = 'shieldGenerator'
const POINT_C = 'fastMode'
const EXPECTED_SOURCE = [POINT_A, POINT_B, POINT_C]
const EXPECTED_SINGLETON = [POINT_A]
const EXPECTED_REMNANT = [POINT_B, POINT_C]
const EXPECTED_MERGED = [POINT_A, POINT_B, POINT_C]

type Rect = {
	readonly x: number
	readonly y: number
	readonly width: number
	readonly height: number
}
type Point = { readonly x: number; readonly y: number }
type FrameSample = {
	readonly step: string
	readonly pointer: Point
	readonly singleton: Rect | null
	readonly neighbour: Rect | null
	readonly structure: string[][]
	readonly highlights: string[]
}

type ToolbarItemSpec = {
	readonly point: string
	readonly control: string
	readonly config?: Record<string, string>
}

type TrackSlotSpec = { readonly space: number; readonly toolbar: readonly ToolbarItemSpec[] }

type ConformanceLayout = {
	readonly version: 1
	readonly borders: {
		readonly top: readonly (readonly TrackSlotSpec[])[]
		readonly right: readonly never[]
		readonly bottom: readonly (readonly TrackSlotSpec[])[]
		readonly left: readonly (readonly TrackSlotSpec[])[]
	}
	readonly parking: readonly never[]
}

function commandTool(control: 'commandBox' | 'button'): ToolbarItemSpec {
	return control === 'commandBox'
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
}

/** Fixture: left vertical track with one toolbar [A, B, C], generous leading gap. */
function conformanceLayout(): ConformanceLayout {
	return {
		version: 1,
		borders: {
			top: [[{ space: 1, toolbar: [commandTool('commandBox')] }]],
			right: [],
			bottom: [[{ space: 1, toolbar: [commandTool('button')] }]],
			left: [
				[
					{
						space: 0.5,
						toolbar: [
							{ point: POINT_A, control: 'toggle' },
							{ point: POINT_B, control: 'toggle' },
							{ point: POINT_C, control: 'toggle' },
						],
					},
				],
			],
		},
		parking: [],
	}
}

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
	await page.evaluate(
		({ key, layout }: { key: string; layout: ConformanceLayout }) => {
			localStorage.clear()
			localStorage.setItem(key, JSON.stringify(layout))
		},
		{ key: LAYOUT_KEY, layout: conformanceLayout() }
	)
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

/** Ordered tool identities per left-track slot (excludes drawer popups). */
async function trackStructure(page: Page): Promise<string[][]> {
	return page.evaluate((): string[][] => {
		const border = document.querySelector('.toolbar-border[data-region="left"]')
		if (!border) return []
		const track = border.querySelector(':scope > .toolbar-track')
		if (!track) return []
		return [...track.querySelectorAll(':scope > .toolbar-track-slot > .toolbar')].map((bar) =>
			[...bar.querySelectorAll(':scope > .toolbar-item')].map(
				(item) => item.getAttribute('data-point') ?? item.getAttribute('data-control') ?? '?'
			)
		)
	})
}

type GuardVisibility = {
	readonly point: string
	readonly visible: boolean
	readonly guard: Rect | null
	readonly hitPoint: string | null
	readonly opacity: string | null
}

async function guardVisibility(page: Page, points: readonly string[]): Promise<GuardVisibility[]> {
	return page.evaluate((wanted: readonly string[]): GuardVisibility[] => {
		return wanted.map((point) => {
			const guard = document.querySelector(
				`.toolbar-border[data-region="left"] .toolbar-item[data-point="${point}"] > .toolbar-item-guard`
			)
			if (!(guard instanceof HTMLElement))
				return { point, visible: false, guard: null, hitPoint: null, opacity: null }
			const rect = guard.getBoundingClientRect()
			const cx = rect.x + rect.width / 2
			const cy = rect.y + rect.height / 2
			const under = document.elementFromPoint(cx, cy)
			const hitItem = under instanceof HTMLElement ? under.closest('.toolbar-item') : null
			const hitPoint = hitItem instanceof HTMLElement ? hitItem.getAttribute('data-point') : null
			const style = getComputedStyle(guard)
			const shown =
				style.visibility !== 'hidden' && style.display !== 'none' && style.opacity !== '0'
			return {
				point,
				visible: shown && hitPoint === point,
				guard: { x: rect.x, y: rect.y, width: rect.width, height: rect.height },
				hitPoint,
				opacity: style.opacity,
			}
		})
	}, points)
}

async function requireGuardsVisible(
	page: Page,
	points: readonly string[],
	onFail: (detail: string) => Promise<never>
): Promise<void> {
	const seen = await guardVisibility(page, points)
	const hidden = seen.filter((entry) => !entry.visible)
	if (hidden.length > 0) {
		await onFail(
			`every tool keeps a visible guard at its interior point, hidden: ${JSON.stringify(hidden)}`
		)
	}
}

/** Highlighted gaps scoped to the fixture track (not the whole document). */
type TrackHighlight = { readonly kind: string; readonly index: number; readonly tools: string }

async function trackHighlights(page: Page): Promise<TrackHighlight[]> {
	return page.evaluate((): TrackHighlight[] => {
		const track = document.querySelector('.toolbar-border[data-region="left"] > .toolbar-track')
		if (!track) return []
		const out: TrackHighlight[] = []
		const push = (node: Element, kind: 'item' | 'track' | 'stack') => {
			if (!(node instanceof HTMLElement)) return
			if (!node.classList.contains('highlighted')) return
			const bar = node.closest('.toolbar')
			const tools = bar
				? [...bar.querySelectorAll(':scope > .toolbar-item')]
						.map((w) => w.getAttribute('data-point') ?? w.getAttribute('data-control') ?? '?')
						.join(',')
				: '-'
			const index =
				kind === 'item'
					? Number(node.getAttribute('data-item-space-index'))
					: kind === 'track'
						? Number(node.getAttribute('data-track-space-index'))
						: Number(node.getAttribute('data-stack-index'))
			out.push({ kind, index, tools })
		}
		for (const node of track.querySelectorAll('[data-item-space-index]')) push(node, 'item')
		for (const node of track.querySelectorAll(':scope > [data-track-space-index]'))
			push(node, 'track')
		return out
	})
}

async function highlighted(page: Page): Promise<string[]> {
	return (await trackHighlights(page)).map(
		(entry) => `${entry.kind}${entry.index}@[${entry.tools}]`
	)
}

/** Ownership count of every tool identity across borders + parking. */
async function ownership(page: Page): Promise<Record<string, number>> {
	return page.evaluate((): Record<string, number> => {
		const counts: Record<string, number> = {}
		for (const node of document.querySelectorAll('.toolbar-item')) {
			if (!(node instanceof HTMLElement)) continue
			const key = node.getAttribute('data-point') ?? node.getAttribute('data-control') ?? '?'
			counts[key] = (counts[key] ?? 0) + 1
		}
		return counts
	})
}

async function noOpenDrawer(page: Page): Promise<boolean> {
	return page.evaluate(
		(): boolean => document.querySelectorAll('.palettable-drawer__popup').length === 0
	)
}

const SINGLETON_SELECTOR =
	'.toolbar-border[data-region="left"] > .toolbar-track > .toolbar-track-slot > .toolbar >> nth=0'
const NEIGHBOUR_SELECTOR =
	'.toolbar-border[data-region="left"] > .toolbar-track > .toolbar-track-slot > .toolbar >> nth=1'

/** Guard rectangle of one left-border tool (null when absent). */
async function guardBoxOf(page: Page, point: string): Promise<Rect | null> {
	return page.evaluate((wanted: string): Rect | null => {
		const guard = document.querySelector(
			`.toolbar-border[data-region="left"] .toolbar-item[data-point="${wanted}"] > .toolbar-item-guard`
		)
		if (!(guard instanceof HTMLElement)) return null
		const rect = guard.getBoundingClientRect()
		return { x: rect.x, y: rect.y, width: rect.width, height: rect.height }
	}, point)
}

function describeContext(
	head: string,
	step: string,
	pointer: Point,
	structure: string[][],
	highlights: string[],
	singleton: Rect | null,
	neighbour: Rect | null
): string {
	return [
		`head=${head} step=${step} pointer=(${pointer.x.toFixed(1)},${pointer.y.toFixed(1)})`,
		`structure=${JSON.stringify(structure)} highlights=${JSON.stringify(highlights)}`,
		`singleton=${JSON.stringify(singleton)} neighbour=${JSON.stringify(neighbour)}`,
	].join(' | ')
}

async function barRect(page: Page, selector: string): Promise<Rect> {
	const box = await page.locator(selector).first().boundingBox()
	if (!box) throw new Error(`toolbar not measurable: ${selector}`)
	return { x: box.x, y: box.y, width: box.width, height: box.height }
}

/** Timeout-safe variant for diagnostics: null when the slot is absent. */
async function maybeBarRect(page: Page, selector: string): Promise<Rect | null> {
	try {
		const box = await page.locator(selector).first().boundingBox({ timeout: 1000 })
		if (!box) return null
		return { x: box.x, y: box.y, width: box.width, height: box.height }
	} catch {
		return null
	}
}

/** Item-gap rectangle by bar tools + index (null when absent/zero-size). */
async function itemGapBoxOf(page: Page, barTools: string, index: number): Promise<Rect | null> {
	return page.evaluate(
		({ tools, gap }: { tools: string; gap: number }): Rect | null => {
			const bars = document.querySelectorAll('.toolbar-border[data-region="left"] .toolbar')
			for (const bar of bars) {
				if (!(bar instanceof HTMLElement)) continue
				const ids = [...bar.querySelectorAll(':scope > .toolbar-item')]
					.map((w) => w.getAttribute('data-point') ?? w.getAttribute('data-control') ?? '?')
					.join(',')
				if (ids !== tools) continue
				const gapNode = bar.querySelector(`[data-item-space-index="${gap}"]`)
				if (!(gapNode instanceof HTMLElement)) return null
				const rect = gapNode.getBoundingClientRect()
				return { x: rect.x, y: rect.y, width: rect.width, height: rect.height }
			}
			return null
		},
		{ tools: barTools, gap: index }
	)
}

test('merge A back after slide', async ({ page }, testInfo) => {
	const head = testInfo.project.name
	const frames: FrameSample[] = []
	const attachFrames = async () => {
		await testInfo.attach('drag-frames.json', {
			body: JSON.stringify(frames, null, 2),
			contentType: 'application/json',
		})
		const crop = page.locator('.toolbar-border[data-region="left"]').first()
		if (await crop.count()) {
			await testInfo.attach('left-track.png', {
				body: await crop.screenshot(),
				contentType: 'image/png',
			})
		}
	}

	const failNow = async (
		step: string,
		pointer: Point,
		detail: string,
		rects?: { singleton: Rect | null; neighbour: Rect | null }
	): Promise<never> => {
		const structure = await trackStructure(page)
		const highlights = await highlighted(page)
		const last = frames.length > 0 ? frames[frames.length - 1] : undefined
		const singleton = rects?.singleton ?? last?.singleton ?? null
		const neighbour = rects?.neighbour ?? last?.neighbour ?? null
		await attachFrames()
		throw new Error(
			`${detail} :: ${describeContext(head, step, pointer, structure, highlights, singleton, neighbour)}`
		)
	}

	await test.step('fixture', async () => {
		await loadFixture(page)
		await openConsole(page)
		await expect(page.locator('.palette-ide.editing').first()).toBeVisible()
		const structure = await trackStructure(page)
		expect(structure, `left track reads [A,B,C] :: head=${head}`).toEqual([EXPECTED_SOURCE])
		expect(await noOpenDrawer(page), `drawers closed :: head=${head}`).toBe(true)
		const owners = await ownership(page)
		for (const point of EXPECTED_SOURCE) {
			expect(owners[point], `single owner of ${point} :: head=${head}`).toBe(1)
		}
	})

	const border = page.locator('.toolbar-border[data-region="left"]').first()
	const guardA = border
		.locator(
			'> .toolbar-track > .toolbar-track-slot > .toolbar > .toolbar-item > .toolbar-item-guard'
		)
		.first()
	await expect(guardA).toBeVisible()

	async function measuredBox(
		locator: Locator,
		label: string,
		onFail: (detail: string) => Promise<never>
	): Promise<Rect> {
		const box = await locator.first().boundingBox()
		if (!box) return await hold(failNow('fixture', { x: 0, y: 0 }, `${label} not measurable`))
		return { x: box.x, y: box.y, width: box.width, height: box.height }
	}

	const trackBox = await measuredBox(border.locator(':scope > .toolbar-track'), 'track', (detail) =>
		failNow('fixture', { x: 0, y: 0 }, detail)
	)

	const sourceBarBox = await measuredBox(
		border.locator(':scope > .toolbar-track > .toolbar-track-slot > .toolbar'),
		'source toolbar',
		(detail) => failNow('fixture', { x: 0, y: 0 }, detail)
	)

	const leadingGapHeight = sourceBarBox.y - trackBox.y
	expect(
		leadingGapHeight,
		`setup: leading gap (${leadingGapHeight.toFixed(1)}px) must allow travel >> TOL=${TOL} :: head=${head}`
	).toBeGreaterThan(TOL * 10)

	const guardBox = await measuredBox(guardA, "A's guard", (detail) =>
		failNow('fixture', { x: 0, y: 0 }, detail)
	)

	const pressPoint: Point = {
		x: guardBox.x + guardBox.width / 2,
		y: guardBox.y + guardBox.height / 2,
	}
	const centreX = trackBox.x + trackBox.width / 2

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
		await test.step('press A', async () => {
			await page.mouse.move(pressPoint.x, pressPoint.y)
			await down()
			await page.evaluate(() => new Promise((r) => requestAnimationFrame(r)))
			const held = await trackStructure(page)
			if (JSON.stringify(held) !== JSON.stringify([EXPECTED_SOURCE])) {
				await failNow('press A', pressPoint, `expected track [${EXPECTED_SOURCE}]`)
			}
			await requireGuardsVisible(page, EXPECTED_SOURCE, (detail) =>
				failNow('press A', pressPoint, detail)
			)
		})
		const gapBox = await measuredBox(
			border.locator(':scope > .toolbar-track > .toolbar-track-space.toolbar-drop-zone'),
			'leading track gap',
			(detail) => failNow('extract A', { x: centreX, y: 0 }, detail)
		)
		const extractPoint: Point = { x: centreX, y: gapBox.y + gapBox.height / 2 }

		await test.step('extract A', async () => {
			await page.mouse.move(extractPoint.x, extractPoint.y)
			await expect
				.poll(() => trackStructure(page), { timeout: 3000 })
				.toEqual([EXPECTED_SINGLETON, EXPECTED_REMNANT])
			await requireGuardsVisible(page, EXPECTED_SOURCE, (detail) =>
				failNow('extract A', extractPoint, detail)
			)
			frames.push({
				step: 'extract A',
				pointer: extractPoint,
				singleton: await barRect(page, SINGLETON_SELECTOR),
				neighbour: await barRect(page, NEIGHBOUR_SELECTOR),
				structure: await trackStructure(page),
				highlights: await highlighted(page),
			})
		})

		await test.step('merge into neighbour gap 0', async () => {
			// Just above B's top edge is inside the sliding singleton's own
			// slot: hovering there merges first (both heads land
			// `[A,B,C]`, paint `item2` + `track0`). The checkpoint asserts
			// that committed merge, then steps into the merged bar's
			// leading gap 0 to assert the committed order.
			const neighbourB = await guardBoxOf(page, POINT_B)
			if (!neighbourB) {
				return await hold(failNow('merge', extractPoint, "B's guard not found after extract"))
			}
			const overB: Point = {
				x: neighbourB.x + neighbourB.width / 2,
				y: neighbourB.y - TOL * 2,
			}
			await page.mouse.move(overB.x, overB.y)
			await page.evaluate(() => new Promise((r) => requestAnimationFrame(r)))
			await page.waitForTimeout(200)
			await expect
				.poll(() => trackStructure(page), { timeout: 3000 })
				.toEqual([EXPECTED_MERGED])
			const structure = await trackStructure(page)
			const highlights = await highlighted(page)
			const mergedTools = EXPECTED_MERGED.join(',')
			const gap0 = await itemGapBoxOf(page, mergedTools, 0)
			if (!gap0) {
				return await hold(
					failNow('merge', overB, 'merged leading item gap 0 not found after merge', {
						singleton: await maybeBarRect(page, SINGLETON_SELECTOR),
						neighbour: null,
					})
				)
			}
			const gapCentre: Point = { x: gap0.x + gap0.width / 2, y: gap0.y + gap0.height / 2 }
			await page.mouse.move(gapCentre.x, gapCentre.y, { steps: 4 })
			await page.evaluate(() => new Promise((r) => requestAnimationFrame(r)))
			await expect
				.poll(() => trackStructure(page), { timeout: 3000 })
				.toEqual([EXPECTED_MERGED])
			const owners = await ownership(page)
			for (const point of EXPECTED_SOURCE) {
				if (owners[point] !== 1) {
					await failNow('merge', gapCentre, `${point} has one owner, got ${owners[point]}`)
				}
			}
			const mergedBar = await barRect(page, SINGLETON_SELECTOR)
			await requireGuardsVisible(page, EXPECTED_SOURCE, (detail) =>
				failNow('merge', gapCentre, detail, { singleton: mergedBar, neighbour: null })
			)
			frames.push({
				step: 'merge',
				pointer: gapCentre,
				singleton: mergedBar,
				neighbour: null,
				structure: await trackStructure(page),
				highlights: await highlighted(page),
			})
		})

		await test.step('release', async () => {
			const gap0 = await itemGapBoxOf(page, EXPECTED_MERGED.join(','), 0)
			const pointer: Point = gap0
				? { x: gap0.x + gap0.width / 2, y: gap0.y + gap0.height / 2 }
				: { x: centreX, y: trackBox.y + trackBox.height / 2 }
			const resting = await barRect(page, SINGLETON_SELECTOR)
			await up()
			await page.waitForTimeout(100)
			const structure = await trackStructure(page)
			if (JSON.stringify(structure) !== JSON.stringify([EXPECTED_MERGED])) {
				await failNow('release', pointer, 'merged toolbar retains contents')
			}
			const highlights = await highlighted(page)
			if (highlights.length > 0) {
				await failNow('release', pointer, `drag highlights clear, got ${JSON.stringify(highlights)}`)
			}
			await requireGuardsVisible(page, EXPECTED_SOURCE, (detail) =>
				failNow('release', pointer, detail)
			)
			// Post-merge the track holds one bar: compare the merged bar against
			// itself, axially (y). The `data-dragged` chrome owns the
			// cross-axis (x) — same exemption as the first path's release.
			const mergedSelector =
				'.toolbar-border[data-region="left"] > .toolbar-track > .toolbar-track-slot > .toolbar'
			const mergedResting = await barRect(page, mergedSelector)
			await page.mouse.move(pointer.x, pointer.y + 30)
			await page.waitForTimeout(100)
			const after = await barRect(page, mergedSelector)
			if (Math.abs(after.y - mergedResting.y) > TOL) {
				await failNow('release', pointer, 'merged bar ignores released pointer', {
					singleton: after,
					neighbour: mergedResting,
				})
			}
			frames.push({
				step: 'release',
				pointer,
				singleton: after,
				neighbour: null,
				structure,
				highlights,
			})
		})
	} finally {
		await up().catch(() => {})
	}
})
