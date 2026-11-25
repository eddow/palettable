import type { Page } from '@playwright/test'
import { expect, test } from '@playwright/test'

/**
 * Drag-path conformance — singleton guard press (row 6).
 *
 * Press the guard of an existing singleton toolbar and slide it along the
 * track from the start: no extraction commit, the bar follows the pointer,
 * flanking track gaps stay dark, release commits the slide. Every checkpoint
 * asserts layout AND visible movement, on both heads (vanilla + vue projects)
 * with identical expectations.
 *
 * Spec: openspec/changes/drag-path-conformance/specs/drag-path-conformance/spec.md ("Singleton press").
 */

const LAYOUT_KEY = 'palettable-demo-layout-v1'
const TOL = 2 // CSS px geometry tolerance

const POINT_A = 'autoOxygen'
const POINT_B = 'shieldGenerator'
const POINT_C = 'fastMode'
const EXPECTED_SINGLETON = [POINT_A]
const EXPECTED_REMNANT = [POINT_B, POINT_C]

type Rect = {
	readonly x: number
	readonly y: number
	readonly width: number
	readonly height: number
}
type Point = { readonly x: number; readonly y: number }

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

/**
 * Fixture: left vertical track with an existing singleton `[A]` ahead of
 * `[B, C]`, generous leading gap. An existing singleton — not a fresh
 * extract — so the guard press starts a whole-toolbar slide directly.
 */
function conformanceLayout(): ConformanceLayout {
	return {
		version: 1,
		borders: {
			top: [[{ space: 1, toolbar: [commandTool('commandBox')] }]],
			right: [],
			bottom: [[{ space: 1, toolbar: [commandTool('button')] }]],
			left: [
				[
					{ space: 0.5, toolbar: [{ point: POINT_A, control: 'toggle' }] },
					{
						space: 0.05,
						toolbar: [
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
}

async function guardVisibility(page: Page, points: readonly string[]): Promise<GuardVisibility[]> {
	return page.evaluate((wanted: readonly string[]): GuardVisibility[] => {
		return wanted.map((point) => {
			const guard = document.querySelector(
				`.toolbar-border[data-region="left"] .toolbar-item[data-point="${point}"] > .toolbar-item-guard`
			)
			if (!(guard instanceof HTMLElement))
				return { point, visible: false, guard: null, hitPoint: null }
			const rect = guard.getBoundingClientRect()
			const under = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2)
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
			}
		})
	}, points)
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

const SINGLETON_SELECTOR =
	'.toolbar-border[data-region="left"] > .toolbar-track > .toolbar-track-slot > .toolbar >> nth=0'
const NEIGHBOUR_SELECTOR =
	'.toolbar-border[data-region="left"] > .toolbar-track > .toolbar-track-slot > .toolbar >> nth=1'

async function barRect(page: Page, selector: string): Promise<Rect> {
	const box = await page.locator(selector).first().boundingBox()
	if (!box) throw new Error(`toolbar not measurable: ${selector}`)
	return { x: box.x, y: box.y, width: box.width, height: box.height }
}
test('singleton guard press slides the bar from the start', async ({ page }, testInfo) => {
	const head = testInfo.project.name

	const failNow = async (step: string, pointer: Point, detail: string): Promise<never> => {
		const structure = await trackStructure(page)
		const highlights = await highlighted(page)
		throw new Error(
			`${detail} :: head=${head} step=${step} pointer=(${pointer.x.toFixed(1)},${pointer.y.toFixed(1)}) structure=${JSON.stringify(structure)} highlights=${JSON.stringify(highlights)}`
		)
	}

	await test.step('fixture', async () => {
		await loadFixture(page)
		await openConsole(page)
		await expect(page.locator('.palette-ide.editing').first()).toBeVisible()
		expect(await trackStructure(page), `left track reads [A] | [B,C] :: head=${head}`).toEqual([
			EXPECTED_SINGLETON,
			EXPECTED_REMNANT,
		])
		expect(await noOpenDrawer(page), `drawers closed :: head=${head}`).toBe(true)
		const owners = await ownership(page)
		for (const point of [POINT_A, POINT_B, POINT_C]) {
			expect(owners[point], `single owner of ${point} :: head=${head}`).toBe(1)
		}
	})

	const border = page.locator('.toolbar-border[data-region="left"]').first()
	const trackBox = await border.locator(':scope > .toolbar-track').first().boundingBox()
	if (!trackBox) throw new Error('fixture track not measurable')
	const singletonBox = await page.locator(SINGLETON_SELECTOR).first().boundingBox()
	if (!singletonBox) throw new Error('fixture singleton not measurable')
	const leadingGapHeight = singletonBox.y - trackBox.y
	expect(
		leadingGapHeight,
		`setup: leading gap (${leadingGapHeight.toFixed(1)}px) must allow travel >> TOL :: head=${head}`
	).toBeGreaterThan(TOL * 10)

	// Press point: centre of A's guard (existing singleton — hittable, unlike
	// the bar background which items tile fully on both heads).
	const guardA = border
		.locator(
			'> .toolbar-track > .toolbar-track-slot > .toolbar > .toolbar-item > .toolbar-item-guard'
		)
		.first()
	await expect(guardA).toBeVisible()
	const guardBox = await guardA.boundingBox()
	if (!guardBox) throw new Error("A's guard not measurable")
	const pressPoint: Point = {
		x: guardBox.x + guardBox.width / 2,
		y: guardBox.y + guardBox.height / 2,
	}
	// Travel: straight UP in two 20px increments into the generous leading
	// gap. Sliding DOWN would drive the bar into the neighbour's item-gap
	// merge range (probed: a merge commits at ~+40px, and the neighbour's
	// gap highlight already shifts layout at ~+20px). Each checkpoint is
	// asserted ABSOLUTE against the post-press baseline — the same shape as
	// the first path.
	const checkpoints: { name: string; pointer: Point; dy: number }[] = [
		{ name: 'slide up 1/2', pointer: { x: pressPoint.x, y: pressPoint.y - 20 }, dy: -20 },
		{ name: 'slide up 2/2', pointer: { x: pressPoint.x, y: pressPoint.y - 40 }, dy: -40 },
	]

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
		let pressBar: Rect | null = null
		await test.step('press guard', async () => {
			await page.mouse.move(pressPoint.x, pressPoint.y)
			await down()
			await page.evaluate(() => new Promise((r) => requestAnimationFrame(r)))
			// Slide from the start: no extraction commit, bars untouched.
			const held = await trackStructure(page)
			if (JSON.stringify(held) !== JSON.stringify([EXPECTED_SINGLETON, EXPECTED_REMNANT])) {
				await failNow('press guard', pressPoint, `expected track [A] | [B,C]`)
			}
			// Whole-toolbar chrome appears immediately (subset drags own none).
			const dragged = await page.evaluate(
				(): string | null =>
					document
						.querySelector('.toolbar-border[data-region="left"] .toolbar[data-dragged="true"]')
						?.querySelector('.toolbar-item')
						?.getAttribute('data-point') ?? null
			)
			if (dragged !== POINT_A) {
				await failNow('press guard', pressPoint, `expected [A] data-dragged, got ${dragged}`)
			}
			const seen = await guardVisibility(page, [POINT_A, POINT_B, POINT_C])
			const hidden = seen.filter((entry) => !entry.visible)
			if (hidden.length > 0) {
				await failNow('press guard', pressPoint, `hidden guards: ${JSON.stringify(hidden)}`)
			}
			// Baseline AFTER the press: stamping `data-dragged` changes the
			// bar's border width, so a pre-press rect would bake the chrome
			// delta into every checkpoint (the first path's baseline is
			// post-extraction for the same reason).
			pressBar = await barRect(page, SINGLETON_SELECTOR)
		})

		if (!pressBar) throw new Error('press baseline missing')
		const baseline: Rect = pressBar
		let previousSingleton: Rect | null = null
		let previousNeighbour: Rect | null = null
		for (const checkpoint of checkpoints) {
			await test.step(checkpoint.name, async () => {
				await page.mouse.move(checkpoint.pointer.x, checkpoint.pointer.y)
				// Three rendered frames per held checkpoint: a tool that
				// disappears for a single frame still fails even though a
				// later successful poll would pass.
				const samples: { singleton: Rect; visibility: GuardVisibility[] }[] = []
				for (let i = 0; i < 3; i += 1) {
					await page.evaluate(() => new Promise((r) => requestAnimationFrame(r)))
					samples.push({
						singleton: await barRect(page, SINGLETON_SELECTOR),
						visibility: await guardVisibility(page, [POINT_A, POINT_B, POINT_C]),
					})
				}
				const lastSample = samples[samples.length - 1]
				if (!lastSample) throw new Error('no frame sampled')
				for (const [index, sample] of samples.entries()) {
					// The dragged guard rides under its own pointer — a null
					// hitPoint is the moving surface, not a vanished tool.
					const hidden = sample.visibility.filter(
						(entry) => entry.point !== POINT_A && !entry.visible
					)
					if (hidden.length > 0) {
						await failNow(
							checkpoint.name,
							checkpoint.pointer,
							`frame ${index} hidden: ${JSON.stringify(hidden)}`
						)
					}
				}
				const dy = lastSample.singleton.y - baseline.y
				if (Math.abs(dy - checkpoint.dy) > TOL) {
					await failNow(
						checkpoint.name,
						checkpoint.pointer,
						`singleton advances by pointer delta ${checkpoint.dy}px ±${TOL}px, moved ${dy.toFixed(1)}px`
					)
				}
				// Cross-axis holds: compared CHECKPOINT-TO-CHECKPOINT, not against
				// the press baseline — moving the pointer off the guard
				// collapses the active-item fallback gaps, a one-time ~8px
				// cross-axis reflow that is not travel (axial deltas stay
				// measured against the post-press baseline).
				if (previousSingleton && Math.abs(lastSample.singleton.x - previousSingleton.x) > TOL) {
					await failNow(
						checkpoint.name,
						checkpoint.pointer,
						`singleton cross-axis holds (dx ${(lastSample.singleton.x - previousSingleton.x).toFixed(1)}px)`
					)
				}
				previousSingleton = lastSample.singleton
				// Neighbour holds: compared CHECKPOINT-TO-CHECKPOINT — the same
				// one-time guard-leave reflow that shifts the singleton's
				// cross-axis moves the neighbour too (probed: the neighbour
				// rect shifts with the fallback-gap collapse, then holds).
				const neighbourAfter = await barRect(page, NEIGHBOUR_SELECTOR)
				if (
					previousNeighbour &&
					(Math.abs(neighbourAfter.x - previousNeighbour.x) > TOL ||
						Math.abs(neighbourAfter.y - previousNeighbour.y) > TOL)
				) {
					await failNow(
						checkpoint.name,
						checkpoint.pointer,
						`neighbour holds steady (dxy ${(neighbourAfter.x - previousNeighbour.x).toFixed(1)},${(neighbourAfter.y - previousNeighbour.y).toFixed(1)})`
					)
				}
				previousNeighbour = neighbourAfter
				const structure = await trackStructure(page)
				if (JSON.stringify(structure) !== JSON.stringify([EXPECTED_SINGLETON, EXPECTED_REMNANT])) {
					await failNow(checkpoint.name, checkpoint.pointer, 'track still reads [A] | [B,C]')
				}
				// Own flanking track gaps stay dark while sliding.
				const trackLit = (await trackHighlights(page)).filter((e) => e.kind === 'track')
				if (trackLit.length > 0) {
					await failNow(
						checkpoint.name,
						checkpoint.pointer,
						`flanks dark, got ${JSON.stringify(trackLit)}`
					)
				}
			})
		}

		await test.step('release', async () => {
			const releasePoint = checkpoints[checkpoints.length - 1]?.pointer
			if (!releasePoint) throw new Error('no checkpoints')
			const held = await barRect(page, SINGLETON_SELECTOR)
			await up()
			await page.waitForTimeout(100)
			const structure = await trackStructure(page)
			if (JSON.stringify(structure) !== JSON.stringify([EXPECTED_SINGLETON, EXPECTED_REMNANT])) {
				await failNow('release', releasePoint, 'both toolbars retain contents')
			}
			const resting = await barRect(page, SINGLETON_SELECTOR)
			if (Math.abs(resting.y - held.y) > TOL * 3) {
				await failNow('release', releasePoint, `rests where held (${held.y} vs ${resting.y})`)
			}
			const highlights = await highlighted(page)
			if (highlights.length > 0) {
				await failNow(
					'release',
					releasePoint,
					`highlights clear, got ${JSON.stringify(highlights)}`
				)
			}
			await page.mouse.move(releasePoint.x, releasePoint.y + 30)
			await page.waitForTimeout(100)
			const after = await barRect(page, SINGLETON_SELECTOR)
			if (Math.abs(after.x - resting.x) > TOL || Math.abs(after.y - resting.y) > TOL) {
				await failNow('release', releasePoint, 'singleton ignores released pointer')
			}
		})
	} finally {
		await up().catch(() => {})
	}
})
