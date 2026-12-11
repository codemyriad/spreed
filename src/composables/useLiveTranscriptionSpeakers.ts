/*!
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import type { MaybeRefOrGetter } from 'vue'
import type {
	LiveTranscriptionSpeaker,
	LiveTranscriptionSpeakerLookups,
	LiveTranscriptionSpeakerSource,
} from '../utils/liveTranscriptionHistory.ts'

import { computed, toValue } from 'vue'
import { useStore } from 'vuex'
import { useActorStore } from '../stores/actor.ts'
import { useSessionStore } from '../stores/session.ts'
import { resolveSpeaker } from '../utils/liveTranscriptionHistory.ts'

/**
 * Find out who said the texts of the history of the live transcription, with
 * the data Talk has about the participants of the conversation.
 *
 * @param token token of the conversation the call takes place in
 */
export function useLiveTranscriptionSpeakers(token: MaybeRefOrGetter<string>) {
	const vuexStore = useStore()
	const actorStore = useActorStore()
	const sessionStore = useSessionStore()

	const lookups = computed<LiveTranscriptionSpeakerLookups>(() => ({
		findParticipantByActor: (actorType, actorId) => {
			return vuexStore.getters.findParticipant(toValue(token), { actorType, actorId })
		},
		findParticipantBySession: (signalingSessionId) => {
			const attendeeId = sessionStore.getSession(signalingSessionId)?.attendeeId
			return attendeeId
				? vuexStore.getters.findParticipant(toValue(token), { attendeeId })
				: null
		},
		ownActorType: actorStore.actorType,
		ownActorId: actorStore.actorId,
		ownSignalingSessionId: null,
	}))

	/**
	 * @param source entry of the history or text that may still change
	 */
	function getSpeaker(source: LiveTranscriptionSpeakerSource): LiveTranscriptionSpeaker {
		return resolveSpeaker(source, lookups.value)
	}

	/**
	 * Get a value that is the same for all texts of a speaker, also across
	 * the sessions the speaker had, as far as these can be told apart
	 *
	 * @param source entry of the history or text that may still change
	 */
	function getSpeakerKey(source: LiveTranscriptionSpeakerSource): string {
		const speaker = getSpeaker(source)
		return speaker.actorType !== null && speaker.actorId !== null
			? `actor:${speaker.actorType}/${speaker.actorId}`
			: `session:${source.speakerSessionId}`
	}

	return {
		getSpeaker,
		getSpeakerKey,
	}
}
