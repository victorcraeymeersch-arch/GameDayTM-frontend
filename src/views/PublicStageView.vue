<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import BackendStatusBanner from '@/components/BackendStatusBanner.vue'
import PointsChart from '@/components/PointsChart.vue'
import { useSmartPolling } from '@/composables/useSmartPolling'
import { ApiError, getReadableApiError } from '@/services/apiClient'
import { reportError } from '@/services/errorStore'
import {
  buildPlayerRecordDetails,
  fetchPublicOverview,
  fetchPublicPlayerProfile,
} from '@/services/publicApi'
import type {
  LeaderboardPlayer,
  PlayerRoundRecord,
  PointsHistoryPoint,
  PublicOverviewResponse,
} from '@/types/gameday'
import { formatDurationReadable, formatSignedPoints, formatSocialBadges } from '@/utils/formatters'

const overview = ref<PublicOverviewResponse | null>(null)
const loading = ref(true)
const errorMessage = ref<string | null>(null)

const detailMode = ref<'list' | 'single'>('list')
const selectedPlayerId = ref<string>('')
const searchQuery = ref('')

const remoteSingleDetails = ref<{
  player: LeaderboardPlayer | null
  roundHistory: PlayerRoundRecord[]
  pointsHistory: PointsHistoryPoint[]
} | null>(null)
const loadingSingle = ref(false)

async function loadOverview(): Promise<boolean> {
  try {
    const data = await fetchPublicOverview()
    overview.value = data
    errorMessage.value = null

    if (
      data.leaderboard.length > 0 &&
      (!selectedPlayerId.value || !data.leaderboard.some((p) => p.id === selectedPlayerId.value))
    ) {
      selectedPlayerId.value = data.leaderboard[0]?.id ?? ''
    }

    if (detailMode.value === 'single' && selectedPlayerId.value) {
      void loadSelectedPlayerDetail(selectedPlayerId.value, true)
    }
    return true
  } catch (err) {
    if (err instanceof ApiError && err.isSessionExpired) return false
    errorMessage.value = getReadableApiError(err, 'Kon leaderboard niet ophalen.')
    return false
  } finally {
    loading.value = false
  }
}

const { isPaused, isRunning, togglePause, triggerNow } = useSmartPolling(loadOverview, {
  intervalMs: 5000,
  maxBackoffMs: 28000,
  immediate: true,
})

const allPlayers = computed<LeaderboardPlayer[]>(() => overview.value?.leaderboard ?? [])
const top10Players = computed<LeaderboardPlayer[]>(() => allPlayers.value.slice(0, 10))

const filteredPlayers = computed<LeaderboardPlayer[]>(() => {
  const q = searchQuery.value.trim().toLowerCase()
  if (!q) return allPlayers.value
  return allPlayers.value.filter(
    (p) =>
      p.displayName.toLowerCase().includes(q) ||
      p.username.toLowerCase().includes(q) ||
      `speler ${p.playerNumber}`.includes(q),
  )
})

const selectedPlayer = computed<LeaderboardPlayer | null>(() => {
  const liveMatch = selectedPlayerId.value
    ? allPlayers.value.find((p) => p.id === selectedPlayerId.value)
    : allPlayers.value[0]

  const remote =
    remoteSingleDetails.value?.player?.id === (liveMatch?.id ?? selectedPlayerId.value)
      ? remoteSingleDetails.value.player
      : null

  if (liveMatch && remote) {
    return {
      ...remote,
      points: liveMatch.points,
      rank: liveMatch.rank,
      playerNumber: liveMatch.playerNumber,
      displayName: liveMatch.displayName,
      username: liveMatch.username,
    }
  }

  return liveMatch ?? remote ?? allPlayers.value[0] ?? null
})

const singlePlayerRecords = computed(() => {
  const player = selectedPlayer.value
  if (!player) {
    return { roundHistory: [] as PlayerRoundRecord[], pointsHistory: [] as PointsHistoryPoint[] }
  }
  const fallback = buildPlayerRecordDetails(
    player,
    overview.value?.rounds ?? [],
    overview.value?.activityFeed ?? [],
  )
  if (remoteSingleDetails.value && remoteSingleDetails.value.player?.id === player.id) {
    const remoteRounds = remoteSingleDetails.value.roundHistory
    const remotePoints = remoteSingleDetails.value.pointsHistory
    return {
      roundHistory: remoteRounds.length > 0 ? remoteRounds : fallback.roundHistory,
      pointsHistory: remotePoints.length > 0 ? remotePoints : fallback.pointsHistory,
    }
  }
  return fallback
})

async function loadSelectedPlayerDetail(playerId: string, silent = false) {
  if (!playerId) return
  if (!silent) {
    loadingSingle.value = true
  }
  try {
    remoteSingleDetails.value = await fetchPublicPlayerProfile(
      playerId,
      overview.value ?? undefined,
    )
  } catch (err) {
    reportError(err, {
      category: 'API',
      context: 'Spelerdetails ophalen',
      endpoint: `/api/public/players/${playerId}`,
      showBanner: false,
    })
    if (!silent) {
      remoteSingleDetails.value = null
    }
  } finally {
    loadingSingle.value = false
  }
}

function openSinglePlayer(playerId: string) {
  selectedPlayerId.value = playerId
  detailMode.value = 'single'
  void loadSelectedPlayerDetail(playerId)
}

function toggleBottomMode() {
  if (detailMode.value === 'list') {
    detailMode.value = 'single'
    const id = selectedPlayerId.value || allPlayers.value[0]?.id || ''
    if (id) {
      selectedPlayerId.value = id
      void loadSelectedPlayerDetail(id)
    }
  } else {
    detailMode.value = 'list'
  }
}

watch(selectedPlayerId, (newId) => {
  if (detailMode.value === 'single' && newId) {
    void loadSelectedPlayerDetail(newId)
  }
})
</script>

<template>
  <main class="container stage-page">
    <BackendStatusBanner
      :retrying="isRunning"
      :error-message="errorMessage"
      @retry="triggerNow"
      @dismiss="errorMessage = null"
    />

    <!-- Statusbalk -->
    <section class="status-strip gd-card">
      <div class="status-left">
        <span class="gd-badge gd-badge-emerald">
          <span class="live-dot" aria-hidden="true" />
          {{ isPaused ? 'Live Gepauzeerd' : 'Live Gameshow Stand' }}
        </span>
        <span class="status-meta mono">
          {{ allPlayers.length }} spelers geregistreerd
        </span>
      </div>

      <div class="status-actions">
        <button type="button" class="gd-btn gd-btn-sm" @click="togglePause">
          {{ isPaused ? 'Hervat Live' : 'Pauzeer Live' }}
        </button>
        <button type="button" class="gd-btn gd-btn-sm gd-btn-primary" :disabled="isRunning" @click="triggerNow">
          {{ isRunning ? 'Verversen...' : 'Ververs Nu' }}
        </button>
      </div>
    </section>

    <!-- BOVENAAN: Algemene Top 10 over complete breedte van de view -->
    <section class="gd-card gd-card-pad gd-card-glow top10-section">
      <div class="section-head">
        <div>
          <span class="gd-badge gd-badge-lime">Gameshow Podium</span>
          <h1>Algemene Top 10</h1>
          <p class="section-sub">
            De hoogste totaalscores over alle gespeelde games in GameDay™.
          </p>
        </div>
      </div>

      <div v-if="loading && allPlayers.length === 0" class="top10-skeleton">
        <div v-for="i in 5" :key="i" class="gd-skeleton skeleton-row" />
      </div>

      <div v-else-if="top10Players.length === 0" class="empty-box">
        Nog geen spelers op het leaderboard. Zodra spelers geactiveerd zijn verschijnt hier de Top 10!
      </div>

      <div v-else class="top10-grid">
        <button
          v-for="player in top10Players"
          :key="player.id"
          type="button"
          class="top10-card"
          :class="{
            'is-first': player.rank === 1,
            'is-second': player.rank === 2,
            'is-third': player.rank === 3,
          }"
          @click="openSinglePlayer(player.id)"
        >
          <div class="top10-rank-row">
            <span class="top10-rank mono">#{{ player.rank }}</span>
            <span class="gd-badge gd-badge-muted mono">Speler {{ player.playerNumber }}</span>
          </div>

          <div class="top10-name-wrap">
            <strong class="top10-name">{{ player.displayName }}</strong>
            <span class="top10-username">@{{ player.username }}</span>
          </div>

          <div class="top10-score mono">
            {{ player.points }} <span class="pts-unit">pt</span>
          </div>
        </button>
      </div>
    </section>

    <!-- DAARONDER: OFWEL volledige spelerlijst, OFWEL 1 specifieke speler -->
    <section class="gd-card gd-card-pad players-section">
      <template v-if="detailMode === 'list'">
        <div class="section-head">
          <div>
            <h2>Alle Spelers ({{ allPlayers.length }})</h2>
            <p class="section-sub">
              Klik op een speler om diens grafiek, game-scores en gespeelde rondes te bekijken.
            </p>
          </div>

          <div class="search-wrap">
            <input
              v-model="searchQuery"
              type="search"
              class="gd-input"
              placeholder="Zoek speler of Speler #..."
              aria-label="Zoek speler"
            />
          </div>
        </div>

        <div v-if="loading && allPlayers.length === 0" class="top10-skeleton">
          <div v-for="i in 4" :key="i" class="gd-skeleton skeleton-row" />
        </div>

        <div v-else-if="filteredPlayers.length === 0" class="empty-box">
          Geen spelers gevonden voor deze zoekopdracht.
        </div>

        <template v-else>
          <!-- Desktop / PC Tabel -->
          <div class="desktop-table-wrap">
            <table class="players-table">
              <thead>
                <tr>
                  <th>Plek</th>
                  <th>Speler ID</th>
                  <th>Naam</th>
                  <th>Leeftijd</th>
                  <th>Socials</th>
                  <th class="col-right">Totaal Punten</th>
                  <th class="col-right">Records</th>
                </tr>
              </thead>
              <tbody>
                <tr
                  v-for="player in filteredPlayers"
                  :key="player.id"
                  class="player-row"
                  @click="openSinglePlayer(player.id)"
                >
                  <td class="mono rank-cell">#{{ player.rank }}</td>
                  <td>
                    <span class="gd-badge gd-badge-muted mono">Speler {{ player.playerNumber }}</span>
                  </td>
                  <td>
                    <div class="name-cell">
                      <strong>{{ player.displayName }}</strong>
                      <span class="muted-sub">@{{ player.username }}</span>
                    </div>
                  </td>
                  <td class="mono">
                    {{ player.age ? `${player.age} jaar` : '—' }}
                  </td>
                  <td @click.stop>
                    <div v-if="formatSocialBadges(player.socials).length > 0" class="social-row">
                      <template
                        v-for="soc in formatSocialBadges(player.socials)"
                        :key="soc.key"
                      >
                        <a
                          v-if="soc.href"
                          :href="soc.href"
                          target="_blank"
                          rel="noopener noreferrer"
                          class="social-chip"
                        >
                          {{ soc.label }}
                        </a>
                        <span v-else class="social-chip" :title="soc.displayValue">
                          {{ soc.label }}: {{ soc.displayValue }}
                        </span>
                      </template>
                    </div>
                    <span v-else class="muted-sub">—</span>
                  </td>
                  <td class="col-right mono points-cell">
                    {{ player.points }} pt
                  </td>
                  <td class="col-right">
                    <button
                      type="button"
                      class="gd-btn gd-btn-sm"
                      @click.stop="openSinglePlayer(player.id)"
                    >
                      Bekijk Data
                    </button>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          <!-- Mobiele / GSM Kaarten -->
          <div class="mobile-players-list">
            <article
              v-for="player in filteredPlayers"
              :key="'m-' + player.id"
              class="mobile-player-card"
              @click="openSinglePlayer(player.id)"
            >
              <div class="mobile-player-top">
                <div class="mobile-rank-group">
                  <span class="mono rank-cell">#{{ player.rank }}</span>
                  <span class="gd-badge gd-badge-muted mono">Speler {{ player.playerNumber }}</span>
                </div>
                <strong class="mono points-cell">{{ player.points }} pt</strong>
              </div>

              <div class="name-cell">
                <strong>{{ player.displayName }}</strong>
                <span class="muted-sub">
                  @{{ player.username }}
                  <template v-if="player.age"> • {{ player.age }} jaar</template>
                </span>
              </div>

              <div
                v-if="formatSocialBadges(player.socials).length > 0"
                class="social-row"
                @click.stop
              >
                <template v-for="soc in formatSocialBadges(player.socials)" :key="soc.key">
                  <a
                    v-if="soc.href"
                    :href="soc.href"
                    target="_blank"
                    rel="noopener noreferrer"
                    class="social-chip"
                  >
                    {{ soc.label }}
                  </a>
                  <span v-else class="social-chip">{{ soc.label }}: {{ soc.displayValue }}</span>
                </template>
              </div>
            </article>
          </div>
        </template>
      </template>

      <!-- ENKELE SPELER DATA MODUS -->
      <template v-else>
        <div class="section-head">
          <div>
            <span class="gd-badge gd-badge-emerald">Spelerdossier &amp; Statistieken</span>
            <h2>
              {{ selectedPlayer ? selectedPlayer.displayName : 'Selecteer een speler' }}
            </h2>
          </div>

          <div class="single-picker">
            <label class="gd-label" for="single-player-select">Kies speler</label>
            <select id="single-player-select" v-model="selectedPlayerId" class="gd-select">
              <option v-for="p in allPlayers" :key="p.id" :value="p.id">
                #{{ p.rank }} — {{ p.displayName }} (Speler {{ p.playerNumber }})
              </option>
            </select>
          </div>
        </div>

        <div v-if="!selectedPlayer" class="empty-box">
          Geen speler geselecteerd.
        </div>

        <div v-else class="single-layout">
          <!-- Algemene spelerdata -->
          <div class="player-overview-card">
            <div class="overview-badges">
              <span class="gd-badge gd-badge-emerald mono">Plek #{{ selectedPlayer.rank }}</span>
              <span class="gd-badge gd-badge-muted mono">Speler {{ selectedPlayer.playerNumber }}</span>
              <span v-if="selectedPlayer.age" class="gd-badge gd-badge-muted mono">
                {{ selectedPlayer.age }} jaar
              </span>
            </div>

            <div class="overview-score-row">
              <div>
                <h3>{{ selectedPlayer.displayName }}</h3>
                <span class="muted-sub">@{{ selectedPlayer.username }}</span>
              </div>
              <div class="big-score mono">{{ selectedPlayer.points }} pt</div>
            </div>

            <p v-if="selectedPlayer.bio" class="player-bio">
              {{ selectedPlayer.bio }}
            </p>

            <div v-if="formatSocialBadges(selectedPlayer.socials).length > 0" class="social-row">
              <template
                v-for="soc in formatSocialBadges(selectedPlayer.socials)"
                :key="soc.key"
              >
                <a
                  v-if="soc.href"
                  :href="soc.href"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="social-chip"
                >
                  {{ soc.label }}
                </a>
                <span v-else class="social-chip">{{ soc.label }}: {{ soc.displayValue }}</span>
              </template>
            </div>

            <div
              v-if="selectedPlayer.gamePreferences && selectedPlayer.gamePreferences.length > 0"
              class="prefs-box"
            >
              <span class="gd-label">Game-voorkeuren &amp; ervaring</span>
              <div class="prefs-chips">
                <span
                  v-for="(pref, idx) in selectedPlayer.gamePreferences"
                  :key="idx"
                  class="gd-badge gd-badge-lime"
                >
                  {{ pref.game }}<template v-if="pref.level"> ({{ pref.level }})</template>
                </span>
              </div>
            </div>
          </div>

          <!-- Puntenverloop grafiek -->
          <div class="chart-card">
            <PointsChart
              :points-history="singlePlayerRecords.pointsHistory"
              title="Puntenverloop"
              :subtitle="loadingSingle ? 'Gegevens bijwerken...' : 'Cumulatieve totaalscore (startpunten, rondes & bonussen)'"
            />
          </div>

          <!-- Gespeelde rondes & punten per game -->
          <div class="rounds-history-card">
            <div class="history-head">
              <h3>Gespeelde Rondes &amp; Punten per Onderdeel ({{ singlePlayerRecords.roundHistory.length }})</h3>
            </div>

            <div v-if="singlePlayerRecords.roundHistory.length === 0" class="empty-box">
              Nog geen afzonderlijke ronde- of puntenrecords beschikbaar voor deze speler.
            </div>

            <div v-else class="history-list">
              <div
                v-for="rec in singlePlayerRecords.roundHistory"
                :key="rec.roundId + rec.roundTitle"
                class="history-row"
              >
                <div class="history-main">
                  <div class="history-badges">
                    <span v-if="rec.category" class="gd-badge gd-badge-muted">{{ rec.category }}</span>
                    <span v-if="rec.isMvp" class="gd-badge gd-badge-amber">Ronde MVP</span>
                    <span v-if="rec.rank" class="gd-badge gd-badge-lime mono">Plek #{{ rec.rank }}</span>
                  </div>
                  <strong>{{ rec.roundTitle }}</strong>
                  <span class="muted-sub">
                    <template v-if="rec.durationSeconds">
                      Duur: {{ formatDurationReadable(rec.durationSeconds) }}
                    </template>
                    <template v-else>Punten-onderdeel</template>
                    <template v-if="rec.cumulativeScore !== undefined || rec.cumulativePoints !== undefined">
                      • Totaal daarna: {{ rec.cumulativeScore ?? rec.cumulativePoints }} pt
                    </template>
                    <template v-if="rec.note"> • {{ rec.note }}</template>
                  </span>
                </div>

                <div class="history-points mono" :class="(rec.pointsDelta ?? rec.points) >= 0 ? 'is-pos' : 'is-neg'">
                  {{ formatSignedPoints(rec.pointsDelta ?? rec.points) }} pt
                </div>
              </div>
            </div>
          </div>
        </div>
      </template>

      <!-- Wisselknop onderaan -->
      <div class="bottom-switch-bar">
        <button
          type="button"
          class="gd-btn gd-btn-primary bottom-switch-btn"
          @click="toggleBottomMode"
        >
          {{
            detailMode === 'list'
              ? '📊 Wissel naar Specifieke Speler Data & Grafiek'
              : '📋 Terug naar Volledige Spelerlijst'
          }}
        </button>
      </div>
    </section>
  </main>
</template>

<style scoped>
.stage-page {
  padding-top: 1.15rem;
  padding-bottom: 3rem;
  display: flex;
  flex-direction: column;
  gap: 1.2rem;
}

.status-strip {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  padding: 0.7rem 1rem;
  flex-wrap: wrap;
}

.status-left,
.status-actions {
  display: flex;
  align-items: center;
  gap: 0.6rem;
  flex-wrap: wrap;
}

.status-meta {
  font-size: 0.84rem;
  color: var(--text-secondary);
}

.section-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 1rem;
  flex-wrap: wrap;
  margin-bottom: 1rem;
}

.section-head h1 {
  margin-top: 0.35rem;
  font-size: clamp(1.5rem, 3vw, 2.05rem);
}

.section-head h2 {
  margin-top: 0.2rem;
  font-size: clamp(1.25rem, 2.4vw, 1.6rem);
}

.section-sub {
  color: var(--text-secondary);
  font-size: 0.9rem;
  margin-top: 0.25rem;
}

.top10-skeleton {
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
}

.skeleton-row {
  height: 48px;
}

.empty-box {
  padding: 1.2rem;
  border-radius: var(--radius-md);
  border: 1px dashed var(--border-subtle);
  color: var(--text-secondary);
  font-size: 0.92rem;
  text-align: center;
}

/* Top 10 Gameshow Grid over volledige breedte van de container */
.top10-grid {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 0.75rem;
}

@media (max-width: 1120px) {
  .top10-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 540px) {
  .top10-grid {
    grid-template-columns: 1fr;
  }
}

.top10-card {
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 0.55rem;
  padding: 0.95rem 1rem;
  border-radius: var(--radius-md);
  background: var(--bg-input);
  border: 1px solid var(--border-subtle);
  text-align: left;
  transition: transform 0.14s ease, border-color 0.14s ease, box-shadow 0.14s ease;
}

.top10-card:hover {
  transform: translateY(-2px);
  border-color: var(--accent-primary);
  box-shadow: var(--shadow-card);
}

.top10-card.is-first {
  background: var(--badge-emerald-bg);
  border-color: var(--accent-primary);
  box-shadow: var(--shadow-glow-emerald);
}

.top10-card.is-second {
  border-color: var(--border-strong);
}

.top10-card.is-third {
  border-color: var(--badge-amber-border);
}

.top10-rank-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.4rem;
}

.top10-rank {
  font-weight: 800;
  font-size: 1.15rem;
  color: var(--accent-primary);
}

.top10-name-wrap {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.top10-name {
  font-size: 1rem;
  color: var(--text-primary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.top10-username {
  font-size: 0.78rem;
  color: var(--text-secondary);
}

.top10-score {
  font-size: 1.35rem;
  font-weight: 800;
  color: var(--text-primary);
}

.pts-unit {
  font-size: 0.8rem;
  color: var(--text-secondary);
}

/* Search & Table */
.search-wrap {
  width: 260px;
  max-width: 100%;
}

.desktop-table-wrap {
  overflow-x: auto;
}

.players-table {
  width: 100%;
  border-collapse: collapse;
}

.players-table th {
  text-align: left;
  font-size: 0.75rem;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: var(--text-secondary);
  padding: 0.7rem 0.75rem;
  border-bottom: 1px solid var(--border-subtle);
}

.players-table td {
  padding: 0.8rem 0.75rem;
  border-bottom: 1px solid var(--border-subtle);
  vertical-align: middle;
}

.player-row {
  cursor: pointer;
  transition: background-color 0.14s ease;
}

.player-row:hover {
  background: var(--bg-elevated);
}

.col-right {
  text-align: right;
}

.rank-cell {
  font-weight: 800;
  color: var(--accent-primary);
  font-size: 1rem;
}

.name-cell {
  display: flex;
  flex-direction: column;
  gap: 0.1rem;
}

.muted-sub {
  font-size: 0.8rem;
  color: var(--text-secondary);
}

.points-cell {
  font-weight: 800;
  font-size: 1.02rem;
  color: var(--accent-primary);
}

.social-row {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;
}

.social-chip {
  display: inline-flex;
  align-items: center;
  padding: 0.2rem 0.55rem;
  border-radius: 999px;
  font-size: 0.74rem;
  font-weight: 600;
  background: var(--bg-elevated);
  border: 1px solid var(--border-subtle);
  color: var(--text-primary);
}

a.social-chip:hover {
  border-color: var(--accent-primary);
  color: var(--accent-primary);
}

.mobile-players-list {
  display: none;
  flex-direction: column;
  gap: 0.65rem;
}

.mobile-player-card {
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
  padding: 0.9rem;
  border-radius: var(--radius-md);
  background: var(--bg-input);
  border: 1px solid var(--border-subtle);
  cursor: pointer;
}

.mobile-player-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
}

.mobile-rank-group {
  display: flex;
  align-items: center;
  gap: 0.45rem;
}

@media (max-width: 820px) {
  .desktop-table-wrap {
    display: none;
  }
  .mobile-players-list {
    display: flex;
  }
}

/* Single player mode */
.single-picker {
  min-width: 240px;
  max-width: 100%;
}

.single-layout {
  display: grid;
  grid-template-columns: 1fr 1.4fr;
  gap: 1.15rem;
}

.rounds-history-card {
  grid-column: 1 / -1;
}

@media (max-width: 900px) {
  .single-layout {
    grid-template-columns: 1fr;
  }
}

.player-overview-card,
.chart-card,
.rounds-history-card {
  padding: 1rem;
  border-radius: var(--radius-md);
  background: var(--bg-input);
  border: 1px solid var(--border-subtle);
  display: flex;
  flex-direction: column;
  gap: 0.85rem;
}

.overview-badges {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
}

.overview-score-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
}

.big-score {
  font-size: 1.7rem;
  font-weight: 800;
  color: var(--accent-primary);
}

.player-bio {
  font-size: 0.9rem;
  color: var(--text-secondary);
  line-height: 1.5;
}

.prefs-box {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
}

.prefs-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
}

.history-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.history-list {
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
}

.history-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  padding: 0.75rem 0.9rem;
  border-radius: var(--radius-sm);
  background: var(--bg-card);
  border: 1px solid var(--border-subtle);
  flex-wrap: wrap;
}

.history-main {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
}

.history-badges {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;
}

.history-points {
  font-weight: 800;
  font-size: 1.05rem;
}

.history-points.is-pos {
  color: var(--accent-primary);
}

.history-points.is-neg {
  color: var(--accent-amber);
}

.bottom-switch-bar {
  margin-top: 1.35rem;
  padding-top: 1rem;
  border-top: 1px solid var(--border-subtle);
  display: flex;
  justify-content: center;
}

.bottom-switch-btn {
  width: 100%;
  max-width: 440px;
}
</style>
