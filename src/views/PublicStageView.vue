<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import ActiveRoundBanner from '@/components/ActiveRoundBanner.vue'
import ActivityFeed from '@/components/ActivityFeed.vue'
import BackendStatusBanner from '@/components/BackendStatusBanner.vue'
import LeaderboardTable from '@/components/LeaderboardTable.vue'
import { getRoundCategoryConfig } from '@/config/gameModules'
import { getReadableApiError } from '@/services/apiClient'
import { fetchPublicOverview } from '@/services/publicApi'
import { useSession } from '@/services/session'
import type { ActivityItem, LeaderboardPlayer, Round } from '@/types/gameday'
import { formatClockTime } from '@/utils/formatters'

const POLL_INTERVAL_MS = 3000

const { user } = useSession()

const activeRound = ref<Round | null>(null)
const rounds = ref<Round[]>([])
const leaderboard = ref<LeaderboardPlayer[]>([])
const activityFeed = ref<ActivityItem[]>([])

const isLoadingInitial = ref(true)
const isRefreshing = ref(false)
const isPollingPaused = ref(false)
const lastErrorDetail = ref<string | null>(null)
const lastUpdatedAt = ref<string | null>(null)

let pollTimerId: number | null = null
let inFlight = false

const upcomingRound = computed(
  () => rounds.value.find((round) => round.status === 'UPCOMING') ?? null,
)

const highlightMonopoly = computed(() =>
  Boolean(getRoundCategoryConfig(activeRound.value?.category).highlightMonopoly),
)

async function loadOverview(manual = false) {
  if (inFlight && !manual) return
  inFlight = true
  isRefreshing.value = true

  try {
    const data = await fetchPublicOverview()
    activeRound.value = data.activeRound
    rounds.value = data.rounds ?? []
    leaderboard.value = data.leaderboard
    activityFeed.value = data.activityFeed
    lastUpdatedAt.value = new Date().toISOString()
    lastErrorDetail.value = null
  } catch (err) {
    lastErrorDetail.value = getReadableApiError(err, 'Kon geen live data ophalen.')
  } finally {
    inFlight = false
    isLoadingInitial.value = false
    isRefreshing.value = false
  }
}

function startPolling() {
  stopPolling()
  pollTimerId = window.setInterval(() => {
    if (!isPollingPaused.value) {
      void loadOverview(false)
    }
  }, POLL_INTERVAL_MS)
}

function stopPolling() {
  if (pollTimerId !== null) {
    window.clearInterval(pollTimerId)
    pollTimerId = null
  }
}

function togglePolling() {
  isPollingPaused.value = !isPollingPaused.value
  if (!isPollingPaused.value) {
    void loadOverview(true)
  }
}

onMounted(() => {
  void loadOverview(true)
  startPolling()
})

onUnmounted(() => {
  stopPolling()
})
</script>

<template>
  <main class="container stage-page">
    <!-- Centrale Backend Cold-Start / Error Banner -->
    <BackendStatusBanner
      :retrying="isRefreshing"
      :error-message="lastErrorDetail"
      @retry="loadOverview(true)"
    />

    <!-- Live Polling Statusbalk (altijd zichtbaar) -->
    <div class="stage-controls">
      <div class="live-status">
        <span
          class="status-indicator"
          :class="isPollingPaused ? 'is-paused' : 'is-live'"
        >
          <span v-if="!isPollingPaused" class="live-dot" aria-hidden="true" />
          {{ isPollingPaused ? 'LIVE POLLING GEPAUZEERD' : 'LIVE UITZENDING • POLLING 3S' }}
        </span>
        <span v-if="lastUpdatedAt" class="last-sync mono">
          Laatste update: {{ formatClockTime(lastUpdatedAt) }}
        </span>
      </div>

      <div class="control-buttons">
        <button
          type="button"
          class="gd-btn gd-btn-sm"
          @click="togglePolling"
        >
          {{ isPollingPaused ? 'Hervat Live' : 'Pauzeer' }}
        </button>
        <button
          type="button"
          class="gd-btn gd-btn-sm"
          :disabled="isRefreshing"
          @click="loadOverview(true)"
        >
          {{ isRefreshing ? 'Verversen...' : 'Ververs Nu' }}
        </button>
      </div>
    </div>

    <!-- Actieve Ronde Banner (altijd zichtbaar, met skeleton tijdens initial load) -->
    <ActiveRoundBanner
      :round="activeRound"
      :upcoming-round="upcomingRound"
      :show-dashboard-link="true"
      :loading="isLoadingInitial"
    />

    <!-- Hoofdgrid: Leaderboard + Activity Feed (altijd zichtbaar) -->
    <div class="stage-grid">
      <LeaderboardTable
        :players="leaderboard"
        :highlight-monopoly="highlightMonopoly"
        :current-user-id="user?.id ?? null"
        :loading="isLoadingInitial"
        :error-message="lastErrorDetail"
      />

      <ActivityFeed
        :items="activityFeed"
        :loading="isLoadingInitial"
        :error-message="lastErrorDetail"
      />
    </div>
  </main>
</template>

<style scoped>
.stage-page {
  padding-top: 1.25rem;
  padding-bottom: 2.5rem;
  display: flex;
  flex-direction: column;
  gap: 1.25rem;
}

.stage-controls {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  flex-wrap: wrap;
}

.live-status {
  display: flex;
  align-items: center;
  gap: 0.85rem;
  flex-wrap: wrap;
}

.status-indicator {
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.34rem 0.75rem;
  border-radius: 999px;
  font-size: 0.74rem;
  font-weight: 700;
  letter-spacing: 0.06em;
  border: 1px solid var(--border-subtle);
  background: var(--bg-card);
}

.status-indicator.is-live {
  color: #34d399;
  border-color: rgba(16, 185, 129, 0.35);
}

.status-indicator.is-paused {
  color: #fbbf24;
  border-color: rgba(245, 158, 11, 0.35);
}

.last-sync {
  font-size: 0.78rem;
  color: var(--text-secondary);
}

.control-buttons {
  display: flex;
  align-items: center;
  gap: 0.5rem;
}

.stage-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.35fr) minmax(0, 1fr);
  gap: 1.25rem;
  align-items: start;
}

@media (max-width: 980px) {
  .stage-grid {
    grid-template-columns: 1fr;
  }
}
</style>
