<script setup lang="ts">
import { computed, onMounted, onUnmounted, reactive, ref } from 'vue'
import { RouterLink } from 'vue-router'
import BackendStatusBanner from '@/components/BackendStatusBanner.vue'
import { useSmartPolling } from '@/composables/useSmartPolling'
import {
  DEFAULT_HOST_SOCIALS,
  TWITCH_CHANNEL_NAME,
  TWITCH_CHANNEL_URL,
  YOUTUBE_CHANNEL_ID,
  YOUTUBE_CHANNEL_URL,
} from '@/config/gameModules'
import { ApiError, getReadableApiError } from '@/services/apiClient'
import { reportError } from '@/services/errorStore'
import {
  fetchPublicOverview,
  fetchStreamStatus,
  sendStreamHeartbeat,
} from '@/services/publicApi'
import type {
  LeaderboardPlayer,
  PastStreamItem,
  StreamChannelStatus,
  StreamStatusResponse,
} from '@/types/gameday'
import { formatSocialBadges } from '@/utils/formatters'
import { sanitizeSafeUrl } from '@/utils/urlSafety'

const streamStatus = ref<StreamStatusResponse | null>(null)
const leaderboard = ref<LeaderboardPlayer[]>([])
const viewerCount = ref<number>(0)
const selectedPastStreamId = ref<string>('')
const loading = ref(true)
const errorMessage = ref<string | null>(null)
const leaderboardError = ref<string | null>(null)

const embedFailures = reactive<Record<string, string>>({})
const showOfflineTwitchPreview = ref(false)

let heartbeatTimerId: number | null = null

const currentHostname = computed(() => {
  if (typeof window === 'undefined' || !window.location.hostname) {
    return 'shimmering-wisp-762a8b.netlify.app'
  }
  return window.location.hostname
})

function isTwitchParentSupported(hostname: string): boolean {
  const clean = hostname.trim().toLowerCase()
  if (!clean) return false
  if (clean === 'localhost' || clean === '127.0.0.1') return true
  // Twitch embeds accepteren geen ruwe IP-adressen (behalve 127.0.0.1)
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(clean)) return false
  return clean.includes('.')
}

const twitchParentAllowed = computed(() => isTwitchParentSupported(currentHostname.value))

function markEmbedFailure(key: string, platformLabel: string, message: string, url?: string | null) {
  if (embedFailures[key] === message) return
  embedFailures[key] = message
  reportError(new Error(message), {
    category: 'EMBED',
    context: `${platformLabel}-speler`,
    endpoint: url ?? undefined,
    showBanner: false,
  })
}

function clearEmbedFailure(key: string) {
  delete embedFailures[key]
}

function handleIframeError(key: string, platformLabel: string, url?: string | null) {
  markEmbedFailure(
    key,
    platformLabel,
    `De ${platformLabel}-speler kon niet worden geladen (bijv. stream offline, geen VOD of geblokkeerde embed).`,
    url,
  )
}

function handlePlayerPostMessage(event: MessageEvent) {
  const origin = event.origin?.toLowerCase() ?? ''
  if (!origin.includes('twitch.tv') && !origin.includes('youtube.com') && !origin.includes('youtu.be')) {
    return
  }

  let payload: Record<string, unknown> | null = null
  if (typeof event.data === 'string') {
    try {
      const parsed = JSON.parse(event.data) as unknown
      if (parsed && typeof parsed === 'object') payload = parsed as Record<string, unknown>
    } catch {
      return
    }
  } else if (event.data && typeof event.data === 'object') {
    payload = event.data as Record<string, unknown>
  }

  if (!payload) return
  const evtName = String(payload.eventName ?? payload.event ?? '').toLowerCase()
  if (evtName === 'error' || evtName === 'onerror') {
    const platformLabel = origin.includes('twitch.tv') ? 'Twitch' : 'YouTube'
    const key = origin.includes('twitch.tv') ? 'live:TWITCH' : 'live:YOUTUBE'
    markEmbedFailure(
      key,
      platformLabel,
      `${platformLabel}-speler meldde een afspeelfout of geen actieve stream.`,
      origin,
    )
  }
}

async function pingHeartbeat() {
  if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return
  const count = await sendStreamHeartbeat()
  if (typeof count === 'number') {
    viewerCount.value = count
  }
}

async function loadStreamPage(): Promise<boolean> {
  const [statusRes, overviewRes] = await Promise.allSettled([
    fetchStreamStatus(),
    fetchPublicOverview(),
  ])

  let streamOk = false
  let overviewOk = false

  if (statusRes.status === 'fulfilled') {
    streamOk = true
    const status = statusRes.value
    streamStatus.value = status
    if (status.viewerCount > 0) {
      viewerCount.value = Math.max(viewerCount.value, status.viewerCount)
    }
    if (!selectedPastStreamId.value && (status.latestStream?.id || status.pastStreams[0]?.id)) {
      selectedPastStreamId.value = status.latestStream?.id ?? status.pastStreams[0]?.id ?? ''
    }
    errorMessage.value = null
  } else {
    const err = statusRes.reason
    if (!(err instanceof ApiError && err.isSessionExpired)) {
      reportError(err, {
        category: 'API',
        context: 'Livestream-status ophalen',
        endpoint: '/api/public/stream',
        showBanner: false,
      })
      errorMessage.value = getReadableApiError(err, 'Kon livestream-status niet laden.')
    }
  }

  if (overviewRes.status === 'fulfilled') {
    overviewOk = true
    const overview = overviewRes.value
    leaderboard.value = overview.leaderboard
    if (overview.viewerCount) {
      viewerCount.value = Math.max(viewerCount.value, Number(overview.viewerCount ?? 0))
    }
    leaderboardError.value = null
  } else {
    const err = overviewRes.reason
    if (!(err instanceof ApiError && err.isSessionExpired)) {
      reportError(err, {
        category: 'API',
        context: 'Mini Leaderboard ophalen op LiveStream',
        endpoint: '/api/public/overview',
        showBanner: false,
      })
      leaderboardError.value = getReadableApiError(err, 'Kon actuele puntenstand niet ophalen.')
    }
  }

  loading.value = false
  return streamOk || overviewOk
}

const { isRunning, triggerNow } = useSmartPolling(loadStreamPage, {
  intervalMs: 6_000,
  maxBackoffMs: 28_000,
  immediate: true,
})

onMounted(() => {
  window.addEventListener('message', handlePlayerPostMessage)
  void pingHeartbeat()
  heartbeatTimerId = window.setInterval(() => {
    void pingHeartbeat()
  }, 15_000)
})

onUnmounted(() => {
  window.removeEventListener('message', handlePlayerPostMessage)
  if (heartbeatTimerId !== null) window.clearInterval(heartbeatTimerId)
})

const youtubeChannel = computed<StreamChannelStatus>(() => {
  return (
    streamStatus.value?.channels.find((c) => c.platform === 'YOUTUBE') ?? {
      platform: 'YOUTUBE',
      label: 'YouTube — GameDay™',
      url: YOUTUBE_CHANNEL_URL,
      channelHandle: YOUTUBE_CHANNEL_ID,
      isLive: false,
    }
  )
})

const twitchChannel = computed<StreamChannelStatus>(() => {
  return (
    streamStatus.value?.channels.find((c) => c.platform === 'TWITCH') ?? {
      platform: 'TWITCH',
      label: 'Twitch — vicsoffyt',
      url: TWITCH_CHANNEL_URL,
      channelHandle: TWITCH_CHANNEL_NAME,
      isLive: false,
    }
  )
})

const liveChannels = computed<StreamChannelStatus[]>(() =>
  [youtubeChannel.value, twitchChannel.value].filter((c) => c.isLive),
)

const isAnyLive = computed(() => liveChannels.value.length > 0)

const pastStreams = computed<PastStreamItem[]>(() => {
  const list = streamStatus.value?.pastStreams ?? []
  if (list.length > 0) return list
  return streamStatus.value?.latestStream ? [streamStatus.value.latestStream] : []
})

const selectedReplay = computed<PastStreamItem | null>(() => {
  if (pastStreams.value.length === 0) return null
  return (
    pastStreams.value.find((s) => s.id === selectedPastStreamId.value) ??
    pastStreams.value[0] ??
    null
  )
})

function buildLiveEmbedUrl(channel: StreamChannelStatus): string | null {
  const safeExplicit = sanitizeSafeUrl(channel.embedUrl)
  if (safeExplicit) return safeExplicit

  if (channel.platform === 'TWITCH') {
    if (!twitchParentAllowed.value) return null
    return `https://player.twitch.tv/?channel=${encodeURIComponent(TWITCH_CHANNEL_NAME)}&parent=${encodeURIComponent(currentHostname.value)}&muted=false`
  }

  if (channel.videoId) {
    return `https://www.youtube.com/embed/${encodeURIComponent(channel.videoId)}?autoplay=0`
  }
  return `https://www.youtube.com/embed/live_stream?channel=${encodeURIComponent(YOUTUBE_CHANNEL_ID)}`
}

function buildReplayEmbedUrl(item: PastStreamItem): string | null {
  const safeExplicit = sanitizeSafeUrl(item.embedUrl)
  if (safeExplicit) return safeExplicit

  if (item.platform === 'YOUTUBE' && item.videoId) {
    return `https://www.youtube.com/embed/${encodeURIComponent(item.videoId)}`
  }
  if (item.platform === 'TWITCH' && item.videoId) {
    if (!twitchParentAllowed.value) return null
    return `https://player.twitch.tv/?video=${encodeURIComponent(item.videoId)}&parent=${encodeURIComponent(currentHostname.value)}`
  }
  return null
}

const offlineTwitchEmbedUrl = computed(() => {
  if (!twitchParentAllowed.value) return null
  return `https://player.twitch.tv/?channel=${encodeURIComponent(TWITCH_CHANNEL_NAME)}&parent=${encodeURIComponent(currentHostname.value)}&muted=true`
})

const hostSocialBadges = computed(() =>
  formatSocialBadges(streamStatus.value?.hostSocials ?? DEFAULT_HOST_SOCIALS),
)

const miniLeaderboard = computed(() => leaderboard.value.slice(0, 8))
</script>

<template>
  <main class="container stream-page">
    <BackendStatusBanner
      :retrying="isRunning"
      :error-message="errorMessage"
      @retry="triggerNow"
      @dismiss="errorMessage = null"
    />

    <!-- Bovenste Status- & Kanaalbalk -->
    <section class="gd-card gd-card-pad stream-hero" :class="{ 'gd-card-glow': isAnyLive }">
      <div class="hero-left">
        <div class="hero-badges">
          <span class="gd-badge" :class="isAnyLive ? 'gd-badge-emerald' : 'gd-badge-muted'">
            <span v-if="isAnyLive" class="live-dot" aria-hidden="true" />
            {{
              liveChannels.length === 2
                ? 'NU LIVE OP YOUTUBE & TWITCH'
                : isAnyLive
                  ? `NU LIVE OP ${liveChannels[0]?.platform}`
                  : 'OFFLINE — LAATSTE STREAM HERHALING'
            }}
          </span>

          <span class="gd-badge gd-badge-lime mono" title="Live meekijkers op deze pagina">
            👁️ {{ viewerCount }} {{ viewerCount === 1 ? 'meekijker' : 'meekijkers' }}
          </span>
        </div>

        <h1>GameDay™ LiveStream</h1>
        <p class="hero-sub">
          Kijk live mee tijdens het weekend of kijk eerdere uitzendingen terug terwijl je de puntenstand volgt.
        </p>
      </div>

      <!-- Directe Kanaal- & Social Links -->
      <div class="channel-links">
        <a
          :href="YOUTUBE_CHANNEL_URL"
          target="_blank"
          rel="noopener noreferrer"
          class="gd-btn gd-btn-sm"
          :class="youtubeChannel.isLive ? 'gd-btn-primary' : ''"
        >
          <span v-if="youtubeChannel.isLive" class="live-dot" aria-hidden="true" />
          {{ youtubeChannel.isLive ? 'Nu Live op YouTube ↗' : 'YouTube Kanaal ↗' }}
        </a>

        <a
          :href="TWITCH_CHANNEL_URL"
          target="_blank"
          rel="noopener noreferrer"
          class="gd-btn gd-btn-sm"
          :class="twitchChannel.isLive ? 'gd-btn-primary' : ''"
        >
          <span v-if="twitchChannel.isLive" class="live-dot" aria-hidden="true" />
          {{ twitchChannel.isLive ? 'Nu Live op Twitch ↗' : 'Twitch (vicsoffyt) ↗' }}
        </a>
      </div>
    </section>

    <div class="stream-layout">
      <!-- Hoofdblok: Live Stream(s) of Replay + Terugkijk-menu -->
      <section class="gd-card gd-card-pad player-stage">
        <template v-if="isAnyLive">
          <div class="stage-head">
            <div>
              <h2>Live Uitzending</h2>
              <p v-if="liveChannels[0]?.streamTitle" class="stage-sub">
                {{ liveChannels[0]?.streamTitle }}
              </p>
            </div>
          </div>

          <div
            class="embeds-grid"
            :class="{ 'is-dual': liveChannels.length === 2 }"
          >
            <div
              v-for="ch in liveChannels"
              :key="ch.platform"
              class="embed-block"
            >
              <div class="embed-bar">
                <span class="gd-badge gd-badge-emerald">
                  <span class="live-dot" aria-hidden="true" />
                  {{ ch.label }}
                </span>
                <a
                  :href="sanitizeSafeUrl(ch.url) || (ch.platform === 'TWITCH' ? TWITCH_CHANNEL_URL : YOUTUBE_CHANNEL_URL)"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="gd-btn gd-btn-sm"
                >
                  Open Nu Live ↗
                </a>
              </div>

              <div
                v-if="buildLiveEmbedUrl(ch) && !embedFailures[`live:${ch.platform}`]"
                class="ratio-16x9"
              >
                <iframe
                  :src="buildLiveEmbedUrl(ch)!"
                  :title="ch.label"
                  allowfullscreen
                  allow="autoplay; encrypted-media; picture-in-picture"
                  @error="handleIframeError(`live:${ch.platform}`, ch.platform === 'TWITCH' ? 'Twitch' : 'YouTube', ch.url)"
                />
              </div>

              <div v-else class="embed-fallback-card">
                <strong>{{ ch.label }} kon niet ingesloten laden</strong>
                <p class="offline-note">
                  {{
                    embedFailures[`live:${ch.platform}`] ||
                    'Dit domein of browserblokkering verhindert de ingesloten speler. Open het kanaal direct in een nieuw tabblad.'
                  }}
                </p>
                <div class="fallback-actions">
                  <a
                    :href="sanitizeSafeUrl(ch.url) || (ch.platform === 'TWITCH' ? TWITCH_CHANNEL_URL : YOUTUBE_CHANNEL_URL)"
                    target="_blank"
                    rel="noopener noreferrer"
                    class="gd-btn gd-btn-sm gd-btn-primary"
                  >
                    Open {{ ch.platform }} Kanaal ↗
                  </a>
                  <button
                    v-if="buildLiveEmbedUrl(ch)"
                    type="button"
                    class="gd-btn gd-btn-sm"
                    @click="clearEmbedFailure(`live:${ch.platform}`)"
                  >
                    Speler Opnieuw Laden
                  </button>
                </div>
              </div>
            </div>
          </div>
        </template>

        <!-- OFFLINE: Automatische Laatste Stream + Selectiemenu voor eerdere streams -->
        <template v-else>
          <div class="stage-head">
            <div>
              <h2>Laatste Stream &amp; Archief</h2>
              <p class="stage-sub">
                Er is momenteel geen actieve livestream. Bekijk hieronder de laatste uitzending of ga rechtstreeks naar het kanaal.
              </p>
            </div>

            <div v-if="pastStreams.length > 0" class="replay-select-wrap">
              <label class="gd-label" for="past-stream-select">Eerdere streams</label>
              <select
                id="past-stream-select"
                v-model="selectedPastStreamId"
                class="gd-select"
              >
                <option v-for="item in pastStreams" :key="item.id" :value="item.id">
                  {{ item.title }} ({{ item.platform }} • {{ item.date }})
                </option>
              </select>
            </div>
          </div>

          <div v-if="selectedReplay" class="replay-box">
            <div class="embed-bar">
              <div>
                <strong>{{ selectedReplay.title }}</strong>
                <span class="muted-meta">
                  {{ selectedReplay.platform }} • {{ selectedReplay.date }}
                  <template v-if="selectedReplay.durationLabel">
                    • {{ selectedReplay.durationLabel }}
                  </template>
                </span>
              </div>
              <a
                :href="sanitizeSafeUrl(selectedReplay.url) || (selectedReplay.platform === 'TWITCH' ? TWITCH_CHANNEL_URL : YOUTUBE_CHANNEL_URL)"
                target="_blank"
                rel="noopener noreferrer"
                class="gd-btn gd-btn-sm"
              >
                Bekijk op {{ selectedReplay.platform }} ↗
              </a>
            </div>

            <div
              v-if="buildReplayEmbedUrl(selectedReplay) && !embedFailures[`replay:${selectedReplay.id}`]"
              class="ratio-16x9"
            >
              <iframe
                :src="buildReplayEmbedUrl(selectedReplay)!"
                :title="selectedReplay.title"
                allowfullscreen
                allow="autoplay; encrypted-media; picture-in-picture"
                @error="handleIframeError(`replay:${selectedReplay.id}`, selectedReplay.platform, selectedReplay.url)"
              />
            </div>

            <div v-else class="embed-fallback-card">
              <strong>Herhaling niet beschikbaar in ingesloten speler</strong>
              <p class="offline-note">
                {{
                  embedFailures[`replay:${selectedReplay.id}`] ||
                  'Deze eerdere uitzending heeft geen embed-ID of is offline gezet. Open hem rechtstreeks via de knop hieronder.'
                }}
              </p>
              <div class="fallback-actions">
                <a
                  :href="sanitizeSafeUrl(selectedReplay.url) || (selectedReplay.platform === 'TWITCH' ? TWITCH_CHANNEL_URL : YOUTUBE_CHANNEL_URL)"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="gd-btn gd-btn-sm gd-btn-primary"
                >
                  Open op {{ selectedReplay.platform }} ↗
                </a>
                <button
                  v-if="buildReplayEmbedUrl(selectedReplay)"
                  type="button"
                  class="gd-btn gd-btn-sm"
                  @click="clearEmbedFailure(`replay:${selectedReplay.id}`)"
                >
                  Speler Opnieuw Laden
                </button>
              </div>
            </div>
          </div>

          <div v-else class="offline-fallback">
            <div class="embed-fallback-card">
              <span class="gd-badge gd-badge-muted">Stream Offline • Geen VOD gevonden</span>
              <strong>Er is nog geen opgeslagen herhaling beschikbaar</strong>
              <p class="offline-note">
                Zodra er een live-uitzending start of een VOD in het archief staat verschijnt de videospeler hier automatisch.
                Volg intussen de kanalen direct:
              </p>
              <div class="fallback-actions">
                <a
                  :href="TWITCH_CHANNEL_URL"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="gd-btn gd-btn-sm gd-btn-primary"
                >
                  Ga naar Twitch (vicsoffyt) ↗
                </a>
                <a
                  :href="YOUTUBE_CHANNEL_URL"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="gd-btn gd-btn-sm"
                >
                  Ga naar YouTube Kanaal ↗
                </a>
                <button
                  v-if="offlineTwitchEmbedUrl"
                  type="button"
                  class="gd-btn gd-btn-sm gd-btn-ghost"
                  @click="showOfflineTwitchPreview = !showOfflineTwitchPreview"
                >
                  {{ showOfflineTwitchPreview ? 'Verberg Twitch-speler' : 'Toon Twitch-kanaalspeler toch' }}
                </button>
              </div>
            </div>

            <div
              v-if="showOfflineTwitchPreview && offlineTwitchEmbedUrl && !embedFailures['offline:TWITCH']"
              class="ratio-16x9 fallback-channel-frame"
            >
              <iframe
                :src="offlineTwitchEmbedUrl"
                title="Twitch kanaal speler"
                allowfullscreen
                @error="handleIframeError('offline:TWITCH', 'Twitch', TWITCH_CHANNEL_URL)"
              />
            </div>

            <div v-else-if="showOfflineTwitchPreview && embedFailures['offline:TWITCH']" class="gd-alert gd-alert-amber">
              <span>{{ embedFailures['offline:TWITCH'] }}</span>
              <a
                :href="TWITCH_CHANNEL_URL"
                target="_blank"
                rel="noopener noreferrer"
                class="gd-btn gd-btn-sm"
              >
                Open Twitch ↗
              </a>
            </div>
          </div>
        </template>

        <!-- Socials Bar -->
        <div class="socials-footer">
          <span class="gd-label">Volg GameDay™ &amp; socials:</span>
          <div class="socials-pills">
            <a
              v-for="soc in hostSocialBadges"
              :key="soc.key"
              :href="soc.href || '#'"
              target="_blank"
              rel="noopener noreferrer"
              class="gd-btn gd-btn-sm"
            >
              {{ soc.label }} ↗
            </a>
          </div>
        </div>
      </section>

      <!-- Mini Punten-Leaderboard -->
      <aside class="gd-card gd-card-pad mini-board">
        <div class="mini-head">
          <div>
            <span class="gd-badge gd-badge-emerald">Tussenstand</span>
            <h3>Mini Leaderboard</h3>
          </div>
          <RouterLink to="/" class="gd-btn gd-btn-sm">
            Volledig ↗
          </RouterLink>
        </div>

        <div v-if="loading && miniLeaderboard.length === 0" class="mini-skeleton">
          <div v-for="i in 5" :key="i" class="gd-skeleton skeleton-item" />
        </div>

        <div v-else-if="leaderboardError && miniLeaderboard.length === 0" class="gd-alert gd-alert-amber mini-error">
          <div>
            <strong>Stand tijdelijk niet geladen</strong>
            <p class="mini-error-sub">{{ leaderboardError }}</p>
          </div>
          <button type="button" class="gd-btn gd-btn-sm" :disabled="isRunning" @click="triggerNow">
            Opnieuw
          </button>
        </div>

        <div v-else-if="miniLeaderboard.length === 0" class="empty-mini">
          Nog geen punten geregistreerd.
        </div>

        <template v-else>
          <div v-if="leaderboardError" class="gd-alert gd-alert-amber mini-error">
            <span>{{ leaderboardError }} (laatste bekende stand getoond)</span>
          </div>

          <ul class="mini-list">
            <li
              v-for="player in miniLeaderboard"
              :key="player.id"
              class="mini-row"
              :class="{ 'is-top': player.rank <= 3 }"
            >
              <div class="mini-left">
                <span class="mini-rank mono">#{{ player.rank }}</span>
                <span class="mini-name">{{ player.displayName }}</span>
              </div>
              <span class="mini-pts mono">{{ player.points }} pt</span>
            </li>
          </ul>
        </template>
      </aside>
    </div>
  </main>
</template>

<style scoped>
.stream-page {
  padding-top: 1.15rem;
  padding-bottom: 3rem;
  display: flex;
  flex-direction: column;
  gap: 1.15rem;
}

.stream-hero {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 1rem;
  flex-wrap: wrap;
}

.hero-left {
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
  max-width: 700px;
}

.hero-badges {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  flex-wrap: wrap;
}

.hero-left h1 {
  font-size: clamp(1.45rem, 2.8vw, 2rem);
}

.hero-sub {
  color: var(--text-secondary);
  font-size: 0.92rem;
}

.channel-links {
  display: flex;
  align-items: center;
  gap: 0.55rem;
  flex-wrap: wrap;
}

.stream-layout {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 320px;
  gap: 1.15rem;
  align-items: start;
}

@media (max-width: 1024px) {
  .stream-layout {
    grid-template-columns: 1fr;
  }
}

.player-stage {
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

.stage-head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 0.85rem;
  flex-wrap: wrap;
}

.stage-sub {
  font-size: 0.88rem;
  color: var(--text-secondary);
  margin-top: 0.2rem;
}

.replay-select-wrap {
  min-width: 240px;
  max-width: 100%;
  flex: 0 1 320px;
}

.embeds-grid {
  display: grid;
  grid-template-columns: 1fr;
  gap: 1rem;
}

.embeds-grid.is-dual {
  grid-template-columns: repeat(2, minmax(0, 1fr));
}

@media (max-width: 820px) {
  .embeds-grid.is-dual {
    grid-template-columns: 1fr;
  }
}

.embed-block,
.replay-box {
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
}

.embed-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.6rem;
  flex-wrap: wrap;
}

.muted-meta {
  display: block;
  font-size: 0.8rem;
  color: var(--text-secondary);
}

.ratio-16x9 {
  position: relative;
  width: 100%;
  padding-top: 56.25%;
  border-radius: var(--radius-md);
  overflow: hidden;
  border: 1px solid var(--border-subtle);
  background: #04100a;
}

.ratio-16x9 iframe {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  border: 0;
}

.offline-fallback {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}

.embed-fallback-card {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.65rem;
  padding: 1.25rem;
  border-radius: var(--radius-md);
  background: var(--bg-input);
  border: 1px dashed var(--border-strong);
}

.fallback-actions {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  flex-wrap: wrap;
}

.offline-note {
  font-size: 0.86rem;
  color: var(--text-secondary);
}

.mini-error {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.55rem;
  flex-wrap: wrap;
  font-size: 0.84rem;
}

.mini-error-sub {
  font-size: 0.8rem;
  opacity: 0.9;
  margin-top: 0.15rem;
}

.text-link {
  color: var(--accent-primary);
  font-weight: 700;
  text-decoration: underline;
}

.socials-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  flex-wrap: wrap;
  padding-top: 0.85rem;
  border-top: 1px solid var(--border-subtle);
}

.socials-pills {
  display: flex;
  flex-wrap: wrap;
  gap: 0.45rem;
}

/* Mini Leaderboard */
.mini-board {
  display: flex;
  flex-direction: column;
  gap: 0.9rem;
}

.mini-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
}

.mini-head h3 {
  margin-top: 0.25rem;
  font-size: 1.15rem;
}

.mini-skeleton {
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
}

.skeleton-item {
  height: 36px;
}

.empty-mini {
  color: var(--text-secondary);
  font-size: 0.88rem;
}

.mini-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
}

.mini-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  padding: 0.55rem 0.75rem;
  border-radius: var(--radius-sm);
  background: var(--bg-input);
  border: 1px solid var(--border-subtle);
}

.mini-row.is-top {
  border-color: var(--border-mint);
  background: var(--bg-elevated);
}

.mini-left {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  min-width: 0;
}

.mini-rank {
  font-weight: 800;
  color: var(--accent-primary);
  font-size: 0.88rem;
}

.mini-name {
  font-weight: 600;
  font-size: 0.9rem;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.mini-pts {
  font-weight: 800;
  font-size: 0.9rem;
  color: var(--accent-primary);
  flex-shrink: 0;
}
</style>
