<script setup lang="ts">
import { onMounted, ref } from 'vue'
import HostEconomyTab from '@/components/host/HostEconomyTab.vue'
import HostPlayersTab from '@/components/host/HostPlayersTab.vue'
import HostRoundsTab from '@/components/host/HostRoundsTab.vue'
import HostSubmissionsTab from '@/components/host/HostSubmissionsTab.vue'
import { ApiError } from '@/services/apiClient'
import { fetchHostPlayers, fetchHostRounds } from '@/services/hostApi'
import type { HostPlayerRecord, Round } from '@/types/gameday'

type HostTab = 'economy' | 'rounds' | 'submissions' | 'players'

const activeTab = ref<HostTab>('economy')
const players = ref<HostPlayerRecord[]>([])
const rounds = ref<Round[]>([])
const loading = ref(true)
const refreshing = ref(false)
const toastMessage = ref<string | null>(null)
const errorMessage = ref<string | null>(null)

let toastTimerId: number | null = null

function showToast(message: string) {
  toastMessage.value = message
  errorMessage.value = null
  if (toastTimerId !== null) window.clearTimeout(toastTimerId)
  toastTimerId = window.setTimeout(() => {
    toastMessage.value = null
  }, 5000)
}

function showError(message: string) {
  errorMessage.value = message
}

async function loadHostData() {
  refreshing.value = true
  try {
    const [playerList, roundList] = await Promise.all([
      fetchHostPlayers(),
      fetchHostRounds(),
    ])
    players.value = playerList
    rounds.value = roundList
    errorMessage.value = null
  } catch (err) {
    if (err instanceof ApiError && err.isSessionExpired) return
    errorMessage.value =
      err instanceof Error ? err.message : 'Kon host-gegevens niet laden.'
  } finally {
    loading.value = false
    refreshing.value = false
  }
}

function handleTabUpdated(message: string) {
  showToast(message)
  void loadHostData()
}

onMounted(() => {
  void loadHostData()
})
</script>

<template>
  <main class="container host-page">
    <section class="gd-card gd-card-pad gd-card-amber host-header-card">
      <div class="host-title-block">
        <div class="host-badges">
          <span class="gd-badge gd-badge-amber">HOST GOD MODE</span>
          <span class="gd-badge gd-badge-muted mono">
            {{ players.filter((p) => p.role !== 'HOST').length }} spelers • {{ rounds.length }} rondes
          </span>
        </div>
        <h1>GameDay™ Regiekamer</h1>
        <p class="host-sub">
          Beheer live punten, Monopoly cash, sabotages, rondes, inzendingen en geheime opdrachten.
        </p>
      </div>

      <button
        type="button"
        class="gd-btn gd-btn-sm"
        :disabled="refreshing"
        @click="loadHostData"
      >
        {{ refreshing ? 'Verversen...' : 'Ververs Alles' }}
      </button>
    </section>

    <div v-if="toastMessage" class="gd-alert gd-alert-emerald" role="status">
      <span>{{ toastMessage }}</span>
      <button type="button" class="gd-btn gd-btn-sm gd-btn-ghost" @click="toastMessage = null">
        Sluiten
      </button>
    </div>

    <div v-if="errorMessage" class="gd-alert gd-alert-danger" role="alert">
      <span>{{ errorMessage }}</span>
      <button type="button" class="gd-btn gd-btn-sm gd-btn-ghost" @click="errorMessage = null">
        Sluiten
      </button>
    </div>

    <!-- Tab Navigatie -->
    <nav class="host-tabs" aria-label="Host secties">
      <button
        type="button"
        class="tab-btn"
        :class="{ 'is-active': activeTab === 'economy' }"
        @click="activeTab = 'economy'"
      >
        1. Punten, Monopoly & Powerups
      </button>
      <button
        type="button"
        class="tab-btn"
        :class="{ 'is-active': activeTab === 'rounds' }"
        @click="activeTab = 'rounds'"
      >
        2. Rondes Beheren
      </button>
      <button
        type="button"
        class="tab-btn"
        :class="{ 'is-active': activeTab === 'submissions' }"
        @click="activeTab = 'submissions'"
      >
        3. Inzendingen Beoordelen
      </button>
      <button
        type="button"
        class="tab-btn"
        :class="{ 'is-active': activeTab === 'players' }"
        @click="activeTab = 'players'"
      >
        4. Spelers & Geheime Opdrachten
      </button>
    </nav>

    <section v-if="loading && players.length === 0" class="gd-card gd-card-pad loading-box">
      <span class="gd-spinner" />
      <span>Host regiekamer laden...</span>
    </section>

    <template v-else>
      <HostEconomyTab
        v-if="activeTab === 'economy'"
        :players="players"
        @updated="handleTabUpdated"
        @error="showError"
      />

      <HostRoundsTab
        v-else-if="activeTab === 'rounds'"
        :rounds="rounds"
        @updated="handleTabUpdated"
        @error="showError"
      />

      <HostSubmissionsTab
        v-else-if="activeTab === 'submissions'"
        :rounds="rounds"
        @updated="handleTabUpdated"
        @error="showError"
      />

      <HostPlayersTab
        v-else
        :players="players"
        @updated="handleTabUpdated"
        @error="showError"
      />
    </template>
  </main>
</template>

<style scoped>
.host-page {
  padding-top: 1.25rem;
  padding-bottom: 3rem;
  display: flex;
  flex-direction: column;
  gap: 1.15rem;
}

.host-header-card {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 1rem;
  flex-wrap: wrap;
}

.host-title-block {
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
}

.host-badges {
  display: flex;
  gap: 0.5rem;
  flex-wrap: wrap;
}

.host-title-block h1 {
  font-size: clamp(1.45rem, 2.8vw, 1.95rem);
}

.host-sub {
  color: var(--text-secondary);
  font-size: 0.92rem;
}

.host-tabs {
  display: flex;
  gap: 0.55rem;
  flex-wrap: wrap;
}

.tab-btn {
  padding: 0.68rem 1rem;
  border-radius: var(--radius-md);
  background: var(--bg-card);
  border: 1px solid var(--border-subtle);
  color: var(--text-secondary);
  font-weight: 700;
  font-size: 0.88rem;
  transition: all 0.15s ease;
}

.tab-btn:hover {
  color: var(--text-primary);
  border-color: var(--border-strong);
}

.tab-btn.is-active {
  background: rgba(16, 185, 129, 0.16);
  border-color: var(--accent-primary);
  color: var(--text-primary);
  box-shadow: 0 0 0 1px rgba(16, 185, 129, 0.25);
}

.loading-box {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.75rem;
  padding: 2.5rem;
  color: var(--text-secondary);
}
</style>
