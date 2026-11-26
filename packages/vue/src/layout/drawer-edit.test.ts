/**
 * Drawer-child editing parity (bug repro, Vue adapter).
 *
 * Clicking a drawer-child guard must inspect that item for the
 * configurator (via `guardPointerdown`), and a nested drawer trigger must
 * open its sub-drawer. The edition form (`ConsoleOverlay :inspected`) must
 * read against the child tool.
 */
import { ConsoleStore, PaletteCore } from '@palettable/core'
import { mount } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
import { defineComponent, h } from 'vue'
import PaletteIde from './PaletteIde.vue'

const hosts: HTMLElement[] = []
afterEach(() => {
	for (const host of hosts.splice(0)) host.remove()
})

function drawerCore() {
	return new PaletteCore(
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
										toolbar: [{ space: 1, toolbar: [{ point: 'speed', control: 'slider' }] }],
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
}

function mountDrawer() {
	const core = drawerCore()
	const consoleStore = new ConsoleStore()
	const Host = defineComponent({
		render: () =>
			h(
				PaletteIde,
				{ core, consoleStore, isEditable: () => true },
				{ 'work-zone': () => h('div', 'work') }
			),
	})
	const wrapper = mount(Host, { attachTo: document.body })
	const host = wrapper.element as HTMLElement
	if (host.parentElement) hosts.push(host.parentElement as HTMLElement)
	return { core, consoleStore, wrapper, host }
}

describe('drawer-child editing (vue)', () => {
	it('clicking a drawer-child guard inspects that item for the configurator', async () => {
		const { consoleStore, wrapper } = mountDrawer()
		consoleStore.open('edit')
		await wrapper.vm.$nextTick()
		const trigger = wrapper.find('.palettable-drawer__trigger')
		expect(trigger.exists()).toBe(true)
		;(trigger.element as HTMLElement).dispatchEvent(
			new PointerEvent('pointerdown', { bubbles: true, button: 0 })
		)
		await wrapper.vm.$nextTick()
		const popup = wrapper.find('.palettable-drawer__popup')
		expect((popup.element as HTMLElement).hidden).toBe(false)
		const childGuard = popup.find('.toolbar-item-guard')
		expect(childGuard.exists()).toBe(true)
		;(childGuard.element as HTMLElement).dispatchEvent(
			new PointerEvent('pointerdown', { bubbles: true })
		)
		await wrapper.vm.$nextTick()
		// … and the child wrapper carries the inspected marker.
		const childWrappers = popup.findAll('.toolbar-item')
		expect(childWrappers.length).toBeGreaterThan(0)
		expect(childWrappers.some((node) => node.attributes('data-inspected') === 'true')).toBe(true)
		// … and the edition form reads against the child tool.
		expect(wrapper.find('[data-testid="console-details-panel"]').exists()).toBe(true)
		wrapper.unmount()
	})
})
