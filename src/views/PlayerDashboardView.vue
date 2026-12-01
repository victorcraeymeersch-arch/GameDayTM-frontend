<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import ActiveRoundBanner from '@/components/ActiveRoundBanner.vue'
import { ApiError } from '@/services/apiClient'
import { fetchPlayerDashboard, submitRoundEntry } from '@/services/playerApi'
import { useSession } from '@/services/session'
import type { PlayerDashboardData, SecretMissionStatus } from '@/types/gameday'
import {
  formatBuiltInType,
  formatMissionStatus,
  formatMonopolyCash,
  formatRelativeTime,
  isInteractiveBuiltIn,
} from '@/utils/formatters'

const { user } = useSession()

const dashboard = ref<PlayerDashboardData | null>(null)
const loading = ref(true)
const refreshing = ref(false)
const errorMessage = ref<string | null>(null)
const isBackendWaking = ref(false)

const hideMissionText = ref(false)
const submissionDraft = ref('')
const submittingEntry = ref(false)
const submitFeedback = ref<string | null>(null)
const submitError = ref<string | null>(null)

let refreshTimerId: number | null = null

const playerInfo = computed(() => dashboard.value?.player)
const activeRound = computed(() => dashboard.value?.activeRound ?? null)
const mySubmission = computed(() => dashboard.value?.mySubmission ?? null)
const hasBuiltInGame = computed(() => isInteractiveBuiltIn(activeRound.value?.builtInType))

watch(
  mySubmission,
  (sub) => {
    if (sub && !submissionDraft.value) {
      submissionDraft.value = sub.content
    }
  },
  { immediate: true },
)

const submissionLabels = computed(() => {
  const type = activeRound.value?.builtInType
  if (type === 'DEATH_BY_AI') {
    return {
      heading: 'Death by AI — Jouw Overlevingsplan',
      placeholder: 'Beschrijf zo creatief (of tactisch) mogelijk hoe je dit scenario overleeft...',
      button: mySubmission.value ? 'Overlevingsplan Bijwerken' : 'Stuur Overlevingsplan In',
    }
  }
  if (type === 'WIKIPEDIA_RACE') {
    return {
      heading: 'Wikipedia Race — Jouw Route / Bewijs',
      placeholder: 'Noteer je geklikte artikelen, aantal stappen of eindtijd...',
      button: mySubmission.value ? 'Route Bijwerken' : 'Stuur Route In',
    }
  }
  if (type === 'HOT_TAKE_VOTE') {
    return {
      heading: 'Hot Take Vote — Jouw Antwoord',
      placeholder: 'Drop hier je hot take of verdediging...',
      button: mySubmission.value ? 'Antwoord Bijwerken' : 'Stuur Antwoord In',
    }
  }
  return {
    heading: `${formatBuiltInType(type)} — Inzending`,
    placeholder: 'Typ hier je inzending voor de host...',
    button: mySubmission.value ? 'Inzending Bijwerken' : 'Verstuur Inzending',
  }
})

function missionBadgeClass(status: SecretMissionStatus | undefined): string {
  if (status === 'COMPLETED') return 'gd-badge-lime'
  if (status === 'FAILED') return 'gd-badge-danger'
  return 'gd-badge-emerald'
}

async function loadDashboard(silent = false) {
  if (!silent) refreshing.value = true
  try {
    const data = await fetchPlayerDashboard()
    dashboard.value = data
    errorMessage.value = null
    isBackendWaking.value = false
  } catch (err) {
    if (err instanceof ApiError && err.isSessionExpired) return
    if (err instanceof ApiError && (err.isColdStart || err.isNetworkError || err.status >= 500)) {
      isBackendWaking.value = true
    } else {
      errorMessage.value = err instanceof Error ? err.message : 'Kon dashboard niet ophalen.'
    }
  } finally {
    loading.value = false
    refreshing.value = false
  }
}

async function handleSubmitEntry() {
  if (!activeRound.value || !submissionDraft.value.trim() || submittingEntry.value) return
  submittingEntry.value = true
  submitFeedback.value = null
  submitError.value = null

  try {
    const saved = await submitRoundEntry({
      roundId: activeRound.value.id,
      content: submissionDraft.value,
    })
    if (dashboard.value) {
      dashboard.value = {
        ...dashboard.value,
        mySubmission: saved,
      }
    }
    submitFeedback.value = 'Je inzending is ontvangen! De host kan hem nu beoordelen.'
  } catch (err) {
    submitError.value = err instanceof Error ? err.message : 'Inzending versturen mislukt.'
  } finally {
    submittingEntry.value = false
  }
}

onMounted(() => {
  void loadDashboard(false)
  refreshTimerId = window.setInterval(() => {
    void loadDashboard(true)
  }, 6000)
})

onUnmounted(() => {
  if (refreshTimerId !== null) {
    window.clearInterval(refreshTimerId)
  }
})
</script>

<template>
  <main class="container player-page">
    <div v-if="isBackendWaking" class="gd-alert gd-alert-amber">
      <div class="alert-row">
        <span class="gd-spinner" aria-hidden="true" />
        <span>Backend wordt wakker gemaakt op Render...</span>
      </div>
      <button type="button" class="gd-btn gd-btn-sm gd-btn-amber" @click="loadDashboard(false)">
        Opnieuw proberen
      </button>
    </div>

    <div v-if="errorMessage" class="gd-alert gd-alert-danger">
      <span>{{ errorMessage }}</span>
      <button type="button" class="gd-btn gd-btn-sm" @click="loadDashboard(false)">
        Ververs
      </button>
    </div>

    <!-- Speler Hero Stats -->
    <section class="gd-card gd-card-pad player-hero">
      <div class="hero-identity">
        <span class="gd-badge gd-badge-emerald">Persoonlijk Spelersdashboard</span>
        <h1>{{ playerInfo?.displayName || user?.displayName || user?.username }}</h1>
        <p class="hero-handle">@{{ playerInfo?.username || user?.username }}</p>
      </div>

      <div class="stats-strip">
        <div class="stat-tile">
          <span class="stat-label">Huidige Rank</span>
          <span class="stat-value mono rank-accent">
            {{ playerInfo?.rank ? `#${playerInfo.rank}` : '—' }}
          </span>
        </div>

        <div class="stat-tile">
          <span class="stat-label">Totale Punten</span>
          <span class="stat-value mono points-accent">
            {{ playerInfo?.points ?? user?.points ?? 0 }}
          </span>
        </div>

        <div class="stat-tile">
          <span class="stat-label">Monopoly Cash</span>
          <span class="stat-value mono cash-accent">
            {{ formatMonopolyCash(playerInfo?.monopolyCash ?? user?.monopolyCash ?? 0) }}
          </span>
        </div>

        <button
          type="button"
          class="gd-btn gd-btn-sm refresh-btn"
          :disabled="refreshing"
          @click="loadDashboard(false)"
        >
          {{ refreshing ? 'Verversen...' : 'Ververs' }}
        </button>
      </div>
    </section>

    <div v-if="loading && !dashboard" class="gd-card gd-card-pad loading-card">
      <span class="gd-spinner" />
      <span>Jouw GameDay™-profiel laden...</span>
    </div>

    <template v-else>
      <!-- Geheime Weekend-Opdracht -->
      <section class="gd-card gd-card-pad secret-mission-card">
        <div class="mission-top">
          <div class="mission-title-group">
            <span class="classified-stamp mono">CLASSIFIED // EYES ONLY</span>
            <h2>Geheime Weekend-Opdracht</h2>
          </div>

          <div class="mission-actions">
            <span class="gd-badge" :class="missionBadgeClass(playerInfo?.secretMissionStatus)">
              {{ formatMissionStatus(playerInfo?.secretMissionStatus) }}
            </span>
            <button
              type="button"
              class="gd-btn gd-btn-sm"
              @click="hideMissionText = !hideMissionText"
            >
              {{ hideMissionText ? 'Toon Opdracht' : 'Verberg voor Gluurders' }}
            </button>
          </div>
        </div>

        <div class="mission-body" :class="{ 'is-redacted': hideMissionText }">
          <p v-if="hideMissionText" class="redacted-text mono">
            [ GEHEIME OPDRACHT VERBORGEN — KLIK OP "TOON OPDRACHT" OM TE LEZEN ]
          </p>
          <p v-else-if="playerInfo?.secretMission" class="mission-text">
            {{ playerInfo.secretMission }}
          </p>
          <p v-else class="mission-empty">
            De host heeft je nog geen geheime weekend-opdracht toegewezen.
          </p>
        </div>

        <p class="mission-footnote">
          Houd deze opdracht geheim voor de andere spelers! De host keurt je missie op COMPLETED of FAILED.
        </p>
      </section>

      <!-- Actieve Ronde -->
      <ActiveRoundBanner :round="activeRound" :show-dashboard-link="false" />

      <!-- Ingebouwde Ronde Interactie -->
      <section v-if="activeRound && hasBuiltInGame" class="gd-card gd-card-pad gd-card-glow">
        <div class="submission-head">
          <div>
            <span class="gd-badge gd-badge-lime">{{ formatBuiltInType(activeRound.builtInType) }}</span>
            <h2 class="sub-heading">{{ submissionLabels.heading }}</h2>
          </div>
        </div>

        <div v-if="submitFeedback" class="gd-alert gd-alert-emerald sub-alert">
          {{ submitFeedback }}
        </div>
        <div v-if="submitError" class="gd-alert gd-alert-danger sub-alert">
          {{ submitError }}
        </div>

        <form class="sub-form" @submit.prevent="handleSubmitEntry">
          <div class="gd-field">
            <label class="gd-label" for="player-submission">Jouw inzending</label>
            <textarea
              id="player-submission"
              v-model="submissionDraft"
              class="gd-textarea"
              rows="4"
              :placeholder="submissionLabels.placeholder"
              required
            />
          </div>

          <div class="sub-form-actions">
            <button
              type="submit"
              class="gd-btn gd-btn-primary"
              :disabled="submittingEntry || !submissionDraft.trim()"
            >
              {{ submittingEntry ? 'Versturen...' : submissionLabels.button }}
            </button>
          </div>
        </form>

        <!-- Reeds ingestuurde inzending & beoordeling -->
        <div v-if="mySubmission" class="submitted-box">
          <div class="submitted-top">
            <span class="gd-label">Jouw ingestuurde tekst</span>
            <span class="mono submitted-time">
              Ingestuurd {{ formatRelativeTime(mySubmission.updatedAt || mySubmission.createdAt) }}
            </span>
          </div>

          <p class="submitted-content">{{ mySubmission.content }}</p>

          <div
            v-if="
              (mySubmission.pointsAwarded !== null && mySubmission.pointsAwarded !== undefined) ||
              mySubmission.hostNote
            "
            class="host-verdict"
          >
            <div class="verdict-head">
              <strong>Host Beoordeling</strong>
              <span
                v-if="mySubmission.pointsAwarded !== null && mySubmission.pointsAwarded !== undefined"
                class="gd-badge gd-badge-lime mono"
              >
                +{{ mySubmission.pointsAwarded }} punten
              </span>
            </div>
            <p v-if="mySubmission.hostNote" class="verdict-note">
              "{{ mySubmission.hostNote }}"
            </p>
          </div>
        </div>
      </section>
    </template>
  </main>
</template>

<style scoped>
.player-page {
  padding-top: 1.25rem;
  padding-bottom: 3rem;
  display: flex;
  flex-direction: column;
  gap: 1.25rem;
}

.alert-row {
  display: flex;
  align-items: center;
  gap: 0.65rem;
}

.player-hero {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1.25rem;
  flex-wrap: wrap;
}

.hero-identity {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.35rem;
}

.hero-identity h1 {
  font-size: clamp(1.5rem, 3vw, 2rem);
}

.hero-handle {
  color: var(--text-secondary);
  font-size: 0.9rem;
}

.stats-strip {
  display: flex;
  align-items: stretch;
  gap: 0.75rem;
  flex-wrap: wrap;
}

.stat-tile {
  min-width: 120px;
  padding: 0.72rem 0.95rem;
  border-radius: var(--radius-md);
  background: rgba(11, 19, 16, 0.68);
  border: 1px solid var(--border-subtle);
  display: flex;
  flex-direction: column;
  gap: 0.2rem;
}

.stat-label {
  font-size: 0.72rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: var(--text-secondary);
}

.stat-value {
  font-size: 1.35rem;
  font-weight: 700;
}

.rank-accent {
  color: var(--text-primary);
}

.points-accent {
  color: var(--accent-lime);
}

.cash-accent {
  color: #fbbf24;
}

.refresh-btn {
  align-self: center;
}

.loading-card {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.75rem;
  padding: 2.5rem;
  color: var(--text-secondary);
}

/* Secret Mission Card */
.secret-mission-card {
  position: relative;
  background:
    repeating-linear-gradient(
      -45deg,
      rgba(16, 185, 129, 0.03),
      rgba(16, 185, 129, 0.03) 12px,
      transparent 12px,
      transparent 24px
    ),
    var(--bg-card);
  border-color: rgba(16, 185, 129, 0.4);
  display: flex;
  flex-direction: column;
  gap: 0.9rem;
}

.mission-top {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.85rem;
  flex-wrap: wrap;
}

.mission-title-group {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
}

.classified-stamp {
  font-size: 0.7rem;
  font-weight: 700;
  letter-spacing: 0.14em;
  color: var(--accent-amber);
}

.mission-actions {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  flex-wrap: wrap;
}

.mission-body {
  padding: 1rem 1.1rem;
  border-radius: var(--radius-md);
  background: rgba(11, 19, 16, 0.82);
  border: 1px dashed rgba(16, 185, 129, 0.45);
}

.mission-body.is-redacted {
  border-color: rgba(245, 158, 11, 0.45);
}

.mission-text {
  font-size: 1.06rem;
  line-height: 1.55;
  color: var(--text-primary);
  font-weight: 500;
}

.redacted-text {
  font-size: 0.84rem;
  color: #fbbf24;
  letter-spacing: 0.04em;
}

.mission-empty {
  color: var(--text-secondary);
  font-style: italic;
}

.mission-footnote {
  font-size: 0.8rem;
  color: var(--text-secondary);
}

/* Submission Section */
.submission-head {
  margin-bottom: 0.9rem;
}

.sub-heading {
  margin-top: 0.45rem;
  font-size: 1.28rem;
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
