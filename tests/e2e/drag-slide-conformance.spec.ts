import type { Locator, Page } from '@playwright/test'
import { expect, test } from '@playwright/test'

/**
 * Drag-path conformance — first path: extract A, slide down, reverse, release.
 *
 * Single press on A's edit guard: extract into a singleton in the leading
 * track gap, slide it down in two increments, reverse to the first increment,
 * hold, release. Every checkpoint asserts layout AND visible movement, on
 * both heads (vanilla + vue projects) with identical expectations.
 *
 * Spec: openspec/changes/drag-path-conformance/specs/drag-path-conformance/spec.md ("First path").
 */

const LAYOUT_KEY = 'palettable-demo-layout-v1'
const TOL = 2 // CSS px geometry tolerance

const POINT_A = 'autoOxygen'
const POINT_B = 'shieldGenerator'
const POINT_C = 'fastMode'
const EXPECTED_SOURCE = [POINT_A, POINT_B, POINT_C]
const EXPECTED_SINGLETON = [POINT_A]
const EXPECTED_REMNANT = [POINT_B, POINT_C]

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

/** Guard visibility per tool: a tool is visible only when its guard is hit
 * at an interior point. Opacity/visibility/display are checked alongside
 * the hit test so a transparent or covered tool still fails. */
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
			const x = rect.x + rect.width / 2
			const y = rect.y + rect.height / 2
			const under = document.elementFromPoint(x, y)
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
		for (const node of track.querySelectorAll(':scope > [data-stack-index]')) push(node, 'stack')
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

const SOURCE_SELECTOR =
	'.toolbar-border[data-region="left"] > .toolbar-track > .toolbar-track-slot > .toolbar >> nth=0'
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

async function sampleFrame(page: Page, step: string, pointer: Point): Promise<FrameSample> {
	return {
		step,
		pointer,
		singleton: await barRect(page, SINGLETON_SELECTOR),
		neighbour: await barRect(page, NEIGHBOUR_SELECTOR),
		structure: await trackStructure(page),
		highlights: await highlighted(page),
	}
}
test('extract A, slide down, reverse, release', async ({ page }, testInfo) => {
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
		_onFail: (detail: string) => Promise<never>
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
	const grabWithinGuard: Point = {
		x: pressPoint.x - guardBox.x,
		y: pressPoint.y - guardBox.y,
	}
	const centreX = trackBox.x + trackBox.width / 2
	expect(
		grabWithinGuard.x,
		`press records the pointer offset within A :: head=${head}`
	).toBeGreaterThanOrEqual(0)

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
			// Differential anchor: pressing already reflows the bar once
			// (active-item fallback expands the flanking item gaps; the
			// pressed chrome shifts the box by up to ~8px — larger than
			// TOL). A fixed pre-press anchor cannot distinguish that from
			// following. Instead move TWICE in the same direction inside
			// the guard: a follower answers every pointer increment with
			// the full delta, while one-time paint reflow stays flat on
			// the second move (pointer deltas dwarf TOL so a follower
			// cannot hide inside the tolerance).
			const firstGuard = await guardBoxOf(page, POINT_A)
			if (!firstGuard) {
				return await hold(failNow('press A', pressPoint, "A's guard not found while pressed"))
			}
			const stepOne: Point = {
				x: firstGuard.x + firstGuard.width / 2,
				y: firstGuard.y + firstGuard.height / 2,
			}
			await page.mouse.move(stepOne.x, stepOne.y)
			const afterOne = await barRect(page, SOURCE_SELECTOR)
			const secondGuard = await guardBoxOf(page, POINT_A)
			if (!secondGuard) {
				return await hold(failNow('press A', stepOne, "A's guard not found while pressed"))
			}
			const delta: Point = { x: 0, y: TOL + 6 }
			const stepTwo: Point = {
				x: secondGuard.x + secondGuard.width / 2,
				y: secondGuard.y + secondGuard.height / 2 + delta.y,
			}
			if (stepTwo.y > secondGuard.y + secondGuard.height - 1) {
				return await hold(failNow('press A', stepOne, 'in-guard move target leaves the guard'))
			}
			await page.mouse.move(stepTwo.x, stepTwo.y)
			const afterTwo = await barRect(page, SOURCE_SELECTOR)
			// Staying means a dy near zero; following means a dy near the
			// pointer delta. Fail on the follower signature, not on the
			// distance from it.
			const barDx = Math.abs(afterTwo.x - afterOne.x)
			const barDy = Math.abs(afterTwo.y - afterOne.y)
			if (barDx > TOL || Math.abs(barDy - delta.y) <= TOL) {
				await failNow(
					'press A',
					stepTwo,
					`source toolbar follows the pointer (moved dx ${barDx.toFixed(1)}px, dy ${barDy.toFixed(1)}px for a ${delta.y}px pointer move)`,
					{ singleton: afterTwo, neighbour: afterOne }
				)
			}
			await requireGuardsVisible(page, EXPECTED_SOURCE, (detail) =>
				failNow('press A', stepTwo, detail)
			)
		})
		const gapBox = await measuredBox(
			border.locator(':scope > .toolbar-track > .toolbar-track-space.toolbar-drop-zone'),
			'leading track gap',
			(detail) => failNow('extract A', { x: centreX, y: 0 }, detail)
		)
		const extractPoint: Point = { x: centreX, y: gapBox.y + gapBox.height / 2 }
		const remainingBelow = sourceBarBox.y - extractPoint.y
		const travel = Math.min(40, Math.floor((remainingBelow - TOL * 4) / 2))
		expect(
			travel,
			`setup: remaining clearance ${remainingBelow.toFixed(1)}px must allow travel >> TOL :: head=${head}`
		).toBeGreaterThan(TOL * 6)
		expect(
			Math.min(extractPoint.y - trackBox.y, remainingBelow),
			`setup: extraction point needs clearance on both sides :: head=${head}`
		).toBeGreaterThan(travel + TOL * 2)

		let extractSingleton: Rect | null = null
		let extractNeighbour: Rect | null = null

		await test.step('extract A', async () => {
			await page.mouse.move(extractPoint.x, extractPoint.y)
			await expect
				.poll(() => trackStructure(page), { timeout: 3000 })
				.toEqual([EXPECTED_SINGLETON, EXPECTED_REMNANT])
			const owners = await ownership(page)
			if (owners[POINT_A] !== 1) {
				await failNow('extract A', extractPoint, `A must have one owner, got ${owners[POINT_A]}`)
			}
			const guardUnder = await page.evaluate(
				({ x, y }: { x: number; y: number }): string | null => {
					const under = document.elementFromPoint(x, y)
					if (!(under instanceof HTMLElement)) return null
					const guard = under.closest('.toolbar-item-guard')
					if (!(guard instanceof HTMLElement)) return null
					const item = guard.closest('.toolbar-item')
					if (!(item instanceof HTMLElement)) return null
					return item.getAttribute('data-point')
				},
				extractPoint
			)
			if (guardUnder !== POINT_A) {
				await failNow(
					'extract A',
					extractPoint,
					`expected A's guard under the pointer, got ${guardUnder}`
				)
			}
			extractSingleton = await barRect(page, SINGLETON_SELECTOR)
			extractNeighbour = await barRect(page, NEIGHBOUR_SELECTOR)
			await requireGuardsVisible(page, EXPECTED_SOURCE, (detail) =>
				failNow('extract A', extractPoint, detail)
			)
			frames.push(await sampleFrame(page, 'extract A', extractPoint))
		})
		const half = travel / 2
		const checkpoints = [
			{ name: 'slide down 1/2', y: extractPoint.y + half, dy: half },
			{ name: 'slide down 2/2', y: extractPoint.y + travel, dy: travel },
		]
		let firstIncrementSingleton: Rect | null = null

		for (const checkpoint of checkpoints) {
			await test.step(checkpoint.name, async () => {
				const pointer: Point = { x: extractPoint.x, y: checkpoint.y }
				await page.mouse.move(pointer.x, pointer.y)
				// Sample three rendered frames per held checkpoint: a tool
				// that disappears for a single frame still fails even though
				// a later successful poll would pass.
				const samples: { singleton: Rect; neighbour: Rect; visibility: GuardVisibility[] }[] = []
				for (let i = 0; i < 3; i += 1) {
					await page.evaluate(() => new Promise((r) => requestAnimationFrame(r)))
					samples.push({
						singleton: await barRect(page, SINGLETON_SELECTOR),
						neighbour: await barRect(page, NEIGHBOUR_SELECTOR),
						visibility: await guardVisibility(page, EXPECTED_SOURCE),
					})
				}
				const last = samples[samples.length - 1]
				if (!last) return await hold(failNow(checkpoint.name, pointer, 'no frame sampled'))
				const { singleton, neighbour } = last
				for (const [index, sample] of samples.entries()) {
					const hidden = sample.visibility.filter((entry) => !entry.visible)
					if (hidden.length > 0) {
						await failNow(
							checkpoint.name,
							pointer,
							`frame ${index}: every tool keeps a visible guard, hidden ${JSON.stringify(hidden)}`
						)
					}
				}
				if (!extractSingleton || !extractNeighbour) {
					return await hold(
						failNow(checkpoint.name, pointer, 'extract baseline missing', {
							singleton,
							neighbour,
						})
					)
				}
				const dy = singleton.y - extractSingleton.y
				if (Math.abs(dy - checkpoint.dy) > TOL) {
					await failNow(
						checkpoint.name,
						pointer,
						`singleton advances by pointer delta ${checkpoint.dy}px ±${TOL}px, moved ${dy.toFixed(1)}px`,
						{ singleton, neighbour }
					)
				}
				if (Math.abs(singleton.x - extractSingleton.x) > TOL) {
					await failNow(
						checkpoint.name,
						pointer,
						`singleton cross-axis holds (dx ${(singleton.x - extractSingleton.x).toFixed(1)}px)`,
						{ singleton, neighbour }
					)
				}
				if (
					Math.abs(neighbour.x - extractNeighbour.x) > TOL ||
					Math.abs(neighbour.y - extractNeighbour.y) > TOL
				) {
					await failNow(checkpoint.name, pointer, 'neighbour holds steady', {
						singleton,
						neighbour,
					})
				}
				const structure = await trackStructure(page)
				if (JSON.stringify(structure) !== JSON.stringify([EXPECTED_SINGLETON, EXPECTED_REMNANT])) {
					await failNow(checkpoint.name, pointer, 'track still reads [A] | [B,C]')
				}
				// Exact highlight set on the fixture track: only the neighbour's
				// leading item gap (the facing edge `item0` of [B, C]) may be
				// lit. Track gaps are siblings of toolbars (`track…@[-]`), so
				// matching on tool names could never catch a lit flank.
				const trackLit = await trackHighlights(page)
				const remnant = `${POINT_B},${POINT_C}`
				const expectedLit: TrackHighlight[] = [{ kind: 'item', index: 0, tools: remnant }]
				const highlights = trackLit.map((entry) => `${entry.kind}${entry.index}@[${entry.tools}]`)
				if (
					trackLit.length !== expectedLit.length ||
					trackLit.some(
						(entry, i) =>
							entry.kind !== expectedLit[i]?.kind ||
							entry.index !== expectedLit[i]?.index ||
							entry.tools !== expectedLit[i]?.tools
					)
				) {
					await failNow(
						checkpoint.name,
						pointer,
						`only the neighbour's leading item gap highlights, got ${JSON.stringify(highlights)}`,
						{ singleton, neighbour }
					)
				}
				frames.push({
					step: checkpoint.name,
					pointer,
					singleton,
					neighbour,
					structure,
					highlights,
				})
				if (checkpoint.name === 'slide down 1/2') firstIncrementSingleton = singleton
			})
		}

		await test.step('reverse', async () => {
			const pointer: Point = { x: extractPoint.x, y: extractPoint.y + half }
			await page.mouse.move(pointer.x, pointer.y)
			await page.evaluate(() => new Promise((r) => requestAnimationFrame(r)))
			await page.waitForTimeout(50)
			const singleton = await barRect(page, SINGLETON_SELECTOR)
			const neighbour = await barRect(page, NEIGHBOUR_SELECTOR)
			if (!firstIncrementSingleton) {
				return await hold(
					failNow('reverse', pointer, 'first-increment baseline missing', {
						singleton,
						neighbour,
					})
				)
			}
			if (
				Math.abs(singleton.y - firstIncrementSingleton.y) > TOL ||
				Math.abs(singleton.x - firstIncrementSingleton.x) > TOL
			) {
				await failNow(
					'reverse',
					pointer,
					`singleton returns to first-increment position ±${TOL}px`,
					{
						singleton,
						neighbour,
					}
				)
			}
			const structure = await trackStructure(page)
			if (JSON.stringify(structure) !== JSON.stringify([EXPECTED_SINGLETON, EXPECTED_REMNANT])) {
				await failNow('reverse', pointer, 'track still reads [A] | [B,C]')
			}
			const owners = await ownership(page)
			for (const point of EXPECTED_SOURCE) {
				if (owners[point] !== 1) {
					await failNow('reverse', pointer, `${point} retains its owner`)
				}
			}
			await requireGuardsVisible(page, EXPECTED_SOURCE, (detail) =>
				failNow('reverse', pointer, detail)
			)
			frames.push({
				step: 'reverse',
				pointer,
				singleton,
				neighbour,
				structure,
				highlights: await highlighted(page),
			})
		})

		// Release compares against these held rectangles: measuring only
		// after mouse.up() would let a toolbar that snaps on release pass.
		let heldRects: { singleton: Rect; neighbour: Rect } | null = null

		await test.step('hold still', async () => {
			const pointer: Point = { x: extractPoint.x, y: extractPoint.y + half }
			await page.evaluate(() => new Promise((r) => requestAnimationFrame(r)))
			await page.waitForTimeout(50)
			const singleton = await barRect(page, SINGLETON_SELECTOR)
			const heldNeighbour = await barRect(page, NEIGHBOUR_SELECTOR)
			if (!firstIncrementSingleton) {
				return await hold(
					failNow('hold still', pointer, 'first-increment baseline missing', {
						singleton,
						neighbour: heldNeighbour,
					})
				)
			}
			if (
				Math.abs(singleton.y - firstIncrementSingleton.y) > TOL ||
				Math.abs(singleton.x - firstIncrementSingleton.x) > TOL
			) {
				await failNow('hold still', pointer, 'singleton stays put', {
					singleton,
					neighbour: heldNeighbour,
				})
			}
			if ((await trackStructure(page)).length !== 2) {
				await failNow('hold still', pointer, 'no extra slot or duplicate tool appears')
			}
			const owners = await ownership(page)
			for (const point of EXPECTED_SOURCE) {
				if (owners[point] !== 1) {
					await failNow('hold still', pointer, `${point} retains its owner`)
				}
			}
			await requireGuardsVisible(page, EXPECTED_SOURCE, (detail) =>
				failNow('hold still', pointer, detail)
			)
			heldRects = { singleton, neighbour: heldNeighbour }
		})

		await test.step('release', async () => {
			const pointer: Point = { x: extractPoint.x, y: extractPoint.y + half }
			if (!heldRects) {
				return await hold(failNow('release', pointer, 'hold-still baseline missing'))
			}
			await up()
			await page.waitForTimeout(100)
			const structure = await trackStructure(page)
			if (JSON.stringify(structure) !== JSON.stringify([EXPECTED_SINGLETON, EXPECTED_REMNANT])) {
				await failNow('release', pointer, 'both toolbars retain contents')
			}
			const resting = await barRect(page, SINGLETON_SELECTOR)
			const restingNeighbour = await barRect(page, NEIGHBOUR_SELECTOR)
			// Release commits the held split into `space` (`clampSlideDelta`
			// is the single copy for visual and committed position), so both
			// toolbars rest where they were held — up to rounding plus the
			// `data-dragged` chrome drop (cross-axis x is chrome-owned).
			// A snap-back would return the singleton toward extraction,
			// ~travel/2 away: far outside this bound.
			const SNAP_TOL = TOL * 3
			const heldTravel = Math.abs(
				heldRects.singleton.y - (extractSingleton?.y ?? heldRects.singleton.y)
			)
			if (
				Math.abs(resting.y - heldRects.singleton.y) > SNAP_TOL ||
				Math.abs(restingNeighbour.y - heldRects.neighbour.y) > SNAP_TOL
			) {
				await failNow(
					'release',
					pointer,
					`both toolbars rest where held (singleton held ${heldRects.singleton.y.toFixed(1)} resting ${resting.y.toFixed(1)}, neighbour held ${heldRects.neighbour.y.toFixed(1)} resting ${restingNeighbour.y.toFixed(1)})`,
					{
						singleton: resting,
						neighbour: restingNeighbour,
					}
				)
			}
			if (extractSingleton && Math.abs(resting.y - extractSingleton.y) < heldTravel - SNAP_TOL) {
				await failNow('release', pointer, 'singleton snaps back toward extraction on release', {
					singleton: resting,
					neighbour: restingNeighbour,
				})
			}
			const highlights = await highlighted(page)
			if (highlights.length > 0) {
				await failNow(
					'release',
					pointer,
					`drag highlights clear, got ${JSON.stringify(highlights)}`
				)
			}
			await requireGuardsVisible(page, EXPECTED_SOURCE, (detail) =>
				failNow('release', pointer, detail)
			)
			await page.mouse.move(pointer.x, pointer.y + 30)
			await page.waitForTimeout(100)
			const after = await barRect(page, SINGLETON_SELECTOR)
			if (Math.abs(after.x - resting.x) > TOL || Math.abs(after.y - resting.y) > TOL) {
				await failNow('release', pointer, 'singleton ignores released pointer', {
					singleton: after,
					neighbour: resting,
				})
			}
			frames.push(await sampleFrame(page, 'release', pointer))
		})
	} finally {
		await up().catch(() => {})
	}
})
