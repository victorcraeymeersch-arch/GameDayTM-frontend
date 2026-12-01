<script setup lang="ts">
import type { ActivityItem } from '@/types/gameday'
import { formatMonopolyCash, formatRelativeTime, formatSignedPoints } from '@/utils/formatters'

defineProps<{
  items: ActivityItem[]
  loading?: boolean
}>()

function badgeConfig(item: ActivityItem): { label: string; className: string } {
  if (item.isSabotage || item.type === 'SABOTAGE') {
    return { label: 'SABOTAGE', className: 'gd-badge-amber' }
  }
  if (item.type === 'POWERUP') {
    return { label: 'POWERUP', className: 'gd-badge-lime' }
  }
  if (item.type === 'MONOPOLY') {
    return { label: 'MONOPOLY', className: 'gd-badge-amber' }
  }
  if (item.type === 'ROUND') {
    return { label: 'RONDE', className: 'gd-badge-emerald' }
  }
  if (item.type === 'MISSION') {
    return { label: 'OPDRACHT', className: 'gd-badge-lime' }
  }
  return { label: 'PUNTEN', className: 'gd-badge-emerald' }
}

function rowToneClass(item: ActivityItem): string {
  if (item.isSabotage || item.type === 'SABOTAGE') return 'tone-sabotage'
  if (item.type === 'POWERUP') return 'tone-powerup'
  if (item.type === 'MONOPOLY') return 'tone-monopoly'
  if (item.type === 'ROUND') return 'tone-round'
  return 'tone-default'
}
</script>

<template>
  <section class="gd-card gd-card-pad feed-card">
    <div class="section-head">
      <div>
        <h2 class="section-title">Live Activity Feed</h2>
        <p class="section-sub">Recente scores, Monopoly-mutaties & powerups</p>
      </div>
    </div>

    <div v-if="loading && items.length === 0" class="empty-box">
      <span class="gd-spinner" />
      <span>Activity feed laden...</span>
    </div>

    <div v-else-if="items.length === 0" class="empty-box">
      Nog geen live events geregistreerd.
    </div>

    <ul v-else class="feed-list">
      <li
        v-for="item in items"
        :key="item.id"
        class="feed-item"
        :class="rowToneClass(item)"
      >
        <div class="feed-item-top">
          <div class="feed-badges">
            <span class="gd-badge" :class="badgeConfig(item).className">
              {{ badgeConfig(item).label }}
            </span>
            <span v-if="item.powerupName" class="powerup-name">
              {{ item.powerupName }}
            </span>
          </div>

          <span class="feed-time mono">{{ formatRelativeTime(item.createdAt) }}</span>
        </div>

        <p class="feed-message">
          <strong v-if="item.playerName" class="feed-player">{{ item.playerName }} — </strong>
          {{ item.message }}
        </p>

        <div
          v-if="(item.deltaPoints !== undefined && item.deltaPoints !== null && item.deltaPoints !== 0) || (item.deltaMonopoly !== undefined && item.deltaMonopoly !== null && item.deltaMonopoly !== 0)"
          class="feed-deltas"
        >
          <span
            v-if="item.deltaPoints !== undefined && item.deltaPoints !== null && item.deltaPoints !== 0"
            class="gd-badge mono"
            :class="item.deltaPoints > 0 ? 'gd-badge-lime' : 'gd-badge-danger'"
          >
            {{ formatSignedPoints(item.deltaPoints) }} ptn
          </span>

          <span
            v-if="item.deltaMonopoly !== undefined && item.deltaMonopoly !== null && item.deltaMonopoly !== 0"
            class="gd-badge gd-badge-amber mono"
          >
            {{ item.deltaMonopoly > 0 ? '+' : '' }}{{ formatMonopolyCash(item.deltaMonopoly) }}
          </span>
        </div>
      </li>
    </ul>
  </section>
</template>

<style scoped>
.feed-card {
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

.section-title {
  font-size: 1.25rem;
}

.section-sub {
  font-size: 0.85rem;
  color: var(--text-secondary);
  margin-top: 0.15rem;
}

.empty-box {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.65rem;
  padding: 2.2rem 1rem;
  color: var(--text-secondary);
  border: 1px dashed var(--border-subtle);
  border-radius: var(--radius-md);
}

.feed-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0.65rem;
  max-height: 640px;
  overflow-y: auto;
  padding-right: 0.2rem;
}

.feed-item {
  padding: 0.82rem 0.95rem;
  border-radius: var(--radius-md);
  background: rgba(11, 19, 16, 0.55);
  border: 1px solid var(--border-subtle);
  border-left-width: 3px;
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
}

.feed-item.tone-sabotage {
  background: rgba(245, 158, 11, 0.09);
  border-color: rgba(245, 158, 11, 0.35);
  border-left-color: var(--accent-amber);
}

.feed-item.tone-powerup {
  background: rgba(163, 230, 53, 0.08);
  border-color: rgba(163, 230, 53, 0.3);
  border-left-color: var(--accent-lime);
}

.feed-item.tone-monopoly {
  border-left-color: var(--accent-amber);
}

.feed-item.tone-round {
  border-left-color: var(--accent-primary);
}

.feed-item.tone-default {
  border-left-color: var(--border-strong);
}

.feed-item-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
}

.feed-badges {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  flex-wrap: wrap;
}

.powerup-name {
  font-weight: 700;
  font-size: 0.84rem;
  color: var(--text-primary);
}

.feed-time {
  font-size: 0.75rem;
  color: var(--text-secondary);
  white-space: nowrap;
}

.feed-message {
  font-size: 0.91rem;
  color: var(--text-primary);
  line-height: 1.42;
}

.feed-player {
  color: #fff;
}

.feed-deltas {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
}
</style>
