<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { SUBMISSION_SCORE_PRESETS } from '@/config/gameModules'
import { getReadableApiError } from '@/services/apiClient'
import { fetchRoundSubmissions, gradeSubmission } from '@/services/hostApi'
import type { Round, RoundSubmission } from '@/types/gameday'
import { formatBuiltInType, formatRelativeTime } from '@/utils/formatters'

const props = defineProps<{
  rounds: Round[]
}>()

const emit = defineEmits<{
  updated: [message: string]
  error: [message: string]
}>()

const selectedRoundId = ref('')
const submissions = ref<RoundSubmission[]>([])
const loading = ref(false)
const savingId = ref<string | null>(null)

interface DraftGrade {
  pointsAwarded: number
  hostNote: string
}

const drafts = reactive<Record<string, DraftGrade>>({})

const sortedRounds = computed(() => {
  return [...props.rounds].sort((a, b) => {
    if (a.status === 'ACTIVE' && b.status !== 'ACTIVE') return -1
    if (b.status === 'ACTIVE' && a.status !== 'ACTIVE') return 1
    return 0
  })
})

const selectedRound = computed(
  () => props.rounds.find((r) => r.id === selectedRoundId.value) ?? null,
)

function getDraft(sub: RoundSubmission): DraftGrade {
  const existing = drafts[sub.id]
  if (existing) return existing
  const created: DraftGrade = {
    pointsAwarded: sub.pointsAwarded ?? 0,
    hostNote: sub.hostNote ?? '',
  }
  drafts[sub.id] = created
  return created
}

async function loadSubmissions() {
  if (!selectedRoundId.value) {
    submissions.value = []
    return
  }
  loading.value = true
  try {
    const list = await fetchRoundSubmissions(selectedRoundId.value)
    submissions.value = list
    for (const sub of list) {
      drafts[sub.id] = {
        pointsAwarded: sub.pointsAwarded ?? 0,
        hostNote: sub.hostNote ?? '',
      }
    }
  } catch (err) {
    emit('error', err instanceof Error ? err.message : 'Kon inzendingen niet laden.')
  } finally {
    loading.value = false
  }
}

watch(
  sortedRounds,
  (list) => {
    if (list.length > 0 && !list.some((r) => r.id === selectedRoundId.value)) {
      selectedRoundId.value = list[0]?.id ?? ''
    }
  },
  { immediate: true },
)

watch(selectedRoundId, () => {
  void loadSubmissions()
})

async function handleSaveGrade(sub: RoundSubmission) {
  const draft = getDraft(sub)
  savingId.value = sub.id
  try {
    const updated = await gradeSubmission({
      submissionId: sub.id,
      pointsAwarded: Number(draft.pointsAwarded) || 0,
      hostNote: draft.hostNote,
    })
    const idx = submissions.value.findIndex((s) => s.id === sub.id)
    if (idx !== -1) {
      submissions.value[idx] = {
        ...sub,
        ...updated,
        pointsAwarded: Number(draft.pointsAwarded) || 0,
        hostNote: draft.hostNote.trim() || null,
      }
    }
    emit(
      'updated',
      `Beoordeling opgeslagen voor ${sub.displayName || sub.username || 'speler'} (${draft.pointsAwarded} ptn).`,
    )
  } catch (err) {
    emit('error', getReadableApiError(err, 'Opslaan beoordeling mislukt.'))
  } finally {
    savingId.value = null
  }
}

const SCORE_PRESETS = SUBMISSION_SCORE_PRESETS
</script>

<template>
  <div class="submissions-layout">
    <section class="gd-card gd-card-pad">
      <div class="toolbar">
        <div class="gd-field round-select-field">
          <label class="gd-label" for="submissions-round">Kies Ronde</label>
          <select id="submissions-round" v-model="selectedRoundId" class="gd-select">
            <option v-if="sortedRounds.length === 0" value="">Geen rondes beschikbaar</option>
            <option v-for="round in sortedRounds" :key="round.id" :value="round.id">
              [{{ round.status }}] {{ round.title }} ({{ formatBuiltInType(round.builtInType) }})
            </option>
          </select>
        </div>

        <button
          type="button"
          class="gd-btn gd-btn-sm"
          :disabled="!selectedRoundId || loading"
          @click="loadSubmissions"
        >
          {{ loading ? 'Laden...' : 'Ververs Inzendingen' }}
        </button>
      </div>

      <div v-if="selectedRound?.scenarioPrompt" class="scenario-mini">
        <span class="gd-label">Scenario Prompt:</span>
        <p>{{ selectedRound.scenarioPrompt }}</p>
      </div>
    </section>

    <section v-if="loading && submissions.length === 0" class="gd-card gd-card-pad empty-box">
      <span class="gd-spinner" />
      <span>Inzendingen ophalen...</span>
    </section>

    <section v-else-if="submissions.length === 0" class="gd-card gd-card-pad empty-box">
      Nog geen inzendingen ontvangen voor deze ronde.
    </section>

    <section v-else class="submissions-grid">
      <article
        v-for="sub in submissions"
        :key="sub.id"
        class="gd-card gd-card-pad sub-card"
        :class="{ 'is-graded': sub.pointsAwarded !== null && sub.pointsAwarded !== undefined }"
      >
        <div class="sub-head">
          <div>
            <h4>{{ sub.displayName || sub.username || 'Speler' }}</h4>
            <span class="sub-time mono">{{ formatRelativeTime(sub.createdAt) }}</span>
          </div>
          <span
            class="gd-badge mono"
            :class="
              sub.pointsAwarded !== null && sub.pointsAwarded !== undefined
                ? 'gd-badge-lime'
                : 'gd-badge-muted'
            "
          >
            {{
              sub.pointsAwarded !== null && sub.pointsAwarded !== undefined
                ? `${sub.pointsAwarded} ptn`
                : 'Nog onbeoordeeld'
            }}
          </span>
        </div>

        <div class="sub-content-box">
          {{ sub.content }}
        </div>

        <div class="grade-controls">
          <div class="preset-scores">
            <span class="gd-label">Snel scoren:</span>
            <button
              v-for="pts in SCORE_PRESETS"
              :key="pts"
              type="button"
              class="gd-btn gd-btn-sm mono"
              :class="getDraft(sub).pointsAwarded === pts ? 'gd-btn-lime' : ''"
              @click="getDraft(sub).pointsAwarded = pts"
            >
              {{ pts }}
            </button>
          </div>

          <div class="grade-inputs">
            <div class="gd-field pts-field">
              <label class="gd-label" :for="`pts-${sub.id}`">Punten</label>
              <input
                :id="`pts-${sub.id}`"
                v-model.number="getDraft(sub).pointsAwarded"
                type="number"
                class="gd-input mono"
              />
            </div>

            <div class="gd-field note-field">
              <label class="gd-label" :for="`note-${sub.id}`">Host Notitie</label>
              <input
                :id="`note-${sub.id}`"
                v-model="getDraft(sub).hostNote"
                type="text"
                class="gd-input"
                placeholder='Bijv. "Overleeft de lavastroom maar struikelt over een kip"'
              />
            </div>
          </div>

          <button
            type="button"
            class="gd-btn gd-btn-primary"
            :disabled="savingId === sub.id"
            @click="handleSaveGrade(sub)"
          >
            {{ savingId === sub.id ? 'Opslaan...' : 'Beoordeling Opslaan' }}
          </button>
        </div>
      </article>
    </section>
  </div>
</template>

<style scoped>
.submissions-layout {
  display: flex;
  flex-direction: column;
  gap: 1.25rem;
}

.toolbar {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 1rem;
  flex-wrap: wrap;
}

.round-select-field {
  flex: 1 1 320px;
}

.scenario-mini {
  margin-top: 0.9rem;
  padding: 0.75rem 0.9rem;
  border-radius: var(--radius-sm);
  background: rgba(11, 19, 16, 0.6);
  border: 1px solid var(--border-subtle);
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  font-size: 0.9rem;
}

.empty-box {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.65rem;
  padding: 2.2rem 1rem;
  color: var(--text-secondary);
}

.submissions-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(330px, 1fr));
  gap: 1rem;
}

.sub-card {
  display: flex;
  flex-direction: column;
  gap: 0.85rem;
}

.sub-card.is-graded {
  border-color: rgba(163, 230, 53, 0.35);
}

.sub-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.75rem;
}

.sub-time {
  font-size: 0.76rem;
  color: var(--text-secondary);
}

.sub-content-box {
  padding: 0.85rem;
  border-radius: var(--radius-sm);
  background: rgba(11, 19, 16, 0.72);
  border: 1px solid var(--border-subtle);
  white-space: pre-wrap;
  font-size: 0.93rem;
  line-height: 1.48;
  min-height: 78px;
}

.grade-controls {
  display: flex;
  flex-direction: column;
  gap: 0.7rem;
  margin-top: auto;
}

.preset-scores {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  flex-wrap: wrap;
}

.grade-inputs {
  display: grid;
  grid-template-columns: 96px minmax(0, 1fr);
  gap: 0.65rem;
}
</style>
