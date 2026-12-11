<!--
  - SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->

<script setup lang="ts">
import { n, t } from '@nextcloud/l10n'
import { computed, nextTick, ref, useTemplateRef, watch } from 'vue'
import { useStore } from 'vuex'
import NcButton from '@nextcloud/vue/components/NcButton'
import IconArrowDown from 'vue-material-design-icons/ArrowDown.vue'
import IconChevronDown from 'vue-material-design-icons/ChevronDown.vue'
import IconChevronUp from 'vue-material-design-icons/ChevronUp.vue'
import AvatarWrapper from '../../AvatarWrapper/AvatarWrapper.vue'
import { useLiveTranscriptionSpeakers } from '../../../composables/useLiveTranscriptionSpeakers.ts'
import { ATTENDEE, AVATAR } from '../../../constants.ts'
import { useLiveTranscriptionStore } from '../../../stores/liveTranscription.ts'
import { useLiveTranscriptionHistoryStore } from '../../../stores/liveTranscriptionHistory.ts'
import { formattedTime } from '../../../utils/formattedTime.ts'
import { getDisplayNameWithFallback } from '../../../utils/getDisplayName.ts'
import { groupLiveTranscriptionHistory } from '../../../utils/liveTranscriptionHistory.ts'

/** Whether the history is shown instead of the live transcription */
const isExpanded = defineModel<boolean>('expanded', { default: false })

const props = defineProps<{
	/** The conversation token */
	token: string
	/** Current height of the live transcription in pixels */
	liveTranscriptionHeight: number
}>()

const vuexStore = useStore()
const liveTranscriptionStore = useLiveTranscriptionStore()
const liveTranscriptionHistoryStore = useLiveTranscriptionHistoryStore()
const { getSpeaker, getSpeakerKey } = useLiveTranscriptionSpeakers(() => props.token)

const style = computed(() => ({ '--live-transcription-height': props.liveTranscriptionHeight + 'px' }))

const toggleLabel = computed(() => isExpanded.value
	? t('spreed', 'Back to the caption box')
	: t('spreed', 'Show earlier captions'))

/** Start of the call in milliseconds, 0 if not known */
const callStartTime = computed(() => (vuexStore.getters.conversation(props.token)?.callStartTime ?? 0) * 1000)

const rows = computed(() => {
	return groupLiveTranscriptionHistory(liveTranscriptionHistoryStore.entries, liveTranscriptionHistoryStore.partials, {
		getSpeakerKey,
		languages: liveTranscriptionStore.languages ?? {},
	}).map((row) => {
		const speaker = getSpeaker(row.speaker)
		const actorType = speaker.actorType ?? ''
		const actorId = speaker.actorId ?? ''
		const name = [
			getDisplayNameWithFallback(speaker.displayName, actorType),
			actorType === ATTENDEE.ACTOR_TYPE.FEDERATED_USERS ? '(' + actorId.split('@').pop() + ')' : '',
		].filter((value) => value).join(' ')
		// Time since the call started, like the call time in the top bar
		const time = row.t !== null && callStartTime.value && row.t > callStartTime.value
			? formattedTime(row.t - callStartTime.value, true)
			: ''

		if (row.type === 'join') {
			return {
				type: row.type,
				id: row.id,
				time,
				text: speaker.isOwn
					? t('spreed', 'You joined here')
					: t('spreed', '{name} joined', { name }, { escape: false }),
			}
		}

		return {
			type: row.type,
			id: row.id,
			time,
			name,
			actorType,
			actorId,
			displayName: speaker.displayName,
			isOwn: speaker.isOwn,
			direction: row.isRightToLeft ? 'rtl' : 'ltr',
			chunks: row.chunks,
		}
	})
})

const emptyText = computed(() => liveTranscriptionHistoryStore.isReading
	? t('spreed', 'Loading captions …')
	: t('spreed', 'No captions yet'))

/** Distance to the end of the list in pixels up to which it counts as scrolled to the end */
const SCROLL_TOLERANCE = 8

const list = useTemplateRef<HTMLElement>('list')
/** Whether the list stays at its end when texts are added */
const isFollowing = ref(true)
/** Number of entries added since the list stopped following */
const newEntriesCount = ref(0)

const jumpLabel = computed(() => newEntriesCount.value
	? n('spreed', 'Jump to live · %n new', 'Jump to live · %n new', newEntriesCount.value)
	: t('spreed', 'Jump to live'))

watch(list, () => {
	// The history is always opened at its end
	scrollToEnd()
})

watch(rows, async () => {
	if (!isFollowing.value) {
		return
	}

	await nextTick()
	scrollToEnd()
})

watch(() => liveTranscriptionHistoryStore.entries.length, (count, previousCount) => {
	if (!isFollowing.value && count > previousCount) {
		newEntriesCount.value += count - previousCount
	}
})

/**
 * Show the end of the list and keep it there
 */
function scrollToEnd() {
	isFollowing.value = true
	newEntriesCount.value = 0

	if (list.value) {
		list.value.scrollTop = list.value.scrollHeight
	}
}

/**
 * Stop following when the list was scrolled away from its end, and follow
 * again when it was scrolled back
 */
function handleScroll() {
	const { scrollHeight, scrollTop, clientHeight } = list.value!
	isFollowing.value = scrollHeight - scrollTop - clientHeight <= SCROLL_TOLERANCE

	if (isFollowing.value) {
		newEntriesCount.value = 0
	}
}

/**
 * Switch between the history and the live transcription
 */
function toggle() {
	isExpanded.value = !isExpanded.value
}
</script>

<template>
	<div
		class="live-transcription-history"
		:class="{ 'live-transcription-history--expanded': isExpanded }"
		:style>
		<NcButton
			class="live-transcription-history__toggle"
			variant="tertiary"
			:aria-label="toggleLabel"
			:title="toggleLabel"
			:aria-expanded="isExpanded"
			@click="toggle">
			<template #icon>
				<IconChevronDown v-if="isExpanded" :size="20" />
				<IconChevronUp v-else :size="20" />
			</template>
		</NcButton>

		<section
			v-if="isExpanded"
			class="live-transcription-history__panel"
			:aria-label="t('spreed', 'Captions from this call')">
			<header class="live-transcription-history__header">
				<h3 class="live-transcription-history__title">
					{{ t('spreed', 'Captions from this call') }}
				</h3>
				<p class="live-transcription-history__note">
					{{ t('spreed', 'AI-generated · not saved after the call') }}
				</p>
			</header>

			<div
				ref="list"
				class="live-transcription-history__list"
				tabindex="0"
				@scroll.passive="handleScroll">
				<p v-if="!rows.length" class="live-transcription-history__empty">
					{{ emptyText }}
				</p>

				<template v-for="row in rows" :key="row.id">
					<p v-if="row.type === 'join'" class="live-transcription-history__join">
						<span>{{ row.text }}</span>
						<span v-if="row.time">· {{ row.time }}</span>
					</p>

					<div
						v-else
						class="live-transcription-history__block"
						:dir="row.direction">
						<AvatarWrapper
							:id="row.actorId"
							class="live-transcription-history__avatar"
							:token
							:name="row.displayName"
							:source="row.actorType"
							:size="AVATAR.SIZE.SMALL"
							disableMenu />
						<div class="live-transcription-history__text">
							<p class="live-transcription-history__author">
								<span>{{ row.name }}</span>
								<span v-if="row.isOwn" class="live-transcription-history__own">{{ t('spreed', 'you') }}</span>
								<span v-if="row.time" class="live-transcription-history__time">{{ row.time }}</span>
							</p>
							<p>
								<span
									v-for="(chunk, index) in row.chunks"
									:key="index"
									:lang="chunk.lang"
									:class="{ 'live-transcription-history__chunk--pending': !chunk.isFinal }">
									{{ chunk.text }}
								</span>
							</p>
						</div>
					</div>
				</template>
			</div>

			<NcButton
				v-if="!isFollowing"
				class="live-transcription-history__jump"
				variant="primary"
				size="small"
				@click="scrollToEnd">
				<template #icon>
					<IconArrowDown :size="16" />
				</template>
				{{ jumpLabel }}
			</NcButton>
		</section>
	</div>
</template>

<style lang="scss" scoped>
@use '../../../assets/variables.scss' as *;

.live-transcription-history {
	@include live-transcription-position;
	// The wrapper only positions its children and must not block the call
	// view below it
	pointer-events: none;
	z-index: 2;

	color: white;

	&__toggle {
		position: absolute !important;
		// At the top of the live transcription, as long as that is high enough
		bottom: max(0px, var(--live-transcription-height) - var(--default-clickable-area));
		inset-inline-start: calc(100% + 2 * var(--default-grid-baseline));
		pointer-events: auto;

		// Same colors as the live transcription
		border-color: transparent !important;
		background-color: rgba(34, 34, 34, 0.8) !important;
		color: white !important;

		&:hover,
		&:focus-visible {
			background-color: rgb(34, 34, 34) !important;
		}
	}

	&--expanded &__toggle {
		top: 0;
		bottom: auto;
	}

	&__panel {
		position: relative;
		display: flex;
		flex-direction: column;
		height: min(500px, 70vh);
		overflow: hidden;
		pointer-events: auto;

		border-radius: var(--border-radius-element, calc(var(--default-clickable-area) / 2));
		background-color: rgba(34, 34, 34, 0.8);
		backdrop-filter: var(--filter-background-blur);
	}

	&__header {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		justify-content: space-between;
		column-gap: calc(4 * var(--default-grid-baseline));
		padding: calc(2 * var(--default-grid-baseline)) calc(4 * var(--default-grid-baseline));
		border-bottom: 1px solid rgba(255, 255, 255, 0.2);
	}

	&__title {
		margin: 0;
		color: inherit;
		font-size: var(--default-font-size);
		font-weight: bold;
	}

	&__note,
	&__time,
	&__join {
		color: var(--color-text-maxcontrast);
		font-size: var(--font-size-small);
	}

	&__list {
		flex: 1;
		overflow-y: auto;
		padding: calc(2 * var(--default-grid-baseline));
	}

	&__empty {
		padding: calc(4 * var(--default-grid-baseline));
		color: var(--color-text-maxcontrast);
		text-align: center;
	}

	&__join {
		display: flex;
		align-items: center;
		gap: var(--default-grid-baseline);
		margin-block: var(--default-grid-baseline);

		&::before,
		&::after {
			content: '';
			flex: 1;
			margin-inline: var(--default-grid-baseline);
			border-top: 1px solid rgba(255, 255, 255, 0.2);
		}
	}

	&__block {
		display: flex;
		align-items: flex-start;
		gap: calc(2 * var(--default-grid-baseline));
		padding-block: var(--default-grid-baseline);
	}

	&__avatar {
		flex-shrink: 0;
	}

	&__text {
		min-width: 0;
	}

	&__author {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		column-gap: calc(2 * var(--default-grid-baseline));
		color: var(--color-text-maxcontrast);
	}

	&__own {
		padding-inline: calc(1.5 * var(--default-grid-baseline));
		border: 1px solid currentColor;
		border-radius: var(--border-radius-pill);
		font-size: var(--font-size-small);
	}

	&__jump {
		position: absolute !important;
		bottom: calc(2 * var(--default-grid-baseline));
		inset-inline-start: 50%;
		translate: -50%;

		&:dir(rtl) {
			translate: 50%;
		}
	}

	&__chunk--pending {
		font-style: italic;
		opacity: 0.7;
	}
}

// Next to the live transcription there is no room for the button anymore, so
// it moves above the live transcription or above the history
@media (max-width: $breakpoint-mobile-small) {
	.live-transcription-history__toggle {
		bottom: calc(var(--live-transcription-height) + 2 * var(--default-grid-baseline));
		inset-inline: auto 0;
	}

	.live-transcription-history--expanded .live-transcription-history__toggle {
		top: auto;
		bottom: calc(100% + 2 * var(--default-grid-baseline));
	}
}
</style>
