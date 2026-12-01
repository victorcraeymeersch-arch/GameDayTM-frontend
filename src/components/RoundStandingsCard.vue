<script setup lang="ts">
import type { Round, RoundStandingEntry } from '@/types/gameday'

defineProps<{
  round: Round | null
  standings: RoundStandingEntry[]
  loading?: boolean
}>()
</script>

<template>
  <section class="gd-card gd-card-pad round-standings-card">
    <div class="section-head">
      <div>
        <h2 class="section-title">Ronde-Tussenstand</h2>
        <p class="section-sub">
          <template v-if="round">
            Stand voor <strong>{{ round.title }}</strong>
          </template>
          <template v-else>
            Game-specifieke scores zodra een ronde actief is
          </template>
        </p>
      </div>
      <span v-if="round" class="gd-badge gd-badge-lime">{{ round.status }}</span>
    </div>

    <div v-if="loading && standings.length === 0" class="skeleton-rows">
      <div v-for="idx in 3" :key="idx" class="gd-skeleton skel-row" />
    </div>

    <div v-else-if="standings.length === 0" class="empty-box">
      Nog geen aparte ronde-scores geregistreerd voor deze ronde. Zodra spelers scoren of insturen verschijnt hier de live game-stand.
    </div>

    <ol v-else class="standings-list">
      <li
        v-for="entry in standings"
        :key="entry.userId + '-' + entry.rank"
        class="standing-row"
        :class="{ 'is-leader': entry.rank === 1 }"
      >
        <div class="standing-left">
          <span class="standing-rank mono" :class="{ 'is-first': entry.rank === 1 }">
            #{{ entry.rank }}
          </span>
          <div class="standing-info">
            <span class="standing-name">{{ entry.displayName || entry.username || 'Speler' }}</span>
            <span v-if="entry.note || entry.metricLabel" class="standing-note">
              {{ entry.metricLabel || entry.note }}
            </span>
          </div>
        </div>

        <div class="standing-right">
          <span v-if="entry.status" class="gd-badge gd-badge-muted">{{ entry.status }}</span>
          <span class="standing-score mono">{{ entry.score }} ptn</span>
        </div>
      </li>
    </ol>
  </section>
</template>

<style scoped>
.round-standings-card {
  display: flex;
  flex-direction: column;
  gap: 0.9rem;
}

.section-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.75rem;
}

.section-title {
  font-size: 1.15rem;
}

.section-sub {
  font-size: 0.84rem;
  color: var(--text-secondary);
  margin-top: 0.15rem;
}

.skeleton-rows {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.skel-row {
  height: 44px;
}

.empty-box {
  padding: 1.2rem;
  border-radius: var(--radius-md);
  border: 1px dashed var(--border-subtle);
  color: var(--text-secondary);
  font-size: 0.88rem;
  text-align: center;
}

.standings-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0.48rem;
}

.standing-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  padding: 0.65rem 0.85rem;
  border-radius: var(--radius-md);
  background: #fafdfb;
  border: 1px solid var(--border-subtle);
}

.standing-row.is-leader {
  background: #ecfdf3;
  border-color: #86efac;
}

.standing-left {
  display: flex;
  align-items: center;
  gap: 0.65rem;
  min-width: 0;
}

.standing-rank {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 32px;
  height: 28px;
  border-radius: 8px;
  background: #f3fbf6;
  border: 1px solid var(--border-subtle);
  font-size: 0.8rem;
  font-weight: 700;
  color: var(--text-secondary);
}

.standing-rank.is-first {
  background: #059669;
  border-color: #059669;
  color: #ffffff;
}

.standing-info {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.standing-name {
  font-weight: 700;
  font-size: 0.94rem;
}

.standing-note {
  font-size: 0.78rem;
  color: var(--text-secondary);
}

.standing-right {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  flex-shrink: 0;
}

.standing-score {
  font-weight: 800;
  color: var(--accent-primary);
}
</style>
