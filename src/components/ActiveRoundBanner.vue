<script setup lang="ts">
import { computed } from 'vue'
import { RouterLink } from 'vue-router'
import RoundTimerBadge from '@/components/RoundTimerBadge.vue'
import { getRoundCategoryConfig } from '@/config/gameModules'
import type { Round } from '@/types/gameday'
import { formatBuiltInType, isInteractiveBuiltIn } from '@/utils/formatters'
import { sanitizeSafeUrl } from '@/utils/urlSafety'

const props = defineProps<{
  round: Round | null
  upcomingRound?: Round | null
  showDashboardLink?: boolean
  showSpectatorLink?: boolean
  loading?: boolean
}>()

const hasBuiltIn = computed(() => isInteractiveBuiltIn(props.round?.builtInType))
const categoryConfig = computed(() => getRoundCategoryConfig(props.round?.category))
const safeExternalUrl = computed(() => sanitizeSafeUrl(props.round?.externalUrl))
</script>

<template>
  <section
    class="gd-card gd-card-pad stage-banner"
    :class="round ? 'gd-card-glow' : ''"
  >
    <template v-if="loading && !round">
      <div class="skeleton-banner">
        <div class="skeleton-badges">
          <div class="gd-skeleton skel-pill" />
          <div class="gd-skeleton skel-pill" />
        </div>
        <div class="gd-skeleton skel-title" />
        <div class="gd-skeleton skel-line" />
        <div class="gd-skeleton skel-line short" />
      </div>
    </template>

    <template v-else-if="round">
      <div class="banner-top">
        <div class="banner-badges">
          <span class="gd-badge gd-badge-emerald">
            <span class="live-dot" aria-hidden="true" />
            {{ round.status === 'ACTIVE' ? 'Actieve Ronde' : round.status }}
          </span>
          <span class="gd-badge" :class="categoryConfig.badgeClass">
            {{ round.category }}
          </span>
          <span v-if="hasBuiltIn" class="gd-badge gd-badge-muted">
            Ingebouwd: {{ formatBuiltInType(round.builtInType) }}
          </span>
          <RoundTimerBadge :round="round" />
        </div>
      </div>

      <div class="banner-body">
        <div class="banner-copy">
          <h1 class="banner-title">{{ round.title }}</h1>
          <p v-if="round.description" class="banner-desc">{{ round.description }}</p>

          <div v-if="round.scenarioPrompt" class="scenario-box">
            <div class="scenario-label">Scenario / Opdracht</div>
            <p class="scenario-text">{{ round.scenarioPrompt }}</p>
          </div>

          <div v-if="round.rules" class="rules-line">
            <strong>Regels:</strong> {{ round.rules }}
          </div>
        </div>

        <div class="banner-actions">
          <a
            v-if="safeExternalUrl"
            :href="safeExternalUrl"
            target="_blank"
            rel="noopener noreferrer"
            class="gd-btn gd-btn-primary banner-cta"
          >
            Open Externe Game
            <span aria-hidden="true">↗</span>
          </a>

          <RouterLink
            v-if="hasBuiltIn && showDashboardLink !== false"
            to="/speler"
            class="gd-btn gd-btn-lime banner-cta"
          >
            Speel in Spelersdashboard →
          </RouterLink>

          <RouterLink
            v-if="showSpectatorLink !== false"
            :to="`/game/${encodeURIComponent(round.id)}`"
            class="gd-btn banner-cta"
          >
            Kijk-View Openen
          </RouterLink>
        </div>
      </div>
    </template>

    <template v-else>
      <div class="banner-idle">
        <div>
          <span class="gd-badge gd-badge-muted">Tussen rondes</span>
          <h1 class="banner-title idle-title">Wachten op volgende GameDay™ ronde...</h1>
          <p class="banner-desc">
            De host zet zo de volgende game of challenge live op het podium.
          </p>
        </div>

        <div v-if="upcomingRound" class="upcoming-chip">
          <span class="gd-label">Hierna op het programma</span>
          <strong>{{ upcomingRound.title }}</strong>
          <span class="gd-badge gd-badge-muted">{{ upcomingRound.category }}</span>
        </div>
      </div>
    </template>
  </section>
</template>

<style scoped>
.stage-banner {
  position: relative;
  overflow: hidden;
  background:
    radial-gradient(circle at 100% 0%, rgba(16, 185, 129, 0.14), transparent 52%),
    linear-gradient(160deg, #ffffff 0%, #f1fcf5 100%);
}

.skeleton-banner {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}

.skeleton-badges {
  display: flex;
  gap: 0.5rem;
}

.skel-pill {
  width: 110px;
  height: 24px;
  border-radius: 999px;
}

.skel-title {
  width: min(440px, 80%);
  height: 34px;
}

.skel-line {
  width: min(620px, 95%);
  height: 16px;
}

.skel-line.short {
  width: min(360px, 65%);
}

.banner-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  margin-bottom: 0.9rem;
}

.banner-badges {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}

.banner-body {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 1.5rem;
  flex-wrap: wrap;
}

.banner-copy {
  flex: 1 1 520px;
  display: flex;
  flex-direction: column;
  gap: 0.7rem;
}

.banner-title {
  font-size: clamp(1.5rem, 3vw, 2.25rem);
  line-height: 1.12;
  color: var(--text-primary);
}

.idle-title {
  margin-top: 0.65rem;
  font-size: clamp(1.25rem, 2.5vw, 1.75rem);
}

.banner-desc {
  color: var(--text-secondary);
  font-size: 1rem;
  max-width: 72ch;
}

.scenario-box {
  margin-top: 0.25rem;
  padding: 0.9rem 1.05rem;
  background: #f5fcf8;
  border: 1px solid var(--border-mint);
  border-left: 4px solid var(--accent-primary);
  border-radius: var(--radius-md);
}

.scenario-label {
  font-size: 0.72rem;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--accent-primary);
  margin-bottom: 0.28rem;
}

.scenario-text {
  color: var(--text-primary);
  font-size: 0.98rem;
  white-space: pre-wrap;
  font-weight: 500;
}

.rules-line {
  font-size: 0.88rem;
  color: var(--text-secondary);
  background: #ffffff;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  padding: 0.5rem 0.75rem;
}

.banner-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.65rem;
  align-items: center;
}

.banner-cta {
  padding: 0.72rem 1.15rem;
  font-size: 0.93rem;
}

.banner-idle {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1.2rem;
  flex-wrap: wrap;
}

.upcoming-chip {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.35rem;
  padding: 0.85rem 1rem;
  background: #ffffff;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-md);
}
</style>
