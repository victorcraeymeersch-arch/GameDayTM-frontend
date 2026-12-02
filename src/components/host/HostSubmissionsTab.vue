<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { useSmartPolling } from '@/composables/useSmartPolling'
import { SUBMISSION_SCORE_PRESETS } from '@/config/gameModules'
import { getReadableApiError } from '@/services/apiClient'
import { fetchRoundSubmissions, gradeSubmission } from '@/services/hostApi'
import type { Round, RoundSubmission } from '@/types/gameday'
import { formatBuiltInType, formatRelativeTime } from '@/utils/formatters'
import { computeAutoScoreSuggestions, parseSubmissionMetrics } from '@/utils/minigameScoring'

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
const savingAll = ref(false)
const liveWatchEnabled = ref(true)
const duelTarget = ref<number | null>(50)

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

async function loadSubmissions(silent = false): Promise<boolean> {
  if (!selectedRoundId.value) {
    submissions.value = []
    return true
  }
  if (!silent) loading.value = true
  try {
    const list = await fetchRoundSubmissions(selectedRoundId.value)
    submissions.value = list
    for (const sub of list) {
      if (!drafts[sub.id] || !silent) {
        drafts[sub.id] = {
          pointsAwarded: sub.pointsAwarded ?? 0,
          hostNote: sub.hostNote ?? '',
        }
      }
    }
    return true
  } catch (err) {
    if (!silent) {
      emit('error', getReadableApiError(err, 'Kon inzendingen niet laden.'))
    }
    return false
  } finally {
    loading.value = false
  }
}

useSmartPolling(
  async () => {
    if (!liveWatchEnabled.value || !selectedRoundId.value) return true
    return loadSubmissions(true)
  },
  {
    intervalMs: 4000,
    maxBackoffMs: 20_000,
    immediate: false,
  },
)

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
  void loadSubmissions(false)
})

function applyAutoSuggestions() {
  if (submissions.value.length === 0) return
  const suggestions = computeAutoScoreSuggestions(
    submissions.value,
    selectedRound.value?.builtInType,
    duelTarget.value,
  )

  for (const sub of submissions.value) {
    const suggestion = suggestions[sub.id]
    if (suggestion) {
      drafts[sub.id] = {
        pointsAwarded: suggestion.suggestedPoints,
        hostNote: suggestion.suggestedNote,
      }
    }
  }
}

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

async function handleSaveAllGrades() {
  if (submissions.value.length === 0 || savingAll.value) return
  savingAll.value = true
  try {
    await Promise.all(
      submissions.value.map(async (sub) => {
        const draft = getDraft(sub)
        await gradeSubmission({
          submissionId: sub.id,
          pointsAwarded: Number(draft.pointsAwarded) || 0,
          hostNote: draft.hostNote,
        })
      }),
    )
    await loadSubmissions(false)
    emit('updated', `Alle ${submissions.value.length} beoordelingen opgeslagen & gepubliceerd!`)
  } catch (err) {
    emit('error', getReadableApiError(err, 'Bulk opslaan mislukt.'))
  } finally {
    savingAll.value = false
  }
}

const SCORE_PRESETS = SUBMISSION_SCORE_PRESETS
</script>

<template>
  <div class="submissions-layout">
    <section class="gd-card gd-card-pad">
      <div class="toolbar">
        <div class="gd-field round-select-field">
          <label class="gd-label" for="submissions-round">Kies Ronde (Live Meekijken)</label>
          <select id="submissions-round" v-model="selectedRoundId" class="gd-select">
            <option v-if="sortedRounds.length === 0" value="">Geen rondes beschikbaar</option>
            <option v-for="round in sortedRounds" :key="round.id" :value="round.id">
              [{{ round.status }}] {{ round.title }} ({{ formatBuiltInType(round.builtInType) }})
            </option>
          </select>
        </div>

        <div class="toolbar-actions">
          <label class="live-watch-toggle">
            <input v-model="liveWatchEnabled" type="checkbox" />
            <span class="gd-badge" :class="liveWatchEnabled ? 'gd-badge-emerald' : 'gd-badge-muted'">
              <span v-if="liveWatchEnabled" class="live-dot" aria-hidden="true" />
              {{ liveWatchEnabled ? 'Live Meekijken (4s)' : 'Live Meekijken Uit' }}
            </span>
          </label>

          <button
            type="button"
            class="gd-btn gd-btn-sm"
            :disabled="!selectedRoundId || loading"
            @click="loadSubmissions(false)"
          >
            {{ loading ? 'Laden...' : 'Ververs Nu' }}
          </button>
        </div>
      </div>

      <div v-if="selectedRound?.scenarioPrompt" class="scenario-mini">
        <span class="gd-label">Scenario / Opdracht:</span>
        <p>{{ selectedRound.scenarioPrompt }}</p>
      </div>

      <!-- Auto-Score Voorstel Bar -->
      <div v-if="submissions.length > 0" class="autoscore-bar">
        <div class="autoscore-left">
          <strong>Automatisch Puntenvoorstel</strong>
          <span class="autoscore-sub">
            Bereken ranking (25 / 15 / 10 / 5) op basis van snelheid, stappen of doelgetal en pas eventueel aan.
          </span>
        </div>

        <div class="autoscore-right">
          <div
            v-if="selectedRound?.builtInType === 'NUMBER_DUEL'"
            class="duel-target-wrap"
          >
            <label class="gd-label" for="duel-target">Doelgetal:</label>
            <input
              id="duel-target"
              v-model.number="duelTarget"
              type="number"
              min="1"
              max="100"
              class="gd-input mono duel-target-input"
            />
          </div>

          <button type="button" class="gd-btn gd-btn-sm gd-btn-lime" @click="applyAutoSuggestions">
            Bereken Auto-Voorstel
          </button>

          <button
            type="button"
            class="gd-btn gd-btn-sm gd-btn-primary"
            :disabled="savingAll"
            @click="handleSaveAllGrades"
          >
            {{ savingAll ? 'Opslaan...' : `Keur Alle ${submissions.length} Goed & Sla Op` }}
          </button>
        </div>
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
          <div class="sub-head-badges">
            <span
              v-if="parseSubmissionMetrics(sub.content, selectedRound?.builtInType, sub.scoreMetric).badgeLabel"
              class="gd-badge gd-badge-emerald mono"
            >
              {{ parseSubmissionMetrics(sub.content, selectedRound?.builtInType, sub.scoreMetric).badgeLabel }}
            </span>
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
        </div>

        <div class="sub-content-box">
          {{ parseSubmissionMetrics(sub.content, selectedRound?.builtInType, sub.scoreMetric).cleanText }}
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
                placeholder='Bijv. "Snelste reactietijd!"'
              />
            </div>
          </div>

          <button
            type="button"
            class="gd-btn gd-btn-primary"
            :disabled="savingId === sub.id || savingAll"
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

.toolbar-actions {
  display: flex;
  align-items: center;
  gap: 0.65rem;
  flex-wrap: wrap;
}

.live-watch-toggle {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  cursor: pointer;
}

.scenario-mini {
  margin-top: 0.9rem;
  padding: 0.75rem 0.9rem;
  border-radius: var(--radius-sm);
  background: #f5fcf8;
  border: 1px solid var(--border-subtle);
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  font-size: 0.9rem;
}

.autoscore-bar {
  margin-top: 0.9rem;
  padding: 0.85rem 1rem;
  border-radius: var(--radius-md);
  background: #f7fee7;
  border: 1px solid #bef264;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.85rem;
  flex-wrap: wrap;
}

.autoscore-left {
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
}

.autoscore-sub {
  font-size: 0.82rem;
  color: var(--text-secondary);
}

.autoscore-right {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  flex-wrap: wrap;
}

.duel-target-wrap {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
}

.duel-target-input {
  width: 76px;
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
  border-color: var(--accent-primary);
}

.sub-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.75rem;
}

.sub-head-badges {
  display: flex;
  gap: 0.35rem;
  flex-wrap: wrap;
  justify-content: flex-end;
}

.sub-time {
  font-size: 0.76rem;
  color: var(--text-secondary);
}

.sub-content-box {
  padding: 0.85rem;
  border-radius: var(--radius-sm);
  background: #f5fcf8;
  border: 1px solid var(--border-subtle);
  white-space: pre-wrap;
  font-size: 0.93rem;
  line-height: 1.48;
  min-height: 74px;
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
