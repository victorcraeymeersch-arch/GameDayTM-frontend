<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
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
import { getReadableApiError } from '@/services/apiClient'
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

let heartbeatTimerId: number | null = null

const currentHostname = computed(() => {
  if (typeof window === 'undefined' || !window.location.hostname) {
    return 'shimmering-wisp-762a8b.netlify.app'
  }
  return window.location.hostname
})

async function pingHeartbeat() {
  if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return
  const count = await sendStreamHeartbeat()
  if (typeof count === 'number') {
    viewerCount.value = count
  }
}

async function loadStreamPage(): Promise<boolean> {
  try {
    const [status, overview] = await Promise.all([
      fetchStreamStatus(),
      fetchPublicOverview().catch(() => null),
    ])

    streamStatus.value = status
    if (status.viewerCount > 0 || overview?.viewerCount) {
      viewerCount.value = Math.max(
        viewerCount.value,
        status.viewerCount,
        Number(overview?.viewerCount ?? 0),
      )
    }

    if (overview) {
      leaderboard.value = overview.leaderboard
    }

    if (
      !selectedPastStreamId.value &&
      (status.latestStream?.id || status.pastStreams[0]?.id)
    ) {
      selectedPastStreamId.value = status.latestStream?.id ?? status.pastStreams[0]?.id ?? ''
    }

    errorMessage.value = null
    return true
  } catch (err) {
    errorMessage.value = getReadableApiError(err, 'Kon livestream-status niet laden.')
    return false
  } finally {
    loading.value = false
  }
}

const { isRunning, triggerNow } = useSmartPolling(loadStreamPage, {
  intervalMs: 12_000,
  maxBackoffMs: 36_000,
  immediate: true,
})

onMounted(() => {
  void pingHeartbeat()
  heartbeatTimerId = window.setInterval(() => {
    void pingHeartbeat()
  }, 15_000)
})

onUnmounted(() => {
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

function buildLiveEmbedUrl(channel: StreamChannelStatus): string {
  const safeExplicit = sanitizeSafeUrl(channel.embedUrl)
  if (safeExplicit) return safeExplicit

  if (channel.platform === 'TWITCH') {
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
    return `https://player.twitch.tv/?video=${encodeURIComponent(item.videoId)}&parent=${encodeURIComponent(currentHostname.value)}`
  }
  return null
}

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
                  :href="ch.url"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="gd-btn gd-btn-sm"
                >
                  Open Nu Live ↗
                </a>
              </div>
              <div class="ratio-16x9">
                <iframe
                  :src="buildLiveEmbedUrl(ch)"
                  :title="ch.label"
                  allowfullscreen
                  allow="autoplay; encrypted-media; picture-in-picture"
                />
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
                Er is momenteel geen actieve livestream. Bekijk hieronder automatisch de laatste stream of kies een eerdere uitzending.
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
                :href="sanitizeSafeUrl(selectedReplay.url) || YOUTUBE_CHANNEL_URL"
                target="_blank"
                rel="noopener noreferrer"
                class="gd-btn gd-btn-sm"
              >
                Bekijk op {{ selectedReplay.platform }} ↗
              </a>
            </div>

            <div v-if="buildReplayEmbedUrl(selectedReplay)" class="ratio-16x9">
              <iframe
                :src="buildReplayEmbedUrl(selectedReplay)!"
                :title="selectedReplay.title"
                allowfullscreen
                allow="autoplay; encrypted-media; picture-in-picture"
              />
            </div>

            <div v-else class="offline-fallback">
              <p>Klik hierboven om deze eerdere stream direct te openen.</p>
            </div>
          </div>

          <div v-else class="offline-fallback">
            <div class="ratio-16x9 fallback-channel-frame">
              <iframe
                :src="`https://player.twitch.tv/?channel=${encodeURIComponent(TWITCH_CHANNEL_NAME)}&parent=${encodeURIComponent(currentHostname)}&muted=true`"
                title="Twitch kanaal speler"
                allowfullscreen
              />
            </div>
            <p class="offline-note">
              Zodra de backend eerdere streams (VODs) doorgeeft verschijnen ze automatisch in het keuzemenu. Je kunt altijd direct naar
              <a :href="YOUTUBE_CHANNEL_URL" target="_blank" rel="noopener noreferrer" class="text-link">YouTube</a>
              of
              <a :href="TWITCH_CHANNEL_URL" target="_blank" rel="noopener noreferrer" class="text-link">Twitch</a>.
            </p>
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

        <div v-else-if="miniLeaderboard.length === 0" class="empty-mini">
          Nog geen punten geregistreerd.
        </div>

        <ul v-else class="mini-list">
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

.offline-note {
  font-size: 0.86rem;
  color: var(--text-secondary);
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
