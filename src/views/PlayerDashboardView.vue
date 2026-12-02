<script setup lang="ts">
import { computed, ref } from 'vue'
import ActiveRoundBanner from '@/components/ActiveRoundBanner.vue'
import BackendStatusBanner from '@/components/BackendStatusBanner.vue'
import RoundStandingsCard from '@/components/RoundStandingsCard.vue'
import BuiltInRoundModule from '@/components/rounds/BuiltInRoundModule.vue'
import { useSmartPolling } from '@/composables/useSmartPolling'
import { ApiError, getReadableApiError } from '@/services/apiClient'
import { fetchPlayerDashboard } from '@/services/playerApi'
import { useSession } from '@/services/session'
import type { PlayerDashboardData, RoundSubmission, SecretMissionStatus } from '@/types/gameday'
import { formatMissionStatus, isInteractiveBuiltIn } from '@/utils/formatters'
import { sanitizeSafeUrl } from '@/utils/urlSafety'

const { user } = useSession()

const dashboard = ref<PlayerDashboardData | null>(null)
const loading = ref(true)
const errorMessage = ref<string | null>(null)
const hideMissionText = ref(false)

const playerInfo = computed(() => dashboard.value?.player)
const activeRound = computed(() => dashboard.value?.activeRound ?? null)
const mySubmission = computed(() => dashboard.value?.mySubmission ?? null)
const roundStandings = computed(() => dashboard.value?.roundStandings ?? [])
const powerups = computed(() => dashboard.value?.powerups ?? [])

const showBuiltInModule = computed(
  () =>
    Boolean(activeRound.value) &&
    (isInteractiveBuiltIn(activeRound.value?.builtInType) ||
      Boolean(sanitizeSafeUrl(activeRound.value?.embedUrl))),
)

const participantProgress = computed(() => {
  const r = activeRound.value
  if (!r) return null
  const total = r.totalPlayers ?? dashboard.value?.totalPlayers
  const submitted =
    r.submissionCount ??
    dashboard.value?.submissionCount ??
    (roundStandings.value.length > 0 ? roundStandings.value.length : null)
  if (total && total > 0 && submitted !== null && submitted !== undefined) {
    return { submitted: Number(submitted), total: Number(total) }
  }
  return null
})

function missionBadgeClass(status: SecretMissionStatus | undefined): string {
  if (status === 'COMPLETED') return 'gd-badge-lime'
  if (status === 'FAILED') return 'gd-badge-danger'
  return 'gd-badge-emerald'
}

async function loadDashboard(): Promise<boolean> {
  try {
    const data = await fetchPlayerDashboard()
    dashboard.value = data
    errorMessage.value = null
    return true
  } catch (err) {
    if (err instanceof ApiError && err.isSessionExpired) return true
    errorMessage.value = getReadableApiError(err, 'Kon dashboard niet ophalen.')
    return false
  } finally {
    loading.value = false
  }
}

const { isRunning: refreshing, triggerNow } = useSmartPolling(loadDashboard, {
  intervalMs: 5000,
  maxBackoffMs: 24_000,
  immediate: true,
})

function handleSubmissionSaved(saved: RoundSubmission) {
  if (dashboard.value) {
    dashboard.value = {
      ...dashboard.value,
      mySubmission: saved,
    }
  }
}
</script>

<template>
  <main class="container player-page">
    <BackendStatusBanner
      :retrying="refreshing"
      :error-message="errorMessage"
      @retry="triggerNow"
    />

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
            {{ playerInfo?.rank ? `${playerInfo.rank}e` : '—' }}
          </span>
        </div>

        <div class="stat-tile">
          <span class="stat-label">Totale Punten</span>
          <span class="stat-value mono points-accent">
            {{ playerInfo?.points ?? user?.points ?? 0 }} ptn
          </span>
        </div>

        <button
          type="button"
          class="gd-btn gd-btn-sm refresh-btn"
          :disabled="refreshing"
          @click="triggerNow"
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
      <!-- Actieve Powerups / Sabotages -->
      <section v-if="powerups.length > 0" class="gd-card gd-card-pad powerups-card">
        <span class="gd-label">Actieve Powerups & Sabotages</span>
        <div class="powerup-pills">
          <span
            v-for="pw in powerups"
            :key="pw.id"
            class="gd-badge"
            :class="pw.isSabotage ? 'gd-badge-amber' : 'gd-badge-lime'"
            :title="pw.description"
          >
            {{ pw.isSabotage ? 'SABOTAGE:' : 'BOOST:' }} {{ pw.name }}
          </span>
        </div>
      </section>

      <!-- Geheime Weekend-Opdracht -->
      <section class="gd-card gd-card-pad secret-mission-card">
        <div class="mission-top">
          <div class="mission-title-group">
            <span class="classified-stamp mono">CLASSIFIED // ALLEEN VOOR JOU</span>
            <h2>Geheime Opdracht</h2>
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
            De host heeft je nog geen geheime opdracht toegewezen.
          </p>
        </div>

        <p class="mission-footnote">
          Houd deze opdracht geheim voor je vrienden! De host kan hem afvinken als COMPLETED of FAILED.
        </p>
      </section>

      <!-- Actieve Ronde -->
      <ActiveRoundBanner
        :round="activeRound"
        :participant-progress="participantProgress"
        :show-dashboard-link="false"
        :show-spectator-link="true"
        :loading="loading"
      />

      <!-- Modulaire Ingebouwde Ronde / Minigame Interactie -->
      <BuiltInRoundModule
        v-if="activeRound && showBuiltInModule"
        :round="activeRound"
        :submission="mySubmission"
        @submitted="handleSubmissionSaved"
      />

      <!-- Ronde-tussenstand voor het huidige spel -->
      <RoundStandingsCard
        v-if="activeRound || roundStandings.length > 0"
        :round="activeRound"
        :standings="roundStandings"
        :loading="loading"
      />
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
  min-width: 132px;
  padding: 0.72rem 1rem;
  border-radius: var(--radius-md);
  background: #f4fcf7;
  border: 1px solid var(--border-mint);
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
  font-size: 1.4rem;
  font-weight: 800;
}

.rank-accent {
  color: var(--text-primary);
}

.points-accent {
  color: var(--accent-primary);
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

.powerups-card {
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
}

.powerup-pills {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}

.secret-mission-card {
  position: relative;
  background:
    repeating-linear-gradient(
      -45deg,
      rgba(16, 185, 129, 0.04),
      rgba(16, 185, 129, 0.04) 12px,
      transparent 12px,
      transparent 24px
    ),
    #ffffff;
  border-color: var(--border-mint);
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
  background: #f5fcf8;
  border: 1px dashed var(--accent-emerald);
}

.mission-body.is-redacted {
  background: #fffbeb;
  border-color: var(--accent-amber);
}

.mission-text {
  font-size: 1.06rem;
  line-height: 1.55;
  color: var(--text-primary);
  font-weight: 500;
}

.redacted-text {
  font-size: 0.84rem;
  color: #b45309;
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
</style>
