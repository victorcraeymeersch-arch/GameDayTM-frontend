<script setup lang="ts">
import { RouterLink, useRouter } from 'vue-router'
import { useSession } from '@/services/session'
import { useSoundEffects } from '@/utils/soundFx'

const router = useRouter()
const {
  isAuthenticated,
  isHost,
  user,
  remainingLabel,
  expiredNotice,
  logout,
  clearExpiredNotice,
} = useSession()

const { isMuted, toggleMute } = useSoundEffects()

function handleLogout() {
  logout()
  void router.push('/login')
}
</script>

<template>
  <header class="gd-header">
    <div class="container gd-header-inner">
      <div class="gd-brand-group">
        <RouterLink to="/" class="gd-brand">
          <span class="gd-logo-mark">GD</span>
          <span class="gd-brand-text">
            GameDay<sup class="gd-tm">™</sup>
          </span>
        </RouterLink>

        <nav class="gd-nav" aria-label="Hoofdnavigatie">
          <RouterLink
            to="/"
            class="gd-nav-link"
            active-class="is-active"
            exact-active-class="is-active"
          >
            <span class="live-dot" aria-hidden="true" />
            Leaderboard
          </RouterLink>
          <RouterLink to="/public/game" class="gd-nav-link" active-class="is-active">
            Game View
          </RouterLink>
          <RouterLink to="/stream" class="gd-nav-link" active-class="is-active">
            Stream
          </RouterLink>
          <RouterLink to="/speler" class="gd-nav-link" active-class="is-active">
            Spelersdashboard
          </RouterLink>
          <RouterLink
            v-if="isHost"
            to="/host"
            class="gd-nav-link gd-nav-host"
            active-class="is-active"
          >
            Host Panel
          </RouterLink>
        </nav>
      </div>

      <div class="gd-header-actions">
        <button
          type="button"
          class="gd-btn gd-btn-sm gd-btn-ghost"
          :title="isMuted ? 'Geluidseffecten aanzetten' : 'Geluidseffecten dempen'"
          @click="toggleMute"
        >
          {{ isMuted ? 'Geluid: Uit' : 'Geluid: Aan' }}
        </button>

        <template v-if="isAuthenticated && user">
          <div class="gd-session-meta">
            <div class="gd-user-pill">
              <span class="gd-user-name">{{ user.displayName || user.username }}</span>
              <span
                class="gd-badge"
                :class="user.role === 'HOST' ? 'gd-badge-amber' : 'gd-badge-emerald'"
              >
                {{ user.role }}
              </span>
            </div>
            <span class="gd-session-timer" :title="remainingLabel">
              {{ remainingLabel }}
            </span>
          </div>

          <button type="button" class="gd-btn gd-btn-sm" @click="handleLogout">
            Uitloggen
          </button>
        </template>

        <template v-else>
          <RouterLink to="/login" class="gd-btn gd-btn-sm gd-btn-primary">
            Inloggen
          </RouterLink>
        </template>
      </div>
    </div>

    <div v-if="expiredNotice" class="container gd-expired-wrap">
      <div class="gd-alert gd-alert-amber" role="alert">
        <div>
          <strong>Sessie verlopen:</strong> {{ expiredNotice }}
        </div>
        <button
          type="button"
          class="gd-btn gd-btn-sm gd-btn-ghost"
          aria-label="Melding sluiten"
          @click="clearExpiredNotice"
        >
          Sluiten
        </button>
      </div>
    </div>
  </header>
</template>

<style scoped>
.gd-header {
  position: sticky;
  top: 0;
  z-index: 40;
  background: rgba(255, 255, 255, 0.9);
  backdrop-filter: blur(14px);
  border-bottom: 1px solid var(--border-subtle);
}

.gd-header-inner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.9rem;
  min-height: 66px;
  padding-top: 0.5rem;
  padding-bottom: 0.5rem;
  flex-wrap: wrap;
}

.gd-brand-group {
  display: flex;
  align-items: center;
  gap: 1.25rem;
  flex-wrap: wrap;
}

.gd-brand {
  display: inline-flex;
  align-items: center;
  gap: 0.6rem;
}

.gd-logo-mark {
  display: grid;
  place-items: center;
  width: 36px;
  height: 36px;
  border-radius: 10px;
  background: linear-gradient(135deg, #059669, #65a30d);
  color: #ffffff;
  font-family: var(--font-display);
  font-weight: 800;
  font-size: 0.95rem;
  letter-spacing: -0.04em;
  box-shadow: 0 4px 12px rgba(5, 150, 105, 0.25);
}

.gd-brand-text {
  font-family: var(--font-display);
  font-weight: 700;
  font-size: 1.2rem;
  letter-spacing: -0.03em;
  color: var(--text-primary);
}

.gd-tm {
  color: var(--accent-primary);
  font-size: 0.65em;
  margin-left: 1px;
}

.gd-nav {
  display: flex;
  align-items: center;
  gap: 0.3rem;
  flex-wrap: wrap;
}

.gd-nav-link {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  padding: 0.42rem 0.78rem;
  border-radius: 9px;
  font-size: 0.87rem;
  font-weight: 600;
  color: var(--text-secondary);
  border: 1px solid transparent;
  transition: all 0.15s ease;
}

.gd-nav-link:hover {
  color: var(--text-primary);
  background: var(--bg-elevated);
}

.gd-nav-link.is-active {
  color: #065f46;
  background: #dcfce7;
  border-color: var(--border-mint);
}

.gd-nav-host.is-active {
  background: #fef3c7;
  border-color: #fcd34d;
  color: #92400e;
}

.gd-header-actions {
  display: flex;
  align-items: center;
  gap: 0.65rem;
  margin-left: auto;
  flex-wrap: wrap;
}

.gd-session-meta {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 0.12rem;
}

.gd-user-pill {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
}

.gd-user-name {
  font-weight: 700;
  font-size: 0.86rem;
  color: var(--text-primary);
}

.gd-session-timer {
  font-size: 0.72rem;
  color: var(--text-secondary);
  font-family: var(--font-mono);
}

.gd-expired-wrap {
  padding-bottom: 0.75rem;
}

@media (max-width: 760px) {
  .gd-header-inner {
    gap: 0.6rem;
  }

  .gd-session-meta {
    align-items: flex-start;
  }
}
</style>
