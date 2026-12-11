/*!
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useStore } from 'vuex'
import LiveTranscriptionHistory from './LiveTranscriptionHistory.vue'
import { useActorStore } from '../../../stores/actor.ts'
import { useLiveTranscriptionStore } from '../../../stores/liveTranscription.ts'
import { useLiveTranscriptionHistoryStore } from '../../../stores/liveTranscriptionHistory.ts'

vi.mock('vuex', async (importOriginal) => ({
	...(await importOriginal()),
	useStore: vi.fn(),
}))

const TOKEN = 'XXTOKENXX'
// The call started at 10:00:00
const CALL_START = 1794564000

const ATTENDEES = [
	{ attendeeId: 1, actorType: 'users', actorId: 'alice', displayName: 'Alice' },
	{ attendeeId: 2, actorType: 'users', actorId: 'bob', displayName: 'Bob' },
]

describe('LiveTranscriptionHistory.vue', () => {
	let liveTranscriptionHistoryStore: ReturnType<typeof useLiveTranscriptionHistoryStore>

	/**
	 * @param expanded whether the history is shown
	 */
	function mountHistory(expanded: boolean) {
		return mount(LiveTranscriptionHistory, {
			props: { token: TOKEN, expanded },
			global: {
				stubs: { AvatarWrapper: true },
			},
		})
	}

	/**
	 * Get the texts of the rows, with a space between their elements
	 *
	 * @param wrapper the mounted component
	 */
	function shownRows(wrapper: ReturnType<typeof mountHistory>) {
		return wrapper.findAll('.live-transcription-history__join, .live-transcription-history__block')
			.map((row) => row.findAll('span').map((element) => element.text()).join(' '))
	}

	beforeEach(() => {
		setActivePinia(createPinia())

		vi.mocked(useStore).mockReturnValue({
			getters: {
				conversation: () => ({ token: TOKEN, callStartTime: CALL_START }),
				findParticipant: (token: string, identifier: { actorType?: string, actorId?: string }) => {
					return ATTENDEES.find((attendee) => attendee.actorType === identifier.actorType && attendee.actorId === identifier.actorId) ?? null
				},
			},
		} as ReturnType<typeof useStore>)

		const actorStore = useActorStore()
		actorStore.actorType = 'users'
		actorStore.actorId = 'bob'

		useLiveTranscriptionStore().languages = {
			en: { name: 'English', metadata: { separator: ' ', rtl: false } },
			ar: { name: 'Arabic', metadata: { separator: ' ', rtl: true } },
		}

		liveTranscriptionHistoryStore = useLiveTranscriptionHistoryStore()
		liveTranscriptionHistoryStore.entries = [
			{ seq: 1, type: 'join', speakerSessionId: 'alice-session', t: (CALL_START + 42) * 1000, actorType: 'users', actorId: 'alice' },
			{ seq: 2, type: 'final', speakerSessionId: 'alice-session', t: (CALL_START + 45) * 1000, message: 'And', langId: 'en', actorType: 'users', actorId: 'alice' },
			{ seq: 3, type: 'final', speakerSessionId: 'alice-session', t: (CALL_START + 47) * 1000, message: 'so, my fellow Americans.', langId: 'en', actorType: 'users', actorId: 'alice' },
			{ seq: 4, type: 'join', speakerSessionId: 'bob-session', t: (CALL_START + 125) * 1000, actorType: 'users', actorId: 'bob' },
			{ seq: 5, type: 'final', speakerSessionId: 'bob-session', t: (CALL_START + 3725) * 1000, message: 'Sorry I am late.', langId: 'en', actorType: 'users', actorId: 'bob' },
			{ seq: 6, type: 'final', speakerSessionId: 'carol-session', t: (CALL_START + 3730) * 1000, message: 'No problem.', langId: 'en', actorType: 'users', actorId: 'carol' },
		]
		liveTranscriptionHistoryStore.head = 6
	})

	describe('collapsed', () => {
		it('only shows a button to show the history', () => {
			const wrapper = mountHistory(false)

			const button = wrapper.get('button')
			expect(button.attributes('aria-label')).toBe('Show earlier captions')
			expect(button.attributes('aria-expanded')).toBe('false')
			expect(wrapper.find('.live-transcription-history__panel').exists()).toBe(false)
		})

		it('asks to be expanded when the button is clicked', async () => {
			const wrapper = mountHistory(false)

			await wrapper.get('button').trigger('click')

			expect(wrapper.emitted('update:expanded')).toEqual([[true]])
		})
	})

	describe('expanded', () => {
		it('shows a button to go back to the live transcription', async () => {
			const wrapper = mountHistory(true)

			const button = wrapper.get('button.live-transcription-history__toggle')
			expect(button.attributes('aria-label')).toBe('Back to the caption box')
			expect(button.attributes('aria-expanded')).toBe('true')

			await button.trigger('click')

			expect(wrapper.emitted('update:expanded')).toEqual([[false]])
		})

		it('shows the history with speakers, joins and the time since the call started', () => {
			const wrapper = mountHistory(true)

			expect(wrapper.get('.live-transcription-history__header').text()).toContain('Captions from this call')
			expect(shownRows(wrapper)).toEqual([
				'Alice joined · 00:42',
				'Alice 00:45 And so, my fellow Americans.',
				'You joined here · 02:05',
				'Bob you 1:02:05 Sorry I am late.',
				'Deleted user 1:02:10 No problem.',
			])
		})

		it('passes the speaker to the avatar', () => {
			const wrapper = mountHistory(true)

			const avatar = wrapper.findComponent({ name: 'AvatarWrapper' })
			expect(avatar.props()).toMatchObject({ id: 'alice', source: 'users', name: 'Alice', token: TOKEN })
		})

		it('shows a text that may still change apart from the final texts', () => {
			liveTranscriptionHistoryStore.partials = {
				'carol-session': { speakerSessionId: 'carol-session', message: 'We just', langId: 'en', actorType: 'users', actorId: 'carol' },
			}

			const wrapper = mountHistory(true)

			expect(shownRows(wrapper).at(-1)).toBe('Deleted user 1:02:10 No problem. We just')
			expect(wrapper.findAll('.live-transcription-history__chunk--pending').map((chunk) => chunk.text())).toEqual(['We just'])
		})

		it('shows a text that may still change of a speaker without final text', () => {
			liveTranscriptionHistoryStore.partials = {
				'alice-session-2': { speakerSessionId: 'alice-session-2', message: 'Ask not', langId: 'en', actorType: 'users', actorId: 'alice' },
			}

			const wrapper = mountHistory(true)

			expect(shownRows(wrapper).at(-1)).toBe('Alice Ask not')
		})

		it('sets the direction and the language of the texts', () => {
			liveTranscriptionHistoryStore.entries = [
				{ seq: 1, type: 'final', speakerSessionId: 'alice-session', t: (CALL_START + 45) * 1000, message: 'مرحبا', langId: 'ar', actorType: 'users', actorId: 'alice' },
			]

			const wrapper = mountHistory(true)

			expect(wrapper.get('.live-transcription-history__block').attributes('dir')).toBe('rtl')
			expect(wrapper.get('.live-transcription-history__block span[lang]').attributes('lang')).toBe('ar')
		})

		it('shows no time when the start of the call is not known', () => {
			vi.mocked(useStore).mockReturnValue({
				getters: {
					conversation: () => ({ token: TOKEN, callStartTime: 0 }),
					findParticipant: () => null,
				},
			} as ReturnType<typeof useStore>)
			liveTranscriptionHistoryStore.entries = liveTranscriptionHistoryStore.entries.slice(0, 2)

			const wrapper = mountHistory(true)

			expect(shownRows(wrapper)).toEqual(['Deleted user joined', 'Deleted user And'])
		})

		it('tells that there are no captions yet', () => {
			liveTranscriptionHistoryStore.entries = []

			const wrapper = mountHistory(true)

			expect(wrapper.get('.live-transcription-history__empty').text()).toBe('No captions yet')
		})

		it('tells that the captions are being loaded', () => {
			liveTranscriptionHistoryStore.entries = []
			liveTranscriptionHistoryStore.isReading = true

			const wrapper = mountHistory(true)

			expect(wrapper.get('.live-transcription-history__empty').text()).toBe('Loading captions …')
		})
	})
})
