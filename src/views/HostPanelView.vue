<script setup lang="ts">
import { onUnmounted, ref } from 'vue'
import BackendStatusBanner from '@/components/BackendStatusBanner.vue'
import HostLiveGamesTab, {
  type PrefillNewGameData,
} from '@/components/host/HostLiveGamesTab.vue'
import HostPlayersManageTab from '@/components/host/HostPlayersManageTab.vue'
import HostTemplatesArchiveTab from '@/components/host/HostTemplatesArchiveTab.vue'
import { useSmartPolling } from '@/composables/useSmartPolling'
import { ApiError, getReadableApiError } from '@/services/apiClient'
import { reportError } from '@/services/errorStore'
import {
  extractNameChangeRequestsFromPlayers,
  fetchGameTemplates,
  fetchHostActivities,
  fetchHostPlayers,
  fetchHostRounds,
  resolveNameChangeRequest,
} from '@/services/hostApi'
import { fetchStreamStatus } from '@/services/publicApi'
import type {
  ActivityItem,
  GameTemplate,
  HostPlayerRecord,
  NameChangeRequest,
  Round,
} from '@/types/gameday'

type HostTab = 'part1' | 'part2' | 'part3'

const activeTab = ref<HostTab>('part1')
const players = ref<HostPlayerRecord[]>([])
const rounds = ref<Round[]>([])
const templates = ref<GameTemplate[]>([])
const activities = ref<ActivityItem[]>([])
const nameRequests = ref<NameChangeRequest[]>([])
const streamViewerCount = ref<number>(0)

const loading = ref(true)
const toastMessage = ref<string | null>(null)
const errorMessage = ref<string | null>(null)
const copiedType = ref<'leaderboard' | 'livestream' | null>(null)
const prefillData = ref<PrefillNewGameData | null>(null)

const dismissNamePopup = ref(false)
const busyPopupReqId = ref<string | null>(null)

let toastTimerId: number | null = null
let copyTimerId: number | null = null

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

async function copyShareLink(kind: 'leaderboard' | 'livestream') {
  if (typeof window === 'undefined') return
  const url = `${window.location.origin}${kind === 'livestream' ? '/livestream' : '/'}`
  try {
    await navigator.clipboard.writeText(url)
    copiedType.value = kind
    if (copyTimerId !== null) window.clearTimeout(copyTimerId)
    copyTimerId = window.setTimeout(() => {
      copiedType.value = null
    }, 2200)
    showToast(`Link gekopieerd: ${url}`)
  } catch (err) {
    reportError(err, {
      category: 'UI',
      context: 'Deellink kopiëren naar klembord',
      showBanner: false,
    })
    showError('Kon link niet kopiëren.')
  }
}

async function loadTemplates() {
  try {
    templates.value = await fetchGameTemplates()
  } catch (err) {
    reportError(err, {
      category: 'API',
      context: 'Game-templates herladen in Hostpanel',
      endpoint: '/api/host/templates',
      showBanner: false,
    })
    showError(getReadableApiError(err, 'Kon game-templates niet herladen.'))
  }
}

async function loadHostData(): Promise<boolean> {
  try {
    const [playerList, roundList, activityRes, tplList, streamRes] = await Promise.all([
      fetchHostPlayers(),
      fetchHostRounds(),
      fetchHostActivities()
        .then((data) => ({ ok: true as const, data }))
        .catch((err) => ({ ok: false as const, err })),
      fetchGameTemplates(),
      fetchStreamStatus()
        .then((data) => ({ ok: true as const, data }))
        .catch((err) => ({ ok: false as const, err })),
    ])

    players.value = playerList
    rounds.value = roundList
    templates.value = tplList

    if (activityRes.ok) {
      activities.value = activityRes.data
    } else if (!(activityRes.err instanceof ApiError && activityRes.err.isSessionExpired)) {
      reportError(activityRes.err, {
        category: 'API',
        context: 'Activiteitenfeed ophalen in Hostpanel',
        endpoint: '/api/public/overview',
        showBanner: false,
      })
    }

    if (streamRes.ok) {
      streamViewerCount.value = streamRes.data.viewerCount
    } else if (!(streamRes.err instanceof ApiError && streamRes.err.isSessionExpired)) {
      reportError(streamRes.err, {
        category: 'API',
        context: 'Stream-kijkersaantal ophalen in Hostpanel',
        endpoint: '/api/public/stream',
        showBanner: false,
      })
    }

    const reqs = extractNameChangeRequestsFromPlayers(playerList)
    if (reqs.length > nameRequests.value.length) {
      dismissNamePopup.value = false
    }
    nameRequests.value = reqs

    errorMessage.value = null
    return true
  } catch (err) {
    if (err instanceof ApiError && err.isSessionExpired) return false
    errorMessage.value = getReadableApiError(err, 'Kon host-gegevens niet laden.')
    return false
  } finally {
    loading.value = false
  }
}

const { isRunning, triggerNow } = useSmartPolling(loadHostData, {
  intervalMs: 8_000,
  maxBackoffMs: 32_000,
  immediate: true,
})

function handleTabUpdated(message: string) {
  showToast(message)
  void loadHostData()
}

function handleReuseInPart1(payload: Omit<PrefillNewGameData, 'nonce'>) {
  prefillData.value = {
    ...payload,
    nonce: Date.now(),
  }
  activeTab.value = 'part1'
  showToast('Gegevens overgenomen in "Direct Nieuwe Game Starten" (kies spelers / roomcode).')
}

async function handlePopupResolve(req: NameChangeRequest, approve: boolean) {
  if (busyPopupReqId.value) return
  busyPopupReqId.value = req.id
  try {
    await resolveNameChangeRequest(req, approve)
    showToast(
      approve
        ? `Naamwijziging goedgekeurd: "${req.currentDisplayName}" → "${req.requestedDisplayName}".`
        : `Naamwijziging van ${req.currentDisplayName} geweigerd.`,
    )
    await loadHostData()
  } catch (err) {
    showError(getReadableApiError(err, 'Kon naamwijziging niet verwerken.'))
  } finally {
    busyPopupReqId.value = null
  }
}

onUnmounted(() => {
  if (toastTimerId !== null) window.clearTimeout(toastTimerId)
  if (copyTimerId !== null) window.clearTimeout(copyTimerId)
})
</script>

<template>
  <main class="container host-page">
    <BackendStatusBanner
      :retrying="isRunning"
      :error-message="errorMessage"
      @retry="triggerNow"
      @dismiss="errorMessage = null"
    />

    <!-- Popup / Melding voor Host bij Naamwijzigingsverzoek -->
    <div
      v-if="nameRequests.length > 0 && !dismissNamePopup"
      class="popup-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Naamwijziging verzoek"
    >
      <div class="gd-card gd-card-pad gd-card-amber popup-card">
        <div class="popup-head">
          <div>
            <span class="gd-badge gd-badge-amber">Naamwijziging Verzoek</span>
            <h3>Een speler wil zijn naam wijzigen</h3>
          </div>
          <button
            type="button"
            class="gd-btn gd-btn-sm gd-btn-ghost"
            @click="dismissNamePopup = true"
          >
            Later
          </button>
        </div>

        <div class="popup-list">
          <div v-for="req in nameRequests" :key="req.id" class="popup-req-row">
            <div class="popup-names">
              <span class="muted-note">Huidig: <strong>{{ req.currentDisplayName }}</strong></span>
              <span class="arrow">→</span>
              <span class="new-name">Nieuw: <strong>{{ req.requestedDisplayName }}</strong></span>
            </div>

            <div class="popup-actions">
              <button
                type="button"
                class="gd-btn gd-btn-sm gd-btn-primary"
                :disabled="busyPopupReqId !== null"
                @click="handlePopupResolve(req, true)"
              >
                ✓ Goedkeuren
              </button>
              <button
                type="button"
                class="gd-btn gd-btn-sm gd-btn-danger"
                :disabled="busyPopupReqId !== null"
                @click="handlePopupResolve(req, false)"
              >
                ✕ Weigeren
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- Header Kaart -->
    <section class="gd-card gd-card-pad gd-card-amber host-header-card">
      <div class="host-title-block">
        <div class="host-badges">
          <span class="gd-badge gd-badge-amber">HOSTPANEL</span>
          <span class="gd-badge gd-badge-emerald mono">
            👁️ {{ streamViewerCount }} live kijkers op /livestream
          </span>
          <span class="gd-badge gd-badge-muted mono">
            {{ players.filter((p) => p.role !== 'HOST').length }} spelers • {{ rounds.length }} games
          </span>
          <button
            v-if="nameRequests.length > 0"
            type="button"
            class="gd-badge gd-badge-danger clickable-badge"
            @click="dismissNamePopup = false; activeTab = 'part3'"
          >
            🔔 {{ nameRequests.length }} naamverzoek(en)
          </button>
        </div>

        <h1>GameDay™ Regiekamer</h1>
        <p class="host-sub">
          Start direct games met links &amp; roomcodes, beheer templates &amp; randomizer, en regel uitnodigingen &amp; spelersdata.
        </p>
      </div>

      <div class="host-header-actions">
        <button
          type="button"
          class="gd-btn gd-btn-sm gd-btn-lime"
          @click="copyShareLink('leaderboard')"
        >
          {{ copiedType === 'leaderboard' ? 'Gekopieerd!' : 'Kopieer Leaderboard Link' }}
        </button>

        <button
          type="button"
          class="gd-btn gd-btn-sm gd-btn-primary"
          @click="copyShareLink('livestream')"
        >
          {{ copiedType === 'livestream' ? 'Gekopieerd!' : 'Kopieer LiveStream Link' }}
        </button>

        <button
          type="button"
          class="gd-btn gd-btn-sm"
          :disabled="isRunning"
          @click="triggerNow"
        >
          {{ isRunning ? 'Verversen...' : 'Ververs Alles' }}
        </button>
      </div>
    </section>

    <div v-if="toastMessage" class="gd-alert gd-alert-emerald" role="status">
      <span>{{ toastMessage }}</span>
      <button type="button" class="gd-btn gd-btn-sm gd-btn-ghost" @click="toastMessage = null">
        Sluiten
      </button>
    </div>

    <!-- 3 Duidelijke Hostpanel Delen -->
    <nav class="host-tabs" aria-label="Hostpanel secties">
      <button
        type="button"
        class="tab-btn"
        :class="{ 'is-active': activeTab === 'part1' }"
        @click="activeTab = 'part1'"
      >
        Deel 1: Lopende Games, Starten &amp; Punten
      </button>
      <button
        type="button"
        class="tab-btn"
        :class="{ 'is-active': activeTab === 'part2' }"
        @click="activeTab = 'part2'"
      >
        Deel 2: Templates, Randomizer &amp; Archief
      </button>
      <button
        type="button"
        class="tab-btn"
        :class="{ 'is-active': activeTab === 'part3' }"
        @click="activeTab = 'part3'"
      >
        Deel 3: Spelers, Uitnodigingen &amp; Naamwijzigingen
      </button>
    </nav>

    <section v-if="loading && players.length === 0" class="gd-card gd-card-pad loading-box">
      <span class="gd-spinner" />
      <span>Hostpanel laden...</span>
    </section>

    <template v-else>
      <HostLiveGamesTab
        v-if="activeTab === 'part1'"
        :players="players"
        :rounds="rounds"
        :templates="templates"
        :activities="activities"
        :prefill="prefillData"
        @updated="handleTabUpdated"
        @error="showError"
        @templates-changed="loadTemplates"
      />

      <HostTemplatesArchiveTab
        v-else-if="activeTab === 'part2'"
        :players="players"
        :rounds="rounds"
        :templates="templates"
        :activities="activities"
        @updated="handleTabUpdated"
        @error="showError"
        @templates-changed="loadTemplates"
        @reuse-in-part1="handleReuseInPart1"
      />

      <HostPlayersManageTab
        v-else
        :players="players"
        :name-requests="nameRequests"
        @updated="handleTabUpdated"
        @error="showError"
        @refresh="loadHostData"
      />
    </template>
  </main>
</template>

<style scoped>
.host-page {
  padding-top: 1.15rem;
  padding-bottom: 3rem;
  display: flex;
  flex-direction: column;
  gap: 1.15rem;
}

.popup-overlay {
  position: fixed;
  inset: 0;
  z-index: 80;
  background: rgba(4, 15, 10, 0.65);
  backdrop-filter: blur(4px);
  display: grid;
  place-items: center;
  padding: 1rem;
}

.popup-card {
  width: 100%;
  max-width: 520px;
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

.popup-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.75rem;
}

.popup-head h3 {
  margin-top: 0.35rem;
}

.popup-list {
  display: flex;
  flex-direction: column;
  gap: 0.65rem;
}

.popup-req-row {
  padding: 0.85rem;
  border-radius: var(--radius-md);
  background: var(--bg-input);
  border: 1px solid var(--border-subtle);
  display: flex;
  flex-direction: column;
  gap: 0.65rem;
}

.popup-names {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  flex-wrap: wrap;
}

.new-name {
  color: var(--accent-primary);
}

.popup-actions {
  display: flex;
  justify-content: flex-end;
  gap: 0.5rem;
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
  gap: 0.45rem;
  flex-wrap: wrap;
  align-items: center;
}

.clickable-badge {
  cursor: pointer;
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
  background: var(--badge-emerald-bg);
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
