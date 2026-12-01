<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import ActiveRoundBanner from '@/components/ActiveRoundBanner.vue'
import ActivityFeed from '@/components/ActivityFeed.vue'
import LeaderboardTable from '@/components/LeaderboardTable.vue'
import { ApiError } from '@/services/apiClient'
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
const isBackendWaking = ref(false)
const lastErrorDetail = ref<string | null>(null)
const lastUpdatedAt = ref<string | null>(null)

let pollTimerId: number | null = null
let inFlight = false

const upcomingRound = computed(
  () => rounds.value.find((round) => round.status === 'UPCOMING') ?? null,
)

const highlightMonopoly = computed(
  () => activeRound.value?.category === 'BOARDGAME',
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
    isBackendWaking.value = false
    lastErrorDetail.value = null
  } catch (err) {
    if (err instanceof ApiError && (err.isColdStart || err.isNetworkError || err.status >= 500)) {
      isBackendWaking.value = true
      lastErrorDetail.value = err.message
    } else {
      isBackendWaking.value = true
      lastErrorDetail.value =
        err instanceof Error ? err.message : 'Kon geen live data ophalen.'
    }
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
    <!-- Cold-start / backend unreachable banner -->
    <div v-if="isBackendWaking" class="gd-alert gd-alert-amber coldstart-banner" role="status">
      <div class="coldstart-copy">
        <span class="gd-spinner" aria-hidden="true" />
        <div>
          <strong>Backend wordt wakker gemaakt op Render...</strong>
          <p class="coldstart-sub">
            {{
              lastErrorDetail ||
              'Dit duurt meestal 10–30 seconden bij de eerste aanvraag. Je laatst bekende standen blijven staan.'
            }}
          </p>
        </div>
      </div>

      <button
        type="button"
        class="gd-btn gd-btn-sm gd-btn-amber"
        :disabled="isRefreshing"
        @click="loadOverview(true)"
      >
        {{ isRefreshing ? 'Verbinden...' : 'Opnieuw proberen' }}
      </button>
    </div>

    <!-- Live Polling Toolbar -->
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

    <!-- Actieve Ronde Banner -->
    <ActiveRoundBanner
      :round="activeRound"
      :upcoming-round="upcomingRound"
      :show-dashboard-link="true"
    />

    <!-- Hoofdgrid: Leaderboard + Activity Feed -->
    <div class="stage-grid">
      <LeaderboardTable
        :players="leaderboard"
        :highlight-monopoly="highlightMonopoly"
        :current-user-id="user?.id ?? null"
        :loading="isLoadingInitial"
      />

      <ActivityFeed
        :items="activityFeed"
        :loading="isLoadingInitial"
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

.coldstart-banner {
  align-items: center;
  flex-wrap: wrap;
}

.coldstart-copy {
  display: flex;
  align-items: center;
  gap: 0.85rem;
}

.coldstart-sub {
  font-size: 0.84rem;
  opacity: 0.9;
  margin-top: 0.15rem;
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
