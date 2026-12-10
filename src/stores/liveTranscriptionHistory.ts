/*!
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import type { TranscriptSignalingMessage } from '../types/index.ts'
import type { LiveTranscriptionHistoryState } from '../utils/liveTranscriptionHistory.ts'

import { showError } from '@nextcloud/dialogs'
import { t } from '@nextcloud/l10n'
import { defineStore } from 'pinia'
import { reactive, ref, toRefs } from 'vue'
import { getLiveTranscriptionHistory } from '../services/liveTranscriptionService.ts'
import { applyHistoryAnswer, applyTranscriptMessage } from '../utils/liveTranscriptionHistory.ts'

/**
 * History of the live transcription of the current call: what was said since
 * the call started, as far as the live transcription service still has it.
 *
 * Texts received through signaling are appended as long as they directly
 * follow the last known entry. Everything else is read from the server.
 */
export const useLiveTranscriptionHistoryStore = defineStore('liveTranscriptionHistory', () => {
	/** Conversation the history belongs to, null while no history is kept */
	const token = ref<string | null>(null)
	const history = reactive<LiveTranscriptionHistoryState>({
		entries: [],
		head: 0,
		partials: {},
	})
	const isReading = ref(false)

	/** Raised whenever the history is dropped, to discard answers requested before */
	let run = 0
	/** A reason to read came up while a request was running */
	let readAgain = false
	/** A failed read was reported since the history was started */
	let errorShown = false

	/**
	 * Start to keep the history of the call in a conversation
	 *
	 * @param newToken conversation token
	 */
	function start(newToken: string) {
		clear()
		token.value = newToken
		read()
	}

	/**
	 * Drop the history and stop keeping it
	 */
	function clear() {
		run++
		readAgain = false
		errorShown = false
		token.value = null
		history.entries = []
		history.head = 0
		history.partials = {}
		isReading.value = false
	}

	/**
	 * Handle a text of the live transcription service received through signaling
	 *
	 * @param message text that may still change or final text
	 */
	function handleTranscriptMessage(message: TranscriptSignalingMessage) {
		if (token.value === null) {
			return
		}

		// applyTranscriptMessage(...) returns true if history should be re-read (query the endpoint):
		// - seq gap detected
		// - received seq < current head (possibly restarted provider)
		const doReadHistory = applyTranscriptMessage(history, message)
		if (doReadHistory) {
			read()
		}
	}

	/**
	 * Read the entries after the last known one from the server, and repeat
	 * that as long as there is a reason to
	 */
	async function read() {
		if (token.value === null) {
			return
		}

		if (isReading.value) {
			readAgain = true
			return
		}

		const currentRun = run
		const currentToken = token.value
		isReading.value = true

		try {
			do {
				readAgain = false
				const since = history.head
				const response = await getLiveTranscriptionHistory(currentToken, since)
				if (currentRun !== run) {
					return
				}

				// A restarted history has to be read again from the start
				readAgain = applyHistoryAnswer(history, response.data.ocs.data, since) || readAgain
			} while (readAgain)
		} catch (error) {
			if (currentRun !== run) {
				return
			}

			console.error(error)
			readAgain = false
			// Reads are retried with the next text that does not fit, so
			// reporting each failure would flood the user with messages
			if (!errorShown) {
				errorShown = true
				showError(t('spreed', 'Failed to load the live transcription history'))
			}
		}

		isReading.value = false
	}

	return {
		token,
		...toRefs(history),
		isReading,

		start,
		clear,
		handleTranscriptMessage,
	}
})
