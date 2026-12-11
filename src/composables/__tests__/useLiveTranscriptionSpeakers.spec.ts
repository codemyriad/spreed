/*!
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import type { LiveTranscriptionSpeaker, LiveTranscriptionSpeakerSource } from '../../utils/liveTranscriptionHistory.ts'

import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useStore } from 'vuex'
import { useActorStore } from '../../stores/actor.ts'
import { useSessionStore } from '../../stores/session.ts'
import { useLiveTranscriptionSpeakers } from '../useLiveTranscriptionSpeakers.ts'

vi.mock('vuex', async (importOriginal) => ({
	...(await importOriginal()),
	useStore: vi.fn(),
}))

const TOKEN = 'XXTOKENXX'

const ATTENDEES = [
	{ attendeeId: 1, actorType: 'users', actorId: 'alice', displayName: 'Alice' },
	{ attendeeId: 2, actorType: 'users', actorId: 'bob', displayName: 'Bob' },
	{ attendeeId: 3, actorType: 'guests', actorId: 'abc', displayName: '' },
]

describe('useLiveTranscriptionSpeakers', () => {
	let speakers: ReturnType<typeof useLiveTranscriptionSpeakers>

	beforeEach(() => {
		setActivePinia(createPinia())

		vi.mocked(useStore).mockReturnValue({
			getters: {
				findParticipant: (token: string, identifier: { attendeeId?: number, actorType?: string, actorId?: string }) => {
					if (token !== TOKEN) {
						return null
					}
					return ATTENDEES.find((attendee) => identifier.attendeeId
						? attendee.attendeeId === identifier.attendeeId
						: attendee.actorType === identifier.actorType && attendee.actorId === identifier.actorId) ?? null
				},
			},
		} as ReturnType<typeof useStore>)

		const actorStore = useActorStore()
		actorStore.actorType = 'users'
		actorStore.actorId = 'bob'

		const sessionStore = useSessionStore()
		sessionStore.addSession({ attendeeId: 1, token: TOKEN, signalingSessionId: 'alice-session', sessionId: 'alice-nextcloud-session', inCall: 7 })
		sessionStore.addSession({ attendeeId: 3, token: TOKEN, signalingSessionId: 'guest-session', sessionId: 'guest-nextcloud-session', inCall: 7 })
		sessionStore.addSession({ attendeeId: undefined, token: TOKEN, signalingSessionId: 'service-session', sessionId: 'service-nextcloud-session', inCall: 7 })

		speakers = useLiveTranscriptionSpeakers(() => TOKEN)
	})

	const TEST_CASES: [string, LiveTranscriptionSpeakerSource, LiveTranscriptionSpeaker, string][] = [
		[
			'actor of the conversation',
			{ speakerSessionId: 'ended-session', actorType: 'users', actorId: 'alice' },
			{ actorType: 'users', actorId: 'alice', displayName: 'Alice', isOwn: false },
			'actor:users/alice',
		],
		[
			'own actor',
			{ speakerSessionId: 'ended-session', actorType: 'users', actorId: 'bob' },
			{ actorType: 'users', actorId: 'bob', displayName: 'Bob', isOwn: true },
			'actor:users/bob',
		],
		[
			'actor not in the conversation',
			{ speakerSessionId: 'ended-session', actorType: 'users', actorId: 'carol', actorDisplayName: 'Carol' },
			{ actorType: 'users', actorId: 'carol', displayName: 'Carol', isOwn: false },
			'actor:users/carol',
		],
		[
			'session of an attendee, no actor given',
			{ speakerSessionId: 'alice-session' },
			{ actorType: 'users', actorId: 'alice', displayName: 'Alice', isOwn: false },
			'actor:users/alice',
		],
		[
			'session of a guest without name, no actor given',
			{ speakerSessionId: 'guest-session' },
			{ actorType: 'guests', actorId: 'abc', displayName: '', isOwn: false },
			'actor:guests/abc',
		],
		[
			'session without attendee, no actor given',
			{ speakerSessionId: 'service-session' },
			{ actorType: null, actorId: null, displayName: '', isOwn: false },
			'session:service-session',
		],
		[
			'unknown session, no actor given',
			{ speakerSessionId: 'ended-session' },
			{ actorType: null, actorId: null, displayName: '', isOwn: false },
			'session:ended-session',
		],
	]

	it.each(TEST_CASES)('%s', (_, source, speaker, key) => {
		expect(speakers.getSpeaker(source)).toEqual(speaker)
		expect(speakers.getSpeakerKey(source)).toBe(key)
	})
})
