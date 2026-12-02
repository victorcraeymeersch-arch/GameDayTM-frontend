<script setup lang="ts">
import { computed, onUnmounted, ref } from 'vue'
import { RouterLink } from 'vue-router'
import RoundTimerBadge from '@/components/RoundTimerBadge.vue'
import { useSmartPolling } from '@/composables/useSmartPolling'
import { getActivityBadgeStyle } from '@/config/gameModules'
import { fetchPublicOverview } from '@/services/publicApi'
import type {
  ActivityItem,
  LeaderboardPlayer,
  Round,
  RoundStandingEntry,
} from '@/types/gameday'
import { formatBuiltInType, formatRelativeTime, formatSignedPoints } from '@/utils/formatters'
import { useSoundEffects } from '@/utils/soundFx'

const { isMuted, toggleMute, playPointChime, playSabotageBuzz } = useSoundEffects()

const activeRound = ref<Round | null>(null)
const leaderboard = ref<LeaderboardPlayer[]>([])
const roundStandings = ref<RoundStandingEntry[]>([])
const activityFeed = ref<ActivityItem[]>([])
const flashActive = ref(false)

let knownIds = new Set<string>()
let initialized = false
let flashTimer: number | null = null

const podium = computed(() => leaderboard.value.slice(0, 3))
const others = computed(() => leaderboard.value.slice(3, 10))
const highlights = computed(() => activityFeed.value.slice(0, 6))

const activeMultiplier = computed(() => {
  const raw = activeRound.value?.pointsMultiplier ?? activeRound.value?.multiplier ?? 1
  return Number.isFinite(Number(raw)) ? Number(raw) : 1
})

const progressBadgeText = computed(() => {
  const r = activeRound.value
  if (!r) return null
  const total = r.totalPlayers ?? leaderboard.value.filter((p) => p.role !== 'HOST').length
  if (!total) return null
  const submitted = r.submissionCount ?? roundStandings.value.length
  if (submitted <= 0 && (!r.builtInType || r.builtInType === 'NONE')) return null
  return `${Math.min(submitted, total)} van ${total} spelers`
})

function triggerFlash() {
  flashActive.value = false
  if (flashTimer !== null) window.clearTimeout(flashTimer)
  window.requestAnimationFrame(() => {
    flashActive.value = true
    flashTimer = window.setTimeout(() => {
      flashActive.value = false
    }, 950)
  })
}

async function pollStream(): Promise<boolean> {
  try {
    const data = await fetchPublicOverview()
    if (initialized && data.activityFeed.length > 0) {
      const incoming = data.activityFeed.filter((item) => !knownIds.has(item.id))
      if (incoming.length > 0) {
        triggerFlash()
        if (incoming.some((i) => i.isSabotage || i.type === 'SABOTAGE')) {
          playSabotageBuzz()
        } else {
          playPointChime()
        }
      }
    }
    knownIds = new Set(data.activityFeed.map((i) => i.id))
    initialized = true

    activeRound.value = data.activeRound
    leaderboard.value = data.leaderboard
    roundStandings.value = data.roundStandings
    activityFeed.value = data.activityFeed
    return true
  } catch {
    return false
  }
}

useSmartPolling(pollStream, {
  intervalMs: 2500,
  maxBackoffMs: 20_000,
  immediate: true,
})

function toggleFullscreen() {
  if (!document.fullscreenElement) {
    void document.documentElement.requestFullscreen?.().catch(() => undefined)
  } else {
    void document.exitFullscreen?.().catch(() => undefined)
  }
}

onUnmounted(() => {
  if (flashTimer !== null) window.clearTimeout(flashTimer)
})
</script>

<template>
  <main class="stream-canvas">
    <!-- Minimal Broadcast Topbar -->
    <header class="stream-topbar">
      <div class="stream-brand">
        <span class="stream-logo-mark">GD</span>
        <div>
          <strong class="stream-title">GameDay™ LIVE</strong>
          <span class="stream-sub">Discord / OBS Broadcast Overlay</span>
        </div>
        <span class="gd-badge gd-badge-emerald">
          <span class="live-dot" aria-hidden="true" />
          ON AIR
        </span>
      </div>

      <div class="stream-controls">
        <button type="button" class="gd-btn gd-btn-sm" @click="toggleMute">
          {{ isMuted ? 'Geluid: Uit' : 'Geluid: Aan' }}
        </button>
        <button type="button" class="gd-btn gd-btn-sm" @click="toggleFullscreen">
          Fullscreen
        </button>
        <RouterLink to="/" class="gd-btn gd-btn-sm">
          Terug naar Overzicht
        </RouterLink>
      </div>
    </header>

    <!-- Actieve Ronde Spotlight -->
    <section class="gd-card gd-card-pad gd-card-glow stream-round-spotlight">
      <template v-if="activeRound">
        <div class="spotlight-meta">
          <span class="gd-badge gd-badge-emerald">Nu Live</span>
          <span class="gd-badge gd-badge-lime">{{ activeRound.category }}</span>
          <span
            v-if="activeRound.builtInType && activeRound.builtInType !== 'NONE'"
            class="gd-badge gd-badge-muted"
          >
            {{ formatBuiltInType(activeRound.builtInType) }}
          </span>
          <span v-if="activeMultiplier > 1" class="gd-badge gd-badge-amber">
            {{ activeMultiplier === 2 ? 'Dubbele Punten (2x)' : `${activeMultiplier}x Punten` }}
          </span>
          <RoundTimerBadge :round="activeRound" />
          <span v-if="progressBadgeText" class="gd-badge gd-badge-lime mono">
            {{ progressBadgeText }}
          </span>
        </div>
        <h1 class="spotlight-title">{{ activeRound.title }}</h1>
        <p v-if="activeRound.scenarioPrompt || activeRound.description" class="spotlight-desc">
          {{ activeRound.scenarioPrompt || activeRound.description }}
        </p>
      </template>

      <template v-else>
        <div class="spotlight-meta">
          <span class="gd-badge gd-badge-muted">Pauze / Tussen Rondes</span>
        </div>
        <h1 class="spotlight-title">GameDay™ — Wachten op Volgende Ronde</h1>
      </template>
    </section>

    <!-- Hoofd Stream Grid -->
    <div class="stream-grid">
      <!-- Links: Top Podium & Klassement -->
      <section class="gd-card gd-card-pad stream-board">
        <div class="board-head-bar">
          <h2>Top Klassement</h2>
          <span class="gd-badge gd-badge-emerald">Totale Punten</span>
        </div>

        <div v-if="podium.length > 0" class="podium-cards">
          <div
            v-for="player in podium"
            :key="player.id"
            class="podium-card"
            :class="`podium-${player.rank}`"
          >
            <div class="podium-rank mono">{{ player.rank }}e</div>
            <div class="podium-name">{{ player.displayName || player.username }}</div>
            <div class="podium-pts mono">{{ player.points }} ptn</div>
          </div>
        </div>

        <ul v-if="others.length > 0" class="others-list">
          <li v-for="player in others" :key="player.id" class="other-row">
            <span class="other-rank mono">{{ player.rank }}e</span>
            <span class="other-name">{{ player.displayName || player.username }}</span>
            <span class="other-pts mono">{{ player.points }} ptn</span>
          </li>
        </ul>

        <div v-if="roundStandings.length > 0" class="round-mini-block">
          <h3>Ronde-Stand ({{ activeRound?.title }})</h3>
          <div class="round-mini-chips">
            <span
              v-for="entry in roundStandings.slice(0, 5)"
              :key="entry.userId"
              class="gd-badge gd-badge-lime mono"
            >
              #{{ entry.rank }} {{ entry.displayName }} ({{ entry.score }})
            </span>
          </div>
        </div>
      </section>

      <!-- Rechts: Grote Highlights / Acties -->
      <section
        class="gd-card gd-card-pad stream-feed"
        :class="{ 'gd-flash-pulse': flashActive }"
      >
        <div class="board-head-bar">
          <h2>Laatste Highlights</h2>
          <span class="gd-badge gd-badge-amber">Live Feed</span>
        </div>

        <ul v-if="highlights.length > 0" class="highlights-list">
          <li
            v-for="item in highlights"
            :key="item.id"
            class="highlight-item"
            :class="getActivityBadgeStyle(item).toneClass"
          >
            <div class="hl-top">
              <span class="gd-badge" :class="getActivityBadgeStyle(item).badgeClass">
                {{ getActivityBadgeStyle(item).label }}
              </span>
              <span
                v-if="item.deltaPoints"
                class="gd-badge mono"
                :class="item.deltaPoints > 0 ? 'gd-badge-lime' : 'gd-badge-danger'"
              >
                {{ formatSignedPoints(item.deltaPoints) }} ptn
              </span>
              <span class="hl-time mono">{{ formatRelativeTime(item.createdAt) }}</span>
            </div>
            <p class="hl-msg">
              <strong v-if="item.playerName">{{ item.playerName }}: </strong>
              {{ item.message }}
            </p>
          </li>
        </ul>

        <p v-else class="hl-empty">Nog geen live highlights in deze uitzending.</p>
      </section>
    </div>
  </main>
</template>

<style scoped>
.stream-canvas {
  min-height: 100vh;
  max-width: 1520px;
  margin: 0 auto;
  padding: 1.25rem 1.5rem 2rem;
  display: flex;
  flex-direction: column;
  gap: 1.25rem;
}

.stream-topbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  flex-wrap: wrap;
}

.stream-brand {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  flex-wrap: wrap;
}

.stream-logo-mark {
  display: grid;
  place-items: center;
  width: 40px;
  height: 40px;
  border-radius: 12px;
  background: linear-gradient(135deg, #059669, #16a34a);
  color: #ffffff;
  font-family: var(--font-display);
  font-weight: 800;
  font-size: 1.05rem;
}

.stream-title {
  display: block;
  font-family: var(--font-display);
  font-size: 1.2rem;
  line-height: 1.1;
}

.stream-sub {
  display: block;
  font-size: 0.78rem;
  color: var(--text-secondary);
}

.stream-controls {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  flex-wrap: wrap;
}

.stream-round-spotlight {
  background: linear-gradient(135deg, #ffffff 0%, #dcfce7 100%);
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
}

.spotlight-meta {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  flex-wrap: wrap;
}

.spotlight-title {
  font-size: clamp(1.85rem, 3.6vw, 2.75rem);
  line-height: 1.08;
}

.spotlight-desc {
  font-size: clamp(1.02rem, 1.5vw, 1.22rem);
  color: var(--text-secondary);
  max-width: 78ch;
}

.stream-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.25fr) minmax(0, 1fr);
  gap: 1.25rem;
  align-items: stretch;
}

@media (max-width: 1000px) {
  .stream-grid {
    grid-template-columns: 1fr;
  }
}

.board-head-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  margin-bottom: 1rem;
}

.board-head-bar h2 {
  font-size: 1.35rem;
}

.podium-cards {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0.75rem;
}

@media (max-width: 680px) {
  .podium-cards {
    grid-template-columns: 1fr;
  }
}

.podium-card {
  padding: 1rem 0.9rem;
  border-radius: var(--radius-md);
  border: 2px solid var(--border-subtle);
  background: #fafdfb;
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
}

.podium-card.podium-1 {
  background: linear-gradient(160deg, #dcfce7 0%, #ffffff 100%);
  border-color: #16a34a;
}

.podium-card.podium-2 {
  background: linear-gradient(160deg, #ecfdf5 0%, #ffffff 100%);
  border-color: #34d399;
}

.podium-card.podium-3 {
  background: linear-gradient(160deg, #f7fee7 0%, #ffffff 100%);
  border-color: #84cc16;
}

.podium-rank {
  font-size: 1.15rem;
  font-weight: 800;
  color: var(--accent-primary);
}

.podium-name {
  font-family: var(--font-display);
  font-size: 1.2rem;
  font-weight: 700;
  color: var(--text-primary);
}

.podium-pts {
  font-size: 1.55rem;
  font-weight: 800;
  color: var(--text-primary);
}

.others-list {
  list-style: none;
  margin: 0.9rem 0 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
}

.other-row {
  display: grid;
  grid-template-columns: 52px minmax(0, 1fr) auto;
  align-items: center;
  padding: 0.65rem 0.9rem;
  border-radius: var(--radius-sm);
  background: #f7fdfa;
  border: 1px solid var(--border-subtle);
  font-size: 1.04rem;
}

.other-rank {
  font-weight: 700;
  color: var(--text-secondary);
}

.other-name {
  font-weight: 700;
}

.other-pts {
  font-weight: 800;
  color: var(--accent-primary);
}

.round-mini-block {
  margin-top: 1.1rem;
  padding-top: 0.9rem;
  border-top: 1px solid var(--border-subtle);
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.round-mini-block h3 {
  font-size: 1rem;
}

.round-mini-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 0.45rem;
}

.highlights-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0.65rem;
}

.highlight-item {
  padding: 0.85rem 1rem;
  border-radius: var(--radius-md);
  background: #fafdfb;
  border: 1px solid var(--border-subtle);
  border-left-width: 5px;
  border-left-color: var(--accent-primary);
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
}

.highlight-item.tone-sabotage {
  background: #fffbeb;
  border-color: #fde68a;
  border-left-color: var(--accent-amber);
}

.highlight-item.tone-powerup {
  background: #f7fee7;
  border-color: #d9f99d;
  border-left-color: var(--accent-lime);
}

.hl-top {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  flex-wrap: wrap;
}

.hl-time {
  margin-left: auto;
  font-size: 0.78rem;
  color: var(--text-secondary);
}

.hl-msg {
  font-size: 1.03rem;
  line-height: 1.4;
}

.hl-empty {
  color: var(--text-secondary);
}
</style>
