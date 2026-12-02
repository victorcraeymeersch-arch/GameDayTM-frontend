<script setup lang="ts">
import { ref, watch } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import { useTheme } from '@/composables/useTheme'
import { useErrorStore } from '@/services/errorStore'
import { useSession } from '@/services/session'

const router = useRouter()
const route = useRoute()
const {
  isAuthenticated,
  isHost,
  user,
  remainingLabel,
  expiredNotice,
  logout,
  clearExpiredNotice,
} = useSession()

const { errorCount, openErrorPanel } = useErrorStore()
const { isDark, toggleLightDark } = useTheme()
const mobileMenuOpen = ref(false)

watch(
  () => route.fullPath,
  () => {
    mobileMenuOpen.value = false
  },
)

function handleLogout() {
  mobileMenuOpen.value = false
  logout()
  void router.push('/login')
}

function handleOpenErrorLog() {
  mobileMenuOpen.value = false
  openErrorPanel()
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

        <!-- Desktop Navigatie (5 hoofdviews) -->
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

          <RouterLink to="/livestream" class="gd-nav-link" active-class="is-active">
            LiveStream
          </RouterLink>

          <RouterLink to="/speler" class="gd-nav-link" active-class="is-active">
            SpelersDashboard
          </RouterLink>

          <RouterLink
            v-if="isHost"
            to="/host"
            class="gd-nav-link gd-nav-host"
            active-class="is-active"
          >
            Hostpanel
          </RouterLink>

          <RouterLink to="/settings" class="gd-nav-link" active-class="is-active">
            Settings
          </RouterLink>
        </nav>
      </div>

      <div class="gd-header-actions">
        <button
          v-if="errorCount > 0"
          type="button"
          class="gd-btn gd-btn-sm gd-btn-danger error-log-btn"
          :title="`Bekijk ${errorCount} geregistreerd(e) probleem/problemen`"
          @click="handleOpenErrorLog"
        >
          <span aria-hidden="true">⚠️</span>
          <span class="error-btn-text">Problemen</span>
          <span class="mono">({{ errorCount }})</span>
        </button>

        <button
          type="button"
          class="gd-btn gd-btn-sm theme-toggle-btn"
          :title="isDark ? 'Schakel naar Lightmode' : 'Schakel naar Darkmode'"
          :aria-label="isDark ? 'Schakel naar Lightmode' : 'Schakel naar Darkmode'"
          @click="toggleLightDark"
        >
          <span aria-hidden="true">{{ isDark ? '☀️' : '🌙' }}</span>
          <span class="theme-label">{{ isDark ? 'Licht' : 'Donker' }}</span>
        </button>

        <template v-if="isAuthenticated && user">
          <div class="gd-session-meta desktop-only">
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

          <button type="button" class="gd-btn gd-btn-sm desktop-only" @click="handleLogout">
            Uitloggen
          </button>
        </template>

        <template v-else>
          <RouterLink to="/login" class="gd-btn gd-btn-sm gd-btn-primary">
            Inloggen
          </RouterLink>
        </template>

        <button
          type="button"
          class="gd-btn gd-btn-sm mobile-menu-btn"
          :aria-expanded="mobileMenuOpen"
          aria-label="Menu openen of sluiten"
          @click="mobileMenuOpen = !mobileMenuOpen"
        >
          {{ mobileMenuOpen ? '✕' : '☰ Menu' }}
        </button>
      </div>
    </div>

    <!-- Mobiele Navigatie Drawer (voor gsm/klein scherm) -->
    <div v-if="mobileMenuOpen" class="mobile-drawer">
      <div class="container mobile-drawer-inner">
        <nav class="mobile-nav-list" aria-label="Mobiele navigatie">
          <RouterLink
            to="/"
            class="mobile-nav-link"
            exact-active-class="is-active"
          >
            <span>🏆 Leaderboard</span>
            <span class="gd-badge gd-badge-emerald">Live</span>
          </RouterLink>

          <RouterLink to="/livestream" class="mobile-nav-link" active-class="is-active">
            <span>📺 LiveStream</span>
          </RouterLink>

          <RouterLink to="/speler" class="mobile-nav-link" active-class="is-active">
            <span>🎮 SpelersDashboard</span>
          </RouterLink>

          <RouterLink
            v-if="isHost"
            to="/host"
            class="mobile-nav-link mobile-nav-host"
            active-class="is-active"
          >
            <span>🎛️ Hostpanel</span>
            <span class="gd-badge gd-badge-amber">HOST</span>
          </RouterLink>

          <RouterLink to="/settings" class="mobile-nav-link" active-class="is-active">
            <span>⚙️ Settings</span>
          </RouterLink>
        </nav>

        <button
          v-if="errorCount > 0"
          type="button"
          class="gd-btn gd-btn-sm gd-btn-danger"
          @click="handleOpenErrorLog"
        >
          ⚠️ Foutlog / Problemen ({{ errorCount }}) bekijken
        </button>

        <div v-if="isAuthenticated && user" class="mobile-session-box">
          <div class="mobile-session-info">
            <strong>{{ user.displayName || user.username }}</strong>
            <span class="gd-session-timer">{{ remainingLabel }}</span>
          </div>
          <button type="button" class="gd-btn gd-btn-sm gd-btn-danger" @click="handleLogout">
            Uitloggen
          </button>
        </div>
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
  z-index: 50;
  background: var(--bg-header);
  backdrop-filter: blur(14px);
  border-bottom: 1px solid var(--border-subtle);
}

.gd-header-inner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  min-height: 64px;
  padding-top: 0.45rem;
  padding-bottom: 0.45rem;
}

.gd-brand-group {
  display: flex;
  align-items: center;
  gap: 1.15rem;
  min-width: 0;
}

.gd-brand {
  display: inline-flex;
  align-items: center;
  gap: 0.55rem;
  flex-shrink: 0;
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
  box-shadow: 0 4px 12px rgba(5, 150, 105, 0.28);
}

.gd-brand-text {
  font-family: var(--font-display);
  font-weight: 700;
  font-size: 1.18rem;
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
  gap: 0.25rem;
  flex-wrap: wrap;
}

.gd-nav-link {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  padding: 0.44rem 0.76rem;
  border-radius: 9px;
  font-size: 0.87rem;
  font-weight: 600;
  color: var(--text-secondary);
  border: 1px solid transparent;
  transition: all 0.15s ease;
  white-space: nowrap;
}

.gd-nav-link:hover {
  color: var(--text-primary);
  background: var(--bg-elevated);
}

.gd-nav-link.is-active {
  color: var(--badge-emerald-text);
  background: var(--badge-emerald-bg);
  border-color: var(--badge-emerald-border);
}

.gd-nav-host.is-active {
  background: var(--badge-amber-bg);
  border-color: var(--badge-amber-border);
  color: var(--badge-amber-text);
}

.gd-header-actions {
  display: flex;
  align-items: center;
  gap: 0.55rem;
  margin-left: auto;
  flex-shrink: 0;
}

.theme-toggle-btn {
  gap: 0.35rem;
}

.gd-session-meta {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 0.1rem;
}

.gd-user-pill {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
}

.gd-user-name {
  font-weight: 700;
  font-size: 0.85rem;
  color: var(--text-primary);
  max-width: 140px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.gd-session-timer {
  font-size: 0.72rem;
  color: var(--text-secondary);
  font-family: var(--font-mono);
}

.mobile-menu-btn {
  display: none;
}

.mobile-drawer {
  display: none;
  border-top: 1px solid var(--border-subtle);
  background: var(--bg-card);
  padding: 0.85rem 0 1rem;
}

.mobile-drawer-inner {
  display: flex;
  flex-direction: column;
  gap: 0.85rem;
}

.mobile-nav-list {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
}

.mobile-nav-link {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0.72rem 0.9rem;
  border-radius: var(--radius-md);
  background: var(--bg-input);
  border: 1px solid var(--border-subtle);
  font-weight: 700;
  font-size: 0.95rem;
  color: var(--text-primary);
}

.mobile-nav-link.is-active {
  background: var(--badge-emerald-bg);
  border-color: var(--badge-emerald-border);
  color: var(--badge-emerald-text);
}

.mobile-nav-host.is-active {
  background: var(--badge-amber-bg);
  border-color: var(--badge-amber-border);
  color: var(--badge-amber-text);
}

.mobile-session-box {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  padding: 0.75rem 0.9rem;
  border-radius: var(--radius-md);
  background: var(--bg-elevated);
  border: 1px solid var(--border-subtle);
}

.mobile-session-info {
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
}

.gd-expired-wrap {
  padding-bottom: 0.75rem;
}

@media (max-width: 980px) {
  .gd-nav,
  .desktop-only {
    display: none;
  }

  .mobile-menu-btn {
    display: inline-flex;
  }

  .mobile-drawer {
    display: block;
  }
}

@media (max-width: 460px) {
  .theme-label,
  .error-btn-text {
    display: none;
  }
}
</style>
