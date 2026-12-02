<script setup lang="ts">
import { computed, onUnmounted, ref } from 'vue'
import { RouterLink } from 'vue-router'
import BackendStatusBanner from '@/components/BackendStatusBanner.vue'
import PointsChart from '@/components/PointsChart.vue'
import RoundTimerBadge from '@/components/RoundTimerBadge.vue'
import { useSmartPolling } from '@/composables/useSmartPolling'
import { getRoundCategoryConfig } from '@/config/gameModules'
import { ApiError, getReadableApiError } from '@/services/apiClient'
import { reportError } from '@/services/errorStore'
import { fetchPlayerDashboard } from '@/services/playerApi'
import { useSession } from '@/services/session'
import type { PlayerDashboardData } from '@/types/gameday'
import {
  formatDurationReadable,
  formatMissionStatus,
  formatSignedPoints,
  resolvePointsValue,
} from '@/utils/formatters'
import { sanitizeSafeUrl } from '@/utils/urlSafety'

const { user: sessionUser, isHost } = useSession()

const dashboard = ref<PlayerDashboardData | null>(null)
const loading = ref(true)
const errorMessage = ref<string | null>(null)
const revealMission = ref(false)
const copiedField = ref<'roomCode' | 'lobbyUrl' | null>(null)

let copyTimerId: number | null = null

async function loadDashboard(): Promise<boolean> {
  try {
    dashboard.value = await fetchPlayerDashboard()
    errorMessage.value = null
    return true
  } catch (err) {
    if (err instanceof ApiError && err.isSessionExpired) return false
    errorMessage.value = getReadableApiError(err, 'Kon je SpelersDashboard niet ophalen.')
    return false
  } finally {
    loading.value = false
  }
}

const { isRunning, triggerNow } = useSmartPolling(loadDashboard, {
  intervalMs: 4500,
  maxBackoffMs: 28_000,
  immediate: true,
})

const player = computed(() => {
  const rawPlayer = dashboard.value?.player
  if (!rawPlayer) return undefined
  const standingMatch = dashboard.value?.standings.find((s) => s.id === rawPlayer.id)
  return {
    ...rawPlayer,
    points: resolvePointsValue(rawPlayer, standingMatch?.points ?? 0),
    rank:
      standingMatch?.rank && standingMatch.rank > 0
        ? standingMatch.rank
        : rawPlayer.rank,
  }
})
const activeRound = computed(() => dashboard.value?.activeRound ?? null)
const safeGameUrl = computed(() =>
  sanitizeSafeUrl(activeRound.value?.gameUrl ?? activeRound.value?.externalUrl),
)
const safeLobbyUrl = computed(() => sanitizeSafeUrl(activeRound.value?.lobbyUrl))
const multiplierValue = computed(() =>
  Number(activeRound.value?.pointsMultiplier ?? activeRound.value?.multiplier ?? 1),
)

const isParticipatingInActiveRound = computed(() => {
  if (!activeRound.value || !player.value) return false
  const ids = activeRound.value.participantIds ?? []
  if (ids.length === 0) return true
  return ids.includes(player.value.id)
})

const missionStatusClass = computed(() => {
  switch (player.value?.secretMissionStatus) {
    case 'COMPLETED':
      return 'gd-badge-emerald'
    case 'FAILED':
      return 'gd-badge-danger'
    default:
      return 'gd-badge-amber'
  }
})

async function copyText(text: string | null | undefined, kind: 'roomCode' | 'lobbyUrl') {
  if (!text) return
  try {
    await navigator.clipboard.writeText(text)
    copiedField.value = kind
    if (copyTimerId !== null) window.clearTimeout(copyTimerId)
    copyTimerId = window.setTimeout(() => {
      copiedField.value = null
    }, 2000)
  } catch (err) {
    reportError(err, {
      category: 'UI',
      context: 'Code of link kopiëren naar klembord',
      showBanner: false,
    })
    errorMessage.value = 'Kon niet automatisch kopiëren. Kopieer de tekst handmatig.'
  }
}

onUnmounted(() => {
  if (copyTimerId !== null) window.clearTimeout(copyTimerId)
})
</script>

<template>
  <main class="container player-page">
    <BackendStatusBanner
      :retrying="isRunning"
      :error-message="errorMessage"
      @retry="triggerNow"
      @dismiss="errorMessage = null"
    />

    <!-- Hero Kaart: Naam, Rank, Punten -->
    <section class="gd-card gd-card-pad gd-card-glow player-hero">
      <div class="hero-identity">
        <div class="hero-badges">
          <span class="gd-badge gd-badge-emerald">SpelersDashboard</span>
          <span v-if="player?.playerNumber" class="gd-badge gd-badge-muted mono">
            Speler {{ player.playerNumber }}
          </span>
          <span v-if="isHost" class="gd-badge gd-badge-amber">
            Host eigen dashboard
          </span>
        </div>

        <h1>{{ player?.displayName ?? sessionUser?.displayName ?? 'Speler' }}</h1>
        <p class="hero-sub">
          @{{ player?.username ?? sessionUser?.username ?? '...' }}
          <template v-if="player?.pendingDisplayName">
            • Aangevraagde naam: <strong>{{ player.pendingDisplayName }}</strong> (wacht op host)
          </template>
        </p>
      </div>

      <div class="hero-stats">
        <div class="stat-tile">
          <span class="stat-label">Plek</span>
          <strong class="stat-value mono">#{{ player?.rank && player.rank > 0 ? player.rank : '—' }}</strong>
        </div>

        <div class="stat-tile">
          <span class="stat-label">Totaal Punten</span>
          <strong class="stat-value mono accent">{{ player?.points ?? 0 }} pt</strong>
        </div>

        <div class="hero-buttons">
          <RouterLink to="/settings" class="gd-btn gd-btn-sm">
            ⚙️ Profiel &amp; Settings
          </RouterLink>
          <RouterLink v-if="isHost" to="/host" class="gd-btn gd-btn-sm gd-btn-amber">
            Hostpanel ↗
          </RouterLink>
          <button type="button" class="gd-btn gd-btn-sm gd-btn-primary" :disabled="isRunning" @click="triggerNow">
            {{ isRunning ? 'Verversen...' : 'Ververs' }}
          </button>
        </div>
      </div>
    </section>

    <!-- Middengrid: Geheime Opdracht + Actieve Ronde -->
    <div class="player-grid">
      <!-- Geheime Opdracht -->
      <section class="gd-card gd-card-pad gd-card-amber mission-card">
        <div class="card-head">
          <div>
            <span class="gd-badge" :class="missionStatusClass">
              {{ formatMissionStatus(player?.secretMissionStatus) }}
            </span>
            <h2>Geheime Opdracht</h2>
          </div>

          <button
            type="button"
            class="gd-btn gd-btn-sm"
            @click="revealMission = !revealMission"
          >
            {{ revealMission ? '🙈 Verberg' : '👁️ Toon Opdracht' }}
          </button>
        </div>

        <p class="card-note">
          Alleen jij (en de host) kunt deze opdracht zien. Verberg hem direct als iemand meekijkt.
        </p>

        <div v-if="loading && !dashboard" class="gd-skeleton skeleton-box" />

        <div v-else-if="!player?.secretMission" class="empty-inline">
          De host heeft nog geen geheime opdracht aan jou toegewezen.
        </div>

        <div v-else class="mission-box" :class="{ 'is-hidden': !revealMission }">
          <p v-if="revealMission" class="mission-text">
            {{ player.secretMission }}
          </p>
          <p v-else class="mission-masked">
            ████████ ████ ██████████ — Klik op "Toon Opdracht" om te lezen.
          </p>
        </div>
      </section>

      <!-- Actieve / Startende Ronde (zonder embeds, met game-link, lobby-link, roomcode & uitleg) -->
      <section class="gd-card gd-card-pad" :class="{ 'gd-card-glow': activeRound?.status === 'ACTIVE' }">
        <div class="card-head">
          <div>
            <span class="gd-badge" :class="activeRound ? 'gd-badge-emerald' : 'gd-badge-muted'">
              {{ activeRound ? 'Nu Bezig / Start' : 'Wachten op Ronde' }}
            </span>
            <h2>{{ activeRound ? activeRound.title : 'Nog geen actieve game' }}</h2>
          </div>

          <div v-if="activeRound" class="round-top-badges">
            <span class="gd-badge" :class="getRoundCategoryConfig(activeRound.category).badgeClass">
              {{ activeRound.category }}
            </span>
            <span v-if="multiplierValue > 1" class="gd-badge gd-badge-amber">
              {{ multiplierValue }}x Punten
            </span>
            <RoundTimerBadge :round="activeRound" />
          </div>
        </div>

        <div v-if="loading && !dashboard" class="gd-skeleton skeleton-box" />

        <div v-else-if="!activeRound" class="empty-inline">
          De host heeft nog geen nieuwe game gestart. Zodra de volgende game begint verschijnen hier de uitleg, link en eventuele lobby/roomcode.
        </div>

        <div v-else class="round-details">
          <div
            v-if="activeRound.participantIds && activeRound.participantIds.length > 0"
            class="gd-alert"
            :class="isParticipatingInActiveRound ? 'gd-alert-emerald' : 'gd-alert-amber'"
          >
            <span>
              {{
                isParticipatingInActiveRound
                  ? 'Jij bent geselecteerd om mee te doen aan deze ronde!'
                  : 'Je kijkt deze ronde mee vanaf de zijlijn (niet geselecteerd voor deze lobby).'
              }}
            </span>
          </div>

          <p v-if="activeRound.description" class="round-desc">
            {{ activeRound.description }}
          </p>

          <div v-if="activeRound.rules || activeRound.pointsDistribution" class="rules-panel">
            <p v-if="activeRound.rules">
              <strong>Spelregels / Uitleg:</strong> {{ activeRound.rules }}
            </p>
            <p v-if="activeRound.pointsDistribution">
              <strong>Puntenverdeling:</strong> {{ activeRound.pointsDistribution }}
            </p>
          </div>

          <!-- Roomcode & Lobby-link & Game-link -->
          <div class="join-box">
            <div v-if="activeRound.roomCode" class="join-item">
              <span class="gd-label">Roomcode</span>
              <div class="copy-row">
                <code class="roomcode-pill mono">{{ activeRound.roomCode }}</code>
                <button
                  type="button"
                  class="gd-btn gd-btn-sm gd-btn-lime"
                  @click="copyText(activeRound.roomCode, 'roomCode')"
                >
                  {{ copiedField === 'roomCode' ? 'Gekopieerd!' : 'Kopieer Code' }}
                </button>
              </div>
            </div>

            <div v-if="safeLobbyUrl" class="join-item">
              <span class="gd-label">Lobby-link</span>
              <div class="copy-row">
                <a
                  :href="safeLobbyUrl"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="gd-btn gd-btn-sm gd-btn-primary"
                >
                  Open Lobby ↗
                </a>
                <button
                  type="button"
                  class="gd-btn gd-btn-sm"
                  @click="copyText(safeLobbyUrl, 'lobbyUrl')"
                >
                  {{ copiedField === 'lobbyUrl' ? 'Link Gekopieerd!' : 'Kopieer Link' }}
                </button>
              </div>
            </div>

            <div v-if="safeGameUrl" class="join-item">
              <span class="gd-label">Externe Game</span>
              <div class="copy-row">
                <a
                  :href="safeGameUrl"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="gd-btn gd-btn-sm gd-btn-primary"
                >
                  Open Game ↗
                </a>
              </div>
            </div>
          </div>

          <div
            v-if="activeRound.participants && activeRound.participants.length > 0"
            class="participants-row"
          >
            <span class="gd-label">Deelnemende spelers:</span>
            <div class="participants-chips">
              <span
                v-for="p in activeRound.participants"
                :key="p.id"
                class="gd-badge"
                :class="p.id === player?.id ? 'gd-badge-emerald' : 'gd-badge-muted'"
              >
                {{ p.displayName }}
              </span>
            </div>
          </div>
        </div>
      </section>
    </div>

    <!-- Onderaan: Grafiek, Eigen Punten per Ronde & Algemene Stand -->
    <div class="bottom-grid">
      <section class="gd-card gd-card-pad chart-section">
        <PointsChart
          :points-history="dashboard?.scoreHistory ?? dashboard?.pointsHistory ?? []"
          title="Jouw Puntenverloop"
          subtitle="Cumulatieve totaalscore (startpunten, gespeelde rondes & bonussen)"
        />
      </section>

      <section class="gd-card gd-card-pad">
        <div class="section-title-row">
          <h3>Eigen Punten per Ronde / Onderdeel</h3>
          <span class="gd-badge gd-badge-muted mono">
            {{ dashboard?.roundHistory.length ?? 0 }} onderdelen
          </span>
        </div>

        <div v-if="!dashboard || dashboard.roundHistory.length === 0" class="empty-inline">
          Nog geen rondes of puntenonderdelen voor jouw account.
        </div>

        <div v-else class="list-stack">
          <div
            v-for="rec in dashboard.roundHistory"
            :key="rec.roundId + rec.roundTitle"
            class="list-row"
          >
            <div>
              <strong>{{ rec.roundTitle }}</strong>
              <span class="sub-line">
                <template v-if="rec.category">{{ rec.category }} • </template>
                <template v-if="rec.durationSeconds">
                  {{ formatDurationReadable(rec.durationSeconds) }}
                </template>
                <template v-else>Punten-onderdeel</template>
                <template v-if="rec.cumulativeScore !== undefined || rec.cumulativePoints !== undefined">
                  • Totaal: {{ rec.cumulativeScore ?? rec.cumulativePoints }} pt
                </template>
                <template v-if="rec.isMvp"> • 🏆 MVP</template>
              </span>
            </div>
            <span class="mono row-pts" :class="(rec.pointsDelta ?? rec.points) >= 0 ? 'is-pos' : 'is-neg'">
              {{ formatSignedPoints(rec.pointsDelta ?? rec.points) }} pt
            </span>
          </div>
        </div>
      </section>

      <section class="gd-card gd-card-pad">
        <div class="section-title-row">
          <h3>Algemene Stand Alle Spelers</h3>
          <RouterLink to="/" class="gd-btn gd-btn-sm">
            Volledig Leaderboard ↗
          </RouterLink>
        </div>

        <div v-if="!dashboard || dashboard.standings.length === 0" class="empty-inline">
          Nog geen algemene stand beschikbaar.
        </div>

        <div v-else class="list-stack">
          <div
            v-for="entry in dashboard.standings"
            :key="entry.id"
            class="list-row"
            :class="{ 'is-me': entry.id === player?.id }"
          >
            <div class="standing-left">
              <span class="mono standing-rank">#{{ entry.rank }}</span>
              <strong>{{ entry.displayName }}</strong>
              <span v-if="entry.id === player?.id" class="gd-badge gd-badge-emerald">Jij</span>
            </div>
            <span class="mono row-pts is-pos">{{ entry.points }} pt</span>
          </div>
        </div>
      </section>
    </div>
  </main>
</template>

<style scoped>
.player-page {
  padding-top: 1.15rem;
  padding-bottom: 3rem;
  display: flex;
  flex-direction: column;
  gap: 1.15rem;
}

.player-hero {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1.15rem;
  flex-wrap: wrap;
}

.hero-identity {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
}

.hero-badges {
  display: flex;
  gap: 0.45rem;
  flex-wrap: wrap;
}

.hero-identity h1 {
  font-size: clamp(1.5rem, 3vw, 2.05rem);
}

.hero-sub {
  color: var(--text-secondary);
  font-size: 0.9rem;
}

.hero-stats {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  flex-wrap: wrap;
}

.stat-tile {
  padding: 0.65rem 1rem;
  border-radius: var(--radius-md);
  background: var(--bg-input);
  border: 1px solid var(--border-subtle);
  display: flex;
  flex-direction: column;
  min-width: 110px;
}

.stat-label {
  font-size: 0.72rem;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: var(--text-secondary);
  font-weight: 700;
}

.stat-value {
  font-size: 1.35rem;
  font-weight: 800;
}

.stat-value.accent {
  color: var(--accent-primary);
}

.hero-buttons {
  display: flex;
  gap: 0.45rem;
  flex-wrap: wrap;
}

.player-grid {
  display: grid;
  grid-template-columns: 1fr 1.35fr;
  gap: 1.15rem;
  align-items: stretch;
}

@media (max-width: 920px) {
  .player-grid {
    grid-template-columns: 1fr;
  }
}

.card-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.75rem;
  flex-wrap: wrap;
  margin-bottom: 0.75rem;
}

.card-head h2 {
  margin-top: 0.35rem;
  font-size: 1.25rem;
}

.round-top-badges {
  display: flex;
  gap: 0.4rem;
  flex-wrap: wrap;
}

.card-note {
  font-size: 0.85rem;
  color: var(--text-secondary);
  margin-bottom: 0.85rem;
}

.skeleton-box {
  height: 92px;
}

.empty-inline {
  padding: 1rem;
  border-radius: var(--radius-md);
  border: 1px dashed var(--border-subtle);
  color: var(--text-secondary);
  font-size: 0.9rem;
}

.mission-box {
  padding: 1rem;
  border-radius: var(--radius-md);
  background: var(--badge-amber-bg);
  border: 1px solid var(--badge-amber-border);
}

.mission-box.is-hidden {
  background: var(--bg-input);
  border-color: var(--border-subtle);
}

.mission-text {
  font-weight: 600;
  color: var(--text-primary);
  line-height: 1.55;
}

.mission-masked {
  color: var(--text-secondary);
  font-size: 0.9rem;
}

.round-details {
  display: flex;
  flex-direction: column;
  gap: 0.85rem;
}

.round-desc {
  font-size: 0.95rem;
  color: var(--text-primary);
  line-height: 1.55;
}

.rules-panel {
  padding: 0.85rem 1rem;
  border-radius: var(--radius-md);
  background: var(--bg-input);
  border: 1px solid var(--border-subtle);
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
  font-size: 0.88rem;
  color: var(--text-secondary);
}

.rules-panel strong {
  color: var(--text-primary);
}

.join-box {
  display: flex;
  flex-wrap: wrap;
  gap: 0.9rem;
  padding: 0.9rem;
  border-radius: var(--radius-md);
  background: var(--bg-elevated);
  border: 1px solid var(--border-mint);
}

.join-item {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
}

.copy-row {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  flex-wrap: wrap;
}

.roomcode-pill {
  padding: 0.45rem 0.85rem;
  border-radius: var(--radius-sm);
  background: var(--bg-card);
  border: 1px solid var(--accent-primary);
  font-weight: 800;
  font-size: 1.05rem;
  letter-spacing: 0.08em;
  color: var(--accent-primary);
}

.participants-row {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
}

.participants-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;
}

.bottom-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 1.15rem;
}

.chart-section {
  grid-column: 1 / -1;
}

@media (max-width: 820px) {
  .bottom-grid {
    grid-template-columns: 1fr;
  }
}

.section-title-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  margin-bottom: 0.85rem;
  flex-wrap: wrap;
}

.list-stack {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.list-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  padding: 0.7rem 0.85rem;
  border-radius: var(--radius-sm);
  background: var(--bg-input);
  border: 1px solid var(--border-subtle);
}

.list-row.is-me {
  background: var(--badge-emerald-bg);
  border-color: var(--accent-primary);
}

.sub-line {
  display: block;
  font-size: 0.8rem;
  color: var(--text-secondary);
}

.standing-left {
  display: flex;
  align-items: center;
  gap: 0.5rem;
}

.standing-rank {
  font-weight: 800;
  color: var(--accent-primary);
}

.row-pts {
  font-weight: 800;
  font-size: 0.98rem;
  flex-shrink: 0;
}

.row-pts.is-pos {
  color: var(--accent-primary);
}

.row-pts.is-neg {
  color: var(--accent-amber);
}
</style>
