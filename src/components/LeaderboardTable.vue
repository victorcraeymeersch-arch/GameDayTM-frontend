<script setup lang="ts">
import type { LeaderboardPlayer } from '@/types/gameday'
import { formatSignedPoints } from '@/utils/formatters'

defineProps<{
  players: LeaderboardPlayer[]
  currentUserId?: string | null
  loading?: boolean
  errorMessage?: string | null
  title?: string
}>()

function rankClass(rank: number): string {
  if (rank === 1) return 'rank-1'
  if (rank === 2) return 'rank-2'
  if (rank === 3) return 'rank-3'
  return 'rank-other'
}

function rankLabel(rank: number): string {
  return `${rank}e`
}

function rankMovement(player: LeaderboardPlayer): { text: string; cls: string } | null {
  if (player.previousRank && player.previousRank !== player.rank) {
    const diff = player.previousRank - player.rank
    if (diff > 0) return { text: `▲ +${diff}`, cls: 'trend-up' }
    return { text: `▼ ${diff}`, cls: 'trend-down' }
  }
  if (player.trendDelta && player.trendDelta !== 0) {
    return {
      text: `${formatSignedPoints(player.trendDelta)} ptn`,
      cls: player.trendDelta > 0 ? 'trend-up' : 'trend-down',
    }
  }
  return null
}
</script>

<template>
  <section class="gd-card gd-card-pad leaderboard-card">
    <div class="section-head">
      <div>
        <h2 class="section-title">{{ title || 'Hoofd-Leaderboard (Totale Punten)' }}</h2>
        <p class="section-sub">
          <template v-if="loading && players.length === 0">
            Klassement wordt opgehaald...
          </template>
          <template v-else>
            {{ players.length }} {{ players.length === 1 ? 'speler' : 'spelers' }} in het algemeen klassement
          </template>
        </p>
      </div>
      <span class="gd-badge gd-badge-emerald">1e / 2e / 3e Ranking</span>
    </div>

    <div v-if="loading && players.length === 0" class="skeleton-list" aria-busy="true">
      <div v-for="idx in 4" :key="idx" class="skeleton-row">
        <div class="gd-skeleton skel-rank" />
        <div class="skel-player">
          <div class="gd-skeleton skel-name" />
          <div class="gd-skeleton skel-sub" />
        </div>
        <div class="gd-skeleton skel-pts" />
      </div>
    </div>

    <div v-else-if="errorMessage && players.length === 0" class="empty-box empty-error">
      <strong>Scoreboard tijdelijk niet beschikbaar</strong>
      <span>{{ errorMessage }}</span>
    </div>

    <div v-else-if="players.length === 0" class="empty-box">
      Nog geen spelers gevonden op het scoreboard.
    </div>

    <div v-else class="board-list" role="table" aria-label="Hoofd-Leaderboard">
      <div class="board-head" role="row">
        <span role="columnheader">Rank</span>
        <span role="columnheader">Speler</span>
        <span role="columnheader" class="col-right">Trend / Ronde</span>
        <span role="columnheader" class="col-right">Totaal Punten</span>
      </div>

      <div
        v-for="player in players"
        :key="player.id"
        class="board-row"
        :class="[
          rankClass(player.rank),
          {
            'is-self': currentUserId && player.id === currentUserId,
          },
        ]"
        role="row"
      >
        <div class="cell-rank" role="cell">
          <span class="rank-pill mono" :class="rankClass(player.rank)">
            {{ rankLabel(player.rank) }}
          </span>
        </div>

        <div class="cell-player" role="cell">
          <div class="player-name-line">
            <span class="player-name">{{ player.displayName || player.username }}</span>
            <span
              v-if="currentUserId && player.id === currentUserId"
              class="gd-badge gd-badge-emerald"
            >
              Jij
            </span>
          </div>
          <div class="player-meta-line">
            <span class="player-handle">@{{ player.username }}</span>
            <template v-if="player.activePowerups && player.activePowerups.length > 0">
              <span
                v-for="pw in player.activePowerups"
                :key="pw.id"
                class="gd-badge"
                :class="pw.isSabotage ? 'gd-badge-amber' : 'gd-badge-lime'"
                :title="pw.description"
              >
                {{ pw.isSabotage ? 'SABOTAGE:' : 'BOOST:' }} {{ pw.name }}
              </span>
            </template>
          </div>
        </div>

        <div class="cell-trend col-right" role="cell">
          <span
            v-if="rankMovement(player)"
            class="trend-pill mono"
            :class="rankMovement(player)?.cls"
          >
            {{ rankMovement(player)?.text }}
          </span>
          <span
            v-else-if="(player.activeRoundPoints ?? player.roundPoints) !== null && (player.activeRoundPoints ?? player.roundPoints) !== undefined && (player.activeRoundPoints ?? player.roundPoints) !== 0"
            class="trend-pill mono trend-up"
          >
            {{ formatSignedPoints(player.activeRoundPoints ?? player.roundPoints) }} ronde
          </span>
          <span v-else class="trend-flat">—</span>
        </div>

        <div class="cell-points col-right" role="cell">
          <span class="points-value mono">{{ player.points }}</span>
          <span class="points-unit">ptn</span>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
.leaderboard-card {
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

.section-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  flex-wrap: wrap;
}

.section-title {
  font-size: 1.25rem;
}

.section-sub {
  font-size: 0.85rem;
  color: var(--text-secondary);
  margin-top: 0.15rem;
}

.skeleton-list {
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
}

.skeleton-row {
  display: grid;
  grid-template-columns: 46px minmax(0, 1fr) 72px;
  gap: 0.75rem;
  align-items: center;
  padding: 0.82rem 0.9rem;
  border-radius: var(--radius-md);
  background: var(--bg-main);
  border: 1px solid var(--border-subtle);
}

.skel-rank {
  width: 38px;
  height: 34px;
  border-radius: 10px;
}

.skel-player {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
}

.skel-name {
  width: 55%;
  height: 16px;
}

.skel-sub {
  width: 32%;
  height: 12px;
}

.skel-pts {
  width: 58px;
  height: 24px;
  justify-self: end;
}

.empty-box {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
  gap: 0.45rem;
  padding: 2.2rem 1rem;
  color: var(--text-secondary);
  border: 1px dashed var(--border-subtle);
  border-radius: var(--radius-md);
}

.empty-error {
  border-color: #fcd34d;
  background: #fffbeb;
  color: #92400e;
}

.board-list {
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
}

.board-head {
  display: grid;
  grid-template-columns: 60px minmax(0, 1fr) 115px 104px;
  gap: 0.75rem;
  padding: 0 0.9rem 0.25rem;
  font-size: 0.73rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: var(--text-secondary);
}

.board-row {
  display: grid;
  grid-template-columns: 60px minmax(0, 1fr) 115px 104px;
  gap: 0.75rem;
  align-items: center;
  padding: 0.85rem 0.95rem;
  border-radius: var(--radius-md);
  background: #fafdfb;
  border: 1px solid var(--border-subtle);
  transition: transform 0.15s ease, border-color 0.15s ease, background-color 0.15s ease;
}

.board-row:hover {
  background: var(--bg-card-hover);
  border-color: var(--border-mint);
}

.board-row.rank-1 {
  background: linear-gradient(90deg, #dcfce7 0%, #ffffff 72%);
  border-color: #4ade80;
  box-shadow: 0 4px 14px rgba(22, 163, 74, 0.1);
}

.board-row.rank-2 {
  background: linear-gradient(90deg, #ecfdf5 0%, #ffffff 72%);
  border-color: #86efac;
}

.board-row.rank-3 {
  background: linear-gradient(90deg, #f7fee7 0%, #ffffff 72%);
  border-color: #bef264;
}

.board-row.is-self {
  box-shadow: inset 0 0 0 2px rgba(5, 150, 105, 0.45);
}

.rank-pill {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 40px;
  height: 34px;
  padding: 0 0.45rem;
  border-radius: 10px;
  font-weight: 800;
  font-size: 0.9rem;
  background: #f3fbf6;
  border: 1px solid var(--border-subtle);
  color: var(--text-secondary);
}

.rank-pill.rank-1 {
  background: #059669;
  border-color: #059669;
  color: #ffffff;
}

.rank-pill.rank-2 {
  background: #10b981;
  border-color: #10b981;
  color: #ffffff;
}

.rank-pill.rank-3 {
  background: #65a30d;
  border-color: #65a30d;
  color: #ffffff;
}

.cell-player {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
}

.player-name-line {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  flex-wrap: wrap;
}

.player-name {
  font-weight: 700;
  font-size: 1.02rem;
  color: var(--text-primary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.player-meta-line {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  flex-wrap: wrap;
}

.player-handle {
  font-size: 0.78rem;
  color: var(--text-secondary);
}

.col-right {
  text-align: right;
  justify-self: end;
}

.trend-pill {
  display: inline-flex;
  align-items: center;
  padding: 0.2rem 0.5rem;
  border-radius: 999px;
  font-size: 0.75rem;
  font-weight: 700;
}

.trend-up {
  background: #dcfce7;
  color: #15803d;
}

.trend-down {
  background: #fee2e2;
  color: #b91c1c;
}

.trend-flat {
  color: var(--text-secondary);
  opacity: 0.6;
}

.cell-points {
  display: inline-flex;
  align-items: baseline;
  gap: 0.25rem;
}

.points-value {
  font-size: 1.35rem;
  font-weight: 800;
  color: var(--accent-primary);
}

.points-unit {
  font-size: 0.75rem;
  color: var(--text-secondary);
  font-weight: 600;
}

@media (max-width: 680px) {
  .board-head {
    display: none;
  }

  .board-row {
    grid-template-columns: 46px minmax(0, 1fr) auto;
    grid-template-areas:
      'rank player points'
      'rank trend points';
    gap: 0.3rem 0.65rem;
  }

  .cell-rank {
    grid-area: rank;
  }

  .cell-player {
    grid-area: player;
  }

  .cell-trend {
    grid-area: trend;
    justify-self: start;
    text-align: left;
  }

  .cell-points {
    grid-area: points;
  }
}
</style>
