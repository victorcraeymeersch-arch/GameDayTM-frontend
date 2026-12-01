<script setup lang="ts">
import { RouterLink, useRouter } from 'vue-router'
import { useSession } from '@/services/session'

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
          <RouterLink to="/" class="gd-nav-link" active-class="is-active" exact-active-class="is-active">
            <span class="live-dot" aria-hidden="true" />
            Live Stage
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
            Host God Mode
          </RouterLink>
        </nav>
      </div>

      <div class="gd-header-actions">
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

          <button type="button" class="gd-btn gd-btn-sm gd-btn-ghost" @click="handleLogout">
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
  background: rgba(11, 19, 16, 0.88);
  backdrop-filter: blur(14px);
  border-bottom: 1px solid var(--border-subtle);
}

.gd-header-inner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  min-height: 68px;
  padding-top: 0.55rem;
  padding-bottom: 0.55rem;
  flex-wrap: wrap;
}

.gd-brand-group {
  display: flex;
  align-items: center;
  gap: 1.4rem;
  flex-wrap: wrap;
}

.gd-brand {
  display: inline-flex;
  align-items: center;
  gap: 0.65rem;
}

.gd-logo-mark {
  display: grid;
  place-items: center;
  width: 36px;
  height: 36px;
  border-radius: 10px;
  background: linear-gradient(135deg, var(--accent-primary), var(--accent-lime));
  color: #06140e;
  font-family: var(--font-display);
  font-weight: 800;
  font-size: 0.95rem;
  letter-spacing: -0.04em;
  box-shadow: 0 4px 14px rgba(16, 185, 129, 0.35);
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
  gap: 0.4rem;
  flex-wrap: wrap;
}

.gd-nav-link {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  padding: 0.45rem 0.82rem;
  border-radius: 9px;
  font-size: 0.88rem;
  font-weight: 600;
  color: var(--text-secondary);
  border: 1px solid transparent;
  transition: all 0.15s ease;
}

.gd-nav-link:hover {
  color: var(--text-primary);
  background: rgba(255, 255, 255, 0.04);
}

.gd-nav-link.is-active {
  color: var(--text-primary);
  background: var(--bg-card);
  border-color: var(--border-strong);
}

.gd-nav-host.is-active {
  border-color: rgba(245, 158, 11, 0.55);
  color: #fde68a;
}

.gd-header-actions {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  margin-left: auto;
}

.gd-session-meta {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 0.15rem;
}

.gd-user-pill {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
}

.gd-user-name {
  font-weight: 600;
  font-size: 0.88rem;
  color: var(--text-primary);
}

.gd-session-timer {
  font-size: 0.73rem;
  color: var(--text-secondary);
  font-family: var(--font-mono);
}

.gd-expired-wrap {
  padding-bottom: 0.75rem;
}

@media (max-width: 760px) {
  .gd-header-inner {
    gap: 0.65rem;
  }

  .gd-session-meta {
    align-items: flex-start;
  }
}
</style>
