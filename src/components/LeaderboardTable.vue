<script setup lang="ts">
import type { LeaderboardPlayer } from '@/types/gameday'
import { formatMonopolyCash } from '@/utils/formatters'

defineProps<{
  players: LeaderboardPlayer[]
  highlightMonopoly?: boolean
  currentUserId?: string | null
  loading?: boolean
  errorMessage?: string | null
}>()

function rankClass(rank: number): string {
  if (rank === 1) return 'rank-1'
  if (rank === 2) return 'rank-2'
  if (rank === 3) return 'rank-3'
  return 'rank-other'
}

function rankMedal(rank: number): string {
  if (rank === 1) return '1'
  if (rank === 2) return '2'
  if (rank === 3) return '3'
  return String(rank)
}
</script>

<template>
  <section class="gd-card gd-card-pad leaderboard-card">
    <div class="section-head">
      <div>
        <h2 class="section-title">Live Leaderboard</h2>
        <p class="section-sub">
          <template v-if="loading && players.length === 0">
            Klassement wordt opgehaald...
          </template>
          <template v-else>
            {{ players.length }} {{ players.length === 1 ? 'speler' : 'spelers' }} in het klassement
          </template>
        </p>
      </div>
      <span v-if="highlightMonopoly" class="gd-badge gd-badge-amber">
        Monopoly Cash Actief
      </span>
    </div>

    <div v-if="loading && players.length === 0" class="skeleton-list" aria-busy="true">
      <div v-for="idx in 4" :key="idx" class="skeleton-row">
        <div class="gd-skeleton skel-rank" />
        <div class="skel-player">
          <div class="gd-skeleton skel-name" />
          <div class="gd-skeleton skel-sub" />
        </div>
        <div class="gd-skeleton skel-cash" />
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

    <div v-else class="board-list" role="table" aria-label="Leaderboard">
      <div class="board-head" role="row">
        <span role="columnheader">#</span>
        <span role="columnheader">Speler</span>
        <span role="columnheader" class="col-right">Monopoly Cash</span>
        <span role="columnheader" class="col-right">Punten</span>
      </div>

      <div
        v-for="player in players"
        :key="player.id"
        class="board-row"
        :class="[
          rankClass(player.rank),
          {
            'is-self': currentUserId && player.id === currentUserId,
            'monopoly-focus': highlightMonopoly,
          },
        ]"
        role="row"
      >
        <div class="cell-rank" role="cell">
          <span class="rank-pill mono" :class="rankClass(player.rank)">
            {{ rankMedal(player.rank) }}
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

        <div class="cell-cash col-right" role="cell">
          <span
            class="cash-pill mono"
            :class="{ 'cash-pill-focus': highlightMonopoly }"
          >
            {{ formatMonopolyCash(player.monopolyCash) }}
          </span>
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
  grid-template-columns: 40px minmax(0, 1fr) 92px 64px;
  gap: 0.75rem;
  align-items: center;
  padding: 0.82rem 0.9rem;
  border-radius: var(--radius-md);
  background: rgba(11, 19, 16, 0.55);
  border: 1px solid var(--border-subtle);
}

.skel-rank {
  width: 34px;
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

.skel-cash {
  width: 84px;
  height: 26px;
}

.skel-pts {
  width: 52px;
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
  border-color: rgba(245, 158, 11, 0.4);
  color: #fde68a;
}

.board-list {
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
}

.board-head {
  display: grid;
  grid-template-columns: 52px minmax(0, 1fr) 136px 104px;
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
  grid-template-columns: 52px minmax(0, 1fr) 136px 104px;
  gap: 0.75rem;
  align-items: center;
  padding: 0.82rem 0.9rem;
  border-radius: var(--radius-md);
  background: rgba(11, 19, 16, 0.55);
  border: 1px solid var(--border-subtle);
  transition: transform 0.15s ease, border-color 0.15s ease, background-color 0.15s ease;
}

.board-row:hover {
  background: rgba(23, 42, 35, 0.75);
  border-color: var(--border-strong);
}

.board-row.rank-1 {
  background: linear-gradient(90deg, rgba(163, 230, 53, 0.12) 0%, rgba(11, 19, 16, 0.65) 60%);
  border-color: rgba(163, 230, 53, 0.45);
}

.board-row.rank-2 {
  background: linear-gradient(90deg, rgba(16, 185, 129, 0.1) 0%, rgba(11, 19, 16, 0.65) 60%);
  border-color: rgba(16, 185, 129, 0.38);
}

.board-row.rank-3 {
  background: linear-gradient(90deg, rgba(245, 158, 11, 0.1) 0%, rgba(11, 19, 16, 0.65) 60%);
  border-color: rgba(245, 158, 11, 0.35);
}

.board-row.is-self {
  box-shadow: inset 0 0 0 1px rgba(16, 185, 129, 0.55);
}

.rank-pill {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 34px;
  height: 34px;
  border-radius: 10px;
  font-weight: 700;
  font-size: 0.95rem;
  background: var(--bg-card);
  border: 1px solid var(--border-subtle);
  color: var(--text-secondary);
}

.rank-pill.rank-1 {
  background: rgba(163, 230, 53, 0.2);
  border-color: var(--accent-lime);
  color: var(--accent-lime);
}

.rank-pill.rank-2 {
  background: rgba(16, 185, 129, 0.2);
  border-color: var(--accent-primary);
  color: #34d399;
}

.rank-pill.rank-3 {
  background: rgba(245, 158, 11, 0.2);
  border-color: var(--accent-amber);
  color: #fbbf24;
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
  font-size: 1rem;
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

.cash-pill {
  display: inline-flex;
  align-items: center;
  padding: 0.28rem 0.62rem;
  border-radius: 8px;
  font-size: 0.86rem;
  font-weight: 700;
  background: rgba(245, 158, 11, 0.1);
  border: 1px solid rgba(245, 158, 11, 0.25);
  color: #fbbf24;
}

.cash-pill-focus {
  background: rgba(245, 158, 11, 0.2);
  border-color: rgba(245, 158, 11, 0.6);
  box-shadow: 0 0 12px rgba(245, 158, 11, 0.15);
  font-size: 0.94rem;
}

.cell-points {
  display: inline-flex;
  align-items: baseline;
  gap: 0.25rem;
}

.points-value {
  font-size: 1.3rem;
  font-weight: 700;
  color: var(--accent-lime);
}

.points-unit {
  font-size: 0.75rem;
  color: var(--text-secondary);
}

@media (max-width: 680px) {
  .board-head {
    display: none;
  }

  .board-row {
    grid-template-columns: 40px minmax(0, 1fr) auto;
    grid-template-areas:
      'rank player points'
      'rank cash points';
    gap: 0.35rem 0.65rem;
  }

  .cell-rank {
    grid-area: rank;
  }

  .cell-player {
    grid-area: player;
  }

  .cell-cash {
    grid-area: cash;
    justify-self: start;
    text-align: left;
  }

  .cell-points {
    grid-area: points;
  }
}
</style>
