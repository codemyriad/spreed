/*!
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import type {
	LiveTranscriptionHistory,
	LiveTranscriptionHistoryEntry,
	LiveTranscriptionPartial,
	Participant,
	SignalingMessage,
	TranscriptSignalingMessage,
} from '../types/index.ts'

export type LiveTranscriptionHistoryState = {
	/** Final texts and joins, ascending by "seq" */
	entries: LiveTranscriptionHistoryEntry[]
	/** "seq" of the last applied entry, 0 if there is none */
	head: number
	/** Text that may still change, by session id of the speaker */
	partials: Record<string, LiveTranscriptionPartial>
}

type LiveTranscriptionSpeakerSource = Pick<LiveTranscriptionHistoryEntry, 'speakerSessionId' | 'actorType' | 'actorId' | 'actorDisplayName'>

type KnownSpeaker = Pick<Participant, 'actorType' | 'actorId' | 'displayName'>

export type LiveTranscriptionSpeakerLookups = {
	/** Participant of the conversation with the given actor, if Talk knows one */
	findParticipantByActor: (actorType: string, actorId: string) => KnownSpeaker | null
	/** Participant of the conversation the given signaling session belongs to, if Talk knows one */
	findParticipantBySession: (signalingSessionId: string) => KnownSpeaker | null
	ownActorType: string | null
	ownActorId: string | null
	ownSignalingSessionId: string | null
}

export type LiveTranscriptionSpeaker = {
	actorType: string | null
	actorId: string | null
	/** Empty if no name is known, the view applies the fallback for the actor type */
	displayName: string
	isOwn: boolean
}

/**
 * Whether a signaling message is a text of the live transcription service
 *
 * @param message message as it comes from the signaling server
 */
export function isTranscriptSignalingMessage(message: SignalingMessage): message is TranscriptSignalingMessage {
	return message.type === 'transcript'
		&& typeof message.speakerSessionId === 'string'
		&& typeof message.message === 'string'
		&& typeof message.langId === 'string'
}

/**
 * Apply a text received through signaling to the history
 *
 * @param state history to change in place
 * @param message text of the live transcription service
 * @return whether the history has to be read from the server, because the
 * message does not directly follow the last known entry
 */
export function applyTranscriptMessage(state: LiveTranscriptionHistoryState, message: TranscriptSignalingMessage): boolean {
	const { type, from, final, seq, ...text } = message

	if (final === false) {
		state.partials[text.speakerSessionId] = text
		return false
	}

	// Not part of the history, for example a translated text
	if (typeof seq !== 'number') {
		return false
	}

	// Either entries were missed, or the entry is a repetition or the first
	// one after the service restarted its history
	if (seq !== state.head + 1) {
		return true
	}

	// The message has no timestamp, so the time of arrival stands in for it
	state.entries.push({ ...text, seq, type: 'final', t: Date.now() })
	state.head = seq
	delete state.partials[text.speakerSessionId]
	return false
}

/**
 * Apply an answer of the history endpoint to the history
 *
 * @param state history to change in place
 * @param answer entries after the requested one and the latest position
 * @param since position the answer was requested for
 * @return whether the history has to be read again from the start, because
 * the service restarted its history and the local one was dropped
 */
export function applyHistoryAnswer(state: LiveTranscriptionHistoryState, answer: LiveTranscriptionHistory, since: number): boolean {
	if (answer.head < since) {
		state.entries = []
		state.head = 0
		state.partials = {}
		return true
	}

	for (const entry of answer.entries) {
		// Already received through signaling while the request was running
		if (entry.seq <= state.head) {
			continue
		}

		state.entries.push(entry)
		state.head = entry.seq
		if (entry.type === 'final') {
			delete state.partials[entry.speakerSessionId]
		}
	}

	// The service may have dropped its latest entries already
	state.head = Math.max(state.head, answer.head)
	return false
}

/**
 * Find out who said a text and how to name them
 *
 * The actor given by the service identifies the speaker across sessions and
 * wins over the session id. The name Talk has for the actor wins over the
 * one given by the service.
 *
 * @param source entry of the history or text that may still change
 * @param lookups data Talk has about the participants and the current user
 */
export function resolveSpeaker(source: LiveTranscriptionSpeakerSource, lookups: LiveTranscriptionSpeakerLookups): LiveTranscriptionSpeaker {
	const { speakerSessionId, actorType, actorId, actorDisplayName } = source

	if (actorType !== undefined && actorId !== undefined) {
		return {
			actorType,
			actorId,
			displayName: lookups.findParticipantByActor(actorType, actorId)?.displayName || actorDisplayName || '',
			isOwn: actorType === lookups.ownActorType && actorId === lookups.ownActorId,
		}
	}

	const participant = lookups.findParticipantBySession(speakerSessionId)
	if (participant) {
		return {
			actorType: participant.actorType,
			actorId: participant.actorId,
			displayName: participant.displayName || actorDisplayName || '',
			isOwn: participant.actorType === lookups.ownActorType && participant.actorId === lookups.ownActorId,
		}
	}

	return {
		actorType: null,
		actorId: null,
		displayName: actorDisplayName ?? '',
		isOwn: speakerSessionId === lookups.ownSignalingSessionId,
	}
}
