<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import ActiveRoundBanner from '@/components/ActiveRoundBanner.vue'
import ActivityFeed from '@/components/ActivityFeed.vue'
import BackendStatusBanner from '@/components/BackendStatusBanner.vue'
import LeaderboardTable from '@/components/LeaderboardTable.vue'
import RoundStandingsCard from '@/components/RoundStandingsCard.vue'
import { useSmartPolling } from '@/composables/useSmartPolling'
import { getReadableApiError } from '@/services/apiClient'
import { fetchPublicGameDetail } from '@/services/publicApi'
import type {
  ActivityItem,
  LeaderboardPlayer,
  Round,
  RoundStandingEntry,
  RoundSubmission,
} from '@/types/gameday'
import { formatClockTime, formatRelativeTime } from '@/utils/formatters'
import { parseSubmissionMetrics } from '@/utils/minigameScoring'

const route = useRoute()
const router = useRouter()

const round = ref<Round | null>(null)
const rounds = ref<Round[]>([])
const standings = ref<RoundStandingEntry[]>([])
const leaderboard = ref<LeaderboardPlayer[]>([])
const publicSubmissions = ref<RoundSubmission[]>([])
const activityFeed = ref<ActivityItem[]>([])

const loadingInitial = ref(true)
const errorMessage = ref<string | null>(null)
const lastUpdatedAt = ref<string | null>(null)

const requestedRoundId = computed(() => {
  const param = route.params.roundId
  return typeof param === 'string' && param.trim() ? param : undefined
})

const participantProgress = computed(() => {
  const r = round.value
  if (!r) return null
  const total =
    r.totalPlayers ??
    leaderboard.value.filter((p) => p.role !== 'HOST').length
  if (!total) return null
  const submitted =
    r.submissionCount ??
    (publicSubmissions.value.length > 0 ? publicSubmissions.value.length : standings.value.length)
  if (submitted <= 0 && (!r.builtInType || r.builtInType === 'NONE')) {
    return null
  }
  return { submitted, total }
})

async function loadGameDetail(): Promise<boolean> {
  try {
    const detail = await fetchPublicGameDetail(requestedRoundId.value)
    round.value = detail.round
    rounds.value = detail.rounds
    standings.value = detail.standings
    leaderboard.value = detail.leaderboard
    publicSubmissions.value = detail.publicSubmissions
    activityFeed.value = detail.activityFeed
    lastUpdatedAt.value = new Date().toISOString()
    errorMessage.value = null
    return true
  } catch (err) {
    errorMessage.value = getReadableApiError(err, 'Kon game kijk-view niet laden.')
    return false
  } finally {
    loadingInitial.value = false
  }
}

const { isRunning, triggerNow } = useSmartPolling(loadGameDetail, {
  intervalMs: 3500,
  maxBackoffMs: 24_000,
  immediate: true,
})

watch(requestedRoundId, () => {
  loadingInitial.value = true
  triggerNow()
})

function handleSelectRound(event: Event) {
  const value = (event.target as HTMLSelectElement).value
  if (!value) {
    void router.push('/public/game')
  } else {
    void router.push(`/game/${encodeURIComponent(value)}`)
  }
}
</script>

<template>
  <main class="container spectator-page">
    <BackendStatusBanner
      :retrying="isRunning"
      :error-message="errorMessage"
      @retry="triggerNow"
    />

    <!-- Spectator Toolbar -->
    <section class="gd-card gd-card-pad spectator-toolbar">
      <div class="toolbar-left">
        <span class="gd-badge gd-badge-emerald">
          <span class="live-dot" aria-hidden="true" />
          Publieke Kijk-View (Alleen Lezen)
        </span>
        <span v-if="lastUpdatedAt" class="sync-label mono">
          Live gesynchroniseerd {{ formatClockTime(lastUpdatedAt) }}
        </span>
      </div>

      <div class="toolbar-right">
        <select
          v-if="rounds.length > 0"
          class="gd-select round-picker"
          :value="round?.id ?? requestedRoundId ?? ''"
          aria-label="Kies een ronde om te bekijken"
          @change="handleSelectRound"
        >
          <option value="">Actieve ronde volgen</option>
          <option v-for="item in rounds" :key="item.id" :value="item.id">
            [{{ item.status }}] {{ item.title }}
          </option>
        </select>

        <RouterLink to="/stream" class="gd-btn gd-btn-sm gd-btn-lime">
          Stream Overlay
        </RouterLink>
        <button
          type="button"
          class="gd-btn gd-btn-sm"
          :disabled="isRunning"
          @click="triggerNow"
        >
          {{ isRunning ? 'Verversen...' : 'Ververs' }}
        </button>
      </div>
    </section>

    <!-- Actieve/Geselecteerde Ronde -->
    <ActiveRoundBanner
      :round="round"
      :participant-progress="participantProgress"
      :show-dashboard-link="false"
      :show-spectator-link="false"
      :loading="loadingInitial"
    />

    <!-- Tussenstand & Live Inzendingen -->
    <div class="spectator-grid">
      <div class="spectator-col">
        <RoundStandingsCard
          :round="round"
          :standings="standings"
          :loading="loadingInitial"
        />

        <!-- Publieke Inzendingen (zonder gevoelige data) -->
        <section v-if="publicSubmissions.length > 0" class="gd-card gd-card-pad">
          <div class="sub-head">
            <h2>Live Inzendingen in Deze Game</h2>
            <span class="gd-badge gd-badge-muted mono">{{ publicSubmissions.length }}</span>
          </div>

          <ul class="public-subs-list">
            <li v-for="sub in publicSubmissions" :key="sub.id" class="public-sub-item">
              <div class="public-sub-top">
                <strong>{{ sub.displayName || sub.username || 'Speler' }}</strong>
                <div class="public-sub-badges">
                  <span
                    v-if="parseSubmissionMetrics(sub.content, round?.builtInType, sub.scoreMetric).badgeLabel"
                    class="gd-badge gd-badge-emerald mono"
                  >
                    {{ parseSubmissionMetrics(sub.content, round?.builtInType, sub.scoreMetric).badgeLabel }}
                  </span>
                  <span
                    v-if="sub.pointsAwarded !== null && sub.pointsAwarded !== undefined"
                    class="gd-badge gd-badge-lime mono"
                  >
                    +{{ sub.pointsAwarded }} ptn
                  </span>
                </div>
              </div>
              <p class="public-sub-text">
                {{ parseSubmissionMetrics(sub.content, round?.builtInType, sub.scoreMetric).cleanText }}
              </p>
              <span class="public-sub-time mono">{{ formatRelativeTime(sub.createdAt) }}</span>
            </li>
          </ul>
        </section>
      </div>

      <div class="spectator-col">
        <ActivityFeed
          :items="activityFeed"
          :loading="loadingInitial"
          :error-message="errorMessage"
        />

        <LeaderboardTable
          :players="leaderboard"
          :loading="loadingInitial"
          title="Algemeen Klassement"
        />
      </div>
    </div>
  </main>
</template>

<style scoped>
.spectator-page {
  padding-top: 1.25rem;
  padding-bottom: 2.5rem;
  display: flex;
  flex-direction: column;
  gap: 1.25rem;
}

.spectator-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.85rem;
  flex-wrap: wrap;
}

.toolbar-left {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  flex-wrap: wrap;
}

.sync-label {
  font-size: 0.78rem;
  color: var(--text-secondary);
}

.toolbar-right {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  flex-wrap: wrap;
}

.round-picker {
  width: auto;
  min-width: 220px;
}

.spectator-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.15fr) minmax(0, 1fr);
  gap: 1.25rem;
  align-items: start;
}

.spectator-col {
  display: flex;
  flex-direction: column;
  gap: 1.25rem;
}

@media (max-width: 960px) {
  .spectator-grid {
    grid-template-columns: 1fr;
  }
}

.sub-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 0.85rem;
}

.sub-head h2 {
  font-size: 1.15rem;
}

.public-subs-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
}

.public-sub-item {
  padding: 0.78rem 0.9rem;
  border-radius: var(--radius-md);
  background: #f6fcf9;
  border: 1px solid var(--border-subtle);
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
}

.public-sub-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  flex-wrap: wrap;
}

.public-sub-badges {
  display: flex;
  gap: 0.35rem;
  flex-wrap: wrap;
}

.public-sub-text {
  font-size: 0.92rem;
  color: var(--text-primary);
  white-space: pre-wrap;
}

.public-sub-time {
  font-size: 0.74rem;
  color: var(--text-secondary);
}
</style>
