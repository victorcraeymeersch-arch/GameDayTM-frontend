<script setup lang="ts">
import { computed, onUnmounted, ref } from 'vue'
import { RouterLink } from 'vue-router'
import ActiveRoundBanner from '@/components/ActiveRoundBanner.vue'
import ActivityFeed from '@/components/ActivityFeed.vue'
import BackendStatusBanner from '@/components/BackendStatusBanner.vue'
import LeaderboardTable from '@/components/LeaderboardTable.vue'
import RoundStandingsCard from '@/components/RoundStandingsCard.vue'
import { useSmartPolling } from '@/composables/useSmartPolling'
import { getReadableApiError } from '@/services/apiClient'
import { fetchPublicOverview } from '@/services/publicApi'
import { useSession } from '@/services/session'
import type {
  ActivityItem,
  LeaderboardPlayer,
  Round,
  RoundStandingEntry,
} from '@/types/gameday'
import { formatClockTime } from '@/utils/formatters'
import { useSoundEffects } from '@/utils/soundFx'

const POLL_INTERVAL_MS = 3000

const { user } = useSession()
const { isMuted, toggleMute, playPointChime, playSabotageBuzz } = useSoundEffects()

const activeRound = ref<Round | null>(null)
const rounds = ref<Round[]>([])
const leaderboard = ref<LeaderboardPlayer[]>([])
const roundStandings = ref<RoundStandingEntry[]>([])
const activityFeed = ref<ActivityItem[]>([])

const isLoadingInitial = ref(true)
const lastErrorDetail = ref<string | null>(null)
const lastUpdatedAt = ref<string | null>(null)
const feedFlashActive = ref(false)

let prevRankMap = new Map<string, number>()
let prevPointsMap = new Map<string, number>()
let knownActivityIds = new Set<string>()
let hasInitializedSnapshot = false
let flashTimer: number | null = null

const upcomingRound = computed(
  () => rounds.value.find((round) => round.status === 'UPCOMING') ?? null,
)

const participantProgress = computed(() => {
  const round = activeRound.value
  if (!round) return null
  const total =
    round.totalPlayers ??
    leaderboard.value.filter((p) => p.role !== 'HOST').length
  if (!total) return null
  const submitted =
    round.submissionCount ??
    roundStandings.value.length
  if (submitted <= 0 && (!round.builtInType || round.builtInType === 'NONE')) {
    return null
  }
  return { submitted, total }
})

function triggerFlash() {
  feedFlashActive.value = false
  if (flashTimer !== null) window.clearTimeout(flashTimer)
  window.requestAnimationFrame(() => {
    feedFlashActive.value = true
    flashTimer = window.setTimeout(() => {
      feedFlashActive.value = false
    }, 950)
  })
}

async function loadOverview(): Promise<boolean> {
  try {
    const data = await fetchPublicOverview()

    const enrichedLeaderboard = data.leaderboard.map((player) => {
      const prevRank = prevRankMap.get(player.id)
      const prevPts = prevPointsMap.get(player.id)
      const localTrend =
        prevPts !== undefined && prevPts !== player.points ? player.points - prevPts : null

      return {
        ...player,
        previousRank: player.previousRank ?? prevRank ?? null,
        trendDelta: player.trendDelta ?? localTrend,
      }
    })

    if (hasInitializedSnapshot && data.activityFeed.length > 0) {
      const newEvents = data.activityFeed.filter((item) => !knownActivityIds.has(item.id))
      if (newEvents.length > 0) {
        triggerFlash()
        const hasSabotage = newEvents.some(
          (item) => item.isSabotage || item.type === 'SABOTAGE',
        )
        if (hasSabotage) {
          playSabotageBuzz()
        } else {
          playPointChime()
        }
      }
    }

    prevRankMap = new Map(data.leaderboard.map((p) => [p.id, p.rank]))
    prevPointsMap = new Map(data.leaderboard.map((p) => [p.id, p.points]))
    knownActivityIds = new Set(data.activityFeed.map((item) => item.id))
    hasInitializedSnapshot = true

    activeRound.value = data.activeRound
    rounds.value = data.rounds ?? []
    leaderboard.value = enrichedLeaderboard
    roundStandings.value = data.roundStandings
    activityFeed.value = data.activityFeed
    lastUpdatedAt.value = new Date().toISOString()
    lastErrorDetail.value = null
    return true
  } catch (err) {
    lastErrorDetail.value = getReadableApiError(err, 'Kon geen live data ophalen.')
    return false
  } finally {
    isLoadingInitial.value = false
  }
}

const {
  isPaused: isPollingPaused,
  isRunning: isRefreshing,
  togglePause,
  triggerNow,
} = useSmartPolling(loadOverview, {
  intervalMs: POLL_INTERVAL_MS,
  maxBackoffMs: 24_000,
  immediate: true,
})

onUnmounted(() => {
  if (flashTimer !== null) window.clearTimeout(flashTimer)
})
</script>

<template>
  <main class="container stage-page">
    <BackendStatusBanner
      :retrying="isRefreshing"
      :error-message="lastErrorDetail"
      @retry="triggerNow"
    />

    <!-- Live Status & View Switcher -->
    <div class="stage-controls">
      <div class="live-status">
        <span
          class="status-indicator"
          :class="isPollingPaused ? 'is-paused' : 'is-live'"
        >
          <span v-if="!isPollingPaused" class="live-dot" aria-hidden="true" />
          {{ isPollingPaused ? 'POLLING GEPAUZEERD' : 'LIVE GAMEDAY™ • 3S SYNC' }}
        </span>
        <span v-if="lastUpdatedAt" class="last-sync mono">
          Update: {{ formatClockTime(lastUpdatedAt) }}
        </span>
      </div>

      <div class="control-buttons">
        <RouterLink to="/public/game" class="gd-btn gd-btn-sm">
          Game Kijk-View
        </RouterLink>
        <RouterLink to="/stream" class="gd-btn gd-btn-sm gd-btn-lime">
          Stream / Cast Mode
        </RouterLink>
        <button
          type="button"
          class="gd-btn gd-btn-sm"
          :title="isMuted ? 'Geluidseffecten aanzetten' : 'Geluidseffecten dempen'"
          @click="toggleMute"
        >
          {{ isMuted ? 'Geluid: Uit' : 'Geluid: Aan' }}
        </button>
        <button type="button" class="gd-btn gd-btn-sm" @click="togglePause">
          {{ isPollingPaused ? 'Hervat Live' : 'Pauzeer' }}
        </button>
        <button
          type="button"
          class="gd-btn gd-btn-sm"
          :disabled="isRefreshing"
          @click="triggerNow"
        >
          {{ isRefreshing ? 'Verversen...' : 'Ververs Nu' }}
        </button>
      </div>
    </div>

    <!-- Actieve Ronde Banner -->
    <ActiveRoundBanner
      :round="activeRound"
      :upcoming-round="upcomingRound"
      :participant-progress="participantProgress"
      :show-dashboard-link="true"
      :show-spectator-link="true"
      :loading="isLoadingInitial"
    />

    <!-- Hoofdgrid: Leaderboard + Ronde-Tussenstand + Activity Feed -->
    <div class="stage-grid">
      <div class="stage-left">
        <LeaderboardTable
          :players="leaderboard"
          :current-user-id="user?.id ?? null"
          :loading="isLoadingInitial"
          :error-message="lastErrorDetail"
        />

        <RoundStandingsCard
          :round="activeRound"
          :standings="roundStandings"
          :loading="isLoadingInitial"
        />
      </div>

      <ActivityFeed
        :items="activityFeed"
        :loading="isLoadingInitial"
        :error-message="lastErrorDetail"
        :flash-active="feedFlashActive"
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
  padding: 0.34rem 0.78rem;
  border-radius: 999px;
  font-size: 0.74rem;
  font-weight: 700;
  letter-spacing: 0.05em;
  border: 1px solid var(--border-subtle);
  background: var(--bg-card);
}

.status-indicator.is-live {
  color: #047857;
  border-color: #6ee7b7;
  background: #ecfdf5;
}

.status-indicator.is-paused {
  color: #b45309;
  border-color: #fcd34d;
  background: #fffbeb;
}

.last-sync {
  font-size: 0.78rem;
  color: var(--text-secondary);
}

.control-buttons {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  flex-wrap: wrap;
}

.stage-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.35fr) minmax(0, 1fr);
  gap: 1.25rem;
  align-items: start;
}

.stage-left {
  display: flex;
  flex-direction: column;
  gap: 1.25rem;
}

@media (max-width: 980px) {
  .stage-grid {
    grid-template-columns: 1fr;
  }
}
</style>
