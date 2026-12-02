<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import HotTakeVoteMinigame from '@/components/rounds/HotTakeVoteMinigame.vue'
import NumberDuelMinigame from '@/components/rounds/NumberDuelMinigame.vue'
import ReactionMinigame from '@/components/rounds/ReactionMinigame.vue'
import WikipediaRaceMinigame from '@/components/rounds/WikipediaRaceMinigame.vue'
import { getBuiltInModuleConfig } from '@/config/gameModules'
import { getReadableApiError } from '@/services/apiClient'
import { submitRoundEntry } from '@/services/playerApi'
import type { Round, RoundSubmission } from '@/types/gameday'
import { formatRelativeTime } from '@/utils/formatters'
import { isReactionRoundType, parseSubmissionMetrics } from '@/utils/minigameScoring'
import { sanitizeSafeUrl } from '@/utils/urlSafety'

const props = defineProps<{
  round: Round
  submission: RoundSubmission | null
}>()

const emit = defineEmits<{
  submitted: [submission: RoundSubmission]
}>()

const draft = ref('')
const submitting = ref(false)
const submitFeedback = ref<string | null>(null)
const submitError = ref<string | null>(null)
const showEmbed = ref(true)

const moduleConfig = computed(() => getBuiltInModuleConfig(props.round.builtInType))
const builtInType = computed(() => props.round.builtInType || 'NONE')
const safeEmbedUrl = computed(() => sanitizeSafeUrl(props.round.embedUrl))
const safeExternalUrl = computed(() => sanitizeSafeUrl(props.round.externalUrl))

const parsedExisting = computed(() =>
  props.submission
    ? parseSubmissionMetrics(
        props.submission.content,
        props.round.builtInType,
        props.submission.scoreMetric,
      )
    : null,
)

const existingHotTakeStance = computed<'EENS' | 'ONEENS' | 'CHAOS' | undefined>(() => {
  const label = parsedExisting.value?.badgeLabel
  if (label === 'EENS' || label === 'ONEENS' || label === 'CHAOS') return label
  return undefined
})

watch(
  () => props.submission,
  (sub) => {
    if (sub && !draft.value) {
      draft.value = sub.content
    }
  },
  { immediate: true },
)

watch(
  () => props.round.id,
  () => {
    draft.value = props.submission?.content ?? ''
    submitFeedback.value = null
    submitError.value = null
  },
)

async function submitPayload(payload: { content: string; scoreMetric?: number | null }) {
  if (!payload.content.trim() || submitting.value) return
  submitting.value = true
  submitFeedback.value = null
  submitError.value = null

  try {
    const saved = await submitRoundEntry({
      roundId: props.round.id,
      content: payload.content,
      scoreMetric: payload.scoreMetric,
    })
    emit('submitted', saved)
    submitFeedback.value = 'Inzending opgeslagen! Live zichtbaar voor de host.'
  } catch (err) {
    submitError.value = getReadableApiError(err, 'Inzending versturen mislukt.')
  } finally {
    submitting.value = false
  }
}

function handleTextSubmit() {
  void submitPayload({ content: draft.value })
}
</script>

<template>
  <section class="gd-card gd-card-pad gd-card-glow">
    <div class="submission-head">
      <div class="head-badges">
        <span class="gd-badge gd-badge-lime">{{ moduleConfig.badgeLabel }}</span>
        <span class="gd-badge gd-badge-emerald">Interactieve Game-Module</span>
        <span v-if="moduleConfig.supportsAutoScore" class="gd-badge gd-badge-muted">
          Auto-Score Klaar
        </span>
      </div>

      <h2 class="sub-heading">{{ moduleConfig.heading }}</h2>
      <p class="sub-hint">{{ moduleConfig.hint }}</p>
    </div>

    <!-- Optionele veilige iframe-embed voor ingebouwde webgames -->
    <div v-if="safeEmbedUrl" class="embed-wrap">
      <div class="embed-toolbar">
        <span class="gd-label">Ingebouwde Game-Embed</span>
        <div class="embed-btns">
          <button type="button" class="gd-btn gd-btn-sm" @click="showEmbed = !showEmbed">
            {{ showEmbed ? 'Verberg Embed' : 'Toon Embed' }}
          </button>
          <a
            :href="safeEmbedUrl"
            target="_blank"
            rel="noopener noreferrer"
            class="gd-btn gd-btn-sm"
          >
            Open Apart ↗
          </a>
        </div>
      </div>

      <iframe
        v-if="showEmbed"
        :src="safeEmbedUrl"
        title="GameDay Ingebouwde Minigame"
        class="embed-frame"
        sandbox="allow-scripts allow-forms allow-popups"
        referrerpolicy="no-referrer"
        loading="lazy"
      />
    </div>

    <div v-else-if="safeExternalUrl" class="external-bar">
      <span>Deze ronde gebruikt ook een externe speelomgeving:</span>
      <a
        :href="safeExternalUrl"
        target="_blank"
        rel="noopener noreferrer"
        class="gd-btn gd-btn-sm gd-btn-lime"
      >
        Open Spel in Nieuw Tabblad ↗
      </a>
    </div>

    <div v-if="submitFeedback" class="gd-alert gd-alert-emerald sub-alert">
      {{ submitFeedback }}
    </div>
    <div v-if="submitError" class="gd-alert gd-alert-danger sub-alert">
      {{ submitError }}
    </div>

    <!-- Modulaire minigame-router -->
    <ReactionMinigame
      v-if="isReactionRoundType(builtInType)"
      :key="round.id"
      :submitting="submitting"
      :initial-ms="parsedExisting?.numericValue ?? null"
      @submit-entry="submitPayload"
    />

    <NumberDuelMinigame
      v-else-if="builtInType === 'NUMBER_DUEL'"
      :key="round.id"
      :submitting="submitting"
      :initial-guess="parsedExisting?.numericValue ?? null"
      @submit-entry="submitPayload"
    />

    <HotTakeVoteMinigame
      v-else-if="builtInType === 'HOT_TAKE_VOTE'"
      :key="round.id"
      :submitting="submitting"
      :initial-stance="existingHotTakeStance"
      :initial-reason="parsedExisting?.cleanText ?? ''"
      @submit-entry="submitPayload"
    />

    <WikipediaRaceMinigame
      v-else-if="builtInType === 'WIKIPEDIA_RACE'"
      :key="round.id"
      :submitting="submitting"
      :initial-steps="parsedExisting?.numericValue ?? null"
      :initial-route="parsedExisting?.cleanText ?? ''"
      @submit-entry="submitPayload"
    />

    <!-- Standaard tekstmodule (Death by AI, Trivia, Custom) -->
    <form v-else class="sub-form" @submit.prevent="handleTextSubmit">
      <div class="gd-field">
        <label class="gd-label" for="player-submission">Jouw inzending</label>
        <textarea
          id="player-submission"
          v-model="draft"
          class="gd-textarea"
          rows="4"
          :placeholder="moduleConfig.placeholder"
          required
        />
      </div>

      <div class="sub-form-actions">
        <button
          type="submit"
          class="gd-btn gd-btn-primary"
          :disabled="submitting || !draft.trim()"
        >
          {{
            submitting
              ? 'Versturen...'
              : submission
                ? moduleConfig.updateButtonLabel
                : moduleConfig.submitButtonLabel
          }}
        </button>
      </div>
    </form>

    <!-- Huidige ingestuurde status + Host oordeel -->
    <div v-if="submission" class="submitted-box">
      <div class="submitted-top">
        <div class="submitted-title-group">
          <span class="gd-label">Jouw ingestuurde resultaat</span>
          <span v-if="parsedExisting?.badgeLabel" class="gd-badge gd-badge-emerald mono">
            {{ parsedExisting.badgeLabel }}
          </span>
        </div>
        <span class="mono submitted-time">
          Ingestuurd {{ formatRelativeTime(submission.updatedAt || submission.createdAt) }}
        </span>
      </div>

      <p class="submitted-content">{{ parsedExisting?.cleanText || submission.content }}</p>

      <div
        v-if="
          (submission.pointsAwarded !== null && submission.pointsAwarded !== undefined) ||
          submission.hostNote
        "
        class="host-verdict"
      >
        <div class="verdict-head">
          <strong>Host Beoordeling</strong>
          <span
            v-if="submission.pointsAwarded !== null && submission.pointsAwarded !== undefined"
            class="gd-badge gd-badge-lime mono"
          >
            +{{ submission.pointsAwarded }} punten
          </span>
        </div>
        <p v-if="submission.hostNote" class="verdict-note">
          "{{ submission.hostNote }}"
        </p>
      </div>
    </div>
  </section>
</template>

<style scoped>
.submission-head {
  margin-bottom: 1rem;
}

.head-badges {
  display: flex;
  flex-wrap: wrap;
  gap: 0.45rem;
}

.sub-heading {
  margin-top: 0.5rem;
  font-size: 1.3rem;
}

.sub-hint {
  margin-top: 0.25rem;
  font-size: 0.88rem;
  color: var(--text-secondary);
}

.embed-wrap {
  margin-bottom: 1rem;
  border: 1px solid var(--border-mint);
  border-radius: var(--radius-md);
  background: #f5fcf8;
  padding: 0.75rem;
  display: flex;
  flex-direction: column;
  gap: 0.65rem;
}

.embed-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  flex-wrap: wrap;
}

.embed-btns {
  display: flex;
  gap: 0.45rem;
}

.embed-frame {
  width: 100%;
  height: 420px;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  background: #ffffff;
}

.external-bar {
  margin-bottom: 1rem;
  padding: 0.7rem 0.9rem;
  border-radius: var(--radius-md);
  background: #f5fcf8;
  border: 1px solid var(--border-subtle);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  flex-wrap: wrap;
  font-size: 0.88rem;
  color: var(--text-secondary);
}

.sub-alert {
  margin-bottom: 0.85rem;
}

.sub-form {
  display: flex;
  flex-direction: column;
  gap: 0.85rem;
}

.sub-form-actions {
  display: flex;
  justify-content: flex-end;
}

.submitted-box {
  margin-top: 1.15rem;
  padding: 1rem;
  border-radius: var(--radius-md);
  background: #f6fcf9;
  border: 1px solid var(--border-subtle);
  display: flex;
  flex-direction: column;
  gap: 0.65rem;
}

.submitted-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  flex-wrap: wrap;
}

.submitted-title-group {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  flex-wrap: wrap;
}

.submitted-time {
  font-size: 0.75rem;
  color: var(--text-secondary);
}

.submitted-content {
  white-space: pre-wrap;
  color: var(--text-primary);
}

.host-verdict {
  margin-top: 0.35rem;
  padding: 0.8rem 0.95rem;
  border-radius: var(--radius-sm);
  background: #ecfccb;
  border: 1px solid #bef264;
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
}

.verdict-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
}

.verdict-note {
  color: #365314;
  font-style: italic;
}
</style>
