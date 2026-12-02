<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import BackendStatusBanner from '@/components/BackendStatusBanner.vue'
import HostEconomyTab from '@/components/host/HostEconomyTab.vue'
import HostPlayersTab from '@/components/host/HostPlayersTab.vue'
import HostRoundsTab from '@/components/host/HostRoundsTab.vue'
import HostSubmissionsTab from '@/components/host/HostSubmissionsTab.vue'
import { ApiError, getReadableApiError } from '@/services/apiClient'
import { fetchHostActivities, fetchHostPlayers, fetchHostRounds } from '@/services/hostApi'
import type { ActivityItem, HostPlayerRecord, Round } from '@/types/gameday'

type HostTab = 'economy' | 'rounds' | 'submissions' | 'players'

const activeTab = ref<HostTab>('economy')
const players = ref<HostPlayerRecord[]>([])
const rounds = ref<Round[]>([])
const activities = ref<ActivityItem[]>([])
const loading = ref(true)
const refreshing = ref(false)
const toastMessage = ref<string | null>(null)
const errorMessage = ref<string | null>(null)
const copiedType = ref<'public' | 'stream' | null>(null)

let toastTimerId: number | null = null
let copyTimerId: number | null = null

const activeRound = computed(() => rounds.value.find((r) => r.status === 'ACTIVE') ?? null)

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

async function copyShareLink(kind: 'public' | 'stream') {
  if (typeof window === 'undefined') return
  const path =
    kind === 'stream'
      ? '/stream'
      : activeRound.value
        ? `/game/${encodeURIComponent(activeRound.value.id)}`
        : '/public/game'
  const url = `${window.location.origin}${path}`

  try {
    await navigator.clipboard.writeText(url)
    copiedType.value = kind
    if (copyTimerId !== null) window.clearTimeout(copyTimerId)
    copyTimerId = window.setTimeout(() => {
      copiedType.value = null
    }, 2200)
    showToast(
      kind === 'stream'
        ? `Stream-link gekopieerd: ${url}`
        : `Publieke kijk-link gekopieerd: ${url}`,
    )
  } catch {
    showError('Kon link niet naar klembord kopiëren.')
  }
}

async function loadHostData() {
  refreshing.value = true
  try {
    const [playerList, roundList, activityList] = await Promise.all([
      fetchHostPlayers(),
      fetchHostRounds(),
      fetchHostActivities().catch(() => [] as ActivityItem[]),
    ])
    players.value = playerList
    rounds.value = roundList
    activities.value = activityList
    errorMessage.value = null
  } catch (err) {
    if (err instanceof ApiError && err.isSessionExpired) return
    errorMessage.value = getReadableApiError(err, 'Kon host-gegevens niet laden.')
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

onUnmounted(() => {
  if (toastTimerId !== null) window.clearTimeout(toastTimerId)
  if (copyTimerId !== null) window.clearTimeout(copyTimerId)
})
</script>

<template>
  <main class="container host-page">
    <BackendStatusBanner
      :retrying="refreshing"
      :error-message="errorMessage"
      @retry="loadHostData"
    />

    <section class="gd-card gd-card-pad gd-card-amber host-header-card">
      <div class="host-title-block">
        <div class="host-badges">
          <span class="gd-badge gd-badge-amber">HOST REGIEKAMER</span>
          <span class="gd-badge gd-badge-muted mono">
            {{ players.filter((p) => p.role !== 'HOST').length }} spelers • {{ rounds.length }} rondes
          </span>
        </div>
        <h1>GameDay™ Regiekamer</h1>
        <p class="host-sub">
          Beheer live punten, ranking-uitslagen, undo/rollback, minigames, multipliers, live inzendingen en spelersaccounts.
        </p>
      </div>

      <div class="host-header-actions">
        <button
          type="button"
          class="gd-btn gd-btn-sm gd-btn-lime"
          @click="copyShareLink('public')"
        >
          {{ copiedType === 'public' ? 'Public Link Gekopieerd!' : 'Kopieer Public Link' }}
        </button>

        <button
          type="button"
          class="gd-btn gd-btn-sm gd-btn-primary"
          @click="copyShareLink('stream')"
        >
          {{ copiedType === 'stream' ? 'Stream Link Gekopieerd!' : 'Kopieer Stream Link' }}
        </button>

        <button
          type="button"
          class="gd-btn gd-btn-sm"
          :disabled="refreshing"
          @click="loadHostData"
        >
          {{ refreshing ? 'Verversen...' : 'Ververs Alles' }}
        </button>
      </div>
    </section>

    <div v-if="toastMessage" class="gd-alert gd-alert-emerald" role="status">
      <span>{{ toastMessage }}</span>
      <button type="button" class="gd-btn gd-btn-sm gd-btn-ghost" @click="toastMessage = null">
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
        1. Punten, Ranking & Undo
      </button>
      <button
        type="button"
        class="tab-btn"
        :class="{ 'is-active': activeTab === 'rounds' }"
        @click="activeTab = 'rounds'"
      >
        2. Rondes, Timers & Multiplier
      </button>
      <button
        type="button"
        class="tab-btn"
        :class="{ 'is-active': activeTab === 'submissions' }"
        @click="activeTab = 'submissions'"
      >
        3. Live Meekijken & Auto-Score
      </button>
      <button
        type="button"
        class="tab-btn"
        :class="{ 'is-active': activeTab === 'players' }"
        @click="activeTab = 'players'"
      >
        4. Vrienden, Wachtwoorden & Opdrachten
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
        :rounds="rounds"
        :activities="activities"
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

.host-header-actions {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  flex-wrap: wrap;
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
  background: #dcfce7;
  border-color: var(--accent-primary);
  color: var(--text-primary);
  box-shadow: 0 0 0 1px rgba(5, 150, 105, 0.25);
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
