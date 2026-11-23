/**
 * `@palettable/vue` — adapter-pair enum-from parity (publication §3.a).
 *
 * Drives the public `enum-from` API through both mounted adapters (vanilla
 * `createIDE` + Vue `PaletteIde`): a non-enum valued point bound to named
 * presets, a preset selection through the mounted select, and a source-side
 * update reflected as the displayed selection in both adapters.
 */
import { ConsoleStore, PaletteCore } from '@palettable/core'
import { mount } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
import { defineComponent, h, nextTick } from 'vue'
import { createIDE } from '../../../vanilla/src/ide.js'
import PaletteIde from './PaletteIde.vue'

const hosts: HTMLElement[] = []
afterEach(() => {
	for (const host of hosts.splice(0)) host.remove()
})

function points() {
	return [
		{
			id: 'gameSpeed',
			label: 'Game speed',
			type: 'number',
			constraints: { min: 0.5, max: 4 },
		},
	] as never[]
}

function virtuals() {
	return [
		{
			id: 'speedPreset',
			label: 'Speed preset',
			source: 'gameSpeed',
			kind: 'enum-from',
			options: [
				{ key: 'slow', value: 0.5 },
				{ key: 'normal', value: 1 },
				{ key: 'fast', value: 2 },
			],
		},
	] as never[]
}

function initialLayout() {
	return {
		version: 1,
		borders: {
			top: [
				[
					{
						space: 1,
						toolbar: [{ point: 'speedPreset', control: 'select' }],
					},
				],
			],
			right: [],
			bottom: [],
			left: [],
		},
	} as never
}

type Harness = {
	core: PaletteCore
	host: HTMLElement
	dispose: () => void
}

function mountVanilla(): Harness {
	const core = new PaletteCore(points(), {
		virtuals: virtuals(),
		initialValues: { gameSpeed: 1 } as never,
		initialLayout: initialLayout(),
	})
	const host = document.createElement('div')
	document.body.append(host)
	hosts.push(host)
	const ide = createIDE(host, {
		core,
		consoleStore: new ConsoleStore(),
		isEditable: () => true,
	})
	return { core, host, dispose: () => ide.dispose() }
}

function mountVue(): Harness & { wrapper: ReturnType<typeof mount> } {
	const core = new PaletteCore(points(), {
		virtuals: virtuals(),
		initialValues: { gameSpeed: 1 } as never,
		initialLayout: initialLayout(),
	})
	const Host = defineComponent({
		render: () =>
			h(
				PaletteIde,
				{ core, consoleStore: new ConsoleStore(), isEditable: () => true },
				{ 'work-zone': () => h('div', 'work') }
			),
	})
	const wrapper = mount(Host, { attachTo: document.body })
	const host = wrapper.element as HTMLElement
	if (host.parentElement) hosts.push(host.parentElement as HTMLElement)
	return { core, host, wrapper, dispose: () => wrapper.unmount() }
}

/** Displayed preset key in one mounted adapter (closed select trigger). */
function displayedPreset(harness: Harness): string | undefined {
	const selected = harness.host.querySelector(
		'.toolbar-item[data-point="speedPreset"] .palette-default-select-option.is-selected'
	)
	if (selected instanceof HTMLElement) return selected.dataset.value
	const label = harness.host.querySelector(
		'.toolbar-item[data-point="speedPreset"] .palette-default-choice'
	)
	if (label instanceof HTMLElement) return label.textContent?.trim() || undefined
	return undefined
}

/** Click a preset row in one mounted adapter (opens the select, then the row). */
async function selectPreset(harness: Harness, key: string): Promise<void> {
	const host = harness.host
	const trigger = host.querySelector(
		'.toolbar-item[data-point="speedPreset"] .palette-default-select-trigger'
	) as HTMLButtonElement | null
	expect(trigger).not.toBe(null)
	trigger!.click()
	await nextTick()
	const row = host.querySelector(
		`.toolbar-item[data-point="speedPreset"] .palette-default-select-option[data-value="${key}"]`
	) as HTMLButtonElement | null
	expect(row).not.toBe(null)
	row!.click()
	await nextTick()
}

describe('adapter-pair enum-from (§3.a)', () => {
	it('binds a non-enum point to named presets through both adapters', async () => {
		const vanilla = mountVanilla()
		const vue = mountVue()
		try {
			for (const harness of [vanilla, vue]) {
				// Seeded source value `1` displays the `normal` preset.
				expect(displayedPreset(harness)).toBe('normal')
				// The select lists the named presets, not the raw numbers.
				const rows = [
					...harness.host.querySelectorAll(
						'.toolbar-item[data-point="speedPreset"] .palette-default-select-option'
					),
				].map((row) => (row as HTMLElement).dataset.value)
				expect(rows).toEqual(['slow', 'normal', 'fast'])
			}
			// Select `fast` through each mounted select: the underlying
			// source value moves to `2` in that adapter's core.
			await selectPreset(vanilla, 'fast')
			expect(vanilla.core.readValue('gameSpeed')).toBe(2)
			expect(displayedPreset(vanilla)).toBe('fast')
			await selectPreset(vue, 'fast')
			expect(vue.core.readValue('gameSpeed')).toBe(2)
			expect(displayedPreset(vue)).toBe('fast')
			// Update the source directly: both adapters display `slow`.
			vanilla.core.writeValue('gameSpeed', 0.5)
			vue.core.writeValue('gameSpeed', 0.5)
			await nextTick()
			expect(displayedPreset(vanilla)).toBe('slow')
			expect(displayedPreset(vue)).toBe('slow')
			expect(vanilla.core.values.asObject()).toEqual(vue.core.values.asObject())
		} finally {
			vanilla.dispose()
			vue.dispose()
		}
	})
})
