<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { getBuiltInModuleConfig } from '@/config/gameModules'
import { getReadableApiError } from '@/services/apiClient'
import { submitRoundEntry } from '@/services/playerApi'
import type { Round, RoundSubmission } from '@/types/gameday'
import { formatRelativeTime } from '@/utils/formatters'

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

const moduleConfig = computed(() => getBuiltInModuleConfig(props.round.builtInType))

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

async function handleSubmit() {
  if (!draft.value.trim() || submitting.value) return
  submitting.value = true
  submitFeedback.value = null
  submitError.value = null

  try {
    const saved = await submitRoundEntry({
      roundId: props.round.id,
      content: draft.value,
    })
    emit('submitted', saved)
    submitFeedback.value = 'Je inzending is ontvangen! De host kan hem nu beoordelen.'
  } catch (err) {
    submitError.value = getReadableApiError(err, 'Inzending versturen mislukt.')
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <section class="gd-card gd-card-pad gd-card-glow">
    <div class="submission-head">
      <div class="head-badges">
        <span class="gd-badge gd-badge-lime">{{ moduleConfig.badgeLabel }}</span>
        <span class="gd-badge gd-badge-muted">Interactieve Module</span>
      </div>
      <h2 class="sub-heading">{{ moduleConfig.heading }}</h2>
      <p class="sub-hint">{{ moduleConfig.hint }}</p>
    </div>

    <div v-if="submitFeedback" class="gd-alert gd-alert-emerald sub-alert">
      {{ submitFeedback }}
    </div>
    <div v-if="submitError" class="gd-alert gd-alert-danger sub-alert">
      {{ submitError }}
    </div>

    <form class="sub-form" @submit.prevent="handleSubmit">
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

    <div v-if="submission" class="submitted-box">
      <div class="submitted-top">
        <span class="gd-label">Jouw ingestuurde tekst</span>
        <span class="mono submitted-time">
          Ingestuurd {{ formatRelativeTime(submission.updatedAt || submission.createdAt) }}
        </span>
      </div>

      <p class="submitted-content">{{ submission.content }}</p>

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
  margin-bottom: 0.9rem;
}

.head-badges {
  display: flex;
  flex-wrap: wrap;
  gap: 0.45rem;
}

.sub-heading {
  margin-top: 0.45rem;
  font-size: 1.28rem;
}

.sub-hint {
  margin-top: 0.25rem;
  font-size: 0.86rem;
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
  background: rgba(11, 19, 16, 0.72);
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
  background: rgba(163, 230, 53, 0.08);
  border: 1px solid rgba(163, 230, 53, 0.35);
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
  color: #ecfccb;
  font-style: italic;
}
</style>
